// Development OTP provider: prints the code in the API log instead of sending an SMS.
// Tests read the last code with lastCodeFor().
import { maskMobile, type Lang } from '@vargani/shared';
import { getLogger } from '../../lib/logger';
import type { OtpProvider } from './otp-provider';

export class ConsoleOtpProvider implements OtpProvider {
  readonly name = 'console';
  private readonly sent = new Map<string, string>();

  async send(mobile: string, code: string, lang: Lang): Promise<void> {
    this.sent.set(mobile, code);
    // The code is part of the message text on purpose: structured fields named "code" are redacted.
    getLogger().warn(`[console OTP] ${maskMobile(mobile)} (${lang}) code: ${code}`);
  }

  lastCodeFor(mobile: string): string | undefined {
    return this.sent.get(mobile);
  }
}
