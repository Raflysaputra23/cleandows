import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ambilEnvPathsWindows,
  apakahDiDalamDirektoriAplikasi,
  apakahPathTerlarang,
  apakahTautanAtauReparse,
  bolehPindahKeRecycleBin,
  normalisasiPathWindows,
  validasiPathDiDalamRoot,
  type EnvPaths,
} from '../electron/main/penjagaKeamananPath';

const ENV_PATHS_CONTOH: EnvPaths = {
  userProfile: 'C:\\Users\\Rafly',
  localAppData: 'C:\\Users\\Rafly\\AppData\\Local',
  appData: 'C:\\Users\\Rafly\\AppData\\Roaming',
  tempDir: 'C:\\Users\\Rafly\\AppData\\Local\\Temp',
  windowsDir: 'C:\\Windows',
  programData: 'C:\\ProgramData',
  systemDrive: 'C:',
};

const daftarTempDir: string[] = [];

function buatTempDirUji(awalan: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), awalan));
  daftarTempDir.push(dir);
  return dir;
}

afterEach(() => {
  while (daftarTempDir.length > 0) {
    const dir = daftarTempDir.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('penjagaKeamananPath', () => {
  it('mengambil dan menurunkan EnvPaths Windows dari environment', () => {
    const hasil = ambilEnvPathsWindows({
      USERPROFILE: 'D:\\Pengguna\\Rafly',
      SystemDrive: 'D:',
    });

    expect(hasil.userProfile).toBe('D:\\Pengguna\\Rafly');
    expect(hasil.localAppData).toBe('D:\\Pengguna\\Rafly\\AppData\\Local');
    expect(hasil.appData).toBe('D:\\Pengguna\\Rafly\\AppData\\Roaming');
    expect(hasil.tempDir).toBe('D:\\Pengguna\\Rafly\\AppData\\Local\\Temp');
    expect(hasil.windowsDir).toBe('D:\\Windows');
    expect(hasil.programData).toBe('D:\\ProgramData');
    expect(hasil.systemDrive).toBe('D:');
  });

  it('menormalisasi path Windows secara case-insensitive dan konsisten', () => {
    expect(normalisasiPathWindows('C:\\')).toBe('c:\\');
    expect(normalisasiPathWindows('C:')).toBe('c:\\');
    expect(normalisasiPathWindows('C:\\Windows\\System32\\')).toBe('c:\\windows\\system32');
    expect(normalisasiPathWindows('C:\\TempRoot\\..\\Documents\\Skripsi.DOCX')).toBe(
      'c:\\documents\\skripsi.docx',
    );
    expect(normalisasiPathWindows('   ')).toBe('');
    expect(normalisasiPathWindows('C:\\Temp\0jahat')).toBe('');
  });

  it('menolak path sistem, root, UNC, folder pribadi, dan AppData langsung via apakahPathTerlarang', () => {
    const daftarTerlarang = [
      'C:\\',
      'D:\\',
      'C:',
      '\\\\server\\share\\file',
      '//server/share/file',
      '\\/server/share/file',
      '/\\server/share/file',
      '\\\\?\\C:\\Windows\\System32',
      'C:\\Windows',
      'C:\\Windows\\System32',
      'C:\\Windows\\System32\\cmd.exe',
      'C:\\Windows\\WinSxS',
      'C:\\Windows\\WinSxS\\Manifests\\a.manifest',
      'C:\\Windows\\Prefetch',
      'C:\\Windows\\Prefetch\\APP.PF',
      'C:\\Program Files',
      'C:\\Program Files\\App\\app.exe',
      'C:\\Program Files (x86)',
      'C:\\Program Files (x86)\\App\\app.exe',
      ENV_PATHS_CONTOH.userProfile,
      'C:\\Users\\Rafly\\Documents',
      'C:\\Users\\Rafly\\Documents\\skripsi.docx',
      'C:\\Users\\Rafly\\Desktop',
      'C:\\Users\\Rafly\\Desktop\\rahasia.txt',
      'C:\\Users\\Rafly\\Pictures',
      'C:\\Users\\Rafly\\Pictures\\liburan.jpg',
      'C:\\Users\\Rafly\\Videos',
      'C:\\Users\\Rafly\\Videos\\rekaman.mp4',
      'C:\\Users\\Rafly\\Music',
      'C:\\Users\\Rafly\\Music\\lagu.mp3',
      'C:\\Users\\Rafly\\AppData',
      'C:\\Users\\Rafly\\AppData\\Local',
      'C:\\Users\\Rafly\\AppData\\Roaming',
      'C:\\Users\\Rafly\\AppData\\LocalLow',
      'C:\\Users\\Rafly\\Downloads',
      'C:\\hiberfil.sys',
      'C:\\pagefile.sys',
      'C:\\swapfile.sys',
      '',
    ];

    for (const target of daftarTerlarang) {
      expect(apakahPathTerlarang(target, ENV_PATHS_CONTOH), target).toBe(true);
    }

    expect(
      apakahPathTerlarang('C:\\Users\\Rafly\\AppData\\Local\\Temp\\sampah.tmp', ENV_PATHS_CONTOH),
    ).toBe(false);
    expect(
      apakahPathTerlarang('C:\\Users\\Rafly\\Downloads\\installer.exe', ENV_PATHS_CONTOH),
    ).toBe(false);
  });

  it('memvalidasi batas root pada validasiPathDiDalamRoot termasuk traversal dan prefix mirip', () => {
    expect(
      validasiPathDiDalamRoot('C:\\TempRoot', 'C:\\TempRoot\\..\\Documents\\skripsi.docx'),
    ).toBe(false);
    expect(validasiPathDiDalamRoot('C:\\TempRoot', 'C:\\TempRoot\\sub\\a.log')).toBe(true);
    expect(validasiPathDiDalamRoot('C:\\TempRoot', 'c:\\temproot\\Sub\\A.LOG')).toBe(true);
    expect(validasiPathDiDalamRoot('C:\\TempRoot', 'C:\\TempRootLain\\a.log')).toBe(false);
    expect(validasiPathDiDalamRoot('C:\\TempRoot', 'D:\\TempRoot\\a.log')).toBe(false);
    expect(validasiPathDiDalamRoot('C:\\TempRoot', 'C:\\TempRoot')).toBe(false);
    expect(validasiPathDiDalamRoot('\\/server/share', '\\/server/share/sub/a.log')).toBe(false);
    expect(validasiPathDiDalamRoot('/\\server/share', '/\\server/share/sub/a.log')).toBe(false);
  });

  it('mendeteksi NTFS directory junction nyata via lstat dan mengabaikan folder normal', async () => {
    const baseDir = buatTempDirUji('cleandows-junction-');
    const luarDir = path.join(baseDir, 'luar-pribadi');
    const filePenting = path.join(luarDir, 'skripsi.docx');
    const targetDir = path.join(baseDir, 'target-cache');
    const folderNormal = path.join(targetDir, 'folder-biasa');
    const junctionPath = path.join(targetDir, 'tautan-keluar');

    fs.mkdirSync(luarDir, { recursive: true });
    fs.writeFileSync(filePenting, 'isi penting', 'utf8');
    fs.mkdirSync(folderNormal, { recursive: true });
    fs.symlinkSync(luarDir, junctionPath, 'junction');

    await expect(apakahTautanAtauReparse(junctionPath)).resolves.toBe(true);
    await expect(apakahTautanAtauReparse(folderNormal)).resolves.toBe(false);
    expect(fs.existsSync(filePenting)).toBe(true);

    await expect(
      apakahTautanAtauReparse(path.join(baseDir, 'tidak-ada')),
    ).rejects.toThrow();
  });

  it('mendeteksi file di dalam direktori aplikasi Cleandows sendiri', () => {
    const execPath = 'C:\\Users\\Rafly\\AppData\\Local\\Temp\\cleandows\\Cleandows.exe';

    expect(
      apakahDiDalamDirektoriAplikasi(
        'C:\\Users\\Rafly\\AppData\\Local\\Temp\\cleandows\\app.dll',
        execPath,
      ),
    ).toBe(true);
    expect(
      apakahDiDalamDirektoriAplikasi(
        'C:\\Users\\Rafly\\AppData\\Local\\Temp\\cleandows-lain\\app.dll',
        execPath,
      ),
    ).toBe(false);
    expect(
      apakahDiDalamDirektoriAplikasi(
        'C:\\Users\\Rafly\\AppData\\Local\\Temp\\lain.tmp',
        execPath,
      ),
    ).toBe(false);
    expect(
      apakahDiDalamDirektoriAplikasi(
        '\\/server/share/app/app.dll',
        '\\/server/share/app/Cleandows.exe',
      ),
    ).toBe(false);
    expect(
      apakahDiDalamDirektoriAplikasi(
        '/\\server/share/app/app.dll',
        '/\\server/share/app/Cleandows.exe',
      ),
    ).toBe(false);
  });

  it('menggerbangi bolehPindahKeRecycleBin terhadap direktori, junction, file sistem, UNC, dan folder pribadi', async () => {
    const rootFixture = buatTempDirUji('cleandows-recycle-');
    const windowsDir = path.join(rootFixture, 'Windows');
    const programFilesDir = path.join(rootFixture, 'Program Files');
    const programFilesX86Dir = path.join(rootFixture, 'Program Files (x86)');
    const programDataDir = path.join(rootFixture, 'ProgramData');
    const userProfile = path.join(rootFixture, 'Users', 'Rafly');
    const localAppData = path.join(userProfile, 'AppData', 'Local');
    const appData = path.join(userProfile, 'AppData', 'Roaming');
    const tempDir = path.join(localAppData, 'Temp');
    const documentsDir = path.join(userProfile, 'Documents');
    const downloadsDir = path.join(userProfile, 'Downloads');

    for (const dir of [
      windowsDir,
      programFilesDir,
      programFilesX86Dir,
      programDataDir,
      tempDir,
      documentsDir,
      downloadsDir,
    ]) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const fileWindows = path.join(windowsDir, 'win.ini');
    const fileProgramFiles = path.join(programFilesDir, 'app.exe');
    const fileProgramFilesX86 = path.join(programFilesX86Dir, 'legacy.dll');
    const fileProgramData = path.join(programDataDir, 'data.bin');
    const fileHiber = path.join(rootFixture, 'hiberfil.sys');
    const filePage = path.join(rootFixture, 'pagefile.sys');
    const fileSwap = path.join(rootFixture, 'swapfile.sys');
    const fileDokumen = path.join(documentsDir, 'skripsi.docx');
    const fileDownloadsAman = path.join(downloadsDir, 'setup.exe');
    const folderTarget = path.join(downloadsDir, 'subfolder');
    const luarTarget = path.join(rootFixture, 'luar-aman');
    const subLuarTarget = path.join(luarTarget, 'sub');
    const fileDiProyekLuar = path.join(luarTarget, 'file-proyek.ts');
    const fileNestedDiProyekLuar = path.join(subLuarTarget, 'nested.ts');
    const junctionDiDownloads = path.join(downloadsDir, 'junction-keluar');
    const junctionKeDocuments = path.join(downloadsDir, 'junction-ke-documents');

    for (const berkas of [
      fileWindows,
      fileProgramFiles,
      fileProgramFilesX86,
      fileProgramData,
      fileHiber,
      filePage,
      fileSwap,
      fileDokumen,
      fileDownloadsAman,
    ]) {
      fs.writeFileSync(berkas, 'uji', 'utf8');
    }

    fs.mkdirSync(folderTarget, { recursive: true });
    fs.mkdirSync(subLuarTarget, { recursive: true });
    fs.writeFileSync(fileDiProyekLuar, 'kode proyek', 'utf8');
    fs.writeFileSync(fileNestedDiProyekLuar, 'kode nested', 'utf8');
    fs.symlinkSync(luarTarget, junctionDiDownloads, 'junction');
    fs.symlinkSync(documentsDir, junctionKeDocuments, 'junction');

    const envFixture: EnvPaths = {
      userProfile,
      localAppData,
      appData,
      tempDir,
      windowsDir,
      programData: programDataDir,
      systemDrive: rootFixture,
    };

    const daftarDitolak = [
      folderTarget,
      junctionDiDownloads,
      path.join(junctionDiDownloads, 'file-proyek.ts'),
      path.join(junctionDiDownloads, 'sub', 'nested.ts'),
      path.join(junctionKeDocuments, 'skripsi.docx'),
      fileWindows,
      fileProgramFiles,
      fileProgramFilesX86,
      fileProgramData,
      fileHiber,
      filePage,
      fileSwap,
      fileDokumen,
      'C:\\Windows\\System32\\drivers\\etc\\hosts',
      'C:\\Program Files\\Common Files\\test.dll',
      'C:\\Program Files (x86)\\Common Files\\test.dll',
      'C:\\ProgramData\\Microsoft\\test.dat',
      'C:\\hiberfil.sys',
      'C:\\pagefile.sys',
      'C:\\swapfile.sys',
      '\\\\server\\share\\setup.exe',
      '\\/server/share/setup.exe',
      '/\\server/share/setup.exe',
      path.join(downloadsDir, 'tidak-ada.exe'),
    ];

    for (const target of daftarDitolak) {
      const hasil = await bolehPindahKeRecycleBin(target, envFixture);
      expect(hasil.boleh, target).toBe(false);
      expect(hasil.alasan).toBeTruthy();
    }

    const hasilAman = await bolehPindahKeRecycleBin(fileDownloadsAman, envFixture);
    expect(hasilAman).toEqual({ boleh: true });
  });

  it('melindungi folder pribadi di bawah OneDrive, folder sistem root drive, dan file registry hive', () => {
    const envDenganOneDrive = ambilEnvPathsWindows({
      USERPROFILE: 'D:\\Akun\\Rafly',
      LOCALAPPDATA: 'D:\\Akun\\Rafly\\AppData\\Local',
      APPDATA: 'D:\\Akun\\Rafly\\AppData\\Roaming',
      OneDrive: 'D:\\Akun\\Rafly\\OneDrive',
      OneDriveCommercial: 'D:\\Akun\\Rafly\\OneDrive - Kampus',
      SystemDrive: 'C:',
      WINDIR: 'C:\\Windows',
      PROGRAMDATA: 'C:\\ProgramData',
    });

    const daftarTerproteksi = [
      'D:\\Akun\\Rafly\\OneDrive',
      'D:\\Akun\\Rafly\\OneDrive\\Documents\\skripsi-final.docx',
      'D:\\Akun\\Rafly\\OneDrive\\Desktop\\shortcut.lnk',
      'D:\\Akun\\Rafly\\OneDrive\\Pictures\\foto.jpg',
      'D:\\Akun\\Rafly\\OneDrive - Kampus\\Documents\\catatan.pdf',
      'C:\\$Recycle.Bin\\S-1-5-21\\file.tmp',
      'D:\\System Volume Information\\tracking.log',
      'C:\\Boot\\BCD',
      'C:\\Recovery\\WindowsRE\\Winre.wim',
      'C:\\EFI\\Microsoft\\Boot\\bootmgfw.efi',
      'C:\\bootmgr',
      'D:\\Akun\\Rafly\\NTUSER.DAT',
      'D:\\Akun\\Rafly\\ntuser.dat.LOG1',
      'D:\\Akun\\Rafly\\AppData\\Local\\Microsoft\\Windows\\UsrClass.dat',
      'D:\\Akun\\Rafly\\AppData\\Local\\Microsoft\\Windows\\UsrClass.dat.LOG1',
    ];

    for (const target of daftarTerproteksi) {
      expect(apakahPathTerlarang(target, envDenganOneDrive), target).toBe(true);
    }

    expect(
      apakahPathTerlarang('D:\\Akun\\Rafly\\OneDrive\\CacheSementara\\lampiran.tmp', envDenganOneDrive),
    ).toBe(false);
    expect(
      apakahPathTerlarang('D:\\Akun\\Rafly\\Downloads\\arsip-kuliah.zip', envDenganOneDrive),
    ).toBe(false);
  });
});
