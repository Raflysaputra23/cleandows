import fs from 'node:fs';
import path from 'node:path';
import type {
  HasilScanKategori,
  ProgressScan,
  RingkasanScanSampah,
  SampelFile,
} from '../../shared/types';
import {
  jalankanPowershellJson,
  pastikanArray,
  type ExecFileRunner,
} from './jembatanWindows';
import { bangunKatalogSampah, type DefinisiTargetKategori } from './katalogSampah';
import {
  ambilEnvPathsWindows,
  apakahAdaIndukTautan,
  apakahDiDalamDirektoriAplikasi,
  apakahPathTerlarang,
  apakahTautanAtauReparse,
  kanonisasiPathAman,
  normalisasiPathWindows,
  validasiPathDiDalamRoot,
  type EnvPaths,
} from './penjagaKeamananPath';

export interface ScannerDeps {
  runner?: ExecFileRunner;
  lstat?: typeof fs.promises.lstat;
  realpath?: typeof fs.promises.realpath;
  readdir?: typeof fs.promises.readdir;
}

interface StatistikPindai {
  totalByte: number;
  jumlahFile: number;
  sampelTerbesar: SampelFile[];
  dibatalkan: boolean;
  catatan?: string;
}

const MAKS_SAMPEL_TERBESAR = 5;

const MAP_PROSES_BROWSER = new Map<string, string>([
  ['chrome', 'Google Chrome'],
  ['msedge', 'Microsoft Edge'],
  ['brave', 'Brave'],
  ['opera', 'Opera'],
  ['vivaldi', 'Vivaldi'],
  ['firefox', 'Mozilla Firefox'],
]);

const SKRIP_RECYCLE_BIN = [
  "$kode = @'",
  'using System;',
  'using System.Runtime.InteropServices;',
  'public static class CleandowsRecycleInfo {',
  '  [StructLayout(LayoutKind.Sequential)]',
  '  public struct SHQUERYRBINFO {',
  '    public int cbSize;',
  '    public long i64Size;',
  '    public long i64NumItems;',
  '  }',
  '  [DllImport("shell32.dll", CharSet = CharSet.Unicode)]',
  '  public static extern int SHQueryRecycleBinW(string pszRootPath, ref SHQUERYRBINFO pSHQueryRBInfo);',
  '}',
  "'@",
  'try {',
  "  if (-not ('CleandowsRecycleInfo' -as [type])) {",
  '    Add-Type -TypeDefinition $kode -ErrorAction Stop',
  '  }',
  '  $daftarDrive = @([System.IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -eq \'Fixed\' -and $_.IsReady })',
  '  $totalByte = [int64]0',
  '  $jumlahFile = [int64]0',
  '  $adaSukses = $false',
  '  foreach ($drive in $daftarDrive) {',
  '    $info = New-Object CleandowsRecycleInfo+SHQUERYRBINFO',
  '    $info.cbSize = [Runtime.InteropServices.Marshal]::SizeOf($info)',
  '    $hr = [CleandowsRecycleInfo]::SHQueryRecycleBinW($drive.Name, [ref]$info)',
  '    if ($hr -eq 0) {',
  '      $totalByte += [int64]$info.i64Size',
  '      $jumlahFile += [int64]$info.i64NumItems',
  '      $adaSukses = $true',
  '    }',
  '  }',
  '  if (-not $adaSukses) {',
  "    throw 'SHQueryRecycleBinW gagal untuk semua drive.'",
  '  }',
  '  [PSCustomObject]@{ totalByte = $totalByte; jumlahFile = $jumlahFile } | ConvertTo-Json -Compress',
  '} catch {',
  '  $shell = New-Object -ComObject Shell.Application',
  '  $ns = $shell.Namespace(0xA)',
  '  if ($ns) {',
  '    $items = @($ns.Items())',
  '    $total = ($items | Measure-Object -Property Size -Sum).Sum',
  '    if ($null -eq $total) { $total = 0 }',
  '    [PSCustomObject]@{ totalByte = [int64]$total; jumlahFile = [int64]$items.Count } | ConvertTo-Json -Compress',
  '  } else {',
  '    [PSCustomObject]@{ totalByte = 0; jumlahFile = 0 } | ConvertTo-Json -Compress',
  '  }',
  '}',
].join('\n');

const SKRIP_DELIVERY_OPTIMIZATION = [
  '$items = @(Get-DeliveryOptimizationStatus -ErrorAction Stop)',
  '$total = ($items | ForEach-Object { if ($null -ne $_.FileSizeInCache) { [int64]$_.FileSizeInCache } elseif ($null -ne $_.FileSize) { [int64]$_.FileSize } else { 0 } } | Measure-Object -Sum).Sum',
  'if ($null -eq $total) { $total = 0 }',
  '[PSCustomObject]@{ totalByte = [int64]$total; jumlahFile = [int64]$items.Count } | ConvertTo-Json -Compress',
].join('\n');

const SKRIP_BROWSER_AKTIF = [
  "$target = @('chrome','msedge','brave','opera','vivaldi','firefox')",
  '@(Get-Process -Name $target -ErrorAction SilentlyContinue | Select-Object -ExpandProperty ProcessName -Unique) | ConvertTo-Json -Compress',
].join('\n');

function normalisasiAngkaNonNegatif(nilai: unknown): number {
  if (typeof nilai !== 'number' || !Number.isFinite(nilai) || nilai < 0) {
    return 0;
  }
  return Math.floor(nilai);
}

function masukkanSampelTerbesar(daftar: SampelFile[], kandidat: SampelFile): void {
  if (daftar.length === MAKS_SAMPEL_TERBESAR && kandidat.ukuranByte <= daftar[daftar.length - 1].ukuranByte) {
    return;
  }
  daftar.push(kandidat);
  daftar.sort((a, b) => b.ukuranByte - a.ukuranByte);
  if (daftar.length > MAKS_SAMPEL_TERBESAR) {
    daftar.length = MAKS_SAMPEL_TERBESAR;
  }
}

export async function deteksiBrowserAktif(deps?: {
  runner?: ExecFileRunner;
}): Promise<string[]> {
  try {
    const raw = await jalankanPowershellJson<string | string[] | null>(SKRIP_BROWSER_AKTIF, {
      runner: deps?.runner,
    });
    const hasil: string[] = [];
    const sudahAda = new Set<string>();

    for (const item of pastikanArray(raw)) {
      if (typeof item !== 'string') {
        continue;
      }
      const namaRamah = MAP_PROSES_BROWSER.get(item.trim().toLowerCase());
      if (namaRamah && !sudahAda.has(namaRamah)) {
        sudahAda.add(namaRamah);
        hasil.push(namaRamah);
      }
    }

    return hasil;
  } catch {
    return [];
  }
}

export async function bacaUkuranRecycleBin(deps?: {
  runner?: ExecFileRunner;
}): Promise<{ totalByte: number; jumlahFile: number } | null> {
  try {
    const raw = await jalankanPowershellJson<{ totalByte?: unknown; jumlahFile?: unknown } | null>(
      SKRIP_RECYCLE_BIN,
      { runner: deps?.runner },
    );
    if (!raw || typeof raw !== 'object') {
      return { totalByte: 0, jumlahFile: 0 };
    }

    return {
      totalByte: normalisasiAngkaNonNegatif(raw.totalByte),
      jumlahFile: normalisasiAngkaNonNegatif(raw.jumlahFile),
    };
  } catch {
    return null;
  }
}

async function pindaiRecycleBin(deps?: ScannerDeps): Promise<StatistikPindai> {
  const hasil = await bacaUkuranRecycleBin(deps);
  if (!hasil) {
    return {
      totalByte: 0,
      jumlahFile: 0,
      sampelTerbesar: [],
      dibatalkan: false,
      catatan: 'Ukuran Recycle Bin tidak dapat dibaca saat ini.',
    };
  }

  return {
    totalByte: hasil.totalByte,
    jumlahFile: hasil.jumlahFile,
    sampelTerbesar: [],
    dibatalkan: false,
  };
}

export async function bacaStatusDeliveryOptimization(deps?: {
  runner?: ExecFileRunner;
}): Promise<{ totalByte: number; jumlahFile: number } | null> {
  try {
    const raw = await jalankanPowershellJson<{ totalByte?: unknown; jumlahFile?: unknown } | null>(
      SKRIP_DELIVERY_OPTIMIZATION,
      { runner: deps?.runner },
    );
    if (!raw || typeof raw !== 'object') {
      return { totalByte: 0, jumlahFile: 0 };
    }
    return {
      totalByte: normalisasiAngkaNonNegatif(raw.totalByte),
      jumlahFile: normalisasiAngkaNonNegatif(raw.jumlahFile),
    };
  } catch {
    return null;
  }
}

export async function pindaiDaftarPathAman(opsi: {
  definisi: DefinisiTargetKategori;
  envPaths: EnvPaths;
  execPath: string;
  signal?: AbortSignal;
  deps?: ScannerDeps;
}): Promise<StatistikPindai> {
  const lstatFn = opsi.deps?.lstat ?? fs.promises.lstat;
  const realpathFn = opsi.deps?.realpath ?? fs.promises.realpath;
  const readdirFn = opsi.deps?.readdir ?? fs.promises.readdir;
  const execPathKanonik = await kanonisasiPathAman(opsi.execPath, realpathFn);
  const hanyaPolaFile = opsi.definisi.jenis === 'pola-file';
  const sampelTerbesar: SampelFile[] = [];
  let totalByte = 0;
  let jumlahFile = 0;

  for (const rootPath of opsi.definisi.daftarPath) {
    if (opsi.signal?.aborted) {
      return { totalByte, jumlahFile, sampelTerbesar, dibatalkan: true };
    }
    const pathRootResolved = path.win32.resolve(rootPath);
    if (
      apakahPathTerlarang(pathRootResolved, opsi.envPaths) ||
      apakahDiDalamDirektoriAplikasi(pathRootResolved, execPathKanonik)
    ) {
      continue;
    }

    let realRoot: string;
    try {
      if (
        (await apakahTautanAtauReparse(pathRootResolved, { lstat: lstatFn })) ||
        (await apakahAdaIndukTautan(pathRootResolved, lstatFn))
      ) {
        continue;
      }
      const statsRoot = await lstatFn(pathRootResolved);
      if (!statsRoot.isDirectory()) {
        continue;
      }
      realRoot = await realpathFn(pathRootResolved);
      if (
        apakahPathTerlarang(realRoot, opsi.envPaths) ||
        apakahDiDalamDirektoriAplikasi(realRoot, execPathKanonik)
      ) {
        continue;
      }
    } catch {
      continue;
    }

    // Traversal iteratif agar pohon folder cache yang dalam tidak membebani call stack
    const tumpukanDir: string[] = [pathRootResolved];

    while (tumpukanDir.length > 0) {
      if (opsi.signal?.aborted) {
        return { totalByte, jumlahFile, sampelTerbesar, dibatalkan: true };
      }

      const dirSaatIni = tumpukanDir.pop();
      if (!dirSaatIni) {
        continue;
      }

      try {
        if (await apakahTautanAtauReparse(dirSaatIni, { lstat: lstatFn })) {
          continue;
        }
        const realDir = await realpathFn(path.win32.resolve(dirSaatIni));
        const normDir = normalisasiPathWindows(realDir);
        const normRoot = normalisasiPathWindows(realRoot);
        if (
          !normDir ||
          !normRoot ||
          (normDir !== normRoot && !validasiPathDiDalamRoot(realRoot, realDir)) ||
          apakahPathTerlarang(realDir, opsi.envPaths) ||
          apakahDiDalamDirektoriAplikasi(realDir, execPathKanonik)
        ) {
          continue;
        }
      } catch {
        continue;
      }

      let daftarEntri: fs.Dirent[];
      try {
        daftarEntri = await readdirFn(dirSaatIni, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entri of daftarEntri) {
        if (opsi.signal?.aborted) {
          return { totalByte, jumlahFile, sampelTerbesar, dibatalkan: true };
        }
        if (entri.isSymbolicLink()) {
          continue;
        }

        const fullPath = path.win32.join(dirSaatIni, entri.name);
        if (
          apakahPathTerlarang(fullPath, opsi.envPaths) ||
          apakahDiDalamDirektoriAplikasi(fullPath, execPathKanonik)
        ) {
          continue;
        }

        if (entri.isDirectory()) {
          if (hanyaPolaFile) {
            continue;
          }
          try {
            if (await apakahTautanAtauReparse(fullPath, { lstat: lstatFn })) {
              continue;
            }
          } catch {
            continue;
          }
          tumpukanDir.push(fullPath);
          continue;
        }

        if (hanyaPolaFile && !opsi.definisi.polaNamaFile?.test(entri.name)) {
          continue;
        }

        let stats: fs.Stats;
        try {
          stats = await lstatFn(path.win32.resolve(fullPath));
        } catch {
          continue;
        }

        if (stats.isSymbolicLink()) {
          continue;
        }

        if (stats.isDirectory()) {
          if (hanyaPolaFile) {
            continue;
          }
          try {
            if (await apakahTautanAtauReparse(fullPath, { lstat: lstatFn })) {
              continue;
            }
          } catch {
            continue;
          }
          tumpukanDir.push(fullPath);
          continue;
        }

        if (!stats.isFile()) {
          continue;
        }

        totalByte += stats.size;
        jumlahFile += 1;
        masukkanSampelTerbesar(sampelTerbesar, {
          nama: entri.name,
          path: fullPath,
          ukuranByte: stats.size,
        });
      }
    }
  }

  return { totalByte, jumlahFile, sampelTerbesar, dibatalkan: false };
}

export async function pindaiSemuaSampah(opsi: {
  isAdmin: boolean;
  envPaths?: EnvPaths;
  execPath?: string;
  signal?: AbortSignal;
  onProgress?: (p: ProgressScan) => void;
  deps?: ScannerDeps;
}): Promise<RingkasanScanSampah> {
  const mulaiMs = performance.now();
  const envPaths = opsi.envPaths ?? ambilEnvPathsWindows();
  const execPath = await kanonisasiPathAman(
    opsi.execPath ?? process.execPath,
    opsi.deps?.realpath,
  );

  if (opsi.signal?.aborted) {
    return {
      kategori: [],
      browserAktif: [],
      totalByteSiapBersih: 0,
      waktuScanMs: Math.max(0, Math.round(performance.now() - mulaiMs)),
      dibatalkan: true,
    };
  }

  const browserAktif = await deteksiBrowserAktif({ runner: opsi.deps?.runner });
  const katalog = await bangunKatalogSampah(envPaths, { lstat: opsi.deps?.lstat });
  const hasilKategori: HasilScanKategori[] = [];
  let totalByteSiapBersih = 0;
  let dibatalkan = Boolean(opsi.signal?.aborted);

  for (let i = 0; i < katalog.length; i += 1) {
    if (dibatalkan || opsi.signal?.aborted) {
      dibatalkan = true;
      break;
    }

    const def = katalog[i];
    opsi.onProgress?.({
      tahap: def.grup,
      labelAktif: def.nama,
      persen: Math.round((i / katalog.length) * 100),
      terhitungByte: totalByteSiapBersih,
    });

    if (opsi.signal?.aborted) {
      dibatalkan = true;
      break;
    }

    if (def.perluAdmin && !opsi.isAdmin) {
      hasilKategori.push({
        id: def.id,
        nama: def.nama,
        deskripsi: def.deskripsi,
        ...(def.konsekuensi ? { konsekuensi: def.konsekuensi } : {}),
        grup: def.grup,
        perluAdmin: true,
        terkunci: true,
        tercentangDefault: false,
        totalByte: 0,
        jumlahFile: 0,
        pathTarget: def.daftarPath,
        sampelTerbesar: [],
        catatan: 'Aktifkan Mode Admin untuk memindai dan membersihkan kategori sistem ini.',
      });
      continue;
    }

    let statistik: StatistikPindai;
    if (def.jenis === 'recycle-bin') {
      statistik = await pindaiRecycleBin(opsi.deps);
    } else {
      statistik = await pindaiDaftarPathAman({
        definisi: def,
        envPaths,
        execPath,
        signal: opsi.signal,
        deps: opsi.deps,
      });

      if (
        !statistik.dibatalkan &&
        def.jenis === 'delivery-optimization' &&
        statistik.totalByte === 0 &&
        statistik.jumlahFile === 0
      ) {
        const cadanganDo = await bacaStatusDeliveryOptimization(opsi.deps);
        if (cadanganDo) {
          statistik.totalByte = cadanganDo.totalByte;
          statistik.jumlahFile = cadanganDo.jumlahFile;
        }
      }
    }

    if (statistik.dibatalkan || opsi.signal?.aborted) {
      dibatalkan = true;
      break;
    }

    if (def.grup === 'dev-cache' && statistik.totalByte <= 0) {
      continue;
    }

    const hasilItem: HasilScanKategori = {
      id: def.id,
      nama: def.nama,
      deskripsi: def.deskripsi,
      ...(def.konsekuensi ? { konsekuensi: def.konsekuensi } : {}),
      grup: def.grup,
      perluAdmin: def.perluAdmin,
      terkunci: false,
      tercentangDefault: def.tercentangDefault,
      totalByte: statistik.totalByte,
      jumlahFile: statistik.jumlahFile,
      pathTarget: def.daftarPath,
      sampelTerbesar: statistik.sampelTerbesar,
      ...(statistik.catatan ? { catatan: statistik.catatan } : {}),
    };

    hasilKategori.push(hasilItem);
    if (!hasilItem.terkunci && hasilItem.tercentangDefault) {
      totalByteSiapBersih += hasilItem.totalByte;
    }
  }

  return {
    kategori: hasilKategori,
    browserAktif,
    totalByteSiapBersih,
    waktuScanMs: Math.max(0, Math.round(performance.now() - mulaiMs)),
    dibatalkan,
  };
}
