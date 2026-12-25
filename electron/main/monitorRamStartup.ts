import os from 'node:os';
import type {
  DetailProses,
  GrupProsesRam,
  HasilTutupAplikasi,
  InfoRam,
  ItemStartup,
  SumberStartup,
} from '../../shared/types';
import { hitungPersentase } from '../../shared/formatUkuran';
import {
  formatPesanErrorPowershell,
  jalankanPowershellJson,
  jalankanPowershellTeks,
  pastikanArray,
  type ExecFileRunner,
} from './jembatanWindows';

export interface RawProsesWindows {
  pid: number;
  nama: string;
  memoryByte: number;
  sessionId: number;
  judulJendela?: string;
}

export const BLOCKLIST_PROSES_KRITIS: ReadonlySet<string> = new Set([
  'system',
  'idle',
  'registry',
  'smss',
  'csrss',
  'wininit',
  'services',
  'lsass',
  'svchost',
  'winlogon',
  'dwm',
  'explorer',
  'memory compression',
  'searchhost',
  'startmenuexperiencehost',
  'shellexperiencehost',
  'msmpeng',
  'securityhealthservice',
  'audiodg',
  'fontdrvhost',
  'conhost',
  'ctfmon',
  // Komponen shell dan keamanan Windows yang berjalan di sesi pengguna
  'sihost',
  'shellhost',
  'runtimebroker',
  'applicationframehost',
  'textinputhost',
  'taskhostw',
  'dllhost',
  'backgroundtaskhost',
  'useroobebroker',
  'lockapp',
  'logonui',
  'userinit',
  'consent',
  'smartscreen',
  'securityhealthsystray',
  'defendersessionhelper',
  'tabtip',
]);

interface KonfigSumberStartup {
  tipe: 'registry' | 'folder';
  pathSumber: string;
  pathApproved: string;
  perluAdmin: boolean;
  labelSumber: string;
}

const KONFIG_SUMBER_STARTUP: Record<SumberStartup, KonfigSumberStartup> = {
  'hkcu-run': {
    tipe: 'registry',
    pathSumber: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    pathApproved: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run',
    perluAdmin: false,
    labelSumber: 'Registry User',
  },
  'hkcu-folder': {
    tipe: 'folder',
    pathSumber: '$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs\\Startup',
    pathApproved:
      'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder',
    perluAdmin: false,
    labelSumber: 'Folder Startup User',
  },
  'hklm-run': {
    tipe: 'registry',
    pathSumber: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    pathApproved: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run',
    perluAdmin: true,
    labelSumber: 'Registry Sistem',
  },
  'hklm-run32': {
    tipe: 'registry',
    pathSumber: 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run',
    pathApproved:
      'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32',
    perluAdmin: true,
    labelSumber: 'Registry Sistem (32-bit)',
  },
  'hklm-folder': {
    tipe: 'folder',
    pathSumber: '$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Startup',
    pathApproved:
      'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder',
    perluAdmin: true,
    labelSumber: 'Folder Startup Sistem',
  },
};

const OFFSET_EPOCH_FILETIME_MS = 11644473600000;
const TUNGGU_HALUS_DEFAULT_MS = 3000;
const TUNGGU_HALUS_MAKS_MS = 30_000;

interface RawItemProsesPs {
  Id?: number | null;
  ProcessName?: string | null;
  WorkingSet64?: number | null;
  WorkingSetPrivate?: number | null;
  SessionId?: number | null;
  MainWindowTitle?: string | null;
}

interface RawSnapshotRamPs {
  totalByte?: number | null;
  tersediaByte?: number | null;
  proses?: RawItemProsesPs | RawItemProsesPs[] | null;
}

interface RawItemStartupPs {
  sumber?: string | null;
  namaNilai?: string | null;
  perintah?: string | null;
  approvedBase64?: string | null;
}

function keBase64Utf8(teks: string): string {
  return Buffer.from(teks, 'utf8').toString('base64');
}

function ekspresiDecodeBase64Ps(teks: string): string {
  return `[System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${keBase64Utf8(teks)}'))`;
}

function normalisasiNamaProses(nama: string): string {
  return nama.trim().toLowerCase().replace(/\.exe$/i, '');
}

function rapikanNamaAplikasi(nama: string): string {
  const bersih = nama.trim().replace(/\.exe$/i, '');
  return bersih || nama.trim();
}

export function apakahProsesDilindungi(
  proses: { nama: string; pid: number; sessionId: number },
  selfPids: ReadonlySet<number>,
): boolean {
  if (proses.pid <= 4 || proses.sessionId === 0 || selfPids.has(proses.pid)) {
    return true;
  }
  return BLOCKLIST_PROSES_KRITIS.has(normalisasiNamaProses(proses.nama));
}

export function kelompokkanProsesRam(
  daftarMentah: RawProsesWindows[],
  selfPids: ReadonlySet<number>,
): GrupProsesRam[] {
  const petaGrup = new Map<string, { namaAplikasi: string; prosesList: DetailProses[] }>();

  for (const item of daftarMentah) {
    const kunci = normalisasiNamaProses(item.nama);
    const judulBersih =
      typeof item.judulJendela === 'string' && item.judulJendela.trim().length > 0
        ? item.judulJendela.trim()
        : undefined;
    const detail: DetailProses = {
      pid: item.pid,
      nama: item.nama,
      memoryByte: Number.isFinite(item.memoryByte) ? Math.max(0, item.memoryByte) : 0,
      sessionId: item.sessionId,
      ...(judulBersih ? { judulJendela: judulBersih } : {}),
    };

    const grup = petaGrup.get(kunci);
    if (grup) {
      grup.prosesList.push(detail);
    } else {
      petaGrup.set(kunci, {
        namaAplikasi: rapikanNamaAplikasi(item.nama),
        prosesList: [detail],
      });
    }
  }

  const hasil: GrupProsesRam[] = [];
  for (const grup of petaGrup.values()) {
    grup.prosesList.sort((a, b) => b.memoryByte - a.memoryByte);
    const totalMemoryByte = grup.prosesList.reduce((jumlah, p) => jumlah + p.memoryByte, 0);
    const adalahSistem = grup.prosesList.some(
      (p) => p.sessionId === 0 || BLOCKLIST_PROSES_KRITIS.has(normalisasiNamaProses(p.nama)),
    );
    const bolehTutup = !grup.prosesList.some((p) => apakahProsesDilindungi(p, selfPids));

    hasil.push({
      namaAplikasi: grup.namaAplikasi,
      totalMemoryByte,
      jumlahProses: grup.prosesList.length,
      adalahSistem,
      bolehTutup,
      prosesList: grup.prosesList,
    });
  }

  hasil.sort((a, b) => b.totalMemoryByte - a.totalMemoryByte);
  return hasil;
}

export async function ambilSnapshotRam(opsi?: {
  selfPids?: ReadonlySet<number>;
  deps?: { runner?: ExecFileRunner };
}): Promise<{ infoRam: InfoRam; daftarGrup: GrupProsesRam[] }> {
  const selfPids = opsi?.selfPids ?? new Set([process.pid]);
  const skrip = [
    '$ramTotal = 0',
    '$ramTersedia = 0',
    'try {',
    '  $os = Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction Stop',
    '  $ramTotal = [int64]$os.TotalVisibleMemorySize * 1024',
    '  $ramTersedia = [int64]$os.FreePhysicalMemory * 1024',
    '} catch {',
    '  $ramTotal = 0',
    '  $ramTersedia = 0',
    '}',
    // WorkingSet64 memuat memori bersama yang terhitung berulang di tiap proses. Pakai working set
    // privat (ukuran yang sama dengan Task Manager). PID 0 dilewati karena juga dipakai baris _Total.
    '$privat = @{}',
    'try {',
    "  foreach ($i in @(Get-CimInstance -Query 'SELECT IDProcess, WorkingSetPrivate FROM Win32_PerfRawData_PerfProc_Process WHERE IDProcess <> 0' -ErrorAction Stop)) {",
    '    $privat[[int]$i.IDProcess] = [int64]$i.WorkingSetPrivate',
    '  }',
    '} catch {',
    '  $privat = @{}',
    '}',
    "$proses = @(Get-Process -ErrorAction SilentlyContinue | Select-Object Id, ProcessName, WorkingSet64, SessionId, MainWindowTitle, @{ Name = 'WorkingSetPrivate'; Expression = { $privat[[int]$_.Id] } })",
    '[PSCustomObject]@{',
    '  totalByte = $ramTotal',
    '  tersediaByte = $ramTersedia',
    '  proses = $proses',
    '} | ConvertTo-Json -Depth 4 -Compress',
  ].join('\n');

  const data = await jalankanPowershellJson<RawSnapshotRamPs | null>(skrip, {
    runner: opsi?.deps?.runner,
  });

  const totalPs = Number(data?.totalByte ?? 0);
  const pakaiPs = Number.isFinite(totalPs) && totalPs > 0;
  const totalByte = pakaiPs ? totalPs : os.totalmem();
  const tersediaMentah = pakaiPs ? Number(data?.tersediaByte ?? 0) : os.freemem();
  const tersediaValid = Number.isFinite(tersediaMentah) ? Math.max(0, tersediaMentah) : 0;
  const tersediaByte = Math.min(totalByte, tersediaValid);
  const terpakaiByte = Math.max(0, totalByte - tersediaByte);

  const infoRam: InfoRam = {
    totalByte,
    terpakaiByte,
    tersediaByte,
    persentaseTerpakai: hitungPersentase(terpakaiByte, totalByte),
  };

  // SessionId tidak terbaca dianggap 0 agar proses tidak sengaja dibuka akses tutupnya
  const daftarMentah: RawProsesWindows[] = [];
  for (const item of pastikanArray(data?.proses)) {
    const pid = Number(item.Id);
    const nama = typeof item.ProcessName === 'string' ? item.ProcessName.trim() : '';
    if (!Number.isInteger(pid) || pid < 0 || !nama) {
      continue;
    }
    const memoryMentah = Number(item.WorkingSetPrivate ?? item.WorkingSet64);
    const sessionId = Number.isInteger(item.SessionId) ? Number(item.SessionId) : 0;
    const judulJendela =
      typeof item.MainWindowTitle === 'string' && item.MainWindowTitle.trim().length > 0
        ? item.MainWindowTitle.trim()
        : undefined;

    daftarMentah.push({
      pid,
      nama,
      memoryByte: Number.isFinite(memoryMentah) ? Math.max(0, memoryMentah) : 0,
      sessionId,
      judulJendela,
    });
  }

  return {
    infoRam,
    daftarGrup: kelompokkanProsesRam(daftarMentah, selfPids),
  };
}

function bangunLiteralBlocklistPs(): string {
  const daftar = Array.from(BLOCKLIST_PROSES_KRITIS, (nama) => `'${nama}'`);
  return `@(${daftar.join(', ')})`;
}

// Aplikasi bisa membuat proses baru setelah daftar PID diambil. Beri jeda singkat agar proses anak
// sempat ikut keluar, lalu tandai masih hidup bila proses senama tetap ada.
function bangunBlokCekSenama(
  nama: string | undefined,
  selfPids: ReadonlySet<number>,
): { definisi: string[]; tunggu: string[] } {
  if (!nama) {
    return { definisi: [], tunggu: [] };
  }
  return {
    definisi: [
      `$namaApp = ${ekspresiDecodeBase64Ps(nama)}`,
      `$selfIds = @(${Array.from(selfPids).join(', ')})`,
      'function Get-ProsesSenama {',
      '  Get-Process -ErrorAction SilentlyContinue | Where-Object {',
      "    $_.SessionId -ne 0 -and $selfIds -notcontains $_.Id -and ($_.ProcessName -replace '\\.exe$', '') -eq $namaApp",
      '  }',
      '}',
    ],
    tunggu: [
      'if (-not $masihHidup) {',
      '  $batasSenama = [DateTime]::UtcNow.AddMilliseconds(1500)',
      '  while (@(Get-ProsesSenama).Count -gt 0) {',
      '    if ([DateTime]::UtcNow -ge $batasSenama) { $masihHidup = $true; break }',
      '    Start-Sleep -Milliseconds 150',
      '  }',
      '}',
    ],
  };
}

export async function tutupAplikasiAman(opsi: {
  pids: number[];
  mode: 'halus' | 'paksa';
  namaAplikasiDiharapkan?: string;
  tungguMs?: number;
  selfPids?: ReadonlySet<number>;
  deps?: { runner?: ExecFileRunner };
}): Promise<HasilTutupAplikasi> {
  if (!Array.isArray(opsi.pids) || opsi.pids.length === 0) {
    return { status: 'ditolak', pesan: 'Daftar PID tidak boleh kosong.' };
  }

  const targetPids = Array.from(new Set(opsi.pids));
  if (targetPids.some((pid) => !Number.isSafeInteger(pid) || pid <= 0)) {
    return { status: 'ditolak', pesan: 'Daftar PID tidak valid.' };
  }

  const selfPids = opsi.selfPids ?? new Set([process.pid]);
  if (targetPids.some((pid) => pid <= 4 || selfPids.has(pid))) {
    return {
      status: 'ditolak',
      pesan: 'Proses sistem atau proses Cleandows sendiri tidak boleh ditutup.',
    };
  }

  const namaDiharapkanNorm = opsi.namaAplikasiDiharapkan?.trim()
    ? normalisasiNamaProses(opsi.namaAplikasiDiharapkan)
    : undefined;
  const cekSenama = bangunBlokCekSenama(namaDiharapkanNorm, selfPids);

  const skripCek = [
    ...cekSenama.definisi,
    `$targetIds = @(${targetPids.join(', ')})`,
    '$proses = @(Get-Process -Id $targetIds -ErrorAction SilentlyContinue | Select-Object Id, ProcessName, SessionId)',
    ...(namaDiharapkanNorm
      ? [
          'if ($proses.Count -eq 0) {',
          '  $masihHidup = $false',
          ...cekSenama.tunggu,
          "  if ($masihHidup) { '{\"pengganti\":true}'; exit 0 }",
          '}',
        ]
      : []),
    'ConvertTo-Json -InputObject $proses -Compress',
  ].join('\n');

  let prosesAktif: RawItemProsesPs[];
  try {
    const hasilCek = await jalankanPowershellJson<
      RawItemProsesPs | RawItemProsesPs[] | { pengganti: true } | null
    >(skripCek, { runner: opsi.deps?.runner });
    if (hasilCek && 'pengganti' in hasilCek) {
      return {
        status: 'masihAktif',
        pesan: 'Aplikasi masih berjalan dengan proses baru. Coba tutup sekali lagi.',
      };
    }
    prosesAktif = pastikanArray(hasilCek);
  } catch (err) {
    const pesanError = formatPesanErrorPowershell(err);
    return { status: 'gagal', pesan: `Gagal memeriksa proses target: ${pesanError}` };
  }

  if (prosesAktif.length === 0) {
    return { status: 'ditutup', pesan: 'Aplikasi sudah tidak berjalan.' };
  }

  const entriHarapan: string[] = [];
  for (const item of prosesAktif) {
    const pid = Number(item.Id);
    const nama = typeof item.ProcessName === 'string' ? item.ProcessName.trim() : '';
    const sessionId = Number.isInteger(item.SessionId) ? Number(item.SessionId) : 0;

    if (
      !Number.isSafeInteger(pid) ||
      !nama ||
      apakahProsesDilindungi({ pid, nama, sessionId }, selfPids) ||
      (namaDiharapkanNorm && normalisasiNamaProses(nama) !== namaDiharapkanNorm)
    ) {
      return {
        status: 'ditolak',
        pesan: 'Proses target tidak sesuai dengan aplikasi atau dilindungi sistem.',
      };
    }
    entriHarapan.push(`'${pid}' = ${ekspresiDecodeBase64Ps(normalisasiNamaProses(nama))}`);
  }

  // Cocokkan ulang semua target sebelum mengirim sinyal tutup agar PID reuse atau metadata null tidak lolos sebagian
  const blokValidasiAman = [
    ...cekSenama.definisi,
    `$targetIds = @(${targetPids.join(', ')})`,
    `$namaHarapan = @{ ${entriHarapan.join('; ')} }`,
    `$blocklist = ${bangunLiteralBlocklistPs()}`,
    '$amanProcs = @()',
    'foreach ($id in $targetIds) {',
    '  if (-not $namaHarapan.ContainsKey([string]$id)) { continue }',
    '  $p = Get-Process -Id $id -ErrorAction SilentlyContinue',
    '  if ($null -ne $p) {',
    '    if ($p.Id -le 4 -or $null -eq $p.SessionId -or $p.SessionId -isnot [int] -or $p.SessionId -eq 0 -or [string]::IsNullOrWhiteSpace($p.ProcessName)) {',
    "      'ditolak'",
    '      exit 0',
    '    }',
    '    $namaNormal = $p.ProcessName.ToLowerInvariant()',
    '    if ($blocklist -contains $namaNormal -or $namaNormal -ne $namaHarapan[[string]$id]) {',
    "      'ditolak'",
    '      exit 0',
    '    }',
    '    $amanProcs += $p',
    '  }',
    '}',
  ];

  const tungguMs = Number.isFinite(opsi.tungguMs)
    ? Math.max(0, Math.min(TUNGGU_HALUS_MAKS_MS, Math.trunc(opsi.tungguMs as number)))
    : TUNGGU_HALUS_DEFAULT_MS;

  const skripAksi =
    opsi.mode === 'halus'
      ? [
          ...blokValidasiAman,
          `$batas = [DateTime]::UtcNow.AddMilliseconds(${tungguMs})`,
          '$cekIds = @()',
          '$terkirimTutup = $false',
          'foreach ($p in $amanProcs) {',
          '  try {',
          '    if ($p.MainWindowHandle -ne [IntPtr]::Zero -and $p.CloseMainWindow()) { $terkirimTutup = $true }',
          '  } catch {}',
          '  $cekIds += $p.Id',
          '}',
          'if ($cekIds.Count -gt 0 -and -not $terkirimTutup) {',
          "  'masihAktif'",
          '  exit 0',
          '}',
          '$masihHidup = $false',
          'if ($cekIds.Count -gt 0) {',
          '  do {',
          '    $aktif = @(Get-Process -Id $cekIds -ErrorAction SilentlyContinue)',
          '    if ($aktif.Count -eq 0) {',
          '      $masihHidup = $false',
          '      break',
          '    }',
          '    $masihHidup = $true',
          '    if ([DateTime]::UtcNow -ge $batas) { break }',
          '    Start-Sleep -Milliseconds 150',
          '  } while ($true)',
          '}',
          ...cekSenama.tunggu,
          "if ($masihHidup) { 'masihAktif' } else { 'ditutup' }",
        ].join('\n')
      : [
          ...blokValidasiAman,
          '$aksesDitolak = $false',
          '$errorLain = $null',
          '$cekIds = @()',
          'foreach ($p in $amanProcs) {',
          '  $cekIds += $p.Id',
          '  try {',
          '    Stop-Process -Id $p.Id -Force -ErrorAction Stop',
          '  } catch {',
          '    $masihAda = Get-Process -Id $p.Id -ErrorAction SilentlyContinue',
          '    if ($null -eq $masihAda) { continue }',
          '    $msg = $_.Exception.Message',
          '    if ($_.Exception -is [System.ComponentModel.Win32Exception] -or $msg -match "Access is denied|UnauthorizedAccess|denied|ditolak|privilege") {',
          '      $aksesDitolak = $true',
          '    } elseif ($null -eq $errorLain) {',
          '      $errorLain = $msg',
          '    }',
          '  }',
          '}',
          "if ($aksesDitolak) { 'perluAdmin'; exit 0 }",
          'if ($null -ne $errorLain) { throw $errorLain }',
          '$masihHidup = $false',
          'if ($cekIds.Count -gt 0) {',
          '  $batas = [DateTime]::UtcNow.AddMilliseconds(1500)',
          '  do {',
          '    $aktif = @(Get-Process -Id $cekIds -ErrorAction SilentlyContinue)',
          '    if ($aktif.Count -eq 0) {',
          '      $masihHidup = $false',
          '      break',
          '    }',
          '    $masihHidup = $true',
          '    if ([DateTime]::UtcNow -ge $batas) { break }',
          '    Start-Sleep -Milliseconds 150',
          '  } while ($true)',
          '}',
          ...cekSenama.tunggu,
          "if ($masihHidup) { 'masihAktif' } else { 'ditutup' }",
        ].join('\n');

  try {
    const status = await jalankanPowershellTeks(skripAksi, {
      timeoutMs: opsi.mode === 'halus' ? Math.max(30_000, tungguMs + 10_000) : 30_000,
      runner: opsi.deps?.runner,
    });

    if (status === 'ditolak') {
      return {
        status: 'ditolak',
        pesan: 'Proses sistem atau proses dilindungi tidak boleh ditutup.',
      };
    }
    if (status === 'perluAdmin') {
      return {
        status: 'gagal',
        perluAdmin: true,
        pesan:
          'Akses ditolak (Access is denied). Proses ini berjalan dengan hak Administrator — aktifkan Mode Admin di Cleandows untuk menutupnya.',
      };
    }
    if (status === 'masihAktif') {
      return {
        status: 'masihAktif',
        pesan:
          opsi.mode === 'paksa'
            ? 'Proses masih aktif setelah ditutup paksa. Aplikasi kemungkinan dilindungi atau dijalankan ulang oleh launcher/service pendampingnya.'
            : 'Aplikasi masih berjalan setelah diminta menutup secara halus.',
      };
    }
    if (status === 'ditutup') {
      return {
        status: 'ditutup',
        pesan: 'Aplikasi berhasil ditutup.',
      };
    }
    return {
      status: 'gagal',
      pesan: 'Respons penutupan aplikasi tidak dikenali.',
    };
  } catch (err) {
    const pesanError = formatPesanErrorPowershell(err);
    const perluAdmin = /access is denied|unauthorizedaccess|akses ditolak/i.test(pesanError);
    return {
      status: 'gagal',
      ...(perluAdmin ? { perluAdmin: true } : {}),
      pesan: perluAdmin
        ? `Gagal menutup aplikasi (${pesanError}). Aktifkan Mode Admin di Cleandows untuk menutup proses ini.`
        : `Gagal menutup aplikasi: ${pesanError}`,
    };
  }
}

export function decodeStartupApproved(bytes: Uint8Array | null | undefined): boolean {
  if (!bytes || bytes.length === 0) {
    return true;
  }
  return (bytes[0] & 0x01) !== 1;
}

export function encodeStartupApproved(aktif: boolean, nowMs: number = Date.now()): number[] {
  if (aktif) {
    return [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }

  const ms = Number.isFinite(nowMs) ? Math.trunc(nowMs) : Date.now();
  const filetimeMentah = BigInt(ms + OFFSET_EPOCH_FILETIME_MS) * 10000n;
  const filetime = filetimeMentah > 0n ? filetimeMentah : 0n;
  const hasil = [0x03, 0, 0, 0];

  for (let i = 0; i < 8; i += 1) {
    hasil.push(Number((filetime >> BigInt(i * 8)) & 0xffn));
  }
  return hasil;
}

export async function daftarAplikasiStartup(opsi: {
  isAdmin: boolean;
  deps?: { runner?: ExecFileRunner };
}): Promise<ItemStartup[]> {
  const entriSumber = (Object.entries(KONFIG_SUMBER_STARTUP) as [SumberStartup, KonfigSumberStartup][]).map(
    ([sumber, konfig]) =>
      `@{ sumber = '${sumber}'; tipe = '${konfig.tipe}'; pathSumber = "${konfig.pathSumber}"; pathApproved = '${konfig.pathApproved}' }`,
  );

  const skrip = [
    '$hasil = @()',
    `$sumberList = @(\n  ${entriSumber.join(',\n  ')}\n)`,
    'foreach ($s in $sumberList) {',
    '  $approvedKey = Get-Item -LiteralPath $s.pathApproved -ErrorAction SilentlyContinue',
    "  if ($s.tipe -eq 'registry') {",
    '    $runKey = Get-Item -LiteralPath $s.pathSumber -ErrorAction SilentlyContinue',
    '    if ($null -eq $runKey) { continue }',
    '    foreach ($nama in $runKey.GetValueNames()) {',
    '      if ([string]::IsNullOrEmpty($nama)) { continue }',
    '      $perintah = [string]$runKey.GetValue($nama, "", [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)',
    // Jangan tulis `$raw = if (...) {...}`: keluaran if mengurai byte[] menjadi Object[], sehingga
    // pemeriksaan tipe di bawah gagal dan semua entri nonaktif terbaca aktif.
    '      $raw = $null',
    '      if ($null -ne $approvedKey) { $raw = $approvedKey.GetValue($nama) }',
    '      $approvedBase64 = if ($raw -is [byte[]]) { [Convert]::ToBase64String($raw) } else { $null }',
    '      $hasil += [PSCustomObject]@{ sumber = $s.sumber; namaNilai = $nama; perintah = $perintah; approvedBase64 = $approvedBase64 }',
    '    }',
    '  } else {',
    '    $files = @(Get-ChildItem -LiteralPath $s.pathSumber -File -ErrorAction SilentlyContinue)',
    '    foreach ($file in $files) {',
    "      if ($file.Name -ieq 'desktop.ini') { continue }",
    '      $raw = $null',
    '      if ($null -ne $approvedKey) { $raw = $approvedKey.GetValue($file.Name) }',
    '      $approvedBase64 = if ($raw -is [byte[]]) { [Convert]::ToBase64String($raw) } else { $null }',
    '      $hasil += [PSCustomObject]@{ sumber = $s.sumber; namaNilai = $file.Name; perintah = $file.FullName; approvedBase64 = $approvedBase64 }',
    '    }',
    '  }',
    '}',
    'ConvertTo-Json -InputObject $hasil -Depth 4 -Compress',
  ].join('\n');

  const rawData = await jalankanPowershellJson<RawItemStartupPs | RawItemStartupPs[] | null>(skrip, {
    runner: opsi.deps?.runner,
  });

  const daftar: ItemStartup[] = [];
  for (const item of pastikanArray(rawData)) {
    const sumber = item.sumber;
    if (!sumber || !Object.prototype.hasOwnProperty.call(KONFIG_SUMBER_STARTUP, sumber)) {
      continue;
    }
    const namaNilai = typeof item.namaNilai === 'string' ? item.namaNilai : '';
    if (!namaNilai) {
      continue;
    }

    const konfig = KONFIG_SUMBER_STARTUP[sumber as SumberStartup];
    const approvedBytes =
      typeof item.approvedBase64 === 'string' && item.approvedBase64.length > 0
        ? Buffer.from(item.approvedBase64, 'base64')
        : null;
    const namaTampilan =
      konfig.tipe === 'folder' ? namaNilai.replace(/\.lnk$/i, '') : namaNilai;

    daftar.push({
      id: `${sumber}:${namaNilai}`,
      nama: namaTampilan,
      namaNilai,
      perintah: typeof item.perintah === 'string' ? item.perintah : '',
      sumber: sumber as SumberStartup,
      labelSumber: konfig.labelSumber,
      aktif: decodeStartupApproved(approvedBytes),
      perluAdmin: konfig.perluAdmin,
      bisaDiubah: !konfig.perluAdmin || opsi.isAdmin,
    });
  }

  return daftar;
}

export async function ubahStatusStartup(opsi: {
  id: string;
  sumber: SumberStartup;
  namaNilai: string;
  aktif: boolean;
  isAdmin: boolean;
  deps?: { runner?: ExecFileRunner };
}): Promise<{ berhasil: boolean; alasan?: string }> {
  if (!Object.prototype.hasOwnProperty.call(KONFIG_SUMBER_STARTUP, opsi.sumber)) {
    return { berhasil: false, alasan: 'Sumber startup tidak dikenal.' };
  }

  const konfig = KONFIG_SUMBER_STARTUP[opsi.sumber];
  if (konfig.perluAdmin && !opsi.isAdmin) {
    return {
      berhasil: false,
      alasan: 'Perlu Mode Admin untuk mengubah item startup sistem.',
    };
  }

  if (typeof opsi.namaNilai !== 'string' || opsi.namaNilai.trim().length === 0) {
    return { berhasil: false, alasan: 'Nama entri startup tidak valid.' };
  }

  const bytes = encodeStartupApproved(opsi.aktif);
  const skrip = [
    `$approvedPath = '${konfig.pathApproved}'`,
    `$namaNilai = ${ekspresiDecodeBase64Ps(opsi.namaNilai)}`,
    `[byte[]]$data = @(${bytes.join(', ')})`,
    'if (-not (Test-Path -LiteralPath $approvedPath)) {',
    '  $null = New-Item -Path $approvedPath -Force -ErrorAction Stop',
    '}',
    'Set-ItemProperty -LiteralPath $approvedPath -Name $namaNilai -Value $data -Type Binary -ErrorAction Stop',
    "'ok'",
  ].join('\n');

  try {
    await jalankanPowershellTeks(skrip, { runner: opsi.deps?.runner });
    return { berhasil: true };
  } catch (err) {
    const pesanError = formatPesanErrorPowershell(err);
    return { berhasil: false, alasan: `Gagal mengubah status startup: ${pesanError}` };
  }
}
