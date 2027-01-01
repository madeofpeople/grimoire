import { describe, it, expect, beforeAll } from 'vitest';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import PeopleList from './PeopleList.astro';
import PeopleTableRows from './PeopleTableRows.astro';
import type { PeopleFragmentPerson } from '../../types/people';

const people: PeopleFragmentPerson[] = [
  { id: 'pb_a', name: 'Alice', color: '#ff0000', birth_date: '1990-01-02', birth_time: '03:04', birth_city: 'Paris', birth_city_id: '2988507', birth_city_label: 'Paris, Île-de-France, France' },
  { id: 'pb_b', name: 'Bob & <Co>', color: '#00ff00' },
];

let container: AstroContainer;

beforeAll(async () => {
  container = await AstroContainer.create();
});

describe('PeopleList', () => {
  it('renders checkbox rows with the selection checked', async () => {
    const html = await container.renderToString(PeopleList, {
      props: { people, mode: 'checkbox', selectedIds: ['pb_a'] },
    });
    expect(html).toContain('id="people-list-htmx-checkbox"');
    expect(html).toContain('hx-get="/fragments/people-list?mode=checkbox&amp;id=people-list-htmx"');
    // The selection push is server-owned (HX-Push-Url). An inherited hx-push-url
    // would make the color picker and remove button push their own API URL.
    expect(html).not.toContain('hx-push-url');
    expect(html).toContain('name="people" value="pb_a" checked');
    expect(html).toContain('name="people" value="pb_b"');
    expect(html).toContain('hx-target="#people-list-htmx-checkbox"');
  });

  it('renders radio rows with the chart person checked', async () => {
    const html = await container.renderToString(PeopleList, {
      props: { people, mode: 'radio', selectedIds: [], selectedPersonId: 'pb_b' },
    });
    expect(html).toContain('id="people-list-htmx-radio"');
    expect(html).toContain('name="person" value="pb_b" checked');
    expect(html).toContain('name="person" value="pb_a"');
  });

  it('escapes person names and ids', async () => {
    const html = await container.renderToString(PeopleList, {
      props: { people, mode: 'checkbox', selectedIds: [] },
    });
    expect(html).toContain('<span>Bob &amp; &lt;Co&gt;</span>');
    expect(html).not.toContain('<span>Bob & <Co></span>');
  });

  it('includes a refresh trigger on the fragment root', async () => {
    const html = await container.renderToString(PeopleList, {
      props: { people, mode: 'checkbox', selectedIds: [] },
    });
    expect(html).toContain('hx-trigger="people:refresh from:body"');
  });

  it('commits a color change when the picker closes, not on every change', async () => {
    const html = await container.renderToString(PeopleList, {
      props: { people, mode: 'checkbox', selectedIds: [] },
    });
    expect(html).toContain('hx-trigger="overlay-closed"');
    expect(html).toContain('hx-vals="js:{color: this.value}"');
    expect(html).not.toContain('hx-trigger="element-changed"');
  });

  it('uses a custom id prefix so several lists can coexist', async () => {
    const html = await container.renderToString(PeopleList, {
      props: { people, mode: 'radio', selectedIds: [], selectedPersonId: 'pb_a', idPrefix: 'transits-people-list' },
    });
    expect(html).toContain('id="transits-people-list-radio"');
    expect(html).toContain('hx-get="/fragments/people-list?mode=radio&amp;id=transits-people-list"');
    expect(html).toContain('hx-target="#transits-people-list-radio"');
    expect(html).toContain('name="person" value="pb_a" checked');
  });
});

describe('PeopleTableRows', () => {
  it('renders table rows with escaped x-data JSON', async () => {
    const html = await container.renderToString(PeopleTableRows, { props: { people } });
    expect(html).toContain('<tr x-data="bulkRow(');
    expect(html).toContain('&quot;id&quot;:&quot;pb_a&quot;');
    expect(html).toContain('hx-delete="/api/people/pb_a"');
    expect(html).toContain('hx-confirm="Remove Alice?"');
  });

  it('carries the full city label so the select reads like the date wheel', async () => {
    const html = await container.renderToString(PeopleTableRows, { props: { people } });
    expect(html).toContain('&quot;birth_city_label&quot;:&quot;Paris, Île-de-France, France&quot;');
  });

  it('renders a color picker per row that commits the new color on close', async () => {
    const html = await container.renderToString(PeopleTableRows, { props: { people } });
    expect(html).toContain('<dile-color-picker');
    expect(html).toContain('value="#ff0000"');
    expect(html).toContain('@overlay-closed="setColor($event.target.value)"');
  });
});
