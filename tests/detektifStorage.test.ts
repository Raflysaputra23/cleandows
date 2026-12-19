import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExecFileRunner } from '../electron/main/jembatanWindows';
import type { EnvPaths } from '../electron/main/penjagaKeamananPath';
import type { HasilDetektifStorage, ProgressScan } from '../shared/types';
import {
  BATAS_INSTALLER_BESAR_BYTE,
  bukaItemDiExplorer,
  daftarDriveLokal,
  gabungkanHasilDetektifStorage,
  pindahItemKeRecycleBin,
  pindaiBiangKerokUmum,
  pindaiMultiDriveStorage,
  pindaiPohonStorage,
} from '../electron/main/detektifStorage';

const daftarTempDir: string[] = [];

function buatTempDirUji(awalan: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), awalan));
  daftarTempDir.push(dir);
  return dir;
}

function tulisFile(filePath: string, isi: string | Buffer): number {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const buffer = typeof isi === 'string' ? Buffer.from(isi, 'utf8') : isi;
  fs.writeFileSync(filePath, buffer);
  return buffer.byteLength;
}

async function buatFileUkuranCepat(filePath: string, ukuranByte: number): Promise<void> {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  await fs.promises.writeFile(filePath, '');
  await fs.promises.truncate(filePath, ukuranByte);
}

function buatEnvFixture(rootDir: string): EnvPaths {
  const userProfile = path.join(rootDir, 'Users', 'Rafly');
  const localAppData = path.join(userProfile, 'AppData', 'Local');
  const appData = path.join(userProfile, 'AppData', 'Roaming');
  const tempDir = path.join(localAppData, 'Temp');
  const windowsDir = path.join(rootDir, 'Windows');
  const programData = path.join(rootDir, 'ProgramData');

  return {
    userProfile,
    localAppData,
    appData,
    tempDir,
    windowsDir,
    programData,
    systemDrive: rootDir,
  };
}

afterEach(() => {
  while (daftarTempDir.length > 0) {
    const dir = daftarTempDir.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('detektifStorage', () => {
  it('memindai pohon storage dengan akurat, mengurutkan anak descending, dan mengabaikan NTFS junction tanpa double-counting', async () => {
    const rootDir = buatTempDirUji('cleandows-pohon-');
    const folderBesar = path.join(rootDir, 'Besar');
    const folderKecil = path.join(rootDir, 'Kecil');
    const folderDalam = path.join(folderBesar, 'Dalam');
    const targetLuar = path.join(rootDir, 'TargetAsli');

    const byteFileA = tulisFile(path.join(folderBesar, 'video.bin'), Buffer.alloc(1200, 1));
    const byteFileB = tulisFile(path.join(folderDalam, 'aset.pak'), Buffer.alloc(800, 2));
    const byteFileC = tulisFile(path.join(folderKecil, 'catatan.txt'), Buffer.alloc(150, 3));
    const byteTargetLuar = tulisFile(path.join(targetLuar, 'duplikat.dat'), Buffer.alloc(5000, 4));
    const byteRootFile = tulisFile(path.join(rootDir, 'root.log'), Buffer.alloc(300, 5));

    // Buat junction di dalam folderKecil menuju targetLuar untuk memastikan tidak dihitung dua kali
    const junctionPath = path.join(folderKecil, 'tautan-ke-luar');
    fs.symlinkSync(targetLuar, junctionPath, 'junction');

    const daftarProgress: number[] = [];
    const hasil = await pindaiPohonStorage({
      rootPath: rootDir,
      concurrency: 4,
      onProgress: (p) => {
        if (typeof p.terhitungByte === 'number') {
          daftarProgress.push(p.terhitungByte);
        }
      },
    });

    const totalSeharusnya = byteFileA + byteFileB + byteFileC + byteTargetLuar + byteRootFile;
    expect(hasil.apakahFolder).toBe(true);
    expect(hasil.aksesDitolak).toBe(false);
    expect(hasil.bolehPindahRecycleBin).toBe(false);
    expect(hasil.ukuranByte).toBe(totalSeharusnya);

    expect(hasil.anak).toBeDefined();
    const namaAnakRoot = hasil.anak!.map((item) => item.nama);
    expect(namaAnakRoot).toEqual(['TargetAsli', 'Besar', 'root.log', 'Kecil']);

    const nodeBesar = hasil.anak!.find((item) => item.nama === 'Besar');
    expect(nodeBesar?.ukuranByte).toBe(byteFileA + byteFileB);
    expect(nodeBesar?.bolehPindahRecycleBin).toBe(false);
    expect(nodeBesar?.anak?.map((item) => item.nama)).toEqual(['video.bin', 'Dalam']);

    const nodeKecil = hasil.anak!.find((item) => item.nama === 'Kecil');
    expect(nodeKecil?.ukuranByte).toBe(byteFileC);
    expect(nodeKecil?.anak?.some((item) => item.nama === 'tautan-ke-luar')).toBe(false);
    expect(daftarProgress.length).toBeGreaterThanOrEqual(1);
    expect(daftarProgress[daftarProgress.length - 1]).toBe(totalSeharusnya);
  });

  it('menandai folder yang melempar EACCES atau EPERM dengan aksesDitolak true dan ukuranByte 0', async () => {
    const rootDir = buatTempDirUji('cleandows-eacces-');
    const folderTerkunciA = path.join(rootDir, 'System Volume Information');
    const folderTerkunciB = path.join(rootDir, 'ProtectedFolder');
    const folderNormal = path.join(rootDir, 'Normal');

    fs.mkdirSync(folderTerkunciA, { recursive: true });
    fs.mkdirSync(folderTerkunciB, { recursive: true });
    const byteNormal = tulisFile(path.join(folderNormal, 'aman.bin'), Buffer.alloc(640, 7));

    const opendirMock: typeof fs.promises.opendir = async (dirPath, options) => {
      const target = String(dirPath);
      if (path.resolve(target) === path.resolve(folderTerkunciA)) {
        throw Object.assign(new Error('akses ditolak'), { code: 'EACCES' });
      }
      if (path.resolve(target) === path.resolve(folderTerkunciB)) {
        throw Object.assign(new Error('izin ditolak'), { code: 'EPERM' });
      }
      return fs.promises.opendir(dirPath, options);
    };

    const hasil = await pindaiPohonStorage({
      rootPath: rootDir,
      readdirImpl: opendirMock,
    });

    expect(hasil.ukuranByte).toBe(byteNormal);
    const nodeA = hasil.anak?.find((item) => item.nama === 'System Volume Information');
    const nodeB = hasil.anak?.find((item) => item.nama === 'ProtectedFolder');
    const nodeNormal = hasil.anak?.find((item) => item.nama === 'Normal');

    expect(nodeA).toMatchObject({
      apakahFolder: true,
      aksesDitolak: true,
      ukuranByte: 0,
      bolehPindahRecycleBin: false,
    });
    expect(nodeB).toMatchObject({
      apakahFolder: true,
      aksesDitolak: true,
      ukuranByte: 0,
      bolehPindahRecycleBin: false,
    });
    expect(nodeNormal?.aksesDitolak).toBe(false);
    expect(nodeNormal?.ukuranByte).toBe(byteNormal);
  });

  it('menandai bolehPindahRecycleBin false untuk folder serta file area sistem Windows dan true untuk file aman', async () => {
    const rootDir = buatTempDirUji('cleandows-guard-tree-');
    tulisFile(path.join(rootDir, 'Windows', 'notepad.exe'), 'win');
    tulisFile(path.join(rootDir, 'Program Files', 'App', 'app.dll'), 'pf');
    tulisFile(path.join(rootDir, 'ProgramData', 'Vendor', 'cache.db'), 'pd');
    tulisFile(path.join(rootDir, 'hiberfil.sys'), 'hiber');
    tulisFile(path.join(rootDir, 'FolderKerja', 'arsip.zip'), 'aman');

    const hasil = await pindaiPohonStorage({ rootPath: rootDir });

    const cariNode = (induk: typeof hasil, namaBagian: string): typeof hasil | undefined => {
      if (induk.nama === namaBagian) {
        return induk;
      }
      for (const anak of induk.anak ?? []) {
        const ketemu = cariNode(anak, namaBagian);
        if (ketemu) {
          return ketemu;
        }
      }
      return undefined;
    };

    expect(cariNode(hasil, 'notepad.exe')?.bolehPindahRecycleBin).toBe(false);
    expect(cariNode(hasil, 'app.dll')?.bolehPindahRecycleBin).toBe(false);
    expect(cariNode(hasil, 'cache.db')?.bolehPindahRecycleBin).toBe(false);
    expect(cariNode(hasil, 'hiberfil.sys')?.bolehPindahRecycleBin).toBe(false);
    expect(cariNode(hasil, 'FolderKerja')?.bolehPindahRecycleBin).toBe(false);
    expect(cariNode(hasil, 'arsip.zip')?.bolehPindahRecycleBin).toBe(true);
  });

  it('pindaiBiangKerokUmum mendeteksi file sistem baca-saja, top 5 AppData, dan installer Downloads > 50 MB', async () => {
    const rootDir = buatTempDirUji('cleandows-biang-kerok-');
    const envPaths = buatEnvFixture(rootDir);

    const byteHiber = tulisFile(path.join(rootDir, 'hiberfil.sys'), Buffer.alloc(1024, 1));
    const bytePage = tulisFile(path.join(rootDir, 'pagefile.sys'), Buffer.alloc(2048, 2));
    const byteSwap = tulisFile(path.join(rootDir, 'swapfile.sys'), Buffer.alloc(512, 3));
    const byteWinsxs =
      tulisFile(path.join(rootDir, 'Windows', 'WinSxS', 'comp1.dll'), Buffer.alloc(1500, 4)) +
      tulisFile(path.join(rootDir, 'Windows', 'WinSxS', 'sub', 'comp2.dll'), Buffer.alloc(500, 5));

    // Buat 4 subfolder di LocalAppData dan 3 subfolder di AppData Roaming
    tulisFile(path.join(envPaths.localAppData, 'LocalSatu', 'a.bin'), Buffer.alloc(900));
    tulisFile(path.join(envPaths.localAppData, 'LocalDua', 'b.bin'), Buffer.alloc(500));
    tulisFile(path.join(envPaths.localAppData, 'LocalTiga', 'c.bin'), Buffer.alloc(300));
    tulisFile(path.join(envPaths.localAppData, 'LocalKecil', 'd.bin'), Buffer.alloc(50));
    tulisFile(path.join(envPaths.appData, 'RoamingSatu', 'e.bin'), Buffer.alloc(1100));
    tulisFile(path.join(envPaths.appData, 'RoamingDua', 'f.bin'), Buffer.alloc(700));
    tulisFile(path.join(envPaths.appData, 'RoamingKecil', 'g.bin'), Buffer.alloc(100));

    const downloadsDir = path.join(envPaths.userProfile, 'Downloads');
    const ukuranIso = 60 * 1024 * 1024;
    const ukuranExe = 55 * 1024 * 1024;
    const ukuranZip = BATAS_INSTALLER_BESAR_BYTE + 1;
    const ukuranMsiTepat = BATAS_INSTALLER_BESAR_BYTE;

    await buatFileUkuranCepat(path.join(downloadsDir, 'ubuntu.ISO'), ukuranIso);
    await buatFileUkuranCepat(path.join(downloadsDir, 'setup-app.exe'), ukuranExe);
    await buatFileUkuranCepat(path.join(downloadsDir, 'paket.zip'), ukuranZip);
    await buatFileUkuranCepat(path.join(downloadsDir, 'tepat-batas.msi'), ukuranMsiTepat);
    await buatFileUkuranCepat(path.join(downloadsDir, 'skripsi-besar.pdf'), 80 * 1024 * 1024);
    await buatFileUkuranCepat(path.join(downloadsDir, 'laporan.docx'), 70 * 1024 * 1024);
    await buatFileUkuranCepat(path.join(downloadsDir, 'kecil.msix'), 10 * 1024 * 1024);

    const hasil = await pindaiBiangKerokUmum({
      driveRoot: rootDir,
      envPaths,
    });

    const mapSistem = new Map(hasil.fileSistem.map((item) => [item.nama, item]));
    expect(mapSistem.get('hiberfil.sys')).toMatchObject({
      ukuranByte: byteHiber,
      tersedia: true,
      aksesDitolak: false,
    });
    expect(mapSistem.get('pagefile.sys')?.ukuranByte).toBe(bytePage);
    expect(mapSistem.get('swapfile.sys')?.ukuranByte).toBe(byteSwap);
    expect(mapSistem.get('Windows\\WinSxS')?.ukuranByte).toBe(byteWinsxs);
    for (const item of hasil.fileSistem) {
      expect(item.penjelasan.trim().length).toBeGreaterThan(15);
    }

    expect(hasil.topAppData).toHaveLength(5);
    expect(hasil.topAppData.map((item) => item.nama)).toEqual([
      'RoamingSatu',
      'LocalSatu',
      'RoamingDua',
      'LocalDua',
      'LocalTiga',
    ]);
    for (const node of hasil.topAppData) {
      expect(node.apakahFolder).toBe(true);
      expect(node.bolehPindahRecycleBin).toBe(false);
    }

    expect(hasil.installerDownloads.map((item) => item.nama)).toEqual([
      'ubuntu.ISO',
      'setup-app.exe',
      'paket.zip',
    ]);
    expect(hasil.installerDownloads[0]).toMatchObject({
      ukuranByte: ukuranIso,
      ekstensi: '.iso',
      bolehPindahRecycleBin: true,
    });
    expect(hasil.installerDownloads[2].ukuranByte).toBe(ukuranZip);
  });

  it('bukaItemDiExplorer dan pindahItemKeRecycleBin menjaga keamanan path dan tidak pernah menghapus permanen', async () => {
    const rootDir = buatTempDirUji('cleandows-recycle-');
    const envPaths = buatEnvFixture(rootDir);

    const folderDownloads = path.join(envPaths.userProfile, 'Downloads');
    const fileAman = path.join(folderDownloads, 'installer-lama.exe');
    const fileDokumen = path.join(envPaths.userProfile, 'Documents', 'penting.docx');
    const fileSistem = path.join(rootDir, 'hiberfil.sys');
    const folderLuar = path.join(rootDir, 'Luar');
    const fileLuar = path.join(folderLuar, 'rahasia.txt');

    tulisFile(fileAman, 'exe-aman');
    tulisFile(fileDokumen, 'dokumen-penting');
    tulisFile(fileSistem, 'hiber-sistem');
    tulisFile(fileLuar, 'luar');

    const junctionDownloads = path.join(folderDownloads, 'pintasan-luar');
    fs.symlinkSync(folderLuar, junctionDownloads, 'junction');
    const fileLewatJunction = path.join(junctionDownloads, 'rahasia.txt');

    const showItemInFolder = vi.fn();
    await expect(bukaItemDiExplorer('   ', { showItemInFolder })).rejects.toThrow();
    await bukaItemDiExplorer(fileAman, { showItemInFolder });
    expect(showItemInFolder).toHaveBeenCalledWith(path.win32.resolve(fileAman));

    const trashItem = vi.fn<(p: string) => Promise<void>>().mockResolvedValue();

    const hasilFolder = await pindahItemKeRecycleBin(folderDownloads, {
      envPaths,
      shellApi: { trashItem },
    });
    expect(hasilFolder.berhasil).toBe(false);
    expect(hasilFolder.alasan).toBeTruthy();

    const hasilSistem = await pindahItemKeRecycleBin(fileSistem, {
      envPaths,
      shellApi: { trashItem },
    });
    expect(hasilSistem.berhasil).toBe(false);

    const hasilDokumen = await pindahItemKeRecycleBin(fileDokumen, {
      envPaths,
      shellApi: { trashItem },
    });
    expect(hasilDokumen.berhasil).toBe(false);

    const hasilJunction = await pindahItemKeRecycleBin(fileLewatJunction, {
      envPaths,
      shellApi: { trashItem },
    });
    expect(hasilJunction.berhasil).toBe(false);
    expect(trashItem).not.toHaveBeenCalled();

    const hasilAman = await pindahItemKeRecycleBin(fileAman, {
      envPaths,
      shellApi: { trashItem },
    });
    expect(hasilAman).toEqual({ berhasil: true });
    expect(trashItem).toHaveBeenCalledTimes(1);
    expect(trashItem).toHaveBeenCalledWith(path.win32.resolve(fileAman));
    expect(fs.existsSync(fileAman)).toBe(true);

    const hasilGagalTrash = await pindahItemKeRecycleBin(fileAman, {
      envPaths,
      shellApi: {
        trashItem: vi.fn().mockRejectedValue(new Error('file sedang digunakan')),
      },
    });
    expect(hasilGagalTrash.berhasil).toBe(false);
    expect(hasilGagalTrash.alasan).toContain('file sedang digunakan');
  });

  it('daftarDriveLokal menormalisasi output 1 drive dan N drive, serta signal abort menghentikan scan dengan aman', async () => {
    const runnerSatuDrive: ExecFileRunner = vi.fn().mockResolvedValue({
      stdout: JSON.stringify({
        huruf: 'C',
        root: 'C:\\',
        label: 'Windows',
        totalByte: 500_000_000_000,
        bebasByte: 120_000_000_000,
        terpakaiByte: 380_000_000_000,
      }),
      stderr: '',
    });

    const satuDrive = await daftarDriveLokal({ runner: runnerSatuDrive });
    expect(satuDrive).toEqual([
      {
        huruf: 'C',
        root: 'C:\\',
        label: 'Windows',
        totalByte: 500_000_000_000,
        terpakaiByte: 380_000_000_000,
        bebasByte: 120_000_000_000,
      },
    ]);

    const runnerBanyakDrive: ExecFileRunner = vi.fn().mockResolvedValue({
      stdout: JSON.stringify([
        {
          huruf: 'C',
          root: 'C:\\',
          label: 'OS',
          totalByte: 256_000,
          bebasByte: 56_000,
        },
        {
          huruf: 'D',
          root: 'D:\\',
          label: '',
          totalByte: 1_000_000,
          bebasByte: 400_000,
          terpakaiByte: 600_000,
        },
      ]),
      stderr: '',
    });

    const banyakDrive = await daftarDriveLokal({ runner: runnerBanyakDrive });
    expect(banyakDrive).toEqual([
      {
        huruf: 'C',
        root: 'C:\\',
        label: 'OS',
        totalByte: 256_000,
        terpakaiByte: 200_000,
        bebasByte: 56_000,
      },
      {
        huruf: 'D',
        root: 'D:\\',
        label: 'Local Disk',
        totalByte: 1_000_000,
        terpakaiByte: 600_000,
        bebasByte: 400_000,
      },
    ]);

    const rootDir = buatTempDirUji('cleandows-abort-storage-');
    const envPaths = buatEnvFixture(rootDir);
    tulisFile(path.join(rootDir, 'hiberfil.sys'), 'hiber');
    tulisFile(path.join(rootDir, 'Data', 'a.bin'), 'isi-a');

    const controller = new AbortController();
    controller.abort();

    const pohonDibatalkan = await pindaiPohonStorage({
      rootPath: rootDir,
      signal: controller.signal,
    });
    expect(pohonDibatalkan.ukuranByte).toBe(0);
    expect(pohonDibatalkan.anak).toEqual([]);

    const biangDibatalkan = await pindaiBiangKerokUmum({
      driveRoot: rootDir,
      envPaths,
      signal: controller.signal,
    });
    expect(biangDibatalkan.fileSistem).toEqual([]);
    expect(biangDibatalkan.topAppData).toEqual([]);
    expect(biangDibatalkan.installerDownloads).toEqual([]);
  });

  it('memeriksa tautan atau reparse pada cabang fallthrough stats.isDirectory dan cek root junction', async () => {
    const rootDir = buatTempDirUji('cleandows-fallthrough-storage-');
    const byteSah = tulisFile(path.join(rootDir, 'aman.bin'), Buffer.alloc(250, 1));
    const dirReparseSamar = path.join(rootDir, 'reparse-samar');
    tulisFile(path.join(dirReparseSamar, 'tidak-boleh-dihitung.bin'), Buffer.alloc(9000, 2));

    const rootNorm = path.win32.resolve(rootDir).toLowerCase();
    const targetNorm = path.win32.resolve(dirReparseSamar).toLowerCase();
    const opendirAsli = fs.promises.opendir.bind(fs.promises);
    const lstatAsli = fs.promises.lstat.bind(fs.promises);
    let hitunganLstatTarget = 0;

    const opendirMock = (async (dirPath: fs.PathLike, options?: fs.OpenDirOptions) => {
      const dirNorm = path.win32.resolve(String(dirPath)).toLowerCase();
      if (dirNorm === targetNorm) {
        throw new Error('Tidak boleh membuka folder reparse');
      }
      if (dirNorm === rootNorm) {
        const daftarEntri = [
          { name: 'aman.bin', isDirectory: () => false, isSymbolicLink: () => false },
          { name: 'reparse-samar', isDirectory: () => false, isSymbolicLink: () => false },
        ] as unknown as fs.Dirent[];
        return {
          async *[Symbol.asyncIterator]() {
            for (const entri of daftarEntri) {
              yield entri;
            }
          },
          close: async () => {},
        } as unknown as fs.Dir;
      }
      return opendirAsli(dirPath, options);
    }) as typeof fs.promises.opendir;

    const lstatMock = (async (target: fs.PathLike, opts?: fs.StatOptions) => {
      const cekNorm = path.win32.resolve(String(target)).toLowerCase();
      if (cekNorm === targetNorm) {
        hitunganLstatTarget += 1;
        const statsAsli = await lstatAsli(target, opts as undefined);
        if (hitunganLstatTarget >= 2) {
          return Object.assign(Object.create(Object.getPrototypeOf(statsAsli)), statsAsli, {
            isDirectory: () => true,
            isSymbolicLink: () => true,
            isFile: () => false,
          });
        }
        return statsAsli;
      }
      return lstatAsli(target, opts as undefined);
    }) as typeof fs.promises.lstat;

    const hasil = await pindaiPohonStorage({
      rootPath: rootDir,
      opendirImpl: opendirMock,
      lstatImpl: lstatMock,
    });

    expect(hasil.ukuranByte).toBe(byteSah);
    expect(hasil.anak?.map((item) => item.nama)).toEqual(['aman.bin']);
    expect(hitunganLstatTarget).toBe(2);

    // Pastikan root yang merupakan junction nyata juga langsung dilewati
    const targetAsliRoot = path.join(rootDir, 'TargetAsliRoot');
    tulisFile(path.join(targetAsliRoot, 'rahasia.bin'), Buffer.alloc(1000, 3));
    const junctionRoot = path.join(rootDir, 'JunctionRoot');
    fs.symlinkSync(targetAsliRoot, junctionRoot, 'junction');

    const hasilRootJunction = await pindaiPohonStorage({ rootPath: junctionRoot });
    expect(hasilRootJunction.ukuranByte).toBe(0);
    expect(hasilRootJunction.anak).toEqual([]);
  });

  it('menolak path root kosong, mengandung null-byte, atau UNC pada pindaiPohonStorage dan pindaiBiangKerokUmum', async () => {
    const daftarInputTidakSah = [
      '',
      '   ',
      'C:\\folder\0rahasia',
      '\\\\server\\share',
      '//server/share',
      '\\/server/share',
      '/\\server/share',
    ];

    for (const inputTidakSah of daftarInputTidakSah) {
      await expect(pindaiPohonStorage({ rootPath: inputTidakSah })).rejects.toThrow();
      await expect(pindaiBiangKerokUmum({ driveRoot: inputTidakSah })).rejects.toThrow();
    }
  });

  it('menghitung persen progres dinamis dan memakai ulang pohonTerpindai tanpa memindai AppData ganda', async () => {
    const rootDir = buatTempDirUji('cleandows-progress-reuse-');
    const envPaths = buatEnvFixture(rootDir);
    const cacheLamaPath = path.join(envPaths.localAppData, 'Docker', 'cache.bin');
    const byteDocker = tulisFile(cacheLamaPath, Buffer.alloc(4096, 7));
    const byteLain = tulisFile(path.join(rootDir, 'DataLain', 'arsip.dat'), Buffer.alloc(4096, 9));
    const totalTerpakai = byteDocker + byteLain;

    const daftarPersen: number[] = [];
    const pohonRoot = await pindaiPohonStorage({
      rootPath: rootDir,
      totalTerpakaiDriveByte: totalTerpakai,
      envPaths,
      onProgress: (p) => {
        if (typeof p.persen === 'number') {
          daftarPersen.push(p.persen);
        }
      },
    });

    expect(daftarPersen.length).toBeGreaterThanOrEqual(2);
    expect(daftarPersen[0]).toBeGreaterThanOrEqual(2);
    expect(daftarPersen[daftarPersen.length - 1]).toBe(92);

    // Hapus file fisik setelah pohon terpindai untuk memastikan pindaiBiangKerokUmum memakai ulang pohonTerpindai
    fs.rmSync(cacheLamaPath, { force: true });

    const daftarPersenBiangKerok: number[] = [];
    const biangKerok = await pindaiBiangKerokUmum({
      driveRoot: rootDir,
      envPaths,
      pohonTerpindai: pohonRoot,
      onProgress: (p) => {
        if (typeof p.persen === 'number') {
          daftarPersenBiangKerok.push(p.persen);
        }
      },
    });

    expect(biangKerok.topAppData[0]?.nama).toBe('Docker');
    expect(biangKerok.topAppData[0]?.ukuranByte).toBe(byteDocker);
    expect(daftarPersenBiangKerok).toContain(100);
  });

  it('tidak membocorkan AppData maupun Downloads milik drive lain saat memindai drive terpisah', async () => {
    const rootUji = buatTempDirUji('cleandows-lintas-drive-');
    const driveC = path.join(rootUji, 'DriveC');
    const driveD = path.join(rootUji, 'DriveD');
    const envDiC = buatEnvFixture(driveC);

    tulisFile(path.join(envDiC.localAppData, 'MuMuPlayer', 'disk.vdi'), Buffer.alloc(4096, 1));
    await buatFileUkuranCepat(
      path.join(envDiC.userProfile, 'Downloads', 'installer-besar.exe'),
      BATAS_INSTALLER_BESAR_BYTE + 1024,
    );
    tulisFile(path.join(driveD, 'DataKuliah', 'video.mp4'), Buffer.alloc(2048, 2));

    const hasilD = await pindaiBiangKerokUmum({
      driveRoot: driveD,
      envPaths: envDiC,
    });

    expect(hasilD.topAppData).toEqual([]);
    expect(hasilD.installerDownloads).toEqual([]);
    expect(hasilD.appDataDiDriveLain).toBeTruthy();
    expect(hasilD.downloadsDiDriveLain).toBeTruthy();
  });

  it('gabungkanHasilDetektifStorage menyusun pohon gabungan Opsi 1, menyaring file sistem yang ada, serta menjaga batas Top 5 AppData', () => {
    const hasil = gabungkanHasilDetektifStorage(
      [
        {
          driveRoot: 'C:\\',
          pohonRoot: {
            nama: 'C:\\',
            path: 'C:\\',
            ukuranByte: 3000,
            apakahFolder: true,
            aksesDitolak: false,
            bolehPindahRecycleBin: false,
            anak: [],
          },
          biangKerok: {
            fileSistem: [
              {
                nama: 'pagefile.sys',
                path: 'C:\\pagefile.sys',
                ukuranByte: 2048,
                penjelasan: 'Memori virtual',
                tersedia: true,
                aksesDitolak: false,
              },
              {
                nama: 'swapfile.sys',
                path: 'C:\\swapfile.sys',
                ukuranByte: 0,
                penjelasan: 'Swap file',
                tersedia: false,
                aksesDitolak: false,
              },
            ],
            topAppData: [
              {
                nama: 'App1',
                path: 'C:\\Users\\Rafly\\AppData\\Local\\App1',
                ukuranByte: 500,
                apakahFolder: true,
                aksesDitolak: false,
                bolehPindahRecycleBin: false,
              },
              {
                nama: 'App2',
                path: 'C:\\Users\\Rafly\\AppData\\Local\\App2',
                ukuranByte: 900,
                apakahFolder: true,
                aksesDitolak: false,
                bolehPindahRecycleBin: false,
              },
            ],
            installerDownloads: [
              {
                nama: 'setup.exe',
                path: 'C:\\Users\\Rafly\\Downloads\\setup.exe',
                ukuranByte: 60_000_000,
                ekstensi: '.exe',
                diubahPadaMs: 1000,
                bolehPindahRecycleBin: true,
              },
            ],
          },
        },
        {
          driveRoot: 'D:\\',
          pohonRoot: {
            nama: 'D:\\',
            path: 'D:\\',
            ukuranByte: 8000,
            apakahFolder: true,
            aksesDitolak: false,
            bolehPindahRecycleBin: false,
            anak: [],
          },
          biangKerok: {
            fileSistem: [
              {
                nama: 'hiberfil.sys',
                path: 'D:\\hiberfil.sys',
                ukuranByte: 0,
                penjelasan: 'Hibernate',
                tersedia: false,
                aksesDitolak: false,
              },
            ],
            topAppData: [],
            installerDownloads: [],
            appDataDiDriveLain: 'C:\\',
            downloadsDiDriveLain: 'C:\\',
          },
        },
      ],
      ['C:\\', 'D:\\'],
      false,
    );

    expect(hasil.driveRoot).toBe('C:\\, D:\\');
    expect(hasil.driveRoots).toEqual(['C:\\', 'D:\\']);
    expect(hasil.pohonRoot.nama).toBe('Semua Drive Terpilih (C:, D:)');
    expect(hasil.pohonRoot.path).toBe('MULTI_DRIVE::C:\\|D:\\');
    expect(hasil.pohonRoot.ukuranByte).toBe(11_000);
    expect(hasil.pohonRoot.anak?.map((item) => item.nama)).toEqual(['D:\\', 'C:\\']);
    expect(hasil.biangKerok.fileSistem.map((item) => item.path)).toEqual(['C:\\pagefile.sys']);
    expect(hasil.biangKerok.topAppData.map((item) => item.nama)).toEqual(['App2', 'App1']);
    expect(hasil.biangKerok.installerDownloads).toHaveLength(1);
    expect(hasil.biangKerok.appDataDiDriveLain).toBeUndefined();
    expect(hasil.biangKerok.downloadsDiDriveLain).toBeUndefined();
  });

  it('pindaiMultiDriveStorage memindai beberapa drive berurutan, menggabungkan progres monotonik, menjaga proteksi lintas-drive, dan mendukung pembatalan', async () => {
    const rootUji = buatTempDirUji('cleandows-multi-drive-');
    const driveC = path.join(rootUji, 'DriveC');
    const driveD = path.join(rootUji, 'DriveD');
    const driveE = path.join(rootUji, 'DriveE');
    const envDiC = buatEnvFixture(driveC);

    const byteHiber = tulisFile(path.join(driveC, 'hiberfil.sys'), Buffer.alloc(1024, 1));
    const byteAppData = tulisFile(
      path.join(envDiC.localAppData, 'Docker', 'cache.bin'),
      Buffer.alloc(4096, 2),
    );
    const byteInstaller = BATAS_INSTALLER_BESAR_BYTE + 2048;
    await buatFileUkuranCepat(
      path.join(envDiC.userProfile, 'Downloads', 'installer.exe'),
      byteInstaller,
    );
    const byteDriveD = tulisFile(path.join(driveD, 'Kuliah', 'rekaman.mp4'), Buffer.alloc(3072, 3));
    tulisFile(path.join(driveE, 'Arsip', 'cadangan.tar'), Buffer.alloc(2048, 4));

    const daftarProgress: ProgressScan[] = [];
    const hasilGabungan = await pindaiMultiDriveStorage({
      driveRoots: [driveC, driveD],
      daftarDrive: [
        {
          huruf: 'C',
          root: driveC,
          label: 'OS',
          totalByte: 200_000_000,
          terpakaiByte: byteHiber + byteAppData + byteInstaller,
          bebasByte: 100_000_000,
        },
        {
          huruf: 'D',
          root: driveD,
          label: 'Data',
          totalByte: 200_000_000,
          terpakaiByte: byteDriveD,
          bebasByte: 199_000_000,
        },
      ],
      onProgress: (p) => daftarProgress.push(p),
      pindaiBiangKerok: (opsi) =>
        pindaiBiangKerokUmum({
          ...opsi,
          envPaths: envDiC,
        }),
    });

    expect(hasilGabungan.dibatalkan).toBe(false);
    expect(hasilGabungan.driveRoots).toEqual([driveC, driveD]);
    expect(hasilGabungan.pohonRoot.ukuranByte).toBe(
      byteHiber + byteAppData + byteInstaller + byteDriveD,
    );
    expect(hasilGabungan.pohonRoot.anak).toHaveLength(2);
    expect(hasilGabungan.biangKerok.fileSistem.map((f) => f.nama)).toEqual(['hiberfil.sys']);
    expect(hasilGabungan.biangKerok.topAppData[0]?.nama).toBe('Docker');
    expect(hasilGabungan.biangKerok.installerDownloads[0]?.nama).toBe('installer.exe');
    expect(hasilGabungan.biangKerok.appDataDiDriveLain).toBeUndefined();
    expect(hasilGabungan.biangKerok.downloadsDiDriveLain).toBeUndefined();

    expect(daftarProgress.some((p) => p.labelAktif.startsWith(`[Drive 1/2 - ${driveC}]`))).toBe(true);
    expect(daftarProgress.some((p) => p.labelAktif.startsWith(`[Drive 2/2 - ${driveD}]`))).toBe(true);
    const daftarPersen = daftarProgress
      .map((p) => p.persen)
      .filter((n): n is number => typeof n === 'number');
    expect(daftarPersen[daftarPersen.length - 1]).toBe(100);
    for (let i = 1; i < daftarPersen.length; i += 1) {
      expect(daftarPersen[i]).toBeGreaterThanOrEqual(daftarPersen[i - 1]);
    }
    const progresDrive2 = daftarProgress.filter((p) =>
      p.labelAktif.startsWith(`[Drive 2/2 - ${driveD}]`),
    );
    expect(
      progresDrive2.every(
        (p) => (p.terhitungByte ?? 0) >= byteHiber + byteAppData + byteInstaller,
      ),
    ).toBe(true);

    // Drive D + Drive E tanpa Drive C tetap memblokir pembacaan AppData/Downloads di C
    const hasilNonOs = await pindaiMultiDriveStorage({
      driveRoots: [driveD, driveE],
      pindaiBiangKerok: (opsi) =>
        pindaiBiangKerokUmum({
          ...opsi,
          envPaths: envDiC,
        }),
    });
    expect(hasilNonOs.biangKerok.fileSistem).toEqual([]);
    expect(hasilNonOs.biangKerok.topAppData).toEqual([]);
    expect(hasilNonOs.biangKerok.installerDownloads).toEqual([]);
    expect(hasilNonOs.biangKerok.appDataDiDriveLain).toBeTruthy();
    expect(hasilNonOs.biangKerok.downloadsDiDriveLain).toBeTruthy();

    // Pembatalan di tengah drive ke-1 tidak lanjut ke drive ke-2 dan tetap mengembalikan hasil parsial
    const controllerBatal = new AbortController();
    const pohonDipanggilUntuk: string[] = [];
    const hasilBatal = await pindaiMultiDriveStorage({
      driveRoots: [driveC, driveD],
      signal: controllerBatal.signal,
      pindaiPohon: async (opsi) => {
        pohonDipanggilUntuk.push(opsi.rootPath);
        controllerBatal.abort();
        return {
          nama: opsi.rootPath,
          path: opsi.rootPath,
          ukuranByte: 512,
          apakahFolder: true,
          aksesDitolak: false,
          bolehPindahRecycleBin: false,
          anak: [],
        };
      },
      pindaiBiangKerok: async (): Promise<HasilDetektifStorage['biangKerok']> => ({
        fileSistem: [],
        topAppData: [],
        installerDownloads: [],
      }),
    });

    expect(pohonDipanggilUntuk).toEqual([driveC]);
    expect(hasilBatal.dibatalkan).toBe(true);
    expect(hasilBatal.pohonRoot.anak).toHaveLength(1);
    expect(hasilBatal.pohonRoot.ukuranByte).toBe(512);
  });

  it('tidak menampilkan catatan AppData/Downloads di drive lain saat drive tersebut ikut dipilih namun dibatalkan sebelum dipindai, serta menjaga persen progres tetap monotonik pada partisi tanpa ukuran terpakai', async () => {
    const hasilParsialDenganC = gabungkanHasilDetektifStorage(
      [
        {
          driveRoot: 'D:\\',
          pohonRoot: {
            nama: 'D:\\',
            path: 'D:\\',
            ukuranByte: 2048,
            apakahFolder: true,
            aksesDitolak: false,
            bolehPindahRecycleBin: false,
            anak: [],
          },
          biangKerok: {
            fileSistem: [],
            topAppData: [],
            installerDownloads: [],
            appDataDiDriveLain: 'C:\\',
            downloadsDiDriveLain: 'C:\\',
          },
        },
      ],
      ['D:\\', 'C:\\'],
      true,
    );

    expect(hasilParsialDenganC.biangKerok.appDataDiDriveLain).toBeUndefined();
    expect(hasilParsialDenganC.biangKerok.downloadsDiDriveLain).toBeUndefined();

    const hasilTanpaC = gabungkanHasilDetektifStorage(
      [
        {
          driveRoot: 'D:\\',
          pohonRoot: {
            nama: 'D:\\',
            path: 'D:\\',
            ukuranByte: 2048,
            apakahFolder: true,
            aksesDitolak: false,
            bolehPindahRecycleBin: false,
            anak: [],
          },
          biangKerok: {
            fileSistem: [],
            topAppData: [],
            installerDownloads: [],
            appDataDiDriveLain: 'C:\\',
            downloadsDiDriveLain: 'C:\\',
          },
        },
      ],
      ['D:\\', 'E:\\'],
      true,
    );

    expect(hasilTanpaC.biangKerok.appDataDiDriveLain).toBe('C:\\');
    expect(hasilTanpaC.biangKerok.downloadsDiDriveLain).toBe('C:\\');

    const progresTercatat: ProgressScan[] = [];
    await pindaiMultiDriveStorage({
      driveRoots: ['C:\\', 'D:\\'],
      onProgress: (p) => progresTercatat.push(p),
      pindaiPohon: async (opsi) => {
        if (opsi.rootPath === 'C:\\') {
          opsi.onProgress?.({
            tahap: 'pohon-storage',
            labelAktif: 'C:\\Users',
            persen: 80,
            terhitungByte: 4000,
          });
          opsi.onProgress?.({
            tahap: 'pohon-storage',
            labelAktif: 'C:\\',
            persen: 92,
            terhitungByte: 5000,
          });
          return {
            nama: 'C:\\',
            path: 'C:\\',
            ukuranByte: 5000,
            apakahFolder: true,
            aksesDitolak: false,
            bolehPindahRecycleBin: false,
            anak: [],
          };
        }

        // Simulasikan drive kosong atau metadata kapasitas tidak tersedia sehingga persen undefined
        opsi.onProgress?.({
          tahap: 'pohon-storage',
          labelAktif: 'D:\\Kosong',
          terhitungByte: 0,
        });
        return {
          nama: 'D:\\',
          path: 'D:\\',
          ukuranByte: 0,
          apakahFolder: true,
          aksesDitolak: false,
          bolehPindahRecycleBin: false,
          anak: [],
        };
      },
      pindaiBiangKerok: async (opsi): Promise<HasilDetektifStorage['biangKerok']> => {
        opsi.onProgress?.({
          tahap: 'biang-kerok',
          labelAktif: 'Menyelesaikan...',
          persen: 100,
        });
        return { fileSistem: [], topAppData: [], installerDownloads: [] };
      },
    });

    expect(progresTercatat.length).toBeGreaterThanOrEqual(4);
    expect(progresTercatat.every((p) => typeof p.persen === 'number')).toBe(true);
    for (let i = 1; i < progresTercatat.length; i += 1) {
      expect(progresTercatat[i].persen!).toBeGreaterThanOrEqual(progresTercatat[i - 1].persen!);
    }
    const eventDriveKosong = progresTercatat.find((p) => p.labelAktif.includes('D:\\Kosong'));
    expect(eventDriveKosong?.persen).toBeGreaterThanOrEqual(50);
    expect(progresTercatat[progresTercatat.length - 1].persen).toBe(100);
  });
});
