// Transits view wiring.
//
// The list is rendered by /api/transits and swapped into #transit-results-list
// by HTMX. This module owns the URL writes (the URL is the source of truth for
// the window, the orb, the filters and the open accordions) and the row
// tooltip. It never builds list markup.

import { observationStore } from './observation-state';
import { activeTab } from './tab-state';
import { setActiveTab } from './tabs';
import { setViewParam } from './url-state';
import { openTooltip } from './tooltip';
import { createCitySelect } from '../lib/city-select';
import { resolvePlaceForResolver } from '../lib/observation-place';
import { togglePeopleFilter, serializePeopleFilters, setPeopleFilterGroup } from '../lib/url-resolver';
import { DEFAULT_SPAN_MONTHS, MAX_SPAN_MONTHS } from '../lib/transit-config';
import type { TransitSpan } from '../lib/transits';

const LIST_ID = 'transit-results-list';

interface WheelPickerElement extends HTMLElement {
  items: { value: string; label: string }[];
  value?: string;
}

function readParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name);
}

/** Ask HTMX to refetch the list. The URL already carries the new state. */
function refreshTransits(): void {
  document.body.dispatchEvent(new CustomEvent('transits:refresh'));
}

function readSpanMonths(): number {
  const raw = readParam('transit_span');
  const value = raw === null ? NaN : Number(raw);
  if (!Number.isFinite(value)) return DEFAULT_SPAN_MONTHS;
  return Math.min(Math.max(Math.round(value), 1), MAX_SPAN_MONTHS);
}

/** The open accordions persist in the URL, so a reload restores them. */
function readOpenPlanets(): Set<string> {
  const raw = readParam('transit_open');
  if (!raw) return new Set();
  return new Set(raw.split(',').map((name) => name.trim()).filter(Boolean));
}

function writeOpenPlanets(open: Set<string>): void {
  setViewParam('transit_open', open.size > 0 ? [...open].join(',') : null);
}

/**
 * Switch to the chart tab at the moment of the occurrence. The tab switch
 * comes first: this view refetches on observation changes, and it should not
 * refetch a window the user is leaving.
 */
function goToChart(span: TransitSpan): void {
  setActiveTab('chart');
  observationStore().setInstant(span.peakUtc);
}

/**
 * The orb readout is Alpine's (x-model). The URL write and refetch happen on
 * release, so dragging does not rebuild the table on every step.
 */
function initOrbSlider(): void {
  const input = document.getElementById('transit-orb') as HTMLInputElement | null;
  if (!input) return;
  input.addEventListener('change', () => {
    setViewParam('transit_orb', Number(input.value).toFixed(1));
    refreshTransits();
  });
}

/**
 * Toggle a filter in the URL, then refetch. The URL is the source of truth, so
 * a reload restores the selection.
 */
function initFilterToggles(): void {
  const section = document.getElementById('transits');
  if (!section) return;
  section.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement | null;
    if (!input?.matches('input[type="checkbox"][data-filter]')) return;
    const token = input.dataset.filter ?? '';
    const state = togglePeopleFilter(readParam('transit_filters'), token, input.checked);
    setViewParam('transit_filters', serializePeopleFilters(state));
    refreshTransits();
  });

  // Select all / Unselect all: set the fieldset's checkboxes, then write the
  // group to the URL in one go.
  section.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-filter-group]');
    if (!button) return;
    const group = button.dataset.filterGroup ?? '';
    const names = (button.dataset.filterNames ?? '').split(',').filter(Boolean);
    const checked = button.dataset.filterChecked === 'true';
    button
      .closest('fieldset')
      ?.querySelectorAll<HTMLInputElement>('input[type="checkbox"][data-filter]')
      .forEach((input) => {
        input.checked = checked;
      });
    const state = setPeopleFilterGroup(readParam('transit_filters'), group, names, checked);
    setViewParam('transit_filters', serializePeopleFilters(state));
    refreshTransits();
  });
}

/**
 * Delegated handlers on the list container. The container survives the HTMX
 * swap, so these are attached once.
 */
function initListControls(): void {
  const list = document.getElementById(LIST_ID);
  if (!list) return;

  // `toggle` does not bubble, so it is caught in the capture phase.
  list.addEventListener('toggle', (event) => {
    const detail = event.target as HTMLDetailsElement | null;
    if (!detail?.matches('details.transit-detail')) return;
    const planet = detail.dataset.planet;
    if (!planet) return;
    const open = readOpenPlanets();
    if (detail.open === open.has(planet)) return;
    if (detail.open) open.add(planet);
    else open.delete(planet);
    writeOpenPlanets(open);
  }, true);

  list.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    // "Look further" extends the global window by one month, not this
    // planet's list.
    if (target.closest('[data-look-further]')) {
      setViewParam('transit_span', String(Math.min(readSpanMonths() + 1, MAX_SPAN_MONTHS)));
      refreshTransits();
      return;
    }

    const row = target.closest<HTMLTableRowElement>('tr.transit-row');
    const raw = row?.dataset.span;
    if (!row || !raw) return;

    let span: TransitSpan;
    try {
      span = JSON.parse(raw) as TransitSpan;
    } catch {
      return;
    }

    const personName = row.closest<HTMLElement>('[data-person-name]')?.dataset.personName || undefined;
    const timeZone = observationStore().place?.timezone ?? 'UTC';
    // The tooltip closes on any document click, so the row click must not
    // reach it.
    event.stopPropagation();
    openTooltip(span, row, personName, timeZone, {
      label: 'View chart',
      onClick: () => goToChart(span),
    });
  });
}

/**
 * The location select edits the shared observation place, so the window's
 * timezone and day grouping follow it.
 */
function initCitySelect(): void {
  const cityError = document.getElementById('transits-error');
  const citySelectEl = document.getElementById('transits-city');
  if (!cityError || !(citySelectEl instanceof HTMLSelectElement)) return;

  const city = createCitySelect(citySelectEl, cityError);
  const currentCityId = () => {
    const raw = city.getValue();
    return String(Array.isArray(raw) ? raw[0] ?? '' : raw ?? '');
  };
  const syncCitySelect = (place: { id: string; label: string } | null) => {
    if (!place) return;
    if (currentCityId() === place.id) return;
    city.addOption({ id: place.id, label: place.label }, true);
    city.setValue(place.id, true);
  };

  syncCitySelect(observationStore().place);
  observationStore().subscribe((obs) => syncCitySelect(obs.place));
  city.on('change', async () => {
    const cityId = currentCityId();
    if (!cityId) return;
    const place = await resolvePlaceForResolver(cityId);
    if (!place) return;
    const result = observationStore().changePlace(place);
    if (!result.ok) syncCitySelect(observationStore().place);
  });
}

/**
 * Wire the "months ahead" wheel. It is a duration, not a date part, so it is
 * not handled by initDateWheelBar.
 */
async function initSpanWheel(): Promise<void> {
  await customElements.whenDefined('dile-wheel-picker');
  const wheel = document.querySelector<WheelPickerElement>('#transits [data-wheel="span"]');
  if (!wheel) return;

  wheel.items = Array.from({ length: MAX_SPAN_MONTHS }, (_, index) => ({
    value: String(index + 1),
    label: String(index + 1),
  }));
  wheel.value = String(readSpanMonths());

  wheel.addEventListener('dile-wheel-picker-changed', (event) => {
    const value = Number((event as CustomEvent<{ value: string }>).detail.value);
    if (!Number.isFinite(value)) return;
    const next = Math.min(Math.max(Math.round(value), 1), MAX_SPAN_MONTHS);
    if (next === readSpanMonths()) return;
    setViewParam('transit_span', String(next));
    refreshTransits();
  });
}

export function initTransitsTab(): void {
  let initialized = false;

  const refreshIfActive = () => {
    if (initialized && activeTab() === 'transits') refreshTransits();
  };

  // The first fetch waits for the tab to become active: the panel is hidden
  // until then, and a hidden HTMX target still fires its request.
  document.addEventListener('tab-changed', (event) => {
    if ((event as CustomEvent<{ tabId?: string }>).detail?.tabId !== 'transits' || initialized) return;
    initialized = true;
    void initSpanWheel();
    refreshTransits();
  });

  initOrbSlider();
  initFilterToggles();
  initListControls();
  initCitySelect();

  // Refetch when the observation changes, but only while this tab is visible.
  // A click-through sets the instant after switching tabs, so this must not
  // refetch a window the user is leaving.
  observationStore().subscribe((obs) => {
    if (obs?.place && obs?.instantUtc) refreshIfActive();
  });

  // Refetch when the selected person changes (the radio list pushes ?person=).
  document.body.addEventListener('htmx:pushedIntoHistory', refreshIfActive);
  window.addEventListener('popstate', refreshIfActive);

  // Refetch when the house system changes: the natal house column follows it.
  document.body.addEventListener('house-system-changed', refreshIfActive);
}
