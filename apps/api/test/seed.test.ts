// Runs the real seed script and checks that the ledger and the running totals agree.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CampaignModel, CampaignStatsModel, DonationModel, MandalModel, MembershipModel, StaffUserModel } from '../src/models';
import { tenantBypass } from '../src/db/tenant-plugin';
import { seedDemoData } from '../src/seed/demo-data';
import { setupTestApp, type TestContext } from './helpers';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await setupTestApp();
  await seedDemoData();
}, 180_000);
afterAll(async () => {
  await ctx.close();
});

describe('seed data', () => {
  it('creates 2 mandals, members in every role, staff and about 50 donations', async () => {
    const mandals = await MandalModel.find().lean();
    expect(mandals.map((m) => m.type).sort()).toEqual(['DEVI', 'GANPATI']);
    const roles = await MembershipModel.distinct('role').comment(tenantBypass('test'));
    expect(roles.sort()).toEqual(['COLLECTOR', 'OWNER', 'TREASURER', 'VIEWER']);
    expect(await StaffUserModel.countDocuments()).toBe(2);
    const donations = await DonationModel.countDocuments().comment(tenantBypass('test'));
    expect(donations).toBeGreaterThanOrEqual(50);
    expect(donations).toBeLessThanOrEqual(55);
  });

  it('keeps the running totals equal to the ledger, with gap-free receipt numbers', async () => {
    const campaigns = await CampaignModel.find().comment(tenantBypass('test')).lean();
    for (const campaign of campaigns) {
      const scope = { mandalId: campaign.mandalId, campaignId: campaign._id };
      const all = await DonationModel.find(scope).lean();
      const success = all.filter((d) => d.status === 'SUCCESS');
      const stats = (await CampaignStatsModel.findOne(scope).lean())!;

      expect(stats.totals.count).toBe(success.length);
      expect(stats.totals.netPaise).toBe(success.reduce((sum, d) => sum + d.amountPaise, 0));
      const withCollector = success.filter((d) => d.cash?.state === 'WITH_COLLECTOR');
      expect(stats.cashPendingPaise).toBe(withCollector.reduce((sum, d) => sum + d.amountPaise, 0));

      const seqs = all.map((d) => d.receipt?.seq).filter((s): s is number => typeof s === 'number').sort((a, b) => a - b);
      expect(seqs).toEqual(Array.from({ length: seqs.length }, (_, i) => i + 1));
      expect(all.every((d) => d.receipt?.number?.startsWith(`${campaign.receiptPrefix}-`))).toBe(true);
    }
  });

  it('includes a voided entry with its replacement, a handover, and a counter-QR payment', async () => {
    const voided = await DonationModel.findOne({ status: 'VOIDED' }).comment(tenantBypass('test')).lean();
    expect(voided?.void?.replacementId).toBeDefined();
    expect(await DonationModel.countDocuments({ 'cash.state': 'HANDED_OVER' }).comment(tenantBypass('test'))).toBeGreaterThan(0);
    expect(await DonationModel.countDocuments({ flags: 'DONOR_PENDING' }).comment(tenantBypass('test'))).toBe(2);
    // Demo data never sends messages.
    expect(await DonationModel.countDocuments({ 'notify.state': 'PENDING' }).comment(tenantBypass('test'))).toBe(0);
  });
});
