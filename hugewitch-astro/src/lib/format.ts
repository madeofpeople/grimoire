// Shared display formatting for transit data (client and server).

export function formatDegree(value: number) {
  const totalMinutes = Math.round(value * 60);
  return `${Math.floor(totalMinutes / 60)}°${String(totalMinutes % 60).padStart(2, '0')}′`;
}

export function formatDisplayDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

// "Saturn ℞ trine Sun" — retrograde is marked, direct is implied.
export function transitLabel(transit: string, aspect: string, natal: string, retrograde: boolean) {
  return `${transit}${retrograde ? ' ℞' : ''} ${aspect} ${natal}`;
}

/** Peak instant of a transit span, in the observation place's timezone. */
export function formatPeak(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso));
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
  const monthDay = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  const monthDayYear = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

  if (firstDate === lastDate) return monthDayYear.format(first);

  const sameYear = first.getUTCFullYear() === last.getUTCFullYear();
  const sameMonth = sameYear && first.getUTCMonth() === last.getUTCMonth();

  if (sameMonth) return `${monthDay.format(first)}-${last.getUTCDate()}, ${last.getUTCFullYear()}`;
  if (sameYear) return `${monthDay.format(first)} – ${monthDayYear.format(last)}`;
  return `${monthDayYear.format(first)} – ${monthDayYear.format(last)}`;
}
