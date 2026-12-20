// Response shapes shared by the API and the frontends.
import type {
  Lang,
  MandalRole,
  MandalStatus,
  MandalType,
  MembershipStatus,
  StaffRole,
} from '../constants';

/** Every API error has this body. `code` is translated by the frontends. */
export interface ApiErrorBody {
  error: { code: string; message?: string; details?: unknown };
}

export interface BilingualName {
  /** Devanagari name, shown for Marathi and Hindi. */
  deva: string;
  /** English name, shown for English. */
  en: string;
}

export interface PublicUser {
  id: string;
  mobile: string;
  name: string;
  preferredLang: Lang;
}

export interface MembershipSummary {
  membershipId: string;
  mandalId: string;
  role: MandalRole;
  status: MembershipStatus;
  mandal: {
    slug: string;
    name: BilingualName;
    type: MandalType;
    status: MandalStatus;
  };
}

export interface MeResponse {
  user: PublicUser;
  memberships: MembershipSummary[];
}

export interface MemberAuthResponse extends MeResponse {
  accessToken: string;
  expiresInSec: number;
}

export interface StaffProfile {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  preferredLang: Lang;
}

export interface StaffAuthResponse {
  accessToken: string;
  expiresInSec: number;
  staff: StaffProfile;
  /** Present only right after TOTP enrollment. Shown to the staff member once. */
  backupCodes?: string[];
}

export type StaffLoginStep = { step: 'enroll' | 'verify'; mfaToken: string };

export interface TotpSetupResponse {
  otpauthUrl: string;
  qrDataUrl: string;
  secret: string;
}

export interface MandalHomeResponse {
  mandal: {
    id: string;
    slug: string;
    name: BilingualName;
    type: MandalType;
    status: MandalStatus;
    defaultLang: Lang;
  };
  role: MandalRole;
  readOnly: boolean;
}

export interface PublicMandalResponse {
  slug: string;
  name: BilingualName;
  type: MandalType;
  defaultLang: Lang;
  /** False until online collection is built (Phase 3) or while the mandal is closed. */
  collecting: boolean;
}
