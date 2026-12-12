// The People tab calendar: one FullCalendar showing transits for every
// checked person (one color per person), filtered by the Alpine
// `peopleFilters` store.

import { Calendar } from 'fullcalendar';
import dayGridPlugin from 'fullcalendar/daygrid';
import themePlugin from 'fullcalendar/themes/monarch';
import Alpine from 'alpinejs';
import { type Person } from '../lib/people';
import { peopleList, personKey } from './people-store';
import { addDays, groupTransits, type TransitHit, type TransitSpan } from '../lib/transits';
import { createTooltipOptions, closeTooltip } from './tooltip';
import { createMoonPhaseMarker } from './moon-phases';
import { observationStore, subscribe as subscribeObservation } from './observation-state';
import { formatLocalDate, instantToWall, formatInstantUtc } from '../lib/observation-time';
import { Temporal } from 'temporal-polyfill';
import 'temporal-polyfill/global';

export const personColorToken = (index: number) => `--color-person-${(index % 6) + 1}`;

async function postJson(url: string, body: unknown, signal: AbortSignal, failure: string) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || failure);
  return result;
}

// R2: Build a padded UTC range from the local observation range
function buildPaddedUtcRange(localStart: string, localDays: number, timeZone: string): { utcStart: string; utcDays: number } {
  // Local range start at 00:00:00 in observation timezone
  const localStartZoned = Temporal.ZonedDateTime.from({
    timeZone,
    year: parseInt(localStart.slice(0, 4), 10),
    month: parseInt(localStart.slice(5, 7), 10),
    day: parseInt(localStart.slice(8, 10), 10),
    hour: 0, minute: 0, second: 0,
  });

  // Local range end (exclusive) at 00:00:00 of the day after the last visible day
  const localEndZoned = localStartZoned.add({ days: localDays });

  // Get offsets at boundaries
  const startOffset = localStartZoned.offsetNanoseconds / 1_000_000_000; // seconds
  const endOffset = localEndZoned.offsetNanoseconds / 1_000_000_000; // seconds

  // UTC instants of the local boundaries
  const utcStartInstant = localStartZoned.toInstant();
  const utcEndInstant = localEndZoned.toInstant();

  // Pad by the zone offsets
  const paddedStartInstant = utcStartInstant.subtract({ seconds: startOffset });
  const paddedEndInstant = utcEndInstant.add({ seconds: endOffset });

  // Round padded start down to UTC day boundary
  const paddedStartZoned = paddedStartInstant.toZonedDateTimeISO('UTC');
  const roundedStartZoned = Temporal.ZonedDateTime.from({
    timeZone: 'UTC',
    year: paddedStartZoned.year,
    month: paddedStartZoned.month,
    day: paddedStartZoned.day,
    hour: 0, minute: 0, second: 0,
  });

  // Calculate padded days - convert paddedEndInstant to UTC ZonedDateTime
  const paddedEndZoned = paddedEndInstant.toZonedDateTimeISO('UTC');
  const utcDays = Math.ceil(roundedStartZoned.until(paddedEndZoned).total('days'));

  return {
    utcStart: formatInstantUtc(roundedStartZoned.toInstant().toString()).slice(0, 10), // UTC date only
    utcDays: Math.max(1, Math.min(365, utcDays)), // clamp to 1-365
  };
}

function spanToEvent(span: TransitSpan, spanIndex: number, person: Person, index: number, result: { tz: string; hits: TransitHit[] }, isMonthView: boolean) {
  if (isMonthView) {
    return {
      id: `${index}-${spanIndex}`,
      title: `${person.name}: ${transitLabel(span.transit, span.aspect, span.natal, span.closest.is_retrograde)}`,
      start: span.firstDate,
      end: addDays(span.lastDate, 1),
      allDay: true,
      color: `var(${personColorToken(index)})`,
      contrastColor: 'var(--color-white)',
      extendedProps: { span, person: person.name, tz: result.tz },
    };
  } else {
    return {
      id: `${index}-${spanIndex}`,
      title: `${person.name}: ${transitLabel(span.transit, span.aspect, span.natal, span.closest.is_retrograde)}`,
      start: span.firstUtc,
      end: span.lastUtc,
      allDay: false,
      color: `var(${personColorToken(index)})`,
      contrastColor: 'var(--color-white)',
      extendedProps: { span, person: person.name, tz: result.tz },
    };
  }
}

import { transitLabel } from '../lib/format';

export function initPeopleCalendar(el: HTMLElement, errorsEl: HTMLElement) {
  const charts = new Map<string, { location: { tz: string } }>();
  const results = new Map<string, { tz: string; hits: TransitHit[] }>();
  const errors = new Map<string, string>();
  const birthData = new Map<string, { birth_date: string; birth_time: string; birth_city_id: string }>();

  // R2: Separate focus date from forecast range
  let forecastRange: { start: string; days: number } | null = null;
  let focusDate: string | null = null; // 'YYYY-MM-DD' in observation place timezone
  let generation = 0;

  function highlightFocusDate() {
    document.querySelectorAll<HTMLElement>('[role="cell"].date-selected').forEach((el) => {
      el.classList.remove('date-selected');
    });
    if (focusDate) {
      const cell = document.querySelector<HTMLElement>(`[role="cell"][data-date="${focusDate}"]`);
      if (cell) cell.classList.add('date-selected');
    }
  }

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

  // Get the observation place timezone for the calendar
  function getCalendarTimeZone(): string {
    const place = observationStore().place;
    return place?.timezone ?? 'America/New_York';
  }

  // Initialize focusDate from observation store
  const initialTz = getCalendarTimeZone();
  const initialFocusDate = formatLocalDate(observationStore().instantUtc, initialTz);
  focusDate = initialFocusDate;

  const moon = createMoonPhaseMarker();

  // R4: Set FullCalendar timeZone from observation place
  const calendar = new Calendar(el, {
    plugins: [themePlugin, dayGridPlugin],
    colorScheme: 'dark',
    initialView: 'dayGridMonth',
    dayCellTopClass: 'day-cell-top',
    dayCellDidMount: moon.dayCellDidMount,
    dayCellWillUnmount: moon.dayCellWillUnmount,
    initialDate: focusDate, // Already initialized from observation store
    headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,dayGridWeek,dayGridDay' },
    height: 'auto',
    timeZone: getCalendarTimeZone(), // R4: native IANA timezone in v7
    events: (info, success) => {
      const current = filters();
      const viewType = (info as { view?: { type: string } }).view?.type ?? 'dayGridMonth';
      const isMonthView = viewType === 'dayGridMonth';
      const orbThreshold = Number(current.orbThreshold ?? 5);

      const events = peopleList().flatMap((person, index) => {
        const result = results.get(personKey(person));
        if (!current.people[person.id] || !result) return [];
        return groupTransits(result.hits, result.tz,
          (hit) => Boolean(current.natal[hit.natal] && current.aspect[hit.aspect]
            && current.motion[hit.is_retrograde ? 'Retrograde' : 'Direct']),
          orbThreshold
        ).map((span: TransitSpan, spanIndex: number) => spanToEvent(span, spanIndex, person, index, result, isMonthView));
      });

      success(events);
    },
    ...createTooltipOptions(getCalendarTimeZone()),
    datesSet({ start, end }) {
      const newRange = { start: localDate(start), days: Math.round((end.getTime() - start.getTime()) / 86_400_000) };

      // R3: Only refetch if the visible range actually changed
      if (!forecastRange || forecastRange.start !== newRange.start || forecastRange.days !== newRange.days) {
        forecastRange = newRange;
        // Abort all in-flight requests for the old range
        for (const { controller } of inflight.values()) controller.abort();
        inflight.clear();
        generation += 1;
        highlightFocusDate();
        void moon.load(forecastRange.start, forecastRange.days, (failure) => {
          const row = document.createElement('p');
          row.className = 'error';
          row.setAttribute('role', 'alert');
          row.textContent = failure;
          errorsEl.append(row);
        });
        syncFetches();
      } else {
        // Range unchanged — just update highlight
        highlightFocusDate();
      }
    },
  });
  calendar.render();

  // R1: Subscribe to the shared observation store
  // instant change → update focusDate (highlight), don't refetch unless outside visible range
  // place change → update timeZone, re-group events, refetch
  subscribeObservation((observation) => {
    const { instantUtc, place } = observation;
    const tz = place?.timezone ?? 'America/New_York';

    // Update calendar timezone if place changed
    if (calendar.getOption('timeZone') !== tz) {
      calendar.setOption('timeZone', tz);
      // Update tooltip options to use the new timezone
      const tooltipOpts = createTooltipOptions(tz);
      calendar.setOption('eventClick', tooltipOpts.eventClick);
      calendar.setOption('eventMouseEnter', tooltipOpts.eventMouseEnter);
      calendar.setOption('eventMouseLeave', tooltipOpts.eventMouseLeave);
      // Regroup existing events into new timezone (refetch will happen via generation bump below)
      calendar.refetchEvents();
    }

    // Update focus date from the instant
    const newFocusDate = formatLocalDate(instantUtc, tz);

    // Check if the new focus date is outside the current visible range
    let shouldRefetch = false;
    if (forecastRange) {
      const view = calendar.view;
      if (view) {
        const activeStart = localDate(view.activeStart);
        const activeEnd = localDate(view.activeEnd);
        // If focus date is outside visible range, we need to navigate
        if (newFocusDate < activeStart || newFocusDate >= activeEnd) {
          shouldRefetch = true;
        }
      }
    } else {
      // No range yet, will be seeded
      shouldRefetch = true;
    }

    focusDate = newFocusDate;

    if (shouldRefetch) {
      calendar.gotoDate(newFocusDate);
    } else {
      // Inside visible range: just update highlight
      highlightFocusDate();
    }

    // Place change is a refetch trigger (R3)
    // The generation bump will cause refetch in syncFetches
    if (place) {
      generation += 1;
      syncFetches();
    }
  });

  // Re-fetch events when people/natal/aspect/motion filters change
  Alpine.effect(() => {
    const current = filters();
    for (const id of Object.keys(current.people ?? {})) {
      void current.people[id];
    }
    syncFetches();
    calendar.refetchEvents();
  });

  function localDate(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function seedRange(attempt = 0) {
    if (forecastRange) return;
    const view = calendar.view;
    if (view) {
      forecastRange = { start: localDate(view.activeStart), days: Math.round((view.activeEnd.getTime() - view.activeStart.getTime()) / 86_400_000) };
      syncFetches();
      return;
    }
    if (attempt < 20) requestAnimationFrame(() => seedRange(attempt + 1));
  }
  seedRange();

  async function fetchPerson(person: Person & { id: string }, startedGeneration: number) {
    if (!forecastRange) {
      // Range not yet seeded; wait for it before fetching
      await new Promise<void>((resolve) => {
        const attempt = () => {
          if (forecastRange) resolve();
          else requestAnimationFrame(attempt);
        };
        attempt();
      });
      if (!forecastRange) return; // give up if still null
    }
    const current = filters();
    const stepHours = Number(current.stepHours ?? 1);
    
    // R2: Build padded UTC range from local observation range
    const tz = getCalendarTimeZone();
    const paddedRange = buildPaddedUtcRange(forecastRange.start, forecastRange.days, tz);
    
    const key = `${personKey(person)}:${paddedRange.utcStart}:${paddedRange.utcDays}:${stepHours}`;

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
        // R2: Send padded UTC range to API
        const result = await postJson('/api/forecast', { chart, start: paddedRange.utcStart, days: paddedRange.utcDays, step_hours: stepHours }, controller.signal, 'Unable to load transits.');
        forecastTime = performance.now() - forecastStart;
        if (generation !== startedGeneration) return;
        const tz = getCalendarTimeZone() ?? chart!.location.tz;
        results.set(personKey(person), { tz, hits: result.transits });
        errors.delete(person.name);
      } catch (reason) {
        if (generation !== startedGeneration) return;
        // Don't treat AbortError as a real error
        if (reason instanceof Error && reason.name === 'AbortError') return;
        console.error(`People forecast failed for ${person.name} (${forecastRange?.start}, ${forecastRange?.days} days):`, reason);
        const tz = getCalendarTimeZone() ?? 'America/New_York';
        results.set(personKey(person), { tz, hits: [] });
        errors.set(person.name, reason instanceof Error ? reason.message : 'Unable to load transits.');
      } finally {
        const totalTime = performance.now() - totalStart;
        console.log(`[TIMING] ${personName}: total=${totalTime.toFixed(0)}ms chart=${chartTime.toFixed(0)}ms forecast=${forecastTime.toFixed(0)}ms (range: ${forecastRange?.start}, ${forecastRange?.days}d)`);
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
    const checked = peopleList().filter((p) => current.people[p.id]);
    console.log('[people-calendar] syncFetches', {
      checked: checked.map((p) => p.name),
      generation,
      hasRange: !!forecastRange,
      rangeStart: forecastRange?.start,
    });
    if (!forecastRange) {
      seedRange();
    }
    for (const person of peopleList()) {
      if (current.people[person.id] && !results.has(personKey(person))) void fetchPerson(person, generation);
    }
  }

  // R3: Refetch when filters, selected people, or forecast config change
  Alpine.effect(() => {
    const current = filters();
    const list = peopleList();
    for (const person of list) void current.people[person.id];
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

export function getSyncFetches(): (() => void) | null {
  return null; // No longer exposed globally; use observation store instead
}