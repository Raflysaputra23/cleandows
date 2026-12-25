import { describe, expect, it, vi } from 'vitest';
import type { ExecFileRunner } from '../electron/main/jembatanWindows';
import {
  BLOCKLIST_PROSES_KRITIS,
  ambilSnapshotRam,
  apakahProsesDilindungi,
  daftarAplikasiStartup,
  decodeStartupApproved,
  encodeStartupApproved,
  kelompokkanProsesRam,
  tutupAplikasiAman,
  ubahStatusStartup,
  type RawProsesWindows,
} from '../electron/main/monitorRamStartup';

function decodeCommand(args: string[]): string {
  return Buffer.from(args[3], 'base64').toString('utf16le');
}

function ekstrakBase64Variabel(skrip: string, namaVariabel: string): string {
  const regex = new RegExp(
    `\\$${namaVariabel}\\s*=\\s*\\[System\\.Text\\.Encoding\\]::UTF8\\.GetString\\(\\[System\\.Convert\\]::FromBase64String\\('([^']+)'\\)\\)`,
  );
  const cocok = skrip.match(regex);
  if (!cocok) {
    throw new Error(`Variabel $${namaVariabel} tidak ditemukan di skrip PowerShell.`);
  }
  return Buffer.from(cocok[1], 'base64').toString('utf8');
}

const DAFTAR_PROSES_KRITIS = [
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
];

describe('monitorRamStartup', () => {
  it('mengambil snapshot RAM tanpa -IncludeUserName dan menangani satu proses', async () => {
    const mockRunner = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: JSON.stringify({
        totalByte: 16 * 1024 * 1024 * 1024,
        tersediaByte: 6 * 1024 * 1024 * 1024,
        proses: {
          Id: 4242,
          ProcessName: 'notepad',
          WorkingSet64: 50 * 1024 * 1024,
          SessionId: 1,
          MainWindowTitle: 'Catatan.txt - Notepad',
        },
      }),
      stderr: '',
    });

    const snapshot = await ambilSnapshotRam({
      selfPids: new Set([9999]),
      deps: { runner: mockRunner },
    });

    const [, args] = mockRunner.mock.calls[0];
    const skrip = decodeCommand(args);
    expect(skrip).not.toMatch(/-IncludeUserName/i);
    expect(skrip).toContain('Get-Process');
    expect(skrip).toContain('Id, ProcessName, WorkingSet64, SessionId, MainWindowTitle');

    expect(snapshot.infoRam).toEqual({
      totalByte: 16 * 1024 * 1024 * 1024,
      terpakaiByte: 10 * 1024 * 1024 * 1024,
      tersediaByte: 6 * 1024 * 1024 * 1024,
      persentaseTerpakai: 63,
    });
    expect(snapshot.daftarGrup).toHaveLength(1);
    expect(snapshot.daftarGrup[0].namaAplikasi).toBe('notepad');
    expect(snapshot.daftarGrup[0].bolehTutup).toBe(true);
    expect(snapshot.daftarGrup[0].prosesList[0].judulJendela).toBe('Catatan.txt - Notepad');
  });

  it('memakai fallback RAM sistem bila totalByte dari PowerShell kosong atau nol', async () => {
    const mockRunner = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: JSON.stringify({
        totalByte: 0,
        tersediaByte: 0,
        proses: null,
      }),
      stderr: '',
    });

    const snapshot = await ambilSnapshotRam({ deps: { runner: mockRunner } });
    expect(snapshot.infoRam.totalByte).toBeGreaterThan(0);
    expect(snapshot.infoRam.terpakaiByte).toBeGreaterThanOrEqual(0);
    expect(snapshot.infoRam.tersediaByte).toBeLessThanOrEqual(snapshot.infoRam.totalByte);
    expect(snapshot.daftarGrup).toEqual([]);
  });

  it('melindungi tepat 39 proses kritis case-insensitive, sessionId 0, PID <= 4, dan selfPids', () => {
    expect(BLOCKLIST_PROSES_KRITIS.size).toBe(39);

    const selfPids = new Set([7001, 7002]);
    for (const nama of DAFTAR_PROSES_KRITIS) {
      expect(BLOCKLIST_PROSES_KRITIS.has(nama)).toBe(true);
      expect(apakahProsesDilindungi({ pid: 1200, nama: nama.toUpperCase(), sessionId: 1 }, selfPids)).toBe(true);
      expect(apakahProsesDilindungi({ pid: 1200, nama: `${nama}.exe`, sessionId: 1 }, selfPids)).toBe(true);
    }

    expect(apakahProsesDilindungi({ pid: 1200, nama: 'SVCHOST', sessionId: 1 }, selfPids)).toBe(true);
    expect(apakahProsesDilindungi({ pid: 1201, nama: 'Explorer', sessionId: 1 }, selfPids)).toBe(true);
    expect(apakahProsesDilindungi({ pid: 1202, nama: 'lsass', sessionId: 1 }, selfPids)).toBe(true);
    expect(apakahProsesDilindungi({ pid: 1203, nama: 'dwm.exe', sessionId: 1 }, selfPids)).toBe(true);
    expect(apakahProsesDilindungi({ pid: 2222, nama: 'layanan-acak', sessionId: 0 }, selfPids)).toBe(true);
    expect(apakahProsesDilindungi({ pid: 4, nama: 'bukan-sistem', sessionId: 1 }, selfPids)).toBe(true);
    expect(apakahProsesDilindungi({ pid: 7001, nama: 'electron', sessionId: 1 }, selfPids)).toBe(true);
    expect(apakahProsesDilindungi({ pid: 5555, nama: 'chrome', sessionId: 1 }, selfPids)).toBe(false);
  });

  it('mengelompokkan proses bernama sama, menjumlahkan RAM, dan mengurutkan descending', () => {
    const daftar: RawProsesWindows[] = [
      { pid: 10, nama: 'chrome', memoryByte: 100, sessionId: 1, judulJendela: '' },
      { pid: 11, nama: 'Chrome', memoryByte: 400, sessionId: 1, judulJendela: 'Beranda' },
      { pid: 12, nama: 'chrome', memoryByte: 250, sessionId: 1 },
      { pid: 20, nama: 'svchost', memoryByte: 900, sessionId: 0 },
      { pid: 30, nama: 'Cleandows', memoryByte: 300, sessionId: 1 },
    ];

    const hasil = kelompokkanProsesRam(daftar, new Set([30]));

    expect(hasil.map((g) => g.namaAplikasi.toLowerCase())).toEqual(['svchost', 'chrome', 'cleandows']);

    expect(hasil[0]).toMatchObject({
      totalMemoryByte: 900,
      jumlahProses: 1,
      adalahSistem: true,
      bolehTutup: false,
    });

    expect(hasil[1]).toMatchObject({
      totalMemoryByte: 750,
      jumlahProses: 3,
      adalahSistem: false,
      bolehTutup: true,
    });
    expect(hasil[1].prosesList.map((p) => p.pid)).toEqual([11, 12, 10]);

    expect(hasil[2]).toMatchObject({
      totalMemoryByte: 300,
      jumlahProses: 1,
      adalahSistem: false,
      bolehTutup: false,
    });
  });

  it('menolak tutupAplikasiAman untuk PID tidak valid, selfPids, sessionId 0, dan blocklist', async () => {
    const mockRunnerSelf = vi.fn<ExecFileRunner>();
    const tolakSelf = await tutupAplikasiAman({
      pids: [7001],
      mode: 'paksa',
      selfPids: new Set([7001]),
      deps: { runner: mockRunnerSelf },
    });
    expect(tolakSelf.status).toBe('ditolak');
    expect(mockRunnerSelf).not.toHaveBeenCalled();

    const tolakKosong = await tutupAplikasiAman({
      pids: [],
      mode: 'halus',
      deps: { runner: mockRunnerSelf },
    });
    expect(tolakKosong.status).toBe('ditolak');
    expect(mockRunnerSelf).not.toHaveBeenCalled();

    const tolakNegatif = await tutupAplikasiAman({
      pids: [-5],
      mode: 'paksa',
      deps: { runner: mockRunnerSelf },
    });
    expect(tolakNegatif.status).toBe('ditolak');
    expect(mockRunnerSelf).not.toHaveBeenCalled();

    const runnerSession0 = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: JSON.stringify([{ Id: 888, ProcessName: 'aplikasi-sistem', SessionId: 0 }]),
      stderr: '',
    });
    const tolakSession0 = await tutupAplikasiAman({
      pids: [888],
      mode: 'paksa',
      selfPids: new Set([100]),
      deps: { runner: runnerSession0 },
    });
    expect(tolakSession0.status).toBe('ditolak');
    expect(runnerSession0).toHaveBeenCalledTimes(1);
    expect(decodeCommand(runnerSession0.mock.calls[0][1])).not.toContain('Stop-Process');

    const runnerBlocklist = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: JSON.stringify([{ Id: 999, ProcessName: 'Explorer', SessionId: 1 }]),
      stderr: '',
    });
    const tolakBlocklist = await tutupAplikasiAman({
      pids: [999],
      mode: 'halus',
      selfPids: new Set([100]),
      deps: { runner: runnerBlocklist },
    });
    expect(tolakBlocklist.status).toBe('ditolak');
    expect(runnerBlocklist).toHaveBeenCalledTimes(1);
    expect(decodeCommand(runnerBlocklist.mock.calls[0][1])).not.toContain('CloseMainWindow');

    const runnerCampuran = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: JSON.stringify([
        { Id: 5001, ProcessName: 'notepad', SessionId: 1 },
        { Id: 999, ProcessName: 'svchost', SessionId: 0 },
      ]),
      stderr: '',
    });
    const tolakCampuran = await tutupAplikasiAman({
      pids: [5001, 999],
      mode: 'halus',
      selfPids: new Set([100]),
      deps: { runner: runnerCampuran },
    });
    expect(tolakCampuran.status).toBe('ditolak');
    expect(runnerCampuran).toHaveBeenCalledTimes(1);
    expect(decodeCommand(runnerCampuran.mock.calls[0][1])).not.toContain('CloseMainWindow');

    const runnerPidReuse = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: JSON.stringify([{ Id: 5001, ProcessName: 'python', SessionId: 1 }]),
      stderr: '',
    });
    const tolakPidReuse = await tutupAplikasiAman({
      pids: [5001],
      mode: 'paksa',
      namaAplikasiDiharapkan: 'chrome',
      selfPids: new Set([100]),
      deps: { runner: runnerPidReuse },
    });
    expect(tolakPidReuse.status).toBe('ditolak');
    expect(runnerPidReuse).toHaveBeenCalledTimes(1);
    expect(decodeCommand(runnerPidReuse.mock.calls[0][1])).not.toContain('Stop-Process');
  });

  it('memvalidasi seluruh amanProcs dan guard fail-closed sebelum CloseMainWindow pada mode halus', async () => {
    const runnerDitolakPs = vi
      .fn<ExecFileRunner>()
      .mockResolvedValueOnce({
        stdout: JSON.stringify([
          { Id: 5001, ProcessName: 'notepad', SessionId: 1 },
          { Id: 5002, ProcessName: 'calc', SessionId: 1 },
        ]),
        stderr: '',
      })
      .mockResolvedValueOnce({
        stdout: 'ditolak',
        stderr: '',
      });

    const hasil = await tutupAplikasiAman({
      pids: [5001, 5002],
      mode: 'halus',
      selfPids: new Set([100]),
      deps: { runner: runnerDitolakPs },
    });

    expect(hasil.status).toBe('ditolak');
    const skripAksi = decodeCommand(runnerDitolakPs.mock.calls[1][1]);
    expect(skripAksi).toContain('$null -eq $p.SessionId');
    expect(skripAksi).toContain('$p.SessionId -isnot [int]');
    expect(skripAksi).toContain('IsNullOrWhiteSpace($p.ProcessName)');
    expect(skripAksi).toContain('$amanProcs += $p');
    const posisiSimpanAman = skripAksi.indexOf('$amanProcs += $p');
    const posisiTutup = skripAksi.indexOf('CloseMainWindow()');
    expect(posisiSimpanAman).toBeGreaterThan(-1);
    expect(posisiTutup).toBeGreaterThan(posisiSimpanAman);
    expect(skripAksi.indexOf('foreach ($p in $amanProcs)')).toBeGreaterThan(posisiSimpanAman);
  });

  it('menangani tutupAplikasiAman mode halus dan mode paksa dengan aman', async () => {
    const runnerHalus = vi
      .fn<ExecFileRunner>()
      .mockResolvedValueOnce({
        stdout: JSON.stringify([{ Id: 5001, ProcessName: 'notepad', SessionId: 1 }]),
        stderr: '',
      })
      .mockResolvedValueOnce({
        stdout: 'masihAktif',
        stderr: '',
      });

    const hasilHalus = await tutupAplikasiAman({
      pids: [5001],
      mode: 'halus',
      tungguMs: 2500,
      selfPids: new Set([100]),
      deps: { runner: runnerHalus },
    });

    expect(hasilHalus.status).toBe('masihAktif');
    const skripHalus = decodeCommand(runnerHalus.mock.calls[1][1]);
    expect(skripHalus).toContain('CloseMainWindow()');
    expect(skripHalus).toContain('2500');

    const runnerPaksa = vi
      .fn<ExecFileRunner>()
      .mockResolvedValueOnce({
        stdout: JSON.stringify([{ Id: 5001, ProcessName: 'notepad', SessionId: 1 }]),
        stderr: '',
      })
      .mockResolvedValueOnce({
        stdout: 'ditutup',
        stderr: '',
      });

    const hasilPaksa = await tutupAplikasiAman({
      pids: [5001],
      mode: 'paksa',
      selfPids: new Set([100]),
      deps: { runner: runnerPaksa },
    });

    expect(hasilPaksa.status).toBe('ditutup');
    const skripPaksa = decodeCommand(runnerPaksa.mock.calls[1][1]);
    expect(skripPaksa).toContain('Stop-Process -Id $p.Id -Force');
    expect(skripPaksa).toContain('Get-Process -Id $cekIds');

    const runnerPerluAdmin = vi
      .fn<ExecFileRunner>()
      .mockResolvedValueOnce({
        stdout: JSON.stringify([{ Id: 5003, ProcessName: 'mumuplayer', SessionId: 1 }]),
        stderr: '',
      })
      .mockResolvedValueOnce({
        stdout: 'perluAdmin',
        stderr: '',
      });

    const hasilPerluAdmin = await tutupAplikasiAman({
      pids: [5003],
      mode: 'paksa',
      namaAplikasiDiharapkan: 'mumuplayer',
      selfPids: new Set([100]),
      deps: { runner: runnerPerluAdmin },
    });
    expect(hasilPerluAdmin.status).toBe('gagal');
    expect(hasilPerluAdmin.perluAdmin).toBe(true);
    expect(hasilPerluAdmin.pesan).toContain('Mode Admin');

    const runnerMasihAktifPaksa = vi
      .fn<ExecFileRunner>()
      .mockResolvedValueOnce({
        stdout: JSON.stringify([{ Id: 5004, ProcessName: 'mumuplayer', SessionId: 1 }]),
        stderr: '',
      })
      .mockResolvedValueOnce({
        stdout: 'masihAktif',
        stderr: '',
      });

    const hasilMasihAktifPaksa = await tutupAplikasiAman({
      pids: [5004],
      mode: 'paksa',
      namaAplikasiDiharapkan: 'mumuplayer',
      selfPids: new Set([100]),
      deps: { runner: runnerMasihAktifPaksa },
    });
    expect(hasilMasihAktifPaksa.status).toBe('masihAktif');
    expect(hasilMasihAktifPaksa.pesan).toContain('ditutup paksa');
  });

  it('memakai working set privat per proses dan jatuh ke WorkingSet64 bila tidak tersedia', async () => {
    const dasar = { ProcessName: 'chrome', SessionId: 1, MainWindowTitle: '' };
    const mockRunner = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: JSON.stringify({
        totalByte: 1000,
        tersediaByte: 500,
        proses: [
          { ...dasar, Id: 10, WorkingSet64: 900, WorkingSetPrivate: 100 },
          { ...dasar, Id: 11, WorkingSet64: 800, WorkingSetPrivate: 0 },
          { ...dasar, Id: 12, WorkingSet64: 70, WorkingSetPrivate: null },
        ],
      }),
      stderr: '',
    });

    const { daftarGrup } = await ambilSnapshotRam({ deps: { runner: mockRunner } });
    expect(daftarGrup[0].totalMemoryByte).toBe(170);
    expect(daftarGrup[0].prosesList.map((p) => p.memoryByte)).toEqual([100, 70, 0]);
    // PID 0 dipakai bersama oleh Idle dan _Total, jadi tidak boleh ikut dipetakan
    expect(decodeCommand(mockRunner.mock.calls[0][1])).toContain('WHERE IDProcess <> 0');
  });

  it('tidak melaporkan ditutup bila PID target mati tetapi aplikasi senama masih berjalan', async () => {
    for (const mode of ['halus', 'paksa'] as const) {
      const runner = vi.fn<ExecFileRunner>().mockResolvedValue({
        stdout: JSON.stringify({ pengganti: true }),
        stderr: '',
      });
      const hasil = await tutupAplikasiAman({
        pids: [5001],
        mode,
        namaAplikasiDiharapkan: 'chrome',
        selfPids: new Set([100]),
        deps: { runner },
      });
      expect(hasil.status).toBe('masihAktif');
      expect(runner).toHaveBeenCalledTimes(1);
      expect(decodeCommand(runner.mock.calls[0][1])).not.toContain('Stop-Process');
    }
  });

  it('memeriksa ulang proses senama setelah target tertutup pada kedua mode', async () => {
    for (const mode of ['halus', 'paksa'] as const) {
      const runner = vi
        .fn<ExecFileRunner>()
        .mockResolvedValueOnce({
          stdout: JSON.stringify([{ Id: 5001, ProcessName: 'chrome', SessionId: 1 }]),
          stderr: '',
        })
        .mockResolvedValueOnce({ stdout: 'ditutup', stderr: '' });
      await tutupAplikasiAman({
        pids: [5001],
        mode,
        namaAplikasiDiharapkan: 'Chrome.exe',
        selfPids: new Set([100]),
        deps: { runner },
      });
      const skrip = decodeCommand(runner.mock.calls[1][1]);
      expect(ekstrakBase64Variabel(skrip, 'namaApp')).toBe('chrome');
      expect(skrip).toContain('$selfIds = @(100)');
      expect(skrip.lastIndexOf('Get-ProsesSenama')).toBeLessThan(skrip.lastIndexOf("'ditutup'"));
    }
  });

  it('mengembalikan gagal saat Stop-Process mode paksa melempar error', async () => {
    const runnerGagal = vi
      .fn<ExecFileRunner>()
      .mockResolvedValueOnce({
        stdout: JSON.stringify([{ Id: 5002, ProcessName: 'app', SessionId: 1 }]),
        stderr: '',
      })
      .mockRejectedValueOnce(new Error('Access is denied'));

    const hasil = await tutupAplikasiAman({
      pids: [5002],
      mode: 'paksa',
      selfPids: new Set([100]),
      deps: { runner: runnerGagal },
    });

    expect(hasil.status).toBe('gagal');
    expect(hasil.perluAdmin).toBe(true);
    expect(hasil.pesan).toContain('Access is denied');
  });

  it('melakukan decode dan encode StartupApproved 12-byte secara presisi', () => {
    expect(decodeStartupApproved(null)).toBe(true);
    expect(decodeStartupApproved(undefined)).toBe(true);
    expect(decodeStartupApproved(new Uint8Array([]))).toBe(true);
    expect(decodeStartupApproved(new Uint8Array([0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(true);
    expect(decodeStartupApproved(new Uint8Array([0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(true);
    expect(decodeStartupApproved(new Uint8Array([0x03, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8]))).toBe(false);
    expect(decodeStartupApproved(new Uint8Array([0x07, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(false);

    expect(encodeStartupApproved(true)).toEqual([0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

    const nowMs = 1700000000000;
    const encodedNonaktif = encodeStartupApproved(false, nowMs);
    expect(encodedNonaktif).toHaveLength(12);
    expect(encodedNonaktif.slice(0, 4)).toEqual([0x03, 0, 0, 0]);

    const expectedFiletime = BigInt(nowMs + 11644473600000) * 10000n;
    let aktualFiletime = 0n;
    for (let i = 0; i < 8; i += 1) {
      aktualFiletime |= BigInt(encodedNonaktif[4 + i]) << BigInt(i * 8);
    }
    expect(aktualFiletime).toBe(expectedFiletime);

    expect(decodeStartupApproved(new Uint8Array(encodeStartupApproved(true)))).toBe(true);
    expect(decodeStartupApproved(new Uint8Array(encodeStartupApproved(false, nowMs)))).toBe(false);
  });

  it('memetakan 5 sumber Startup dan menentukan bisaDiubah sesuai isAdmin', async () => {
    const nonaktifBase64 = Buffer.from([0x03, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]).toString('base64');
    const aktifBase64 = Buffer.from([0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).toString('base64');
    const payload = [
      { sumber: 'hkcu-run', namaNilai: 'Discord', perintah: '"C:\\Discord.exe"', approvedBase64: aktifBase64 },
      {
        sumber: 'hkcu-folder',
        namaNilai: 'Catat.lnk',
        perintah: 'C:\\Users\\Rafly\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\Catat.lnk',
        approvedBase64: nonaktifBase64,
      },
      { sumber: 'hklm-run', namaNilai: 'SecurityApp', perintah: '"C:\\Sec.exe"', approvedBase64: null },
      { sumber: 'hklm-run32', namaNilai: 'Helper32', perintah: '"C:\\H32.exe"', approvedBase64: nonaktifBase64 },
      {
        sumber: 'hklm-folder',
        namaNilai: 'Updater.lnk',
        perintah: 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\Updater.lnk',
        approvedBase64: aktifBase64,
      },
    ];

    const mockRunner = vi.fn<ExecFileRunner>().mockResolvedValue({
      stdout: JSON.stringify(payload),
      stderr: '',
    });

    const normalList = await daftarAplikasiStartup({ isAdmin: false, deps: { runner: mockRunner } });
    expect(normalList).toHaveLength(5);

    const skrip = decodeCommand(mockRunner.mock.calls[0][1]);
    expect(skrip).toContain('StartupApproved\\Run');
    expect(skrip).toContain('StartupApproved\\Run32');
    expect(skrip).toContain('StartupApproved\\StartupFolder');
    expect(skrip).toContain('WOW6432Node');
    expect(skrip).toContain('desktop.ini');

    expect(normalList[0]).toMatchObject({
      id: 'hkcu-run:Discord',
      nama: 'Discord',
      namaNilai: 'Discord',
      sumber: 'hkcu-run',
      aktif: true,
      perluAdmin: false,
      bisaDiubah: true,
    });
    expect(normalList[1]).toMatchObject({
      id: 'hkcu-folder:Catat.lnk',
      nama: 'Catat',
      namaNilai: 'Catat.lnk',
      sumber: 'hkcu-folder',
      aktif: false,
      perluAdmin: false,
      bisaDiubah: true,
    });
    expect(normalList[2]).toMatchObject({
      sumber: 'hklm-run',
      aktif: true,
      perluAdmin: true,
      bisaDiubah: false,
    });
    expect(normalList[3]).toMatchObject({
      sumber: 'hklm-run32',
      aktif: false,
      perluAdmin: true,
      bisaDiubah: false,
    });
    expect(normalList[4]).toMatchObject({
      id: 'hklm-folder:Updater.lnk',
      nama: 'Updater',
      namaNilai: 'Updater.lnk',
      sumber: 'hklm-folder',
      aktif: true,
      perluAdmin: true,
      bisaDiubah: false,
    });

    const adminList = await daftarAplikasiStartup({ isAdmin: true, deps: { runner: mockRunner } });
    expect(adminList.every((item) => item.bisaDiubah)).toBe(true);
  });

  it('membaca StartupApproved tanpa lewat keluaran if agar byte[] tidak terurai jadi Object[]', async () => {
    const mockRunner = vi.fn<ExecFileRunner>().mockResolvedValue({ stdout: '[]', stderr: '' });
    await daftarAplikasiStartup({ isAdmin: false, deps: { runner: mockRunner } });

    const skrip = decodeCommand(mockRunner.mock.calls[0][1]);
    expect(skrip).not.toMatch(/\$raw\s*=\s*if\b/);
    expect(skrip).toContain('{ $raw = $approvedKey.GetValue($nama) }');
    expect(skrip).toContain('{ $raw = $approvedKey.GetValue($file.Name) }');
  });

  it('menolak ubahStatusStartup untuk sumber HKLM saat bukan Admin tanpa memanggil runner', async () => {
    const sumberAdmin = ['hklm-run', 'hklm-run32', 'hklm-folder'] as const;
    for (const sumber of sumberAdmin) {
      const mockRunner = vi.fn<ExecFileRunner>();
      const hasil = await ubahStatusStartup({
        id: `${sumber}:App`,
        sumber,
        namaNilai: 'App',
        aktif: false,
        isAdmin: false,
        deps: { runner: mockRunner },
      });

      expect(hasil).toEqual({
        berhasil: false,
        alasan: 'Perlu Mode Admin untuk mengubah item startup sistem.',
      });
      expect(mockRunner).not.toHaveBeenCalled();
    }
  });

  it('menyandikan namaNilai via Base64 dan menulis REG_BINARY pada ubahStatusStartup', async () => {
    const mockRunner = vi.fn<ExecFileRunner>().mockResolvedValue({ stdout: 'ok', stderr: '' });
    const namaBerbahaya = "App 'Uji' $(calc); [test].lnk";

    const hasil = await ubahStatusStartup({
      id: `hkcu-folder:${namaBerbahaya}`,
      sumber: 'hkcu-folder',
      namaNilai: namaBerbahaya,
      aktif: false,
      isAdmin: false,
      deps: { runner: mockRunner },
    });

    expect(hasil).toEqual({ berhasil: true });
    expect(mockRunner).toHaveBeenCalledTimes(1);

    const skrip = decodeCommand(mockRunner.mock.calls[0][1]);
    expect(skrip).not.toContain('$(calc)');
    expect(skrip).toContain('Set-ItemProperty');
    expect(skrip).toContain('-Type Binary');
    expect(skrip).toContain('StartupApproved\\StartupFolder');
    expect(ekstrakBase64Variabel(skrip, 'namaNilai')).toBe(namaBerbahaya);
    expect(skrip).toMatch(/\[byte\[\]\]\$data\s*=\s*@\(3,\s*0,\s*0,\s*0,/);
  });
});
