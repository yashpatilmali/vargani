// Demo data for development: 2 mandals (1 Ganpati, 1 Devi), members in every role, staff,
// plans, and about 50 donations. Donations go through the real ledger service, so receipt
// numbers and campaign totals are exactly what production code would produce.
//
// All names, numbers and mandals are made up. Mobiles start with 90000000.
import { trusted, type Types } from 'mongoose';
import type { Lang, MandalRole } from '@vargani/shared';
import { syncAllIndexes } from '../db/mongoose';
import {
  CampaignModel,
  CampaignStatsModel,
  DonationModel,
  MandalModel,
  MembershipModel,
  PlanModel,
  StaffUserModel,
  SubscriptionModel,
  UserModel,
  type CampaignDoc,
  type MandalDoc,
  type UserDoc,
} from '../models';
import { systemContext, type TenantContext } from '../repositories/tenant-context';
import {
  confirmCashHandover,
  confirmDonation,
  createPendingDonation,
  recordCashDonation,
  voidDonation,
  type DonorInput,
} from '../modules/donations/ledger.service';
import { hashPassword } from '../modules/staff-auth/staff-auth.service';

export const DEV_STAFF_PASSWORD = 'Vargani@123';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Small seeded random generator, so every seed run produces the same data. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DONOR_NAMES = [
  'सुरेश पवार', 'अनिता कुलकर्णी', 'राजेश शिंदे', 'मीना जोशी', 'विजय देशमुख', 'Priya Nair',
  'Amit Shah', 'Kavita Rao', 'रवी गायकवाड', 'सीमा भोसले', 'प्रकाश मोरे', 'Sunita Iyer',
  'गणेश चव्हाण', 'लता पाटील', 'Rahul Verma', 'संजय सावंत', 'श्रीकांत क्षीरसागर', 'ज्ञानेश्वर बुद्धे',
];
const AMOUNTS_RUPEES = [51, 101, 101, 151, 251, 251, 501, 501, 501, 1001, 1001, 1101, 2101, 5001];

interface SeedUser {
  mobile: string;
  name: string;
  lang: Lang;
}

const USERS: Record<string, SeedUser> = {
  dgmOwner: { mobile: '+919000000001', name: 'सुनील जाधव', lang: 'mr' },
  dgmTreasurer: { mobile: '+919000000002', name: 'अनिल कदम', lang: 'mr' },
  dgmCollector1: { mobile: '+919000000003', name: 'महेश पवार', lang: 'mr' },
  dgmCollector2: { mobile: '+919000000004', name: 'Pooja Shinde', lang: 'en' },
  dgmViewer: { mobile: '+919000000005', name: 'राहुल देशपांडे', lang: 'mr' },
  danOwner: { mobile: '+919000000011', name: 'सुनीता माने', lang: 'mr' },
  danTreasurer: { mobile: '+919000000012', name: 'प्रिया कुलकर्णी', lang: 'mr' },
  danCollector: { mobile: '+919000000013', name: 'अजय यादव', lang: 'hi' },
  danViewer: { mobile: '+919000000014', name: 'Neha Gupta', lang: 'hi' },
  noMandal: { mobile: '+919000000099', name: '', lang: 'mr' },
};

export interface SeedSummary {
  mandals: Array<{ id: string; slug: string; name: string; donations: number; netPaise: number }>;
  users: number;
  staff: string[];
}

async function createUsers(): Promise<Record<string, UserDoc>> {
  const created: Record<string, UserDoc> = {};
  for (const [key, u] of Object.entries(USERS)) {
    created[key] = await UserModel.create({ mobile: u.mobile, name: u.name, preferredLang: u.lang });
  }
  return created;
}

async function createMandal(input: {
  slug: string;
  code: string;
  deva: string;
  en: string;
  type: 'GANPATI' | 'DEVI';
  city: string;
  district: string;
  areas: string[];
  yearlyPlanId: Types.ObjectId;
  owner: UserDoc;
}): Promise<MandalDoc> {
  const now = new Date();
  const mandal = await MandalModel.create({
    slug: input.slug,
    code: input.code,
    name: { deva: input.deva, en: input.en },
    type: input.type,
    establishedYear: 1985,
    address: { line1: 'Demo Chowk', area: input.areas[0], city: input.city, district: input.district, pincode: '411001' },
    president: { name: input.owner.name, mobile: input.owner.mobile },
    registration: { kind: 'TRUST_REG', number: `DEMO/${input.code}/1985`, issuedBy: 'Charity Commissioner (demo)' },
    status: 'ACTIVE',
    statusChangedAt: now,
    approvedAt: now,
    createdVia: 'ADMIN',
    settings: {
      defaultLang: 'mr',
      areas: input.areas.map((name) => ({ name })),
      receiptFooter: {
        mr: 'आपल्या सहकार्याबद्दल धन्यवाद!',
        hi: 'आपके सहयोग के लिए धन्यवाद!',
        en: 'Thank you for your support!',
      },
    },
  });
  const validTill = new Date(now.getTime() + 365 * DAY_MS);
  const subscription = await SubscriptionModel.create({
    mandalId: mandal._id,
    planId: input.yearlyPlanId,
    planSnapshot: { code: 'YEARLY', durationDays: 365, memberLimit: 50 },
    validFrom: now,
    validTill,
    status: 'ACTIVE',
    source: 'ADMIN_GRANT',
  });
  mandal.plan = { planId: input.yearlyPlanId, subscriptionId: subscription._id, validFrom: now, validTill };
  await mandal.save();
  return mandal;
}

async function addMember(mandal: MandalDoc, user: UserDoc, role: MandalRole) {
  await MembershipModel.create({
    mandalId: mandal._id,
    userId: user._id,
    role,
    status: 'ACTIVE',
    displayName: user.name,
    joinedAt: new Date(),
  });
}

async function createCampaign(mandal: MandalDoc, input: { festival: 'GANESHOTSAV' | 'NAVRATRI'; deva: string; en: string; targetRupees: number }) {
  const campaign = await CampaignModel.create({
    mandalId: mandal._id,
    festival: input.festival,
    year: 2027,
    name: { deva: input.deva, en: input.en },
    startDate: new Date(Date.now() - 20 * DAY_MS),
    endDate: new Date('2027-10-31T18:29:59Z'),
    targetPaise: input.targetRupees * 100,
    status: 'ACTIVE',
    receiptPrefix: `${mandal.code}-2027`,
  });
  await CampaignStatsModel.create({ mandalId: mandal._id, campaignId: campaign._id });
  mandal.featuredCampaignId = campaign._id;
  await mandal.save();
  return campaign;
}

/** Generates donations of every kind for one campaign. */
async function generateDonations(
  ctx: TenantContext,
  mandal: MandalDoc,
  campaign: CampaignDoc,
  collectors: UserDoc[],
  count: number,
  seed: number,
): Promise<void> {
  const rng = mulberry32(seed);
  const pick = <T>(items: T[]): T => items[Math.floor(rng() * items.length)]!;
  const areas = mandal.settings.areas;

  for (let i = 0; i < count; i += 1) {
    const at = new Date(Date.now() - Math.floor(rng() * 12) * DAY_MS - Math.floor(rng() * 10 * 60 * 60 * 1000));
    const name = pick(DONOR_NAMES);
    const donor: DonorInput = {
      name,
      mobile: rng() < 0.9 ? `+91${9800000000 + Math.floor(rng() * 199999999)}` : undefined,
      areaId: rng() < 0.85 ? String(pick(areas)._id) : undefined,
      lang: pick<Lang>(['mr', 'mr', 'mr', 'hi', 'en']),
      showOnWall: rng() < 0.5,
      consentNoticeVersion: '2026-11',
    };
    const amountPaise = pick(AMOUNTS_RUPEES) * 100;
    const collector = pick(collectors);
    const collectedBy = { userId: collector._id, name: collector.name };
    const roll = rng();
    const fakePayment = (method: 'UPI' | 'CARD' | 'NETBANKING') => ({
      provider: 'fake',
      paymentId: `fake_pay_${seed}_${i}`,
      method,
      vpa: method === 'UPI' ? `donor${i}@okdemo` : undefined,
      rrn: method === 'UPI' ? String(400000000000 + seed * 1000 + i) : undefined,
    });

    if (roll < 0.6) {
      const viaCollector = roll >= 0.45;
      const pending = await createPendingDonation(ctx, {
        campaignId: campaign._id,
        source: viaCollector ? 'COLLECTOR_QR' : 'DONATION_PAGE',
        amountPaise,
        donor,
        gateway: { provider: 'fake', mode: 'OWN_ACCOUNT', orderId: `fake_order_${seed}_${i}` },
        collectedBy: viaCollector ? collectedBy : undefined,
        createdBy: { type: viaCollector ? 'MEMBER' : 'DONOR' },
      });
      await confirmDonation(ctx, pending._id, fakePayment('UPI'), { at });
    } else if (roll < 0.67) {
      const pending = await createPendingDonation(ctx, {
        campaignId: campaign._id,
        source: 'DONATION_PAGE',
        amountPaise,
        donor,
        gateway: { provider: 'fake', mode: 'OWN_ACCOUNT', orderId: `fake_order_${seed}_${i}` },
        createdBy: { type: 'DONOR' },
      });
      await confirmDonation(ctx, pending._id, fakePayment(rng() < 0.5 ? 'CARD' : 'NETBANKING'), { at });
    } else if (roll < 0.93) {
      await recordCashDonation(ctx, { campaignId: campaign._id, method: 'CASH', amountPaise, donor, collectedBy, at });
    } else {
      await recordCashDonation(ctx, {
        campaignId: campaign._id,
        method: 'CHEQUE',
        amountPaise,
        donor,
        collectedBy,
        cheque: { number: String(100000 + i), bankName: 'Demo Sahakari Bank' },
        at,
      });
    }
  }

  // One counter-QR payment whose donor has not been added yet.
  const counter = await createPendingDonation(ctx, {
    campaignId: campaign._id,
    source: 'COUNTER_QR',
    amountPaise: 20100,
    donor: { name: '' },
    gateway: { provider: 'fake', mode: 'OWN_ACCOUNT', qrCodeId: `fake_qr_counter_${seed}` },
  });
  await confirmDonation(ctx, counter._id, {
    provider: 'fake',
    paymentId: `fake_pay_${seed}_counter`,
    method: 'UPI',
    vpa: 'walkin@okdemo',
    rrn: String(500000000000 + seed),
  });
  await DonationModel.updateOne({ _id: counter._id, mandalId: ctx.mandalId }, { $addToSet: { flags: 'DONOR_PENDING' } }).exec();
}

export async function seedDemoData(log: (line: string) => void = () => undefined): Promise<SeedSummary> {
  await syncAllIndexes();

  log('Staff and plans');
  const passwordHash = await hashPassword(DEV_STAFF_PASSWORD);
  await StaffUserModel.create([
    { email: 'superadmin@vargani.local', name: 'Super Admin (demo)', role: 'SUPER_ADMIN', passwordHash, status: 'ACTIVE' },
    { email: 'support@vargani.local', name: 'Support (demo)', role: 'SUPPORT', passwordHash, status: 'ACTIVE' },
  ]);
  await PlanModel.create([
    { code: 'TRIAL', name: { mr: 'मोफत चाचणी', hi: 'मुफ़्त ट्रायल', en: 'Free trial' }, kind: 'TRIAL', pricePaise: 0, durationDays: 30, memberLimit: 10, sortOrder: 1 },
    { code: 'FESTIVAL', name: { mr: 'उत्सव प्लॅन', hi: 'उत्सव प्लान', en: 'Festival plan' }, kind: 'FESTIVAL', pricePaise: 199900, durationDays: 60, memberLimit: 25, sortOrder: 2 },
    { code: 'YEARLY', name: { mr: 'वार्षिक प्लॅन', hi: 'वार्षिक प्लान', en: 'Yearly plan' }, kind: 'YEARLY', pricePaise: 499900, durationDays: 365, memberLimit: 50, sortOrder: 3 },
  ]);
  const yearly = (await PlanModel.findOne({ code: 'YEARLY' }).exec())!;

  log('Members');
  const users = await createUsers();

  log('Mandals and campaigns');
  const dgm = await createMandal({
    slug: 'demo-ganesh-mitra-mandal',
    code: 'DGM',
    deva: 'डेमो गणेश मित्र मंडळ',
    en: 'Demo Ganesh Mitra Mandal',
    type: 'GANPATI',
    city: 'Pune',
    district: 'Pune',
    areas: ['शिवाजी नगर', 'गणेश पेठ', 'कसबा पेठ', 'साई सोसायटी'],
    yearlyPlanId: yearly._id,
    owner: users.dgmOwner!,
  });
  const dan = await createMandal({
    slug: 'demo-ambe-navratri-mandal',
    code: 'DAN',
    deva: 'डेमो अंबे नवरात्र मंडळ',
    en: 'Demo Ambe Navratri Mandal',
    type: 'DEVI',
    city: 'Nashik',
    district: 'Nashik',
    areas: ['पंचवटी', 'गंगापूर रोड', 'कॉलेज रोड'],
    yearlyPlanId: yearly._id,
    owner: users.danOwner!,
  });

  await addMember(dgm, users.dgmOwner!, 'OWNER');
  await addMember(dgm, users.dgmTreasurer!, 'TREASURER');
  await addMember(dgm, users.dgmCollector1!, 'COLLECTOR');
  await addMember(dgm, users.dgmCollector2!, 'COLLECTOR');
  await addMember(dgm, users.dgmViewer!, 'VIEWER');
  await addMember(dan, users.danOwner!, 'OWNER');
  await addMember(dan, users.danTreasurer!, 'TREASURER');
  await addMember(dan, users.danCollector!, 'COLLECTOR');
  await addMember(dan, users.danViewer!, 'VIEWER');
  await addMember(dan, users.dgmCollector1!, 'VIEWER'); // one person in two mandals

  const ganeshotsav = await createCampaign(dgm, { festival: 'GANESHOTSAV', deva: 'गणेशोत्सव 2027', en: 'Ganeshotsav 2027', targetRupees: 5_00_000 });
  const navratri = await createCampaign(dan, { festival: 'NAVRATRI', deva: 'नवरात्र 2027', en: 'Navratri 2027', targetRupees: 3_00_000 });

  log('Donations (through the ledger)');
  const dgmCtx = systemContext(dgm._id, 'seed');
  const danCtx = systemContext(dan._id, 'seed');
  await generateDonations(dgmCtx, dgm, ganeshotsav, [users.dgmCollector1!, users.dgmCollector2!], 30, 11);
  await generateDonations(danCtx, dan, navratri, [users.danCollector!], 19, 22);

  // A corrected entry: void a cash receipt with a typo and issue a replacement.
  const typo = await DonationModel.findOne({ mandalId: dgm._id, method: 'CASH', status: 'SUCCESS' }).sort({ confirmedAt: 1 }).exec();
  if (typo) {
    await voidDonation(
      { ...dgmCtx, actor: { type: 'MEMBER', id: users.dgmTreasurer!._id, name: users.dgmTreasurer!.name, role: 'TREASURER' } },
      typo._id,
      {
        reason: 'Donor name was typed wrongly',
        by: { userId: users.dgmTreasurer!._id, name: users.dgmTreasurer!.name },
        replacement: { donor: { name: `${typo.donor?.name ?? 'Donor'} (corrected)`, mobile: typo.donor?.mobile ?? undefined } },
      },
    );
  }

  // The Treasurer has received part of collector 1's cash.
  const pendingCash = await DonationModel.find({
    mandalId: dgm._id,
    'collectedBy.userId': users.dgmCollector1!._id,
    'cash.state': 'WITH_COLLECTOR',
    status: 'SUCCESS',
  })
    .sort({ confirmedAt: 1 })
    .exec();
  const handedOver = pendingCash.slice(0, Math.ceil(pendingCash.length / 2));
  if (handedOver.length) {
    await confirmCashHandover(
      { ...dgmCtx, actor: { type: 'MEMBER', id: users.dgmTreasurer!._id, name: users.dgmTreasurer!.name, role: 'TREASURER' } },
      {
        campaignId: ganeshotsav._id,
        collectorId: users.dgmCollector1!._id,
        donationIds: handedOver.map((d) => d._id),
        receivedBy: { userId: users.dgmTreasurer!._id, name: users.dgmTreasurer!.name },
        note: 'Demo handover',
      },
    );
  }

  // Demo data must never send receipts to the made-up numbers.
  for (const mandal of [dgm, dan]) {
    await DonationModel.updateMany(
      { mandalId: mandal._id, 'notify.state': trusted({ $in: ['PENDING', 'QUEUED'] }) },
      { $set: { 'notify.state': 'SKIPPED' } },
    ).exec();
  }

  const summary: SeedSummary = { mandals: [], users: Object.keys(USERS).length, staff: ['superadmin@vargani.local', 'support@vargani.local'] };
  for (const [mandal, campaign] of [[dgm, ganeshotsav], [dan, navratri]] as const) {
    const stats = await CampaignStatsModel.findOne({ mandalId: mandal._id, campaignId: campaign._id }).exec();
    summary.mandals.push({
      id: mandal.id,
      slug: mandal.slug,
      name: mandal.name.en,
      donations: await DonationModel.countDocuments({ mandalId: mandal._id }).exec(),
      netPaise: stats?.totals?.netPaise ?? 0,
    });
  }
  return summary;
}

/** Text printed after seeding: who can log in, and how. */
export function seedLoginHelp(): string {
  const lines = [
    'Member logins (mobile number, OTP 123456 when DEV_FIXED_OTP=123456):',
    '  9000000001  Owner      Demo Ganesh Mitra Mandal',
    '  9000000002  Treasurer  Demo Ganesh Mitra Mandal',
    '  9000000003  Collector  Demo Ganesh Mitra Mandal, and Viewer in Demo Ambe Navratri Mandal',
    '  9000000004  Collector  Demo Ganesh Mitra Mandal',
    '  9000000005  Viewer     Demo Ganesh Mitra Mandal',
    '  9000000011  Owner      Demo Ambe Navratri Mandal',
    '  9000000012  Treasurer  Demo Ambe Navratri Mandal',
    '  9000000013  Collector  Demo Ambe Navratri Mandal',
    '  9000000014  Viewer     Demo Ambe Navratri Mandal',
    '  9000000099  no mandal yet (for the Phase 2 application flow)',
    '',
    `Staff logins (password ${DEV_STAFF_PASSWORD}; the first login sets up the authenticator app):`,
    '  superadmin@vargani.local  Super Admin',
    '  support@vargani.local     Support',
  ];
  return lines.join('\n');
}
