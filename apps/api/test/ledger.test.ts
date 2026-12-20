import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { istDayKey } from '@vargani/shared';
import { CampaignStatsModel, DonationModel, UserModel, type CampaignDoc, type MandalDoc } from '../src/models';
import {
  confirmCashHandover,
  confirmDonation,
  createPendingDonation,
  recordCashDonation,
  voidDonation,
} from '../src/modules/donations/ledger.service';
import { systemContext, type TenantContext } from '../src/repositories/tenant-context';
import { createCampaign, createMandal, createUser, nextMobile, setupTestApp, type TestContext } from './helpers';

let ctx: TestContext;
let mandal: MandalDoc;
let campaign: CampaignDoc;
let tenant: TenantContext;
let collector: { userId: Types.ObjectId; name: string };
let paymentCounter = 0;

const payment = (method: 'UPI' | 'CARD' = 'UPI') => ({
  provider: 'fake',
  paymentId: `pay_${(paymentCounter += 1)}`,
  method,
  vpa: 'donor@okdemo',
  rrn: '412345678901',
});

async function pending(amountPaise = 50100, extra: Partial<Parameters<typeof createPendingDonation>[1]> = {}) {
  return createPendingDonation(tenant, {
    campaignId: campaign._id,
    source: 'DONATION_PAGE',
    amountPaise,
    donor: { name: 'सुरेश पवार', mobile: nextMobile(), lang: 'mr', areaId: String(mandal.settings.areas[0]!._id) },
    gateway: { provider: 'fake', orderId: `order_${paymentCounter}` },
    ...extra,
  });
}

const stats = () => CampaignStatsModel.findOne({ mandalId: mandal._id, campaignId: campaign._id }).lean().exec();

beforeAll(async () => {
  ctx = await setupTestApp();
  mandal = await createMandal({ code: 'NMM' });
  campaign = await createCampaign(mandal, 'NMM-2027');
  tenant = systemContext(mandal._id, 'test');
  const user = await createUser('महेश पवार');
  collector = { userId: user._id, name: user.name };
});
afterAll(async () => {
  await ctx.close();
});

describe('confirming an online payment', () => {
  it('issues the first receipt number and updates every running total in one go', async () => {
    const donation = await pending(50100);
    const { donation: confirmed, alreadyConfirmed } = await confirmDonation(tenant, donation._id, payment());
    expect(alreadyConfirmed).toBe(false);
    expect(confirmed.status).toBe('SUCCESS');
    expect(confirmed.receipt?.number).toBe('NMM-2027-000001');
    expect(confirmed.receipt?.publicId).toMatch(/^[0-9A-Za-z]{22}$/);
    expect(confirmed.snapshot?.mandalName?.en).toBe(mandal.name.en);
    expect(confirmed.gatewayPaymentKey).toBe('fake:pay_1');

    const s = (await stats())!;
    expect(s.totals).toMatchObject({ netPaise: 50100, count: 1, grossPaise: 50100 });
    expect(s.byMethod.UPI).toEqual({ paise: 50100, count: 1 });
    expect(s.byDay[istDayKey(confirmed.confirmedAt!)]).toEqual({ paise: 50100, count: 1 });
    expect(s.byArea[String(mandal.settings.areas[0]!._id)]).toEqual({ paise: 50100, count: 1 });

    // Side effects happen after commit: a receipt job and masked/unmasked live events.
    expect(ctx.queues.jobs.at(-1)).toMatchObject({ queue: 'notifications', name: 'donor-receipt' });
    const masked = ctx.realtime.events.find((e) => e.room === `mandal:${mandal.id}:masked`);
    const full = ctx.realtime.events.find((e) => e.room === `mandal:${mandal.id}:full`);
    expect((full!.payload as { donorMobile: string }).donorMobile).toMatch(/^\+91\d{10}$/);
    expect((masked!.payload as { donorMobile: string }).donorMobile).toMatch(/^\d{2}X{5}\d{3}$/);
    const after = await DonationModel.findOne({ _id: confirmed._id, mandalId: mandal._id });
    expect(after!.notify?.state).toBe('QUEUED');
  });

  it('is idempotent: the same payment twice gives one receipt', async () => {
    const donation = await pending(10100);
    const pay = payment();
    await confirmDonation(tenant, donation._id, pay);
    const again = await confirmDonation(tenant, donation._id, pay);
    expect(again.alreadyConfirmed).toBe(true);
    const count = await DonationModel.countDocuments({ mandalId: mandal._id, 'gateway.paymentId': pay.paymentId });
    expect(count).toBe(1);
  });

  it('confirms a late payment on an expired donation and flags it', async () => {
    const donation = await pending(25100);
    await DonationModel.updateOne({ _id: donation._id, mandalId: mandal._id }, { $set: { status: 'EXPIRED' } });
    const { donation: confirmed } = await confirmDonation(tenant, donation._id, payment());
    expect(confirmed.status).toBe('SUCCESS');
    expect(confirmed.flags).toContain('LATE_PAYMENT');
  });

  it('gives 100 parallel confirmations 100 different numbers with no gaps', async () => {
    const own = await createCampaign(mandal, 'NMM-2028', 2028);
    const donations = await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        createPendingDonation(tenant, {
          campaignId: own._id,
          source: 'DONATION_PAGE',
          amountPaise: 10000 + i * 100,
          donor: { name: `Donor ${i}`, mobile: nextMobile() },
          gateway: { provider: 'fake' },
        }),
      ),
    );
    await Promise.all(donations.map((d, i) => confirmDonation(tenant, d._id, { ...payment(), paymentId: `parallel_${i}` })));

    const confirmed = await DonationModel.find({ mandalId: mandal._id, campaignId: own._id }).lean();
    const seqs = confirmed.map((d) => d.receipt!.seq!).sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    const s = await CampaignStatsModel.findOne({ mandalId: mandal._id, campaignId: own._id }).lean();
    const expectedTotal = donations.reduce((sum, d) => sum + d.amountPaise, 0);
    expect(s!.totals).toMatchObject({ count: 100, netPaise: expectedTotal });
  }, 120_000);
});

describe('cash entries', () => {
  it('records cash with the collector and tracks cash pending', async () => {
    const before = (await stats())!;
    const cash = await recordCashDonation(tenant, {
      campaignId: campaign._id,
      method: 'CASH',
      amountPaise: 100100,
      donor: { name: 'लता पाटील', mobile: nextMobile() },
      collectedBy: collector,
    });
    expect(cash.status).toBe('SUCCESS');
    expect(cash.cash?.state).toBe('WITH_COLLECTOR');
    const after = (await stats())!;
    expect(after.cashPendingPaise - before.cashPendingPaise).toBe(100100);
    expect(after.byCollector[String(collector.userId)].cashPendingPaise).toBe(100100);
  });

  it('records an offline entry only once even if it is sent twice', async () => {
    const input = {
      campaignId: campaign._id,
      method: 'CASH' as const,
      amountPaise: 5100,
      donor: { name: 'Offline Donor' },
      collectedBy: collector,
      clientRef: 'device-1-entry-42',
    };
    const [a, b] = await Promise.all([recordCashDonation(tenant, input), recordCashDonation(tenant, input)]);
    expect(String(a._id)).toBe(String(b._id));
    expect(await DonationModel.countDocuments({ mandalId: mandal._id, clientRef: 'device-1-entry-42' })).toBe(1);
  });

  it('blocks ₹2 lakh or more in cash from one donor for one campaign (section 269ST)', async () => {
    const mobile = nextMobile();
    const base = { campaignId: campaign._id, method: 'CASH' as const, collectedBy: collector, donor: { name: 'Big Donor', mobile } };
    await recordCashDonation(tenant, { ...base, amountPaise: 1_50_000_00 });
    await expect(recordCashDonation(tenant, { ...base, amountPaise: 50_000_00 })).rejects.toMatchObject({
      code: 'CASH_LIMIT_EXCEEDED',
    });
  });
});

describe('voids and handovers', () => {
  it('voids a receipt, keeps its number, and issues a corrected replacement', async () => {
    const donation = await pending(70100);
    const { donation: original } = await confirmDonation(tenant, donation._id, payment());
    const before = (await stats())!;

    const owner = await UserModel.create({ mobile: nextMobile(), name: 'Owner' });
    const { voided, replacement } = await voidDonation(
      { ...tenant, actor: { type: 'MEMBER', id: owner._id, role: 'OWNER' } },
      original._id,
      { reason: 'Wrong donor name', by: { userId: owner._id, name: 'Owner' }, replacement: { donor: { name: 'Correct Name', mobile: nextMobile() } } },
    );

    expect(voided.status).toBe('VOIDED');
    expect(voided.receipt?.number).toBe(original.receipt?.number);
    expect(voided.gatewayPaymentKey).toBeUndefined();
    expect(replacement!.status).toBe('SUCCESS');
    expect(replacement!.receipt!.seq).toBeGreaterThan(original.receipt!.seq!);
    expect(replacement!.gatewayPaymentKey).toBe(original.gatewayPaymentKey);
    expect(replacement!.correctionOf?.toString()).toBe(original.id);

    const after = (await stats())!;
    expect(after.totals.netPaise).toBe(before.totals.netPaise); // same money, new receipt
    expect(after.totals.voidedCount - before.totals.voidedCount).toBe(1);
    await expect(voidDonation(tenant, original._id, { reason: 'again please', by: collector })).rejects.toMatchObject({
      code: 'DONATION_NOT_VOIDABLE',
    });
  });

  it('moves cash from "with collector" to handed over', async () => {
    const entries = await Promise.all(
      [10100, 20100].map((amountPaise) =>
        recordCashDonation(tenant, { campaignId: campaign._id, method: 'CASH', amountPaise, donor: { name: 'X' }, collectedBy: collector }),
      ),
    );
    const before = (await stats())!;
    const treasurer = await createUser('खजिनदार');
    const handover = await confirmCashHandover(tenant, {
      campaignId: campaign._id,
      collectorId: collector.userId,
      donationIds: entries.map((e) => e._id),
      receivedBy: { userId: treasurer._id, name: treasurer.name },
    });
    expect(handover.amountPaise).toBe(30200);
    const after = (await stats())!;
    expect(before.cashPendingPaise - after.cashPendingPaise).toBe(30200);

    // Handing over the same entries again fails.
    await expect(
      confirmCashHandover(tenant, {
        campaignId: campaign._id,
        collectorId: collector.userId,
        donationIds: entries.map((e) => e._id),
        receivedBy: { userId: treasurer._id, name: treasurer.name },
      }),
    ).rejects.toMatchObject({ code: 'HANDOVER_ENTRIES_CHANGED' });
  });
});
