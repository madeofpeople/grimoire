// Tab bar behaviour for the page's ARIA tablists.
//
// A tablist keeps only the active tab in the tab order (the others carry
// tabindex="-1"), so the arrow keys must move between the tabs: without them
// the inactive tabs cannot be reached from the keyboard at all. This module is
// the one place that wires a tab bar's click and keyboard activation, and
// setActiveTab is the one writer of the main tab bar's panel and ARIA state.

import { isCanonicalTab, type CanonicalTab } from '../types/app-state';
import { activeTab } from './tab-state';

const TAB_SELECTOR = '[role="tab"]';
const MAIN_TAB_SELECTOR = '.result-tabs .result-tab';
const MAIN_PANEL_SELECTOR = '#results > [role="tabpanel"]';

export interface TabBar {
  /** The bar's tabs, in DOM order. */
  tabs(): HTMLButtonElement[];
  /** Make a tab active: panel visibility and ARIA state, plus any announcement. */
  activate(tab: HTMLButtonElement): void;
}

/** The tab an event happened on, or null when it happened elsewhere. */
function eventTab(event: Event, tablist: HTMLElement): HTMLButtonElement | null {
  const target = event.target as HTMLElement | null;
  const tab = target?.closest?.(TAB_SELECTOR) as HTMLButtonElement | null | undefined;
  if (!tab || !tablist.contains(tab)) return null;
  return tab;
}

/** Where a keyboard event moves focus, or null when the key is not a tab key. */
function keyTarget(tabs: HTMLButtonElement[], current: HTMLButtonElement, key: string): HTMLButtonElement | null {
  const index = tabs.indexOf(current);
  if (index === -1) return null;

  switch (key) {
    case 'ArrowRight': return tabs[(index + 1) % tabs.length];
    case 'ArrowLeft': return tabs[(index - 1 + tabs.length) % tabs.length];
    case 'Home': return tabs[0];
    case 'End': return tabs[tabs.length - 1];
    default: return null;
  }
}

/**
 * Wire a tab bar's click and keyboard activation: ArrowLeft/ArrowRight move to
 * the neighbouring tab (wrapping), Home/End jump to the ends, and the focused
 * tab is activated as it is reached (automatic activation).
 */
export function initTabBar(tablist: HTMLElement, bar: TabBar): void {
  tablist.addEventListener('click', (event) => {
    const tab = eventTab(event, tablist);
    if (tab) bar.activate(tab);
  });

  tablist.addEventListener('keydown', (event) => {
    const keyEvent = event as KeyboardEvent;
    const current = eventTab(keyEvent, tablist);
    if (!current) return;

    const next = keyTarget(bar.tabs(), current, keyEvent.key);
    if (!next) return;

    keyEvent.preventDefault();
    next.focus();
    bar.activate(next);
  });
}

/**
 * Make a canonical tab active: show its panel, write the ARIA state of the
 * main tab bar, and announce the change. Click, keyboard and URL restore all
 * come through here, so the panels' hidden state and the tabs' aria-selected
 * and tabindex have a single writer.
 */
export function setActiveTab(tab: CanonicalTab): void {
  if (typeof document === 'undefined') return;

  const previous = activeTab();
  if (previous !== tab) {
    document.dispatchEvent(new CustomEvent('tab-changing', { detail: { fromTab: previous, toTab: tab } }));
  }

  document.querySelectorAll<HTMLButtonElement>(MAIN_TAB_SELECTOR).forEach((button) => {
    const isActive = button.dataset.tab === tab;
    button.setAttribute('aria-selected', isActive ? 'true' : 'false');
    button.setAttribute('tabindex', isActive ? '0' : '-1');
  });

  document.querySelectorAll<HTMLElement>(MAIN_PANEL_SELECTOR).forEach((panel) => {
    panel.hidden = panel.id !== tab;
  });

  document.dispatchEvent(new CustomEvent('tab-changed', { detail: { tabId: tab } }));
}

/** The canonical tab key a tab button controls, when it has one. */
export function tabKeyOf(tab: HTMLButtonElement): CanonicalTab | null {
  const key = tab.dataset.tab;
  return isCanonicalTab(key) ? key : null;
}
