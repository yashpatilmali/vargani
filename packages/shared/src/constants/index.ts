// Shared enums and the mandal permission matrix (docs/PLAN.md section 7).
// Keep these lists in sync with the Mongoose models in apps/api/src/models.

export const LANGS = ['mr', 'hi', 'en'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'mr';

export const MANDAL_ROLES = ['OWNER', 'TREASURER', 'COLLECTOR', 'VIEWER'] as const;
export type MandalRole = (typeof MANDAL_ROLES)[number];

export const STAFF_ROLES = ['SUPER_ADMIN', 'SUPPORT'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const MANDAL_TYPES = ['GANPATI', 'DEVI', 'BOTH', 'OTHER'] as const;
export type MandalType = (typeof MANDAL_TYPES)[number];

export const MANDAL_STATUSES = [
  'PENDING',
  'INFO_REQUESTED',
  'REJECTED',
  'ACTIVE',
  'SUSPENDED',
  'EXPIRED',
] as const;
export type MandalStatus = (typeof MANDAL_STATUSES)[number];

/** Statuses in which members may log in but not change anything. */
export const READ_ONLY_MANDAL_STATUSES: readonly MandalStatus[] = ['SUSPENDED', 'EXPIRED'];

/**
 * True when members may make changes: the mandal is ACTIVE and its plan has not run out.
 * Suspended or expired mandals stay readable and exportable (spec, Super Admin portal item 3).
 */
export function isMandalWritable(
  status: MandalStatus,
  planValidTill?: Date | string | null,
  now: number = Date.now(),
): boolean {
  if (status !== 'ACTIVE') return false;
  return !planValidTill || new Date(planValidTill).getTime() > now;
}

export const MEMBERSHIP_STATUSES = ['INVITED', 'ACTIVE', 'REMOVED'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const FESTIVALS = ['GANESHOTSAV', 'NAVRATRI', 'OTHER'] as const;
export type Festival = (typeof FESTIVALS)[number];

export const CAMPAIGN_STATUSES = ['DRAFT', 'ACTIVE', 'CLOSED'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const DONATION_STATUSES = [
  'PENDING',
  'SUCCESS',
  'FAILED',
  'EXPIRED',
  'VOIDED',
  'REFUNDED',
] as const;
export type DonationStatus = (typeof DONATION_STATUSES)[number];

export const DONATION_SOURCES = [
  'DONATION_PAGE',
  'COLLECTOR_QR',
  'COUNTER_QR',
  'PAYMENT_LINK',
  'CASH_ENTRY',
] as const;
export type DonationSource = (typeof DONATION_SOURCES)[number];

export const PAYMENT_METHODS = ['UPI', 'CARD', 'NETBANKING', 'WALLET', 'CASH', 'CHEQUE', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Methods where the collector physically holds the money until the Treasurer confirms handover. */
export const HANDOVER_METHODS: readonly PaymentMethod[] = ['CASH', 'CHEQUE'];

/** Default amount chips on the donation page: ₹101, ₹251, ₹501, ₹1001, ₹2101 (in paise). */
export const DEFAULT_AMOUNT_CHIPS_PAISE = [10100, 25100, 50100, 100100, 210100] as const;

/** Section 269ST of the Income Tax Act: cash of ₹2 lakh or more from one person for one event is not allowed. */
export const MAX_CASH_PER_DONOR_PER_CAMPAIGN_PAISE = 2_00_000_00 - 100;

/** Upper limit for one online payment (the common UPI per-transaction limit). */
export const MAX_ONLINE_DONATION_PAISE = 1_00_000_00;

// ---------------------------------------------------------------------------
// Permission matrix for mandal members.
// ---------------------------------------------------------------------------
export const PERMISSIONS = {
  'dashboard.view': ['OWNER', 'TREASURER', 'COLLECTOR', 'VIEWER'],
  'phone.full': ['OWNER', 'TREASURER'],
  'collect.create': ['OWNER', 'TREASURER', 'COLLECTOR'],
  'donation.attachDonor': ['OWNER', 'TREASURER', 'COLLECTOR'],
  'cash.handover': ['TREASURER'],
  'donation.void': ['OWNER', 'TREASURER'],
  'donation.refund': ['TREASURER'],
  'export.download': ['OWNER', 'TREASURER'],
  'counterQr.manage': ['OWNER', 'TREASURER'],
  'members.view': ['OWNER', 'TREASURER'],
  /** Campaigns, settings, members, payment gateway and billing. */
  'mandal.manage': ['OWNER'],
  'audit.view': ['OWNER'],
} as const satisfies Record<string, readonly MandalRole[]>;

export type Permission = keyof typeof PERMISSIONS;

/** True when a member with this role may perform the action. */
export function can(role: MandalRole, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly MandalRole[]).includes(role);
}
