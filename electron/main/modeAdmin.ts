import type { HasilRelaunchAdmin, StatusModeAdmin } from '../../shared/types';
import {
  jalankanPowershellJson,
  jalankanPowershellTeks,
  type ExecFileRunner,
} from './jembatanWindows';

const POLA_BATAL_UAC = /\(1223\)|canceled by the user|cancelled by the user/i;

function keBase64Utf8(teks: string): string {
  return Buffer.from(teks, 'utf8').toString('base64');
}

function kutipArgumenWindows(arg: string): string {
  if (arg.length > 0 && !/[\s"]/.test(arg)) {
    return arg;
  }

  // Kutip argumen sesuai aturan CommandLineToArgvW agar spasi, kutip ganda, dan backslash akhir tetap utuh
  let hasil = '"';
  let jumlahBackslash = 0;

  for (let i = 0; i < arg.length; i += 1) {
    const karakter = arg[i];
    if (karakter === '\\') {
      jumlahBackslash += 1;
    } else if (karakter === '"') {
      hasil += `${'\\'.repeat(jumlahBackslash * 2 + 1)}"`;
      jumlahBackslash = 0;
    } else {
      hasil += `${'\\'.repeat(jumlahBackslash)}${karakter}`;
      jumlahBackslash = 0;
    }
  }

  hasil += `${'\\'.repeat(jumlahBackslash * 2)}"`;
  return hasil;
}

function bangunSkripRelaunch(filePath: string, args: string[]): string {
  // Sandikan path dan string argumen via Base64 agar aman dari interpolasi shell
  const baris = [
    `$filePath = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${keBase64Utf8(filePath)}'))`,
  ];

  let perintahStartProcess = 'Start-Process -FilePath $filePath -Verb RunAs -ErrorAction Stop';
  if (args.length > 0) {
    const argString = args.map(kutipArgumenWindows).join(' ');
    baris.push(
      `$argString = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${keBase64Utf8(argString)}'))`,
    );
    perintahStartProcess =
      'Start-Process -FilePath $filePath -ArgumentList $argString -Verb RunAs -ErrorAction Stop';
  }

  // Petakan Win32Exception 1223 (batal UAC) ke exit code 1223 agar tidak tergantung locale pesan error
  baris.push(
    'try {',
    `  ${perintahStartProcess}`,
    '} catch {',
    '  if ($_.Exception.NativeErrorCode -eq 1223 -or ($_.Exception.InnerException -and $_.Exception.InnerException.NativeErrorCode -eq 1223)) {',
    '    exit 1223',
    '  }',
    '  throw',
    '}',
  );

  return baris.join('\n');
}

function apakahBatalUac(err: unknown): boolean {
  if (typeof err === 'object' && err !== null) {
    const catatan = err as { code?: unknown; message?: unknown; stderr?: unknown };
    if (catatan.code === 1223 || catatan.code === '1223') {
      return true;
    }
    const gabungan = `${String(catatan.message ?? '')} ${String(catatan.stderr ?? '')}`;
    if (POLA_BATAL_UAC.test(gabungan)) {
      return true;
    }
  }
  return POLA_BATAL_UAC.test(String(err));
}

// Hapus command line powershell.exe dan payload Base64 agar tidak bocor ke pesan error UI
function sanitasiTeksErrorPowershell(teks: string): string {
  return teks
    .split(/\r?\n/)
    .map((baris) =>
      baris
        .replace(/^Command failed:\s*.*powershell\.exe\b.*(?:-EncodedCommand\s+[A-Za-z0-9+/=]+)?/i, '')
        .replace(/powershell\.exe\b.*?-EncodedCommand\s+[A-Za-z0-9+/=]+/gi, '')
        .trim(),
    )
    .filter(Boolean)
    .join(' ');
}

function formatPesanErrorRelaunch(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    const catatan = err as { stderr?: unknown; message?: unknown };
    if (typeof catatan.stderr === 'string') {
      const stderrBersih = sanitasiTeksErrorPowershell(catatan.stderr);
      if (stderrBersih) {
        return stderrBersih;
      }
    }
    if (typeof catatan.message === 'string') {
      const messageBersih = sanitasiTeksErrorPowershell(catatan.message);
      if (messageBersih) {
        return messageBersih;
      }
    }
  }

  const teksMentah = err instanceof Error ? err.message : String(err);
  const bersih = sanitasiTeksErrorPowershell(teksMentah);
  return bersih || 'Perintah elevasi PowerShell gagal dijalankan.';
}

export async function cekStatusAdmin(deps?: {
  runner?: ExecFileRunner;
}): Promise<StatusModeAdmin> {
  const skrip = [
    '$identitas = [Security.Principal.WindowsIdentity]::GetCurrent()',
    '$principal = New-Object Security.Principal.WindowsPrincipal($identitas)',
    '$isAdmin = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)',
    '[PSCustomObject]@{ isAdmin = $isAdmin; username = $identitas.Name } | ConvertTo-Json -Compress',
  ].join('\n');

  const hasil = await jalankanPowershellJson<StatusModeAdmin | null>(skrip, {
    runner: deps?.runner,
  });

  return {
    isAdmin: Boolean(hasil?.isAdmin),
    username: typeof hasil?.username === 'string' ? hasil.username : '',
  };
}

export function bangunArgumenRelaunch(opsi: {
  isPackaged: boolean;
  execPath: string;
  appPath: string;
  devServerUrl?: string;
}): { filePath: string; args: string[] } {
  if (opsi.isPackaged) {
    return {
      filePath: opsi.execPath,
      args: [],
    };
  }

  const args = [opsi.appPath];
  if (opsi.devServerUrl) {
    args.push(`--dev-url=${opsi.devServerUrl}`);
  }

  return {
    filePath: opsi.execPath,
    args,
  };
}

export async function mintaModeAdmin(deps: {
  isPackaged: boolean;
  execPath: string;
  appPath: string;
  devServerUrl?: string;
  releaseSingleInstanceLock: () => void;
  quit: () => void;
  runner?: ExecFileRunner;
}): Promise<HasilRelaunchAdmin> {
  const { filePath, args } = bangunArgumenRelaunch({
    isPackaged: deps.isPackaged,
    execPath: deps.execPath,
    appPath: deps.appPath,
    devServerUrl: deps.devServerUrl,
  });

  const skrip = bangunSkripRelaunch(filePath, args);

  // Lepas single-instance lock sebelum meluncurkan proses baru dengan hak Admin
  deps.releaseSingleInstanceLock();

  try {
    await jalankanPowershellTeks(skrip, { runner: deps.runner });
    deps.quit();
    return {
      status: 'diluncurkan',
      pesan: 'Cleandows sedang dibuka ulang dalam Mode Admin.',
    };
  } catch (err) {
    if (apakahBatalUac(err)) {
      return {
        status: 'dibatalkan',
        pesan: 'Mode Admin dibatalkan. Cleandows tetap berjalan dalam Mode Normal.',
      };
    }

    const pesanError = formatPesanErrorRelaunch(err);
    return {
      status: 'gagal',
      pesan: `Gagal meluncurkan Mode Admin: ${pesanError}`,
    };
  }
}
