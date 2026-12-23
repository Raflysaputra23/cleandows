import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, type OpenDialogOptions } from 'electron';
import {
  bukaItemDiExplorer,
  daftarDriveLokal,
  pindahItemKeRecycleBin,
  pindaiBiangKerokUmum,
  pindaiPohonStorage,
} from './detektifStorage';
import { kirimPesanAsistenAi, ujiKoneksiAi } from './asistenAi';
import {
  ambilKonfigAiInternal,
  ambilKonfigAiPublik,
  simpanKonfigAi,
} from './konfigAi';
import { cekStatusAdmin, mintaModeAdmin } from './modeAdmin';
import {
  ambilSnapshotRam,
  daftarAplikasiStartup,
  tutupAplikasiAman,
  ubahStatusStartup,
} from './monitorRamStartup';
import { bersihkanKategoriTerpilih } from './pembersihSampah';
import {
  ambilDaftarAncaman,
  ambilStatusPerlindungan,
  perbaruiDatabaseVirus,
  pindaiVirus,
  tanganiAncamanAktif,
} from './pemindaiVirus';
import { daftarHandlerIpc } from './registerIpc';
import { pindaiSemuaSampah } from './scannerSampah';

let jendelaUtama: BrowserWindow | null = null;
const batalAplikasi = new AbortController();

function validasiUrlDevServer(kandidat: string | undefined): string | undefined {
  if (!kandidat) {
    return undefined;
  }

  try {
    const url = new URL(kandidat.trim());
    const hostValid = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'http:' || !hostValid || url.username || url.password) {
      return undefined;
    }
    return url.toString();
  } catch {
    return undefined;
  }
}

function ambilDevServerUrl(): string | undefined {
  if (app.isPackaged) {
    return undefined;
  }

  const argDevUrl = process.argv.find((arg) => arg.startsWith('--dev-url='));
  const kandidat = argDevUrl
    ? argDevUrl.slice('--dev-url='.length)
    : process.env.VITE_DEV_SERVER_URL;
  return validasiUrlDevServer(kandidat);
}

function ambilSelfPids(): ReadonlySet<number> {
  return new Set([process.pid, ...app.getAppMetrics().map((metric) => metric.pid)]);
}

async function pilihFolderScanVirus(): Promise<string | null> {
  const opsi: OpenDialogOptions = {
    title: 'Pilih folder yang akan dipindai',
    buttonLabel: 'Pindai Folder Ini',
    properties: ['openDirectory', 'dontAddToRecent'],
  };
  const hasil = jendelaUtama
    ? await dialog.showOpenDialog(jendelaUtama, opsi)
    : await dialog.showOpenDialog(opsi);
  return hasil.canceled ? null : (hasil.filePaths[0] ?? null);
}

function ambilPathIconAplikasi(): string | undefined {
  const kandidat = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(__dirname, '../../build/icon.ico');
  return fs.existsSync(kandidat) ? kandidat : undefined;
}

function buatJendelaUtama(devServerUrl: string | undefined): BrowserWindow {
  const pathIcon = ambilPathIconAplikasi();
  const jendela = new BrowserWindow({
    width: 1120,
    height: 720,
    minWidth: 920,
    minHeight: 620,
    autoHideMenuBar: true,
    title: 'Cleandows',
    ...(pathIcon ? { icon: pathIcon } : {}),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const pathHtmlLokal = path.join(__dirname, '../../dist/index.html');
  const urlHtmlLokalNorm = pathToFileURL(pathHtmlLokal).href.toLowerCase();
  const originDevValid =
    !app.isPackaged && devServerUrl ? new URL(devServerUrl).origin : undefined;

  const apakahUrlAplikasiDiizinkan = (urlTujuan: string): boolean => {
    try {
      const target = new URL(urlTujuan);
      const cocokDev = Boolean(
        originDevValid &&
          target.protocol === 'http:' &&
          target.origin === originDevValid &&
          !target.username &&
          !target.password,
      );
      const targetTanpaHashQuery = `${target.protocol}//${target.host}${target.pathname}`.toLowerCase();
      const cocokFileLokal =
        target.protocol === 'file:' && targetTanpaHashQuery === urlHtmlLokalNorm;
      return cocokDev || cocokFileLokal;
    } catch {
      return false;
    }
  };

  jendela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // Blokir navigasi maupun redirect ke luar origin aplikasi atau file lokal selain bundle UI utama
  jendela.webContents.on('will-navigate', (event, urlTujuan) => {
    if (!apakahUrlAplikasiDiizinkan(urlTujuan)) {
      event.preventDefault();
    }
  });
  jendela.webContents.on('will-redirect', (event, urlTujuan) => {
    if (!apakahUrlAplikasiDiizinkan(urlTujuan)) {
      event.preventDefault();
    }
  });

  jendela.on('closed', () => {
    if (jendelaUtama === jendela) {
      jendelaUtama = null;
    }
  });

  if (!app.isPackaged && devServerUrl) {
    void jendela.loadURL(devServerUrl).catch((err) => {
      console.error('Gagal memuat URL server pengembangan:', err);
    });
  } else {
    void jendela.loadFile(pathHtmlLokal).catch((err) => {
      console.error('Gagal memuat berkas antarmuka utama:', err);
    });
  }

  return jendela;
}

const dapatLock = app.requestSingleInstanceLock();
if (!dapatLock) {
  app.quit();
} else {
  app.setAppUserModelId('com.rafly.cleandows');
  const devServerUrl = ambilDevServerUrl();

  app.on('second-instance', () => {
    if (!jendelaUtama) {
      return;
    }
    if (jendelaUtama.isMinimized()) {
      jendelaUtama.restore();
    }
    jendelaUtama.focus();
  });

  app.on('before-quit', () => {
    batalAplikasi.abort();
  });

  app.on('window-all-closed', () => {
    batalAplikasi.abort();
    app.quit();
  });

  void app
    .whenReady()
    .then(() => {
      daftarHandlerIpc(ipcMain, {
        cekStatusAdmin: () => cekStatusAdmin(),
        mintaModeAdmin: () =>
          mintaModeAdmin({
            isPackaged: app.isPackaged,
            execPath: process.execPath,
            appPath: app.getAppPath(),
            devServerUrl,
            releaseSingleInstanceLock: () => app.releaseSingleInstanceLock(),
            quit: () => app.quit(),
          }),
        reacquireSingleInstanceLock: () => app.requestSingleInstanceLock(),
        ambilSelfPids,
        signalAplikasi: batalAplikasi.signal,
        pindaiSemuaSampah: (opsi) => pindaiSemuaSampah(opsi),
        bersihkanKategoriTerpilih: (opsi) => bersihkanKategoriTerpilih(opsi),
        daftarDriveLokal: () => daftarDriveLokal(),
        pindaiBiangKerokUmum: (opsi) => pindaiBiangKerokUmum(opsi),
        pindaiPohonStorage: (opsi) => pindaiPohonStorage(opsi),
        bukaItemDiExplorer: (targetPath) => bukaItemDiExplorer(targetPath),
        pindahItemKeRecycleBin: (targetPath) => pindahItemKeRecycleBin(targetPath),
        ambilSnapshotRam: (opsi) => ambilSnapshotRam(opsi),
        tutupAplikasiAman: (opsi) => tutupAplikasiAman(opsi),
        daftarAplikasiStartup: (opsi) => daftarAplikasiStartup(opsi),
        ubahStatusStartup: (opsi) => ubahStatusStartup(opsi),
        virusStatus: () => ambilStatusPerlindungan(),
        virusPerbarui: (opsi) => perbaruiDatabaseVirus(opsi),
        virusPilihFolder: () => pilihFolderScanVirus(),
        virusScan: (opsi) => pindaiVirus(opsi),
        virusDaftarAncaman: () => ambilDaftarAncaman(),
        virusTangani: (dikonfirmasi) => tanganiAncamanAktif(dikonfirmasi),
        aiAmbilKonfig: () => ambilKonfigAiPublik(),
        aiSimpanKonfig: (input) => simpanKonfigAi(input),
        aiUjiKoneksi: (opsi) => ujiKoneksiAi({}, opsi?.signal),
        aiKirimPesan: (opsi) =>
          kirimPesanAsistenAi(
            {
              pesan: opsi.pesan,
              riwayat: opsi.riwayat,
              signal: opsi.signal,
              onProgress: opsi.onProgress,
            },
            {
              ambilKonfigInternal: () => ambilKonfigAiInternal(),
              isAdmin: opsi.isAdmin,
              pindaiSemuaSampah: (opsiScan) => pindaiSemuaSampah(opsiScan),
              daftarDriveLokal: () => daftarDriveLokal(),
              pindaiBiangKerokUmum: (opsiBiang) => pindaiBiangKerokUmum(opsiBiang),
              ambilCachePohonDrive: opsi.ambilCachePohonDrive,
              ambilSnapshotRam: () => ambilSnapshotRam({ selfPids: ambilSelfPids() }),
              daftarAplikasiStartup: (opsiStartup) => daftarAplikasiStartup(opsiStartup),
              virusStatus: () => ambilStatusPerlindungan(),
              virusDaftarAncaman: () => ambilDaftarAncaman(),
              virusKeadaan: opsi.virusKeadaan,
              virusScan: opsi.virusScan,
              virusMulaiScanPenuh: opsi.virusMulaiScanPenuh,
            },
          ),
      });

      jendelaUtama = buatJendelaUtama(devServerUrl);
    })
    .catch((err) => {
      console.error('Gagal menyiapkan aplikasi Cleandows:', err);
    });
}
