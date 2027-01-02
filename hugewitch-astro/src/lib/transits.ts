import { signOf } from './astrology';

/** One Kerykeion transit event, enriched by the sidecar. */
export interface TransitEvent {
  p1_name: string;
  p2_name: string;
  aspect: string;
  applying_start: string | null;
  exact_moment: string;
  separating_end: string | null;
  min_orb: number;
  orb_rate: number | null;
  is_retrograde: boolean;
  natal_retrograde: boolean;
  is_combust: boolean;
  natal_house: string | null;
  speed: number | null;
  clamped: boolean;
}

export interface TransitSpan {
  transit: string;
  natal: string;
  aspect: string;
  natalHouse: string | null;
  firstDate: string;
  lastDate: string;
  firstUtc: string;
  lastUtc: string;
  peakUtc: string;
  peakOrb: number;
  /** Zodiac sign of the transiting body at the peak. Absent when the
   *  positions series did not cover the span. */
  sign?: string;
  closest: TransitEvent & { date: string };
}

/** One body's position series, structure of arrays. */
export interface BodySeries {
  /** Epoch seconds, UTC. */
  t: number[];
  /** Longitude in degrees. */
  lon: number[];
  /** Longitude speed in degrees/day. */
  speed: number[];
}

export interface PositionsResponse {
  start_utc: string;
  end_utc: string;
  step_hours: number;
  bodies: Record<string, BodySeries>;
}

export interface StationEvent {
  body: string;
  when_utc: string;
  lon: number;
  station: 'retrograde' | 'direct';
  speed: number;
}

export interface StationsResponse {
  stations: StationEvent[];
}

const DAY_MS = 86_400_000;

/**
 * A transiting body aspecting its own natal position (Sun trine Sun) is a
 * calendar marker, not a transit. Every view drops these.
 */
export function isSameBody(event: { p1_name: string; p2_name: string }): boolean {
  return event.p1_name === event.p2_name;
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Longitude of a body at an instant, interpolated between the two samples that
 * bracket it. The series is sampled daily; the fastest body (the Moon) moves
 * ~13°/day, so the interpolation error is ~0.05° — far inside a 30° sign.
 */
export function longitudeAt(series: BodySeries, iso: string): number | null {
  const { t, lon } = series;
  if (t.length === 0 || lon.length !== t.length) return null;

  const target = Date.parse(iso) / 1000;
  if (!Number.isFinite(target)) return null;

  const last = t.length - 1;
  if (target <= t[0]) return lon[0];
  if (target >= t[last]) return lon[last];

  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t[mid] <= target) lo = mid;
    else hi = mid;
  }

  const step = t[hi] - t[lo];
  if (step <= 0) return lon[lo];

  // Unwrap the 0/360 crossing so the interpolation stays linear.
  let delta = lon[hi] - lon[lo];
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;

  return (((lon[lo] + (delta * (target - t[lo])) / step) % 360) + 360) % 360;
}

/**
 * Label each span with the transiting body's sign at its peak. Forecast events
 * carry no longitude, so the sign comes from the positions series. Spans whose
 * body is missing from the series keep no sign.
 */
export function attachSigns(
  spans: TransitSpan[],
  positions: PositionsResponse | null | undefined,
): TransitSpan[] {
  if (!positions) return spans;

  return spans.map((span) => {
    const series = positions.bodies[span.transit];
    if (!series) return span;
    const lon = longitudeAt(series, span.peakUtc);
    return lon === null ? span : { ...span, sign: signOf(lon) };
  });
}

/**
 * Turn Kerykeion transit events into display spans. Each event is one pass:
 * `applying_start`/`separating_end` are the orb-window bounds, `exact_moment`
 * is the peak, and `min_orb` is the orb at the peak.
 */
export function groupTransits(
  events: TransitEvent[],
  timeZone: string,
  include: (event: TransitEvent) => boolean,
  maxOrbDeg: number = 3,
): TransitSpan[] {
  const toDate = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const spans: TransitSpan[] = [];

  for (const event of events) {
    if (!include(event)) continue;
    if (event.min_orb > maxOrbDeg) continue;

    const firstUtc = event.applying_start ?? event.exact_moment;
    const lastUtc = event.separating_end ?? event.exact_moment;
    const peakDate = toDate.format(new Date(event.exact_moment));

    spans.push({
      transit: event.p1_name,
      natal: event.p2_name,
      aspect: event.aspect,
      natalHouse: event.natal_house,
      firstDate: toDate.format(new Date(firstUtc)),
      lastDate: toDate.format(new Date(lastUtc)),
      firstUtc,
      lastUtc,
      peakUtc: event.exact_moment,
      peakOrb: event.min_orb,
      closest: { ...event, date: peakDate },
    });
  }
  return spans;
}
