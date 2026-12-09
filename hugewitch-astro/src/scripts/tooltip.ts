// Vanilla click-tooltip for calendar transit entries. One tooltip at a time;
// closes on Escape or an outside click.

import { formatDegree } from '../lib/format';
import type { TransitSpan } from '../lib/transits';

const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const formatDate = (date: string) => shortDate.format(new Date(`${date}T00:00:00Z`));
const formatPeakDate = (iso: string) => shortDate.format(new Date(iso));
const formatTime = (iso: string, tz?: string) => new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', timeZone: tz || 'UTC' }).format(new Date(iso));

let tooltip: HTMLDivElement | null = null;

export function closeTooltip() {
  tooltip?.remove();
  tooltip = null;
}

export function openTooltip(span: TransitSpan, anchor: HTMLElement, person?: string, tz?: string) {
  closeTooltip();
  const title = `${span.transit} ${span.aspect} natal ${span.natal}`;
  let birthday = '';
  let natalTz = '';
  try {
    const store = (window as unknown as { Alpine?: { store: (name: string) => { people: Array<{ name: string; birth_date: string; birth_city_tz?: string }> } } }).Alpine?.store('peopleList');
    const foundPerson = store?.people.find((item) => item.name === person);
    if (person) {
      birthday = person.birth_date;
      natalTz = person.birth_city_tz ?? '';
    }
  } catch {}

  tooltip = document.createElement('div');
  tooltip.className = 'transit-tooltip';
  tooltip.setAttribute('role', 'dialog');
  tooltip.setAttribute('aria-label', person ? `${person}: ${title}` : title);
  const rect = anchor.getBoundingClientRect();
  tooltip.style.top = `${rect.bottom + window.scrollY + 6}px`;
  tooltip.style.left = `${Math.min(rect.left, window.innerWidth - 300) + window.scrollX}px`;

  const heading = document.createElement('p');
  heading.className = 'transit-tooltip-title';
  heading.textContent = title;
  tooltip.append(heading);

  const rows: [string, string][] = [
    ...(person ? [['Person', person] as [string, string]] : []),
    ...(birthday ? [['Birthday', birthday] as [string, string]] : []),
    ...(natalTz ? [['Natal tz', natalTz] as [string, string]] : []),
    ['Dates', span.firstDate === span.lastDate
      ? formatDate(span.firstDate)
      : `${formatDate(span.firstDate)} – ${formatDate(span.lastDate)}`],
    ['Peak', `${formatPeakDate(span.peakUtc)} · ${formatTime(span.peakUtc, tz || 'UTC')} ${tz || 'UTC'} · orb ${formatDegree(span.peakOrb)}`],
    ['Closest', `${formatDate(span.closest.date)} · orb ${formatDegree(span.closest.orb_diff)}`],
    ['Natal house', String(span.natalHouse)],
    ['Retrograde', span.closest.is_retrograde ? 'Yes' : 'No'],
    ['Combust', span.closest.is_combust ? 'Yes' : 'No'],
  ];
  const list = document.createElement('dl');
  for (const [term, detail] of rows) {
    const dt = document.createElement('dt');
    dt.textContent = term;
    const dd = document.createElement('dd');
    dd.textContent = detail;
    list.append(dt, dd);
  }
  tooltip.append(list);
  document.body.append(tooltip);
}

// Calendar wiring: click opens the tooltip; on hover-capable devices it also
// opens after a short hover delay and closes when the pointer leaves.
const HOVER_DELAY_MS = 450;

interface EventInfo {
  el: HTMLElement;
  event: { extendedProps: Record<string, unknown> };
  jsEvent?: Event;
}

export function calendarTooltipOptions() {
  const canHover = window.matchMedia('(hover: hover)').matches;
  let hoverTimer = 0;

  function open(info: EventInfo) {
    openTooltip(info.event.extendedProps.span as TransitSpan, info.el, info.event.extendedProps.person as string | undefined, info.event.extendedProps.tz as string | undefined);
  }

  return {
    eventClick(info: EventInfo) {
      info.jsEvent?.preventDefault();
      window.clearTimeout(hoverTimer);
      open(info);
    },
    eventMouseEnter(info: EventInfo) {
      if (!canHover) return;
      window.clearTimeout(hoverTimer);
      hoverTimer = window.setTimeout(() => open(info), HOVER_DELAY_MS);
    },
    eventMouseLeave() {
      window.clearTimeout(hoverTimer);
      if (canHover) closeTooltip();
    },
  };
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeTooltip();
});
document.addEventListener('mousedown', (event) => {
  if (tooltip && !tooltip.contains(event.target as Node)) closeTooltip();
});
