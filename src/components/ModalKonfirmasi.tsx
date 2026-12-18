import { useEffect, useRef } from 'react';
import { AlertTriangle, ChevronRight, Loader2, X } from 'lucide-react';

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
  const kontainerDialogRef = useRef<HTMLDivElement | null>(null);
  const tombolBatalRef = useRef<HTMLButtonElement | null>(null);
  const tombolKonfirmasiRef = useRef<HTMLButtonElement | null>(null);
  const fokusSebelumnyaRef = useRef<HTMLElement | null>(null);
  const onBatalRef = useRef(onBatal);
  const sedangMemprosesRef = useRef(sedangMemproses);

  onBatalRef.current = onBatal;
  sedangMemprosesRef.current = sedangMemproses;

  useEffect(() => {
    if (!terbuka) {
      return;
    }

    fokusSebelumnyaRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const daftarFokusabel = (): HTMLElement[] => {
      if (!kontainerDialogRef.current) {
        return [];
      }
      return Array.from(
        kontainerDialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
    };

    const targetAwal = bahaya ? tombolBatalRef.current : tombolKonfirmasiRef.current;
    (targetAwal ?? daftarFokusabel()[0])?.focus();

    const tanganiTombol = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !sedangMemprosesRef.current) {
        onBatalRef.current();
        return;
      }
      if (event.key === 'Tab') {
        const elemen = daftarFokusabel();
        if (elemen.length === 0) {
          event.preventDefault();
          return;
        }
        const pertama = elemen[0];
        const terakhir = elemen[elemen.length - 1];
        if (event.shiftKey) {
          if (
            document.activeElement === pertama ||
            !kontainerDialogRef.current?.contains(document.activeElement)
          ) {
            event.preventDefault();
            terakhir.focus();
          }
        } else if (
          document.activeElement === terakhir ||
          !kontainerDialogRef.current?.contains(document.activeElement)
        ) {
          event.preventDefault();
          pertama.focus();
        }
      }
    };

    window.addEventListener('keydown', tanganiTombol);
    return () => {
      window.removeEventListener('keydown', tanganiTombol);
      fokusSebelumnyaRef.current?.focus();
    };
  }, [terbuka]);

  // Pulihkan fokus aman ke dalam dialog setelah transisi tombol dari disabled kembali aktif
  useEffect(() => {
    if (!terbuka || sedangMemproses) {
      return;
    }
    if (
      document.activeElement &&
      kontainerDialogRef.current?.contains(document.activeElement)
    ) {
      return;
    }
    const targetAman = bahaya ? tombolBatalRef.current : tombolKonfirmasiRef.current;
    targetAman?.focus();
  }, [terbuka, sedangMemproses, bahaya]);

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
        ref={kontainerDialogRef}
        className="w-full max-w-lg rounded-2xl border border-garis bg-permukaan p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                bahaya
                  ? 'bg-aksen-merah/15 text-aksen-merah'
                  : 'bg-aksen-biru/15 text-aksen-biru'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h2 id="modal-konfirmasi-judul" className="font-judul text-lg font-semibold text-utama">
              {judul}
            </h2>
          </div>

          <button
            type="button"
            onClick={onBatal}
            disabled={sedangMemproses}
            aria-label="Tutup dialog"
            className="cursor-pointer rounded-lg p-1.5 text-sekunder transition hover:bg-permukaan-2 hover:text-utama focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-sekunder">{deskripsi}</p>

        {daftarItem && daftarItem.length > 0 && (
          <div className="mt-4 max-h-44 overflow-y-auto rounded-xl border border-garis bg-latar/60 p-3">
            <ul className="space-y-1.5 text-xs text-utama">
              {daftarItem.map((item, indeks) => (
                <li key={`${indeks}-${item}`} className="flex items-start gap-2">
                  <ChevronRight
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-aksen-biru"
                    aria-hidden="true"
                  />
                  <span className="break-all">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {peringatan && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-aksen-amber/30 bg-aksen-amber/10 p-3 text-xs text-aksen-amber">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="leading-relaxed">{peringatan}</span>
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            ref={tombolBatalRef}
            type="button"
            onClick={onBatal}
            disabled={sedangMemproses}
            className="cursor-pointer rounded-xl border border-garis bg-permukaan-2 px-4 py-2 text-sm font-medium text-utama transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aksen-biru disabled:cursor-not-allowed disabled:opacity-50"
          >
            {labelBatal}
          </button>
          <button
            ref={tombolKonfirmasiRef}
            type="button"
            onClick={onKonfirmasi}
            disabled={sedangMemproses}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
              bahaya
                ? 'bg-aksen-merah focus-visible:ring-aksen-merah'
                : 'bg-aksen-biru focus-visible:ring-aksen-biru'
            }`}
          >
            {sedangMemproses && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {labelKonfirmasi}
          </button>
        </div>
      </div>
    </div>
  );
}
