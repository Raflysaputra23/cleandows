import { describe, expect, it, vi } from 'vitest';
import {
  ambilPathPowershell,
  encodePerintahPowershell,
  formatPesanErrorPowershell,
  jalankanPowershellJson,
  jalankanPowershellTeks,
  pastikanArray,
  sanitasiTeksErrorPowershell,
  type ExecFileRunner,
} from '../electron/main/jembatanWindows';

describe('jembatanWindows', () => {
  it('menyertakan OutputEncoding UTF8 dan mengenkode UTF-16LE base64 secara presisi', () => {
    const skripAsli = "Get-Item -LiteralPath 'C:\\Users\\Rafly\\Folder Baru\\Berkas 测试.txt'";
    const hasilBase64 = encodePerintahPowershell(skripAsli);
    const hasilDecode = Buffer.from(hasilBase64, 'base64').toString('utf16le');

    expect(hasilDecode).toContain('[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;');
    expect(hasilDecode.endsWith(skripAsli)).toBe(true);
    expect(hasilBase64).toBe(Buffer.from(hasilDecode, 'utf16le').toString('base64'));
  });

  it('membatasi pencarian modul ke modul bawaan Windows sebelum perintah lain dijalankan', () => {
    const hasilDecode = Buffer.from(encodePerintahPowershell('Get-MpThreat'), 'base64').toString(
      'utf16le',
    );
    expect(hasilDecode.startsWith('$env:PSModulePath = "$PSHOME\\Modules";')).toBe(true);
  });

  it('memanggil powershell.exe dengan -EncodedCommand tanpa interpolasi shell mentah', async () => {
    const skrip = "Get-ChildItem -LiteralPath 'D:\\Data Uji\\Folder Spasi\\测试' | ConvertTo-Json";
    const mockRunner = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: '{"nama":"ok"}',
      stderr: '',
    });

    const hasil = await jalankanPowershellJson<{ nama: string }>(skrip, {
      timeoutMs: 5000,
      runner: mockRunner,
    });

    expect(hasil).toEqual({ nama: 'ok' });
    expect(mockRunner).toHaveBeenCalledTimes(1);

    const [file, args, options] = mockRunner.mock.calls[0];
    expect(file).toBe(ambilPathPowershell());
    expect(file.toLowerCase()).toMatch(/\\system32\\windowspowershell\\v1\.0\\powershell\.exe$/);
    expect(args[0]).toBe('-NoProfile');
    expect(args[1]).toBe('-NonInteractive');
    expect(args[2]).toBe('-EncodedCommand');
    expect(args[3]).toBe(encodePerintahPowershell(skrip));
    expect(options?.windowsHide).toBe(true);
    expect(options?.timeout).toBe(5000);
    expect(options?.maxBuffer).toBeGreaterThanOrEqual(16 * 1024 * 1024);

    const decodeArg = Buffer.from(args[3], 'base64').toString('utf16le');
    expect(decodeArg).toContain('D:\\Data Uji\\Folder Spasi\\测试');
  });

  it('menormalisasi data 0, 1, dan banyak item lewat pastikanArray serta stdout kosong menjadi null', async () => {
    expect(pastikanArray(null)).toEqual([]);
    expect(pastikanArray(undefined)).toEqual([]);
    expect(pastikanArray({ id: 1 })).toEqual([{ id: 1 }]);

    const daftarAwal = [{ id: 1 }, { id: 2 }];
    expect(pastikanArray(daftarAwal)).toBe(daftarAwal);

    const runnerKosong = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: '   \r\n',
      stderr: '',
    });

    const hasilKosong = await jalankanPowershellJson<unknown>('Get-Item C:\\tidak-ada', {
      runner: runnerKosong,
    });
    expect(hasilKosong).toBeNull();
  });

  it('mengembalikan teks bersih pada jalankanPowershellTeks', async () => {
    const mockRunner = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: '\uFEFF  DESKTOP\\Rafly  \r\n',
      stderr: '',
    });

    const teks = await jalankanPowershellTeks('[Security.Principal.WindowsIdentity]::GetCurrent().Name', {
      runner: mockRunner,
    });
    expect(teks).toBe('DESKTOP\\Rafly');
  });

  it('mensanitasi command line powershell.exe dan -EncodedCommand pada pesan error', () => {
    const errorDenganStderr = Object.assign(
      new Error(
        'Command failed: powershell.exe -NoProfile -NonInteractive -EncodedCommand SQBFAFMAUwBBAEcARQA=\nAccess denied',
      ),
      { stderr: 'Akses ditolak oleh sistem.\r\n' },
    );

    const pesan = formatPesanErrorPowershell(errorDenganStderr);
    expect(pesan).toBe('Akses ditolak oleh sistem.');
    expect(pesan).not.toContain('powershell.exe');
    expect(pesan).not.toContain('-EncodedCommand');
    expect(pesan).not.toContain('SQBFAFMAUwBBAEcARQA=');

    const teksBersih = sanitasiTeksErrorPowershell(
      'Command failed: C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe -NoProfile -EncodedCommand QUJD',
    );
    expect(teksBersih).toBe('');
    expect(formatPesanErrorPowershell(new Error('Command failed: powershell.exe -EncodedCommand QUJD'))).toBe(
      'Perintah PowerShell gagal dijalankan.',
    );

    const errorClixml = Object.assign(
      new Error('Command failed: powershell.exe -EncodedCommand QUJD'),
      {
        stderr:
          '#< CLIXML\r\n<Objs Version="1.1.0.1" xmlns="http://schemas.microsoft.com/powershell/2004/04">' +
          '<S S="Error">Access &amp; izin &lt;ditolak&gt;_x000D__x000A_</S>' +
          '<S S="Error">At line:1 char:1_x000D__x000A_</S>' +
          '<S S="Error">+ throw "rahasia"_x000D__x000A_</S>' +
          '<S S="Error">    + CategoryInfo          : OperationStopped_x000D__x000A_</S>' +
          '<S S="Error">    + FullyQualifiedErrorId : Uji_x000D__x000A_</S></Objs>',
      },
    );
    const pesanClixml = formatPesanErrorPowershell(errorClixml);
    expect(pesanClixml).toBe('Access & izin <ditolak>');
    expect(pesanClixml).not.toContain('CLIXML');
    expect(pesanClixml).not.toContain('throw "rahasia"');
  });
});
