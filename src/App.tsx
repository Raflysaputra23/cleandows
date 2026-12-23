import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  FolderSearch,
  HardDrive,
  Info,
  Moon,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { formatByte, hitungPersentase } from '@shared/formatUkuran';
import type { StatusAwalAplikasi } from '@shared/types';
import logoCleandows from '@/assets/logo.png';
import { HalamanCleaner } from '@/pages/HalamanCleaner';
import { HalamanDetektifStorage } from '@/pages/HalamanDetektifStorage';
import { HalamanPembersihPintar } from '@/pages/HalamanPembersihPintar';
import { HalamanPemindaiVirus } from '@/pages/HalamanPemindaiVirus';
import { HalamanRamStartup } from '@/pages/HalamanRamStartup';

type TabAplikasi = 'cleaner' | 'detektif' | 'ram-startup' | 'virus' | 'ai';
type TemaAplikasi = 'gelap' | 'terang';

const PESAN_SCAN_VIRUS_BERJALAN =
  'Scan virus masih berjalan. Batalkan atau tunggu selesai sebelum mengaktifkan Mode Admin.';
const KUNCI_TEMA_STORAGE = 'cleandows:tema';

function bacaTemaAwal(): TemaAplikasi {
  try {
    const tersimpan = window.localStorage.getItem(KUNCI_TEMA_STORAGE);
    return tersimpan === 'terang' ? 'terang' : 'gelap';
  } catch {
    return 'gelap';
  }
}

export default function App() {
  const [tabAktif, setTabAktif] = useState<TabAplikasi>('cleaner');
  const [tema, setTema] = useState<TemaAplikasi>(() => bacaTemaAwal());
  const [statusAwal, setStatusAwal] = useState<StatusAwalAplikasi | null>(null);
  const [sedangMuatAwal, setSedangMuatAwal] = useState(true);
  const [sedangMintaAdmin, setSedangMintaAdmin] = useState(false);
  const [pesanAdmin, setPesanAdmin] = useState<string | null>(null);
  const [sedangScanVirus, setSedangScanVirus] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-tema', tema);
    try {
      window.localStorage.setItem(KUNCI_TEMA_STORAGE, tema);
    } catch {
      // Abaikan jika penyimpanan lokal dibatasi
    }
  }, [tema]);

  const muatStatusAwal = useCallback(async () => {
    setSedangMuatAwal(true);
    try {
      const hasil = await window.cleandowsApi.ambilStatusAwal();
      setStatusAwal(hasil);
    } catch {
      // Biarkan topbar menampilkan status fallback bila IPC gagal sementara
    } finally {
      setSedangMuatAwal(false);
    }
  }, []);

  useEffect(() => {
    void muatStatusAwal();
  }, [muatStatusAwal]);

  const tanganiStatusScanVirus = useCallback((sedangScan: boolean) => {
    setSedangScanVirus(sedangScan);
    if (!sedangScan) {
      setPesanAdmin((pesan) => (pesan === PESAN_SCAN_VIRUS_BERJALAN ? null : pesan));
    }
  }, []);

  const tanganiMintaModeAdmin = useCallback(async () => {
    if (sedangMintaAdmin) {
      return;
    }

    // Mode Admin membuka ulang aplikasi sehingga scan yang berjalan akan terputus
    if (sedangScanVirus) {
      setPesanAdmin(PESAN_SCAN_VIRUS_BERJALAN);
      return;
    }

    setSedangMintaAdmin(true);
    setPesanAdmin(null);

    try {
      const hasil = await window.cleandowsApi.mintaModeAdmin();
      if (hasil.status === 'dibatalkan' || hasil.status === 'gagal') {
        setPesanAdmin(
          hasil.pesan ||
            'Permintaan Mode Admin dibatalkan. Anda tetap dapat membersihkan area user seperti biasa.',
        );
      }
    } catch (err) {
      setPesanAdmin(
        err instanceof Error
          ? err.message
          : 'Gagal meminta izin Mode Admin.',
      );
    } finally {
      setSedangMintaAdmin(false);
    }
  }, [sedangMintaAdmin, sedangScanVirus]);

  const isAdmin = statusAwal?.modeAdmin.isAdmin ?? false;
  const driveC = statusAwal?.driveC ?? null;
  const persenDriveC = driveC
    ? hitungPersentase(driveC.terpakaiByte, driveC.totalByte)
    : 0;

  return (
    <div className="flex h-screen flex-col bg-latar text-utama">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-garis bg-permukaan/95 px-5 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <img
            src={logoCleandows}
            alt="Logo Cleandows"
            width={44}
            height={44}
            draggable={false}
            className="h-11 w-11 shrink-0 object-contain select-none"
          />
          <div>
            <span className="font-judul text-base font-bold tracking-tight text-utama">
              Cleandows
            </span>
            <p className="font-judul text-xs font-medium text-sekunder">Pembersih Windows Aman</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {driveC ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-garis bg-latar/70 px-3.5 py-2">
              <HardDrive className="h-4 w-4 shrink-0 text-aksen-biru" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-medium tabular-nums text-utama">
                  Drive {driveC.huruf}: {formatByte(driveC.terpakaiByte)} terpakai dari{' '}
                  {formatByte(driveC.totalByte)} ({persenDriveC}%)
                </p>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-permukaan-2">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      persenDriveC >= 85
                        ? 'bg-aksen-merah'
                        : persenDriveC >= 70
                          ? 'bg-aksen-amber'
                          : 'bg-aksen-biru'
                    }`}
                    style={{ width: `${persenDriveC}%` }}
                  />
                </div>
              </div>
            </div>
          ) : sedangMuatAwal ? (
            <div className="flex items-center gap-2 rounded-xl border border-garis bg-latar/70 px-3 py-1.5 text-xs text-sekunder">
              <HardDrive className="h-3.5 w-3.5 text-sekunder" aria-hidden="true" />
              <span>Memuat kapasitas Drive C...</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-garis bg-latar/70 px-3 py-1.5 text-xs text-sekunder">
              <span>Kapasitas Drive C tidak tersedia</span>
              <button
                type="button"
                onClick={() => void muatStatusAwal()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-garis bg-permukaan px-2 py-0.5 text-[11px] font-medium text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Muat Ulang
              </button>
            </div>
          )}

          {sedangMuatAwal && !statusAwal ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-permukaan-2 px-3 py-1 text-xs font-semibold text-sekunder">
              Memeriksa mode...
            </span>
          ) : isAdmin ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-aksen-emerald/30 bg-aksen-emerald/15 px-3 py-1 text-xs font-semibold text-aksen-emerald">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              Mode Admin
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-garis bg-permukaan-2 px-3 py-1 text-xs font-semibold text-sekunder">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                Mode Normal
              </span>
              <button
                type="button"
                onClick={() => void tanganiMintaModeAdmin()}
                disabled={sedangMintaAdmin}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-aksen-amber px-3.5 py-1.5 text-xs font-semibold text-teks-tombol-amber transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-amber disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                {sedangMintaAdmin ? 'Meminta Izin...' : 'Aktifkan Mode Admin'}
              </button>
            </>
          )}
        </div>
      </header>

      {pesanAdmin && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-aksen-biru/30 bg-aksen-biru/10 px-5 py-2.5 text-xs text-utama">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0 text-aksen-biru" aria-hidden="true" />
            <span>{pesanAdmin}</span>
          </div>
          <button
            type="button"
            onClick={() => setPesanAdmin(null)}
            aria-label="Tutup notifikasi mode admin"
            className="cursor-pointer rounded-lg p-1 text-sekunder transition hover:bg-permukaan-2 hover:text-utama focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-56 shrink-0 flex-col justify-between border-r border-garis bg-permukaan p-3">
          <nav className="space-y-1.5" aria-label="Menu Utama">
            <button
              type="button"
              onClick={() => setTabAktif('cleaner')}
              className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru ${
                tabAktif === 'cleaner'
                  ? 'bg-aksen-biru text-white shadow-xs'
                  : 'text-sekunder hover:bg-permukaan-2 hover:text-utama'
              }`}
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Cleaner
            </button>

            <button
              type="button"
              onClick={() => setTabAktif('detektif')}
              className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru ${
                tabAktif === 'detektif'
                  ? 'bg-aksen-biru text-white shadow-xs'
                  : 'text-sekunder hover:bg-permukaan-2 hover:text-utama'
              }`}
            >
              <FolderSearch className="h-4 w-4 shrink-0" aria-hidden="true" />
              Detektif Storage
            </button>

            <button
              type="button"
              onClick={() => setTabAktif('ram-startup')}
              className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru ${
                tabAktif === 'ram-startup'
                  ? 'bg-aksen-biru text-white shadow-xs'
                  : 'text-sekunder hover:bg-permukaan-2 hover:text-utama'
              }`}
            >
              <Activity className="h-4 w-4 shrink-0" aria-hidden="true" />
              RAM & Startup
            </button>

            <button
              type="button"
              onClick={() => setTabAktif('virus')}
              className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru ${
                tabAktif === 'virus'
                  ? 'bg-aksen-biru text-white shadow-xs'
                  : 'text-sekunder hover:bg-permukaan-2 hover:text-utama'
              }`}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              Pemindai Virus
            </button>

            <button
              type="button"
              onClick={() => setTabAktif('ai')}
              className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru ${
                tabAktif === 'ai'
                  ? 'bg-aksen-biru text-white shadow-xs'
                  : 'text-sekunder hover:bg-permukaan-2 hover:text-utama'
              }`}
            >
              <Bot className="h-4 w-4 shrink-0" aria-hidden="true" />
              Pembersih Pintar
            </button>
          </nav>

          <div className="border-t border-garis pt-3">
            <p className="font-judul mb-2 px-1 text-[11px] font-semibold tracking-wide text-sekunder uppercase">
              Tema Tampilan
            </p>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-garis/70 bg-latar/70 p-1">
              <button
                type="button"
                onClick={() => setTema('gelap')}
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru ${
                  tema === 'gelap'
                    ? 'bg-permukaan text-utama shadow-xs'
                    : 'text-sekunder hover:text-utama'
                }`}
              >
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                Gelap
              </button>
              <button
                type="button"
                onClick={() => setTema('terang')}
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru ${
                  tema === 'terang'
                    ? 'bg-permukaan text-utama shadow-xs'
                    : 'text-sekunder hover:text-utama'
                }`}
              >
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                Terang
              </button>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1 overflow-hidden">
          <div className={tabAktif === 'cleaner' ? 'h-full' : 'hidden'}>
            <HalamanCleaner
              isAdmin={isAdmin}
              onMintaModeAdmin={() => void tanganiMintaModeAdmin()}
              onSelesaiBersih={() => void muatStatusAwal()}
            />
          </div>

          <div className={tabAktif === 'detektif' ? 'h-full' : 'hidden'}>
            <HalamanDetektifStorage
              isAdmin={isAdmin}
              aktif={tabAktif === 'detektif'}
              onSelesaiAksi={() => void muatStatusAwal()}
            />
          </div>

          <div className={tabAktif === 'ram-startup' ? 'h-full' : 'hidden'}>
            <HalamanRamStartup
              isAdmin={isAdmin}
              aktif={tabAktif === 'ram-startup'}
              onMintaModeAdmin={() => void tanganiMintaModeAdmin()}
            />
          </div>

          <div className={tabAktif === 'virus' ? 'h-full' : 'hidden'}>
            <HalamanPemindaiVirus
              isAdmin={isAdmin}
              aktif={tabAktif === 'virus'}
              onMintaModeAdmin={() => void tanganiMintaModeAdmin()}
              onUbahStatusScan={tanganiStatusScanVirus}
            />
          </div>

          <div className={tabAktif === 'ai' ? 'h-full' : 'hidden'}>
            <HalamanPembersihPintar
              isAdmin={isAdmin}
              aktif={tabAktif === 'ai'}
              onMintaModeAdmin={() => void tanganiMintaModeAdmin()}
              onSelesaiAksi={() => void muatStatusAwal()}
              onBukaPemindaiVirus={() => setTabAktif('virus')}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
