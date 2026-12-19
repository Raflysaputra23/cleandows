import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Cpu,
  Download,
  FileSearch,
  FileWarning,
  FolderOpen,
  FolderSearch,
  Globe,
  HardDrive,
  Image,
  Info,
  Layers,
  Lock,
  Package,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import { formatByte } from '@shared/formatUkuran';
import type {
  HasilScanKategori,
  ProgressScan,
  RingkasanBersihSampah,
  RingkasanScanSampah,
} from '@shared/types';
import { KartuRingkasanMetrik } from '@/components/KartuRingkasanMetrik';
import { ModalKonfirmasi } from '@/components/ModalKonfirmasi';

export interface HalamanCleanerProps {
  isAdmin: boolean;
  onMintaModeAdmin: () => void;
  onSelesaiBersih: () => void;
}

interface BarisKategoriProps {
  kategori: HasilScanKategori;
  tercentang: boolean;
  terbukaRincian: boolean;
  nonaktif: boolean;
  adalahDevCache?: boolean;
  onToggleCentang: (id: HasilScanKategori['id']) => void;
  onToggleRincian: (id: HasilScanKategori['id']) => void;
  onMintaModeAdmin: () => void;
}

function ikonKategoriSampah(id: HasilScanKategori['id']) {
  const kelas = 'h-4 w-4';
  switch (id) {
    case 'user-temp':
    case 'win-temp':
      return <Clock className={kelas} aria-hidden="true" />;
    case 'recycle-bin':
      return <Trash2 className={kelas} aria-hidden="true" />;
    case 'thumbnail-cache':
      return <Image className={kelas} aria-hidden="true" />;
    case 'directx-shader':
      return <Cpu className={kelas} aria-hidden="true" />;
    case 'user-wer-dumps':
    case 'system-logs-dumps':
      return <FileWarning className={kelas} aria-hidden="true" />;
    case 'browser-cache':
      return <Globe className={kelas} aria-hidden="true" />;
    case 'windows-update':
      return <Download className={kelas} aria-hidden="true" />;
    case 'delivery-optimization':
      return <Layers className={kelas} aria-hidden="true" />;
    case 'dev-vscode':
      return <Code2 className={kelas} aria-hidden="true" />;
    case 'dev-npm':
    case 'dev-pip':
    case 'dev-yarn':
    case 'dev-pnpm':
    case 'dev-composer':
    case 'dev-gradle':
    case 'dev-nuget':
      return <Package className={kelas} aria-hidden="true" />;
    default:
      return <Terminal className={kelas} aria-hidden="true" />;
  }
}

function BarisKategoriSampah({
  kategori,
  tercentang,
  terbukaRincian,
  nonaktif,
  adalahDevCache = false,
  onToggleCentang,
  onToggleRincian,
  onMintaModeAdmin,
}: BarisKategoriProps) {
  const sampelDitampilkan = kategori.sampelTerbesar.slice(0, 5);
  const checkboxNonaktif = nonaktif || kategori.terkunci;

  return (
    <div
      className={`rounded-xl border transition ${
        kategori.terkunci
          ? 'border-garis bg-permukaan/60 opacity-85'
          : tercentang
            ? 'border-aksen-biru/40 bg-permukaan'
            : 'border-garis bg-permukaan'
      }`}
    >
      <div className="flex flex-wrap items-center gap-3 p-3.5 sm:flex-nowrap">
        <input
          type="checkbox"
          checked={tercentang}
          disabled={checkboxNonaktif}
          onChange={() => onToggleCentang(kategori.id)}
          aria-label={`Pilih ${kategori.nama}`}
          className="h-4 w-4 shrink-0 cursor-pointer rounded border-garis accent-aksen-biru disabled:cursor-not-allowed"
        />

        <div
          aria-hidden="true"
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            kategori.terkunci
              ? 'bg-aksen-amber/15 text-aksen-amber'
              : adalahDevCache
                ? 'bg-aksen-biru/15 text-aksen-biru'
                : 'bg-aksen-emerald/15 text-aksen-emerald'
          }`}
        >
          {ikonKategoriSampah(kategori.id)}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-judul text-sm font-semibold text-utama">{kategori.nama}</span>

            {kategori.terkunci ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-aksen-amber/15 px-2 py-0.5 text-[11px] font-medium text-aksen-amber">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Perlu Mode Admin
              </span>
            ) : adalahDevCache ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-aksen-biru/15 px-2 py-0.5 text-[11px] font-medium text-aksen-biru">
                <Wrench className="h-3 w-3" aria-hidden="true" />
                Opsional
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-aksen-emerald/15 px-2 py-0.5 text-[11px] font-medium text-aksen-emerald">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Aman
              </span>
            )}

            {kategori.terkunci && (
              <button
                type="button"
                onClick={onMintaModeAdmin}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-aksen-amber/40 bg-aksen-amber/10 px-2 py-0.5 text-[11px] font-medium text-aksen-amber transition hover:bg-aksen-amber/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-amber"
              >
                Aktifkan Mode Admin
              </button>
            )}
          </div>

          <p className="mt-1 text-xs leading-relaxed text-sekunder">{kategori.deskripsi}</p>

          {adalahDevCache && kategori.konsekuensi && (
            <p className="mt-1.5 flex items-start gap-1.5 text-xs text-aksen-amber">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{kategori.konsekuensi}</span>
            </p>
          )}

          {kategori.catatan && (
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-sekunder">
              <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{kategori.catatan}</span>
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-3 self-end sm:self-center">
          <div className="text-right tabular-nums">
            <p className="font-judul text-sm font-bold text-utama">
              {formatByte(kategori.totalByte)}
            </p>
            <p className="text-[11px] text-sekunder">
              {kategori.jumlahFile.toLocaleString('id-ID')} file
            </p>
          </div>

          <button
            type="button"
            onClick={() => onToggleRincian(kategori.id)}
            aria-expanded={terbukaRincian}
            aria-label={`Lihat rincian ${kategori.nama}`}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-garis bg-permukaan-2/70 px-2.5 py-1.5 text-xs font-medium text-sekunder transition hover:text-utama focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
          >
            {terbukaRincian ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Rincian
          </button>
        </div>
      </div>

      {terbukaRincian && (
        <div className="space-y-3 border-t border-garis bg-latar/50 px-4 py-3 text-xs">
          <div>
            <p className="mb-1 flex items-center gap-1.5 font-semibold text-sekunder">
              <FolderOpen className="h-3.5 w-3.5" />
              Path Target
            </p>
            {kategori.pathTarget.length > 0 ? (
              <ul className="space-y-1 text-utama">
                {kategori.pathTarget.map((targetPath) => (
                  <li
                    key={targetPath}
                    className="rounded-md bg-permukaan px-2.5 py-1 font-mono text-[11px] break-all"
                  >
                    {targetPath}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sekunder">Target dikelola langsung oleh layanan Windows.</p>
            )}
          </div>

          <div>
            <p className="mb-1 font-semibold text-sekunder">
              Sampel File Terbesar (maks. 5)
            </p>
            {sampelDitampilkan.length > 0 ? (
              <ul className="divide-y divide-garis rounded-lg border border-garis bg-permukaan">
                {sampelDitampilkan.map((sampel, indeks) => (
                  <li
                    key={`${sampel.path}-${indeks}`}
                    className="flex items-center justify-between gap-3 px-3 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-utama">{sampel.nama}</p>
                      <p className="truncate font-mono text-[10px] text-sekunder">{sampel.path}</p>
                    </div>
                    <span className="shrink-0 font-semibold text-utama">
                      {formatByte(sampel.ukuranByte)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sekunder">Tidak ada sampel file yang terdeteksi.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function HalamanCleaner({
  isAdmin,
  onMintaModeAdmin,
  onSelesaiBersih,
}: HalamanCleanerProps) {
  const [sedangScan, setSedangScan] = useState(false);
  const [sedangBersih, setSedangBersih] = useState(false);
  const [sedangBatal, setSedangBatal] = useState(false);
  const [progressAktif, setProgressAktif] = useState<ProgressScan | null>(null);
  const [hasilScan, setHasilScan] = useState<RingkasanScanSampah | null>(null);
  const [hasilBersih, setHasilBersih] = useState<RingkasanBersihSampah | null>(null);
  const [pesanError, setPesanError] = useState<string | null>(null);
  const [terpilihSet, setTerpilihSet] = useState<Set<HasilScanKategori['id']>>(new Set());
  const [terbukaSet, setTerbukaSet] = useState<Set<HasilScanKategori['id']>>(new Set());
  const [modalKonfirmasiTerbuka, setModalKonfirmasiTerbuka] = useState(false);

  // Ref dipakai agar listener progress global hanya merespons operasi milik Cleaner
  const sedangScanRef = useRef(false);
  const sedangBersihRef = useRef(false);

  useEffect(() => {
    const lepasScan = window.cleandowsApi.onProgressScan((progress) => {
      if (!sedangScanRef.current || (progress.scope && progress.scope !== 'cleaner')) {
        return;
      }
      setProgressAktif(progress);
    });
    const lepasBersih = window.cleandowsApi.onProgressBersih((progress) => {
      if (!sedangBersihRef.current) {
        return;
      }
      setProgressAktif(progress);
    });

    return () => {
      lepasScan();
      lepasBersih();
    };
  }, []);

  const tanganiScanSampah = async () => {
    if (sedangScan || sedangBersih) {
      return;
    }

    setSedangScan(true);
    sedangScanRef.current = true;
    setSedangBatal(false);
    setPesanError(null);
    setHasilBersih(null);
    setProgressAktif({
      tahap: 'scan',
      labelAktif: 'Mempersiapkan pemindaian sampah...',
      persen: 0,
    });

    try {
      const hasil = await window.cleandowsApi.scanSampah();
      setHasilScan(hasil);

      // Dev cache tidak pernah dicentang otomatis meski terdeteksi
      const centangAwal = new Set<HasilScanKategori['id']>();
      for (const item of hasil.kategori) {
        if (item.grup !== 'dev-cache' && !item.terkunci && item.tercentangDefault) {
          centangAwal.add(item.id);
        }
      }
      setTerpilihSet(centangAwal);
      setTerbukaSet(new Set());
    } catch (err) {
      setPesanError(
        err instanceof Error ? err.message : 'Gagal memindai sampah pada sistem.',
      );
    } finally {
      sedangScanRef.current = false;
      setSedangScan(false);
      setSedangBatal(false);
      setProgressAktif(null);
    }
  };

  const tanganiBatalkan = async () => {
    if ((!sedangScan && !sedangBersih) || sedangBatal) {
      return;
    }
    setSedangBatal(true);
    try {
      await window.cleandowsApi.batalkanOperasi('cleaner');
    } catch {
      setSedangBatal(false);
    }
  };

  const tanganiToggleCentang = (id: HasilScanKategori['id']) => {
    setTerpilihSet((sebelumnya) => {
      const berikutnya = new Set(sebelumnya);
      if (berikutnya.has(id)) {
        berikutnya.delete(id);
      } else {
        berikutnya.add(id);
      }
      return berikutnya;
    });
  };

  const tanganiToggleRincian = (id: HasilScanKategori['id']) => {
    setTerbukaSet((sebelumnya) => {
      const berikutnya = new Set(sebelumnya);
      if (berikutnya.has(id)) {
        berikutnya.delete(id);
      } else {
        berikutnya.add(id);
      }
      return berikutnya;
    });
  };

  const kategoriAmanUser = useMemo(
    () => (hasilScan ? hasilScan.kategori.filter((k) => k.grup === 'aman-user') : []),
    [hasilScan],
  );

  const kategoriAmanSistem = useMemo(
    () => (hasilScan ? hasilScan.kategori.filter((k) => k.grup === 'aman-sistem') : []),
    [hasilScan],
  );

  const kategoriDevCache = useMemo(
    () =>
      hasilScan
        ? hasilScan.kategori.filter((k) => k.grup === 'dev-cache' && k.totalByte > 0)
        : [],
    [hasilScan],
  );

  const daftarTerpilih = useMemo(() => {
    if (!hasilScan) {
      return [];
    }
    return hasilScan.kategori.filter((k) => !k.terkunci && terpilihSet.has(k.id));
  }, [hasilScan, terpilihSet]);

  const totalTerpilihByte = useMemo(
    () => daftarTerpilih.reduce((total, item) => total + item.totalByte, 0),
    [daftarTerpilih],
  );

  const tanganiEksekusiBersih = async () => {
    if (daftarTerpilih.length === 0 || sedangScan || sedangBersih) {
      return;
    }

    const kategoriIds = daftarTerpilih.map((item) => item.id);
    setModalKonfirmasiTerbuka(false);
    setSedangBersih(true);
    sedangBersihRef.current = true;
    setSedangBatal(false);
    setPesanError(null);
    setProgressAktif({
      tahap: 'bersih',
      labelAktif: 'Membersihkan kategori terpilih...',
      persen: 0,
    });

    try {
      const ringkasan = await window.cleandowsApi.bersihkanSampah(kategoriIds);
      setHasilBersih(ringkasan);
      setHasilScan((sebelumnya) => {
        if (!sebelumnya) {
          return sebelumnya;
        }
        const petaHasil = new Map(ringkasan.hasilPerKategori.map((item) => [item.id, item]));
        const kategoriBaru = sebelumnya.kategori.map((kat) => {
          const itemBersih = petaHasil.get(kat.id);
          if (!itemBersih) {
            return kat;
          }
          if (!ringkasan.dibatalkan && !itemBersih.error && itemBersih.jumlahDilewati === 0) {
            return {
              ...kat,
              totalByte: 0,
              jumlahFile: 0,
              sampelTerbesar: [],
              catatan: 'Sudah dibersihkan, klik Scan Sampah untuk pemindaian terbaru',
            };
          }
          if (ringkasan.dibatalkan || itemBersih.jumlahDihapus > 0 || itemBersih.berhasilByte > 0) {
            return {
              ...kat,
              totalByte: Math.max(0, kat.totalByte - itemBersih.berhasilByte),
              jumlahFile: Math.max(0, kat.jumlahFile - itemBersih.jumlahDihapus),
              sampelTerbesar: [],
              catatan: ringkasan.dibatalkan
                ? 'Dibatalkan sebagian, klik Scan Sampah untuk pemindaian terbaru'
                : itemBersih.error
                  ? 'Sudah dibersihkan sebagian, klik Scan Sampah untuk pemindaian terbaru'
                  : 'Sudah dibersihkan, klik Scan Sampah untuk pemindaian terbaru',
            };
          }
          return kat;
        });

        const totalByteSiapBersih = kategoriBaru.reduce(
          (total, item) => (!item.terkunci && item.tercentangDefault ? total + item.totalByte : total),
          0,
        );
        return {
          ...sebelumnya,
          kategori: kategoriBaru,
          totalByteSiapBersih,
        };
      });
      setTerpilihSet(new Set());
      onSelesaiBersih();
    } catch (err) {
      setPesanError(
        err instanceof Error ? err.message : 'Terjadi kendala saat membersihkan sampah.',
      );
    } finally {
      sedangBersihRef.current = false;
      setSedangBersih(false);
      setSedangBatal(false);
      setProgressAktif(null);
    }
  };

  const errorPerKategori = useMemo(
    () =>
      hasilBersih
        ? hasilBersih.hasilPerKategori.filter((item) => Boolean(item.error))
        : [],
    [hasilBersih],
  );

  const persenProgress =
    typeof progressAktif?.persen === 'number' && Number.isFinite(progressAktif.persen)
      ? Math.min(100, Math.max(0, Math.round(progressAktif.persen)))
      : undefined;

  const sedangBerjalan = sedangScan || sedangBersih;

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto p-6 pb-8">
        <section className="rounded-2xl border border-garis bg-permukaan p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-judul text-xl font-bold text-utama">Pembersih Sampah Windows</h1>
              <p className="font-judul mt-1 text-sm text-sekunder">
                Pindai file sementara, cache browser, dan residu sistem sebelum menghapus secara aman.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              {sedangBerjalan && (
                <button
                  type="button"
                  onClick={() => void tanganiBatalkan()}
                  disabled={sedangBatal}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-aksen-merah/40 bg-aksen-merah/10 px-4 py-2.5 text-sm font-semibold text-aksen-merah transition hover:bg-aksen-merah/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-merah disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                  {sedangBatal ? 'Membatalkan...' : 'Batalkan'}
                </button>
              )}

              <button
                type="button"
                onClick={() => void tanganiScanSampah()}
                disabled={sedangBerjalan}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-aksen-biru px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                {sedangScan ? 'Memindai...' : 'Scan Sampah'}
              </button>
            </div>
          </div>

          {sedangBerjalan && progressAktif && (
            <div className="mt-4 rounded-xl border border-garis bg-latar/60 p-3.5">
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

        {pesanError && (
          <div className="flex items-start gap-3 rounded-2xl border border-aksen-merah/30 bg-aksen-merah/10 p-4 text-sm text-aksen-merah">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Terjadi Kesalahan</p>
              <p className="mt-0.5 text-xs leading-relaxed">{pesanError}</p>
            </div>
          </div>
        )}

        {hasilBersih && (
          <section className="space-y-4 rounded-2xl border border-aksen-emerald/35 bg-aksen-emerald/10 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-aksen-emerald">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <h2 className="text-base font-bold">Ringkasan Hasil Pembersihan</h2>
              </div>
              {hasilBersih.dibatalkan && (
                <span className="rounded-lg bg-aksen-amber/15 px-2.5 py-1 text-xs font-semibold text-aksen-amber">
                  Dibatalkan sebelum semua kategori selesai
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <KartuRingkasanMetrik
                judul="Total Ruang Dibebaskan"
                nilaiUtama={formatByte(hasilBersih.totalDibebaskanByte)}
                subjudul="Kapasitas Drive C telah diperbarui"
                warnaAksen="emerald"
                ikon={<HardDrive className="h-4 w-4" />}
              />
              <KartuRingkasanMetrik
                judul="File Berhasil Dihapus"
                nilaiUtama={hasilBersih.totalFileDihapus.toLocaleString('id-ID')}
                subjudul="Item bersih secara permanen"
                warnaAksen="biru"
                ikon={<Sparkles className="h-4 w-4" />}
              />
              <KartuRingkasanMetrik
                judul="File Dilewati"
                nilaiUtama={hasilBersih.totalFileDilewati.toLocaleString('id-ID')}
                subjudul="Terkunci aplikasi / masa aman 5 menit"
                warnaAksen="amber"
                ikon={<Info className="h-4 w-4" />}
              />
            </div>

            {errorPerKategori.length > 0 && (
              <div className="rounded-xl border border-aksen-amber/30 bg-permukaan p-3.5 text-xs">
                <p className="font-semibold text-aksen-amber">
                  Catatan Error per Kategori:
                </p>
                <ul className="mt-1.5 space-y-1 text-sekunder">
                  {errorPerKategori.map((item) => (
                    <li key={item.id}>
                      <span className="font-medium text-utama">{item.nama}:</span> {item.error}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {hasilScan?.dibatalkan && (
          <div className="flex items-center gap-2.5 rounded-xl border border-aksen-amber/30 bg-aksen-amber/10 px-4 py-3 text-xs text-aksen-amber">
            <Info className="h-4 w-4 shrink-0" />
            <span>
              Pemindaian dihentikan sebelum selesai. Daftar di bawah menampilkan data yang sempat dipindai.
            </span>
          </div>
        )}

        {hasilScan && hasilScan.browserAktif.length > 0 && (
          <div className="flex items-start gap-3 rounded-2xl border border-aksen-amber/35 bg-aksen-amber/10 p-4 text-sm text-aksen-amber">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <p className="leading-relaxed">
              Browser sedang terbuka ({hasilScan.browserAktif.join(', ')}): tutup browser terlebih dahulu agar seluruh cache dapat dibersihkan.
            </p>
          </div>
        )}

        {!hasilScan && !sedangScan && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-garis bg-permukaan/50 px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-aksen-biru/15 text-aksen-biru">
              <FolderSearch className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-utama">
              Siap Memeriksa Ruang Sampah
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-sekunder">
              Klik tombol <strong>Scan Sampah</strong> di atas untuk melihat rincian ukuran file sampah sebelum memutuskan item mana yang ingin dihapus.
            </p>
          </div>
        )}

        {hasilScan && (
          <div className="space-y-6">
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-judul text-base font-bold text-utama">Sampah Aman</h2>
                  <p className="font-judul text-xs text-sekunder">
                    Kategori aman untuk dibersihkan tanpa menghapus dokumen pribadi, cookies, maupun riwayat login.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-garis bg-permukaan px-2.5 py-1 text-xs tabular-nums text-sekunder">
                  <Clock className="h-3.5 w-3.5 text-aksen-biru" aria-hidden="true" />
                  {(hasilScan.waktuScanMs / 1000).toFixed(1)} detik
                </span>
              </div>

              {kategoriAmanUser.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="font-judul text-xs font-semibold tracking-wide text-sekunder uppercase">
                    Area User
                  </h3>
                  <div className="space-y-2">
                    {kategoriAmanUser.map((kategori) => (
                      <BarisKategoriSampah
                        key={kategori.id}
                        kategori={kategori}
                        tercentang={terpilihSet.has(kategori.id)}
                        terbukaRincian={terbukaSet.has(kategori.id)}
                        nonaktif={sedangBerjalan}
                        onToggleCentang={tanganiToggleCentang}
                        onToggleRincian={tanganiToggleRincian}
                        onMintaModeAdmin={onMintaModeAdmin}
                      />
                    ))}
                  </div>
                </div>
              )}

              {kategoriAmanSistem.length > 0 && (
                <div className="space-y-2.5 pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-judul text-xs font-semibold tracking-wide text-sekunder uppercase">
                      Area Sistem
                    </h3>
                    {!isAdmin && (
                      <span className="text-[11px] text-aksen-amber">
                        Sebagian folder sistem terkunci di Mode Normal
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    {kategoriAmanSistem.map((kategori) => (
                      <BarisKategoriSampah
                        key={kategori.id}
                        kategori={kategori}
                        tercentang={!kategori.terkunci && terpilihSet.has(kategori.id)}
                        terbukaRincian={terbukaSet.has(kategori.id)}
                        nonaktif={sedangBerjalan}
                        onToggleCentang={tanganiToggleCentang}
                        onToggleRincian={tanganiToggleRincian}
                        onMintaModeAdmin={onMintaModeAdmin}
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>

            {kategoriDevCache.length > 0 && (
              <section className="space-y-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-judul text-base font-bold text-utama">Dev Cache</h2>
                    <span className="inline-flex items-center gap-1 rounded-full bg-aksen-biru/15 px-2.5 py-0.5 text-[11px] font-medium text-aksen-biru">
                      <Wrench className="h-3 w-3" aria-hidden="true" />
                      Opsional, Centang Manual
                    </span>
                  </div>
                  <p className="font-judul mt-0.5 text-xs text-sekunder">
                    Cache paket developer tidak dicentang otomatis. Pastikan Anda memahami konsekuensinya sebelum mencentang.
                  </p>
                </div>

                <div className="space-y-2">
                  {kategoriDevCache.map((kategori) => (
                    <BarisKategoriSampah
                      key={kategori.id}
                      kategori={kategori}
                      tercentang={terpilihSet.has(kategori.id)}
                      terbukaRincian={terbukaSet.has(kategori.id)}
                      nonaktif={sedangBerjalan}
                      adalahDevCache
                      onToggleCentang={tanganiToggleCentang}
                      onToggleRincian={tanganiToggleRincian}
                      onMintaModeAdmin={onMintaModeAdmin}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      <div className="sticky bottom-0 z-10 border-t border-garis bg-permukaan/95 px-6 py-3.5 backdrop-blur-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5 tabular-nums">
            <span className="text-sm font-medium text-sekunder">Terpilih:</span>
            <span className="font-judul text-lg font-bold text-utama">
              {formatByte(totalTerpilihByte)}
            </span>
            <span className="text-xs text-sekunder">
              ({daftarTerpilih.length} kategori)
            </span>
          </div>

          <button
            type="button"
            onClick={() => setModalKonfirmasiTerbuka(true)}
            disabled={daftarTerpilih.length === 0 || sedangBerjalan}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-aksen-merah px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-merah disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {sedangBersih ? 'Membersihkan...' : 'Bersihkan Terpilih'}
          </button>
        </div>
      </div>

      <ModalKonfirmasi
        terbuka={modalKonfirmasiTerbuka}
        judul="Konfirmasi Pembersihan Sampah"
        deskripsi="Sampah pada kategori terpilih akan dihapus secara permanen dan tidak masuk ke Recycle Bin. Tindakan ini tidak dapat dibatalkan."
        daftarItem={daftarTerpilih.map(
          (item) => `${item.nama} (${formatByte(item.totalByte)})`,
        )}
        peringatan={
          hasilScan && hasilScan.browserAktif.length > 0
            ? `Browser sedang terbuka (${hasilScan.browserAktif.join(', ')}). Tutup browser agar seluruh cache tidak terkunci.`
            : undefined
        }
        labelKonfirmasi="Hapus Permanen"
        bahaya
        onKonfirmasi={() => void tanganiEksekusiBersih()}
        onBatal={() => setModalKonfirmasiTerbuka(false)}
      />
    </div>
  );
}
