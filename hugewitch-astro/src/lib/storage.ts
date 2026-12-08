import { storageKey } from './pb';

// Extract local storage logic from grimoire.js
function saveTabState(tabId: string) {
  try {
    localStorage.setItem(storageKey('tab'), tabId);
  } catch (error) {
    console.error('Unable to save the active tab:', error);
  }
}

function restoreTabState() {
  const savedTab = localStorage.getItem(storageKey('tab'));
  return savedTab;
}

// Export functions for use in components
export { saveTabState, restoreTabState };