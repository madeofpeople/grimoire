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
