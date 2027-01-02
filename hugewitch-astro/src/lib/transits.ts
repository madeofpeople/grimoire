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
  closest: TransitHit & { date: string };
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