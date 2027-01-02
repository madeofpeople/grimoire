import { describe, it, expect } from 'vitest';
import {
  bandWidth,
  laneRadius,
  laneSpacing,
  parseTrailBodies,
  pointOnWheel,
  serializeTrailBodies,
  spanDays,
  steppedRadii,
  trailBand,
  trailPath,
  unwrapLongitudes,
  wheelGeometry,
  TRAIL_BODIES,
} from './trail';

const DAY = 86400;
const START = Date.UTC(2026, 0, 1) / 1000;
const times = (count: number) => Array.from({ length: count }, (_, i) => START + i * DAY);
const at = (day: number) => new Date((START + day * DAY) * 1000).toISOString();

describe('wheelGeometry', () => {
  it('puts the first cusp (ASC) at the left of the circle', () => {
    const geometry = wheelGeometry([100, 130, 160, 190, 220, 250, 280, 310, 340, 10, 40, 70]);
    const point = pointOnWheel(100, 200, geometry);
    expect(point.x).toBeCloseTo(geometry.cx - 200, 6);
    expect(point.y).toBeCloseTo(geometry.cy, 6);
  });

  it('advances counterclockwise: 90° after the first cusp is at the bottom', () => {
    const geometry = wheelGeometry([100]);
    const point = pointOnWheel(190, 200, geometry);
    expect(point.x).toBeCloseTo(geometry.cx, 6);
    expect(point.y).toBeCloseTo(geometry.cy + 200, 6);
  });
});

describe('unwrapLongitudes', () => {
  it('keeps a wrap across 0° continuous', () => {
    expect(unwrapLongitudes([358, 1, 4])).toEqual([358, 361, 364]);
  });

  it('goes negative for retrograde motion', () => {
    expect(unwrapLongitudes([4, 1, -1])).toEqual([4, 1, -1]);
  });

  it('handles a body crossing 360 to 0 the other way', () => {
    expect(unwrapLongitudes([1, 359])).toEqual([1, -1]);
  });
});

describe('trailPath', () => {
  it('is empty for fewer than two samples', () => {
    expect(trailPath([10], 100, wheelGeometry([0]))).toBe('');
  });

  it('starts at the first sample and joins samples with lines', () => {
    const geometry = wheelGeometry([0]);
    const d = trailPath([0, 10], 100, geometry);
    expect(d.startsWith('M')).toBe(true);
    expect(d.split('L')).toHaveLength(2);
  });

  it('places each sample at its own radius when given one per sample', () => {
    const geometry = wheelGeometry([0]);
    const flat = trailPath([0, 10], 100, geometry);
    const stepped = trailPath([0, 10], [100, 90], geometry);
    expect(stepped).not.toBe(flat);
    expect(stepped.split('L')).toHaveLength(2);
  });

  it('draws cubics when asked to smooth', () => {
    const geometry = wheelGeometry([0]);
    const d = trailPath([0, 10, 20, 30], 100, geometry, true);
    expect(d.startsWith('M')).toBe(true);
    expect(d).toContain('C');
    expect(d).not.toContain('L');
  });

  it('keeps a station step straight when smoothing', () => {
    const geometry = wheelGeometry([0]);
    // Radius changes between samples 2 and 3: that segment must stay an L.
    const d = trailPath([0, 10, 20, 30, 40], [100, 100, 100, 90, 90], geometry, true);
    expect(d).toContain('L');
    expect(d).toContain('C');
  });
});

describe('laneRadius', () => {
  it('stays inside the inner circle and below the glyph ring', () => {
    const geometry = wheelGeometry([0]);
    for (let i = 0; i < 9; i += 1) {
      const r = laneRadius(i, 9, geometry);
      expect(r).toBeGreaterThan(geometry.radius / 8);
      expect(r).toBeLessThan(geometry.radius - 72);
    }
  });

  it('spaces nine lanes at least 12px apart', () => {
    const geometry = wheelGeometry([0]);
    expect(laneRadius(1, 9, geometry) - laneRadius(0, 9, geometry)).toBeGreaterThanOrEqual(12);
  });

  it('gives distinct lanes for distinct bodies', () => {
    const geometry = wheelGeometry([0]);
    expect(laneRadius(0, 9, geometry)).toBeLessThan(laneRadius(1, 9, geometry));
  });
});

describe('laneSpacing', () => {
  it('is the gap between adjacent lanes', () => {
    const geometry = wheelGeometry([0]);
    expect(laneSpacing(9, geometry)).toBeCloseTo(
      laneRadius(1, 9, geometry) - laneRadius(0, 9, geometry),
      6,
    );
  });

  it('is zero when there is nothing to separate', () => {
    expect(laneSpacing(1, wheelGeometry([0]))).toBe(0);
  });
});

describe('bandWidth', () => {
  it('matches the lane spacing when the lanes are tight', () => {
    const geometry = wheelGeometry([0]);
    expect(bandWidth(9, geometry)).toBeCloseTo(laneSpacing(9, geometry), 6);
  });

  it('is capped so a wide band cannot reach the glyph ring', () => {
    const geometry = wheelGeometry([0]);
    const band = bandWidth(2, geometry);
    expect(band).toBeLessThan(laneSpacing(2, geometry));
    expect(laneRadius(1, 2, geometry) + band / 2).toBeLessThan(geometry.radius - 65);
  });

  it('keeps every band clear of the inner circle and the glyph ring', () => {
    const geometry = wheelGeometry([0]);
    for (const count of [2, 3, 5, 9, 12]) {
      const band = bandWidth(count, geometry);
      for (let i = 0; i < count; i += 1) {
        const lane = laneRadius(i, count, geometry);
        expect(lane - band / 2).toBeGreaterThanOrEqual(geometry.radius / 8);
        expect(lane + band / 2).toBeLessThanOrEqual(geometry.radius - 65);
      }
    }
  });
});

describe('trailBand', () => {
  it('centres the band on the lane', () => {
    const geometry = wheelGeometry([0]);
    const band = trailBand(3, 9, geometry);
    expect(band.inner + band.width / 2).toBeCloseTo(laneRadius(3, 9, geometry), 6);
  });

  it('is as wide as the lane spacing when the lanes are tight', () => {
    const geometry = wheelGeometry([0]);
    expect(trailBand(0, 9, geometry).width).toBeCloseTo(laneSpacing(9, geometry), 6);
  });
});

describe('steppedRadii', () => {
  const geometry = wheelGeometry([0]);

  it('is empty for an empty window', () => {
    expect(steppedRadii([], [], 0, 9, geometry)).toEqual([]);
  });

  it('keeps a body that never stations on one ring at its lane centre', () => {
    const radii = steppedRadii(times(5), [], 0, 9, geometry);
    const lane = laneRadius(0, 9, geometry);
    expect(new Set(radii)).toEqual(new Set([lane]));
  });

  it('steps outward once per station', () => {
    const radii = steppedRadii(times(10), [{ when_utc: at(4) }], 0, 9, geometry);
    const distinct = [...new Set(radii)].sort((a, b) => a - b);
    expect(distinct).toHaveLength(2);
    expect(distinct[1] - distinct[0]).toBeCloseTo(bandWidth(9, geometry) / 2, 6);
  });

  it('splits the band evenly across the passes', () => {
    const stations = [{ when_utc: at(2) }, { when_utc: at(4) }, { when_utc: at(6) }];
    const radii = steppedRadii(times(10), stations, 0, 9, geometry);
    const distinct = [...new Set(radii)].sort((a, b) => a - b);
    expect(distinct).toHaveLength(4);
    const gaps = distinct.slice(1).map((r, i) => r - distinct[i]);
    for (const gap of gaps) expect(gap).toBeCloseTo(bandWidth(9, geometry) / 4, 6);
  });

  it('never leaves the band', () => {
    const stations = [{ when_utc: at(2) }, { when_utc: at(4) }, { when_utc: at(6) }];
    const radii = steppedRadii(times(10), stations, 3, 9, geometry);
    const lane = laneRadius(3, 9, geometry);
    const half = bandWidth(9, geometry) / 2;
    for (const r of radii) {
      expect(r).toBeGreaterThan(lane - half);
      expect(r).toBeLessThan(lane + half);
    }
  });

  it('never steps back inward', () => {
    const stations = [{ when_utc: at(2) }, { when_utc: at(5) }, { when_utc: at(7) }];
    const radii = steppedRadii(times(10), stations, 0, 9, geometry);
    for (let i = 1; i < radii.length; i += 1) {
      expect(radii[i]).toBeGreaterThanOrEqual(radii[i - 1]);
    }
  });

  it('treats a bare timestamp as UTC', () => {
    const bare = [{ when_utc: '2026-01-04T00:00:00' }];
    const zoned = [{ when_utc: '2026-01-04T00:00:00Z' }];
    expect(steppedRadii(times(10), bare, 0, 9, geometry)).toEqual(
      steppedRadii(times(10), zoned, 0, 9, geometry),
    );
  });
});

describe('parseTrailBodies', () => {
  it('returns every body when the param is absent', () => {
    expect(parseTrailBodies(null)).toEqual([...TRAIL_BODIES]);
    expect(parseTrailBodies(undefined)).toEqual([...TRAIL_BODIES]);
  });

  it('returns nothing when the param is present but empty', () => {
    expect(parseTrailBodies('')).toEqual([]);
  });

  it('follows TRAIL_BODIES order regardless of how the URL was written', () => {
    expect(parseTrailBodies('Mercury,Venus')).toEqual(['Venus', 'Mercury']);
  });

  it('drops unknown names', () => {
    expect(parseTrailBodies('Mercury,Bogus')).toEqual(['Mercury']);
    expect(parseTrailBodies('Bogus')).toEqual([]);
  });

  it('includes the Moon', () => {
    expect(parseTrailBodies('Moon')).toEqual(['Moon']);
  });
});

describe('serializeTrailBodies', () => {
  it('is null when every body is selected, so the URL stays clean', () => {
    expect(serializeTrailBodies([...TRAIL_BODIES])).toBeNull();
  });

  it('lists a subset in TRAIL_BODIES order', () => {
    expect(serializeTrailBodies(['Mercury', 'Venus'])).toBe('Venus,Mercury');
  });

  it('is an empty string when nothing is selected', () => {
    expect(serializeTrailBodies([])).toBe('');
  });
});

describe('spanDays', () => {
  it('maps trail windows in months to days', () => {
    expect(spanDays(1)).toBe(30);
    expect(spanDays(3)).toBe(90);
    expect(spanDays(6)).toBe(180);
    expect(spanDays(12)).toBe(365);
    expect(spanDays(18)).toBe(548);
    expect(spanDays(24)).toBe(730);
    expect(spanDays(36)).toBe(1095);
  });
});
