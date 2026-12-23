import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const TIMEOUT_DEFAULT_MS = 30_000;
const MAX_BUFFER_DEFAULT_BYTE = 16 * 1024 * 1024;

export function ambilPathPowershell(env: NodeJS.ProcessEnv = process.env): string {
  const akarWindows = env.SystemRoot?.trim() || env.WINDIR?.trim() || 'C:\\Windows';
  return path.win32.join(akarWindows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

export type ExecFileRunner = (
  file: string,
  args: string[],
  options?: { timeout?: number; maxBuffer?: number; windowsHide?: boolean },
) => Promise<{ stdout: string; stderr: string }>;

const runnerBawaan: ExecFileRunner = async (file, args, options) => {
  const hasil = await execFileAsync(file, args, {
    ...options,
    encoding: 'utf8',
  });
  return {
    stdout: hasil.stdout,
    stderr: hasil.stderr,
  };
};

export function encodePerintahPowershell(script: string): string {
  // Folder modul milik pengguna dicari lebih dulu secara bawaan, sehingga modul palsu di sana bisa
  // menggantikan cmdlet Windows dan ikut berjalan sebagai admin. Batasi ke modul bawaan Windows.
  const skripUtf8 = [
    '$env:PSModulePath = "$PSHOME\\Modules";',
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;',
    script,
  ].join('\n');
  return Buffer.from(skripUtf8, 'utf16le').toString('base64');
}

export function pastikanArray<T>(data: T | T[] | null | undefined): T[] {
  if (data === null || data === undefined) {
    return [];
  }
  return Array.isArray(data) ? data : [data];
}

export async function jalankanPowershellTeks(
  script: string,
  opsi?: { timeoutMs?: number; runner?: ExecFileRunner },
): Promise<string> {
  const runner = opsi?.runner ?? runnerBawaan;
  const encoded = encodePerintahPowershell(script);
  const { stdout } = await runner(
    ambilPathPowershell(),
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    {
      timeout: opsi?.timeoutMs ?? TIMEOUT_DEFAULT_MS,
      maxBuffer: MAX_BUFFER_DEFAULT_BYTE,
      windowsHide: true,
    },
  );
  return stdout.replace(/^\uFEFF/, '').trim();
}

function dekodeEntitasXml(teks: string): string {
  return teks
    .replace(/_x000D__x000A_/gi, '\n')
    .replace(/_x000D_|_x000A_/gi, '\n')
    .replace(/_x0009_/gi, '\t')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function ekstrakPesanClixml(teks: string): string {
  if (!teks.includes('#< CLIXML') && !teks.includes('<Objs ')) {
    return teks;
  }

  const daftarError: string[] = [];
  const regexError = /<S S="Error">([\s\S]*?)<\/S>/gi;
  for (const cocok of teks.matchAll(regexError)) {
    const teksNode = dekodeEntitasXml(cocok[1]);
    for (const baris of teksNode.split(/\r?\n/)) {
      const bersih = baris.trim();
      if (
        !bersih ||
        /^At line:\d+/i.test(bersih) ||
        /^\+\s/.test(bersih) ||
        /^(CategoryInfo|FullyQualifiedErrorId)\s*:/i.test(bersih)
      ) {
        continue;
      }
      daftarError.push(bersih);
    }
  }

  if (daftarError.length > 0) {
    return daftarError.join(' ');
  }

  return teks.replace(/#< CLIXML[\s\S]*?<\/Objs>/gi, '').trim();
}

// Hapus command line powershell.exe, CLIXML mentah, dan payload Base64 agar tidak bocor ke UI
export function sanitasiTeksErrorPowershell(teks: string): string {
  const tanpaClixml = ekstrakPesanClixml(teks);
  return tanpaClixml
    .split(/\r?\n/)
    .map((baris) =>
      baris
        .replace(/^Command failed:\s*.*powershell\.exe\b.*(?:-EncodedCommand\s+[A-Za-z0-9+/=]+)?/i, '')
        .replace(/powershell\.exe\b.*?-EncodedCommand\s+[A-Za-z0-9+/=]+/gi, '')
        .replace(/-EncodedCommand\s+[A-Za-z0-9+/=]+/gi, '')
        .trim(),
    )
    .filter(Boolean)
    .join(' ');
}

export function formatPesanErrorPowershell(
  err: unknown,
  fallback = 'Perintah PowerShell gagal dijalankan.',
): string {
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
  return bersih || fallback;
}

export async function jalankanPowershellJson<T>(
  script: string,
  opsi?: { timeoutMs?: number; runner?: ExecFileRunner },
): Promise<T> {
  const teks = await jalankanPowershellTeks(script, opsi);
  if (!teks) {
    return null as T;
  }
  return JSON.parse(teks) as T;
}
