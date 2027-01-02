// A minimal reactive value shared between modules.
//
// The app keeps its cross-module state in plain module-level values (the
// observation instant, the active tab, the cached people list). This is the
// one implementation of get/set/subscribe they share, so the notification
// rules cannot drift apart between them.

export interface Store<T> {
  /** The current value. */
  get(): T;
  /** Replace the value and notify subscribers when it changed. */
  set(next: T): void;
  /**
   * Listen for changes. The listener is called immediately with the current
   * value, then on every change. Returns the unsubscribe function.
   */
  subscribe(listener: (value: T) => void): () => void;
}

/**
 * @param initial The initial value, or a factory for it. A factory is called
 * on the first read, so a module import never freezes a timestamp or touches
 * the DOM.
 */
export function createStore<T>(initial: T | (() => T)): Store<T> {
  let value: T;
  let initialized = false;
  const listeners = new Set<(value: T) => void>();

  function read(): T {
    if (!initialized) {
      value = typeof initial === 'function' ? (initial as () => T)() : initial;
      initialized = true;
    }
    return value;
  }

  return {
    get: read,

    set(next: T): void {
      if (initialized && Object.is(read(), next)) return;
      value = next;
      initialized = true;
      for (const listener of listeners) listener(read());
    },

    subscribe(listener: (value: T) => void): () => void {
      listeners.add(listener);
      listener(read());
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
