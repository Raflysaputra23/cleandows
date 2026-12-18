import { describe, expect, it, vi } from 'vitest';
import type { ExecFileRunner } from '../electron/main/jembatanWindows';
import {
  bangunArgumenRelaunch,
  cekStatusAdmin,
  mintaModeAdmin,
} from '../electron/main/modeAdmin';

function decodeCommand(args: string[]): string {
  return Buffer.from(args[3], 'base64').toString('utf16le');
}

function ekstrakLiteralBase64(skrip: string, namaVariabel: string): string[] {
  const regex = new RegExp(
    `\\$${namaVariabel}\\s*=\\s*\\[System\\.Text\\.Encoding\\]::UTF8\\.GetString\\(\\[System\\.Convert\\]::FromBase64String\\('([^']+)'\\)\\)`,
    'g',
  );
  return Array.from(skrip.matchAll(regex), (cocok) =>
    Buffer.from(cocok[1], 'base64').toString('utf8'),
  );
}

describe('modeAdmin', () => {
  it('mengecek status admin dari output JSON PowerShell', async () => {
    const mockRunner = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: '{"isAdmin":true,"username":"PC-RAFLY\\\\Rafly"}',
      stderr: '',
    });

    const status = await cekStatusAdmin({ runner: mockRunner });
    expect(status).toEqual({
      isAdmin: true,
      username: 'PC-RAFLY\\Rafly',
    });

    const [, args] = mockRunner.mock.calls[0];
    expect(decodeCommand(args)).toContain('WindowsBuiltInRole');
  });

  it('membangun argumen relaunch untuk mode packaged dan development', () => {
    expect(
      bangunArgumenRelaunch({
        isPackaged: true,
        execPath: 'D:\\Cleandows\\Cleandows.exe',
        appPath: 'D:\\Cleandows\\resources\\app.asar',
        devServerUrl: 'http://localhost:5173',
      }),
    ).toEqual({
      filePath: 'D:\\Cleandows\\Cleandows.exe',
      args: [],
    });

    expect(
      bangunArgumenRelaunch({
        isPackaged: false,
        execPath: 'D:\\Repo\\node_modules\\electron\\dist\\electron.exe',
        appPath: 'D:\\Repo\\Cleandows App',
        devServerUrl: 'http://localhost:5173',
      }),
    ).toEqual({
      filePath: 'D:\\Repo\\node_modules\\electron\\dist\\electron.exe',
      args: ['D:\\Repo\\Cleandows App', '--dev-url=http://localhost:5173'],
    });
  });

  it('melepas lock, mengutip argumen CommandLineToArgvW, dan menutup app saat relaunch sukses', async () => {
    const urutan: string[] = [];
    const releaseSingleInstanceLock = vi.fn(() => {
      urutan.push('release');
    });
    const quit = vi.fn(() => {
      urutan.push('quit');
    });
    const mockRunner = vi.fn<ExecFileRunner>().mockImplementation(async () => {
      urutan.push('runner');
      return { stdout: '', stderr: '' };
    });

    const hasil = await mintaModeAdmin({
      isPackaged: false,
      execPath: 'D:\\Repo\\Folder Spasi\\electron.exe',
      appPath: 'D:\\Repo\\Folder "Uji"\\',
      devServerUrl: 'http://localhost:5173',
      releaseSingleInstanceLock,
      quit,
      runner: mockRunner,
    });

    expect(urutan).toEqual(['release', 'runner', 'quit']);
    expect(hasil).toEqual({
      status: 'diluncurkan',
      pesan: expect.any(String),
    });

    const [, args, options] = mockRunner.mock.calls[0];
    expect(options?.timeout).toBeGreaterThanOrEqual(120_000);
    const skrip = decodeCommand(args);
    expect(skrip).toContain('Start-Process');
    expect(skrip).toContain('-ArgumentList $argString');
    expect(skrip).toContain('-Verb RunAs');
    expect(skrip).toContain('NativeErrorCode -eq 1223');
    expect(skrip).toContain('exit 1223');
    expect(skrip).not.toContain('Folder "Uji"');

    const [decodedFilePath] = ekstrakLiteralBase64(skrip, 'filePath');
    const [decodedArgString] = ekstrakLiteralBase64(skrip, 'argString');
    expect(decodedFilePath).toBe('D:\\Repo\\Folder Spasi\\electron.exe');
    expect(decodedArgString).toBe('"D:\\Repo\\Folder \\"Uji\\"\\\\" --dev-url=http://localhost:5173');
  });

  it('mengembalikan status dibatalkan tanpa menutup aplikasi saat UAC exit code 1223', async () => {
    const releaseSingleInstanceLock = vi.fn();
    const quit = vi.fn();
    const errorBatal = Object.assign(new Error('Command failed: powershell.exe'), {
      code: 1223,
    });
    const mockRunner = vi.fn<ExecFileRunner>().mockRejectedValue(errorBatal);

    const hasil = await mintaModeAdmin({
      isPackaged: true,
      execPath: 'D:\\Cleandows\\Cleandows.exe',
      appPath: 'D:\\Cleandows\\app.asar',
      releaseSingleInstanceLock,
      quit,
      runner: mockRunner,
    });

    expect(releaseSingleInstanceLock).toHaveBeenCalledTimes(1);
    expect(quit).not.toHaveBeenCalled();
    expect(hasil).toEqual({
      status: 'dibatalkan',
      pesan: expect.stringContaining('dibatalkan'),
    });
  });

  it('mengembalikan status dibatalkan saat code 1 tetapi pesan menyebut canceled by the user tanpa 1223', async () => {
    const releaseSingleInstanceLock = vi.fn();
    const quit = vi.fn();
    const errorBatal = Object.assign(
      new Error('The operation was canceled by the user'),
      { code: 1 },
    );
    const mockRunner = vi.fn<ExecFileRunner>().mockRejectedValue(errorBatal);

    const hasil = await mintaModeAdmin({
      isPackaged: true,
      execPath: 'D:\\Cleandows\\Cleandows.exe',
      appPath: 'D:\\Cleandows\\app.asar',
      releaseSingleInstanceLock,
      quit,
      runner: mockRunner,
    });

    expect(quit).not.toHaveBeenCalled();
    expect(hasil).toEqual({
      status: 'dibatalkan',
      pesan: expect.stringContaining('dibatalkan'),
    });
  });

  it('tetap mengembalikan status gagal saat error non-UAC memuat angka 1223 pada path', async () => {
    const releaseSingleInstanceLock = vi.fn();
    const quit = vi.fn();
    const errorPath = Object.assign(
      new Error("File 'D:\\app-1223\\Cleandows.exe' tidak ditemukan"),
      { code: 1 },
    );
    const mockRunner = vi.fn<ExecFileRunner>().mockRejectedValue(errorPath);

    const hasil = await mintaModeAdmin({
      isPackaged: true,
      execPath: 'D:\\app-1223\\Cleandows.exe',
      appPath: 'D:\\app-1223\\app.asar',
      releaseSingleInstanceLock,
      quit,
      runner: mockRunner,
    });

    expect(quit).not.toHaveBeenCalled();
    expect(hasil.status).toBe('gagal');
    expect(hasil.pesan).toContain('Gagal');
  });

  it('mengembalikan status gagal tanpa menutup aplikasi saat relaunch mengalami error lain', async () => {
    const releaseSingleInstanceLock = vi.fn();
    const quit = vi.fn();
    const mockRunner = vi
      .fn<ExecFileRunner>()
      .mockRejectedValue(new Error('File executable tidak ditemukan'));

    const hasil = await mintaModeAdmin({
      isPackaged: true,
      execPath: 'D:\\Cleandows\\Cleandows.exe',
      appPath: 'D:\\Cleandows\\app.asar',
      releaseSingleInstanceLock,
      quit,
      runner: mockRunner,
    });

    expect(quit).not.toHaveBeenCalled();
    expect(hasil.status).toBe('gagal');
    expect(hasil.pesan).toContain('Gagal');
  });

  it('mensanitasi pesan error non-1223 agar tidak membocorkan powershell.exe atau -EncodedCommand', async () => {
    const releaseSingleInstanceLock = vi.fn();
    const quit = vi.fn();
    const errorDenganStderr = Object.assign(
      new Error(
        'Command failed: powershell.exe -NoProfile -NonInteractive -EncodedCommand SQBFAFMAUwBBAEcARQA=\nStart-Process : Access is denied',
      ),
      {
        code: 1,
        stderr: 'Start-Process : Access is denied\r\n',
      },
    );

    const hasilStderr = await mintaModeAdmin({
      isPackaged: true,
      execPath: 'D:\\Cleandows\\Cleandows.exe',
      appPath: 'D:\\Cleandows\\app.asar',
      releaseSingleInstanceLock,
      quit,
      runner: vi.fn<ExecFileRunner>().mockRejectedValue(errorDenganStderr),
    });

    expect(hasilStderr.status).toBe('gagal');
    expect(hasilStderr.pesan).toContain('Start-Process : Access is denied');
    expect(hasilStderr.pesan).not.toContain('powershell.exe');
    expect(hasilStderr.pesan).not.toContain('-EncodedCommand');
    expect(hasilStderr.pesan).not.toContain('SQBFAFMAUwBBAEcARQA=');

    const errorHanyaCommand = Object.assign(
      new Error(
        'Command failed: powershell.exe -NoProfile -NonInteractive -EncodedCommand QUJDREVGR0hJSktMTU5PUA==',
      ),
      { code: 1 },
    );

    const hasilTanpaStderr = await mintaModeAdmin({
      isPackaged: true,
      execPath: 'D:\\Cleandows\\Cleandows.exe',
      appPath: 'D:\\Cleandows\\app.asar',
      releaseSingleInstanceLock,
      quit,
      runner: vi.fn<ExecFileRunner>().mockRejectedValue(errorHanyaCommand),
    });

    expect(hasilTanpaStderr.status).toBe('gagal');
    expect(hasilTanpaStderr.pesan).not.toContain('powershell.exe');
    expect(hasilTanpaStderr.pesan).not.toContain('-EncodedCommand');
    expect(hasilTanpaStderr.pesan).not.toContain('QUJDREVGR0hJSktMTU5PUA==');
  });
});
