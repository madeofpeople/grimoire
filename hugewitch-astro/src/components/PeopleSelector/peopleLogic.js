import { storageKey } from './pb';

// Extract URL parsing logic from grimoire.js
function initUrlState() {
  // window is not available on the server (SSR)
  if (typeof window === 'undefined') {
    return { tab: undefined, date: undefined };
  }
  const urlParams = new URLSearchParams(window.location.search);
  const tab = urlParams.get('tab');
  const date = urlParams.get('date');

  // Parse date if provided
  if (date) {
    const dateObj = new Date(date);
    if (!isNaN(dateObj.getTime())) {
      // Store date in localStorage or a global state
      localStorage.setItem(storageKey('date'), date);
    }
  }

  // Return parsed values for use in components
  return { tab, date };
}

export { initUrlState };