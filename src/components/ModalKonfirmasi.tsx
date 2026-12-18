import { useEffect } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

export interface ModalKonfirmasiProps {
  terbuka: boolean;
  judul: string;
  deskripsi: string;
  daftarItem?: string[];
  peringatan?: string;
  labelKonfirmasi: string;
  labelBatal?: string;
  bahaya?: boolean;
  sedangMemproses?: boolean;
  onKonfirmasi: () => void;
  onBatal: () => void;
}

export function ModalKonfirmasi({
  terbuka,
  judul,
  deskripsi,
  daftarItem,
  peringatan,
  labelKonfirmasi,
  labelBatal = 'Batal',
  bahaya = false,
  sedangMemproses = false,
  onKonfirmasi,
  onBatal,
}: ModalKonfirmasiProps) {
  useEffect(() => {
    if (!terbuka) {
      return;
    }

    const tanganiTombol = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !sedangMemproses) {
        onBatal();
      }
    };

    window.addEventListener('keydown', tanganiTombol);
    return () => {
      window.removeEventListener('keydown', tanganiTombol);
    };
  }, [terbuka, sedangMemproses, onBatal]);

  if (!terbuka) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-konfirmasi-judul"
      onClick={() => {
        if (!sedangMemproses) {
          onBatal();
        }
      }}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-garis bg-permukaan p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                bahaya
                  ? 'bg-aksen-merah/15 text-aksen-merah'
                  : 'bg-aksen-biru/15 text-aksen-biru'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h2 id="modal-konfirmasi-judul" className="text-lg font-semibold text-utama">
              {judul}
            </h2>
          </div>

          <button
            type="button"
            onClick={onBatal}
            disabled={sedangMemproses}
            aria-label="Tutup dialog"
            className="rounded-lg p-1.5 text-sekunder transition hover:bg-permukaan-2 hover:text-utama disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-sekunder">{deskripsi}</p>

        {daftarItem && daftarItem.length > 0 && (
          <div className="mt-4 max-h-44 overflow-y-auto rounded-xl border border-garis bg-latar/60 p-3">
            <ul className="space-y-1.5 text-xs text-utama">
              {daftarItem.map((item, indeks) => (
                <li key={`${indeks}-${item}`} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sekunder" />
                  <span className="break-all">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {peringatan && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-aksen-amber/30 bg-aksen-amber/10 p-3 text-xs text-aksen-amber">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="leading-relaxed">{peringatan}</span>
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onBatal}
            disabled={sedangMemproses}
            className="rounded-xl border border-garis bg-permukaan-2 px-4 py-2 text-sm font-medium text-utama transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {labelBatal}
          </button>
          <button
            type="button"
            onClick={onKonfirmasi}
            disabled={sedangMemproses}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 ${
              bahaya ? 'bg-aksen-merah' : 'bg-aksen-biru'
            }`}
          >
            {sedangMemproses && <Loader2 className="h-4 w-4 animate-spin" />}
            {labelKonfirmasi}
          </button>
        </div>
      </div>
    </div>
  );
}
