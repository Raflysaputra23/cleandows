import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RingkasanScanSampah } from '../shared/types';
import type { EnvPaths } from '../electron/main/penjagaKeamananPath';
import type { KonfigAiInternal } from '../electron/main/konfigAi';
import {
  bolehDirekomendasikanAiRecycleBin,
  inspeksiStrukturFolderAman,
  kirimPesanAsistenAi,
  samarkanPathUntukLlm,
  ujiKoneksiAi,
} from '../electron/main/asistenAi';

const daftarTempDir: string[] = [];

function buatTempDirUji(awalan: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), awalan));
  daftarTempDir.push(dir);
  return dir;
}

function buatEnvFixture(rootDir: string): EnvPaths {
  const userProfile = path.join(rootDir, 'Users', 'Rafly');
  const localAppData = path.join(userProfile, 'AppData', 'Local');
  const appData = path.join(userProfile, 'AppData', 'Roaming');
  const tempDir = path.join(localAppData, 'Temp');
  const windowsDir = path.join(rootDir, 'Windows');
  const programData = path.join(rootDir, 'ProgramData');
  const oneDriveDir = path.join(userProfile, 'OneDrive');

  return {
    userProfile,
    localAppData,
    appData,
    tempDir,
    windowsDir,
    programData,
    systemDrive: rootDir,
    oneDriveDirs: [oneDriveDir],
  };
}

function buatFileUkuranCepat(filePath: string, ukuranByte: number, isi?: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, isi ?? '', 'utf8');
  if (!isi && ukuranByte > 0) {
    fs.truncateSync(filePath, ukuranByte);
  }
}

afterEach(() => {
  while (daftarTempDir.length > 0) {
    const dir = daftarTempDir.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('asistenAi', () => {
  it('memblokir AppData, kredensial, dotfile, dan folder pribadi pada bolehDirekomendasikanAiRecycleBin', async () => {
    const rootDir = buatTempDirUji('cleandows-ai-guard-');
    const envPaths = buatEnvFixture(rootDir);

    const fileAppData = path.join(envPaths.localAppData, 'Google', 'Chrome', 'Login Data');
    const fileSsh = path.join(envPaths.userProfile, '.ssh', 'id_rsa');
    const fileEnv = path.join(rootDir, 'Proyek', '.env');
    const fileGit = path.join(rootDir, 'Proyek', '.git', 'config');
    const fileDokumen = path.join(envPaths.userProfile, 'Documents', 'skripsi.docx');
    const fileRootProfil = path.join(envPaths.userProfile, 'catatan.txt');
    const fileAmanNonSistem = path.join(rootDir, 'DataD', 'Arsip', 'installer-lama.iso');

    buatFileUkuranCepat(fileAppData, 0, 'sqlite');
    buatFileUkuranCepat(fileSsh, 0, 'private-key');
    buatFileUkuranCepat(fileEnv, 0, 'SECRET=1');
    buatFileUkuranCepat(fileGit, 0, '[core]');
    buatFileUkuranCepat(fileDokumen, 0, 'bab 1');
    buatFileUkuranCepat(fileRootProfil, 0, 'catatan');
    buatFileUkuranCepat(fileAmanNonSistem, 0, 'iso-aman');

    expect((await bolehDirekomendasikanAiRecycleBin(fileAppData, envPaths)).boleh).toBe(false);
    expect((await bolehDirekomendasikanAiRecycleBin(fileSsh, envPaths)).boleh).toBe(false);
    expect((await bolehDirekomendasikanAiRecycleBin(fileEnv, envPaths)).boleh).toBe(false);
    expect((await bolehDirekomendasikanAiRecycleBin(fileGit, envPaths)).boleh).toBe(false);
    expect((await bolehDirekomendasikanAiRecycleBin(fileDokumen, envPaths)).boleh).toBe(false);
    expect((await bolehDirekomendasikanAiRecycleBin(fileRootProfil, envPaths)).boleh).toBe(false);
    expect((await bolehDirekomendasikanAiRecycleBin(fileAmanNonSistem, envPaths)).boleh).toBe(true);
  });

  it('inspeksiStrukturFolderAman menyamarkan username, menjaga privasi nama dokumen, memblokir folder sensitif, dan melewati NTFS junction', async () => {
    const rootDir = buatTempDirUji('cleandows-ai-inspeksi-');
    const envPaths = buatEnvFixture(rootDir);

    const driveData = path.join(rootDir, 'DataD');
    const folderKuliah = path.join(driveData, 'Kuliah');
    const folderLuar = path.join(rootDir, 'RahasiaLuar');

    buatFileUkuranCepat(path.join(folderKuliah, 'skripsi-rahasia-final.pdf'), 0, 'pdf');
    buatFileUkuranCepat(path.join(driveData, 'laporan-keuangan.docx'), 0, 'docx');
    buatFileUkuranCepat(path.join(driveData, 'ubuntu-server.iso'), 60 * 1024 * 1024);
    buatFileUkuranCepat(path.join(driveData, '.git', 'HEAD'), 0, 'ref');
    buatFileUkuranCepat(path.join(envPaths.appData, 'Code', 'settings.json'), 0, '{}');
    buatFileUkuranCepat(path.join(folderLuar, 'rahasia-junction.bin'), 0, 'rah');

    fs.symlinkSync(folderLuar, path.join(driveData, 'tautan-luar'), 'junction');

    expect(samarkanPathUntukLlm(path.join(envPaths.userProfile, 'Downloads'), envPaths)).toBe(
      '<USER_PROFILE>\\Downloads',
    );

    const hasil = await inspeksiStrukturFolderAman({
      targetPath: driveData,
      kedalamanMaks: 2,
      envPaths,
    });

    const teksSerialize = JSON.stringify(hasil);
    expect(teksSerialize).not.toContain('skripsi-rahasia-final.pdf');
    expect(teksSerialize).not.toContain('laporan-keuangan.docx');
    expect(teksSerialize).not.toContain('rahasia-junction.bin');
    expect(teksSerialize).not.toContain('.git');
    expect(hasil.kandidatFileBesar.map((item) => item.nama)).toEqual(['ubuntu-server.iso']);

    // Folder pribadi di USER_PROFILE disamarkan dan tidak mengirim nama file besar maupun dokumen
    const folderDocuments = path.join(envPaths.userProfile, 'Documents');
    buatFileUkuranCepat(path.join(folderDocuments, 'arsip-backup.zip'), 65 * 1024 * 1024);
    const hasilDocs = await inspeksiStrukturFolderAman({
      targetPath: folderDocuments,
      envPaths,
    });
    expect(hasilDocs.targetPathSamaran).toBe('<USER_PROFILE>\\Documents');
    expect(hasilDocs.kandidatFileBesar).toEqual([]);
    expect(JSON.stringify(hasilDocs)).not.toContain('Rafly');

    // Folder sistem, AppData, dan .ssh ditolak keras
    buatFileUkuranCepat(path.join(envPaths.windowsDir, 'System32', 'kernel.dll'), 0, 'dll');
    await expect(
      inspeksiStrukturFolderAman({ targetPath: envPaths.appData, envPaths }),
    ).rejects.toThrow();
    await expect(
      inspeksiStrukturFolderAman({ targetPath: envPaths.windowsDir, envPaths }),
    ).rejects.toThrow();
  });

  it('menjalankan tool-calling Gemini dan memvalidasi ground-truth hasil Cleaner, Recycle Bin, serta Struktur Folder', async () => {
    const rootDir = buatTempDirUji('cleandows-ai-gemini-');
    const envPaths = buatEnvFixture(rootDir);
    const folderD = path.join(rootDir, 'DriveD');
    const fileInstaller = path.join(envPaths.userProfile, 'Downloads', 'setup-lama.exe');
    const fileDokumenPribadi = path.join(envPaths.userProfile, 'Documents', 'penting.docx');

    buatFileUkuranCepat(fileInstaller, 70 * 1024 * 1024);
    buatFileUkuranCepat(fileDokumenPribadi, 0, 'rahasia');
    buatFileUkuranCepat(path.join(folderD, 'file.tmp'), 0, 'tmp');

    const scanCleanerPalsu: RingkasanScanSampah = {
      browserAktif: [],
      totalByteSiapBersih: 1000,
      waktuScanMs: 25,
      dibatalkan: false,
      kategori: [
        {
          id: 'user-temp',
          nama: 'File Sementara User',
          deskripsi: 'Cache sementara user',
          grup: 'aman-user',
          perluAdmin: false,
          terkunci: false,
          tercentangDefault: true,
          totalByte: 500_000_000,
          jumlahFile: 120,
          pathTarget: [envPaths.tempDir],
          sampelTerbesar: [],
        },
        {
          id: 'dev-npm',
          nama: 'Cache npm',
          deskripsi: 'Cache paket npm',
          konsekuensi: 'Perlu unduh ulang paket npm.',
          grup: 'dev-cache',
          perluAdmin: false,
          terkunci: false,
          tercentangDefault: false,
          totalByte: 300_000_000,
          jumlahFile: 80,
          pathTarget: [],
          sampelTerbesar: [],
        },
        {
          id: 'windows-update',
          nama: 'Cache Windows Update',
          deskripsi: 'Cache pembaruan sistem',
          grup: 'aman-sistem',
          perluAdmin: true,
          terkunci: true,
          tercentangDefault: false,
          totalByte: 0,
          jumlahFile: 0,
          pathTarget: [],
          sampelTerbesar: [],
        },
      ],
    };

    const konfig: KonfigAiInternal = {
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      baseUrl: 'https://generativelanguage.googleapis.com',
      sudahAdaApiKey: true,
      petunjukApiKey: '****1234',
      apiKey: 'AIzaSyMockGeminiKey1234',
    };

    let panggilanKe = 0;
    const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      panggilanKe += 1;
      expect(String(url)).not.toContain('AIzaSyMockGeminiKey1234');
      expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe(
        'AIzaSyMockGeminiKey1234',
      );

      if (panggilanKe === 1) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  role: 'model',
                  parts: [
                    { functionCall: { name: 'pindai_sampah_cleaner', args: {} } },
                    {
                      functionCall: {
                        name: 'ringkasan_biang_kerok',
                        args: { driveRoot: 'C:\\' },
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }

      if (panggilanKe === 2) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  role: 'model',
                  parts: [
                    {
                      functionCall: {
                        name: 'sajikan_rekomendasi_cleandows',
                        args: {
                          teksJawaban: 'Ini hasil analisis pembersihan perangkat Anda.',
                          rekomendasiCleaner: [
                            {
                              kategoriId: 'user-temp',
                              status: 'rekomendasi',
                              alasan: 'Aman dibersihkan.',
                            },
                            {
                              kategoriId: 'dev-npm',
                              status: 'rekomendasi',
                              alasan: 'Cukup besar.',
                            },
                            {
                              kategoriId: 'windows-update',
                              status: 'rekomendasi',
                              alasan: 'Perlu admin.',
                            },
                            {
                              kategoriId: 'kategori-fiktif',
                              status: 'rekomendasi',
                              alasan: 'Tidak ada.',
                            },
                          ],
                          rekomendasiRecycleBin: [
                            {
                              fileId: 'FILE_01',
                              status: 'rekomendasi',
                              alasan: 'Installer lama di Downloads.',
                            },
                            {
                              path: fileDokumenPribadi,
                              status: 'rekomendasi',
                              alasan: 'Path dokumen yang seharusnya tidak ada.',
                            },
                          ],
                          saranStrukturFolder: {
                            pathSumber: folderD,
                            ringkasanMasalah: 'File bercampur di root folder.',
                            strukturUsulan: [
                              {
                                namaFolder: '01_Kerja',
                                tujuan: 'Berkas kerja utama',
                                contohIsi: ['.docx', '.pdf'],
                              },
                            ],
                          },
                        },
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [{ text: 'Silakan tinjau daftar rekomendasi di bawah ini sebelum menghapus.' }],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const daftarProgress: string[] = [];
    const hasil = await kirimPesanAsistenAi(
      {
        pesan: 'Cari sampah aman dan cek Downloads C:',
        riwayat: [],
        onProgress: (p) => daftarProgress.push(p.labelAktif),
      },
      {
        ambilKonfigInternal: async () => konfig,
        fetchImpl: fetchMock,
        envPaths,
        isAdmin: false,
        pindaiSemuaSampah: async () => scanCleanerPalsu,
        pindaiBiangKerokUmum: async () => ({
          fileSistem: [],
          topAppData: [],
          installerDownloads: [
            {
              nama: 'setup-lama.exe',
              path: fileInstaller,
              ukuranByte: 70 * 1024 * 1024,
              ekstensi: '.exe',
              diubahPadaMs: 1000,
              bolehPindahRecycleBin: true,
            },
          ],
        }),
      },
    );

    expect(hasil.berhasil).toBe(true);
    expect(hasil.toolDipanggil).toEqual([
      'pindai_sampah_cleaner',
      'ringkasan_biang_kerok',
      'sajikan_rekomendasi_cleandows',
    ]);
    expect(daftarProgress.length).toBeGreaterThanOrEqual(2);

    // Pastikan ground-truth validator membuang kategori fiktif & mengunci dev-cache/admin
    expect(hasil.rekomendasiCleaner?.map((k) => k.kategoriId)).toEqual([
      'user-temp',
      'dev-npm',
      'windows-update',
    ]);
    expect(hasil.rekomendasiCleaner?.[0]).toMatchObject({
      totalByte: 500_000_000,
      bisaDipilih: true,
      tercentangAwal: true,
    });
    expect(hasil.rekomendasiCleaner?.[1]).toMatchObject({
      status: 'opsional',
      tercentangAwal: false,
    });
    expect(hasil.rekomendasiCleaner?.[2]).toMatchObject({
      terkunci: true,
      bisaDipilih: false,
      tercentangAwal: false,
    });

    // Dokumen pribadi di luar output tool harus terbuang dan installer valid terpakai ukurannya
    expect(hasil.rekomendasiRecycleBin).toHaveLength(1);
    expect(hasil.rekomendasiRecycleBin?.[0]).toMatchObject({
      nama: 'setup-lama.exe',
      path: fileInstaller,
      bolehPindahRecycleBin: true,
      status: 'rekomendasi',
    });

    expect(hasil.saranStrukturFolder?.pathSumber).toBe(folderD);
    expect(hasil.saranStrukturFolder?.catatanKeamanan).toContain('baca-saja');
  });

  it('menjalankan fallback otomatis tanpa tools saat model OpenAI-compatible tidak mendukung function calling, serta mengklasifikasikan error offline/auth/rate-limit', async () => {
    const rootDir = buatTempDirUji('cleandows-ai-fallback-');
    const envPaths = buatEnvFixture(rootDir);

    const konfigOpenAi: KonfigAiInternal = {
      provider: 'openai-compatible',
      model: 'model-kecil',
      baseUrl: 'https://api.groq.com/openai/v1',
      sudahAdaApiKey: true,
      petunjukApiKey: '****9999',
      apiKey: 'gsk_RahasiaTestGroq9999',
    };

    let panggilan = 0;
    const fetchFallback = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      panggilan += 1;
      const bodyObj = JSON.parse(String(init?.body ?? '{}')) as { tools?: unknown };
      if (panggilan === 1) {
        expect(bodyObj.tools).toBeDefined();
        return new Response(
          JSON.stringify({ error: { message: 'Tools are not supported for this model' } }),
          { status: 400 },
        );
      }

      expect(bodyObj.tools).toBeUndefined();
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: JSON.stringify({
                  teksJawaban: 'Rekomendasi mode fallback siap ditinjau.',
                  rekomendasiCleaner: [
                    {
                      kategoriId: 'user-temp',
                      status: 'rekomendasi',
                      alasan: 'File temp user aman dihapus.',
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const hasilFallback = await kirimPesanAsistenAi(
      { pesan: 'Tolong cari sampah aman', riwayat: [] },
      {
        ambilKonfigInternal: async () => konfigOpenAi,
        fetchImpl: fetchFallback,
        envPaths,
        pindaiSemuaSampah: async () => ({
          browserAktif: [],
          totalByteSiapBersih: 1200,
          waktuScanMs: 5,
          dibatalkan: false,
          kategori: [
            {
              id: 'user-temp',
              nama: 'File Sementara User',
              deskripsi: 'Temp user',
              grup: 'aman-user',
              perluAdmin: false,
              terkunci: false,
              tercentangDefault: true,
              totalByte: 1200,
              jumlahFile: 3,
              pathTarget: [],
              sampelTerbesar: [],
            },
          ],
        }),
      },
    );

    expect(hasilFallback.berhasil).toBe(true);
    expect(hasilFallback.dipakaiFallback).toBe(true);
    expect(hasilFallback.rekomendasiCleaner?.[0]?.kategoriId).toBe('user-temp');

    // Uji klasifikasi error offline
    const hasilOffline = await ujiKoneksiAi({
      ambilKonfigInternal: async () => konfigOpenAi,
      fetchImpl: vi.fn().mockRejectedValue(Object.assign(new Error('fetch failed'), { code: 'ENOTFOUND' })) as unknown as typeof fetch,
    });
    expect(hasilOffline.berhasil).toBe(false);
    expect(hasilOffline.kodeError).toBe('offline');
    expect(hasilOffline.pesan).not.toContain('gsk_RahasiaTestGroq9999');

    // Uji klasifikasi error auth (401) tanpa membocorkan API key
    const hasilAuth = await ujiKoneksiAi({
      ambilKonfigInternal: async () => konfigOpenAi,
      fetchImpl: vi.fn(async () =>
        new Response('Invalid API key gsk_RahasiaTestGroq9999', { status: 401 }),
      ) as unknown as typeof fetch,
    });
    expect(hasilAuth.berhasil).toBe(false);
    expect(hasilAuth.kodeError).toBe('auth');
    expect(hasilAuth.pesan).not.toContain('gsk_RahasiaTestGroq9999');

    // Uji belum dikonfigurasi
    const hasilBelumKonfig = await kirimPesanAsistenAi(
      { pesan: 'Halo', riwayat: [] },
      {
        ambilKonfigInternal: async () => ({
          ...konfigOpenAi,
          sudahAdaApiKey: false,
          apiKey: null,
        }),
      },
    );
    expect(hasilBelumKonfig.berhasil).toBe(false);
    expect(hasilBelumKonfig.kodeError).toBe('belum-konfig');

    // Uji blokir HTTP redirect (anti-SSRF redirect bypass)
    const fetchRedirectMock = vi.fn(
      async (_url: RequestInfo | URL, _init?: RequestInit) =>
        new Response(null, { status: 302, headers: { Location: 'https://169.254.169.254/' } }),
    );
    const hasilRedirect = await ujiKoneksiAi({
      ambilKonfigInternal: async () => konfigOpenAi,
      fetchImpl: fetchRedirectMock as unknown as typeof fetch,
    });
    expect(hasilRedirect.berhasil).toBe(false);
    expect(hasilRedirect.pesan).toMatch(/redirect|pengalihan/i);
    expect(fetchRedirectMock).toHaveBeenCalledTimes(1);
    expect(fetchRedirectMock.mock.calls[0]?.[1]?.redirect).toBe('manual');

    // Uji timeout pada ringkasan_biang_kerok ikut membatalkan signal pindaiBiangKerokUmum
    let signalBiang: AbortSignal | undefined;
    let panggilanTimeout = 0;
    const fetchTimeoutBiang = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      panggilanTimeout += 1;
      if (panggilanTimeout === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  tool_calls: [
                    {
                      id: 'call_biang_timeout',
                      type: 'function',
                      function: {
                        name: 'ringkasan_biang_kerok',
                        arguments: JSON.stringify({ driveRoot: 'C:\\' }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      const bodyTeks = String(init?.body ?? '');
      expect(bodyTeks).toContain('batas waktu');
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: 'Pemindaian drive timeout dan sudah dihentikan.',
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const hasilTimeout = await kirimPesanAsistenAi(
      { pesan: 'Cek drive C', riwayat: [] },
      {
        ambilKonfigInternal: async () => konfigOpenAi,
        fetchImpl: fetchTimeoutBiang,
        envPaths,
        timeoutBiangKerokMs: 25,
        pindaiBiangKerokUmum: async (opsi) => {
          signalBiang = opsi.signal;
          return await new Promise((_resolve) => {
            // Biarkan menggantung hingga diputus timeout
          });
        },
      },
    );
    expect(hasilTimeout.berhasil).toBe(true);
    expect(signalBiang?.aborted).toBe(true);
  });

  it('menolak DNS SSRF, traversal <USER_PROFILE>, C:\\PROGRA~1, HTML 200 di ujiKoneksiAi, serta menormalisasi riwayat dan kuota rekomendasi', async () => {
    const rootDir = buatTempDirUji('cleandows-ai-hardening-');
    const envPaths = buatEnvFixture(rootDir);

    const konfigOpenAi: KonfigAiInternal = {
      provider: 'openai-compatible',
      model: 'gpt-4o-mini',
      baseUrl: 'https://api.openai.com/v1',
      sudahAdaApiKey: true,
      petunjukApiKey: '****5555',
      apiKey: 'sk-MockHardening5555',
    };

    const hasilDnsSsrf = await ujiKoneksiAi({
      ambilKonfigInternal: async () => konfigOpenAi,
      lookupHost: async () => ['127.0.0.1'],
      fetchImpl: vi.fn() as unknown as typeof fetch,
    });
    expect(hasilDnsSsrf.berhasil).toBe(false);
    expect(hasilDnsSsrf.pesan).toMatch(/IP lokal|privat/i);

    const hasilHtml200 = await ujiKoneksiAi({
      ambilKonfigInternal: async () => konfigOpenAi,
      fetchImpl: vi.fn(async () => new Response('<html>Login</html>', { status: 200 })) as unknown as typeof fetch,
    });
    expect(hasilHtml200.berhasil).toBe(false);
    expect(hasilHtml200.pesan).toMatch(/JSON/i);

    // Traversal <USER_PROFILE>\.. serta inspeksi C:\Users harus diblokir
    fs.mkdirSync(envPaths.userProfile, { recursive: true });
    await expect(
      inspeksiStrukturFolderAman({ targetPath: '<USER_PROFILE>\\..', envPaths }),
    ).rejects.toThrow(/traversal/i);
    await expect(
      inspeksiStrukturFolderAman({ targetPath: path.dirname(envPaths.userProfile), envPaths }),
    ).rejects.toThrow();

    if (fs.existsSync('C:\\PROGRA~1')) {
      await expect(
        inspeksiStrukturFolderAman({ targetPath: 'C:\\PROGRA~1', envPaths }),
      ).rejects.toThrow();
    }

    // Uji normalisasi riwayat (awalan asisten & user berturut-turut) + kuota sajikan_rekomendasi_cleandows setelah 6 tool baca + array content
    let callsCount = 0;
    const fetchKuota = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      callsCount += 1;
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        messages: Array<{ role: string; content: unknown }>;
      };
      if (callsCount === 1) {
        const peranRiwayat = body.messages.map((m) => m.role);
        expect(peranRiwayat).toEqual(['system', 'user', 'assistant', 'user']);
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  tool_calls: Array.from({ length: 6 }, (_, idx) => ({
                    id: `call_read_${idx}`,
                    type: 'function',
                    function: { name: 'daftar_drive_lokal', arguments: '{}' },
                  })),
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (callsCount === 2) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  tool_calls: [
                    {
                      id: 'call_present',
                      type: 'function',
                      function: {
                        name: 'sajikan_rekomendasi_cleandows',
                        arguments: JSON.stringify({
                          teksJawaban: 'Ringkasan tersedia setelah 6 pembacaan.',
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: [{ type: 'text', text: 'Jawaban blok teks array berhasil dibaca.' }],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const hasilNormalisasi = await kirimPesanAsistenAi(
      {
        pesan: 'Analisis lengkap',
        riwayat: [
          { peran: 'asisten', teks: 'Salam pembuka yatim' },
          { peran: 'user', teks: 'Tanya 1' },
          { peran: 'asisten', teks: 'Jawab 1' },
          { peran: 'user', teks: 'Tanya gagal sebelumnya' },
        ],
      },
      {
        ambilKonfigInternal: async () => konfigOpenAi,
        fetchImpl: fetchKuota,
        envPaths,
        daftarDriveLokal: async () => [],
      },
    );
    expect(hasilNormalisasi.berhasil).toBe(true);
    expect(hasilNormalisasi.teksJawaban).toBe('Jawaban blok teks array berhasil dibaca.');
    expect(hasilNormalisasi.toolDipanggil).toContain('sajikan_rekomendasi_cleandows');

    // Uji Gemini SAFETY block mengembalikan error bukan sukses palsu
    const hasilSafety = await kirimPesanAsistenAi(
      { pesan: 'Tes safety', riwayat: [] },
      {
        ambilKonfigInternal: async () => ({
          ...konfigOpenAi,
          provider: 'gemini',
          model: 'gemini-2.5-flash',
        }),
        fetchImpl: vi.fn(
          async () =>
            new Response(
              JSON.stringify({ candidates: [{ finishReason: 'SAFETY' }] }),
              { status: 200 },
            ),
        ) as unknown as typeof fetch,
      },
    );
    expect(hasilSafety.berhasil).toBe(false);
    expect(hasilSafety.teksJawaban).toContain('SAFETY');

    // Uji regex fallback drive pada format "D: penuh" tanpa backslash
    let pathInspeksiFallback: string | undefined;
    const hasilFallbackDrive = await kirimPesanAsistenAi(
      { pesan: 'Drive D: penuh tolong cek biang keroknya', riwayat: [] },
      {
        ambilKonfigInternal: async () => konfigOpenAi,
        envPaths,
        pindaiBiangKerokUmum: async (opsi) => {
          pathInspeksiFallback = opsi.driveRoot;
          return { fileSistem: [], topAppData: [], installerDownloads: [] };
        },
        fetchImpl: vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
          const bodyObj = JSON.parse(String(init?.body ?? '{}')) as { tools?: unknown };
          if (bodyObj.tools) {
            return new Response(
              JSON.stringify({ error: { message: 'Tools are not supported' } }),
              { status: 400 },
            );
          }
          return new Response(
            JSON.stringify({
              choices: [{ message: { role: 'assistant', content: 'Selesai dianalisis.' } }],
            }),
            { status: 200 },
          );
        }) as unknown as typeof fetch,
      },
    );
    expect(hasilFallbackDrive.berhasil).toBe(true);
    expect(hasilFallbackDrive.dipakaiFallback).toBe(true);
    expect(pathInspeksiFallback).toBe('D:\\');

    // Uji R1 (traversal rekomendasiRecycleBin di fallback & sajikan_rekomendasi), R2 (HTTP 200 null), R3 (abort saat fallback), R4.1 (TLS cause), R4.3 (dot-dir anak)
    const dirDotClaude = path.join(envPaths.userProfile, '.claude', 'projects');
    buatFileUkuranCepat(path.join(dirDotClaude, 'backup.zip'), 0, 'abc');
    await expect(
      inspeksiStrukturFolderAman({ targetPath: '<USER_PROFILE>\\.claude\\projects', envPaths }),
    ).rejects.toThrow();
    expect(
      (await bolehDirekomendasikanAiRecycleBin(path.join(dirDotClaude, 'backup.zip'), envPaths))
        .boleh,
    ).toBe(false);

    const hasilNullJson = await kirimPesanAsistenAi(
      { pesan: 'Tes null', riwayat: [] },
      {
        ambilKonfigInternal: async () => konfigOpenAi,
        fetchImpl: vi.fn(async () => new Response('null', { status: 200 })) as unknown as typeof fetch,
      },
    );
    expect(hasilNullJson.berhasil).toBe(false);
    expect(hasilNullJson.kodeError).toBe('gagal');

    const hasilTlsCause = await ujiKoneksiAi({
      ambilKonfigInternal: async () => konfigOpenAi,
      fetchImpl: vi.fn().mockRejectedValue(
        Object.assign(new Error('fetch failed'), {
          cause: Object.assign(new Error('unable to get local issuer certificate'), {
            code: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
          }),
        }),
      ) as unknown as typeof fetch,
    });
    expect(hasilTlsCause.berhasil).toBe(false);
    expect(hasilTlsCause.kodeError).toBe('gagal');
    expect(hasilTlsCause.pesan).toContain('UNABLE_TO_GET_ISSUER_CERT_LOCALLY');

    const controllerAbortFallback = new AbortController();
    const hasilAbortSaatFallback = await kirimPesanAsistenAi(
      { pesan: 'Tes abort fallback', riwayat: [], signal: controllerAbortFallback.signal },
      {
        ambilKonfigInternal: async () => konfigOpenAi,
        fetchImpl: vi.fn(async () => {
          controllerAbortFallback.abort();
          return new Response(
            JSON.stringify({ error: { message: 'Tools are not supported' } }),
            { status: 400 },
          );
        }) as unknown as typeof fetch,
      },
    );
    expect(hasilAbortSaatFallback.berhasil).toBe(false);
    expect(hasilAbortSaatFallback.kodeError).toBe('dibatalkan');

    // JSON teks dengan rekomendasiRecycleBin traversal tidak boleh melempar unhandled rejection
    const hasilTraversalFallback = await kirimPesanAsistenAi(
      { pesan: 'Tes fallback json', riwayat: [] },
      {
        ambilKonfigInternal: async () => konfigOpenAi,
        envPaths,
        fetchImpl: vi.fn(async () =>
          new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: JSON.stringify({
                      teksJawaban: 'Aman',
                      rekomendasiRecycleBin: [
                        { path: '<USER_PROFILE>\\..\\rahasia.zip', status: 'rekomendasi', alasan: 'Uji' },
                      ],
                    }),
                  },
                },
              ],
            }),
            { status: 200 },
          ),
        ) as unknown as typeof fetch,
      },
    );
    expect(hasilTraversalFallback.berhasil).toBe(true);
  });
});
