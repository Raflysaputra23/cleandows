import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bangunKatalogSampah } from '../electron/main/katalogSampah';
import { deteksiBrowserAktif, pindaiSemuaSampah } from '../electron/main/scannerSampah';
import type { ExecFileRunner } from '../electron/main/jembatanWindows';
import type { EnvPaths } from '../electron/main/penjagaKeamananPath';

const KONSEKUENSI_DEV_CACHE =
  'Aman dihapus, namun paket perlu diunduh ulang saat instalasi berikutnya.';

const daftarTempDir: string[] = [];

function buatTempDirUji(awalan: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), awalan));
  daftarTempDir.push(dir);
  return dir;
}

function tulisFileUkuran(filePath: string, ukuranByte: number): number {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, Buffer.alloc(ukuranByte, 65));
  return ukuranByte;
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

describe('katalogSampah dan scannerSampah', () => {
  it('membangun 18 kategori lengkap tanpa Prefetch dan menduplikasi path yang sama', async () => {
    const rootDir = buatTempDirUji('cleandows-katalog-');
    const envPaths = buatEnvFixture(rootDir);
    const katalog = await bangunKatalogSampah(envPaths);

    expect(katalog).toHaveLength(18);
    expect(katalog.filter((item) => item.grup === 'aman-user')).toHaveLength(6);
    expect(katalog.filter((item) => item.grup === 'aman-sistem')).toHaveLength(4);
    expect(katalog.filter((item) => item.grup === 'dev-cache')).toHaveLength(8);

    const userTemp = katalog.find((item) => item.id === 'user-temp');
    expect(userTemp?.daftarPath).toHaveLength(1);

    for (const item of katalog) {
      expect(item.id.toLowerCase()).not.toContain('prefetch');
      expect(item.nama.toLowerCase()).not.toContain('prefetch');
      for (const target of item.daftarPath) {
        expect(target.toLowerCase()).not.toContain('prefetch');
      }
      if (item.grup === 'dev-cache') {
        expect(item.perluAdmin).toBe(false);
        expect(item.tercentangDefault).toBe(false);
        expect(item.konsekuensi).toBe(KONSEKUENSI_DEV_CACHE);
      }
    }

    const pnpm = katalog.find((item) => item.id === 'dev-pnpm');
    expect(pnpm?.daftarPath.some((p) => p.toLowerCase().includes('pnpm-store'))).toBe(false);
  });

  it('memindai area user dan browser cache tanpa menyentuh file profil sensitif', async () => {
    const rootDir = buatTempDirUji('cleandows-scan-user-');
    const envPaths = buatEnvFixture(rootDir);

    const byteTemp =
      tulisFileUkuran(path.join(envPaths.tempDir, 'a.tmp'), 100) +
      tulisFileUkuran(path.join(envPaths.tempDir, 'sub', 'b.tmp'), 600) +
      tulisFileUkuran(path.join(envPaths.tempDir, 'c.tmp'), 250) +
      tulisFileUkuran(path.join(envPaths.tempDir, 'd.tmp'), 900) +
      tulisFileUkuran(path.join(envPaths.tempDir, 'e.tmp'), 400) +
      tulisFileUkuran(path.join(envPaths.tempDir, 'f.tmp'), 50) +
      tulisFileUkuran(path.join(envPaths.tempDir, 'g.tmp'), 750);

    const explorerDir = path.join(envPaths.localAppData, 'Microsoft', 'Windows', 'Explorer');
    const byteThumb =
      tulisFileUkuran(path.join(explorerDir, 'thumbcache_32.db'), 120) +
      tulisFileUkuran(path.join(explorerDir, 'iconcache_256.db'), 180);
    tulisFileUkuran(path.join(explorerDir, 'catatan.txt'), 999);
    tulisFileUkuran(path.join(explorerDir, 'custom.db'), 888);

    const byteShader = tulisFileUkuran(path.join(envPaths.localAppData, 'D3DSCache', 'shader.bin'), 210);
    const byteWer =
      tulisFileUkuran(path.join(envPaths.localAppData, 'CrashDumps', 'app.dmp'), 300) +
      tulisFileUkuran(
        path.join(envPaths.localAppData, 'Microsoft', 'Windows', 'WER', 'ReportArchive', 'r1.wer'),
        80,
      ) +
      tulisFileUkuran(
        path.join(envPaths.localAppData, 'Microsoft', 'Windows', 'WER', 'ReportQueue', 'r2.wer'),
        70,
      );

    const chromeDefault = path.join(envPaths.localAppData, 'Google', 'Chrome', 'User Data', 'Default');
    const chromeProfile1 = path.join(envPaths.localAppData, 'Google', 'Chrome', 'User Data', 'Profile 1');
    const edgeDefault = path.join(envPaths.localAppData, 'Microsoft', 'Edge', 'User Data', 'Default');
    const operaRoot = path.join(envPaths.localAppData, 'Opera Software', 'Opera Stable');
    const firefoxEntries = path.join(
      envPaths.localAppData,
      'Mozilla',
      'Firefox',
      'Profiles',
      'abc.default',
      'cache2',
      'entries',
    );
    const firefoxRoaming = path.join(
      envPaths.appData,
      'Mozilla',
      'Firefox',
      'Profiles',
      'abc.default',
    );

    const byteBrowser =
      tulisFileUkuran(path.join(chromeDefault, 'Cache', 'Cache_Data', 'data_1'), 110) +
      tulisFileUkuran(path.join(chromeDefault, 'Code Cache', 'js.bin'), 120) +
      tulisFileUkuran(path.join(chromeDefault, 'GPUCache', 'g1'), 130) +
      tulisFileUkuran(path.join(chromeDefault, 'GrShaderCache', 'gs1'), 140) +
      tulisFileUkuran(path.join(chromeDefault, 'ShaderCache', 's1'), 150) +
      tulisFileUkuran(path.join(chromeProfile1, 'Cache', 'Cache_Data', 'data_2'), 160) +
      tulisFileUkuran(path.join(edgeDefault, 'Cache', 'Cache_Data', 'edge_1'), 170) +
      tulisFileUkuran(path.join(operaRoot, 'Cache', 'Cache_Data', 'opera_1'), 180) +
      tulisFileUkuran(path.join(firefoxEntries, 'ff_entry'), 190);

    // File sensitif browser yang tidak boleh ikut dipindai
    const daftarFileSensitif = [
      path.join(chromeDefault, 'Cookies'),
      path.join(chromeDefault, 'Login Data'),
      path.join(chromeDefault, 'Bookmarks'),
      path.join(chromeDefault, 'History'),
      path.join(chromeDefault, 'Web Data'),
      path.join(chromeDefault, 'Cache', 'bukan_cache_data.tmp'),
      path.join(chromeProfile1, 'Cookies'),
      path.join(firefoxRoaming, 'places.sqlite'),
      path.join(firefoxRoaming, 'cookies.sqlite'),
    ];
    for (const fileSensitif of daftarFileSensitif) {
      tulisFileUkuran(fileSensitif, 4096);
    }

    const mockRunner = vi.fn<ExecFileRunner>().mockImplementation(async (_file, args) => {
      const skrip = Buffer.from(args[3], 'base64').toString('utf16le');
      if (skrip.includes('SHQueryRecycleBinW')) {
        return { stdout: JSON.stringify({ totalByte: 500, jumlahFile: 3 }), stderr: '' };
      }
      if (skrip.includes('Get-Process')) {
        return { stdout: JSON.stringify(['chrome', 'firefox']), stderr: '' };
      }
      return { stdout: '', stderr: '' };
    });

    const hasil = await pindaiSemuaSampah({
      isAdmin: false,
      envPaths,
      deps: { runner: mockRunner },
    });

    expect(hasil.dibatalkan).toBe(false);
    expect(hasil.browserAktif).toEqual(['Google Chrome', 'Mozilla Firefox']);

    const peta = new Map(hasil.kategori.map((item) => [item.id, item]));
    const hasilTemp = peta.get('user-temp');
    expect(hasilTemp?.totalByte).toBe(byteTemp);
    expect(hasilTemp?.jumlahFile).toBe(7);
    expect(hasilTemp?.sampelTerbesar).toHaveLength(5);
    expect(hasilTemp?.sampelTerbesar.map((s) => s.ukuranByte)).toEqual([900, 750, 600, 400, 250]);

    expect(peta.get('recycle-bin')?.totalByte).toBe(500);
    expect(peta.get('recycle-bin')?.jumlahFile).toBe(3);

    expect(peta.get('thumbnail-cache')?.totalByte).toBe(byteThumb);
    expect(peta.get('thumbnail-cache')?.jumlahFile).toBe(2);

    expect(peta.get('directx-shader')?.totalByte).toBe(byteShader);
    expect(peta.get('user-wer-dumps')?.totalByte).toBe(byteWer);

    const hasilBrowser = peta.get('browser-cache');
    expect(hasilBrowser?.totalByte).toBe(byteBrowser);
    expect(hasilBrowser?.jumlahFile).toBe(9);
    for (const sampel of hasilBrowser?.sampelTerbesar ?? []) {
      const namaLower = sampel.path.toLowerCase();
      expect(namaLower).not.toContain('cookies');
      expect(namaLower).not.toContain('login data');
      expect(namaLower).not.toContain('bookmarks');
      expect(namaLower).not.toContain('history');
      expect(namaLower).not.toContain('web data');
      expect(namaLower).not.toContain('places.sqlite');
      expect(namaLower).not.toContain('bukan_cache_data.tmp');
    }

    expect(hasil.totalByteSiapBersih).toBe(
      byteTemp + 500 + byteThumb + byteShader + byteWer + byteBrowser,
    );
  });

  it('mengunci kategori area sistem saat bukan admin dan memindai saat admin tanpa Prefetch', async () => {
    const rootDir = buatTempDirUji('cleandows-scan-sistem-');
    const envPaths = buatEnvFixture(rootDir);

    const byteWinTemp = tulisFileUkuran(path.join(envPaths.windowsDir, 'Temp', 'w.tmp'), 310);
    const byteWu = tulisFileUkuran(
      path.join(envPaths.windowsDir, 'SoftwareDistribution', 'Download', 'wu.cab'),
      420,
    );
    const doDirWin11 = path.join(
      envPaths.windowsDir,
      'ServiceProfiles',
      'NetworkService',
      'AppData',
      'Local',
      'Microsoft',
      'Windows',
      'DeliveryOptimization',
      'Cache',
    );
    const byteDo =
      tulisFileUkuran(path.join(doDirWin11, 'do-win11.bin'), 200) +
      tulisFileUkuran(
        path.join(envPaths.windowsDir, 'SoftwareDistribution', 'DeliveryOptimization', 'Cache', 'do1.bin'),
        150,
      ) +
      tulisFileUkuran(
        path.join(envPaths.localAppData, 'Microsoft', 'Windows', 'DeliveryOptimization', 'Cache', 'do2.bin'),
        250,
      );
    const byteLog =
      tulisFileUkuran(
        path.join(envPaths.programData, 'Microsoft', 'Windows', 'WER', 'ReportArchive', 's1.wer'),
        100,
      ) +
      tulisFileUkuran(
        path.join(envPaths.programData, 'Microsoft', 'Windows', 'WER', 'ReportQueue', 's2.wer'),
        90,
      ) +
      tulisFileUkuran(path.join(envPaths.windowsDir, 'Minidump', 'mini.dmp'), 510);

    // File Prefetch palsu yang wajib diabaikan
    tulisFileUkuran(path.join(envPaths.windowsDir, 'Prefetch', 'APP.PF'), 9999);

    const hasilNonAdmin = await pindaiSemuaSampah({
      isAdmin: false,
      envPaths,
      deps: { runner: buatRunnerKosong() },
    });

    const idSistem = ['win-temp', 'windows-update', 'delivery-optimization', 'system-logs-dumps'] as const;
    for (const id of idSistem) {
      const kat = hasilNonAdmin.kategori.find((item) => item.id === id);
      expect(kat?.terkunci).toBe(true);
      expect(kat?.tercentangDefault).toBe(false);
      expect(kat?.totalByte).toBe(0);
      expect(kat?.jumlahFile).toBe(0);
    }
    expect(hasilNonAdmin.totalByteSiapBersih).toBe(0);

    const hasilAdmin = await pindaiSemuaSampah({
      isAdmin: true,
      envPaths,
      deps: { runner: buatRunnerKosong() },
    });

    const petaAdmin = new Map(hasilAdmin.kategori.map((item) => [item.id, item]));
    expect(petaAdmin.get('win-temp')?.terkunci).toBe(false);
    expect(petaAdmin.get('win-temp')?.tercentangDefault).toBe(true);
    expect(petaAdmin.get('win-temp')?.totalByte).toBe(byteWinTemp);
    expect(petaAdmin.get('windows-update')?.totalByte).toBe(byteWu);
    expect(petaAdmin.get('delivery-optimization')?.totalByte).toBe(byteDo);
    expect(petaAdmin.get('system-logs-dumps')?.totalByte).toBe(byteLog);
    expect(hasilAdmin.totalByteSiapBersih).toBe(byteWinTemp + byteWu + byteDo + byteLog);
  });

  it('hanya menampilkan dev cache yang terdeteksi terisi dengan tercentangDefault false', async () => {
    const rootDir = buatTempDirUji('cleandows-scan-dev-');
    const envPaths = buatEnvFixture(rootDir);

    const byteNpm =
      tulisFileUkuran(path.join(envPaths.localAppData, 'npm-cache', 'pkg1.tgz'), 300) +
      tulisFileUkuran(path.join(envPaths.appData, 'npm-cache', 'pkg2.tgz'), 200);

    const codeDir = path.join(envPaths.appData, 'Code');
    const byteVscode =
      tulisFileUkuran(path.join(codeDir, 'Cache', 'c1'), 100) +
      tulisFileUkuran(path.join(codeDir, 'CachedData', 'cd1'), 110) +
      tulisFileUkuran(path.join(codeDir, 'CachedExtensionVSIXs', 'ext.vsix'), 120) +
      tulisFileUkuran(path.join(codeDir, 'GPUCache', 'g1'), 130);

    // File penting VS Code dan pnpm-store yang wajib diabaikan
    tulisFileUkuran(path.join(codeDir, 'User', 'settings.json'), 5000);
    tulisFileUkuran(path.join(codeDir, 'User', 'globalStorage', 'state.vscdb'), 5000);
    tulisFileUkuran(path.join(envPaths.userProfile, '.vscode', 'extensions', 'ext.js'), 5000);
    tulisFileUkuran(path.join(envPaths.localAppData, 'pnpm-store', 'store.bin'), 5000);

    const hasil = await pindaiSemuaSampah({
      isAdmin: false,
      envPaths,
      deps: { runner: buatRunnerKosong() },
    });

    const devKategori = hasil.kategori.filter((item) => item.grup === 'dev-cache');
    expect(devKategori.map((item) => item.id).sort()).toEqual(['dev-npm', 'dev-vscode']);

    for (const item of devKategori) {
      expect(item.tercentangDefault).toBe(false);
      expect(item.konsekuensi).toBe(KONSEKUENSI_DEV_CACHE);
    }

    expect(devKategori.find((item) => item.id === 'dev-npm')?.totalByte).toBe(byteNpm);
    expect(devKategori.find((item) => item.id === 'dev-vscode')?.totalByte).toBe(byteVscode);
    expect(hasil.totalByteSiapBersih).toBe(0);
  });

  it('melewati NTFS junction, direktori aplikasi sendiri, dan error file terkunci', async () => {
    const rootDir = buatTempDirUji('cleandows-scan-aman-');
    const envPaths = buatEnvFixture(rootDir);

    const luarDir = path.join(rootDir, 'luar-pribadi');
    tulisFileUkuran(path.join(luarDir, 'rahasia.docx'), 8192);

    const appDir = path.join(envPaths.tempDir, 'cleandows-app');
    const execPath = path.join(appDir, 'Cleandows.exe');
    tulisFileUkuran(execPath, 4096);
    tulisFileUkuran(path.join(appDir, 'app.dll'), 2048);

    const byteAman = tulisFileUkuran(path.join(envPaths.tempDir, 'sah.tmp'), 333);
    const junctionDiTemp = path.join(envPaths.tempDir, 'tautan-keluar');
    fs.symlinkSync(luarDir, junctionDiTemp, 'junction');

    const fileTerkunci = path.join(envPaths.tempDir, 'terkunci.tmp');
    tulisFileUkuran(fileTerkunci, 777);

    // Junction pada subfolder cache browser juga wajib dilewati
    const chromeCacheDir = path.join(
      envPaths.localAppData,
      'Google',
      'Chrome',
      'User Data',
      'Default',
      'Cache',
    );
    fs.mkdirSync(chromeCacheDir, { recursive: true });
    fs.symlinkSync(luarDir, path.join(chromeCacheDir, 'Cache_Data'), 'junction');

    const lstatAsli = fs.promises.lstat.bind(fs.promises);
    const lstatMock = (async (target: fs.PathLike, opts?: fs.StatOptions) => {
      if (path.win32.resolve(String(target)).toLowerCase() === path.win32.resolve(fileTerkunci).toLowerCase()) {
        const err = Object.assign(new Error('File sedang dipakai'), { code: 'EBUSY' });
        throw err;
      }
      return lstatAsli(target, opts as undefined);
    }) as typeof fs.promises.lstat;

    const hasil = await pindaiSemuaSampah({
      isAdmin: false,
      envPaths,
      execPath,
      deps: { runner: buatRunnerKosong(), lstat: lstatMock },
    });

    const hasilTemp = hasil.kategori.find((item) => item.id === 'user-temp');
    expect(hasilTemp?.totalByte).toBe(byteAman);
    expect(hasilTemp?.jumlahFile).toBe(1);

    const hasilBrowser = hasil.kategori.find((item) => item.id === 'browser-cache');
    expect(hasilBrowser?.totalByte).toBe(0);
    expect(hasilBrowser?.jumlahFile).toBe(0);
  });

  it('membatalkan scan saat signal di-abort dan mendeteksi browser aktif dari mock runner', async () => {
    const rootDir = buatTempDirUji('cleandows-scan-abort-');
    const envPaths = buatEnvFixture(rootDir);
    tulisFileUkuran(path.join(envPaths.tempDir, 'a.tmp'), 123);

    const controller = new AbortController();
    const hasilAbort = await pindaiSemuaSampah({
      isAdmin: false,
      envPaths,
      signal: controller.signal,
      onProgress: () => {
        controller.abort();
      },
      deps: { runner: buatRunnerKosong() },
    });
    expect(hasilAbort.dibatalkan).toBe(true);

    const controllerAwal = new AbortController();
    controllerAwal.abort();
    const hasilSudahAbort = await pindaiSemuaSampah({
      isAdmin: false,
      envPaths,
      signal: controllerAwal.signal,
      deps: { runner: buatRunnerKosong() },
    });
    expect(hasilSudahAbort.dibatalkan).toBe(true);

    const mockBrowserRunner = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: JSON.stringify(['chrome', 'msedge', 'brave', 'opera', 'vivaldi', 'firefox', 'chrome', 'notepad']),
      stderr: '',
    });
    await expect(deteksiBrowserAktif({ runner: mockBrowserRunner })).resolves.toEqual([
      'Google Chrome',
      'Microsoft Edge',
      'Brave',
      'Opera',
      'Vivaldi',
      'Mozilla Firefox',
    ]);

    const mockSingleRunner = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: JSON.stringify('msedge'),
      stderr: '',
    });
    await expect(deteksiBrowserAktif({ runner: mockSingleRunner })).resolves.toEqual([
      'Microsoft Edge',
    ]);

    const mockErrorRunner = vi.fn<ExecFileRunner>().mockRejectedValue(new Error('gagal'));
    await expect(deteksiBrowserAktif({ runner: mockErrorRunner })).resolves.toEqual([]);
  });

  it('menggunakan fallback PowerShell untuk delivery-optimization saat folder kosong dan aman saat recycle bin gagal', async () => {
    const rootDir = buatTempDirUji('cleandows-scan-fallback-');
    const envPaths = buatEnvFixture(rootDir);

    const mockRunner = vi.fn<ExecFileRunner>().mockImplementation(async (_file, args) => {
      const skrip = Buffer.from(args[3], 'base64').toString('utf16le');
      if (skrip.includes('SHQueryRecycleBinW')) {
        throw new Error('COM gagal');
      }
      if (skrip.includes('Get-DeliveryOptimizationStatus')) {
        return { stdout: JSON.stringify({ totalByte: 1024, jumlahFile: 2 }), stderr: '' };
      }
      return { stdout: '', stderr: '' };
    });

    const hasil = await pindaiSemuaSampah({
      isAdmin: true,
      envPaths,
      deps: { runner: mockRunner },
    });

    const peta = new Map(hasil.kategori.map((item) => [item.id, item]));
    expect(peta.get('recycle-bin')?.totalByte).toBe(0);
    expect(peta.get('recycle-bin')?.jumlahFile).toBe(0);
    expect(peta.get('recycle-bin')?.catatan).toBeTruthy();

    expect(peta.get('delivery-optimization')?.totalByte).toBe(1024);
    expect(peta.get('delivery-optimization')?.jumlahFile).toBe(2);
  });

  it('mengenumerasi drive tetap untuk SHQueryRecycleBinW dengan fallback Shell.Application aman', async () => {
    const rootDir = buatTempDirUji('cleandows-scan-rb-script-');
    const envPaths = buatEnvFixture(rootDir);
    let skripRecycleBin = '';

    const mockRunner = vi.fn<ExecFileRunner>().mockImplementation(async (_file, args) => {
      const skrip = Buffer.from(args[3], 'base64').toString('utf16le');
      if (skrip.includes('SHQueryRecycleBinW')) {
        skripRecycleBin = skrip;
        return { stdout: JSON.stringify({ totalByte: 2048, jumlahFile: 4 }), stderr: '' };
      }
      return { stdout: '', stderr: '' };
    });

    const hasil = await pindaiSemuaSampah({
      isAdmin: false,
      envPaths,
      deps: { runner: mockRunner },
    });

    expect(hasil.kategori.find((item) => item.id === 'recycle-bin')?.totalByte).toBe(2048);
    expect(skripRecycleBin).toContain('[System.IO.DriveInfo]::GetDrives()');
    expect(skripRecycleBin).toContain("DriveType -eq 'Fixed' -and $_.IsReady");
    expect(skripRecycleBin).toContain('SHQueryRecycleBinW($drive.Name, [ref]$info)');
    expect(skripRecycleBin).not.toContain('SHQueryRecycleBinW($null');
    expect(skripRecycleBin).toContain('if (-not $adaSukses)');
    expect(skripRecycleBin).toContain('$ns = $shell.Namespace(0xA)');
    expect(skripRecycleBin).toContain('if ($ns)');
  });

  it('tetap memeriksa tautan atau reparse pada cabang fallthrough stats.isDirectory', async () => {
    const rootDir = buatTempDirUji('cleandows-scan-fallthrough-');
    const envPaths = buatEnvFixture(rootDir);
    const byteSah = tulisFileUkuran(path.join(envPaths.tempDir, 'aman.tmp'), 111);
    const dirTautanSamar = path.join(envPaths.tempDir, 'reparse-samar');
    tulisFileUkuran(path.join(dirTautanSamar, 'tidak-boleh-dihitung.tmp'), 9000);

    const readdirAsli = fs.promises.readdir.bind(fs.promises);
    const lstatAsli = fs.promises.lstat.bind(fs.promises);
    const pathTargetNorm = path.win32.resolve(dirTautanSamar).toLowerCase();
    const pathTempNorm = path.win32.resolve(envPaths.tempDir).toLowerCase();
    let hitunganLstatTarget = 0;

    const readdirMock = (async (target: fs.PathLike, opts?: fs.ObjectEncodingOptions) => {
      const targetNorm = path.win32.resolve(String(target)).toLowerCase();
      if (targetNorm === pathTargetNorm) {
        throw new Error('Tidak boleh membaca isi folder reparse');
      }
      if (targetNorm === pathTempNorm) {
        return [
          {
            name: 'aman.tmp',
            isDirectory: () => false,
            isSymbolicLink: () => false,
          },
          {
            name: 'reparse-samar',
            isDirectory: () => false,
            isSymbolicLink: () => false,
          },
        ] as unknown as fs.Dirent[];
      }
      return readdirAsli(target, opts as { withFileTypes: true });
    }) as unknown as typeof fs.promises.readdir;

    const lstatMock = (async (target: fs.PathLike, opts?: fs.StatOptions) => {
      const targetNorm = path.win32.resolve(String(target)).toLowerCase();
      if (targetNorm === pathTargetNorm) {
        hitunganLstatTarget += 1;
        const statsAsli = await lstatAsli(target, opts as undefined);
        // Panggilan pertama mensimulasikan mismatch dirent/lstat, panggilan kedua terdeteksi sebagai reparse
        if (hitunganLstatTarget >= 2) {
          return Object.assign(Object.create(Object.getPrototypeOf(statsAsli)), statsAsli, {
            isDirectory: () => true,
            isSymbolicLink: () => true,
            isFile: () => false,
          });
        }
        return statsAsli;
      }
      return lstatAsli(target, opts as undefined);
    }) as typeof fs.promises.lstat;

    const hasil = await pindaiSemuaSampah({
      isAdmin: false,
      envPaths,
      deps: {
        runner: buatRunnerKosong(),
        readdir: readdirMock,
        lstat: lstatMock,
      },
    });

    const hasilTemp = hasil.kategori.find((item) => item.id === 'user-temp');
    expect(hasilTemp?.totalByte).toBe(byteSah);
    expect(hasilTemp?.jumlahFile).toBe(1);
    expect(hitunganLstatTarget).toBe(2);
  });

  it('menolak NTFS junction perantara pada 11 kategori non-browser agar tidak masuk katalog maupun hasil scan', async () => {
    const rootDir = buatTempDirUji('cleandows-junction-perantara-');
    const envPaths = buatEnvFixture(rootDir);

    const proyekLuar = path.join(rootDir, 'proyek-penting-gradle');
    tulisFileUkuran(path.join(proyekLuar, 'caches', 'build.bin'), 4096);

    const kodeLuar = path.join(rootDir, 'kode-luar-vscode');
    tulisFileUkuran(path.join(kodeLuar, 'Cache', 'rahasia.bin'), 2048);

    fs.mkdirSync(envPaths.userProfile, { recursive: true });
    fs.symlinkSync(proyekLuar, path.join(envPaths.userProfile, '.gradle'), 'junction');

    fs.mkdirSync(envPaths.appData, { recursive: true });
    fs.symlinkSync(kodeLuar, path.join(envPaths.appData, 'Code'), 'junction');

    const katalog = await bangunKatalogSampah(envPaths);
    expect(katalog.find((item) => item.id === 'dev-gradle')?.daftarPath).toEqual([]);
    expect(katalog.find((item) => item.id === 'dev-vscode')?.daftarPath).toEqual([]);

    const hasilScan = await pindaiSemuaSampah({
      isAdmin: false,
      envPaths,
      deps: { runner: buatRunnerKosong() },
    });
    expect(hasilScan.kategori.find((item) => item.id === 'dev-gradle')).toBeUndefined();
    expect(hasilScan.kategori.find((item) => item.id === 'dev-vscode')).toBeUndefined();
    expect(fs.existsSync(path.join(proyekLuar, 'caches', 'build.bin'))).toBe(true);
    expect(fs.existsSync(path.join(kodeLuar, 'Cache', 'rahasia.bin'))).toBe(true);
  });

  it('mendeduplikasi tempDir di bawah LocalAppData\\Temp (sesi RDP / nested alias) agar tidak dihitung dua kali', async () => {
    const rootDir = buatTempDirUji('cleandows-temp-nested-');
    const envBase = buatEnvFixture(rootDir);
    const tempRdp = path.join(envBase.localAppData, 'Temp', 'session-2');
    const envRdp: EnvPaths = {
      ...envBase,
      tempDir: tempRdp,
    };

    const byteFile = tulisFileUkuran(path.join(tempRdp, 'cache.tmp'), 1024);
    const katalog = await bangunKatalogSampah(envRdp);
    const userTemp = katalog.find((item) => item.id === 'user-temp');
    expect(userTemp?.daftarPath).toHaveLength(1);

    const hasilScan = await pindaiSemuaSampah({
      isAdmin: false,
      envPaths: envRdp,
      deps: { runner: buatRunnerKosong() },
    });
    const hasilTemp = hasilScan.kategori.find((item) => item.id === 'user-temp');
    expect(hasilTemp?.totalByte).toBe(byteFile);
    expect(hasilTemp?.jumlahFile).toBe(1);
  });
});
