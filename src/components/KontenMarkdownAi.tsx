import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  uraiInlineMarkdown,
  uraiMarkdown,
  type BlokDaftarMarkdown,
  type BlokMarkdown,
  type PerataanKolomTabel,
  type TokenInlineMarkdown,
} from '@shared/markdownParser';

export interface KontenMarkdownAiProps {
  konten: string;
  adalahError?: boolean;
}

const KELAS_RATA_KOLOM: Record<PerataanKolomTabel, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

function renderInline(tokens: TokenInlineMarkdown[], awalanKunci: string): ReactNode[] {
  return tokens.map((token, idx) => {
    const kunci = `${awalanKunci}-${idx}`;
    switch (token.jenis) {
      case 'teks':
        return <Fragment key={kunci}>{token.nilai}</Fragment>;
      case 'kode':
        return (
          <code
            key={kunci}
            className="rounded border border-garis/70 bg-latar/90 px-1.5 py-0.5 font-mono text-[11px] break-all text-utama"
          >
            {token.nilai}
          </code>
        );
      case 'tebal':
        return (
          <strong key={kunci} className="font-semibold">
            {renderInline(token.anak, kunci)}
          </strong>
        );
      case 'miring':
        return (
          <em key={kunci} className="italic">
            {renderInline(token.anak, kunci)}
          </em>
        );
      case 'tebal-miring':
        return (
          <strong key={kunci} className="font-semibold italic">
            {renderInline(token.anak, kunci)}
          </strong>
        );
      case 'coret':
        return (
          <del key={kunci} className="line-through opacity-75">
            {renderInline(token.anak, kunci)}
          </del>
        );
      case 'tautan': {
        const labelNode = renderInline(uraiInlineMarkdown(token.label, 1), `${kunci}-lbl`);
        if (token.urlAman && token.urlAman !== token.label) {
          return (
            <Fragment key={kunci}>
              <span className="font-medium text-aksen-biru">{labelNode}</span>
              <span className="ml-1 font-mono text-[10px] break-all text-sekunder">
                ({token.urlAman})
              </span>
            </Fragment>
          );
        }
        return <Fragment key={kunci}>{labelNode}</Fragment>;
      }
    }
  });
}

function BlokKodeMarkdown({ bahasa, isi }: { bahasa?: string; isi: string }) {
  const [sudahSalin, setSudahSalin] = useState(false);
  const timerSalinRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerSalinRef.current !== null) {
        clearTimeout(timerSalinRef.current);
      }
    };
  }, []);

  const tanganiSalin = async () => {
    if (!navigator.clipboard?.writeText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(isi);
      setSudahSalin(true);
      if (timerSalinRef.current !== null) {
        clearTimeout(timerSalinRef.current);
      }
      timerSalinRef.current = setTimeout(() => {
        setSudahSalin(false);
      }, 1800);
    } catch {
      // Abaikan jika akses clipboard dibatasi sistem
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-garis bg-latar/85">
      <div className="flex items-center justify-between border-b border-garis bg-permukaan-2/60 px-3 py-1.5">
        <span className="font-mono text-[10px] font-semibold tracking-wide text-sekunder uppercase">
          {bahasa || 'Kode'}
        </span>
        <button
          type="button"
          onClick={() => void tanganiSalin()}
          aria-label="Salin blok kode"
          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-garis bg-permukaan px-2 py-0.5 text-[10px] font-medium text-sekunder transition hover:text-utama focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru"
        >
          {sudahSalin ? (
            <Check className="h-3 w-3 text-aksen-emerald" aria-hidden="true" />
          ) : (
            <Copy className="h-3 w-3" aria-hidden="true" />
          )}
          {sudahSalin ? 'Tersalin' : 'Salin'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-utama">
        <code>{isi}</code>
      </pre>
    </div>
  );
}

function DaftarMarkdownView({
  blok,
  kunciInduk,
}: {
  blok: BlokDaftarMarkdown;
  kunciInduk: string;
}) {
  const isiItem = blok.item.map((item, idx) => {
    const kunci = `${kunciInduk}-${idx}`;
    return (
      <li key={kunci} className="leading-relaxed">
        <span>{renderInline(item.isi, kunci)}</span>
        {item.anak?.map((anakItem, idxAnak) =>
          anakItem.jenis === 'kode' ? (
            <div key={`${kunci}-anak-${idxAnak}`} className="mt-1.5">
              <BlokKodeMarkdown bahasa={anakItem.bahasa} isi={anakItem.isi} />
            </div>
          ) : (
            <div key={`${kunci}-anak-${idxAnak}`} className="mt-1">
              <DaftarMarkdownView blok={anakItem} kunciInduk={`${kunci}-anak-${idxAnak}`} />
            </div>
          ),
        )}
      </li>
    );
  });

  if (blok.berurut) {
    return (
      <ol start={blok.mulaiDari} className="list-decimal space-y-1 pl-5 text-xs">
        {isiItem}
      </ol>
    );
  }

  return <ul className="list-disc space-y-1 pl-5 text-xs">{isiItem}</ul>;
}

function renderBlokMarkdown(
  blok: BlokMarkdown,
  kunci: string,
  adalahError?: boolean,
): ReactNode {
  switch (blok.jenis) {
    case 'heading': {
      const konten = renderInline(blok.isi, kunci);
      const warna = adalahError ? 'text-aksen-merah' : 'text-utama';
      if (blok.tingkat === 1) {
        return (
          <h1 key={kunci} className={`font-judul text-sm font-bold ${warna}`}>
            {konten}
          </h1>
        );
      }
      if (blok.tingkat === 2) {
        return (
          <h2 key={kunci} className={`font-judul text-sm font-bold ${warna}`}>
            {konten}
          </h2>
        );
      }
      if (blok.tingkat === 3) {
        return (
          <h3 key={kunci} className={`font-judul text-[13px] font-bold ${warna}`}>
            {konten}
          </h3>
        );
      }
      if (blok.tingkat === 4) {
        return (
          <h4 key={kunci} className={`font-judul text-xs font-semibold ${warna}`}>
            {konten}
          </h4>
        );
      }
      if (blok.tingkat === 5) {
        return (
          <h5 key={kunci} className={`font-judul text-xs font-semibold ${warna}`}>
            {konten}
          </h5>
        );
      }
      return (
        <h6 key={kunci} className={`font-judul text-xs font-semibold ${warna}`}>
          {konten}
        </h6>
      );
    }

    case 'paragraf':
      return (
        <p key={kunci} className="text-xs leading-relaxed break-words">
          {blok.baris.map((baris, idxBaris) => (
            <Fragment key={`${kunci}-b-${idxBaris}`}>
              {idxBaris > 0 && <br />}
              {renderInline(baris, `${kunci}-b-${idxBaris}`)}
            </Fragment>
          ))}
        </p>
      );

    case 'kode':
      return <BlokKodeMarkdown key={kunci} bahasa={blok.bahasa} isi={blok.isi} />;

    case 'garis':
      return <hr key={kunci} className="my-2 border-garis" />;

    case 'kutipan':
      return (
        <blockquote
          key={kunci}
          className="space-y-1.5 rounded-r-lg border-l-2 border-aksen-biru/60 bg-latar/50 py-1.5 pr-2 pl-3 text-xs text-sekunder"
        >
          {blok.isi.map((sub, idxSub) =>
            renderBlokMarkdown(sub, `${kunci}-q-${idxSub}`, adalahError),
          )}
        </blockquote>
      );

    case 'daftar':
      return <DaftarMarkdownView key={kunci} blok={blok} kunciInduk={kunci} />;

    case 'tabel':
      return (
        <div key={kunci} className="overflow-x-auto rounded-xl border border-garis">
          <table className="w-full border-collapse text-left text-[11px]">
            <thead className="bg-latar/80">
              <tr>
                {blok.header.map((sel, idxKolom) => {
                  const rata = KELAS_RATA_KOLOM[blok.perataan[idxKolom] ?? 'left'];
                  return (
                    <th
                      key={`${kunci}-th-${idxKolom}`}
                      className={`font-judul border-b border-garis px-3 py-2 font-semibold text-utama ${rata}`}
                    >
                      {renderInline(sel, `${kunci}-th-${idxKolom}`)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-garis">
              {blok.baris.map((barisSel, idxBaris) => (
                <tr key={`${kunci}-tr-${idxBaris}`} className="bg-permukaan/40">
                  {barisSel.map((sel, idxKolom) => {
                    const rata = KELAS_RATA_KOLOM[blok.perataan[idxKolom] ?? 'left'];
                    return (
                      <td
                        key={`${kunci}-td-${idxBaris}-${idxKolom}`}
                        className={`px-3 py-1.5 text-utama ${rata}`}
                      >
                        {renderInline(sel, `${kunci}-td-${idxBaris}-${idxKolom}`)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export function KontenMarkdownAi({ konten, adalahError }: KontenMarkdownAiProps) {
  const daftarBlok = useMemo(() => uraiMarkdown(konten), [konten]);

  if (daftarBlok.length === 0) {
    return <p className="text-xs leading-relaxed whitespace-pre-wrap">{konten}</p>;
  }

  return (
    <div className="space-y-2.5">
      {daftarBlok.map((blok, idx) => renderBlokMarkdown(blok, `md-${idx}`, adalahError))}
    </div>
  );
}
