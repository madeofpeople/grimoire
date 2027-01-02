// Vanilla click-tooltip for calendar transit entries. One tooltip at a time;
// closes on Escape or an outside click.

import { aspectPhrase, formatDegree } from '../lib/format';
import { pointLabel } from '../lib/astrology';
import type { TransitSpan } from '../lib/transits';
import { getPeople } from './people-data';

let tooltip: HTMLDivElement | null = null;
let recentlyOpened = 0; // timestamp of last tooltip open via click

export function closeTooltip() {
  tooltip?.remove();
  tooltip = null;
}

export interface TooltipAction {
  label: string;
  onClick: () => void;
}

export function openTooltip(
  span: TransitSpan,
  anchor: HTMLElement,
  person?: string,
  timeZone: string = 'UTC',
  action?: TooltipAction,
  mundane = false,
) {
  closeTooltip();
  const title = `${pointLabel(span.transit)} ${aspectPhrase(span.aspect)} natal ${pointLabel(span.natal)}`;
  let birthday = '';
  let natalTz = '';
  try {
    const foundPerson = getPeople().find((item) => item.name === person);
    if (foundPerson) {
      birthday = foundPerson.birth_date;
      natalTz = foundPerson.birth_city_tz ?? '';
    }
  } catch {}

  // R4: Use observation place timezone for all date/time formatting
  const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone });
  const formatDate = (date: string) => shortDate.format(new Date(`${date}T00:00:00Z`));
  const formatPeakDate = (iso: string) => shortDate.format(new Date(iso));
  const formatTime = (iso: string) => new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(iso));

  tooltip = document.createElement('div');
  tooltip.className = 'transit-tooltip';
  tooltip.setAttribute('role', 'dialog');
  tooltip.setAttribute('aria-label', person ? `${person}: ${title}` : title);
  const rect = anchor.getBoundingClientRect();
  // Guard against window not being available (SSR)
  const scrollY = typeof window !== 'undefined' ? window.scrollY : 0;
  const innerWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
  const rectLeft = rect.left;
  tooltip.style.top = `${rect.bottom + scrollY + 6}px`;
  tooltip.style.left = `${Math.min(rectLeft, innerWidth - 300) + (typeof window !== 'undefined' ? window.scrollX : 0)}px`;

  const heading = document.createElement('p');
  heading.className = 'transit-tooltip-title';
  heading.textContent = title;
  tooltip.append(heading);
  // R4: Use observation place timezone for all date/time formatting
  const peakRows: [string, string][] = span.peakOrb === 0
    ? [
        ['Peak', `${formatPeakDate(span.peakUtc)} · ${formatTime(span.peakUtc)} ${timeZone} · orb ${formatDegree(span.peakOrb)}`],
        ['Closest', `${formatDate(span.closest.date)} · orb ${formatDegree(span.closest.orb_diff)}`],
      ]
    : [
        ['Closest in range', `${formatPeakDate(span.peakUtc)} · ${formatTime(span.peakUtc)} ${timeZone} · orb ${formatDegree(span.peakOrb)}`],
      ];
  const rows: [string, string][] = [
    ...(person ? [['Person', person] as [string, string]] : []),
    ...(birthday ? [['Birthday', birthday] as [string, string]] : []),
    ...(natalTz ? [['Natal tz', natalTz] as [string, string]] : []),
    ['Dates', span.firstDate === span.lastDate
      ? formatDate(span.firstDate)
      : `${formatDate(span.firstDate)} – ${formatDate(span.lastDate)}`],
    ...peakRows,
    ['Natal house', String(span.natalHouse)],
    ['Retrograde', span.closest.is_retrograde ? 'Yes' : 'No'],
    [mundane ? 'Other body retrograde' : 'Natal retrograde', span.closest.natal_retrograde ? 'Yes' : 'No'],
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

  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'transit-tooltip-action';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      closeTooltip();
      action.onClick();
    });
    tooltip.append(button);
  }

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

// R4: Accept timezone as explicit parameter
export function createTooltipOptions(timeZone: string) {
  // Guard against window not being available (SSR)
  const canHover = typeof window !== 'undefined' ? window.matchMedia('(hover: hover)').matches : false;
  let hoverTimer = 0;

  function open(info: EventInfo) {
    openTooltip(
      info.event.extendedProps.span as TransitSpan,
      info.el,
      info.event.extendedProps.person as string | undefined,
      timeZone,
      undefined,
      info.event.extendedProps.mundane as boolean | undefined,
    );
  }

  return {
    eventClick(info: EventInfo) {
      info.jsEvent?.preventDefault();
      window.clearTimeout(hoverTimer);
      open(info);
      recentlyOpened = Date.now(); // prevent immediate close on mousedown
    },
    eventMouseEnter(info: EventInfo) {
      if (!canHover) return;
      window.clearTimeout(hoverTimer);
      hoverTimer = window.setTimeout(() => open(info), HOVER_DELAY_MS);
    },
    eventMouseLeave() {
      window.clearTimeout(hoverTimer);
      // Don't close tooltip if it was opened via click (user clicked a calendar entry)
      // Tooltip should stay open after click until user clicks outside or selects another entry
      if (recentlyOpened) {
        return;
      }
      // Only close if tooltip was opened via hover (not click)
      if (canHover) closeTooltip();
    },
  };
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeTooltip();
});
document.addEventListener('click', (event) => {
  // Don't close tooltip if clicking on it, or if recently opened via click
  // Use click event instead of mousedown so eventClick has time to run first
  const clickedOnTooltip = tooltip && tooltip.contains(event.target as Node);
  const wasRecentlyOpened = Date.now() - recentlyOpened < 300; // 300ms grace period for double-click etc.
  if (!clickedOnTooltip && !wasRecentlyOpened) {
    closeTooltip();
  }
});
