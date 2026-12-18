import fs from 'node:fs';
import path from 'node:path';
import type {
  HasilBersihKategori,
  KategoriSampahId,
  ProgressScan,
  RingkasanBersihSampah,
} from '../../shared/types';
import {
  formatPesanErrorPowershell,
  jalankanPowershellTeks,
  type ExecFileRunner,
} from './jembatanWindows';
import { bangunKatalogSampah, type DefinisiTargetKategori } from './katalogSampah';
import {
  bacaStatusDeliveryOptimization,
  bacaUkuranRecycleBin,
  pindaiDaftarPathAman,
} from './scannerSampah';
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

export const GRACE_PERIOD_TEMP_MS = 5 * 60 * 1000;

export interface PembersihDeps {
  runner?: ExecFileRunner;
  lstat?: typeof fs.promises.lstat;
  realpath?: typeof fs.promises.realpath;
  readdir?: typeof fs.promises.readdir;
  hapusFile?: (filePath: string) => Promise<void>;
  hapusFolderKosong?: (dirPath: string) => Promise<void>;
}

interface FrameFolder {
  pathDir: string;
  sudahEkspansi: boolean;
}

interface StatistikBersihFolder {
  berhasilByte: number;
  jumlahDihapus: number;
  jumlahDilewati: number;
  error?: string;
}

const KATEGORI_GRACE_PERIOD = new Set<KategoriSampahId>(['user-temp', 'win-temp']);
const KODE_ERROR_TERKUNCI = new Set(['EBUSY', 'EPERM', 'EACCES']);

const SKRIP_RECYCLE_BIN = 'Clear-RecycleBin -Force -ErrorAction SilentlyContinue';
const SKRIP_DELIVERY_OPTIMIZATION =
  'Delete-DeliveryOptimizationCache -Force -ErrorAction SilentlyContinue';
const SKRIP_STATUS_WUAUSERV =
  '$s = Get-Service -Name wuauserv -ErrorAction SilentlyContinue; if ($s) { $s.Status.ToString() }';
const SKRIP_STOP_WUAUSERV = 'Stop-Service -Name wuauserv -Force -ErrorAction Stop';
const SKRIP_START_WUAUSERV = 'Start-Service -Name wuauserv -ErrorAction Stop';

function ambilKodeError(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const kode = (err as { code?: unknown }).code;
    return typeof kode === 'string' ? kode : undefined;
  }
  return undefined;
}

function apakahErrorTerkunci(err: unknown): boolean {
  const kode = ambilKodeError(err);
  return kode !== undefined && KODE_ERROR_TERKUNCI.has(kode);
}

function formatPesanError(err: unknown): string {
  return formatPesanErrorPowershell(err);
}

function gabungPesanError(awal: string | undefined, tambahan: string): string {
  return awal ? `${awal}; ${tambahan}` : tambahan;
}

function deduplikasiKategoriIds(kategoriIds: KategoriSampahId[]): KategoriSampahId[] {
  const sudahAda = new Set<string>();
  const hasil: KategoriSampahId[] = [];

  for (const id of kategoriIds) {
    if (sudahAda.has(id)) {
      continue;
    }
    sudahAda.add(id);
    hasil.push(id);
  }

  return hasil;
}

async function apakahDirAmanDalamRoot(
  targetDir: string,
  realRoot: string,
  envPaths: EnvPaths,
  execPath: string,
  lstatFn: typeof fs.promises.lstat,
  realpathFn: typeof fs.promises.realpath,
): Promise<boolean> {
  try {
    if (await apakahTautanAtauReparse(targetDir, { lstat: lstatFn })) {
      return false;
    }
    const realTarget = await realpathFn(path.win32.resolve(targetDir));
    const normTarget = normalisasiPathWindows(realTarget);
    const normRoot = normalisasiPathWindows(realRoot);
    if (!normTarget || !normRoot) {
      return false;
    }
    if (normTarget !== normRoot && !validasiPathDiDalamRoot(realRoot, realTarget)) {
      return false;
    }
    if (
      apakahPathTerlarang(realTarget, envPaths) ||
      apakahDiDalamDirektoriAplikasi(realTarget, execPath)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function bersihkanDaftarPathAman(opsi: {
  definisi: DefinisiTargetKategori;
  envPaths: EnvPaths;
  execPath: string;
  sekarangMs: number;
  signal?: AbortSignal;
  deps?: PembersihDeps;
}): Promise<StatistikBersihFolder> {
  const lstatFn = opsi.deps?.lstat ?? fs.promises.lstat;
  const realpathFn = opsi.deps?.realpath ?? fs.promises.realpath;
  const readdirFn = opsi.deps?.readdir ?? fs.promises.readdir;
  const hapusFileFn = opsi.deps?.hapusFile ?? fs.promises.unlink;
  const hapusFolderKosongFn = opsi.deps?.hapusFolderKosong ?? fs.promises.rmdir;
  const execPathKanonik = await kanonisasiPathAman(opsi.execPath, realpathFn);

  const hanyaPolaFile = opsi.definisi.jenis === 'pola-file';
  const berlakuGracePeriod = KATEGORI_GRACE_PERIOD.has(opsi.definisi.id);

  let berhasilByte = 0;
  let jumlahDihapus = 0;
  let jumlahDilewati = 0;
  const daftarError = new Set<string>();

  for (const rootPath of opsi.definisi.daftarPath) {
    if (opsi.signal?.aborted) {
      break;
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

    // Traversal post-order iteratif agar subfolder kosong terhapus tanpa pernah menghapus folder root
    const tumpukan: FrameFolder[] = [{ pathDir: pathRootResolved, sudahEkspansi: false }];

    while (tumpukan.length > 0) {
      if (opsi.signal?.aborted) {
        break;
      }

      const frame = tumpukan.pop();
      if (!frame) {
        continue;
      }

      if (frame.sudahEkspansi) {
        if (
          !validasiPathDiDalamRoot(pathRootResolved, frame.pathDir) ||
          apakahPathTerlarang(frame.pathDir, opsi.envPaths) ||
          apakahDiDalamDirektoriAplikasi(frame.pathDir, execPathKanonik)
        ) {
          continue;
        }
        try {
          if (
            !(await apakahDirAmanDalamRoot(
              frame.pathDir,
              realRoot,
              opsi.envPaths,
              execPathKanonik,
              lstatFn,
              realpathFn,
            ))
          ) {
            continue;
          }
          await hapusFolderKosongFn(path.win32.resolve(frame.pathDir));
        } catch {
          // Abaikan subfolder yang belum kosong atau masih terkunci
        }
        continue;
      }

      // Verifikasi ulang sebelum readdir untuk menutup celah TOCTOU penggantian junction
      if (
        !(await apakahDirAmanDalamRoot(
          frame.pathDir,
          realRoot,
          opsi.envPaths,
          execPathKanonik,
          lstatFn,
          realpathFn,
        ))
      ) {
        jumlahDilewati += 1;
        continue;
      }

      let daftarEntri: fs.Dirent[];
      try {
        daftarEntri = await readdirFn(frame.pathDir, { withFileTypes: true });
      } catch (err) {
        if (apakahErrorTerkunci(err)) {
          jumlahDilewati += 1;
        }
        continue;
      }

      if (validasiPathDiDalamRoot(pathRootResolved, frame.pathDir)) {
        tumpukan.push({ pathDir: frame.pathDir, sudahEkspansi: true });
      }

      for (const entri of daftarEntri) {
        if (opsi.signal?.aborted) {
          break;
        }

        if (entri.isSymbolicLink()) {
          jumlahDilewati += 1;
          continue;
        }

        const fullPath = path.win32.join(frame.pathDir, entri.name);
        if (
          !validasiPathDiDalamRoot(pathRootResolved, fullPath) ||
          apakahPathTerlarang(fullPath, opsi.envPaths)
        ) {
          continue;
        }

        if (apakahDiDalamDirektoriAplikasi(fullPath, execPathKanonik)) {
          jumlahDilewati += 1;
          continue;
        }

        if (entri.isDirectory()) {
          if (hanyaPolaFile) {
            continue;
          }
          try {
            if (await apakahTautanAtauReparse(fullPath, { lstat: lstatFn })) {
              jumlahDilewati += 1;
              continue;
            }
          } catch (err) {
            if (apakahErrorTerkunci(err)) {
              jumlahDilewati += 1;
            }
            continue;
          }
          tumpukan.push({ pathDir: fullPath, sudahEkspansi: false });
          continue;
        }

        if (hanyaPolaFile && !opsi.definisi.polaNamaFile?.test(entri.name)) {
          continue;
        }

        const pathSiapCek = path.win32.resolve(fullPath);
        let stats: fs.Stats;
        try {
          stats = await lstatFn(pathSiapCek);
        } catch (err) {
          if (apakahErrorTerkunci(err)) {
            jumlahDilewati += 1;
          }
          continue;
        }

        if (stats.isSymbolicLink()) {
          jumlahDilewati += 1;
          continue;
        }

        if (stats.isDirectory()) {
          if (hanyaPolaFile) {
            continue;
          }
          try {
            if (await apakahTautanAtauReparse(fullPath, { lstat: lstatFn })) {
              jumlahDilewati += 1;
              continue;
            }
          } catch (err) {
            if (apakahErrorTerkunci(err)) {
              jumlahDilewati += 1;
            }
            continue;
          }
          tumpukan.push({ pathDir: fullPath, sudahEkspansi: false });
          continue;
        }

        if (!stats.isFile()) {
          continue;
        }

        const waktuTerbaruMs = Math.max(stats.mtimeMs, stats.ctimeMs, stats.birthtimeMs);
        if (berlakuGracePeriod && opsi.sekarangMs - waktuTerbaruMs < GRACE_PERIOD_TEMP_MS) {
          jumlahDilewati += 1;
          continue;
        }

        try {
          const indukFileAman = await apakahDirAmanDalamRoot(
            path.win32.dirname(pathSiapCek),
            realRoot,
            opsi.envPaths,
            execPathKanonik,
            lstatFn,
            realpathFn,
          );
          if (!indukFileAman) {
            jumlahDilewati += 1;
            continue;
          }
          const realFile = await realpathFn(pathSiapCek);
          if (
            !validasiPathDiDalamRoot(realRoot, realFile) ||
            apakahPathTerlarang(realFile, opsi.envPaths) ||
            apakahDiDalamDirektoriAplikasi(realFile, execPathKanonik)
          ) {
            jumlahDilewati += 1;
            continue;
          }
          await hapusFileFn(pathSiapCek);
          berhasilByte += stats.size;
          jumlahDihapus += 1;
        } catch (err) {
          if (apakahErrorTerkunci(err)) {
            jumlahDilewati += 1;
            continue;
          }
          if (ambilKodeError(err) === 'ENOENT') {
            continue;
          }
          // Simpan error non-terkunci tanpa membuang statistik file yang sudah terhapus
          jumlahDilewati += 1;
          daftarError.add(formatPesanError(err));
        }
      }
    }
  }

  const pesanError = daftarError.size > 0 ? Array.from(daftarError).join('; ') : undefined;
  return {
    berhasilByte,
    jumlahDihapus,
    jumlahDilewati,
    ...(pesanError ? { error: pesanError } : {}),
  };
}

async function bersihkanWindowsUpdate(opsi: {
  definisi: DefinisiTargetKategori;
  envPaths: EnvPaths;
  execPath: string;
  sekarangMs: number;
  signal?: AbortSignal;
  deps?: PembersihDeps;
}): Promise<HasilBersihKategori> {
  const hasil: HasilBersihKategori = {
    id: opsi.definisi.id,
    nama: opsi.definisi.nama,
    berhasilByte: 0,
    jumlahDihapus: 0,
    jumlahDilewati: 0,
  };

  let wuauservPerluDijalankanUlang = false;
  let pesanError: string | undefined;

  try {
    const status = await jalankanPowershellTeks(SKRIP_STATUS_WUAUSERV, {
      runner: opsi.deps?.runner,
    });
    if (opsi.signal?.aborted) {
      return hasil;
    }
    if (status.trim().toLowerCase() === 'running') {
      wuauservPerluDijalankanUlang = true;
      await jalankanPowershellTeks(SKRIP_STOP_WUAUSERV, {
        runner: opsi.deps?.runner,
      });
    }

    const statistik = await bersihkanDaftarPathAman(opsi);
    hasil.berhasilByte = statistik.berhasilByte;
    hasil.jumlahDihapus = statistik.jumlahDihapus;
    hasil.jumlahDilewati = statistik.jumlahDilewati;
    if (statistik.error) {
      pesanError = gabungPesanError(pesanError, statistik.error);
    }
  } catch (err) {
    pesanError = gabungPesanError(pesanError, formatPesanError(err));
  } finally {
    // Pastikan layanan Windows Update selalu kembali aktif bila sebelumnya dihentikan
    if (wuauservPerluDijalankanUlang) {
      try {
        await jalankanPowershellTeks(SKRIP_START_WUAUSERV, {
          runner: opsi.deps?.runner,
        });
      } catch (errStart) {
        const pesanStart = `Gagal menjalankan ulang wuauserv: ${formatPesanError(errStart)}`;
        pesanError = gabungPesanError(pesanError, pesanStart);
      }
    }
  }

  if (pesanError) {
    hasil.error = pesanError;
  }
  return hasil;
}

async function prosesSatuKategori(opsi: {
  definisi: DefinisiTargetKategori;
  envPaths: EnvPaths;
  execPath: string;
  sekarangMs: number;
  signal?: AbortSignal;
  deps?: PembersihDeps;
}): Promise<HasilBersihKategori> {
  const { definisi } = opsi;

  if (definisi.jenis === 'recycle-bin') {
    const sebelum = await bacaUkuranRecycleBin({ runner: opsi.deps?.runner });
    if (opsi.signal?.aborted) {
      return {
        id: definisi.id,
        nama: definisi.nama,
        berhasilByte: 0,
        jumlahDihapus: 0,
        jumlahDilewati: 0,
      };
    }
    try {
      await jalankanPowershellTeks(SKRIP_RECYCLE_BIN, {
        runner: opsi.deps?.runner,
      });
    } catch (err) {
      return {
        id: definisi.id,
        nama: definisi.nama,
        berhasilByte: 0,
        jumlahDihapus: 0,
        jumlahDilewati: 0,
        error: formatPesanError(err),
      };
    }

    const sesudah = await bacaUkuranRecycleBin({ runner: opsi.deps?.runner });
    const berhasilByte =
      sebelum && sesudah ? Math.max(0, sebelum.totalByte - sesudah.totalByte) : 0;
    const jumlahDihapus =
      sebelum && sesudah ? Math.max(0, sebelum.jumlahFile - sesudah.jumlahFile) : 0;

    return {
      id: definisi.id,
      nama: definisi.nama,
      berhasilByte,
      jumlahDihapus,
      jumlahDilewati: sesudah && sesudah.jumlahFile > 0 ? sesudah.jumlahFile : 0,
    };
  }

  if (definisi.id === 'windows-update') {
    return bersihkanWindowsUpdate(opsi);
  }

  if (definisi.jenis === 'delivery-optimization') {
    const [doSebelum, folderSebelum] = await Promise.all([
      bacaStatusDeliveryOptimization({ runner: opsi.deps?.runner }),
      pindaiDaftarPathAman({
        definisi,
        envPaths: opsi.envPaths,
        execPath: opsi.execPath,
        signal: opsi.signal,
        deps: opsi.deps,
      }),
    ]);

    if (opsi.signal?.aborted) {
      return {
        id: definisi.id,
        nama: definisi.nama,
        berhasilByte: 0,
        jumlahDihapus: 0,
        jumlahDilewati: 0,
      };
    }

    let pesanErrorPs: string | undefined;
    try {
      await jalankanPowershellTeks(SKRIP_DELIVERY_OPTIMIZATION, {
        runner: opsi.deps?.runner,
      });
    } catch (err) {
      pesanErrorPs = formatPesanError(err);
    }

    const statistik = await bersihkanDaftarPathAman(opsi);
    if (opsi.signal?.aborted) {
      const pesanErrorBatal = statistik.error
        ? gabungPesanError(pesanErrorPs, statistik.error)
        : pesanErrorPs;
      return {
        id: definisi.id,
        nama: definisi.nama,
        berhasilByte: statistik.berhasilByte,
        jumlahDihapus: statistik.jumlahDihapus,
        jumlahDilewati: statistik.jumlahDilewati,
        ...(pesanErrorBatal ? { error: pesanErrorBatal } : {}),
      };
    }

    const [doSesudah, folderSesudah] = await Promise.all([
      bacaStatusDeliveryOptimization({ runner: opsi.deps?.runner }),
      pindaiDaftarPathAman({
        definisi,
        envPaths: opsi.envPaths,
        execPath: opsi.execPath,
        signal: opsi.signal,
        deps: opsi.deps,
      }),
    ]);

    const selisihDoByte =
      doSebelum && doSesudah ? Math.max(0, doSebelum.totalByte - doSesudah.totalByte) : 0;
    const selisihDoFile =
      doSebelum && doSesudah ? Math.max(0, doSebelum.jumlahFile - doSesudah.jumlahFile) : 0;
    const selisihFolderByte =
      !folderSebelum.dibatalkan && !folderSesudah.dibatalkan
        ? Math.max(0, folderSebelum.totalByte - folderSesudah.totalByte)
        : 0;
    const selisihFolderFile =
      !folderSebelum.dibatalkan && !folderSesudah.dibatalkan
        ? Math.max(0, folderSebelum.jumlahFile - folderSesudah.jumlahFile)
        : 0;

    const pesanError = statistik.error
      ? gabungPesanError(pesanErrorPs, statistik.error)
      : pesanErrorPs;
    return {
      id: definisi.id,
      nama: definisi.nama,
      // Ambil nilai maksimum agar penghapusan folder dan status DO tidak dihitung ganda
      berhasilByte: Math.max(statistik.berhasilByte, selisihFolderByte, selisihDoByte),
      jumlahDihapus: Math.max(statistik.jumlahDihapus, selisihFolderFile, selisihDoFile),
      jumlahDilewati: statistik.jumlahDilewati,
      ...(pesanError ? { error: pesanError } : {}),
    };
  }

  const statistik = await bersihkanDaftarPathAman(opsi);
  return {
    id: definisi.id,
    nama: definisi.nama,
    berhasilByte: statistik.berhasilByte,
    jumlahDihapus: statistik.jumlahDihapus,
    jumlahDilewati: statistik.jumlahDilewati,
    ...(statistik.error ? { error: statistik.error } : {}),
  };
}

export async function bersihkanKategoriTerpilih(opsi: {
  kategoriIds: KategoriSampahId[];
  isAdmin: boolean;
  envPaths?: EnvPaths;
  execPath?: string;
  sekarangMs?: number;
  signal?: AbortSignal;
  onProgress?: (p: ProgressScan) => void;
  deps?: PembersihDeps;
}): Promise<RingkasanBersihSampah> {
  const envPaths = opsi.envPaths ?? ambilEnvPathsWindows();
  const execPath = await kanonisasiPathAman(
    opsi.execPath ?? process.execPath,
    opsi.deps?.realpath,
  );
  const sekarangMs = opsi.sekarangMs ?? Date.now();

  const hasilPerKategori: HasilBersihKategori[] = [];
  let totalDibebaskanByte = 0;
  let totalFileDihapus = 0;
  let totalFileDilewati = 0;

  if (opsi.signal?.aborted) {
    return {
      hasilPerKategori,
      totalDibebaskanByte,
      totalFileDihapus,
      totalFileDilewati,
      dibatalkan: true,
    };
  }

  const katalog = await bangunKatalogSampah(envPaths, { lstat: opsi.deps?.lstat });
  const petaKatalog = new Map<string, DefinisiTargetKategori>(
    katalog.map((item) => [item.id, item]),
  );
  const daftarIdUnik = deduplikasiKategoriIds(opsi.kategoriIds);
  let dibatalkan = false;

  for (let i = 0; i < daftarIdUnik.length; i += 1) {
    if (opsi.signal?.aborted) {
      dibatalkan = true;
      break;
    }

    const kategoriId = daftarIdUnik[i];
    const definisi = petaKatalog.get(kategoriId);

    opsi.onProgress?.({
      tahap: definisi?.grup ?? 'pembersihan',
      labelAktif: definisi?.nama ?? String(kategoriId),
      persen: Math.round((i / daftarIdUnik.length) * 100),
      terhitungByte: totalDibebaskanByte,
    });

    if (opsi.signal?.aborted) {
      dibatalkan = true;
      break;
    }

    let hasilItem: HasilBersihKategori;
    if (!definisi) {
      hasilItem = {
        id: kategoriId,
        nama: String(kategoriId),
        berhasilByte: 0,
        jumlahDihapus: 0,
        jumlahDilewati: 0,
        error: 'Kategori pembersihan tidak dikenal atau tidak terdaftar.',
      };
    } else if (definisi.perluAdmin && !opsi.isAdmin) {
      hasilItem = {
        id: definisi.id,
        nama: definisi.nama,
        berhasilByte: 0,
        jumlahDihapus: 0,
        jumlahDilewati: 0,
        error: 'Kategori ini memerlukan Mode Admin.',
      };
    } else {
      hasilItem = await prosesSatuKategori({
        definisi,
        envPaths,
        execPath,
        sekarangMs,
        signal: opsi.signal,
        deps: opsi.deps,
      });
    }

    hasilPerKategori.push(hasilItem);
    totalDibebaskanByte += hasilItem.berhasilByte;
    totalFileDihapus += hasilItem.jumlahDihapus;
    totalFileDilewati += hasilItem.jumlahDilewati;
  }

  if (opsi.signal?.aborted) {
    dibatalkan = true;
  }

  return {
    hasilPerKategori,
    totalDibebaskanByte,
    totalFileDihapus,
    totalFileDilewati,
    ...(dibatalkan ? { dibatalkan: true } : {}),
  };
}
