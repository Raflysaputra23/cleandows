import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  FolderOpen,
  FolderTree,
  Info,
  KeyRound,
  Loader2,
  Lock,
  MessageSquare,
  PlugZap,
  RotateCcw,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { formatByte } from '@shared/formatUkuran';
import type {
  HasilBersihKategori,
  HasilPesanAi,
  HasilScanVirus,
  ItemRekomendasiCleanerAi,
  ItemRekomendasiRecycleBinAi,
  KategoriSampahId,
  KonfigAiPublik,
  PesanRiwayatAi,
  ProgressScan,
  ProviderAi,
  RingkasanBersihSampah,
  SaranStrukturFolderAi,
} from '@shared/types';
import { KartuHasilScanVirus } from '@/components/KartuHasilScanVirus';
import { KontenMarkdownAi } from '@/components/KontenMarkdownAi';
import { ModalKonfirmasi } from '@/components/ModalKonfirmasi';

export interface HalamanPembersihPintarProps {
  isAdmin: boolean;
  aktif: boolean;
  onMintaModeAdmin: () => void;
  onSelesaiAksi: () => void;
  onBukaPemindaiVirus: () => void;
}

type SubTabAi = 'chat' | 'konfigurasi';

interface PresetProviderAi {
  id: string;
  label: string;
  provider: ProviderAi;
  model: string;
  baseUrl: string;
}

interface PesanChatAi {
  id: string;
  peran: 'user' | 'asisten';
  teks: string;
  adalahError?: boolean;
  gagalKirim?: boolean;
  rekomendasiCleaner?: ItemRekomendasiCleanerAi[];
  rekomendasiRecycleBin?: ItemRekomendasiRecycleBinAi[];
  saranStrukturFolder?: SaranStrukturFolderAi;
  dipakaiFallback?: boolean;
  toolDipanggil?: string[];
  hasilScanVirus?: HasilScanVirus;
  scanVirusBerjalan?: boolean;
  hasilBersih?: RingkasanBersihSampah;
  pathDipindahSet?: string[];
}

interface TargetKonfirmasiCleanerAi {
  pesanId: string;
  itemTerpilih: ItemRekomendasiCleanerAi[];
}

interface TargetKonfirmasiRecycleAi {
  pesanId: string;
  item: ItemRekomendasiRecycleBinAi;
}

const DAFTAR_PRESET_AI: PresetProviderAi[] = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    provider: 'gemini',
    model: 'gemini-3.1-flash-lite',
    baseUrl: 'https://generativelanguage.googleapis.com',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    provider: 'openai-compatible',
    model: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
  },
  {
    id: 'groq',
    label: 'Groq',
    provider: 'openai-compatible',
    model: 'llama-3.3-70b-versatile',
    baseUrl: 'https://api.groq.com/openai/v1',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    provider: 'openai-compatible',
    model: 'google/gemini-3.1-flash-lite',
    baseUrl: 'https://openrouter.ai/api/v1',
  },
  {
    id: 'custom',
    label: 'Custom HTTPS',
    provider: 'openai-compatible',
    model: '',
    baseUrl: 'https://',
  },
];

const PERTANYAAN_CEPAT: string[] = [
  'Cari sampah yang aman dihapus',
  'Analisis drive yang kapasitasnya paling penuh sekarang',
  'Beri saran struktur folder yang rapi untuk Drive D:\\',
  'Jalankan scan cepat virus di laptop saya',
  'Cek aplikasi RAM & Startup yang paling memberatkan laptop',
  'Jelaskan semua fitur yang tersedia di Cleandows',
];

const LABEL_TOOL_RAMAH: Record<string, string> = {
  pindai_sampah_cleaner: 'Cleaner',
  daftar_drive_lokal: 'Drive Lokal',
  ringkasan_biang_kerok: 'Detektif Storage',
  inspeksi_struktur_folder: 'Struktur Folder',
  ringkasan_ram_startup: 'RAM & Startup',
  status_pemindai_virus: 'Status Defender',
  jalankan_scan_virus: 'Pemindai Virus',
  sajikan_rekomendasi_cleandows: 'Rekomendasi Tervalidasi',
};

function buatIdUnik(awalan: string): string {
  return `${awalan}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function ambilOriginAman(url: string): string {
  try {
    return new URL(url).origin.toLowerCase();
  } catch {
    return '';
  }
}

function deteksiIdPreset(konfig: KonfigAiPublik): string {
  if (konfig.provider === 'gemini') {
    return 'gemini';
  }
  try {
    const host = new URL(konfig.baseUrl).hostname.toLowerCase();
    if (host === 'api.openai.com') {
      return 'openai';
    }
    if (host === 'api.groq.com') {
      return 'groq';
    }
    if (host === 'openrouter.ai') {
      return 'openrouter';
    }
  } catch {
    // Abaikan URL tidak valid dan anggap preset kustom
  }
  return 'custom';
}

export function HalamanPembersihPintar({
  aktif,
  onMintaModeAdmin,
  onSelesaiAksi,
  onBukaPemindaiVirus,
}: HalamanPembersihPintarProps) {
  const [sedangOnline, setSedangOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [konfigPublik, setKonfigPublik] = useState<KonfigAiPublik | null>(null);
  const [subTab, setSubTab] = useState<SubTabAi>('chat');
  const [sedangMuatKonfig, setSedangMuatKonfig] = useState<boolean>(true);

  const [presetAktif, setPresetAktif] = useState<string>('gemini');
  const [providerForm, setProviderForm] = useState<ProviderAi>('gemini');
  const [modelForm, setModelForm] = useState('gemini-3.1-flash-lite');
  const [baseUrlForm, setBaseUrlForm] = useState('https://generativelanguage.googleapis.com');
  const [apiKeyForm, setApiKeyForm] = useState('');
  const [sedangSimpanKonfig, setSedangSimpanKonfig] = useState(false);
  const [sedangUjiKoneksi, setSedangUjiKoneksi] = useState(false);
  const [statusKonfigPesan, setStatusKonfigPesan] = useState<{
    jenis: 'sukses' | 'error';
    teks: string;
  } | null>(null);

  const [daftarPesan, setDaftarPesan] = useState<PesanChatAi[]>([]);
  const [centangPerPesan, setCentangPerPesan] = useState<Record<string, Set<KategoriSampahId>>>(
    {},
  );
  const [inputPesan, setInputPesan] = useState('');
  const [sedangMengirim, setSedangMengirim] = useState(false);
  const [sedangBatal, setSedangBatal] = useState(false);
  const [progressAktif, setProgressAktif] = useState<ProgressScan | null>(null);

  const [targetKonfirmasiCleaner, setTargetKonfirmasiCleaner] =
    useState<TargetKonfirmasiCleanerAi | null>(null);
  const [sedangBersihkan, setSedangBersihkan] = useState(false);
  const [targetKonfirmasiRecycle, setTargetKonfirmasiRecycle] =
    useState<TargetKonfirmasiRecycleAi | null>(null);
  const [sedangPindahRecycle, setSedangPindahRecycle] = useState(false);
  const [pesanAksiError, setPesanAksiError] = useState<string | null>(null);

  // Ref dipakai agar listener progres global dan pembatalan balapan submit tetap sinkron
  const sedangMengirimRef = useRef(false);
  const idRequestAktifRef = useRef(0);
  const sudahMuatKonfigRef = useRef(false);
  const akhirChatRef = useRef<HTMLDivElement | null>(null);

  const muatKonfigAi = useCallback(async () => {
    setSedangMuatKonfig(true);
    try {
      const data = await window.cleandowsApi.aiAmbilKonfig();
      setKonfigPublik(data);
      setPresetAktif(deteksiIdPreset(data));
      setProviderForm(data.provider);
      setModelForm(data.model);
      setBaseUrlForm(data.baseUrl);
      sudahMuatKonfigRef.current = true;
    } catch {
      // Abaikan jika gagal memuat awal; user dapat membuka tab konfigurasi manual
    } finally {
      setSedangMuatKonfig(false);
    }
  }, []);

  useEffect(() => {
    const tanganiOnline = () => setSedangOnline(true);
    const tanganiOffline = () => setSedangOnline(false);
    window.addEventListener('online', tanganiOnline);
    window.addEventListener('offline', tanganiOffline);
    return () => {
      window.removeEventListener('online', tanganiOnline);
      window.removeEventListener('offline', tanganiOffline);
    };
  }, []);

  useEffect(() => {
    if (aktif && !sudahMuatKonfigRef.current) {
      void muatKonfigAi();
    }
  }, [aktif, muatKonfigAi]);

  useEffect(() => {
    const lepasProgress = window.cleandowsApi.onProgressScan((progress) => {
      if (!sedangMengirimRef.current || progress.scope !== 'ai') {
        return;
      }
      setProgressAktif(progress);
    });
    return () => {
      lepasProgress();
    };
  }, []);

  useEffect(() => {
    akhirChatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [daftarPesan.length, sedangMengirim]);

  const pilihPreset = (preset: PresetProviderAi) => {
    setPresetAktif(preset.id);
    setProviderForm(preset.provider);
    setModelForm(preset.model);
    setBaseUrlForm(preset.baseUrl);
    setStatusKonfigPesan(null);
  };

  const tanganiSimpanKonfig = async (denganUji = false) => {
    if (sedangSimpanKonfig || sedangUjiKoneksi) {
      return;
    }

    setStatusKonfigPesan(null);
    setSedangSimpanKonfig(true);

    let simpanBerhasilPublik: KonfigAiPublik | null = null;
    try {
      const hasil = await window.cleandowsApi.aiSimpanKonfig({
        provider: providerForm,
        model: modelForm.trim(),
        baseUrl: providerForm === 'openai-compatible' ? baseUrlForm.trim() : undefined,
        ...(apiKeyForm.trim() ? { apiKey: apiKeyForm.trim() } : {}),
      });
      simpanBerhasilPublik = hasil;
      setKonfigPublik(hasil);
      setProviderForm(hasil.provider);
      setModelForm(hasil.model);
      setBaseUrlForm(hasil.baseUrl);
      setApiKeyForm('');
      setPresetAktif(deteksiIdPreset(hasil));
      sudahMuatKonfigRef.current = true;

      if (!denganUji) {
        setStatusKonfigPesan({
          jenis: 'sukses',
          teks: hasil.sudahAdaApiKey
            ? `Pengaturan AI tersimpan terenkripsi (${hasil.petunjukApiKey ?? 'aktif'}).`
            : 'Pengaturan provider tersimpan. Masukkan API key untuk mulai chat.',
        });
      }
    } catch (err) {
      setStatusKonfigPesan({
        jenis: 'error',
        teks: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan AI.',
      });
      setSedangSimpanKonfig(false);
      return;
    } finally {
      setSedangSimpanKonfig(false);
    }

    if (denganUji) {
      if (!simpanBerhasilPublik?.sudahAdaApiKey) {
        setStatusKonfigPesan({
          jenis: 'error',
          teks: 'Pengaturan provider tersimpan. Masukkan API key untuk provider ini sebelum menguji koneksi.',
        });
        return;
      }
      if (!sedangOnline) {
        setStatusKonfigPesan({
          jenis: 'error',
          teks: 'Perangkat sedang offline. Sambungkan internet untuk menguji koneksi AI.',
        });
        return;
      }

      setSedangUjiKoneksi(true);
      try {
        const hasilUji = await window.cleandowsApi.aiUjiKoneksi();
        setStatusKonfigPesan({
          jenis: hasilUji.berhasil ? 'sukses' : 'error',
          teks: hasilUji.pesan,
        });
      } catch (err) {
        setStatusKonfigPesan({
          jenis: 'error',
          teks: err instanceof Error ? err.message : 'Gagal menguji koneksi AI.',
        });
      } finally {
        setSedangUjiKoneksi(false);
      }
    }
  };

  const tanganiHapusApiKey = async () => {
    if (sedangSimpanKonfig || sedangUjiKoneksi || !konfigPublik) {
      return;
    }
    setSedangSimpanKonfig(true);
    setStatusKonfigPesan(null);
    try {
      const hasil = await window.cleandowsApi.aiSimpanKonfig({
        provider: konfigPublik.provider,
        model: konfigPublik.model,
        baseUrl:
          konfigPublik.provider === 'openai-compatible' ? konfigPublik.baseUrl : undefined,
        hapusApiKey: true,
      });
      setKonfigPublik(hasil);
      setPresetAktif(deteksiIdPreset(hasil));
      setProviderForm(hasil.provider);
      setModelForm(hasil.model);
      setBaseUrlForm(hasil.baseUrl);
      setApiKeyForm('');
      sudahMuatKonfigRef.current = true;
      setStatusKonfigPesan({
        jenis: 'sukses',
        teks: 'API key berhasil dihapus dari penyimpanan terenkripsi lokal.',
      });
    } catch (err) {
      setStatusKonfigPesan({
        jenis: 'error',
        teks: err instanceof Error ? err.message : 'Gagal menghapus API key.',
      });
    } finally {
      setSedangSimpanKonfig(false);
    }
  };

  const kirimPertanyaan = async (teksMentah: string) => {
    const pesanBersih = teksMentah.trim();
    if (!pesanBersih || sedangMengirim || sedangMengirimRef.current) {
      return;
    }

    if (pesanBersih.length > 4000) {
      setPesanAksiError('Pertanyaan terlalu panjang (maksimal 4000 karakter).');
      return;
    }

    if (!konfigPublik?.sudahAdaApiKey) {
      setPesanAksiError(
        'Konfigurasi AI belum diatur. Pilih salah satu provider dan simpan API key pada tab Konfigurasi AI terlebih dahulu.',
      );
      return;
    }

    setPesanAksiError(null);
    const idUser = buatIdUnik('usr');
    const pesanUser: PesanChatAi = {
      id: idUser,
      peran: 'user',
      teks: pesanBersih,
    };

    const riwayatUntukApi: PesanRiwayatAi[] = daftarPesan
      .filter((item) => !item.adalahError && !item.gagalKirim)
      .slice(-12)
      .map((item) => ({ peran: item.peran, teks: item.teks }));

    if (!sedangOnline) {
      setDaftarPesan((sebelumnya) => [
        ...sebelumnya,
        { ...pesanUser, gagalKirim: true },
        {
          id: buatIdUnik('ai'),
          peran: 'asisten',
          adalahError: true,
          teks: 'Perangkat sedang tidak terhubung ke internet. Fitur Pembersih Pintar membutuhkan koneksi internet, sedangkan fitur Cleaner, Detektif Storage, RAM & Startup, serta Pemindai Virus tetap dapat dipakai 100% secara offline.',
        },
      ]);
      setInputPesan('');
      return;
    }

    sedangMengirimRef.current = true;
    const idRequest = ++idRequestAktifRef.current;
    setDaftarPesan((sebelumnya) => [...sebelumnya, pesanUser]);
    setInputPesan('');
    setSedangMengirim(true);
    setSedangBatal(false);
    setProgressAktif({
      scope: 'ai',
      tahap: 'ai-model',
      labelAktif: 'Menghubungi AI Cleandows...',
    });

    try {
      const hasil: HasilPesanAi = await window.cleandowsApi.aiKirimPesan({
        pesan: pesanBersih,
        riwayat: riwayatUntukApi,
      });

      const idBalasan = buatIdUnik('ai');
      if (hasil.rekomendasiCleaner && hasil.rekomendasiCleaner.length > 0) {
        const centangAwal = new Set<KategoriSampahId>();
        for (const item of hasil.rekomendasiCleaner) {
          if (item.tercentangAwal && item.bisaDipilih) {
            centangAwal.add(item.kategoriId);
          }
        }
        setCentangPerPesan((sebelumnya) => ({
          ...sebelumnya,
          [idBalasan]: centangAwal,
        }));
      }

      setDaftarPesan((sebelumnya) => {
        const daftarTerbaru = hasil.berhasil
          ? sebelumnya
          : sebelumnya.map((item) => (item.id === idUser ? { ...item, gagalKirim: true } : item));
        return [
          ...daftarTerbaru,
          {
            id: idBalasan,
            peran: 'asisten',
            teks: hasil.teksJawaban,
            adalahError: !hasil.berhasil,
            rekomendasiCleaner: hasil.rekomendasiCleaner,
            rekomendasiRecycleBin: hasil.rekomendasiRecycleBin,
            saranStrukturFolder: hasil.saranStrukturFolder,
            dipakaiFallback: hasil.dipakaiFallback,
            toolDipanggil: hasil.toolDipanggil,
            hasilScanVirus: hasil.hasilScanVirus,
            scanVirusBerjalan: hasil.scanVirusBerjalan,
          },
        ];
      });
    } catch (err) {
      setDaftarPesan((sebelumnya) => [
        ...sebelumnya.map((item) => (item.id === idUser ? { ...item, gagalKirim: true } : item)),
        {
          id: buatIdUnik('ai'),
          peran: 'asisten',
          adalahError: true,
          teks:
            err instanceof Error
              ? err.message
              : 'Terjadi kesalahan saat berkomunikasi dengan asisten AI.',
        },
      ]);
    } finally {
      if (idRequest === idRequestAktifRef.current) {
        sedangMengirimRef.current = false;
        setSedangMengirim(false);
        setSedangBatal(false);
        setProgressAktif(null);
      }
    }
  };

  const tanganiBatalkanAi = async () => {
    if (!sedangMengirim || sedangBatal) {
      return;
    }
    setSedangBatal(true);
    try {
      await window.cleandowsApi.batalkanOperasi('ai');
    } catch {
      setSedangBatal(false);
    }
  };

  const toggleCentangCleanerPesan = (
    pesanId: string,
    kategoriId: KategoriSampahId,
  ) => {
    setCentangPerPesan((sebelumnya) => {
      const setLama = sebelumnya[pesanId] ?? new Set<KategoriSampahId>();
      const setBaru = new Set(setLama);
      if (setBaru.has(kategoriId)) {
        setBaru.delete(kategoriId);
      } else {
        setBaru.add(kategoriId);
      }
      return {
        ...sebelumnya,
        [pesanId]: setBaru,
      };
    });
  };

  const tanganiKonfirmasiBersihkanCleaner = async () => {
    if (!targetKonfirmasiCleaner || sedangBersihkan) {
      return;
    }
    const target = targetKonfirmasiCleaner;
    setSedangBersihkan(true);
    setPesanAksiError(null);

    try {
      const hasil = await window.cleandowsApi.bersihkanSampah(
        target.itemTerpilih.map((item) => item.kategoriId),
      );
      setDaftarPesan((sebelumnya) =>
        sebelumnya.map((pesan) =>
          pesan.id === target.pesanId ? { ...pesan, hasilBersih: hasil } : pesan,
        ),
      );
      setTargetKonfirmasiCleaner(null);
      onSelesaiAksi();
    } catch (err) {
      setPesanAksiError(
        err instanceof Error ? err.message : 'Gagal menjalankan pembersihan kategori terpilih.',
      );
      setTargetKonfirmasiCleaner(null);
    } finally {
      setSedangBersihkan(false);
    }
  };

  const tanganiBukaExplorer = async (targetPath: string) => {
    setPesanAksiError(null);
    try {
      await window.cleandowsApi.bukaDiExplorer(targetPath);
    } catch (err) {
      setPesanAksiError(
        err instanceof Error ? err.message : 'Gagal membuka lokasi di File Explorer.',
      );
    }
  };

  const tanganiKonfirmasiPindahRecycle = async () => {
    if (!targetKonfirmasiRecycle || sedangPindahRecycle) {
      return;
    }
    const target = targetKonfirmasiRecycle;
    setSedangPindahRecycle(true);
    setPesanAksiError(null);

    try {
      const hasil = await window.cleandowsApi.pindahKeRecycleBin(target.item.path);
      if (!hasil.berhasil) {
        setPesanAksiError(
          hasil.alasan ?? 'File tidak dapat dipindahkan ke Recycle Bin.',
        );
        setTargetKonfirmasiRecycle(null);
        return;
      }

      setDaftarPesan((sebelumnya) =>
        sebelumnya.map((pesan) => {
          if (pesan.id !== target.pesanId) {
            return pesan;
          }
          const lama = pesan.pathDipindahSet ?? [];
          return {
            ...pesan,
            pathDipindahSet: [...lama, target.item.path],
          };
        }),
      );
      setTargetKonfirmasiRecycle(null);
      onSelesaiAksi();
    } catch (err) {
      setPesanAksiError(
        err instanceof Error ? err.message : 'Gagal memindahkan file ke Recycle Bin.',
      );
      setTargetKonfirmasiRecycle(null);
    } finally {
      setSedangPindahRecycle(false);
    }
  };

  const daftarItemModalCleaner = useMemo(() => {
    if (!targetKonfirmasiCleaner) {
      return undefined;
    }
    return targetKonfirmasiCleaner.itemTerpilih.map(
      (item) => `${item.nama} (${formatByte(item.totalByte)})`,
    );
  }, [targetKonfirmasiCleaner]);

  const sudahTerkonfigurasi = Boolean(konfigPublik?.sudahAdaApiKey);

  const keyTersimpanCocokPreset = Boolean(
    konfigPublik?.sudahAdaApiKey &&
      konfigPublik.provider === providerForm &&
      (providerForm === 'gemini' ||
        ambilOriginAman(konfigPublik.baseUrl) === ambilOriginAman(baseUrlForm)),
  );

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 space-y-3 border-b border-garis bg-permukaan/75 px-6 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-judul text-xl font-bold text-utama">Pembersih Pintar</h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  sedangOnline
                    ? 'border-aksen-emerald/35 bg-aksen-emerald/15 text-aksen-emerald'
                    : 'border-aksen-amber/35 bg-aksen-amber/15 text-aksen-amber'
                }`}
              >
                {sedangOnline ? (
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                )}
                {sedangOnline ? 'Online' : 'Offline'}
              </span>

              {sudahTerkonfigurasi && konfigPublik ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-aksen-biru/50 bg-aksen-biru/20 px-2.5 py-0.5 text-[11px] font-medium text-aksen-biru">
                  <Sparkles className="h-3 w-3 text-aksen-biru" aria-hidden="true" />
                  {konfigPublik.provider === 'gemini' ? 'Gemini' : 'OpenAI-Compatible'}:{' '}
                  {konfigPublik.model}
                </span>
              ) : (
                !sedangMuatKonfig && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-aksen-amber/35 bg-aksen-amber/15 px-2.5 py-0.5 text-[11px] font-semibold text-aksen-amber">
                    <KeyRound className="h-3 w-3" aria-hidden="true" />
                    Belum Dikonfigurasi
                  </span>
                )
              )}
            </div>
            <p className="font-judul mt-1 text-sm text-sekunder">
              Asisten AI khusus Cleandows untuk memilih rekomendasi sampah aman dan merancang struktur folder yang rapi.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Navigasi Pembersih Pintar"
            className="inline-flex rounded-xl border border-garis bg-permukaan p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'chat'}
              onClick={() => setSubTab('chat')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru ${
                subTab === 'chat'
                  ? 'bg-aksen-biru text-white shadow-xs'
                  : 'text-sekunder hover:text-utama'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              Chat AI
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'konfigurasi'}
              onClick={() => setSubTab('konfigurasi')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru ${
                subTab === 'konfigurasi'
                  ? 'bg-aksen-biru text-white shadow-xs'
                  : 'text-sekunder hover:text-utama'
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
              Konfigurasi AI
              {!sedangMuatKonfig && !sudahTerkonfigurasi && (
                <span className="h-2 w-2 rounded-full bg-aksen-amber" aria-hidden="true" />
              )}
            </button>
          </div>

          {subTab === 'chat' && (
            <button
              type="button"
              onClick={() => {
                setDaftarPesan([]);
                setCentangPerPesan({});
                setPesanAksiError(null);
              }}
              disabled={sedangMengirim || daftarPesan.length === 0}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-aksen-merah/50 bg-aksen-merah/20 px-3 py-2 text-xs font-semibold text-aksen-merah transition hover:bg-aksen-merah-30 hover:text-aksen-merah/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Chat
            </button>
          )}
        </div>

        {!sedangOnline && (
          <div className="flex items-start gap-2.5 rounded-xl border border-aksen-amber/35 bg-aksen-amber/10 px-4 py-2.5 text-xs text-aksen-amber">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Anda sedang offline. Fitur AI membutuhkan koneksi internet, sementara tab Cleaner, Detektif Storage, dan RAM & Startup tetap berjalan normal 100% offline.
            </span>
          </div>
        )}
      </div>

      {subTab === 'konfigurasi' ? (
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex items-start gap-3 rounded-2xl border border-aksen-biru/60 bg-aksen-biru/15 p-4 text-xs text-sekunder">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-aksen-biru" aria-hidden="true" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-semibold text-[13px] text-aksen-biru">Keamanan & Privasi Konfigurasi AI</p>
                <p>
                  API key Anda dienkripsi secara lokal menggunakan Windows DPAPI dan tidak pernah dikirim ke pihak lain selain endpoint provider yang Anda pilih. AI hanya menerima metadata ukuran serta struktur folder secara baca-saja; dokumen pribadi tidak pernah dibaca, dan penghapusan tetap menunggu konfirmasi Anda.
                </p>
              </div>
            </div>
            <div className="rounded-2xl border border-garis bg-permukaan p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-aksen-biru" aria-hidden="true" />
                  <h2 className="font-judul text-sm font-bold text-utama">
                    Pengaturan Provider & API Key (BYOK)
                  </h2>
                </div>
                {sudahTerkonfigurasi ? (
                  <span className="rounded-full bg-aksen-emerald/15 px-2.5 py-0.5 text-[11px] font-medium text-aksen-emerald">
                    Provider aktif ({konfigPublik?.petunjukApiKey ?? 'aktif'})
                  </span>
                ) : (
                  !sedangMuatKonfig && (
                    <span className="rounded-full bg-aksen-amber/15 px-2.5 py-0.5 text-[11px] font-medium text-aksen-amber">
                      Belum dikonfigurasi
                    </span>
                  )
                )}
              </div>

              <p className="mt-1.5 text-xs leading-relaxed text-sekunder">
                Pilih salah satu provider AI (Google Gemini, OpenAI, Groq, OpenRouter, atau Custom HTTPS) dan simpan API key Anda. Setelah minimal satu provider dikonfigurasi, fitur Chat AI langsung dapat digunakan.
              </p>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {DAFTAR_PRESET_AI.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={sedangSimpanKonfig || sedangUjiKoneksi}
                    onClick={() => pilihPreset(preset)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-50 ${
                      presetAktif === preset.id
                        ? 'border-aksen-biru bg-aksen-biru text-white'
                        : 'border-garis bg-latar/70 text-sekunder hover:text-utama'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-sekunder">
                    Nama Model
                  </label>
                  <input
                    type="text"
                    value={modelForm}
                    disabled={sedangSimpanKonfig || sedangUjiKoneksi}
                    onChange={(e) => setModelForm(e.target.value)}
                    placeholder="mis. gemini-3.1-flash-lite"
                    className="w-full rounded-xl border border-garis bg-latar px-3 py-2 text-xs text-utama outline-none transition focus:border-aksen-biru focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-60"
                  />
                </div>

                {providerForm === 'openai-compatible' && (
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-sekunder">
                      Base URL API (HTTPS)
                    </label>
                    <input
                      type="url"
                      value={baseUrlForm}
                      disabled={sedangSimpanKonfig || sedangUjiKoneksi}
                      onChange={(e) => setBaseUrlForm(e.target.value)}
                      placeholder="https://api.openai.com/v1"
                      className="w-full rounded-xl border border-garis bg-latar px-3 py-2 text-xs text-utama outline-none transition focus:border-aksen-biru focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-60"
                    />
                  </div>
                )}

                <div className={providerForm === 'gemini' ? 'md:col-span-2' : ''}>
                  <label className="mb-1 block text-[11px] font-semibold text-sekunder">
                    API Key Pribadi
                  </label>
                  <input
                    type="password"
                    value={apiKeyForm}
                    disabled={sedangSimpanKonfig || sedangUjiKoneksi}
                    onChange={(e) => setApiKeyForm(e.target.value)}
                    placeholder={
                      keyTersimpanCocokPreset
                        ? `Key tersimpan (${konfigPublik?.petunjukApiKey ?? '****'}) - isi hanya jika ingin mengganti`
                        : 'Masukkan API key dari provider pilihan Anda...'
                    }
                    className="w-full rounded-xl border border-garis bg-latar px-3 py-2 text-xs text-utama outline-none transition focus:border-aksen-biru focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                {sudahTerkonfigurasi && (
                  <button
                    type="button"
                    onClick={() => void tanganiHapusApiKey()}
                    disabled={sedangSimpanKonfig || sedangUjiKoneksi}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-aksen-merah/40 bg-aksen-merah/10 px-3 py-1.5 text-xs font-semibold text-aksen-merah transition hover:bg-aksen-merah/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-merah disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Hapus Key
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void tanganiSimpanKonfig(true)}
                  disabled={sedangSimpanKonfig || sedangUjiKoneksi}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-aksen-emerald/50 bg-aksen-emerald/20 px-3 py-1.5 text-xs font-semibold text-aksen-emerald transition hover:bg-aksen-emerald/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-emerald disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sedangUjiKoneksi ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <PlugZap className="h-3.5 w-3.5 text-aksen-emerald" aria-hidden="true" />
                  )}
                  {sedangUjiKoneksi ? 'Menguji...' : 'Simpan & Uji Koneksi'}
                </button>

                <button
                  type="button"
                  onClick={() => void tanganiSimpanKonfig(false)}
                  disabled={sedangSimpanKonfig || sedangUjiKoneksi}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-aksen-biru px-4 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sedangSimpanKonfig ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>

              {statusKonfigPesan && (
                <div
                  className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    statusKonfigPesan.jenis === 'sukses'
                      ? 'border-aksen-emerald/35 bg-aksen-emerald/10 text-aksen-emerald'
                      : 'border-aksen-merah/35 bg-aksen-merah/10 text-aksen-merah'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {statusKonfigPesan.jenis === 'sukses' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{statusKonfigPesan.teks}</span>
                  </div>

                  {statusKonfigPesan.jenis === 'sukses' && sudahTerkonfigurasi && (
                    <button
                      type="button"
                      onClick={() => setSubTab('chat')}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-aksen-emerald/40 bg-permukaan/75 px-2.5 py-1 text-[11px] font-semibold text-aksen-emerald transition hover:bg-permukaan focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-emerald"
                    >
                      Buka Chat AI
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {/* {!isAdmin && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-aksen-amber/30 bg-aksen-amber/10 px-4 py-2 text-xs text-aksen-amber">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Mode Normal aktif: pembersihan kategori Area Sistem terkunci hingga Mode Admin diaktifkan.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onMintaModeAdmin}
                  className="shrink-0 cursor-pointer rounded-lg border border-aksen-amber/50 bg-aksen-amber/20 px-2.5 py-1 text-[11px] font-semibold text-aksen-amber transition hover:bg-aksen-amber/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-amber"
                >
                  Aktifkan Mode Admin
                </button>
              </div>
            )} */}

            {daftarPesan.length === 0 ? (
              sedangMuatKonfig ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-garis bg-permukaan/50 px-6 py-12 text-center">
                  <Loader2 className="h-6 w-6 animate-spin text-aksen-biru" aria-hidden="true" />
                  <p className="mt-3 text-xs font-medium text-sekunder">
                    Memuat status konfigurasi AI...
                  </p>
                </div>
              ) : !sudahTerkonfigurasi ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-aksen-amber/35 bg-aksen-amber/5 px-6 py-10 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-aksen-amber/15 text-aksen-amber">
                    <KeyRound className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h2 className="font-judul mt-3 text-base font-bold text-utama">
                    Konfigurasi AI Diperlukan
                  </h2>
                  <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-sekunder">
                    Belum ada provider AI yang dikonfigurasi (Google Gemini, OpenAI, Groq, OpenRouter, atau Custom HTTPS). Konfigurasi minimal satu provider beserta API key terlebih dahulu agar Anda dapat menggunakan Chat Pembersih Pintar.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubTab('konfigurasi')}
                    className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-aksen-biru px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
                  >
                    <Settings2 className="h-4 w-4" aria-hidden="true" />
                    Buka Konfigurasi AI
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-garis bg-permukaan/50 px-6 py-10 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-aksen-biru/15 text-aksen-biru">
                    <Bot className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h2 className="font-judul mt-3 text-base font-bold text-utama">
                    Asisten Pembersih Pintar Cleandows
                  </h2>
                  <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-sekunder">
                    Tanyakan seputar pembersihan sampah Windows, analisis kapasitas drive, saran merapikan struktur folder, RAM & Startup, atau minta scan virus. Penghapusan sampah tetap menunggu konfirmasi Anda. Defender dapat mengarantina virus secara otomatis.
                  </p>

                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    {PERTANYAAN_CEPAT.map((pertanyaan) => (
                      <button
                        key={pertanyaan}
                        type="button"
                        onClick={() => void kirimPertanyaan(pertanyaan)}
                        disabled={sedangMengirim}
                        className="cursor-pointer rounded-xl border border-garis bg-permukaan px-3 py-1.5 text-xs font-medium text-utama transition hover:border-aksen-biru/50 hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {pertanyaan}
                      </button>
                    ))}
                  </div>
                </div>
              )
            ) : (
              <div className="space-y-4">
            {daftarPesan.map((pesan) => {
              if (pesan.peran === 'user') {
                return (
                  <div key={pesan.id} className="flex justify-end">
                    <div className="max-w-2xl rounded-2xl rounded-br-sm bg-aksen-biru px-4 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words text-white shadow-xs">
                      {pesan.teks}
                    </div>
                  </div>
                );
              }

              const setTercentang = centangPerPesan[pesan.id] ?? new Set<KategoriSampahId>();
              const daftarCleaner = pesan.rekomendasiCleaner ?? [];
              const itemTerpilihCleaner = daftarCleaner.filter(
                (item) => item.bisaDipilih && setTercentang.has(item.kategoriId),
              );
              const totalByteTerpilih = itemTerpilihCleaner.reduce(
                (akum, item) => akum + item.totalByte,
                0,
              );
              const pathDipindahSet = new Set(pesan.pathDipindahSet ?? []);

              return (
                <div key={pesan.id} className="flex items-start gap-3">
                  <div
                    aria-hidden="true"
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      pesan.adalahError
                        ? 'bg-aksen-merah/15 text-aksen-merah'
                        : 'bg-aksen-biru/15 text-aksen-biru'
                    }`}
                  >
                    {pesan.adalahError ? (
                      <AlertCircle className="h-4 w-4" />
                    ) : (
                      <Bot className="h-4 w-4" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-3">
                    <div
                      className={`rounded-2xl rounded-tl-sm border p-4 text-xs leading-relaxed ${
                        pesan.adalahError
                          ? 'border-aksen-merah/35 bg-aksen-merah/10 text-aksen-merah'
                          : 'border-garis bg-permukaan text-utama'
                      }`}
                    >
                      <KontenMarkdownAi konten={pesan.teks} adalahError={pesan.adalahError} />

                      {(pesan.dipakaiFallback || (pesan.toolDipanggil && pesan.toolDipanggil.length > 0)) && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-garis/70 pt-2">
                          {pesan.dipakaiFallback && (
                            <span className="rounded-md bg-aksen-amber/15 px-2 py-0.5 text-[10px] font-medium text-aksen-amber">
                              Mode Kontekstual Fallback
                            </span>
                          )}
                          {pesan.toolDipanggil?.map((nama) => (
                            <span
                              key={nama}
                              className="rounded-md bg-latar/70 px-2 py-0.5 text-[10px] font-medium text-sekunder"
                            >
                              {LABEL_TOOL_RAMAH[nama] ?? nama}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {pesan.hasilScanVirus && (
                      <KartuHasilScanVirus hasil={pesan.hasilScanVirus}>
                        <button
                          type="button"
                          onClick={onBukaPemindaiVirus}
                          className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-garis bg-permukaan px-3 py-1.5 text-xs font-medium text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
                        >
                          Buka Pemindai Virus
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </KartuHasilScanVirus>
                    )}

                    {pesan.scanVirusBerjalan && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-aksen-biru/35 bg-aksen-biru/10 p-4">
                        <p className="text-xs leading-relaxed text-utama">
                          Scan penuh dimulai di latar belakang. Pantau atau batalkan di menu Pemindai
                          Virus.
                        </p>
                        <button
                          type="button"
                          onClick={onBukaPemindaiVirus}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-garis bg-permukaan px-3 py-1.5 text-xs font-medium text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
                        >
                          Lihat Scan
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    {daftarCleaner.length > 0 && (
                      <div className="rounded-2xl border border-garis bg-permukaan p-4 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-garis pb-3">
                          <div>
                            <h3 className="font-judul text-sm font-bold text-utama">
                              Rekomendasi Pembersihan Cleaner
                            </h3>
                            <p className="text-[11px] text-sekunder">
                              AI hanya memilihkan daftar di bawah. Tinjau kembali lalu konfirmasi pembersihan.
                            </p>
                          </div>

                          {!pesan.hasilBersih && (
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-utama tabular-nums">
                                {itemTerpilihCleaner.length} dipilih ({formatByte(totalByteTerpilih)})
                              </span>
                              <button
                                type="button"
                                disabled={
                                  sedangBersihkan || itemTerpilihCleaner.length === 0
                                }
                                onClick={() =>
                                  setTargetKonfirmasiCleaner({
                                    pesanId: pesan.id,
                                    itemTerpilih: itemTerpilihCleaner,
                                  })
                                }
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-aksen-emerald px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-emerald disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                                Bersihkan Terpilih
                              </button>
                            </div>
                          )}
                        </div>

                        {pesan.hasilBersih &&
                          (() => {
                            const daftarErrorKategori = (
                              pesan.hasilBersih.hasilPerKategori as HasilBersihKategori[]
                            ).filter((k) => Boolean(k.error));
                            const adaKendala =
                              Boolean(pesan.hasilBersih.dibatalkan) ||
                              daftarErrorKategori.length > 0;
                            return (
                              <div
                                className={`mt-3 space-y-1.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                                  adaKendala
                                    ? 'border-aksen-amber/35 bg-aksen-amber/10 text-aksen-amber'
                                    : 'border-aksen-emerald/35 bg-aksen-emerald/10 text-aksen-emerald'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                                  <div className="flex items-center gap-2">
                                    {adaKendala ? (
                                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    ) : (
                                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    )}
                                    <span>
                                      {pesan.hasilBersih.dibatalkan
                                        ? 'Pembersihan dibatalkan sebagian:'
                                        : adaKendala
                                          ? 'Pembersihan selesai dengan beberapa kendala:'
                                          : 'Pembersihan selesai:'}{' '}
                                      {formatByte(pesan.hasilBersih.totalDibebaskanByte)} dibebaskan (
                                      {pesan.hasilBersih.totalFileDihapus} file dihapus,{' '}
                                      {pesan.hasilBersih.totalFileDilewati} dilewati).
                                    </span>
                                  </div>
                                  <span className="text-[11px] font-medium">
                                    {(pesan.hasilBersih.hasilPerKategori as HasilBersihKategori[]).length}{' '}
                                    kategori diproses
                                  </span>
                                </div>

                                {daftarErrorKategori.length > 0 && (
                                  <ul className="list-disc space-y-0.5 pl-6 text-[11px]">
                                    {daftarErrorKategori.map((kat) => (
                                      <li key={kat.id}>
                                        {kat.nama}: {kat.error}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            );
                          })()}

                        <div className="mt-3 space-y-2">
                          {daftarCleaner.map((item) => {
                            const tercentang = item.bisaDipilih && setTercentang.has(item.kategoriId);
                            const nonaktif = !item.bisaDipilih || Boolean(pesan.hasilBersih) || sedangBersihkan;

                            return (
                              <div
                                key={item.kategoriId}
                                className={`rounded-xl border p-3 transition ${
                                  item.terkunci
                                    ? 'border-garis bg-latar/40 opacity-85'
                                    : tercentang
                                      ? 'border-aksen-biru/45 bg-aksen-biru/5'
                                      : 'border-garis bg-latar/50'
                                }`}
                              >
                                <div className="flex flex-wrap items-start gap-3">
                                  <input
                                    type="checkbox"
                                    checked={tercentang}
                                    disabled={nonaktif}
                                    onChange={() =>
                                      toggleCentangCleanerPesan(pesan.id, item.kategoriId)
                                    }
                                    aria-label={`Pilih ${item.nama}`}
                                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-garis accent-aksen-biru disabled:cursor-not-allowed"
                                  />

                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-judul text-xs font-bold text-utama">
                                        {item.nama}
                                      </span>

                                      {item.terkunci ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-aksen-amber/15 px-2 py-0.5 text-[10px] font-medium text-aksen-amber">
                                          <Lock className="h-3 w-3" aria-hidden="true" />
                                          Perlu Mode Admin
                                        </span>
                                      ) : item.status === 'rekomendasi' ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-aksen-emerald/15 px-2 py-0.5 text-[10px] font-medium text-aksen-emerald">
                                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                          Direkomendasikan Hapus
                                        </span>
                                      ) : item.status === 'opsional' ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-aksen-biru/15 px-2 py-0.5 text-[10px] font-medium text-aksen-biru">
                                          <Wrench className="h-3 w-3" aria-hidden="true" />
                                          Opsional
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-aksen-amber/15 px-2 py-0.5 text-[10px] font-medium text-aksen-amber">
                                          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                                          Jangan Dihapus
                                        </span>
                                      )}

                                      {item.terkunci && (
                                        <button
                                          type="button"
                                          onClick={onMintaModeAdmin}
                                          className="cursor-pointer rounded-md border border-aksen-amber/40 bg-aksen-amber/10 px-2 py-0.5 text-[10px] font-semibold text-aksen-amber transition hover:bg-aksen-amber/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-amber"
                                        >
                                          Aktifkan Mode Admin
                                        </button>
                                      )}
                                    </div>

                                    <p className="mt-1 text-[11px] leading-relaxed text-sekunder">
                                      {item.alasan}
                                    </p>

                                    {item.konsekuensi && (
                                      <p className="mt-1 flex items-center gap-1 text-[11px] text-aksen-amber">
                                        <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
                                        <span>{item.konsekuensi}</span>
                                      </p>
                                    )}
                                  </div>

                                  <div className="shrink-0 text-right tabular-nums">
                                    <p className="font-judul text-xs font-bold text-utama">
                                      {formatByte(item.totalByte)}
                                    </p>
                                    <p className="text-[10px] text-sekunder">
                                      {item.jumlahFile.toLocaleString('id-ID')} file
                                    </p>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {pesan.rekomendasiRecycleBin && pesan.rekomendasiRecycleBin.length > 0 && (
                      <div className="rounded-2xl border border-garis bg-permukaan p-4 shadow-xs">
                        <div className="border-b border-garis pb-3">
                          <h3 className="font-judul text-sm font-bold text-utama">
                            Rekomendasi File ke Recycle Bin
                          </h3>
                          <p className="text-[11px] text-sekunder">
                            File hanya dipindahkan ke Recycle Bin (tidak dihapus permanen) setelah Anda konfirmasi.
                          </p>
                        </div>

                        <div className="mt-3 space-y-2.5">
                          {pesan.rekomendasiRecycleBin.map((item) => {
                            const sudahDipindah = pathDipindahSet.has(item.path);
                            return (
                              <div
                                key={item.path}
                                className="rounded-xl border border-garis bg-latar/50 p-3"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="truncate text-xs font-bold text-utama">
                                        {item.nama}
                                      </span>
                                      <span
                                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                          item.status === 'rekomendasi' && item.bolehPindahRecycleBin
                                            ? 'bg-aksen-emerald/15 text-aksen-emerald'
                                            : 'bg-aksen-amber/15 text-aksen-amber'
                                        }`}
                                      >
                                        {item.status === 'rekomendasi' && item.bolehPindahRecycleBin
                                          ? 'Direkomendasikan Hapus'
                                          : 'Jangan Dihapus'}
                                      </span>
                                      {sudahDipindah && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-aksen-emerald/15 px-2 py-0.5 text-[10px] font-semibold text-aksen-emerald">
                                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                          Sudah di Recycle Bin
                                        </span>
                                      )}
                                    </div>
                                    <p className="mt-0.5 truncate font-mono text-[10px] text-sekunder">
                                      {item.path}
                                    </p>
                                    <p className="mt-1 text-[11px] leading-relaxed text-sekunder">
                                      {item.alasan}
                                    </p>
                                  </div>

                                  <span className="shrink-0 text-xs font-bold text-utama tabular-nums">
                                    {formatByte(item.ukuranByte)}
                                  </span>
                                </div>

                                <div className="mt-2.5 flex flex-wrap justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void tanganiBukaExplorer(item.path)}
                                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-garis bg-permukaan px-2.5 py-1 text-[11px] font-medium text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
                                  >
                                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                                    Buka di Explorer
                                  </button>

                                  {item.status === 'rekomendasi' &&
                                    item.bolehPindahRecycleBin &&
                                    !sudahDipindah && (
                                      <button
                                      type="button"
                                      onClick={() =>
                                        setTargetKonfirmasiRecycle({
                                          pesanId: pesan.id,
                                          item,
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
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {pesan.saranStrukturFolder && (
                      <div className="rounded-2xl border border-garis bg-permukaan p-4 shadow-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-garis pb-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <FolderTree className="h-4 w-4 text-aksen-biru" aria-hidden="true" />
                              <h3 className="font-judul text-sm font-bold text-utama">
                                Saran Struktur Folder Rapi (Baca-Saja)
                              </h3>
                            </div>
                            <p className="mt-0.5 truncate font-mono text-[11px] text-sekunder">
                              Lokasi: {pesan.saranStrukturFolder.pathSumber}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              void tanganiBukaExplorer(pesan.saranStrukturFolder!.pathSumber)
                            }
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-garis bg-permukaan-2/70 px-2.5 py-1.5 text-[11px] font-medium text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
                          >
                            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                            Buka di Explorer
                          </button>
                        </div>

                        <p className="mt-3 text-xs leading-relaxed text-utama">
                          {pesan.saranStrukturFolder.ringkasanMasalah}
                        </p>

                        <div className="mt-3 space-y-2">
                          {pesan.saranStrukturFolder.strukturUsulan.map((folder, idx) => (
                            <div
                              key={`${folder.namaFolder}-${idx}`}
                              className="rounded-xl border border-garis bg-latar/50 p-3"
                            >
                              <p className="font-mono text-xs font-bold text-aksen-biru">
                                {folder.namaFolder}
                              </p>
                              <p className="mt-0.5 text-[11px] text-sekunder">{folder.tujuan}</p>
                              {folder.contohIsi.length > 0 && (
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                  {folder.contohIsi.map((isi, idxIsi) => (
                                    <span
                                      key={`${isi}-${idxIsi}`}
                                      className="rounded-md bg-permukaan px-2 py-0.5 text-[10px] font-medium text-utama"
                                    >
                                      {isi}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>

                        <div className="mt-3 flex items-center gap-2 rounded-xl border border-aksen-biru/30 bg-aksen-biru/10 px-3 py-2 text-[11px] text-aksen-biru">
                          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{pesan.saranStrukturFolder.catatanKeamanan}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

            <div ref={akhirChatRef} />
          </div>

          <div className="shrink-0 space-y-2.5 border-t border-garis bg-permukaan/85 px-6 py-3.5">
            {pesanAksiError && (
              <div className="flex items-center justify-between gap-2.5 rounded-xl border border-aksen-merah/35 bg-aksen-merah/10 px-3.5 py-2 text-xs text-aksen-merah">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{pesanAksiError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPesanAksiError(null)}
                  aria-label="Tutup pesan error"
                  className="cursor-pointer rounded-md p-1 transition hover:bg-aksen-merah/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-merah"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {sedangMengirim && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-aksen-biru/30 bg-aksen-biru/10 px-3.5 py-2 text-xs text-utama">
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-aksen-biru" aria-hidden="true" />
                  <span>{progressAktif?.labelAktif ?? 'AI sedang menganalisis...'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void tanganiBatalkanAi()}
                  disabled={sedangBatal}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-aksen-merah/40 bg-aksen-merah/10 px-2.5 py-1 text-[11px] font-semibold text-aksen-merah transition hover:bg-aksen-merah/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-merah disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  {sedangBatal ? 'Membatalkan...' : 'Batalkan'}
                </button>
              </div>
            )}

            {sudahTerkonfigurasi && daftarPesan.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                {PERTANYAAN_CEPAT.slice(0, 4).map((pertanyaan) => (
                  <button
                    key={pertanyaan}
                    type="button"
                    onClick={() => void kirimPertanyaan(pertanyaan)}
                    disabled={sedangMengirim}
                    className="shrink-0 cursor-pointer rounded-lg border border-garis bg-latar/60 px-2.5 py-1 text-[11px] font-medium text-sekunder transition hover:border-aksen-biru/50 hover:text-utama focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {pertanyaan}
                  </button>
                ))}
              </div>
            )}

            {!sedangMuatKonfig && !sudahTerkonfigurasi && daftarPesan.length > 0 && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-aksen-amber/35 bg-aksen-amber/10 px-3.5 py-2 text-xs text-aksen-amber">
                <span>Konfigurasi salah satu provider AI terlebih dahulu agar chat dapat digunakan.</span>
                <button
                  type="button"
                  onClick={() => setSubTab('konfigurasi')}
                  className="shrink-0 cursor-pointer rounded-lg border border-aksen-amber/40 bg-permukaan/75 px-2.5 py-1 text-[11px] font-semibold text-aksen-amber transition hover:bg-permukaan focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-amber"
                >
                  Buka Konfigurasi AI
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void kirimPertanyaan(inputPesan);
              }}
              className="flex items-center gap-2.5"
            >
              <input
                type="text"
                maxLength={4000}
                value={inputPesan}
                onChange={(e) => setInputPesan(e.target.value)}
                disabled={sedangMengirim || sedangMuatKonfig || !sudahTerkonfigurasi}
                placeholder={
                  !sedangMuatKonfig && !sudahTerkonfigurasi
                    ? 'Konfigurasi provider & API key pada tab Konfigurasi AI terlebih dahulu...'
                    : 'Tanyakan rekomendasi sampah, struktur folder rapi, drive penuh, atau RAM & Startup...'
                }
                aria-label="Tulis pertanyaan untuk Pembersih Pintar AI"
                className="flex-1 rounded-xl border border-garis bg-latar px-3.5 py-2.5 text-xs text-utama outline-none transition focus:border-aksen-biru focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={
                  sedangMengirim ||
                  sedangMuatKonfig ||
                  !sudahTerkonfigurasi ||
                  !inputPesan.trim()
                }
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-aksen-biru px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-55"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {sedangMengirim ? 'Memproses...' : 'Kirim'}
              </button>
            </form>
          </div>
        </>
      )}

      <ModalKonfirmasi
        terbuka={Boolean(targetKonfirmasiCleaner)}
        judul="Konfirmasi Pembersihan Rekomendasi AI"
        deskripsi="Pembersihan hanya dijalankan pada kategori yang Anda setujui. File pribadi dan folder sensitif tetap terlindungi penuh."
        daftarItem={daftarItemModalCleaner}
        labelKonfirmasi="Bersihkan Sekarang"
        bahaya={true}
        sedangMemproses={sedangBersihkan}
        onKonfirmasi={() => void tanganiKonfirmasiBersihkanCleaner()}
        onBatal={() => {
          if (!sedangBersihkan) {
            setTargetKonfirmasiCleaner(null);
          }
        }}
      />

      <ModalKonfirmasi
        terbuka={Boolean(targetKonfirmasiRecycle)}
        judul="Pindah ke Recycle Bin"
        deskripsi="File ini akan dipindahkan ke Recycle Bin Windows dan tidak dihapus permanen. Anda masih dapat memulihkannya jika dibutuhkan."
        daftarItem={
          targetKonfirmasiRecycle
            ? [
                `${targetKonfirmasiRecycle.item.nama} (${formatByte(
                  targetKonfirmasiRecycle.item.ukuranByte,
                )}): ${targetKonfirmasiRecycle.item.path}`,
              ]
            : undefined
        }
        labelKonfirmasi="Pindah ke Recycle Bin"
        bahaya={false}
        sedangMemproses={sedangPindahRecycle}
        onKonfirmasi={() => void tanganiKonfirmasiPindahRecycle()}
        onBatal={() => {
          if (!sedangPindahRecycle) {
            setTargetKonfirmasiRecycle(null);
          }
        }}
      />
    </div>
  );
}
