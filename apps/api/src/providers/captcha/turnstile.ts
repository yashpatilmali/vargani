// Cloudflare Turnstile bot check (free). Used on the OTP request and, from Phase 3, the donation form.
// When TURNSTILE_SECRET_KEY is empty (development and tests) every check passes.
// Production refuses to start without a real key (config/env.ts).

export interface CaptchaVerifier {
  verify(token: string | undefined, ip: string | undefined): Promise<boolean>;
}

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export class TurnstileVerifier implements CaptchaVerifier {
  constructor(private readonly secret: string) {}

  async verify(token: string | undefined, ip: string | undefined): Promise<boolean> {
    if (!this.secret) return true;
    if (!token) return false;
    const body = new URLSearchParams({ secret: this.secret, response: token });
    if (ip) body.set('remoteip', ip);
    try {
      const response = await fetch(SITEVERIFY_URL, { method: 'POST', body, signal: AbortSignal.timeout(5000) });
      const result = (await response.json()) as { success?: boolean };
      return result.success === true;
    } catch {
      return false;
    }
  }
}
