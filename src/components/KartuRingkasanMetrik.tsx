import type { ReactNode } from 'react';

export type WarnaAksenMetrik = 'biru' | 'emerald' | 'amber' | 'merah';

export interface KartuRingkasanMetrikProps {
  judul: string;
  nilaiUtama: string;
  subjudul?: string;
  persentase?: number;
  warnaAksen?: WarnaAksenMetrik;
  ikon?: ReactNode;
}

const KELAS_BAR: Record<WarnaAksenMetrik, string> = {
  biru: 'bg-aksen-biru',
  emerald: 'bg-aksen-emerald',
  amber: 'bg-aksen-amber',
  merah: 'bg-aksen-merah',
};

const KELAS_IKON: Record<WarnaAksenMetrik, string> = {
  biru: 'bg-aksen-biru/15 text-aksen-biru',
  emerald: 'bg-aksen-emerald/15 text-aksen-emerald',
  amber: 'bg-aksen-amber/15 text-aksen-amber',
  merah: 'bg-aksen-merah/15 text-aksen-merah',
};

export function KartuRingkasanMetrik({
  judul,
  nilaiUtama,
  subjudul,
  persentase,
  warnaAksen = 'biru',
  ikon,
}: KartuRingkasanMetrikProps) {
  const persenValid =
    typeof persentase === 'number' && Number.isFinite(persentase)
      ? Math.min(100, Math.max(0, Math.round(persentase)))
      : undefined;

  return (
    <div className="rounded-2xl border border-garis bg-permukaan p-4 shadow-xs transition hover:border-aksen-biru/35">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-judul text-xs font-medium text-sekunder">{judul}</p>
          <p className="font-judul mt-1 truncate text-xl font-bold tabular-nums text-utama">
            {nilaiUtama}
          </p>
        </div>
        {ikon && (
          <div
            aria-hidden="true"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${KELAS_IKON[warnaAksen]}`}
          >
            {ikon}
          </div>
        )}
      </div>

      {subjudul && <p className="font-judul mt-2 truncate text-xs text-sekunder">{subjudul}</p>}

      {persenValid !== undefined && (
        <div className="mt-3">
          <div className="h-2 w-full overflow-hidden rounded-full bg-permukaan-2">
            <div
              className={`h-full rounded-full transition-all duration-300 ${KELAS_BAR[warnaAksen]}`}
              style={{ width: `${persenValid}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
