import { describe, it, expect } from 'vitest';
import { laneRadius, pointOnWheel, spanDays, trailPath, unwrapLongitudes, wheelGeometry } from './trail';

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
});

describe('laneRadius', () => {
  it('stays inside the inner circle and below the glyph ring', () => {
    const geometry = wheelGeometry([0]);
    for (let i = 0; i < 8; i += 1) {
      const r = laneRadius(i, 8, geometry);
      expect(r).toBeGreaterThan(geometry.radius / 8);
      expect(r).toBeLessThan(geometry.radius - 72);
    }
  });

  it('spaces eight lanes at least 12px apart', () => {
    const geometry = wheelGeometry([0]);
    expect(laneRadius(1, 8, geometry) - laneRadius(0, 8, geometry)).toBeGreaterThanOrEqual(12);
  });

  it('gives distinct lanes for distinct bodies', () => {
    const geometry = wheelGeometry([0]);
    expect(laneRadius(0, 8, geometry)).toBeLessThan(laneRadius(1, 8, geometry));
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
