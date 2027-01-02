import Alpine from 'alpinejs';
import { formatDisplayDate } from '../lib/format';
import { getSunSign, signOf } from '../lib/astrology';

/**
 * Alpine.data controller for the chart-person-header.
 *
 * Provides formatting helpers for the active person's birth data.
 * The person object itself is resolved reactively via $store.chartPerson.current
 * (a getter on the chartPerson store), so no local $watch boilerplate is needed.
 */
export function chartPersonHeader() {
  return {
    formatDate(dateStr: string): string {
      return formatDisplayDate(dateStr);
    },

    sunSign(dateStr: string): string {
      if (!dateStr) return '';
      const [_, m, d] = dateStr.split('-').map(Number);
      if (!m || !d) return '';
      return getSunSign(m, d) ?? '';
    },

    moonSign(lon: number | null): string {
      return lon != null ? signOf(lon) : '';
    },

    risingSign(lon: number | null): string {
      return lon != null ? signOf(lon) : '';
    },
  };
}

Alpine.data('chartPersonHeader', chartPersonHeader);
