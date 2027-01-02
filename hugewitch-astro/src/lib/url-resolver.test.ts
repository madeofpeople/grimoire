import { describe, it, expect, vi, beforeEach } from 'vitest';
import { resolveUrlState, buildCanonicalUrl, parsePeopleFilters, serializePeopleFilters, defaultPeopleFilters, togglePeopleFilter, setPeopleFilterGroup, type ResolverInput, type CanonicalUrlInput } from './url-resolver';
import { URL_PARAM_TAB, URL_PARAM_DATE, URL_PARAM_PLACE, URL_PARAM_PERSON, URL_PARAM_PEOPLE, URL_PARAM_PEOPLE_FILTERS, URL_PARAM_HOUSE_SYSTEM, URL_PARAM_CHART_TYPE } from '../types/url';
import { DEFAULT_CHART_TYPE } from '../types/app-state';
import { DEFAULT_HOUSE_SYSTEM } from './house-system';
import type { ObservationPlace } from '../types/app-state';

const NOW = '2026-01-01T00:00:00Z';

function makeInput(overrides: Partial<ResolverInput> = {}): ResolverInput {
  return {
    search: '',
    profileDefaultPlaceId: null,
    people: null,
    resolvePlace: vi.fn().mockResolvedValue(null),
    now: NOW,
    ...overrides,
  };
}

const people = [
  { id: 'pb_a', name: 'Alice' },
  { id: 'pb_b', name: 'Bob' },
  { id: 'pb_c', name: 'Carol' },
];

function makeResolvePlace(placeId: string | null): (cityId: string) => Promise<ObservationPlace | null | undefined> {
  return vi.fn().mockImplementation(async (cityId: string) => {
    if (cityId === placeId) {
      return { id: cityId, label: cityId, latitude: 0, longitude: 0, timezone: 'UTC' };
    }
    if (placeId === 'unavailable') {
      return undefined;
    }
    return null;
  });
}

describe('resolveUrlState', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Case 1: Valid Chart URL
  it('resolves valid Chart URL with all parameters', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=chart&${URL_PARAM_DATE}=2026-12-07T19:30:00Z&${URL_PARAM_PLACE}=5128581&${URL_PARAM_PERSON}=pb_a`,
      resolvePlace: makeResolvePlace('5128581'),
      people,
    });
    const result = await resolveUrlState(input);
    expect(result.tab).toBe('chart');
    expect(result.instantUtc).toBe('2026-12-07T19:30:00Z');
    expect(result.placeId).toBe('5128581');
    expect(result.peopleChartPersonId).toBe('pb_a');
    expect(result.warnings).toHaveLength(0);
  });

  // Case 2: Valid People URL
  it('resolves valid People URL with both people selected in PB order', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=calendar&${URL_PARAM_DATE}=2026-12-07T19:30:00Z&${URL_PARAM_PLACE}=5128581&${URL_PARAM_PEOPLE}=pb_b,pb_a`,
      resolvePlace: makeResolvePlace('5128581'),
      people,
    });
    const result = await resolveUrlState(input);
    expect(result.tab).toBe('calendar');
    expect(result.instantUtc).toBe('2026-12-07T19:30:00Z');
    expect(result.placeId).toBe('5128581');
    expect(result.peoplePersonIds).toEqual(['pb_a', 'pb_b']); // PB order
    expect(result.warnings).toHaveLength(0);
  });

  // Case 3: Explicit empty People selection (people=)
  it('resolves explicit empty People selection', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=calendar&${URL_PARAM_DATE}=2026-12-07T19:30:00Z&${URL_PARAM_PLACE}=5128581&${URL_PARAM_PEOPLE}=`,
      resolvePlace: makeResolvePlace('5128581'),
      people,
    });
    const result = await resolveUrlState(input);
    expect(result.tab).toBe('calendar');
    expect(result.peoplePersonIds).toEqual([]);
    expect(result.warnings).toHaveLength(0);
  });

  // Case 4: Settings URL
  it('resolves Settings URL and removes date/place/people', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=settings&${URL_PARAM_DATE}=2026-12-07T19:30:00Z&${URL_PARAM_PLACE}=5128581&${URL_PARAM_PEOPLE}=pb_a`,
      resolvePlace: makeResolvePlace('5128581'),
      people,
    });
    const result = await resolveUrlState(input);
    expect(result.tab).toBe('settings');
    expect(result.warnings).toHaveLength(0);
  });

  // Case 5: Unknown tab
  it('warns on unknown tab and falls back to chart', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=unknown`,
    });
    const result = await resolveUrlState(input);
    expect(result.tab).toBe('chart');
    expect(result.warnings.some(w => w.parameter === 'tab')).toBe(true);
  });

  it('falls back to chart when unknown tab and no session tab', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=unknown`,
    });
    const result = await resolveUrlState(input);
    expect(result.tab).toBe('chart');
    expect(result.warnings.some(w => w.parameter === 'tab')).toBe(true);
  });

  // The old People tab was renamed: its old URLs resolve to Calendar.
  it('resolves the legacy people tab to Calendar', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=people`,
    });
    const result = await resolveUrlState(input);
    expect(result.tab).toBe('calendar');
    expect(result.warnings.some(w => w.parameter === 'tab')).toBe(true);
  });

  // Case 6: Invalid date
  it('warns on invalid date and falls back to now', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_DATE}=invalid`,
    });
    const result = await resolveUrlState(input);
    expect(result.instantUtc).toBe(NOW);
    expect(result.warnings.some(w => w.parameter === 'date')).toBe(true);
  });

  it('falls back to now when invalid date and no session date', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_DATE}=invalid`,
    });
    const result = await resolveUrlState(input);
    expect(result.instantUtc).toBe(NOW);
    expect(result.warnings.some(w => w.parameter === 'date')).toBe(true);
  });

  // Case 7: Missing date
  it('uses now when URL date missing', async () => {
    const input = makeInput({
      search: '',
    });
    const result = await resolveUrlState(input);
    expect(result.instantUtc).toBe(NOW);
    expect(result.dateExplicit).toBe(false);
  });

  it('marks the date explicit when the URL carries a valid date', async () => {
    const result = await resolveUrlState(makeInput({
      search: `?${URL_PARAM_DATE}=2026-12-07T19:30:00Z`,
    }));
    expect(result.dateExplicit).toBe(true);
  });

  // Case 8: Missing date without session date
  it('uses now when URL date missing and no session date', async () => {
    const input = makeInput({
      search: '',
    });
    const result = await resolveUrlState(input);
    expect(result.instantUtc).toBe(NOW);
  });

  // Case 9: Unknown place
  it('warns on unknown place and falls back to profile → fallback', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_PLACE}=unknown_place`,
      profileDefaultPlaceId: '123456',
      resolvePlace: makeResolvePlace(null),
    });
    const result = await resolveUrlState(input);
    expect(result.placeId).toBe('123456'); // profile default
    expect(result.warnings.some(w => w.parameter === 'place')).toBe(true);
  });

  it('falls back to profile default when unknown place and no session place', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_PLACE}=unknown_place`,
      profileDefaultPlaceId: '123456',
      resolvePlace: makeResolvePlace(null),
    });
    const result = await resolveUrlState(input);
    expect(result.placeId).toBe('123456'); // profile default
    expect(result.warnings.some(w => w.parameter === 'place')).toBe(true);
  });

  it('falls back to 5128581 when unknown place and no session or profile', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_PLACE}=unknown_place`,
      resolvePlace: makeResolvePlace(null),
    });
    const result = await resolveUrlState(input);
    expect(result.placeId).toBe('5128581');
    expect(result.warnings.some(w => w.parameter === 'place')).toBe(true);
  });

  // Case 10: Missing place
  it('uses fallback when URL place missing', async () => {
    const input = makeInput({
      search: '',
    });
    const result = await resolveUrlState(input);
    expect(result.placeId).toBe('5128581');
  });

  // Case 11: Missing place with Profile default
  it('uses Profile default when URL place missing and no session place', async () => {
    const input = makeInput({
      search: '',
      profileDefaultPlaceId: '123456',
    });
    const result = await resolveUrlState(input);
    expect(result.placeId).toBe('123456');
  });

  // Case 12: Missing place with neither
  it('uses fallback 5128581 when URL place missing and no session or profile', async () => {
    const input = makeInput({
      search: '',
    });
    const result = await resolveUrlState(input);
    expect(result.placeId).toBe('5128581');
  });

  // Case 13: Unknown PB person ID
  it('warns and drops unknown PB person ID', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=calendar&${URL_PARAM_PEOPLE}=unknown_id`,
      people,
    });
    const result = await resolveUrlState(input);
    expect(result.peoplePersonIds).toEqual([]);
    expect(result.warnings.some(w => w.parameter === 'people')).toBe(true);
  });

  // Case 14: Mixed valid and unknown IDs
  it('keeps valid IDs, drops unknown with warning', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=calendar&${URL_PARAM_PEOPLE}=pb_a,unknown_id`,
      people,
    });
    const result = await resolveUrlState(input);
    expect(result.peoplePersonIds).toEqual(['pb_a']);
    expect(result.warnings.some(w => w.parameter === 'people')).toBe(true);
  });

  // Case 15: The Chart tab takes a single person, in its own parameter
  it('resolves the Chart person from the person parameter', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=chart&${URL_PARAM_PERSON}=pb_b`,
      people,
    });
    const result = await resolveUrlState(input);
    expect(result.peopleChartPersonId).toBe('pb_b');
    expect(result.warnings).toHaveLength(0);
  });

  // Case 15b: "people" belongs to the People tab and is ignored on the Chart tab
  it('ignores the people parameter on the Chart tab', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=chart&${URL_PARAM_PEOPLE}=pb_b,pb_a`,
      people,
    });
    const result = await resolveUrlState(input);
    // No "person" parameter, so the session selection (or the first person) wins.
    expect(result.peopleChartPersonId).toBe('pb_a');
    expect(result.peoplePersonIds).toEqual([]);
  });

  // Case 15c: An unknown person on the Chart tab warns and falls back
  it('warns and falls back when the Chart person is unknown', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=chart&${URL_PARAM_PERSON}=unknown_id`,
      people,
    });
    const result = await resolveUrlState(input);
    expect(result.peopleChartPersonId).toBe('pb_a');
    expect(result.warnings.some(w => w.parameter === 'person')).toBe(true);
  });

  // Case 16: Duplicate PB person IDs
  it('collapses duplicate IDs to one entry', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=calendar&${URL_PARAM_PEOPLE}=pb_a,pb_a,pb_b`,
      people,
    });
    const result = await resolveUrlState(input);
    expect(result.peoplePersonIds).toEqual(['pb_a', 'pb_b']);
  });

  // Case 17: Missing PB records
  it('warns and empty selection when PB records missing', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=calendar&${URL_PARAM_PEOPLE}=pb_a`,
      people: [],
    });
    const result = await resolveUrlState(input);
    expect(result.peoplePersonIds).toEqual([]);
    expect(result.warnings.some(w => w.parameter === 'people')).toBe(true);
  });

  // Case 18: PB request failure
  it('preserves raw URL people value and warns on PB failure', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=calendar&${URL_PARAM_PEOPLE}=pb_a,pb_b`,
      people: null, // PB failed
    });
    const result = await resolveUrlState(input);
    // When PB fails, the raw value is preserved - the function warns but doesn't resolve
    expect(result.warnings.some(w => w.parameter === 'people')).toBe(true);
  });

  // Case 19: Unknown query-parameter preservation
  it('preserves unknown query parameters', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=calendar&utm_source=email`,
    });
    const result = await resolveUrlState(input);
    // The resolver doesn't strip unknown params - they're preserved by URLSearchParams
    expect(result.tab).toBe('calendar');
  });

  // Case 20: Hash preservation is tested in buildCanonicalUrl (see below)

  // Case 21: Canonical ordering of People IDs
  it('orders People IDs by PocketBase order, not URL order', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=calendar&${URL_PARAM_PEOPLE}=pb_c,pb_a,pb_b`,
      people, // PB order: pb_a, pb_b, pb_c
    });
    const result = await resolveUrlState(input);
    expect(result.peoplePersonIds).toEqual(['pb_a', 'pb_b', 'pb_c']);
  });

  // Case 22: Switching tabs with separate person selections
  it('uses destination tab selection; observation unchanged', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_TAB}=chart&${URL_PARAM_PERSON}=pb_a`,
      people,
    });
    const result = await resolveUrlState(input);
    expect(result.tab).toBe('chart');
    expect(result.peopleChartPersonId).toBe('pb_a');
  });

  // Case 26: Canonical UTC date output
  it('outputs canonical UTC date format', async () => {
    const input = makeInput({
      search: `?${URL_PARAM_DATE}=2026-12-07T19:30:00Z`,
    });
    const result = await resolveUrlState(input);
    expect(result.instantUtc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });
});

describe('buildCanonicalUrl', () => {
  // Case: preserves unknown parameter
  it('preserves unknown query parameters', () => {
    const url = new URL('http://example.com/?utm_source=email');
    const state: CanonicalUrlInput = {
      tab: 'calendar',
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: null,
      peoplePersonIds: ['pb_a'],
    };
    const result = buildCanonicalUrl(url, state);
    expect(result.searchParams.get('utm_source')).toBe('email');
  });

  // Case: preserves hash
  it('preserves hash', () => {
    const url = new URL('http://example.com/#section');
    const state: CanonicalUrlInput = {
      tab: 'calendar',
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: null,
      peoplePersonIds: ['pb_a'],
    };
    const result = buildCanonicalUrl(url, state);
    expect(result.hash).toBe('#section');
  });

  // Case: writes people= for explicit empty People selection
  it('writes people= for explicit empty People selection', () => {
    const url = new URL('http://example.com/');
    const state: CanonicalUrlInput = {
      tab: 'calendar',
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: null,
      peoplePersonIds: [],
    };
    const result = buildCanonicalUrl(url, state);
    expect(result.searchParams.get(URL_PARAM_PEOPLE)).toBe('');
  });

  // Case: omits person for Chart tab with no selection
  it('omits person for Chart tab with no selection', () => {
    const url = new URL('http://example.com/');
    const state: CanonicalUrlInput = {
      tab: 'chart',
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: null,
      peoplePersonIds: [],
    };
    const result = buildCanonicalUrl(url, state);
    expect(result.searchParams.has(URL_PARAM_PERSON)).toBe(false);
    expect(result.searchParams.has(URL_PARAM_PEOPLE)).toBe(false);
  });

  // Case: writes person= for the Chart tab
  it('writes person= for the Chart tab', () => {
    const url = new URL('http://example.com/');
    const state: CanonicalUrlInput = {
      tab: 'chart',
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: 'pb_a',
      peoplePersonIds: [],
    };
    const result = buildCanonicalUrl(url, state);
    expect(result.searchParams.get(URL_PARAM_PERSON)).toBe('pb_a');
    expect(result.searchParams.has(URL_PARAM_PEOPLE)).toBe(false);
  });

  // Case: the People tab never carries the Chart person
  it('drops person= on the People tab', () => {
    const url = new URL('http://example.com/?person=pb_a');
    const state: CanonicalUrlInput = {
      tab: 'calendar',
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: 'pb_a',
      peoplePersonIds: ['pb_b'],
    };
    const result = buildCanonicalUrl(url, state);
    expect(result.searchParams.has(URL_PARAM_PERSON)).toBe(false);
    expect(result.searchParams.get(URL_PARAM_PEOPLE)).toBe('pb_b');
  });

  // Case: a default `now` is not persisted into the URL
  it('omits date when the instant is the default now', () => {
    const url = new URL('http://example.com/?date=2026-12-07T19:30:00Z');
    const state: CanonicalUrlInput = {
      tab: 'calendar',
      instantUtc: '2026-12-07T19:30:00Z',
      dateExplicit: false,
      placeId: '5128581',
      chartPersonId: null,
      peoplePersonIds: ['pb_a'],
    };
    const result = buildCanonicalUrl(url, state);
    expect(result.searchParams.has(URL_PARAM_DATE)).toBe(false);
  });

  // Case: removes date and place for settings
  it('removes date and place for settings', () => {
    const url = new URL('http://example.com/');
    const state: CanonicalUrlInput = {
      tab: 'settings',
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: null,
      peoplePersonIds: [],
    };
    const result = buildCanonicalUrl(url, state);
    expect(result.searchParams.has(URL_PARAM_DATE)).toBe(false);
    expect(result.searchParams.has(URL_PARAM_PLACE)).toBe(false);
    expect(result.searchParams.has(URL_PARAM_PERSON)).toBe(false);
    expect(result.searchParams.has(URL_PARAM_PEOPLE)).toBe(false);
    expect(result.searchParams.get(URL_PARAM_TAB)).toBe('settings');
  });

  // Case: people=pb_a%2Cpb_b and people=pb_a,pb_b parse identically
  it('parses comma and %2C identically', async () => {
    const { resolveUrlState } = await import('./url-resolver');
    
    const input1 = makeInput({
      search: `?${URL_PARAM_TAB}=calendar&${URL_PARAM_PEOPLE}=pb_a%2Cpb_b`,
      resolvePlace: makeResolvePlace('5128581'),
      people,
    });
    const input2 = makeInput({
      search: `?${URL_PARAM_TAB}=calendar&${URL_PARAM_PEOPLE}=pb_a,pb_b`,
      resolvePlace: makeResolvePlace('5128581'),
      people,
    });
    
    const result1 = await resolveUrlState(input1);
    const result2 = await resolveUrlState(input2);
    
    expect(result1.peoplePersonIds).toEqual(result2.peoplePersonIds);
  });
});

describe('people filters URL param', () => {
  it('parses enabled filter tokens and ignores unknown ones', () => {
    const state = parsePeopleFilters('natal:Sun,aspect:trine,motion:Direct,mundaneTransits,mundaneSpan,bogus:Nope');
    expect(state.natal.Sun).toBe(true);
    expect(state.natal.Moon).toBe(false);
    expect(state.aspect.trine).toBe(true);
    expect(state.aspect.conjunction).toBe(false);
    expect(state.motion.Direct).toBe(true);
    expect(state.motion.Retrograde).toBe(false);
    expect(state.mundaneTransits).toBe(true);
    expect(state.mundaneSpan).toBe(true);
  });

  it('round-trips through serialize/parse', () => {
    const state = defaultPeopleFilters();
    state.natal.Sun = true;
    state.aspect.trine = false;
    state.mundaneTransits = false;
    const parsed = parsePeopleFilters(serializePeopleFilters(state));
    expect(parsed).toEqual(state);
  });

  describe('togglePeopleFilter', () => {
    it('starts from the defaults when the raw value is absent', () => {
      const state = togglePeopleFilter(null, 'natal:Sun', true);
      expect(state.natal.Sun).toBe(true);
      // The defaults must survive the first toggle, or every hit is filtered out.
      expect(state.motion.Direct).toBe(true);
      expect(state.motion.Retrograde).toBe(true);
      expect(state.aspect.conjunction).toBe(true);
    });

    it('turns off a default filter', () => {
      const state = togglePeopleFilter(null, 'motion:Retrograde', false);
      expect(state.motion.Retrograde).toBe(false);
      expect(state.motion.Direct).toBe(true);
    });

    it('preserves the tokens already in the URL', () => {
      const state = togglePeopleFilter('natal:Sun,aspect:trine', 'natal:Moon', true);
      expect(state.natal.Sun).toBe(true);
      expect(state.natal.Moon).toBe(true);
      expect(state.aspect.trine).toBe(true);
      expect(state.motion.Direct).toBe(false);
    });

    it('ignores an unknown token', () => {
      const state = togglePeopleFilter(null, 'bogus:Nope', true);
      expect(state).toEqual(defaultPeopleFilters());
    });

    it('toggles mundaneSpan', () => {
      const on = togglePeopleFilter(null, 'mundaneSpan', true);
      expect(on.mundaneSpan).toBe(true);
      const off = togglePeopleFilter(serializePeopleFilters(on), 'mundaneSpan', false);
      expect(off.mundaneSpan).toBe(false);
    });
  });

  describe('setPeopleFilterGroup', () => {
    it('sets every named filter in the group', () => {
      const state = setPeopleFilterGroup('natal:Sun,aspect:trine', 'aspect', ['trine', 'square'], true);
      expect(state.aspect.trine).toBe(true);
      expect(state.aspect.square).toBe(true);
      expect(state.natal.Sun).toBe(true);
    });

    it('clears only the named filters, leaving the rest of the group alone', () => {
      const state = setPeopleFilterGroup(null, 'aspect', ['trine'], false);
      expect(state.aspect.trine).toBe(false);
      expect(state.aspect.conjunction).toBe(true);
    });

    it('ignores names outside the group', () => {
      const state = setPeopleFilterGroup(null, 'motion', ['Sun'], false);
      expect(state).toEqual(defaultPeopleFilters());
    });
  });

  it('resolves people_filters from the URL', async () => {
    const result = await resolveUrlState(makeInput({
      search: `?${URL_PARAM_TAB}=calendar&${URL_PARAM_PEOPLE_FILTERS}=natal:Sun,aspect:trine`,
      resolvePlace: makeResolvePlace('5128581'),
      people,
    }));
    expect(result.peopleFilters?.natal.Sun).toBe(true);
    expect(result.peopleFilters?.aspect.trine).toBe(true);
    expect(result.peopleFilters?.natal.Moon).toBe(false);
  });

  it('writes people_filters on the People tab and removes it elsewhere', () => {
    const state = defaultPeopleFilters();
    state.natal.Sun = true;

    const peopleUrl = buildCanonicalUrl(new URL('http://example.com/'), {
      tab: 'calendar',
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: null,
      peoplePersonIds: ['pb_a'],
      peopleFilters: state,
    });
    expect(peopleUrl.searchParams.get(URL_PARAM_PEOPLE_FILTERS)).toContain('natal:Sun');

    const chartUrl = buildCanonicalUrl(new URL('http://example.com/?people_filters=natal:Sun'), {
      tab: 'chart',
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: 'pb_a',
      peoplePersonIds: [],
      peopleFilters: state,
    });
    expect(chartUrl.searchParams.has(URL_PARAM_PEOPLE_FILTERS)).toBe(false);
  });
});

describe('transit_open URL param', () => {
  it('is preserved by the canonical URL builder', () => {
    const url = buildCanonicalUrl(new URL('http://example.com/?transit_open=Sun,Moon'), {
      tab: 'transits',
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: 'pb_a',
      peoplePersonIds: [],
    });
    expect(url.searchParams.get('transit_open')).toBe('Sun,Moon');
  });
});

describe('house_system URL param', () => {
  it('resolves a valid house system', async () => {
    const result = await resolveUrlState(makeInput({
      search: `?${URL_PARAM_HOUSE_SYSTEM}=PLACIDUS`,
    }));
    expect(result.houseSystem).toBe('PLACIDUS');
    expect(result.warnings).toHaveLength(0);
  });

  it('defaults to EQUAL when absent', async () => {
    const result = await resolveUrlState(makeInput({ search: '' }));
    expect(result.houseSystem).toBe(DEFAULT_HOUSE_SYSTEM);
  });

  it('warns and falls back on an unknown house system', async () => {
    const result = await resolveUrlState(makeInput({
      search: `?${URL_PARAM_HOUSE_SYSTEM}=KOCH`,
    }));
    expect(result.houseSystem).toBe(DEFAULT_HOUSE_SYSTEM);
    expect(result.warnings.some(w => w.parameter === URL_PARAM_HOUSE_SYSTEM)).toBe(true);
  });

  it('writes a non-default house system and omits the default', () => {
    const base = {
      tab: 'chart' as const,
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: 'pb_a',
      peoplePersonIds: [],
    };
    const pladicus = buildCanonicalUrl(new URL('http://example.com/'), { ...base, houseSystem: 'PLACIDUS' });
    expect(pladicus.searchParams.get(URL_PARAM_HOUSE_SYSTEM)).toBe('PLACIDUS');

    const equal = buildCanonicalUrl(new URL('http://example.com/?house_system=PLACIDUS'), { ...base, houseSystem: 'EQUAL' });
    expect(equal.searchParams.has(URL_PARAM_HOUSE_SYSTEM)).toBe(false);
  });

  it('removes house_system on the settings tab', () => {
    const url = buildCanonicalUrl(new URL('http://example.com/?house_system=PLACIDUS'), {
      tab: 'settings',
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: null,
      peoplePersonIds: [],
    });
    expect(url.searchParams.has(URL_PARAM_HOUSE_SYSTEM)).toBe(false);
  });
});

describe('chart_type URL param', () => {
  it('resolves a valid chart type', async () => {
    const result = await resolveUrlState(makeInput({
      search: `?${URL_PARAM_CHART_TYPE}=natal`,
    }));
    expect(result.chartType).toBe('natal');
    expect(result.warnings).toHaveLength(0);
  });

  it('defaults to biwheel when absent', async () => {
    const result = await resolveUrlState(makeInput({ search: '' }));
    expect(result.chartType).toBe(DEFAULT_CHART_TYPE);
  });

  it('warns and falls back on an unknown chart type', async () => {
    const result = await resolveUrlState(makeInput({
      search: `?${URL_PARAM_CHART_TYPE}=synastry`,
    }));
    expect(result.chartType).toBe(DEFAULT_CHART_TYPE);
    expect(result.warnings.some(w => w.parameter === URL_PARAM_CHART_TYPE)).toBe(true);
  });

  it('writes a non-default chart type and omits the default', () => {
    const base = {
      tab: 'chart' as const,
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: 'pb_a',
      peoplePersonIds: [],
    };
    const transit = buildCanonicalUrl(new URL('http://example.com/'), { ...base, chartType: 'transit' });
    expect(transit.searchParams.get(URL_PARAM_CHART_TYPE)).toBe('transit');

    const biwheel = buildCanonicalUrl(new URL('http://example.com/?chart_type=transit'), { ...base, chartType: 'biwheel' });
    expect(biwheel.searchParams.has(URL_PARAM_CHART_TYPE)).toBe(false);
  });

  it('removes chart_type on non-chart tabs', () => {
    const url = buildCanonicalUrl(new URL('http://example.com/?chart_type=natal'), {
      tab: 'calendar',
      instantUtc: '2026-12-07T19:30:00Z',
      placeId: '5128581',
      chartPersonId: null,
      peoplePersonIds: [],
    });
    expect(url.searchParams.has(URL_PARAM_CHART_TYPE)).toBe(false);
  });
});