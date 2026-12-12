// The active tab, held in state.
//
// The tab bar dispatches a "tab-changed" event; this module is the single
// reader of that event and keeps the canonical tab in one observable place.
// Nothing scrapes the DOM to find out which tab is active.

import { isCanonicalTab, type CanonicalTab } from '../types/app-state';

const TAB_CHANGED_EVENT = 'tab-changed';

let current: CanonicalTab = 'chart';
const subscribers = new Set<(tab: CanonicalTab) => void>();

function setTab(tab: CanonicalTab): void {
  if (tab === current) return;
  current = tab;
  for (const listener of subscribers) {
    listener(tab);
  }
}

/**
 * The canonical active tab.
 */
export function activeTab(): CanonicalTab {
  return current;
}

/**
 * Subscribe to tab changes. The listener is called immediately with the
 * current tab, then on every change.
 */
export function subscribeToTab(listener: (tab: CanonicalTab) => void): () => void {
  subscribers.add(listener);
  listener(current);
  return () => {
    subscribers.delete(listener);
  };
}

/**
 * Start listening for tab changes. Safe to call more than once.
 */
export function registerTabState(): void {
  if (typeof document === 'undefined') return;
  document.addEventListener(TAB_CHANGED_EVENT, (event) => {
    const detail = (event as CustomEvent<{ tabId?: string }>).detail;
    const tabId = detail?.tabId;
    if (isCanonicalTab(tabId)) setTab(tabId);
  });
}
