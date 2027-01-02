import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TAB_DOM_IDS } from '../types/app-state';

/**
 * Integration tests for the initialization barrier and the single URL writer.
 *
 * The module under test touches `window`, `document` and `sessionStorage`, so
 * the test installs a minimal DOM stub before importing it. Only the APIs the
 * module actually uses are stubbed - no DOM shim library is required.
 */

interface TabButton {
  id: string;
  dataset: { tab: string };
  listeners: Map<string, Array<() => void>>;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  addEventListener(type: string, handler: () => void): void;
  click(): void;
}

interface Panel {
  id: string;
  hidden: boolean;
}

let currentHref = 'http://localhost:4321/';
let replaceStateCalls: Array<{ state: unknown; url: string }> = [];
let sessionStore = new Map<string, string>();
let documentListeners = new Map<string, Array<(event: unknown) => void>>();

function installDom(url: string): void {
  currentHref = url;
  replaceStateCalls = [];
  sessionStore = new Map<string, string>();
  documentListeners = new Map();

  const buttons = new Map<string, TabButton>();
  for (const [canonical, domId] of Object.entries(TAB_DOM_IDS)) {
    const attributes = new Map<string, string>([
      ['aria-selected', canonical === 'chart' ? 'true' : 'false'],
      ['tabindex', canonical === 'chart' ? '0' : '-1'],
    ]);
    const button: TabButton = {
      id: domId,
      dataset: { tab: canonical },
      listeners: new Map(),
      setAttribute(name: string, value: string) {
        attributes.set(name, value);
      },
      getAttribute(name: string) {
        return attributes.get(name) ?? null;
      },
      addEventListener(type: string, handler: () => void) {
        const handlers = button.listeners.get(type) ?? [];
        handlers.push(handler);
        button.listeners.set(type, handlers);
      },
      click() {
        for (const other of buttons.values()) {
          other.setAttribute('aria-selected', other === button ? 'true' : 'false');
        }
        for (const handler of button.listeners.get('click') ?? []) handler();
        // The real tab bar dispatches "tab-changed" after switching panels.
        // tab-state.ts is the only reader of that event.
        const handlers = documentListeners.get('tab-changed') ?? [];
        for (const handler of handlers) {
          handler({ type: 'tab-changed', detail: { tabId: canonical } });
        }
      },
    };
    buttons.set(domId, button);
  }

  // The tab panels: one section per canonical tab, keyed by the tab key.
  const panels: Panel[] = Object.keys(TAB_DOM_IDS).map((canonical) => ({
    id: canonical,
    hidden: canonical !== 'chart',
  }));

  const location = new URL(currentHref);

  class ElementStub {
    style: Record<string, string> = {};
    setAttribute() {}
    removeAttribute() {}
    appendChild(child: unknown) { return child; }
    removeChild(child: unknown) { return child; }
    addEventListener() {}
    removeEventListener() {}
    querySelector() { return null; }
    querySelectorAll() { return []; }
  }

  const g = globalThis as any;
  g.window = {
    get location() {
      const current = new URL(currentHref);
      return {
        href: current.href,
        get search() { return current.search; },
      };
    },
    history: {
      get state() { return null; },
      replaceState(state: unknown, _title: string, nextUrl: string) {
        replaceStateCalls.push({ state, url: nextUrl });
        currentHref = new URL(nextUrl, currentHref).href;
      },
    },
  };
  g.history = g.window.history;

  g.document = {
    querySelector(selector: string) {
      if (selector.includes('aria-selected="true"')) {
        return [...buttons.values()].find((b) => b.getAttribute('aria-selected') === 'true') ?? null;
      }
      return null;
    },
    querySelectorAll(selector: string) {
      if (selector === '.result-tabs .result-tab') return [...buttons.values()];
      if (selector === '#results > [role="tabpanel"]') return panels;
      return [];
    },
    getElementById(id: string) {
      return buttons.get(id) ?? null;
    },
    createElement() { return new ElementStub(); },
    dispatchEvent() { return true; },
    addEventListener(type: string, handler: (event: unknown) => void) {
      const handlers = documentListeners.get(type) ?? [];
      handlers.push(handler);
      documentListeners.set(type, handlers);
    },
    removeEventListener(type: string, handler: (event: unknown) => void) {
      const handlers = (documentListeners.get(type) ?? []).filter((h) => h !== handler);
      documentListeners.set(type, handlers);
    },
  };

  g.sessionStorage = {
    getItem: (key: string) => sessionStore.get(key) ?? null,
    setItem: (key: string, value: string) => { sessionStore.set(key, value); },
    removeItem: (key: string) => { sessionStore.delete(key); },
    clear: () => { sessionStore.clear(); },
  };

  g.CustomEvent = class CustomEvent {
    constructor(public type: string, public init?: { detail?: unknown }) {}
  };
  g.location = location;

  // Alpine registers a MutationObserver at import time.
  g.MutationObserver = class MutationObserver {
    observe() {}
    disconnect() {}
    takeRecords() { return []; }
  };

  // Alpine patches Element.prototype when the module is imported.
  g.Element = ElementStub;
  g.window.Element = ElementStub;
  g.HTMLElement = ElementStub;
  g.window.HTMLElement = ElementStub;
  g.Node = ElementStub;
  g.window.Node = ElementStub;
  g.document.visibilityState = 'visible';
}

describe('url-state initialization barrier', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes the canonical URL exactly once, after the resolved state is applied', async () => {
    installDom('http://localhost:4321/?tab=chart&date=2026-12-07T19:30:00Z&place=5128581&utm_source=email');

    const { initUrlState } = await import('./url-state');

    await initUrlState();

    // Case 27: the first write happens only after initialization settles.
    expect(replaceStateCalls).toHaveLength(1);

    const written = new URL(replaceStateCalls[0].url);
    expect(written.searchParams.get('tab')).toBe('chart');
    expect(written.searchParams.get('date')).toBe('2026-12-07T19:30:00Z');
    expect(written.searchParams.get('place')).toBe('5128581');
    // Unknown parameters survive canonicalization.
    expect(written.searchParams.get('utm_source')).toBe('email');
  });

  it('applies the resolved place to the observation store', async () => {
    installDom('http://localhost:4321/?tab=chart&date=2026-12-07T19:30:00Z&place=5128581');

    const { initUrlState } = await import('./url-state');
    const { observationStore } = await import('./observation-state');

    await initUrlState();

    const observation = observationStore();
    expect(observation.place?.id).toBe('5128581');
    expect(observation.place?.timezone).toBeTruthy();
    expect(observation.instantUtc).toBe('2026-12-07T19:30:00Z');
  });

  it('does not write the URL before the resolved place is known', async () => {
    installDom('http://localhost:4321/?tab=chart&date=2026-12-07T19:30:00Z&place=5128581');

    const { initUrlState } = await import('./url-state');
    const { observationStore } = await import('./observation-state');

    // The observation store notifies subscribers on every change, and those
    // notifications ask the URL writer to sync. During initialization those
    // syncs must be suppressed so no partial state is ever canonicalized.
    const writesDuringInit: number[] = [];
    observationStore().subscribe(() => {
      writesDuringInit.push(replaceStateCalls.length);
    });

    await initUrlState();

    expect(writesDuringInit.every((count) => count === 0)).toBe(true);
    expect(replaceStateCalls).toHaveLength(1);
  });

  it('drops date and place from the canonical URL on the settings tab', async () => {
    installDom('http://localhost:4321/?tab=settings&date=2026-12-07T19:30:00Z&place=5128581&people=pb_a');

    const { initUrlState } = await import('./url-state');
    await initUrlState();

    const written = new URL(replaceStateCalls[0].url);
    expect(written.searchParams.get('tab')).toBe('settings');
    expect(written.searchParams.has('date')).toBe(false);
    expect(written.searchParams.has('place')).toBe(false);
    expect(written.searchParams.has('people')).toBe(false);
  });

  it('keeps the observation when the tab changes and rewrites the canonical URL', async () => {
    installDom('http://localhost:4321/?tab=chart&date=2026-12-07T19:30:00Z&place=5128581');

    const { initUrlState } = await import('./url-state');
    const { observationStore } = await import('./observation-state');

    await initUrlState();

    const observationBefore = observationStore().instantUtc;
    const placeBefore = observationStore().place?.id;
    const writesBefore = replaceStateCalls.length;

    // Switch to the Calendar tab the way the tab bar does.
    const calendarButton = (globalThis as unknown as { document: { getElementById(id: string): TabButton | null } })
      .document.getElementById(TAB_DOM_IDS.calendar);
    calendarButton?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const written = new URL(replaceStateCalls[replaceStateCalls.length - 1].url);
    expect(replaceStateCalls.length).toBeGreaterThan(writesBefore);
    expect(written.searchParams.get('tab')).toBe('calendar');
    // The observation is shared across tabs and must not change.
    expect(observationStore().instantUtc).toBe(observationBefore);
    expect(observationStore().place?.id).toBe(placeBefore);
    expect(written.searchParams.get('date')).toBe('2026-12-07T19:30:00Z');
    expect(written.searchParams.get('place')).toBe('5128581');
  });

  // The first canonical write must use the resolved state. Re-reading the
  // stores at that moment loses the person, because the chart person store is
  // registered after initUrlState resolves. That bug silently dropped the
  // person from the URL for signed-out visitors.
  it('keeps the Chart person from the URL in the first canonical write', async () => {
    installDom('http://localhost:4321/?tab=chart&person=pb_a&date=2026-12-07T19:30:00Z&place=5128581');

    const { initUrlState } = await import('./url-state');
    const resolved = await initUrlState();

    expect(resolved.peopleChartPersonId).toBe('pb_a');

    const written = new URL(replaceStateCalls[0].url);
    expect(written.searchParams.get('person')).toBe('pb_a');
    expect(written.searchParams.has('people')).toBe(false);
  });

  it('keeps the People list in the people parameter on the People tab', async () => {
    installDom('http://localhost:4321/?tab=calendar&people=pb_a,pb_b&date=2026-12-07T19:30:00Z&place=5128581');

    const { initUrlState } = await import('./url-state');
    const resolved = await initUrlState();

    expect(resolved.peoplePersonIds).toEqual(['pb_a', 'pb_b']);

    const written = new URL(replaceStateCalls[0].url);
    expect(written.searchParams.get('people')).toBe('pb_a,pb_b');
    expect(written.searchParams.has('person')).toBe(false);
  });

  it('does not persist a default now date in the canonical URL', async () => {
    installDom('http://localhost:4321/?tab=chart&place=5128581');

    const { initUrlState } = await import('./url-state');
    await initUrlState();

    const written = new URL(replaceStateCalls[0].url);
    expect(written.searchParams.has('date')).toBe(false);
  });

  it('persists the date once the user sets it', async () => {
    installDom('http://localhost:4321/?tab=chart&place=5128581');

    const { initUrlState } = await import('./url-state');
    const { observationStore } = await import('./observation-state');
    await initUrlState();

    observationStore().setInstant('2026-12-07T19:30:00Z');
    await new Promise((resolve) => setTimeout(resolve, 0));

    const written = new URL(replaceStateCalls[replaceStateCalls.length - 1].url);
    expect(written.searchParams.get('date')).toBe('2026-12-07T19:30:00Z');
  });
});
