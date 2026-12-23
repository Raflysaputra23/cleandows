import dns from 'node:dns';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type {
  GrupProsesRam,
  HasilDetektifStorage,
  HasilPesanAi,
  HasilScanKategori,
  HasilScanVirus,
  HasilUjiKoneksiAi,
  InfoDrive,
  InfoRam,
  ItemAncaman,
  ItemFolderUsulanAi,
  ItemRekomendasiCleanerAi,
  ItemRekomendasiRecycleBinAi,
  ItemStartup,
  KategoriSampahId,
  KeadaanOperasiVirus,
  KodeErrorAi,
  NodeStorage,
  PesanRiwayatAi,
  ProgressScan,
  RingkasanScanSampah,
  SaranStrukturFolderAi,
  StatusPerlindungan,
} from '../../shared/types';
import { formatByte } from '../../shared/formatUkuran';
import {
  ambilKonfigAiInternal,
  BASE_URL_GEMINI,
  cekIpTerlarangSsrf,
  sanitasiPesanErrorAi,
  type KonfigAiInternal,
} from './konfigAi';
import {
  ambilEnvPathsWindows,
  apakahAdaIndukTautan,
  apakahTautanAtauReparse,
  bolehPindahKeRecycleBin,
  normalisasiPathWindows,
  type EnvPaths,
} from './penjagaKeamananPath';

const TIMEOUT_REQUEST_DEFAULT_MS = 45_000;
const TIMEOUT_BIANG_KEROK_DEFAULT_MS = 8_000;
const MAKS_PUTARAN_TOOL = 4;
const MAKS_PANGGILAN_TOOL = 6;
const MAKS_PANGGILAN_PRESENTASI = 2;
const MAKS_RIWAYAT_PESAN = 12;
const MAKS_BODY_RESPON_BYTE = 4 * 1024 * 1024;
const MAKS_ENTRI_PER_FOLDER = 80;
const MAKS_ENTRI_TOTAL_INSPEKSI = 150;
const BATAS_KANDIDAT_BESAR_BYTE = 50 * 1024 * 1024;
const POLA_DRIVE_ROOT_LOKAL = /^[a-zA-Z]:[\\/]?$/;
const POLA_PATH_ABSOLUT_LOKAL = /^[a-zA-Z]:[\\/]/;
const POLA_SEGMEN_TRAVERSAL = /(?:^|[\\/])\.\.(?:[\\/]|$)/;
const POLA_KARAKTER_KONTROL = /[\u0000-\u001f]/;

const SEGMEN_SENSITIF_AI = new Set([
  '.ssh',
  '.aws',
  '.gnupg',
  '.gpg',
  '.kube',
  '.docker',
  '.git',
  '.svn',
  '.hg',
  '.azure',
  '.gcloud',
  '.config',
]);

const EKSTENSI_SENSITIF_AI = new Set([
  '.key',
  '.pem',
  '.pfx',
  '.p12',
  '.kdbx',
  '.ppk',
  '.jks',
  '.keystore',
  '.crt',
  '.cer',
  '.der',
]);

const EKSTENSI_KANDIDAT_NON_DOKUMEN = new Set([
  '.exe',
  '.msi',
  '.msix',
  '.iso',
  '.img',
  '.zip',
  '.rar',
  '.7z',
  '.cab',
  '.log',
  '.tmp',
  '.bak',
  '.dmp',
]);

const PROMPT_SISTEM_CLEANDOWS = [
  'Anda adalah Asisten Pembersih Pintar resmi di dalam aplikasi desktop Windows bernama Cleandows.',
  'Tugas Anda HANYA membantu pengguna seputar Cleandows:',
  '1. Menganalisis sampah sistem & developer cache aman yang boleh dihapus vs tidak boleh dihapus.',
  '2. Menganalisis kapasitas drive, folder AppData besar, dan file installer/arsip besar.',
  '3. Memberikan saran struktur folder yang rapi (sifatnya baca-saja; Anda tidak pernah memindahkan file).',
  '4. Menganalisis penggunaan RAM dan program Startup beserta cara penggunaan fitur Cleaner, Detektif Storage, RAM & Startup, dan Mode Admin di Cleandows.',
  '5. Menjelaskan dan menjalankan fitur Pemindai Virus.',
  '',
  'Pengetahuan fitur Pemindai Virus:',
  '- Menu "Pemindai Virus" memeriksa virus, malware, trojan, dan ransomware memakai Microsoft Defender bawaan Windows. Cleandows tidak punya mesin antivirus sendiri. Scan tetap jalan offline memakai database terakhir.',
  '- Scan Cepat: lokasi yang paling sering dipakai malware, biasanya beberapa menit. Scan Penuh: drive internal, bisa berjam-jam. Pilih Folder: satu folder pilihan pengguna, cocok untuk Downloads atau flashdisk.',
  '- Halamannya juga menampilkan status perlindungan real-time, umur database virus, tombol "Perbarui Database", tombol "Batalkan", dan riwayat ancaman Defender.',
  '- Arti hasil: bersih = tidak ada ancaman terdeteksi pada area yang dipindai; ancaman-ditangani = ditemukan dan sudah tidak aktif; ancaman-aktif = perlu ditangani; perlu-diperiksa = pernah diizinkan, gagal ditangani, atau statusnya tidak jelas; dibatalkan = belum selesai; gagal = hasil tidak dapat dipastikan.',
  '- Defender dapat mengarantina temuan secara otomatis. Ancaman aktif ditangani pengguna lewat tombol "Tangani Semua Ancaman Aktif" di menu Pemindai Virus dalam Mode Admin. Anda tidak bisa menghapus, mengarantina, mengizinkan, atau memulihkan ancaman.',
  '- Batasan: lokasi yang dikecualikan di Windows Security tidak ikut dipindai, tidak ada pemindai yang mengenali semua malware, scan tidak dapat memulihkan file yang sudah dienkripsi ransomware, dan scan tidak tersedia bila Defender nonaktif karena antivirus lain.',
  '',
  'Aturan ketat:',
  '- Panggil "jalankan_scan_virus" hanya bila pengguna meminta pemindaian virus. Bila jenisnya tidak disebut, pakai "cepat". Untuk pertanyaan status, riwayat, atau penjelasan, pakai "status_pemindai_virus" atau jawab langsung tanpa memindai.',
  '- Sampaikan hasil scan persis sesuai status dari tool. JANGAN menyebut komputer aman atau bersih bila statusnya bukan "bersih", dan jangan pernah menjanjikan 100% bebas virus.',
  '- Jawab selalu dalam bahasa Indonesia yang ringkas, jelas, dan sopan.',
  '- TOLAK dengan sopan pertanyaan yang berada di luar topik Cleandows / pembersihan, penataan & keamanan virus komputer Windows (misalnya resep masakan, politik, koding proyek pribadi, PR sekolah, dll.).',
  '- JANGAN pernah menebak nama kategori, ukuran file, atau path file yang tidak muncul di output alat (tool). Selalu panggil tool baca-saja yang relevan sebelum memberi rekomendasi.',
  '- Saat memberikan rekomendasi Cleaner, Recycle Bin, atau saran struktur folder, panggil tool "sajikan_rekomendasi_cleandows" agar UI menampilkan kartu interaktif. Pengguna tetap yang meninjau & mengonfirmasi eksekusi.',
  '- Jangan pernah menyarankan penghapusan file sistem inti Windows (hiberfil.sys, pagefile.sys, WinSxS), folder AppData secara langsung, dokumen pribadi, atau file kredensial.',
].join('\n');

export interface AsistenAiDeps {
  ambilKonfigInternal?: () => Promise<KonfigAiInternal>;
  fetchImpl?: typeof fetch;
  lookupHost?: (hostname: string) => Promise<string[]>;
  envPaths?: EnvPaths;
  isAdmin?: boolean;
  pindaiSemuaSampah?: (opsi: {
    isAdmin: boolean;
    signal?: AbortSignal;
    onProgress?: (p: ProgressScan) => void;
  }) => Promise<RingkasanScanSampah>;
  daftarDriveLokal?: () => Promise<InfoDrive[]>;
  pindaiBiangKerokUmum?: (opsi: {
    driveRoot: string;
    pohonTerpindai?: NodeStorage;
    signal?: AbortSignal;
    onProgress?: (p: ProgressScan) => void;
  }) => Promise<HasilDetektifStorage['biangKerok']>;
  ambilCachePohonDrive?: (driveRoot: string) => NodeStorage | undefined;
  ambilSnapshotRam?: () => Promise<{ infoRam: InfoRam; daftarGrup: GrupProsesRam[] }>;
  daftarAplikasiStartup?: (opsi: { isAdmin: boolean }) => Promise<ItemStartup[]>;
  virusStatus?: () => Promise<StatusPerlindungan>;
  virusDaftarAncaman?: () => Promise<ItemAncaman[]>;
  virusKeadaan?: () => KeadaanOperasiVirus;
  /** Menunggu scan selesai; null bila pengguna menutup dialog pemilihan folder. */
  virusScan?: (jenis: 'cepat' | 'folder', signal: AbortSignal) => Promise<HasilScanVirus | null>;
  virusMulaiScanPenuh?: () => void;
  timeoutRequestMs?: number;
  timeoutBiangKerokMs?: number;
}

export interface KandidatFileTercatat {
  fileId: string;
  nama: string;
  pathAsli: string;
  pathSamaran: string;
  ukuranByte: number;
}

export interface RingkasanFolderInspeksi {
  pathSamaran: string;
  subfolder: Array<{ nama: string; pathSamaran: string }>;
  totalFileLangsung: number;
  totalByteLangsung: number;
  rekapEkstensi: Array<{ ekstensi: string; jumlah: number; totalByte: number }>;
}

export interface HasilInspeksiStrukturFolder {
  targetPathSamaran: string;
  folder: RingkasanFolderInspeksi[];
  kandidatFileBesar: KandidatFileTercatat[];
  terpotongBatas: boolean;
}

interface KonteksSesiAi {
  envPaths: EnvPaths;
  isAdmin: boolean;
  hasilScanCleaner?: RingkasanScanSampah;
  kandidatById: Map<string, KandidatFileTercatat>;
  kandidatByPathNorm: Map<string, KandidatFileTercatat>;
  urutanKandidat: number;
  toolDipanggil: string[];
  topikVirusDibahas: boolean;
  sudahMintaScanVirus?: boolean;
  hasilScanVirus?: HasilScanVirus;
  scanVirusBerjalan?: boolean;
  rekomendasiFinal?: {
    teksJawaban?: string;
    rekomendasiCleaner?: ItemRekomendasiCleanerAi[];
    rekomendasiRecycleBin?: ItemRekomendasiRecycleBinAi[];
    saranStrukturFolder?: SaranStrukturFolderAi;
  };
}

interface RekomendasiMentahAi {
  teksJawaban?: unknown;
  rekomendasiCleaner?: unknown;
  rekomendasiRecycleBin?: unknown;
  saranStrukturFolder?: unknown;
}

export function samarkanPathUntukLlm(targetPath: string, envPaths: EnvPaths): string {
  const bersih = targetPath.trim();
  if (!bersih) {
    return bersih;
  }

  const targetNorm = normalisasiPathWindows(bersih);
  const profileNorm = normalisasiPathWindows(envPaths.userProfile);
  if (!targetNorm || !profileNorm) {
    return bersih;
  }

  if (targetNorm === profileNorm) {
    return '<USER_PROFILE>';
  }

  const prefix = profileNorm.endsWith('\\') ? profileNorm : `${profileNorm}\\`;
  if (targetNorm.startsWith(prefix)) {
    const resolved = path.win32.resolve(bersih);
    const sisa = resolved.slice(prefix.length);
    return sisa ? `<USER_PROFILE>\\${sisa}` : '<USER_PROFILE>';
  }

  return bersih;
}

export function kembalikanPathDariLlm(targetPath: string, envPaths: EnvPaths): string {
  const bersih = targetPath.trim();
  if (!bersih) {
    return bersih;
  }

  const bawah = bersih.toLowerCase();
  const profileResolved = path.win32.resolve(envPaths.userProfile);
  if (bawah === '<user_profile>') {
    return profileResolved;
  }
  if (bawah.startsWith('<user_profile>\\') || bawah.startsWith('<user_profile>/')) {
    const sisa = bersih.slice('<USER_PROFILE>'.length + 1);
    if (POLA_SEGMEN_TRAVERSAL.test(sisa)) {
      throw new Error('Path target harus berupa path absolut Windows lokal tanpa traversal.');
    }
    return path.win32.join(profileResolved, sisa);
  }
  return bersih;
}

function escapeRegexLiteral(teks: string): string {
  return teks.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function samarkanTeksUntukLlm(teks: string, envPaths: EnvPaths): string {
  const profile = path.win32.resolve(envPaths.userProfile);
  if (!profile) {
    return teks;
  }
  const pola = Array.from(
    new Set([profile, profile.replace(/\\/g, '/'), profile.replace(/\\/g, '\\\\')]),
  )
    .filter(Boolean)
    .map(escapeRegexLiteral)
    .join('|');
  if (!pola) {
    return teks;
  }
  return teks.replace(new RegExp(pola, 'gi'), '<USER_PROFILE>');
}

async function ambilRealpathAman(targetPath: string): Promise<string | null> {
  try {
    return await fs.promises.realpath(targetPath);
  } catch {
    return null;
  }
}

function apakahSegmenSensitif(targetNorm: string): boolean {
  const segmenList = targetNorm.split('\\').filter(Boolean);
  for (let i = 0; i < segmenList.length; i += 1) {
    if (SEGMEN_SENSITIF_AI.has(segmenList[i]) || (i > 0 && segmenList[i].startsWith('.'))) {
      return true;
    }
  }
  const namaFile = path.win32.basename(targetNorm);
  if (namaFile.startsWith('.')) {
    return true;
  }
  const ekstensi = path.win32.extname(namaFile);
  if (EKSTENSI_SENSITIF_AI.has(ekstensi)) {
    return true;
  }
  return false;
}

function daftarIndukAppData(envPaths: EnvPaths): string[] {
  const kandidat = [
    path.win32.join(envPaths.userProfile, 'AppData'),
    envPaths.localAppData,
    envPaths.appData,
    path.win32.join(envPaths.userProfile, 'AppData', 'LocalLow'),
  ];
  return Array.from(new Set(kandidat.map((item) => normalisasiPathWindows(item)).filter(Boolean)));
}

function apakahSamaAtauDalam(indukNorm: string, targetNorm: string): boolean {
  if (!indukNorm || !targetNorm) {
    return false;
  }
  if (targetNorm === indukNorm) {
    return true;
  }
  const prefix = indukNorm.endsWith('\\') ? indukNorm : `${indukNorm}\\`;
  return targetNorm.startsWith(prefix);
}

function apakahDiDalamAppData(targetNorm: string, envPaths: EnvPaths): boolean {
  for (const induk of daftarIndukAppData(envPaths)) {
    if (apakahSamaAtauDalam(induk, targetNorm)) {
      return true;
    }
  }
  return false;
}

function apakahFolderPribadiAtauOneDrive(dirPath: string, envPaths: EnvPaths): boolean {
  const dirNorm = normalisasiPathWindows(dirPath);
  if (!dirNorm) {
    return true;
  }

  const folderPribadi = ['Documents', 'Desktop', 'Pictures', 'Videos', 'Music'].map((nama) =>
    normalisasiPathWindows(path.win32.join(envPaths.userProfile, nama)),
  );
  for (const folder of folderPribadi) {
    if (folder && apakahSamaAtauDalam(folder, dirNorm)) {
      return true;
    }
  }

  for (const od of envPaths.oneDriveDirs ?? []) {
    const odNorm = normalisasiPathWindows(od);
    if (odNorm && apakahSamaAtauDalam(odNorm, dirNorm)) {
      return true;
    }
  }

  return false;
}

function apakahUncAtauPerangkat(targetPath: string, normPath?: string): boolean {
  const cek = (nilai: string) => nilai.trim().replace(/\//g, '\\').startsWith('\\\\');
  return cek(targetPath) || (normPath ? cek(normPath) : false);
}

function apakahAreaTerlarangInspeksi(dirPath: string, envPaths: EnvPaths): boolean {
  if (!dirPath || apakahUncAtauPerangkat(dirPath)) {
    return true;
  }

  const dirNorm = normalisasiPathWindows(dirPath);
  if (!dirNorm || apakahUncAtauPerangkat(dirPath, dirNorm)) {
    return true;
  }

  if (apakahDiDalamAppData(dirNorm, envPaths) || apakahSegmenSensitif(dirNorm)) {
    return true;
  }

  const profileNorm = normalisasiPathWindows(envPaths.userProfile);
  const indukProfilNorm = profileNorm
    ? normalisasiPathWindows(path.win32.dirname(envPaths.userProfile))
    : '';
  if (
    indukProfilNorm &&
    !/^[a-z]:\\$/.test(indukProfilNorm) &&
    (dirNorm === indukProfilNorm ||
      (dirNorm.startsWith(`${indukProfilNorm}\\`) &&
        profileNorm !== '' &&
        !apakahSamaAtauDalam(profileNorm, dirNorm)))
  ) {
    return true;
  }

  const namaBase = path.win32.basename(dirNorm);
  if (namaBase === 'ntuser.dat' || namaBase === 'usrclass.dat' || namaBase.startsWith('ntuser.dat.')) {
    return true;
  }

  const akarSystem = /^[a-z]:/i.exec(normalisasiPathWindows(envPaths.systemDrive))?.[0] ?? 'c:';
  const cocokDriveTarget = /^([a-z]:\\)/.exec(dirNorm);
  const akarTarget = cocokDriveTarget ? cocokDriveTarget[1] : 'c:\\';

  const daftarSistem = [
    'c:\\windows',
    'c:\\program files',
    'c:\\program files (x86)',
    'c:\\programdata',
    normalisasiPathWindows(envPaths.windowsDir),
    normalisasiPathWindows(envPaths.programData),
    normalisasiPathWindows(path.win32.join(`${akarSystem}\\`, 'Program Files')),
    normalisasiPathWindows(path.win32.join(`${akarSystem}\\`, 'Program Files (x86)')),
    normalisasiPathWindows(path.win32.join(`${akarSystem}\\`, '$Recycle.Bin')),
    normalisasiPathWindows(path.win32.join(`${akarSystem}\\`, 'System Volume Information')),
    normalisasiPathWindows(path.win32.join(akarTarget, 'Windows')),
    normalisasiPathWindows(path.win32.join(akarTarget, 'Program Files')),
    normalisasiPathWindows(path.win32.join(akarTarget, 'Program Files (x86)')),
    normalisasiPathWindows(path.win32.join(akarTarget, 'ProgramData')),
    normalisasiPathWindows(path.win32.join(akarTarget, '$Recycle.Bin')),
    normalisasiPathWindows(path.win32.join(akarTarget, 'System Volume Information')),
    normalisasiPathWindows(path.win32.join(akarTarget, 'Boot')),
    normalisasiPathWindows(path.win32.join(akarTarget, 'Recovery')),
    normalisasiPathWindows(path.win32.join(akarTarget, 'EFI')),
  ].filter(Boolean);

  for (const prefix of daftarSistem) {
    if (apakahSamaAtauDalam(prefix, dirNorm)) {
      return true;
    }
  }

  return false;
}

export async function bolehDirekomendasikanAiRecycleBin(
  targetPath: string,
  envPaths: EnvPaths = ambilEnvPathsWindows(),
): Promise<{ boleh: boolean; alasan?: string }> {
  const hasilDasar = await bolehPindahKeRecycleBin(targetPath, envPaths);
  if (!hasilDasar.boleh) {
    return hasilDasar;
  }

  const realPath = await ambilRealpathAman(targetPath.trim());
  if (!realPath) {
    return { boleh: false, alasan: 'Berkas tidak ditemukan atau tidak dapat diverifikasi.' };
  }

  const targetNorm = normalisasiPathWindows(targetPath);
  const realNorm = normalisasiPathWindows(realPath);
  if (!targetNorm || !realNorm) {
    return { boleh: false, alasan: 'Path target tidak valid.' };
  }

  if (apakahDiDalamAppData(targetNorm, envPaths) || apakahDiDalamAppData(realNorm, envPaths)) {
    return {
      boleh: false,
      alasan: 'File di dalam folder AppData aplikasi tidak diizinkan dihapus lewat rekomendasi AI.',
    };
  }

  const profileNorm = normalisasiPathWindows(envPaths.userProfile);
  const indukNorm = normalisasiPathWindows(path.win32.dirname(path.win32.resolve(targetPath.trim())));
  const indukRealNorm = normalisasiPathWindows(path.win32.dirname(realPath));
  if (profileNorm && (indukNorm === profileNorm || indukRealNorm === profileNorm)) {
    return {
      boleh: false,
      alasan: 'File di direktori utama profil pengguna dilindungi dari penghapusan otomatis.',
    };
  }

  if (apakahSegmenSensitif(targetNorm) || apakahSegmenSensitif(realNorm)) {
    return {
      boleh: false,
      alasan: 'File konfigurasi tersembunyi, repositori, atau kredensial tidak boleh dihapus.',
    };
  }

  return { boleh: true };
}

function validasiPathAbsolutLokal(raw: unknown): string {
  if (typeof raw !== 'string' || POLA_KARAKTER_KONTROL.test(raw)) {
    throw new Error('Path target harus berupa path absolut Windows lokal.');
  }
  let bersih = raw.trim();
  if (POLA_DRIVE_ROOT_LOKAL.test(bersih)) {
    bersih = `${bersih[0].toUpperCase()}:\\`;
  }
  if (
    !bersih ||
    bersih.replace(/\//g, '\\').startsWith('\\\\') ||
    !POLA_PATH_ABSOLUT_LOKAL.test(bersih) ||
    POLA_SEGMEN_TRAVERSAL.test(bersih) ||
    bersih.indexOf(':', 2) !== -1
  ) {
    throw new Error('Path target harus berupa path absolut Windows lokal tanpa traversal.');
  }
  return path.win32.resolve(bersih);
}

export async function inspeksiStrukturFolderAman(opsi: {
  targetPath: string;
  kedalamanMaks?: number;
  envPaths?: EnvPaths;
  signal?: AbortSignal;
}): Promise<HasilInspeksiStrukturFolder> {
  const envPaths = opsi.envPaths ?? ambilEnvPathsWindows();
  const pathDipulihkan = kembalikanPathDariLlm(opsi.targetPath, envPaths);
  const targetSiap = validasiPathAbsolutLokal(pathDipulihkan);

  if (apakahAreaTerlarangInspeksi(targetSiap, envPaths)) {
    throw new Error('Folder sistem Windows, AppData, dan folder kredensial tidak dapat diinspeksi.');
  }

  if (
    (await apakahTautanAtauReparse(targetSiap)) ||
    (await apakahAdaIndukTautan(targetSiap))
  ) {
    throw new Error('Folder tautan (NTFS junction/symlink) dilewati demi keamanan.');
  }

  const statsTarget = await fs.promises.lstat(targetSiap);
  if (!statsTarget.isDirectory()) {
    throw new Error('Target inspeksi harus berupa folder.');
  }

  const targetReal = await fs.promises.realpath(targetSiap);
  if (apakahAreaTerlarangInspeksi(targetReal, envPaths)) {
    throw new Error('Folder sistem Windows, AppData, dan folder kredensial tidak dapat diinspeksi.');
  }

  const kedalamanMaks = Math.min(2, Math.max(1, Math.floor(opsi.kedalamanMaks ?? 2)));
  const antrean: Array<{ dirPath: string; kedalaman: number }> = [
    { dirPath: targetReal, kedalaman: 1 },
  ];
  const folderHasil: RingkasanFolderInspeksi[] = [];
  const kandidatMentah: Array<{
    nama: string;
    pathAsli: string;
    pathSamaran: string;
    ukuranByte: number;
  }> = [];
  let totalEntri = 0;
  let terpotongBatas = false;

  while (antrean.length > 0) {
    if (opsi.signal?.aborted) {
      break;
    }
    if (totalEntri >= MAKS_ENTRI_TOTAL_INSPEKSI) {
      terpotongBatas = true;
      break;
    }

    const saatIni = antrean.shift()!;
    let dir: fs.Dir;
    try {
      dir = await fs.promises.opendir(saatIni.dirPath);
    } catch {
      continue;
    }

    const daftarSubfolder: Array<{ nama: string; pathSamaran: string }> = [];
    const petaEkstensi = new Map<string, { jumlah: number; totalByte: number }>();
    let totalFileLangsung = 0;
    let totalByteLangsung = 0;
    let hitunganDiFolder = 0;
    const adalahAreaPribadi = apakahFolderPribadiAtauOneDrive(saatIni.dirPath, envPaths);

    try {
      for await (const entri of dir) {
        if (opsi.signal?.aborted) {
          break;
        }
        if (hitunganDiFolder >= MAKS_ENTRI_PER_FOLDER || totalEntri >= MAKS_ENTRI_TOTAL_INSPEKSI) {
          terpotongBatas = true;
          break;
        }

        if (entri.isSymbolicLink()) {
          continue;
        }

        const fullPath = path.win32.join(saatIni.dirPath, entri.name);
        hitunganDiFolder += 1;
        totalEntri += 1;

        let stats: fs.Stats;
        try {
          stats = await fs.promises.lstat(fullPath);
        } catch {
          continue;
        }

        if (stats.isSymbolicLink()) {
          continue;
        }

        if (stats.isDirectory()) {
          if (apakahAreaTerlarangInspeksi(fullPath, envPaths)) {
            continue;
          }
          if (await apakahTautanAtauReparse(fullPath)) {
            continue;
          }
          const subReal = await ambilRealpathAman(fullPath);
          if (!subReal || apakahAreaTerlarangInspeksi(subReal, envPaths)) {
            continue;
          }

          const pathSamaranSub = samarkanPathUntukLlm(subReal, envPaths);
          daftarSubfolder.push({
            nama: pathSamaranSub === '<USER_PROFILE>' ? '<USER_PROFILE>' : entri.name,
            pathSamaran: pathSamaranSub,
          });

          if (saatIni.kedalaman < kedalamanMaks) {
            antrean.push({ dirPath: subReal, kedalaman: saatIni.kedalaman + 1 });
          }
          continue;
        }

        if (!stats.isFile()) {
          continue;
        }

        totalFileLangsung += 1;
        totalByteLangsung += stats.size;
        const eks = path.win32.extname(entri.name).toLowerCase() || '(tanpa-ekstensi)';
        const lama = petaEkstensi.get(eks) ?? { jumlah: 0, totalByte: 0 };
        lama.jumlah += 1;
        lama.totalByte += stats.size;
        petaEkstensi.set(eks, lama);

        // Hanya kumpulkan nama file non-dokumen berukuran besar di luar folder pribadi
        if (
          !adalahAreaPribadi &&
          stats.size > BATAS_KANDIDAT_BESAR_BYTE &&
          EKSTENSI_KANDIDAT_NON_DOKUMEN.has(eks)
        ) {
          const cekBoleh = await bolehDirekomendasikanAiRecycleBin(fullPath, envPaths);
          if (cekBoleh.boleh) {
            kandidatMentah.push({
              nama: entri.name,
              pathAsli: fullPath,
              pathSamaran: samarkanPathUntukLlm(fullPath, envPaths),
              ukuranByte: stats.size,
            });
          }
        }
      }
    } catch {
      // Abaikan entri yang tidak dapat dibaca selama inspeksi metadata
    } finally {
      await dir.close().catch(() => {});
    }

    const rekapEkstensi = Array.from(petaEkstensi.entries())
      .map(([ekstensi, info]) => ({
        ekstensi,
        jumlah: info.jumlah,
        totalByte: info.totalByte,
      }))
      .sort((a, b) => b.totalByte - a.totalByte)
      .slice(0, 8);

    folderHasil.push({
      pathSamaran: samarkanPathUntukLlm(saatIni.dirPath, envPaths),
      subfolder: daftarSubfolder.sort((a, b) => a.nama.localeCompare(b.nama)).slice(0, 30),
      totalFileLangsung,
      totalByteLangsung,
      rekapEkstensi,
    });
  }

  kandidatMentah.sort((a, b) => b.ukuranByte - a.ukuranByte);
  const kandidatTerbatas = kandidatMentah.slice(0, 25).map((item, indeks) => ({
    fileId: `INSPEKSI_${indeks + 1}`,
    nama: item.nama,
    pathAsli: item.pathAsli,
    pathSamaran: item.pathSamaran,
    ukuranByte: item.ukuranByte,
  }));

  return {
    targetPathSamaran: samarkanPathUntukLlm(targetReal, envPaths),
    folder: folderHasil,
    kandidatFileBesar: kandidatTerbatas,
    terpotongBatas,
  };
}

function daftarkanKandidatFile(
  konteks: KonteksSesiAi,
  nama: string,
  pathAsli: string,
  ukuranByte: number,
): KandidatFileTercatat {
  const norm = normalisasiPathWindows(pathAsli);
  const sudahAda = konteks.kandidatByPathNorm.get(norm);
  if (sudahAda) {
    return sudahAda;
  }

  konteks.urutanKandidat += 1;
  const item: KandidatFileTercatat = {
    fileId: `FILE_${String(konteks.urutanKandidat).padStart(2, '0')}`,
    nama,
    pathAsli: path.win32.resolve(pathAsli),
    pathSamaran: samarkanPathUntukLlm(pathAsli, konteks.envPaths),
    ukuranByte,
  };
  konteks.kandidatById.set(item.fileId, item);
  konteks.kandidatByPathNorm.set(norm, item);
  return item;
}

function buatDeklarasiTools() {
  return [
    {
      name: 'pindai_sampah_cleaner',
      description:
        'Memindai seluruh 18 kategori sampah Cleandows (area user, area sistem, dan dev cache) untuk mengetahui kategori, ukuran byte, jumlah file, dan status kunci admin.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
    {
      name: 'daftar_drive_lokal',
      description:
        'Mengambil daftar drive lokal Windows yang tersedia beserta total kapasitas, terpakai, dan ruang bebasnya.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
    {
      name: 'ringkasan_biang_kerok',
      description:
        'Menganalisis penumpuk kapasitas pada suatu drive root lokal (misalnya C:\\ atau D:\\): file memori sistem besar, Top 5 AppData, dan installer/arsip > 50 MB di Downloads.',
      parameters: {
        type: 'object',
        properties: {
          driveRoot: {
            type: 'string',
            description: 'Huruf drive root lokal Windows, misalnya "C:\\" atau "D:\\".',
          },
        },
        required: ['driveRoot'],
      },
    },
    {
      name: 'inspeksi_struktur_folder',
      description:
        'Memeriksa metadata struktur subfolder dan rekap ekstensi ukuran file pada folder tertentu secara baca-saja (aman, tidak membaca isi file maupun dokumen pribadi).',
      parameters: {
        type: 'object',
        properties: {
          targetPath: {
            type: 'string',
            description: 'Path folder absolut Windows, misalnya "D:\\" atau "D:\\Kuliah".',
          },
          kedalamanMaks: {
            type: 'number',
            description: 'Kedalaman inspeksi antara 1 sampai 2 (bawaan 2).',
          },
        },
        required: ['targetPath'],
      },
    },
    {
      name: 'ringkasan_ram_startup',
      description:
        'Mengambil penggunaan RAM saat ini beserta daftar aplikasi teratas pemakai RAM dan daftar program startup Windows.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
    {
      name: 'status_pemindai_virus',
      description:
        'Membaca status perlindungan Microsoft Defender, umur database virus, scan yang sedang berjalan, hasil scan terakhir, dan riwayat ancaman. Tidak menjalankan scan.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
    {
      name: 'jalankan_scan_virus',
      description:
        'Menjalankan scan virus Microsoft Defender. Hanya panggil bila pengguna meminta pemindaian virus. "cepat" ditunggu sampai selesai, "folder" membuka dialog agar pengguna memilih folder, "penuh" berjalan di latar belakang karena bisa berjam-jam.',
      parameters: {
        type: 'object',
        properties: {
          jenis: { type: 'string', enum: ['cepat', 'penuh', 'folder'] },
        },
        required: ['jenis'],
      },
    },
    {
      name: 'sajikan_rekomendasi_cleandows',
      description:
        'Menyajikan kartu rekomendasi terstruktur ke antarmuka Cleandows (daftar Cleaner, daftar file ke Recycle Bin berdasarkan fileId dari output tool, dan saran struktur folder baca-saja).',
      parameters: {
        type: 'object',
        properties: {
          teksJawaban: {
            type: 'string',
            description: 'Ringkasan penjelasan singkat dalam bahasa Indonesia untuk pengguna.',
          },
          rekomendasiCleaner: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                kategoriId: { type: 'string' },
                status: { type: 'string', enum: ['rekomendasi', 'opsional', 'jangan-hapus'] },
                alasan: { type: 'string' },
              },
              required: ['kategoriId', 'status', 'alasan'],
            },
          },
          rekomendasiRecycleBin: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                fileId: { type: 'string' },
                path: { type: 'string' },
                status: { type: 'string', enum: ['rekomendasi', 'jangan-hapus'] },
                alasan: { type: 'string' },
              },
              required: ['status', 'alasan'],
            },
          },
          saranStrukturFolder: {
            type: 'object',
            properties: {
              pathSumber: { type: 'string' },
              ringkasanMasalah: { type: 'string' },
              strukturUsulan: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    namaFolder: { type: 'string' },
                    tujuan: { type: 'string' },
                    contohIsi: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['namaFolder', 'tujuan'],
                },
              },
            },
            required: ['pathSumber', 'ringkasanMasalah', 'strukturUsulan'],
          },
        },
      },
    },
  ];
}

export async function validasiDanPerkayaRekomendasi(
  mentah: RekomendasiMentahAi,
  konteks: KonteksSesiAi,
): Promise<{
  teksJawaban?: string;
  rekomendasiCleaner?: ItemRekomendasiCleanerAi[];
  rekomendasiRecycleBin?: ItemRekomendasiRecycleBinAi[];
  saranStrukturFolder?: SaranStrukturFolderAi;
}> {
  const hasil: {
    teksJawaban?: string;
    rekomendasiCleaner?: ItemRekomendasiCleanerAi[];
    rekomendasiRecycleBin?: ItemRekomendasiRecycleBinAi[];
    saranStrukturFolder?: SaranStrukturFolderAi;
  } = {};

  if (typeof mentah.teksJawaban === 'string' && mentah.teksJawaban.trim()) {
    hasil.teksJawaban = mentah.teksJawaban.trim();
  }

  if (Array.isArray(mentah.rekomendasiCleaner) && konteks.hasilScanCleaner) {
    const petaAsli = new Map<KategoriSampahId, HasilScanKategori>(
      konteks.hasilScanCleaner.kategori.map((kat) => [kat.id, kat]),
    );
    const sudahAdaId = new Set<KategoriSampahId>();
    const daftarCleaner: ItemRekomendasiCleanerAi[] = [];

    for (const item of mentah.rekomendasiCleaner) {
      if (typeof item !== 'object' || item === null) {
        continue;
      }
      const rec = item as Record<string, unknown>;
      const id = typeof rec.kategoriId === 'string' ? (rec.kategoriId.trim() as KategoriSampahId) : undefined;
      if (!id || sudahAdaId.has(id)) {
        continue;
      }
      const asli = petaAsli.get(id);
      if (!asli) {
        continue;
      }
      sudahAdaId.add(id);

      const statusMentah = rec.status;
      let status: ItemRekomendasiCleanerAi['status'] =
        statusMentah === 'rekomendasi' ||
        statusMentah === 'opsional' ||
        statusMentah === 'jangan-hapus'
          ? statusMentah
          : 'opsional';

      const alasan =
        typeof rec.alasan === 'string' && rec.alasan.trim()
          ? rec.alasan.trim()
          : asli.deskripsi;

      if (asli.grup === 'dev-cache' && status === 'rekomendasi') {
        status = 'opsional';
      }

      const adaIsi = asli.totalByte > 0 || asli.jumlahFile > 0;
      const bisaDipilih = !asli.terkunci && adaIsi;
      const tercentangAwal =
        bisaDipilih && asli.grup !== 'dev-cache' && status === 'rekomendasi';

      daftarCleaner.push({
        kategoriId: asli.id,
        nama: asli.nama,
        grup: asli.grup,
        totalByte: asli.totalByte,
        jumlahFile: asli.jumlahFile,
        perluAdmin: asli.perluAdmin,
        terkunci: asli.terkunci,
        bisaDipilih,
        tercentangAwal,
        status,
        alasan,
        ...(asli.konsekuensi ? { konsekuensi: asli.konsekuensi } : {}),
        ...(asli.catatan ? { catatan: asli.catatan } : {}),
      });
    }

    if (daftarCleaner.length > 0) {
      hasil.rekomendasiCleaner = daftarCleaner;
    }
  }

  if (Array.isArray(mentah.rekomendasiRecycleBin)) {
    const sudahPath = new Set<string>();
    const daftarRecycle: ItemRekomendasiRecycleBinAi[] = [];

    for (const item of mentah.rekomendasiRecycleBin) {
      if (typeof item !== 'object' || item === null) {
        continue;
      }
      const rec = item as Record<string, unknown>;
      const fileId = typeof rec.fileId === 'string' ? rec.fileId.trim() : '';
      const pathMentah = typeof rec.path === 'string' ? rec.path.trim() : '';

      let kandidat: KandidatFileTercatat | undefined;
      if (fileId && konteks.kandidatById.has(fileId)) {
        kandidat = konteks.kandidatById.get(fileId);
      } else if (pathMentah) {
        try {
          const pathPulih = kembalikanPathDariLlm(pathMentah, konteks.envPaths);
          kandidat = konteks.kandidatByPathNorm.get(normalisasiPathWindows(pathPulih));
        } catch {
          continue;
        }
      }

      // Wajib berasal dari output tool nyata pada sesi berjalan (tool-output grounding)
      if (!kandidat) {
        continue;
      }

      const kunci = normalisasiPathWindows(kandidat.pathAsli);
      if (sudahPath.has(kunci)) {
        continue;
      }
      sudahPath.add(kunci);

      let ukuranNyata = kandidat.ukuranByte;
      let validFileNyata = false;
      try {
        const stats = await fs.promises.lstat(kandidat.pathAsli);
        if (!stats.isSymbolicLink() && stats.isFile()) {
          ukuranNyata = stats.size;
          validFileNyata = true;
        }
      } catch {
        validFileNyata = false;
      }

      const cekBoleh = validFileNyata
        ? await bolehDirekomendasikanAiRecycleBin(kandidat.pathAsli, konteks.envPaths)
        : { boleh: false, alasan: 'Berkas tidak ditemukan atau merupakan tautan simbolik.' };

      const statusAi = rec.status === 'jangan-hapus' ? 'jangan-hapus' : 'rekomendasi';
      const alasan =
        typeof rec.alasan === 'string' && rec.alasan.trim()
          ? rec.alasan.trim()
          : 'Kandidat file besar non-sistem hasil analisis.';

      if (!cekBoleh.boleh) {
        daftarRecycle.push({
          nama: kandidat.nama,
          path: kandidat.pathAsli,
          ukuranByte: ukuranNyata,
          status: 'jangan-hapus',
          bolehPindahRecycleBin: false,
          alasan: cekBoleh.alasan
            ? `${alasan} (Diblokir guard keamanan: ${cekBoleh.alasan})`
            : alasan,
        });
      } else {
        daftarRecycle.push({
          nama: kandidat.nama,
          path: kandidat.pathAsli,
          ukuranByte: ukuranNyata,
          status: statusAi,
          bolehPindahRecycleBin: true,
          alasan,
        });
      }
    }

    if (daftarRecycle.length > 0) {
      hasil.rekomendasiRecycleBin = daftarRecycle;
    }
  }

  if (
    typeof mentah.saranStrukturFolder === 'object' &&
    mentah.saranStrukturFolder !== null &&
    !Array.isArray(mentah.saranStrukturFolder)
  ) {
    const rawStruktur = mentah.saranStrukturFolder as Record<string, unknown>;
    const sumberMentah =
      typeof rawStruktur.pathSumber === 'string' ? rawStruktur.pathSumber : '';
    const ringkasanMasalah =
      typeof rawStruktur.ringkasanMasalah === 'string' && rawStruktur.ringkasanMasalah.trim()
        ? rawStruktur.ringkasanMasalah.trim()
        : 'Penataan struktur folder agar lebih mudah dikelola.';
    const rawUsulan = Array.isArray(rawStruktur.strukturUsulan) ? rawStruktur.strukturUsulan : [];

    try {
      const pathSumber = validasiPathAbsolutLokal(
        kembalikanPathDariLlm(sumberMentah, konteks.envPaths),
      );
      const terlarang =
        apakahAreaTerlarangInspeksi(pathSumber, konteks.envPaths) ||
        (await apakahTautanAtauReparse(pathSumber)) ||
        (await apakahAdaIndukTautan(pathSumber));
      const statsSumber = !terlarang ? await fs.promises.lstat(pathSumber) : null;
      const realSumber =
        statsSumber && !statsSumber.isSymbolicLink() && statsSumber.isDirectory()
          ? await ambilRealpathAman(pathSumber)
          : null;
      if (realSumber && !apakahAreaTerlarangInspeksi(realSumber, konteks.envPaths)) {
        const strukturUsulan: ItemFolderUsulanAi[] = [];
        for (const folderItem of rawUsulan.slice(0, 12)) {
          if (typeof folderItem !== 'object' || folderItem === null) {
            continue;
          }
          const rec = folderItem as Record<string, unknown>;
          const namaFolder =
            typeof rec.namaFolder === 'string' ? rec.namaFolder.trim() : '';
          const tujuan = typeof rec.tujuan === 'string' ? rec.tujuan.trim() : '';
          if (!namaFolder || !tujuan) {
            continue;
          }
          const contohIsi = Array.isArray(rec.contohIsi)
            ? rec.contohIsi
                .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
                .map((x) => x.trim())
                .slice(0, 5)
            : [];
          strukturUsulan.push({ namaFolder, tujuan, contohIsi });
        }

        if (strukturUsulan.length > 0) {
          hasil.saranStrukturFolder = {
            pathSumber: realSumber,
            ringkasanMasalah,
            strukturUsulan,
            catatanKeamanan:
              'Saran bersifat baca-saja. Buat folder dan pindahkan berkas secara manual agar proyek aktif serta aplikasi tetap aman.',
          };
        }
      }
    } catch {
      // Abaikan saran struktur dengan path sumber tidak sah
    }
  }

  return hasil;
}

const POLA_TOPIK_VIRUS =
  /virus|malware|ransom|trojan|spyware|adware|worm|rootkit|keylogger|defender|terinfeksi|diretas|hack/i;

function cekTopikVirusDibahas(pesan: string, riwayat: PesanRiwayatAi[]): boolean {
  // Hanya tulisan pengguna yang dihitung agar model tidak bisa membuka izin scan sendiri
  const terakhir = riwayat.filter((item) => item.peran === 'user').slice(-3);
  return [pesan, ...terakhir.map((item) => item.teks)].some((teks) => POLA_TOPIK_VIRUS.test(teks));
}

// Lokasi dan nama file sengaja tidak dikirim ke penyedia AI
async function ringkasAncamanUntukLlm(deps: AsistenAiDeps): Promise<unknown> {
  if (!deps.virusDaftarAncaman) {
    return null;
  }
  try {
    const daftar = await deps.virusDaftarAncaman();
    return {
      total: daftar.length,
      masihAktif: daftar.filter((item) => item.aktif).length,
      daftar: daftar.slice(0, 20).map((item) => ({
        nama: item.nama,
        keparahan: item.keparahan,
        kondisi: item.kondisi,
        jumlahLokasi: item.jalur.length,
      })),
    };
  } catch {
    return { error: 'Riwayat ancaman tidak dapat dibaca.' };
  }
}

function ringkasHasilScanUntukLlm(hasil: HasilScanVirus, envPaths: EnvPaths) {
  return {
    jenis: hasil.jenis,
    status: hasil.status,
    pesan: samarkanTeksUntukLlm(hasil.pesan, envPaths),
    durasiDetik: Math.round(hasil.durasiMs / 1000),
  };
}

async function jalankanToolScanVirus(
  jenis: unknown,
  konteks: KonteksSesiAi,
  deps: AsistenAiDeps,
  signal: AbortSignal,
  onProgress?: (p: ProgressScan) => void,
): Promise<unknown> {
  if (jenis !== 'cepat' && jenis !== 'penuh' && jenis !== 'folder') {
    throw new Error('Jenis scan virus harus "cepat", "penuh", atau "folder".');
  }
  if (!konteks.topikVirusDibahas) {
    throw new Error('Scan ditolak karena pengguna tidak meminta pemindaian virus.');
  }
  if (konteks.sudahMintaScanVirus) {
    throw new Error('Hanya satu scan virus yang boleh dijalankan per pesan.');
  }
  if (!deps.virusScan || !deps.virusMulaiScanPenuh) {
    throw new Error('Layanan Pemindai Virus tidak tersedia.');
  }
  konteks.sudahMintaScanVirus = true;

  if (jenis === 'penuh') {
    deps.virusMulaiScanPenuh();
    konteks.scanVirusBerjalan = true;
    return {
      dimulai: true,
      catatan:
        'Scan penuh berjalan di latar belakang dan belum ada hasilnya. Arahkan pengguna ke menu Pemindai Virus untuk memantau atau membatalkan. Menutup Cleandows menghentikan scan.',
    };
  }

  onProgress?.({
    scope: 'ai',
    tahap: 'ai-tool',
    labelAktif:
      jenis === 'cepat'
        ? 'Defender sedang menjalankan scan cepat. Biasanya beberapa menit...'
        : 'Defender memindai folder pilihan Anda. Pilih foldernya bila dialog terbuka...',
  });
  const hasil = await deps.virusScan(jenis, signal);
  if (!hasil) {
    return { catatan: 'Pengguna menutup dialog pemilihan folder, jadi scan belum dijalankan.' };
  }
  konteks.hasilScanVirus = hasil;
  return {
    ...ringkasHasilScanUntukLlm(hasil, konteks.envPaths),
    riwayatAncaman: await ringkasAncamanUntukLlm(deps),
  };
}

async function eksekusiToolLokal(
  namaTool: string,
  args: Record<string, unknown>,
  konteks: KonteksSesiAi,
  deps: AsistenAiDeps,
  signal: AbortSignal,
  onProgress?: (p: ProgressScan) => void,
): Promise<unknown> {
  if (!konteks.toolDipanggil.includes(namaTool)) {
    konteks.toolDipanggil.push(namaTool);
  }

  if (namaTool === 'pindai_sampah_cleaner') {
    onProgress?.({
      scope: 'ai',
      tahap: 'ai-tool',
      labelAktif: 'AI sedang memindai sampah Cleaner...',
    });
    if (!deps.pindaiSemuaSampah) {
      throw new Error('Layanan pemindai Cleaner tidak tersedia.');
    }
    const ringkasan = await deps.pindaiSemuaSampah({
      isAdmin: konteks.isAdmin,
      signal,
    });
    konteks.hasilScanCleaner = ringkasan;

    return {
      isAdmin: konteks.isAdmin,
      browserAktif: ringkasan.browserAktif,
      totalByteSiapBersih: ringkasan.totalByteSiapBersih,
      kategori: ringkasan.kategori.map((kat) => ({
        id: kat.id,
        nama: kat.nama,
        grup: kat.grup,
        perluAdmin: kat.perluAdmin,
        terkunci: kat.terkunci,
        totalByte: kat.totalByte,
        ukuranLabel: formatByte(kat.totalByte),
        jumlahFile: kat.jumlahFile,
        konsekuensi: kat.konsekuensi,
        catatan: kat.catatan,
      })),
    };
  }

  if (namaTool === 'daftar_drive_lokal') {
    onProgress?.({
      scope: 'ai',
      tahap: 'ai-tool',
      labelAktif: 'AI sedang memeriksa kapasitas drive lokal...',
    });
    if (!deps.daftarDriveLokal) {
      throw new Error('Layanan daftar drive lokal tidak tersedia.');
    }
    const daftar = await deps.daftarDriveLokal();
    return daftar.map((d) => ({
      huruf: d.huruf,
      root: d.root,
      label: d.label,
      totalByte: d.totalByte,
      terpakaiByte: d.terpakaiByte,
      bebasByte: d.bebasByte,
      totalLabel: formatByte(d.totalByte),
      terpakaiLabel: formatByte(d.terpakaiByte),
      bebasLabel: formatByte(d.bebasByte),
    }));
  }

  if (namaTool === 'ringkasan_biang_kerok') {
    const rawDrive = typeof args.driveRoot === 'string' ? args.driveRoot.trim() : 'C:\\';
    if (!POLA_DRIVE_ROOT_LOKAL.test(rawDrive)) {
      throw new Error('Parameter driveRoot harus berupa huruf drive lokal (misalnya C:\\).');
    }
    const driveSiap = `${rawDrive[0].toUpperCase()}:\\`;

    onProgress?.({
      scope: 'ai',
      tahap: 'ai-tool',
      labelAktif: `AI sedang menganalisis Biang Kerok di ${driveSiap}...`,
    });

    if (!deps.pindaiBiangKerokUmum) {
      throw new Error('Layanan Detektif Storage tidak tersedia.');
    }

    const pohonCache = deps.ambilCachePohonDrive?.(driveSiap);
    const timeoutMs = deps.timeoutBiangKerokMs ?? TIMEOUT_BIANG_KEROK_DEFAULT_MS;
    const controllerBiang = new AbortController();
    const tanganiAbortInduk = () => controllerBiang.abort();
    if (signal.aborted) {
      controllerBiang.abort();
    } else {
      signal.addEventListener('abort', tanganiAbortInduk, { once: true });
    }

    let timerBiang: ReturnType<typeof setTimeout> | null = null;
    let biangKerok: HasilDetektifStorage['biangKerok'];
    try {
      biangKerok = await Promise.race([
        deps.pindaiBiangKerokUmum({
          driveRoot: driveSiap,
          ...(pohonCache ? { pohonTerpindai: pohonCache } : {}),
          signal: controllerBiang.signal,
        }),
        new Promise<never>((_resolve, reject) => {
          timerBiang = setTimeout(() => {
            controllerBiang.abort();
            reject(
              new Error(`Analisis Biang Kerok pada ${driveSiap} melebihi batas waktu singkat.`),
            );
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timerBiang !== null) {
        clearTimeout(timerBiang);
      }
      signal.removeEventListener('abort', tanganiAbortInduk);
    }

    const installerTercatat = biangKerok.installerDownloads.slice(0, 20).map((item) => {
      const tercatat = daftarkanKandidatFile(konteks, item.nama, item.path, item.ukuranByte);
      return {
        fileId: tercatat.fileId,
        nama: item.nama,
        pathSamaran: tercatat.pathSamaran,
        ukuranByte: item.ukuranByte,
        ukuranLabel: formatByte(item.ukuranByte),
        ekstensi: item.ekstensi,
        bolehPindahRecycleBin: item.bolehPindahRecycleBin,
      };
    });

    return {
      driveRoot: driveSiap,
      pakaiCacheDetektif: Boolean(pohonCache),
      fileSistem: biangKerok.fileSistem.map((f) => ({
        nama: f.nama,
        pathSamaran: samarkanPathUntukLlm(f.path, konteks.envPaths),
        ukuranByte: f.ukuranByte,
        ukuranLabel: formatByte(f.ukuranByte),
        tersedia: f.tersedia,
        aksesDitolak: f.aksesDitolak,
      })),
      topAppData: biangKerok.topAppData.map((a) => ({
        nama: a.nama,
        pathSamaran: samarkanPathUntukLlm(a.path, konteks.envPaths),
        ukuranByte: a.ukuranByte,
        ukuranLabel: formatByte(a.ukuranByte),
        aksesDitolak: a.aksesDitolak,
      })),
      installerDownloads: installerTercatat,
      appDataDiDriveLain: biangKerok.appDataDiDriveLain,
      downloadsDiDriveLain: biangKerok.downloadsDiDriveLain,
    };
  }

  if (namaTool === 'inspeksi_struktur_folder') {
    const targetPath = typeof args.targetPath === 'string' ? args.targetPath : '';
    const kedalamanMaks = typeof args.kedalamanMaks === 'number' ? args.kedalamanMaks : 2;
    onProgress?.({
      scope: 'ai',
      tahap: 'ai-tool',
      labelAktif: 'AI sedang membaca metadata struktur folder...',
    });

    const hasilInspeksi = await inspeksiStrukturFolderAman({
      targetPath,
      kedalamanMaks,
      envPaths: konteks.envPaths,
      signal,
    });

    const kandidatUntukLlm = hasilInspeksi.kandidatFileBesar.map((kandidat) => {
      const tercatat = daftarkanKandidatFile(
        konteks,
        kandidat.nama,
        kandidat.pathAsli,
        kandidat.ukuranByte,
      );
      return {
        fileId: tercatat.fileId,
        nama: tercatat.nama,
        pathSamaran: tercatat.pathSamaran,
        ukuranByte: tercatat.ukuranByte,
        ukuranLabel: formatByte(tercatat.ukuranByte),
      };
    });

    return {
      targetPathSamaran: hasilInspeksi.targetPathSamaran,
      folder: hasilInspeksi.folder,
      kandidatFileBesarNonDokumen: kandidatUntukLlm,
      terpotongBatas: hasilInspeksi.terpotongBatas,
    };
  }

  if (namaTool === 'ringkasan_ram_startup') {
    onProgress?.({
      scope: 'ai',
      tahap: 'ai-tool',
      labelAktif: 'AI sedang memeriksa snapshot RAM & aplikasi Startup...',
    });
    const [ram, startup] = await Promise.all([
      deps.ambilSnapshotRam ? deps.ambilSnapshotRam() : Promise.resolve(null),
      deps.daftarAplikasiStartup
        ? deps.daftarAplikasiStartup({ isAdmin: konteks.isAdmin })
        : Promise.resolve([]),
    ]);

    return {
      infoRam: ram?.infoRam ?? null,
      topAplikasiRam: (ram?.daftarGrup ?? []).slice(0, 15).map((g) => ({
        namaAplikasi: g.namaAplikasi,
        totalMemoryByte: g.totalMemoryByte,
        totalMemoryLabel: formatByte(g.totalMemoryByte),
        jumlahProses: g.jumlahProses,
        adalahSistem: g.adalahSistem,
        bolehTutup: g.bolehTutup,
      })),
      daftarStartup: startup.slice(0, 30).map((s) => ({
        nama: s.nama,
        labelSumber: s.labelSumber,
        aktif: s.aktif,
        perluAdmin: s.perluAdmin,
        bisaDiubah: s.bisaDiubah,
      })),
    };
  }

  if (namaTool === 'status_pemindai_virus') {
    onProgress?.({
      scope: 'ai',
      tahap: 'ai-tool',
      labelAktif: 'AI sedang memeriksa status Microsoft Defender...',
    });
    if (!deps.virusStatus) {
      throw new Error('Layanan Pemindai Virus tidak tersedia.');
    }
    const [status, riwayatAncaman] = await Promise.all([
      deps.virusStatus(),
      ringkasAncamanUntukLlm(deps),
    ]);
    const keadaan = deps.virusKeadaan?.();
    const { pengecualian, databaseDiperbaruiPadaMs, scanTerakhirPadaMs, ...statusUmum } = status;
    const formatWaktu = (ms: number | null) =>
      ms === null ? 'tidak diketahui' : new Date(ms).toLocaleString('id-ID');
    return {
      ...statusUmum,
      databaseDiperbarui: formatWaktu(databaseDiperbaruiPadaMs),
      scanTerakhir: formatWaktu(scanTerakhirPadaMs),
      jumlahPengecualian: pengecualian?.length ?? 'hanya terlihat dalam Mode Admin',
      isAdmin: konteks.isAdmin,
      operasiBerjalan: keadaan?.aktif
        ? { jenis: keadaan.aktif.jenis, jenisScan: keadaan.aktif.jenisScan }
        : null,
      hasilScanTerakhir: keadaan?.hasilTerakhir
        ? ringkasHasilScanUntukLlm(keadaan.hasilTerakhir, konteks.envPaths)
        : null,
      riwayatAncaman,
    };
  }

  if (namaTool === 'jalankan_scan_virus') {
    return jalankanToolScanVirus(args.jenis, konteks, deps, signal, onProgress);
  }

  if (namaTool === 'sajikan_rekomendasi_cleandows') {
    const tervalidasi = await validasiDanPerkayaRekomendasi(args, konteks);
    konteks.rekomendasiFinal = {
      ...konteks.rekomendasiFinal,
      ...tervalidasi,
    };
    return {
      tersimpan: true,
      jumlahRekomendasiCleaner: konteks.rekomendasiFinal.rekomendasiCleaner?.length ?? 0,
      jumlahRekomendasiRecycleBin: konteks.rekomendasiFinal.rekomendasiRecycleBin?.length ?? 0,
      adaSaranStrukturFolder: Boolean(konteks.rekomendasiFinal.saranStrukturFolder),
    };
  }

  throw new Error(`Tool "${namaTool}" tidak dikenal.`);
}

function klasifikasikanErrorFetch(err: unknown, signalUser?: AbortSignal): KodeErrorAi {
  if (signalUser?.aborted) {
    return 'dibatalkan';
  }
  if (err instanceof Error && err.name === 'TimeoutError') {
    return 'gagal';
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return 'offline';
  }

  const ambilKode = (obj: unknown): string =>
    typeof obj === 'object' && obj !== null && 'code' in obj
      ? String((obj as { code?: unknown }).code ?? '').toUpperCase()
      : '';
  const kode = ambilKode(err);
  const kodeCause =
    typeof err === 'object' && err !== null && 'cause' in err
      ? ambilKode((err as { cause?: unknown }).cause)
      : '';
  const semuaKode = [kode, kodeCause].filter(Boolean);

  for (const k of semuaKode) {
    if (
      k.startsWith('CERT_') ||
      k.startsWith('ERR_TLS_') ||
      k.startsWith('ERR_SSL_') ||
      k.includes('UNABLE_TO_VERIFY') ||
      k.includes('UNABLE_TO_GET_ISSUER_CERT') ||
      k.includes('SELF_SIGNED') ||
      k.includes('DEPTH_ZERO') ||
      k.includes('HOSTNAME_MISMATCH')
    ) {
      return 'gagal';
    }
  }

  const kodeOffline = new Set([
    'ENOTFOUND',
    'EAI_AGAIN',
    'ECONNREFUSED',
    'ENETUNREACH',
    'EHOSTUNREACH',
    'ECONNRESET',
    'ETIMEDOUT',
  ]);
  const teks = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();

  if (
    semuaKode.some((k) => kodeOffline.has(k)) ||
    teks.includes('fetch failed') ||
    teks.includes('enotfound') ||
    teks.includes('network')
  ) {
    return 'offline';
  }

  return 'gagal';
}

function ekstrakPesanErrorFetch(err: unknown): string {
  if (err instanceof Error) {
    if (err.message === 'fetch failed' && typeof err.cause === 'object' && err.cause !== null) {
      const causeMsg =
        'message' in err.cause && typeof (err.cause as { message?: unknown }).message === 'string'
          ? (err.cause as { message: string }).message.trim()
          : '';
      const causeCode =
        'code' in err.cause && typeof (err.cause as { code?: unknown }).code === 'string'
          ? (err.cause as { code: string }).code.trim()
          : '';
      if (causeMsg && causeCode && !causeMsg.includes(causeCode)) {
        return `${causeMsg} (${causeCode})`;
      }
      if (causeMsg || causeCode) {
        return causeMsg || causeCode;
      }
    }
    return err.message;
  }
  return String(err);
}

function parseObjekJsonAman(teks: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(teks) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function klasifikasikanHttpError(status: number, isiTeks: string): KodeErrorAi {
  const bawah = isiTeks.toLowerCase();
  if (status === 401 || status === 403 || bawah.includes('api key not valid')) {
    return 'auth';
  }
  if (status === 429 || bawah.includes('rate limit') || bawah.includes('quota')) {
    return 'rate-limit';
  }
  if (
    status === 404 ||
    (status === 400 && (bawah.includes('model') && (bawah.includes('not found') || bawah.includes('invalid'))))
  ) {
    return 'model-invalid';
  }
  return 'gagal';
}

function apakahErrorTidakDukungTools(status: number, isiTeks: string): boolean {
  if (status !== 400 && status !== 404 && status !== 422) {
    return false;
  }
  const bawah = isiTeks.toLowerCase();
  return (
    bawah.includes('tool') ||
    bawah.includes('function calling') ||
    bawah.includes('function_call') ||
    bawah.includes('functiondeclaration')
  );
}

function buatPesanRamahError(
  kode: KodeErrorAi,
  detailTersanitasi: string,
): string {
  switch (kode) {
    case 'offline':
      return 'Tidak dapat terhubung ke layanan AI. Fitur Pembersih Pintar membutuhkan koneksi internet, sedangkan fitur Cleandows lainnya tetap dapat digunakan secara offline.';
    case 'belum-konfig':
      return 'API key AI belum dikonfigurasi. Buka tab Konfigurasi AI untuk memasukkan API key Gemini, OpenAI, Groq, atau OpenRouter Anda.';
    case 'auth':
      return 'API key AI ditolak oleh provider (401/403). Periksa kembali API key Anda pada tab Konfigurasi AI.';
    case 'rate-limit':
      return 'Batas permintaan (rate limit / kuota) API AI tercapai. Tunggu sebentar lalu coba lagi.';
    case 'model-invalid':
      return 'Nama model AI tidak ditemukan atau tidak didukung pada endpoint ini. Periksa nama model pada tab Konfigurasi AI.';
    case 'dibatalkan':
      return 'Permintaan AI dibatalkan oleh pengguna.';
    default: {
      const ringkas = detailTersanitasi.replace(/\s+/g, ' ').trim();
      if (!ringkas) {
        return 'Terjadi gangguan saat menghubungi layanan AI.';
      }
      return ringkas.length > 300 ? `${ringkas.slice(0, 297)}...` : ringkas;
    }
  }
}

async function defaultDnsLookup(hostname: string): Promise<string[]> {
  const hasil = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  return hasil.map((item) => item.address);
}

async function bacaBodyResTerbatas(res: Response, maksByte: number): Promise<string> {
  if (!res.body || typeof res.body.getReader !== 'function') {
    const teks = await res.text();
    if (Buffer.byteLength(teks, 'utf8') > maksByte) {
      throw new Error('Ukuran respons dari API AI melebihi batas aman (4 MB).');
    }
    return teks;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let totalByte = 0;
  const bagian: string[] = [];

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        totalByte += value.byteLength;
        if (totalByte > maksByte) {
          await reader.cancel().catch(() => {});
          throw new Error('Ukuran respons dari API AI melebihi batas aman (4 MB).');
        }
        bagian.push(decoder.decode(value, { stream: true }));
      }
    }
    bagian.push(decoder.decode());
    return bagian.join('');
  } finally {
    reader.releaseLock();
  }
}

async function fetchJsonDenganTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchFn: typeof fetch,
  signalInduk?: AbortSignal,
  lookupFn?: (hostname: string) => Promise<string[]>,
): Promise<{ ok: boolean; status: number; teks: string }> {
  if (lookupFn) {
    const parsed = new URL(url);
    const hostBersih = parsed.hostname.replace(/^\[/, '').replace(/\]$/, '');
    if (net.isIP(hostBersih) === 0) {
      const daftarIp = await lookupFn(hostBersih);
      if (daftarIp.length === 0 || daftarIp.some((ip) => cekIpTerlarangSsrf(ip))) {
        throw new Error('Host endpoint mengarah ke alamat IP lokal/privat yang tidak diizinkan.');
      }
    }
  }

  const controllerGabungan = new AbortController();
  const tanganiAbortInduk = () => controllerGabungan.abort();
  let karenaTimeout = false;

  if (signalInduk) {
    if (signalInduk.aborted) {
      controllerGabungan.abort();
    } else {
      signalInduk.addEventListener('abort', tanganiAbortInduk, { once: true });
    }
  }

  const timerId = setTimeout(() => {
    karenaTimeout = true;
    controllerGabungan.abort();
  }, timeoutMs);

  try {
    const res = await fetchFn(url, {
      ...init,
      redirect: 'manual',
      signal: controllerGabungan.signal,
    });
    if (res.status >= 300 && res.status < 400) {
      throw new Error('Endpoint API melakukan pengalihan (redirect) yang diblokir demi keamanan.');
    }
    const teks = await bacaBodyResTerbatas(res, MAKS_BODY_RESPON_BYTE);
    return {
      ok: res.ok,
      status: res.status,
      teks,
    };
  } catch (err) {
    if (karenaTimeout && !signalInduk?.aborted) {
      const errTimeout = new Error('Permintaan ke layanan AI melebihi batas waktu tunggu.');
      errTimeout.name = 'TimeoutError';
      throw errTimeout;
    }
    throw err;
  } finally {
    clearTimeout(timerId);
    signalInduk?.removeEventListener('abort', tanganiAbortInduk);
  }
}

function normalisasiRiwayatPercakapan(riwayat: PesanRiwayatAi[]): PesanRiwayatAi[] {
  const potongan = riwayat.slice(-MAKS_RIWAYAT_PESAN);
  const gabungan: PesanRiwayatAi[] = [];

  for (const item of potongan) {
    const teks = item.teks.trim();
    if (!teks) {
      continue;
    }
    if (gabungan.length === 0 && item.peran !== 'user') {
      continue;
    }
    const terakhir = gabungan[gabungan.length - 1];
    if (terakhir && terakhir.peran === item.peran) {
      terakhir.teks = `${terakhir.teks}\n${teks}`;
    } else {
      gabungan.push({ peran: item.peran, teks });
    }
  }

  if (gabungan.length > 0 && gabungan[gabungan.length - 1].peran === 'user') {
    gabungan.pop();
  }

  return gabungan;
}

function ekstrakPesanErrorJson(
  json: Record<string, unknown>,
  apiKey?: string | null,
): string | null {
  const errObj = json.error;
  if (errObj === undefined || errObj === null) {
    return null;
  }
  if (typeof errObj === 'string' && errObj.trim()) {
    return sanitasiPesanErrorAi(errObj, apiKey) || 'Layanan AI melaporkan error.';
  }
  if (typeof errObj === 'object' && !Array.isArray(errObj)) {
    const msg = (errObj as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) {
      return sanitasiPesanErrorAi(msg, apiKey) || 'Layanan AI melaporkan error.';
    }
  }
  return 'Layanan AI melaporkan error pada respons.';
}

function ekstrakTeksContentOpenAi(message: Record<string, unknown> | undefined): string {
  if (!message) {
    return '';
  }
  if (typeof message.content === 'string') {
    return message.content.trim();
  }
  if (Array.isArray(message.content)) {
    const bagian = message.content
      .map((item) => {
        if (typeof item === 'string') {
          return item;
        }
        if (typeof item === 'object' && item !== null && 'text' in item) {
          const val = (item as { text?: unknown }).text;
          return typeof val === 'string' ? val : '';
        }
        return '';
      })
      .filter(Boolean);
    if (bagian.length > 0) {
      return bagian.join('\n').trim();
    }
  }
  if (typeof message.refusal === 'string' && message.refusal.trim()) {
    return message.refusal.trim();
  }
  return '';
}

function ekstrakJsonDariTeks(teks: string): RekomendasiMentahAi | null {
  const bersih = teks.trim();
  if (!bersih) {
    return null;
  }

  const cocokBlok = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(bersih);
  const kandidat = cocokBlok ? cocokBlok[1].trim() : bersih;
  const awalObj = kandidat.indexOf('{');
  const akhirObj = kandidat.lastIndexOf('}');
  if (awalObj === -1 || akhirObj <= awalObj) {
    return null;
  }

  try {
    const parsed = JSON.parse(kandidat.slice(awalObj, akhirObj + 1)) as unknown;
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as RekomendasiMentahAi;
    }
  } catch {
    return null;
  }
  return null;
}

async function jalankanLoopGemini(opsi: {
  konfig: KonfigAiInternal;
  pesan: string;
  riwayat: PesanRiwayatAi[];
  konteks: KonteksSesiAi;
  deps: AsistenAiDeps;
  signal: AbortSignal;
  onProgress?: (p: ProgressScan) => void;
  pakaiTools: boolean;
  konteksTambahanText?: string;
}): Promise<{
  teksAkhir: string;
  perluFallbackTanpaTools?: boolean;
  error?: { kode: KodeErrorAi; detail: string };
}> {
  const fetchFn = opsi.deps.fetchImpl ?? globalThis.fetch;
  const timeoutMs = opsi.deps.timeoutRequestMs ?? TIMEOUT_REQUEST_DEFAULT_MS;
  const lookupFn = opsi.deps.lookupHost ?? (opsi.deps.fetchImpl ? undefined : defaultDnsLookup);
  const url = `${BASE_URL_GEMINI}/v1beta/models/${encodeURIComponent(opsi.konfig.model)}:generateContent`;
  const deklarasi = buatDeklarasiTools();

  const contents: Array<Record<string, unknown>> = normalisasiRiwayatPercakapan(opsi.riwayat).map(
    (item) => ({
      role: item.peran === 'asisten' ? 'model' : 'user',
      parts: [{ text: item.teks }],
    }),
  );

  const teksUserFinal = opsi.konteksTambahanText
    ? `${opsi.pesan}\n\n[Konteks perangkat Cleandows terkini (format JSON)]:\n${opsi.konteksTambahanText}`
    : opsi.pesan;

  contents.push({
    role: 'user',
    parts: [{ text: teksUserFinal }],
  });

  let jumlahPanggilTool = 0;
  let jumlahPanggilPresentasi = 0;

  for (let putaran = 0; putaran < (opsi.pakaiTools ? MAKS_PUTARAN_TOOL + 1 : 1); putaran += 1) {
    if (opsi.signal.aborted) {
      return { teksAkhir: '', error: { kode: 'dibatalkan', detail: '' } };
    }

    opsi.onProgress?.({
      scope: 'ai',
      tahap: 'ai-model',
      labelAktif:
        putaran === 0 ? 'Menghubungi AI Cleandows...' : 'Menyusun rekomendasi AI...',
    });

    const bodyPayload: Record<string, unknown> = {
      systemInstruction: {
        parts: [{ text: PROMPT_SISTEM_CLEANDOWS }],
      },
      contents,
      generationConfig: {
        temperature: 0.2,
      },
      ...(opsi.pakaiTools ? { tools: [{ functionDeclarations: deklarasi }] } : {}),
    };

    let res: { ok: boolean; status: number; teks: string };
    try {
      res = await fetchJsonDenganTimeout(
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': opsi.konfig.apiKey ?? '',
          },
          body: JSON.stringify(bodyPayload),
        },
        timeoutMs,
        fetchFn,
        opsi.signal,
        lookupFn,
      );
    } catch (err) {
      const kode = klasifikasikanErrorFetch(err, opsi.signal);
      return {
        teksAkhir: '',
        error: {
          kode,
          detail: sanitasiPesanErrorAi(ekstrakPesanErrorFetch(err), opsi.konfig.apiKey),
        },
      };
    }

    if (!res.ok) {
      if (opsi.pakaiTools && putaran === 0 && apakahErrorTidakDukungTools(res.status, res.teks)) {
        return { teksAkhir: '', perluFallbackTanpaTools: true };
      }
      return {
        teksAkhir: '',
        error: {
          kode: klasifikasikanHttpError(res.status, res.teks),
          detail: sanitasiPesanErrorAi(res.teks, opsi.konfig.apiKey),
        },
      };
    }

    const json = parseObjekJsonAman(res.teks);
    if (!json) {
      return {
        teksAkhir: '',
        error: { kode: 'gagal', detail: 'Respons dari API Gemini bukan objek JSON yang valid.' },
      };
    }

    const errorJson = ekstrakPesanErrorJson(json, opsi.konfig.apiKey);
    if (errorJson) {
      return { teksAkhir: '', error: { kode: 'gagal', detail: errorJson } };
    }

    const promptFeedback =
      typeof json.promptFeedback === 'object' && json.promptFeedback !== null
        ? (json.promptFeedback as { blockReason?: unknown })
        : undefined;
    if (typeof promptFeedback?.blockReason === 'string' && promptFeedback.blockReason) {
      return {
        teksAkhir: '',
        error: {
          kode: 'gagal',
          detail: `Permintaan diblokir oleh filter keamanan provider AI (${promptFeedback.blockReason}).`,
        },
      };
    }

    const candidates = Array.isArray(json.candidates) ? json.candidates : [];
    const kandidatPertama =
      typeof candidates[0] === 'object' && candidates[0] !== null
        ? (candidates[0] as Record<string, unknown>)
        : undefined;
    const finishReason =
      typeof kandidatPertama?.finishReason === 'string' ? kandidatPertama.finishReason : '';
    const content =
      typeof kandidatPertama?.content === 'object' && kandidatPertama.content !== null
        ? (kandidatPertama.content as Record<string, unknown>)
        : undefined;
    const parts = Array.isArray(content?.parts)
      ? content.parts.filter(
          (part): part is Record<string, unknown> => typeof part === 'object' && part !== null,
        )
      : [];

    const functionCalls = parts.filter(
      (part) => typeof part.functionCall === 'object' && part.functionCall !== null,
    );
    const teksBagian = parts
      .map((part) => (typeof part.text === 'string' ? part.text : ''))
      .filter(Boolean)
      .join('\n')
      .trim();

    if (!opsi.pakaiTools || functionCalls.length === 0 || putaran >= MAKS_PUTARAN_TOOL) {
      if (opsi.pakaiTools && functionCalls.length > 0 && putaran >= MAKS_PUTARAN_TOOL) {
        for (const part of functionCalls) {
          if (opsi.signal.aborted) {
            return { teksAkhir: '', error: { kode: 'dibatalkan', detail: '' } };
          }
          const call = part.functionCall as { name?: unknown; args?: unknown };
          if (
            call.name === 'sajikan_rekomendasi_cleandows' &&
            jumlahPanggilPresentasi < MAKS_PANGGILAN_PRESENTASI
          ) {
            jumlahPanggilPresentasi += 1;
            const args =
              typeof call.args === 'object' && call.args !== null && !Array.isArray(call.args)
                ? (call.args as Record<string, unknown>)
                : {};
            await eksekusiToolLokal(
              'sajikan_rekomendasi_cleandows',
              args,
              opsi.konteks,
              opsi.deps,
              opsi.signal,
              opsi.onProgress,
            ).catch(() => {});
          }
        }
      }
      if (opsi.signal.aborted) {
        return { teksAkhir: '', error: { kode: 'dibatalkan', detail: '' } };
      }
      if (candidates.length === 0 || (!teksBagian && !opsi.konteks.rekomendasiFinal)) {
        const detailKosong = ['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT'].includes(finishReason)
          ? `Respons diblokir oleh filter keamanan provider AI (${finishReason}).`
          : 'Layanan AI mengembalikan respons kosong.';
        return {
          teksAkhir: '',
          error: { kode: 'gagal', detail: detailKosong },
        };
      }
      return {
        teksAkhir:
          teksBagian ||
          opsi.konteks.rekomendasiFinal?.teksJawaban ||
          'Analisis selesai. Silakan tinjau rekomendasi di bawah ini.',
      };
    }

    contents.push(content!);

    const partResponsTool: Array<Record<string, unknown>> = [];
    for (const part of functionCalls) {
      if (opsi.signal.aborted) {
        return { teksAkhir: '', error: { kode: 'dibatalkan', detail: '' } };
      }
      const call = part.functionCall as { name?: unknown; args?: unknown };
      const namaTool = typeof call.name === 'string' ? call.name : '';

      if (namaTool === 'sajikan_rekomendasi_cleandows') {
        if (jumlahPanggilPresentasi >= MAKS_PANGGILAN_PRESENTASI) {
          partResponsTool.push({
            functionResponse: {
              name: namaTool,
              response: { error: 'Batas panggilan sajikan_rekomendasi_cleandows tercapai.' },
            },
          });
          continue;
        }
        jumlahPanggilPresentasi += 1;
      } else if (jumlahPanggilTool >= MAKS_PANGGILAN_TOOL) {
        partResponsTool.push({
          functionResponse: {
            name: namaTool || 'tool',
            response: { error: 'Batas jumlah pemanggilan tool per pesan telah tercapai.' },
          },
        });
        continue;
      } else {
        jumlahPanggilTool += 1;
      }

      const args =
        typeof call.args === 'object' && call.args !== null && !Array.isArray(call.args)
          ? (call.args as Record<string, unknown>)
          : {};

      try {
        const hasilTool = await eksekusiToolLokal(
          namaTool,
          args,
          opsi.konteks,
          opsi.deps,
          opsi.signal,
          opsi.onProgress,
        );
        partResponsTool.push({
          functionResponse: {
            name: namaTool,
            response: { hasil: hasilTool },
          },
        });
      } catch (err) {
        partResponsTool.push({
          functionResponse: {
            name: namaTool,
            response: {
              error: samarkanTeksUntukLlm(
                sanitasiPesanErrorAi(
                  err instanceof Error ? err.message : String(err),
                  opsi.konfig.apiKey,
                ),
                opsi.konteks.envPaths,
              ),
            },
          },
        });
      }
    }

    contents.push({
      role: 'user',
      parts: partResponsTool,
    });
  }

  return {
    teksAkhir:
      opsi.konteks.rekomendasiFinal?.teksJawaban ||
      'Analisis selesai. Silakan tinjau rekomendasi di bawah ini.',
  };
}

async function jalankanLoopOpenAiCompatible(opsi: {
  konfig: KonfigAiInternal;
  pesan: string;
  riwayat: PesanRiwayatAi[];
  konteks: KonteksSesiAi;
  deps: AsistenAiDeps;
  signal: AbortSignal;
  onProgress?: (p: ProgressScan) => void;
  pakaiTools: boolean;
  konteksTambahanText?: string;
}): Promise<{
  teksAkhir: string;
  perluFallbackTanpaTools?: boolean;
  error?: { kode: KodeErrorAi; detail: string };
}> {
  const fetchFn = opsi.deps.fetchImpl ?? globalThis.fetch;
  const timeoutMs = opsi.deps.timeoutRequestMs ?? TIMEOUT_REQUEST_DEFAULT_MS;
  const lookupFn = opsi.deps.lookupHost ?? (opsi.deps.fetchImpl ? undefined : defaultDnsLookup);
  const url = `${opsi.konfig.baseUrl}/chat/completions`;
  const tools = buatDeklarasiTools().map((def) => ({
    type: 'function',
    function: def,
  }));

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: PROMPT_SISTEM_CLEANDOWS },
    ...normalisasiRiwayatPercakapan(opsi.riwayat).map((item) => ({
      role: item.peran === 'asisten' ? 'assistant' : 'user',
      content: item.teks,
    })),
    {
      role: 'user',
      content: opsi.konteksTambahanText
        ? `${opsi.pesan}\n\n[Konteks perangkat Cleandows terkini (format JSON)]:\n${opsi.konteksTambahanText}`
        : opsi.pesan,
    },
  ];

  let jumlahPanggilTool = 0;
  let jumlahPanggilPresentasi = 0;

  for (let putaran = 0; putaran < (opsi.pakaiTools ? MAKS_PUTARAN_TOOL + 1 : 1); putaran += 1) {
    if (opsi.signal.aborted) {
      return { teksAkhir: '', error: { kode: 'dibatalkan', detail: '' } };
    }

    opsi.onProgress?.({
      scope: 'ai',
      tahap: 'ai-model',
      labelAktif:
        putaran === 0 ? 'Menghubungi AI Cleandows...' : 'Menyusun rekomendasi AI...',
    });

    const bodyPayload: Record<string, unknown> = {
      model: opsi.konfig.model,
      messages,
      temperature: 0.2,
      ...(opsi.pakaiTools ? { tools, tool_choice: 'auto' } : {}),
    };

    let res: { ok: boolean; status: number; teks: string };
    try {
      res = await fetchJsonDenganTimeout(
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${opsi.konfig.apiKey ?? ''}`,
          },
          body: JSON.stringify(bodyPayload),
        },
        timeoutMs,
        fetchFn,
        opsi.signal,
        lookupFn,
      );
    } catch (err) {
      const kode = klasifikasikanErrorFetch(err, opsi.signal);
      return {
        teksAkhir: '',
        error: {
          kode,
          detail: sanitasiPesanErrorAi(ekstrakPesanErrorFetch(err), opsi.konfig.apiKey),
        },
      };
    }

    if (!res.ok) {
      if (opsi.pakaiTools && putaran === 0 && apakahErrorTidakDukungTools(res.status, res.teks)) {
        return { teksAkhir: '', perluFallbackTanpaTools: true };
      }
      return {
        teksAkhir: '',
        error: {
          kode: klasifikasikanHttpError(res.status, res.teks),
          detail: sanitasiPesanErrorAi(res.teks, opsi.konfig.apiKey),
        },
      };
    }

    const json = parseObjekJsonAman(res.teks);
    if (!json) {
      return {
        teksAkhir: '',
        error: {
          kode: 'gagal',
          detail: 'Respons dari API OpenAI-compatible bukan objek JSON yang valid.',
        },
      };
    }

    const errorJson = ekstrakPesanErrorJson(json, opsi.konfig.apiKey);
    if (errorJson) {
      return { teksAkhir: '', error: { kode: 'gagal', detail: errorJson } };
    }

    const choices = Array.isArray(json.choices) ? json.choices : [];
    const choicePertama =
      typeof choices[0] === 'object' && choices[0] !== null
        ? (choices[0] as Record<string, unknown>)
        : undefined;
    const message =
      typeof choicePertama?.message === 'object' && choicePertama.message !== null
        ? (choicePertama.message as Record<string, unknown>)
        : undefined;
    const toolCalls = Array.isArray(message?.tool_calls)
      ? message.tool_calls.filter(
          (call): call is Record<string, unknown> => typeof call === 'object' && call !== null,
        )
      : [];
    const teksContent = ekstrakTeksContentOpenAi(message);

    if (!opsi.pakaiTools || toolCalls.length === 0 || putaran >= MAKS_PUTARAN_TOOL) {
      if (opsi.pakaiTools && toolCalls.length > 0 && putaran >= MAKS_PUTARAN_TOOL) {
        for (const call of toolCalls) {
          if (opsi.signal.aborted) {
            return { teksAkhir: '', error: { kode: 'dibatalkan', detail: '' } };
          }
          const fnObj = (call.function ?? {}) as { name?: unknown; arguments?: unknown };
          if (
            fnObj.name === 'sajikan_rekomendasi_cleandows' &&
            jumlahPanggilPresentasi < MAKS_PANGGILAN_PRESENTASI
          ) {
            jumlahPanggilPresentasi += 1;
            let args: Record<string, unknown> = {};
            if (typeof fnObj.arguments === 'string' && fnObj.arguments.trim()) {
              try {
                const parsed = JSON.parse(fnObj.arguments) as unknown;
                if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
                  args = parsed as Record<string, unknown>;
                }
              } catch {
                args = {};
              }
            } else if (typeof fnObj.arguments === 'object' && fnObj.arguments !== null) {
              args = fnObj.arguments as Record<string, unknown>;
            }
            await eksekusiToolLokal(
              'sajikan_rekomendasi_cleandows',
              args,
              opsi.konteks,
              opsi.deps,
              opsi.signal,
              opsi.onProgress,
            ).catch(() => {});
          }
        }
      }
      if (opsi.signal.aborted) {
        return { teksAkhir: '', error: { kode: 'dibatalkan', detail: '' } };
      }
      if (choices.length === 0 || (!teksContent && !opsi.konteks.rekomendasiFinal)) {
        return {
          teksAkhir: '',
          error: { kode: 'gagal', detail: 'Layanan AI mengembalikan respons kosong.' },
        };
      }
      return {
        teksAkhir:
          teksContent ||
          opsi.konteks.rekomendasiFinal?.teksJawaban ||
          'Analisis selesai. Silakan tinjau rekomendasi di bawah ini.',
      };
    }

    messages.push(message!);

    for (const call of toolCalls) {
      if (opsi.signal.aborted) {
        return { teksAkhir: '', error: { kode: 'dibatalkan', detail: '' } };
      }
      const callId = typeof call.id === 'string' ? call.id : `call_${jumlahPanggilTool + 1}`;
      const fnObj = (call.function ?? {}) as { name?: unknown; arguments?: unknown };
      const namaTool = typeof fnObj.name === 'string' ? fnObj.name : '';

      if (namaTool === 'sajikan_rekomendasi_cleandows') {
        if (jumlahPanggilPresentasi >= MAKS_PANGGILAN_PRESENTASI) {
          messages.push({
            role: 'tool',
            tool_call_id: callId,
            content: JSON.stringify({ error: 'Batas panggilan sajikan_rekomendasi_cleandows tercapai.' }),
          });
          continue;
        }
        jumlahPanggilPresentasi += 1;
      } else if (jumlahPanggilTool >= MAKS_PANGGILAN_TOOL) {
        messages.push({
          role: 'tool',
          tool_call_id: callId,
          content: JSON.stringify({ error: 'Batas jumlah pemanggilan tool tercapai.' }),
        });
        continue;
      } else {
        jumlahPanggilTool += 1;
      }

      let args: Record<string, unknown> = {};
      if (typeof fnObj.arguments === 'string' && fnObj.arguments.trim()) {
        try {
          const parsed = JSON.parse(fnObj.arguments) as unknown;
          if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
            args = parsed as Record<string, unknown>;
          }
        } catch {
          args = {};
        }
      } else if (typeof fnObj.arguments === 'object' && fnObj.arguments !== null) {
        args = fnObj.arguments as Record<string, unknown>;
      }

      try {
        const hasilTool = await eksekusiToolLokal(
          namaTool,
          args,
          opsi.konteks,
          opsi.deps,
          opsi.signal,
          opsi.onProgress,
        );
        messages.push({
          role: 'tool',
          tool_call_id: callId,
          content: JSON.stringify(hasilTool),
        });
      } catch (err) {
        messages.push({
          role: 'tool',
          tool_call_id: callId,
          content: JSON.stringify({
            error: samarkanTeksUntukLlm(
              sanitasiPesanErrorAi(
                err instanceof Error ? err.message : String(err),
                opsi.konfig.apiKey,
              ),
              opsi.konteks.envPaths,
            ),
          }),
        });
      }
    }
  }

  return {
    teksAkhir:
      opsi.konteks.rekomendasiFinal?.teksJawaban ||
      'Analisis selesai. Silakan tinjau rekomendasi di bawah ini.',
  };
}

async function kumpulkanKonteksFallback(
  pesan: string,
  konteks: KonteksSesiAi,
  deps: AsistenAiDeps,
  signal: AbortSignal,
  onProgress?: (p: ProgressScan) => void,
): Promise<string> {
  const bawah = pesan.toLowerCase();
  const dataKonteks: Record<string, unknown> = {};

  const mintaDrive = /\b([a-z]):(?=[\\/\s]|$)|\bdrive\b|\bstorage\b|\bstruktur\b|\bfolder\b/i.test(
    pesan,
  );
  if (!signal.aborted && mintaDrive && deps.daftarDriveLokal) {
    dataKonteks.daftarDrive = await eksekusiToolLokal(
      'daftar_drive_lokal',
      {},
      konteks,
      deps,
      signal,
      onProgress,
    ).catch(() => null);
  }

  const mintaCleaner =
    /\b(sampah|bersih|cleaner|cache|temp|recycle|browser|npm|pip|gradle|penuh|hapus)\b/i.test(
      bawah,
    );
  if (!signal.aborted && mintaCleaner && deps.pindaiSemuaSampah) {
    dataKonteks.cleaner = await eksekusiToolLokal(
      'pindai_sampah_cleaner',
      {},
      konteks,
      deps,
      signal,
      onProgress,
    ).catch(() => null);
  }

  const cocokDrive = /\b([a-zA-Z]):(?=[\\/\s]|$)|\bdrive\s+([a-zA-Z])\b/i.exec(pesan);
  const hurufDrive = cocokDrive ? cocokDrive[1] ?? cocokDrive[2] : undefined;
  if (!signal.aborted && hurufDrive) {
    const root = `${hurufDrive.toUpperCase()}:\\`;
    if (/\b(struktur|folder|rapi|rapih|tata)\b/i.test(bawah)) {
      dataKonteks.strukturFolder = await eksekusiToolLokal(
        'inspeksi_struktur_folder',
        { targetPath: root, kedalamanMaks: 2 },
        konteks,
        deps,
        signal,
        onProgress,
      ).catch(() => null);
    } else if (deps.pindaiBiangKerokUmum) {
      dataKonteks.biangKerok = await eksekusiToolLokal(
        'ringkasan_biang_kerok',
        { driveRoot: root },
        konteks,
        deps,
        signal,
        onProgress,
      ).catch(() => null);
    }
  }

  if (!signal.aborted && /\b(ram|memori|memory|startup|lambat|berat|proses)\b/i.test(bawah)) {
    dataKonteks.ramStartup = await eksekusiToolLokal(
      'ringkasan_ram_startup',
      {},
      konteks,
      deps,
      signal,
      onProgress,
    ).catch(() => null);
  }

  if (!signal.aborted && POLA_TOPIK_VIRUS.test(pesan) && deps.virusStatus) {
    // Tanpa tool calling, scan hanya dijalankan untuk perintah yang jelas, bukan pertanyaan
    const perintahScan =
      /\b(scan|pindai|pindaikan|periksa|cek)\b/i.test(bawah) &&
      !/\b(apa|apakah|bagaimana|gimana|cara|jelaskan|kenapa|mengapa|fitur|riwayat|hasil|status|jangan|tidak usah|gak usah)\b/i.test(
        bawah,
      );
    if (perintahScan) {
      const jenis = /\bfolder\b/i.test(bawah)
        ? 'folder'
        : /\b(penuh|full|seluruh|semua)\b/i.test(bawah)
          ? 'penuh'
          : 'cepat';
      dataKonteks.scanVirus = await eksekusiToolLokal(
        'jalankan_scan_virus',
        { jenis },
        konteks,
        deps,
        signal,
        onProgress,
      ).catch((err: unknown) => ({
        error: samarkanTeksUntukLlm(
          err instanceof Error ? err.message : String(err),
          konteks.envPaths,
        ),
      }));
    }
    if (!signal.aborted) {
      dataKonteks.pemindaiVirus = await eksekusiToolLokal(
        'status_pemindai_virus',
        {},
        konteks,
        deps,
        signal,
        onProgress,
      ).catch(() => null);
    }
  }

  dataKonteks.petunjukFormatJson =
    'Balas sebagai JSON valid dengan properti opsional: { teksJawaban, rekomendasiCleaner, rekomendasiRecycleBin, saranStrukturFolder }.';
  return JSON.stringify(dataKonteks);
}

export async function ujiKoneksiAi(
  deps: AsistenAiDeps = {},
  signal?: AbortSignal,
): Promise<HasilUjiKoneksiAi> {
  const konfig = deps.ambilKonfigInternal
    ? await deps.ambilKonfigInternal()
    : await ambilKonfigAiInternal();

  if (!konfig.apiKey) {
    return {
      berhasil: false,
      kodeError: 'belum-konfig',
      pesan: buatPesanRamahError('belum-konfig', ''),
    };
  }

  const fetchFn = deps.fetchImpl ?? globalThis.fetch;
  const lookupFn = deps.lookupHost ?? (deps.fetchImpl ? undefined : defaultDnsLookup);
  const timeoutMs = Math.min(deps.timeoutRequestMs ?? TIMEOUT_REQUEST_DEFAULT_MS, 20_000);

  try {
    const res =
      konfig.provider === 'gemini'
        ? await fetchJsonDenganTimeout(
            `${BASE_URL_GEMINI}/v1beta/models/${encodeURIComponent(konfig.model)}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': konfig.apiKey,
              },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: 'Balas dengan kata: OK' }] }],
                generationConfig: { maxOutputTokens: 16, temperature: 0 },
              }),
            },
            timeoutMs,
            fetchFn,
            signal,
            lookupFn,
          )
        : await fetchJsonDenganTimeout(
            `${konfig.baseUrl}/chat/completions`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${konfig.apiKey}`,
              },
              body: JSON.stringify({
                model: konfig.model,
                messages: [{ role: 'user', content: 'Balas dengan kata: OK' }],
                max_tokens: 16,
                temperature: 0,
              }),
            },
            timeoutMs,
            fetchFn,
            signal,
            lookupFn,
          );

    if (!res.ok) {
      const kode = klasifikasikanHttpError(res.status, res.teks);
      return {
        berhasil: false,
        kodeError: kode,
        pesan: buatPesanRamahError(kode, sanitasiPesanErrorAi(res.teks, konfig.apiKey)),
      };
    }

    const json = parseObjekJsonAman(res.teks);
    if (!json) {
      return {
        berhasil: false,
        kodeError: 'gagal',
        pesan: 'Endpoint tidak mengembalikan respons JSON API AI yang valid.',
      };
    }

    const errorJson = ekstrakPesanErrorJson(json, konfig.apiKey);
    if (errorJson) {
      return {
        berhasil: false,
        kodeError: 'gagal',
        pesan: errorJson,
      };
    }

    const strukturValid =
      konfig.provider === 'gemini'
        ? Array.isArray(json.candidates)
        : Array.isArray(json.choices);
    if (!strukturValid) {
      return {
        berhasil: false,
        kodeError: 'gagal',
        pesan: 'Format respons endpoint tidak sesuai spesifikasi API AI yang dipilih.',
      };
    }

    return {
      berhasil: true,
      pesan: `Koneksi berhasil ke ${konfig.provider === 'gemini' ? 'Google Gemini' : 'OpenAI-Compatible'} (${konfig.model}).`,
    };
  } catch (err) {
    const kode = klasifikasikanErrorFetch(err, signal);
    return {
      berhasil: false,
      kodeError: kode,
      pesan: buatPesanRamahError(
        kode,
        sanitasiPesanErrorAi(ekstrakPesanErrorFetch(err), konfig.apiKey),
      ),
    };
  }
}

export async function kirimPesanAsistenAi(
  opsi: {
    pesan: string;
    riwayat: PesanRiwayatAi[];
    signal?: AbortSignal;
    onProgress?: (p: ProgressScan) => void;
  },
  deps: AsistenAiDeps = {},
): Promise<HasilPesanAi> {
  const konfig = deps.ambilKonfigInternal
    ? await deps.ambilKonfigInternal()
    : await ambilKonfigAiInternal();

  if (!konfig.apiKey) {
    return {
      berhasil: false,
      kodeError: 'belum-konfig',
      teksJawaban: buatPesanRamahError('belum-konfig', ''),
    };
  }

  const controllerLokal = new AbortController();
  const tanganiAbortLuar = () => controllerLokal.abort();
  if (opsi.signal) {
    if (opsi.signal.aborted) {
      controllerLokal.abort();
    } else {
      opsi.signal.addEventListener('abort', tanganiAbortLuar, { once: true });
    }
  }

  const konteks: KonteksSesiAi = {
    envPaths: deps.envPaths ?? ambilEnvPathsWindows(),
    isAdmin: Boolean(deps.isAdmin),
    kandidatById: new Map(),
    kandidatByPathNorm: new Map(),
    urutanKandidat: 0,
    toolDipanggil: [],
    topikVirusDibahas: cekTopikVirusDibahas(opsi.pesan, opsi.riwayat),
  };
  // Hasil scan tetap disampaikan walau jawaban AI sesudahnya gagal atau dibatalkan
  const bagianVirus = () => ({
    ...(konteks.hasilScanVirus ? { hasilScanVirus: konteks.hasilScanVirus } : {}),
    ...(konteks.scanVirusBerjalan ? { scanVirusBerjalan: true } : {}),
  });

  try {
    const runner =
      konfig.provider === 'gemini' ? jalankanLoopGemini : jalankanLoopOpenAiCompatible;

    let dipakaiFallback = false;
    let hasilLoop = await runner({
      konfig,
      pesan: opsi.pesan,
      riwayat: opsi.riwayat,
      konteks,
      deps,
      signal: controllerLokal.signal,
      onProgress: opsi.onProgress,
      pakaiTools: true,
    });

    if (hasilLoop.perluFallbackTanpaTools && !controllerLokal.signal.aborted) {
      dipakaiFallback = true;
      const konteksTambahanText = await kumpulkanKonteksFallback(
        opsi.pesan,
        konteks,
        deps,
        controllerLokal.signal,
        opsi.onProgress,
      );
      hasilLoop = await runner({
        konfig,
        pesan: opsi.pesan,
        riwayat: opsi.riwayat,
        konteks,
        deps,
        signal: controllerLokal.signal,
        onProgress: opsi.onProgress,
        pakaiTools: false,
        konteksTambahanText,
      });
    }

    if (controllerLokal.signal.aborted) {
      return {
        berhasil: false,
        kodeError: 'dibatalkan',
        teksJawaban: buatPesanRamahError('dibatalkan', ''),
        ...bagianVirus(),
        ...(konteks.toolDipanggil.length > 0 ? { toolDipanggil: konteks.toolDipanggil } : {}),
      };
    }

    if (hasilLoop.error) {
      return {
        berhasil: false,
        kodeError: hasilLoop.error.kode,
        teksJawaban: buatPesanRamahError(hasilLoop.error.kode, hasilLoop.error.detail),
        ...bagianVirus(),
        ...(konteks.toolDipanggil.length > 0 ? { toolDipanggil: konteks.toolDipanggil } : {}),
      };
    }

    let finalRekomendasi = konteks.rekomendasiFinal;
    let teksJawaban = hasilLoop.teksAkhir;

    // Jika model mengirim JSON terstruktur langsung dalam teks tanpa memanggil tool presentasi
    if (!finalRekomendasi) {
      const jsonDariTeks = ekstrakJsonDariTeks(teksJawaban);
      if (jsonDariTeks) {
        try {
          finalRekomendasi = await validasiDanPerkayaRekomendasi(jsonDariTeks, konteks);
          if (finalRekomendasi.teksJawaban) {
            teksJawaban = finalRekomendasi.teksJawaban;
          } else if (
            finalRekomendasi.rekomendasiCleaner ||
            finalRekomendasi.rekomendasiRecycleBin ||
            finalRekomendasi.saranStrukturFolder
          ) {
            teksJawaban = 'Analisis selesai. Silakan tinjau rekomendasi di bawah ini.';
          }
        } catch {
          finalRekomendasi = undefined;
        }
      }
    }

    return {
      berhasil: true,
      teksJawaban,
      ...bagianVirus(),
      ...(finalRekomendasi?.rekomendasiCleaner
        ? { rekomendasiCleaner: finalRekomendasi.rekomendasiCleaner }
        : {}),
      ...(finalRekomendasi?.rekomendasiRecycleBin
        ? { rekomendasiRecycleBin: finalRekomendasi.rekomendasiRecycleBin }
        : {}),
      ...(finalRekomendasi?.saranStrukturFolder
        ? { saranStrukturFolder: finalRekomendasi.saranStrukturFolder }
        : {}),
      ...(dipakaiFallback ? { dipakaiFallback: true } : {}),
      ...(konteks.toolDipanggil.length > 0 ? { toolDipanggil: konteks.toolDipanggil } : {}),
    };
  } finally {
    opsi.signal?.removeEventListener('abort', tanganiAbortLuar);
  }
}
