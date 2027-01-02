// Transit trail geometry: pure helpers, no DOM.
//
// The wheel comes from @astrodraw/astrochart, which places a longitude at
//   angle = (SHIFT_IN_DEGREES - (lon + shift)) in radians
// with cx = width/2, cy = height/2, radius = height/2 - MARGIN,
// shift = 360 - cusps[0] and SHIFT_IN_DEGREES = 180 (see astrochart's
// chart.ts, radix.ts, utils.getPointPosition). Reproducing that here lets the
// trail overlay sit on the same wheel without touching astrochart.

export const CHART_SIZE = 640;
export const CHART_MARGIN = 70;

export interface WheelGeometry {
  cx: number;
  cy: number;
  radius: number;
  shift: number;
}

export interface Point {
  x: number;
  y: number;
}

export function wheelGeometry(
  cusps: number[],
  size = CHART_SIZE,
  margin = CHART_MARGIN,
): WheelGeometry {
  const firstCusp = cusps[0] ?? 0;
  return {
    cx: size / 2,
    cy: size / 2,
    radius: size / 2 - margin,
    shift: 360 - firstCusp,
  };
}

/** Longitude + radius → SVG coordinates on the astrochart wheel. */
export function pointOnWheel(lon: number, radius: number, geometry: WheelGeometry): Point {
  const angle = ((180 - (lon + geometry.shift)) * Math.PI) / 180;
  return {
    x: geometry.cx + radius * Math.cos(angle),
    y: geometry.cy + radius * Math.sin(angle),
  };
}

/**
 * Cumulative unwrap: each step takes the shortest signed delta, so a body that
 * crosses 0°/360° keeps a continuous coordinate instead of jumping round the
 * wheel. Retrograde motion produces decreasing values.
 */
export function unwrapLongitudes(lons: number[]): number[] {
  if (lons.length === 0) return [];
  const out = [lons[0]];
  for (let i = 1; i < lons.length; i += 1) {
    const delta = ((lons[i] - lons[i - 1] + 540) % 360) - 180;
    out.push(out[i - 1] + delta);
  }
  return out;
}

/** SVG path data for a sampled trail at a fixed radius. Empty when < 2 samples. */
export function trailPath(lons: number[], radius: number, geometry: WheelGeometry): string {
  if (lons.length < 2) return '';
  const unwrapped = unwrapLongitudes(lons);
  return unwrapped
    .map((lon, index) => {
      const point = pointOnWheel(lon, radius, geometry);
      return `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`;
    })
    .join(' ');
}

/**
 * Lane radius for body `index` of `count`. The trail chart draws no aspect
 * lines, so the lanes use the whole disc: from just outside astrochart's inner
 * circle (radius / 8) to just inside the glyph ring (pointRadius ≈ radius - 65
 * at the default settings). That leaves ~20px between lanes for eight bodies.
 */
export function laneRadius(index: number, count: number, geometry: WheelGeometry): number {
  const inner = geometry.radius / 8 + 4;
  const outer = geometry.radius - 74;
  if (count <= 1) return (inner + outer) / 2;
  return inner + (index * (outer - inner)) / (count - 1);
}

/** Days for a trail window in months; the URL/local setting stores months. */
export function spanDays(months: number): number {
  if (months <= 1) return 30;
  if (months <= 3) return 90;
  if (months <= 6) return 180;
  if (months <= 12) return 365;
  if (months <= 18) return 548;
  if (months <= 24) return 730;
  return 1095;
}
