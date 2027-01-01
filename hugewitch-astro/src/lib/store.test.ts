import { describe, it, expect } from 'vitest';
import { createStore } from './store';

describe('createStore', () => {
  it('returns the initial value', () => {
    expect(createStore('chart').get()).toBe('chart');
  });

  it('calls a factory on the first read, not on construction', () => {
    let calls = 0;
    const store = createStore(() => {
      calls += 1;
      return 'value';
    });
    expect(calls).toBe(0);
    expect(store.get()).toBe('value');
    expect(store.get()).toBe('value');
    expect(calls).toBe(1);
  });

  it('notifies subscribers on change', () => {
    const store = createStore(0);
    const seen: number[] = [];
    store.subscribe((value) => seen.push(value));
    store.set(1);
    store.set(2);
    expect(seen).toEqual([0, 1, 2]);
  });

  it('delivers the current value on subscribe', () => {
    const store = createStore(0);
    store.set(5);
    const seen: number[] = [];
    store.subscribe((value) => seen.push(value));
    expect(seen).toEqual([5]);
  });

  it('does not notify when the value is unchanged', () => {
    const store = createStore('chart');
    const seen: string[] = [];
    store.subscribe((value) => seen.push(value));
    store.set('chart');
    expect(seen).toEqual(['chart']);
  });

  it('stops notifying after unsubscribe', () => {
    const store = createStore(0);
    const seen: number[] = [];
    const unsubscribe = store.subscribe((value) => seen.push(value));
    unsubscribe();
    store.set(1);
    expect(seen).toEqual([0]);
    expect(store.get()).toBe(1);
  });
});
