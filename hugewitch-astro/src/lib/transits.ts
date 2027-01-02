import { signOf } from './astrology';

export interface TransitHit {
  when_utc: string;
  transit: string;
  natal: string;
  aspect: string;
  orb_diff: number;
  is_retrograde: boolean;
  /** The natal/second body's retrograde flag (natal chart retro, or the second transiting body's motion). */
  natal_retrograde?: boolean;
  is_combust: boolean;
  natal_house: number;
  speed?: number; // degrees/day of transit planet
}

export interface TransitSpan {
  transit: string;
  natal: string;
  aspect: string;
  natalHouse: number;
  firstDate: string;
  lastDate: string;
  firstUtc: string;
  lastUtc: string;
  peakUtc: string;           // exact peak timestamp (interpolated) or closest hit
  peakOrb: number;           // orb at peak (0 if zero crossing, else closest orb_diff)
  maxOrb: number;            // max |orb_diff| in this span
  speed: number;             // transit planet speed (°/day)
  /** Zodiac sign of the transiting body at the peak. Absent when the
   *  positions series did not cover the span. */
  sign?: string;
  closest: TransitHit & { date: string };
}

/** One body's position series, structure of arrays (Starluck `/positions`). */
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

export interface TransitFilters {
  transit: Set<string>;
  natal: Set<string>;
  aspect: Set<string>;
}

const DAY_MS = 86_400_000;

/**
 * A transiting body aspecting its own natal position (Sun trine Sun) is a
 * calendar marker, not a transit. Every view drops these.
 */
export function isSameBody(hit: { transit: string; natal: string }): boolean {
  return hit.transit === hit.natal;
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
 * Label each span with the transiting body's sign at its peak. Starluck's
 * forecast hits carry no longitude, so the sign comes from the positions
 * series. Spans whose body is missing from the series keep no sign.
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

/** Interpolate exact peak time between two hits where orb crosses zero */
function interpolatePeak(a: TransitHit, b: TransitHit): string {
  const t = a.orb_diff / (a.orb_diff - b.orb_diff); // 0..1 between a and b
  const peakMs = new Date(a.when_utc).getTime() + t * (new Date(b.when_utc).getTime() - new Date(a.when_utc).getTime());
  return new Date(peakMs).toISOString();
}

export function groupTransits(
  hits: TransitHit[],
  timeZone: string,
  include: (hit: TransitHit) => boolean,
  maxOrbDeg: number = 3
): TransitSpan[] {
  const toDate = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const byType = new Map<string, (TransitHit & { date: string })[]>();

  // Group by transit/aspect/natal. The orb filter is applied after sorting so
  // the samples that bracket a sign crossing can be kept even when the orb
  // limit is tighter than the hourly sample step.
  for (const hit of hits) {
    if (!include(hit)) continue;
    const key = `${hit.transit}|${hit.aspect}|${hit.natal}`;
    const list = byType.get(key) ?? [];
    list.push({ ...hit, date: toDate.format(new Date(hit.when_utc)) });
    byType.set(key, list);
  }

  const spans: TransitSpan[] = [];
  for (const list of byType.values()) {
    list.sort((a, b) => new Date(a.when_utc).getTime() - new Date(b.when_utc).getTime());

    // Keep the samples that bracket a sign crossing (the peak) even when the
    // orb limit is tighter than the hourly sample step; otherwise a tight orb
    // would drop the peak and the span would disappear.
    const keep = new Set<number>();
    for (let i = 0; i < list.length - 1; i++) {
      if (list[i].orb_diff * list[i + 1].orb_diff < 0) {
        keep.add(i);
        keep.add(i + 1);
      }
    }
    const kept = list.filter((hit, i) => Math.abs(hit.orb_diff) <= maxOrbDeg || keep.has(i));

    // Group same-day and consecutive-day hits into continuous spans
    const groups: (TransitHit & { date: string })[][] = [];
    for (const hit of kept) {
      const prevGroup = groups[groups.length - 1];
      const prevDate = prevGroup?.[prevGroup.length - 1].date;
      if (prevGroup && (hit.date === prevDate || hit.date === addDays(prevDate, 1))) {
        prevGroup.push(hit);
      } else {
        groups.push([hit]);
      }
    }

    // Compute peak, bounds, and closest hit independently for each span
    for (const group of groups) {
      let closest = group[0];
      let maxOrb = Math.abs(group[0].orb_diff);

      for (const hit of group) {
        maxOrb = Math.max(maxOrb, Math.abs(hit.orb_diff));
        if (Math.abs(hit.orb_diff) < Math.abs(closest.orb_diff)) {
          closest = hit;
        }
      }

      let peakUtc = closest.when_utc;
      let peakOrb = closest.orb_diff;
      if (closest.orb_diff !== 0) {
        for (let i = 0; i < group.length - 1; i++) {
          const a = group[i];
          const b = group[i + 1];
          if (a.orb_diff * b.orb_diff < 0) {
            peakUtc = interpolatePeak(a, b);
            peakOrb = 0;
            break;
          }
        }
      }

      spans.push({
        transit: closest.transit,
        natal: closest.natal,
        aspect: closest.aspect,
        natalHouse: closest.natal_house,
        firstDate: group[0].date,
        lastDate: group[group.length - 1].date,
        firstUtc: group[0].when_utc,
        lastUtc: group[group.length - 1].when_utc,
        peakUtc,
        peakOrb,
        maxOrb,
        speed: closest.speed ?? group[0].speed ?? 1,
        closest,
      });
    }
  }
  return spans;
}