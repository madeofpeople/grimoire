// Shared display formatting for transit data (client and server).
//
// The Intl formatters are module-level singletons: the transit list and the
// chart re-render on every filter change, and constructing a formatter per
// call is the expensive part.

import { ASPECTS, pointLabel } from './astrology';

const SHORT_DATE_FMT = new Intl.DateTimeFormat('en-US', {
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

const MONTH_DAY_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});

const MONTH_DAY_YEAR_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

// Peak instants are rendered in the observation place's timezone, so the
// formatter is cached per timezone rather than being one singleton.
const peakFormatters = new Map<string, Intl.DateTimeFormat>();

export function formatDegree(value: number) {
  // Orbs are signed: a negative orb means the transit is on the other side of
  // exact. Format the magnitude and carry the sign, so -1.0166 reads -1°01′
  // rather than the -2°-1′ that truncating a negative total would give.
  const sign = value < 0 ? '-' : '';
  const totalMinutes = Math.round(Math.abs(value) * 60);
  return `${sign}${Math.floor(totalMinutes / 60)}°${String(totalMinutes % 60).padStart(2, '0')}′`;
}

/**
 * Format a 'YYYY-MM-DD' date string as 'Mon DD, YYYY' in UTC.
 * Returns '' for a missing value and the input unchanged if it cannot be parsed.
 */
export function formatDisplayDate(value: string | null | undefined) {
  if (!value) return '';
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;

  return SHORT_DATE_FMT.format(new Date(Date.UTC(year, month - 1, day)));
}

/**
 * Format hour/minute as a 12-hour AM/PM string (e.g. '02:30 PM') in UTC.
 */
export function formatTime12Hour(hour: number, minute: number) {
  return TIME_FMT.format(new Date(Date.UTC(1970, 0, 1, hour, minute)));
}

// Aspect names as nouns (filters, column headers). Keys stay canonical
// (Kerykeion, filters, URL).
export function aspectName(aspect: string) {
  return aspect;
}

// Aspect names as used in a sentence: "Mars conjunct Sun", "Mars opposite Sun".
export function aspectPhrase(aspect: string) {
  return ASPECTS[aspect.toLowerCase()]?.phrase ?? aspect;
}

const HOUSE_LABELS: Record<string, string> = {
  First_House: '1st',
  Second_House: '2nd',
  Third_House: '3rd',
  Fourth_House: '4th',
  Fifth_House: '5th',
  Sixth_House: '6th',
  Seventh_House: '7th',
  Eighth_House: '8th',
  Ninth_House: '9th',
  Tenth_House: '10th',
  Eleventh_House: '11th',
  Twelfth_House: '12th',
};

/** Kerykeion house name ("Ninth_House") to a short ordinal ("9th"). */
export function houseLabel(house: string | null | undefined): string {
  if (!house) return '';
  return HOUSE_LABELS[house] ?? house;
}

// "Saturn ℞ trine Sun" — retrograde is marked, direct is implied.
export function transitLabel(transit: string, aspect: string, natal: string, retrograde: boolean, natalRetrograde = false) {
  return `${pointLabel(transit)}${retrograde ? ' ℞' : ''} ${aspectPhrase(aspect)} ${pointLabel(natal)}${natalRetrograde ? ' ℞' : ''}`;
}

/** Peak instant of a transit span, in the observation place's timezone. */
export function formatPeak(iso: string, timeZone: string) {
  let formatter = peakFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    });
    peakFormatters.set(timeZone, formatter);
  }
  return formatter.format(new Date(iso));
}

/** Inclusive day count of a span, e.g. "3d". */
export function formatDuration(firstDate: string, lastDate: string) {
  const days = Math.round(
    (Date.parse(`${lastDate}T00:00:00Z`) - Date.parse(`${firstDate}T00:00:00Z`)) / 86_400_000,
  ) + 1;
  return `${days}d`;
}

/** "March 3-5, 2026" / "March 30 – April 2, 2026" — the span's date bounds. */
export function formatDateRange(firstDate: string, lastDate: string) {
  const first = new Date(`${firstDate}T00:00:00Z`);
  const last = new Date(`${lastDate}T00:00:00Z`);

  if (firstDate === lastDate) return MONTH_DAY_YEAR_FMT.format(first);

  const sameYear = first.getUTCFullYear() === last.getUTCFullYear();
  const sameMonth = sameYear && first.getUTCMonth() === last.getUTCMonth();

  if (sameMonth) return `${MONTH_DAY_FMT.format(first)}-${last.getUTCDate()}, ${last.getUTCFullYear()}`;
  if (sameYear) return `${MONTH_DAY_FMT.format(first)} – ${MONTH_DAY_YEAR_FMT.format(last)}`;
  return `${MONTH_DAY_YEAR_FMT.format(first)} – ${MONTH_DAY_YEAR_FMT.format(last)}`;
}
