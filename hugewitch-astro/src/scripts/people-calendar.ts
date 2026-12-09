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
import { addDays, groupTransits, type TransitHit, type TransitSpan } from '../lib/transits';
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

function orbWindowDays(maxOrb: number, speed: number): number {
  return (2 * maxOrb) / speed;
}

function orbWindowHours(maxOrb: number, speed: number): number {
  return orbWindowDays(maxOrb, speed) * 24;
}

function spanToEvent(span: TransitSpan, spanIndex: number, person: Person, index: number, result: { tz: string; hits: TransitHit[] }, isMonthView: boolean) {
  const peakDate = new Date(span.peakUtc);
  const orbDays = orbWindowDays(span.maxOrb, span.speed);
  const orbHours = orbWindowHours(span.maxOrb, span.speed);

  if (isMonthView) {
    const spanDays = Math.min(orbDays, 7);
    const startDate = new Date(peakDate.getTime() - (spanDays / 2) * 86_400_000);
    const endDate = new Date(peakDate.getTime() + (spanDays / 2) * 86_400_000);
    return {
      id: `${index}-${spanIndex}`,
      title: `${person.name}: ${transitLabel(span.transit, span.aspect, span.natal, span.closest.is_retrograde)}`,
      start: startDate.toISOString().slice(0, 10),
      end: new Date(endDate.getTime() + 86_400_000).toISOString().slice(0, 10),
      allDay: true,
      color: `var(${personColorToken(index)})`,
      contrastColor: 'var(--color-white)',
      extendedProps: { span, person: person.name, tz: result.tz, orbDays: spanDays },
    };
  } else {
    const startMs = peakDate.getTime() - (orbHours / 2) * 3_600_000;
    const endMs = peakDate.getTime() + (orbHours / 2) * 3_600_000;
    return {
      id: `${index}-${spanIndex}`,
      title: `${person.name}: ${transitLabel(span.transit, span.aspect, span.natal, span.closest.is_retrograde)}`,
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString(),
      allDay: false,
      color: `var(${personColorToken(index)})`,
      contrastColor: 'var(--color-white)',
      extendedProps: { span, person: person.name, tz: result.tz, orbHours },
    };
  }
}

export function initPeopleCalendar(el: HTMLElement, errorsEl: HTMLElement) {
  const charts = new Map<string, { location: { tz: string } }>();
  const results = new Map<string, { tz: string; hits: TransitHit[] }>();
  const errors = new Map<string, string>();
  const birthData = new Map<string, { birth_date: string; birth_time: string; birth_city_id: string }>();
  let range: { start: string; days: number } | null = null;
  let generation = 0;


  // In-flight request deduplication: key -> { controller, promise }
  const inflight = new Map<string, { controller: AbortController; promise: Promise<void> }>();

  function filters() {
    return Alpine.store('peopleFilters') as Record<string, Record<string, boolean>> & { orbThreshold: number; stepHours: number };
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

  function getReadingLocationTz(): string | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const saved = localStorage.getItem('grimoire.location');
      if (saved) {
        const loc = JSON.parse(saved);
        return loc.timezone || null;
      }
    } catch {
      // ignore malformed saved location
    }
    return null;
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
    events: (info, success) => {
      const current = filters();
      const viewType = info.view?.type ?? "dayGridMonth";
      const isMonthView = viewType === 'dayGridMonth';
      const orbThreshold = current.orbThreshold ?? 5;

      const events = peopleList().flatMap((person, index) => {
        const result = results.get(personKey(person));
        if (!current.people[person.name] || !result) return [];
        return groupTransits(result.hits, result.tz,
          (hit) => Boolean(current.natal[hit.natal] && current.aspect[hit.aspect]
            && current.motion[hit.is_retrograde ? 'Retrograde' : 'Direct']),
          orbThreshold
        ).map((span: TransitSpan, spanIndex: number) => spanToEvent(span, spanIndex, person, index, result, isMonthView));
      });

      success(events);
    },
    ...calendarTooltipOptions(),
    datesSet({ start, end }) {
      range = { start: localDate(start), days: Math.round((end.getTime() - start.getTime()) / 86_400_000) };
      // Abort all in-flight requests for the old range
      for (const { controller } of inflight.values()) controller.abort();
      inflight.clear();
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
    console.log('[people-calendar] date changed', { date, currentCalDate: calendar.formatIso(calendar.getDate(), true) });
    if (calendar.formatIso(calendar.getDate(), true) !== date) calendar.gotoDate(date);
  });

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
    const current = filters();
    const stepHours = current.stepHours ?? 1;
    const key = `${personKey(person)}:${range.start}:${range.days}:${stepHours}`;

    // Deduplication: if a request for this key is already in flight, wait for it
    const existing = inflight.get(key);
    if (existing) {
      try {
        await existing.promise;
      } catch {
        // Ignore errors from aborted/failed requests - they'll be handled by the original caller
      }
      return;
    }

    const controller = new AbortController();
    const personName = person.name;
    const totalStart = performance.now();
    let chartTime = 0;
    let forecastTime = 0;

    const promise = (async () => {
      try {
        let chart = charts.get(personKey(person));
        if (!chart) {
          const chartStart = performance.now();
          const result = await postJson('/api/chart', { birth_date: person.birth_date, birth_time: person.birth_time, birth_city_id: person.birth_city_id }, controller.signal, 'Unable to load chart.');
          chartTime = performance.now() - chartStart;
          chart = result.chart;
          charts.set(personKey(person), chart!);
        }
        const forecastStart = performance.now();
        const result = await postJson('/api/forecast', { chart, start: range.start, days: range.days, step_hours: stepHours }, controller.signal, 'Unable to load transits.');
        forecastTime = performance.now() - forecastStart;
        if (generation !== startedGeneration) return;
        const tz = getReadingLocationTz() ?? chart!.location.tz;
        results.set(personKey(person), { tz, hits: result.transits });
        errors.delete(person.name);
      } catch (reason) {
        if (generation !== startedGeneration) return;
        // Don't treat AbortError as a real error
        if (reason instanceof Error && reason.name === 'AbortError') return;
        console.error(`People forecast failed for ${person.name} (${range?.start}, ${range?.days} days):`, reason);
        const tz = getReadingLocationTz() ?? 'America/New_York';
        results.set(personKey(person), { tz, hits: [] });
        errors.set(person.name, reason instanceof Error ? reason.message : 'Unable to load transits.');
      } finally {
        const totalTime = performance.now() - totalStart;
        console.log(`[TIMING] ${personName}: total=${totalTime.toFixed(0)}ms chart=${chartTime.toFixed(0)}ms forecast=${forecastTime.toFixed(0)}ms (range: ${range?.start}, ${range?.days}d)`);
        closeTooltip();
        calendar.refetchEvents();
        renderErrors();
      }
    })();

    inflight.set(key, { controller, promise });
    try {
      await promise;
    } finally {
      inflight.delete(key);
    }
  }

  function syncFetches() {
    const current = filters();
    for (const person of peopleList()) {
      if (current.people[person.name] && !results.has(personKey(person))) void fetchPerson(person, generation);
    }
  }

  Alpine.effect(() => {
    const current = filters();
    const list = peopleList();
    for (const person of list) void current.people[person.name];
    const validKeys = new Set(list.map(personKey));
    for (const person of list) {
      const key = personKey(person);
      const curr = { birth_date: person.birth_date, birth_time: person.birth_time, birth_city_id: person.birth_city_id };
      const prev = birthData.get(key);
      birthData.set(key, curr);
      if (prev && (prev.birth_date !== curr.birth_date || prev.birth_time !== curr.birth_time || prev.birth_city_id !== curr.birth_city_id)) {
        charts.delete(key);
        results.delete(key);
      }
    }
    for (const key of [...charts.keys()]) if (!validKeys.has(key)) charts.delete(key);
    for (const key of [...results.keys()]) if (!validKeys.has(key)) results.delete(key);
    for (const name of [...errors.keys()]) if (!list.some((person) => person.name === name)) errors.delete(name);
    for (const name of Object.keys(current.natal)) void current.natal[name];
    for (const name of Object.keys(current.aspect)) void current.aspect[name];
    for (const name of Object.keys(current.motion)) void current.motion[name];
    void current.orbThreshold;
    void current.stepHours;
    syncFetches();
    closeTooltip();
    calendar.refetchEvents();
    renderErrors();
  });
}