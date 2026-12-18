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

  it('melepas single instance lock sebelum RunAs dan menutup app saat relaunch sukses', async () => {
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
      execPath: 'D:\\Repo\\electron.exe',
      appPath: "D:\\Repo\\Folder 'Uji'",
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

    const [, args] = mockRunner.mock.calls[0];
    const skrip = decodeCommand(args);
    expect(skrip).toContain('Start-Process');
    expect(skrip).toContain('-Verb RunAs');
    expect(skrip).toContain('FromBase64String');
    expect(skrip).not.toContain("Folder 'Uji'");
  });

  it('mengembalikan status dibatalkan tanpa menutup aplikasi saat user membatalkan UAC', async () => {
    const releaseSingleInstanceLock = vi.fn();
    const quit = vi.fn();
    const errorBatal = Object.assign(
      new Error('The operation was canceled by the user (1223)'),
      { code: 1223 },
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

    expect(releaseSingleInstanceLock).toHaveBeenCalledTimes(1);
    expect(quit).not.toHaveBeenCalled();
    expect(hasil).toEqual({
      status: 'dibatalkan',
      pesan: expect.stringContaining('dibatalkan'),
    });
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
});
