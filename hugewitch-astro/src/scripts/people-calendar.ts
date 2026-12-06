// The People tab calendar: one FullCalendar showing transits for every
// checked person (one color per person), filtered by the Alpine
// `peopleFilters` store.

import { Calendar } from 'fullcalendar';
import dayGridPlugin from 'fullcalendar/daygrid';
import themePlugin from 'fullcalendar/themes/monarch';
import Alpine from 'alpinejs';
import { type Person } from '../lib/people';
import { setDate, subscribeToDate } from './date-channels';
import { transitLabel } from '../lib/format';
import { peopleList, personKey } from './people-store';
import { addDays, groupTransits, type TransitHit } from '../lib/transits';
import { calendarTooltipOptions, closeTooltip } from './tooltip';
import { createMoonPhaseMarker } from './moon-phases';

export const personColorToken = (index: number) => `--color-person-${(index % 6) + 1}`;

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function postJson(url: string, body: unknown, signal: AbortSignal, failure: string) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || failure);
  return result;
}

export function initPeopleCalendar(el: HTMLElement, errorsEl: HTMLElement) {
  const charts = new Map<string, { location: { tz: string } }>();
  const results = new Map<string, { tz: string; hits: TransitHit[] }>();
  const errors = new Map<string, string>();
  let range: { start: string; days: number } | null = null;
  let generation = 0;

  function filters() {
    return Alpine.store('peopleFilters') as Record<string, Record<string, boolean>>;
  }

  function renderErrors() {
    errorsEl.textContent = '';
    for (const [name, message] of errors) {
      if (!filters().people[name]) continue;
      const row = document.createElement('p');
      row.className = 'error';
      row.setAttribute('role', 'alert');
      row.textContent = `${name}: ${message}`;
      errorsEl.append(row);
    }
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
      const current = filters();
      success(peopleList().flatMap((person, index) => {
        const result = results.get(personKey(person));
        if (!current.people[person.name] || !result) return [];
        return groupTransits(result.hits, result.tz,
          (hit) => Boolean(current.natal[hit.natal] && current.aspect[hit.aspect]
            && current.motion[hit.is_retrograde ? 'Retrograde' : 'Direct']))
          .map((span, spanIndex) => ({
            id: `${index}-${spanIndex}`,
            title: `${person.name}: ${transitLabel(span.transit, span.aspect, span.natal, span.closest.is_retrograde)}`,
            start: span.firstDate,
            end: addDays(span.lastDate, 1),
            allDay: true,
            color: `var(${personColorToken(index)})`,
            contrastColor: 'var(--color-white)',
            extendedProps: { span, person: person.name, tz: result.tz },
          }));
      }));
    },
    ...calendarTooltipOptions(),
    datesSet({ start, end }) {
      range = { start: localDate(start), days: Math.round((end.getTime() - start.getTime()) / 86_400_000) };
      void moon.load(range.start, range.days, (failure) => {
        const row = document.createElement('p');
        row.className = 'error';
        row.setAttribute('role', 'alert');
        row.textContent = failure;
        errorsEl.append(row);
      });
      setDate('peopleView', calendar.formatIso(calendar.getDate(), true));
      results.clear();
      generation += 1;
      syncFetches();
    },
  });
  calendar.render();

  subscribeToDate('peopleView', (date) => {
    if (calendar.formatIso(calendar.getDate(), true) !== date) calendar.gotoDate(date);
  });

  // datesSet doesn't fire for the initial render, so seed the range from the
  // view once the async render pipeline has produced it.
  function seedRange(attempt = 0) {
    if (range) return;
    const view = calendar.view;
    if (view) {
      range = { start: localDate(view.activeStart), days: Math.round((view.activeEnd.getTime() - view.activeStart.getTime()) / 86_400_000) };
      syncFetches();
      return;
    }
    if (attempt < 20) requestAnimationFrame(() => seedRange(attempt + 1));
  }
  seedRange();

  async function fetchPerson(person: Person, startedGeneration: number) {
    if (!range) return;
    const request = new AbortController();
    try {
      let chart = charts.get(personKey(person));
      if (!chart) {
        const result = await postJson('/api/chart', { date: person.date, time: person.time, cityId: person.cityId }, request.signal, 'Unable to load chart.');
        chart = result.chart;
        charts.set(personKey(person), chart!);
      }
      const result = await postJson('/api/forecast', { chart, start: range.start, days: range.days }, request.signal, 'Unable to load transits.');
      if (generation !== startedGeneration) return;
      results.set(personKey(person), { tz: 'America/New_York', hits: result.transits });
      errors.delete(person.name);
    } catch (reason) {
      if (generation !== startedGeneration) return;
      results.set(personKey(person), { tz: 'America/New_York', hits: [] });
      errors.set(person.name, reason instanceof Error ? reason.message : 'Unable to load transits.');
    }
    closeTooltip();
    calendar.refetchEvents();
    renderErrors();
  }

  function syncFetches() {
    const current = filters();
    for (const person of peopleList()) {
      if (current.people[person.name] && !results.has(personKey(person))) void fetchPerson(person, generation);
    }
  }

  // Checkbox toggles: fetch newly selected people, re-filter cached hits.
  Alpine.effect(() => {
    const current = filters();
    const list = peopleList();
    for (const person of list) void current.people[person.name];
    // Drop caches whose person was removed or whose birth data changed.
    const validKeys = new Set(list.map(personKey));
    for (const key of [...charts.keys()]) if (!validKeys.has(key)) charts.delete(key);
    for (const key of [...results.keys()]) if (!validKeys.has(key)) results.delete(key);
    for (const name of [...errors.keys()]) if (!list.some((person) => person.name === name)) errors.delete(name);
    for (const name of Object.keys(current.natal)) void current.natal[name];
    for (const name of Object.keys(current.aspect)) void current.aspect[name];
    for (const name of Object.keys(current.motion)) void current.motion[name];
    syncFetches();
    closeTooltip();
    calendar.refetchEvents();
    renderErrors();
  });
}
