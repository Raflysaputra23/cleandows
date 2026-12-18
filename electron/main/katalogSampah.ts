import fs from 'node:fs';
import path from 'node:path';
import type { GrupKategoriSampah, KategoriSampahId } from '../../shared/types';
import {
  apakahTautanAtauReparse,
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

function deduplikasiPath(daftar: string[]): string[] {
  const sudahAda = new Set<string>();
  const hasil: string[] = [];

  for (const item of daftar) {
    const kunci = normalisasiPathWindows(item);
    if (!kunci || sudahAda.has(kunci)) {
      continue;
    }
    sudahAda.add(kunci);
    hasil.push(path.win32.resolve(item));
  }

  return hasil;
}

// Periksa tiap segmen dari folder induk agar symlink atau junction di tengah path tidak diikuti
async function resolusiSubfolderAman(
  basisDir: string,
  segmen: readonly string[],
): Promise<string | null> {
  let saatIni = basisDir;

  for (const bagian of segmen) {
    saatIni = path.win32.join(saatIni, bagian);
    try {
      if (await apakahTautanAtauReparse(saatIni)) {
        return null;
      }
      const stats = await fs.promises.lstat(saatIni);
      if (!stats.isDirectory()) {
        return null;
      }
    } catch {
      return null;
    }
  }

  return saatIni;
}

async function kumpulkanCacheProfilChromium(profilDir: string, hasil: string[]): Promise<void> {
  for (const segmenCache of SUBFOLDER_CACHE_CHROMIUM) {
    const pathCache = await resolusiSubfolderAman(profilDir, segmenCache);
    if (pathCache) {
      hasil.push(pathCache);
    }
  }
}

async function temukanPathCacheBrowser(envPaths: EnvPaths): Promise<string[]> {
  const hasil: string[] = [];

  for (const sumber of SUMBER_CHROMIUM) {
    const rootBrowser = await resolusiSubfolderAman(envPaths.localAppData, sumber.segmen);
    if (!rootBrowser) {
      continue;
    }

    if (sumber.tunggalDiRoot) {
      await kumpulkanCacheProfilChromium(rootBrowser, hasil);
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
      const profilDir = await resolusiSubfolderAman(rootBrowser, [entri.name]);
      if (profilDir) {
        await kumpulkanCacheProfilChromium(profilDir, hasil);
      }
    }
  }

  // Firefox hanya dibaca dari LocalAppData agar profil Roaming (cookies, riwayat, bookmark) tidak tersentuh
  const firefoxProfiles = await resolusiSubfolderAman(envPaths.localAppData, [
    'Mozilla',
    'Firefox',
    'Profiles',
  ]);
  if (firefoxProfiles) {
    try {
      const daftarProfil = await fs.promises.readdir(firefoxProfiles, { withFileTypes: true });
      for (const entri of daftarProfil) {
        if (!entri.isDirectory() || entri.isSymbolicLink()) {
          continue;
        }
        const entriesCache = await resolusiSubfolderAman(firefoxProfiles, [
          entri.name,
          'cache2',
          'entries',
        ]);
        if (entriesCache) {
          hasil.push(entriesCache);
        }
      }
    } catch {
      // Abaikan bila direktori profil Firefox tidak dapat dibaca
    }
  }

  return deduplikasiPath(hasil);
}

export async function bangunKatalogSampah(
  envPaths: EnvPaths,
): Promise<DefinisiTargetKategori[]> {
  const pathBrowserCache = await temukanPathCacheBrowser(envPaths);
  const codeDir = path.win32.join(envPaths.appData, 'Code');

  return [
    {
      id: 'user-temp',
      nama: 'File Sementara User',
      deskripsi: 'File sementara aplikasi di folder Temp milik pengguna.',
      grup: 'aman-user',
      perluAdmin: false,
      tercentangDefault: true,
      jenis: 'folder',
      daftarPath: deduplikasiPath([
        envPaths.tempDir,
        path.win32.join(envPaths.localAppData, 'Temp'),
      ]),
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
      daftarPath: deduplikasiPath([
        path.win32.join(envPaths.localAppData, 'Microsoft', 'Windows', 'Explorer'),
      ]),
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
      daftarPath: deduplikasiPath([path.win32.join(envPaths.localAppData, 'D3DSCache')]),
    },
    {
      id: 'user-wer-dumps',
      nama: 'Crash Dumps & Laporan Error User',
      deskripsi: 'Berkas crash dump dan laporan error aplikasi milik pengguna.',
      grup: 'aman-user',
      perluAdmin: false,
      tercentangDefault: true,
      jenis: 'folder',
      daftarPath: deduplikasiPath([
        path.win32.join(envPaths.localAppData, 'CrashDumps'),
        path.win32.join(envPaths.localAppData, 'Microsoft', 'Windows', 'WER', 'ReportArchive'),
        path.win32.join(envPaths.localAppData, 'Microsoft', 'Windows', 'WER', 'ReportQueue'),
      ]),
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
      daftarPath: deduplikasiPath([path.win32.join(envPaths.windowsDir, 'Temp')]),
    },
    {
      id: 'windows-update',
      nama: 'Cache Windows Update',
      deskripsi: 'Sisa unduhan pembaruan Windows di SoftwareDistribution Download.',
      grup: 'aman-sistem',
      perluAdmin: true,
      tercentangDefault: true,
      jenis: 'folder',
      daftarPath: deduplikasiPath([
        path.win32.join(envPaths.windowsDir, 'SoftwareDistribution', 'Download'),
      ]),
    },
    {
      id: 'delivery-optimization',
      nama: 'Delivery Optimization Cache',
      deskripsi: 'Cache distribusi pembaruan Windows Delivery Optimization.',
      grup: 'aman-sistem',
      perluAdmin: true,
      tercentangDefault: true,
      jenis: 'delivery-optimization',
      daftarPath: deduplikasiPath([
        path.win32.join(envPaths.windowsDir, 'SoftwareDistribution', 'DeliveryOptimization', 'Cache'),
        path.win32.join(
          envPaths.localAppData,
          'Microsoft',
          'Windows',
          'DeliveryOptimization',
          'Cache',
        ),
      ]),
    },
    {
      id: 'system-logs-dumps',
      nama: 'Log & Error Sistem',
      deskripsi: 'Laporan error Windows tingkat sistem dan file minidump.',
      grup: 'aman-sistem',
      perluAdmin: true,
      tercentangDefault: true,
      jenis: 'folder',
      daftarPath: deduplikasiPath([
        path.win32.join(envPaths.programData, 'Microsoft', 'Windows', 'WER', 'ReportArchive'),
        path.win32.join(envPaths.programData, 'Microsoft', 'Windows', 'WER', 'ReportQueue'),
        path.win32.join(envPaths.windowsDir, 'Minidump'),
      ]),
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
      daftarPath: deduplikasiPath([
        path.win32.join(envPaths.localAppData, 'npm-cache'),
        path.win32.join(envPaths.appData, 'npm-cache'),
      ]),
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
      daftarPath: deduplikasiPath([path.win32.join(envPaths.localAppData, 'pip', 'cache')]),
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
      daftarPath: deduplikasiPath([path.win32.join(envPaths.localAppData, 'Yarn', 'Cache')]),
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
      daftarPath: deduplikasiPath([path.win32.join(envPaths.localAppData, 'pnpm-cache')]),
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
      daftarPath: deduplikasiPath([path.win32.join(envPaths.localAppData, 'Composer', 'cache')]),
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
      daftarPath: deduplikasiPath([path.win32.join(envPaths.userProfile, '.gradle', 'caches')]),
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
      daftarPath: deduplikasiPath([path.win32.join(envPaths.localAppData, 'NuGet', 'v3-cache')]),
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
      daftarPath: deduplikasiPath([
        path.win32.join(codeDir, 'Cache'),
        path.win32.join(codeDir, 'CachedData'),
        path.win32.join(codeDir, 'CachedExtensionVSIXs'),
        path.win32.join(codeDir, 'GPUCache'),
      ]),
    },
  ];
}
