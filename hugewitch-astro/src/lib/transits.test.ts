import { describe, it, expect } from 'vitest';
import {
  attachSigns,
  groupTransits,
  isSameBody,
  longitudeAt,
  type BodySeries,
  type PositionsResponse,
  type TransitEvent,
  type TransitSpan,
} from './transits';

describe('transits', () => {
  function makeEvent(overrides: Partial<TransitEvent> = {}): TransitEvent {
    return {
      p1_name: 'Saturn',
      p2_name: 'Sun',
      aspect: 'conjunction',
      applying_start: null,
      exact_moment: '2026-12-07T12:00:00Z',
      separating_end: null,
      min_orb: 0,
      orb_rate: null,
      is_retrograde: false,
      natal_retrograde: false,
      is_combust: false,
      natal_house: 'First_House',
      speed: 0.1,
      clamped: false,
      ...overrides,
    };
  }

  describe('isSameBody', () => {
    it('is true when the transiting and natal bodies match', () => {
      expect(isSameBody({ p1_name: 'Sun', p2_name: 'Sun' })).toBe(true);
      expect(isSameBody({ p1_name: 'Sun', p2_name: 'Moon' })).toBe(false);
    });
  });

  describe('groupTransits', () => {
    it('turns one event into one span', () => {
      const spans = groupTransits([makeEvent()], 'UTC', () => true);
      expect(spans).toHaveLength(1);
      expect(spans[0]).toMatchObject({
        transit: 'Saturn',
        natal: 'Sun',
        aspect: 'conjunction',
        natalHouse: 'First_House',
        firstUtc: '2026-12-07T12:00:00Z',
        lastUtc: '2026-12-07T12:00:00Z',
        peakUtc: '2026-12-07T12:00:00Z',
        peakOrb: 0,
      });
    });

    it('uses applying_start and separating_end as the span bounds', () => {
      const spans = groupTransits(
        [makeEvent({
          applying_start: '2026-12-06T12:00:00Z',
          exact_moment: '2026-12-07T12:00:00Z',
          separating_end: '2026-12-08T12:00:00Z',
          min_orb: 0.2,
        })],
        'UTC',
        () => true,
      );
      expect(spans[0].firstUtc).toBe('2026-12-06T12:00:00Z');
      expect(spans[0].lastUtc).toBe('2026-12-08T12:00:00Z');
      expect(spans[0].peakUtc).toBe('2026-12-07T12:00:00Z');
      expect(spans[0].peakOrb).toBe(0.2);
    });

    it('groups the peak to the correct local day in America/New_York', () => {
      const spans = groupTransits([makeEvent({ exact_moment: '2026-12-08T00:30:00Z' })], 'America/New_York', () => true);
      expect(spans[0].firstDate).toBe('2026-12-07');
      expect(spans[0].lastDate).toBe('2026-12-07');
    });

    it('groups the peak to the same local day in Europe/London', () => {
      const spans = groupTransits([makeEvent({ exact_moment: '2026-12-08T00:30:00Z' })], 'Europe/London', () => true);
      expect(spans[0].firstDate).toBe('2026-12-08');
    });

    it('filters events by min_orb', () => {
      const events = [
        makeEvent({ min_orb: 0.4 }),
        makeEvent({ min_orb: 2.5 }),
      ];
      expect(groupTransits(events, 'UTC', () => true, 1)).toHaveLength(1);
      expect(groupTransits(events, 'UTC', () => true, 3)).toHaveLength(2);
    });

    it('filters events with the include predicate', () => {
      const events = [
        makeEvent({ p1_name: 'Saturn', p2_name: 'Sun' }),
        makeEvent({ p1_name: 'Mars', p2_name: 'Moon' }),
      ];
      const spans = groupTransits(events, 'UTC', (event) => event.p1_name === 'Saturn');
      expect(spans).toHaveLength(1);
      expect(spans[0].transit).toBe('Saturn');
    });

    it('keeps multi-pass retrograde events as separate spans', () => {
      const events = [
        makeEvent({ exact_moment: '2026-12-06T12:00:00Z', min_orb: 0.1 }),
        makeEvent({ exact_moment: '2026-12-13T12:00:00Z', min_orb: 0.2, is_retrograde: true, speed: -0.1 }),
      ];
      const spans = groupTransits(events, 'UTC', () => true, 3);
      expect(spans).toHaveLength(2);
      expect(spans[0].peakUtc).toBe('2026-12-06T12:00:00Z');
      expect(spans[1].peakUtc).toBe('2026-12-13T12:00:00Z');
    });
  });

  describe('longitudeAt', () => {
    const series = (t: number[], lon: number[]): BodySeries => ({ t, lon, speed: t.map(() => 0) });
    const iso = (epochSeconds: number) => new Date(epochSeconds * 1000).toISOString();

    it('returns the sample value at a sample instant', () => {
      const s = series([0, 86_400], [10, 20]);
      expect(longitudeAt(s, iso(0))).toBe(10);
      expect(longitudeAt(s, iso(86_400))).toBe(20);
    });

    it('interpolates between the bracketing samples', () => {
      const s = series([0, 86_400], [10, 20]);
      expect(longitudeAt(s, iso(43_200))).toBeCloseTo(15, 6);
    });

    it('unwraps the 0/360 crossing', () => {
      const s = series([0, 86_400], [359, 1]);
      expect(longitudeAt(s, iso(43_200))).toBeCloseTo(0, 6);
    });

    it('clamps outside the series', () => {
      const s = series([0, 86_400], [10, 20]);
      expect(longitudeAt(s, iso(-100))).toBe(10);
      expect(longitudeAt(s, iso(200_000))).toBe(20);
    });

    it('returns null for an empty series', () => {
      expect(longitudeAt(series([], []), iso(0))).toBeNull();
    });
  });

  describe('attachSigns', () => {
    const span = (overrides: Partial<TransitSpan> = {}): TransitSpan => ({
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
    });

    const positions = (bodies: Record<string, BodySeries>): PositionsResponse => ({
      start_utc: '2026-03-01T00:00:00Z',
      end_utc: '2026-03-06T00:00:00Z',
      step_hours: 24,
      bodies,
    });

    it('labels a span with the transiting sign at its peak', () => {
      // 135° is Leo (120-150).
      const peak = Date.parse('2026-03-04T12:00:00Z') / 1000;
      const result = attachSigns([span()], positions({
        Saturn: { t: [peak - 43_200, peak + 43_200], lon: [134, 136], speed: [0.1, 0.1] },
      }));
      expect(result[0].sign).toBe('Leo');
    });

    it('leaves a span unsigned when its body is missing', () => {
      const result = attachSigns([span()], positions({ Moon: { t: [0], lon: [0], speed: [0] } }));
      expect(result[0].sign).toBeUndefined();
    });

    it('returns the spans unchanged without a positions series', () => {
      const spans = [span()];
      expect(attachSigns(spans, null)).toBe(spans);
    });
  });
});
