import Alpine from 'alpinejs';
import { storageKey } from '../lib/pb';

/**
 * Global store for biwheel chart mode state.
 *
 * Holds the active chart mode ('transit' | 'natal') persisted to localStorage.
 * Accessed from the parent component via Alpine.store('biwheelChart').
 */
export function biwheelChart() {
  // storageKey() namespaces by the signed-in user. The store is created before
  // restoreSession() resolves, so the key is captured once here and reused for
  // reads and writes. The legacy un-namespaced key is read as a fallback.
  const key = storageKey('chartMode');
  const saved = localStorage.getItem(key) ?? localStorage.getItem('chartMode');
  const initialMode = (saved === 'natal' ? 'natal' : 'transit') as 'transit' | 'natal';

  return {
    chartMode: initialMode,

    setChartMode(mode: 'transit' | 'natal') {
      this.chartMode = mode;
      localStorage.setItem(key, mode);
    },
  };
}

Alpine.store('biwheelChart', biwheelChart());
