import { describe, it, expect } from 'vitest';
import { renderPeopleListFragment, renderPeopleTableRows } from './people-fragment';

const people = [
  { id: 'pb_a', name: 'Alice', color: '#ff0000', birth_date: '1990-01-02', birth_time: '03:04', birth_city: 'Paris', birth_city_id: '2988507' },
  { id: 'pb_b', name: 'Bob & <Co>', color: '#00ff00' },
];

describe('renderPeopleListFragment', () => {
  it('renders checkbox rows with the selection checked', () => {
    const html = renderPeopleListFragment(people, { mode: 'checkbox', selectedIds: ['pb_a'] });
    expect(html).toContain('id="people-list-htmx-checkbox"');
    expect(html).toContain('hx-get="/api/people?mode=checkbox&id=people-list-htmx"');
    // The selection push is server-owned (HX-Push-Url). An inherited hx-push-url
    // would make the color picker and remove button push their own API URL.
    expect(html).not.toContain('hx-push-url');
    expect(html).toContain('name="people" value="pb_a" checked');
    expect(html).toContain('name="people" value="pb_b" />');
    expect(html).toContain('hx-target="#people-list-htmx-checkbox"');
  });

  it('renders radio rows with the chart person checked', () => {
    const html = renderPeopleListFragment(people, { mode: 'radio', selectedIds: [], selectedPersonId: 'pb_b' });
    expect(html).toContain('id="people-list-htmx-radio"');
    expect(html).toContain('name="person" value="pb_b" checked');
    expect(html).toContain('name="person" value="pb_a" />');
  });

  it('escapes person names and ids', () => {
    const html = renderPeopleListFragment(people, { mode: 'checkbox', selectedIds: [] });
    expect(html).toContain('Bob &amp; &lt;Co&gt;');
    expect(html).not.toContain('<Co>');
  });

  it('includes a refresh trigger on the fragment root', () => {
    const html = renderPeopleListFragment(people, { mode: 'checkbox', selectedIds: [] });
    expect(html).toContain('hx-trigger="people:refresh from:body"');
  });

  it('commits a color change when the picker closes, not on every change', () => {
    const html = renderPeopleListFragment(people, { mode: 'checkbox', selectedIds: [] });
    expect(html).toContain('hx-trigger="overlay-closed"');
    expect(html).toContain('hx-vals="js:{color: this.value}"');
    expect(html).not.toContain('hx-trigger="element-changed"');
  });

  it('uses a custom id prefix so several lists can coexist', () => {
    const html = renderPeopleListFragment(people, {
      mode: 'radio',
      selectedIds: [],
      selectedPersonId: 'pb_a',
      idPrefix: 'transits-people-list',
    });
    expect(html).toContain('id="transits-people-list-radio"');
    expect(html).toContain('hx-get="/api/people?mode=radio&id=transits-people-list"');
    expect(html).toContain('hx-target="#transits-people-list-radio"');
    expect(html).toContain('name="person" value="pb_a" checked');
  });
});

describe('renderPeopleTableRows', () => {
  it('renders table rows with escaped x-data JSON', () => {
    const html = renderPeopleTableRows(people);
    expect(html).toContain('<tr x-data="bulkRow(');
    expect(html).toContain('&quot;id&quot;:&quot;pb_a&quot;');
    expect(html).toContain('hx-delete="/api/people/pb_a?view=table"');
    expect(html).toContain('hx-target="#people-bulk-rows"');
  });

  it('renders a color picker per row that commits the new color on close', () => {
    const html = renderPeopleTableRows(people);
    expect(html).toContain('<dile-color-picker');
    expect(html).toContain('value="#ff0000"');
    expect(html).toContain('@overlay-closed="setColor($event.target.value)"');
  });
});
