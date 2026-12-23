import { describe, expect, it, vi } from 'vitest';
import type { HasilScanVirus, ItemAncaman, StatusPerlindungan } from '../shared/types';
import { kirimPesanAsistenAi, type AsistenAiDeps } from '../electron/main/asistenAi';

const STATUS: StatusPerlindungan = {
  bisaScan: true,
  realTimeAktif: true,
  umurDatabaseHari: 0,
  databaseDiperbaruiPadaMs: null,
  scanTerakhirPadaMs: new Date(2026, 11, 20, 9, 30).getTime(),
  pengecualian: ['D:\\FolderRahasia'],
};
const ANCAMAN: ItemAncaman = {
  id: '1',
  nama: 'Trojan:Win32/Uji',
  keparahan: 'parah',
  aktif: true,
  kondisi: 'aktif',
  jalur: ['C:\\Users\\Rafly\\Documents\\gaji-rahasia.exe'],
  terdeteksiPadaMs: 1,
};
const HASIL: HasilScanVirus = {
  jenis: 'folder',
  status: 'ancaman-aktif',
  pesan: '1 ancaman masih aktif dan perlu ditangani.',
  durasiMs: 5000,
  targetFolder: 'C:\\Users\\Rafly\\Documents\\Gaji',
};

type Panggilan = { nama: string; args?: Record<string, unknown> };

/** Provider tiruan: putaran pertama memanggil tool, putaran berikutnya menjawab teks. */
function siapkan(provider: 'gemini' | 'openai-compatible', panggilan: Panggilan[], akhir?: () => Response) {
  const body: string[] = [];
  const balas = (isi: unknown) => new Response(JSON.stringify(isi), { status: 200 });
  const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
    body.push(String(init?.body));
    const pertama = body.length === 1;
    if (!pertama && akhir) {
      return akhir();
    }
    if (provider === 'gemini') {
      const parts = pertama
        ? panggilan.map((p) => ({ functionCall: { name: p.nama, args: p.args ?? {} } }))
        : [{ text: 'Selesai.' }];
      return balas({ candidates: [{ content: { role: 'model', parts } }] });
    }
    return balas({
      choices: [
        {
          message: pertama
            ? {
                role: 'assistant',
                content: null,
                tool_calls: panggilan.map((p, i) => ({
                  id: `c${i}`,
                  type: 'function',
                  function: { name: p.nama, arguments: JSON.stringify(p.args ?? {}) },
                })),
              }
            : { role: 'assistant', content: 'Selesai.' },
        },
      ],
    });
  });
  const deps = {
    ambilKonfigInternal: async () => ({
      provider,
      model: 'uji',
      baseUrl: 'https://api.openai.com/v1',
      sudahAdaApiKey: true,
      apiKey: 'kunci-uji',
    }),
    fetchImpl: fetchImpl as unknown as typeof fetch,
    virusStatus: vi.fn(async () => STATUS),
    virusDaftarAncaman: vi.fn(async () => [ANCAMAN]),
    virusKeadaan: vi.fn(() => ({ aktif: null, hasilTerakhir: null })),
    virusScan: vi.fn(async () => HASIL as HasilScanVirus | null),
    virusMulaiScanPenuh: vi.fn(),
  } satisfies AsistenAiDeps;
  return { deps, body };
}

const SCAN = (jenis: unknown): Panggilan => ({ nama: 'jalankan_scan_virus', args: { jenis } });
const kirim = (pesan: string, deps: AsistenAiDeps, riwayat: { peran: 'user' | 'asisten'; teks: string }[] = []) =>
  kirimPesanAsistenAi({ pesan, riwayat }, deps);

describe('asistenAi dan pemindai virus', () => {
  it.each(['gemini', 'openai-compatible'] as const)(
    'menjalankan scan lewat %s, menyertakan hasil asli, dan tidak membocorkan lokasi file',
    async (provider) => {
      const { deps, body } = siapkan(provider, [SCAN('folder'), { nama: 'status_pemindai_virus' }]);
      const hasil = await kirim('tolong scan virus di folder', deps);
      expect(deps.virusScan).toHaveBeenCalledWith('folder', expect.any(AbortSignal));
      expect(hasil).toMatchObject({ berhasil: true, hasilScanVirus: HASIL });
      expect(body).toHaveLength(2);
      expect(body[1]).toContain('ancaman-aktif');
      expect(body[1]).toContain('20/12/2026');
      expect(body[1]).toContain('Trojan:Win32/Uji');
      for (const rahasia of ['Rafly', 'gaji-rahasia', 'Documents', 'FolderRahasia']) {
        expect(body[1]).not.toContain(rahasia);
      }
    },
  );

  it('memberi AI pengetahuan tentang fitur Pemindai Virus', async () => {
    const { deps, body } = siapkan('gemini', []);
    await kirim('jelaskan fitur pemindai virus', deps);
    for (const isi of ['Pemindai Virus', 'Microsoft Defender', 'Scan Penuh', 'jalankan_scan_virus']) {
      expect(body[0]).toContain(isi);
    }
    expect(deps.virusScan).not.toHaveBeenCalled();
  });

  it('scan penuh dimulai di latar belakang tanpa menahan percakapan', async () => {
    const { deps } = siapkan('gemini', [SCAN('penuh')]);
    const hasil = await kirim('scan penuh laptop saya dari virus', deps);
    expect(deps.virusMulaiScanPenuh).toHaveBeenCalledTimes(1);
    expect(deps.virusScan).not.toHaveBeenCalled();
    expect(hasil.scanVirusBerjalan).toBe(true);
    expect(hasil.hasilScanVirus).toBeUndefined();
  });

  it('menolak scan yang tidak pernah dibicarakan pengguna', async () => {
    const { deps } = siapkan('gemini', [SCAN('cepat')]);
    await kirim('cari sampah yang aman dihapus', deps);
    expect(deps.virusScan).not.toHaveBeenCalled();
  });

  it('menerima persetujuan singkat setelah topik virus dibicarakan', async () => {
    const { deps } = siapkan('gemini', [SCAN('cepat')]);
    await kirim('ya, lanjut', deps, [
      { peran: 'user', teks: 'laptop saya kena malware tidak ya?' },
      { peran: 'asisten', teks: 'Mau saya jalankan scan cepat?' },
    ]);
    expect(deps.virusScan).toHaveBeenCalledTimes(1);
  });

  it('hanya menjalankan satu scan per pesan dan menolak jenis yang tidak sah', async () => {
    const ganda = siapkan('gemini', [SCAN('cepat'), SCAN('folder'), SCAN('penuh')]);
    await kirim('scan virus', ganda.deps);
    expect(ganda.deps.virusScan).toHaveBeenCalledTimes(1);
    expect(ganda.deps.virusMulaiScanPenuh).not.toHaveBeenCalled();

    for (const jenis of ['C:\\', undefined, 3]) {
      const salah = siapkan('gemini', [SCAN(jenis)]);
      await kirim('scan virus', salah.deps);
      expect(salah.deps.virusScan).not.toHaveBeenCalled();
    }
  });

  it('hasil scan tetap sampai ke pengguna walau provider AI gagal sesudahnya', async () => {
    const { deps } = siapkan('gemini', [SCAN('cepat')], () => new Response('{}', { status: 429 }));
    expect(await kirim('scan virus', deps)).toMatchObject({
      berhasil: false,
      hasilScanVirus: HASIL,
    });
  });

  it('pembatalan chat ikut diteruskan ke scan', async () => {
    const controller = new AbortController();
    const { deps } = siapkan('gemini', [SCAN('cepat')]);
    deps.virusScan = vi.fn(async (_jenis?: unknown, signal?: AbortSignal) => {
      controller.abort();
      expect(signal?.aborted).toBe(true);
      return { ...HASIL, status: 'dibatalkan' as const };
    });
    const hasil = await kirimPesanAsistenAi(
      { pesan: 'scan virus', riwayat: [], signal: controller.signal },
      deps,
    );
    expect(hasil).toMatchObject({
      kodeError: 'dibatalkan',
      hasilScanVirus: { status: 'dibatalkan' },
    });
  });

  it('dialog folder yang ditutup dilaporkan tanpa hasil scan', async () => {
    const { deps, body } = siapkan('gemini', [SCAN('folder')]);
    deps.virusScan = vi.fn(async () => null);
    const hasil = await kirim('scan virus folder', deps);
    expect(hasil.hasilScanVirus).toBeUndefined();
    expect(body[1]).toContain('belum dijalankan');
  });

  it.each([
    ['tolong scan virus sekarang', 'cepat'],
    ['pindai folder ini dari malware', 'folder'],
    ['bagaimana cara scan virus?', null],
    ['lihat riwayat scan virus', null],
    ['jangan scan virus dulu', null],
    ['bersihkan sampah', null],
  ])('fallback tanpa tools untuk "%s"', async (pesan, jenis) => {
    const { deps } = siapkan('openai-compatible', []);
    let ke = 0;
    deps.fetchImpl = (async () => {
      ke += 1;
      return ke === 1
        ? new Response(JSON.stringify({ error: { message: 'tools is not supported' } }), { status: 400 })
        : new Response(JSON.stringify({ choices: [{ message: { content: 'Oke.' } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const hasil = await kirim(pesan, deps);
    expect(hasil.dipakaiFallback).toBe(true);
    if (jenis) {
      expect(deps.virusScan).toHaveBeenCalledWith(jenis, expect.any(AbortSignal));
    } else {
      expect(deps.virusScan).not.toHaveBeenCalled();
    }
  });
});
