import { storageKey } from '../../lib/pb';

// Extract tab management logic from grimoire.js
let tabs = [];

function populateTabs() {
  tabs.length = 0;
  tabs.push(...document.querySelectorAll('[role="tab"]'));
}

function selectTab(selected) {
  tabs.forEach((tab) => {
    const active = tab === selected;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    const controls = document.getElementById(tab.getAttribute('aria-controls'));
    if (controls) controls.hidden = !active;
  });

  try {
    localStorage.setItem(storageKey('tab'), selected.id);
  } catch (error) {
    console.error('Unable to save the active tab:', error);
  }
}

// Initialize tabs
function initTabs() {
  // window is not available on the server (SSR)
  if (typeof window === 'undefined') {
    // If we're on the server, just try to restore from localStorage
    populateTabs();
    const savedTab = tabs.find((tab) => tab.id === localStorage.getItem(storageKey('tab')));
    if (savedTab) selectTab(savedTab);
    return;
  }
  populateTabs();
  const urlTab = new URLSearchParams(window.location.search).get('tab');
  const savedTab = tabs.find((tab) => tab.id === localStorage.getItem(storageKey('tab')));

  // Set up tab event listeners
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      const visible = tabs.filter((item) => !item.hidden);
      const index = visible.indexOf(tab);
      let next;

      if (event.key === 'ArrowRight') next = (index + 1) % visible.length;
      else if (event.key === 'ArrowLeft') next = (index + visible.length - 1) % visible.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = visible.length - 1;
      else return;

      event.preventDefault();
      selectTab(visible[next]);
      visible[next].focus();
    });
  });

  // Restore tab from URL or localStorage
  let tabToSelect;
  if (urlTab) {
    tabToSelect = tabs.find((tab) => tab.id === urlTab);
  } else if (savedTab) {
    tabToSelect = savedTab;
  }
  if (tabToSelect) selectTab(tabToSelect);
}

// Export functions for use in Tabs.astro
export { initTabs };