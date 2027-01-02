// The People tab calendar: one FullCalendar showing transits for every
// checked person (one color per person), filtered by the URL
// `people_filters` param.

import { Calendar } from 'fullcalendar';
import dayGridPlugin from 'fullcalendar/daygrid';
import themePlugin from 'fullcalendar/themes/monarch';
import { type Person } from '../lib/people';
import { getPeople, personKey, loadPeople, subscribePeople } from './people-data';
import { parsePeopleFilters, defaultPeopleFilters, type PeopleFilterState } from '../lib/url-resolver';
import { parseHouseSystem } from '../lib/house-system';
import { addDays, attachSigns, groupTransits, isSameBody, type PositionsResponse, type TransitEvent, type TransitSpan } from '../lib/transits';
import { createTooltipOptions, closeTooltip } from './tooltip';
import { createMoonPhaseMarker } from './moon-phases';
import { observationStore, subscribe as subscribeObservation } from './observation-state';
import { setDateParts } from './date-channels';
import { formatLocalDate, instantToWall } from '../lib/observation-time';
import { buildPaddedUtcRange } from '../lib/utc-range';
import { MAX_ORB } from '../lib/transit-config';
import 'temporal-polyfill/global';

const personColorToken = (index: number) => `--color-person-${(index % 6) + 1}`;

function eventColor(person: Person, index: number): string {
  return person.color || `var(${personColorToken(index)})`;
}

// Pick dark or light text for maximum contrast against a background color.
// Same luminance threshold as the Sass text-color() function.
function personTextColor(bg: string): string {
  if (bg.startsWith('var(')) return 'var(--color-white)';
  const hex = bg.replace('#', '');
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma > 128 ? '#222' : '#eee';
}

async function postJson(url: string, body: unknown, signal: AbortSignal, failure: string) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal, credentials: 'include' });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || failure);
  return result;
}

async function getJson(url: string, signal: AbortSignal, failure: string) {
  const response = await fetch(url, { method: 'GET', signal, credentials: 'include' });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || failure);
  return result;
}

// R2: Build a padded UTC range from the local observation range

function spanToEvent(span: TransitSpan, spanIndex: number, person: Person, index: number, result: { tz: string; hits: TransitEvent[] }, isMonthView: boolean, mundane = false) {
  if (isMonthView) {
    return {
      id: `${index}-${spanIndex}`,
      title: `${transitLabel(span.transit, span.aspect, span.natal, span.closest.is_retrograde, span.closest.natal_retrograde)}`,
      start: span.firstDate,
      end: addDays(span.lastDate, 1),
      allDay: true,
      color: eventColor(person, index),
      contrastColor: personTextColor(eventColor(person, index)),
      extendedProps: { span, person: person.name, tz: result.tz, mundane },
    };
  } else {
    return {
      id: `${index}-${spanIndex}`,
      title: `${person.name}: ${transitLabel(span.transit, span.aspect, span.natal, span.closest.is_retrograde, span.closest.natal_retrograde)}`,
      start: span.firstUtc,
      end: span.lastUtc,
      allDay: false,
      color: eventColor(person, index),
      contrastColor: personTextColor(eventColor(person, index)),
      extendedProps: { span, person: person.name, tz: result.tz, mundane },
    };
  }
}

import { transitLabel } from '../lib/format';

export function initPeopleCalendar(el: HTMLElement, errorsEl: HTMLElement) {
  const charts = new Map<string, { location: { tz: string } }>();
  // Each result is tied to the request it was loaded for (visible range plus
  // step size). A result from another range must never be rendered and must
  // never suppress a refetch.
  const results = new Map<string, { tz: string; hits: TransitEvent[]; key: string }>();
  // Transiting-body signs come from the positions series, which does not depend
  // on the person: one series per visible range serves every row.
  const positions = new Map<string, PositionsResponse>();
  const errors = new Map<string, string>();
  const birthData = new Map<string, { birth_date: string; birth_time: string; birth_city_id: string }>();

  // Loading overlay: shown while the calendar has no data for the visible
  // range, so an empty grid reads as "loading" instead of "broken".
  // The middle column of a view is always `main.main`, and the throbber is
  // attached there, so every view finds it the same way.
  // The middle column of a view is always `main.main`, and the throbber is
  // attached there, so every view finds it the same way.
  const wrap = el.closest('.people-calendar-wrap');
  const mainEl = el.closest('main.main');
  const loader = mainEl?.querySelector<HTMLElement>('[data-calendar-loader]') ?? null;
  let pendingRequests = 0;

  function setLoading(loading: boolean): void {
    if (wrap) wrap.setAttribute('aria-busy', loading ? 'true' : 'false');
    if (!loader) return;
    loader.classList.toggle('is-loading', loading);
    loader.setAttribute('aria-hidden', loading ? 'false' : 'true');
  }

  // R2: Separate focus date from forecast range
  let forecastRange: { start: string; days: number } | null = null;
  let focusDate: string | null = null; // 'YYYY-MM-DD' in observation place timezone
  let generation = 0;

  /**
   * Key of the forecast request for the visible range: padded UTC range plus
   * step size. A result loaded for another key belongs to another range and
   * must not be rendered nor block a refetch.
   */
  function currentRequestKey(): string | null {
    if (!forecastRange) return null;
    const stepHours = 1;
    const padded = buildPaddedUtcRange(forecastRange.start, forecastRange.days, getCalendarTimeZone());
    return `${padded.utcStart}:${padded.utcDays}:${stepHours}`;
  }

  /**
   * Key of the positions request for the visible range. The series is sampled
   * daily and interpolated at each peak, so the key is the local range plus the
   * timezone, not the padded UTC forecast range.
   */
  function positionsKey(): string | null {
    if (!forecastRange) return null;
    return `${forecastRange.start}:${forecastRange.days}:${getCalendarTimeZone()}`;
  }

  function positionsForRange(): PositionsResponse | undefined {
    const key = positionsKey();
    return key ? positions.get(key) : undefined;
  }

  /** True while the visible range has no transits for the checked people. */
  function visibleRangePending(): boolean {
    const key = currentRequestKey();
    if (!key) return false;
    const selected = selectedIds();
    const checked = getPeople().filter((person) => selected.has(person.id));
    if (checked.length === 0) return false;
    return checked.some((person) => results.get(personKey(person))?.key !== key);
  }

  /**
   * The throbber covers every moment the calendar cannot show the visible
   * range: a request in flight, or a range whose transits are not loaded yet.
   */
  function updateLoading(): void {
    setLoading(pendingRequests > 0 || visibleRangePending());
  }

  function beginRequest(): void {
    pendingRequests += 1;
    updateLoading();
  }

  function endRequest(): void {
    pendingRequests = Math.max(0, pendingRequests - 1);
    updateLoading();
  }

  function highlightFocusDate() {
    // Scoped to this calendar: several calendars can be on the page at once
    // (the People tab and its alt-nav twin), and each owns its own cells.
    el.querySelectorAll<HTMLElement>('[role="cell"].date-selected').forEach((cell) => {
      cell.classList.remove('date-selected');
    });
    if (focusDate) {
      const cell = el.querySelector<HTMLElement>(`[role="cell"][data-date="${focusDate}"]`);
      if (cell) cell.classList.add('date-selected');
    }
  }

  // In-flight request deduplication: key -> { controller, promise, generation }
  const inflight = new Map<string, { controller: AbortController; promise: Promise<void>; generation: number }>();

  // Filter state lives in the URL (?people_filters=group:name,...).
  function filters(): PeopleFilterState {
    if (typeof window === 'undefined') return defaultPeopleFilters();
    const raw = new URLSearchParams(window.location.search).get('people_filters');
    return raw !== null ? parsePeopleFilters(raw) : defaultPeopleFilters();
  }

  // Orb limit lives in the URL (?people_orb=0.8). It is a display filter: the
  // span is the days within this orb of exact. Default MAX_ORB keeps every hit.
  function currentOrbLimit(): number {
    if (typeof window === 'undefined') return MAX_ORB;
    const raw = new URLSearchParams(window.location.search).get('people_orb');
    const value = raw !== null ? Number(raw) : MAX_ORB;
    return Number.isFinite(value) ? Math.min(Math.max(value, 0.1), MAX_ORB) : MAX_ORB;
  }

  // The People-tab selection lives in the URL (?people=id1,id2).
  function selectedIds(): Set<string> {
    if (typeof window === 'undefined') return new Set();
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('people') ?? '';
    return new Set(raw.split(',').map((id) => id.trim()).filter(Boolean));
  }

  function renderErrors() {
    errorsEl.textContent = '';
    const selected = selectedIds();
    const people = getPeople();
    for (const [name, message] of errors) {
      if (name === 'Mundane transits') {
        if (!filters().mundaneTransits) continue;
      } else {
        const person = people.find((p) => p.name === name);
        if (!person || !selected.has(person.id)) continue;
      }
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

  // The calendar runs in the observation place timezone. Formatting its dates
  // with the browser timezone shifts the range by a day for every browser that
  // is not on the place timezone.
  // Declared before the calendar is created: `datesSet` fires while
  // `calendar.render()` runs and formats the first range.
  const dateFormatters = new Map<string, Intl.DateTimeFormat>();

  function dateFormatter(timeZone: string): Intl.DateTimeFormat {
    let formatter = dateFormatters.get(timeZone);
    if (!formatter) {
      formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      dateFormatters.set(timeZone, formatter);
    }
    return formatter;
  }

  // Initialize focusDate from observation store
  const initialTz = getCalendarTimeZone();
  const initialFocusDate = formatLocalDate(observationStore().instantUtc, initialTz);
  focusDate = initialFocusDate;

  const moon = createMoonPhaseMarker();

  const WEEK_START_FIRST_DAY: Record<string, number> = { sunday: 0, monday: 1 };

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
    buttons: {
      today: {
        click: () => {
          // "today" moves the shared observation to today's date in the
          // calendar timezone, keeping the wall-clock time, so the date wheel
          // follows the calendar. The store subscription navigates and
          // highlights; FullCalendar's own today() still runs after this.
          const wall = instantToWall(new Date().toISOString(), getCalendarTimeZone());
          setDateParts(wall.year, wall.month, wall.day);
        },
      },
    },
    height: 'auto',
    timeZone: getCalendarTimeZone(), // R4: native IANA timezone in v7
    events: (info, success) => {
      const current = filters();
      const viewType = (info as { view?: { type: string } }).view?.type ?? 'dayGridMonth';
      const isMonthView = viewType === 'dayGridMonth';
      const orbThreshold = currentOrbLimit();
      // Only results loaded for the visible range may be rendered. Results of
      // another range are invisible here, so the calendar does not show
      // transits of a month the user already navigated away from.
      const rangeKey = currentRequestKey();
      const selected = selectedIds();

      const events = getPeople().flatMap((person, index) => {
        const result = results.get(personKey(person));
        if (!selected.has(person.id) || !result) return [];
        // Without a range there is nothing to compare against: keep the
        // result, it belongs to the range the calendar is about to show.
        if (rangeKey && result.key !== rangeKey) return [];
        const spans = attachSigns(
          groupTransits(result.hits, result.tz,
            (event) => Boolean(!isSameBody(event) && current.natal[event.p2_name] && current.aspect[event.aspect]
              && current.motion[event.is_retrograde ? 'Retrograde' : 'Direct']),
            orbThreshold
          ),
          positionsForRange(),
        );
        return spans.map((span: TransitSpan, spanIndex: number) => spanToEvent(span, spanIndex, person, index, result, isMonthView));
      });

      // Add mundane transits if checkbox is checked
      const showMundane = current.mundaneTransits ?? false;
      if (showMundane) {
        const mundaneResult = results.get('mundane') as { tz: string; hits: TransitEvent[]; key: string } | undefined;
        if (mundaneResult && (!rangeKey || mundaneResult.key === rangeKey)) {
          // Mundane pairs have no natal chart: both bodies are transiting, so
          // the "Natal points" filter group does not gate them.
          // A pair is Retrograde when either body is retrograde; Direct when
          // neither is. Both per-body flags stay on the event for the label/tooltip.
          const include = (event: TransitEvent) => Boolean(!isSameBody(event) && current.aspect[event.aspect]
            && current.motion[(event.is_retrograde || event.natal_retrograde) ? 'Retrograde' : 'Direct']);
          const filtered = attachSigns(
            groupTransits(mundaneResult.hits, mundaneResult.tz, include, orbThreshold),
            positionsForRange(),
          );
          // Create a pseudo-person for mundane transits with grey color
          const mundanePerson = { name: 'Mundane', color: '#444' } as Person;
          // Use a high index so mundane events appear on top
          const mundaneIndex = getPeople().length + 100;
          const mundaneEvents = filtered.map((span: TransitSpan, spanIndex: number) => spanToEvent(span, spanIndex, mundanePerson, mundaneIndex, mundaneResult, isMonthView, true));
          events.push(...mundaneEvents);
        }
      }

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
        void moon.load(forecastRange.start, forecastRange.days, getCalendarTimeZone(), (failure) => {
          const row = document.createElement('p');
          row.className = 'error';
          row.setAttribute('role', 'alert');
          row.textContent = failure;
          errorsEl.append(row);
        });
        syncFetches();
        updateLoading();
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
  // The place identity is tracked so that an instant change (the date wheel)
  // does not invalidate the forecasts that are already loading.
  const placeIdentity = (place: { id: string; timezone: string } | null): string | null =>
    place ? `${place.id}:${place.timezone}` : null;
  let currentPlace = placeIdentity(observationStore().place);

  subscribeObservation((observation) => {
    const { instantUtc, place } = observation;
    const tz = place?.timezone ?? 'America/New_York';
    const nextPlace = placeIdentity(place);
    const placeChanged = nextPlace !== currentPlace;
    currentPlace = nextPlace;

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

    // A place change is a refetch trigger (R3): the results belong to the
    // old timezone and the request key changes with it.
    if (placeChanged) {
      generation += 1;
      for (const { controller } of inflight.values()) controller.abort();
      inflight.clear();
      results.clear();
      syncFetches();
      updateLoading();
    }
  });

  // Re-fetch events when the selected people or filters change (URL).
  function onSelectionChange() {
    refresh();
  }
  document.body.addEventListener('htmx:pushedIntoHistory', onSelectionChange);
  window.addEventListener('popstate', onSelectionChange);

  function localDate(date: Date) {
    const parts: Record<string, string> = {};
    for (const part of dateFormatter(getCalendarTimeZone()).formatToParts(date)) {
      if (part.type !== 'literal') parts[part.type] = part.value;
    }
    return `${parts.year}-${parts.month}-${parts.day}`;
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
    const stepHours = 1;

    // R2: Build padded UTC range from local observation range
    const tz = getCalendarTimeZone();
    const paddedRange = buildPaddedUtcRange(forecastRange.start, forecastRange.days, tz);

    const rangeKey = `${paddedRange.utcStart}:${paddedRange.utcDays}:${stepHours}`;
    // The in-flight map holds one request per person, so the dedup key needs
    // the person too. The range key alone would make every person after the
    // first await the first person's response and never load its own transits.
    const key = `${personKey(person)}:${rangeKey}`;

    // Deduplication: if a request for this key is already in flight, wait for it.
    // A request started in an older generation would be dropped on arrival, so
    // it is replaced instead of awaited.
    const existing = inflight.get(key);
    if (existing) {
      if (existing.generation === startedGeneration) {
        try {
          await existing.promise;
        } catch {
          // Ignore errors from aborted/failed requests - they'll be handled by the original caller
        }
        return;
      }
      existing.controller.abort();
      inflight.delete(key);
    }

    const controller = new AbortController();

    beginRequest();

    const promise = (async () => {
      try {
        let chart = charts.get(personKey(person));
        if (!chart) {
          const houseSystem = parseHouseSystem(new URLSearchParams(window.location.search).get('house_system'));
          const result = await postJson('/api/chart', { birth_date: person.birth_date, birth_time: person.birth_time, birth_city_id: person.birth_city_id, house_system: houseSystem }, controller.signal, 'Unable to load chart.');
          chart = result.chart;
          charts.set(personKey(person), chart!);
        }
        // R2: Send padded UTC range to API
        const result = await postJson('/api/forecast', { chart, start: paddedRange.utcStart, days: paddedRange.utcDays, step_hours: stepHours }, controller.signal, 'Unable to load transits.');
        if (generation !== startedGeneration) return;
        // The calendar timezone is the observation place's timezone. The natal
        // chart's own timezone must never be used for a forecast.
        const tz = getCalendarTimeZone();
        results.set(personKey(person), { tz, hits: result.transits, key: rangeKey });
        errors.delete(person.name);
      } catch (reason) {
        if (generation !== startedGeneration) return;
        // Don't treat AbortError as a real error
        if (reason instanceof Error && reason.name === 'AbortError') return;
        console.error(`People forecast failed for ${person.name} (${forecastRange?.start}, ${forecastRange?.days} days):`, reason);
        const tz = getCalendarTimeZone();
        results.set(personKey(person), { tz, hits: [], key: rangeKey });
        errors.set(person.name, reason instanceof Error ? reason.message : 'Unable to load transits.');
      } finally {
        closeTooltip();
        calendar.refetchEvents();
        renderErrors();
        endRequest();
      }
    })();

    inflight.set(key, { controller, promise, generation: startedGeneration });
    try {
      await promise;
    } finally {
      // Only remove our own entry: a replacement request may already use the key.
      if (inflight.get(key)?.promise === promise) inflight.delete(key);
    }
  }

  /**
   * Load the transiting bodies' positions for the visible range. Signs are
   * decoration: a failure leaves the calendar intact, only unsigned.
   */
  async function ensurePositions(startedGeneration: number) {
    const range = forecastRange;
    if (!range) return;
    const key = `${range.start}:${range.days}:${getCalendarTimeZone()}`;
    if (positions.has(key)) return;

    const inflightKey = `positions:${key}`;
    const existing = inflight.get(inflightKey);
    if (existing) {
      if (existing.generation === startedGeneration) {
        try { await existing.promise; } catch {}
        return;
      }
      existing.controller.abort();
      inflight.delete(inflightKey);
    }

    const controller = new AbortController();
    const promise = (async () => {
      try {
        // One extra day so the series brackets a peak on the last visible day.
        const result = await postJson('/api/positions', {
          start: range.start,
          timezone: getCalendarTimeZone(),
          days: range.days + 1,
          step_hours: 24,
        }, controller.signal, 'Unable to load body positions.');
        if (generation !== startedGeneration) return;
        // Only the visible range is ever rendered, so one series is enough.
        positions.clear();
        positions.set(key, result);
      } catch (reason) {
        if (generation !== startedGeneration) return;
        if (reason instanceof Error && reason.name === 'AbortError') return;
        console.error('People positions failed:', reason);
      } finally {
        calendar.refetchEvents();
      }
    })();

    inflight.set(inflightKey, { controller, promise, generation: startedGeneration });
    try { await promise; } finally {
      if (inflight.get(inflightKey)?.promise === promise) inflight.delete(inflightKey);
    }
  }

  function syncFetches() {
    const selected = selectedIds();
    if (!forecastRange) {
      seedRange();
    }
    void ensurePositions(generation);
    // A person must be refetched when the visible range (or the step size)
    // changed: the cached result belongs to another range.
    const rangeKey = currentRequestKey();
    for (const person of getPeople()) {
      if (!selected.has(person.id)) continue;
      const result = results.get(personKey(person));
      if (result && rangeKey && result.key === rangeKey) continue;
      void fetchPerson(person, generation);
    }
    if (filters().mundaneTransits) void fetchMundane(generation);
    updateLoading();
  }

  async function fetchMundane(startedGeneration: number) {
    if (!forecastRange) {
      // forecastRange not yet initialized; wait for seedRange to complete
      return;
    }
    const tz = getCalendarTimeZone();
    const paddedRange = buildPaddedUtcRange(forecastRange.start, forecastRange.days, tz);
    const rangeKey = `${paddedRange.utcStart}:${paddedRange.utcDays}:1`;
    const key = `mundane:${rangeKey}`;
    const existing = inflight.get(key);
    if (existing) {
      if (existing.generation === startedGeneration) { try { await existing.promise; } catch {} return; }
      existing.controller.abort();
      inflight.delete(key);
    }
    const controller = new AbortController();
    beginRequest();
    const promise = (async () => {
      try {
        const forecastResult = await getJson(
          `/api/mundane?start=${encodeURIComponent(paddedRange.utcStart)}&days=${paddedRange.utcDays}`,
          controller.signal,
          'Unable to load mundane transits.',
        );
        if (generation !== startedGeneration) return;
        results.set('mundane', { tz, hits: forecastResult.transits, key: rangeKey });
        errors.delete('Mundane transits');
      } catch (reason) {
        if (generation !== startedGeneration) return;
        if (reason instanceof Error && reason.name === 'AbortError') return;
        results.set('mundane', { tz, hits: [], key: rangeKey });
        errors.set('Mundane transits', reason instanceof Error ? reason.message : 'Unable to load mundane transits.');
      } finally {
        closeTooltip();
        calendar.refetchEvents();
        renderErrors();
        endRequest();
      }
    })();
    inflight.set(key, { controller, promise, generation: startedGeneration });
    try { await promise; } finally {
      if (inflight.get(key)?.promise === promise) inflight.delete(key);
    }
  }

  // R3: Refetch when filters, selected people, or forecast config change
  function refresh() {
    const list = getPeople();
    for (const person of list) {
      void person.color;
    }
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
    syncFetches();
    closeTooltip();
    calendar.refetchEvents();
    renderErrors();
  }

  // Week start is a profile setting; apply it once loaded and when the settings
  // tab changes it.
  function applyWeekStart(weekStart: string): void {
    calendar.setOption('firstDay', WEEK_START_FIRST_DAY[weekStart] ?? 0);
  }
  void import('../lib/pb-profile')
    .then(({ fetchWeekStart }) => fetchWeekStart())
    .then(applyWeekStart)
    .catch(() => {});
  document.body.addEventListener('week-start-changed', (event) => {
    applyWeekStart((event as CustomEvent<{ weekStart: string }>).detail.weekStart);
  });

  // Filter groups are read from the URL; refresh when the URL changes.
  // People records arrive from the server; refresh when they load or change.
  subscribePeople(refresh);
  void loadPeople();

  // A house-system change invalidates every cached chart and forecast.
  document.body.addEventListener('house-system-changed', () => {
    charts.clear();
    results.clear();
    refresh();
  });
}
