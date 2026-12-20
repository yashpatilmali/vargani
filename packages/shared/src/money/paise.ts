// Money helpers. All money in Vargani is stored and passed around as integer paise.
// Never use floating-point rupees for calculations; convert only at the edges (forms and display).

/** True when the value is a safe, non-negative whole number of paise. */
export function isValidPaise(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Throws if the value is not a valid paise amount. */
export function assertPaise(value: unknown, label = 'amount'): asserts value is number {
  if (!isValidPaise(value)) {
    throw new RangeError(`${label} must be a non-negative whole number of paise`);
  }
}

/**
 * Converts a rupee amount typed by a person (for example 501 or "501.50") to paise.
 * Rejects more than 2 decimal places instead of silently rounding.
 */
export function rupeesToPaise(rupees: number | string): number {
  const text = typeof rupees === 'number' ? String(rupees) : rupees.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new RangeError('Rupee amount must be a positive number with at most 2 decimals');
  }
  const [whole = '0', fraction = ''] = text.split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  assertPaise(paise);
  return paise;
}

/** Converts paise to rupees for display or for gateways that want rupees. */
export function paiseToRupees(paise: number): number {
  assertPaise(paise);
  return paise / 100;
}

const groupingFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** Formats a whole number with Indian digit grouping: 125001 -> "1,25,001". */
export function formatNumberIN(value: number): string {
  return groupingFormatter.format(value);
}

/**
 * Formats paise as Indian rupees: 12500100 -> "₹1,25,001".
 * Paise are shown only when the amount has them, or when `withPaise` is true.
 * Latin digits and en-IN grouping are used in every language, as the spec requires.
 */
export function formatINR(paise: number, options: { withPaise?: boolean } = {}): string {
  assertPaise(paise);
  const showPaise = options.withPaise ?? paise % 100 !== 0;
  const formatter = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showPaise ? 2 : 0,
    maximumFractionDigits: showPaise ? 2 : 0,
  });
  return formatter.format(paise / 100);
}
