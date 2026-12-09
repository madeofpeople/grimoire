// Alpine component for the mini month grid + dile-wheel-picker, bound to a
// named date channel (one per view).

import Alpine from 'alpinejs';
import { getDate, setDate, subscribeToDate } from './date-channels';
import '@dile/ui/components/wheel-picker/wheel-picker.js';

const monthName = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
const wheelDate = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
// The wheel lists this many days on each side of the committed date and
// re-centers after each (debounced) pick.
const WHEEL_RADIUS = 182;
const WHEEL_DEBOUNCE_MS = 500;

interface WheelPickerElement extends HTMLElement {
  items: { value: string; label: string }[];
  value?: string;
}

function iso(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function todayIso() {
  const now = new Date();
  return iso(now.getFullYear(), now.getMonth(), now.getDate());
}

export function registerMiniCalendar() {
  Alpine.data('miniCalendar', (channel: string) => ({
    selected: '',
    year: 0,
    month: 0,
    weekdays: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
    wheelTimer: 0,

    init() {
      this.selected = getDate(channel) ?? todayIso();
      if (!getDate(channel)) setDate(channel, this.selected);
      this.showMonthOf(this.selected);
      subscribeToDate(channel, (date) => {
        this.selected = date;
        this.showMonthOf(date);
        this.syncWheel();
      });

      const wheel = this.$root.querySelector('dile-wheel-picker') as WheelPickerElement;
      this.syncWheel();
      wheel.addEventListener('dile-wheel-picker-changed', (event) => {
        const { value } = (event as CustomEvent<{ value: string }>).detail;
        window.clearTimeout(this.wheelTimer);
        this.wheelTimer = window.setTimeout(() => setDate(channel, value), WHEEL_DEBOUNCE_MS);
      });

      // Fallback: handle day clicks via DOM delegation in case Alpine's
      // @click inside x-for doesn't fire. Uses data-date attribute for reliability.
      this.$root.addEventListener('click', (event) => {
        const target = event.target as HTMLElement;
        const btn = target.closest('.mini-calendar-grid button') as HTMLElement | null;
        if (!btn) return;
        const date = btn.dataset.date;
        if (!date) return;
        console.log('[miniCalendar] fallback click', { channel, date });
        setDate(channel, date);
      });
    },

    showMonthOf(date: string) {
      const [year, month] = date.split('-').map(Number);
      this.year = year;
      this.month = month - 1;
    },

    get title() {
      return monthName.format(new Date(this.year, this.month, 1));
    },

    get blanks() {
      return new Date(this.year, this.month, 1).getDay();
    },

    get days() {
      const count = new Date(this.year, this.month + 1, 0).getDate();
      return Array.from({ length: count }, (_, index) => ({
        num: index + 1,
        date: iso(this.year, this.month, index + 1),
      }));
    },

    shift(delta: number) {
      const moved = new Date(this.year, this.month + delta, 1);
      this.year = moved.getFullYear();
      this.month = moved.getMonth();
    },

    pick(date: string) {
      console.log('[miniCalendar] pick called', { channel, date });
      setDate(channel, date);
    },

    syncWheel() {
      const wheel = this.$root.querySelector('dile-wheel-picker') as WheelPickerElement | null;
      if (!wheel) return;
      const [year, month, day] = this.selected.split('-').map(Number);
      wheel.items = Array.from({ length: WHEEL_RADIUS * 2 + 1 }, (_, index) => {
        const date = new Date(year, month - 1, day + index - WHEEL_RADIUS);
        return { value: iso(date.getFullYear(), date.getMonth(), date.getDate()), label: wheelDate.format(date) };
      });
      wheel.value = this.selected;
    },
  }));
}
