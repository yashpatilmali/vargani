// Date helpers. Dates are stored in UTC and always shown in Indian Standard Time.

export const IST_TIME_ZONE = 'Asia/Kolkata';

type DateInput = Date | string | number;

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const timeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const dayKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** "29/11/2026" (DD/MM/YYYY in IST). */
export function formatDateIN(value: DateInput): string {
  return dateFormatter.format(new Date(value));
}

/** "07:45 PM" in IST. */
export function formatTimeIN(value: DateInput): string {
  return timeFormatter.format(new Date(value)).toUpperCase();
}

/** "29/11/2026, 07:45 PM" in IST. */
export function formatDateTimeIN(value: DateInput): string {
  return `${formatDateIN(value)}, ${formatTimeIN(value)}`;
}

/** Calendar day in IST as "YYYY-MM-DD". Used as the key for daily totals. */
export function istDayKey(value: DateInput): string {
  return dayKeyFormatter.format(new Date(value));
}
