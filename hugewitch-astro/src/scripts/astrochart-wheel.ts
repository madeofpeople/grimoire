// Client-side biwheel rendering for the Chart tab. Kerykeion supplies the
// positions and aspect lists; @astrodraw/astrochart (vendored UMD bundle at
// /vendor/astrochart.js) only draws them. index.astro calls renderBiwheel()
// after the htmx fragment swaps in the payload.

import { aspectPhrase, formatDegree } from '../lib/format';
import { ANGLE_POINTS, ASPECT_ANGLE, ASTRO_SYMBOL_NAMES, SIGNS, aspectColor, pointLabel } from '../lib/astrology';
import type { KerykeionChart, KerykeionPoint } from '../types/chart';
import type { TransitEvent } from '../lib/transits';

export interface BiwheelPayload {
  natal: KerykeionChart;
  transit: KerykeionChart;
  hits: TransitEvent[];
}

export type AspectMode = 'natal' | 'transit';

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

// Kerykeion returns the 12 house cusps for the requested house system. Fall
// back to equal 30° cusps from the ASC only when they are missing.
function toWheelData(chart: KerykeionChart): WheelData {
  const planets: Record<string, [number, number]> = {};
  for (const [name, point] of Object.entries(chart.subject.points)) {
    if ((ANGLE_POINTS as readonly string[]).includes(name)) continue;
    planets[ASTRO_SYMBOL_NAMES[name] ?? name] = [point.abs_pos, point.retrograde ? -1 : 1];
  }
  const asc = chart.subject.points.Ascendant?.abs_pos ?? 0;
  const cusps = chart.subject.houses.length === 12
    ? chart.subject.houses
    : Array.from({ length: 12 }, (_, index) => (asc + index * 30) % 360);
  return {
    planets,
    cusps,
    angles: { MC: chart.subject.points.Medium_Coeli?.abs_pos ?? 0 },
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
    point: { name: ASTRO_SYMBOL_NAMES[from.name] ?? from.name, position: from.position },
    toPoint: { name: ASTRO_SYMBOL_NAMES[to.name] ?? to.name, position: to.position },
    aspect: {
      name: aspect,
      degree: ASPECT_ANGLE[aspect] ?? 0,
      orbit,
      color: aspectColor(aspect),
    },
    precision: String(precision),
  };
}

function toNatalAspects(chart: KerykeionChart): FormedAspect[] {
  return (chart.aspects ?? []).flatMap((item) => {
    const from = chart.subject.points[item.p1_name];
    const to = chart.subject.points[item.p2_name];
    if (!from || !to) return [];
    return [formedAspect({ name: item.p1_name, position: from.abs_pos }, { name: item.p2_name, position: to.abs_pos }, item.aspect, item.orbit, Math.abs(item.diff))];
  });
}

// Transit lines come from the forecast hits, never from astrochart's own aspect
// calculator: the hit list is the same data the day panel shows.
export function toTransitAspects({ natal, transit, hits }: BiwheelPayload): FormedAspect[] {
  return hits.flatMap((hit) => {
    const from = transit.subject.points[hit.p1_name];
    const to = natal.subject.points[hit.p2_name];
    if (!from || !to) return [];
    return [formedAspect({ name: hit.p1_name, position: from.abs_pos }, { name: hit.p2_name, position: to.abs_pos }, hit.aspect, 0, hit.min_orb)];
  });
}

function addTitle(element: Element, label: string): void {
  const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
  title.textContent = label;
  element.prepend(title);
}

function planetLabel(name: string, point: KerykeionPoint): string {
  const lon = ((point.abs_pos % 360) + 360) % 360;
  return `${pointLabel(name)} · ${formatDegree(lon % 30)} ${SIGNS[Math.floor(lon / 30)]}${point.retrograde ? ' ℞' : ''}`;
}

function attachPlanetTooltips(rootId: string, wheel: 'radix' | 'transit', chart: KerykeionChart): void {
  const wrapper = document.getElementById(`${rootId}-${wheel}-planets`);
  if (!wrapper) return;
  const bySymbol = new Map<string, { name: string; point: KerykeionPoint }>();
  for (const [name, point] of Object.entries(chart.subject.points)) {
    bySymbol.set(ASTRO_SYMBOL_NAMES[name] ?? name, { name, point });
  }
  const prefix = wrapper.id + '-';
  for (const glyph of Array.from(wrapper.children)) {
    if (!glyph.id.startsWith(prefix)) continue;
    const entry = bySymbol.get(glyph.id.slice(prefix.length));
    if (!entry) continue;
    // Glyph paths are unfilled, so widen the hover target first.
    glyph.setAttribute('style', 'pointer-events: all; cursor: help;');
    addTitle(glyph, planetLabel(entry.name, entry.point));
  }
}

function attachAspectTooltips(rootId: string): void {
  const wrapper = document.getElementById(`${rootId}-aspects`);
  if (!wrapper) return;
  for (const line of Array.from(wrapper.querySelectorAll('line[data-name]'))) {
    const { name, point, toPoint, precision } = (line as SVGLineElement).dataset;
    const label = `${pointLabel(point ?? '')} ${aspectPhrase(name ?? '')} ${pointLabel(toPoint ?? '')}${precision ? ` · orb ${formatDegree(Number(precision))}` : ''}`;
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
