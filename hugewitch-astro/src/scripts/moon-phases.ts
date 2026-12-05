// Marks calendar day cells on the dates the moon phase name changes,
// including the intermediate phases (crescent/gibbous). Data comes straight
// from the tasta.space moon API (CORS-enabled, no server involved):
// https://api.tasta.space/moon — one cached request per calendar month.

import { addDays } from '../lib/transits';

const months = new Map<string, Promise<Map<string, { name: string; emoji: string }>>>();

interface CalendarDay {
  date: string;
  phase_name: string;
  emoji: string;
}

function monthPhases(month: string, timeZone: string): Promise<Map<string, { name: string; emoji: string }>> {
  const key = `${month}|${timeZone}`;
  let pending = months.get(key);
  if (!pending) {
    pending = fetch(`https://api.tasta.space/v1/moon/calendar?month=${month}&tz=${encodeURIComponent(timeZone)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Moon phase lookup failed (HTTP ${response.status}).`);
        const result = await response.json();
        return new Map((result.data.days as CalendarDay[]).map((day) => [day.date, { name: day.phase_name, emoji: day.emoji }]));
      });
    pending.catch(() => months.delete(key));
    months.set(key, pending);
  }
  return pending;
}

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function createMoonPhaseMarker() {
  const phaseByDate = new Map<string, { emoji: string; name: string }>();
  const cells = new Map<string, HTMLElement>();

  function decorate(el: HTMLElement, date: string) {
    const phase = phaseByDate.get(date);
    if (!phase || el.querySelector('.moon-change-label')) return;
    el.classList.add('moon-change');
    const tag = document.createElement('span');
    tag.className = 'moon-change-label';
    tag.textContent = phase.emoji;
    tag.title = phase.name;
    tag.setAttribute('role', 'img');
    tag.setAttribute('aria-label', phase.name);
    el.append(tag);
  }

  return {
    dayCellDidMount(info: { date: Date; el: HTMLElement }) {
      const date = localDate(info.date);
      cells.set(date, info.el);
      decorate(info.el, date);
    },

    dayCellWillUnmount(info: { date: Date }) {
      cells.delete(localDate(info.date));
    },

    async load(start: string, days: number, onError: (message: string) => void) {
      try {
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        // Include the day before the range so a change on the first day counts.
        const dates = Array.from({ length: days + 1 }, (_, index) => addDays(start, index - 1));
        const needed = [...new Set(dates.map((date) => date.slice(0, 7)))];
        const maps = await Promise.all(needed.map((month) => monthPhases(month, timeZone)));
        const byDate = new Map<string, { name: string; emoji: string }>();
        for (const map of maps) for (const [date, phase] of map) byDate.set(date, phase);

        phaseByDate.clear();
        for (let index = 1; index < dates.length; index++) {
          const current = byDate.get(dates[index]);
          const previous = byDate.get(dates[index - 1]);
          if (current && previous && current.name !== previous.name) {
            phaseByDate.set(dates[index], current);
          }
        }
        for (const [date, el] of cells) decorate(el, date);
      } catch (error) {
        onError(error instanceof Error ? error.message : 'Unable to load moon phases.');
      }
    },
  };
}
