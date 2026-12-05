// The Transits tab calendar: FullCalendar core driven by the shared chart and
// date stores, filtered by the Alpine `transitFilters` store.

import { Calendar } from 'fullcalendar';
import dayGridPlugin from 'fullcalendar/daygrid';
import themePlugin from 'fullcalendar/themes/monarch';
import Alpine from 'alpinejs';
import { subscribeToChart, type NatalChart } from '../lib/chart-state';
import { transitLabel } from '../lib/format';
import { addDays, groupTransits, type TransitHit, type TransitSpan } from '../lib/transits';
import { calendarTooltipOptions, closeTooltip } from './tooltip';
import { createMoonPhaseMarker } from './moon-phases';

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function initTransitsCalendar(el: HTMLElement, errorEl: HTMLElement) {
  let chart: NatalChart | null = null;
  let range: { start: string; days: number } | null = null;
  let hits: TransitHit[] = [];
  let request: AbortController | undefined;

  function spans(): TransitSpan[] {
    if (!chart) return [];
    const filters = Alpine.store('transitFilters') as Record<string, Record<string, boolean>>;
    return groupTransits(hits, chart.location.tz,
      (hit) => Boolean(filters.transit[hit.transit] && filters.natal[hit.natal] && filters.aspect[hit.aspect]
        && filters.motion[hit.is_retrograde ? 'Retrograde' : 'Direct']));
  }

  const moon = createMoonPhaseMarker();

  const calendar = new Calendar(el, {
    plugins: [themePlugin, dayGridPlugin],
    colorScheme: 'dark',
    initialView: 'dayGridMonth',
    dayCellTopClass: 'day-cell-top',
    dayCellDidMount: moon.dayCellDidMount,
    dayCellWillUnmount: moon.dayCellWillUnmount,
    initialDate: localDate(new Date()),
    headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,dayGridWeek,dayGridDay' },
    height: 'auto',
    events: (_info, success) => {
      success(spans().map((span, index) => ({
        id: String(index),
        title: transitLabel(span.transit, span.aspect, span.natal, span.closest.is_retrograde),
        start: span.firstDate,
        end: addDays(span.lastDate, 1),
        allDay: true,
        color: `var(--color-aspect-${span.aspect})`,
        contrastColor: 'var(--color-white)',
        extendedProps: { span },
      })));
    },
    ...calendarTooltipOptions(),
    datesSet({ start, end }) {
      range = { start: localDate(start), days: Math.round((end.getTime() - start.getTime()) / 86_400_000) };
      void moon.load(range.start, range.days, (failure) => { errorEl.textContent = failure; });
      fetchHits();
    },
  });
  calendar.render();

  // datesSet doesn't fire for the initial render, so seed the range from the
  // view once the async render pipeline has produced it.
  function seedRange(attempt = 0) {
    if (range) return;
    const view = calendar.view;
    if (view) {
      range = { start: localDate(view.activeStart), days: Math.round((view.activeEnd.getTime() - view.activeStart.getTime()) / 86_400_000) };
      fetchHits();
      return;
    }
    if (attempt < 20) requestAnimationFrame(() => seedRange(attempt + 1));
  }
  seedRange();

  function fetchHits() {
    if (!chart || !range) return;
    request?.abort();
    const current = new AbortController();
    request = current;
    errorEl.textContent = '';
    closeTooltip();
    fetch('/api/forecast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chart, start: range.start, days: range.days }),
      signal: current.signal,
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Unable to load transits.');
        hits = result.transits;
        calendar.refetchEvents();
      })
      .catch((reason: unknown) => {
        if (current.signal.aborted) return;
        hits = [];
        calendar.refetchEvents();
        errorEl.textContent = reason instanceof Error ? reason.message : 'Unable to load transits.';
      });
  }

  subscribeToChart((value) => {
    chart = value;
    fetchHits();
  });

  // Re-reads every filter value so checkbox toggles re-filter the cached
  // hits. The reads must be unconditional: if nothing is read (e.g. before
  // any hits load), Alpine would have no dependencies to track.
  Alpine.effect(() => {
    const filters = Alpine.store('transitFilters') as Record<string, Record<string, boolean>>;
    for (const group of ['transit', 'natal', 'aspect', 'motion']) {
      for (const name of Object.keys(filters[group])) void filters[group][name];
    }
    closeTooltip();
    calendar.refetchEvents();
  });
}
