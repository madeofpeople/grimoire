import { describe, it, expect } from 'vitest';
import { buildCacheKey, buildMundaneCacheKey, hashChart } from './forecast-key';

/**
 * The forecast cache key is a contract: a change to what gets hashed silently
 * invalidates (or worse, wrongly reuses) every stored forecast row.
 */

const baseChart = () => ({
  subject: {
    points: {
      Sun: { abs_pos: 12.5, retrograde: false, house: 'First_House' },
      Moon: { abs_pos: 200.25, retrograde: true, house: 'Seventh_House' },
    },
    houses: [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330],
  },
});

describe('hashChart', () => {
  it('is a 16-character hex digest', () => {
    expect(hashChart(baseChart())).toMatch(/^[0-9a-f]{16}$/);
  });

  it('does not depend on chart or point key order', () => {
    const reordered = {
      subject: {
        houses: baseChart().subject.houses,
        points: {
          Moon: { abs_pos: 200.25, retrograde: true, house: 'Seventh_House' },
          Sun: { abs_pos: 12.5, retrograde: false, house: 'First_House' },
        },
      },
    };
    expect(hashChart(reordered)).toBe(hashChart(baseChart()));
  });

  it('excludes the house field', () => {
    const withHouses = baseChart();
    delete (withHouses.subject.points.Sun as Record<string, unknown>).house;
    delete (withHouses.subject.points.Moon as Record<string, unknown>).house;
    expect(hashChart(withHouses)).toBe(hashChart(baseChart()));
  });

  it('hashes only abs_pos and retrograde per point', () => {
    const extra = baseChart();
    (extra.subject.points.Sun as Record<string, unknown>).speed = 1.02;
    (extra.subject.points.Sun as Record<string, unknown>).sign = 'Ari';
    expect(hashChart(extra)).toBe(hashChart(baseChart()));
  });

  it('changes when a position, a retrograde flag or a house cusp changes', () => {
    const base = hashChart(baseChart());

    const moved = baseChart();
    moved.subject.points.Sun.abs_pos = 12.6;
    expect(hashChart(moved)).not.toBe(base);

    const direct = baseChart();
    direct.subject.points.Moon.retrograde = false;
    expect(hashChart(direct)).not.toBe(base);

    const shifted = baseChart();
    shifted.subject.houses[1] = 31;
    expect(hashChart(shifted)).not.toBe(base);
  });

  it('is stable for the same chart', () => {
    expect(hashChart(baseChart())).toBe(hashChart(baseChart()));
  });
});

describe('buildCacheKey', () => {
  it('is version, chart hash, then the forecast window', () => {
    const key = buildCacheKey(baseChart(), '2026-01-01', 30, 1, 'UTC');
    expect(key).toBe(`v2:${hashChart(baseChart())}:2026-01-01:30:1:UTC`);
  });

  it('changes with every window parameter', () => {
    const base = buildCacheKey(baseChart(), '2026-01-01', 30, 1, 'UTC');
    expect(buildCacheKey(baseChart(), '2026-01-02', 30, 1, 'UTC')).not.toBe(base);
    expect(buildCacheKey(baseChart(), '2026-01-01', 31, 1, 'UTC')).not.toBe(base);
    expect(buildCacheKey(baseChart(), '2026-01-01', 30, 2, 'UTC')).not.toBe(base);
    expect(buildCacheKey(baseChart(), '2026-01-01', 30, 1, 'America/New_York')).not.toBe(base);
  });
});

describe('buildMundaneCacheKey', () => {
  it('is version, mundane, then the forecast window', () => {
    expect(buildMundaneCacheKey('2026-01-01', 30, 1, 'UTC')).toBe('v2:mundane:2026-01-01:30:1:UTC');
  });

  it('changes with every window parameter', () => {
    const base = buildMundaneCacheKey('2026-01-01', 30, 1, 'UTC');
    expect(buildMundaneCacheKey('2026-01-02', 30, 1, 'UTC')).not.toBe(base);
    expect(buildMundaneCacheKey('2026-01-01', 31, 1, 'UTC')).not.toBe(base);
    expect(buildMundaneCacheKey('2026-01-01', 30, 2, 'UTC')).not.toBe(base);
    expect(buildMundaneCacheKey('2026-01-01', 30, 1, 'America/New_York')).not.toBe(base);
  });
});
