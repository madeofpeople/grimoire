// Marks calendar day cells on the dates the moon phase name changes,
// including the intermediate phases (crescent/gibbous). Moon phase is
// calculated locally with suncalc — no API calls, no rate limits.

import { addDays } from '../lib/transits';
import { getMoonIllumination } from 'suncalc';

interface CalendarDay {
  date: string;
  phase_name: string;
  emoji: string;
}

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function moonPhase(date: Date): { name: string; emoji: string } {
  const phase = getMoonIllumination(date).phase;

  if (phase < 0.035 || phase > 0.965) return { name: 'New Moon', emoji: '🌑' };
  if (phase < 0.215) return { name: 'Waxing Crescent', emoji: '🌒' };
  if (phase < 0.285) return { name: 'First Quarter', emoji: '🌓' };
  if (phase < 0.465) return { name: 'Waxing Gibbous', emoji: '🌔' };
  if (phase < 0.535) return { name: 'Full Moon', emoji: '🌕' };
  if (phase < 0.715) return { name: 'Waning Gibbous', emoji: '🌖' };
  if (phase < 0.785) return { name: 'Last Quarter', emoji: '🌗' };
  return { name: 'Waning Crescent', emoji: '🌘' };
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

    async load(start: string, days: number, onError: (message: string) => void) {
      try {
        const dates = Array.from({ length: days + 1 }, (_, index) => addDays(start, index - 1));

        const byDate = new Map<string, { name: string; emoji: string }>();
        for (const dateStr of dates) {
          const date = new Date(dateStr + 'T00:00:00');
          byDate.set(dateStr, moonPhase(date));
        }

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
