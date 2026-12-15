// The horizontal date/time wheel bar: year, month, day, hour and minute
// wheels bound to the shared observation store.
//
// Each wheel is a `dile-wheel-picker` custom element. Changing any wheel
// composes a full wall-clock value in the observation place timezone and
// writes it to the store. The store subscription then pushes the committed
// value back into every wheel, so the wheels always show what is stored.
//
// A bar without hour and minute wheels is date-only: it writes the calendar
// date and keeps the wall-clock time that is already stored, so a date-only
// view never disturbs the time of another tab.
//
// Setting `wheel.value` from code does not emit `dile-wheel-picker-changed`,
// so the sync loop cannot feed back into the store.

import '@dile/ui/components/wheel-picker/wheel-picker.js';
import { getDateTime, setDateTime, setDateParts, setYear, type LocalDateTime } from './date-channels';
import { subscribe as subscribeObservation } from './observation-state';

const YEAR_MIN = 1800;
const YEAR_MAX = 2399;

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

interface WheelPickerElement extends HTMLElement {
  items: { value: string; label: string }[];
  value?: string;
}

/**
 * The wheels a bar can control. A bar may omit the time wheels (date-only)
 * or every wheel but the year (year-only).
 */
type WheelPart = 'year' | 'month' | 'day' | 'hour' | 'minute';

/** Which parts of the wall clock a bar edits. */
type WheelMode = 'full' | 'date' | 'year';

interface WheelBarElements {
  year: WheelPickerElement;
  month: WheelPickerElement | null;
  day: WheelPickerElement | null;
  hour: WheelPickerElement | null;
  minute: WheelPickerElement | null;
  error: HTMLElement;
}

/** Days in a month for the given year (1-indexed month). */
function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** Clamp a day to the length of the given month. */
function clampDay(year: number, month: number, day: number): number {
  return Math.min(Math.max(day, 1), daysInMonth(year, month));
}

function yearItems(): { value: string; label: string }[] {
  return Array.from({ length: YEAR_MAX - YEAR_MIN + 1 }, (_, index) => {
    const year = YEAR_MIN + index;
    return { value: String(year), label: String(year) };
  });
}

function monthItems(): { value: string; label: string }[] {
  return MONTHS.map((label, index) => ({ value: String(index + 1), label }));
}

function dayItems(year: number, month: number): { value: string; label: string }[] {
  return Array.from({ length: daysInMonth(year, month) }, (_, index) => ({
    value: String(index + 1),
    label: String(index + 1),
  }));
}

function hourItems(): { value: string; label: string }[] {
  return Array.from({ length: 24 }, (_, index) => ({
    value: String(index),
    label: String(index).padStart(2, '0'),
  }));
}

function minuteItems(): { value: string; label: string }[] {
  return Array.from({ length: 60 }, (_, index) => ({
    value: String(index),
    label: String(index).padStart(2, '0'),
  }));
}

/**
 * Wire a wheel bar. Returns a teardown function.
 */
export async function initDateWheelBar(root: HTMLElement): Promise<() => void> {
  // The wheels are custom elements. Wait for the upgrade so that setting
  // `items` and `value` hits the Lit properties and not a plain JS property.
  await customElements.whenDefined('dile-wheel-picker');

  const elements: WheelBarElements = {
    year: root.querySelector('[data-wheel="year"]') as WheelPickerElement,
    month: root.querySelector('[data-wheel="month"]') as WheelPickerElement | null,
    day: root.querySelector('[data-wheel="day"]') as WheelPickerElement | null,
    hour: root.querySelector('[data-wheel="hour"]') as WheelPickerElement | null,
    minute: root.querySelector('[data-wheel="minute"]') as WheelPickerElement | null,
    error: root.querySelector('[data-wheel-error]') as HTMLElement,
  };

  // The wheels that are present decide what the bar edits:
  //   year only -> the year, keeping the month, day, and time
  //   no time wheels -> the calendar date, keeping the wall-clock time
  //   everything -> the full wall clock
  const mode: WheelMode = !elements.month && !elements.day
    ? 'year'
    : elements.hour && elements.minute ? 'full' : 'date';

  // The current wall-clock fields, kept in sync with the store.
  let current: LocalDateTime = getDateTime();
  // Guards the store subscription while we are writing to the store.
  let applying = false;

  function setError(message: string): void {
    if (elements.error) elements.error.textContent = message;
  }

  /** Push a value into every wheel without emitting change events. */
  function syncWheels(value: LocalDateTime): void {
    elements.year.value = String(value.year);
    if (elements.month) elements.month.value = String(value.month);
    if (elements.day) elements.day.value = String(value.day);
    if (elements.hour) elements.hour.value = String(value.hour);
    if (elements.minute) elements.minute.value = String(value.minute);
  }

  /** Rebuild the day wheel for the given year/month and select the day. */
  function syncDayItems(year: number, month: number, day: number): void {
    if (!elements.day) return;
    elements.day.items = dayItems(year, month);
    elements.day.value = String(clampDay(year, month, day));
  }

  function apply(next: LocalDateTime): void {
    const clamped = { ...next, day: clampDay(next.year, next.month, next.day) };
    applying = true;
    const ok = mode === 'year'
      ? setYear(clamped.year)
      : mode === 'date'
        ? setDateParts(clamped.year, clamped.month, clamped.day)
        : setDateTime(clamped);
    applying = false;
    if (!ok) {
      // The date does not exist in this timezone. Keep the wheels on the
      // stored value and tell the user.
      setError('That date does not exist in this location (daylight saving gap).');
      current = getDateTime();
      syncDayItems(current.year, current.month, current.day);
      syncWheels(current);
      return;
    }
    setError('');
    // Read the stored value back: a date-only write keeps the wall-clock
    // time, and a daylight saving gap can move it forward.
    current = getDateTime();
    syncDayItems(current.year, current.month, current.day);
    syncWheels(current);
  }

  // Initial item lists and values.
  elements.year.items = yearItems();
  if (elements.month) elements.month.items = monthItems();
  if (elements.hour) elements.hour.items = hourItems();
  if (elements.minute) elements.minute.items = minuteItems();
  current = getDateTime();
  syncDayItems(current.year, current.month, current.day);
  syncWheels(current);

  function onWheelChange(part: WheelPart, raw: string): void {
    if (applying) return;
    const numeric = Number(raw);
    if (!Number.isFinite(numeric)) return;

    const next: LocalDateTime = { ...current };
    if (part === 'year') {
      next.year = numeric;
      next.day = clampDay(next.year, next.month, next.day);
    } else if (part === 'month') {
      next.month = numeric;
      next.day = clampDay(next.year, next.month, next.day);
    } else if (part === 'day') {
      next.day = numeric;
    } else if (part === 'hour') {
      next.hour = numeric;
    } else if (part === 'minute') {
      next.minute = numeric;
    }
    apply(next);
  }

  const listeners: Array<[WheelPickerElement, WheelPart]> = [
    [elements.year, 'year'],
  ];
  if (elements.month) listeners.push([elements.month, 'month']);
  if (elements.day) listeners.push([elements.day, 'day']);
  if (elements.hour) listeners.push([elements.hour, 'hour']);
  if (elements.minute) listeners.push([elements.minute, 'minute']);

  const handlers = listeners.map(([wheel, part]) => {
    const handler = (event: Event) => {
      const { value } = (event as CustomEvent<{ value: string }>).detail;
      onWheelChange(part, value);
    };
    wheel.addEventListener('dile-wheel-picker-changed', handler);
    return [wheel, handler] as const;
  });

  // Keep the wheels in step with the store (URL restore, place change, scrub).
  const unsubscribe = subscribeObservation(() => {
    if (applying) return;
    // getDateTime() resolves the wall clock in the current place timezone.
    const next = getDateTime();
    const sameDate = next.year === current.year && next.month === current.month
      && next.day === current.day;
    const sameTime = next.hour === current.hour && next.minute === current.minute;
    if (mode === 'year') {
      // A year-only bar shows the year and nothing else.
      if (next.year === current.year) return;
      current = next;
      syncWheels(current);
      return;
    }
    if (sameDate && (mode === 'date' || sameTime)) {
      return;
    }
    current = next;
    syncDayItems(current.year, current.month, current.day);
    syncWheels(current);
  });

  return () => {
    unsubscribe();
    for (const [wheel, handler] of handlers) {
      wheel.removeEventListener('dile-wheel-picker-changed', handler);
    }
  };
}
