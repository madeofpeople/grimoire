// Marks calendar day cells on the dates the moon phase name changes,
// including the intermediate phases (crescent/gibbous). Phases come from
// Kerykeion via /api/moon-phases.

import { addDays } from '../lib/transits';

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

interface MoonPhaseDay {
  date: string;
  name: string;
  emoji: string;
}

export function createMoonPhaseMarker() {
  const phaseByDate = new Map<string, { emoji: string; name: string }>();
  const cells = new Map<string, HTMLElement>();

  function decorate(el: HTMLElement, date: string) {
    const phase = phaseByDate.get(date);
    if (!phase || el.querySelector('.fc-moon-phase')) return;

    // Mark day cell for flex layout
    el.classList.add('has-moon-phase');

    const footer = document.createElement('div');
    footer.className = 'fc-moon-footer';
    footer.innerHTML = `<span class="fc-moon-phase" title="${phase.name}" role="img" aria-label="${phase.name}">${phase.emoji}</span>`;

    // Append to day cell (info.el) - will be positioned at bottom via flexbox
    el.appendChild(footer);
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

    async load(start: string, days: number, timezone: string, onError: (message: string) => void) {
      try {
        const response = await fetch(
          `/api/moon-phases?start=${encodeURIComponent(addDays(start, -1))}&days=${days}&timezone=${encodeURIComponent(timezone)}`,
          { credentials: 'include' },
        );
        if (!response.ok) throw new Error(`Moon phases failed (HTTP ${response.status}).`);
        const data = await response.json();
        const byDate = new Map<string, { name: string; emoji: string }>();
        for (const phase of (data.phases ?? []) as MoonPhaseDay[]) {
          byDate.set(phase.date, { name: phase.name, emoji: phase.emoji });
        }

        const dates = Array.from({ length: days + 1 }, (_, index) => addDays(start, index - 1));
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
