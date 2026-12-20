// Sends login OTPs. Real providers (for example MSG91 SMS or WhatsApp OTP) are added when the
// platform has a DLT-registered sender and template; development uses the console provider.
import type { Lang } from '@vargani/shared';

export interface OtpProvider {
  readonly name: string;
  send(mobile: string, code: string, lang: Lang): Promise<void>;
}
