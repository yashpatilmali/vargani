import { describe, expect, it } from 'vitest';
import { formatDateIN, formatDateTimeIN, formatTimeIN, istDayKey } from './index';

describe('IST date helpers', () => {
  // 29 Nov 2026, 14:15 UTC is 19:45 in India.
  const sample = new Date('2026-11-29T14:15:00Z');

  it('formats DD/MM/YYYY and 12-hour time in IST', () => {
    expect(formatDateIN(sample)).toBe('29/11/2026');
    expect(formatTimeIN(sample)).toBe('07:45 PM');
    expect(formatDateTimeIN(sample)).toBe('29/11/2026, 07:45 PM');
  });

  it('uses the IST calendar day for daily totals', () => {
    // 20:00 UTC on 29 Nov is already 30 Nov in India.
    expect(istDayKey(new Date('2026-11-29T20:00:00Z'))).toBe('2026-11-30');
    expect(istDayKey(sample)).toBe('2026-11-29');
  });
});
