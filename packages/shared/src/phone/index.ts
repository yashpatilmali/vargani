// Indian mobile number helpers. Numbers are stored in E.164 form: "+919876543210".

/**
 * Turns user input such as "98765 43210", "+91-9876543210" or "09876543210"
 * into "+919876543210". Returns null when it is not a valid Indian mobile number.
 */
export function normalizeIndianMobile(input: string): string | null {
  let digits = input.replace(/[\s\-().]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91${digits}`;
}

export function isIndianMobile(input: string): boolean {
  return normalizeIndianMobile(input) !== null;
}

/** The 10-digit local part of a stored number: "+919876543210" -> "9876543210". */
export function localMobile(e164: string): string {
  return e164.replace(/\D/g, '').slice(-10);
}

/**
 * Masks a number for members who may not see full numbers (Collectors and Viewers):
 * "+919876543210" -> "98XXXXX210".
 */
export function maskMobile(e164: string): string {
  const local = localMobile(e164);
  if (local.length !== 10) return 'XXXXXXXXXX';
  return `${local.slice(0, 2)}XXXXX${local.slice(7)}`;
}
