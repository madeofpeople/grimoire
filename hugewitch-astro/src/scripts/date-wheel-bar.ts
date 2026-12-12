// The horizontal date/time wheel bar: year, month, day, hour and minute
// wheels bound to the shared observation store.
//
// Each wheel is a `dile-wheel-picker` custom element. Changing any wheel
// composes a full wall-clock value in the observation place timezone and
// writes it to the store. The store subscription then pushes the committed
// value back into every wheel, so the wheels always show what is stored.
//
// Setting `wheel.value` from code does not emit `dile-wheel-picker-changed`,
// so the sync loop cannot feed back into the store.

import '@dile/ui/components/wheel-picker/wheel-picker.js';
import { getDateTime, setDateTime, type LocalDateTime } from './date-channels';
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

interface WheelBarElements {
  year: WheelPickerElement;
  month: WheelPickerElement;
  day: WheelPickerElement;
  hour: WheelPickerElement;
  minute: WheelPickerElement;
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
    month: root.querySelector('[data-wheel="month"]') as WheelPickerElement,
    day: root.querySelector('[data-wheel="day"]') as WheelPickerElement,
    hour: root.querySelector('[data-wheel="hour"]') as WheelPickerElement,
    minute: root.querySelector('[data-wheel="minute"]') as WheelPickerElement,
    error: root.querySelector('[data-wheel-error]') as HTMLElement,
  };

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
    elements.month.value = String(value.month);
    elements.day.value = String(value.day);
    elements.hour.value = String(value.hour);
    elements.minute.value = String(value.minute);
  }

  /** Rebuild the day wheel for the given year/month and select the day. */
  function syncDayItems(year: number, month: number, day: number): void {
    elements.day.items = dayItems(year, month);
    elements.day.value = String(clampDay(year, month, day));
  }

  function apply(next: LocalDateTime): void {
    const clamped = { ...next, day: clampDay(next.year, next.month, next.day) };
    applying = true;
    const ok = setDateTime(clamped);
    applying = false;
    if (!ok) {
      // Spring-forward gap: the wall time does not exist in this timezone.
      // Keep the wheels on the stored value and tell the user.
      setError('That time does not exist in this location (daylight saving gap).');
      current = getDateTime();
      syncDayItems(current.year, current.month, current.day);
      syncWheels(current);
      return;
    }
    setError('');
    current = clamped;
    syncDayItems(current.year, current.month, current.day);
    syncWheels(current);
  }

  // Initial item lists and values.
  elements.year.items = yearItems();
  elements.month.items = monthItems();
  elements.hour.items = hourItems();
  elements.minute.items = minuteItems();
  current = getDateTime();
  syncDayItems(current.year, current.month, current.day);
  syncWheels(current);

  function onWheelChange(part: keyof Omit<WheelBarElements, 'error'>, raw: string): void {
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

  const listeners: Array<[WheelPickerElement, keyof Omit<WheelBarElements, 'error'>]> = [
    [elements.year, 'year'],
    [elements.month, 'month'],
    [elements.day, 'day'],
    [elements.hour, 'hour'],
    [elements.minute, 'minute'],
  ];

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
    if (next.year === current.year && next.month === current.month
      && next.day === current.day && next.hour === current.hour && next.minute === current.minute) {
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
