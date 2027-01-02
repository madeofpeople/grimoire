import { describe, it, expect } from 'vitest';
import { buildCacheKey, buildMundaneCacheKey, hashChart } from './forecast-key';

/**
 * The forecast cache key is a contract: a change to what gets hashed silently
 * invalidates (or worse, wrongly reuses) every stored forecast row.
 */

const baseChart = () => ({
  planets: {
    Sun: { lon: 12.5, retro: false, house: 1 },
    Moon: { lon: 200.25, retro: true, house: 7 },
  },
  houses: [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330],
  angles: { ASC: 0, MC: 270 },
});

describe('hashChart', () => {
  it('is a 16-character hex digest', () => {
    expect(hashChart(baseChart())).toMatch(/^[0-9a-f]{16}$/);
  });

  it('does not depend on chart, planet or angle key order', () => {
    const reordered = {
      angles: { MC: 270, ASC: 0 },
      houses: baseChart().houses,
      planets: {
        Moon: { lon: 200.25, retro: true, house: 7 },
        Sun: { lon: 12.5, retro: false, house: 1 },
      },
    };
    expect(hashChart(reordered)).toBe(hashChart(baseChart()));
  });

  it('excludes the derived house field, which is filled in after hashing', () => {
    const withHouses = baseChart();
    delete (withHouses.planets.Sun as Record<string, unknown>).house;
    delete (withHouses.planets.Moon as Record<string, unknown>).house;
    expect(hashChart(withHouses)).toBe(hashChart(baseChart()));
  });

  it('hashes only lon and retro per planet', () => {
    const extra = baseChart();
    (extra.planets.Sun as Record<string, unknown>).speed = 1.02;
    (extra.planets.Sun as Record<string, unknown>).sign = 'Aries';
    expect(hashChart(extra)).toBe(hashChart(baseChart()));
  });

  it('changes when a position, a retrograde flag, a house cusp or an angle changes', () => {
    const base = hashChart(baseChart());

    const moved = baseChart();
    moved.planets.Sun.lon = 12.6;
    expect(hashChart(moved)).not.toBe(base);

    const direct = baseChart();
    direct.planets.Moon.retro = false;
    expect(hashChart(direct)).not.toBe(base);

    const shifted = baseChart();
    shifted.houses[1] = 31;
    expect(hashChart(shifted)).not.toBe(base);

    const tilted = baseChart();
    tilted.angles.ASC = 1;
    expect(hashChart(tilted)).not.toBe(base);
  });

  it('is stable for the same chart', () => {
    expect(hashChart(baseChart())).toBe(hashChart(baseChart()));
  });
});

describe('buildCacheKey', () => {
  it('is version, chart hash, then the forecast window', () => {
    const key = buildCacheKey(baseChart(), '2026-01-01', 30, 1, 'UTC');
    expect(key).toBe(`v1:${hashChart(baseChart())}:2026-01-01:30:1:UTC`);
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
    expect(buildMundaneCacheKey('2026-01-01', 30, 1, 'UTC')).toBe('v1:mundane:2026-01-01:30:1:UTC');
  });

  it('changes with every window parameter', () => {
    const base = buildMundaneCacheKey('2026-01-01', 30, 1, 'UTC');
    expect(buildMundaneCacheKey('2026-01-02', 30, 1, 'UTC')).not.toBe(base);
    expect(buildMundaneCacheKey('2026-01-01', 31, 1, 'UTC')).not.toBe(base);
    expect(buildMundaneCacheKey('2026-01-01', 30, 2, 'UTC')).not.toBe(base);
    expect(buildMundaneCacheKey('2026-01-01', 30, 1, 'America/New_York')).not.toBe(base);
  });
});
