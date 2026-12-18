import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface EnvPaths {
  userProfile: string;
  localAppData: string;
  appData: string;
  tempDir: string;
  windowsDir: string;
  programData: string;
  systemDrive: string;
  oneDriveDirs?: string[];
}

export interface DepsFilesystem {
  lstat?: typeof fs.promises.lstat;
  realpath?: typeof fs.promises.realpath;
}

const POLA_DRIVE_ONLY = /^[a-zA-Z]:$/;
const POLA_DRIVE_ROOT = /^[a-z]:\\$/;
const POLA_FOLDER_SISTEM_ROOT =
  /^[a-z]:\\(\$recycle\.bin|system volume information|boot|recovery|efi)(?:\\|$)/;
const POLA_FILE_MEMORI_ROOT =
  /^[a-z]:\\(hiberfil\.sys|pagefile\.sys|swapfile\.sys|bootmgr|bootnxt|bootsect\.bak)$/;
const NAMA_FOLDER_SISTEM_ROOT = [
  '$Recycle.Bin',
  'System Volume Information',
  'Boot',
  'Recovery',
  'EFI',
];
const NAMA_FILE_SISTEM_ROOT = [
  'hiberfil.sys',
  'pagefile.sys',
  'swapfile.sys',
  'bootmgr',
  'bootnxt',
  'bootsect.bak',
];
const NAMA_FOLDER_PRIBADI_USER = ['Documents', 'Desktop', 'Pictures', 'Videos', 'Music'];

function ambilEnv(sumber: NodeJS.ProcessEnv, ...daftarKunci: string[]): string | undefined {
  for (const kunci of daftarKunci) {
    const langsung = sumber[kunci];
    if (typeof langsung === 'string' && langsung.trim() !== '') {
      return langsung.trim();
    }

    const kunciLower = kunci.toLowerCase();
    for (const [nama, nilai] of Object.entries(sumber)) {
      if (nama.toLowerCase() === kunciLower && typeof nilai === 'string' && nilai.trim() !== '') {
        return nilai.trim();
      }
    }
  }
  return undefined;
}

function apakahUncAtauDevice(rawPath: string, normPath?: string): boolean {
  const bersih = rawPath.trim().replace(/\//g, '\\');
  if (bersih.startsWith('\\\\')) {
    return true;
  }
  return Boolean(normPath && normPath.replace(/\//g, '\\').startsWith('\\\\'));
}

function apakahDriveRoot(normPath: string): boolean {
  return POLA_DRIVE_ROOT.test(normPath);
}

function akarSystemDrive(systemDrive: string): string {
  const bersih = systemDrive.trim();
  if (/^[a-zA-Z]:\\?$/.test(bersih)) {
    return `${bersih.slice(0, 2).toLowerCase()}\\`;
  }
  return normalisasiPathWindows(bersih) || 'c:\\';
}

function apakahSamaAtauDiDalam(indukNorm: string, targetNorm: string): boolean {
  if (!indukNorm || !targetNorm) {
    return false;
  }
  if (targetNorm === indukNorm) {
    return true;
  }
  const prefix = indukNorm.endsWith('\\') ? indukNorm : `${indukNorm}\\`;
  return targetNorm.startsWith(prefix);
}

function apakahAreaSistem(normTarget: string, envPaths: EnvPaths): boolean {
  const akarDrive = akarSystemDrive(envPaths.systemDrive);
  const windowsNorm = normalisasiPathWindows(envPaths.windowsDir);
  const programDataNorm = normalisasiPathWindows(envPaths.programData);

  const daftarIndukSistem = [
    'c:\\windows',
    'c:\\program files',
    'c:\\program files (x86)',
    'c:\\programdata',
    windowsNorm,
    programDataNorm,
    normalisasiPathWindows(path.win32.join(akarDrive, 'Program Files')),
    normalisasiPathWindows(path.win32.join(akarDrive, 'Program Files (x86)')),
    ...NAMA_FOLDER_SISTEM_ROOT.map((nama) =>
      normalisasiPathWindows(path.win32.join(akarDrive, nama)),
    ),
  ];

  if (daftarIndukSistem.some((induk) => apakahSamaAtauDiDalam(induk, normTarget))) {
    return true;
  }

  if (POLA_FOLDER_SISTEM_ROOT.test(normTarget) || POLA_FILE_MEMORI_ROOT.test(normTarget)) {
    return true;
  }

  const daftarFileMemori = NAMA_FILE_SISTEM_ROOT.map((nama) =>
    normalisasiPathWindows(path.win32.join(akarDrive, nama)),
  );
  return daftarFileMemori.includes(normTarget);
}

export function ambilEnvPathsWindows(env?: NodeJS.ProcessEnv): EnvPaths {
  const sumber = env ?? process.env;
  const userProfile = path.win32.resolve(ambilEnv(sumber, 'USERPROFILE') ?? os.homedir());
  const localAppData = path.win32.resolve(
    ambilEnv(sumber, 'LOCALAPPDATA') ?? path.win32.join(userProfile, 'AppData', 'Local'),
  );
  const appData = path.win32.resolve(
    ambilEnv(sumber, 'APPDATA') ?? path.win32.join(userProfile, 'AppData', 'Roaming'),
  );
  const tempDir = path.win32.resolve(
    ambilEnv(sumber, 'TEMP', 'TMP') ?? path.win32.join(localAppData, 'Temp'),
  );

  const windowsRaw = ambilEnv(sumber, 'WINDIR', 'SystemRoot');
  const systemDriveRaw = ambilEnv(sumber, 'SystemDrive');

  let systemDrive = 'C:';
  if (systemDriveRaw) {
    systemDrive = /^[a-zA-Z]:\\?$/.test(systemDriveRaw)
      ? systemDriveRaw.slice(0, 2)
      : path.win32.resolve(systemDriveRaw);
  } else if (windowsRaw && /^[a-zA-Z]:/.test(windowsRaw)) {
    systemDrive = windowsRaw.slice(0, 2);
  }

  const akarDrive = /^[a-zA-Z]:$/.test(systemDrive) ? `${systemDrive}\\` : systemDrive;
  const windowsDir = path.win32.resolve(windowsRaw ?? path.win32.join(akarDrive, 'Windows'));
  const programData = path.win32.resolve(
    ambilEnv(sumber, 'PROGRAMDATA', 'ALLUSERSPROFILE') ?? path.win32.join(akarDrive, 'ProgramData'),
  );
  const kandidatOneDrive = [
    ambilEnv(sumber, 'OneDrive'),
    ambilEnv(sumber, 'OneDriveConsumer'),
    ambilEnv(sumber, 'OneDriveCommercial'),
    path.win32.join(userProfile, 'OneDrive'),
  ].filter((nilai): nilai is string => Boolean(nilai));

  const seenOneDrive = new Set<string>();
  const oneDriveDirs: string[] = [];
  for (const dir of kandidatOneDrive) {
    const tersolusi = path.win32.resolve(dir);
    const norm = normalisasiPathWindows(tersolusi);
    if (norm && !seenOneDrive.has(norm)) {
      seenOneDrive.add(norm);
      oneDriveDirs.push(tersolusi);
    }
  }

  return {
    userProfile,
    localAppData,
    appData,
    tempDir,
    windowsDir,
    programData,
    systemDrive,
    oneDriveDirs,
  };
}

export function normalisasiPathWindows(targetPath: string): string {
  if (typeof targetPath !== 'string') {
    return '';
  }
  const bersih = targetPath.trim();
  if (!bersih || bersih.includes('\0')) {
    return '';
  }

  // Pastikan format "C:" menjadi "C:\" agar tidak bergantung pada working directory proses
  const siapResolve = POLA_DRIVE_ONLY.test(bersih) ? `${bersih}\\` : bersih;
  let hasil = path.win32.resolve(siapResolve).toLowerCase();

  if (!POLA_DRIVE_ROOT.test(hasil)) {
    hasil = hasil.replace(/\\+$/, '');
  }
  return hasil;
}

export function validasiPathDiDalamRoot(rootPath: string, targetPath: string): boolean {
  if (!rootPath || !targetPath) {
    return false;
  }
  if (apakahUncAtauDevice(rootPath) || apakahUncAtauDevice(targetPath)) {
    return false;
  }

  const rootNorm = normalisasiPathWindows(rootPath);
  const targetNorm = normalisasiPathWindows(targetPath);
  if (
    !rootNorm ||
    !targetNorm ||
    apakahUncAtauDevice(rootPath, rootNorm) ||
    apakahUncAtauDevice(targetPath, targetNorm)
  ) {
    return false;
  }

  return targetNorm !== rootNorm && apakahSamaAtauDiDalam(rootNorm, targetNorm);
}

export function apakahPathTerlarang(targetPath: string, envPaths: EnvPaths): boolean {
  if (!targetPath || apakahUncAtauDevice(targetPath)) {
    return true;
  }

  const norm = normalisasiPathWindows(targetPath);
  if (!norm || apakahUncAtauDevice(targetPath, norm) || apakahDriveRoot(norm)) {
    return true;
  }

  const akarDrive = akarSystemDrive(envPaths.systemDrive);
  const windowsNorm = normalisasiPathWindows(envPaths.windowsDir);
  const programDataNorm = normalisasiPathWindows(envPaths.programData);
  const userProfileNorm = normalisasiPathWindows(envPaths.userProfile);
  const localAppDataNorm = normalisasiPathWindows(envPaths.localAppData);
  const appDataNorm = normalisasiPathWindows(envPaths.appData);

  const kandidatOneDrive =
    envPaths.oneDriveDirs && envPaths.oneDriveDirs.length > 0
      ? envPaths.oneDriveDirs
      : [path.win32.join(envPaths.userProfile, 'OneDrive')];
  const daftarOneDriveNorm = kandidatOneDrive
    .map((dir) => normalisasiPathWindows(dir))
    .filter(Boolean);

  // Prefix yang dilarang mutlak beserta seluruh subfoldernya
  const daftarPrefixTerlarang = [
    'c:\\windows\\system32',
    'c:\\windows\\syswow64',
    'c:\\windows\\winsxs',
    'c:\\windows\\prefetch',
    'c:\\program files',
    'c:\\program files (x86)',
    normalisasiPathWindows(path.win32.join(windowsNorm, 'System32')),
    normalisasiPathWindows(path.win32.join(windowsNorm, 'SysWOW64')),
    normalisasiPathWindows(path.win32.join(windowsNorm, 'WinSxS')),
    normalisasiPathWindows(path.win32.join(windowsNorm, 'Prefetch')),
    normalisasiPathWindows(path.win32.join(akarDrive, 'Program Files')),
    normalisasiPathWindows(path.win32.join(akarDrive, 'Program Files (x86)')),
    ...NAMA_FOLDER_SISTEM_ROOT.map((nama) =>
      normalisasiPathWindows(path.win32.join(akarDrive, nama)),
    ),
    ...NAMA_FOLDER_PRIBADI_USER.map((nama) =>
      normalisasiPathWindows(path.win32.join(userProfileNorm, nama)),
    ),
    ...daftarOneDriveNorm.flatMap((oneDriveNorm) =>
      NAMA_FOLDER_PRIBADI_USER.map((nama) =>
        normalisasiPathWindows(path.win32.join(oneDriveNorm, nama)),
      ),
    ),
  ];

  if (daftarPrefixTerlarang.some((induk) => apakahSamaAtauDiDalam(induk, norm))) {
    return true;
  }

  if (POLA_FOLDER_SISTEM_ROOT.test(norm) || POLA_FILE_MEMORI_ROOT.test(norm)) {
    return true;
  }

  const namaBase = path.win32.basename(norm);
  const indukLangsung = normalisasiPathWindows(path.win32.dirname(norm));
  if (
    namaBase === 'ntuser.dat' ||
    namaBase === 'usrclass.dat' ||
    (indukLangsung === userProfileNorm && namaBase.startsWith('ntuser.dat.')) ||
    (indukLangsung === normalisasiPathWindows(path.win32.join(localAppDataNorm, 'Microsoft', 'Windows')) &&
      namaBase.startsWith('usrclass.dat.'))
  ) {
    return true;
  }

  // Folder induk yang tidak boleh dihapus langsung namun sub-isi amannya tetap boleh dipindai
  const daftarExactTerlarang = new Set<string>([
    'c:\\windows',
    'c:\\programdata',
    windowsNorm,
    programDataNorm,
    userProfileNorm,
    localAppDataNorm,
    appDataNorm,
    normalisasiPathWindows(path.win32.join(userProfileNorm, 'AppData')),
    normalisasiPathWindows(path.win32.join(userProfileNorm, 'AppData', 'LocalLow')),
    normalisasiPathWindows(path.win32.join(userProfileNorm, 'Downloads')),
    ...daftarOneDriveNorm,
    ...NAMA_FILE_SISTEM_ROOT.map((nama) =>
      normalisasiPathWindows(path.win32.join(akarDrive, nama)),
    ),
  ]);

  const indukUserProfile = normalisasiPathWindows(path.win32.dirname(userProfileNorm));
  if (indukUserProfile && !apakahDriveRoot(indukUserProfile)) {
    daftarExactTerlarang.add(indukUserProfile);
  }

  return daftarExactTerlarang.has(norm);
}

export async function apakahTautanAtauReparse(
  targetPath: string,
  deps?: Pick<DepsFilesystem, 'lstat'>,
): Promise<boolean> {
  if (typeof targetPath !== 'string' || targetPath.trim() === '' || targetPath.includes('\0')) {
    throw new Error('Path tidak valid.');
  }

  const lstatFn = deps?.lstat ?? fs.promises.lstat;
  const stats = await lstatFn(path.win32.resolve(targetPath.trim()));
  return stats.isSymbolicLink();
}

export function apakahDiDalamDirektoriAplikasi(targetPath: string, execPath: string): boolean {
  if (!targetPath || !execPath) {
    return false;
  }
  if (apakahUncAtauDevice(targetPath) || apakahUncAtauDevice(execPath)) {
    return false;
  }

  const targetNorm = normalisasiPathWindows(targetPath);
  const execNorm = normalisasiPathWindows(execPath);
  if (
    !targetNorm ||
    !execNorm ||
    apakahUncAtauDevice(targetPath, targetNorm) ||
    apakahUncAtauDevice(execPath, execNorm)
  ) {
    return false;
  }

  const dirAplikasi = normalisasiPathWindows(path.win32.dirname(execNorm));
  if (!dirAplikasi || apakahDriveRoot(dirAplikasi)) {
    return false;
  }

  return apakahSamaAtauDiDalam(dirAplikasi, targetNorm);
}

export async function apakahAdaIndukTautan(
  pathTerbaca: string,
  lstatFn: typeof fs.promises.lstat = fs.promises.lstat,
): Promise<boolean> {
  let saatIni = path.win32.dirname(pathTerbaca);
  while (true) {
    const statsInduk = await lstatFn(saatIni);
    if (statsInduk.isSymbolicLink()) {
      return true;
    }
    const indukBerikutnya = path.win32.dirname(saatIni);
    if (indukBerikutnya === saatIni) {
      return false;
    }
    saatIni = indukBerikutnya;
  }
}

export async function kanonisasiPathAman(
  targetPath: string,
  realpathFn: typeof fs.promises.realpath = fs.promises.realpath,
): Promise<string> {
  const tersolusi = path.win32.resolve(targetPath);
  try {
    return await realpathFn(tersolusi);
  } catch {
    return tersolusi;
  }
}

export async function bolehPindahKeRecycleBin(
  targetPath: string,
  envPaths: EnvPaths,
  deps?: DepsFilesystem,
): Promise<{ boleh: boolean; alasan?: string }> {
  if (typeof targetPath !== 'string' || targetPath.trim() === '' || targetPath.includes('\0')) {
    return { boleh: false, alasan: 'Path tidak valid.' };
  }
  if (apakahUncAtauDevice(targetPath)) {
    return { boleh: false, alasan: 'Path jaringan (UNC) tidak diizinkan.' };
  }

  const normTarget = normalisasiPathWindows(targetPath);
  if (!normTarget || apakahUncAtauDevice(targetPath, normTarget)) {
    return { boleh: false, alasan: 'Path tidak valid.' };
  }
  if (apakahDriveRoot(normTarget)) {
    return { boleh: false, alasan: 'Root drive tidak diizinkan.' };
  }
  if (apakahAreaSistem(normTarget, envPaths)) {
    return {
      boleh: false,
      alasan: 'File sistem Windows tidak boleh dipindahkan ke Recycle Bin.',
    };
  }
  if (apakahPathTerlarang(normTarget, envPaths)) {
    return {
      boleh: false,
      alasan: 'Path terlarang atau folder pribadi tidak boleh dipindahkan ke Recycle Bin.',
    };
  }

  const pathTerbaca = path.win32.resolve(targetPath.trim());
  const lstatFn = deps?.lstat ?? fs.promises.lstat;
  const realpathFn = deps?.realpath ?? fs.promises.realpath;

  let stats: fs.Stats;
  try {
    stats = await lstatFn(pathTerbaca);
  } catch {
    return { boleh: false, alasan: 'File tidak ditemukan atau tidak dapat diakses.' };
  }

  if (stats.isSymbolicLink()) {
    return { boleh: false, alasan: 'Tautan simbolik atau junction tidak diizinkan.' };
  }
  if (!stats.isFile()) {
    return {
      boleh: false,
      alasan: 'Hanya file biasa yang boleh dipindahkan ke Recycle Bin.',
    };
  }

  // Telusuri seluruh direktori induk hingga root drive agar junction pada induk ikut ditolak
  try {
    if (await apakahAdaIndukTautan(pathTerbaca, lstatFn)) {
      return {
        boleh: false,
        alasan: 'Tautan simbolik atau junction pada direktori induk tidak diizinkan.',
      };
    }
  } catch {
    return { boleh: false, alasan: 'Direktori induk path tidak dapat diakses.' };
  }

  // Pastikan target asli pasca-resolusi tidak melarikan diri ke area terlarang
  try {
    const targetAsli = await realpathFn(pathTerbaca);
    const normAsli = normalisasiPathWindows(targetAsli);
    if (!normAsli || apakahAreaSistem(normAsli, envPaths) || apakahPathTerlarang(normAsli, envPaths)) {
      return { boleh: false, alasan: 'Target asli path mengarah ke area terlarang.' };
    }
  } catch {
    return { boleh: false, alasan: 'Target asli path tidak dapat diverifikasi.' };
  }

  return { boleh: true };
}
