// Transits view initialization and data fetching
// Mirrors the fetchMundane pattern from people-calendar.ts

import { postJson, buildPaddedUtcRange } from './people-calendar';
import { transitingPlanets, majorAspects, minorAspects } from '../lib/transit-config';
import { groupTransits } from '../lib/transits';
import { openTooltip } from './tooltip';
import { observationStore } from './observation-state';
import Alpine from 'alpinejs';

/** @type {import('../lib/transits').TransitHit[]} */
let cachedHits: import('../lib/transits').TransitHit[] = [];

function buildInclude(orbThreshold: number) {
  return (hit: import('../lib/transits').TransitHit) => {
    const filters = Alpine.store('transitFilters') as {
      transit?: Record<string, boolean>;
      natal?: Record<string, boolean>;
      aspect?: Record<string, boolean>;
      motion?: Record<string, boolean>;
    } | undefined;
    if (!filters) return false;
    if (!(filters.transit?.[hit.transit] ?? true)) return false;
    if (!(filters.natal?.[hit.natal] ?? true)) return false;
    const aspectKey = hit.aspect.toLowerCase();
    if (!(filters.aspect?.[aspectKey] ?? true)) return false;
    if (hit.is_retrograde && !filters.motion?.Retrograde) return false;
    if (!filters.motion?.Direct && !filters.motion?.Retrograde) return false;
    if (Math.abs(hit.orb_diff) > orbThreshold) return false;
    return true;
  };
}

function formatDateRange(firstDate: string, lastDate: string): string {
  return `${firstDate} – ${lastDate}`;
}

function renderTransits(spans: import('../lib/transits').TransitSpan[], obs: { place: { timezone: string } | null }) {
  const transitDetails = document.getElementById('transit-results-list');
  if (!transitDetails) return;

  transitDetails.innerHTML = '';

  const planetOrder = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'TrueNode', 'Chiron'];
  const glyphMap: Record<string, string> = {
    Sun: '☉', Moon: '☽', Mercury: '☿', Venus: '♀', Mars: '♂',
    Jupiter: '♃', Saturn: '♄', Uranus: '♅', Neptune: '♆', Pluto: '♇',
    TrueNode: '☊', Chiron: '⚷',
  };

  for (const planetName of planetOrder) {
    const planetHits = spans.filter(s => s.transit === planetName);
    if (planetHits.length === 0) continue;

    const detail = document.createElement('details');
    detail.className = 'transit-detail';
    detail.open = false;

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
    count.textContent = `(${planetHits.length})`;

    summary.append(glyph, name, count);
    detail.appendChild(summary);

    const occurrenceList = document.createElement('ul');
    occurrenceList.className = 'transit-occurrences';

    for (const span of planetHits) {
      const pill = document.createElement('li');
      pill.className = 'transit-occurrence';
      if (span.closest.is_retrograde) pill.classList.add('transit-occurrence-retro');

      pill.textContent = formatDateRange(span.firstDate, span.lastDate);

      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        openTooltip(span, pill, undefined, obs.place?.timezone ?? 'UTC');
      });

      occurrenceList.appendChild(pill);
    }

    detail.appendChild(occurrenceList);
    transitDetails.appendChild(detail);
  }

  const loader = document.getElementById('transit-data-loader');
  if (loader) loader.classList.remove('is-loading');
}

export async function initTransitsView() {
  const obs = observationStore();
  if (!obs?.place || !obs?.instantUtc) return;

  // Get selected person from chartPerson Alpine store
  const chartPersonStore = Alpine.store('chartPerson') as { current?: { id: string } } | undefined;
  const person = chartPersonStore?.current;
  if (!person) {
    console.warn('No person selected for transits view');
    const loader = document.getElementById('transit-data-loader');
    if (loader) loader.classList.remove('is-loading');
    return;
  }

  const utcRange = buildPaddedUtcRange(obs.instantUtc, 30, obs.place.timezone);
  const controller = new AbortController();
  try {
    // Fetch the selected person's natal chart
    const chartBody = await postJson('/api/observation-chart', {
      instantUtc: obs.instantUtc,
      placeId: obs.place.id,
    }, controller.signal, 'Unable to load observation chart.');
    // Add location for forecast API
    chartBody.location = {
      latitude: obs.place.latitude,
      longitude: obs.place.longitude,
    };

    const forecast = await postJson('/api/forecast', {
      chart: chartBody,
      start: utcRange.utcStart,
      days: utcRange.utcDays,
      step_hours: 1,
    }, controller.signal, 'Unable to load transits.');

    cachedHits = forecast.transits || [];

    const include = buildInclude(5);
    const spans = groupTransits(cachedHits, obs.place.timezone, include, 5);

    renderTransits(spans, obs);
  } catch (error) {
    console.error('Transits view error:', error);
    // Remove loader on error
    const loader = document.getElementById('transit-data-loader');
    if (loader) loader.classList.remove('is-loading');
  }
}

export function reapplyFilters() {
  const obs = observationStore();
  if (!obs?.place || cachedHits.length === 0) return;

  const include = buildInclude(5);
  const spans = groupTransits(cachedHits, obs.place.timezone, include, 5);
  renderTransits(spans, obs);
}