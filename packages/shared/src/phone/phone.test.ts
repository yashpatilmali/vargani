import { describe, expect, it } from 'vitest';
import { isIndianMobile, localMobile, maskMobile, normalizeIndianMobile } from './index';

describe('Indian mobile numbers', () => {
  it('normalizes common formats to E.164', () => {
    expect(normalizeIndianMobile('9876543210')).toBe('+919876543210');
    expect(normalizeIndianMobile('98765 43210')).toBe('+919876543210');
    expect(normalizeIndianMobile('+91-98765-43210')).toBe('+919876543210');
    expect(normalizeIndianMobile('919876543210')).toBe('+919876543210');
    expect(normalizeIndianMobile('09876543210')).toBe('+919876543210');
  });

  it('rejects numbers that are not Indian mobiles', () => {
    expect(normalizeIndianMobile('1234567890')).toBeNull();
    expect(normalizeIndianMobile('98765')).toBeNull();
    expect(normalizeIndianMobile('+1 415 555 0100')).toBeNull();
    expect(isIndianMobile('5876543210')).toBe(false);
  });

  it('masks numbers the way the spec shows', () => {
    expect(maskMobile('+919876543210')).toBe('98XXXXX210');
    expect(localMobile('+919876543210')).toBe('9876543210');
  });
});
