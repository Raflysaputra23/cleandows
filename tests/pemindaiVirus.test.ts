import type fs from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { ExecFileRunner } from '../electron/main/jembatanWindows';
import {
  ambilDaftarAncaman,
  ambilStatusPerlindungan,
  cariPathMpCmdRun,
  perbaruiDatabaseVirus,
  pindaiVirus,
  tanganiAncamanAktif,
  type ProsesRunner,
} from '../electron/main/pemindaiVirus';

const WAKTU_MULAI = 1_800_000_000_000;

const STATUS_AKTIF = {
  antivirusAktif: true,
  mode: 'Normal',
  realTimeAktif: true,
  umurDatabaseHari: 0,
  databaseDiperbaruiMs: WAKTU_MULAI - 1000,
  scanCepatMs: null,
  scanPenuhMs: null,
  antivirusLain: [],
  pengecualian: null,
};

const BERSIH = 'Scan finished.\nScanning C:\\Uji found no threats.';

function ancaman(override: Record<string, unknown> = {}) {
  return {
    id: '2147519003',
    nama: 'Virus:DOS/EICAR_Test_File',
    severityId: 5,
    aktif: true,
    jalur: 'file:_C:\\Uji\\eicar.com',
    ...override,
  };
}

function deteksi(override: Record<string, unknown> = {}) {
  return {
    id: '2147519003',
    statusId: 3,
    sukses: true,
    waktuMs: WAKTU_MULAI + 500,
    jalur: ['file:_C:\\Uji\\eicar.com'],
    ...override,
  };
}

const KOSONG = { ancaman: [], deteksi: [] };
const AKTIF = { ancaman: [ancaman()], deteksi: [deteksi({ statusId: 1 })] };
const DIKARANTINA = { ancaman: [ancaman({ aktif: false })], deteksi: [deteksi()] };
const LAMA = {
  ancaman: [ancaman({ aktif: false })],
  deteksi: [deteksi({ waktuMs: WAKTU_MULAI - 60_000 })],
};
const lamaDenganStatus = (statusId: number, sukses = true) => ({
  ancaman: [ancaman({ aktif: false })],
  deteksi: [deteksi({ statusId, sukses, waktuMs: WAKTU_MULAI - 60_000 })],
});
const KONFIRMASI = [{ id: '2147519003', jalur: ['C:\\Uji\\eicar.com'] }];

function buatRunner(opsi: {
  status?: unknown;
  ancaman?: unknown;
  onHapus?: () => void;
}): ReturnType<typeof vi.fn<ExecFileRunner>> {
  return vi.fn<ExecFileRunner>(async (_file, args) => {
    const skrip = Buffer.from(args[3], 'base64').toString('utf16le');
    if (skrip.includes('Remove-MpThreat')) {
      opsi.onHapus?.();
      return { stdout: '', stderr: '' };
    }
    const data = skrip.includes('Get-MpComputerStatus')
      ? (opsi.status ?? STATUS_AKTIF)
      : (opsi.ancaman ?? KOSONG);
    if (data instanceof Error) {
      throw data;
    }
    return { stdout: data === 'KOSONG' ? '' : JSON.stringify(data), stderr: '' };
  });
}

const statsFolder = { isSymbolicLink: () => false, isDirectory: () => true } as fs.Stats;
const lstatFolder = vi.fn(async () => statsFolder) as unknown as typeof fs.promises.lstat;

function pindai(opsi: {
  kode?: number | null;
  stdout?: string;
  ancaman?: unknown;
  status?: unknown;
  jenis?: 'cepat' | 'penuh' | 'folder';
  targetFolder?: string;
  signal?: AbortSignal;
  prosesRunner?: ProsesRunner;
  lstat?: typeof fs.promises.lstat;
  realpath?: (target: string) => Promise<string>;
}) {
  const prosesRunner =
    opsi.prosesRunner ??
    vi.fn<ProsesRunner>(async () => ({ kode: opsi.kode ?? 0, stdout: opsi.stdout ?? BERSIH }));
  const hasil = pindaiVirus(
    { jenis: opsi.jenis ?? 'cepat', targetFolder: opsi.targetFolder, signal: opsi.signal },
    {
      runner: buatRunner({ status: opsi.status, ancaman: opsi.ancaman }),
      prosesRunner,
      cariMpCmdRun: async () => 'C:\\Defender\\MpCmdRun.exe',
      sekarang: () => WAKTU_MULAI,
      lstat: opsi.lstat ?? lstatFolder,
      realpath: opsi.realpath ?? (async (target) => target),
    },
  );
  return { hasil, prosesRunner };
}

describe('status perlindungan', () => {
  it('melaporkan Defender aktif', async () => {
    const hasil = await ambilStatusPerlindungan({ runner: buatRunner({}) });
    expect(hasil).toMatchObject({ bisaScan: true, realTimeAktif: true, umurDatabaseHari: 0 });
    expect(hasil.alasan).toBeUndefined();
  });

  it('menolak scan saat antivirus lain mengambil alih dan menyebut namanya', async () => {
    const hasil = await ambilStatusPerlindungan({
      runner: buatRunner({
        status: { ...STATUS_AKTIF, antivirusAktif: false, mode: 'Not running', antivirusLain: 'Avast' },
      }),
    });
    expect(hasil.bisaScan).toBe(false);
    expect(hasil.alasan).toContain('Avast');
  });

  it('mengembalikan alasan saat layanan Defender tidak dapat dibaca', async () => {
    const hasil = await ambilStatusPerlindungan({
      runner: buatRunner({ status: new Error('layanan mati') }),
    });
    expect(hasil.bisaScan).toBe(false);
    expect(hasil.alasan).toBeTruthy();
  });
});

describe('pengecualian Defender', () => {
  it('membedakan tidak terbaca, kosong, dan terisi', async () => {
    const baca = async (pengecualian: unknown) =>
      (await ambilStatusPerlindungan({ runner: buatRunner({ status: { ...STATUS_AKTIF, pengecualian } }) }))
        .pengecualian;
    expect(await baca(null)).toBeNull();
    expect(await baca([])).toEqual([]);
    expect(await baca('D:\\Games')).toEqual(['D:\\Games']);
  });
});

describe('daftar ancaman', () => {
  it('menangani satu ancaman yang tidak dibungkus array dan merapikan path', async () => {
    const hasil = await ambilDaftarAncaman({
      runner: buatRunner({ ancaman: { ancaman: ancaman(), deteksi: deteksi({ statusId: 1 }) } }),
    });
    expect(hasil).toEqual([
      {
        id: '2147519003',
        nama: 'Virus:DOS/EICAR_Test_File',
        keparahan: 'parah',
        aktif: true,
        kondisi: 'aktif',
        jalur: ['C:\\Uji\\eicar.com'],
        terdeteksiPadaMs: WAKTU_MULAI + 500,
      },
    ]);
  });

  it('mengambil lokasi dari catatan deteksi saat daftar ancaman mengosongkannya', async () => {
    const hasil = await ambilDaftarAncaman({
      runner: buatRunner({
        ancaman: { ancaman: [ancaman({ aktif: false, jalur: [''] })], deteksi: [deteksi()] },
      }),
    });
    expect(hasil[0]).toMatchObject({ jalur: ['C:\\Uji\\eicar.com'], kondisi: 'dikarantina' });
  });

  it.each([
    [2, true, 'dibersihkan'],
    [3, true, 'dikarantina'],
    [3, false, 'gagal'],
    [4, true, 'dihapus'],
    [5, true, 'diizinkan'],
    [6, true, 'diblokir'],
    [102, false, 'gagal'],
    [107, true, 'gagal'],
    [1, true, 'tidak-diketahui'],
  ])('status Defender %i (sukses %s) menjadi %s', async (statusId, sukses, kondisi) => {
    const hasil = await ambilDaftarAncaman({
      runner: buatRunner({ ancaman: lamaDenganStatus(statusId, sukses) }),
    });
    expect(hasil[0].kondisi).toBe(kondisi);
  });

  it('memakai status terbaru per lokasi dan menonjolkan lokasi yang belum beres', async () => {
    const baca = async (daftarDeteksi: unknown[]) =>
      (
        await ambilDaftarAncaman({
          runner: buatRunner({
            ancaman: { ancaman: [ancaman({ aktif: false })], deteksi: daftarDeteksi },
          }),
        })
      )[0].kondisi;
    expect(
      await baca([deteksi({ statusId: 103, waktuMs: 1 }), deteksi({ statusId: 3, waktuMs: 2 })]),
    ).toBe('dikarantina');
    expect(
      await baca([deteksi(), deteksi({ statusId: 5, jalur: ['file:_D:\\lain.exe'], waktuMs: 1 })]),
    ).toBe('diizinkan');
  });

  it('mengurutkan ancaman aktif lebih dulu', async () => {
    const hasil = await ambilDaftarAncaman({
      runner: buatRunner({
        ancaman: {
          ancaman: [ancaman({ id: '1', aktif: false }), ancaman({ id: '2', severityId: 99 })],
          deteksi: [],
        },
      }),
    });
    expect(hasil.map((a) => a.id)).toEqual(['2', '1']);
    expect(hasil[0].keparahan).toBe('tidak-diketahui');
  });

  it('keluaran kosong dianggap gagal dibaca, bukan tanpa ancaman', async () => {
    await expect(
      ambilDaftarAncaman({ runner: buatRunner({ ancaman: 'KOSONG' }) }),
    ).rejects.toThrow();
  });
});

describe('pindaiVirus', () => {
  it('bersih hanya saat kode 0 dan tidak ada ancaman', async () => {
    const { hasil, prosesRunner } = pindai({});
    expect(await hasil).toMatchObject({ status: 'bersih', jenis: 'cepat' });
    expect(prosesRunner).toHaveBeenCalledWith(
      'C:\\Defender\\MpCmdRun.exe',
      ['-Scan', '-ScanType', '1'],
      expect.anything(),
    );
  });

  it('riwayat lama yang sudah dikarantina tidak mengubah hasil bersih', async () => {
    expect((await pindai({ ancaman: LAMA }).hasil).status).toBe('bersih');
  });

  it.each([
    ['kode 0 dengan deteksi baru yang dikarantina', 0, DIKARANTINA, 'ancaman-ditangani'],
    ['kode 2 dengan ancaman aktif', 2, AKTIF, 'ancaman-aktif'],
    ['kode 0 tetapi masih ada ancaman aktif', 0, AKTIF, 'ancaman-aktif'],
    ['kode 2 tanpa ancaman', 2, KOSONG, 'gagal'],
    ['kode 2 walau deteksi baru sudah dikarantina', 2, DIKARANTINA, 'gagal'],
    ['kode tidak dikenal', 5, KOSONG, 'gagal'],
    ['daftar ancaman tidak terbaca', 0, new Error('akses ditolak'), 'gagal'],
    ['daftar ancaman tanpa keluaran', 0, 'KOSONG', 'gagal'],
    ['ancaman lama yang diizinkan', 0, lamaDenganStatus(5), 'perlu-diperiksa'],
    ['ancaman lama yang gagal dikarantina', 0, lamaDenganStatus(103, false), 'perlu-diperiksa'],
  ])('%s', async (_nama, kode, daftar, status) => {
    expect((await pindai({ kode, ancaman: daftar }).hasil).status).toBe(status);
  });

  it('menyebut malware yang ditemukan walau scan tidak tuntas', async () => {
    expect((await pindai({ kode: 2, ancaman: DIKARANTINA }).hasil).pesan).toContain(
      '1 ancaman ditemukan',
    );
  });

  it('ancaman yang diizinkan tidak lagi dihitung setelah filenya hilang', async () => {
    const lstatHilang = vi.fn(async () => {
      throw Object.assign(new Error('hilang'), { code: 'ENOENT' });
    }) as unknown as typeof fs.promises.lstat;
    const lstatDitolak = vi.fn(async () => {
      throw Object.assign(new Error('ditolak'), { code: 'EPERM' });
    }) as unknown as typeof fs.promises.lstat;
    const jalankan = async (lstat: typeof fs.promises.lstat) =>
      (await pindai({ ancaman: lamaDenganStatus(5), lstat }).hasil).status;
    expect(await jalankan(lstatHilang)).toBe('bersih');
    expect(await jalankan(lstatDitolak)).toBe('perlu-diperiksa');
  });

  it('scan folder hanya memperhitungkan ancaman yang diizinkan di dalam folder itu', async () => {
    const jalankan = async (targetFolder: string) =>
      (await pindai({ jenis: 'folder', targetFolder, ancaman: lamaDenganStatus(5) }).hasil).status;
    expect(await jalankan('C:\\Uji')).toBe('perlu-diperiksa');
    expect(await jalankan('C:\\')).toBe('perlu-diperiksa');
    expect(await jalankan('D:\\Lain')).toBe('bersih');
  });

  it.each([
    ['dilewati Defender', 'Scan finished.\nScanning C:\\Uji was skipped.'],
    ['tanpa bukti hasil', 'Scan finished.'],
    ['keluaran kosong', ''],
    ['menyebut ancaman yang tidak tercatat', 'Scanning C:\\Uji found 1 threats.'],
    ['menyebut deteksi yang tidak tercatat', 'Scanning C:\\Uji found 2 detections.'],
  ])('scan folder tidak pernah bersih saat %s', async (_nama, stdout) => {
    const { hasil } = pindai({ jenis: 'folder', targetFolder: 'C:\\Uji', stdout });
    expect((await hasil).status).toBe('gagal');
  });

  it('nama folder tidak bisa memalsukan bukti bersih', async () => {
    const targetFolder = 'C:\\x found no threats. y';
    const { hasil } = pindai({
      jenis: 'folder',
      targetFolder,
      stdout: `Scan finished.\r\nScanning ${targetFolder} was skipped.\r\n`,
    });
    expect((await hasil).status).toBe('gagal');
  });

  it.each(['', 'Scan starting...'])('scan cepat tanpa tanda selesai (%j) tidak bersih', async (stdout) => {
    expect((await pindai({ stdout }).hasil).status).toBe('gagal');
  });

  it('scan cepat bersih dengan keluaran asli Defender', async () => {
    const { hasil } = pindai({ stdout: 'Scan starting...\r\nScan finished.\r\n' });
    expect((await hasil).status).toBe('bersih');
  });

  it('menolak drive jaringan yang dipetakan dan memindai path asli', async () => {
    const jaringan = pindai({
      jenis: 'folder',
      targetFolder: 'Z:\\Data',
      realpath: async () => '\\\\server\\bagi\\Data',
    });
    expect((await jaringan.hasil).status).toBe('gagal');
    expect(jaringan.prosesRunner).not.toHaveBeenCalled();

    const gagalDicek = pindai({
      jenis: 'folder',
      targetFolder: 'Z:\\Data',
      realpath: async () => {
        throw new Error('EISDIR');
      },
    });
    expect((await gagalDicek.hasil).status).toBe('gagal');
    expect(gagalDicek.prosesRunner).not.toHaveBeenCalled();
  });

  it('tidak menjalankan scan saat Defender nonaktif', async () => {
    const { hasil, prosesRunner } = pindai({ status: { ...STATUS_AKTIF, antivirusAktif: false } });
    expect((await hasil).status).toBe('gagal');
    expect(prosesRunner).not.toHaveBeenCalled();
  });

  it('melaporkan dibatalkan walau proses berakhir dengan kode 0', async () => {
    const controller = new AbortController();
    const { hasil } = pindai({
      signal: controller.signal,
      prosesRunner: async () => {
        controller.abort();
        return { kode: 0, stdout: '' };
      },
    });
    expect((await hasil).status).toBe('dibatalkan');
  });

  it('scan folder meneruskan path sebagai satu argumen', async () => {
    const { hasil, prosesRunner } = pindai({ jenis: 'folder', targetFolder: 'D:\\Data Saya' });
    expect((await hasil).status).toBe('bersih');
    expect(prosesRunner).toHaveBeenCalledWith(
      expect.any(String),
      ['-Scan', '-ScanType', '3', '-File', 'D:\\Data Saya'],
      expect.anything(),
    );
  });

  it('menolak path jaringan dan junction sebelum memindai', async () => {
    const lstatTautan = vi.fn(async () => ({
      isSymbolicLink: () => true,
      isDirectory: () => false,
    })) as unknown as typeof fs.promises.lstat;
    for (const kasus of [
      pindai({ jenis: 'folder', targetFolder: '\\\\server\\bagi' }),
      pindai({ jenis: 'folder', targetFolder: 'D:\\Tautan', lstat: lstatTautan }),
      pindai({ jenis: 'folder' }),
    ]) {
      expect((await kasus.hasil).status).toBe('gagal');
      expect(kasus.prosesRunner).not.toHaveBeenCalled();
    }
  });
});

describe('tanganiAncamanAktif', () => {
  function siapkan(sebelum: unknown, sesudah: unknown) {
    const onHapus = vi.fn(() => {
      opsi.ancaman = sesudah;
    });
    const opsi = { ancaman: sebelum, onHapus };
    return { deps: { runner: buatRunner(opsi) }, onHapus };
  }

  it('berhasil hanya setelah daftar terbaru menyatakan ancaman beres', async () => {
    const { deps, onHapus } = siapkan(AKTIF, DIKARANTINA);
    expect(await tanganiAncamanAktif(KONFIRMASI, deps)).toMatchObject({ berhasil: true, sisaAktif: 0 });
    expect(onHapus).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['ancaman masih aktif', AKTIF, 1],
    ['karantina gagal walau tidak aktif', lamaDenganStatus(102, false), 0],
    ['hasil akhir tidak terbaca', new Error('x'), null],
  ])('gagal saat %s', async (_nama, sesudah, sisaAktif) => {
    const { deps } = siapkan(AKTIF, sesudah);
    expect(await tanganiAncamanAktif(KONFIRMASI, deps)).toMatchObject({ berhasil: false, sisaAktif });
  });

  it('tidak menghapus apa pun saat ada ancaman atau lokasi yang belum dikonfirmasi', async () => {
    const ancamanLain = {
      ancaman: [ancaman(), ancaman({ id: '7', jalur: 'file:_D:\\alat.exe' })],
      deteksi: [],
    };
    const lokasiLain = {
      ancaman: [ancaman({ jalur: ['file:_C:\\Uji\\eicar.com', 'file:_D:\\baru.exe'] })],
      deteksi: [],
    };
    for (const daftar of [ancamanLain, lokasiLain, new Error('tidak terbaca')]) {
      const { deps, onHapus } = siapkan(daftar, KOSONG);
      expect((await tanganiAncamanAktif(KONFIRMASI, deps)).berhasil).toBe(false);
      expect(onHapus).not.toHaveBeenCalled();
    }
    const { deps } = siapkan(ancamanLain, KOSONG);
    expect((await tanganiAncamanAktif(KONFIRMASI, deps)).perluKonfirmasiUlang).toBe(true);
  });
});

describe('MpCmdRun', () => {
  const runnerTeks = (stdout: string) => vi.fn<ExecFileRunner>(async () => ({ stdout, stderr: '' }));

  it('mengambil lokasi dari registry sistem, bukan variabel lingkungan', async () => {
    const runner = runnerTeks('C:\\Defender\\MpCmdRun.exe\r\n');
    expect(await cariPathMpCmdRun({ runner })).toBe('C:\\Defender\\MpCmdRun.exe');
    const skrip = Buffer.from(runner.mock.calls[0][1][3], 'base64').toString('utf16le');
    expect(skrip).toContain('HKLM:\\SOFTWARE\\Microsoft\\Windows Defender');
    expect(skrip).not.toMatch(/\$env:Program/i);
  });

  it.each(['', '\\\\server\\MpCmdRun.exe', 'C:\\lain.exe'])('menolak lokasi tidak sah %j', async (teks) => {
    await expect(cariPathMpCmdRun({ runner: runnerTeks(teks) })).rejects.toThrow('tidak ditemukan');
  });

  it('melaporkan kegagalan pembaruan database', async () => {
    const deps = { cariMpCmdRun: async () => 'C:\\Defender\\MpCmdRun.exe' };
    expect(
      await perbaruiDatabaseVirus({ ...deps, prosesRunner: async () => ({ kode: 2, stdout: '' }) }),
    ).toMatchObject({ berhasil: false });
    expect(
      await perbaruiDatabaseVirus({ ...deps, prosesRunner: async () => ({ kode: 0, stdout: '' }) }),
    ).toMatchObject({ berhasil: true });
  });
});
