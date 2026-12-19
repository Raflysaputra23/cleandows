import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { InputSimpanKonfigAi, KonfigAiPublik, ProviderAi } from '../../shared/types';

export const BASE_URL_GEMINI = 'https://generativelanguage.googleapis.com';
export const BASE_URL_OPENAI_DEFAULT = 'https://api.openai.com/v1';
export const MODEL_DEFAULT_GEMINI = 'gemini-2.5-flash';
export const MODEL_DEFAULT_OPENAI = 'gpt-4o-mini';

const NAMA_FILE_KONFIG = 'cleandows-ai-config.json';
const POLA_MODEL_VALID = /^[a-zA-Z0-9._:/-]+$/;
const POLA_KARAKTER_KONTROL = /[\u0000-\u001f\u007f]/;

export interface SafeStorageLike {
  isEncryptionAvailable: () => boolean;
  encryptString: (plainText: string) => Buffer;
  decryptString: (encrypted: Buffer) => string;
}

export interface KonfigAiDeps {
  userDataDir?: string;
  safeStorage?: SafeStorageLike;
}

export interface KonfigAiInternal extends KonfigAiPublik {
  apiKey: string | null;
}

interface DataFileKonfigAi {
  provider?: unknown;
  model?: unknown;
  baseUrl?: unknown;
  apiKeyTerenkripsiBase64?: unknown;
  petunjukApiKey?: unknown;
}

function escapeRegex(teks: string): string {
  return teks.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cekIpv4Terlarang(ip: string): boolean {
  const bagian = ip.split('.').map((n) => Number(n));
  if (bagian.length !== 4 || bagian.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = bagian;
  if (a === 0 || a === 10 || a === 127) {
    return true;
  }
  if (a === 169 && b === 254) {
    return true;
  }
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  if (a === 192 && b === 168) {
    return true;
  }
  if (a === 100 && b >= 64 && b <= 127) {
    return true;
  }
  if (a >= 224) {
    return true;
  }
  return false;
}

function cekIpV6Terlarang(ip: string): boolean {
  if (ip.startsWith(':')) {
    return true;
  }
  const bagian = ip.split(':');
  const g0 = Number.parseInt(bagian[0] ?? '', 16);
  if (Number.isNaN(g0) || g0 < 0x2000 || g0 > 0x3fff) {
    return true;
  }
  if (g0 === 0x2002) {
    return true;
  }
  if (g0 === 0x2001) {
    const segKedua = bagian[1] ?? '';
    const g1 = segKedua === '' ? 0 : Number.parseInt(segKedua, 16);
    if (Number.isNaN(g1) || g1 === 0x0db8 || g1 === 0x0000) {
      return true;
    }
  }
  return false;
}

export function cekIpTerlarangSsrf(ip: string): boolean {
  const bersih = ip.trim().toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
  const versiIp = net.isIP(bersih);
  if (versiIp === 4) {
    return cekIpv4Terlarang(bersih);
  }
  if (versiIp === 6) {
    return cekIpV6Terlarang(bersih);
  }
  return true;
}

export function cekHostTerlarangSsrf(hostname: string): boolean {
  const bersih = hostname.trim().toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
  if (!bersih || bersih.endsWith('.') || bersih.includes('..')) {
    return true;
  }

  if (
    bersih === 'localhost' ||
    bersih.endsWith('.localhost') ||
    bersih.endsWith('.local') ||
    bersih.endsWith('.internal') ||
    bersih.endsWith('.home.arpa')
  ) {
    return true;
  }

  if (net.isIP(bersih) !== 0) {
    return cekIpTerlarangSsrf(bersih);
  }

  return !bersih.includes('.');
}

export function validasiProviderAi(raw: unknown): ProviderAi {
  if (raw !== 'gemini' && raw !== 'openai-compatible') {
    throw new Error('Provider AI harus bernilai "gemini" atau "openai-compatible".');
  }
  return raw;
}

export function validasiModelAi(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('Nama model AI tidak valid.');
  }
  const bersih = raw.trim();
  if (!bersih || bersih.length > 120 || bersih.includes('..') || !POLA_MODEL_VALID.test(bersih)) {
    throw new Error('Nama model AI hanya boleh memuat huruf, angka, dan karakter . _ : / -');
  }
  return bersih;
}

export function validasiBaseUrlAi(provider: ProviderAi, raw?: unknown): string {
  if (provider === 'gemini') {
    return BASE_URL_GEMINI;
  }

  if (raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
    return BASE_URL_OPENAI_DEFAULT;
  }
  if (typeof raw !== 'string' || POLA_KARAKTER_KONTROL.test(raw)) {
    throw new Error('Base URL API tidak valid.');
  }

  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error('Format Base URL API tidak valid.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Base URL API harus menggunakan protokol HTTPS yang aman.');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('Base URL API tidak boleh mengandung kredensial, query, atau hash.');
  }
  if (cekHostTerlarangSsrf(parsed.hostname)) {
    throw new Error('Base URL mengarah ke host atau IP lokal/privat yang tidak diizinkan.');
  }

  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
}

export function validasiApiKeyAi(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('API key tidak valid.');
  }
  const bersih = raw.trim();
  if (!bersih || bersih.length > 512 || /\s/.test(bersih) || POLA_KARAKTER_KONTROL.test(bersih)) {
    throw new Error('API key tidak boleh kosong, mengandung spasi, atau karakter kontrol.');
  }
  return bersih;
}

export function sanitasiPesanErrorAi(pesan: string, apiKey?: string | null): string {
  let hasil = typeof pesan === 'string' ? pesan : String(pesan);
  if (apiKey && apiKey.length >= 4) {
    hasil = hasil.replace(new RegExp(escapeRegex(apiKey), 'g'), '[RAHASIA]');
  }
  hasil = hasil
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [RAHASIA]')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[RAHASIA]')
    .replace(/gsk_[0-9A-Za-z_-]{10,}/g, '[RAHASIA]')
    .replace(/sk-[0-9A-Za-z_-]{10,}/g, '[RAHASIA]');
  return hasil.trim();
}

// Muat modul Electron secara malas agar unit test di Node dapat menyuntikkan mock
async function ambilDepsElectron(deps?: KonfigAiDeps): Promise<{
  userDataDir: string;
  safeStorage: SafeStorageLike;
}> {
  if (deps?.userDataDir && deps?.safeStorage) {
    return {
      userDataDir: deps.userDataDir,
      safeStorage: deps.safeStorage,
    };
  }

  const modul = await import('electron');
  const modDefault = (
    modul as unknown as {
      default?: { app?: { getPath: (name: 'userData') => string }; safeStorage?: SafeStorageLike };
    }
  ).default;
  const appObj = modul.app ?? modDefault?.app;
  const storageObj = modul.safeStorage ?? modDefault?.safeStorage;

  const userDataDir = deps?.userDataDir ?? appObj?.getPath('userData');
  const safeStorage = deps?.safeStorage ?? storageObj;

  if (!userDataDir || !safeStorage) {
    throw new Error('Penyimpanan aman Electron tidak tersedia di runtime saat ini.');
  }

  return { userDataDir, safeStorage };
}

function buatPetunjukKey(apiKey: string): string {
  const akhiran = apiKey.length >= 4 ? apiKey.slice(-4) : apiKey;
  return `****${akhiran}`;
}

function ambilOriginUrl(url: string): string {
  try {
    return new URL(url).origin.toLowerCase();
  } catch {
    return '';
  }
}

function buatKonfigDefault(): KonfigAiInternal {
  return {
    provider: 'gemini',
    model: MODEL_DEFAULT_GEMINI,
    baseUrl: BASE_URL_GEMINI,
    sudahAdaApiKey: false,
    apiKey: null,
  };
}

export async function ambilKonfigAiInternal(deps?: KonfigAiDeps): Promise<KonfigAiInternal> {
  const { userDataDir, safeStorage } = await ambilDepsElectron(deps);
  const filePath = path.join(userDataDir, NAMA_FILE_KONFIG);

  let mentah: DataFileKonfigAi;
  try {
    const teks = await fs.promises.readFile(filePath, 'utf8');
    mentah = JSON.parse(teks) as DataFileKonfigAi;
    if (typeof mentah !== 'object' || mentah === null || Array.isArray(mentah)) {
      return buatKonfigDefault();
    }
  } catch {
    return buatKonfigDefault();
  }

  let konfigUtuh = true;
  let provider: ProviderAi = 'gemini';
  try {
    provider = validasiProviderAi(mentah.provider);
  } catch {
    provider = 'gemini';
    konfigUtuh = false;
  }

  let model = provider === 'gemini' ? MODEL_DEFAULT_GEMINI : MODEL_DEFAULT_OPENAI;
  try {
    model = validasiModelAi(mentah.model);
  } catch {
    // Pakai model default bila data tersimpan tidak valid
  }

  let baseUrl = provider === 'gemini' ? BASE_URL_GEMINI : BASE_URL_OPENAI_DEFAULT;
  if (
    provider === 'openai-compatible' &&
    (typeof mentah.baseUrl !== 'string' || mentah.baseUrl.trim() === '')
  ) {
    konfigUtuh = false;
  } else {
    try {
      baseUrl = validasiBaseUrlAi(provider, mentah.baseUrl);
    } catch {
      baseUrl = provider === 'gemini' ? BASE_URL_GEMINI : BASE_URL_OPENAI_DEFAULT;
      konfigUtuh = false;
    }
  }

  let apiKey: string | null = null;
  if (
    konfigUtuh &&
    typeof mentah.apiKeyTerenkripsiBase64 === 'string' &&
    mentah.apiKeyTerenkripsiBase64.length > 0 &&
    safeStorage.isEncryptionAvailable()
  ) {
    try {
      const buffer = Buffer.from(mentah.apiKeyTerenkripsiBase64, 'base64');
      const hasilDekrip = safeStorage.decryptString(buffer);
      apiKey = validasiApiKeyAi(hasilDekrip);
    } catch {
      apiKey = null;
    }
  }

  const petunjukApiKey =
    apiKey && typeof mentah.petunjukApiKey === 'string' && mentah.petunjukApiKey.trim()
      ? mentah.petunjukApiKey.trim()
      : apiKey
        ? buatPetunjukKey(apiKey)
        : undefined;

  return {
    provider,
    model,
    baseUrl,
    sudahAdaApiKey: Boolean(apiKey),
    ...(petunjukApiKey ? { petunjukApiKey } : {}),
    apiKey,
  };
}

export async function ambilKonfigAiPublik(deps?: KonfigAiDeps): Promise<KonfigAiPublik> {
  const internal = await ambilKonfigAiInternal(deps);
  return {
    provider: internal.provider,
    model: internal.model,
    baseUrl: internal.baseUrl,
    sudahAdaApiKey: internal.sudahAdaApiKey,
    ...(internal.petunjukApiKey ? { petunjukApiKey: internal.petunjukApiKey } : {}),
  };
}

const antreanSimpanKonfig = new Map<string, Promise<unknown>>();

export async function simpanKonfigAi(
  input: InputSimpanKonfigAi,
  deps?: KonfigAiDeps,
): Promise<KonfigAiPublik> {
  const provider = validasiProviderAi(input.provider);
  const model = validasiModelAi(input.model);
  const baseUrl = validasiBaseUrlAi(provider, input.baseUrl);
  const { userDataDir, safeStorage } = await ambilDepsElectron(deps);
  const filePath = path.join(userDataDir, NAMA_FILE_KONFIG);

  const sebelumnya = antreanSimpanKonfig.get(filePath) ?? Promise.resolve();
  const operasi = sebelumnya
    .catch(() => {})
    .then(async (): Promise<KonfigAiPublik> => {
      let enkripsiLama = '';
      let petunjukLama = '';
      let originSama = false;
      try {
        const teksLama = await fs.promises.readFile(filePath, 'utf8');
        const jsonLamaRaw = JSON.parse(teksLama) as unknown;
        if (jsonLamaRaw !== null && typeof jsonLamaRaw === 'object' && !Array.isArray(jsonLamaRaw)) {
          const jsonLama = jsonLamaRaw as DataFileKonfigAi;
          const providerLamaValid = validasiProviderAi(jsonLama.provider);
          const baseUrlLamaMentah =
            typeof jsonLama.baseUrl === 'string' ? jsonLama.baseUrl.trim() : '';
          if (providerLamaValid !== 'openai-compatible' || baseUrlLamaMentah !== '') {
            const baseUrlLamaValid = validasiBaseUrlAi(providerLamaValid, jsonLama.baseUrl);
            originSama =
              providerLamaValid === provider &&
              ambilOriginUrl(baseUrlLamaValid) === ambilOriginUrl(baseUrl);
            if (originSama) {
              if (typeof jsonLama.apiKeyTerenkripsiBase64 === 'string') {
                enkripsiLama = jsonLama.apiKeyTerenkripsiBase64;
              }
              if (typeof jsonLama.petunjukApiKey === 'string') {
                petunjukLama = jsonLama.petunjukApiKey;
              }
            }
          }
        }
      } catch {
        // Abaikan bila berkas lama belum ada atau rusak agar fail-closed
      }

      let enkripsiFinal = originSama ? enkripsiLama : '';
      let petunjukFinal = originSama ? petunjukLama : '';

      if (input.hapusApiKey === true) {
        enkripsiFinal = '';
        petunjukFinal = '';
      } else if (typeof input.apiKey === 'string' && input.apiKey.trim() !== '') {
        const keyBersih = validasiApiKeyAi(input.apiKey);
        if (!safeStorage.isEncryptionAvailable()) {
          throw new Error(
            'Enkripsi sistem Windows (DPAPI) tidak tersedia untuk menyimpan API key dengan aman.',
          );
        }
        enkripsiFinal = safeStorage.encryptString(keyBersih).toString('base64');
        petunjukFinal = buatPetunjukKey(keyBersih);
      }

      const payloadSimpan = {
        provider,
        model,
        baseUrl,
        ...(enkripsiFinal ? { apiKeyTerenkripsiBase64: enkripsiFinal } : {}),
        ...(enkripsiFinal && petunjukFinal ? { petunjukApiKey: petunjukFinal } : {}),
      };

      await fs.promises.mkdir(userDataDir, { recursive: true });
      const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
      try {
        await fs.promises.writeFile(tmpPath, JSON.stringify(payloadSimpan, null, 2), 'utf8');
        await fs.promises.rename(tmpPath, filePath);
      } catch (err) {
        await fs.promises.unlink(tmpPath).catch(() => {});
        throw err;
      }

      return ambilKonfigAiPublik(deps);
    });

  antreanSimpanKonfig.set(filePath, operasi);
  try {
    return await operasi;
  } finally {
    if (antreanSimpanKonfig.get(filePath) === operasi) {
      antreanSimpanKonfig.delete(filePath);
    }
  }
}
