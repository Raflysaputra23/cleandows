import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const TIMEOUT_DEFAULT_MS = 30_000;
const MAX_BUFFER_DEFAULT_BYTE = 16 * 1024 * 1024;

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
  const skripUtf8 = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;\n${script}`;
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
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    {
      timeout: opsi?.timeoutMs ?? TIMEOUT_DEFAULT_MS,
      maxBuffer: MAX_BUFFER_DEFAULT_BYTE,
      windowsHide: true,
    },
  );
  return stdout.replace(/^\uFEFF/, '').trim();
}

// Hapus command line powershell.exe dan payload Base64 agar tidak bocor ke pesan error UI
export function sanitasiTeksErrorPowershell(teks: string): string {
  return teks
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
