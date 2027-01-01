import { describe, it, expect } from 'vitest';
import { fragmentResponse } from './people-api';

const people = [
  { id: 'pb_a', name: 'Alice', color: '#ff0000', birth_date: '1990-01-02', birth_time: '03:04', birth_city: 'Paris', birth_city_id: '2988507' },
];

function request(): Request {
  return new Request('http://localhost/api/people/pb_a', {
    headers: { 'HX-Current-URL': 'http://localhost/' },
  });
}

describe('fragmentResponse', () => {
  it('tells the client cache to reload after a list mutation', async () => {
    const response = fragmentResponse(request(), new URL('http://localhost/api/people/pb_a?mode=checkbox'), people);
    expect(response.headers.get('HX-Trigger')).toBe('people:changed');
    expect(await response.text()).toContain('people-list-htmx-checkbox');
  });

  it('tells the client cache to reload after a bulk-table mutation', async () => {
    const response = fragmentResponse(request(), new URL('http://localhost/api/people/pb_a?view=table'), people);
    expect(response.headers.get('HX-Trigger')).toBe('people:changed');
    expect(await response.text()).toContain('<dile-color-picker');
  });
});
