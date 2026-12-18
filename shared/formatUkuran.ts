const SATUAN_KB = 1024;
const SATUAN_MB = SATUAN_KB * 1024;
const SATUAN_GB = SATUAN_MB * 1024;

export function formatByte(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < SATUAN_KB) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < SATUAN_MB) {
    return `${(bytes / SATUAN_KB).toFixed(1)} KB`;
  }
  if (bytes < SATUAN_GB) {
    return `${(bytes / SATUAN_MB).toFixed(1)} MB`;
  }
  return `${(bytes / SATUAN_GB).toFixed(2)} GB`;
}

export function hitungPersentase(terpakai: number, total: number): number {
  if (!Number.isFinite(terpakai) || !Number.isFinite(total) || total <= 0 || terpakai <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round((terpakai / total) * 100)));
}
