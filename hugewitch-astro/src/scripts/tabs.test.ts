import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { initTabBar, setActiveTab, tabKeyOf } from './tabs';

/**
 * Tab bar behaviour. A tablist keeps only the active tab in the tab order, so
 * the arrow keys are the only way to reach the other tabs — these tests pin
 * that contract and the single-writer rule for the ARIA state.
 */

interface FakeTab {
  dataset: { tab?: string; chartType?: string };
  focused: boolean;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  focus(): void;
  closest(): FakeTab;
}

function fakeTab(attrs: Record<string, string> = {}): FakeTab {
  const values = new Map<string, string>();
  const tab: FakeTab = {
    dataset: { ...attrs },
    focused: false,
    setAttribute(name, value) { values.set(name, value); },
    getAttribute(name) { return values.get(name) ?? null; },
    focus() { tab.focused = true; },
    closest() { return tab; },
  };
  return tab;
}

interface FakeTablist {
  contains(node: unknown): boolean;
  addEventListener(type: string, handler: (event: unknown) => void): void;
  fire(type: string, event: unknown): void;
}

function fakeTablist(tabs: FakeTab[]): FakeTablist {
  const handlers = new Map<string, Array<(event: unknown) => void>>();
  return {
    contains: (node) => tabs.includes(node as FakeTab),
    addEventListener(type, handler) {
      const list = handlers.get(type) ?? [];
      list.push(handler);
      handlers.set(type, list);
    },
    fire(type, event) {
      for (const handler of handlers.get(type) ?? []) handler(event);
    },
  };
}

function keyEvent(key: string, target: FakeTab) {
  return { key, target, preventDefault: vi.fn() };
}

describe('initTabBar', () => {
  it('activates a tab when it is clicked', () => {
    const natal = fakeTab({ tab: 'natal' });
    const transit = fakeTab({ tab: 'transit' });
    const bar = fakeTablist([natal, transit]);
    const activated: string[] = [];

    initTabBar(bar as unknown as HTMLElement, {
      tabs: () => [natal, transit] as unknown as HTMLButtonElement[],
      activate: (tab) => activated.push(tab.dataset.tab as string),
    });

    bar.fire('click', { target: transit });
    expect(activated).toEqual(['transit']);
  });

  it('ignores a click that is not on a tab', () => {
    const natal = fakeTab({ tab: 'natal' });
    const bar = fakeTablist([natal]);
    const activate = vi.fn();

    initTabBar(bar as unknown as HTMLElement, {
      tabs: () => [natal] as unknown as HTMLButtonElement[],
      activate,
    });
    bar.fire('click', { target: { closest: () => null } });
    expect(activate).not.toHaveBeenCalled();
  });

  it('moves to the next and previous tab with the arrow keys, wrapping', () => {
    const natal = fakeTab({ tab: 'natal' });
    const transit = fakeTab({ tab: 'transit' });
    const biwheel = fakeTab({ tab: 'biwheel' });
    const tabs = [natal, transit, biwheel];
    const bar = fakeTablist(tabs);
    const activated: string[] = [];

    initTabBar(bar as unknown as HTMLElement, {
      tabs: () => tabs as unknown as HTMLButtonElement[],
      activate: (tab) => activated.push(tab.dataset.tab as string),
    });

    const right = keyEvent('ArrowRight', biwheel);
    bar.fire('keydown', right);
    expect(right.preventDefault).toHaveBeenCalled();
    expect(natal.focused).toBe(true);
    expect(activated).toEqual(['natal']);

    const left = keyEvent('ArrowLeft', natal);
    bar.fire('keydown', left);
    expect(biwheel.focused).toBe(true);
    expect(activated).toEqual(['natal', 'biwheel']);
  });

  it('jumps with Home and End', () => {
    const natal = fakeTab({ tab: 'natal' });
    const transit = fakeTab({ tab: 'transit' });
    const biwheel = fakeTab({ tab: 'biwheel' });
    const tabs = [natal, transit, biwheel];
    const bar = fakeTablist(tabs);
    const activated: string[] = [];

    initTabBar(bar as unknown as HTMLElement, {
      tabs: () => tabs as unknown as HTMLButtonElement[],
      activate: (tab) => activated.push(tab.dataset.tab as string),
    });

    bar.fire('keydown', keyEvent('End', natal));
    expect(biwheel.focused).toBe(true);
    bar.fire('keydown', keyEvent('Home', biwheel));
    expect(natal.focused).toBe(true);
    expect(activated).toEqual(['biwheel', 'natal']);
  });

  it('leaves other keys to the browser', () => {
    const natal = fakeTab({ tab: 'natal' });
    const transit = fakeTab({ tab: 'transit' });
    const bar = fakeTablist([natal, transit]);
    const activate = vi.fn();

    initTabBar(bar as unknown as HTMLElement, {
      tabs: () => [natal, transit] as unknown as HTMLButtonElement[],
      activate,
    });

    const event = keyEvent('Tab', natal);
    bar.fire('keydown', event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(activate).not.toHaveBeenCalled();
  });
});

describe('tabKeyOf', () => {
  it('returns the canonical key and ignores anything else', () => {
    expect(tabKeyOf(fakeTab({ tab: 'calendar' }) as unknown as HTMLButtonElement)).toBe('calendar');
    expect(tabKeyOf(fakeTab({ tab: 'not-a-tab' }) as unknown as HTMLButtonElement)).toBeNull();
    expect(tabKeyOf(fakeTab() as unknown as HTMLButtonElement)).toBeNull();
  });
});

describe('setActiveTab', () => {
  let buttons: FakeTab[];
  let panels: Array<{ id: string; hidden: boolean }>;
  let events: Array<{ type: string; detail: unknown }>;
  const originalDocument = (globalThis as { document?: unknown }).document;

  beforeEach(() => {
    buttons = [fakeTab({ tab: 'chart' }), fakeTab({ tab: 'calendar' }), fakeTab({ tab: 'transits' }), fakeTab({ tab: 'settings' })];
    panels = [
      { id: 'chart', hidden: false },
      { id: 'calendar', hidden: true },
      { id: 'transits', hidden: true },
      { id: 'settings', hidden: true },
    ];
    events = [];
    (globalThis as { document?: unknown }).document = {
      querySelectorAll(selector: string) {
        if (selector === '.result-tabs .result-tab') return buttons;
        if (selector === '#results > [role="tabpanel"]') return panels;
        return [];
      },
      dispatchEvent(event: { type: string; detail?: unknown }) {
        events.push({ type: event.type, detail: event.detail });
        return true;
      },
    };
  });

  afterEach(() => {
    (globalThis as { document?: unknown }).document = originalDocument;
  });

  it('shows the panel, writes the ARIA state and announces the change', () => {
    setActiveTab('calendar');

    expect(buttons.map((b) => [b.dataset.tab, b.getAttribute('aria-selected'), b.getAttribute('tabindex')])).toEqual([
      ['chart', 'false', '-1'],
      ['calendar', 'true', '0'],
      ['transits', 'false', '-1'],
      ['settings', 'false', '-1'],
    ]);
    expect(panels.filter((p) => !p.hidden).map((p) => p.id)).toEqual(['calendar']);
    expect(events.map((e) => e.type)).toEqual(['tab-changing', 'tab-changed']);
    expect(events[0].detail).toEqual({ fromTab: 'chart', toTab: 'calendar' });
    expect(events[1].detail).toEqual({ tabId: 'calendar' });
  });

  it('does not re-announce the tab that is already active', () => {
    setActiveTab('chart');
    expect(events.map((e) => e.type)).toEqual(['tab-changed']);
  });
});
