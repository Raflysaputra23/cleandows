import type { HasilRelaunchAdmin, StatusModeAdmin } from '../../shared/types';
import {
  jalankanPowershellJson,
  jalankanPowershellTeks,
  type ExecFileRunner,
} from './jembatanWindows';

function keBase64Utf8(teks: string): string {
  return Buffer.from(teks, 'utf8').toString('base64');
}

function bangunSkripRelaunch(filePath: string, args: string[]): string {
  // Sandikan setiap argumen via Base64 agar aman terhadap spasi, tanda kutip, dan Unicode
  const baris = [
    `$filePath = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${keBase64Utf8(filePath)}'))`,
  ];

  if (args.length > 0) {
    const daftarBase64 = args.map((item) => `'${keBase64Utf8(item)}'`).join(', ');
    baris.push(`$argBase64 = @(${daftarBase64})`);
    baris.push(
      '$argList = $argBase64 | ForEach-Object { [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($_)) }',
    );
    baris.push(
      'Start-Process -FilePath $filePath -ArgumentList $argList -Verb RunAs -ErrorAction Stop',
    );
  } else {
    baris.push('Start-Process -FilePath $filePath -Verb RunAs -ErrorAction Stop');
  }

  return baris.join('\n');
}

function apakahBatalUac(err: unknown): boolean {
  if (typeof err === 'object' && err !== null) {
    const catatan = err as { code?: unknown; message?: unknown; stderr?: unknown };
    if (catatan.code === 1223 || catatan.code === '1223') {
      return true;
    }
    const gabungan = `${String(catatan.message ?? '')} ${String(catatan.stderr ?? '')}`;
    if (/\b1223\b|canceled by the user|cancelled by the user/i.test(gabungan)) {
      return true;
    }
  }
  return /\b1223\b|canceled by the user|cancelled by the user/i.test(String(err));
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

    const pesanError = err instanceof Error ? err.message : String(err);
    return {
      status: 'gagal',
      pesan: `Gagal meluncurkan Mode Admin: ${pesanError}`,
    };
  }
}
