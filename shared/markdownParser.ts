export type TokenInlineMarkdown =
  | { jenis: 'teks'; nilai: string }
  | { jenis: 'kode'; nilai: string }
  | { jenis: 'tebal'; anak: TokenInlineMarkdown[] }
  | { jenis: 'miring'; anak: TokenInlineMarkdown[] }
  | { jenis: 'tebal-miring'; anak: TokenInlineMarkdown[] }
  | { jenis: 'coret'; anak: TokenInlineMarkdown[] }
  | { jenis: 'tautan'; label: string; urlAman?: string };

export type AnakItemDaftarMarkdown =
  | BlokDaftarMarkdown
  | { jenis: 'kode'; bahasa?: string; isi: string };

export interface ItemDaftarMarkdown {
  isi: TokenInlineMarkdown[];
  anak?: AnakItemDaftarMarkdown[];
}

export interface BlokDaftarMarkdown {
  jenis: 'daftar';
  berurut: boolean;
  mulaiDari?: number;
  item: ItemDaftarMarkdown[];
}

export type PerataanKolomTabel = 'left' | 'center' | 'right';

export type BlokMarkdown =
  | { jenis: 'heading'; tingkat: 1 | 2 | 3 | 4 | 5 | 6; isi: TokenInlineMarkdown[] }
  | { jenis: 'paragraf'; baris: TokenInlineMarkdown[][] }
  | { jenis: 'kode'; bahasa?: string; isi: string }
  | { jenis: 'garis' }
  | { jenis: 'kutipan'; isi: BlokMarkdown[] }
  | BlokDaftarMarkdown
  | {
      jenis: 'tabel';
      header: TokenInlineMarkdown[][];
      perataan: PerataanKolomTabel[];
      baris: TokenInlineMarkdown[][][];
    };

const MAKS_KEDALAMAN_REKURSI = 4;
const KARAKTER_ESCAPE_MARKDOWN = new Set(['*', '_', '`', '[', ']', '~', '|', '#']);

const POLA_KODE_FENCE = /^[ ]{0,3}(`{3,}|~{3,})(.*)$/;
const POLA_GARIS_HORIZONTAL = /^[ ]{0,3}(?:(-[ ]*){3,}|(\*[ ]*){3,}|(_[ ]*){3,})$/;
const POLA_HEADING_ATX = /^[ ]{0,3}(#{1,6})(?:[ \t]+(.*)|[ \t]*)$/;
const POLA_KUTIPAN = /^[ ]{0,3}> ?(.*)$/;
const POLA_ITEM_DAFTAR = /^([ ]*)(?:([-*+])|(\d{1,9})[.)])[ \t]+(.*)$/;

function apakahAlfanumAscii(ch: string | undefined): boolean {
  return ch !== undefined && /[a-zA-Z0-9]/.test(ch);
}

function apakahSpasi(ch: string | undefined): boolean {
  return ch !== undefined && /\s/.test(ch);
}

function apakahHurufAscii(ch: string | undefined): boolean {
  return ch !== undefined && ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z'));
}

function apakahKarakterBerhentiPath(ch: string): boolean {
  return ch === '\r' || ch === '\n' || ch === '"' || ch === '`' || ch === '<' || ch === '>' || ch === '|' || ch === ';';
}

// Pindai sekali O(n) untuk menandai seluruh rentang path Windows agar karakter khusus & spasi folder terjaga
function hitungRentangPathWindows(teks: string): Array<[number, number]> {
  const rentang: Array<[number, number]> = [];
  let i = 0;

  while (i < teks.length) {
    const sebelum = i > 0 ? teks[i - 1] : undefined;
    const mulaiDrive =
      apakahHurufAscii(teks[i]) &&
      teks[i + 1] === ':' &&
      teks[i + 2] === '\\' &&
      !apakahAlfanumAscii(sebelum);
    const mulaiUnc =
      teks[i] === '\\' &&
      teks[i + 1] === '\\' &&
      teks[i + 2] !== undefined &&
      /[a-zA-Z0-9._-]/.test(teks[i + 2]) &&
      sebelum !== '\\' &&
      !apakahAlfanumAscii(sebelum);

    if (!mulaiDrive && !mulaiUnc) {
      i += 1;
      continue;
    }

    const dibungkusBintang = sebelum === '*';
    let pos = mulaiDrive ? i + 3 : i + 2;

    while (pos < teks.length) {
      const ch = teks[pos];
      if (apakahKarakterBerhentiPath(ch)) {
        break;
      }
      if ((ch === '*' && teks[pos + 1] === '*') || (ch === '~' && teks[pos + 1] === '~')) {
        break;
      }
      if (
        dibungkusBintang &&
        ch === '*' &&
        (pos + 1 >= teks.length || /[\s.,;:!?)\]]/.test(teks[pos + 1]))
      ) {
        break;
      }
      if (ch === ',' && (pos + 1 >= teks.length || /\s/.test(teks[pos + 1]))) {
        break;
      }
      if (ch === ']' && teks[pos + 1] === '(') {
        break;
      }
      if (ch === ' ') {
        // Izinkan segmen folder berspasi (mis. Program Files (x86)\ atau My Folder\) jika masih diikuti backslash
        const batas = Math.min(teks.length, pos + 48);
        let spasi = 0;
        let temuBackslash = -1;
        for (let k = pos; k < batas; k += 1) {
          const ck = teks[k];
          if (apakahKarakterBerhentiPath(ck)) {
            break;
          }
          if ((ck === '*' && teks[k + 1] === '*') || (ck === '~' && teks[k + 1] === '~')) {
            break;
          }
          if (apakahHurufAscii(ck) && teks[k + 1] === ':' && teks[k + 2] === '\\') {
            break;
          }
          if (ck === ' ') {
            spasi += 1;
            if (spasi > 3) {
              break;
            }
          }
          if (ck === '\\') {
            temuBackslash = k;
            break;
          }
        }
        if (temuBackslash === -1) {
          break;
        }
        pos = temuBackslash + 1;
        continue;
      }

      pos += 1;
    }

    rentang.push([i, pos]);
    i = pos;
  }

  return rentang;
}

function apakahIndeksDalamRentang(rentang: Array<[number, number]>, idx: number): boolean {
  if (rentang.length === 0) {
    return false;
  }
  let kiri = 0;
  let kanan = rentang.length - 1;
  while (kiri <= kanan) {
    const tengah = (kiri + kanan) >> 1;
    const [awal, akhir] = rentang[tengah];
    if (idx < awal) {
      kanan = tengah - 1;
    } else if (idx >= akhir) {
      kiri = tengah + 1;
    } else {
      return true;
    }
  }
  return false;
}

function tambahTeks(hasil: TokenInlineMarkdown[], nilai: string): void {
  if (!nilai) {
    return;
  }
  const terakhir = hasil[hasil.length - 1];
  if (terakhir && terakhir.jenis === 'teks') {
    terakhir.nilai += nilai;
  } else {
    hasil.push({ jenis: 'teks', nilai });
  }
}

function validasiUrlAman(rawUrl: string): string | undefined {
  const bersih = rawUrl.trim();
  if (!bersih) {
    return undefined;
  }
  const kandidatUrl = bersih.split(/\s+/)[0] ?? '';
  if (!kandidatUrl) {
    return undefined;
  }
  try {
    const parsed = new URL(kandidatUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

// Cari penutup marker (*, **, ***, _, __, ___, ~~) secara linear dengan menjaga rentang path Windows
function cariPenutupPenanda(
  teks: string,
  dariIndeks: number,
  penanda: string,
  wajibBatasKata: boolean,
  rentangPath: Array<[number, number]>,
): number {
  const panjang = penanda.length;
  const karakterPenanda = penanda[0];
  let i = dariIndeks;

  while (i <= teks.length - panjang) {
    if (
      teks[i] === '\\' &&
      i + 1 < teks.length &&
      KARAKTER_ESCAPE_MARKDOWN.has(teks[i + 1]) &&
      !apakahIndeksDalamRentang(rentangPath, i)
    ) {
      i += 2;
      continue;
    }

    if (teks[i] === '`') {
      let tick = 1;
      while (teks[i + tick] === '`') {
        tick += 1;
      }
      const penandaTick = '`'.repeat(tick);
      let cari = i + tick;
      let ketemuKode = -1;
      while (cari <= teks.length - tick) {
        const pos = teks.indexOf(penandaTick, cari);
        if (pos === -1) {
          break;
        }
        if (teks[pos - 1] !== '`' && teks[pos + tick] !== '`') {
          ketemuKode = pos;
          break;
        }
        cari = pos + 1;
      }
      i = ketemuKode !== -1 ? ketemuKode + tick : i + tick;
      continue;
    }

    if (teks[i] === karakterPenanda) {
      let runLen = 1;
      while (teks[i + runLen] === karakterPenanda) {
        runLen += 1;
      }

      if ((karakterPenanda === '_' || karakterPenanda === '*') && apakahIndeksDalamRentang(rentangPath, i)) {
        i += runLen;
        continue;
      }

      const sebelum = teks[i - 1];
      const sesudahRun = teks[i + runLen];
      const bukanKosongDiAkhir = i > dariIndeks && !apakahSpasi(sebelum);
      const batasKataOk = !wajibBatasKata || !apakahAlfanumAscii(sesudahRun);

      if (bukanKosongDiAkhir && batasKataOk) {
        if (penanda === '~~') {
          if (runLen === 2) {
            return i;
          }
        } else if (panjang === 3) {
          if (runLen === 3) {
            return i;
          }
        } else if (panjang === 2) {
          if (runLen === 2) {
            return i;
          }
          if (runLen === 3) {
            return i + 1;
          }
        } else if (panjang === 1) {
          if (runLen === 1) {
            return i;
          }
          if (runLen === 3) {
            return i + 2;
          }
        }
      }

      i += runLen;
      continue;
    }

    i += 1;
  }

  return -1;
}

function cariPenutupTautan(
  teks: string,
  dariIndeks: number,
  rentangPath: Array<[number, number]>,
): number {
  let i = dariIndeks;
  while (i < teks.length) {
    if (
      teks[i] === '\\' &&
      i + 1 < teks.length &&
      KARAKTER_ESCAPE_MARKDOWN.has(teks[i + 1]) &&
      !apakahIndeksDalamRentang(rentangPath, i)
    ) {
      i += 2;
      continue;
    }
    if (teks[i] === ']') {
      return i;
    }
    if (teks[i] === '\n') {
      return -1;
    }
    i += 1;
  }
  return -1;
}

function cariPenutupKurungUrl(teks: string, dariIndeks: number, maksScan: number): number {
  const batas = Math.min(teks.length, dariIndeks + maksScan);
  let i = dariIndeks;
  let dalamKurung = 0;
  while (i < batas) {
    const ch = teks[i];
    if (ch === '\n') {
      return -1;
    }
    if (ch === '(') {
      dalamKurung += 1;
      if (dalamKurung > 8) {
        return -1;
      }
    } else if (ch === ')') {
      if (dalamKurung === 0) {
        return i;
      }
      dalamKurung -= 1;
    }
    i += 1;
  }
  return -1;
}

export function uraiInlineMarkdown(teks: string, kedalaman = 0): TokenInlineMarkdown[] {
  if (!teks) {
    return [];
  }
  if (kedalaman >= MAKS_KEDALAMAN_REKURSI) {
    return [{ jenis: 'teks', nilai: teks }];
  }

  const hasil: TokenInlineMarkdown[] = [];
  const rentangPath = hitungRentangPathWindows(teks);
  const penandaGagal = new Set<string>();
  let backtickGagal = false;
  let tautanGagal = false;
  let batasTutupTautanGagal = -1;
  let kurungUrlGagal = false;
  let sisaAnggaranKurungUrl = 4096;
  let i = 0;

  while (i < teks.length) {
    const ch = teks[i];

    // Pertahankan backslash pada path Windows kecuali diikuti tanda baca Markdown di luar path
    if (
      ch === '\\' &&
      i + 1 < teks.length &&
      KARAKTER_ESCAPE_MARKDOWN.has(teks[i + 1]) &&
      !apakahIndeksDalamRentang(rentangPath, i)
    ) {
      tambahTeks(hasil, teks[i + 1]);
      i += 2;
      continue;
    }

    if (ch === '`') {
      let tick = 1;
      while (teks[i + tick] === '`') {
        tick += 1;
      }
      const penandaTick = '`'.repeat(tick);

      if (backtickGagal && tick === 1) {
        tambahTeks(hasil, penandaTick);
        i += tick;
        continue;
      }

      let cari = i + tick;
      let idxTutup = -1;

      while (cari <= teks.length - tick) {
        const pos = teks.indexOf(penandaTick, cari);
        if (pos === -1) {
          break;
        }
        if (teks[pos - 1] !== '`' && teks[pos + tick] !== '`') {
          idxTutup = pos;
          break;
        }
        cari = pos + 1;
      }

      if (idxTutup !== -1) {
        let isiKode = teks.slice(i + tick, idxTutup);
        if (
          isiKode.length >= 2 &&
          isiKode.startsWith(' ') &&
          isiKode.endsWith(' ') &&
          isiKode.trim().length > 0
        ) {
          isiKode = isiKode.slice(1, -1);
        }
        hasil.push({ jenis: 'kode', nilai: isiKode });
        i = idxTutup + tick;
        continue;
      }

      if (tick === 1) {
        backtickGagal = true;
      }
      tambahTeks(hasil, penandaTick);
      i += tick;
      continue;
    }

    if (
      ch === '[' &&
      !tautanGagal &&
      !kurungUrlGagal &&
      sisaAnggaranKurungUrl > 0 &&
      i >= batasTutupTautanGagal
    ) {
      const idxTutupLabel = cariPenutupTautan(teks, i + 1, rentangPath);
      if (idxTutupLabel === -1) {
        tautanGagal = true;
      } else if (teks[idxTutupLabel + 1] !== '(') {
        batasTutupTautanGagal = idxTutupLabel;
      } else {
        const label = teks.slice(i + 1, idxTutupLabel).trim();
        if (label.length > 0) {
          const langkahMaks = Math.min(512, sisaAnggaranKurungUrl);
          const idxTutupUrl = cariPenutupKurungUrl(teks, idxTutupLabel + 2, langkahMaks);
          if (idxTutupUrl === -1) {
            batasTutupTautanGagal = idxTutupLabel;
            sisaAnggaranKurungUrl -= Math.min(langkahMaks, teks.length - (idxTutupLabel + 2));
            if (teks.indexOf(')', idxTutupLabel + 2) === -1) {
              kurungUrlGagal = true;
            }
          } else {
            sisaAnggaranKurungUrl -= idxTutupUrl - (idxTutupLabel + 2) + 1;
            const urlMentah = teks.slice(idxTutupLabel + 2, idxTutupUrl);
            const urlAman = validasiUrlAman(urlMentah);
            hasil.push({
              jenis: 'tautan',
              label,
              ...(urlAman ? { urlAman } : {}),
            });
            i = idxTutupUrl + 1;
            continue;
          }
        }
      }
    }

    if (teks.startsWith('~~', i) && teks[i + 2] !== '~') {
      if (!apakahSpasi(teks[i + 2]) && !penandaGagal.has('~~')) {
        const idxTutup = cariPenutupPenanda(teks, i + 2, '~~', false, rentangPath);
        if (idxTutup !== -1) {
          hasil.push({
            jenis: 'coret',
            anak: uraiInlineMarkdown(teks.slice(i + 2, idxTutup), kedalaman + 1),
          });
          i = idxTutup + 2;
          continue;
        }
        penandaGagal.add('~~');
      }
      tambahTeks(hasil, '~~');
      i += 2;
      continue;
    }

    if (teks.startsWith('***', i) && teks[i + 3] !== '*') {
      if (
        !apakahIndeksDalamRentang(rentangPath, i) &&
        !apakahSpasi(teks[i + 3]) &&
        !penandaGagal.has('***')
      ) {
        const idxTutup = cariPenutupPenanda(teks, i + 3, '***', false, rentangPath);
        if (idxTutup !== -1) {
          hasil.push({
            jenis: 'tebal-miring',
            anak: uraiInlineMarkdown(teks.slice(i + 3, idxTutup), kedalaman + 1),
          });
          i = idxTutup + 3;
          continue;
        }
        penandaGagal.add('***');
      }

      // Coba pemecahan simetris **...** maupun *...* agar pola ***miring* dan tebal** tetap utuh
      if (!apakahIndeksDalamRentang(rentangPath, i)) {
        const idxDua =
          !apakahSpasi(teks[i + 2]) && !penandaGagal.has('**')
            ? cariPenutupPenanda(teks, i + 2, '**', false, rentangPath)
            : -1;
        if (!apakahSpasi(teks[i + 2]) && idxDua === -1) {
          penandaGagal.add('**');
        }
        const idxSatu =
          !apakahSpasi(teks[i + 1]) && !penandaGagal.has('*')
            ? cariPenutupPenanda(teks, i + 1, '*', false, rentangPath)
            : -1;
        if (!apakahSpasi(teks[i + 1]) && idxSatu === -1) {
          penandaGagal.add('*');
        }

        if (idxDua > idxSatu && idxDua !== -1) {
          hasil.push({
            jenis: 'tebal',
            anak: uraiInlineMarkdown(teks.slice(i + 2, idxDua), kedalaman + 1),
          });
          i = idxDua + 2;
          continue;
        }
        if (idxSatu !== -1) {
          hasil.push({
            jenis: 'miring',
            anak: uraiInlineMarkdown(teks.slice(i + 1, idxSatu), kedalaman + 1),
          });
          i = idxSatu + 1;
          continue;
        }
      }

      tambahTeks(hasil, '***');
      i += 3;
      continue;
    }

    if (teks.startsWith('**', i) && teks[i + 2] !== '*') {
      if (
        !apakahIndeksDalamRentang(rentangPath, i) &&
        !apakahSpasi(teks[i + 2]) &&
        !penandaGagal.has('**')
      ) {
        const idxTutup = cariPenutupPenanda(teks, i + 2, '**', false, rentangPath);
        if (idxTutup !== -1) {
          hasil.push({
            jenis: 'tebal',
            anak: uraiInlineMarkdown(teks.slice(i + 2, idxTutup), kedalaman + 1),
          });
          i = idxTutup + 2;
          continue;
        }
        penandaGagal.add('**');
      }
      tambahTeks(hasil, '**');
      i += 2;
      continue;
    }

    if (ch === '*' && teks[i + 1] !== '*') {
      if (
        !apakahIndeksDalamRentang(rentangPath, i) &&
        !apakahSpasi(teks[i + 1]) &&
        !penandaGagal.has('*')
      ) {
        const idxTutup = cariPenutupPenanda(teks, i + 1, '*', false, rentangPath);
        if (idxTutup !== -1) {
          hasil.push({
            jenis: 'miring',
            anak: uraiInlineMarkdown(teks.slice(i + 1, idxTutup), kedalaman + 1),
          });
          i = idxTutup + 1;
          continue;
        }
        penandaGagal.add('*');
      }
    }

    if (teks.startsWith('___', i) && teks[i + 3] !== '_') {
      if (
        !apakahAlfanumAscii(teks[i - 1]) &&
        !apakahIndeksDalamRentang(rentangPath, i) &&
        !apakahSpasi(teks[i + 3]) &&
        !penandaGagal.has('___')
      ) {
        const idxTutup = cariPenutupPenanda(teks, i + 3, '___', true, rentangPath);
        if (idxTutup !== -1) {
          hasil.push({
            jenis: 'tebal-miring',
            anak: uraiInlineMarkdown(teks.slice(i + 3, idxTutup), kedalaman + 1),
          });
          i = idxTutup + 3;
          continue;
        }
        penandaGagal.add('___');
      }

      if (!apakahAlfanumAscii(teks[i - 1]) && !apakahIndeksDalamRentang(rentangPath, i)) {
        const idxDua =
          !apakahSpasi(teks[i + 2]) && !penandaGagal.has('__')
            ? cariPenutupPenanda(teks, i + 2, '__', true, rentangPath)
            : -1;
        if (!apakahSpasi(teks[i + 2]) && idxDua === -1) {
          penandaGagal.add('__');
        }
        const idxSatu =
          !apakahSpasi(teks[i + 1]) && !penandaGagal.has('_')
            ? cariPenutupPenanda(teks, i + 1, '_', true, rentangPath)
            : -1;
        if (!apakahSpasi(teks[i + 1]) && idxSatu === -1) {
          penandaGagal.add('_');
        }

        if (idxDua > idxSatu && idxDua !== -1) {
          hasil.push({
            jenis: 'tebal',
            anak: uraiInlineMarkdown(teks.slice(i + 2, idxDua), kedalaman + 1),
          });
          i = idxDua + 2;
          continue;
        }
        if (idxSatu !== -1) {
          hasil.push({
            jenis: 'miring',
            anak: uraiInlineMarkdown(teks.slice(i + 1, idxSatu), kedalaman + 1),
          });
          i = idxSatu + 1;
          continue;
        }
      }

      tambahTeks(hasil, '___');
      i += 3;
      continue;
    }

    if (teks.startsWith('__', i) && teks[i + 2] !== '_') {
      if (
        !apakahAlfanumAscii(teks[i - 1]) &&
        !apakahIndeksDalamRentang(rentangPath, i) &&
        !apakahSpasi(teks[i + 2]) &&
        !penandaGagal.has('__')
      ) {
        const idxTutup = cariPenutupPenanda(teks, i + 2, '__', true, rentangPath);
        if (idxTutup !== -1) {
          hasil.push({
            jenis: 'tebal',
            anak: uraiInlineMarkdown(teks.slice(i + 2, idxTutup), kedalaman + 1),
          });
          i = idxTutup + 2;
          continue;
        }
        penandaGagal.add('__');
      }
      tambahTeks(hasil, '__');
      i += 2;
      continue;
    }

    if (ch === '_' && teks[i + 1] !== '_') {
      if (
        !apakahAlfanumAscii(teks[i - 1]) &&
        !apakahIndeksDalamRentang(rentangPath, i) &&
        !apakahSpasi(teks[i + 1]) &&
        !penandaGagal.has('_')
      ) {
        const idxTutup = cariPenutupPenanda(teks, i + 1, '_', true, rentangPath);
        if (idxTutup !== -1) {
          hasil.push({
            jenis: 'miring',
            anak: uraiInlineMarkdown(teks.slice(i + 1, idxTutup), kedalaman + 1),
          });
          i = idxTutup + 1;
          continue;
        }
        penandaGagal.add('_');
      }
    }

    tambahTeks(hasil, ch);
    i += 1;
  }

  return hasil;
}

function pecahSelTabel(baris: string): string[] {
  let isi = baris.trim();
  if (isi.startsWith('|')) {
    isi = isi.slice(1);
  }
  if (isi.endsWith('|')) {
    if (!isi.endsWith('\\|')) {
      isi = isi.slice(0, -1);
    } else {
      const rentangAkhir = hitungRentangPathWindows(isi);
      if (apakahIndeksDalamRentang(rentangAkhir, isi.length - 2)) {
        isi = isi.slice(0, -1);
      }
    }
  }

  const rentangPath = hitungRentangPathWindows(isi);
  const sel: string[] = [];
  let saatIni = '';
  for (let i = 0; i < isi.length; i += 1) {
    // Backslash di akhir path Windows tidak boleh diperlakukan sebagai escape pipe tabel
    if (isi[i] === '\\' && isi[i + 1] === '|' && !apakahIndeksDalamRentang(rentangPath, i)) {
      saatIni += '\\|';
      i += 1;
      continue;
    }
    if (isi[i] === '|') {
      sel.push(saatIni.trim());
      saatIni = '';
      continue;
    }
    saatIni += isi[i];
  }
  sel.push(saatIni.trim());
  return sel;
}

function uraiPerataanKolom(selPemisah: string[]): PerataanKolomTabel[] {
  return selPemisah.map((item) => {
    const bersih = item.trim();
    const kiri = bersih.startsWith(':');
    const kanan = bersih.endsWith(':');
    if (kiri && kanan) {
      return 'center';
    }
    if (kanan) {
      return 'right';
    }
    return 'left';
  });
}

function apakahMulaiTabel(barisList: string[], idx: number): boolean {
  if (idx + 1 >= barisList.length) {
    return false;
  }
  const header = barisList[idx];
  const pemisah = barisList[idx + 1];
  if (!header.includes('|') || !pemisah.includes('|')) {
    return false;
  }
  const selPemisah = pecahSelTabel(pemisah);
  return selPemisah.length > 0 && selPemisah.every((sel) => /^:?-{1,}:?$/.test(sel));
}

function apakahMulaiKodeFence(
  baris: string,
): { karakter: string; panjang: number; bahasa?: string } | null {
  const cocok = POLA_KODE_FENCE.exec(baris);
  if (!cocok) {
    return null;
  }
  const fence = cocok[1];
  const info = cocok[2].trim();
  if (fence.startsWith('`') && info.includes('`')) {
    return null;
  }
  const bahasa = info ? info.split(/\s+/)[0] : undefined;
  return {
    karakter: fence[0],
    panjang: fence.length,
    ...(bahasa ? { bahasa } : {}),
  };
}

function buangPagarAkhirHeading(teks: string): string {
  let akhir = teks.length;
  while (akhir > 0 && (teks[akhir - 1] === ' ' || teks[akhir - 1] === '\t')) {
    akhir -= 1;
  }
  let posPagar = akhir;
  while (posPagar > 0 && teks[posPagar - 1] === '#') {
    posPagar -= 1;
  }
  if (
    posPagar < akhir &&
    posPagar > 0 &&
    (teks[posPagar - 1] === ' ' || teks[posPagar - 1] === '\t')
  ) {
    while (posPagar > 0 && (teks[posPagar - 1] === ' ' || teks[posPagar - 1] === '\t')) {
      posPagar -= 1;
    }
    return teks.slice(0, posPagar).trim();
  }
  return teks.slice(0, akhir).trim();
}

function cariBarisNonKosongBerikutnya(barisList: string[], setelahIdx: number): number {
  for (let pos = setelahIdx + 1; pos < barisList.length; pos += 1) {
    if (barisList[pos].trim().length > 0) {
      return pos;
    }
  }
  return -1;
}

function apakahMulaiBlokKhusus(barisList: string[], idx: number): boolean {
  const baris = barisList[idx];
  if (!baris || !baris.trim()) {
    return true;
  }
  if (apakahMulaiKodeFence(baris)) {
    return true;
  }
  if (POLA_GARIS_HORIZONTAL.test(baris)) {
    return true;
  }
  if (POLA_HEADING_ATX.test(baris)) {
    return true;
  }
  if (POLA_KUTIPAN.test(baris)) {
    return true;
  }
  if (apakahMulaiTabel(barisList, idx)) {
    return true;
  }
  if (POLA_ITEM_DAFTAR.test(baris)) {
    return true;
  }
  return false;
}

function uraiBlokDaftar(
  barisList: string[],
  idxMulai: number,
  kedalaman: number,
): { blok: BlokDaftarMarkdown; indeksBerikutnya: number } {
  const cocokPertama = POLA_ITEM_DAFTAR.exec(barisList[idxMulai])!;
  const indentBasis = cocokPertama[1].length;
  const berurut = Boolean(cocokPertama[3]);
  const mulaiDari = berurut ? Number(cocokPertama[3]) : undefined;
  const daftarItem: ItemDaftarMarkdown[] = [];
  let i = idxMulai;

  while (i < barisList.length) {
    const baris = barisList[i];
    if (!baris.trim()) {
      const idxNextNonKosong = cariBarisNonKosongBerikutnya(barisList, i);
      if (idxNextNonKosong === -1) {
        i = barisList.length;
        break;
      }
      const cocokNext = POLA_ITEM_DAFTAR.exec(barisList[idxNextNonKosong]);
      if (
        cocokNext &&
        cocokNext[1].length === indentBasis &&
        Boolean(cocokNext[3]) === berurut
      ) {
        i = idxNextNonKosong;
        continue;
      }
      break;
    }

    const cocok = POLA_ITEM_DAFTAR.exec(baris);
    if (!cocok || cocok[1].length !== indentBasis || Boolean(cocok[3]) !== berurut) {
      break;
    }

    const potonganTeks = [cocok[4].trim()];
    const anakList: AnakItemDaftarMarkdown[] = [];
    i += 1;

    while (i < barisList.length) {
      const barisLanjut = barisList[i];
      if (!barisLanjut.trim()) {
        const idxNext = cariBarisNonKosongBerikutnya(barisList, i);
        if (idxNext !== -1) {
          const indentNext = /^([ ]*)/.exec(barisList[idxNext])?.[1].length ?? 0;
          if (indentNext >= indentBasis + 2 && apakahMulaiKodeFence(barisList[idxNext].trimStart())) {
            i = idxNext;
            continue;
          }
        }
        break;
      }

      const indentSpasi = /^([ ]*)/.exec(barisLanjut)?.[1].length ?? 0;
      const fenceLanjut =
        indentSpasi >= indentBasis + 2
          ? apakahMulaiKodeFence(barisLanjut.trimStart())
          : null;
      if (fenceLanjut) {
        const polaTutup = new RegExp(
          `^[ ]*${fenceLanjut.karakter}{${fenceLanjut.panjang},}[ ]*$`,
        );
        const isiKode: string[] = [];
        i += 1;
        while (i < barisList.length && !polaTutup.test(barisList[i])) {
          const barisKode = barisList[i];
          const potongSpasi = Math.min(
            indentSpasi,
            /^([ ]*)/.exec(barisKode)?.[1].length ?? 0,
          );
          isiKode.push(barisKode.slice(potongSpasi));
          i += 1;
        }
        if (i < barisList.length && polaTutup.test(barisList[i])) {
          i += 1;
        }
        anakList.push({
          jenis: 'kode',
          ...(fenceLanjut.bahasa ? { bahasa: fenceLanjut.bahasa } : {}),
          isi: isiKode.join('\n'),
        });
        continue;
      }

      const cocokSub = POLA_ITEM_DAFTAR.exec(barisLanjut);
      if (cocokSub) {
        const indentSub = cocokSub[1].length;
        if (indentSub >= indentBasis + 2 && kedalaman < MAKS_KEDALAMAN_REKURSI) {
          const hasilSub = uraiBlokDaftar(barisList, i, kedalaman + 1);
          anakList.push(hasilSub.blok);
          i = hasilSub.indeksBerikutnya;
          continue;
        }
        break;
      }

      if (indentSpasi >= indentBasis + 2 && !apakahMulaiBlokKhusus(barisList, i)) {
        potonganTeks.push(barisLanjut.trim());
        i += 1;
        continue;
      }

      break;
    }

    daftarItem.push({
      isi: uraiInlineMarkdown(potonganTeks.join(' ')),
      ...(anakList.length > 0 ? { anak: anakList } : {}),
    });
  }

  return {
    blok: {
      jenis: 'daftar',
      berurut,
      ...(berurut && mulaiDari !== undefined && mulaiDari !== 1 ? { mulaiDari } : {}),
      item: daftarItem,
    },
    indeksBerikutnya: i,
  };
}

export function uraiMarkdown(teks: string, kedalaman = 0): BlokMarkdown[] {
  const normal = teks.replace(/\r\n?/g, '\n');
  if (!normal.trim()) {
    return [];
  }

  const barisList = normal.split('\n');
  const daftarBlok: BlokMarkdown[] = [];
  let i = 0;

  while (i < barisList.length) {
    const baris = barisList[i];
    if (!baris.trim()) {
      i += 1;
      continue;
    }

    const fence = apakahMulaiKodeFence(baris);
    if (fence) {
      const polaTutup = new RegExp(`^[ ]{0,3}${fence.karakter}{${fence.panjang},}[ ]*$`);
      const isiKode: string[] = [];
      i += 1;
      while (i < barisList.length && !polaTutup.test(barisList[i])) {
        isiKode.push(barisList[i]);
        i += 1;
      }
      if (i < barisList.length && polaTutup.test(barisList[i])) {
        i += 1;
      }
      daftarBlok.push({
        jenis: 'kode',
        ...(fence.bahasa ? { bahasa: fence.bahasa } : {}),
        isi: isiKode.join('\n'),
      });
      continue;
    }

    if (POLA_GARIS_HORIZONTAL.test(baris)) {
      daftarBlok.push({ jenis: 'garis' });
      i += 1;
      continue;
    }

    const cocokHeading = POLA_HEADING_ATX.exec(baris);
    if (cocokHeading) {
      const tingkat = cocokHeading[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const teksHeading = buangPagarAkhirHeading(cocokHeading[2] ?? '');
      daftarBlok.push({
        jenis: 'heading',
        tingkat,
        isi: uraiInlineMarkdown(teksHeading),
      });
      i += 1;
      continue;
    }

    if (POLA_KUTIPAN.test(baris)) {
      const barisKutipan: string[] = [];
      while (i < barisList.length) {
        const cocokKutip = POLA_KUTIPAN.exec(barisList[i]);
        if (!cocokKutip) {
          break;
        }
        barisKutipan.push(cocokKutip[1]);
        i += 1;
      }
      const isiDalam =
        kedalaman < MAKS_KEDALAMAN_REKURSI
          ? uraiMarkdown(barisKutipan.join('\n'), kedalaman + 1)
          : ([
              {
                jenis: 'paragraf',
                baris: barisKutipan.map((b) => uraiInlineMarkdown(b)),
              },
            ] satisfies BlokMarkdown[]);
      daftarBlok.push({
        jenis: 'kutipan',
        isi: isiDalam,
      });
      continue;
    }

    if (apakahMulaiTabel(barisList, i)) {
      const selHeaderRaw = pecahSelTabel(barisList[i]);
      const selPemisahRaw = pecahSelTabel(barisList[i + 1]);
      const perataan = uraiPerataanKolom(selPemisahRaw);
      const header = selHeaderRaw.map((sel) => uraiInlineMarkdown(sel));
      const barisTabel: TokenInlineMarkdown[][][] = [];
      i += 2;

      while (i < barisList.length) {
        const barisData = barisList[i];
        if (
          !barisData.trim() ||
          !barisData.includes('|') ||
          apakahMulaiKodeFence(barisData) ||
          POLA_GARIS_HORIZONTAL.test(barisData) ||
          POLA_HEADING_ATX.test(barisData) ||
          POLA_KUTIPAN.test(barisData) ||
          apakahMulaiTabel(barisList, i)
        ) {
          break;
        }
        const selDataRaw = pecahSelTabel(barisData);
        const selTerNormal = Array.from({ length: header.length }, (_, kolomIdx) =>
          uraiInlineMarkdown(selDataRaw[kolomIdx] ?? ''),
        );
        barisTabel.push(selTerNormal);
        i += 1;
      }

      daftarBlok.push({
        jenis: 'tabel',
        header,
        perataan,
        baris: barisTabel,
      });
      continue;
    }

    if (POLA_ITEM_DAFTAR.test(baris)) {
      const hasilDaftar = uraiBlokDaftar(barisList, i, kedalaman);
      daftarBlok.push(hasilDaftar.blok);
      i = hasilDaftar.indeksBerikutnya;
      continue;
    }

    const barisParagraf: TokenInlineMarkdown[][] = [];
    while (i < barisList.length) {
      const saatIni = barisList[i];
      if (!saatIni.trim()) {
        break;
      }
      if (barisParagraf.length > 0 && apakahMulaiBlokKhusus(barisList, i)) {
        break;
      }
      barisParagraf.push(uraiInlineMarkdown(saatIni));
      i += 1;
    }

    if (barisParagraf.length > 0) {
      daftarBlok.push({
        jenis: 'paragraf',
        baris: barisParagraf,
      });
    }
  }

  return daftarBlok;
}
