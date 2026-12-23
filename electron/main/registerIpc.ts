import type {
  GrupProsesRam,
  HasilDetektifStorage,
  HasilPerbaruiVirus,
  HasilPesanAi,
  HasilRelaunchAdmin,
  HasilScanVirus,
  HasilTanganiAncaman,
  HasilTutupAplikasi,
  HasilUjiKoneksiAi,
  InfoDrive,
  InfoRam,
  InputSimpanKonfigAi,
  ItemAncaman,
  ItemStartup,
  JenisScanVirus,
  KategoriSampahId,
  KeadaanOperasiVirus,
  KonfigAiPublik,
  KonfirmasiAncaman,
  NodeStorage,
  OperasiVirusAktif,
  PesanRiwayatAi,
  ProgressScan,
  RingkasanBersihSampah,
  RingkasanScanSampah,
  ScopeOperasi,
  StatusAwalAplikasi,
  StatusModeAdmin,
  StatusPerlindungan,
  SumberStartup,
} from '../../shared/types';
import { CHANNEL_IPC } from '../../shared/channelIpc';
import { pindaiMultiDriveStorage } from './detektifStorage';

export { CHANNEL_IPC };

export interface IpcEventLike {
  sender?: {
    send: (channel: string, payload: ProgressScan) => void;
    isDestroyed?: () => boolean;
  };
}

export interface IpcMainLike {
  handle: (
    channel: string,
    listener: (event: IpcEventLike, ...args: unknown[]) => unknown,
  ) => void;
}

export interface IpcServices {
  cekStatusAdmin: () => Promise<StatusModeAdmin>;
  mintaModeAdmin: () => Promise<HasilRelaunchAdmin>;
  reacquireSingleInstanceLock?: () => boolean | void;
  ambilSelfPids?: () => ReadonlySet<number>;
  signalAplikasi?: AbortSignal;
  pindaiSemuaSampah: (opsi: {
    isAdmin: boolean;
    signal?: AbortSignal;
    onProgress?: (p: ProgressScan) => void;
  }) => Promise<RingkasanScanSampah>;
  bersihkanKategoriTerpilih: (opsi: {
    kategoriIds: KategoriSampahId[];
    isAdmin: boolean;
    signal?: AbortSignal;
    onProgress?: (p: ProgressScan) => void;
  }) => Promise<RingkasanBersihSampah>;
  daftarDriveLokal: () => Promise<InfoDrive[]>;
  pindaiBiangKerokUmum: (opsi: {
    driveRoot: string;
    pohonTerpindai?: HasilDetektifStorage['pohonRoot'];
    signal?: AbortSignal;
    onProgress?: (p: ProgressScan) => void;
  }) => Promise<HasilDetektifStorage['biangKerok']>;
  pindaiPohonStorage: (opsi: {
    rootPath: string;
    totalTerpakaiDriveByte?: number;
    signal?: AbortSignal;
    onProgress?: (p: ProgressScan) => void;
  }) => Promise<HasilDetektifStorage['pohonRoot']>;
  bukaItemDiExplorer: (targetPath: string) => Promise<void>;
  pindahItemKeRecycleBin: (targetPath: string) => Promise<{ berhasil: boolean; alasan?: string }>;
  ambilSnapshotRam: (opsi?: {
    selfPids?: ReadonlySet<number>;
  }) => Promise<{ infoRam: InfoRam; daftarGrup: GrupProsesRam[] }>;
  tutupAplikasiAman: (opsi: {
    pids: number[];
    mode: 'halus' | 'paksa';
    namaAplikasiDiharapkan?: string;
    selfPids?: ReadonlySet<number>;
  }) => Promise<HasilTutupAplikasi>;
  daftarAplikasiStartup: (opsi: { isAdmin: boolean }) => Promise<ItemStartup[]>;
  ubahStatusStartup: (opsi: {
    id: string;
    sumber: SumberStartup;
    namaNilai: string;
    aktif: boolean;
    isAdmin: boolean;
  }) => Promise<{ berhasil: boolean; alasan?: string }>;
  virusStatus: () => Promise<StatusPerlindungan>;
  virusPerbarui: (opsi: { signal?: AbortSignal }) => Promise<HasilPerbaruiVirus>;
  virusPilihFolder: () => Promise<string | null>;
  virusScan: (opsi: {
    jenis: JenisScanVirus;
    targetFolder?: string;
    signal?: AbortSignal;
  }) => Promise<HasilScanVirus>;
  virusDaftarAncaman: () => Promise<ItemAncaman[]>;
  virusTangani: (dikonfirmasi: KonfirmasiAncaman[]) => Promise<HasilTanganiAncaman>;
  aiAmbilKonfig: () => Promise<KonfigAiPublik>;
  aiSimpanKonfig: (input: InputSimpanKonfigAi) => Promise<KonfigAiPublik>;
  aiUjiKoneksi: (opsi?: { signal?: AbortSignal }) => Promise<HasilUjiKoneksiAi>;
  aiKirimPesan: (opsi: {
    pesan: string;
    riwayat: PesanRiwayatAi[];
    isAdmin: boolean;
    signal?: AbortSignal;
    onProgress?: (p: ProgressScan) => void;
    ambilCachePohonDrive: (driveRoot: string) => NodeStorage | undefined;
    virusKeadaan: () => KeadaanOperasiVirus;
    virusScan: (jenis: 'cepat' | 'folder', signal: AbortSignal) => Promise<HasilScanVirus | null>;
    virusMulaiScanPenuh: () => void;
  }) => Promise<HasilPesanAi>;
}

const MAP_KATEGORI_VALID: Record<KategoriSampahId, true> = {
  'user-temp': true,
  'recycle-bin': true,
  'thumbnail-cache': true,
  'directx-shader': true,
  'user-wer-dumps': true,
  'browser-cache': true,
  'win-temp': true,
  'windows-update': true,
  'delivery-optimization': true,
  'system-logs-dumps': true,
  'dev-npm': true,
  'dev-pip': true,
  'dev-yarn': true,
  'dev-pnpm': true,
  'dev-composer': true,
  'dev-gradle': true,
  'dev-nuget': true,
  'dev-vscode': true,
};

const DAFTAR_KATEGORI_VALID = new Set<string>(Object.keys(MAP_KATEGORI_VALID));

const MAP_SUMBER_STARTUP_VALID: Record<SumberStartup, true> = {
  'hkcu-run': true,
  'hkcu-folder': true,
  'hklm-run': true,
  'hklm-run32': true,
  'hklm-folder': true,
};

const DAFTAR_SUMBER_STARTUP_VALID = new Set<string>(Object.keys(MAP_SUMBER_STARTUP_VALID));

const POLA_DRIVE_ROOT_LOKAL = /^[a-zA-Z]:[\\/]?$/;
const POLA_PATH_ABSOLUT_WINDOWS = /^[a-zA-Z]:[\\/]/;
const POLA_SEGMEN_TRAVERSAL = /(?:^|[\\/])\.\.(?:[\\/]|$)/;
const POLA_KARAKTER_KONTROL = /[\u0000-\u001f]/;

function kirimProgress(event: IpcEventLike | undefined, channel: string, payload: ProgressScan): void {
  if (!event?.sender || event.sender.isDestroyed?.()) {
    return;
  }
  event.sender.send(channel, payload);
}

function validasiKategoriIds(raw: unknown): KategoriSampahId[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('Daftar kategori pembersihan tidak boleh kosong.');
  }

  const hasil: KategoriSampahId[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !DAFTAR_KATEGORI_VALID.has(item)) {
      throw new Error('Terdapat ID kategori pembersihan yang tidak valid.');
    }
    hasil.push(item as KategoriSampahId);
  }
  return hasil;
}

function validasiDriveRoot(raw: unknown): string {
  if (typeof raw !== 'string' || raw.includes('\0')) {
    throw new Error('Path drive root tidak valid.');
  }
  const bersih = raw.trim();
  if (
    !bersih ||
    bersih.replace(/\//g, '\\').startsWith('\\\\') ||
    !POLA_DRIVE_ROOT_LOKAL.test(bersih)
  ) {
    throw new Error('Drive root harus berupa huruf drive lokal yang valid (misalnya C:\\).');
  }
  return `${bersih[0].toUpperCase()}:\\`;
}

function validasiDaftarDriveRoot(raw: unknown): string[] {
  if (typeof raw === 'string') {
    return [validasiDriveRoot(raw)];
  }
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('Daftar drive yang dipilih tidak boleh kosong.');
  }

  const hasil: string[] = [];
  const sudahAda = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    if (!(i in raw)) {
      throw new Error('Path drive root tidak valid.');
    }
    const driveRoot = validasiDriveRoot(raw[i]);
    const kunci = driveRoot.toLowerCase();
    if (!sudahAda.has(kunci)) {
      sudahAda.add(kunci);
      hasil.push(driveRoot);
    }
  }
  return hasil;
}

function validasiPathAbsolutLokal(raw: unknown): string {
  if (typeof raw !== 'string' || POLA_KARAKTER_KONTROL.test(raw)) {
    throw new Error('Path target tidak valid.');
  }
  const bersih = raw.trim();
  if (
    !bersih ||
    bersih.replace(/\//g, '\\').startsWith('\\\\') ||
    !POLA_PATH_ABSOLUT_WINDOWS.test(bersih) ||
    POLA_SEGMEN_TRAVERSAL.test(bersih) ||
    bersih.indexOf(':', 2) !== -1
  ) {
    throw new Error('Path target harus berupa path absolut Windows lokal tanpa traversal.');
  }
  return bersih;
}

function validasiArgumenTutupAplikasi(
  rawPids: unknown,
  rawMode: unknown,
  rawNamaAplikasi?: unknown,
): { pids: number[]; mode: 'halus' | 'paksa'; namaAplikasiDiharapkan?: string } {
  if (!Array.isArray(rawPids) || rawPids.length === 0) {
    throw new Error('Daftar PID aplikasi harus berupa array integer positif yang tidak kosong.');
  }

  const pids: number[] = [];
  for (const pid of rawPids) {
    if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid <= 0) {
      throw new Error('Daftar PID aplikasi harus berupa array integer positif yang tidak kosong.');
    }
    pids.push(pid);
  }

  if (rawMode !== 'halus' && rawMode !== 'paksa') {
    throw new Error('Mode penutupan aplikasi tidak valid.');
  }

  let namaAplikasiDiharapkan: string | undefined;
  if (rawNamaAplikasi !== undefined) {
    if (
      typeof rawNamaAplikasi !== 'string' ||
      POLA_KARAKTER_KONTROL.test(rawNamaAplikasi) ||
      rawNamaAplikasi.trim().length === 0
    ) {
      throw new Error('Nama aplikasi target tidak valid.');
    }
    namaAplikasiDiharapkan = rawNamaAplikasi.trim();
  }

  return {
    pids,
    mode: rawMode,
    ...(namaAplikasiDiharapkan ? { namaAplikasiDiharapkan } : {}),
  };
}

function validasiPayloadStartup(raw: unknown): {
  id: string;
  sumber: SumberStartup;
  namaNilai: string;
  aktif: boolean;
} {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Payload perubahan startup tidak valid.');
  }

  const data = raw as Record<string, unknown>;
  if (typeof data.sumber !== 'string' || !DAFTAR_SUMBER_STARTUP_VALID.has(data.sumber)) {
    throw new Error('Sumber startup tidak valid.');
  }
  if (typeof data.namaNilai !== 'string' || POLA_KARAKTER_KONTROL.test(data.namaNilai)) {
    throw new Error('Nama entri startup tidak valid.');
  }
  if (data.namaNilai.trim().length === 0) {
    throw new Error('Nama entri startup tidak boleh kosong.');
  }
  if (typeof data.aktif !== 'boolean') {
    throw new Error('Status aktif startup harus berupa boolean.');
  }
  if (
    data.id !== undefined &&
    (typeof data.id !== 'string' || POLA_KARAKTER_KONTROL.test(data.id))
  ) {
    throw new Error('ID entri startup tidak valid.');
  }

  const sumber = data.sumber as SumberStartup;
  return {
    id: typeof data.id === 'string' ? data.id : `${sumber}:${data.namaNilai}`,
    sumber,
    namaNilai: data.namaNilai,
    aktif: data.aktif,
  };
}

function validasiJenisScanVirus(raw: unknown): JenisScanVirus {
  if (raw !== 'cepat' && raw !== 'penuh' && raw !== 'folder') {
    throw new Error('Jenis scan virus tidak valid.');
  }
  return raw;
}

function validasiKonfirmasiAncaman(raw: unknown): KonfirmasiAncaman[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('Daftar konfirmasi ancaman tidak boleh kosong.');
  }
  return Array.from(raw as unknown[], (item) => {
    const data = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    if (
      typeof data.id !== 'string' ||
      !/^-?\d{1,20}$/.test(data.id) ||
      !Array.isArray(data.jalur) ||
      !Array.from(data.jalur as unknown[]).every((jalur) => typeof jalur === 'string')
    ) {
      throw new Error('Daftar konfirmasi ancaman tidak valid.');
    }
    return { id: data.id, jalur: [...(data.jalur as string[])] };
  });
}

function validasiInputSimpanKonfigAi(raw: unknown): InputSimpanKonfigAi {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Payload konfigurasi AI tidak valid.');
  }
  const data = raw as Record<string, unknown>;
  if (data.provider !== 'gemini' && data.provider !== 'openai-compatible') {
    throw new Error('Provider AI tidak valid.');
  }
  if (typeof data.model !== 'string' || data.model.trim().length === 0) {
    throw new Error('Nama model AI tidak boleh kosong.');
  }
  if (data.baseUrl !== undefined && typeof data.baseUrl !== 'string') {
    throw new Error('Base URL API tidak valid.');
  }
  if (data.apiKey !== undefined && typeof data.apiKey !== 'string') {
    throw new Error('API key tidak valid.');
  }
  if (data.hapusApiKey !== undefined && typeof data.hapusApiKey !== 'boolean') {
    throw new Error('Opsi hapus API key harus berupa boolean.');
  }

  return {
    provider: data.provider,
    model: data.model,
    ...(data.baseUrl !== undefined ? { baseUrl: data.baseUrl } : {}),
    ...(data.apiKey !== undefined ? { apiKey: data.apiKey } : {}),
    ...(data.hapusApiKey !== undefined ? { hapusApiKey: data.hapusApiKey } : {}),
  };
}

function validasiPayloadPesanAi(raw: unknown): {
  pesan: string;
  riwayat: PesanRiwayatAi[];
} {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Payload pesan AI tidak valid.');
  }
  const data = raw as Record<string, unknown>;
  if (typeof data.pesan !== 'string' || data.pesan.includes('\0')) {
    throw new Error('Pesan AI tidak valid.');
  }
  const pesanBersih = data.pesan.trim();
  if (!pesanBersih || pesanBersih.length > 4000) {
    throw new Error('Pesan AI harus berisi 1 hingga 4000 karakter.');
  }

  const riwayatRaw = data.riwayat === undefined ? [] : data.riwayat;
  if (!Array.isArray(riwayatRaw) || riwayatRaw.length > 20) {
    throw new Error('Riwayat percakapan AI tidak valid.');
  }

  const riwayat: PesanRiwayatAi[] = [];
  for (let i = 0; i < riwayatRaw.length; i += 1) {
    if (!(i in riwayatRaw)) {
      throw new Error('Riwayat percakapan AI tidak boleh sparse array.');
    }
    const entri = riwayatRaw[i];
    if (typeof entri !== 'object' || entri === null || Array.isArray(entri)) {
      throw new Error('Item riwayat percakapan AI tidak valid.');
    }
    const rec = entri as Record<string, unknown>;
    if (rec.peran !== 'user' && rec.peran !== 'asisten') {
      throw new Error('Peran riwayat AI tidak valid.');
    }
    if (typeof rec.teks !== 'string' || rec.teks.includes('\0')) {
      throw new Error('Teks riwayat AI tidak valid.');
    }
    const teksBersih = rec.teks.trim();
    if (teksBersih) {
      riwayat.push({
        peran: rec.peran,
        teks: teksBersih.slice(0, 6000),
      });
    }
  }

  return { pesan: pesanBersih, riwayat };
}

const PESAN_OPERASI_VIRUS_BERJALAN =
  'Operasi pemindai virus lain masih berjalan. Tunggu sampai selesai.';
const TTL_CACHE_POHON_MS = 5 * 60 * 1000;

export function daftarHandlerIpc(ipcMain: IpcMainLike, deps: IpcServices): void {
  const controllerPerScope = new Map<ScopeOperasi, AbortController>();
  const promisePerScope = new Map<ScopeOperasi, Promise<unknown>>();
  const cachePohonDrive = new Map<string, { node: NodeStorage; disimpanPadaMs: number }>();
  let cacheStatusAdmin: StatusModeAdmin | null = null;
  let janjiModeAdminAktif: Promise<HasilRelaunchAdmin> | null = null;
  let operasiVirusAktif: OperasiVirusAktif | null = null;
  let hasilScanVirusTerakhir: HasilScanVirus | null = null;

  const ambilCachePohonValid = (driveRoot: string): NodeStorage | undefined => {
    const kunci = driveRoot.trim().toLowerCase();
    const entri = cachePohonDrive.get(kunci);
    if (!entri) {
      return undefined;
    }
    if (Date.now() - entri.disimpanPadaMs > TTL_CACHE_POHON_MS) {
      cachePohonDrive.delete(kunci);
      return undefined;
    }
    return entri.node;
  };

  const ambilStatusAdmin = async (): Promise<StatusModeAdmin> => {
    if (!cacheStatusAdmin) {
      cacheStatusAdmin = await deps.cekStatusAdmin();
    }
    return cacheStatusAdmin;
  };

  // Pisahkan controller per fitur dan tunggu tugas lama selesai agar cleanup tidak tumpang tindih
  const jalankanDenganAbort = async <T>(
    scope: ScopeOperasi,
    tugas: (controller: AbortController) => Promise<T>,
  ): Promise<T> => {
    const controllerLama = controllerPerScope.get(scope);
    const janjiLama = promisePerScope.get(scope);
    controllerLama?.abort();

    const controller = new AbortController();
    controllerPerScope.set(scope, controller);

    const signalAplikasi = deps.signalAplikasi;
    const tanganiTutupAplikasi = () => controller.abort();
    if (signalAplikasi) {
      if (signalAplikasi.aborted) {
        controller.abort();
      } else {
        signalAplikasi.addEventListener('abort', tanganiTutupAplikasi, { once: true });
      }
    }

    const eksekusi = (async () => {
      if (janjiLama) {
        await janjiLama.catch(() => {});
      }
      return await tugas(controller);
    })();

    promisePerScope.set(scope, eksekusi);

    try {
      return await eksekusi;
    } finally {
      signalAplikasi?.removeEventListener('abort', tanganiTutupAplikasi);
      if (controllerPerScope.get(scope) === controller) {
        controllerPerScope.delete(scope);
      }
      if (promisePerScope.get(scope) === eksekusi) {
        promisePerScope.delete(scope);
      }
    }
  };

  ipcMain.handle(CHANNEL_IPC.ambilStatusAwal, async (): Promise<StatusAwalAplikasi> => {
    const modeAdmin = await ambilStatusAdmin();
    let driveC: InfoDrive | null = null;

    try {
      const daftarDrive = await deps.daftarDriveLokal();
      driveC =
        daftarDrive.find((drive) => drive.huruf.toUpperCase() === 'C') ??
        daftarDrive[0] ??
        null;
    } catch {
      driveC = null;
    }

    return { modeAdmin, driveC };
  });

  const ambilUlangLock = () => {
    const berhasil = deps.reacquireSingleInstanceLock?.();
    if (berhasil === false) {
      console.warn('Gagal mengambil ulang single-instance lock setelah batal Mode Admin.');
    }
  };

  ipcMain.handle(CHANNEL_IPC.mintaModeAdmin, async (): Promise<HasilRelaunchAdmin> => {
    if (janjiModeAdminAktif) {
      return janjiModeAdminAktif;
    }
    // Mode Admin membuka ulang aplikasi sehingga operasi virus akan terputus di tengah jalan
    if (operasiVirusAktif) {
      return {
        status: 'gagal',
        pesan: 'Pemindai virus masih bekerja. Batalkan atau tunggu selesai sebelum mengaktifkan Mode Admin.',
      };
    }

    janjiModeAdminAktif = (async () => {
      try {
        const hasil = await deps.mintaModeAdmin();
        if (hasil.status !== 'diluncurkan') {
          ambilUlangLock();
        }
        return hasil;
      } catch (err) {
        ambilUlangLock();
        throw err;
      } finally {
        janjiModeAdminAktif = null;
      }
    })();

    return janjiModeAdminAktif;
  });

  ipcMain.handle(CHANNEL_IPC.batalkanOperasi, async (_event, rawScope?: unknown): Promise<void> => {
    if (rawScope === undefined) {
      for (const controller of controllerPerScope.values()) {
        controller.abort();
      }
      return;
    }
    if (
      rawScope !== 'cleaner' &&
      rawScope !== 'detektif' &&
      rawScope !== 'ai' &&
      rawScope !== 'virus'
    ) {
      throw new Error('Scope pembatalan operasi tidak valid.');
    }
    controllerPerScope.get(rawScope)?.abort();
  });

  ipcMain.handle(CHANNEL_IPC.scanSampah, async (event): Promise<RingkasanScanSampah> => {
    return jalankanDenganAbort('cleaner', async (controller) => {
      const statusAdmin = await ambilStatusAdmin();
      return deps.pindaiSemuaSampah({
        isAdmin: statusAdmin.isAdmin,
        signal: controller.signal,
        onProgress: (progress) => {
          if (!controller.signal.aborted) {
            kirimProgress(event, CHANNEL_IPC.progressScan, { ...progress, scope: 'cleaner' });
          }
        },
      });
    });
  });

  ipcMain.handle(
    CHANNEL_IPC.bersihkanSampah,
    async (event, rawKategoriIds): Promise<RingkasanBersihSampah> => {
      const kategoriIds = validasiKategoriIds(rawKategoriIds);
      return jalankanDenganAbort('cleaner', async (controller) => {
        const statusAdmin = await ambilStatusAdmin();
        try {
          return await deps.bersihkanKategoriTerpilih({
            kategoriIds,
            isAdmin: statusAdmin.isAdmin,
            signal: controller.signal,
            onProgress: (progress) => {
              if (!controller.signal.aborted) {
                kirimProgress(event, CHANNEL_IPC.progressBersih, { ...progress, scope: 'cleaner' });
              }
            },
          });
        } finally {
          cachePohonDrive.clear();
        }
      });
    },
  );

  ipcMain.handle(CHANNEL_IPC.daftarDrive, async (): Promise<InfoDrive[]> => {
    return deps.daftarDriveLokal();
  });

  ipcMain.handle(
    CHANNEL_IPC.scanDetektifStorage,
    async (event, rawDriveRoots): Promise<HasilDetektifStorage> => {
      const driveRoots = validasiDaftarDriveRoot(rawDriveRoots);
      return jalankanDenganAbort('detektif', async (controller) => {
        try {
          const daftarDrive = await deps.daftarDriveLokal().catch(() => [] as InfoDrive[]);

          const onProgress = (progress: ProgressScan) => {
            if (!controller.signal.aborted) {
              kirimProgress(event, CHANNEL_IPC.progressScan, { ...progress, scope: 'detektif' });
            }
          };

          const hasil = await pindaiMultiDriveStorage({
            driveRoots,
            daftarDrive,
            signal: controller.signal,
            onProgress,
            pindaiPohon: deps.pindaiPohonStorage,
            pindaiBiangKerok: deps.pindaiBiangKerokUmum,
          });

          if (!hasil.dibatalkan) {
            const sekarang = Date.now();
            if (driveRoots.length === 1) {
              cachePohonDrive.set(driveRoots[0].toLowerCase(), {
                node: hasil.pohonRoot,
                disimpanPadaMs: sekarang,
              });
            } else {
              for (const anak of hasil.pohonRoot.anak ?? []) {
                if (/^[a-zA-Z]:\\$/.test(anak.path)) {
                  cachePohonDrive.set(anak.path.toLowerCase(), {
                    node: anak,
                    disimpanPadaMs: sekarang,
                  });
                }
              }
            }
          }

          return hasil;
        } catch (err) {
          controller.abort();
          throw err;
        }
      });
    },
  );

  ipcMain.handle(CHANNEL_IPC.bukaExplorer, async (_event, rawTargetPath): Promise<void> => {
    const targetPath = validasiPathAbsolutLokal(rawTargetPath);
    await deps.bukaItemDiExplorer(targetPath);
  });

  ipcMain.handle(
    CHANNEL_IPC.pindahRecycleBin,
    async (_event, rawTargetPath): Promise<{ berhasil: boolean; alasan?: string }> => {
      const targetPath = validasiPathAbsolutLokal(rawTargetPath);
      const hasil = await deps.pindahItemKeRecycleBin(targetPath);
      if (hasil.berhasil) {
        const huruf = targetPath[0]?.toLowerCase();
        if (huruf && /[a-z]/.test(huruf)) {
          cachePohonDrive.delete(`${huruf}:\\`);
        } else {
          cachePohonDrive.clear();
        }
      }
      return hasil;
    },
  );

  ipcMain.handle(CHANNEL_IPC.ambilSnapshotRam, async () => {
    return deps.ambilSnapshotRam({
      selfPids: deps.ambilSelfPids?.(),
    });
  });

  ipcMain.handle(
    CHANNEL_IPC.tutupAplikasi,
    async (_event, rawPids, rawMode, rawNamaAplikasi): Promise<HasilTutupAplikasi> => {
      const { pids, mode, namaAplikasiDiharapkan } = validasiArgumenTutupAplikasi(
        rawPids,
        rawMode,
        rawNamaAplikasi,
      );
      return deps.tutupAplikasiAman({
        pids,
        mode,
        ...(namaAplikasiDiharapkan ? { namaAplikasiDiharapkan } : {}),
        selfPids: deps.ambilSelfPids?.(),
      });
    },
  );

  ipcMain.handle(CHANNEL_IPC.daftarStartup, async (): Promise<ItemStartup[]> => {
    const statusAdmin = await ambilStatusAdmin();
    return deps.daftarAplikasiStartup({ isAdmin: statusAdmin.isAdmin });
  });

  ipcMain.handle(
    CHANNEL_IPC.ubahStatusStartup,
    async (_event, rawPayload): Promise<{ berhasil: boolean; alasan?: string }> => {
      const payload = validasiPayloadStartup(rawPayload);
      const statusAdmin = await ambilStatusAdmin();
      return deps.ubahStatusStartup({
        ...payload,
        isAdmin: statusAdmin.isAdmin,
      });
    },
  );

  // Operasi virus kedua ditolak, bukan menggantikan yang lama, agar scan panjang tidak terputus
  const jalankanOperasiVirus = async <T>(
    operasi: OperasiVirusAktif,
    tugas: () => Promise<T>,
  ): Promise<T> => {
    if (operasiVirusAktif) {
      throw new Error(PESAN_OPERASI_VIRUS_BERJALAN);
    }
    operasiVirusAktif = operasi;
    try {
      return await tugas();
    } finally {
      operasiVirusAktif = null;
    }
  };

  ipcMain.handle(CHANNEL_IPC.virusStatus, async (): Promise<StatusPerlindungan> => {
    return deps.virusStatus();
  });

  // Dipakai halaman untuk memulihkan tampilan setelah jendela dimuat ulang
  const ambilKeadaanVirus = (): KeadaanOperasiVirus => ({
    aktif: operasiVirusAktif,
    hasilTerakhir: hasilScanVirusTerakhir,
  });
  ipcMain.handle(CHANNEL_IPC.virusOperasi, async () => ambilKeadaanVirus());

  ipcMain.handle(CHANNEL_IPC.virusDaftarAncaman, async (): Promise<ItemAncaman[]> => {
    return deps.virusDaftarAncaman();
  });

  ipcMain.handle(CHANNEL_IPC.virusPerbarui, async (): Promise<HasilPerbaruiVirus> => {
    return jalankanOperasiVirus({ jenis: 'perbarui', mulaiPadaMs: Date.now() }, () =>
      deps.virusPerbarui({ signal: deps.signalAplikasi }),
    );
  });

  // Dipakai menu Pemindai Virus dan asisten AI agar keduanya berbagi kunci dan status yang sama
  const jalankanScanVirus = (
    jenis: JenisScanVirus,
    signalPeminta?: AbortSignal,
  ): Promise<HasilScanVirus | null> => {
    const operasi: OperasiVirusAktif = { jenis: 'scan', jenisScan: jenis, mulaiPadaMs: null };
    return jalankanOperasiVirus(operasi, async () => {
      hasilScanVirusTerakhir = null;
      let targetFolder: string | undefined;
      if (jenis === 'folder') {
        const pilihan = await deps.virusPilihFolder();
        if (pilihan === null) {
          return null;
        }
        targetFolder = validasiPathAbsolutLokal(pilihan);
      }
      operasi.mulaiPadaMs = Date.now();
      return jalankanDenganAbort('virus', async (controller) => {
        const teruskanBatal = () => controller.abort();
        if (signalPeminta?.aborted) {
          teruskanBatal();
        }
        signalPeminta?.addEventListener('abort', teruskanBatal, { once: true });
        try {
          hasilScanVirusTerakhir = await deps.virusScan({
            jenis,
            ...(targetFolder ? { targetFolder } : {}),
            signal: controller.signal,
          });
          return hasilScanVirusTerakhir;
        } finally {
          signalPeminta?.removeEventListener('abort', teruskanBatal);
          // Defender dapat mengarantina file selama scan
          cachePohonDrive.clear();
        }
      });
    });
  };

  ipcMain.handle(
    CHANNEL_IPC.virusScan,
    async (_event, rawJenis): Promise<HasilScanVirus | null> =>
      jalankanScanVirus(validasiJenisScanVirus(rawJenis)),
  );

  ipcMain.handle(
    CHANNEL_IPC.virusTangani,
    async (_event, rawKonfirmasi): Promise<HasilTanganiAncaman> => {
      const dikonfirmasi = validasiKonfirmasiAncaman(rawKonfirmasi);
      return jalankanOperasiVirus({ jenis: 'tangani', mulaiPadaMs: Date.now() }, async () => {
        const statusAdmin = await ambilStatusAdmin();
        if (!statusAdmin.isAdmin) {
          throw new Error('Menangani ancaman membutuhkan Mode Admin.');
        }
        try {
          return await deps.virusTangani(dikonfirmasi);
        } finally {
          hasilScanVirusTerakhir = null;
          cachePohonDrive.clear();
        }
      });
    },
  );

  ipcMain.handle(CHANNEL_IPC.aiAmbilKonfig, async (): Promise<KonfigAiPublik> => {
    return deps.aiAmbilKonfig();
  });

  ipcMain.handle(
    CHANNEL_IPC.aiSimpanKonfig,
    async (_event, rawInput): Promise<KonfigAiPublik> => {
      const input = validasiInputSimpanKonfigAi(rawInput);
      return deps.aiSimpanKonfig(input);
    },
  );

  ipcMain.handle(CHANNEL_IPC.aiUjiKoneksi, async (): Promise<HasilUjiKoneksiAi> => {
    return deps.aiUjiKoneksi({ signal: deps.signalAplikasi });
  });

  ipcMain.handle(
    CHANNEL_IPC.aiKirimPesan,
    async (event, rawPayload): Promise<HasilPesanAi> => {
      const payload = validasiPayloadPesanAi(rawPayload);
      return jalankanDenganAbort('ai', async (controller) => {
        const statusAdmin = await ambilStatusAdmin();
        return deps.aiKirimPesan({
          pesan: payload.pesan,
          riwayat: payload.riwayat,
          isAdmin: statusAdmin.isAdmin,
          signal: controller.signal,
          onProgress: (progress) => {
            if (!controller.signal.aborted) {
              kirimProgress(event, CHANNEL_IPC.progressScan, { ...progress, scope: 'ai' });
            }
          },
          ambilCachePohonDrive: (driveRoot) => ambilCachePohonValid(driveRoot),
          virusKeadaan: ambilKeadaanVirus,
          virusScan: (jenis, signal) => jalankanScanVirus(jenis, signal),
          virusMulaiScanPenuh: () => {
            if (operasiVirusAktif) {
              throw new Error(PESAN_OPERASI_VIRUS_BERJALAN);
            }
            // Berjalan melewati umur percakapan; hasilnya dibaca lewat virus:operasi
            void jalankanScanVirus('penuh').catch((err) => {
              console.error('Scan penuh dari asisten AI gagal:', err);
            });
          },
        });
      });
    },
  );
}
