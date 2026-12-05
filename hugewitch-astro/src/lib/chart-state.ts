export interface NatalChart {
  location: { tz: string };
  planets: Record<string, { lon: number; house: number }>;
  [key: string]: unknown;
}

let chart: NatalChart | null = null;
const listeners = new Set<(chart: NatalChart) => void>();

export function setChart(value: NatalChart) {
  chart = value;
  for (const listener of listeners) listener(value);
}

export function subscribeToChart(listener: (chart: NatalChart) => void) {
  listeners.add(listener);
  if (chart) listener(chart);
  return () => { listeners.delete(listener); };
}
