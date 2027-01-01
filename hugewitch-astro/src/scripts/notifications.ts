// Application-wide notification store: info/success/warning/error messages,
// dismissible, rendered with x-text (no HTML injection), aria-live for screen
// readers. Used for consolidated deep-link warnings and other global messages.
import Alpine from 'alpinejs';

type NotificationType = 'info' | 'success' | 'warning' | 'error';

interface Notification {
  id: number;
  type: NotificationType;
  message: string;
}

let nextId = 0;

interface NotificationsStore {
  items: Notification[];
  add(type: NotificationType, message: string): number;
  remove(id: number): void;
  clear(): void;
}

export function registerNotifications(): void {
  // Server responses raise toasts through the `notify` event (HTMX
  // `HX-Trigger`), so routes do not need to know about the Alpine store.
  document.addEventListener('notify', (event) => {
    const detail = (event as CustomEvent<{ type?: NotificationType; message?: string }>).detail ?? {};
    if (!detail.message) return;
    notify(detail.type ?? 'info', detail.message);
  });

  Alpine.store('notifications', {
    items: [] as Notification[],
    add(type: NotificationType, message: string): number {
      const id = ++nextId;
      this.items = [...this.items, { id, type, message }];
      return id;
    },
    remove(id: number): void {
      this.items = this.items.filter((item: Notification) => item.id !== id);
    },
    clear(): void {
      this.items = [];
    },
  } satisfies NotificationsStore);
}

export function notify(type: NotificationType, message: string): void {
  const store = Alpine.store('notifications') as NotificationsStore | undefined;
  if (store) {
    store.add(type, message);
  } else {
    console.log(`[notify:${type}] ${message}`);
  }
}
