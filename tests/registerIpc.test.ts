import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CHANNEL_IPC as CHANNEL_IPC_SHARED } from '../shared/channelIpc';
import type {
  HasilDetektifStorage,
  HasilPesanAi,
  HasilRelaunchAdmin,
  HasilScanVirus,
  InfoDrive,
  KategoriSampahId,
  ProgressScan,
  RingkasanBersihSampah,
  RingkasanScanSampah,
  SumberStartup,
} from '../shared/types';
import {
  CHANNEL_IPC,
  daftarHandlerIpc,
  type IpcMainLike,
  type IpcServices,
} from '../electron/main/registerIpc';

type HandlerUji = (event: unknown, ...args: unknown[]) => unknown;

function buatHarnessIpc(override?: Partial<IpcServices>) {
  const handlers = new Map<string, HandlerUji>();
  const ipcMain: IpcMainLike = {
    handle(channel, listener) {
      handlers.set(channel, listener as HandlerUji);
    },
  };

  const mockDriveC: InfoDrive = {
    huruf: 'C',
    root: 'C:\\',
    label: 'Windows',
    totalByte: 500_000,
    terpakaiByte: 200_000,
    bebasByte: 300_000,
  };

  const hasilScanDefault: RingkasanScanSampah = {
    kategori: [],
    browserAktif: [],
    totalByteSiapBersih: 0,
    waktuScanMs: 12,
    dibatalkan: false,
  };

  const hasilBersihDefault: RingkasanBersihSampah = {
    hasilPerKategori: [],
    totalDibebaskanByte: 0,
    totalFileDihapus: 0,
    totalFileDilewati: 0,
  };

  const biangKerokDefault: HasilDetektifStorage['biangKerok'] = {
    fileSistem: [],
    topAppData: [],
    installerDownloads: [],
  };

  const pohonDefault: HasilDetektifStorage['pohonRoot'] = {
    nama: 'C:\\',
    path: 'C:\\',
    ukuranByte: 0,
    apakahFolder: true,
    aksesDitolak: false,
    bolehPindahRecycleBin: false,
    anak: [],
  };

  const deps: IpcServices = {
    cekStatusAdmin: vi.fn(async () => ({ isAdmin: false, username: 'PC\\Rafly' })),
    mintaModeAdmin: vi.fn(async () => ({
      status: 'diluncurkan' as const,
      pesan: 'Cleandows sedang dibuka ulang dalam Mode Admin.',
    })),
    reacquireSingleInstanceLock: vi.fn(() => true),
    ambilSelfPids: vi.fn(() => new Set([101, 202])),
    pindaiSemuaSampah: vi.fn(async () => hasilScanDefault),
    bersihkanKategoriTerpilih: vi.fn(async () => hasilBersihDefault),
    daftarDriveLokal: vi.fn(async () => [mockDriveC]),
    pindaiBiangKerokUmum: vi.fn(async () => biangKerokDefault),
    pindaiPohonStorage: vi.fn(async () => pohonDefault),
    bukaItemDiExplorer: vi.fn(async () => {}),
    pindahItemKeRecycleBin: vi.fn(async () => ({ berhasil: true })),
    ambilSnapshotRam: vi.fn(async () => ({
      infoRam: {
        totalByte: 1000,
        terpakaiByte: 400,
        tersediaByte: 600,
        persentaseTerpakai: 40,
      },
      daftarGrup: [],
    })),
    tutupAplikasiAman: vi.fn(async () => ({
      status: 'ditutup' as const,
      pesan: 'Aplikasi berhasil ditutup.',
    })),
    daftarAplikasiStartup: vi.fn(async () => []),
    ubahStatusStartup: vi.fn(async () => ({ berhasil: true })),
    virusStatus: vi.fn(async () => ({
      bisaScan: true,
      realTimeAktif: true,
      umurDatabaseHari: 0,
      databaseDiperbaruiPadaMs: null,
      scanTerakhirPadaMs: null,
      pengecualian: null,
    })),
    virusPerbarui: vi.fn(async () => ({ berhasil: true, pesan: 'OK' })),
    virusPilihFolder: vi.fn(async () => 'D:\\Unduhan'),
    virusScan: vi.fn(async (opsi) => ({
      jenis: opsi.jenis,
      status: 'bersih' as const,
      pesan: 'OK',
      durasiMs: 1,
    })),
    virusDaftarAncaman: vi.fn(async () => []),
    virusTangani: vi.fn(async () => ({ berhasil: true, sisaAktif: 0, pesan: 'OK' })),
    aiAmbilKonfig: vi.fn(async () => ({
      provider: 'gemini' as const,
      model: 'gemini-2.5-flash',
      baseUrl: 'https://generativelanguage.googleapis.com',
      sudahAdaApiKey: false,
    })),
    aiSimpanKonfig: vi.fn(async (input) => ({
      provider: input.provider,
      model: input.model,
      baseUrl: input.baseUrl ?? 'https://generativelanguage.googleapis.com',
      sudahAdaApiKey: Boolean(input.apiKey),
    })),
    aiUjiKoneksi: vi.fn(async () => ({ berhasil: true, pesan: 'OK' })),
    aiKirimPesan: vi.fn(async () => ({ berhasil: true, teksJawaban: 'Siap membantu.' })),
    ...override,
  };

  daftarHandlerIpc(ipcMain, deps);

  const send = vi.fn();
  const fakeEvent = {
    sender: {
      send,
      isDestroyed: () => false,
    },
  };

  const invoke = async (channel: string, ...args: unknown[]) => {
    const handler = handlers.get(channel);
    if (!handler) {
      throw new Error(`Handler tidak terdaftar: ${channel}`);
    }
    return handler(fakeEvent, ...args);
  };

  return { handlers, deps, send, invoke };
}

const KONFIRMASI_ANCAMAN = [{ id: '2147519003', jalur: ['C:\\Uji\\eicar.com'] }];

describe('registerIpc', () => {
  it('mendaftarkan seluruh 23 channel allowlist dan mengembalikan status awal', async () => {
    const { handlers, invoke } = buatHarnessIpc();
    expect(handlers.size).toBe(23);

    const status = await invoke(CHANNEL_IPC.ambilStatusAwal);
    expect(status).toEqual({
      modeAdmin: { isAdmin: false, username: 'PC\\Rafly' },
      driveC: {
        huruf: 'C',
        root: 'C:\\',
        label: 'Windows',
        totalByte: 500_000,
        terpakaiByte: 200_000,
        bebasByte: 300_000,
      },
    });
  });

  it('mengembalikan driveC null saat daftarDriveLokal gagal', async () => {
    const { invoke } = buatHarnessIpc({
      daftarDriveLokal: vi.fn(async () => {
        throw new Error('drive gagal dibaca');
      }),
    });

    const status = await invoke(CHANNEL_IPC.ambilStatusAwal);
    expect(status).toEqual({
      modeAdmin: { isAdmin: false, username: 'PC\\Rafly' },
      driveC: null,
    });
  });

  it('cleaner:bersihkan menolak payload non-array, kosong, atau kategoriId ilegal tanpa memanggil service', async () => {
    const { deps, invoke } = buatHarnessIpc();

    const daftarPayloadIlegal: unknown[] = [
      undefined,
      null,
      'user-temp',
      {},
      [],
      ['../etc'],
      ['arbitrary-id'],
      ['__proto__'],
      ['toString'],
      ['user-temp', 'ilegal'],
      [123],
    ];

    for (const payload of daftarPayloadIlegal) {
      await expect(invoke(CHANNEL_IPC.bersihkanSampah, payload)).rejects.toThrow();
    }

    expect(deps.bersihkanKategoriTerpilih).not.toHaveBeenCalled();
  });

  it('cleaner:bersihkan meneruskan kategoriId valid dan mengirim event progressBersih', async () => {
    const progressContoh: ProgressScan = {
      tahap: 'aman-user',
      labelAktif: 'File Sementara User',
      persen: 50,
    };
    const { deps, send, invoke } = buatHarnessIpc({
      cekStatusAdmin: vi.fn(async () => ({ isAdmin: true, username: 'PC\\Admin' })),
      bersihkanKategoriTerpilih: vi.fn(async (opsi) => {
        opsi.onProgress?.(progressContoh);
        return {
          hasilPerKategori: [],
          totalDibebaskanByte: 1024,
          totalFileDihapus: 2,
          totalFileDilewati: 0,
        };
      }),
    });

    const idsValid: KategoriSampahId[] = ['user-temp', 'dev-vscode'];
    const hasil = await invoke(CHANNEL_IPC.bersihkanSampah, idsValid);

    expect(hasil).toMatchObject({ totalDibebaskanByte: 1024, totalFileDihapus: 2 });
    expect(deps.bersihkanKategoriTerpilih).toHaveBeenCalledWith(
      expect.objectContaining({
        kategoriIds: ['user-temp', 'dev-vscode'],
        isAdmin: true,
        signal: expect.any(AbortSignal),
      }),
    );
    expect(send).toHaveBeenCalledWith(CHANNEL_IPC.progressBersih, {
      ...progressContoh,
      scope: 'cleaner',
    });
  });

  it('detektif:pindahRecycleBin dan detektif:bukaExplorer menolak payload tidak sah serta meneruskan penolakan guard', async () => {
    const { deps, invoke } = buatHarnessIpc({
      pindahItemKeRecycleBin: vi.fn(async () => ({
        berhasil: false,
        alasan: 'File sistem Windows tidak boleh dipindahkan ke Recycle Bin.',
      })),
    });

    const pathIlegal: unknown[] = [
      undefined,
      null,
      42,
      '',
      '   ',
      'sub\\file.txt',
      '../file.txt',
      'C:relatif.txt',
      'C:\\file\0.txt',
      'C:\\file\r.txt',
      'C:\\file\n.txt',
      'C:\\Downloads\\file.exe\r\n',
      'C:\\Downloads\\file.exe:ads',
      'C:\\Downloads\\file.exe::$DATA',
      '\\\\server\\share\\x',
      '\\/server/share/x',
      '//server/share/x',
      'C:\\folder\\..\\Windows\\System32\\cmd.exe',
    ];

    for (const target of pathIlegal) {
      await expect(invoke(CHANNEL_IPC.pindahRecycleBin, target)).rejects.toThrow();
      await expect(invoke(CHANNEL_IPC.bukaExplorer, target)).rejects.toThrow();
    }

    expect(deps.pindahItemKeRecycleBin).not.toHaveBeenCalled();
    expect(deps.bukaItemDiExplorer).not.toHaveBeenCalled();

    const hasilTolak = await invoke(
      CHANNEL_IPC.pindahRecycleBin,
      'C:\\Windows\\System32\\cmd.exe',
    );
    expect(hasilTolak).toEqual({
      berhasil: false,
      alasan: 'File sistem Windows tidak boleh dipindahkan ke Recycle Bin.',
    });

    await invoke(CHANNEL_IPC.bukaExplorer, 'D:\\Downloads\\arsip.zip');
    expect(deps.bukaItemDiExplorer).toHaveBeenCalledWith('D:\\Downloads\\arsip.zip');
  });

  it('detektif:scan menolak driveRoot kosong/UNC/relatif dan meneruskan AbortSignal saat valid', async () => {
    const progressContoh: ProgressScan = {
      tahap: 'pohon-storage',
      labelAktif: 'C:\\Users',
      terhitungByte: 512,
    };
    const { deps, send, invoke } = buatHarnessIpc({
      pindaiPohonStorage: vi.fn(async (opsi) => {
        opsi.onProgress?.(progressContoh);
        return {
          nama: 'C:\\',
          path: 'C:\\',
          ukuranByte: 512,
          apakahFolder: true,
          aksesDitolak: false,
          bolehPindahRecycleBin: false,
          anak: [],
        };
      }),
    });

    const driveIlegal: unknown[] = [
      '',
      '   ',
      null,
      'sub\\dir',
      'C:\\Users',
      'C:\\\0',
      '\\\\server\\share',
      '\\/server/share',
      '//server/share',
      '../C:',
    ];

    for (const drive of driveIlegal) {
      await expect(invoke(CHANNEL_IPC.scanDetektifStorage, drive)).rejects.toThrow();
    }

    expect(deps.pindaiBiangKerokUmum).not.toHaveBeenCalled();
    expect(deps.pindaiPohonStorage).not.toHaveBeenCalled();

    const hasil = await invoke(CHANNEL_IPC.scanDetektifStorage, 'd:/');
    expect(hasil).toMatchObject({
      driveRoot: 'D:\\',
      dibatalkan: false,
    });
    expect(deps.pindaiBiangKerokUmum).toHaveBeenCalledWith({
      driveRoot: 'D:\\',
      pohonTerpindai: expect.objectContaining({
        path: 'C:\\',
        ukuranByte: 512,
      }),
      signal: expect.any(AbortSignal),
      onProgress: expect.any(Function),
    });
    expect(deps.pindaiPohonStorage).toHaveBeenCalledWith(
      expect.objectContaining({
        rootPath: 'D:\\',
        signal: expect.any(AbortSignal),
      }),
    );
    expect(send).toHaveBeenCalledWith(CHANNEL_IPC.progressScan, {
      ...progressContoh,
      scope: 'detektif',
    });
  });

  it('detektif:scan menerima array drive valid secara berurutan, menduplikasi-cek drive, dan menggabungkan hasil', async () => {
    const urutan: string[] = [];
    const { deps, send, invoke } = buatHarnessIpc({
      daftarDriveLokal: vi.fn(async () => [
        {
          huruf: 'C',
          root: 'C:\\',
          label: 'Windows',
          totalByte: 500_000,
          terpakaiByte: 200_000,
          bebasByte: 300_000,
        },
        {
          huruf: 'D',
          root: 'D:\\',
          label: 'Data',
          totalByte: 1_000_000,
          terpakaiByte: 600_000,
          bebasByte: 400_000,
        },
      ]),
      pindaiPohonStorage: vi.fn(async (opsi) => {
        urutan.push(`pohon:${opsi.rootPath}`);
        opsi.onProgress?.({
          tahap: 'pohon-storage',
          labelAktif: `${opsi.rootPath}Folder`,
          persen: 50,
          terhitungByte: 1000,
        });
        return {
          nama: opsi.rootPath,
          path: opsi.rootPath,
          ukuranByte: opsi.rootPath === 'D:\\' ? 4000 : 2000,
          apakahFolder: true,
          aksesDitolak: false,
          bolehPindahRecycleBin: false,
          anak: [],
        };
      }),
      pindaiBiangKerokUmum: vi.fn(async (opsi) => {
        urutan.push(`biang:${opsi.driveRoot}`);
        return { fileSistem: [], topAppData: [], installerDownloads: [] };
      }),
    });

    const hasil = await invoke(CHANNEL_IPC.scanDetektifStorage, ['c:/', 'D:\\', 'C:\\']);
    expect(urutan).toEqual(['pohon:C:\\', 'biang:C:\\', 'pohon:D:\\', 'biang:D:\\']);
    expect(deps.pindaiPohonStorage).toHaveBeenCalledTimes(2);
    expect(hasil).toMatchObject({
      driveRoot: 'C:\\, D:\\',
      driveRoots: ['C:\\', 'D:\\'],
      dibatalkan: false,
      pohonRoot: {
        nama: 'Semua Drive Terpilih (C:, D:)',
        ukuranByte: 6000,
      },
    });
    expect(send).toHaveBeenCalledWith(
      CHANNEL_IPC.progressScan,
      expect.objectContaining({
        scope: 'detektif',
      }),
    );
  });

  it('detektif:scan menolak array drive kosong, sparse array, atau elemen tidak valid tanpa memanggil service', async () => {
    const { deps, invoke } = buatHarnessIpc();
    const arraySparse: unknown[] = [];
    arraySparse[1] = 'C:\\';

    const daftarPayloadIlegal: unknown[] = [
      [],
      arraySparse,
      ['C:\\', '\\\\server\\share'],
      ['C:\\', 'D:\\Sub'],
      [null],
      {},
    ];

    for (const payload of daftarPayloadIlegal) {
      await expect(invoke(CHANNEL_IPC.scanDetektifStorage, payload)).rejects.toThrow();
    }

    expect(deps.pindaiPohonStorage).not.toHaveBeenCalled();
    expect(deps.pindaiBiangKerokUmum).not.toHaveBeenCalled();
  });

  it('app:batalkanOperasi membatalkan detektif:scan multi-drive sebelum drive kedua dimulai', async () => {
    let selesaikanDrivePertama: (() => void) | undefined;
    const driveDipindai: string[] = [];

    const { invoke } = buatHarnessIpc({
      pindaiPohonStorage: vi.fn((opsi) => {
        driveDipindai.push(opsi.rootPath);
        if (opsi.rootPath === 'C:\\') {
          return new Promise<HasilDetektifStorage['pohonRoot']>((resolve) => {
            selesaikanDrivePertama = () =>
              resolve({
                nama: 'C:\\',
                path: 'C:\\',
                ukuranByte: 1024,
                apakahFolder: true,
                aksesDitolak: false,
                bolehPindahRecycleBin: false,
                anak: [],
              });
          });
        }
        return Promise.resolve({
          nama: opsi.rootPath,
          path: opsi.rootPath,
          ukuranByte: 2048,
          apakahFolder: true,
          aksesDitolak: false,
          bolehPindahRecycleBin: false,
          anak: [],
        });
      }),
    });

    const janjiScan = invoke(CHANNEL_IPC.scanDetektifStorage, ['C:\\', 'D:\\']);
    await vi.waitFor(() => expect(selesaikanDrivePertama).toBeDefined());

    await invoke(CHANNEL_IPC.batalkanOperasi, 'detektif');
    selesaikanDrivePertama?.();

    const hasil = await janjiScan;
    expect(driveDipindai).toEqual(['C:\\']);
    expect(hasil).toMatchObject({
      dibatalkan: true,
      pohonRoot: {
        ukuranByte: 1024,
      },
    });
  });

  it('ram:tutupAplikasi menolak pids kosong/negatif/desimal/sparse/tak aman/non-array atau mode tidak valid', async () => {
    const { deps, invoke } = buatHarnessIpc();

    const pidsSparse: unknown[] = [];
    pidsSparse[1] = 1234;

    const kasusIlegal: Array<[unknown, unknown]> = [
      [[], 'halus'],
      [[-1], 'halus'],
      [[0], 'halus'],
      [[12.5], 'halus'],
      [[1e20], 'halus'],
      [pidsSparse, 'halus'],
      [new Array(2), 'halus'],
      [['123'], 'halus'],
      [null, 'halus'],
      [123, 'halus'],
      [[1234], 'bunuh'],
      [[1234], undefined],
      [[1234, Number.NaN], 'paksa'],
    ];

    for (const [pids, mode] of kasusIlegal) {
      await expect(invoke(CHANNEL_IPC.tutupAplikasi, pids, mode)).rejects.toThrow();
    }

    expect(deps.tutupAplikasiAman).not.toHaveBeenCalled();

    const hasil = await invoke(CHANNEL_IPC.tutupAplikasi, [1234, 5678], 'paksa');
    expect(hasil).toEqual({ status: 'ditutup', pesan: 'Aplikasi berhasil ditutup.' });
    expect(deps.tutupAplikasiAman).toHaveBeenCalledWith({
      pids: [1234, 5678],
      mode: 'paksa',
      selfPids: new Set([101, 202]),
    });

    await expect(invoke(CHANNEL_IPC.tutupAplikasi, [1234], 'paksa', '   ')).rejects.toThrow();
    await expect(invoke(CHANNEL_IPC.tutupAplikasi, [1234], 'paksa', 'app\0nama')).rejects.toThrow();
    await invoke(CHANNEL_IPC.tutupAplikasi, [9001], 'halus', 'chrome');
    expect(deps.tutupAplikasiAman).toHaveBeenLastCalledWith({
      pids: [9001],
      mode: 'halus',
      namaAplikasiDiharapkan: 'chrome',
      selfPids: new Set([101, 202]),
    });
  });

  it('startup:ubahStatus menolak sumber di luar SumberStartup, namaNilai kosong, atau aktif non-boolean', async () => {
    const { deps, invoke } = buatHarnessIpc();

    const kasusIlegal: unknown[] = [
      null,
      'invalid',
      [],
      { id: '1', sumber: 'toString', namaNilai: 'App', aktif: true },
      { id: '1', sumber: '__proto__', namaNilai: 'App', aktif: true },
      { id: '1', sumber: 'unknown', namaNilai: 'App', aktif: true },
      { id: '1', sumber: 'hkcu-run', namaNilai: '', aktif: true },
      { id: '1', sumber: 'hkcu-run', namaNilai: '   ', aktif: true },
      { id: '1', sumber: 'hkcu-run', namaNilai: 'App\0Name', aktif: true },
      { id: '1', sumber: 'hkcu-run', namaNilai: 'App\r\nName', aktif: true },
      { id: '1\n', sumber: 'hkcu-run', namaNilai: 'App', aktif: true },
      { id: '1\0', sumber: 'hkcu-run', namaNilai: 'App', aktif: true },
      { id: '1', sumber: 'hkcu-run', namaNilai: 123, aktif: true },
      { id: '1', sumber: 'hkcu-run', namaNilai: 'App', aktif: 'true' },
      { id: '1', sumber: 'hkcu-run', namaNilai: 'App', aktif: 1 },
      { id: 99, sumber: 'hkcu-run', namaNilai: 'App', aktif: true },
    ];

    for (const payload of kasusIlegal) {
      await expect(invoke(CHANNEL_IPC.ubahStatusStartup, payload)).rejects.toThrow();
    }

    expect(deps.ubahStatusStartup).not.toHaveBeenCalled();

    const sumberValid: SumberStartup = 'hkcu-run';
    const hasil = await invoke(CHANNEL_IPC.ubahStatusStartup, {
      id: 'hkcu-run:OneDrive',
      sumber: sumberValid,
      namaNilai: 'OneDrive',
      aktif: false,
    });
    expect(hasil).toEqual({ berhasil: true });
    expect(deps.ubahStatusStartup).toHaveBeenCalledWith({
      id: 'hkcu-run:OneDrive',
      sumber: 'hkcu-run',
      namaNilai: 'OneDrive',
      aktif: false,
      isAdmin: false,
    });
  });

  it('app:batalkanOperasi memicu AbortSignal pada operasi cleaner:scan dan detektif:scan yang sedang berjalan', async () => {
    let signalCleaner: AbortSignal | undefined;
    let selesaikanCleaner: (() => void) | undefined;

    let signalDetektif: AbortSignal | undefined;
    let selesaikanDetektif: (() => void) | undefined;

    const { invoke } = buatHarnessIpc({
      pindaiSemuaSampah: vi.fn(
        (opsi) =>
          new Promise<RingkasanScanSampah>((resolve) => {
            signalCleaner = opsi.signal;
            selesaikanCleaner = () =>
              resolve({
                kategori: [],
                browserAktif: [],
                totalByteSiapBersih: 0,
                waktuScanMs: 5,
                dibatalkan: Boolean(opsi.signal?.aborted),
              });
          }),
      ),
      pindaiBiangKerokUmum: vi.fn(
        (opsi) =>
          new Promise<HasilDetektifStorage['biangKerok']>((resolve) => {
            signalDetektif = opsi.signal;
            selesaikanDetektif = () =>
              resolve({ fileSistem: [], topAppData: [], installerDownloads: [] });
          }),
      ),
    });

    const janjiCleaner = invoke(CHANNEL_IPC.scanSampah);
    await vi.waitFor(() => expect(signalCleaner).toBeDefined());
    expect(signalCleaner?.aborted).toBe(false);

    const janjiDetektif = invoke(CHANNEL_IPC.scanDetektifStorage, 'C:\\');
    await vi.waitFor(() => expect(signalDetektif).toBeDefined());
    expect(signalDetektif?.aborted).toBe(false);

    // Pembatalan scope cleaner hanya menghentikan cleaner tanpa membatalkan detektif yang berjalan bersamaan
    await invoke(CHANNEL_IPC.batalkanOperasi, 'cleaner');
    expect(signalCleaner?.aborted).toBe(true);
    expect(signalDetektif?.aborted).toBe(false);
    selesaikanCleaner?.();
    await expect(janjiCleaner).resolves.toMatchObject({ dibatalkan: true });

    await expect(invoke(CHANNEL_IPC.batalkanOperasi, 'scope-palsu')).rejects.toThrow();
    await invoke(CHANNEL_IPC.batalkanOperasi, 'detektif');
    expect(signalDetektif?.aborted).toBe(true);
    selesaikanDetektif?.();
    await expect(janjiDetektif).resolves.toMatchObject({ dibatalkan: true });
  });

  it('app:mintaModeAdmin memanggil reacquireSingleInstanceLock hanya saat status bukan diluncurkan', async () => {
    const skenarioGagal = buatHarnessIpc({
      mintaModeAdmin: vi.fn(async () => ({
        status: 'dibatalkan' as const,
        pesan: 'Mode Admin dibatalkan.',
      })),
    });
    const hasilBatal = await skenarioGagal.invoke(CHANNEL_IPC.mintaModeAdmin);
    expect(hasilBatal).toMatchObject({ status: 'dibatalkan' });
    expect(skenarioGagal.deps.reacquireSingleInstanceLock).toHaveBeenCalledTimes(1);

    const skenarioError = buatHarnessIpc({
      mintaModeAdmin: vi.fn(async () => ({
        status: 'gagal' as const,
        pesan: 'Gagal meluncurkan.',
      })),
    });
    await skenarioError.invoke(CHANNEL_IPC.mintaModeAdmin);
    expect(skenarioError.deps.reacquireSingleInstanceLock).toHaveBeenCalledTimes(1);

    const skenarioSukses = buatHarnessIpc({
      mintaModeAdmin: vi.fn(async () => ({
        status: 'diluncurkan' as const,
        pesan: 'Cleandows sedang dibuka ulang dalam Mode Admin.',
      })),
    });
    await skenarioSukses.invoke(CHANNEL_IPC.mintaModeAdmin);
    expect(skenarioSukses.deps.reacquireSingleInstanceLock).not.toHaveBeenCalled();
  });

  it('meneruskan selfPids ke ram:ambilSnapshot dan status isAdmin ke startup:daftar', async () => {
    const { deps, invoke } = buatHarnessIpc({
      cekStatusAdmin: vi.fn(async () => ({ isAdmin: true, username: 'PC\\Admin' })),
    });

    await invoke(CHANNEL_IPC.ambilSnapshotRam);
    expect(deps.ambilSnapshotRam).toHaveBeenCalledWith({
      selfPids: new Set([101, 202]),
    });

    await invoke(CHANNEL_IPC.daftarStartup);
    expect(deps.daftarAplikasiStartup).toHaveBeenCalledWith({ isAdmin: true });
  });

  it('signalAplikasi ikut membatalkan operasi aktif saat aplikasi ditutup', async () => {
    const batalAplikasi = new AbortController();
    let signalOperasi: AbortSignal | undefined;
    let selesaikan: (() => void) | undefined;

    const { invoke } = buatHarnessIpc({
      signalAplikasi: batalAplikasi.signal,
      pindaiSemuaSampah: vi.fn(
        (opsi) =>
          new Promise<RingkasanScanSampah>((resolve) => {
            signalOperasi = opsi.signal;
            selesaikan = () =>
              resolve({
                kategori: [],
                browserAktif: [],
                totalByteSiapBersih: 0,
                waktuScanMs: 1,
                dibatalkan: Boolean(opsi.signal?.aborted),
              });
          }),
      ),
    });

    const janji = invoke(CHANNEL_IPC.scanSampah);
    await vi.waitFor(() => expect(signalOperasi).toBeDefined());
    batalAplikasi.abort();
    expect(signalOperasi?.aborted).toBe(true);
    selesaikan?.();
    await expect(janji).resolves.toMatchObject({ dibatalkan: true });
  });

  it('menyertakan scope pada progress, menahan event pasca-abort, menunggu tugas lama, dan menjaga guard UAC in-flight', async () => {
    const urutan: string[] = [];
    let selesaikanPertama: (() => void) | undefined;
    let panggilKe = 0;

    const { send, invoke } = buatHarnessIpc({
      pindaiSemuaSampah: vi.fn(
        (opsi) =>
          new Promise<RingkasanScanSampah>((resolve) => {
            panggilKe += 1;
            const nomor = panggilKe;
            urutan.push(`mulai-${nomor}`);
            if (nomor === 1) {
              opsi.onProgress?.({ tahap: 'aman-user', labelAktif: 'Temp', persen: 10 });
              selesaikanPertama = () => {
                urutan.push('selesai-1');
                opsi.onProgress?.({ tahap: 'aman-user', labelAktif: 'Basi', persen: 99 });
                resolve({
                  kategori: [],
                  browserAktif: [],
                  totalByteSiapBersih: 0,
                  waktuScanMs: 1,
                  dibatalkan: Boolean(opsi.signal?.aborted),
                });
              };
            } else {
              resolve({
                kategori: [],
                browserAktif: [],
                totalByteSiapBersih: 0,
                waktuScanMs: 1,
                dibatalkan: false,
              });
            }
          }),
      ),
      mintaModeAdmin: vi.fn(
        () =>
          new Promise<HasilRelaunchAdmin>((resolve) => {
            setTimeout(() => resolve({ status: 'dibatalkan', pesan: 'Batal' }), 20);
          }),
      ),
    });

    const j1 = invoke(CHANNEL_IPC.scanSampah);
    await vi.waitFor(() => expect(selesaikanPertama).toBeDefined());
    expect(send).toHaveBeenCalledWith(CHANNEL_IPC.progressScan, {
      scope: 'cleaner',
      tahap: 'aman-user',
      labelAktif: 'Temp',
      persen: 10,
    });

    // Memulai scan cleaner kedua membatalkan scan pertama dan menunggu cleanup selesai dulu
    const j2 = invoke(CHANNEL_IPC.scanSampah);
    await new Promise((r) => setTimeout(r, 15));
    expect(urutan).toEqual(['mulai-1']);

    selesaikanPertama?.();
    await Promise.all([j1, j2]);
    expect(urutan).toEqual(['mulai-1', 'selesai-1', 'mulai-2']);
    expect(send).not.toHaveBeenCalledWith(
      CHANNEL_IPC.progressScan,
      expect.objectContaining({ labelAktif: 'Basi' }),
    );

    const harnessUac = buatHarnessIpc({
      mintaModeAdmin: vi.fn(
        () =>
          new Promise<HasilRelaunchAdmin>((resolve) => {
            setTimeout(() => resolve({ status: 'dibatalkan', pesan: 'Batal' }), 20);
          }),
      ),
    });
    const [r1, r2] = await Promise.all([
      harnessUac.invoke(CHANNEL_IPC.mintaModeAdmin),
      harnessUac.invoke(CHANNEL_IPC.mintaModeAdmin),
    ]);
    expect(r1).toEqual(r2);
    expect(harnessUac.deps.mintaModeAdmin).toHaveBeenCalledTimes(1);
    expect(harnessUac.deps.reacquireSingleInstanceLock).toHaveBeenCalledTimes(1);
  });

  it('menjaga CHANNEL_IPC bersumber dari shared/channelIpc dan preload bebas modul main maupun Node.js', () => {
    expect(CHANNEL_IPC).toBe(CHANNEL_IPC_SHARED);

    const sumberPreload = fs.readFileSync(
      path.resolve(process.cwd(), 'electron/preload/index.ts'),
      'utf8',
    );
    expect(sumberPreload).not.toMatch(/from\s+['"][^'"]*\/main\//);
    expect(sumberPreload).not.toMatch(/['"]node:/);
  });

  it('ai:simpanKonfig dan ai:kirimPesan memvalidasi payload, meneruskan cache pohon, mengirim progress scope ai, dan mendukung pembatalan', async () => {
    const { deps, send, invoke } = buatHarnessIpc({
      aiKirimPesan: vi.fn(async (opsi) => {
        opsi.onProgress?.({
          tahap: 'ai-tool',
          labelAktif: 'Memindai sampah...',
        });
        expect(opsi.ambilCachePohonDrive('C:\\')?.ukuranByte).toBe(0);
        return {
          berhasil: true,
          teksJawaban: 'Selesai',
        };
      }),
    });

    await invoke(CHANNEL_IPC.scanDetektifStorage, 'C:\\');
    await expect(invoke(CHANNEL_IPC.aiSimpanKonfig, { provider: 'lain', model: 'x' })).rejects.toThrow();
    await expect(invoke(CHANNEL_IPC.aiKirimPesan, { pesan: '   ', riwayat: [] })).rejects.toThrow();
    await expect(
      invoke(CHANNEL_IPC.aiKirimPesan, {
        pesan: 'Halo',
        riwayat: [{ peran: 'hacker', teks: 'abc' }],
      }),
    ).rejects.toThrow();

    const hasil = await invoke(CHANNEL_IPC.aiKirimPesan, {
      pesan: 'Cari sampah aman',
      riwayat: [{ peran: 'user', teks: 'Sebelumnya' }],
    });
    expect(hasil).toEqual({ berhasil: true, teksJawaban: 'Selesai' });
    expect(deps.aiKirimPesan).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(CHANNEL_IPC.progressScan, {
      scope: 'ai',
      tahap: 'ai-tool',
      labelAktif: 'Memindai sampah...',
    });

    let signalAi: AbortSignal | undefined;
    let selesaikanAi: (() => void) | undefined;
    const harnessBatal = buatHarnessIpc({
      aiKirimPesan: vi.fn(
        (opsi) =>
          new Promise<HasilPesanAi>((resolve) => {
            signalAi = opsi.signal;
            selesaikanAi = () =>
              resolve({ berhasil: false, kodeError: 'dibatalkan', teksJawaban: 'Batal' });
          }),
      ),
    });

    const janji = harnessBatal.invoke(CHANNEL_IPC.aiKirimPesan, { pesan: 'Analisis', riwayat: [] });
    await vi.waitFor(() => expect(signalAi).toBeDefined());
    await harnessBatal.invoke(CHANNEL_IPC.batalkanOperasi, 'ai');
    expect(signalAi?.aborted).toBe(true);
    selesaikanAi?.();
    await expect(janji).resolves.toMatchObject({ kodeError: 'dibatalkan' });

    // Uji cachePohonDrive di-invalidasi saat cleaner:bersihkan dan detektif:pindahRecycleBin serta signalAplikasi diteruskan ke ai:ujiKoneksi
    const batalApp = new AbortController();
    const cacheDitemukanSaatTanya: boolean[] = [];
    const harnessCache = buatHarnessIpc({
      signalAplikasi: batalApp.signal,
      aiUjiKoneksi: vi.fn(async (opsi) => {
        expect(opsi?.signal).toBe(batalApp.signal);
        return { berhasil: true, pesan: 'OK' };
      }),
      aiKirimPesan: vi.fn(async (opsi) => {
        cacheDitemukanSaatTanya.push(Boolean(opsi.ambilCachePohonDrive('C:\\')));
        return { berhasil: true, teksJawaban: 'OK' };
      }),
    });

    await harnessCache.invoke(CHANNEL_IPC.aiUjiKoneksi);
    await harnessCache.invoke(CHANNEL_IPC.scanDetektifStorage, 'C:\\');
    await harnessCache.invoke(CHANNEL_IPC.aiKirimPesan, { pesan: 'Cek C', riwayat: [] });
    await harnessCache.invoke(CHANNEL_IPC.bersihkanSampah, ['user-temp']);
    await harnessCache.invoke(CHANNEL_IPC.aiKirimPesan, { pesan: 'Cek C lagi', riwayat: [] });
    await harnessCache.invoke(CHANNEL_IPC.scanDetektifStorage, 'C:\\');
    await harnessCache.invoke(CHANNEL_IPC.pindahRecycleBin, 'C:\\Downloads\\big.iso');
    await harnessCache.invoke(CHANNEL_IPC.aiKirimPesan, { pesan: 'Cek C ketiga', riwayat: [] });

    expect(cacheDitemukanSaatTanya).toEqual([true, false, false]);
  });

  it('virus:scan memvalidasi jenis dan mengambil folder hanya dari dialog proses utama', async () => {
    const { deps, invoke } = buatHarnessIpc();
    for (const jenis of [undefined, null, 1, 'semua', ['cepat'], 'D:\\Unduhan']) {
      await expect(invoke(CHANNEL_IPC.virusScan, jenis)).rejects.toThrow('tidak valid');
    }
    expect(deps.virusScan).not.toHaveBeenCalled();

    await invoke(CHANNEL_IPC.virusScan, 'folder', 'C:\\DariRenderer');
    expect(deps.virusScan).toHaveBeenCalledWith({
      jenis: 'folder',
      targetFolder: 'D:\\Unduhan',
      signal: expect.any(AbortSignal),
    });
  });

  it('virus:scan mengembalikan null saat dialog ditutup dan menolak folder jaringan', async () => {
    const pilihan = vi.fn<() => Promise<string | null>>().mockResolvedValueOnce(null);
    pilihan.mockResolvedValueOnce('\\\\server\\bagi');
    const { deps, invoke } = buatHarnessIpc({ virusPilihFolder: pilihan });
    await expect(invoke(CHANNEL_IPC.virusScan, 'folder')).resolves.toBeNull();
    await expect(invoke(CHANNEL_IPC.virusScan, 'folder')).rejects.toThrow();
    expect(deps.virusScan).not.toHaveBeenCalled();
    await expect(invoke(CHANNEL_IPC.virusScan, 'cepat')).resolves.toMatchObject({ status: 'bersih' });
  });

  it('scan virus dapat dibatalkan dan menolak operasi virus lain selama berjalan', async () => {
    let signalScan: AbortSignal | undefined;
    const { deps, invoke } = buatHarnessIpc({
      cekStatusAdmin: vi.fn(async () => ({ isAdmin: true, username: 'PC\\Admin' })),
      virusScan: vi.fn(
        (opsi) =>
          new Promise<HasilScanVirus>((resolve) => {
            signalScan = opsi.signal;
            opsi.signal?.addEventListener('abort', () =>
              resolve({ jenis: opsi.jenis, status: 'dibatalkan', pesan: 'Batal', durasiMs: 1 }),
            );
          }),
      ),
    });
    const janji = invoke(CHANNEL_IPC.virusScan, 'penuh');
    await vi.waitFor(() => expect(signalScan).toBeDefined());

    await expect(invoke(CHANNEL_IPC.virusScan, 'cepat')).rejects.toThrow('masih berjalan');
    await expect(invoke(CHANNEL_IPC.virusPerbarui)).rejects.toThrow('masih berjalan');
    await expect(invoke(CHANNEL_IPC.virusTangani, KONFIRMASI_ANCAMAN)).rejects.toThrow('masih berjalan');
    await expect(invoke(CHANNEL_IPC.mintaModeAdmin)).resolves.toMatchObject({ status: 'gagal' });
    expect(deps.mintaModeAdmin).not.toHaveBeenCalled();
    expect(signalScan?.aborted).toBe(false);
    await expect(invoke(CHANNEL_IPC.virusOperasi)).resolves.toEqual({
      aktif: { jenis: 'scan', jenisScan: 'penuh', mulaiPadaMs: expect.any(Number) },
      hasilTerakhir: null,
    });

    await invoke(CHANNEL_IPC.batalkanOperasi, 'virus');
    await expect(janji).resolves.toMatchObject({ status: 'dibatalkan' });
    await expect(invoke(CHANNEL_IPC.virusOperasi)).resolves.toMatchObject({
      aktif: null,
      hasilTerakhir: { status: 'dibatalkan' },
    });
    await invoke(CHANNEL_IPC.virusTangani, KONFIRMASI_ANCAMAN);
    expect(deps.virusTangani).toHaveBeenCalledWith(KONFIRMASI_ANCAMAN);
    await expect(invoke(CHANNEL_IPC.virusOperasi)).resolves.toEqual({ aktif: null, hasilTerakhir: null });
    await expect(invoke(CHANNEL_IPC.mintaModeAdmin)).resolves.toMatchObject({ status: 'diluncurkan' });
  });

  it('scan dari asisten AI berbagi kunci, status, dan pembatalan dengan menu Pemindai Virus', async () => {
    let selesai: (() => void) | undefined;
    const virusScan = vi.fn(
      (opsi: { jenis: 'cepat' | 'penuh' | 'folder'; signal?: AbortSignal }) =>
        new Promise<HasilScanVirus>((resolve) => {
          const akhiri = (status: HasilScanVirus['status']) => () =>
            resolve({ jenis: opsi.jenis, status, pesan: '', durasiMs: 1 });
          selesai = akhiri('bersih');
          opsi.signal?.addEventListener('abort', akhiri('dibatalkan'));
        }),
    );
    let mode: 'cepat' | 'penuh' = 'cepat';
    const hasilAi: unknown[] = [];
    const { invoke } = buatHarnessIpc({
      virusScan,
      aiKirimPesan: vi.fn(async (opsi) => {
        if (mode === 'cepat') {
          hasilAi.push(await opsi.virusScan('cepat', opsi.signal!));
        } else {
          opsi.virusMulaiScanPenuh();
          expect(() => opsi.virusMulaiScanPenuh()).toThrow('masih berjalan');
        }
        return { berhasil: true, teksJawaban: 'OK' };
      }),
    });

    const chat = invoke(CHANNEL_IPC.aiKirimPesan, { pesan: 'scan virus', riwayat: [] });
    await vi.waitFor(() => expect(virusScan).toHaveBeenCalledTimes(1));
    await expect(invoke(CHANNEL_IPC.virusScan, 'cepat')).rejects.toThrow('masih berjalan');
    await invoke(CHANNEL_IPC.batalkanOperasi, 'ai');
    await chat;
    expect(hasilAi).toEqual([expect.objectContaining({ status: 'dibatalkan' })]);

    // Scan penuh bertahan setelah percakapan selesai dan tidak ikut batal bersama chat
    mode = 'penuh';
    await invoke(CHANNEL_IPC.aiKirimPesan, { pesan: 'scan penuh virus', riwayat: [] });
    await vi.waitFor(() => expect(virusScan).toHaveBeenCalledTimes(2));
    await invoke(CHANNEL_IPC.batalkanOperasi, 'ai');
    await expect(invoke(CHANNEL_IPC.virusOperasi)).resolves.toMatchObject({
      aktif: { jenisScan: 'penuh' },
    });
    selesai?.();
    await vi.waitFor(async () =>
      expect(await invoke(CHANNEL_IPC.virusOperasi)).toMatchObject({
        aktif: null,
        hasilTerakhir: { jenis: 'penuh', status: 'bersih' },
      }),
    );
  });

  it('virus:tangani menolak daftar konfirmasi yang tidak sah', async () => {
    const { deps, invoke } = buatHarnessIpc({
      cekStatusAdmin: vi.fn(async () => ({ isAdmin: true, username: 'PC\\Admin' })),
    });
    for (const payload of [
      undefined,
      [],
      'x',
      [null],
      [{ id: 1, jalur: [] }],
      [{ id: 'abc', jalur: [] }],
      [{ id: '1' }],
      [{ id: '1', jalur: [2] }],
      Array(1),
    ]) {
      await expect(invoke(CHANNEL_IPC.virusTangani, payload)).rejects.toThrow('konfirmasi');
    }
    expect(deps.virusTangani).not.toHaveBeenCalled();
  });

  it('virus:tangani ditolak tanpa Mode Admin', async () => {
    const { deps, invoke } = buatHarnessIpc();
    await expect(invoke(CHANNEL_IPC.virusTangani, KONFIRMASI_ANCAMAN)).rejects.toThrow('Mode Admin');
    expect(deps.virusTangani).not.toHaveBeenCalled();
  });
});
