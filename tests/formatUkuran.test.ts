import { describe, expect, it } from 'vitest';
import { formatByte, hitungPersentase } from '../shared/formatUkuran';

describe('formatUkuran', () => {
  it('memformat byte menjadi B, KB, MB, dan GB secara akurat', () => {
    expect(formatByte(0)).toBe('0 B');
    expect(formatByte(-10)).toBe('0 B');
    expect(formatByte(Number.NaN)).toBe('0 B');
    expect(formatByte(512)).toBe('512 B');
    expect(formatByte(1536)).toBe('1.5 KB');
    expect(formatByte(50 * 1024 * 1024)).toBe('50.0 MB');
    expect(formatByte(1.5 * 1024 * 1024 * 1024)).toBe('1.50 GB');
  });

  it('menghitung persentase dengan aman dalam rentang 0-100', () => {
    expect(hitungPersentase(0, 0)).toBe(0);
    expect(hitungPersentase(50, 200)).toBe(25);
    expect(hitungPersentase(250, 200)).toBe(100);
  });
});
