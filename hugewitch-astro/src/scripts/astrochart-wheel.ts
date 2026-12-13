// Client-side biwheel rendering for the Chart tab. Starluck supplies the
// positions and aspect lists; @astrodraw/astrochart (vendored UMD bundle at
// /vendor/astrochart.js) only draws them. index.astro calls renderBiwheel()
// after the htmx fragment swaps in the payload.

import { formatDegree } from '../lib/format';

export interface StarluckPlanet {
  lon: number;
  retro?: boolean;
}

export interface StarluckAspect {
  p1: string;
  p2: string;
  aspect: string;
  orb?: number;
  off: number;
}

export interface StarluckChart {
  planets: Record<string, StarluckPlanet>;
  angles: { ASC: number; MC: number };
  aspects?: StarluckAspect[];
}

export interface TransitHit {
  transit: string;
  natal: string;
  aspect: string;
  orb_diff: number;
}

export interface BiwheelPayload {
  natal: StarluckChart;
  transit: StarluckChart;
  hits: TransitHit[];
}

export type AspectMode = 'natal' | 'transit';

const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];

// Starluck point names that astrochart draws under a different symbol key.
// Anything not listed here must match astrochart's SYMBOL_* settings, or the
// library falls back to its red "unknown point" circle.
const SYMBOL_NAMES: Record<string, string> = {
  TrueNode: 'NNode',
  PartOfFortune: 'Fortune',
};

// Reverse map for tooltips, so they keep Starluck's vocabulary.
const DISPLAY_NAMES: Record<string, string> = Object.fromEntries(
  Object.entries(SYMBOL_NAMES).map(([starluck, astrochart]) => [astrochart, starluck]),
);

const ASPECT_DEGREES: Record<string, number> = {
  conjunction: 0,
  opposition: 180,
  trine: 120,
  square: 90,
  sextile: 60,
  semisextile: 30,
  semisquare: 45,
  sesquiquadrate: 135,
  quincunx: 150,
  decile: 36,
  tredecile: 108,
  quintile: 72,
  biquintile: 144,
};

const ASPECT_COLORS: Record<string, string> = {
  conjunction: '#facc15',
  opposition: '#f87171',
  trine: '#4ade80',
  square: '#fb923c',
  sextile: '#60a5fa',
  quincunx: '#c084fc',
  semisextile: '#94a3b8',
  semisquare: '#fdba74',
  sesquiquadrate: '#fb7185',
  quintile: '#f472b6',
  biquintile: '#f472b6',
  decile: '#94a3b8',
  tredecile: '#94a3b8',
};

const SIZE = 800;

// The palette replaces the old Starluck SVG re-theme (chart-overrides.scss).
const SETTINGS = {
  SHOW_DIGNITIES_TEXT: false,
  COLOR_BACKGROUND: '#000000',
  POINTS_COLOR: '#a760f8',
  SIGNS_COLOR: '#ff229b',
  CIRCLE_COLOR: '#00aaff',
  LINE_COLOR: '00aaff',
  CUSPS_FONT_COLOR: '#6a6a6a',
  SYMBOL_AXIS_FONT_COLOR: '#ff229b',
  COLORS_SIGNS: Array(12).fill('#32061f'),
  MARGIN: 80,
  PADDING: 172,
  POINTS_TEXT_SIZE: 9,
};

interface WheelData {
  planets: Record<string, [number, number]>;
  cusps: number[];
  angles: { MC: number };
}

interface FormedAspect {
  point: { name: string; position: number };
  toPoint: { name: string; position: number };
  aspect: { name: string; degree: number; orbit: number; color: string };
  precision: string;
}

interface AstrochartTransit {
  aspects(custom?: FormedAspect[]): unknown;
}

interface AstrochartRadix {
  aspects(custom?: FormedAspect[]): unknown;
  drawAxis(): unknown;
  transit(data: WheelData): AstrochartTransit;
}

interface AstrochartChart {
  radix(data: WheelData): AstrochartRadix;
}

interface AstrochartGlobal {
  Chart: new (id: string, width: number, height: number, settings?: Record<string, unknown>) => AstrochartChart;
}

// astrochart anchors house 1 on the Ascendant. Equal 30° cusps from the ASC
// keep the ASC on the left and every planet at its true longitude; Starluck's
// whole-sign houses would otherwise shift the wheel.
function toWheelData(chart: StarluckChart): WheelData {
  const planets: Record<string, [number, number]> = {};
  for (const [name, planet] of Object.entries(chart.planets)) {
    planets[SYMBOL_NAMES[name] ?? name] = [planet.lon, planet.retro ? -1 : 1];
  }
  return {
    planets,
    cusps: Array.from({ length: 12 }, (_, index) => (chart.angles.ASC + index * 30) % 360),
    angles: { MC: chart.angles.MC },
  };
}

function formedAspect(
  from: { name: string; position: number },
  to: { name: string; position: number },
  aspect: string,
  orbit: number,
  precision: number,
): FormedAspect {
  return {
    point: { name: SYMBOL_NAMES[from.name] ?? from.name, position: from.position },
    toPoint: { name: SYMBOL_NAMES[to.name] ?? to.name, position: to.position },
    aspect: {
      name: aspect,
      degree: ASPECT_DEGREES[aspect] ?? 0,
      orbit,
      color: ASPECT_COLORS[aspect] ?? '#e5e7eb',
    },
    precision: String(precision),
  };
}

function toNatalAspects(chart: StarluckChart): FormedAspect[] {
  return (chart.aspects ?? []).flatMap((item) => {
    const from = chart.planets[item.p1];
    const to = chart.planets[item.p2];
    if (!from || !to) return [];
    return [formedAspect({ name: item.p1, position: from.lon }, { name: item.p2, position: to.lon }, item.aspect, item.orb ?? 0, Math.abs(item.off))];
  });
}

// Transit lines come from Starluck's forecast hits, never from astrochart's
// own aspect calculator: the hit list is the same data the day panel shows.
function toTransitAspects({ natal, transit, hits }: BiwheelPayload): FormedAspect[] {
  return hits.flatMap((hit) => {
    const from = transit.planets[hit.transit];
    const to = natal.planets[hit.natal];
    if (!from || !to) return [];
    return [formedAspect({ name: hit.transit, position: from.lon }, { name: hit.natal, position: to.lon }, hit.aspect, 0, hit.orb_diff)];
  });
}

function addTitle(element: Element, label: string): void {
  const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
  title.textContent = label;
  element.prepend(title);
}

function planetLabel(name: string, planet: StarluckPlanet): string {
  const lon = ((planet.lon % 360) + 360) % 360;
  return `${DISPLAY_NAMES[name] ?? name} · ${formatDegree(lon % 30)} ${SIGNS[Math.floor(lon / 30)]}${planet.retro ? ' ℞' : ''}`;
}

function attachPlanetTooltips(rootId: string, wheel: 'radix' | 'transit', chart: StarluckChart): void {
  const wrapper = document.getElementById(`${rootId}-${wheel}-planets`);
  if (!wrapper) return;
  const bySymbol = new Map<string, { name: string; planet: StarluckPlanet }>();
  for (const [name, planet] of Object.entries(chart.planets)) {
    bySymbol.set(SYMBOL_NAMES[name] ?? name, { name, planet });
  }
  const prefix = wrapper.id + '-';
  for (const glyph of Array.from(wrapper.children)) {
    if (!glyph.id.startsWith(prefix)) continue;
    const entry = bySymbol.get(glyph.id.slice(prefix.length));
    if (!entry) continue;
    // Glyph paths are unfilled, so widen the hover target first.
    glyph.setAttribute('style', 'pointer-events: all; cursor: help;');
    addTitle(glyph, planetLabel(entry.name, entry.planet));
  }
}

function attachAspectTooltips(rootId: string): void {
  const wrapper = document.getElementById(`${rootId}-aspects`);
  if (!wrapper) return;
  for (const line of Array.from(wrapper.querySelectorAll('line[data-name]'))) {
    const { name, point, toPoint, precision } = (line as SVGLineElement).dataset;
    const label = `${DISPLAY_NAMES[point ?? ''] ?? point} ${name} ${DISPLAY_NAMES[toPoint ?? ''] ?? toPoint}${precision ? ` · orb ${formatDegree(Number(precision))}` : ''}`;
    // The visible aspect lines are 1px, so add a transparent wider twin on top
    // to give the tooltip a usable hover target.
    const hit = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    for (const attr of ['x1', 'y1', 'x2', 'y2']) hit.setAttribute(attr, line.getAttribute(attr) ?? '0');
    hit.setAttribute('stroke', 'transparent');
    hit.setAttribute('stroke-width', '8');
    hit.setAttribute('style', 'pointer-events: stroke; cursor: help;');
    addTitle(hit, label);
    line.after(hit);
  }
}

export function renderBiwheel(container: HTMLElement, payload: BiwheelPayload, mode: AspectMode): void {
  const astrochart = (window as unknown as { astrochart?: AstrochartGlobal }).astrochart;
  if (!astrochart) {
    console.error('astrochart bundle is not loaded.');
    return;
  }
  if (!container.id) {
    console.error('The astrochart container needs an id.');
    return;
  }

  container.replaceChildren();
  const chart = new astrochart.Chart(container.id, SIZE, SIZE, SETTINGS);
  const radix = chart.radix(toWheelData(payload.natal));
  const transit = radix.transit(toWheelData(payload.transit));
  // transit() clears the inner axis labels, so draw them again.
  radix.drawAxis();
  // Natal and transit aspects share one wrapper, so only one set is drawn.
  if (mode === 'transit') transit.aspects(toTransitAspects(payload));
  else radix.aspects(toNatalAspects(payload.natal));

  const rootId = `${container.id}-astrology`;
  attachPlanetTooltips(rootId, 'radix', payload.natal);
  attachPlanetTooltips(rootId, 'transit', payload.transit);
  attachAspectTooltips(rootId);
}
