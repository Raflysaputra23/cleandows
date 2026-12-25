import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AppWindow,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  FolderCog,
  KeyRound,
  Lock,
  MemoryStick,
  Power,
  RefreshCw,
  Shield,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { formatByte } from '@shared/formatUkuran';
import type {
  GrupProsesRam,
  InfoRam,
  ItemStartup,
} from '@shared/types';
import { KartuRingkasanMetrik } from '@/components/KartuRingkasanMetrik';
import { ModalKonfirmasi } from '@/components/ModalKonfirmasi';

export interface HalamanRamStartupProps {
  isAdmin: boolean;
  aktif: boolean;
  onMintaModeAdmin: () => void;
}

type SubTabRamStartup = 'ram' | 'startup';

interface StateModalTutup {
  namaAplikasi: string;
  pids: number[];
  jumlahProses: number;
  totalMemoryByte: number;
  mode: 'halus' | 'paksa';
}

export function HalamanRamStartup({
  isAdmin,
  aktif,
  onMintaModeAdmin,
}: HalamanRamStartupProps) {
  const [subTab, setSubTab] = useState<SubTabRamStartup>('ram');
  const [infoRam, setInfoRam] = useState<InfoRam | null>(null);
  const [daftarGrup, setDaftarGrup] = useState<GrupProsesRam[]>([]);
  const [tampilkanSistem, setTampilkanSistem] = useState(false);
  const [grupTerbuka, setGrupTerbuka] = useState<Set<string>>(new Set());
  const [sedangMuatRam, setSedangMuatRam] = useState(false);
  const [pesanErrorMuatRam, setPesanErrorMuatRam] = useState<string | null>(null);
  const [pesanErrorTutupApp, setPesanErrorTutupApp] = useState<{
    pesan: string;
    perluAdmin?: boolean;
  } | null>(null);
  const [pesanStatusRam, setPesanStatusRam] = useState<string | null>(null);
  const [modalTutup, setModalTutup] = useState<StateModalTutup | null>(null);
  const [sedangMenutupApp, setSedangMenutupApp] = useState(false);

  const [daftarStartup, setDaftarStartup] = useState<ItemStartup[]>([]);
  const [sedangMuatStartup, setSedangMuatStartup] = useState(false);
  const [sedangUbahStartupId, setSedangUbahStartupId] = useState<string | null>(null);
  const [pesanErrorStartup, setPesanErrorStartup] = useState<string | null>(null);
  const [pesanStatusStartup, setPesanStatusStartup] = useState<string | null>(null);

  const kontainerGulirRef = useRef<HTMLDivElement | null>(null);
  const sedangFetchRamRef = useRef(false);
  const urutanFetchRamRef = useRef(0);
  const urutanFetchStartupRef = useRef(0);
  // Pakai ref agar perubahan status muat tidak memicu effect fetch ulang secara ganda
  const sudahMuatStartupRef = useRef(false);
  const isAdminSebelumnyaRef = useRef(isAdmin);

  const muatSnapshotRam = useCallback(async (tampilkanSpinner = false, paksa = false) => {
    if (!paksa && sedangFetchRamRef.current) {
      return;
    }
    const urutanSaatIni = ++urutanFetchRamRef.current;
    sedangFetchRamRef.current = true;
    if (tampilkanSpinner) {
      setSedangMuatRam(true);
    }
    try {
      const snapshot = await window.cleandowsApi.ambilSnapshotRam();
      if (urutanSaatIni !== urutanFetchRamRef.current) {
        return;
      }
      setInfoRam(snapshot.infoRam);
      setDaftarGrup(snapshot.daftarGrup);
      setPesanErrorMuatRam(null);
    } catch (err) {
      if (urutanSaatIni !== urutanFetchRamRef.current) {
        return;
      }
      setPesanErrorMuatRam(
        err instanceof Error ? err.message : 'Gagal memuat snapshot penggunaan RAM.',
      );
    } finally {
      if (urutanSaatIni === urutanFetchRamRef.current) {
        sedangFetchRamRef.current = false;
        setSedangMuatRam(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!aktif) {
      return;
    }

    let dibatalkan = false;
    let timerId: number | null = null;

    const jalankanMuat = () => {
      if (dibatalkan || document.hidden) {
        return;
      }
      void muatSnapshotRam(false);
    };

    const mulaiPolling = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
      if (!document.hidden && !dibatalkan) {
        jalankanMuat();
        timerId = window.setInterval(jalankanMuat, 3000);
      }
    };

    const hentikanPolling = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const tanganiVisibilitas = () => {
      if (document.hidden) {
        hentikanPolling();
      } else {
        mulaiPolling();
      }
    };

    mulaiPolling();
    document.addEventListener('visibilitychange', tanganiVisibilitas);

    return () => {
      dibatalkan = true;
      hentikanPolling();
      document.removeEventListener('visibilitychange', tanganiVisibilitas);
    };
  }, [aktif, muatSnapshotRam]);

  const muatDaftarStartup = useCallback(async () => {
    const urutanSaatIni = ++urutanFetchStartupRef.current;
    setSedangMuatStartup(true);
    setPesanErrorStartup(null);
    setPesanStatusStartup(null);
    try {
      const items = await window.cleandowsApi.daftarStartup();
      if (urutanSaatIni !== urutanFetchStartupRef.current) {
        return;
      }
      setDaftarStartup(items);
      sudahMuatStartupRef.current = true;
    } catch (err) {
      if (urutanSaatIni !== urutanFetchStartupRef.current) {
        return;
      }
      setPesanErrorStartup(
        err instanceof Error ? err.message : 'Gagal memuat daftar aplikasi startup.',
      );
    } finally {
      if (urutanSaatIni === urutanFetchStartupRef.current) {
        setSedangMuatStartup(false);
      }
    }
  }, []);

  useEffect(() => {
    if (isAdminSebelumnyaRef.current !== isAdmin) {
      isAdminSebelumnyaRef.current = isAdmin;
      sudahMuatStartupRef.current = false;
    }
    if (aktif && (subTab === 'startup' || !sudahMuatStartupRef.current)) {
      void muatDaftarStartup();
    }
  }, [aktif, subTab, isAdmin, muatDaftarStartup]);

  const tanganiToggleDetailGrup = (namaAplikasi: string) => {
    setGrupTerbuka((sebelumnya) => {
      const berikutnya = new Set(sebelumnya);
      if (berikutnya.has(namaAplikasi)) {
        berikutnya.delete(namaAplikasi);
      } else {
        berikutnya.add(namaAplikasi);
      }
      return berikutnya;
    });
  };

  const tanganiKonfirmasiTutup = async () => {
    if (!modalTutup || sedangMenutupApp) {
      return;
    }

    // Daftar proses terus diperbarui selama dialog terbuka, jadi pakai PID terbaru aplikasi ini
    const grupTerkini = daftarGrup.find(
      (g) => g.namaAplikasi.toLowerCase() === modalTutup.namaAplikasi.toLowerCase(),
    );
    const target = grupTerkini
      ? { ...modalTutup, pids: grupTerkini.prosesList.map((p) => p.pid) }
      : modalTutup;
    setSedangMenutupApp(true);
    setPesanErrorTutupApp(null);
    setPesanStatusRam(null);

    try {
      const hasil = await window.cleandowsApi.tutupAplikasi(
        target.pids,
        target.mode,
        target.namaAplikasi,
      );

      if (hasil.status === 'masihAktif' && target.mode === 'halus') {
        const urutanSaatIni = ++urutanFetchRamRef.current;
        sedangFetchRamRef.current = true;
        try {
          const snapshot = await window.cleandowsApi.ambilSnapshotRam();
          if (urutanSaatIni === urutanFetchRamRef.current) {
            setInfoRam(snapshot.infoRam);
            setDaftarGrup(snapshot.daftarGrup);
          }
          const grupSegar = snapshot.daftarGrup.find(
            (g) => g.namaAplikasi.toLowerCase() === target.namaAplikasi.toLowerCase(),
          );
          const pidSegar = grupSegar?.prosesList.map((p) => p.pid) ?? [];
          if (pidSegar.length === 0) {
            setModalTutup(null);
            setPesanStatusRam(`${target.namaAplikasi} berhasil ditutup.`);
            kontainerGulirRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
            return;
          }
          setModalTutup({
            ...target,
            pids: pidSegar,
            jumlahProses: grupSegar?.jumlahProses ?? pidSegar.length,
            totalMemoryByte: grupSegar?.totalMemoryByte ?? target.totalMemoryByte,
            mode: 'paksa',
          });
        } catch {
          setModalTutup({
            ...target,
            mode: 'paksa',
          });
        } finally {
          if (urutanSaatIni === urutanFetchRamRef.current) {
            sedangFetchRamRef.current = false;
            setSedangMuatRam(false);
          }
        }
        return;
      }

      setModalTutup(null);

      if (hasil.status === 'ditutup') {
        setPesanStatusRam(
          hasil.pesan || `${target.namaAplikasi} berhasil ditutup.`,
        );
      } else {
        setPesanErrorTutupApp({
          pesan: hasil.pesan || `Tidak dapat menutup ${target.namaAplikasi}.`,
          perluAdmin: hasil.perluAdmin,
        });
      }

      kontainerGulirRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      await muatSnapshotRam(false, true);
    } catch (err) {
      setModalTutup(null);
      setPesanErrorTutupApp({
        pesan: err instanceof Error ? err.message : 'Gagal menutup aplikasi.',
      });
      kontainerGulirRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSedangMenutupApp(false);
    }
  };

  const tanganiToggleStartup = async (item: ItemStartup) => {
    if (!item.bisaDiubah || sedangUbahStartupId) {
      return;
    }

    const statusBaru = !item.aktif;
    setSedangUbahStartupId(item.id);
    setPesanErrorStartup(null);
    setPesanStatusStartup(null);

    try {
      const hasil = await window.cleandowsApi.ubahStatusStartup({
        id: item.id,
        sumber: item.sumber,
        namaNilai: item.namaNilai,
        aktif: statusBaru,
      });

      if (!hasil.berhasil) {
        setPesanErrorStartup(
          hasil.alasan ?? `Gagal mengubah status startup untuk ${item.nama}.`,
        );
        return;
      }

      urutanFetchStartupRef.current += 1;
      setSedangMuatStartup(false);
      setDaftarStartup((sebelumnya) =>
        sebelumnya.map((entri) =>
          entri.id === item.id ? { ...entri, aktif: statusBaru } : entri,
        ),
      );
      setPesanStatusStartup(
        statusBaru
          ? `${item.nama} berhasil diaktifkan dan akan berjalan saat Anda masuk ke Windows berikutnya.`
          : `${item.nama} berhasil dinonaktifkan dan tidak akan berjalan saat Anda masuk ke Windows berikutnya.`,
      );
    } catch (err) {
      setPesanErrorStartup(
        err instanceof Error ? err.message : 'Gagal memperbarui entri startup.',
      );
    } finally {
      setSedangUbahStartupId(null);
    }
  };

  const daftarGrupDitampilkan = useMemo(() => {
    if (tampilkanSistem) {
      return daftarGrup;
    }
    return daftarGrup.filter((grup) => !grup.adalahSistem);
  }, [daftarGrup, tampilkanSistem]);

  const persenTerpakai = infoRam?.persentaseTerpakai ?? 0;
  const warnaAksenTerpakai =
    persenTerpakai >= 85 ? 'merah' : persenTerpakai >= 70 ? 'amber' : 'biru';

  return (
    <div className="flex h-full flex-col">
      <div
        ref={kontainerGulirRef}
        className="flex-1 space-y-5 overflow-y-auto p-6 pb-8"
      >
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-judul text-xl font-bold text-utama">RAM &amp; Startup</h1>
              <p className="font-judul mt-1 text-sm text-sekunder">
                Pantau pemakaian memori secara langsung dan kelola aplikasi yang berjalan saat Windows menyala.
              </p>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-garis bg-permukaan px-3 py-1 text-[11px] font-medium text-sekunder">
              <Activity className="h-3.5 w-3.5 text-aksen-emerald" />
              Pembaruan otomatis tiap 3 detik saat aktif
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <KartuRingkasanMetrik
              judul="Total RAM"
              nilaiUtama={infoRam ? formatByte(infoRam.totalByte) : 'Memuat...'}
              subjudul="Kapasitas memori fisik sistem"
              warnaAksen="biru"
              ikon={<MemoryStick className="h-4 w-4" />}
            />
            <KartuRingkasanMetrik
              judul="RAM Terpakai"
              nilaiUtama={infoRam ? formatByte(infoRam.terpakaiByte) : 'Memuat...'}
              subjudul={infoRam ? `${persenTerpakai}% sedang digunakan` : 'Mengukur...'}
              persentase={infoRam ? persenTerpakai : undefined}
              warnaAksen={warnaAksenTerpakai}
              ikon={<Cpu className="h-4 w-4" />}
            />
            <KartuRingkasanMetrik
              judul="RAM Tersedia"
              nilaiUtama={infoRam ? formatByte(infoRam.tersediaByte) : 'Memuat...'}
              subjudul={
                infoRam
                  ? `${Math.max(0, 100 - persenTerpakai)}% memori bebas`
                  : 'Mengukur...'
              }
              warnaAksen="emerald"
              ikon={<Activity className="h-4 w-4" />}
            />
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-garis pb-3">
          <div className="inline-flex rounded-xl border border-garis bg-permukaan p-1">
            <button
              type="button"
              onClick={() => setSubTab('ram')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru ${
                subTab === 'ram'
                  ? 'bg-aksen-biru text-white shadow-xs'
                  : 'text-sekunder hover:text-utama'
              }`}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              Aplikasi Berjalan (RAM)
            </button>

            <button
              type="button"
              onClick={() => setSubTab('startup')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru ${
                subTab === 'startup'
                  ? 'bg-aksen-biru text-white shadow-xs'
                  : 'text-sekunder hover:text-utama'
              }`}
            >
              <Power className="h-3.5 w-3.5" aria-hidden="true" />
              Aplikasi Startup
            </button>
          </div>

          {subTab === 'ram' ? (
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-garis bg-permukaan px-3 py-1.5 text-xs font-medium text-utama select-none">
                <input
                  type="checkbox"
                  checked={tampilkanSistem}
                  onChange={(e) => setTampilkanSistem(e.target.checked)}
                  className="h-3.5 w-3.5 cursor-pointer rounded accent-aksen-biru"
                />
                Tampilkan proses sistem (baca saja)
              </label>

              <button
                type="button"
                onClick={() => void muatSnapshotRam(true, true)}
                disabled={sedangMuatRam}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-garis bg-permukaan px-3 py-1.5 text-xs font-medium text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${sedangMuatRam ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Segarkan
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void muatDaftarStartup()}
              disabled={sedangMuatStartup || Boolean(sedangUbahStartupId)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-garis bg-permukaan px-3 py-1.5 text-xs font-medium text-utama transition hover:bg-permukaan-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${sedangMuatStartup ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Muat Ulang Startup
            </button>
          )}
        </div>

        {subTab === 'ram' && (
          <section className="space-y-3">
            {pesanErrorMuatRam && (
              <div className="flex items-start gap-3 rounded-2xl border border-aksen-merah/30 bg-aksen-merah/10 p-4 text-sm text-aksen-merah">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="font-semibold">Kendala Memuat Snapshot RAM</p>
                  <p className="mt-0.5 text-xs leading-relaxed">{pesanErrorMuatRam}</p>
                </div>
              </div>
            )}

            {pesanErrorTutupApp && (
              <div className="flex items-start justify-between gap-3 rounded-2xl border border-aksen-merah/30 bg-aksen-merah/10 p-4 text-sm text-aksen-merah">
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  <div>
                    <p className="font-semibold">Gagal Menutup Aplikasi</p>
                    <p className="mt-0.5 text-xs leading-relaxed">
                      {pesanErrorTutupApp.pesan}
                    </p>
                    {pesanErrorTutupApp.perluAdmin && !isAdmin && (
                      <button
                        type="button"
                        onClick={onMintaModeAdmin}
                        className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-aksen-amber/40 bg-aksen-amber/15 px-3 py-1 text-xs font-semibold text-aksen-amber transition hover:bg-aksen-amber/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-amber"
                      >
                        <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                        Aktifkan Mode Admin
                      </button>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPesanErrorTutupApp(null)}
                  aria-label="Tutup pesan error penutupan"
                  className="shrink-0 cursor-pointer rounded-lg p-1 text-aksen-merah/80 transition hover:bg-aksen-merah/15 hover:text-aksen-merah focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-merah"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {pesanStatusRam && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-aksen-emerald/35 bg-aksen-emerald/10 px-4 py-3 text-xs font-medium text-aksen-emerald">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{pesanStatusRam}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPesanStatusRam(null)}
                  aria-label="Tutup pesan status"
                  className="shrink-0 cursor-pointer rounded-lg p-1 text-aksen-emerald/80 transition hover:bg-aksen-emerald/15 hover:text-aksen-emerald focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-emerald"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {daftarGrupDitampilkan.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-garis bg-permukaan/50 p-10 text-center text-xs text-sekunder">
                {infoRam
                  ? 'Tidak ada aplikasi pengguna yang sedang berjalan pada tampilan ini.'
                  : 'Memuat daftar aplikasi yang sedang berjalan...'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {daftarGrupDitampilkan.map((grup) => {
                  const terbuka = grupTerbuka.has(grup.namaAplikasi);
                  const pids = grup.prosesList.map((p) => p.pid);

                  return (
                    <div
                      key={grup.namaAplikasi}
                      className="rounded-xl border border-garis bg-permukaan transition"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <button
                            type="button"
                            onClick={() => tanganiToggleDetailGrup(grup.namaAplikasi)}
                            aria-expanded={terbuka}
                            aria-label={`Lihat rincian PID ${grup.namaAplikasi}`}
                            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-garis bg-latar/60 text-sekunder transition hover:text-utama focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
                          >
                            {terbuka ? (
                              <ChevronDown className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>

                          <div
                            aria-hidden="true"
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                              grup.adalahSistem
                                ? 'bg-aksen-amber/15 text-aksen-amber'
                                : 'bg-aksen-biru/15 text-aksen-biru'
                            }`}
                          >
                            {grup.adalahSistem ? (
                              <Cpu className="h-4 w-4" />
                            ) : (
                              <AppWindow className="h-4 w-4" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-judul truncate text-sm font-semibold text-utama">
                                {grup.namaAplikasi}
                              </span>

                              <span className="rounded-full bg-permukaan-2 px-2 py-0.5 text-[11px] font-medium tabular-nums text-sekunder">
                                {grup.jumlahProses} proses
                              </span>

                              {grup.adalahSistem && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-aksen-amber/15 px-2 py-0.5 text-[11px] font-medium text-aksen-amber">
                                  <Shield className="h-3 w-3" aria-hidden="true" />
                                  Sistem
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-judul text-sm font-bold tabular-nums text-utama">
                            {formatByte(grup.totalMemoryByte)}
                          </span>

                          {grup.bolehTutup ? (
                            <button
                              type="button"
                              onClick={() =>
                                setModalTutup({
                                  namaAplikasi: grup.namaAplikasi,
                                  pids,
                                  jumlahProses: grup.jumlahProses,
                                  totalMemoryByte: grup.totalMemoryByte,
                                  mode: 'halus',
                                })
                              }
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-aksen-merah/35 bg-aksen-merah/10 px-3 py-1.5 text-xs font-semibold text-aksen-merah transition hover:bg-aksen-merah/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-merah"
                            >
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Tutup
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled
                              className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-garis bg-permukaan-2 px-3 py-1.5 text-xs font-medium text-sekunder opacity-75"
                            >
                              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                              {grup.adalahSistem ? 'Dilindungi Sistem' : 'Dilindungi'}
                            </button>
                          )}
                        </div>
                      </div>

                      {terbuka && (
                        <div className="border-t border-garis bg-latar/50 px-4 py-3">
                          <ul className="divide-y divide-garis rounded-xl border border-garis bg-permukaan text-xs">
                            {grup.prosesList.map((proses) => (
                              <li
                                key={proses.pid}
                                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                              >
                                <div className="min-w-0">
                                  <span className="font-medium text-utama">{proses.nama}</span>
                                  <span className="ml-2 font-mono text-[11px] text-sekunder">
                                    PID {proses.pid}
                                  </span>
                                  {proses.judulJendela && (
                                    <p className="truncate text-[11px] text-sekunder">
                                      {proses.judulJendela}
                                    </p>
                                  )}
                                </div>
                                <span className="shrink-0 font-semibold text-utama">
                                  {formatByte(proses.memoryByte)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {subTab === 'startup' && (
          <section className="space-y-3">
            {/* Sticky agar hasil perubahan tetap terlihat saat daftar sudah digulir ke bawah */}
            {pesanErrorStartup && (
              <div role="alert" className="sticky top-0 z-10 rounded-2xl bg-permukaan">
                <div className="flex items-start gap-3 rounded-2xl border border-aksen-merah/30 bg-aksen-merah/10 p-4 text-sm text-aksen-merah">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  <div>
                    <p className="font-semibold">Kendala Pengaturan Startup</p>
                    <p className="mt-0.5 text-xs leading-relaxed">{pesanErrorStartup}</p>
                  </div>
                </div>
              </div>
            )}

            {pesanStatusStartup && (
              <div role="status" className="sticky top-0 z-10 rounded-2xl bg-permukaan">
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-aksen-emerald/35 bg-aksen-emerald/10 px-4 py-3 text-xs font-medium text-aksen-emerald">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{pesanStatusStartup}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPesanStatusStartup(null)}
                    aria-label="Tutup pesan status"
                    className="shrink-0 cursor-pointer rounded-lg p-1 text-aksen-emerald/80 transition hover:bg-aksen-emerald/15 hover:text-aksen-emerald focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-emerald"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {!isAdmin && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-aksen-amber/30 bg-aksen-amber/10 px-4 py-2.5 text-xs text-aksen-amber">
                <span>
                  Entri startup berlabel Sistem membutuhkan Mode Admin agar dapat diubah.
                </span>
                <button
                  type="button"
                  onClick={onMintaModeAdmin}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-aksen-amber/40 bg-aksen-amber/15 px-2.5 py-1 font-semibold text-aksen-amber transition hover:bg-aksen-amber/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-amber"
                >
                  <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  Aktifkan Mode Admin
                </button>
              </div>
            )}

            {sedangMuatStartup && daftarStartup.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-garis bg-permukaan/50 p-10 text-center text-xs text-sekunder">
                Memuat daftar aplikasi startup Windows...
              </div>
            ) : daftarStartup.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-garis bg-permukaan/50 p-10 text-center text-xs text-sekunder">
                Tidak ada entri aplikasi startup yang terdeteksi.
              </div>
            ) : (
              <div className="space-y-2.5">
                {daftarStartup.map((item) => {
                  const terkunci = !item.bisaDiubah;
                  const adalahSumberSistem = item.perluAdmin;

                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-garis bg-permukaan p-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-judul text-sm font-semibold text-utama">
                            {item.nama}
                          </span>

                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              adalahSumberSistem
                                ? 'bg-aksen-amber/15 text-aksen-amber'
                                : 'bg-aksen-biru/15 text-aksen-biru'
                            }`}
                          >
                            {adalahSumberSistem ? (
                              <Shield className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <User className="h-3 w-3" aria-hidden="true" />
                            )}
                            {adalahSumberSistem ? 'Sistem' : 'User'}
                          </span>

                          <span className="inline-flex items-center gap-1 rounded-full border border-garis bg-latar/60 px-2 py-0.5 text-[11px] font-medium text-sekunder">
                            {item.sumber.includes('folder') ? (
                              <FolderCog className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <KeyRound className="h-3 w-3" aria-hidden="true" />
                            )}
                            {item.labelSumber}
                          </span>

                          {terkunci && !isAdmin && (
                            <>
                              <span className="inline-flex items-center gap-1 rounded-full bg-aksen-amber/15 px-2 py-0.5 text-[11px] font-medium text-aksen-amber">
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                Perlu Mode Admin
                              </span>
                              <button
                                type="button"
                                onClick={onMintaModeAdmin}
                                className="cursor-pointer rounded-lg border border-aksen-amber/40 bg-aksen-amber/10 px-2 py-0.5 text-[11px] font-medium text-aksen-amber transition hover:bg-aksen-amber/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-amber"
                              >
                                Aktifkan
                              </button>
                            </>
                          )}
                        </div>

                        <p className="mt-1 font-mono text-[11px] break-all text-sekunder">
                          {item.perintah}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <span
                          className={`text-xs font-semibold ${
                            item.aktif ? 'text-aksen-emerald' : 'text-sekunder'
                          }`}
                        >
                          {item.aktif ? 'Aktif' : 'Nonaktif'}
                        </span>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={item.aktif}
                          aria-label={`Ubah status startup ${item.nama}`}
                          disabled={terkunci || sedangMuatStartup || Boolean(sedangUbahStartupId)}
                          onClick={() => void tanganiToggleStartup(item)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru focus-visible:ring-offset-2 focus-visible:ring-offset-permukaan disabled:cursor-not-allowed disabled:opacity-50 ${
                            item.aktif ? 'bg-aksen-emerald' : 'bg-permukaan-2'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                              item.aktif ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      <ModalKonfirmasi
        terbuka={Boolean(modalTutup)}
        judul={
          modalTutup?.mode === 'paksa'
            ? 'Tutup Paksa Aplikasi?'
            : 'Tutup Aplikasi'
        }
        deskripsi={
          modalTutup?.mode === 'paksa'
            ? 'Aplikasi belum menutup setelah permintaan tutup halus (beberapa emulator atau aplikasi tray memang memunculkan jendela saat diminta keluar). Menutup paksa akan menghentikan prosesnya secara langsung.'
            : 'Tutup aplikasi ini? Simpan pekerjaanmu dulu agar data tidak hilang.'
        }
        daftarItem={
          modalTutup
            ? [
                `${modalTutup.namaAplikasi} (${modalTutup.jumlahProses} proses, ${formatByte(modalTutup.totalMemoryByte)})`,
              ]
            : undefined
        }
        peringatan={
          modalTutup?.mode === 'paksa'
            ? 'Data yang belum disimpan pada aplikasi ini dapat hilang jika ditutup paksa.'
            : undefined
        }
        labelKonfirmasi={
          modalTutup?.mode === 'paksa' ? 'Tutup Paksa' : 'Tutup Aplikasi'
        }
        bahaya={modalTutup?.mode === 'paksa'}
        sedangMemproses={sedangMenutupApp}
        onKonfirmasi={() => void tanganiKonfirmasiTutup()}
        onBatal={() => {
          if (!sedangMenutupApp) {
            setModalTutup(null);
          }
        }}
      />
    </div>
  );
}
