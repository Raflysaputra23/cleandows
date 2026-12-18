import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Database,
  File as FileIcon,
  Folder,
  FolderOpen,
  FolderSearch,
  HardDrive,
  Info,
  Layers,
  Lock,
  Package,
  RefreshCw,
  ShieldAlert,
  Square,
  Trash2,
} from 'lucide-react';
import { formatByte, hitungPersentase } from '@shared/formatUkuran';
import type {
  HasilDetektifStorage,
  InfoDrive,
  NodeStorage,
  ProgressScan,
} from '@shared/types';
import { ModalKonfirmasi } from '@/components/ModalKonfirmasi';

export interface HalamanDetektifStorageProps {
  isAdmin: boolean;
  aktif: boolean;
  onSelesaiAksi: () => void;
}

interface TargetRecycleBin {
  nama: string;
  path: string;
  ukuranByte: number;
}

function samakanPathWindows(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function formatTanggalUbah(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '-';
  }
  return new Date(ms).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function hapusNodeDariPohon(
  node: NodeStorage,
  targetPath: string,
): { nodeBaru: NodeStorage; terhapusByte: number; ditemukan: boolean } {
  if (!node.anak || node.anak.length === 0) {
    return { nodeBaru: node, terhapusByte: 0, ditemukan: false };
  }

  let terhapusByte = 0;
  let ditemukan = false;
  const anakBaru: NodeStorage[] = [];

  for (const anak of node.anak) {
    if (!anak.apakahFolder && samakanPathWindows(anak.path, targetPath)) {
      terhapusByte += anak.ukuranByte;
      ditemukan = true;
      continue;
    }

    if (anak.apakahFolder) {
      const hasilSub = hapusNodeDariPohon(anak, targetPath);
      if (hasilSub.ditemukan) {
        ditemukan = true;
        terhapusByte += hasilSub.terhapusByte;
      }
      anakBaru.push(hasilSub.nodeBaru);
    } else {
      anakBaru.push(anak);
    }
  }

  if (!ditemukan) {
    return { nodeBaru: node, terhapusByte: 0, ditemukan: false };
  }

  anakBaru.sort((a, b) => b.ukuranByte - a.ukuranByte);

  return {
    nodeBaru: {
      ...node,
      ukuranByte: Math.max(0, node.ukuranByte - terhapusByte),
      anak: anakBaru,
    },
    terhapusByte,
    ditemukan: true,
  };
}

function bangkitkanJejakNode(
  pohonRoot: NodeStorage | null,
  jejakPath: string[],
): NodeStorage[] {
  if (!pohonRoot) {
    return [];
  }

  const jejak: NodeStorage[] = [pohonRoot];
  let nodeSaatIni = pohonRoot;

  for (const targetPath of jejakPath) {
    const cocok = nodeSaatIni.anak?.find(
      (item) => item.apakahFolder && samakanPathWindows(item.path, targetPath),
    );
    if (!cocok) {
      break;
    }
    jejak.push(cocok);
    nodeSaatIni = cocok;
  }

  return jejak;
}

export function HalamanDetektifStorage({
  isAdmin,
  aktif,
  onSelesaiAksi,
}: HalamanDetektifStorageProps) {
  const [daftarDrive, setDaftarDrive] = useState<InfoDrive[]>([]);
  const [driveTerpilihRoots, setDriveTerpilihRoots] = useState<string[]>([]);
  const [sedangMuatDrive, setSedangMuatDrive] = useState(false);
  const [sedangScan, setSedangScan] = useState(false);
  const [sedangBatal, setSedangBatal] = useState(false);
  const [progressAktif, setProgressAktif] = useState<ProgressScan | null>(null);
  const [hasilScan, setHasilScan] = useState<HasilDetektifStorage | null>(null);
  const [jejakPath, setJejakPath] = useState<string[]>([]);
  const [pesanError, setPesanError] = useState<string | null>(null);
  const [pesanSukses, setPesanSukses] = useState<string | null>(null);
  const [targetRecycle, setTargetRecycle] = useState<TargetRecycleBin | null>(null);
  const [sedangPindahRecycle, setSedangPindahRecycle] = useState(false);

  // Ref dipakai agar listener progress global hanya merespons scan milik Detektif Storage
  const sedangScanRef = useRef(false);

  const muatDaftarDrive = useCallback(async () => {
    setSedangMuatDrive(true);
    try {
      const drives = await window.cleandowsApi.daftarDrive();
      setDaftarDrive(drives);
      if (drives.length > 0) {
        setDriveTerpilihRoots((sebelumnya) => {
          const masihAda = drives
            .filter((d) => sebelumnya.some((root) => samakanPathWindows(d.root, root)))
            .map((d) => d.root);
          if (masihAda.length > 0) {
            return masihAda;
          }
          const driveC = drives.find((d) => d.huruf.toUpperCase() === 'C');
          return [(driveC ?? drives[0]).root];
        });
      } else {
        setDriveTerpilihRoots([]);
      }
    } catch (err) {
      setPesanError(
        err instanceof Error ? err.message : 'Gagal memuat daftar drive lokal.',
      );
    } finally {
      setSedangMuatDrive(false);
    }
  }, []);

  useEffect(() => {
    if (aktif && daftarDrive.length === 0) {
      void muatDaftarDrive();
    }
  }, [aktif, daftarDrive.length, muatDaftarDrive]);

  useEffect(() => {
    const lepasProgress = window.cleandowsApi.onProgressScan((progress) => {
      if (!sedangScanRef.current || (progress.scope && progress.scope !== 'detektif')) {
        return;
      }
      setProgressAktif(progress);
    });
    return () => {
      lepasProgress();
    };
  }, []);

  const daftarDriveTerpilih = useMemo(() => {
    return daftarDrive.filter((d) =>
      driveTerpilihRoots.some((root) => samakanPathWindows(d.root, root)),
    );
  }, [daftarDrive, driveTerpilihRoots]);

  const semuaDriveTerpilih =
    daftarDrive.length > 0 && daftarDriveTerpilih.length === daftarDrive.length;

  const totalTerpakaiTerpilihByte = useMemo(
    () => daftarDriveTerpilih.reduce((akum, d) => akum + d.terpakaiByte, 0),
    [daftarDriveTerpilih],
  );
  const totalBebasTerpilihByte = useMemo(
    () => daftarDriveTerpilih.reduce((akum, d) => akum + d.bebasByte, 0),
    [daftarDriveTerpilih],
  );
  const totalKapasitasTerpilihByte = useMemo(
    () => daftarDriveTerpilih.reduce((akum, d) => akum + d.totalByte, 0),
    [daftarDriveTerpilih],
  );

  const tanganiToggleDrive = (root: string) => {
    if (sedangScan) {
      return;
    }
    setDriveTerpilihRoots((sebelumnya) => {
      const sudahTerpilih = sebelumnya.some((item) => samakanPathWindows(item, root));
      if (sudahTerpilih) {
        return sebelumnya.filter((item) => !samakanPathWindows(item, root));
      }
      const urutanBaru = daftarDrive
        .filter(
          (d) =>
            samakanPathWindows(d.root, root) ||
            sebelumnya.some((item) => samakanPathWindows(item, d.root)),
        )
        .map((d) => d.root);
      return urutanBaru.length > 0 ? urutanBaru : [...sebelumnya, root];
    });
  };

  const tanganiToggleSemuaDrive = () => {
    if (sedangScan || daftarDrive.length === 0) {
      return;
    }
    if (semuaDriveTerpilih) {
      setDriveTerpilihRoots([]);
    } else {
      setDriveTerpilihRoots(daftarDrive.map((d) => d.root));
    }
  };

  const tanganiPindaiDrive = async () => {
    if (sedangScan || daftarDriveTerpilih.length === 0) {
      return;
    }

    const daftarRootTarget = daftarDriveTerpilih.map((d) => d.root);
    setSedangScan(true);
    sedangScanRef.current = true;
    setSedangBatal(false);
    setPesanError(null);
    setPesanSukses(null);
    setProgressAktif({
      tahap: 'detektif',
      labelAktif:
        daftarRootTarget.length > 1
          ? `Memindai ${daftarRootTarget.length} drive terpilih...`
          : `Memindai ${daftarRootTarget[0]}...`,
    });

    try {
      const hasil = await window.cleandowsApi.scanDetektifStorage(daftarRootTarget);
      setHasilScan(hasil);
      setJejakPath([]);
    } catch (err) {
      setPesanError(
        err instanceof Error ? err.message : 'Gagal memindai penyimpanan drive.',
      );
    } finally {
      sedangScanRef.current = false;
      setSedangScan(false);
      setSedangBatal(false);
      setProgressAktif(null);
    }
  };

  const tanganiBatalkan = async () => {
    if (!sedangScan || sedangBatal) {
      return;
    }
    setSedangBatal(true);
    try {
      await window.cleandowsApi.batalkanOperasi('detektif');
    } catch {
      setSedangBatal(false);
    }
  };

  const tanganiBukaExplorer = async (targetPath: string) => {
    setPesanError(null);
    try {
      await window.cleandowsApi.bukaDiExplorer(targetPath);
    } catch (err) {
      setPesanError(
        err instanceof Error ? err.message : 'Gagal membuka lokasi di File Explorer.',
      );
    }
  };

  const tanganiKonfirmasiRecycleBin = async () => {
    if (!targetRecycle || sedangPindahRecycle) {
      return;
    }

    const target = targetRecycle;
    setSedangPindahRecycle(true);
    setPesanError(null);
    setPesanSukses(null);

    try {
      const hasil = await window.cleandowsApi.pindahKeRecycleBin(target.path);
      if (!hasil.berhasil) {
        setPesanError(
          hasil.alasan ?? 'Item tidak dapat dipindahkan ke Recycle Bin.',
        );
        setTargetRecycle(null);
        return;
      }

      setHasilScan((sebelumnya) => {
        if (!sebelumnya) {
          return sebelumnya;
        }
        const targetNorm = target.path
          .trim()
          .replace(/\//g, '\\')
          .replace(/\\+$/, '')
          .toLowerCase();
        const { nodeBaru } = hapusNodeDariPohon(sebelumnya.pohonRoot, target.path);
        const installerBaru = sebelumnya.biangKerok.installerDownloads.filter(
          (item) => !samakanPathWindows(item.path, target.path),
        );
        const topAppDataBaru = sebelumnya.biangKerok.topAppData
          .filter((item) => !samakanPathWindows(item.path, target.path))
          .map((item) => {
            const itemNorm = item.path
              .trim()
              .replace(/\//g, '\\')
              .replace(/\\+$/, '')
              .toLowerCase();
            if (targetNorm.startsWith(`${itemNorm}\\`)) {
              return {
                ...item,
                ukuranByte: Math.max(0, item.ukuranByte - target.ukuranByte),
              };
            }
            return item;
          })
          .sort((a, b) => b.ukuranByte - a.ukuranByte);
        return {
          ...sebelumnya,
          biangKerok: {
            ...sebelumnya.biangKerok,
            topAppData: topAppDataBaru,
            installerDownloads: installerBaru,
          },
          pohonRoot: nodeBaru,
        };
      });

      setTargetRecycle(null);
      setPesanSukses(
        `"${target.nama}" (${formatByte(target.ukuranByte)}) berhasil dipindahkan ke Recycle Bin.`,
      );
      onSelesaiAksi();
      void muatDaftarDrive();
    } catch (err) {
      setPesanError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat memindahkan item ke Recycle Bin.',
      );
      setTargetRecycle(null);
    } finally {
      setSedangPindahRecycle(false);
    }
  };

  const jejakNavigasi = useMemo(
    () => bangkitkanJejakNode(hasilScan?.pohonRoot ?? null, jejakPath),
    [hasilScan, jejakPath],
  );

  const nodeAktif =
    jejakNavigasi.length > 0
      ? jejakNavigasi[jejakNavigasi.length - 1]
      : null;

  const anakNodeAktif = nodeAktif?.anak ?? [];
  const persenProgress = (() => {
    if (typeof progressAktif?.persen === 'number' && Number.isFinite(progressAktif.persen)) {
      return Math.min(100, Math.max(0, Math.round(progressAktif.persen)));
    }
    if (
      typeof progressAktif?.terhitungByte === 'number' &&
      totalTerpakaiTerpilihByte > 0
    ) {
      return Math.min(
        92,
        Math.max(2, Math.round((progressAktif.terhitungByte / totalTerpakaiTerpilihByte) * 92)),
      );
    }
    return undefined;
  })();

  const labelTombolPindai = sedangScan
    ? 'Memindai...'
    : daftarDrive.length > 1 && semuaDriveTerpilih
      ? 'Pindai Semua Drive'
      : daftarDriveTerpilih.length > 1
        ? `Pindai ${daftarDriveTerpilih.length} Drive`
        : 'Pindai Drive';

  const daftarDriveHasil = hasilScan
    ? hasilScan.driveRoots?.length
      ? hasilScan.driveRoots
      : [hasilScan.driveRoot]
    : [];
  const labelDriveHasil =
    daftarDriveHasil.length > 1
      ? `Drive ${daftarDriveHasil.join(', ')}`
      : hasilScan
        ? `Drive ${hasilScan.driveRoot}`
        : '';
  const diRootGabunganMultiDrive = jejakNavigasi.length === 1 && daftarDriveHasil.length > 1;

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto p-6 pb-8">
        <section className="rounded-2xl border border-garis bg-permukaan p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-judul text-xl font-bold text-utama">Detektif Storage</h1>
              <p className="font-judul mt-1 text-sm text-sekunder">
                Analisis folder terbesar dan file penumpuk kapasitas tanpa opsi hapus permanen.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {daftarDrive.length > 1 && (
                <button
                  type="button"
                  onClick={tanganiToggleSemuaDrive}
                  disabled={sedangScan || daftarDrive.length === 0}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-garis bg-permukaan-2/70 px-3 py-2 text-xs font-semibold text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {semuaDriveTerpilih ? (
                    <Square className="h-3.5 w-3.5 text-sekunder" aria-hidden="true" />
                  ) : (
                    <CheckSquare className="h-3.5 w-3.5 text-aksen-biru" aria-hidden="true" />
                  )}
                  {semuaDriveTerpilih ? 'Hapus Pilihan' : 'Pilih Semua'}
                </button>
              )}

              <button
                type="button"
                onClick={() => void muatDaftarDrive()}
                disabled={sedangScan || sedangMuatDrive}
                aria-label="Segarkan daftar drive"
                className="cursor-pointer rounded-xl border border-garis bg-permukaan-2/70 p-2.5 text-sekunder transition hover:text-utama focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-4 w-4 ${sedangMuatDrive ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {sedangScan && (
                <button
                  type="button"
                  onClick={() => void tanganiBatalkan()}
                  disabled={sedangBatal}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-aksen-merah/40 bg-aksen-merah/10 px-4 py-2 text-sm font-semibold text-aksen-merah transition hover:bg-aksen-merah/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-merah disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                  {sedangBatal ? 'Membatalkan...' : 'Batalkan'}
                </button>
              )}

              <button
                type="button"
                onClick={() => void tanganiPindaiDrive()}
                disabled={sedangScan || daftarDriveTerpilih.length === 0}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-aksen-biru px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-60"
              >
                <FolderSearch className="h-4 w-4" aria-hidden="true" />
                {labelTombolPindai}
              </button>
            </div>
          </div>

          {sedangMuatDrive && daftarDrive.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-garis bg-latar/50 px-4 py-3 text-xs text-sekunder">
              Memuat daftar drive lokal...
            </div>
          ) : (
            daftarDrive.length > 0 && (
              <div className="mt-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-utama tabular-nums">
                      {daftarDriveTerpilih.length} dari {daftarDrive.length} drive dipilih
                    </span>
                    {daftarDriveTerpilih.length === 0 && (
                      <span className="text-aksen-amber">
                        Pilih minimal 1 drive untuk memulai pemindaian.
                      </span>
                    )}
                  </div>

                  {daftarDriveTerpilih.length > 0 && (
                    <div className="flex flex-wrap items-center gap-3 tabular-nums text-sekunder">
                      <span>
                        {formatByte(totalTerpakaiTerpilihByte)} terpakai dari{' '}
                        {formatByte(totalKapasitasTerpilihByte)}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-latar/70 px-2 py-0.5 font-medium text-utama">
                        <Database className="h-3 w-3 text-aksen-emerald" aria-hidden="true" />
                        {formatByte(totalBebasTerpilihByte)} tersedia
                      </span>
                    </div>
                  )}
                </div>

                <div
                  className={`grid gap-3 ${
                    daftarDrive.length > 1 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  {daftarDrive.map((drive) => {
                    const terpilih = driveTerpilihRoots.some((root) =>
                      samakanPathWindows(drive.root, root),
                    );
                    const persenDrive = hitungPersentase(drive.terpakaiByte, drive.totalByte);

                    return (
                      <label
                        key={drive.root}
                        className={`block rounded-xl border p-3.5 transition focus-within:ring-2 focus-within:ring-aksen-biru ${
                          sedangScan ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                        } ${
                          terpilih
                            ? 'border-aksen-biru/45 bg-aksen-biru/5'
                            : 'border-garis bg-latar/60 hover:border-garis/80'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={terpilih}
                            onChange={() => tanganiToggleDrive(drive.root)}
                            disabled={sedangScan}
                            aria-label={`Pilih Drive ${drive.huruf}: (${drive.label})`}
                            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-garis accent-aksen-biru disabled:cursor-not-allowed"
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 font-medium text-utama">
                                <HardDrive
                                  className={`h-4 w-4 shrink-0 ${
                                    terpilih ? 'text-aksen-biru' : 'text-sekunder'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span>
                                  Drive {drive.huruf}: ({drive.label})
                                </span>
                              </div>
                              <span className="inline-flex items-center gap-1 rounded-md bg-permukaan px-2 py-0.5 font-medium text-utama tabular-nums">
                                <Database
                                  className="h-3 w-3 text-aksen-emerald"
                                  aria-hidden="true"
                                />
                                {formatByte(drive.bebasByte)} tersedia
                              </span>
                            </div>

                            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums text-sekunder">
                              <span>
                                {formatByte(drive.terpakaiByte)} terpakai dari{' '}
                                {formatByte(drive.totalByte)}
                              </span>
                              <span className="font-semibold text-utama">{persenDrive}%</span>
                            </div>

                            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-permukaan-2">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  persenDrive >= 85
                                    ? 'bg-aksen-merah'
                                    : persenDrive >= 70
                                      ? 'bg-aksen-amber'
                                      : 'bg-aksen-biru'
                                }`}
                                style={{ width: `${persenDrive}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )
          )}

          {sedangScan && progressAktif && (
            <div className="mt-3 rounded-xl border border-garis bg-latar/60 p-3.5">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="truncate font-medium text-utama">
                  {progressAktif.labelAktif}
                </span>
                <div className="flex shrink-0 items-center gap-2 text-sekunder">
                  {typeof progressAktif.terhitungByte === 'number' && (
                    <span>{formatByte(progressAktif.terhitungByte)}</span>
                  )}
                  {persenProgress !== undefined && (
                    <span className="font-semibold text-utama">{persenProgress}%</span>
                  )}
                </div>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-permukaan-2">
                <div
                  className={`h-full rounded-full bg-aksen-biru transition-all duration-300 ${
                    persenProgress === undefined ? 'cleandows-bar-indeterminate' : ''
                  }`}
                  style={persenProgress !== undefined ? { width: `${persenProgress}%` } : undefined}
                />
              </div>
            </div>
          )}
        </section>

        {!isAdmin && (
          <div className="flex items-center gap-2.5 rounded-xl border border-aksen-amber/30 bg-aksen-amber/10 px-4 py-2.5 text-xs text-aksen-amber">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Mode Normal aktif: beberapa folder sistem terlindungi akan ditandai Akses Ditolak.
            </span>
          </div>
        )}

        {pesanError && (
          <div className="flex items-start gap-3 rounded-2xl border border-aksen-merah/30 bg-aksen-merah/10 p-4 text-sm text-aksen-merah">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Terjadi Kesalahan</p>
              <p className="mt-0.5 text-xs leading-relaxed">{pesanError}</p>
            </div>
          </div>
        )}

        {pesanSukses && (
          <div className="flex items-center gap-3 rounded-2xl border border-aksen-emerald/35 bg-aksen-emerald/10 px-4 py-3 text-xs font-medium text-aksen-emerald">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{pesanSukses}</span>
          </div>
        )}

        {hasilScan?.dibatalkan && (
          <div className="flex items-center gap-2.5 rounded-xl border border-aksen-amber/30 bg-aksen-amber/10 px-4 py-3 text-xs text-aksen-amber">
            <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Pemindaian dihentikan sebelum selesai. Hasil di bawah hanya menampilkan data yang sempat dipindai.
            </span>
          </div>
        )}

        {!hasilScan && !sedangScan && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-garis bg-permukaan/50 px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-aksen-biru/15 text-aksen-biru">
              <FolderSearch className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-utama">
              Siap Menelusuri Penyimpanan Drive
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-sekunder">
              Pilih satu atau beberapa drive yang ingin dipindai, lalu klik{' '}
              <strong>{labelTombolPindai}</strong> untuk melihat file sistem besar, folder AppData terbesar, installer di Downloads, serta peta pohon folder.
            </p>
          </div>
        )}

        {hasilScan && (
          <div className="space-y-6">
            <section className="space-y-4">
              <div>
                <h2 className="font-judul text-base font-bold text-utama">Biang Kerok Umum</h2>
                <p className="font-judul text-xs text-sekunder">
                  Ringkasan lokasi penumpuk kapasitas pada {labelDriveHasil}.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <div className="rounded-2xl border border-garis bg-permukaan p-4 shadow-xs">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-aksen-amber" aria-hidden="true" />
                      <h3 className="font-judul text-sm font-bold text-utama">
                        File Sistem Besar Windows
                      </h3>
                    </div>
                    <span className="rounded-full bg-permukaan-2 px-2 py-0.5 text-[11px] font-medium text-sekunder">
                      Baca-Saja
                    </span>
                  </div>

                  {hasilScan.biangKerok.fileSistem.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-garis p-4 text-center text-xs text-sekunder">
                      Tidak ada file sistem besar Windows yang terdeteksi pada {labelDriveHasil}.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {hasilScan.biangKerok.fileSistem.map((item) => (
                        <div
                          key={item.path}
                          className="rounded-xl border border-garis bg-latar/50 p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-utama">
                                {item.nama}
                              </p>
                              <p className="truncate font-mono text-[10px] text-sekunder">
                                {item.path}
                              </p>
                            </div>

                            {item.aksesDitolak ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-aksen-amber/15 px-2 py-0.5 text-[11px] font-medium text-aksen-amber">
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                Akses Ditolak / Perlu Mode Admin
                              </span>
                            ) : !item.tersedia ? (
                              <span className="shrink-0 rounded-full bg-permukaan-2 px-2 py-0.5 text-[11px] text-sekunder">
                                Tidak ada
                              </span>
                            ) : (
                              <span className="shrink-0 text-xs font-bold text-utama">
                                {formatByte(item.ukuranByte)}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 text-[11px] leading-relaxed text-sekunder">
                            {item.penjelasan}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-garis bg-permukaan p-4 shadow-xs">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers className="h-4 w-4 text-aksen-biru" aria-hidden="true" />
                      <h3 className="font-judul text-sm font-bold text-utama">
                        Top 5 Folder AppData
                      </h3>
                    </div>
                    <span className="rounded-full bg-permukaan-2 px-2 py-0.5 text-[11px] font-medium text-sekunder">
                      Inspeksi
                    </span>
                  </div>

                  {hasilScan.biangKerok.topAppData.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-garis p-4 text-center text-xs text-sekunder">
                      {hasilScan.biangKerok.appDataDiDriveLain
                        ? `Folder AppData berada di Drive ${hasilScan.biangKerok.appDataDiDriveLain}, tidak dipindai saat memilih ${labelDriveHasil}.`
                        : 'Tidak ada folder AppData besar yang terdeteksi.'}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {hasilScan.biangKerok.topAppData.map((item) => (
                        <div
                          key={item.path}
                          className="rounded-xl border border-garis bg-latar/50 p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-utama">
                                {item.nama}
                              </p>
                              <p className="truncate font-mono text-[10px] text-sekunder">
                                {item.path}
                              </p>
                            </div>
                            {item.aksesDitolak ? (
                              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-aksen-amber">
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                Akses Ditolak / Perlu Mode Admin
                              </span>
                            ) : (
                              <span className="shrink-0 text-xs font-bold text-utama">
                                {formatByte(item.ukuranByte)}
                              </span>
                            )}
                          </div>
                          <div className="mt-2 flex justify-end">
                            <button
                              type="button"
                              onClick={() => void tanganiBukaExplorer(item.path)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-garis bg-permukaan px-2.5 py-1 text-[11px] font-medium text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
                            >
                              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                              Buka di Explorer
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-garis bg-permukaan p-4 shadow-xs">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Package className="h-4 w-4 text-aksen-emerald" aria-hidden="true" />
                      <h3 className="font-judul text-sm font-bold text-utama">
                        Installer & Arsip Downloads
                      </h3>
                    </div>
                    <span className="rounded-full bg-permukaan-2 px-2 py-0.5 text-[11px] font-medium text-sekunder">
                      Lebih dari 50 MB
                    </span>
                  </div>

                  {hasilScan.biangKerok.installerDownloads.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-garis p-4 text-center text-xs text-sekunder">
                      {hasilScan.biangKerok.downloadsDiDriveLain
                        ? `Folder Downloads berada di Drive ${hasilScan.biangKerok.downloadsDiDriveLain}, tidak dipindai saat memilih ${labelDriveHasil}.`
                        : 'Tidak ada installer atau arsip besar di folder Downloads.'}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {hasilScan.biangKerok.installerDownloads.map((item) => (
                        <div
                          key={item.path}
                          className="rounded-xl border border-garis bg-latar/50 p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-xs font-semibold text-utama">
                                  {item.nama}
                                </p>
                                <span className="shrink-0 rounded bg-permukaan-2 px-1.5 py-0.5 font-mono text-[10px] text-sekunder">
                                  {item.ekstensi}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-sekunder">
                                Diubah: {formatTanggalUbah(item.diubahPadaMs)}
                              </p>
                            </div>
                            <span className="shrink-0 text-xs font-bold text-utama">
                              {formatByte(item.ukuranByte)}
                            </span>
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => void tanganiBukaExplorer(item.path)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-garis bg-permukaan px-2.5 py-1 text-[11px] font-medium text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
                            >
                              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                              Buka di Explorer
                            </button>

                            {item.bolehPindahRecycleBin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setTargetRecycle({
                                    nama: item.nama,
                                    path: item.path,
                                    ukuranByte: item.ukuranByte,
                                  })
                                }
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-aksen-amber/40 bg-aksen-amber/10 px-2.5 py-1 text-[11px] font-semibold text-aksen-amber transition hover:bg-aksen-amber/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-amber"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Pindah ke Recycle Bin
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {nodeAktif && (
              <section className="rounded-2xl border border-garis bg-permukaan p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-garis pb-4">
                  <div>
                    <h2 className="font-judul text-base font-bold text-utama">
                      Peta Folder Terbesar
                    </h2>
                    <p className="font-judul text-xs text-sekunder">
                      Klik folder untuk menelusuri isi terbesar. Penghapusan langsung hanya tersedia melalui Recycle Bin untuk file non-sistem.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setJejakPath((sebelumnya) => sebelumnya.slice(0, -1))}
                    disabled={jejakNavigasi.length <= 1}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-garis bg-permukaan-2/70 px-3 py-1.5 text-xs font-medium text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Kembali ke Induk
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-latar/60 px-3 py-2 text-xs">
                  <nav className="flex flex-wrap items-center gap-1" aria-label="Breadcrumb folder">
                    {jejakNavigasi.map((crumb, indeks) => {
                      const adalahTerakhir = indeks === jejakNavigasi.length - 1;
                      return (
                        <div key={crumb.path} className="flex items-center gap-1">
                          {indeks > 0 && (
                            <ChevronRight className="h-3.5 w-3.5 text-sekunder" aria-hidden="true" />
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setJejakPath((sebelumnya) =>
                                sebelumnya.slice(0, indeks),
                              )
                            }
                            className={`cursor-pointer rounded-md px-2 py-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru ${
                              adalahTerakhir
                                ? 'bg-permukaan font-semibold text-utama'
                                : 'text-sekunder hover:bg-permukaan hover:text-utama'
                            }`}
                          >
                            {crumb.nama}
                          </button>
                        </div>
                      );
                    })}
                  </nav>

                  <span className="shrink-0 font-semibold text-utama">
                    {diRootGabunganMultiDrive ? 'Total gabungan:' : 'Total folder ini:'}{' '}
                    {formatByte(nodeAktif.ukuranByte)}
                  </span>
                </div>

                <div className="mt-4 space-y-2">
                  {anakNodeAktif.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-garis p-6 text-center text-xs text-sekunder">
                      Folder ini kosong atau tidak memiliki item yang dapat ditampilkan.
                    </div>
                  ) : (
                    anakNodeAktif.map((item) => {
                      const bisaDrillDown = item.apakahFolder && !item.aksesDitolak;
                      const adalahRootDrive = /^[a-zA-Z]:\\$/i.test(item.path);
                      const persenTerhadapInduk = hitungPersentase(
                        item.ukuranByte,
                        nodeAktif.ukuranByte,
                      );

                      return (
                        <div
                          key={item.path}
                          className="rounded-xl border border-garis bg-latar/40 p-3.5 transition hover:border-garis/80"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              <div
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                                  item.aksesDitolak
                                    ? 'bg-aksen-amber/15 text-aksen-amber'
                                    : item.apakahFolder
                                      ? 'bg-aksen-biru/15 text-aksen-biru'
                                      : 'bg-permukaan-2 text-sekunder'
                                }`}
                              >
                                {item.aksesDitolak ? (
                                  <Lock className="h-4 w-4" aria-hidden="true" />
                                ) : adalahRootDrive ? (
                                  <HardDrive className="h-4 w-4" aria-hidden="true" />
                                ) : item.apakahFolder ? (
                                  <Folder className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <FileIcon className="h-4 w-4" aria-hidden="true" />
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  {bisaDrillDown ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setJejakPath((sebelumnya) => [...sebelumnya, item.path])
                                      }
                                      className="cursor-pointer truncate rounded text-left text-sm font-semibold text-utama transition hover:text-aksen-biru focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
                                    >
                                      {item.nama}
                                    </button>
                                  ) : (
                                    <span className="truncate text-sm font-semibold text-utama">
                                      {item.nama}
                                    </span>
                                  )}

                                  {item.aksesDitolak && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-aksen-amber/15 px-2 py-0.5 text-[11px] font-medium text-aksen-amber">
                                      <Lock className="h-3 w-3" aria-hidden="true" />
                                      Akses Ditolak / Perlu Mode Admin
                                    </span>
                                  )}
                                </div>

                                <p className="truncate font-mono text-[11px] text-sekunder">
                                  {item.path}
                                </p>

                                {!item.aksesDitolak && (
                                  <div className="mt-2 flex items-center gap-2.5">
                                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-permukaan-2">
                                      <div
                                        className="h-full rounded-full bg-aksen-biru transition-all duration-300"
                                        style={{ width: `${persenTerhadapInduk}%` }}
                                      />
                                    </div>
                                    <span className="w-10 shrink-0 text-right text-[11px] font-medium text-sekunder">
                                      {persenTerhadapInduk}%
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {!item.aksesDitolak && (
                                <span className="mr-1 text-sm font-bold text-utama">
                                  {formatByte(item.ukuranByte)}
                                </span>
                              )}

                              {bisaDrillDown && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setJejakPath((sebelumnya) => [...sebelumnya, item.path])
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-aksen-biru/35 bg-aksen-biru/10 px-2.5 py-1.5 text-xs font-medium text-aksen-biru transition hover:bg-aksen-biru/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
                                >
                                  Buka
                                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => void tanganiBukaExplorer(item.path)}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-garis bg-permukaan px-2.5 py-1.5 text-xs font-medium text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
                              >
                                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                                Buka di Explorer
                              </button>

                              {!item.apakahFolder && item.bolehPindahRecycleBin && !item.aksesDitolak && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTargetRecycle({
                                      nama: item.nama,
                                      path: item.path,
                                      ukuranByte: item.ukuranByte,
                                    })
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-aksen-amber/40 bg-aksen-amber/10 px-2.5 py-1.5 text-xs font-semibold text-aksen-amber transition hover:bg-aksen-amber/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-amber"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Pindah ke Recycle Bin
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      <ModalKonfirmasi
        terbuka={Boolean(targetRecycle)}
        judul="Pindah ke Recycle Bin"
        deskripsi="File ini akan dipindahkan ke Recycle Bin Windows dan tidak dihapus permanen. Anda masih dapat memulihkannya dari Recycle Bin jika diperlukan."
        daftarItem={
          targetRecycle
            ? [`${targetRecycle.nama} (${formatByte(targetRecycle.ukuranByte)}): ${targetRecycle.path}`]
            : undefined
        }
        labelKonfirmasi="Pindah ke Recycle Bin"
        bahaya={false}
        sedangMemproses={sedangPindahRecycle}
        onKonfirmasi={() => void tanganiKonfirmasiRecycleBin()}
        onBatal={() => {
          if (!sedangPindahRecycle) {
            setTargetRecycle(null);
          }
        }}
      />
    </div>
  );
}
