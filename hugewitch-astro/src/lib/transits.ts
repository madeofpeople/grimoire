export interface TransitHit {
  when_utc: string;
  transit: string;
  natal: string;
  aspect: string;
  orb_diff: number;
  is_retrograde: boolean;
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
  peakUtc: string;           // exact peak timestamp (interpolated)
  peakOrb: number;           // orb at peak (≈0)
  maxOrb: number;            // max orb in this span
  speed: number;             // transit planet speed (°/day)
  closest: TransitHit & { date: string };
}

export interface TransitFilters {
  transit: Set<string>;
  natal: Set<string>;
  aspect: Set<string>;
}

const DAY_MS = 86_400_000;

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

  // Filter by orb and group by transit/aspect/natal
  for (const hit of hits) {
    if (!include(hit)) continue;
    if (Math.abs(hit.orb_diff) > maxOrbDeg) continue; // orb filter
    const key = `${hit.transit}|${hit.aspect}|${hit.natal}`;
    const list = byType.get(key) ?? [];
    list.push({ ...hit, date: toDate.format(new Date(hit.when_utc)) });
    byType.set(key, list);
  }

  const spans: TransitSpan[] = [];
  for (const list of byType.values()) {
    list.sort((a, b) => new Date(a.when_utc).getTime() - new Date(b.when_utc).getTime());

    // Find exact peak via interpolation (orb crosses zero)
    let peakUtc = list[0].when_utc;
    let peakOrb = list[0].orb_diff;
    let maxOrb = Math.abs(list[0].orb_diff);
    let speed = list[0].speed ?? 1;

    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i], b = list[i + 1];
      maxOrb = Math.max(maxOrb, Math.abs(a.orb_diff), Math.abs(b.orb_diff));
      speed = a.speed ?? speed;

      // Interpolate peak where orb crosses zero
      if (a.orb_diff * b.orb_diff < 0) {
        peakUtc = interpolatePeak(a, b);
        peakOrb = 0;
      }
      // Fallback: step with min |orb_diff|
      if (Math.abs(a.orb_diff) < Math.abs(peakOrb)) {
        peakUtc = a.when_utc;
        peakOrb = a.orb_diff;
      }
    }
    // Check last element
    if (Math.abs(list[list.length - 1].orb_diff) < Math.abs(peakOrb)) {
      peakUtc = list[list.length - 1].when_utc;
      peakOrb = list[list.length - 1].orb_diff;
    }

    // Group consecutive days into spans
    let span: TransitSpan | undefined;
    for (const hit of list) {
      const hitDate = hit.date;
      if (span && hitDate === addDays(span.lastDate, 1)) {
        span.lastDate = hitDate;
        if (Math.abs(hit.orb_diff) < Math.abs(span.closest.orb_diff)) {
          span.closest = hit;
        }
      } else {
        span = {
          transit: hit.transit,
          natal: hit.natal,
          aspect: hit.aspect,
          natalHouse: hit.natal_house,
          firstDate: hitDate,
          lastDate: hitDate,
          peakUtc,
          peakOrb,
          maxOrb,
          speed,
          closest: hit,
        };
        spans.push(span);
      }
    }
  }
  return spans;
}