// Transits view: transits to the selected person, grouped by transiting planet.
//
// The window is a number of calendar months starting at the observation
// instant. Each month is fetched and cached separately, then the hits are
// concatenated and grouped once, so a span that crosses a month boundary stays
// whole.

import { postJson, buildPaddedUtcRange } from './people-calendar';
import { groupTransits, type TransitHit, type TransitSpan } from '../lib/transits';
import { monthChunks, type WallDate } from '../lib/month-chunks';
import { observationStore } from './observation-state';
import { instantToWall } from '../lib/observation-time';
import { applyTab } from './url-state';
import { openTooltip } from './tooltip';
import { parsePeopleFilters, defaultPeopleFilters } from '../lib/url-resolver';
import Alpine from 'alpinejs';

const DEFAULT_SPAN_MONTHS = 3;
const MAX_SPAN_MONTHS = 12;
const ORB_THRESHOLD = 5;
// The accordion throbber fades in, holds, then fades out. The hold keeps it
// from flashing when the fetch is faster than the animation.
const THROBBER_FADE_MS = 200;
const THROBBER_HOLD_MS = 325;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface WheelPickerElement extends HTMLElement {
  items: { value: string; label: string }[];
  value?: string;
}

let spanMonths = DEFAULT_SPAN_MONTHS;
let cachedHits: TransitHit[] = [];
let currentChart: Record<string, unknown> | null = null;
let currentTz = 'UTC';
let currentStart: WallDate | null = null;
let controller: AbortController | null = null;
let extending = false;

function buildInclude(orbThreshold: number) {
  // Filters live in the URL (?transit_filters), the same mechanism the People
  // tab uses. Read them at build time so a re-render sees the latest toggle.
  const raw = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('transit_filters')
    : null;
  const filters = raw !== null ? parsePeopleFilters(raw) : defaultPeopleFilters();

  return (hit: TransitHit) => {
    if (!filters.natal[hit.natal]) return false;
    if (!filters.aspect[hit.aspect.toLowerCase()]) return false;
    if (hit.is_retrograde && !filters.motion.Retrograde) return false;
    if (!hit.is_retrograde && !filters.motion.Direct) return false;
    if (Math.abs(hit.orb_diff) > orbThreshold) return false;
    return true;
  };
}

function formatDateRange(firstDate: string, lastDate: string): string {
  const first = new Date(`${firstDate}T00:00:00Z`);
  const last = new Date(`${lastDate}T00:00:00Z`);
  const monthDay = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  const monthDayYear = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

  if (firstDate === lastDate) return monthDayYear.format(first);

  const sameYear = first.getUTCFullYear() === last.getUTCFullYear();
  const sameMonth = sameYear && first.getUTCMonth() === last.getUTCMonth();

  if (sameMonth) return `${monthDay.format(first)}-${last.getUTCDate()}, ${last.getUTCFullYear()}`;
  if (sameYear) return `${monthDay.format(first)} – ${monthDayYear.format(last)}`;
  return `${monthDayYear.format(first)} – ${monthDayYear.format(last)}`;
}

/**
 * One chunk per calendar month, starting at the observation day in the first
 * month. Each chunk is a separate forecast call and a separate cache row.
 */
function utcChunks(start: WallDate, months: number, tz: string): { utcStart: string; utcDays: number }[] {
  return monthChunks(start, months).map((chunk) =>
    buildPaddedUtcRange(chunk.localStart, chunk.localDays, tz),
  );
}

async function fetchChunk(
  chunk: { utcStart: string; utcDays: number },
  signal: AbortSignal,
): Promise<TransitHit[]> {
  // The API takes UTC; the UI shows wall time. `start` is already a UTC date
  // from buildPaddedUtcRange, so the route's default UTC timezone is correct.
  const result = await postJson('/api/forecast', {
    chart: currentChart,
    start: chunk.utcStart,
    days: chunk.utcDays,
    step_hours: 1,
  }, signal, 'Unable to load transits.');
  return (result.transits ?? []) as TransitHit[];
}

async function fetchPersonChart(personId: string, signal: AbortSignal): Promise<Record<string, unknown>> {
  const response = await fetch(`/api/chart?person=${encodeURIComponent(personId)}`, {
    credentials: 'include',
    signal,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error || 'Unable to load the chart.');
  return result.chart as Record<string, unknown>;
}

/**
 * The selected person comes from the URL first: the radio list pushes
 * ?person=, and the chart-person store may not have caught up yet.
 */
function selectedPersonId(): string | null {
  if (typeof window !== 'undefined') {
    const fromUrl = new URLSearchParams(window.location.search).get('person');
    if (fromUrl) return fromUrl;
  }
  const store = Alpine.store('chartPerson') as { current?: { id: string } } | undefined;
  return store?.current?.id ?? null;
}

function setLoader(loading: boolean): void {
  const loader = document.getElementById('transit-data-loader');
  if (!loader) return;
  loader.classList.toggle('is-loading', loading);
  loader.setAttribute('aria-busy', loading ? 'true' : 'false');
}

function showMessage(text: string): void {
  const list = document.getElementById('transit-results-list');
  if (!list) return;
  list.innerHTML = '';
  const message = document.createElement('p');
  message.className = 'transit-empty';
  message.textContent = text;
  list.append(message);
}

function setExtendButtonsDisabled(disabled: boolean): void {
  document
    .querySelectorAll<HTMLButtonElement>('#transit-results-list .transit-look-further button')
    .forEach((button) => {
      button.disabled = disabled;
    });
}

/** Push the current window size into the "months ahead" wheel. */
function syncSpanWheel(): void {
  const wheel = document.querySelector<WheelPickerElement>('#transits [data-wheel="span"]');
  if (wheel) wheel.value = String(spanMonths);
}

/** Show the throbber only in the accordions the user has open. */
function setExtendLoading(loading: boolean): void {
  document
    .querySelectorAll('#transit-results-list details.transit-detail[open]')
    .forEach((detail) => {
      detail.classList.toggle('is-loading', loading);
    });
}

/**
 * Switch to the chart tab at the moment of the occurrence. The tab switch
 * comes first: this view re-inits on observation changes, and it should not
 * refetch a window the user is leaving.
 */
function goToChart(span: TransitSpan): void {
  applyTab('chart-tab');
  observationStore().setInstant(span.peakUtc);
}

function renderTransits(spans: TransitSpan[]): void {
  const list = document.getElementById('transit-results-list');
  if (!list) return;

  const personName = (Alpine.store('chartPerson') as { current?: { name: string } } | undefined)?.current?.name;

  // Keep the accordions the user has opened open across a re-render, so
  // "Look further" does not collapse the list they are reading.
  const openPlanets = new Set(
    Array.from(list.querySelectorAll<HTMLDetailsElement>('details.transit-detail[open]'))
      .map((detail) => detail.dataset.planet ?? ''),
  );

  list.innerHTML = '';

  if (spans.length === 0) {
    showMessage('No transits match the current filters in this window.');
    return;
  }

  const planetOrder = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'TrueNode', 'Chiron'];
  const glyphMap: Record<string, string> = {
    Sun: '☉', Moon: '☽', Mercury: '☿', Venus: '♀', Mars: '♂',
    Jupiter: '♃', Saturn: '♄', Uranus: '♅', Neptune: '♆', Pluto: '♇',
    TrueNode: '☊', Chiron: '⚷',
  };

  for (const planetName of planetOrder) {
    const planetSpans = spans.filter((span) => span.transit === planetName);
    if (planetSpans.length === 0) continue;

    const detail = document.createElement('details');
    detail.className = 'transit-detail';
    detail.dataset.planet = planetName;
    detail.open = openPlanets.has(planetName);
    if (extending && detail.open) detail.classList.add('is-loading');

    const summary = document.createElement('summary');
    summary.style.display = 'flex';
    summary.style.alignItems = 'center';
    summary.style.gap = '0.5rem';

    const glyph = document.createElement('span');
    glyph.className = 'transit-body';
    glyph.textContent = glyphMap[planetName] || planetName;

    const name = document.createElement('span');
    name.textContent = planetName;

    const count = document.createElement('span');
    count.className = 'transit-count';
    count.textContent = `(${planetSpans.length})`;

    summary.append(glyph, name, count);
    detail.appendChild(summary);

    const body = document.createElement('div');
    body.className = 'transit-detail-body';

    // One heading per aspect/natal pair. The accordion already says the
    // transiting planet, so the heading reads "trine Moon". Passes stay
    // separate underneath: a retrograde transit happening three times is the
    // interesting part, not something to merge.
    const byAspect = new Map<string, TransitSpan[]>();
    for (const span of planetSpans) {
      const key = `${span.aspect}|${span.natal}`;
      const list = byAspect.get(key) ?? [];
      list.push(span);
      byAspect.set(key, list);
    }

    for (const [key, groupSpans] of byAspect) {
      const [aspect, natal] = key.split('|');

      const group = document.createElement('div');
      group.className = 'transit-aspect-group';

      const heading = document.createElement('h4');
      heading.className = 'transit-aspect-title';
      heading.textContent = `${aspect} ${natal}`;
      group.appendChild(heading);

      const occurrences = document.createElement('ul');
      occurrences.className = 'transit-occurrences';

      for (const span of groupSpans) {
        const pill = document.createElement('li');
        pill.className = 'transit-occurrence';
        if (span.closest.is_retrograde) {
          pill.classList.add('transit-occurrence-retro');
          const symbol = document.createElement('span');
          symbol.className = 'transit-occurrence-retro-symbol';
          symbol.textContent = '℞';
          symbol.setAttribute('aria-label', 'retrograde');
          pill.appendChild(symbol);
        }
        pill.append(formatDateRange(span.firstDate, span.lastDate));
        pill.addEventListener('click', (event) => {
          event.stopPropagation();
          openTooltip(span, pill, personName, currentTz, {
            label: 'View chart',
            onClick: () => goToChart(span),
          });
        });
        occurrences.appendChild(pill);
      }

      group.appendChild(occurrences);
      body.appendChild(group);
    }

    // The extend control lives at the end of each accordion. It extends the
    // global window, not this planet's list.
    const extend = document.createElement('div');
    extend.className = 'transit-look-further';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Look further';
    button.disabled = extending || spanMonths >= MAX_SPAN_MONTHS;
    button.addEventListener('click', () => {
      void extendWindow();
    });
    extend.appendChild(button);
    body.appendChild(extend);

    detail.appendChild(body);

    // The throbber covers this accordion's inner area while it extends.
    const loader = document.createElement('div');
    loader.className = 'transit-detail-loader';
    loader.setAttribute('aria-hidden', 'true');
    detail.appendChild(loader);

    list.appendChild(detail);
  }
}

function render(): void {
  const include = buildInclude(ORB_THRESHOLD);
  const spans = groupTransits(cachedHits, currentTz, include, ORB_THRESHOLD);
  renderTransits(spans);
}

async function extendWindow(): Promise<void> {
  if (extending || !currentChart || !currentStart) return;
  if (spanMonths >= MAX_SPAN_MONTHS) return;

  const startedAt = Date.now();
  extending = true;
  setExtendButtonsDisabled(true);
  setExtendLoading(true);
  try {
    const nextSpan = spanMonths + 1;
    const chunk = utcChunks(currentStart, nextSpan, currentTz)[nextSpan - 1];
    const signal = controller?.signal ?? new AbortController().signal;
    const hits = await fetchChunk(chunk, signal);
    cachedHits = cachedHits.concat(hits);
    spanMonths = nextSpan;
    syncSpanWheel();

    // Fade in, hold, then fade out: the throbber stays for a minimum time even
    // when the fetch is faster, so it never flashes.
    const remaining = THROBBER_FADE_MS + THROBBER_HOLD_MS - (Date.now() - startedAt);
    if (remaining > 0) await sleep(remaining);
    render();
  } catch (error) {
    if ((error as Error).name !== 'AbortError') {
      console.error('Unable to look further:', error);
    }
  } finally {
    extending = false;
    setExtendButtonsDisabled(false);
    setExtendLoading(false);
  }
}

export async function initTransitsView(): Promise<void> {
  const obs = observationStore();
  if (!obs?.place || !obs?.instantUtc) return;

  const personId = selectedPersonId();
  if (!personId) {
    showMessage('Choose a person to see their transits.');
    setLoader(false);
    return;
  }

  controller?.abort();
  controller = new AbortController();
  const signal = controller.signal;

  currentTz = obs.place.timezone;
  currentStart = instantToWall(obs.instantUtc, currentTz);

  setLoader(true);
  try {
    currentChart = await fetchPersonChart(personId, signal);
    const chunks = utcChunks(currentStart, spanMonths, currentTz);
    // Sequential, not parallel: the server serializes Starluck forecast calls
    // anyway, so parallel chunks would only queue up behind each other.
    const hits: TransitHit[] = [];
    for (const chunk of chunks) {
      hits.push(...(await fetchChunk(chunk, signal)));
    }
    cachedHits = hits;
    render();
  } catch (error) {
    if ((error as Error).name === 'AbortError') return;
    console.error('Transits view error:', error);
    showMessage(error instanceof Error ? error.message : 'Unable to load transits.');
  } finally {
    setLoader(false);
  }
}

export function reapplyFilters(): void {
  if (cachedHits.length === 0) return;
  render();
}

/**
 * Wire the "months ahead" wheel. It is a duration, not a date part, so it is
 * not handled by initDateWheelBar.
 */
export async function initSpanWheel(): Promise<void> {
  await customElements.whenDefined('dile-wheel-picker');
  const wheel = document.querySelector<WheelPickerElement>('#transits [data-wheel="span"]');
  if (!wheel) return;

  wheel.items = Array.from({ length: MAX_SPAN_MONTHS }, (_, index) => ({
    value: String(index + 1),
    label: String(index + 1),
  }));
  syncSpanWheel();

  wheel.addEventListener('dile-wheel-picker-changed', (event) => {
    const value = Number((event as CustomEvent<{ value: string }>).detail.value);
    if (!Number.isFinite(value)) return;
    const next = Math.min(Math.max(Math.round(value), 1), MAX_SPAN_MONTHS);
    if (next === spanMonths) return;
    spanMonths = next;
    void initTransitsView();
  });
}
