// Shared wiring for the two transit tabs.
//
// The Transits tab and the Transit search tab read the same forecast and share
// every control: the window wheel, the orb slider, the filter fieldsets, the
// location select and the row tooltip. They differ only in their URL prefix,
// their element ids, whether the list has accordions, and whether it has a
// search field.
//
// The URL is the source of truth for the window, the orb, the filters, the open
// accordions and the query. This module writes it; it never builds list markup.

import { observationStore } from './observation-state';
import { activeTab } from './tab-state';
import { setActiveTab } from './tabs';
import { setViewParam } from './url-state';
import { openTooltip } from './tooltip';
import { createCitySelect } from '../lib/city-select';
import { resolvePlaceForResolver } from '../lib/observation-place';
import { togglePeopleFilter, serializePeopleFilters, setPeopleFilterGroup } from '../lib/url-resolver';
import { DEFAULT_SPAN_MONTHS, MAX_SPAN_MONTHS } from '../lib/transit-config';
import type { CanonicalTab } from '../types/app-state';
import type { TransitSpan } from '../lib/transits';

export interface TransitViewConfig {
  /** Canonical tab key, matched against `tab-changed`. */
  tabKey: CanonicalTab;
  /** Prefix for this tab's own URL parameters: `transit` or `transit-search`. */
  paramPrefix: string;
  /** The panel's DOM id. */
  sectionId: string;
  /** The HTMX target that holds the list. */
  listId: string;
  /** The orb slider's DOM id. */
  orbId: string;
  /** The location select and its error element. */
  cityId: string;
  cityErrorId: string;
  /** The custom event that asks HTMX to refetch. */
  refreshEvent: string;
  /** The list renders accordions whose open state lives in the URL. */
  accordions?: boolean;
  /** The list has a search field whose query filters the rendered rows. */
  queryId?: string;
}

interface WheelPickerElement extends HTMLElement {
  items: { value: string; label: string }[];
  value?: string;
}

export function initTransitView(config: TransitViewConfig): void {
  const { tabKey, paramPrefix, sectionId, listId, orbId, cityId, cityErrorId, refreshEvent } = config;

  const readParam = (name: string): string | null =>
    new URLSearchParams(window.location.search).get(name);

  /** Read one of this tab's own view parameters. */
  const readViewParam = (name: string): string | null => readParam(`${paramPrefix}_${name}`);

  /** Ask HTMX to refetch the list. The URL already carries the new state. */
  const refresh = (): void => {
    document.body.dispatchEvent(new CustomEvent(refreshEvent));
  };

  function readSpanMonths(): number {
    const raw = readViewParam('span');
    const value = raw === null ? NaN : Number(raw);
    if (!Number.isFinite(value)) return DEFAULT_SPAN_MONTHS;
    return Math.min(Math.max(Math.round(value), 1), MAX_SPAN_MONTHS);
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

  /** The open accordions persist in the URL, so a reload restores them. */
  function readOpenPlanets(): Set<string> {
    const raw = readViewParam('open');
    if (!raw) return new Set();
    return new Set(raw.split(',').map((name) => name.trim()).filter(Boolean));
  }

  function writeOpenPlanets(open: Set<string>): void {
    setViewParam(`${paramPrefix}_open`, open.size > 0 ? [...open].join(',') : null);
  }

  /**
   * Filter the rendered rows by the query. Each row carries the text it can be
   * matched on in `data-search`, so the match stays in the template.
   */
  function applyQuery(): void {
    if (!config.queryId) return;
    const input = document.getElementById(config.queryId) as HTMLInputElement | null;
    const list = document.getElementById(listId);
    if (!input || !list) return;

    const needle = input.value.trim().toLowerCase();
    let visible = 0;
    for (const row of list.querySelectorAll<HTMLTableRowElement>('tr.transit-row')) {
      const match = needle === '' || (row.dataset.search ?? '').includes(needle);
      row.hidden = !match;
      if (match) visible += 1;
    }

    const empty = list.querySelector<HTMLElement>('[data-search-empty]');
    if (empty) {
      empty.hidden = visible > 0 || needle === '';
      const echo = empty.querySelector<HTMLElement>('[data-search-empty-query]');
      if (echo) echo.textContent = input.value.trim();
    }
  }

  /**
   * The query is written to the URL on a short delay so a reload restores it,
   * but typing never refetches: the rows are already on screen.
   */
  function initQueryField(): void {
    if (!config.queryId) return;
    const input = document.getElementById(config.queryId) as HTMLInputElement | null;
    if (!input) return;

    let timer = 0;
    input.addEventListener('input', () => {
      applyQuery();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setViewParam(`${paramPrefix}_q`, input.value.trim() || null);
      }, 250);
    });

    // The fragment re-renders every row, so the filter is re-applied after each
    // swap. HTMX fires `htmx:afterSwap` on the target, which bubbles.
    document.getElementById(listId)?.addEventListener('htmx:afterSwap', applyQuery);

    applyQuery();
  }

  /**
   * The orb readout is Alpine's (x-model). The URL write and refetch happen on
   * release, so dragging does not rebuild the table on every step.
   */
  function initOrbSlider(): void {
    const input = document.getElementById(orbId) as HTMLInputElement | null;
    if (!input) return;
    input.addEventListener('change', () => {
      setViewParam(`${paramPrefix}_orb`, Number(input.value).toFixed(1));
      refresh();
    });
  }

  /**
   * Toggle a filter in the URL, then refetch. The URL is the source of truth, so
   * a reload restores the selection.
   */
  function initFilterToggles(): void {
    const section = document.getElementById(sectionId);
    if (!section) return;

    section.addEventListener('change', (event) => {
      const input = event.target as HTMLInputElement | null;
      if (!input?.matches('input[type="checkbox"][data-filter]')) return;
      const token = input.dataset.filter ?? '';
      const state = togglePeopleFilter(readViewParam('filters'), token, input.checked);
      setViewParam(`${paramPrefix}_filters`, serializePeopleFilters(state));
      refresh();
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
      const state = setPeopleFilterGroup(readViewParam('filters'), group, names, checked);
      setViewParam(`${paramPrefix}_filters`, serializePeopleFilters(state));
      refresh();
    });
  }

  /**
   * Delegated handlers on the list container. The container survives the HTMX
   * swap, so these are attached once.
   */
  function initListControls(): void {
    const list = document.getElementById(listId);
    if (!list) return;

    if (config.accordions) {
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
    }

    list.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      // "Look further" extends the global window by one month, not this row.
      if (target.closest('[data-look-further]')) {
        setViewParam(`${paramPrefix}_span`, String(Math.min(readSpanMonths() + 1, MAX_SPAN_MONTHS)));
        refresh();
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
      openTooltip(span, row, {
        person: personName,
        timeZone,
        action: { label: 'View chart', onClick: () => goToChart(span) },
        compact: true,
      });
    });
  }

  /**
   * The location select edits the shared observation place, so the window's
   * timezone and day grouping follow it.
   */
  function initCitySelect(): void {
    const cityError = document.getElementById(cityErrorId);
    const citySelectEl = document.getElementById(cityId);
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
      const id = currentCityId();
      if (!id) return;
      const place = await resolvePlaceForResolver(id);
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
    const wheel = document.querySelector<WheelPickerElement>(`#${sectionId} [data-wheel="span"]`);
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
      setViewParam(`${paramPrefix}_span`, String(next));
      refresh();
    });
  }

  let initialized = false;

  const refreshIfActive = () => {
    if (initialized && activeTab() === tabKey) refresh();
  };

  // The first fetch waits for the tab to become active: the panel is hidden
  // until then, and a hidden HTMX target still fires its request.
  document.addEventListener('tab-changed', (event) => {
    if ((event as CustomEvent<{ tabId?: string }>).detail?.tabId !== tabKey || initialized) return;
    initialized = true;
    void initSpanWheel();
    refresh();
  });

  initOrbSlider();
  initFilterToggles();
  initListControls();
  initCitySelect();
  initQueryField();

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
