import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ambilKonfigAiInternal,
  ambilKonfigAiPublik,
  BASE_URL_GEMINI,
  BASE_URL_OPENAI_DEFAULT,
  MODEL_DEFAULT_GEMINI,
  sanitasiPesanErrorAi,
  simpanKonfigAi,
  validasiBaseUrlAi,
  validasiModelAi,
  type SafeStorageLike,
} from '../electron/main/konfigAi';

const daftarTempDir: string[] = [];

function buatTempDirUji(awalan: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), awalan));
  daftarTempDir.push(dir);
  return dir;
}

function buatMockSafeStorage(tersedia = true): SafeStorageLike {
  const awalan = 'ENC_MOCK:';
  return {
    isEncryptionAvailable: () => tersedia,
    encryptString: (plainText: string) => Buffer.from(`${awalan}${plainText}`, 'utf8'),
    decryptString: (encrypted: Buffer) => {
      const teks = encrypted.toString('utf8');
      if (!teks.startsWith(awalan)) {
        throw new Error('Gagal dekripsi mock');
      }
      return teks.slice(awalan.length);
    },
  };
}

afterEach(() => {
  while (daftarTempDir.length > 0) {
    const dir = daftarTempDir.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('konfigAi', () => {
  it('mengembalikan konfig default saat belum ada berkas, mengenkripsi API key saat simpan, dan tidak membocorkannya ke output publik', async () => {
    const userDataDir = buatTempDirUji('cleandows-konfig-ai-');
    const safeStorage = buatMockSafeStorage(true);

    const awal = await ambilKonfigAiPublik({ userDataDir, safeStorage });
    expect(awal).toEqual({
      provider: 'gemini',
      model: MODEL_DEFAULT_GEMINI,
      baseUrl: BASE_URL_GEMINI,
      sudahAdaApiKey: false,
    });

    const apiKeyRahasia = 'AIzaSyTestRahasiaCleandows9876';
    const publikSimpan = await simpanKonfigAi(
      {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        apiKey: apiKeyRahasia,
      },
      { userDataDir, safeStorage },
    );

    expect(publikSimpan).toEqual({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      baseUrl: BASE_URL_GEMINI,
      sudahAdaApiKey: true,
      petunjukApiKey: '****9876',
    });
    expect(JSON.stringify(publikSimpan)).not.toContain(apiKeyRahasia);

    const isiFile = fs.readFileSync(path.join(userDataDir, 'cleandows-ai-config.json'), 'utf8');
    expect(isiFile).not.toContain(apiKeyRahasia);

    const internal = await ambilKonfigAiInternal({ userDataDir, safeStorage });
    expect(internal.apiKey).toBe(apiKeyRahasia);

    // Ganti model pada provider dan origin yang sama harus tetap menjaga key lama
    const updateModelSama = await simpanKonfigAi(
      {
        provider: 'gemini',
        model: 'gemini-2.5-pro',
      },
      { userDataDir, safeStorage },
    );
    expect(updateModelSama).toEqual({
      provider: 'gemini',
      model: 'gemini-2.5-pro',
      baseUrl: BASE_URL_GEMINI,
      sudahAdaApiKey: true,
      petunjukApiKey: '****9876',
    });

    // Beralih provider tanpa mengirim apiKey baru harus otomatis mengosongkan key lama
    const pindahProviderTanpaKey = await simpanKonfigAi(
      {
        provider: 'openai-compatible',
        model: 'llama-3.3-70b-versatile',
        baseUrl: 'https://api.groq.com/openai/v1/',
      },
      { userDataDir, safeStorage },
    );
    expect(pindahProviderTanpaKey).toEqual({
      provider: 'openai-compatible',
      model: 'llama-3.3-70b-versatile',
      baseUrl: 'https://api.groq.com/openai/v1',
      sudahAdaApiKey: false,
    });
    expect((await ambilKonfigAiInternal({ userDataDir, safeStorage })).apiKey).toBeNull();

    // Simpan key baru di Groq lalu ganti origin baseUrl tanpa apiKey baru harus mengosongkan key lama
    const keyGroq = 'gsk_GroqKeyBaru123456';
    const simpanGroq = await simpanKonfigAi(
      {
        provider: 'openai-compatible',
        model: 'llama-3.3-70b-versatile',
        baseUrl: 'https://api.groq.com/openai/v1/',
        apiKey: keyGroq,
      },
      { userDataDir, safeStorage },
    );
    expect(simpanGroq.sudahAdaApiKey).toBe(true);
    expect(simpanGroq.petunjukApiKey).toBe('****3456');

    const gantiOriginTanpaKey = await simpanKonfigAi(
      {
        provider: 'openai-compatible',
        model: 'google/gemini-2.5-flash',
        baseUrl: 'https://openrouter.ai/api/v1',
      },
      { userDataDir, safeStorage },
    );
    expect(gantiOriginTanpaKey).toEqual({
      provider: 'openai-compatible',
      model: 'google/gemini-2.5-flash',
      baseUrl: 'https://openrouter.ai/api/v1',
      sudahAdaApiKey: false,
    });

    // Simpan key di openai-compatible lalu hapusApiKey menghapus data terenkripsi
    await simpanKonfigAi(
      {
        provider: 'openai-compatible',
        model: 'gpt-4o-mini',
        apiKey: 'sk-OpenAiTest5678',
      },
      { userDataDir, safeStorage },
    );
    const setelahHapus = await simpanKonfigAi(
      {
        provider: 'openai-compatible',
        model: 'gpt-4o-mini',
        hapusApiKey: true,
      },
      { userDataDir, safeStorage },
    );
    expect(setelahHapus).toEqual({
      provider: 'openai-compatible',
      model: 'gpt-4o-mini',
      baseUrl: BASE_URL_OPENAI_DEFAULT,
      sudahAdaApiKey: false,
    });
  });

  it('menolak menyimpan API key jika safeStorage tidak tersedia (fail-closed)', async () => {
    const userDataDir = buatTempDirUji('cleandows-konfig-fail-');
    const safeStorageNonaktif = buatMockSafeStorage(false);

    await expect(
      simpanKonfigAi(
        {
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          apiKey: 'AIzaSyMockKey12345',
        },
        { userDataDir, safeStorage: safeStorageNonaktif },
      ),
    ).rejects.toThrow(/DPAPI|tersedia/i);
  });

  it('memvalidasi baseUrl terhadap SSRF dan memvalidasi nama model serta sanitasi pesan error', () => {
    expect(validasiBaseUrlAi('gemini', 'https://evil.example.com')).toBe(BASE_URL_GEMINI);
    expect(validasiBaseUrlAi('openai-compatible', 'https://api.groq.com/openai/v1/')).toBe(
      'https://api.groq.com/openai/v1',
    );
    expect(validasiBaseUrlAi('openai-compatible', 'https://openrouter.ai/api/v1')).toBe(
      'https://openrouter.ai/api/v1',
    );

    const urlTerlarang = [
      'http://api.openai.com/v1',
      'https://localhost/v1',
      'https://sub.localhost/v1',
      'https://printer.local/v1',
      'https://127.0.0.1/v1',
      'https://10.0.0.5/v1',
      'https://172.16.0.1/v1',
      'https://192.168.1.1/v1',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/v1',
      'https://[fe90::1]/v1',
      'https://user:pass@api.openai.com/v1',
      'https://api.openai.com/v1?key=abc',
    ];
    for (const kandidat of urlTerlarang) {
      expect(() => validasiBaseUrlAi('openai-compatible', kandidat)).toThrow();
    }

    expect(validasiModelAi('meta-llama/llama-3.3-70b-instruct')).toBe(
      'meta-llama/llama-3.3-70b-instruct',
    );
    expect(() => validasiModelAi('../rahasia')).toThrow();
    expect(() => validasiModelAi('model dengan spasi')).toThrow();

    const errorDenganRahasia =
      'HTTP 401 untuk Bearer gsk_supersecret123456 dan key AIzaSySecretKey999999';
    const tersanitasi = sanitasiPesanErrorAi(errorDenganRahasia, 'kunci-khusus-123');
    expect(tersanitasi).not.toContain('gsk_supersecret123456');
    expect(tersanitasi).not.toContain('AIzaSySecretKey999999');
    expect(sanitasiPesanErrorAi('Gagal memanggil kunci-khusus-123', 'kunci-khusus-123')).not.toContain(
      'kunci-khusus-123',
    );
  });
});
