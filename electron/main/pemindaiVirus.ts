import { execFile } from 'node:child_process';
import fs from 'node:fs';
import type {
  HasilPerbaruiVirus,
  HasilScanVirus,
  HasilTanganiAncaman,
  ItemAncaman,
  JenisScanVirus,
  KeparahanAncaman,
  KondisiAncaman,
  KonfirmasiAncaman,
  StatusPerlindungan,
} from '../../shared/types';
import {
  formatPesanErrorPowershell,
  jalankanPowershellJson,
  jalankanPowershellTeks,
  pastikanArray,
  type ExecFileRunner,
} from './jembatanWindows';
import {
  apakahAdaIndukTautan,
  apakahTautanAtauReparse,
  validasiPathDiDalamRoot,
} from './penjagaKeamananPath';

const TIMEOUT_PERBARUI_MS = 5 * 60 * 1000;
const TIMEOUT_TANGANI_MS = 5 * 60 * 1000;
const MAX_BUFFER_BYTE = 16 * 1024 * 1024;

const KODE_SCAN: Record<JenisScanVirus, string> = { cepat: '1', penuh: '2', folder: '3' };

const KEPARAHAN: Record<number, KeparahanAncaman> = {
  1: 'rendah',
  2: 'sedang',
  4: 'tinggi',
  5: 'parah',
};

export type ProsesRunner = (
  file: string,
  args: string[],
  opsi: { signal?: AbortSignal; timeoutMs?: number },
) => Promise<{ kode: number | null; stdout: string }>;

export interface PemindaiVirusDeps {
  runner?: ExecFileRunner;
  prosesRunner?: ProsesRunner;
  cariMpCmdRun?: () => Promise<string>;
  sekarang?: () => number;
  lstat?: typeof fs.promises.lstat;
  realpath?: (target: string) => Promise<string>;
}

// Menghentikan MpCmdRun ikut membatalkan scan di layanan Defender.
// "MpCmdRun -Scan -Cancel" tidak dipakai karena ditolak tanpa hak admin.
const prosesRunnerBawaan: ProsesRunner = (file, args, { signal, timeoutMs }) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      resolve({ kode: null, stdout: '' });
      return;
    }
    const hentikan = () => {
      anak.kill();
    };
    const anak = execFile(
      file,
      args,
      { encoding: 'utf8', windowsHide: true, maxBuffer: MAX_BUFFER_BYTE, timeout: timeoutMs ?? 0 },
      (err, stdout) => {
        signal?.removeEventListener('abort', hentikan);
        if (!err) {
          resolve({ kode: 0, stdout });
        } else if (typeof err.code === 'number' || err.killed || err.signal) {
          resolve({ kode: typeof err.code === 'number' ? err.code : null, stdout });
        } else {
          reject(err);
        }
      },
    );
    signal?.addEventListener('abort', hentikan, { once: true });
  });

// Lokasi diambil dari registry sistem yang hanya bisa diubah admin, bukan dari variabel lingkungan
const SKRIP_CARI_MPCMDRUN = `
$folder = @()
try {
  $folder += (Get-ItemProperty -LiteralPath 'HKLM:\\SOFTWARE\\Microsoft\\Windows Defender' -ErrorAction Stop).InstallLocation
} catch {}
$folder += Join-Path ([Environment]::GetFolderPath('ProgramFiles')) 'Windows Defender'
foreach ($f in $folder) {
  if (-not $f) { continue }
  $exe = Join-Path $f 'MpCmdRun.exe'
  if (Test-Path -LiteralPath $exe -PathType Leaf) { $exe; break }
}`;

export async function cariPathMpCmdRun(deps?: { runner?: ExecFileRunner }): Promise<string> {
  const target = await jalankanPowershellTeks(SKRIP_CARI_MPCMDRUN, { runner: deps?.runner });
  if (!/^[a-z]:\\[^\r\n]*\\MpCmdRun\.exe$/i.test(target)) {
    throw new Error('Program pemindai Microsoft Defender tidak ditemukan di komputer ini.');
  }
  return target;
}

const FUNGSI_WAKTU = `
$ErrorActionPreference = 'Stop'
function ConvertTo-Ms($w) {
  if ($null -eq $w) { return $null }
  $ms = ([DateTimeOffset]$w).ToUnixTimeMilliseconds()
  if ($ms -le 0) { return $null }
  return $ms
}`;

const SKRIP_STATUS = `${FUNGSI_WAKTU}
$lain = @()
try {
  $lain = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct |
    Where-Object { $_.displayName -notmatch 'Defender' } | ForEach-Object { [string]$_.displayName })
} catch {}
$s = Get-MpComputerStatus
# Windows menyembunyikan daftar pengecualian dari pengguna non-admin
$pengecualian = $null
$prinsipal = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if ($prinsipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  try {
    $p = Get-MpPreference
    $pengecualian = @(@($p.ExclusionPath) + @($p.ExclusionExtension) + @($p.ExclusionProcess) |
      Where-Object { $_ } | ForEach-Object { [string]$_ })
  } catch {}
}
[PSCustomObject]@{
  antivirusAktif = [bool]$s.AntivirusEnabled
  mode = [string]$s.AMRunningMode
  realTimeAktif = [bool]$s.RealTimeProtectionEnabled
  umurDatabaseHari = $s.AntivirusSignatureAge
  databaseDiperbaruiMs = ConvertTo-Ms $s.AntivirusSignatureLastUpdated
  scanCepatMs = ConvertTo-Ms $s.QuickScanEndTime
  scanPenuhMs = ConvertTo-Ms $s.FullScanEndTime
  antivirusLain = $lain
  pengecualian = $pengecualian
} | ConvertTo-Json -Compress`;

const SKRIP_ANCAMAN = `${FUNGSI_WAKTU}
$deteksi = @(foreach ($d in @(Get-MpThreatDetection)) {
  if ($null -eq $d) { continue }
  $waktu = @((ConvertTo-Ms $d.InitialDetectionTime), (ConvertTo-Ms $d.LastThreatStatusChangeTime)) |
    Where-Object { $null -ne $_ } | Sort-Object | Select-Object -Last 1
  [PSCustomObject]@{
    id = [string]$d.ThreatID
    statusId = [int]$d.ThreatStatusID
    sukses = [bool]$d.ActionSuccess
    waktuMs = $waktu
    jalur = @($d.Resources | ForEach-Object { [string]$_ })
  }
})
$ancaman = @(foreach ($t in @(Get-MpThreat)) {
  if ($null -eq $t) { continue }
  [PSCustomObject]@{
    id = [string]$t.ThreatID
    nama = [string]$t.ThreatName
    severityId = [int]$t.SeverityID
    aktif = [bool]$t.IsActive
    jalur = @($t.Resources | ForEach-Object { [string]$_ })
  }
})
[PSCustomObject]@{ ancaman = $ancaman; deteksi = $deteksi } | ConvertTo-Json -Depth 4 -Compress`;

interface StatusMentah {
  antivirusAktif: boolean;
  mode: string;
  realTimeAktif: boolean;
  umurDatabaseHari: number | null;
  databaseDiperbaruiMs: number | null;
  scanCepatMs: number | null;
  scanPenuhMs: number | null;
  antivirusLain: string | string[] | null;
  pengecualian: string | string[] | null;
}

interface AncamanMentah {
  id: string;
  nama: string;
  severityId: number;
  aktif: boolean;
  jalur: string | string[] | null;
}

interface DeteksiMentah {
  id: string;
  statusId: number;
  sukses: boolean;
  waktuMs: number | null;
  jalur: string | string[] | null;
}

interface DaftarMentah {
  ancaman: AncamanMentah | AncamanMentah[] | null;
  deteksi: DeteksiMentah | DeteksiMentah[] | null;
}

const KONDISI_STATUS: Record<number, KondisiAncaman> = {
  2: 'dibersihkan',
  3: 'dikarantina',
  4: 'dihapus',
  5: 'diizinkan',
  6: 'diblokir',
};

// File dengan kondisi ini mungkin masih ada di disk walau Defender tidak menganggapnya aktif
const KONDISI_BELUM_BERES: KondisiAncaman[] = ['gagal', 'diizinkan', 'tidak-diketahui'];

function rapikanJalur(mentah: string | string[] | null): string[] {
  return pastikanArray(mentah)
    .map((jalur) => jalur.replace(/^[a-z]+:_/i, '').trim())
    .filter(Boolean);
}

function tentukanKondisi(deteksi: DeteksiMentah): KondisiAncaman {
  // Dokumentasi Microsoft berbeda soal arti tiap kode di atas 100, tetapi semuanya berarti gagal
  if (deteksi.statusId >= 100) {
    return 'gagal';
  }
  const kondisi = KONDISI_STATUS[deteksi.statusId] ?? 'tidak-diketahui';
  return !deteksi.sukses && !KONDISI_BELUM_BERES.includes(kondisi) ? 'gagal' : kondisi;
}

// Satu ancaman bisa muncul di beberapa lokasi: pakai status terbaru tiap lokasi, lalu tonjolkan
// lokasi yang belum beres
function gabungkanKondisi(daftar: DeteksiMentah[]): KondisiAncaman {
  const perLokasi = new Map<string, KondisiAncaman>();
  for (const deteksi of [...daftar].sort((a, b) => (a.waktuMs ?? 0) - (b.waktuMs ?? 0))) {
    const jalur = rapikanJalur(deteksi.jalur);
    for (const lokasi of jalur.length > 0 ? jalur : ['']) {
      perLokasi.set(lokasi.toLowerCase(), tentukanKondisi(deteksi));
    }
  }
  const semua = [...perLokasi.values()];
  return (
    KONDISI_BELUM_BERES.find((kondisi) => semua.includes(kondisi)) ??
    semua[semua.length - 1] ??
    'tidak-diketahui'
  );
}

export async function ambilStatusPerlindungan(
  deps?: PemindaiVirusDeps,
): Promise<StatusPerlindungan> {
  let mentah: StatusMentah | null = null;
  let alasan: string | undefined;
  try {
    mentah = await jalankanPowershellJson<StatusMentah | null>(SKRIP_STATUS, {
      runner: deps?.runner,
    });
  } catch (err) {
    alasan = `Status Microsoft Defender tidak dapat dibaca. ${formatPesanErrorPowershell(err)}`;
  }

  if (!mentah) {
    return {
      bisaScan: false,
      realTimeAktif: false,
      umurDatabaseHari: null,
      databaseDiperbaruiPadaMs: null,
      scanTerakhirPadaMs: null,
      pengecualian: null,
      alasan: alasan ?? 'Status Microsoft Defender tidak dapat dibaca.',
    };
  }

  const antivirusLain = pastikanArray(mentah.antivirusLain).filter(Boolean);
  const bisaScan = mentah.antivirusAktif && !/passive|not running/i.test(mentah.mode);
  const scanTerakhir = Math.max(mentah.scanCepatMs ?? 0, mentah.scanPenuhMs ?? 0);
  return {
    bisaScan,
    realTimeAktif: mentah.realTimeAktif,
    umurDatabaseHari: mentah.umurDatabaseHari,
    databaseDiperbaruiPadaMs: mentah.databaseDiperbaruiMs,
    scanTerakhirPadaMs: scanTerakhir || null,
    pengecualian: mentah.pengecualian === null ? null : pastikanArray(mentah.pengecualian),
    ...(bisaScan
      ? {}
      : {
          alasan:
            antivirusLain.length > 0
              ? `Microsoft Defender tidak aktif karena ada antivirus lain: ${antivirusLain.join(', ')}. Pakai aplikasi tersebut untuk memindai.`
              : 'Microsoft Defender sedang nonaktif. Aktifkan lewat Windows Security untuk memindai.',
        }),
  };
}

export async function ambilDaftarAncaman(deps?: PemindaiVirusDeps): Promise<ItemAncaman[]> {
  const mentah = await jalankanPowershellJson<DaftarMentah | null>(SKRIP_ANCAMAN, {
    runner: deps?.runner,
  });
  // Skrip selalu mencetak objek, jadi keluaran kosong berarti gagal dan bukan "tanpa ancaman"
  if (!mentah) {
    throw new Error('Defender tidak mengembalikan daftar ancaman.');
  }

  const semuaDeteksi = pastikanArray(mentah.deteksi);
  return pastikanArray(mentah.ancaman)
    .map((item): ItemAncaman => {
      const deteksi = semuaDeteksi.filter((d) => d.id === item.id);
      return {
        id: item.id,
        nama: item.nama || 'Ancaman tanpa nama',
        keparahan: KEPARAHAN[item.severityId] ?? 'tidak-diketahui',
        aktif: item.aktif,
        kondisi: item.aktif ? 'aktif' : gabungkanKondisi(deteksi),
        // Setelah dikarantina, lokasi file hanya tersisa di catatan deteksi
        jalur: [
          ...new Set([item.jalur, ...deteksi.map((d) => d.jalur)].flatMap((j) => rapikanJalur(j))),
        ],
        terdeteksiPadaMs: deteksi.reduce<number | null>(
          (terbaru, d) => (d.waktuMs !== null && d.waktuMs > (terbaru ?? 0) ? d.waktuMs : terbaru),
          null,
        ),
      };
    })
    .sort(
      (a, b) =>
        Number(b.aktif) - Number(a.aktif) || (b.terdeteksiPadaMs ?? 0) - (a.terdeteksiPadaMs ?? 0),
    );
}

async function hitungPerluDiperiksa(
  daftar: ItemAncaman[],
  targetFolder: string | undefined,
  lstat: typeof fs.promises.lstat,
): Promise<number> {
  let jumlah = 0;
  for (const item of daftar) {
    if (item.aktif || !KONDISI_BELUM_BERES.includes(item.kondisi)) {
      continue;
    }
    // Ancaman di dalam arsip ditulis "C:\a.zip->isi.exe"; yang diperiksa adalah file arsipnya
    const daftarFile = item.jalur
      .map((jalur) => jalur.split(/->|\|/)[0])
      .filter((jalur) => /^[a-z]:\\/i.test(jalur));
    if (daftarFile.length === 0) {
      jumlah += item.kondisi === 'tidak-diketahui' ? 0 : 1;
      continue;
    }
    for (const file of daftarFile) {
      if (targetFolder && !validasiPathDiDalamRoot(targetFolder, file)) {
        continue;
      }
      const hilang = await lstat(file).then(
        () => false,
        (err: NodeJS.ErrnoException) => err.code === 'ENOENT' || err.code === 'ENOTDIR',
      );
      if (!hilang) {
        jumlah += 1;
        break;
      }
    }
  }
  return jumlah;
}

export async function perbaruiDatabaseVirus(
  deps?: PemindaiVirusDeps & { signal?: AbortSignal },
): Promise<HasilPerbaruiVirus> {
  try {
    const mpCmdRun = await (deps?.cariMpCmdRun ?? (() => cariPathMpCmdRun(deps)))();
    const { kode } = await (deps?.prosesRunner ?? prosesRunnerBawaan)(
      mpCmdRun,
      ['-SignatureUpdate'],
      { signal: deps?.signal, timeoutMs: TIMEOUT_PERBARUI_MS },
    );
    return kode === 0
      ? { berhasil: true, pesan: 'Database virus sudah versi terbaru.' }
      : {
          berhasil: false,
          pesan: 'Database virus gagal diperbarui. Periksa koneksi internet lalu coba lagi.',
        };
  } catch (err) {
    return { berhasil: false, pesan: err instanceof Error ? err.message : String(err) };
  }
}

async function periksaTargetFolder(
  target: string | undefined,
  lstat: typeof fs.promises.lstat,
  realpath: (target: string) => Promise<string>,
): Promise<{ folder: string } | { penolakan: string }> {
  const penolakanJaringan = 'Folder harus berada di drive komputer ini, bukan lokasi jaringan.';
  if (!target || !/^[a-z]:\\/i.test(target)) {
    return { penolakan: penolakanJaringan };
  }
  try {
    if ((await apakahTautanAtauReparse(target, { lstat })) || (await apakahAdaIndukTautan(target, lstat))) {
      return {
        penolakan: 'Folder berupa tautan (symlink/junction) tidak dapat dipindai. Pilih folder aslinya.',
      };
    }
    if (!(await lstat(target)).isDirectory()) {
      return { penolakan: 'Target scan harus berupa folder.' };
    }
    // Drive jaringan yang dipetakan (misalnya Z:) baru terlihat sebagai \\server setelah diresolusi
    const folder = await realpath(target);
    return /^[a-z]:\\/i.test(folder) ? { folder } : { penolakan: penolakanJaringan };
  } catch {
    return { penolakan: 'Folder tidak ditemukan atau tidak dapat diakses.' };
  }
}

export async function pindaiVirus(
  opsi: { jenis: JenisScanVirus; targetFolder?: string; signal?: AbortSignal },
  deps?: PemindaiVirusDeps,
): Promise<HasilScanVirus> {
  const sekarang = deps?.sekarang ?? Date.now;
  const lstat = deps?.lstat ?? fs.promises.lstat;
  const mulai = sekarang();
  const susun = (status: HasilScanVirus['status'], pesan: string): HasilScanVirus => ({
    jenis: opsi.jenis,
    status,
    pesan,
    durasiMs: sekarang() - mulai,
    ...(opsi.targetFolder ? { targetFolder: opsi.targetFolder } : {}),
  });
  const batal = () =>
    susun('dibatalkan', 'Scan dibatalkan sebelum selesai, jadi komputer belum diperiksa sepenuhnya.');

  const args = ['-Scan', '-ScanType', KODE_SCAN[opsi.jenis]];
  let folder: string | undefined;
  if (opsi.jenis === 'folder') {
    const target = await periksaTargetFolder(
      opsi.targetFolder,
      lstat,
      deps?.realpath ?? ((jalur) => fs.promises.realpath(jalur)),
    );
    if ('penolakan' in target) {
      return susun('gagal', target.penolakan);
    }
    folder = target.folder;
    args.push('-File', folder);
  }

  const status = await ambilStatusPerlindungan(deps);
  if (opsi.signal?.aborted) {
    return batal();
  }
  if (!status.bisaScan) {
    return susun('gagal', status.alasan ?? 'Microsoft Defender tidak tersedia.');
  }

  let kode: number | null;
  let stdout: string;
  try {
    const mpCmdRun = await (deps?.cariMpCmdRun ?? (() => cariPathMpCmdRun(deps)))();
    ({ kode, stdout } = await (deps?.prosesRunner ?? prosesRunnerBawaan)(mpCmdRun, args, {
      signal: opsi.signal,
    }));
  } catch (err) {
    return susun('gagal', `Scan tidak dapat dijalankan. ${formatPesanErrorPowershell(err)}`);
  }
  if (opsi.signal?.aborted) {
    return batal();
  }

  let daftar: ItemAncaman[];
  let jumlahPerluDiperiksa: number;
  try {
    daftar = await ambilDaftarAncaman(deps);
    jumlahPerluDiperiksa = await hitungPerluDiperiksa(daftar, folder, lstat);
  } catch (err) {
    return susun(
      'gagal',
      `Daftar ancaman tidak dapat dibaca, jadi hasil scan belum bisa dipastikan. ${formatPesanErrorPowershell(err)}`,
    );
  }

  const jumlahBaru = daftar.filter((item) => (item.terdeteksiPadaMs ?? 0) >= mulai).length;
  const temuanBaru = jumlahBaru > 0 ? `${jumlahBaru} ancaman ditemukan selama scan. ` : '';
  // Kode 2 mencakup scan error, jadi tidak pernah boleh dianggap bersih
  const tidakTuntas = kode !== 0 ? ' Defender juga melaporkan scan tidak tuntas.' : '';

  const jumlahAktif = daftar.filter((item) => item.aktif).length;
  if (jumlahAktif > 0) {
    return susun(
      'ancaman-aktif',
      `${jumlahAktif} ancaman masih aktif dan perlu ditangani.${tidakTuntas}`,
    );
  }
  if (jumlahPerluDiperiksa > 0) {
    return susun(
      'perlu-diperiksa',
      `${temuanBaru}${jumlahPerluDiperiksa} ancaman pernah diizinkan, gagal ditangani, atau statusnya tidak jelas, sehingga filenya mungkin masih ada. Periksa riwayat di bawah.${tidakTuntas}`,
    );
  }
  if (kode !== 0) {
    return susun(
      'gagal',
      `${temuanBaru}Defender melaporkan scan tidak tuntas, jadi hasilnya belum bisa dipastikan. Coba lagi atau periksa Windows Security.`,
    );
  }
  // Pola diikat ke akhir baris agar nama folder tidak bisa meniru pesan Defender
  if (/ was skipped\.\s*$/im.test(stdout)) {
    return susun(
      'gagal',
      `${temuanBaru}Defender melewati lokasi ini, jadi isinya tidak diperiksa. Lokasi ini mungkin masuk daftar pengecualian di Windows Security.`,
    );
  }
  if (jumlahBaru > 0) {
    return susun(
      'ancaman-ditangani',
      `${jumlahBaru} ancaman ditemukan dan sudah tidak aktif menurut Defender.`,
    );
  }
  if (/ found [1-9]\d* (?:threats?|detections?)\.\s*$|LIST OF DETECTED THREATS/im.test(stdout)) {
    return susun(
      'gagal',
      'Defender menemukan ancaman, tetapi rinciannya tidak terbaca. Buka Windows Security untuk memeriksanya.',
    );
  }
  // Tidak adanya kabar buruk belum cukup: Defender harus menyatakan scan benar-benar selesai
  const buktiSelesai = opsi.jenis === 'folder' ? / found no threats\.\s*$/im : /^Scan finished\.\s*$/im;
  if (!buktiSelesai.test(stdout)) {
    return susun(
      'gagal',
      'Defender tidak memberi konfirmasi bahwa scan selesai, jadi hasilnya belum bisa dipastikan.',
    );
  }
  return susun('bersih', 'Tidak ada ancaman terdeteksi pada area yang dipindai.');
}

export async function tanganiAncamanAktif(
  dikonfirmasi: KonfirmasiAncaman[],
  deps?: PemindaiVirusDeps,
): Promise<HasilTanganiAncaman> {
  // Remove-MpThreat selalu menangani semua ancaman aktif, jadi pastikan pengguna sudah melihat
  // semuanya, termasuk setiap lokasi filenya
  const jalurDilihat = new Map(dikonfirmasi.map((item) => [item.id, new Set(item.jalur)]));
  let sebelum: ItemAncaman[];
  try {
    sebelum = (await ambilDaftarAncaman(deps)).filter((item) => item.aktif);
  } catch (err) {
    return {
      berhasil: false,
      sisaAktif: null,
      pesan: `Tidak ada yang diubah karena daftar ancaman tidak dapat dibaca. ${formatPesanErrorPowershell(err)}`,
    };
  }
  if (sebelum.length === 0) {
    return { berhasil: true, sisaAktif: 0, pesan: 'Tidak ada lagi ancaman aktif menurut Defender.' };
  }
  const adaYangBaru = sebelum.some((item) => {
    const dilihat = jalurDilihat.get(item.id);
    return !dilihat || item.jalur.some((jalur) => !dilihat.has(jalur));
  });
  if (adaYangBaru) {
    return {
      berhasil: false,
      sisaAktif: sebelum.length,
      perluKonfirmasiUlang: true,
      pesan: 'Daftar ancaman berubah sejak Anda membukanya, jadi belum ada yang ditangani. Periksa daftar terbaru lalu konfirmasi lagi.',
    };
  }

  let pesanError: string | undefined;
  try {
    await jalankanPowershellTeks("$ErrorActionPreference = 'Stop'\nRemove-MpThreat", {
      runner: deps?.runner,
      timeoutMs: TIMEOUT_TANGANI_MS,
    });
  } catch (err) {
    pesanError = formatPesanErrorPowershell(err);
  }

  // Keberhasilan ditentukan dari kondisi akhir, bukan dari perintahnya
  try {
    const sesudah = await ambilDaftarAncaman(deps);
    const sisaAktif = sesudah.filter((item) => item.aktif).length;
    if (sisaAktif > 0) {
      return {
        berhasil: false,
        sisaAktif,
        pesan: `${sisaAktif} ancaman masih aktif. ${pesanError ?? 'Mungkin perlu restart atau penanganan lewat Windows Security.'}`,
      };
    }
    const belumBeres = sesudah.filter(
      (item) => jalurDilihat.has(item.id) && KONDISI_BELUM_BERES.includes(item.kondisi),
    ).length;
    if (belumBeres > 0) {
      return {
        berhasil: false,
        sisaAktif,
        pesan: `${belumBeres} ancaman belum dipastikan tertangani. Periksa riwayat di bawah atau buka Windows Security.`,
      };
    }
    return { berhasil: true, sisaAktif, pesan: 'Semua ancaman aktif sudah ditangani Defender.' };
  } catch (err) {
    return {
      berhasil: false,
      sisaAktif: null,
      pesan: `Hasil penanganan tidak dapat dipastikan. ${pesanError ?? formatPesanErrorPowershell(err)}`,
    };
  }
}
