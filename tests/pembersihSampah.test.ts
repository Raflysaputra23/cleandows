import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KategoriSampahId } from '../shared/types';
import type { ExecFileRunner } from '../electron/main/jembatanWindows';
import type { EnvPaths } from '../electron/main/penjagaKeamananPath';
import {
  GRACE_PERIOD_TEMP_MS,
  bersihkanKategoriTerpilih,
} from '../electron/main/pembersihSampah';

const daftarTempDir: string[] = [];

function buatTempDirUji(awalan: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), awalan));
  daftarTempDir.push(dir);
  return dir;
}

function tulisFile(filePath: string, isi: string | Buffer, mtimeMs?: number): number {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const buffer = typeof isi === 'string' ? Buffer.from(isi, 'utf8') : isi;
  fs.writeFileSync(filePath, buffer);
  if (mtimeMs !== undefined) {
    const waktu = new Date(mtimeMs);
    fs.utimesSync(filePath, waktu, waktu);
  }
  return buffer.byteLength;
}

function buatEnvFixture(rootDir: string): EnvPaths {
  const userProfile = path.join(rootDir, 'Users', 'Rafly');
  const localAppData = path.join(userProfile, 'AppData', 'Local');
  const appData = path.join(userProfile, 'AppData', 'Roaming');
  const tempDir = path.join(localAppData, 'Temp');
  const windowsDir = path.join(rootDir, 'Windows');
  const programData = path.join(rootDir, 'ProgramData');

  return {
    userProfile,
    localAppData,
    appData,
    tempDir,
    windowsDir,
    programData,
    systemDrive: rootDir,
  };
}

function dekodeSkrip(args: string[]): string {
  return Buffer.from(args[3], 'base64').toString('utf16le');
}

function buatRunnerKosong(): ExecFileRunner {
  return vi.fn<ExecFileRunner>().mockResolvedValue({
    stdout: '',
    stderr: '',
  });
}

afterEach(() => {
  while (daftarTempDir.length > 0) {
    const dir = daftarTempDir.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('pembersihSampah', () => {
  it('menolak kategori tidak dikenal dan kategori admin saat bukan admin tanpa menyentuh file', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-guard-');
    const envPaths = buatEnvFixture(rootDir);
    const sekarangMs = Date.UTC(2026, 11, 19, 10, 0, 0);
    const lamaMs = sekarangMs - GRACE_PERIOD_TEMP_MS - 60_000;

    const winTempFile = path.join(envPaths.windowsDir, 'Temp', 'lama.tmp');
    const wuFile = path.join(envPaths.windowsDir, 'SoftwareDistribution', 'Download', 'patch.cab');
    const doFile = path.join(
      envPaths.windowsDir,
      'SoftwareDistribution',
      'DeliveryOptimization',
      'Cache',
      'do.bin',
    );
    tulisFile(winTempFile, 'win-temp', lamaMs);
    tulisFile(wuFile, 'wu-cab', lamaMs);
    tulisFile(doFile, 'do-bin', lamaMs);

    const mockRunner = buatRunnerKosong();
    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: [
        'kategori-palsu' as KategoriSampahId,
        'win-temp',
        'windows-update',
        'delivery-optimization',
      ],
      isAdmin: false,
      envPaths,
      sekarangMs,
      deps: { runner: mockRunner },
    });

    expect(hasil.hasilPerKategori).toHaveLength(4);
    for (const item of hasil.hasilPerKategori) {
      expect(item.error).toBeTruthy();
      expect(item.berhasilByte).toBe(0);
      expect(item.jumlahDihapus).toBe(0);
    }
    expect(hasil.totalDibebaskanByte).toBe(0);
    expect(hasil.totalFileDihapus).toBe(0);
    expect(mockRunner).not.toHaveBeenCalled();

    expect(fs.existsSync(winTempFile)).toBe(true);
    expect(fs.existsSync(wuFile)).toBe(true);
    expect(fs.existsSync(doFile)).toBe(true);
  });

  it('menghapus isi Temp dan subfolder kosong sambil menjaga folder induk, grace period 5 menit, dan direktori aplikasi', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-temp-');
    const envPaths = buatEnvFixture(rootDir);
    const sekarangMs = Date.now() + GRACE_PERIOD_TEMP_MS + 120_000;
    const waktuLamaMs = sekarangMs - GRACE_PERIOD_TEMP_MS - 10_000;
    const waktuTepatBatasMs = sekarangMs - GRACE_PERIOD_TEMP_MS;
    const waktuBaruMs = sekarangMs - GRACE_PERIOD_TEMP_MS + 10_000;

    const fileLama = path.join(envPaths.tempDir, 'lama.tmp');
    const fileBatas = path.join(envPaths.tempDir, 'nested', 'batas.tmp');
    const fileBaru = path.join(envPaths.tempDir, 'baru.tmp');
    const appDir = path.join(envPaths.tempDir, 'cleandows-app');
    const execPath = path.join(appDir, 'Cleandows.exe');
    const fileAppDll = path.join(appDir, 'helper.dll');

    const byteLama = tulisFile(fileLama, 'aaaa', waktuLamaMs);
    const byteBatas = tulisFile(fileBatas, 'bbbbbb', waktuTepatBatasMs);
    tulisFile(fileBaru, 'baru-dipakai', waktuBaruMs);
    tulisFile(execPath, 'exe-app', waktuLamaMs);
    tulisFile(fileAppDll, 'dll-app', waktuLamaMs);

    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['user-temp'],
      isAdmin: false,
      envPaths,
      execPath,
      sekarangMs,
      deps: { runner: buatRunnerKosong() },
    });

    expect(fs.existsSync(envPaths.tempDir)).toBe(true);
    expect(fs.existsSync(fileLama)).toBe(false);
    expect(fs.existsSync(fileBatas)).toBe(false);
    expect(fs.existsSync(path.join(envPaths.tempDir, 'nested'))).toBe(false);
    expect(fs.existsSync(fileBaru)).toBe(true);
    expect(fs.existsSync(execPath)).toBe(true);
    expect(fs.existsSync(fileAppDll)).toBe(true);

    const item = hasil.hasilPerKategori[0];
    expect(item.error).toBeUndefined();
    expect(item.berhasilByte).toBe(byteLama + byteBatas);
    expect(item.jumlahDihapus).toBe(2);
    expect(item.jumlahDilewati).toBeGreaterThanOrEqual(1);
    expect(hasil.totalDibebaskanByte).toBe(byteLama + byteBatas);
    expect(hasil.totalFileDihapus).toBe(2);
  });

  it('melewati NTFS junction nyata di dalam Temp tanpa menyentuh file pribadi di luar folder target', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-junction-');
    const envPaths = buatEnvFixture(rootDir);
    const sekarangMs = Date.now() + GRACE_PERIOD_TEMP_MS + 120_000;
    const waktuLamaMs = sekarangMs - GRACE_PERIOD_TEMP_MS - 60_000;

    const luarDir = path.join(rootDir, 'proyek-kuliah');
    const filePribadi = path.join(luarDir, 'tugas-kuliah.docx');
    const isiAsli = 'isi-penting-skripsi-rafly-100-persen-utuh';
    tulisFile(filePribadi, isiAsli, waktuLamaMs);

    const fileTempSah = path.join(envPaths.tempDir, 'sampah.tmp');
    const byteSah = tulisFile(fileTempSah, 'sampah-temp', waktuLamaMs);

    const junctionDiTemp = path.join(envPaths.tempDir, 'tautan-pribadi');
    fs.symlinkSync(luarDir, junctionDiTemp, 'junction');

    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['user-temp'],
      isAdmin: false,
      envPaths,
      sekarangMs,
      deps: { runner: buatRunnerKosong() },
    });

    expect(fs.existsSync(fileTempSah)).toBe(false);
    expect(fs.existsSync(filePribadi)).toBe(true);
    expect(fs.readFileSync(filePribadi, 'utf8')).toBe(isiAsli);
    expect(hasil.hasilPerKategori[0].berhasilByte).toBe(byteSah);
    expect(hasil.hasilPerKategori[0].jumlahDihapus).toBe(1);
    expect(fs.existsSync(envPaths.tempDir)).toBe(true);
  });

  it('membersihkan cache Chrome dan Firefox tanpa menyentuh cookies, login, bookmark, dan riwayat', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-browser-');
    const envPaths = buatEnvFixture(rootDir);

    const chromeDefault = path.join(envPaths.localAppData, 'Google', 'Chrome', 'User Data', 'Default');
    const firefoxLocalEntries = path.join(
      envPaths.localAppData,
      'Mozilla',
      'Firefox',
      'Profiles',
      'xyz.default',
      'cache2',
      'entries',
    );
    const firefoxRoaming = path.join(
      envPaths.appData,
      'Mozilla',
      'Firefox',
      'Profiles',
      'xyz.default',
    );

    const daftarFileCache = [
      path.join(chromeDefault, 'Cache', 'Cache_Data', 'data_1'),
      path.join(chromeDefault, 'Code Cache', 'js_bundle'),
      path.join(chromeDefault, 'GPUCache', 'gpu_1'),
      path.join(chromeDefault, 'GrShaderCache', 'gr_1'),
      path.join(chromeDefault, 'ShaderCache', 'sh_1'),
      path.join(firefoxLocalEntries, 'ff_entry_1'),
    ];
    let totalByteCache = 0;
    for (const fileCache of daftarFileCache) {
      totalByteCache += tulisFile(fileCache, 'cache-sementara');
    }

    const daftarFileSensitif = [
      path.join(chromeDefault, 'Cookies'),
      path.join(chromeDefault, 'Login Data'),
      path.join(chromeDefault, 'Bookmarks'),
      path.join(chromeDefault, 'History'),
      path.join(chromeDefault, 'Web Data'),
      path.join(chromeDefault, 'Cache', 'bukan_cache_data.tmp'),
      path.join(firefoxRoaming, 'places.sqlite'),
      path.join(firefoxRoaming, 'cookies.sqlite'),
    ];
    for (const fileSensitif of daftarFileSensitif) {
      tulisFile(fileSensitif, `penting:${path.basename(fileSensitif)}`);
    }

    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['browser-cache'],
      isAdmin: false,
      envPaths,
      deps: { runner: buatRunnerKosong() },
    });

    for (const fileCache of daftarFileCache) {
      expect(fs.existsSync(fileCache)).toBe(false);
    }
    expect(fs.existsSync(path.join(chromeDefault, 'Cache', 'Cache_Data'))).toBe(true);
    expect(fs.existsSync(firefoxLocalEntries)).toBe(true);

    for (const fileSensitif of daftarFileSensitif) {
      expect(fs.existsSync(fileSensitif)).toBe(true);
      expect(fs.readFileSync(fileSensitif, 'utf8')).toBe(`penting:${path.basename(fileSensitif)}`);
    }

    expect(hasil.totalDibebaskanByte).toBe(totalByteCache);
    expect(hasil.totalFileDihapus).toBe(daftarFileCache.length);
  });

  it('hanya menghapus file sesuai pola pada thumbnail-cache dan menjaga file lain di folder Explorer', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-thumb-');
    const envPaths = buatEnvFixture(rootDir);
    const explorerDir = path.join(envPaths.localAppData, 'Microsoft', 'Windows', 'Explorer');

    const thumbDb = path.join(explorerDir, 'thumbcache_32.db');
    const iconDb = path.join(explorerDir, 'iconcache_256.db');
    const fileLain = path.join(explorerDir, 'catatan.txt');
    const subFile = path.join(explorerDir, 'subdir', 'thumbcache_99.db');

    const totalByte = tulisFile(thumbDb, 'thumb') + tulisFile(iconDb, 'icon');
    tulisFile(fileLain, 'jangan-dihapus');
    tulisFile(subFile, 'di-subfolder');

    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['thumbnail-cache'],
      isAdmin: false,
      envPaths,
      deps: { runner: buatRunnerKosong() },
    });

    expect(fs.existsSync(thumbDb)).toBe(false);
    expect(fs.existsSync(iconDb)).toBe(false);
    expect(fs.existsSync(fileLain)).toBe(true);
    expect(fs.existsSync(subFile)).toBe(true);
    expect(fs.existsSync(explorerDir)).toBe(true);
    expect(hasil.totalDibebaskanByte).toBe(totalByte);
    expect(hasil.totalFileDihapus).toBe(2);
  });

  it('melewati file terkunci EBUSY, EPERM, dan EACCES sambil tetap menghapus file lain', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-locked-');
    const envPaths = buatEnvFixture(rootDir);
    const sekarangMs = Date.now() + GRACE_PERIOD_TEMP_MS + 120_000;
    const waktuLamaMs = sekarangMs - GRACE_PERIOD_TEMP_MS - 60_000;

    const fileBusy = path.join(envPaths.tempDir, 'busy.tmp');
    const filePerm = path.join(envPaths.tempDir, 'perm.tmp');
    const fileAcces = path.join(envPaths.tempDir, 'acces.tmp');
    const fileBebas = path.join(envPaths.tempDir, 'bebas.tmp');

    tulisFile(fileBusy, '111', waktuLamaMs);
    tulisFile(filePerm, '222', waktuLamaMs);
    tulisFile(fileAcces, '333', waktuLamaMs);
    const byteBebas = tulisFile(fileBebas, 'bebas-hapus', waktuLamaMs);

    const hapusFileMock = vi.fn(async (targetPath: string) => {
      const nama = path.basename(targetPath);
      if (nama === 'busy.tmp') {
        throw Object.assign(new Error('sedang dipakai'), { code: 'EBUSY' });
      }
      if (nama === 'perm.tmp') {
        throw Object.assign(new Error('izin ditolak'), { code: 'EPERM' });
      }
      if (nama === 'acces.tmp') {
        throw Object.assign(new Error('akses ditolak'), { code: 'EACCES' });
      }
      await fs.promises.unlink(targetPath);
    });

    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['user-temp'],
      isAdmin: false,
      envPaths,
      sekarangMs,
      deps: {
        runner: buatRunnerKosong(),
        hapusFile: hapusFileMock,
      },
    });

    expect(fs.existsSync(fileBebas)).toBe(false);
    expect(fs.existsSync(fileBusy)).toBe(true);
    expect(fs.existsSync(filePerm)).toBe(true);
    expect(fs.existsSync(fileAcces)).toBe(true);

    const item = hasil.hasilPerKategori[0];
    expect(item.error).toBeUndefined();
    expect(item.berhasilByte).toBe(byteBebas);
    expect(item.jumlahDihapus).toBe(1);
    expect(item.jumlahDilewati).toBe(3);
  });

  it('menghentikan dan selalu menjalankan ulang wuauserv di finally untuk windows-update meski gagal hapus', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-wu-');
    const envPaths = buatEnvFixture(rootDir);
    const wuDir = path.join(envPaths.windowsDir, 'SoftwareDistribution', 'Download');
    const wuFile = path.join(wuDir, 'update.cab');
    tulisFile(wuFile, 'isi-update');

    const urutanAksi: string[] = [];
    const mockRunner = vi.fn<ExecFileRunner>().mockImplementation(async (_file, args) => {
      const skrip = dekodeSkrip(args);
      if (skrip.includes('Get-Service -Name wuauserv')) {
        urutanAksi.push('get-service');
        return { stdout: 'Running\r\n', stderr: '' };
      }
      if (skrip.includes('Stop-Service -Name wuauserv -Force')) {
        urutanAksi.push('stop-service');
        return { stdout: '', stderr: '' };
      }
      if (skrip.includes('Start-Service -Name wuauserv')) {
        urutanAksi.push('start-service');
        return { stdout: '', stderr: '' };
      }
      return { stdout: '', stderr: '' };
    });

    const hapusFileGagal = vi.fn(async () => {
      urutanAksi.push('hapus-error');
      throw new Error('kesalahan IO saat menghapus');
    });

    const hasilGagal = await bersihkanKategoriTerpilih({
      kategoriIds: ['windows-update'],
      isAdmin: true,
      envPaths,
      deps: {
        runner: mockRunner,
        hapusFile: hapusFileGagal,
      },
    });

    expect(urutanAksi).toEqual(['get-service', 'stop-service', 'hapus-error', 'start-service']);
    expect(hasilGagal.hasilPerKategori[0].error).toContain('kesalahan IO');
    expect(fs.existsSync(wuDir)).toBe(true);

    // Uji skenario saat wuauserv sudah berhenti agar tidak dipanggil stop/start
    urutanAksi.length = 0;
    const mockRunnerStopped = vi.fn<ExecFileRunner>().mockImplementation(async (_file, args) => {
      const skrip = dekodeSkrip(args);
      if (skrip.includes('Get-Service -Name wuauserv')) {
        urutanAksi.push('get-service');
        return { stdout: 'Stopped', stderr: '' };
      }
      if (skrip.includes('Stop-Service')) {
        urutanAksi.push('stop-service');
      }
      if (skrip.includes('Start-Service')) {
        urutanAksi.push('start-service');
      }
      return { stdout: '', stderr: '' };
    });

    const hasilSukses = await bersihkanKategoriTerpilih({
      kategoriIds: ['windows-update'],
      isAdmin: true,
      envPaths,
      deps: { runner: mockRunnerStopped },
    });

    expect(urutanAksi).toEqual(['get-service']);
    expect(fs.existsSync(wuFile)).toBe(false);
    expect(fs.existsSync(wuDir)).toBe(true);
    expect(hasilSukses.hasilPerKategori[0].jumlahDihapus).toBe(1);
    expect(hasilSukses.hasilPerKategori[0].error).toBeUndefined();
  });

  it('menjalankan skrip PowerShell recycle-bin, delivery-optimization dengan fallback folder, dan menjaga pnpm-store', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-spesial-');
    const envPaths = buatEnvFixture(rootDir);

    const doDir = path.join(
      envPaths.windowsDir,
      'SoftwareDistribution',
      'DeliveryOptimization',
      'Cache',
    );
    const doFile = path.join(doDir, 'do-cache.bin');
    const byteDo = tulisFile(doFile, 'do-data');

    const pnpmCacheDir = path.join(envPaths.localAppData, 'pnpm-cache');
    const pnpmCacheFile = path.join(pnpmCacheDir, 'meta.json');
    const bytePnpm = tulisFile(pnpmCacheFile, '{"cache":true}');

    const pnpmStoreFile = path.join(envPaths.localAppData, 'pnpm-store', 'v3', 'paket.bin');
    tulisFile(pnpmStoreFile, 'store-penting');

    const daftarSkrip: string[] = [];
    let panggilanRb = 0;
    let panggilanDoStatus = 0;
    const mockRunner = vi.fn<ExecFileRunner>().mockImplementation(async (_file, args) => {
      const skrip = dekodeSkrip(args);
      daftarSkrip.push(skrip);
      if (skrip.includes('SHQueryRecycleBinW')) {
        panggilanRb += 1;
        return {
          stdout: JSON.stringify(
            panggilanRb === 1
              ? { totalByte: 1500, jumlahFile: 3 }
              : { totalByte: 300, jumlahFile: 1 },
          ),
          stderr: '',
        };
      }
      if (skrip.includes('Get-DeliveryOptimizationStatus')) {
        panggilanDoStatus += 1;
        return {
          stdout: JSON.stringify(
            panggilanDoStatus === 1
              ? { totalByte: 2048, jumlahFile: 4 }
              : { totalByte: 512, jumlahFile: 1 },
          ),
          stderr: '',
        };
      }
      return { stdout: '', stderr: '' };
    });

    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['recycle-bin', 'delivery-optimization', 'dev-pnpm', 'dev-pnpm'],
      isAdmin: true,
      envPaths,
      deps: { runner: mockRunner },
    });

    expect(hasil.hasilPerKategori).toHaveLength(3);
    expect(
      daftarSkrip.some((s) => s.includes('Clear-RecycleBin -Force -ErrorAction SilentlyContinue')),
    ).toBe(true);
    expect(
      daftarSkrip.some((s) =>
        s.includes('Delete-DeliveryOptimizationCache -Force -ErrorAction SilentlyContinue'),
      ),
    ).toBe(true);

    const hasilRb = hasil.hasilPerKategori.find((item) => item.id === 'recycle-bin');
    expect(hasilRb?.berhasilByte).toBe(1200);
    expect(hasilRb?.jumlahDihapus).toBe(2);

    const hasilDo = hasil.hasilPerKategori.find((item) => item.id === 'delivery-optimization');
    expect(hasilDo?.berhasilByte).toBe(Math.max(byteDo, 1536));
    expect(hasilDo?.jumlahDihapus).toBe(3);

    expect(fs.existsSync(doFile)).toBe(false);
    expect(fs.existsSync(doDir)).toBe(true);
    expect(fs.existsSync(pnpmCacheFile)).toBe(false);
    expect(fs.existsSync(pnpmCacheDir)).toBe(true);
    expect(fs.existsSync(pnpmStoreFile)).toBe(true);
    expect(fs.readFileSync(pnpmStoreFile, 'utf8')).toBe('store-penting');

    expect(hasil.totalDibebaskanByte).toBe(1200 + Math.max(byteDo, 1536) + bytePnpm);
    expect(hasil.totalFileDihapus).toBe(2 + 3 + 1);
  });

  it('tetap aman saat query ukuran recycle-bin sebelum atau sesudah gagal', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-rb-fallback-');
    const envPaths = buatEnvFixture(rootDir);

    let panggilanRb = 0;
    const mockRunnerGagalSesudah = vi.fn<ExecFileRunner>().mockImplementation(async (_file, args) => {
      const skrip = dekodeSkrip(args);
      if (skrip.includes('SHQueryRecycleBinW')) {
        panggilanRb += 1;
        if (panggilanRb === 2) {
          throw new Error('query sesudah gagal');
        }
        return { stdout: JSON.stringify({ totalByte: 1000, jumlahFile: 2 }), stderr: '' };
      }
      return { stdout: '', stderr: '' };
    });

    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['recycle-bin'],
      isAdmin: false,
      envPaths,
      deps: { runner: mockRunnerGagalSesudah },
    });

    const itemRb = hasil.hasilPerKategori[0];
    expect(itemRb.error).toBeUndefined();
    expect(itemRb.berhasilByte).toBe(0);
    expect(itemRb.jumlahDihapus).toBe(0);
  });

  it('tidak menyentuh proyek luar saat folder perantara .gradle adalah NTFS junction', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-junction-gradle-');
    const envPaths = buatEnvFixture(rootDir);

    const proyekLuar = path.join(rootDir, 'proyek-penting');
    const fileProyek = path.join(proyekLuar, 'caches', 'penting.jar');
    tulisFile(fileProyek, 'konten-proyek-asli');

    fs.mkdirSync(envPaths.userProfile, { recursive: true });
    fs.symlinkSync(proyekLuar, path.join(envPaths.userProfile, '.gradle'), 'junction');

    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['dev-gradle'],
      isAdmin: false,
      envPaths,
      deps: { runner: buatRunnerKosong() },
    });

    expect(hasil.hasilPerKategori[0].berhasilByte).toBe(0);
    expect(hasil.hasilPerKategori[0].jumlahDihapus).toBe(0);
    expect(fs.existsSync(fileProyek)).toBe(true);
    expect(fs.readFileSync(fileProyek, 'utf8')).toBe('konten-proyek-asli');
  });

  it('berhenti rapi saat signal di-abort dan memanggil onProgress', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-abort-');
    const envPaths = buatEnvFixture(rootDir);
    const sekarangMs = Date.now() + GRACE_PERIOD_TEMP_MS + 120_000;
    const waktuLamaMs = sekarangMs - GRACE_PERIOD_TEMP_MS - 60_000;

    const fileTemp = path.join(envPaths.tempDir, 'a.tmp');
    tulisFile(fileTemp, 'abc', waktuLamaMs);

    const controller = new AbortController();
    const progres: string[] = [];
    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['user-temp', 'directx-shader'],
      isAdmin: false,
      envPaths,
      sekarangMs,
      signal: controller.signal,
      onProgress: (p) => {
        progres.push(p.labelAktif);
        controller.abort();
      },
      deps: { runner: buatRunnerKosong() },
    });

    expect(progres).toHaveLength(1);
    expect(hasil.hasilPerKategori).toHaveLength(0);
    expect(hasil.dibatalkan).toBe(true);
    expect(fs.existsSync(fileTemp)).toBe(true);
  });

  it('mempertahankan statistik parsial dan error saat file melempar EIO di tengah pembersihan', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-eio-');
    const envPaths = buatEnvFixture(rootDir);
    const sekarangMs = Date.now() + GRACE_PERIOD_TEMP_MS + 120_000;
    const waktuLamaMs = sekarangMs - GRACE_PERIOD_TEMP_MS - 60_000;

    const file1 = path.join(envPaths.tempDir, 'a-sukses.tmp');
    const file2 = path.join(envPaths.tempDir, 'b-rusak.tmp');
    const file3 = path.join(envPaths.tempDir, 'c-sukses.tmp');
    const byte1 = tulisFile(file1, 'pertama', waktuLamaMs);
    tulisFile(file2, 'kedua', waktuLamaMs);
    const byte3 = tulisFile(file3, 'ketiga-ok', waktuLamaMs);

    const doDir = path.join(
      envPaths.windowsDir,
      'SoftwareDistribution',
      'DeliveryOptimization',
      'Cache',
    );
    const doFile1 = path.join(doDir, 'do-1.bin');
    const doFile2 = path.join(doDir, 'do-2.bin');
    const byteDo1 = tulisFile(doFile1, 'do-berhasil', waktuLamaMs);
    tulisFile(doFile2, 'do-gagal', waktuLamaMs);

    const hapusFileMock = vi.fn(async (targetPath: string) => {
      const nama = path.basename(targetPath);
      if (nama === 'b-rusak.tmp' || nama === 'do-2.bin') {
        throw Object.assign(new Error(`gagal IO ${nama}`), { code: 'EIO' });
      }
      await fs.promises.unlink(targetPath);
    });

    const mockRunner = vi.fn<ExecFileRunner>().mockResolvedValue({ stdout: '', stderr: '' });

    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['user-temp', 'delivery-optimization'],
      isAdmin: true,
      envPaths,
      sekarangMs,
      deps: { runner: mockRunner, hapusFile: hapusFileMock },
    });

    const itemTemp = hasil.hasilPerKategori.find((item) => item.id === 'user-temp');
    expect(itemTemp?.berhasilByte).toBe(byte1 + byte3);
    expect(itemTemp?.jumlahDihapus).toBe(2);
    expect(itemTemp?.jumlahDilewati).toBe(1);
    expect(itemTemp?.error).toContain('gagal IO b-rusak.tmp');
    expect(fs.existsSync(file1)).toBe(false);
    expect(fs.existsSync(file2)).toBe(true);
    expect(fs.existsSync(file3)).toBe(false);

    const itemDo = hasil.hasilPerKategori.find((item) => item.id === 'delivery-optimization');
    expect(itemDo?.berhasilByte).toBe(byteDo1);
    expect(itemDo?.jumlahDihapus).toBe(1);
    expect(itemDo?.jumlahDilewati).toBe(1);
    expect(itemDo?.error).toContain('gagal IO do-2.bin');
    expect(fs.existsSync(doFile1)).toBe(false);
    expect(fs.existsSync(doFile2)).toBe(true);

    expect(hasil.totalDibebaskanByte).toBe(byte1 + byte3 + byteDo1);
    expect(hasil.totalFileDihapus).toBe(3);
    expect(hasil.totalFileDilewati).toBe(2);
  });

  it('mempertahankan statistik parsial dan tetap menjalankan ulang wuauserv saat error EIO terjadi di windows-update', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-wu-eio-');
    const envPaths = buatEnvFixture(rootDir);
    const wuDir = path.join(envPaths.windowsDir, 'SoftwareDistribution', 'Download');
    const wuFile1 = path.join(wuDir, '1-berhasil.cab');
    const wuFile2 = path.join(wuDir, '2-gagal.cab');
    const byteWu1 = tulisFile(wuFile1, 'berhasil-wu');
    tulisFile(wuFile2, 'gagal-wu');

    const urutanAksi: string[] = [];
    const mockRunner = vi.fn<ExecFileRunner>().mockImplementation(async (_file, args) => {
      const skrip = dekodeSkrip(args);
      if (skrip.includes('Get-Service -Name wuauserv')) {
        urutanAksi.push('get-service');
        return { stdout: 'Running', stderr: '' };
      }
      if (skrip.includes('Stop-Service -Name wuauserv -Force')) {
        urutanAksi.push('stop-service');
        return { stdout: '', stderr: '' };
      }
      if (skrip.includes('Start-Service -Name wuauserv')) {
        urutanAksi.push('start-service');
        return { stdout: '', stderr: '' };
      }
      return { stdout: '', stderr: '' };
    });

    const hapusFileMock = vi.fn(async (targetPath: string) => {
      const nama = path.basename(targetPath);
      if (nama === '2-gagal.cab') {
        urutanAksi.push('hapus-eio');
        throw Object.assign(new Error('disk EIO pada wu'), { code: 'EIO' });
      }
      await fs.promises.unlink(targetPath);
      urutanAksi.push('hapus-sukses');
    });

    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['windows-update'],
      isAdmin: true,
      envPaths,
      deps: { runner: mockRunner, hapusFile: hapusFileMock },
    });

    expect(urutanAksi).toEqual([
      'get-service',
      'stop-service',
      'hapus-sukses',
      'hapus-eio',
      'start-service',
    ]);
    const item = hasil.hasilPerKategori[0];
    expect(item.berhasilByte).toBe(byteWu1);
    expect(item.jumlahDihapus).toBe(1);
    expect(item.jumlahDilewati).toBe(1);
    expect(item.error).toContain('disk EIO pada wu');
    expect(fs.existsSync(wuFile1)).toBe(false);
    expect(fs.existsSync(wuFile2)).toBe(true);
    expect(fs.existsSync(wuDir)).toBe(true);
  });

  it('melewati file Temp yang mtime-nya lama tetapi baru saja dibuat (birthtimeMs dalam grace period)', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-birthtime-');
    const envPaths = buatEnvFixture(rootDir);
    const sekarangMs = Date.now() + 60_000;
    const waktuLamaMs = sekarangMs - GRACE_PERIOD_TEMP_MS - 120_000;
    const waktuBaruMs = sekarangMs - 30_000;

    const fileZipEkstrak = path.join(envPaths.tempDir, 'ekstrak-baru.tmp');
    tulisFile(fileZipEkstrak, 'isi-ekstrak', waktuLamaMs);

    const lstatAsli = fs.promises.lstat.bind(fs.promises);
    const targetNorm = path.win32.resolve(fileZipEkstrak).toLowerCase();
    const lstatMock = (async (target: fs.PathLike, opts?: fs.StatOptions) => {
      const stats = await lstatAsli(target, opts as undefined);
      if (path.win32.resolve(String(target)).toLowerCase() === targetNorm) {
        return Object.assign(Object.create(Object.getPrototypeOf(stats)), stats, {
          mtimeMs: waktuLamaMs,
          ctimeMs: waktuBaruMs,
          birthtimeMs: waktuBaruMs,
        });
      }
      return stats;
    }) as typeof fs.promises.lstat;

    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['user-temp'],
      isAdmin: false,
      envPaths,
      sekarangMs,
      deps: { runner: buatRunnerKosong(), lstat: lstatMock },
    });

    expect(fs.existsSync(fileZipEkstrak)).toBe(true);
    expect(hasil.hasilPerKategori[0].jumlahDihapus).toBe(0);
    expect(hasil.hasilPerKategori[0].jumlahDilewati).toBe(1);
  });

  it('menolak penghapusan ketika subfolder di stack LIFO diganti menjadi NTFS junction saat berjalan (TOCTOU)', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-toctou-');
    const envPaths = buatEnvFixture(rootDir);
    const sekarangMs = Date.now() + GRACE_PERIOD_TEMP_MS + 120_000;
    const waktuLamaMs = sekarangMs - GRACE_PERIOD_TEMP_MS - 60_000;

    const proyekLuar = path.join(rootDir, 'proyek-kuliah-rahasia');
    const filePenting = path.join(proyekLuar, 'skripsi.docx');
    tulisFile(filePenting, 'isi-penting-utuh', waktuLamaMs);

    const dirA = path.join(envPaths.tempDir, 'aaa-antre');
    const dirB = path.join(envPaths.tempDir, 'zzz-duluan');
    fs.mkdirSync(dirA, { recursive: true });
    const filePemicu = path.join(dirB, 'pemicu.tmp');
    tulisFile(filePemicu, 'trigger', waktuLamaMs);

    let sudahDitukar = false;
    const hapusFileToctou = vi.fn(async (targetPath: string) => {
      await fs.promises.unlink(targetPath);
      if (!sudahDitukar && path.win32.resolve(targetPath) === path.win32.resolve(filePemicu)) {
        sudahDitukar = true;
        fs.rmSync(dirA, { recursive: true, force: true });
        fs.symlinkSync(proyekLuar, dirA, 'junction');
      }
    });

    await bersihkanKategoriTerpilih({
      kategoriIds: ['user-temp'],
      isAdmin: false,
      envPaths,
      sekarangMs,
      deps: { runner: buatRunnerKosong(), hapusFile: hapusFileToctou },
    });

    expect(sudahDitukar).toBe(true);
    expect(fs.existsSync(filePenting)).toBe(true);
    expect(fs.readFileSync(filePenting, 'utf8')).toBe('isi-penting-utuh');
  });

  it('tidak mengeksekusi Clear-RecycleBin jika signal dibatalkan saat pengukuran awal berjalan', async () => {
    const rootDir = buatTempDirUji('cleandows-bersih-abort-rb-');
    const envPaths = buatEnvFixture(rootDir);
    const controller = new AbortController();
    const skripDipanggil: string[] = [];

    const mockRunner = vi.fn<ExecFileRunner>().mockImplementation(async (_file, args) => {
      const skrip = dekodeSkrip(args);
      skripDipanggil.push(skrip);
      if (skrip.includes('SHQueryRecycleBinW')) {
        controller.abort();
        return { stdout: JSON.stringify({ totalByte: 5000, jumlahFile: 5 }), stderr: '' };
      }
      return { stdout: '', stderr: '' };
    });

    const hasil = await bersihkanKategoriTerpilih({
      kategoriIds: ['recycle-bin'],
      isAdmin: false,
      envPaths,
      signal: controller.signal,
      deps: { runner: mockRunner },
    });

    expect(hasil.dibatalkan).toBe(true);
    expect(skripDipanggil.some((s) => s.includes('Clear-RecycleBin'))).toBe(false);
  });
});
