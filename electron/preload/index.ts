import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { CleandowsApi, ProgressScan } from '../../shared/types';
import { CHANNEL_IPC } from '../../shared/channelIpc';

const cleandowsApi: CleandowsApi = {
  ambilStatusAwal: () => ipcRenderer.invoke(CHANNEL_IPC.ambilStatusAwal),
  mintaModeAdmin: () => ipcRenderer.invoke(CHANNEL_IPC.mintaModeAdmin),
  batalkanOperasi: (scope) => ipcRenderer.invoke(CHANNEL_IPC.batalkanOperasi, scope),
  scanSampah: () => ipcRenderer.invoke(CHANNEL_IPC.scanSampah),
  bersihkanSampah: (kategoriIds) => ipcRenderer.invoke(CHANNEL_IPC.bersihkanSampah, kategoriIds),
  daftarDrive: () => ipcRenderer.invoke(CHANNEL_IPC.daftarDrive),
  scanDetektifStorage: (driveRoots) => ipcRenderer.invoke(CHANNEL_IPC.scanDetektifStorage, driveRoots),
  bukaDiExplorer: (targetPath) => ipcRenderer.invoke(CHANNEL_IPC.bukaExplorer, targetPath),
  pindahKeRecycleBin: (targetPath) => ipcRenderer.invoke(CHANNEL_IPC.pindahRecycleBin, targetPath),
  ambilSnapshotRam: () => ipcRenderer.invoke(CHANNEL_IPC.ambilSnapshotRam),
  tutupAplikasi: (pids, mode, namaAplikasi) =>
    ipcRenderer.invoke(CHANNEL_IPC.tutupAplikasi, pids, mode, namaAplikasi),
  daftarStartup: () => ipcRenderer.invoke(CHANNEL_IPC.daftarStartup),
  ubahStatusStartup: (opsi) => ipcRenderer.invoke(CHANNEL_IPC.ubahStatusStartup, opsi),
  aiAmbilKonfig: () => ipcRenderer.invoke(CHANNEL_IPC.aiAmbilKonfig),
  aiSimpanKonfig: (input) => ipcRenderer.invoke(CHANNEL_IPC.aiSimpanKonfig, input),
  aiUjiKoneksi: () => ipcRenderer.invoke(CHANNEL_IPC.aiUjiKoneksi),
  aiKirimPesan: (opsi) => ipcRenderer.invoke(CHANNEL_IPC.aiKirimPesan, opsi),
  virusStatus: () => ipcRenderer.invoke(CHANNEL_IPC.virusStatus),
  virusPerbarui: () => ipcRenderer.invoke(CHANNEL_IPC.virusPerbarui),
  virusScan: (jenis) => ipcRenderer.invoke(CHANNEL_IPC.virusScan, jenis),
  virusDaftarAncaman: () => ipcRenderer.invoke(CHANNEL_IPC.virusDaftarAncaman),
  virusTangani: (dikonfirmasi) => ipcRenderer.invoke(CHANNEL_IPC.virusTangani, dikonfirmasi),
  virusOperasi: () => ipcRenderer.invoke(CHANNEL_IPC.virusOperasi),
  onProgressScan: (callback) => {
    const listener = (_event: IpcRendererEvent, progress: ProgressScan) => {
      callback(progress);
    };
    ipcRenderer.on(CHANNEL_IPC.progressScan, listener);
    return () => {
      ipcRenderer.removeListener(CHANNEL_IPC.progressScan, listener);
    };
  },
  onProgressBersih: (callback) => {
    const listener = (_event: IpcRendererEvent, progress: ProgressScan) => {
      callback(progress);
    };
    ipcRenderer.on(CHANNEL_IPC.progressBersih, listener);
    return () => {
      ipcRenderer.removeListener(CHANNEL_IPC.progressBersih, listener);
    };
  },
};

contextBridge.exposeInMainWorld('cleandowsApi', cleandowsApi);
