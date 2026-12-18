import fs from 'node:fs';
import path from 'node:path';
import type { GrupKategoriSampah, KategoriSampahId } from '../../shared/types';
import {
  apakahAdaIndukTautan,
  apakahTautanAtauReparse,
  kanonisasiPathAman,
  normalisasiPathWindows,
  type EnvPaths,
} from './penjagaKeamananPath';

export type JenisTargetKategori =
  | 'folder'
  | 'pola-file'
  | 'recycle-bin'
  | 'delivery-optimization';

export interface DefinisiTargetKategori {
  id: KategoriSampahId;
  nama: string;
  deskripsi: string;
  konsekuensi?: string;
  grup: GrupKategoriSampah;
  perluAdmin: boolean;
  tercentangDefault: boolean;
  jenis: JenisTargetKategori;
  daftarPath: string[];
  polaNamaFile?: RegExp;
}

const KONSEKUENSI_DEV_CACHE =
  'Aman dihapus, namun paket perlu diunduh ulang saat instalasi berikutnya.';

const POLA_THUMBNAIL_ICON = /^(thumbcache|iconcache)_.*\.db$/i;
const POLA_PROFIL_CHROMIUM = /^(Default|Profile\s+.+)$/i;

const SUBFOLDER_CACHE_CHROMIUM: readonly string[][] = [
  ['Cache', 'Cache_Data'],
  ['Code Cache'],
  ['GPUCache'],
  ['GrShaderCache'],
  ['ShaderCache'],
];

const SUMBER_CHROMIUM: ReadonlyArray<{ segmen: string[]; tunggalDiRoot: boolean }> = [
  { segmen: ['Google', 'Chrome', 'User Data'], tunggalDiRoot: false },
  { segmen: ['Microsoft', 'Edge', 'User Data'], tunggalDiRoot: false },
  { segmen: ['BraveSoftware', 'Brave-Browser', 'User Data'], tunggalDiRoot: false },
  { segmen: ['Opera Software', 'Opera Stable'], tunggalDiRoot: true },
  { segmen: ['Vivaldi', 'User Data'], tunggalDiRoot: false },
];

async function deduplikasiPathAman(
  daftar: string[],
  opsi?: {
    lstat?: typeof fs.promises.lstat;
    realpath?: typeof fs.promises.realpath;
  },
): Promise<string[]> {
  const lstatFn = opsi?.lstat ?? fs.promises.lstat;
  const realpathFn = opsi?.realpath ?? fs.promises.realpath;
  const sudahAda = new Set<string>();
  const kandidat: Array<{ pathAsli: string; norm: string; segmen: number }> = [];

  for (const item of daftar) {
    if (!item || item.trim() === '') {
      continue;
    }
    const tersolusi = path.win32.resolve(item);

    let pathKanonik = tersolusi;
    try {
      const stats = await lstatFn(tersolusi);
      if (stats.isSymbolicLink() || !stats.isDirectory()) {
        continue;
      }
      if (await apakahAdaIndukTautan(tersolusi, lstatFn)) {
        continue;
      }
      pathKanonik = await kanonisasiPathAman(tersolusi, realpathFn);
    } catch {
      pathKanonik = await kanonisasiPathAman(tersolusi, realpathFn);
    }

    const kunci = normalisasiPathWindows(pathKanonik);
    if (!kunci || sudahAda.has(kunci)) {
      continue;
    }
    sudahAda.add(kunci);
    kandidat.push({
      pathAsli: pathKanonik,
      norm: kunci,
      segmen: kunci.split('\\').filter(Boolean).length,
    });
  }

  // Urutkan dari folder induk terpendek agar path anak (misal Temp RDP di bawah LocalAppData\Temp) terpangkas
  kandidat.sort((a, b) => a.segmen - b.segmen || a.norm.length - b.norm.length);
  const hasilNorm: string[] = [];
  const hasil: string[] = [];

  for (const item of kandidat) {
    const tercakupInduk = hasilNorm.some((induk) => {
      const prefix = induk.endsWith('\\') ? induk : `${induk}\\`;
      return item.norm === induk || item.norm.startsWith(prefix);
    });
    if (tercakupInduk) {
      continue;
    }
    hasilNorm.push(item.norm);
    hasil.push(item.pathAsli);
  }

  return hasil;
}

// Periksa tiap segmen dari folder induk agar symlink atau junction di tengah path tidak diikuti
async function resolusiSubfolderAman(
  basisDir: string,
  segmen: readonly string[],
  opsi?: { lstat?: typeof fs.promises.lstat },
): Promise<string | null> {
  if (!basisDir || basisDir.trim() === '') {
    return null;
  }

  let saatIni = basisDir;
  const lstatFn = opsi?.lstat ?? fs.promises.lstat;

  for (const bagian of segmen) {
    saatIni = path.win32.join(saatIni, bagian);
    try {
      if (await apakahTautanAtauReparse(saatIni, opsi)) {
        return null;
      }
      const stats = await lstatFn(saatIni);
      if (!stats.isDirectory()) {
        return null;
      }
    } catch {
      return null;
    }
  }

  return saatIni;
}

async function resolusiDaftarSubfolderAman(
  daftarTarget: ReadonlyArray<{ basisDir: string; segmen: readonly string[] }>,
  opsi?: { lstat?: typeof fs.promises.lstat; realpath?: typeof fs.promises.realpath },
): Promise<string[]> {
  const hasil: string[] = [];

  for (const target of daftarTarget) {
    const pathAman = await resolusiSubfolderAman(target.basisDir, target.segmen, opsi);
    if (pathAman) {
      hasil.push(pathAman);
    }
  }

  return deduplikasiPathAman(hasil, opsi);
}

async function kumpulkanCacheProfilChromium(
  profilDir: string,
  hasil: string[],
  opsi?: { lstat?: typeof fs.promises.lstat },
): Promise<void> {
  for (const segmenCache of SUBFOLDER_CACHE_CHROMIUM) {
    const pathCache = await resolusiSubfolderAman(profilDir, segmenCache, opsi);
    if (pathCache) {
      hasil.push(pathCache);
    }
  }
}

async function temukanPathCacheBrowser(
  envPaths: EnvPaths,
  opsi?: { lstat?: typeof fs.promises.lstat },
): Promise<string[]> {
  const hasil: string[] = [];

  for (const sumber of SUMBER_CHROMIUM) {
    const rootBrowser = await resolusiSubfolderAman(envPaths.localAppData, sumber.segmen, opsi);
    if (!rootBrowser) {
      continue;
    }

    if (sumber.tunggalDiRoot) {
      await kumpulkanCacheProfilChromium(rootBrowser, hasil, opsi);
    }

    let daftarEntri: fs.Dirent[];
    try {
      daftarEntri = await fs.promises.readdir(rootBrowser, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entri of daftarEntri) {
      if (!entri.isDirectory() || entri.isSymbolicLink() || !POLA_PROFIL_CHROMIUM.test(entri.name)) {
        continue;
      }
      const profilDir = await resolusiSubfolderAman(rootBrowser, [entri.name], opsi);
      if (profilDir) {
        await kumpulkanCacheProfilChromium(profilDir, hasil, opsi);
      }
    }
  }

  // Firefox hanya dibaca dari LocalAppData agar profil Roaming (cookies, riwayat, bookmark) tidak tersentuh
  const firefoxProfiles = await resolusiSubfolderAman(
    envPaths.localAppData,
    ['Mozilla', 'Firefox', 'Profiles'],
    opsi,
  );
  if (firefoxProfiles) {
    try {
      const daftarProfil = await fs.promises.readdir(firefoxProfiles, { withFileTypes: true });
      for (const entri of daftarProfil) {
        if (!entri.isDirectory() || entri.isSymbolicLink()) {
          continue;
        }
        const entriesCache = await resolusiSubfolderAman(
          firefoxProfiles,
          [entri.name, 'cache2', 'entries'],
          opsi,
        );
        if (entriesCache) {
          hasil.push(entriesCache);
        }
      }
    } catch {
      // Abaikan bila direktori profil Firefox tidak dapat dibaca
    }
  }

  return deduplikasiPathAman(hasil, opsi);
}

export async function bangunKatalogSampah(
  envPaths: EnvPaths,
  opsi?: { lstat?: typeof fs.promises.lstat; realpath?: typeof fs.promises.realpath },
): Promise<DefinisiTargetKategori[]> {
  const [
    pathUserTemp,
    pathDirectxShader,
    pathWinTemp,
    pathDevNpm,
    pathDevPnpm,
    pathBrowserCache,
    pathThumbnail,
    pathUserWer,
    pathWindowsUpdate,
    pathDeliveryOpt,
    pathSystemLogs,
    pathPip,
    pathYarn,
    pathComposer,
    pathGradle,
    pathNuget,
    pathVscode,
  ] = await Promise.all([
    deduplikasiPathAman([envPaths.tempDir, path.win32.join(envPaths.localAppData, 'Temp')], opsi),
    deduplikasiPathAman([path.win32.join(envPaths.localAppData, 'D3DSCache')], opsi),
    deduplikasiPathAman([path.win32.join(envPaths.windowsDir, 'Temp')], opsi),
    deduplikasiPathAman(
      [
        path.win32.join(envPaths.localAppData, 'npm-cache'),
        path.win32.join(envPaths.appData, 'npm-cache'),
      ],
      opsi,
    ),
    deduplikasiPathAman([path.win32.join(envPaths.localAppData, 'pnpm-cache')], opsi),
    temukanPathCacheBrowser(envPaths, opsi),
    resolusiDaftarSubfolderAman(
      [{ basisDir: envPaths.localAppData, segmen: ['Microsoft', 'Windows', 'Explorer'] }],
      opsi,
    ),
    resolusiDaftarSubfolderAman(
      [
        { basisDir: envPaths.localAppData, segmen: ['CrashDumps'] },
        {
          basisDir: envPaths.localAppData,
          segmen: ['Microsoft', 'Windows', 'WER', 'ReportArchive'],
        },
        {
          basisDir: envPaths.localAppData,
          segmen: ['Microsoft', 'Windows', 'WER', 'ReportQueue'],
        },
      ],
      opsi,
    ),
    resolusiDaftarSubfolderAman(
      [{ basisDir: envPaths.windowsDir, segmen: ['SoftwareDistribution', 'Download'] }],
      opsi,
    ),
    resolusiDaftarSubfolderAman(
      [
        {
          basisDir: envPaths.windowsDir,
          segmen: [
            'ServiceProfiles',
            'NetworkService',
            'AppData',
            'Local',
            'Microsoft',
            'Windows',
            'DeliveryOptimization',
            'Cache',
          ],
        },
        {
          basisDir: envPaths.windowsDir,
          segmen: ['SoftwareDistribution', 'DeliveryOptimization', 'Cache'],
        },
        {
          basisDir: envPaths.localAppData,
          segmen: ['Microsoft', 'Windows', 'DeliveryOptimization', 'Cache'],
        },
      ],
      opsi,
    ),
    resolusiDaftarSubfolderAman(
      [
        {
          basisDir: envPaths.programData,
          segmen: ['Microsoft', 'Windows', 'WER', 'ReportArchive'],
        },
        {
          basisDir: envPaths.programData,
          segmen: ['Microsoft', 'Windows', 'WER', 'ReportQueue'],
        },
        { basisDir: envPaths.windowsDir, segmen: ['Minidump'] },
      ],
      opsi,
    ),
    resolusiDaftarSubfolderAman([{ basisDir: envPaths.localAppData, segmen: ['pip', 'cache'] }], opsi),
    resolusiDaftarSubfolderAman([{ basisDir: envPaths.localAppData, segmen: ['Yarn', 'Cache'] }], opsi),
    resolusiDaftarSubfolderAman(
      [{ basisDir: envPaths.localAppData, segmen: ['Composer', 'cache'] }],
      opsi,
    ),
    resolusiDaftarSubfolderAman(
      [{ basisDir: envPaths.userProfile, segmen: ['.gradle', 'caches'] }],
      opsi,
    ),
    resolusiDaftarSubfolderAman(
      [{ basisDir: envPaths.localAppData, segmen: ['NuGet', 'v3-cache'] }],
      opsi,
    ),
    resolusiDaftarSubfolderAman(
      [
        { basisDir: envPaths.appData, segmen: ['Code', 'Cache'] },
        { basisDir: envPaths.appData, segmen: ['Code', 'CachedData'] },
        { basisDir: envPaths.appData, segmen: ['Code', 'CachedExtensionVSIXs'] },
        { basisDir: envPaths.appData, segmen: ['Code', 'GPUCache'] },
      ],
      opsi,
    ),
  ]);

  return [
    {
      id: 'user-temp',
      nama: 'File Sementara User',
      deskripsi: 'File sementara aplikasi di folder Temp milik pengguna.',
      grup: 'aman-user',
      perluAdmin: false,
      tercentangDefault: true,
      jenis: 'folder',
      daftarPath: pathUserTemp,
    },
    {
      id: 'recycle-bin',
      nama: 'Recycle Bin',
      deskripsi: 'File yang sudah dibuang ke Recycle Bin di semua drive.',
      grup: 'aman-user',
      perluAdmin: false,
      tercentangDefault: true,
      jenis: 'recycle-bin',
      daftarPath: [],
    },
    {
      id: 'thumbnail-cache',
      nama: 'Thumbnail & Icon Cache',
      deskripsi: 'Cache pratinjau gambar dan ikon Windows Explorer.',
      grup: 'aman-user',
      perluAdmin: false,
      tercentangDefault: true,
      jenis: 'pola-file',
      daftarPath: pathThumbnail,
      polaNamaFile: POLA_THUMBNAIL_ICON,
    },
    {
      id: 'directx-shader',
      nama: 'DirectX Shader Cache',
      deskripsi: 'Cache shader grafis DirectX yang akan dibuat ulang otomatis.',
      grup: 'aman-user',
      perluAdmin: false,
      tercentangDefault: true,
      jenis: 'folder',
      daftarPath: pathDirectxShader,
    },
    {
      id: 'user-wer-dumps',
      nama: 'Crash Dumps & Laporan Error User',
      deskripsi: 'Berkas crash dump dan laporan error aplikasi milik pengguna.',
      grup: 'aman-user',
      perluAdmin: false,
      tercentangDefault: true,
      jenis: 'folder',
      daftarPath: pathUserWer,
    },
    {
      id: 'browser-cache',
      nama: 'Cache Browser',
      deskripsi: 'Hanya cache sementara browser tanpa menyentuh cookies, password, riwayat, atau bookmark.',
      grup: 'aman-user',
      perluAdmin: false,
      tercentangDefault: true,
      jenis: 'folder',
      daftarPath: pathBrowserCache,
    },
    {
      id: 'win-temp',
      nama: 'File Sementara Windows',
      deskripsi: 'File sementara sistem di folder Windows Temp.',
      grup: 'aman-sistem',
      perluAdmin: true,
      tercentangDefault: true,
      jenis: 'folder',
      daftarPath: pathWinTemp,
    },
    {
      id: 'windows-update',
      nama: 'Cache Windows Update',
      deskripsi: 'Sisa unduhan pembaruan Windows di SoftwareDistribution Download.',
      grup: 'aman-sistem',
      perluAdmin: true,
      tercentangDefault: true,
      jenis: 'folder',
      daftarPath: pathWindowsUpdate,
    },
    {
      id: 'delivery-optimization',
      nama: 'Delivery Optimization Cache',
      deskripsi: 'Cache distribusi pembaruan Windows Delivery Optimization.',
      grup: 'aman-sistem',
      perluAdmin: true,
      tercentangDefault: true,
      jenis: 'delivery-optimization',
      daftarPath: pathDeliveryOpt,
    },
    {
      id: 'system-logs-dumps',
      nama: 'Log & Error Sistem',
      deskripsi: 'Laporan error Windows tingkat sistem dan file minidump.',
      grup: 'aman-sistem',
      perluAdmin: true,
      tercentangDefault: true,
      jenis: 'folder',
      daftarPath: pathSystemLogs,
    },
    {
      id: 'dev-npm',
      nama: 'Cache npm',
      deskripsi: 'Cache paket lokal milik npm.',
      konsekuensi: KONSEKUENSI_DEV_CACHE,
      grup: 'dev-cache',
      perluAdmin: false,
      tercentangDefault: false,
      jenis: 'folder',
      daftarPath: pathDevNpm,
    },
    {
      id: 'dev-pip',
      nama: 'Cache pip',
      deskripsi: 'Cache paket unduhan Python pip.',
      konsekuensi: KONSEKUENSI_DEV_CACHE,
      grup: 'dev-cache',
      perluAdmin: false,
      tercentangDefault: false,
      jenis: 'folder',
      daftarPath: pathPip,
    },
    {
      id: 'dev-yarn',
      nama: 'Cache Yarn',
      deskripsi: 'Cache paket lokal milik Yarn.',
      konsekuensi: KONSEKUENSI_DEV_CACHE,
      grup: 'dev-cache',
      perluAdmin: false,
      tercentangDefault: false,
      jenis: 'folder',
      daftarPath: pathYarn,
    },
    {
      id: 'dev-pnpm',
      nama: 'Cache pnpm',
      deskripsi: 'Cache metadata dan unduhan sementara pnpm tanpa menyentuh pnpm-store.',
      konsekuensi: KONSEKUENSI_DEV_CACHE,
      grup: 'dev-cache',
      perluAdmin: false,
      tercentangDefault: false,
      jenis: 'folder',
      daftarPath: pathDevPnpm,
    },
    {
      id: 'dev-composer',
      nama: 'Cache Composer',
      deskripsi: 'Cache paket unduhan PHP Composer.',
      konsekuensi: KONSEKUENSI_DEV_CACHE,
      grup: 'dev-cache',
      perluAdmin: false,
      tercentangDefault: false,
      jenis: 'folder',
      daftarPath: pathComposer,
    },
    {
      id: 'dev-gradle',
      nama: 'Cache Gradle',
      deskripsi: 'Cache dependensi dan build lokal Gradle.',
      konsekuensi: KONSEKUENSI_DEV_CACHE,
      grup: 'dev-cache',
      perluAdmin: false,
      tercentangDefault: false,
      jenis: 'folder',
      daftarPath: pathGradle,
    },
    {
      id: 'dev-nuget',
      nama: 'Cache NuGet',
      deskripsi: 'Cache paket .NET NuGet v3.',
      konsekuensi: KONSEKUENSI_DEV_CACHE,
      grup: 'dev-cache',
      perluAdmin: false,
      tercentangDefault: false,
      jenis: 'folder',
      daftarPath: pathNuget,
    },
    {
      id: 'dev-vscode',
      nama: 'Cache VS Code',
      deskripsi: 'Cache sementara dan VSIX VS Code tanpa menyentuh pengaturan atau ekstensi terpasang.',
      konsekuensi: KONSEKUENSI_DEV_CACHE,
      grup: 'dev-cache',
      perluAdmin: false,
      tercentangDefault: false,
      jenis: 'folder',
      daftarPath: pathVscode,
    },
  ];
}
