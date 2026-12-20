import { describe, expect, it } from 'vitest';
import { can } from './index';

describe('permission matrix', () => {
  it('lets only Owner and Treasurer see full numbers and export', () => {
    expect(can('OWNER', 'phone.full')).toBe(true);
    expect(can('TREASURER', 'export.download')).toBe(true);
    expect(can('COLLECTOR', 'phone.full')).toBe(false);
    expect(can('VIEWER', 'export.download')).toBe(false);
  });

  it('keeps refunds and cash handover with the Treasurer only', () => {
    expect(can('TREASURER', 'donation.refund')).toBe(true);
    expect(can('OWNER', 'donation.refund')).toBe(false);
    expect(can('TREASURER', 'cash.handover')).toBe(true);
    expect(can('OWNER', 'cash.handover')).toBe(false);
  });

  it('lets Owner and Treasurer void, and Collectors collect', () => {
    expect(can('OWNER', 'donation.void')).toBe(true);
    expect(can('COLLECTOR', 'donation.void')).toBe(false);
    expect(can('COLLECTOR', 'collect.create')).toBe(true);
    expect(can('VIEWER', 'collect.create')).toBe(false);
  });
});
