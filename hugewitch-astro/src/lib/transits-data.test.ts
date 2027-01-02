import { describe, it, expect } from 'vitest';
import { groupByAspect, groupByPlanet, parseTransitSearchParams, parseTransitsParams, sortByPeak } from './transits-data';
import { DEFAULT_SPAN_MONTHS, MAX_ORB, MAX_SPAN_MONTHS } from './transit-config';
import type { TransitSpan } from './transits';

function span(overrides: Partial<TransitSpan> = {}): TransitSpan {
  return {
    transit: 'Saturn',
    natal: 'Moon',
    aspect: 'trine',
    natalHouse: 'Fourth_House',
    firstDate: '2026-03-03',
    lastDate: '2026-03-05',
    firstUtc: '2026-03-03T00:00:00Z',
    lastUtc: '2026-03-05T00:00:00Z',
    peakUtc: '2026-03-04T12:00:00Z',
    peakOrb: 0,
    speed: 0.1,
    closest: {
      p1_name: 'Saturn',
      p2_name: 'Moon',
      aspect: 'trine',
      applying_start: null,
      exact_moment: '2026-03-04T12:00:00Z',
      separating_end: null,
      min_orb: 0,
      orb_rate: null,
      is_retrograde: false,
      natal_retrograde: false,
      is_combust: false,
      natal_house: 'Fourth_House',
      speed: 0.1,
      clamped: false,
      date: '2026-03-04',
    },
    ...overrides,
  };
}

describe('groupByPlanet', () => {
  it('orders planets by the configured order', () => {
    const groups = groupByPlanet([span({ transit: 'Saturn' }), span({ transit: 'Sun' })]);
    expect(groups.map((group) => group.planet)).toEqual(['Sun', 'Saturn']);
  });

  it('appends bodies that are not in the configured order', () => {
    const groups = groupByPlanet([span({ transit: 'Ceres' })]);
    expect(groups.map((group) => group.planet)).toEqual(['Ceres']);
  });

  it('keeps every span of a planet together', () => {
    const groups = groupByPlanet([
      span({ transit: 'Saturn', natal: 'Moon' }),
      span({ transit: 'Sun' }),
      span({ transit: 'Saturn', natal: 'Mars' }),
    ]);
    expect(groups.find((group) => group.planet === 'Saturn')?.spans).toHaveLength(2);
  });
});

describe('groupByAspect', () => {
  it('groups by aspect and natal point, keeping the passes separate', () => {
    const groups = groupByAspect([
      span({ natal: 'Moon' }),
      span({ natal: 'Moon' }),
      span({ natal: 'Mars' }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ aspect: 'trine', natal: 'Moon' });
    expect(groups[0].spans).toHaveLength(2);
    expect(groups[1]).toMatchObject({ aspect: 'trine', natal: 'Mars' });
  });
});

describe('parseTransitsParams', () => {
  const page = (search: string) => new URL(`http://localhost/?${search}`);
  const request = (search = '') => new URL(`http://localhost/fragments/transits?${search}`);

  it('falls back to the page URL HTMX sent', () => {
    const params = parseTransitsParams(request(), page('person=pb_a&date=2026-03-01T00:00:00Z&place=5128581'));
    expect(params.personId).toBe('pb_a');
    expect(params.instantUtc).toBe('2026-03-01T00:00:00Z');
    expect(params.placeId).toBe('5128581');
  });

  it('lets explicit request parameters override the page URL', () => {
    const params = parseTransitsParams(request('person=pb_b'), page('person=pb_a'));
    expect(params.personId).toBe('pb_b');
  });

  it('defaults the window and orb, and clamps out-of-range values', () => {
    expect(parseTransitsParams(request(), page('')).spanMonths).toBe(DEFAULT_SPAN_MONTHS);
    expect(parseTransitsParams(request(), page('')).orbLimit).toBe(MAX_ORB);
    expect(parseTransitsParams(request(), page('transit_span=99')).spanMonths).toBe(MAX_SPAN_MONTHS);
    expect(parseTransitsParams(request(), page('transit_span=0')).spanMonths).toBe(1);
    expect(parseTransitsParams(request(), page('transit_orb=9')).orbLimit).toBe(MAX_ORB);
    expect(parseTransitsParams(request(), page('transit_orb=-1')).orbLimit).toBe(0);
  });

  it('reads the open accordions and the filters', () => {
    const params = parseTransitsParams(request(), page('transit_open=Sun,Moon&transit_filters=natal:Sun,aspect:trine'));
    expect([...params.openPlanets]).toEqual(['Sun', 'Moon']);
    expect(params.filters.natal.Sun).toBe(true);
    expect(params.filters.natal.Moon).toBe(false);
    expect(params.filters.aspect.trine).toBe(true);
  });
});

describe('parseTransitSearchParams', () => {
  const page = (search: string) => new URL(`http://localhost/?${search}`);
  const request = (search = '') => new URL(`http://localhost/fragments/transit-search?${search}`);

  it('reads the observation from the shared parameters', () => {
    const params = parseTransitSearchParams(request(), page('person=pb_a&date=2026-03-01T00:00:00Z&place=5128581'));
    expect(params.personId).toBe('pb_a');
    expect(params.instantUtc).toBe('2026-03-01T00:00:00Z');
    expect(params.placeId).toBe('5128581');
  });

  it('reads the window, orb, filters and query from transit-search_*', () => {
    const params = parseTransitSearchParams(
      request(),
      page('transit-search_span=6&transit-search_orb=0.4&transit-search_filters=natal:Sun,aspect:trine&transit-search_q=leo'),
    );
    expect(params.spanMonths).toBe(6);
    expect(params.orbLimit).toBe(0.4);
    expect(params.filters.natal.Sun).toBe(true);
    expect(params.filters.aspect.trine).toBe(true);
    expect(params.query).toBe('leo');
  });

  it('ignores the Transits tab parameters', () => {
    const params = parseTransitSearchParams(request(), page('transit_span=9&transit_orb=0.2&transit_filters=natal:Sun'));
    expect(params.spanMonths).toBe(DEFAULT_SPAN_MONTHS);
    expect(params.orbLimit).toBe(MAX_ORB);
    expect(params.filters.natal.Sun).toBe(false);
  });

  it('clamps out-of-range values', () => {
    expect(parseTransitSearchParams(request(), page('transit-search_span=99')).spanMonths).toBe(MAX_SPAN_MONTHS);
    expect(parseTransitSearchParams(request(), page('transit-search_span=0')).spanMonths).toBe(1);
    expect(parseTransitSearchParams(request(), page('transit-search_orb=9')).orbLimit).toBe(MAX_ORB);
  });
});

describe('sortByPeak', () => {
  const span = (peakUtc: string) => ({ peakUtc } as TransitSpan);

  it('orders spans by peak, earliest first', () => {
    const sorted = sortByPeak([span('2026-03-05T00:00:00Z'), span('2026-03-01T00:00:00Z')]);
    expect(sorted.map((item) => item.peakUtc)).toEqual(['2026-03-01T00:00:00Z', '2026-03-05T00:00:00Z']);
  });

  it('does not mutate the input', () => {
    const input = [span('2026-03-05T00:00:00Z'), span('2026-03-01T00:00:00Z')];
    sortByPeak(input);
    expect(input[0].peakUtc).toBe('2026-03-05T00:00:00Z');
  });
});
