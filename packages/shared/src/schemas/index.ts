// Zod schemas shared by the API (request validation) and the frontends (form validation).
// Error messages are error codes; the frontends translate them through the "errors" namespace.
import { z } from 'zod';
import { LANGS } from '../constants';
import { normalizeIndianMobile } from '../phone';

export const langSchema = z.enum(LANGS);

export const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'INVALID_ID');

/** Accepts common ways of typing an Indian mobile number and outputs "+91XXXXXXXXXX". */
export const mobileSchema = z
  .string()
  .trim()
  .max(20, 'INVALID_MOBILE')
  .transform((value, ctx) => {
    const normalized = normalizeIndianMobile(value);
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: 'INVALID_MOBILE' });
      return z.NEVER;
    }
    return normalized;
  });

export const otpCodeSchema = z.string().trim().regex(/^\d{6}$/, 'INVALID_OTP');

// --- Member login -----------------------------------------------------------
export const otpRequestSchema = z.object({
  mobile: mobileSchema,
  turnstileToken: z.string().max(2048).optional(),
});
export type OtpRequestInput = z.input<typeof otpRequestSchema>;

export const otpVerifySchema = z.object({
  mobile: mobileSchema,
  code: otpCodeSchema,
});
export type OtpVerifyInput = z.input<typeof otpVerifySchema>;

export const updateMeSchema = z
  .object({
    name: z.string().trim().min(1, 'NAME_REQUIRED').max(80).optional(),
    preferredLang: langSchema.optional(),
  })
  .strict();
export type UpdateMeInput = z.input<typeof updateMeSchema>;

// --- Staff login ------------------------------------------------------------
export const staffLoginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('INVALID_EMAIL').max(200)),
  password: z.string().min(1).max(200),
});
export type StaffLoginInput = z.input<typeof staffLoginSchema>;

export const mfaTokenSchema = z.object({
  mfaToken: z.string().min(20).max(200),
});

/** A 6-digit authenticator code or a backup code like "k3f9-a2qx". */
export const staffMfaCodeSchema = z.object({
  mfaToken: z.string().min(20).max(200),
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^(\d{6}|[a-z0-9]{4}-[a-z0-9]{4})$/, 'INVALID_CODE'),
});
export type StaffMfaCodeInput = z.input<typeof staffMfaCodeSchema>;

// --- Common params ----------------------------------------------------------
export const mandalParamsSchema = z.object({ mandalId: objectIdSchema });

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/, 'INVALID_SLUG');

export const slugParamsSchema = z.object({ slug: slugSchema });
