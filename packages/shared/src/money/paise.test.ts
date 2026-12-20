import { describe, expect, it } from 'vitest';
import { formatINR, formatNumberIN, isValidPaise, paiseToRupees, rupeesToPaise } from './paise';

describe('paise helpers', () => {
  it('converts typed rupees to paise without floating-point errors', () => {
    expect(rupeesToPaise(501)).toBe(50100);
    expect(rupeesToPaise('501.5')).toBe(50150);
    expect(rupeesToPaise('0.29')).toBe(29);
    expect(rupeesToPaise('1.10')).toBe(110);
  });

  it('rejects bad rupee input', () => {
    expect(() => rupeesToPaise('-1')).toThrow();
    expect(() => rupeesToPaise('1.234')).toThrow();
    expect(() => rupeesToPaise('abc')).toThrow();
  });

  it('validates paise', () => {
    expect(isValidPaise(100)).toBe(true);
    expect(isValidPaise(0)).toBe(true);
    expect(isValidPaise(1.5)).toBe(false);
    expect(isValidPaise(-1)).toBe(false);
    expect(isValidPaise('100')).toBe(false);
    expect(paiseToRupees(50150)).toBe(501.5);
  });

  it('formats with Indian grouping', () => {
    expect(formatINR(12500100)).toBe('₹1,25,001');
    expect(formatINR(50100)).toBe('₹501');
    expect(formatINR(50150)).toBe('₹501.50');
    expect(formatINR(50100, { withPaise: true })).toBe('₹501.00');
    expect(formatNumberIN(10000000)).toBe('1,00,00,000');
  });
});
