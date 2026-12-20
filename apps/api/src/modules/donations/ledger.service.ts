// The ledger: every change to a donation's money state goes through this file.
//
// Each operation runs in ONE MongoDB transaction that, together:
//   1. takes the next receipt number from the campaign's counter ($inc),
//   2. writes the donation,
//   3. updates the campaign's running totals in campaign_stats ($inc).
// So receipt numbers have no gaps, and the dashboard totals always match the ledger.
// Socket events and receipt messages are sent only after the commit (tx.afterCommit).
//
// Allowed state changes: PENDING/FAILED/EXPIRED -> SUCCESS, SUCCESS -> VOIDED.
// A confirmed donation's amount, donor details and receipt never change.
import { trusted, Types } from 'mongoose';
import {
  HANDOVER_METHODS,
  istDayKey,
  maskMobile,
  MAX_CASH_PER_DONOR_PER_CAMPAIGN_PAISE,
  type DonationSource,
  type DonationStatus,
  type Lang,
  type PaymentMethod,
} from '@vargani/shared';
import { runInTransaction } from '../../db/transaction';
import { getDeps } from '../../deps';
import { publicId } from '../../lib/crypto';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors';
import {
  CampaignModel,
  CampaignStatsModel,
  CashHandoverModel,
  CounterModel,
  DonationModel,
  DonorModel,
  MandalModel,
  type CampaignDoc,
  type CashHandoverDoc,
  type DonationDoc,
  type MandalDoc,
} from '../../models';
import type { TenantContext } from '../../repositories/tenant-context';
import { writeAudit } from '../audit/audit.service';

const CONFIRMABLE_STATUSES: DonationStatus[] = ['PENDING', 'FAILED', 'EXPIRED'];

export interface DonorInput {
  name: string;
  mobile?: string; // already normalized to +91...
  email?: string;
  areaId?: string;
  address?: string;
  lang?: Lang;
  showOnWall?: boolean;
  consentNoticeVersion?: string;
}

export interface CollectorRef {
  userId: Types.ObjectId;
  name: string;
}

export interface GatewayPayment {
  provider: string;
  paymentId: string;
  method: PaymentMethod;
  vpa?: string;
  rrn?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function loadMandalAndCampaign(ctx: TenantContext, campaignId: Types.ObjectId) {
  const mandal = await MandalModel.findById(ctx.mandalId).exec();
  if (!mandal) throw notFound();
  const campaign = await CampaignModel.findOne({ _id: campaignId, mandalId: ctx.mandalId }).exec();
  if (!campaign) throw notFound('CAMPAIGN_NOT_FOUND');
  return { mandal, campaign };
}

function resolveArea(mandal: MandalDoc, areaId?: string): { areaId?: Types.ObjectId; areaName: string } {
  if (!areaId) return { areaName: '' };
  const area = mandal.settings.areas.find((a) => String(a._id) === areaId);
  return area ? { areaId: area._id, areaName: area.name } : { areaName: '' };
}

/** The donor details stored on the donation itself. */
function donorSnapshot(mandal: MandalDoc, donor: DonorInput) {
  const area = resolveArea(mandal, donor.areaId);
  return {
    name: donor.name.trim(),
    nameSearch: donor.name.trim().toLowerCase(),
    mobile: donor.mobile,
    email: donor.email,
    areaId: area.areaId,
    areaName: area.areaName,
    address: donor.address ?? '',
    lang: donor.lang ?? mandal.settings.defaultLang,
  };
}

/** Mandal and campaign details frozen on the receipt at confirmation. */
function receiptSnapshot(mandal: MandalDoc, campaign: CampaignDoc, collectorName = '') {
  return {
    mandalName: { deva: mandal.name.deva, en: mandal.name.en },
    logoKey: mandal.logo?.key ?? '',
    campaignName: { deva: campaign.name.deva, en: campaign.name.en },
    receiptFooter: {
      mr: mandal.settings.receiptFooter?.mr ?? '',
      hi: mandal.settings.receiptFooter?.hi ?? '',
      en: mandal.settings.receiptFooter?.en ?? '',
    },
    collectorName,
  };
}

/** Adds or updates the donor in the mandal's directory. Donors without a mobile are not listed. */
async function upsertDonor(ctx: TenantContext, mandal: MandalDoc, donor: DonorInput, at: Date, source: string) {
  if (!donor.mobile) return undefined;
  const area = resolveArea(mandal, donor.areaId);
  const updated = await DonorModel.findOneAndUpdate(
    { mandalId: ctx.mandalId, mobile: donor.mobile },
    {
      $set: {
        name: donor.name.trim(),
        nameSearch: donor.name.trim().toLowerCase(),
        ...(area.areaId ? { areaId: area.areaId } : {}),
        ...(donor.address ? { address: donor.address } : {}),
        ...(donor.email ? { email: donor.email } : {}),
        preferredLang: donor.lang ?? mandal.settings.defaultLang,
        showOnWall: donor.showOnWall ?? false,
        lastDonationAt: at,
        ...(donor.consentNoticeVersion
          ? { consent: { noticeVersion: donor.consentNoticeVersion, givenAt: at, source } }
          : {}),
      },
      $setOnInsert: { firstDonationAt: at },
    },
    { upsert: true, returnDocument: 'after' },
  ).exec();
  return updated?._id;
}

/**
 * Makes sure the counter and stats documents exist before a transaction uses them.
 * Creating them inside parallel transactions could clash on their unique indexes.
 */
async function ensureCampaignDocs(ctx: TenantContext, campaignId: Types.ObjectId): Promise<void> {
  await CounterModel.updateOne(
    { mandalId: ctx.mandalId, campaignId, name: 'RECEIPT' },
    { $setOnInsert: { seq: 0 } },
    { upsert: true },
  ).exec();
  await CampaignStatsModel.updateOne(
    { mandalId: ctx.mandalId, campaignId },
    { $setOnInsert: { mandalId: ctx.mandalId, campaignId } },
    { upsert: true },
  ).exec();
}

/** Takes the next gap-free receipt number. Must run inside the transaction. */
async function nextReceipt(ctx: TenantContext, campaign: CampaignDoc) {
  const counter = await CounterModel.findOneAndUpdate(
    { mandalId: ctx.mandalId, campaignId: campaign._id, name: 'RECEIPT' },
    { $inc: { seq: 1 } },
    { returnDocument: 'after' },
  ).exec();
  if (!counter) throw new Error('Receipt counter missing; ensureCampaignDocs() was not called');
  return {
    seq: counter.seq,
    number: `${campaign.receiptPrefix}-${String(counter.seq).padStart(6, '0')}`,
    publicId: publicId(),
    issuedAt: new Date(),
  };
}

interface StatsSource {
  amountPaise: number;
  method?: string | null;
  source: string;
  collectedBy?: { userId?: Types.ObjectId | null } | null;
  donor?: { areaId?: Types.ObjectId | null } | null;
  confirmedAt?: Date | null;
}

/**
 * The $inc document for adding (sign = 1) or removing (sign = -1) one donation from the totals.
 * Map keys are enum values, ObjectId hex strings and "YYYY-MM-DD", which never contain dots.
 */
export function statsDelta(
  d: StatsSource,
  sign: 1 | -1,
  options: { gross: boolean; cashPending: boolean },
): Record<string, number> {
  const inc: Record<string, number> = {};
  const add = (path: string, value: number) => {
    inc[path] = (inc[path] ?? 0) + value;
  };
  const amount = d.amountPaise * sign;
  const collector = d.collectedBy?.userId ? String(d.collectedBy.userId) : null;
  const area = d.donor?.areaId ? String(d.donor.areaId) : 'none';
  const day = istDayKey(d.confirmedAt ?? new Date());

  add('totals.netPaise', amount);
  add('totals.count', sign);
  if (options.gross) add('totals.grossPaise', d.amountPaise);
  if (d.method) {
    add(`byMethod.${d.method}.paise`, amount);
    add(`byMethod.${d.method}.count`, sign);
  }
  add(`bySource.${d.source}.paise`, amount);
  add(`bySource.${d.source}.count`, sign);
  if (collector) {
    add(`byCollector.${collector}.paise`, amount);
    add(`byCollector.${collector}.count`, sign);
  }
  add(`byArea.${area}.paise`, amount);
  add(`byArea.${area}.count`, sign);
  add(`byDay.${day}.paise`, amount);
  add(`byDay.${day}.count`, sign);
  if (options.cashPending && collector && HANDOVER_METHODS.includes(d.method as PaymentMethod)) {
    add('cashPendingPaise', amount);
    add(`byCollector.${collector}.cashPendingPaise`, amount);
  }
  return inc;
}

async function applyStats(ctx: TenantContext, campaignId: Types.ObjectId, inc: Record<string, number>, at?: Date) {
  await CampaignStatsModel.updateOne(
    { mandalId: ctx.mandalId, campaignId },
    { $inc: { ...inc, version: 1 }, ...(at ? { $max: { lastDonationAt: at } } : {}) },
  ).exec();
}

async function lockReceiptPrefix(ctx: TenantContext, campaign: CampaignDoc) {
  if (campaign.receiptPrefixLocked) return;
  await CampaignModel.updateOne({ _id: campaign._id, mandalId: ctx.mandalId }, { $set: { receiptPrefixLocked: true } }).exec();
}

/** What the live feed shows. Collectors and Viewers get the masked version. */
export function feedItem(d: DonationDoc, fullPhone: boolean) {
  return {
    donationId: d.id,
    campaignId: String(d.campaignId),
    status: d.status,
    receiptNo: d.receipt?.number ?? null,
    amountPaise: d.amountPaise,
    method: d.method ?? null,
    source: d.source,
    donorName: d.donor?.name ?? '',
    donorMobile: d.donor?.mobile ? (fullPhone ? d.donor.mobile : maskMobile(d.donor.mobile)) : null,
    areaName: d.donor?.areaName ?? '',
    collectorName: d.collectedBy?.name ?? '',
    confirmedAt: d.confirmedAt?.toISOString() ?? null,
    flags: d.flags ?? [],
  };
}

/** After commit: tell connected members, and queue the donor's receipt message. */
async function afterConfirmed(ctx: TenantContext, donation: DonationDoc, event = 'donation:confirmed') {
  const { realtime, queues } = getDeps();
  const mandalId = String(ctx.mandalId);
  realtime.toMandal(mandalId, event, { full: feedItem(donation, true), masked: feedItem(donation, false) });
  if (donation.collectedBy?.userId) {
    realtime.toUser(String(donation.collectedBy.userId), event, feedItem(donation, false));
  }
  if (donation.notify?.state !== 'PENDING') return;
  await queues.add('notifications', 'donor-receipt', { mandalId, donationId: donation.id }, { jobId: `receipt-${donation.id}` });
  await DonationModel.updateOne(
    { _id: donation._id, mandalId: ctx.mandalId, 'notify.state': 'PENDING' },
    { $set: { 'notify.state': 'QUEUED' } },
  ).exec();
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

export interface PendingDonationInput {
  campaignId: Types.ObjectId;
  source: Exclude<DonationSource, 'CASH_ENTRY'>;
  amountPaise: number;
  donor: DonorInput;
  gateway: { provider: string; mode?: 'OWN_ACCOUNT' | 'SPLIT'; orderId?: string; qrCodeId?: string; paymentLinkId?: string };
  collectedBy?: CollectorRef;
  expiresAt?: Date;
  createdBy?: { type: 'DONOR' | 'MEMBER' | 'SYSTEM'; userId?: Types.ObjectId };
}

/** An online donation waiting for its payment (donation page, collector QR, payment link). */
export async function createPendingDonation(ctx: TenantContext, input: PendingDonationInput): Promise<DonationDoc> {
  const { mandal } = await loadMandalAndCampaign(ctx, input.campaignId);
  const at = new Date();
  const donorId = await upsertDonor(ctx, mandal, input.donor, at, input.source === 'DONATION_PAGE' ? 'DONATION_PAGE' : 'COLLECTOR');
  return DonationModel.create({
    mandalId: ctx.mandalId,
    campaignId: input.campaignId,
    donorId,
    source: input.source,
    amountPaise: input.amountPaise,
    status: 'PENDING',
    donor: donorSnapshot(mandal, input.donor),
    gateway: input.gateway,
    collectedBy: input.collectedBy,
    consent: input.donor.consentNoticeVersion ? { noticeVersion: input.donor.consentNoticeVersion, at } : undefined,
    showOnWall: input.donor.showOnWall ?? false,
    expiresAt: input.expiresAt ?? new Date(at.getTime() + 2 * 60 * 60 * 1000),
    createdBy: input.createdBy ?? { type: 'SYSTEM' },
  });
}

/**
 * Marks a pending donation as paid. Safe to call more than once for the same payment
 * (webhook retries, the browser callback and the webhook racing each other).
 */
export async function confirmDonation(
  ctx: TenantContext,
  donationId: Types.ObjectId,
  payment: GatewayPayment,
  options: { at?: Date } = {},
): Promise<{ donation: DonationDoc; alreadyConfirmed: boolean }> {
  const pending = await DonationModel.findOne({ _id: donationId, mandalId: ctx.mandalId }).exec();
  if (!pending) throw notFound();
  await ensureCampaignDocs(ctx, pending.campaignId);

  return runInTransaction(async (tx) => {
    // The same gateway payment already recorded (on this or a replacement entry)? Nothing to do.
    const existing = await DonationModel.findOne({
      mandalId: ctx.mandalId,
      'gateway.provider': payment.provider,
      'gateway.paymentId': payment.paymentId,
    }).exec();
    if (existing) return { donation: existing, alreadyConfirmed: true };

    const donation = await DonationModel.findOne({ _id: donationId, mandalId: ctx.mandalId }).exec();
    if (!donation) throw notFound();
    // A second, different payment for an already-paid donation is handled in Phase 3
    // (it becomes its own entry flagged POSSIBLE_DUPLICATE).
    if (!CONFIRMABLE_STATUSES.includes(donation.status)) throw conflict('DONATION_NOT_CONFIRMABLE');

    const { mandal, campaign } = await loadMandalAndCampaign(ctx, donation.campaignId);
    const at = options.at ?? new Date();
    const receipt = await nextReceipt(ctx, campaign);
    const late = donation.status === 'EXPIRED' || (donation.expiresAt != null && donation.expiresAt < at);

    const result = await DonationModel.updateOne(
      { _id: donation._id, mandalId: ctx.mandalId, status: trusted({ $in: CONFIRMABLE_STATUSES }) },
      {
        $set: {
          status: 'SUCCESS',
          method: payment.method,
          receipt,
          confirmedAt: at,
          'gateway.paymentId': payment.paymentId,
          'gateway.vpa': payment.vpa,
          'gateway.rrn': payment.rrn,
          gatewayPaymentKey: `${payment.provider}:${payment.paymentId}`,
          snapshot: receiptSnapshot(mandal, campaign, donation.collectedBy?.name ?? ''),
          'notify.state': 'PENDING',
        },
        $unset: { expiresAt: 1 },
        ...(late ? { $addToSet: { flags: 'LATE_PAYMENT' } } : {}),
      },
    ).exec();
    if (result.modifiedCount !== 1) throw conflict('DONATION_NOT_CONFIRMABLE');

    const confirmed = (await DonationModel.findOne({ _id: donation._id, mandalId: ctx.mandalId }).exec())!;
    await applyStats(ctx, campaign._id, statsDelta(confirmed, 1, { gross: true, cashPending: false }), at);
    await lockReceiptPrefix(ctx, campaign);
    if (confirmed.donorId) {
      await DonorModel.updateOne({ _id: confirmed.donorId, mandalId: ctx.mandalId }, { $set: { lastDonationAt: at } }).exec();
    }
    tx.afterCommit(() => afterConfirmed(ctx, confirmed));
    return { donation: confirmed, alreadyConfirmed: false };
  });
}

export interface CashDonationInput {
  campaignId: Types.ObjectId;
  method: 'CASH' | 'CHEQUE';
  amountPaise: number;
  donor: DonorInput;
  collectedBy: CollectorRef;
  cheque?: { number: string; bankName: string; date?: Date };
  /** Client-generated id; sending the same entry twice (bad network, offline sync) records it once. */
  clientRef?: string;
  at?: Date;
}

/** A cash or cheque entry by a collector. It is SUCCESS at once and stays "with collector". */
export async function recordCashDonation(ctx: TenantContext, input: CashDonationInput): Promise<DonationDoc> {
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise < 100) throw badRequest('INVALID_AMOUNT');
  if (input.method === 'CHEQUE' && !input.cheque?.number) throw badRequest('CHEQUE_NUMBER_REQUIRED');

  if (input.clientRef) {
    const existing = await DonationModel.findOne({ mandalId: ctx.mandalId, clientRef: input.clientRef }).exec();
    if (existing) return existing;
  }

  // Income Tax Act section 269ST: no ₹2 lakh or more in cash from one person for one event.
  if (input.method === 'CASH') {
    let alreadyPaise = 0;
    if (input.donor.mobile) {
      const [row] = await DonationModel.aggregate<{ total: number }>([
        {
          $match: {
            mandalId: ctx.mandalId,
            campaignId: input.campaignId,
            'donor.mobile': input.donor.mobile,
            method: 'CASH',
            status: 'SUCCESS',
          },
        },
        { $group: { _id: null, total: { $sum: '$amountPaise' } } },
      ]).exec();
      alreadyPaise = row?.total ?? 0;
    }
    if (alreadyPaise + input.amountPaise > MAX_CASH_PER_DONOR_PER_CAMPAIGN_PAISE) {
      throw new AppError(422, 'CASH_LIMIT_EXCEEDED');
    }
  }

  const { mandal } = await loadMandalAndCampaign(ctx, input.campaignId);
  await ensureCampaignDocs(ctx, input.campaignId);

  try {
    return await runInTransaction(async (tx) => {
      const { campaign } = await loadMandalAndCampaign(ctx, input.campaignId);
      const at = input.at ?? new Date();
      const donorId = await upsertDonor(ctx, mandal, input.donor, at, 'COLLECTOR');
      const receipt = await nextReceipt(ctx, campaign);
      const donation = await DonationModel.create({
        mandalId: ctx.mandalId,
        campaignId: campaign._id,
        donorId,
        source: 'CASH_ENTRY',
        method: input.method,
        amountPaise: input.amountPaise,
        status: 'SUCCESS',
        donor: donorSnapshot(mandal, input.donor),
        snapshot: receiptSnapshot(mandal, campaign, input.collectedBy.name),
        receipt,
        confirmedAt: at,
        collectedBy: input.collectedBy,
        cash: { state: 'WITH_COLLECTOR' },
        cheque: input.cheque ? { ...input.cheque, state: 'RECEIVED' } : undefined,
        consent: input.donor.consentNoticeVersion ? { noticeVersion: input.donor.consentNoticeVersion, at } : undefined,
        showOnWall: input.donor.showOnWall ?? false,
        notify: { state: input.donor.mobile || input.donor.email ? 'PENDING' : 'SKIPPED' },
        clientRef: input.clientRef,
        createdBy: { type: 'MEMBER', userId: input.collectedBy.userId },
      });
      await applyStats(ctx, campaign._id, statsDelta(donation, 1, { gross: true, cashPending: true }), at);
      await lockReceiptPrefix(ctx, campaign);
      tx.afterCommit(() => afterConfirmed(ctx, donation));
      return donation;
    });
  } catch (error) {
    // Two copies of the same offline entry raced each other: return the one that won.
    if (input.clientRef && (error as { code?: number }).code === 11000) {
      const existing = await DonationModel.findOne({ mandalId: ctx.mandalId, clientRef: input.clientRef }).exec();
      if (existing) return existing;
    }
    throw error;
  }
}

export interface VoidInput {
  reason: string;
  by: CollectorRef;
  /** Optional corrected entry. Online payments keep their original amount. */
  replacement?: { donor?: DonorInput; amountPaise?: number };
}

/** Voids a confirmed donation (Owner or Treasurer), optionally adding a corrected entry. */
export async function voidDonation(
  ctx: TenantContext,
  donationId: Types.ObjectId,
  input: VoidInput,
): Promise<{ voided: DonationDoc; replacement?: DonationDoc }> {
  if (input.reason.trim().length < 5) throw badRequest('VOID_REASON_REQUIRED');
  const original = await DonationModel.findOne({ _id: donationId, mandalId: ctx.mandalId }).exec();
  if (!original) throw notFound();
  await ensureCampaignDocs(ctx, original.campaignId);

  return runInTransaction(async (tx) => {
    const d = await DonationModel.findOne({ _id: donationId, mandalId: ctx.mandalId }).exec();
    if (!d) throw notFound();
    if (d.status !== 'SUCCESS') throw conflict('DONATION_NOT_VOIDABLE');
    const { mandal, campaign } = await loadMandalAndCampaign(ctx, d.campaignId);
    const at = new Date();
    const cashWithCollector = d.cash?.state === 'WITH_COLLECTOR';

    const voidResult = await DonationModel.updateOne(
      { _id: d._id, mandalId: ctx.mandalId, status: 'SUCCESS' },
      {
        $set: { status: 'VOIDED', void: { reason: input.reason.trim(), by: input.by.userId, at } },
        $unset: { gatewayPaymentKey: 1 },
      },
    ).exec();
    if (voidResult.modifiedCount !== 1) throw conflict('DONATION_NOT_VOIDABLE');

    const removal = statsDelta(d, -1, { gross: false, cashPending: cashWithCollector });
    removal['totals.voidedPaise'] = d.amountPaise;
    removal['totals.voidedCount'] = 1;
    await applyStats(ctx, campaign._id, removal);

    let replacement: DonationDoc | undefined;
    if (input.replacement) {
      const isOnline = !!d.gateway?.paymentId;
      const amountPaise = isOnline ? d.amountPaise : (input.replacement.amountPaise ?? d.amountPaise);
      const receipt = await nextReceipt(ctx, campaign);
      const donorInput = input.replacement.donor;
      const donorId = donorInput ? await upsertDonor(ctx, mandal, donorInput, at, 'MANUAL') : d.donorId;
      replacement = await DonationModel.create({
        mandalId: ctx.mandalId,
        campaignId: d.campaignId,
        donorId,
        source: d.source,
        method: d.method,
        amountPaise,
        status: 'SUCCESS',
        donor: donorInput ? donorSnapshot(mandal, donorInput) : d.donor,
        snapshot: receiptSnapshot(mandal, campaign, d.collectedBy?.name ?? ''),
        receipt,
        confirmedAt: at,
        collectedBy: d.collectedBy,
        gateway: d.gateway,
        gatewayPaymentKey: isOnline && d.gateway?.provider ? `${d.gateway.provider}:${d.gateway.paymentId}` : undefined,
        cash: d.cash?.state ? { state: d.cash.state, handoverId: d.cash.handoverId, handedOverAt: d.cash.handedOverAt } : undefined,
        cheque: d.cheque?.number ? d.cheque : undefined,
        consent: d.consent,
        showOnWall: d.showOnWall,
        correctionOf: d._id,
        notify: { state: (donorInput?.mobile ?? d.donor?.mobile) ? 'PENDING' : 'SKIPPED' },
        createdBy: { type: 'MEMBER', userId: input.by.userId },
      });
      await applyStats(ctx, campaign._id, statsDelta(replacement, 1, { gross: false, cashPending: cashWithCollector }), at);
      await DonationModel.updateOne({ _id: d._id, mandalId: ctx.mandalId }, { $set: { 'void.replacementId': replacement._id } }).exec();
    }

    await writeAudit({
      mandalId: ctx.mandalId,
      actor: ctx.actor,
      action: 'donation.void',
      target: { type: 'donation', id: d.id },
      reason: input.reason.trim(),
      changes: { after: { replacementId: replacement?.id, receiptNo: d.receipt?.number } },
    });

    const voided = (await DonationModel.findOne({ _id: d._id, mandalId: ctx.mandalId }).exec())!;
    tx.afterCommit(async () => {
      await afterConfirmed(ctx, voided, 'donation:updated');
      if (replacement) await afterConfirmed(ctx, replacement);
    });
    return { voided, replacement };
  });
}

/** The Treasurer confirms that a collector handed over the cash (and cheques) for these entries. */
export async function confirmCashHandover(
  ctx: TenantContext,
  input: {
    campaignId: Types.ObjectId;
    collectorId: Types.ObjectId;
    donationIds: Types.ObjectId[];
    receivedBy: CollectorRef;
    note?: string;
  },
): Promise<CashHandoverDoc> {
  if (input.donationIds.length === 0) throw badRequest('NO_ENTRIES_SELECTED');
  await ensureCampaignDocs(ctx, input.campaignId);

  return runInTransaction(async (tx) => {
    const filter = {
      mandalId: ctx.mandalId,
      campaignId: input.campaignId,
      _id: trusted({ $in: input.donationIds }),
      'collectedBy.userId': input.collectorId,
      status: 'SUCCESS' as const,
      'cash.state': 'WITH_COLLECTOR' as const,
    };
    const entries = await DonationModel.find(filter).exec();
    if (entries.length !== input.donationIds.length) throw conflict('HANDOVER_ENTRIES_CHANGED');

    const total = entries.reduce((sum, e) => sum + e.amountPaise, 0);
    const handover = await CashHandoverModel.create({
      mandalId: ctx.mandalId,
      campaignId: input.campaignId,
      collectorId: input.collectorId,
      amountPaise: total,
      count: entries.length,
      donationIds: entries.map((e) => e._id),
      receivedBy: input.receivedBy.userId,
      note: input.note ?? '',
    });
    const updated = await DonationModel.updateMany(filter, {
      $set: { 'cash.state': 'HANDED_OVER', 'cash.handoverId': handover._id, 'cash.handedOverAt': handover.receivedAt },
    }).exec();
    if (updated.modifiedCount !== entries.length) throw conflict('HANDOVER_ENTRIES_CHANGED');

    const collector = String(input.collectorId);
    await applyStats(ctx, input.campaignId, {
      cashPendingPaise: -total,
      [`byCollector.${collector}.cashPendingPaise`]: -total,
    });
    await writeAudit({
      mandalId: ctx.mandalId,
      actor: ctx.actor,
      action: 'cash.handover',
      target: { type: 'cash_handover', id: handover.id },
      changes: { after: { collectorId: collector, amountPaise: total, count: entries.length } },
    });

    tx.afterCommit(() => {
      getDeps().realtime.toMandal(String(ctx.mandalId), 'cash:handover', {
        full: { collectorId: collector, amountPaise: total, count: entries.length },
        masked: { collectorId: collector, amountPaise: total, count: entries.length },
      });
    });
    return handover;
  });
}
