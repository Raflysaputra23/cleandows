import fs from 'node:fs';
import path from 'node:path';
import type {
  HasilDetektifStorage,
  InfoDrive,
  ItemBiangKerok,
  ItemInstallerDownloads,
  NodeStorage,
  ProgressScan,
} from '../../shared/types';
import {
  jalankanPowershellJson,
  pastikanArray,
  type ExecFileRunner,
} from './jembatanWindows';
import {
  ambilEnvPathsWindows,
  apakahPathTerlarang,
  apakahTautanAtauReparse,
  bolehPindahKeRecycleBin,
  normalisasiPathWindows,
  type EnvPaths,
} from './penjagaKeamananPath';

export const BATAS_INSTALLER_BESAR_BYTE = 50 * 1024 * 1024;

const CONCURRENCY_DEFAULT = 12;
const INTERVAL_PROGRESS_MS = 150;
const MAKS_TOP_APPDATA = 5;
const EKSTENSI_INSTALLER = new Set(['.exe', '.msi', '.msix', '.zip', '.iso']);
const NAMA_FILE_MEMORI_SISTEM = new Set([
  'hiberfil.sys',
  'pagefile.sys',
  'swapfile.sys',
  'bootmgr',
  'bootnxt',
  'bootsect.bak',
]);

const SKRIP_DAFTAR_DRIVE = [
  '@([System.IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -eq \'Fixed\' -and $_.IsReady } | ForEach-Object {',
  '  [PSCustomObject]@{',
  '    huruf = $_.Name.Substring(0, 1).ToUpper()',
  '    root = $_.Name',
  '    label = if ([string]::IsNullOrWhiteSpace($_.VolumeLabel)) { \'Local Disk\' } else { $_.VolumeLabel }',
  '    totalByte = [int64]$_.TotalSize',
  '    bebasByte = [int64]$_.AvailableFreeSpace',
  '    terpakaiByte = [int64]($_.TotalSize - $_.AvailableFreeSpace)',
  '  }',
  '}) | ConvertTo-Json -Compress',
].join('\n');

interface RawInfoDrive {
  huruf?: unknown;
  root?: unknown;
  label?: unknown;
  totalByte?: unknown;
  terpakaiByte?: unknown;
  bebasByte?: unknown;
}

interface ShellExplorerApi {
  showItemInFolder: (p: string) => void;
}

interface ShellTrashApi {
  trashItem: (p: string) => Promise<void>;
}

function ambilKodeError(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const kode = (err as { code?: unknown }).code;
    return typeof kode === 'string' ? kode : undefined;
  }
  return undefined;
}

function apakahAksesDitolak(err: unknown): boolean {
  const kode = ambilKodeError(err);
  return kode === 'EACCES' || kode === 'EPERM';
}

function normalisasiAngkaNonNegatif(nilai: unknown): number {
  if (typeof nilai !== 'number' || !Number.isFinite(nilai) || nilai < 0) {
    return 0;
  }
  return Math.floor(nilai);
}

function validasiPathInputLokal(targetPath: string, pesanKosong: string): string {
  if (typeof targetPath !== 'string' || targetPath.trim() === '' || targetPath.includes('\0')) {
    throw new Error(pesanKosong);
  }
  const bersih = targetPath.trim();
  if (bersih.replace(/\//g, '\\').startsWith('\\\\')) {
    throw new Error('Path jaringan (UNC) tidak didukung.');
  }
  return bersih;
}

function apakahDiDalamDriveScan(targetPath: string, driveRoot: string): boolean {
  const targetNorm = normalisasiPathWindows(targetPath);
  const rootNorm = normalisasiPathWindows(driveRoot);
  if (!targetNorm || !rootNorm) {
    return false;
  }
  if (targetNorm === rootNorm) {
    return true;
  }
  const prefix = rootNorm.endsWith('\\') ? rootNorm : `${rootNorm}\\`;
  return targetNorm.startsWith(prefix);
}

function ambilRootDrivePath(targetPath: string): string | undefined {
  const norm = normalisasiPathWindows(targetPath);
  const cocok = /^([a-z]):\\/.exec(norm);
  if (cocok) {
    return `${cocok[1].toUpperCase()}:\\`;
  }
  return undefined;
}

function normalisasiRootDrive(driveRoot: string): string {
  const bersih = validasiPathInputLokal(driveRoot, 'Path root drive tidak valid atau kosong.');
  const siapResolve = /^[a-zA-Z]:$/.test(bersih) ? `${bersih}\\` : bersih;
  const hasil = path.win32.resolve(siapResolve);
  if (hasil.replace(/\//g, '\\').startsWith('\\\\')) {
    throw new Error('Path jaringan (UNC) tidak didukung.');
  }
  return hasil;
}

async function apakahBolehMasukDirektori(
  targetPath: string,
  lstatFn?: typeof fs.promises.lstat,
): Promise<{ boleh: boolean; aksesDitolak: boolean }> {
  try {
    if (await apakahTautanAtauReparse(targetPath, lstatFn ? { lstat: lstatFn } : undefined)) {
      return { boleh: false, aksesDitolak: false };
    }
    return { boleh: true, aksesDitolak: false };
  } catch (err) {
    return { boleh: false, aksesDitolak: apakahAksesDitolak(err) };
  }
}

function apakahPathSistemDiPohon(targetPath: string, rootScan: string, envPaths: EnvPaths): boolean {
  const norm = normalisasiPathWindows(targetPath);
  if (!norm) {
    return true;
  }

  if (apakahPathTerlarang(targetPath, envPaths)) {
    return true;
  }

  const daftarIndukTerproteksi = [
    'c:\\windows',
    'c:\\program files',
    'c:\\program files (x86)',
    'c:\\programdata',
    normalisasiPathWindows(envPaths.windowsDir),
    normalisasiPathWindows(envPaths.programData),
    normalisasiPathWindows(path.win32.join(rootScan, 'Windows')),
    normalisasiPathWindows(path.win32.join(rootScan, 'Program Files')),
    normalisasiPathWindows(path.win32.join(rootScan, 'Program Files (x86)')),
    normalisasiPathWindows(path.win32.join(rootScan, 'ProgramData')),
    normalisasiPathWindows(path.win32.join(rootScan, '$Recycle.Bin')),
    normalisasiPathWindows(path.win32.join(rootScan, 'System Volume Information')),
    normalisasiPathWindows(path.win32.join(rootScan, 'Boot')),
    normalisasiPathWindows(path.win32.join(rootScan, 'Recovery')),
    normalisasiPathWindows(path.win32.join(rootScan, 'EFI')),
  ];

  for (const induk of daftarIndukTerproteksi) {
    if (!induk) {
      continue;
    }
    const prefix = induk.endsWith('\\') ? induk : `${induk}\\`;
    if (norm === induk || norm.startsWith(prefix)) {
      return true;
    }
  }

  const rootNorm = normalisasiPathWindows(rootScan);
  const indukLangsung = normalisasiPathWindows(path.win32.dirname(targetPath));
  const namaLower = path.win32.basename(norm);
  if (indukLangsung === rootNorm && NAMA_FILE_MEMORI_SISTEM.has(namaLower)) {
    return true;
  }

  return false;
}

function buatNodeFolderKosong(nama: string, pathDir: string, aksesDitolak: boolean): NodeStorage {
  return {
    nama,
    path: pathDir,
    ukuranByte: 0,
    apakahFolder: true,
    aksesDitolak,
    bolehPindahRecycleBin: false,
    anak: [],
  };
}

function buatSemafor(batas: number) {
  let aktif = 0;
  const antrean: Array<() => void> = [];

  const masuk = async (): Promise<void> => {
    if (aktif < batas) {
      aktif += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      antrean.push(resolve);
    });
  };

  const keluar = (): void => {
    const berikut = antrean.shift();
    if (berikut) {
      berikut();
    } else {
      aktif = Math.max(0, aktif - 1);
    }
  };

  return { masuk, keluar };
}

async function hitungUkuranFolderAman(
  rootDir: string,
  signal?: AbortSignal,
): Promise<{ ukuranByte: number; aksesDitolak: boolean }> {
  let ukuranByte = 0;
  let rootDitolak = false;
  const tumpukan: string[] = [rootDir];
  const rootNorm = normalisasiPathWindows(rootDir);

  while (tumpukan.length > 0) {
    if (signal?.aborted) {
      break;
    }

    const dirSaatIni = tumpukan.pop();
    if (!dirSaatIni) {
      continue;
    }

    let dir: fs.Dir;
    try {
      dir = await fs.promises.opendir(dirSaatIni);
    } catch (err) {
      if (apakahAksesDitolak(err) && normalisasiPathWindows(dirSaatIni) === rootNorm) {
        rootDitolak = true;
      }
      continue;
    }

    try {
      for await (const entri of dir) {
        if (signal?.aborted) {
          break;
        }
        if (entri.isSymbolicLink()) {
          continue;
        }

        const fullPath = path.win32.join(dirSaatIni, entri.name);
        if (entri.isDirectory()) {
          const cekDir = await apakahBolehMasukDirektori(fullPath);
          if (cekDir.boleh) {
            tumpukan.push(fullPath);
          }
          continue;
        }

        let stats: fs.Stats;
        try {
          stats = await fs.promises.lstat(fullPath);
        } catch {
          continue;
        }

        if (stats.isSymbolicLink()) {
          continue;
        }
        if (stats.isDirectory()) {
          const cekDir = await apakahBolehMasukDirektori(fullPath);
          if (cekDir.boleh) {
            tumpukan.push(fullPath);
          }
          continue;
        }
        if (stats.isFile()) {
          ukuranByte += stats.size;
        }
      }
    } catch {
      // Lanjutkan sisa direktori bila terjadi kegagalan baca di tengah iterasi
    } finally {
      await dir.close().catch(() => {});
    }
  }

  return { ukuranByte, aksesDitolak: rootDitolak };
}

async function periksaFileSistemTunggal(
  nama: string,
  targetPath: string,
  penjelasan: string,
): Promise<ItemBiangKerok> {
  try {
    const stats = await fs.promises.lstat(targetPath);
    if (stats.isSymbolicLink() || !stats.isFile()) {
      return {
        nama,
        path: targetPath,
        ukuranByte: 0,
        penjelasan,
        tersedia: false,
        aksesDitolak: false,
      };
    }
    return {
      nama,
      path: targetPath,
      ukuranByte: stats.size,
      penjelasan,
      tersedia: true,
      aksesDitolak: false,
    };
  } catch (err) {
    if (apakahAksesDitolak(err)) {
      return {
        nama,
        path: targetPath,
        ukuranByte: 0,
        penjelasan,
        tersedia: true,
        aksesDitolak: true,
      };
    }
    return {
      nama,
      path: targetPath,
      ukuranByte: 0,
      penjelasan,
      tersedia: false,
      aksesDitolak: false,
    };
  }
}

// Telusuri node pohon hasil pindai untuk menghindari pemindaian ulang folder yang sudah dihitung
function cariNodeDiPohon(nodeAkar: NodeStorage | undefined, targetPath: string): NodeStorage | null {
  if (!nodeAkar) {
    return null;
  }

  const targetNorm = normalisasiPathWindows(targetPath);
  if (!targetNorm) {
    return null;
  }

  const tumpukan: NodeStorage[] = [nodeAkar];
  while (tumpukan.length > 0) {
    const saatIni = tumpukan.pop()!;
    const saatIniNorm = normalisasiPathWindows(saatIni.path);
    if (!saatIniNorm) {
      continue;
    }
    if (saatIniNorm === targetNorm) {
      return saatIni;
    }
    const prefix = saatIniNorm.endsWith('\\') ? saatIniNorm : `${saatIniNorm}\\`;
    if (!targetNorm.startsWith(prefix) || !saatIni.anak?.length) {
      continue;
    }
    for (const anak of saatIni.anak) {
      if (anak.apakahFolder) {
        tumpukan.push(anak);
      }
    }
  }

  return null;
}

async function pindaiFileSistem(
  driveRoot: string,
  signal?: AbortSignal,
  pohonTerpindai?: NodeStorage,
): Promise<ItemBiangKerok[]> {
  const hasil: ItemBiangKerok[] = [];
  const definisiFile: Array<{ nama: string; penjelasan: string }> = [
    {
      nama: 'hiberfil.sys',
      penjelasan:
        'File sistem fitur Hibernate Windows yang menyimpan isi RAM ke disk. Jangan dihapus langsung; gunakan pengaturan daya jika ingin menonaktifkan hibernasi.',
    },
    {
      nama: 'pagefile.sys',
      penjelasan:
        'Memori virtual (Virtual Memory) Windows sebagai cadangan RAM saat kapasitas RAM penuh. File ini aktif dipakai sistem dan tidak boleh dihapus manual.',
    },
    {
      nama: 'swapfile.sys',
      penjelasan:
        'File memori virtual khusus aplikasi modern Windows (UWP/Store). Dikelola otomatis oleh Windows dan tidak aman dihapus manual.',
    },
  ];

  for (const item of definisiFile) {
    if (signal?.aborted) {
      return hasil;
    }
    const targetPath = path.win32.join(driveRoot, item.nama);
    hasil.push(await periksaFileSistemTunggal(item.nama, targetPath, item.penjelasan));
  }

  if (signal?.aborted) {
    return hasil;
  }

  const winsxsPath = path.win32.join(driveRoot, 'Windows', 'WinSxS');
  const penjelasanWinsxs =
    'Gudang komponen inti Windows (Component Store) yang menyimpan berkas pembaruan dan pemulihan sistem. Menghapus folder ini secara manual dapat merusak Windows.';

  try {
    if (await apakahTautanAtauReparse(winsxsPath)) {
      hasil.push({
        nama: 'Windows\\WinSxS',
        path: winsxsPath,
        ukuranByte: 0,
        penjelasan: penjelasanWinsxs,
        tersedia: false,
        aksesDitolak: false,
      });
    } else {
      const statsWinsxs = await fs.promises.lstat(winsxsPath);
      if (statsWinsxs.isSymbolicLink() || !statsWinsxs.isDirectory()) {
        hasil.push({
          nama: 'Windows\\WinSxS',
          path: winsxsPath,
          ukuranByte: 0,
          penjelasan: penjelasanWinsxs,
          tersedia: false,
          aksesDitolak: false,
        });
      } else {
        const nodeWinsxsTerpindai = cariNodeDiPohon(pohonTerpindai, winsxsPath);
        const statistik =
          nodeWinsxsTerpindai && !nodeWinsxsTerpindai.aksesDitolak
            ? { ukuranByte: nodeWinsxsTerpindai.ukuranByte, aksesDitolak: false }
            : await hitungUkuranFolderAman(winsxsPath, signal);
        hasil.push({
          nama: 'Windows\\WinSxS',
          path: winsxsPath,
          ukuranByte: statistik.ukuranByte,
          penjelasan: penjelasanWinsxs,
          tersedia: true,
          aksesDitolak: statistik.aksesDitolak,
        });
      }
    }
  } catch (err) {
    hasil.push({
      nama: 'Windows\\WinSxS',
      path: winsxsPath,
      ukuranByte: 0,
      penjelasan: penjelasanWinsxs,
      tersedia: apakahAksesDitolak(err),
      aksesDitolak: apakahAksesDitolak(err),
    });
  }

  return hasil;
}

async function pindaiTopAppData(
  driveRoot: string,
  envPaths: EnvPaths,
  signal?: AbortSignal,
  pohonTerpindai?: NodeStorage,
): Promise<NodeStorage[]> {
  const daftarFolderInduk: string[] = [];
  const sudahAda = new Set<string>();

  for (const kandidat of [envPaths.localAppData, envPaths.appData]) {
    const norm = normalisasiPathWindows(kandidat);
    if (norm && !sudahAda.has(norm) && apakahDiDalamDriveScan(kandidat, driveRoot)) {
      sudahAda.add(norm);
      daftarFolderInduk.push(path.win32.resolve(kandidat));
    }
  }

  if (daftarFolderInduk.length === 0) {
    return [];
  }

  const semuaSubfolder: NodeStorage[] = [];

  for (const induk of daftarFolderInduk) {
    if (signal?.aborted) {
      break;
    }

    const nodeIndukTerpindai = cariNodeDiPohon(pohonTerpindai, induk);
    if (nodeIndukTerpindai && !nodeIndukTerpindai.aksesDitolak && nodeIndukTerpindai.anak) {
      for (const anak of nodeIndukTerpindai.anak) {
        if (anak.apakahFolder) {
          semuaSubfolder.push({
            nama: anak.nama,
            path: anak.path,
            ukuranByte: anak.ukuranByte,
            apakahFolder: true,
            aksesDitolak: anak.aksesDitolak,
            bolehPindahRecycleBin: false,
          });
        }
      }
      continue;
    }

    let dir: fs.Dir;
    try {
      if (await apakahTautanAtauReparse(induk)) {
        continue;
      }
      const statsInduk = await fs.promises.lstat(induk);
      if (!statsInduk.isDirectory()) {
        continue;
      }
      dir = await fs.promises.opendir(induk);
    } catch {
      continue;
    }

    try {
      for await (const entri of dir) {
        if (signal?.aborted) {
          break;
        }
        if (entri.isSymbolicLink()) {
          continue;
        }

        const subPath = path.win32.join(induk, entri.name);
        if (!entri.isDirectory()) {
          try {
            const statsSub = await fs.promises.lstat(subPath);
            if (statsSub.isSymbolicLink() || !statsSub.isDirectory()) {
              continue;
            }
          } catch {
            continue;
          }
        }

        const cekSub = await apakahBolehMasukDirektori(subPath);
        if (!cekSub.boleh) {
          continue;
        }

        const nodeSubTerpindai = cariNodeDiPohon(pohonTerpindai, subPath);
        const statistik =
          nodeSubTerpindai && !nodeSubTerpindai.aksesDitolak
            ? { ukuranByte: nodeSubTerpindai.ukuranByte, aksesDitolak: false }
            : await hitungUkuranFolderAman(subPath, signal);
        semuaSubfolder.push({
          nama: entri.name,
          path: subPath,
          ukuranByte: statistik.ukuranByte,
          apakahFolder: true,
          aksesDitolak: statistik.aksesDitolak,
          bolehPindahRecycleBin: false,
        });
      }
    } catch {
      // Abaikan kegagalan iterasi direktori AppData
    } finally {
      await dir.close().catch(() => {});
    }
  }

  semuaSubfolder.sort((a, b) => b.ukuranByte - a.ukuranByte);
  return semuaSubfolder.slice(0, MAKS_TOP_APPDATA);
}

async function pindaiInstallerDownloads(
  driveRoot: string,
  envPaths: EnvPaths,
  signal?: AbortSignal,
): Promise<ItemInstallerDownloads[]> {
  const downloadsDir = path.win32.join(envPaths.userProfile, 'Downloads');
  if (!apakahDiDalamDriveScan(downloadsDir, driveRoot)) {
    return [];
  }

  try {
    if (await apakahTautanAtauReparse(downloadsDir)) {
      return [];
    }
    const statsDownloads = await fs.promises.lstat(downloadsDir);
    if (!statsDownloads.isDirectory()) {
      return [];
    }
  } catch {
    return [];
  }

  const hasil: ItemInstallerDownloads[] = [];
  const tumpukan: string[] = [downloadsDir];

  while (tumpukan.length > 0) {
    if (signal?.aborted) {
      break;
    }

    const dirSaatIni = tumpukan.pop();
    if (!dirSaatIni) {
      continue;
    }

    let dir: fs.Dir;
    try {
      dir = await fs.promises.opendir(dirSaatIni);
    } catch {
      continue;
    }

    try {
      for await (const entri of dir) {
        if (signal?.aborted) {
          break;
        }
        if (entri.isSymbolicLink()) {
          continue;
        }

        const fullPath = path.win32.join(dirSaatIni, entri.name);
        if (entri.isDirectory()) {
          const cekDir = await apakahBolehMasukDirektori(fullPath);
          if (cekDir.boleh) {
            tumpukan.push(fullPath);
          }
          continue;
        }

        const ekstensi = path.win32.extname(entri.name).toLowerCase();
        if (!EKSTENSI_INSTALLER.has(ekstensi)) {
          continue;
        }

        let stats: fs.Stats;
        try {
          stats = await fs.promises.lstat(fullPath);
        } catch {
          continue;
        }

        if (stats.isSymbolicLink()) {
          continue;
        }
        if (stats.isDirectory()) {
          const cekDir = await apakahBolehMasukDirektori(fullPath);
          if (cekDir.boleh) {
            tumpukan.push(fullPath);
          }
          continue;
        }
        if (!stats.isFile() || stats.size <= BATAS_INSTALLER_BESAR_BYTE) {
          continue;
        }

        const verifikasi = await bolehPindahKeRecycleBin(fullPath, envPaths);
        hasil.push({
          nama: entri.name,
          path: fullPath,
          ukuranByte: stats.size,
          ekstensi,
          diubahPadaMs: Math.floor(stats.mtimeMs),
          bolehPindahRecycleBin: verifikasi.boleh,
        });
      }
    } catch {
      // Abaikan entri yang tidak dapat dibaca selama pemindaian Downloads
    } finally {
      await dir.close().catch(() => {});
    }
  }

  hasil.sort((a, b) => b.ukuranByte - a.ukuranByte);
  return hasil;
}

// Muat modul Electron secara malas agar unit test Vitest di Node tidak memuat electron.exe
async function ambilShellElectron(): Promise<ShellExplorerApi & ShellTrashApi> {
  const modul = await import('electron');
  const shellObj =
    modul.shell ??
    (modul as unknown as { default?: { shell?: ShellExplorerApi & ShellTrashApi } }).default?.shell;
  if (!shellObj) {
    throw new Error('Electron shell tidak tersedia di runtime saat ini.');
  }
  return shellObj;
}

export async function daftarDriveLokal(deps?: {
  runner?: ExecFileRunner;
}): Promise<InfoDrive[]> {
  const raw = await jalankanPowershellJson<RawInfoDrive | RawInfoDrive[] | null>(
    SKRIP_DAFTAR_DRIVE,
    { runner: deps?.runner },
  );

  const hasil: InfoDrive[] = [];
  for (const item of pastikanArray(raw)) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }

    const rootMentah = typeof item.root === 'string' && item.root.trim() ? item.root.trim() : '';
    const hurufMentah =
      typeof item.huruf === 'string' && item.huruf.trim()
        ? item.huruf.trim().slice(0, 1).toUpperCase()
        : rootMentah.slice(0, 1).toUpperCase();

    if (!hurufMentah) {
      continue;
    }

    const root = rootMentah || `${hurufMentah}:\\`;
    const labelMentah = typeof item.label === 'string' ? item.label.trim() : '';
    const totalByte = normalisasiAngkaNonNegatif(item.totalByte);
    const bebasByte = normalisasiAngkaNonNegatif(item.bebasByte);
    const terpakaiByte =
      item.terpakaiByte !== undefined
        ? normalisasiAngkaNonNegatif(item.terpakaiByte)
        : Math.max(0, totalByte - bebasByte);

    hasil.push({
      huruf: hurufMentah,
      root,
      label: labelMentah || 'Local Disk',
      totalByte,
      terpakaiByte,
      bebasByte,
    });
  }

  return hasil;
}

export async function pindaiBiangKerokUmum(opsi: {
  driveRoot: string;
  envPaths?: EnvPaths;
  signal?: AbortSignal;
  pohonTerpindai?: NodeStorage;
  onProgress?: (p: ProgressScan) => void;
}): Promise<{
  fileSistem: ItemBiangKerok[];
  topAppData: NodeStorage[];
  installerDownloads: ItemInstallerDownloads[];
  appDataDiDriveLain?: string;
  downloadsDiDriveLain?: string;
}> {
  const driveSiap = normalisasiRootDrive(opsi.driveRoot);
  if (opsi.signal?.aborted) {
    return {
      fileSistem: [],
      topAppData: [],
      installerDownloads: [],
    };
  }

  const envPaths = opsi.envPaths ?? ambilEnvPathsWindows();
  const downloadsDir = path.win32.join(envPaths.userProfile, 'Downloads');
  const daftarKandidatAppData = [envPaths.localAppData, envPaths.appData].filter(Boolean);
  const adaAppDataDiDrive = daftarKandidatAppData.some((kandidat) =>
    apakahDiDalamDriveScan(kandidat, driveSiap),
  );
  const adaDownloadsDiDrive = apakahDiDalamDriveScan(downloadsDir, driveSiap);

  const appDataDiDriveLain = !adaAppDataDiDrive
    ? daftarKandidatAppData.map((p) => ambilRootDrivePath(p)).find(Boolean)
    : undefined;
  const downloadsDiDriveLain = !adaDownloadsDiDrive
    ? ambilRootDrivePath(downloadsDir)
    : undefined;

  opsi.onProgress?.({
    tahap: 'biang-kerok',
    labelAktif: adaAppDataDiDrive
      ? 'Menganalisis file sistem & folder AppData...'
      : 'Menganalisis file sistem & ringkasan drive...',
    persen: 94,
    terhitungByte: opsi.pohonTerpindai?.ukuranByte,
  });

  const [fileSistem, topAppData, installerDownloads] = await Promise.all([
    pindaiFileSistem(driveSiap, opsi.signal, opsi.pohonTerpindai),
    pindaiTopAppData(driveSiap, envPaths, opsi.signal, opsi.pohonTerpindai),
    pindaiInstallerDownloads(driveSiap, envPaths, opsi.signal),
  ]);

  if (!opsi.signal?.aborted) {
    opsi.onProgress?.({
      tahap: 'biang-kerok',
      labelAktif: 'Menyelesaikan ringkasan storage...',
      persen: 100,
      terhitungByte: opsi.pohonTerpindai?.ukuranByte,
    });
  }

  return {
    fileSistem,
    topAppData,
    installerDownloads,
    ...(appDataDiDriveLain ? { appDataDiDriveLain } : {}),
    ...(downloadsDiDriveLain ? { downloadsDiDriveLain } : {}),
  };
}

export async function pindaiPohonStorage(opsi: {
  rootPath: string;
  totalTerpakaiDriveByte?: number;
  concurrency?: number;
  signal?: AbortSignal;
  onProgress?: (p: ProgressScan) => void;
  readdirImpl?: typeof fs.promises.opendir;
  opendirImpl?: typeof fs.promises.opendir;
  lstatImpl?: typeof fs.promises.lstat;
  envPaths?: EnvPaths;
}): Promise<NodeStorage> {
  const rootSiap = normalisasiRootDrive(opsi.rootPath);
  const namaRoot = path.win32.basename(rootSiap) || rootSiap;

  if (opsi.signal?.aborted) {
    return buatNodeFolderKosong(namaRoot, rootSiap, false);
  }

  const envPaths = opsi.envPaths ?? ambilEnvPathsWindows();
  const opendirFn = opsi.opendirImpl ?? opsi.readdirImpl ?? fs.promises.opendir;
  const lstatFn = opsi.lstatImpl ?? fs.promises.lstat;
  const batasConcurrency = Math.max(
    1,
    Math.floor(
      typeof opsi.concurrency === 'number' && Number.isFinite(opsi.concurrency)
        ? opsi.concurrency
        : CONCURRENCY_DEFAULT,
    ),
  );

  try {
    if (await apakahTautanAtauReparse(rootSiap, { lstat: lstatFn })) {
      return buatNodeFolderKosong(namaRoot, rootSiap, false);
    }
    const statsRoot = await lstatFn(rootSiap);
    if (statsRoot.isSymbolicLink() || !statsRoot.isDirectory()) {
      return buatNodeFolderKosong(namaRoot, rootSiap, false);
    }
  } catch (err) {
    return buatNodeFolderKosong(namaRoot, rootSiap, apakahAksesDitolak(err));
  }

  const semafor = buatSemafor(batasConcurrency);
  const totalTerpakai =
    typeof opsi.totalTerpakaiDriveByte === 'number' &&
    Number.isFinite(opsi.totalTerpakaiDriveByte) &&
    opsi.totalTerpakaiDriveByte > 0
      ? opsi.totalTerpakaiDriveByte
      : undefined;
  let terhitungByteTotal = 0;
  let terakhirProgressMs = 0;

  const hitungPersenProgres = (selesaiPohon: boolean): number | undefined => {
    if (!totalTerpakai) {
      return undefined;
    }
    if (selesaiPohon) {
      return 92;
    }
    return Math.min(92, Math.max(2, Math.round((terhitungByteTotal / totalTerpakai) * 92)));
  };

  const laporProgress = (labelAktif: string, paksa = false, selesaiPohon = false): void => {
    if (!opsi.onProgress) {
      return;
    }
    const sekarang = Date.now();
    if (!paksa && sekarang - terakhirProgressMs < INTERVAL_PROGRESS_MS) {
      return;
    }
    terakhirProgressMs = sekarang;
    const persen = hitungPersenProgres(selesaiPohon);
    opsi.onProgress({
      tahap: 'pohon-storage',
      labelAktif,
      terhitungByte: terhitungByteTotal,
      ...(persen !== undefined ? { persen } : {}),
    });
  };

  laporProgress(rootSiap, true);

  const pindaiFolder = async (nama: string, dirPath: string): Promise<NodeStorage> => {
    if (opsi.signal?.aborted) {
      return buatNodeFolderKosong(nama, dirPath, false);
    }

    const anakLangsung: NodeStorage[] = [];
    const subFolders: Array<{ nama: string; path: string }> = [];

    // Pegang slot semafor hanya selama operasi opendir/lstat folder ini untuk menghindari deadlock rekursi
    await semafor.masuk();
    try {
      if (opsi.signal?.aborted) {
        return buatNodeFolderKosong(nama, dirPath, false);
      }

      let dir: fs.Dir;
      try {
        dir = await opendirFn(dirPath);
      } catch (err) {
        return buatNodeFolderKosong(nama, dirPath, apakahAksesDitolak(err));
      }

      laporProgress(dirPath);

      try {
        for await (const entri of dir) {
          if (opsi.signal?.aborted) {
            break;
          }
          if (entri.isSymbolicLink()) {
            continue;
          }

          const fullPath = path.win32.join(dirPath, entri.name);

          if (entri.isDirectory()) {
            const cekDir = await apakahBolehMasukDirektori(fullPath, lstatFn);
            if (!cekDir.boleh) {
              if (cekDir.aksesDitolak) {
                anakLangsung.push(buatNodeFolderKosong(entri.name, fullPath, true));
              }
              continue;
            }
            subFolders.push({ nama: entri.name, path: fullPath });
            continue;
          }

          let stats: fs.Stats;
          try {
            stats = await lstatFn(fullPath);
          } catch (err) {
            if (apakahAksesDitolak(err)) {
              anakLangsung.push({
                nama: entri.name,
                path: fullPath,
                ukuranByte: 0,
                apakahFolder: false,
                aksesDitolak: true,
                bolehPindahRecycleBin: false,
              });
            }
            continue;
          }

          if (stats.isSymbolicLink()) {
            continue;
          }

          if (stats.isDirectory()) {
            const cekDir = await apakahBolehMasukDirektori(fullPath, lstatFn);
            if (!cekDir.boleh) {
              if (cekDir.aksesDitolak) {
                anakLangsung.push(buatNodeFolderKosong(entri.name, fullPath, true));
              }
              continue;
            }
            subFolders.push({ nama: entri.name, path: fullPath });
            continue;
          }

          if (!stats.isFile()) {
            continue;
          }

          terhitungByteTotal += stats.size;
          laporProgress(fullPath);

          anakLangsung.push({
            nama: entri.name,
            path: fullPath,
            ukuranByte: stats.size,
            apakahFolder: false,
            aksesDitolak: false,
            bolehPindahRecycleBin: !apakahPathSistemDiPohon(fullPath, rootSiap, envPaths),
          });
        }
      } catch (err) {
        if (apakahAksesDitolak(err) && anakLangsung.length === 0 && subFolders.length === 0) {
          return buatNodeFolderKosong(nama, dirPath, true);
        }
      } finally {
        await dir.close().catch(() => {});
      }
    } finally {
      semafor.keluar();
    }

    const hasilSub = opsi.signal?.aborted
      ? []
      : await Promise.all(subFolders.map((sub) => pindaiFolder(sub.nama, sub.path)));

    const semuaAnak = [...anakLangsung, ...hasilSub];
    semuaAnak.sort((a, b) => b.ukuranByte - a.ukuranByte);

    const totalUkuran = semuaAnak.reduce((akumulasi, item) => akumulasi + item.ukuranByte, 0);

    return {
      nama,
      path: dirPath,
      ukuranByte: totalUkuran,
      apakahFolder: true,
      aksesDitolak: false,
      bolehPindahRecycleBin: false,
      anak: semuaAnak,
    };
  };

  const hasilRoot = await pindaiFolder(namaRoot, rootSiap);
  if (!opsi.signal?.aborted) {
    laporProgress(rootSiap, true, true);
  }
  return hasilRoot;
}

export interface HasilScanSatuDrive {
  driveRoot: string;
  pohonRoot: NodeStorage;
  biangKerok: HasilDetektifStorage['biangKerok'];
}

export function gabungkanHasilDetektifStorage(
  daftarHasil: HasilScanSatuDrive[],
  driveRootsTerpilih: string[],
  dibatalkan: boolean,
): HasilDetektifStorage {
  if (driveRootsTerpilih.length <= 1) {
    const rootTunggal = daftarHasil[0]?.driveRoot ?? driveRootsTerpilih[0] ?? 'C:\\';
    const hasilTunggal = daftarHasil[0];
    if (hasilTunggal) {
      return {
        driveRoot: hasilTunggal.driveRoot,
        driveRoots: [hasilTunggal.driveRoot],
        biangKerok: hasilTunggal.biangKerok,
        pohonRoot: hasilTunggal.pohonRoot,
        dibatalkan,
      };
    }

    return {
      driveRoot: rootTunggal,
      driveRoots: [rootTunggal],
      biangKerok: {
        fileSistem: [],
        topAppData: [],
        installerDownloads: [],
      },
      pohonRoot: buatNodeFolderKosong(rootTunggal, rootTunggal, false),
      dibatalkan,
    };
  }

  const labelHuruf = driveRootsTerpilih.map((r) => `${r[0].toUpperCase()}:`).join(', ');
  const anakDrive = daftarHasil
    .map((item) => item.pohonRoot)
    .sort((a, b) => b.ukuranByte - a.ukuranByte);
  const totalUkuran = anakDrive.reduce((akum, node) => akum + node.ukuranByte, 0);

  const pohonRoot: NodeStorage = {
    nama: `Semua Drive Terpilih (${labelHuruf})`,
    path: `MULTI_DRIVE::${driveRootsTerpilih.join('|')}`,
    ukuranByte: totalUkuran,
    apakahFolder: true,
    aksesDitolak: false,
    bolehPindahRecycleBin: false,
    anak: anakDrive,
  };

  const mapFileSistem = new Map<string, ItemBiangKerok>();
  const mapTopAppData = new Map<string, NodeStorage>();
  const mapInstallerDownloads = new Map<string, ItemInstallerDownloads>();

  for (const hasil of daftarHasil) {
    for (const item of hasil.biangKerok.fileSistem) {
      if (!item.tersedia && !item.aksesDitolak) {
        continue;
      }
      const kunci = normalisasiPathWindows(item.path);
      const lama = mapFileSistem.get(kunci);
      if (!lama || item.ukuranByte > lama.ukuranByte || (item.aksesDitolak && !lama.aksesDitolak)) {
        mapFileSistem.set(kunci, item);
      }
    }

    for (const item of hasil.biangKerok.topAppData) {
      const kunci = normalisasiPathWindows(item.path);
      const lama = mapTopAppData.get(kunci);
      if (!lama || item.ukuranByte > lama.ukuranByte) {
        mapTopAppData.set(kunci, item);
      }
    }

    for (const item of hasil.biangKerok.installerDownloads) {
      const kunci = normalisasiPathWindows(item.path);
      const lama = mapInstallerDownloads.get(kunci);
      if (!lama || item.ukuranByte > lama.ukuranByte) {
        mapInstallerDownloads.set(kunci, item);
      }
    }
  }

  const fileSistem = Array.from(mapFileSistem.values()).sort(
    (a, b) =>
      b.ukuranByte - a.ukuranByte ||
      Number(b.aksesDitolak) - Number(a.aksesDitolak) ||
      a.path.localeCompare(b.path),
  );
  const topAppData = Array.from(mapTopAppData.values())
    .sort((a, b) => b.ukuranByte - a.ukuranByte)
    .slice(0, MAKS_TOP_APPDATA);
  const installerDownloads = Array.from(mapInstallerDownloads.values()).sort(
    (a, b) => b.ukuranByte - a.ukuranByte,
  );

  // Tampilkan info lokasi drive lain hanya jika seluruh drive terpilih dan terindeks memang tidak memuatnya
  const driveTerpilihNorm = new Set(
    driveRootsTerpilih.map((root) => normalisasiPathWindows(root)),
  );
  const adaDriveTanpaAppDataLain = daftarHasil.some((h) => !h.biangKerok.appDataDiDriveLain);
  const kandidatAppDataLain =
    daftarHasil.length > 0 && !adaDriveTanpaAppDataLain
      ? daftarHasil.map((h) => h.biangKerok.appDataDiDriveLain).find(Boolean)
      : undefined;
  const appDataDiDriveLain =
    kandidatAppDataLain && !driveTerpilihNorm.has(normalisasiPathWindows(kandidatAppDataLain))
      ? kandidatAppDataLain
      : undefined;

  const adaDriveTanpaDownloadsLain = daftarHasil.some((h) => !h.biangKerok.downloadsDiDriveLain);
  const kandidatDownloadsLain =
    daftarHasil.length > 0 && !adaDriveTanpaDownloadsLain
      ? daftarHasil.map((h) => h.biangKerok.downloadsDiDriveLain).find(Boolean)
      : undefined;
  const downloadsDiDriveLain =
    kandidatDownloadsLain && !driveTerpilihNorm.has(normalisasiPathWindows(kandidatDownloadsLain))
      ? kandidatDownloadsLain
      : undefined;

  return {
    driveRoot: driveRootsTerpilih.join(', '),
    driveRoots: [...driveRootsTerpilih],
    biangKerok: {
      fileSistem,
      topAppData,
      installerDownloads,
      ...(appDataDiDriveLain ? { appDataDiDriveLain } : {}),
      ...(downloadsDiDriveLain ? { downloadsDiDriveLain } : {}),
    },
    pohonRoot,
    dibatalkan,
  };
}

export async function pindaiMultiDriveStorage(opsi: {
  driveRoots: string[];
  daftarDrive?: InfoDrive[];
  signal?: AbortSignal;
  onProgress?: (p: ProgressScan) => void;
  pindaiPohon?: (opsiPohon: {
    rootPath: string;
    totalTerpakaiDriveByte?: number;
    signal?: AbortSignal;
    onProgress?: (p: ProgressScan) => void;
  }) => Promise<NodeStorage>;
  pindaiBiangKerok?: (opsiBiangKerok: {
    driveRoot: string;
    pohonTerpindai?: NodeStorage;
    signal?: AbortSignal;
    onProgress?: (p: ProgressScan) => void;
  }) => Promise<HasilDetektifStorage['biangKerok']>;
}): Promise<HasilDetektifStorage> {
  if (opsi.driveRoots.length === 0) {
    throw new Error('Daftar drive yang dipilih tidak boleh kosong.');
  }

  const pindaiPohonFn = opsi.pindaiPohon ?? pindaiPohonStorage;
  const pindaiBiangKerokFn = opsi.pindaiBiangKerok ?? pindaiBiangKerokUmum;

  const cariTotalTerpakai = (driveRoot: string): number | undefined => {
    const infoDrive = opsi.daftarDrive?.find(
      (drive) => drive.root.trim().toLowerCase() === driveRoot.toLowerCase(),
    );
    return infoDrive && infoDrive.terpakaiByte > 0 ? infoDrive.terpakaiByte : undefined;
  };

  // Pertahankan jalur tunggal tanpa modifikasi agar kompatibel penuh dengan alur lama
  if (opsi.driveRoots.length === 1) {
    const driveRoot = opsi.driveRoots[0];
    const totalTerpakaiDriveByte = cariTotalTerpakai(driveRoot);

    const pohonRoot = await pindaiPohonFn({
      rootPath: driveRoot,
      ...(totalTerpakaiDriveByte ? { totalTerpakaiDriveByte } : {}),
      signal: opsi.signal,
      onProgress: opsi.onProgress,
    });
    const biangKerok = await pindaiBiangKerokFn({
      driveRoot,
      pohonTerpindai: pohonRoot,
      signal: opsi.signal,
      onProgress: opsi.onProgress,
    });

    return gabungkanHasilDetektifStorage(
      [{ driveRoot, pohonRoot, biangKerok }],
      [driveRoot],
      Boolean(opsi.signal?.aborted),
    );
  }

  const jumlahDrive = opsi.driveRoots.length;
  const daftarTerpakai = opsi.driveRoots.map((root) => cariTotalTerpakai(root));
  const semuaTerpakaiDiketahui = daftarTerpakai.every(
    (nilai): nilai is number => typeof nilai === 'number' && nilai > 0,
  );

  let bobotDrive: number[];
  if (semuaTerpakaiDiketahui) {
    const totalSemua = daftarTerpakai.reduce((akum, nilai) => akum + nilai, 0);
    const bobotMentah = daftarTerpakai.map((nilai) => Math.max(0.05, nilai / totalSemua));
    const totalBobot = bobotMentah.reduce((akum, nilai) => akum + nilai, 0);
    bobotDrive = bobotMentah.map((nilai) => nilai / totalBobot);
  } else {
    bobotDrive = opsi.driveRoots.map(() => 1 / jumlahDrive);
  }

  const segmenDrive: Array<{ mulai: number; selesai: number }> = [];
  let kursorPersen = 0;
  for (let i = 0; i < jumlahDrive; i += 1) {
    const mulai = kursorPersen;
    const selesai = i === jumlahDrive - 1 ? 100 : kursorPersen + bobotDrive[i] * 100;
    segmenDrive.push({ mulai, selesai });
    kursorPersen = selesai;
  }

  const daftarHasil: HasilScanSatuDrive[] = [];
  let akumulasiByteSelesai = 0;
  let persenTertinggi = 0;

  for (let i = 0; i < jumlahDrive; i += 1) {
    if (opsi.signal?.aborted) {
      break;
    }

    const driveRoot = opsi.driveRoots[i];
    const segmen = segmenDrive[i];
    const prefixLabel = `[Drive ${i + 1}/${jumlahDrive} - ${driveRoot}]`;
    const totalTerpakaiDriveByte = daftarTerpakai[i];

    const kirimProgressGabungan = (progress: ProgressScan) => {
      if (opsi.signal?.aborted) {
        return;
      }

      let persenBaru = persenTertinggi;
      if (typeof progress.persen === 'number' && Number.isFinite(progress.persen)) {
        const persenLokal = Math.min(100, Math.max(0, progress.persen));
        const terpetakan = Math.round(
          segmen.mulai + (persenLokal / 100) * (segmen.selesai - segmen.mulai),
        );
        persenTertinggi = Math.max(persenTertinggi, Math.min(100, terpetakan));
        persenBaru = persenTertinggi;
      }

      const labelAktif = progress.labelAktif.startsWith(prefixLabel)
        ? progress.labelAktif
        : `${prefixLabel} ${progress.labelAktif}`;

      opsi.onProgress?.({
        ...progress,
        labelAktif,
        terhitungByte: akumulasiByteSelesai + (progress.terhitungByte ?? 0),
        persen: persenBaru,
      });
    };

    const persenAwal = Math.max(persenTertinggi, Math.round(segmen.mulai));
    persenTertinggi = persenAwal;
    opsi.onProgress?.({
      tahap: 'pohon-storage',
      labelAktif: `${prefixLabel} Memindai ${driveRoot}...`,
      persen: persenAwal,
      terhitungByte: akumulasiByteSelesai,
    });

    const pohonRoot = await pindaiPohonFn({
      rootPath: driveRoot,
      ...(totalTerpakaiDriveByte ? { totalTerpakaiDriveByte } : {}),
      signal: opsi.signal,
      onProgress: kirimProgressGabungan,
    });

    if (opsi.signal?.aborted) {
      daftarHasil.push({
        driveRoot,
        pohonRoot,
        biangKerok: {
          fileSistem: [],
          topAppData: [],
          installerDownloads: [],
        },
      });
      break;
    }

    const biangKerok = await pindaiBiangKerokFn({
      driveRoot,
      pohonTerpindai: pohonRoot,
      signal: opsi.signal,
      onProgress: kirimProgressGabungan,
    });

    akumulasiByteSelesai += pohonRoot.ukuranByte;
    persenTertinggi = Math.max(persenTertinggi, Math.min(100, Math.round(segmen.selesai)));
    daftarHasil.push({
      driveRoot,
      pohonRoot,
      biangKerok,
    });
  }

  return gabungkanHasilDetektifStorage(
    daftarHasil,
    opsi.driveRoots,
    Boolean(opsi.signal?.aborted),
  );
}

export async function bukaItemDiExplorer(
  targetPath: string,
  shellApi?: ShellExplorerApi,
): Promise<void> {
  const bersih = validasiPathInputLokal(targetPath, 'Path item tidak valid.');
  const resolved = path.win32.resolve(bersih);
  const api = shellApi ?? (await ambilShellElectron());
  api.showItemInFolder(resolved);
}

export async function pindahItemKeRecycleBin(
  targetPath: string,
  opsi?: {
    envPaths?: EnvPaths;
    shellApi?: ShellTrashApi;
  },
): Promise<{ berhasil: boolean; alasan?: string }> {
  const envPaths = opsi?.envPaths ?? ambilEnvPathsWindows();
  const hasilGuard = await bolehPindahKeRecycleBin(targetPath, envPaths);
  if (!hasilGuard.boleh) {
    return {
      berhasil: false,
      alasan: hasilGuard.alasan ?? 'Item tidak diizinkan dipindah ke Recycle Bin.',
    };
  }

  const resolved = path.win32.resolve(targetPath.trim());
  try {
    const api = opsi?.shellApi ?? (await ambilShellElectron());
    await api.trashItem(resolved);
    return { berhasil: true };
  } catch (err) {
    const pesan = err instanceof Error ? err.message : String(err);
    return {
      berhasil: false,
      alasan: `Gagal memindahkan item ke Recycle Bin: ${pesan}`,
    };
  }
}
