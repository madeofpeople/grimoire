// Named date channels: each view keeps its own date, with the same tiny
// pub/sub shape the old single calendar-date store had.

interface Channel {
  date: string | null;
  listeners: Set<(date: string) => void>;
}

const channels = new Map<string, Channel>();

function channel(name: string): Channel {
  let found = channels.get(name);
  if (!found) {
    found = { date: null, listeners: new Set() };
    channels.set(name, found);
  }
  return found;
}

export function setDate(name: string, value: string) {
  const target = channel(name);
  target.date = value;
  console.log('[date-channels] setDate', { name, value, listenerCount: target.listeners.size });
  for (const listener of target.listeners) listener(value);
}

export function subscribeToDate(name: string, listener: (date: string) => void) {
  const target = channel(name);
  target.listeners.add(listener);
  console.log('[date-channels] subscribeToDate', { name, listenerCount: target.listeners.size, currentDate: target.date });
  if (target.date) listener(target.date);
  return () => { target.listeners.delete(listener); };
}

export function getDate(name: string) {
  return channel(name).date;
}
