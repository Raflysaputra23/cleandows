import type {
  GrupProsesRam,
  HasilDetektifStorage,
  HasilRelaunchAdmin,
  HasilTutupAplikasi,
  InfoDrive,
  InfoRam,
  ItemStartup,
  KategoriSampahId,
  ProgressScan,
  RingkasanBersihSampah,
  RingkasanScanSampah,
  ScopeOperasi,
  StatusAwalAplikasi,
  StatusModeAdmin,
  SumberStartup,
} from '../../shared/types';
import { pindaiMultiDriveStorage } from './detektifStorage';

export const CHANNEL_IPC = {
  ambilStatusAwal: 'app:ambilStatusAwal',
  mintaModeAdmin: 'app:mintaModeAdmin',
  batalkanOperasi: 'app:batalkanOperasi',
  scanSampah: 'cleaner:scan',
  bersihkanSampah: 'cleaner:bersihkan',
  daftarDrive: 'detektif:daftarDrive',
  scanDetektifStorage: 'detektif:scan',
  bukaExplorer: 'detektif:bukaExplorer',
  pindahRecycleBin: 'detektif:pindahRecycleBin',
  ambilSnapshotRam: 'ram:ambilSnapshot',
  tutupAplikasi: 'ram:tutupAplikasi',
  daftarStartup: 'startup:daftar',
  ubahStatusStartup: 'startup:ubahStatus',
  progressScan: 'event:progressScan',
  progressBersih: 'event:progressBersih',
} as const;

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

export function daftarHandlerIpc(ipcMain: IpcMainLike, deps: IpcServices): void {
  const controllerPerScope = new Map<ScopeOperasi, AbortController>();
  const promisePerScope = new Map<ScopeOperasi, Promise<unknown>>();
  let cacheStatusAdmin: StatusModeAdmin | null = null;
  let janjiModeAdminAktif: Promise<HasilRelaunchAdmin> | null = null;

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
    if (rawScope !== 'cleaner' && rawScope !== 'detektif') {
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
        return deps.bersihkanKategoriTerpilih({
          kategoriIds,
          isAdmin: statusAdmin.isAdmin,
          signal: controller.signal,
          onProgress: (progress) => {
            if (!controller.signal.aborted) {
              kirimProgress(event, CHANNEL_IPC.progressBersih, { ...progress, scope: 'cleaner' });
            }
          },
        });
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

          return await pindaiMultiDriveStorage({
            driveRoots,
            daftarDrive,
            signal: controller.signal,
            onProgress,
            pindaiPohon: deps.pindaiPohonStorage,
            pindaiBiangKerok: deps.pindaiBiangKerokUmum,
          });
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
      return deps.pindahItemKeRecycleBin(targetPath);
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
}
