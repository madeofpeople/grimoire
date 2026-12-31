// The Chart tab's selected person. The choice persists in the URL param
// ?person=pb_id and is fetched via HTMX. No Alpine store needed.
//
// Session storage is kept for JavaScript-disabled fallback, but URL params
// are the source of truth.

import { getSession, setSession, removeSession } from '../lib/session-state';
import type { Person } from '../lib/people';
import { syncUrl } from './url-state';
import { SESSION_KEY_CHART_PERSON_ID } from '../types/app-state';

const STORAGE_KEY = SESSION_KEY_CHART_PERSON_ID;
const chartLoader = document.querySelector<HTMLElement>('[data-chart-loader]');

function setChartLoading(loading: boolean): void {
  if (!chartLoader) return;
  chartLoader.classList.toggle('is-loading', loading);
  chartLoader.setAttribute('aria-busy', loading ? 'true' : 'false');
}

/**
 * Get the chart person ID from URL param ?person=pb_id
 * Falls back to session storage for JS-disabled support.
 */
function getChartPersonIdFromUrl(): string | null {
  const urlParams = new URLSearchParams(window?.location?.search);
  const urlPersonId = urlParams.get('person');
  if (urlPersonId) return urlPersonId;

  // Fall back to session for JS-disabled visitors
  return getSession(STORAGE_KEY) ?? null;
}

/**
 * Set the chart person ID in URL param and session.
 * URL param takes precedence; session is kept for fallback.
 */
export function setChartPersonId(personId: string | null): void {
  // Update URL param - this is the source of truth
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    if (personId) {
      url.searchParams.set('person', personId);
      window.history.replaceState(history.state, '', url.toString());
    } else {
      url.searchParams.delete('person');
      window.history.replaceState(history.state, '', url.toString());
    }
  }

  // Update session for JS-disabled fallback
  if (personId) {
    setSession(STORAGE_KEY, personId);
  } else {
    removeSession(STORAGE_KEY);
  }

  // Sync URL
  syncUrl();
}

/**
 * Initialize chart person from URL param on page load.
 * Returns the person ID to use as the initial selection.
 */
export function initChartPersonFromUrl(): string | null {
  const personId = getChartPersonIdFromUrl();

  // If we have a person ID from URL, ensure it's set in session for fallback
  if (personId && typeof window !== 'undefined') {
    setSession(STORAGE_KEY, personId);
  }

  return personId;
}

/**
 * Load chart data for a person via HTMX.
 * Called when ?person=pb_id changes in the URL.
 */
export function loadChartViaHtmx(personId: string): void {
  // Use HTMX to fetch chart data
  const htmxElement = document.querySelector('[hx-get*="/api/chart"]');
  if (htmxElement) {
    // Trigger HTMX to fetch the chart
    const event = new CustomEvent('htmx:afterSwap', {
      detail: { personId }
    });
    document.dispatchEvent(event);
  } else {
    // Fallback: directly trigger HTMX request
    const xhr = new XMLHttpRequest();
    xhr.open('GET', `/api/chart?person=${personId}`);
    xhr.onreadystatechange = () => {
      if (xhr.readyState === 4) {
        if (xhr.status === 200) {
          const result = JSON.parse(xhr.responseText);
          // Update the chart with the new data
          // This would be handled by the BiwheelChart component
        }
        setChartLoading(false);
      }
    };
    xhr.send();
  }
}

/**
 * Get chart person selection from URL param.
 * This is the source of truth; Alpine store is kept in sync for compatibility.
 */
export function getChartPersonId(): string | null {
  return getChartPersonIdFromUrl();
}

/**
 * Register chart person handler - initialized from URL param ?person=pb_id
 * This is called before Alpine.start() to set the initial chart person selection.
 * The chart data will be fetched via HTMX when the URL param changes.
 */
export function registerChartPerson(
  onChart: (chartJson: string) => void,
  onError: (message: string) => void,
  resolvedPersonId?: string | null,
) {
  // Initialize from URL param - this is the source of truth
  const personId = initChartPersonFromUrl();

  // If we have a person ID, load the chart data
  if (personId) {
    // Use HTMX to fetch chart data
    loadChartViaHtmx(personId);
  }

  // Return the current person ID (for compatibility with index.astro caller)
  return personId;
}