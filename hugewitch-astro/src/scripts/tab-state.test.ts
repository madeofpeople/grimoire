import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * The canonical active tab.
 *
 * tab-state.ts is the only reader of the tab bar's "tab-changed" event. It
 * keeps the tab in state so nothing has to scrape the DOM to find out which
 * tab is active.
 */

interface Listener {
  (event: unknown): void;
}

let listeners: Map<string, Listener[]>;

function installDocument(): void {
  listeners = new Map();
  const g = globalThis as any;
  g.document = {
    addEventListener(type: string, handler: Listener) {
      const handlers = listeners.get(type) ?? [];
      handlers.push(handler);
      listeners.set(type, handlers);
    },
    removeEventListener(type: string, handler: Listener) {
      listeners.set(type, (listeners.get(type) ?? []).filter((h) => h !== handler));
    },
  };
  g.CustomEvent = class CustomEvent {
    constructor(public type: string, public init?: { detail?: unknown }) {}
  };
}

function dispatchTabChanged(tabId: string): void {
  const event = { type: 'tab-changed', detail: { tabId } };
  for (const handler of listeners.get('tab-changed') ?? []) handler(event);
}

describe('tab-state', () => {
  beforeEach(() => {
    vi.resetModules();
    installDocument();
  });

  it('starts on the chart tab', async () => {
    const { activeTab } = await import('./tab-state');
    expect(activeTab()).toBe('chart');
  });

  it('tracks the tab reported by the tab-changed event', async () => {
    const { activeTab, registerTabState } = await import('./tab-state');
    registerTabState();

    dispatchTabChanged('calendar');
    expect(activeTab()).toBe('calendar');

    dispatchTabChanged('settings');
    expect(activeTab()).toBe('settings');
  });

  it('ignores an unknown tab id', async () => {
    const { activeTab, registerTabState } = await import('./tab-state');
    registerTabState();

    dispatchTabChanged('not-a-tab');
    expect(activeTab()).toBe('chart');
  });

  it('notifies subscribers on change and delivers the current tab on subscribe', async () => {
    const { activeTab, registerTabState, subscribeToTab } = await import('./tab-state');
    registerTabState();

    const seen: string[] = [];
    const unsubscribe = subscribeToTab((tab) => seen.push(tab));

    // The subscriber receives the current tab immediately.
    expect(seen).toEqual(['chart']);

    dispatchTabChanged('calendar');
    expect(seen).toEqual(['chart', 'calendar']);

    unsubscribe();
    dispatchTabChanged('settings');
    // The subscriber stops receiving updates, but the canonical tab still
    // tracks the tab bar.
    expect(seen).toEqual(['chart', 'calendar']);
    expect(activeTab()).toBe('settings');
  });
});
