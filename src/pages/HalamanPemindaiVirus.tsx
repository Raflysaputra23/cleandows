import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Database,
  FolderSearch,
  Loader2,
  RefreshCw,
  ScanSearch,
  Shield,
  Zap,
} from 'lucide-react';
import type {
  HasilScanVirus,
  ItemAncaman,
  JenisScanVirus,
  KeparahanAncaman,
  KondisiAncaman,
  OperasiVirusAktif,
  StatusPerlindungan,
} from '@shared/types';
import {
  formatDurasi,
  KartuHasilScanVirus,
  KELAS_NADA,
  LABEL_JENIS_SCAN,
  type NadaPesan,
} from '@/components/KartuHasilScanVirus';
import { KartuRingkasanMetrik } from '@/components/KartuRingkasanMetrik';
import { ModalKonfirmasi } from '@/components/ModalKonfirmasi';

export interface HalamanPemindaiVirusProps {
  isAdmin: boolean;
  aktif: boolean;
  onMintaModeAdmin: () => void;
  onUbahStatusScan: (sedangScan: boolean) => void;
}

type OperasiVirus = OperasiVirusAktif['jenis'];

const BATAS_DATABASE_USANG_HARI = 7;

const DAFTAR_SCAN: {
  jenis: JenisScanVirus;
  judul: string;
  deskripsi: string;
  Ikon: typeof Zap;
}[] = [
  {
    jenis: 'cepat',
    judul: 'Scan Cepat',
    deskripsi: 'Memeriksa lokasi yang paling sering dipakai malware. Biasanya beberapa menit.',
    Ikon: Zap,
  },
  {
    jenis: 'penuh',
    judul: 'Scan Penuh',
    deskripsi: 'Memeriksa drive internal, bisa berjam-jam. Untuk flashdisk, pakai Pilih Folder.',
    Ikon: ScanSearch,
  },
  {
    jenis: 'folder',
    judul: 'Pilih Folder...',
    deskripsi: 'Memeriksa satu folder pilihan, misalnya Downloads atau flashdisk.',
    Ikon: FolderSearch,
  },
];

const TAMPILAN_KEPARAHAN: Record<KeparahanAncaman, { label: string; kelas: string }> = {
  parah: { label: 'Parah', kelas: 'bg-aksen-merah/15 text-aksen-merah' },
  tinggi: { label: 'Tinggi', kelas: 'bg-aksen-merah/15 text-aksen-merah' },
  sedang: { label: 'Sedang', kelas: 'bg-aksen-amber/15 text-aksen-amber' },
  rendah: { label: 'Rendah', kelas: 'bg-aksen-biru/15 text-aksen-biru' },
  'tidak-diketahui': { label: 'Tidak diketahui', kelas: 'bg-permukaan-2 text-sekunder' },
};

const TAMPILAN_KONDISI: Record<KondisiAncaman, { label: string; kelas: string }> = {
  aktif: { label: 'Masih aktif', kelas: 'bg-aksen-merah/15 text-aksen-merah' },
  gagal: { label: 'Gagal ditangani', kelas: 'bg-aksen-merah/15 text-aksen-merah' },
  diizinkan: { label: 'Diizinkan pengguna', kelas: 'bg-aksen-amber/15 text-aksen-amber' },
  'tidak-diketahui': {
    label: 'Status tidak diketahui',
    kelas: 'bg-aksen-amber/15 text-aksen-amber',
  },
  dikarantina: { label: 'Dikarantina', kelas: 'bg-aksen-emerald/15 text-aksen-emerald' },
  dihapus: { label: 'Dihapus', kelas: 'bg-aksen-emerald/15 text-aksen-emerald' },
  dibersihkan: { label: 'Dibersihkan', kelas: 'bg-aksen-emerald/15 text-aksen-emerald' },
  diblokir: { label: 'Diblokir', kelas: 'bg-aksen-emerald/15 text-aksen-emerald' },
};

function formatTanggal(ms: number): string {
  return new Date(ms).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

function formatUmurDatabase(hari: number | null): string {
  if (hari === null) {
    return 'Tidak diketahui';
  }
  return hari === 0 ? 'Terbaru' : `${hari} hari lalu`;
}

function pesanError(err: unknown, cadangan: string): string {
  return err instanceof Error
    ? err.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')
    : cadangan;
}

export function HalamanPemindaiVirus({
  isAdmin,
  aktif,
  onMintaModeAdmin,
  onUbahStatusScan,
}: HalamanPemindaiVirusProps) {
  const [status, setStatus] = useState<StatusPerlindungan | null>(null);
  const [daftarAncaman, setDaftarAncaman] = useState<ItemAncaman[] | null>(null);
  const [errorAncaman, setErrorAncaman] = useState<string | null>(null);
  const [operasi, setOperasi] = useState<OperasiVirus | null>(null);
  const [infoOperasi, setInfoOperasi] = useState<OperasiVirusAktif | null>(null);
  const [sekarangMs, setSekarangMs] = useState(0);
  const [sedangMembatalkan, setSedangMembatalkan] = useState(false);
  const [hasil, setHasil] = useState<HasilScanVirus | null>(null);
  const [pesan, setPesan] = useState<{ teks: string; nada: NadaPesan } | null>(null);
  // Salinan daftar saat modal dibuka: hanya ini yang dianggap sudah dilihat dan dikonfirmasi
  const [ancamanModal, setAncamanModal] = useState<ItemAncaman[] | null>(null);
  const urutanMuatRef = useRef(0);
  // true selama halaman ini sendiri menunggu hasil operasinya
  const operasiLokalRef = useRef(false);

  const muatData = useCallback(async () => {
    const urutan = ++urutanMuatRef.current;
    const [hasilStatus, hasilAncaman] = await Promise.allSettled([
      window.cleandowsApi.virusStatus(),
      window.cleandowsApi.virusDaftarAncaman(),
    ]);
    if (urutan !== urutanMuatRef.current) {
      return;
    }
    setStatus(
      hasilStatus.status === 'fulfilled'
        ? hasilStatus.value
        : {
            bisaScan: false,
            alasan: 'Status Microsoft Defender tidak dapat dibaca.',
            realTimeAktif: false,
            umurDatabaseHari: null,
            databaseDiperbaruiPadaMs: null,
            scanTerakhirPadaMs: null,
            pengecualian: null,
          },
    );
    if (hasilAncaman.status === 'fulfilled') {
      setDaftarAncaman(hasilAncaman.value);
      setErrorAncaman(null);
    } else {
      setDaftarAncaman(null);
      setErrorAncaman('Daftar ancaman dari Defender tidak dapat dibaca.');
    }
  }, []);

  useEffect(() => {
    if (aktif) {
      void muatData();
    }
  }, [aktif, muatData]);

  const sedangScan = operasi === 'scan';

  useEffect(() => {
    onUbahStatusScan(sedangScan);
  }, [sedangScan, onUbahStatusScan]);

  // Operasi hidup di proses utama, jadi setelah jendela dimuat ulang keadaannya diambil dari sana
  const sinkronkanOperasi = useCallback(async () => {
    try {
      const keadaan = await window.cleandowsApi.virusOperasi();
      setSekarangMs(Date.now());
      setInfoOperasi(keadaan.aktif);
      if (operasiLokalRef.current) {
        return;
      }
      setOperasi(keadaan.aktif?.jenis ?? null);
      setHasil(keadaan.hasilTerakhir);
      if (!keadaan.aktif) {
        setSedangMembatalkan(false);
      }
    } catch {
      // Dicoba lagi pada detik berikutnya selama operasi masih berjalan
    }
  }, []);

  // Diulang tiap halaman dibuka karena asisten AI juga bisa memulai scan
  useEffect(() => {
    if (aktif) {
      void sinkronkanOperasi();
    }
  }, [aktif, sinkronkanOperasi]);

  useEffect(() => {
    if (operasi === null) {
      return;
    }
    const timerId = window.setInterval(() => void sinkronkanOperasi(), 1000);
    return () => {
      window.clearInterval(timerId);
      // Operasi baru saja berakhir, termasuk yang dipulihkan setelah muat ulang
      void muatData();
    };
  }, [operasi, sinkronkanOperasi, muatData]);

  const jalankanOperasi = async (jenis: OperasiVirus, tugas: () => Promise<void>) => {
    if (operasi || operasiLokalRef.current) {
      return;
    }
    operasiLokalRef.current = true;
    setInfoOperasi(null);
    setOperasi(jenis);
    setPesan(null);
    try {
      await tugas();
    } catch (err) {
      setPesan({ teks: pesanError(err, 'Operasi pemindai virus gagal.'), nada: 'merah' });
    } finally {
      operasiLokalRef.current = false;
      await sinkronkanOperasi();
    }
  };

  const tanganiScan = (jenis: JenisScanVirus) =>
    jalankanOperasi('scan', async () => {
      setHasil(null);
      await window.cleandowsApi.virusScan(jenis);
    });

  const tanganiBatal = async () => {
    setSedangMembatalkan(true);
    try {
      await window.cleandowsApi.batalkanOperasi('virus');
    } catch (err) {
      setSedangMembatalkan(false);
      setPesan({ teks: pesanError(err, 'Scan gagal dibatalkan.'), nada: 'merah' });
    }
  };

  const tanganiPerbarui = () =>
    jalankanOperasi('perbarui', async () => {
      const respons = await window.cleandowsApi.virusPerbarui();
      setPesan({ teks: respons.pesan, nada: respons.berhasil ? 'emerald' : 'merah' });
    });

  const tanganiAncaman = async () => {
    if (!ancamanModal) {
      return;
    }
    const dikonfirmasi = ancamanModal.map(({ id, jalur }) => ({ id, jalur }));
    await jalankanOperasi('tangani', async () => {
      const respons = await window.cleandowsApi.virusTangani(dikonfirmasi);
      setPesan({
        teks: respons.pesan,
        nada: respons.berhasil ? 'emerald' : respons.perluKonfirmasiUlang ? 'amber' : 'merah',
      });
    });
    setAncamanModal(null);
  };

  const ancamanAktif = daftarAncaman?.filter((item) => item.aktif) ?? [];
  const databaseUsang = (status?.umurDatabaseHari ?? 0) >= BATAS_DATABASE_USANG_HARI;
  const mulaiScanMs = infoOperasi?.mulaiPadaMs ?? null;
  const labelScan = infoOperasi?.jenisScan ? LABEL_JENIS_SCAN[infoOperasi.jenisScan] : 'Scan';
  const pengecualian = status?.pengecualian ?? [];

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto p-6 pb-8">
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-judul text-xl font-bold text-utama">Pemindai Virus</h1>
              <p className="font-judul mt-1 text-sm text-sekunder">
                Periksa virus, malware, dan ransomware memakai Microsoft Defender bawaan Windows.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void tanganiPerbarui()}
              disabled={!status?.bisaScan || operasi !== null}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-garis bg-permukaan px-3 py-1.5 text-xs font-medium text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${operasi === 'perbarui' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {operasi === 'perbarui' ? 'Memperbarui...' : 'Perbarui Database'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <KartuRingkasanMetrik
              judul="Perlindungan Real-time"
              nilaiUtama={!status ? 'Memeriksa...' : status.realTimeAktif ? 'Aktif' : 'Nonaktif'}
              subjudul="Microsoft Defender"
              warnaAksen={!status ? 'biru' : status.realTimeAktif ? 'emerald' : 'merah'}
              ikon={<Shield className="h-4 w-4" />}
            />
            <KartuRingkasanMetrik
              judul="Database Virus"
              nilaiUtama={status ? formatUmurDatabase(status.umurDatabaseHari) : 'Memeriksa...'}
              subjudul={
                status?.databaseDiperbaruiPadaMs
                  ? formatTanggal(status.databaseDiperbaruiPadaMs)
                  : undefined
              }
              warnaAksen={databaseUsang ? 'amber' : 'biru'}
              ikon={<Database className="h-4 w-4" />}
            />
            <KartuRingkasanMetrik
              judul="Scan Cepat/Penuh Terakhir"
              nilaiUtama={
                !status
                  ? 'Memeriksa...'
                  : status.scanTerakhirPadaMs
                    ? new Date(status.scanTerakhirPadaMs).toLocaleDateString('id-ID', {
                        dateStyle: 'medium',
                      })
                    : 'Belum tercatat'
              }
              subjudul="Menurut catatan Defender"
              ikon={<Clock className="h-4 w-4" />}
            />
          </div>
        </section>

        {status && !status.bisaScan && (
          <div className={`flex items-start gap-3 rounded-2xl border p-4 ${KELAS_NADA.amber}`}>
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">Scan Tidak Tersedia</p>
              <p className="mt-0.5 text-xs leading-relaxed">{status.alasan}</p>
            </div>
          </div>
        )}

        {status?.bisaScan && databaseUsang && (
          <div
            className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-xs ${KELAS_NADA.amber}`}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Database virus sudah lama. Perbarui dulu agar ancaman baru ikut dikenali.
            </span>
          </div>
        )}

        {pengecualian.length > 0 && (
          <div className={`flex items-start gap-3 rounded-2xl border p-4 ${KELAS_NADA.amber}`}>
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                Defender Melewati {pengecualian.length} Pengecualian
              </p>
              <p className="mt-0.5 text-xs leading-relaxed">
                Lokasi, jenis file, atau program berikut tidak ikut dipindai. Hapus lewat Windows
                Security jika Anda tidak mengenalinya.
              </p>
              <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto font-mono text-[11px] break-all text-sekunder">
                {pengecualian.map((item, indeks) => (
                  <li key={`${indeks}-${item}`}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {sedangScan ? (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-aksen-biru/35 bg-aksen-biru/10 p-5">
            <div className="flex min-w-0 items-center gap-3">
              <Loader2
                className="h-6 w-6 shrink-0 animate-spin text-aksen-biru"
                aria-hidden="true"
              />
              <div>
                <p className="font-judul text-sm font-semibold text-utama" role="status">
                  {infoOperasi && mulaiScanMs === null
                    ? 'Menunggu folder dipilih'
                    : `${labelScan} sedang berjalan`}
                </p>
                <p className="mt-0.5 text-xs text-sekunder">
                  <span className="tabular-nums">{formatDurasi(mulaiScanMs === null ? 0 : sekarangMs - mulaiScanMs)}</span> berlalu. Menutup
                  Cleandows akan menghentikan scan.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void tanganiBatal()}
              disabled={sedangMembatalkan || mulaiScanMs === null}
              className="cursor-pointer rounded-xl border border-garis bg-permukaan px-4 py-2 text-xs font-semibold text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sedangMembatalkan ? 'Membatalkan...' : 'Batalkan'}
            </button>
          </section>
        ) : (
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {DAFTAR_SCAN.map(({ jenis, judul, deskripsi, Ikon }) => (
              <button
                key={jenis}
                type="button"
                onClick={() => void tanganiScan(jenis)}
                disabled={!status?.bisaScan || operasi !== null}
                className="flex cursor-pointer flex-col items-start rounded-2xl border border-garis bg-permukaan p-4 text-left transition hover:border-aksen-biru/50 hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-utama">
                  <Ikon className="h-4 w-4 shrink-0 text-aksen-biru" aria-hidden="true" />
                  {judul}
                </span>
                <span className="mt-1.5 block text-xs leading-relaxed text-sekunder">
                  {deskripsi}
                </span>
              </button>
            ))}
          </section>
        )}

        {pesan && (
          <div
            role="status"
            className={`rounded-2xl border px-4 py-3 text-xs font-medium ${KELAS_NADA[pesan.nada]}`}
          >
            {pesan.teks}
          </div>
        )}

        {hasil && <KartuHasilScanVirus hasil={hasil} />}

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-judul text-sm font-semibold text-utama">
              Riwayat Ancaman Defender{daftarAncaman ? ` (${daftarAncaman.length})` : ''}
            </h2>
            {ancamanAktif.length > 0 &&
              (isAdmin ? (
                <button
                  type="button"
                  onClick={() => setAncamanModal(ancamanAktif)}
                  disabled={operasi !== null}
                  className="cursor-pointer rounded-xl bg-aksen-merah px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-merah disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Tangani Semua Ancaman Aktif ({ancamanAktif.length})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onMintaModeAdmin}
                  disabled={operasi !== null}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-aksen-amber/40 bg-aksen-amber/15 px-3 py-1.5 text-xs font-semibold text-aksen-amber transition hover:bg-aksen-amber/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-amber disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  Aktifkan Mode Admin untuk Menangani
                </button>
              ))}
          </div>

          {errorAncaman ? (
            <div className={`rounded-2xl border px-4 py-3 text-xs ${KELAS_NADA.merah}`}>
              {errorAncaman}
            </div>
          ) : !daftarAncaman || daftarAncaman.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-garis bg-permukaan/50 p-8 text-center text-xs text-sekunder">
              {daftarAncaman
                ? 'Belum ada ancaman yang tercatat.'
                : 'Memuat riwayat ancaman...'}
            </div>
          ) : (
            <ul className="space-y-2.5">
              {daftarAncaman.map((item) => {
                const keparahan = TAMPILAN_KEPARAHAN[item.keparahan];
                const kondisi = TAMPILAN_KONDISI[item.kondisi];
                return (
                  <li key={item.id} className="rounded-xl border border-garis bg-permukaan p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-judul text-sm font-semibold break-all text-utama">
                        {item.nama}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${keparahan.kelas}`}
                      >
                        {keparahan.label}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${kondisi.kelas}`}
                      >
                        {kondisi.label}
                      </span>
                      {item.terdeteksiPadaMs !== null && (
                        <span className="ml-auto text-[11px] text-sekunder">
                          {formatTanggal(item.terdeteksiPadaMs)}
                        </span>
                      )}
                    </div>
                    {item.jalur.map((jalur, indeks) => (
                      <p
                        key={`${indeks}-${jalur}`}
                        className="mt-1 font-mono text-[11px] break-all text-sekunder"
                      >
                        {jalur}
                      </p>
                    ))}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <p className="text-[11px] leading-relaxed text-sekunder">
          Tidak ada pemindai yang mengenali semua malware. Defender juga dapat mengarantina temuan
          secara otomatis sesuai pengaturan Windows. File yang sudah dienkripsi ransomware tidak
          dapat dipulihkan dengan scan.
          {status?.bisaScan &&
            status.pengecualian === null &&
            ' Lokasi yang dikecualikan di Windows Security tidak ikut dipindai, dan daftarnya hanya bisa dilihat dalam Mode Admin.'}
        </p>
      </div>

      <ModalKonfirmasi
        terbuka={ancamanModal !== null}
        judul="Tangani Semua Ancaman Aktif?"
        deskripsi="Microsoft Defender akan menangani semua ancaman aktif berikut sekaligus."
        daftarItem={(ancamanModal ?? []).map((item) =>
          item.jalur.length > 0 ? `${item.nama}: ${item.jalur.join(', ')}` : item.nama,
        )}
        peringatan="File yang terinfeksi dapat dihapus atau dikarantina. Pastikan tidak ada file penting yang salah terdeteksi."
        labelKonfirmasi="Tangani Semua"
        bahaya
        sedangMemproses={operasi === 'tangani'}
        onKonfirmasi={() => void tanganiAncaman()}
        onBatal={() => {
          if (operasi !== 'tangani') {
            setAncamanModal(null);
          }
        }}
      />
    </div>
  );
}
