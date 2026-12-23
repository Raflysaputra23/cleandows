import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, Ban, ShieldCheck, ShieldX } from 'lucide-react';
import type { HasilScanVirus, JenisScanVirus } from '@shared/types';

export type NadaPesan = 'emerald' | 'amber' | 'merah';

export const KELAS_NADA: Record<NadaPesan, string> = {
  emerald: 'border-aksen-emerald/35 bg-aksen-emerald/10 text-aksen-emerald',
  amber: 'border-aksen-amber/35 bg-aksen-amber/10 text-aksen-amber',
  merah: 'border-aksen-merah/30 bg-aksen-merah/10 text-aksen-merah',
};

export const LABEL_JENIS_SCAN: Record<JenisScanVirus, string> = {
  cepat: 'Scan cepat',
  penuh: 'Scan penuh',
  folder: 'Scan folder',
};

const TAMPILAN_HASIL: Record<
  HasilScanVirus['status'],
  { judul: string; nada: NadaPesan; Ikon: typeof Ban }
> = {
  bersih: { judul: 'Tidak Ada Ancaman Terdeteksi', nada: 'emerald', Ikon: ShieldCheck },
  'ancaman-ditangani': { judul: 'Ancaman Ditemukan', nada: 'amber', Ikon: ShieldCheck },
  'ancaman-aktif': { judul: 'Ancaman Aktif Ditemukan', nada: 'merah', Ikon: ShieldX },
  'perlu-diperiksa': {
    judul: 'Ada Ancaman yang Perlu Diperiksa',
    nada: 'amber',
    Ikon: AlertTriangle,
  },
  dibatalkan: { judul: 'Scan Dibatalkan', nada: 'amber', Ikon: Ban },
  gagal: { judul: 'Hasil Scan Tidak Dapat Dipastikan', nada: 'merah', Ikon: AlertCircle },
};

export function formatDurasi(ms: number): string {
  const detik = Math.max(0, Math.floor(ms / 1000));
  const jam = Math.floor(detik / 3600);
  const menitDetik = [Math.floor((detik % 3600) / 60), detik % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
  return jam > 0 ? `${jam}:${menitDetik}` : menitDetik;
}

export function KartuHasilScanVirus({
  hasil,
  children,
}: {
  hasil: HasilScanVirus;
  children?: ReactNode;
}) {
  const { judul, nada, Ikon } = TAMPILAN_HASIL[hasil.status];
  return (
    <div
      role="status"
      className={`flex items-start gap-3 rounded-2xl border p-4 ${KELAS_NADA[nada]}`}
    >
      <Ikon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-semibold">{judul}</p>
        <p className="mt-0.5 text-xs leading-relaxed">{hasil.pesan}</p>
        <p className="mt-1 text-[11px] break-all text-sekunder">
          {LABEL_JENIS_SCAN[hasil.jenis]}
          {hasil.targetFolder ? ` ${hasil.targetFolder}` : ''}, durasi {formatDurasi(hasil.durasiMs)}
        </p>
        {children}
      </div>
    </div>
  );
}
