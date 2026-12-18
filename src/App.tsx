import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  FolderSearch,
  HardDrive,
  Info,
  Moon,
  Shield,
  ShieldAlert,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { formatByte, hitungPersentase } from '@shared/formatUkuran';
import type { StatusAwalAplikasi } from '@shared/types';
import { HalamanCleaner } from '@/pages/HalamanCleaner';
import { HalamanDetektifStorage } from '@/pages/HalamanDetektifStorage';
import { HalamanRamStartup } from '@/pages/HalamanRamStartup';

type TabAplikasi = 'cleaner' | 'detektif' | 'ram-startup';
type TemaAplikasi = 'gelap' | 'terang';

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

  const tanganiMintaModeAdmin = useCallback(async () => {
    if (sedangMintaAdmin) {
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
  }, [sedangMintaAdmin]);

  const isAdmin = statusAwal?.modeAdmin.isAdmin ?? false;
  const driveC = statusAwal?.driveC ?? null;
  const persenDriveC = driveC
    ? hitungPersentase(driveC.terpakaiByte, driveC.totalByte)
    : 0;

  return (
    <div className="flex h-screen flex-col bg-latar text-utama">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-garis bg-permukaan px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-aksen-biru text-white shadow-xs">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <span className="text-base font-bold tracking-tight text-utama">
              Cleandows
            </span>
            <p className="text-[11px] text-sekunder">Pembersih Windows Aman</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {driveC ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-garis bg-latar/60 px-3 py-1.5">
              <HardDrive className="h-4 w-4 text-aksen-biru" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-utama">
                  Drive {driveC.huruf}: {formatByte(driveC.terpakaiByte)} terpakai /{' '}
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
            <div className="rounded-xl border border-garis bg-latar/60 px-3 py-1.5 text-xs text-sekunder">
              Memuat kapasitas Drive C...
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-garis bg-latar/60 px-3 py-1.5 text-xs text-sekunder">
              <span>Kapasitas Drive C tidak tersedia</span>
              <button
                type="button"
                onClick={() => void muatStatusAwal()}
                className="rounded-md border border-garis bg-permukaan px-2 py-0.5 text-[11px] font-medium text-utama transition hover:bg-permukaan-2"
              >
                Muat Ulang
              </button>
            </div>
          )}

          {sedangMuatAwal && !statusAwal ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-permukaan-2 px-3 py-1 text-xs font-semibold text-sekunder">
              Memeriksa mode...
            </span>
          ) : isAdmin ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-aksen-emerald/15 px-3 py-1 text-xs font-semibold text-aksen-emerald">
              <Shield className="h-3.5 w-3.5" />
              Mode Admin
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-permukaan-2 px-3 py-1 text-xs font-semibold text-sekunder">
                <ShieldAlert className="h-3.5 w-3.5" />
                Mode Normal
              </span>
              <button
                type="button"
                onClick={() => void tanganiMintaModeAdmin()}
                disabled={sedangMintaAdmin}
                className="inline-flex items-center gap-1.5 rounded-xl bg-aksen-amber px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Shield className="h-3.5 w-3.5" />
                {sedangMintaAdmin ? 'Meminta Izin...' : 'Aktifkan Mode Admin'}
              </button>
            </>
          )}
        </div>
      </header>

      {pesanAdmin && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-aksen-biru/30 bg-aksen-biru/10 px-5 py-2.5 text-xs text-utama">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0 text-aksen-biru" />
            <span>{pesanAdmin}</span>
          </div>
          <button
            type="button"
            onClick={() => setPesanAdmin(null)}
            aria-label="Tutup notifikasi mode admin"
            className="rounded-lg p-1 text-sekunder transition hover:bg-permukaan-2 hover:text-utama"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-56 shrink-0 flex-col justify-between border-r border-garis bg-permukaan p-3">
          <nav className="space-y-1" aria-label="Menu Utama">
            <button
              type="button"
              onClick={() => setTabAktif('cleaner')}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition ${
                tabAktif === 'cleaner'
                  ? 'bg-aksen-biru text-white shadow-xs'
                  : 'text-sekunder hover:bg-permukaan-2 hover:text-utama'
              }`}
            >
              <Sparkles className="h-4 w-4 shrink-0" />
              Cleaner
            </button>

            <button
              type="button"
              onClick={() => setTabAktif('detektif')}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition ${
                tabAktif === 'detektif'
                  ? 'bg-aksen-biru text-white shadow-xs'
                  : 'text-sekunder hover:bg-permukaan-2 hover:text-utama'
              }`}
            >
              <FolderSearch className="h-4 w-4 shrink-0" />
              Detektif Storage
            </button>

            <button
              type="button"
              onClick={() => setTabAktif('ram-startup')}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition ${
                tabAktif === 'ram-startup'
                  ? 'bg-aksen-biru text-white shadow-xs'
                  : 'text-sekunder hover:bg-permukaan-2 hover:text-utama'
              }`}
            >
              <Activity className="h-4 w-4 shrink-0" />
              RAM & Startup
            </button>
          </nav>

          <div className="border-t border-garis pt-3">
            <p className="mb-2 px-1 text-[11px] font-semibold tracking-wide text-sekunder uppercase">
              Tema Tampilan
            </p>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-latar/70 p-1">
              <button
                type="button"
                onClick={() => setTema('gelap')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  tema === 'gelap'
                    ? 'bg-permukaan text-utama shadow-xs'
                    : 'text-sekunder hover:text-utama'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                Gelap
              </button>
              <button
                type="button"
                onClick={() => setTema('terang')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  tema === 'terang'
                    ? 'bg-permukaan text-utama shadow-xs'
                    : 'text-sekunder hover:text-utama'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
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
        </main>
      </div>
    </div>
  );
}
