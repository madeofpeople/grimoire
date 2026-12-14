// Pure UTC date/time formatters with singleton Intl instances.

// Singleton formatters to avoid reallocating Intl objects inside reactive methods.
const DATE_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

const TIME_FMT = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
  timeZone: 'UTC',
});

/**
 * Format a 'YYYY-MM-DD' date string as 'Mon DD, YYYY' in UTC.
 * Returns the input unchanged if it cannot be parsed.
 */
export function formatUtcDate(dateStr: string): string {
  if (!dateStr) return '';
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return dateStr;
  return DATE_FMT.format(new Date(Date.UTC(year, month - 1, day)));
}

/**
 * Format hour/minute as a 12-hour AM/PM string (e.g. '02:30 PM') in UTC.
 */
export function formatTime12Hour(hour: number, minute: number): string {
  return TIME_FMT.format(new Date(Date.UTC(1970, 0, 1, hour, minute)));
}
