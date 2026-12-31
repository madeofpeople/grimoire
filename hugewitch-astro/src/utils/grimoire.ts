// People listed in the People tab. Placeholder entries for prototyping.
// birth_date: YYYY-MM-DD, birth_time: HH:MM (local birth time), birth_place: label shown in the
// list, birth_city_id: GeoNames id (search /api/cities?q=... to find one). 2643743 = London.
// id: PocketBase record ID — the canonical person identity (present in store, absent when creating)

export interface Person {
  id?: string;
  name: string;
  birth_date: string;
  birth_time: string;
  birth_city: string;
  birth_city_id: string;
  birth_city_tz?: string;
  birth_lat?: number;
  birth_lon?: number;
  color?: string;
}

export const DEFAULT_PERSON_COLOR = '#ff14af';

export const people: Person[] = [];

// People listed in the People tab. Placeholder entries for prototyping.
// birth_date: YYYY-MM-DD, birth_time: HH:MM (local birth time), birth_place: label shown in the
// list, birth_city_id: GeoNames id (search /api/cities?q=... to find one). 2643743 = London.
// id: PocketBase record ID — the canonical person identity (present in store, absent when creating)

import TomSelect from 'tom-select';
import { pb, logout, storageKey } from '../lib/pb';
import 'tom-select/dist/css/tom-select.css';
import 'htmx.org';
import Alpine from 'alpinejs';
import 'fullcalendar/skeleton.css';
import 'fullcalendar/themes/monarch/theme.css';
import 'fullcalendar/themes/monarch/palettes/purple.css';
import { getDate, setDate, subscribeToDate } from '../scripts/date-channels';
import { formatDegree } from '../lib/format';
import { signOf, fillRows } from './astro-utils';
import { setChart } from '../lib/chart-state';
import { registerFilterStores } from '../scripts/filter-stores';
import { registerPeopleStore } from '../scripts/people-store';
import { registerChartPerson } from '../scripts/chart-person';
import { restoreSelections } from '../scripts/selection-persistence';
import { initUrlState } from '../scripts/url-state';
import { registerMiniCalendar } from '../../components/DatePicker/dateLogic/mini-calendar';
import { initPeopleCalendar } from '../scripts/people-calendar';
import { initTransitsCalendar, ensureTransitsCalendar } from '../../components/DatePicker/dateLogic/transits-calendar';
import '../styles/index.scss';

// Only run in the browser (not on the server during SSR)
if (typeof window !== 'undefined') {
  if (!pb.authStore.isValid) window.location.replace('/login');
}

const emailEl = document.querySelector('#user-email');
if (emailEl) {
    emailEl.textContent = pb.authStore.record?.email ?? '';
}
const logoutBtn = document.querySelector('#logout-button');
if (logoutBtn) {
    logoutBtn.addEventListener('click', logout);
}

const message = document.querySelector('#form-message');
const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.result-tabs [role="tab"]'));
const chartDayDate = document.querySelector('#chart-day-date');
const chartDayTime = document.querySelector('#chart-day-time');
const chartDayChart = document.querySelector('#chart-day-chart');

registerFilterStores();
registerPeopleStore();
restoreSelections();

registerChartPerson((chartJson) => {
  message.textContent = '';
  chartDayChart.value = chartJson;
  renderNatalData(JSON.parse(chartJson));
  requestChartDay();
}, (failure) => {
  message.textContent = failure;
});
registerMiniCalendar();

 // People Bulk edit rows: fields auto-save through the people store.
Alpine.data('bulkRow', (person) => ({
  original: person.name,
  draft: { ...person },
  error: '',

  init() {
    console.log('bulkRow.init called for person:', this.original);
    const select = this.$el.querySelector('select');
    console.log('select element:', select);
    const city = createCitySelect(select, message);
    city.addOption({ id: person.cityId, label: person.place });
    console.log('addOption called with:', { id: person.cityId, label: person.place });
    city.setValue(person.cityId, true);
    city.on('change', () => {
      const cityId = String(city.getValue());
      console.log('city changed to:', cityId);
      if (!cityId || cityId === this.draft.cityId) return;
      const label = (city.options[cityId] || undefined)?.label ?? '';
      this.draft.cityId = cityId;
      console.log('draft.cityId set to:', cityId);
      this.draft.place = label.split(',')[0].trim() || label;
      console.log('draft.place set to:', this.draft.place);
      this.commit();
    });
  },

  setDateTime(value) {
    console.log('setDateTime called with:', value);
    const [date, time] = value.split('T');
    console.log('split result:', date, time);
    if (!date || !time) return;
    this.draft.date = date;
    this.draft.time = time;
    this.commit();
  },

  commit() {
    const name = this.draft.name.trim();
    console.log('commit called, draft:', JSON.stringify(this.draft));
    if (!name) {
      this.error = 'Name is required.';
      return;
    }
    const failure = (Alpine.store('peopleList') as PeopleListStore).update(this.original, {
      name, date: this.draft.date, time: this.draft.time, place: this.draft.place, cityId: this.draft.cityId,
    });
    if (failure) {
      this.error = failure;
      return;
    }
    this.error = '';
    this.original = name;
  },
}));

Alpine.start();


type NatalChart = {
  angles: Record<'ASC' | 'DS' | 'MC' | 'IC', number>;
  houses: number[];
  house_system: string;
  planets: Record<string, { sign: string; deg: number; house: number; retro: boolean }>;
  aspects: { p1: string; p2: string; aspect: string; glyph: string; off: number }[];
  moon_phase: { name: string; angle: number };
  sect: string;
};

function renderNatalData(chart: NatalChart) {
  fillRows('planets-data', Object.entries(chart.planets).map(([name, p]) => [name, p.sign, formatDegree(p.deg), String(p.house), p.retro ? 'Yes' : '']));
  fillRows('angles-data', (['ASC', 'DS', 'MC', 'IC'] as const).map((name) => [name, ...signOf(chart.angles[name])]));
  document.getElementById('houses-caption')!.textContent = `House cusps (${chart.house_system})`;
  fillRows('houses-data', chart.houses.map((cusp, index) => [String(index + 1), ...signOf(cusp)]).reverse());
  fillRows('aspects-data', chart.aspects.map((a) => [`${a.p1} – ${a.p2}`, `${a.glyph} ${a.aspect}`, formatDegree(Math.abs(a.off))]));
  fillRows('moon-sect-data', [['Moon phase', `${chart.moon_phase.name} (${formatDegree(chart.moon_phase.angle)})`], ['Sect', chart.sect]]);
}

// The biwheel + day panel load over htmx whenever this event fires; the
// hidden #chart-day form carries the chart JSON and selected date.
function requestChartDay() {
  if (!chartDayChart.value) return;
  chartDayDate.value = calendarDate;
  chartDayTime.value = chartTime;
  document.body.dispatchEvent(new Event('chart-day-changed'));
}

// If the first chart fetch resolves before htmx has processed the page,
// the dispatched event is missed; re-request once htmx is ready.
document.body.addEventListener('htmx:load', () => requestChartDay(), { once: true });

subscribeToDate('biwheel', (date) => {
  if (date === calendarDate) return;
  calendarDate = date;
  requestChartDay();
});

const biwheelFigure = document.querySelector<HTMLElement>('#biwheel-figure');
biwheelFigure?.addEventListener('wheel', (event) => {
  event.preventDefault();
  const stepMinutes = 15;
  const [hh, mm] = chartTime.split(':').map(Number);
  let total = hh * 60 + mm + (event.deltaY > 0 ? stepMinutes : -stepMinutes);
  let dayShift = 0;
  while (total < 0) { total += 1440; dayShift -= 1; }
  while (total >= 1440) { total -= 1440; dayShift += 1; }
  chartTime = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  if (dayShift !== 0) {
    const next = new Date(Date.parse(`${calendarDate}T00:00:00Z`) + dayShift * 86400000);
    calendarDate = next.toISOString().slice(0, 10);
    setDate('biwheel', calendarDate);
  }
  requestChartDay();
}, { passive: false });

document.body.addEventListener('htmx:responseError', (event) => {
  const { xhr } = (event as CustomEvent<{ xhr: XMLHttpRequest }>).detail;
  message.textContent = xhr.responseText || `Biwheel request failed (HTTP ${xhr.status}).`;
});
document.body.addEventListener('htmx:sendError', () => {
  message.textContent = 'Biwheel request failed: network error.';
});

function selectTab(selected: HTMLButtonElement) {
  tabs.forEach((tab) => {
    const active = tab === selected;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')!)!.hidden = !active;
    if (selected.id === 'transits-tab') ensureTransitsCalendar();
    try {
      localStorage.setItem(storageKey('tab'), selected.id);
    } catch (error) {
      console.error('Unable to save the active tab:', error);
    }
  });
  if (selected.id === 'transits-tab') ensureTransitsCalendar();
}

// Restore the tab that was open on the last visit.
// window is not available on the server (SSR)
if (typeof window !== 'undefined') {
  const urlTab = new URLSearchParams(window.location.search).get('tab');
  if (!urlTab) {
    const savedTab = tabs.find((tab) => tab.id === localStorage.getItem(storageKey('tab')));
    if (savedTab) selectTab(savedTab);
  }
}

tabs.forEach((tab) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (event) => {
    const visible = tabs.filter((item) => !item.hidden);
    const index = visible.indexOf(tab);
    let next: number;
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

initUrlState();

function createCitySelect(selector: string | HTMLSelectElement, errorTarget: HTMLElement) {
  let request: AbortController | undefined;
  const select: TomSelect = new TomSelect(selector, {
    valueField: 'id',
    labelField: 'label',
    searchField: [],
    maxOptions: 50,
    loadThrottle: 300,
    shouldLoad: (query: string) => query.trim().length >= 2,
    load: (query: string, callback: (results?: { id: string; label: string }[]) => void) => {
      request?.abort();
      const currentRequest = new AbortController();
      request = currentRequest;
      fetch('/api/cities?q=${encodeURIComponent(query)}', { signal: currentRequest.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('City search is unavailable. Check the server setup.');
          return response.json();
        }
        .then((results) => {
          if (request !== currentRequest) return callback();
          errorTarget.textContent = '';
          select.clearOptions();
          callback(results);
        })
        .catch((error: unknown) => {
          if (currentRequest.signal.aborted) return callback();
          errorTarget.textContent = error instanceof Error ? error.message : 'City search failed.';
          callback();
        });
    },
  });
  return select;
}

// Transits Explorer natal inputs: date (channel, wheel-debounced) + city.
const explorerError = document.querySelector<HTMLElement>('#explorer-error')!;
const explorerCity = createCitySelect('#explorer-city', explorerError);
let explorerDate = getDate('explorerNatal');
let explorerRequest: AbortController | undefined;

async function fetchExplorerNatal() {
  const cityId = String(explorerCity.getValue());
  if (!cityId || !explorerDate) return;
  explorerRequest?.abort();
  const current = new AbortController();
  explorerRequest = current;
  explorerError.textContent = '';
  try {
    const response = await fetch('/api/chart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: explorerDate, time: '12:00', cityId }),
      signal: current.signal,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Unable to load the chart.');
    setChart(result.chart);
  } catch (error) {
    if (current.signal.aborted) return;
    explorerError.textContent = error instanceof Error ? error.message : 'Unable to load the chart.';
  }
}

subscribeToDate('explorerNatal', (date) => {
  if (date === explorerDate) return;
  explorerDate = date;
  fetchExplorerNatal();
});
explorerCity.on('change', () => void fetchExplorerNatal());

// Add-person dialog
const personDialog = document.querySelector<HTMLDialogElement>('#add-person-dialog')!;
const personForm = document.querySelector<HTMLFormElement>('#add-person-form')!;
const personName = document.querySelector<HTMLInputElement>('#person-name')!;
const personDateTime = document.querySelector<HTMLInputElement>('#person-datetime')!;
const personError = document.querySelector<HTMLElement>('#person-error')!;
const personCity = createCitySelect('#person-city', personError);

const personTitle = document.querySelector<HTMLElement>('#add-person-title')!;
const personSubmit = personForm.querySelector<HTMLButtonElement>('button[type=submit]')!;
let personEditingName: string | null = null;

function openPersonDialog(person?: { name: string; date: string; time: string; place: string; cityId: string }) {
  personError.textContent = '';
  personForm.reset();
  personCity.clear(true);
  if (person) {
    personEditingName = person.name;
    personTitle.textContent = 'Edit person';
    personSubmit.textContent = 'Save';
    personName.value = person.name;
    personDateTime.value = `${person.date}T${person.time}`;
    personCity.addOption({ id: person.cityId, label: person.place });
    personCity.setValue(person.cityId, true);
  } else {
    personEditingName = null;
    personTitle.textContent = 'Add person';
    personSubmit.textContent = 'Add';
  }
  personDialog.showModal();
}

document.querySelectorAll('.people-add').forEach((button) => button.addEventListener('click', () => openPersonDialog()));
document.body.addEventListener('open-person-editor', (event) => {
  openPersonDialog((event as CustomEvent<{ name: string; date: string; time: string; place: string; cityId: string }>).detail);
});
// Color picker event listener removed - using alternative approach
document.querySelector('#add-person-cancel')!.addEventListener('click', () => personDialog.close());

personForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  personError.textContent = '';
  const name = personName.value.trim();
  const [date, time] = personDateTime.value.split('T');
  const cityId = String(personCity.getValue());
  if (!name || !date || !time || !cityId) {
    personError.textContent = 'Please fill in a name, birth date and time, and city.';
    return;
  }
  const label = (personCity.options[cityId] as { label?: string } | undefined)?.label ?? '';
  const place = label.split(',')[0].trim() || label;
  let tz: string | undefined;
  let lat: number | undefined;
  let lon: number | undefined;
  try {
    const cityResponse = await fetch(`/api/cities?id=${encodeURIComponent(cityId)}`);
    if (cityResponse.ok) {
      const city = await cityResponse.json();
      if (city) {
        tz = city.timezone;
        lat = city.latitude;
        lon = city.longitude;
      }
    }
  } catch (error) {
    console.error('Unable to load city details:', error);
  }
  const store = Alpine.store('peopleList') as PeopleListStore;
  const failure = personEditingName
    ? store.update(personEditingName, { name, date, time, place, cityId, tz, lat, lon })
    : store.add({ name, date, time, place, cityId, tz, lat, lon });
  if (failure) {
    personError.textContent = failure;
    return;
  }
  personForm.reset();
  personCity.clear();
  personDialog.close();
});