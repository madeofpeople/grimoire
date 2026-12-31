import type { APIRoute } from 'astro';
import { serverPb } from '../../../lib/pb-server';
import {
  renderPeopleListFragment,
  renderPeopleTableRows,
  type PeopleFragmentPerson,
} from '../../../lib/people-fragment';

// GET /api/people
//
// Query parameters:
//   format=json        - return the people records as JSON (calendar data)
//   mode=checkbox|radio - render the list fragment (default: checkbox)
//   view=table         - render bulk-editor table rows
//   people=id1,id2     - selection set (also accepted as repeated `people=`)
//   person=id          - Chart-tab selection (radio mode)
//   select=all|none    - select all / none (checkbox mode)
//   from=form          - the request came from a selection change; the server
//                        sets HX-Push-Url so the browser URL tracks the selection
//
// When no selection parameter is present, the selection is read from the
// HX-Current-URL header (the page URL HTMX sends with every request).

async function loadPeople(pb: ReturnType<typeof serverPb>, userId: string): Promise<PeopleFragmentPerson[]> {
  const records = await pb.collection('people').getFullList(200, {
    filter: `user = "${userId}"`,
    sort: 'created',
  });
  return records.map((record) => ({
    id: record.id as string,
    name: record.Name as string,
    color: (record.color as string) || undefined,
    birth_date: (record.birth_date as string) || undefined,
    birth_time: (record.birth_time as string) || undefined,
    birth_city: (record.birth_city as string) || undefined,
    birth_city_id: (record.birth_city_id as string) || undefined,
  }));
}

function parseSelection(values: string[]): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const value of values) {
    for (const part of value.split(',')) {
      const id = part.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

function currentPageUrl(request: Request): URL {
  const header = request.headers.get('HX-Current-URL');
  try {
    return new URL(header ?? '/', 'http://localhost');
  } catch {
    return new URL('/', 'http://localhost');
  }
}

function withPeopleParam(current: URL, ids: string[]): string {
  const url = new URL(current.toString());
  url.searchParams.set('people', ids.join(','));
  return url.pathname + url.search;
}

function withPersonParam(current: URL, id: string | null): string {
  const url = new URL(current.toString());
  if (id) {
    url.searchParams.set('person', id);
  } else {
    url.searchParams.delete('person');
  }
  return url.pathname + url.search;
}

export const GET: APIRoute = async ({ request, url }) => {
  const pb = serverPb(request.headers.get('cookie'));
  if (!pb.authStore.isValid || !pb.authStore.record) {
    return Response.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const people = await loadPeople(pb, pb.authStore.record.id);

    if (url.searchParams.get('format') === 'json') {
      return Response.json({ people });
    }

    const current = currentPageUrl(request);

    if (url.searchParams.get('view') === 'table') {
      return new Response(renderPeopleTableRows(people), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    const mode = url.searchParams.get('mode') === 'radio' ? 'radio' : 'checkbox';
    let selectedIds: string[] = [];
    let selectedPersonId: string | null = null;
    let pushUrl: string | null = null;

    if (mode === 'checkbox') {
      const select = url.searchParams.get('select');
      if (select === 'all') {
        selectedIds = people.map((person) => person.id);
        pushUrl = withPeopleParam(current, selectedIds);
      } else if (select === 'none') {
        selectedIds = [];
        pushUrl = withPeopleParam(current, selectedIds);
      } else if (url.searchParams.get('from') === 'form') {
        selectedIds = parseSelection(url.searchParams.getAll('people'));
        pushUrl = withPeopleParam(current, selectedIds);
      } else {
        selectedIds = parseSelection([current.searchParams.get('people') ?? '']);
      }
    } else {
      if (url.searchParams.get('from') === 'form') {
        selectedPersonId = url.searchParams.get('person') || null;
        pushUrl = withPersonParam(current, selectedPersonId);
      } else {
        selectedPersonId = current.searchParams.get('person') || null;
      }
    }

    const html = renderPeopleListFragment(people, { mode, selectedIds, selectedPersonId });
    const headers: Record<string, string> = { 'Content-Type': 'text/html; charset=utf-8' };
    if (pushUrl) headers['HX-Push-Url'] = pushUrl;
    return new Response(html, { headers });
  } catch (error) {
    console.error('Unable to load people:', error);
    return Response.json({ error: 'Unable to load people.' }, { status: 500 });
  }
};

// POST /api/people - create a person from the add-person dialog.
export const POST: APIRoute = async ({ request }) => {
  const pb = serverPb(request.headers.get('cookie'));
  if (!pb.authStore.isValid || !pb.authStore.record) {
    return Response.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let input: Record<string, unknown>;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const birthDate = typeof input.birth_date === 'string' ? input.birth_date : '';
  const birthTime = typeof input.birth_time === 'string' ? input.birth_time : '';
  const birthCityId = typeof input.birth_city_id === 'string' ? input.birth_city_id : '';
  if (!name || !birthDate || !birthTime || !birthCityId) {
    return Response.json({ error: 'Please fill in a name, birth date and time, and city.' }, { status: 400 });
  }

  try {
    const existing = await pb.collection('people').getFullList(200, {
      filter: `user = "${pb.authStore.record.id}"`,
      sort: 'created',
    });
    if (existing.some((record) => record.Name === name)) {
      return Response.json({ error: 'A person with that name already exists.' }, { status: 409 });
    }

    const record = await pb.collection('people').create({
      Name: name,
      birth_date: birthDate,
      birth_time: birthTime,
      birth_city: typeof input.birth_city === 'string' ? input.birth_city : '',
      birth_city_id: birthCityId,
      birth_city_tz: typeof input.birth_city_tz === 'string' ? input.birth_city_tz : null,
      birth_lat: typeof input.birth_lat === 'number' ? input.birth_lat : null,
      birth_lon: typeof input.birth_lon === 'number' ? input.birth_lon : null,
      color: typeof input.color === 'string' ? input.color : '#ff14af',
      user: pb.authStore.record.id,
    });

    return Response.json({ person: { id: record.id, name: record.Name } }, { status: 201 });
  } catch (error) {
    console.error('Unable to save person to PocketBase:', error);
    const detail = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `Unable to save person to PocketBase: ${detail}` }, { status: 500 });
  }
};
