// Server-rendered HTML fragments for the people list.
//
// HTMX swaps these fragments into the people list container. Selection is
// carried in the URL (?people=id1,id2 for the People tab, ?person=id for the
// Chart tab), so the fragment marks the matching inputs as checked.

export interface PeopleFragmentPerson {
  id: string;
  name: string;
  color?: string;
  birth_date?: string;
  birth_time?: string;
  birth_city?: string;
  birth_city_id?: string;
}

export interface PeopleListOptions {
  mode: 'checkbox' | 'radio';
  selectedIds: string[];
  selectedPersonId?: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const EDIT_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
const REMOVE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';

function renderRow(person: PeopleFragmentPerson, options: PeopleListOptions): string {
  const { mode, selectedIds, selectedPersonId } = options;
  const selected = new Set(selectedIds);
  const inputType = mode === 'checkbox' ? 'checkbox' : 'radio';
  const inputName = mode === 'checkbox' ? 'people' : 'person';
  const checked = mode === 'checkbox' ? selected.has(person.id) : person.id === selectedPersonId;
  const targetId = `people-list-htmx-${mode}`;

  const id = escapeHtml(person.id);
  const name = escapeHtml(person.name);
  const color = escapeHtml(person.color ?? '#ff14af');
  const birthDate = escapeHtml(person.birth_date ?? '');
  const birthTime = escapeHtml(person.birth_time ?? '');
  const birthCity = escapeHtml(person.birth_city ?? '');
  const birthCityId = escapeHtml(person.birth_city_id ?? '');

  return `<div class="people-row">
  <label class="people-option">
    <input type="${inputType}" name="${inputName}" value="${id}"${checked ? ' checked' : ''} />
    <span>${name}</span>
  </label>
  <dile-color-picker class="transit-filters-dot" value="${color}" hx-patch="/api/people/${id}?mode=${mode}" hx-trigger="element-changed" hx-vals="js:{color: event.detail.value}" hx-target="#${targetId}" hx-swap="outerHTML" style="--dile-color-picker-swatch-size: 10px; --dile-color-picker-swatch-border-radius: 50%; --dile-color-picker-swatch-border-width: 0; --dile-color-picker-swatch-border-color: transparent; margin-bottom: 0;"></dile-color-picker>
  <button type="button" class="icon-button people-edit-row" x-show="editing" aria-label="Edit ${name}" data-person-id="${id}" data-person-name="${name}" data-person-birth-date="${birthDate}" data-person-birth-time="${birthTime}" data-person-birth-city="${birthCity}" data-person-birth-city-id="${birthCityId}" data-person-color="${color}" hx-on:click="window.dispatchEvent(new CustomEvent('open-person-editor', { detail: { id: this.dataset.personId, name: this.dataset.personName, birth_date: this.dataset.personBirthDate, birth_time: this.dataset.personBirthTime, birth_city: this.dataset.personBirthCity, birth_city_id: this.dataset.personBirthCityId, color: this.dataset.personColor } }))">${EDIT_ICON}</button>
  <button type="button" class="icon-button people-remove" x-show="editing" aria-label="Remove ${name}" hx-delete="/api/people/${id}?mode=${mode}" hx-target="#${targetId}" hx-swap="outerHTML" hx-confirm="Remove ${name}?">${REMOVE_ICON}</button>
</div>`;
}

export function renderPeopleListFragment(
  people: PeopleFragmentPerson[],
  options: PeopleListOptions,
): string {
  const rows = people.map((person) => renderRow(person, options)).join('\n');
  const targetId = `people-list-htmx-${options.mode}`;

  return `<div id="${targetId}" class="people-list" hx-get="/api/people?mode=${options.mode}" hx-trigger="people:refresh from:body" hx-swap="outerHTML">
  <form hx-get="/api/people?mode=${options.mode}" hx-trigger="change" hx-target="#${targetId}" hx-swap="outerHTML" hx-push-url="true">
    <input type="hidden" name="from" value="form" />
    ${rows}
  </form>
</div>`;
}

/**
 * Server-rendered rows for the bulk editor table. Each row is an Alpine
 * `bulkRow` scope that commits edits through the people API.
 */
export function renderPeopleTableRows(people: PeopleFragmentPerson[]): string {
  return people
    .map((person) => {
      const id = escapeHtml(person.id);
      const name = escapeHtml(person.name);
      const color = escapeHtml(person.color ?? '#ff14af');
      const datetime = `${escapeHtml(person.birth_date ?? '')}T${escapeHtml(person.birth_time ?? '')}`;
      const city = escapeHtml(person.birth_city ?? '');
      const rowData = escapeHtml(JSON.stringify({ id: person.id, name: person.name, birth_date: person.birth_date ?? '', birth_time: person.birth_time ?? '', birth_city: person.birth_city ?? '', birth_city_id: person.birth_city_id ?? '', color: person.color ?? '#ff14af' }));
      return `<tr x-data="bulkRow(${rowData})">
  <td>
    <input type="text" x-model="draft.name" @change="commit()" aria-label="Name for ${name}" />
    <p class="error" x-text="error"></p>
  </td>
  <td>
    <input type="datetime-local" x-ref="datetime" value="${datetime}" @change="setDateTime($event.target.value)" aria-label="Birth date and time for ${name}" />
  </td>
  <td>
    <select x-ref="city" aria-label="Location for ${name}"></select>
  </td>
  <td>
    <button type="button" class="icon-button people-remove" aria-label="Remove ${name}" hx-delete="/api/people/${id}?view=table" hx-target="#people-bulk-rows" hx-swap="innerHTML" hx-confirm="Remove ${name}?">${REMOVE_ICON}</button>
  </td>
</tr>`;
    })
    .join('\n');
}
