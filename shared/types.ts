export interface InfoDrive {
  huruf: string;
  root: string;
  label: string;
  totalByte: number;
  terpakaiByte: number;
  bebasByte: number;
}

export interface StatusModeAdmin {
  isAdmin: boolean;
  username: string;
}

export interface StatusAwalAplikasi {
  modeAdmin: StatusModeAdmin;
  driveC: InfoDrive | null;
}

export interface HasilRelaunchAdmin {
  status: 'diluncurkan' | 'dibatalkan' | 'gagal';
  pesan: string;
}

export type KategoriSampahId =
  | 'user-temp'
  | 'recycle-bin'
  | 'thumbnail-cache'
  | 'directx-shader'
  | 'user-wer-dumps'
  | 'browser-cache'
  | 'win-temp'
  | 'windows-update'
  | 'delivery-optimization'
  | 'system-logs-dumps'
  | 'dev-npm'
  | 'dev-pip'
  | 'dev-yarn'
  | 'dev-pnpm'
  | 'dev-composer'
  | 'dev-gradle'
  | 'dev-nuget'
  | 'dev-vscode';

export type GrupKategoriSampah = 'aman-user' | 'aman-sistem' | 'dev-cache';

export interface SampelFile {
  nama: string;
  path: string;
  ukuranByte: number;
}

export interface HasilScanKategori {
  id: KategoriSampahId;
  nama: string;
  deskripsi: string;
  konsekuensi?: string;
  grup: GrupKategoriSampah;
  perluAdmin: boolean;
  terkunci: boolean;
  tercentangDefault: boolean;
  totalByte: number;
  jumlahFile: number;
  pathTarget: string[];
  sampelTerbesar: SampelFile[];
  catatan?: string;
}

export interface RingkasanScanSampah {
  kategori: HasilScanKategori[];
  browserAktif: string[];
  totalByteSiapBersih: number;
  waktuScanMs: number;
  dibatalkan: boolean;
}

export interface ProgressScan {
  scope?: ScopeOperasi;
  tahap: string;
  labelAktif: string;
  persen?: number;
  terhitungByte?: number;
}

export interface HasilBersihKategori {
  id: KategoriSampahId;
  nama: string;
  berhasilByte: number;
  jumlahDihapus: number;
  jumlahDilewati: number;
  error?: string;
}

export interface RingkasanBersihSampah {
  hasilPerKategori: HasilBersihKategori[];
  totalDibebaskanByte: number;
  totalFileDihapus: number;
  totalFileDilewati: number;
  dibatalkan?: boolean;
}

export interface ItemBiangKerok {
  nama: string;
  path: string;
  ukuranByte: number;
  penjelasan: string;
  tersedia: boolean;
  aksesDitolak: boolean;
}

export interface ItemInstallerDownloads {
  nama: string;
  path: string;
  ukuranByte: number;
  ekstensi: string;
  diubahPadaMs: number;
  bolehPindahRecycleBin: boolean;
}

export interface NodeStorage {
  nama: string;
  path: string;
  ukuranByte: number;
  apakahFolder: boolean;
  aksesDitolak: boolean;
  bolehPindahRecycleBin: boolean;
  anak?: NodeStorage[];
}

export interface HasilDetektifStorage {
  driveRoot: string;
  driveRoots: string[];
  biangKerok: {
    fileSistem: ItemBiangKerok[];
    topAppData: NodeStorage[];
    installerDownloads: ItemInstallerDownloads[];
    appDataDiDriveLain?: string;
    downloadsDiDriveLain?: string;
  };
  pohonRoot: NodeStorage;
  dibatalkan: boolean;
}

export interface InfoRam {
  totalByte: number;
  terpakaiByte: number;
  tersediaByte: number;
  persentaseTerpakai: number;
}

export interface DetailProses {
  pid: number;
  nama: string;
  memoryByte: number;
  sessionId: number;
  judulJendela?: string;
}

export interface GrupProsesRam {
  namaAplikasi: string;
  totalMemoryByte: number;
  jumlahProses: number;
  adalahSistem: boolean;
  bolehTutup: boolean;
  prosesList: DetailProses[];
}

export interface HasilTutupAplikasi {
  status: 'ditutup' | 'masihAktif' | 'ditolak' | 'gagal';
  pesan: string;
  perluAdmin?: boolean;
}

export type SumberStartup =
  | 'hkcu-run'
  | 'hkcu-folder'
  | 'hklm-run'
  | 'hklm-run32'
  | 'hklm-folder';

export interface ItemStartup {
  id: string;
  nama: string;
  namaNilai: string;
  perintah: string;
  sumber: SumberStartup;
  labelSumber: string;
  aktif: boolean;
  perluAdmin: boolean;
  bisaDiubah: boolean;
}

export type ScopeOperasi = 'cleaner' | 'detektif' | 'ai' | 'virus';

export type JenisScanVirus = 'cepat' | 'penuh' | 'folder';

export interface StatusPerlindungan {
  bisaScan: boolean;
  alasan?: string;
  realTimeAktif: boolean;
  umurDatabaseHari: number | null;
  databaseDiperbaruiPadaMs: number | null;
  scanTerakhirPadaMs: number | null;
  /** null jika daftar pengecualian tidak dapat dibaca (butuh Mode Admin). */
  pengecualian: string[] | null;
}

export type KeparahanAncaman = 'rendah' | 'sedang' | 'tinggi' | 'parah' | 'tidak-diketahui';

export type KondisiAncaman =
  | 'aktif'
  | 'dibersihkan'
  | 'dikarantina'
  | 'dihapus'
  | 'diblokir'
  | 'diizinkan'
  | 'gagal'
  | 'tidak-diketahui';

export interface ItemAncaman {
  id: string;
  nama: string;
  keparahan: KeparahanAncaman;
  aktif: boolean;
  kondisi: KondisiAncaman;
  jalur: string[];
  terdeteksiPadaMs: number | null;
}

/** Ancaman yang benar-benar dilihat pengguna saat mengonfirmasi penanganan. */
export type KonfirmasiAncaman = Pick<ItemAncaman, 'id' | 'jalur'>;

export interface HasilScanVirus {
  jenis: JenisScanVirus;
  status:
    | 'bersih'
    | 'ancaman-ditangani'
    | 'ancaman-aktif'
    | 'perlu-diperiksa'
    | 'dibatalkan'
    | 'gagal';
  pesan: string;
  durasiMs: number;
  targetFolder?: string;
}

export interface HasilPerbaruiVirus {
  berhasil: boolean;
  pesan: string;
}

export interface HasilTanganiAncaman {
  berhasil: boolean;
  sisaAktif: number | null;
  pesan: string;
  perluKonfirmasiUlang?: boolean;
}

export interface OperasiVirusAktif {
  jenis: 'scan' | 'perbarui' | 'tangani';
  jenisScan?: JenisScanVirus;
  /** null selama pengguna masih memilih folder. */
  mulaiPadaMs: number | null;
}

export interface KeadaanOperasiVirus {
  aktif: OperasiVirusAktif | null;
  hasilTerakhir: HasilScanVirus | null;
}

export type ProviderAi = 'gemini' | 'openai-compatible';

export interface KonfigAiPublik {
  provider: ProviderAi;
  model: string;
  baseUrl: string;
  sudahAdaApiKey: boolean;
  petunjukApiKey?: string;
}

export interface InputSimpanKonfigAi {
  provider: ProviderAi;
  model: string;
  baseUrl?: string;
  apiKey?: string;
  hapusApiKey?: boolean;
}

export interface PesanRiwayatAi {
  peran: 'user' | 'asisten';
  teks: string;
}

export interface ItemRekomendasiCleanerAi {
  kategoriId: KategoriSampahId;
  nama: string;
  grup: GrupKategoriSampah;
  totalByte: number;
  jumlahFile: number;
  perluAdmin: boolean;
  terkunci: boolean;
  bisaDipilih: boolean;
  tercentangAwal: boolean;
  status: 'rekomendasi' | 'opsional' | 'jangan-hapus';
  alasan: string;
  konsekuensi?: string;
  catatan?: string;
}

export interface ItemRekomendasiRecycleBinAi {
  nama: string;
  path: string;
  ukuranByte: number;
  status: 'rekomendasi' | 'jangan-hapus';
  bolehPindahRecycleBin: boolean;
  alasan: string;
}

export interface ItemFolderUsulanAi {
  namaFolder: string;
  tujuan: string;
  contohIsi: string[];
}

export interface SaranStrukturFolderAi {
  pathSumber: string;
  ringkasanMasalah: string;
  strukturUsulan: ItemFolderUsulanAi[];
  catatanKeamanan: string;
}

export type KodeErrorAi =
  | 'offline'
  | 'belum-konfig'
  | 'auth'
  | 'rate-limit'
  | 'model-invalid'
  | 'dibatalkan'
  | 'gagal';

export interface HasilPesanAi {
  berhasil: boolean;
  teksJawaban: string;
  kodeError?: KodeErrorAi;
  rekomendasiCleaner?: ItemRekomendasiCleanerAi[];
  rekomendasiRecycleBin?: ItemRekomendasiRecycleBinAi[];
  saranStrukturFolder?: SaranStrukturFolderAi;
  dipakaiFallback?: boolean;
  toolDipanggil?: string[];
  /** Hasil asli dari Defender, bukan tulisan model AI. */
  hasilScanVirus?: HasilScanVirus;
  /** Scan penuh dimulai di latar belakang dan dipantau di menu Pemindai Virus. */
  scanVirusBerjalan?: boolean;
}

export interface HasilUjiKoneksiAi {
  berhasil: boolean;
  pesan: string;
  kodeError?: KodeErrorAi;
}

export interface CleandowsApi {
  ambilStatusAwal(): Promise<StatusAwalAplikasi>;
  mintaModeAdmin(): Promise<HasilRelaunchAdmin>;
  batalkanOperasi(scope?: ScopeOperasi): Promise<void>;
  scanSampah(): Promise<RingkasanScanSampah>;
  bersihkanSampah(kategoriIds: KategoriSampahId[]): Promise<RingkasanBersihSampah>;
  daftarDrive(): Promise<InfoDrive[]>;
  scanDetektifStorage(driveRoots: string | string[]): Promise<HasilDetektifStorage>;
  bukaDiExplorer(targetPath: string): Promise<void>;
  pindahKeRecycleBin(targetPath: string): Promise<{ berhasil: boolean; alasan?: string }>;
  ambilSnapshotRam(): Promise<{ infoRam: InfoRam; daftarGrup: GrupProsesRam[] }>;
  tutupAplikasi(
    pids: number[],
    mode: 'halus' | 'paksa',
    namaAplikasi?: string,
  ): Promise<HasilTutupAplikasi>;
  daftarStartup(): Promise<ItemStartup[]>;
  ubahStatusStartup(opsi: {
    id: string;
    sumber: SumberStartup;
    namaNilai: string;
    aktif: boolean;
  }): Promise<{ berhasil: boolean; alasan?: string }>;
  aiAmbilKonfig(): Promise<KonfigAiPublik>;
  aiSimpanKonfig(input: InputSimpanKonfigAi): Promise<KonfigAiPublik>;
  aiUjiKoneksi(): Promise<HasilUjiKoneksiAi>;
  aiKirimPesan(opsi: { pesan: string; riwayat: PesanRiwayatAi[] }): Promise<HasilPesanAi>;
  virusStatus(): Promise<StatusPerlindungan>;
  virusPerbarui(): Promise<HasilPerbaruiVirus>;
  /** Mengembalikan null jika pengguna menutup dialog pemilihan folder. */
  virusScan(jenis: JenisScanVirus): Promise<HasilScanVirus | null>;
  virusDaftarAncaman(): Promise<ItemAncaman[]>;
  virusTangani(dikonfirmasi: KonfirmasiAncaman[]): Promise<HasilTanganiAncaman>;
  virusOperasi(): Promise<KeadaanOperasiVirus>;
  onProgressScan(callback: (progress: ProgressScan) => void): () => void;
  onProgressBersih(callback: (progress: ProgressScan) => void): () => void;
}
