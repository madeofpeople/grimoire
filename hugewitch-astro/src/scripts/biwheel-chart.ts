import Alpine from 'alpinejs';

/**
 * Global store for biwheel chart mode state.
 *
 * Holds the active chart mode ('transit' | 'natal') persisted to localStorage.
 * Accessed from the parent component via Alpine.store('biwheelChart').
 */
export function biwheelChart() {
  const saved = localStorage.getItem('chartMode');
  const initialMode = (saved === 'natal' ? 'natal' : 'transit') as 'transit' | 'natal';

  return {
    chartMode: initialMode,

    setChartMode(mode: 'transit' | 'natal') {
      this.chartMode = mode;
      localStorage.setItem('chartMode', mode);
    },
  };
}

Alpine.store('biwheelChart', biwheelChart());
