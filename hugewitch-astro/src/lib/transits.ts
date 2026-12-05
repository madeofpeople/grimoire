export interface TransitHit {
  when_utc: string;
  transit: string;
  natal: string;
  aspect: string;
  orb_diff: number;
  is_retrograde: boolean;
  is_combust: boolean;
  natal_house: number;
}

export interface TransitSpan {
  transit: string;
  natal: string;
  aspect: string;
  natalHouse: number;
  firstDate: string;
  lastDate: string;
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

export function groupTransits(hits: TransitHit[], timeZone: string, include: (hit: TransitHit) => boolean): TransitSpan[] {
  const toDate = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const byType = new Map<string, (TransitHit & { date: string })[]>();

  for (const hit of hits) {
    if (!include(hit)) continue;
    const key = `${hit.transit}|${hit.aspect}|${hit.natal}`;
    const list = byType.get(key) ?? [];
    list.push({ ...hit, date: toDate.format(new Date(hit.when_utc)) });
    byType.set(key, list);
  }

  const spans: TransitSpan[] = [];
  for (const list of byType.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    let span: TransitSpan | undefined;
    for (const hit of list) {
      if (span && hit.date === addDays(span.lastDate, 1)) {
        span.lastDate = hit.date;
        if (hit.orb_diff < span.closest.orb_diff) span.closest = hit;
      } else {
        span = { transit: hit.transit, natal: hit.natal, aspect: hit.aspect, natalHouse: hit.natal_house, firstDate: hit.date, lastDate: hit.date, closest: hit };
        spans.push(span);
      }
    }
  }
  return spans;
}
