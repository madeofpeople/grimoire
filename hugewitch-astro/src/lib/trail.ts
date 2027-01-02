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

/** Gap between the inner circle (radius / 8) and the innermost lane. */
const INNER_PAD = 10;
/** Gap between the outermost lane and the glyph ring (radius - 65). */
const OUTER_PAD = 75;
/**
 * Widest a body's band can be. A band is centred on its lane, so half of it has
 * to fit between the innermost lane and the inner circle (INNER_PAD) and
 * between the outermost lane and the glyph ring (OUTER_PAD - 65). Both are 10,
 * so 18 keeps a pixel of clearance at each edge.
 */
const MAX_BAND = 18;

/**
 * Bodies the trail chart draws, in lane order: slowest innermost, fastest
 * outermost. Fast bodies produce dense trails and the outer lanes have the most
 * circumference, so they get the room; the slow bodies' short arcs sit in the
 * small inner lanes where they waste least. The Moon never stations, so it gets
 * no radial steps — it stays on one ring at its band centre.
 */
export const TRAIL_BODIES = ['Pluto', 'Neptune', 'Uranus', 'Saturn', 'Jupiter', 'Mars', 'Venus', 'Mercury', 'Moon'];

export const TRAIL_COLORS: Record<string, string> = {
  Moon: '#dfe6f5', Mercury: '#f2c14e', Venus: '#7bd88f', Mars: '#ff6b5b',
  Jupiter: '#c77dff', Saturn: '#6b8cff', Uranus: '#3ec9c9', Neptune: '#2a6fd6', Pluto: '#ff7bd5',
};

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

/**
 * SVG path data for a sampled trail. `radius` is either one radius for the whole
 * trail or one per sample; the trail chart passes a per-sample radius so each
 * pass sits at its own step. Empty when < 2 samples.
 *
 * With `smooth`, runs of constant radius are drawn as Catmull-Rom cubics, so a
 * coarse sampling reads as a curve instead of a polygon (the Moon moves 13°/day,
 * which at a 24h step is a 27-gon). A change of radius is a station step and
 * stays a straight segment — smoothing across it would round away the corner
 * that marks the station.
 */
export function trailPath(
  lons: number[],
  radius: number | number[],
  geometry: WheelGeometry,
  smooth = false,
): string {
  if (lons.length < 2) return '';
  const unwrapped = unwrapLongitudes(lons);
  const radiusAt = (index: number): number => {
    if (typeof radius === 'number') return radius;
    return radius[index] ?? radius[radius.length - 1] ?? 0;
  };
  const points = unwrapped.map((lon, index) => pointOnWheel(lon, radiusAt(index), geometry));
  const moveTo = (point: Point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`;

  if (!smooth) {
    return points
      .map((point, index) => `${index === 0 ? 'M' : 'L'}${moveTo(point)}`)
      .join(' ');
  }

  const runs: Point[][] = [];
  let run: Point[] = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    if (radiusAt(i) !== radiusAt(i - 1)) {
      runs.push(run);
      run = [];
    }
    run.push(points[i]);
  }
  runs.push(run);

  const parts: string[] = [];
  for (const [index, segment] of runs.entries()) {
    const first = segment[0];
    if (!first) continue;
    parts.push(`${index === 0 ? 'M' : 'L'}${moveTo(first)}`);
    if (segment.length === 2) {
      parts.push(`L${moveTo(segment[1])}`);
    } else if (segment.length > 2) {
      parts.push(catmullRom(segment));
    }
  }
  return parts.join(' ');
}

/** Catmull-Rom through `points` as cubic Béziers, continuing from the last point. */
function catmullRom(points: Point[]): string {
  const at = (index: number) => points[Math.min(Math.max(index, 0), points.length - 1)];
  const out: string[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    out.push(
      `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`,
    );
  }
  return out.join(' ');
}

/** Distance between adjacent lanes; 0 when there is nothing to separate. */
export function laneSpacing(count: number, geometry: WheelGeometry): number {
  if (count <= 1) return 0;
  const inner = geometry.radius / 8 + INNER_PAD;
  const outer = geometry.radius - OUTER_PAD;
  return (outer - inner) / (count - 1);
}

/**
 * Lane radius for body `index` of `count`. The trail chart draws no aspect
 * lines, so the lanes use the whole disc: from just outside astrochart's inner
 * circle (radius / 8) to just inside the glyph ring (pointRadius ≈ radius - 65
 * at the default settings). That leaves ~20px between lanes for eight bodies.
 */
export function laneRadius(index: number, count: number, geometry: WheelGeometry): number {
  const inner = geometry.radius / 8 + INNER_PAD;
  const outer = geometry.radius - OUTER_PAD;
  if (count <= 1) return (inner + outer) / 2;
  return inner + (index * (outer - inner)) / (count - 1);
}

/**
 * Width of a body's band. Equal to the lane spacing so neighbouring bands meet,
 * capped so a wide band (few bodies selected) cannot reach the glyph ring.
 */
export function bandWidth(count: number, geometry: WheelGeometry): number {
  return Math.min(laneSpacing(count, geometry), MAX_BAND);
}

/** The radial band a body's stepped trail occupies. */
export function trailBand(
  index: number,
  count: number,
  geometry: WheelGeometry,
): { inner: number; width: number } {
  const width = bandWidth(count, geometry);
  return { inner: laneRadius(index, count, geometry) - width / 2, width };
}

/** Outer edge of the trail annulus: just inside the natal glyph ring. */
export function trailOuterEdge(geometry: WheelGeometry): number {
  return geometry.radius - OUTER_PAD;
}

/** The part of a Starluck station the trail geometry needs. */
export interface StationLike {
  when_utc: string;
}

/** ISO timestamp → epoch seconds, treating a bare timestamp as UTC. */
function utcSeconds(value: string): number {
  const hasZone = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(value);
  return Date.parse(hasZone ? value : `${value}Z`) / 1000;
}

/**
 * Per-sample radii for a stepped trail. The radius steps outward at each
 * station, so every pass between stations sits at its own radius: the trail
 * walks across its band instead of flipping in and out, and a retrograde pass
 * is separated from the direct pass it retraces by exactly one step.
 *
 * `times` are epoch seconds, ascending; `stations` are that body's stations in
 * the same window. A body that never stations stays on one ring at the band
 * centre.
 */
export function steppedRadii(
  times: number[],
  stations: StationLike[],
  index: number,
  count: number,
  geometry: WheelGeometry,
): number[] {
  if (times.length === 0) return [];
  const { inner, width: band } = trailBand(index, count, geometry);
  const events = stations
    .map((station) => utcSeconds(station.when_utc))
    .filter((at) => Number.isFinite(at))
    .sort((a, b) => a - b);
  // One slot per pass: the segments between and around the stations.
  const step = band / (events.length + 1);
  let cursor = 0;
  return times.map((time) => {
    let at = events[cursor];
    while (at !== undefined && at <= time) {
      cursor += 1;
      at = events[cursor];
    }
    return inner + step * (cursor + 0.5);
  });
}

/**
 * Bodies selected for the trail, from ?trail_bodies=Mercury,Venus. Absent means
 * every body; present-but-empty means none. Order follows TRAIL_BODIES so the
 * lane assignment is stable however the URL was written.
 */
export function parseTrailBodies(raw: string | null | undefined): string[] {
  if (raw === null || raw === undefined) return [...TRAIL_BODIES];
  const wanted = new Set(raw.split(',').map((name) => name.trim()).filter(Boolean));
  return TRAIL_BODIES.filter((name) => wanted.has(name));
}

/** URL value for a selection; null when every body is selected. */
export function serializeTrailBodies(bodies: string[]): string | null {
  const picked = TRAIL_BODIES.filter((name) => bodies.includes(name));
  return picked.length === TRAIL_BODIES.length ? null : picked.join(',');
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
