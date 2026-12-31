import type { APIRoute } from 'astro';
import { serverPb } from '../../../lib/pb-server';
import {
  renderPeopleListFragment,
  renderPeopleTableRows,
  type PeopleFragmentPerson,
} from '../../../lib/people-fragment';

// PATCH /api/people/:id - update a person (color picker, edit dialog).
// DELETE /api/people/:id - remove a person and return the updated fragment.
//
// Both accept `mode=checkbox|radio` (list fragment) or `view=table` (bulk
// table rows) to choose the response shape.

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

function currentPageUrl(request: Request): URL {
  const header = request.headers.get('HX-Current-URL');
  try {
    return new URL(header ?? '/', 'http://localhost');
  } catch {
    return new URL('/', 'http://localhost');
  }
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

function fragmentResponse(
  request: Request,
  url: URL,
  people: PeopleFragmentPerson[],
): Response {
  if (url.searchParams.get('view') === 'table') {
    return new Response(renderPeopleTableRows(people), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  const mode = url.searchParams.get('mode') === 'radio' ? 'radio' : 'checkbox';
  const current = currentPageUrl(request);
  const selectedIds = parseSelection([current.searchParams.get('people') ?? '']);
  const selectedPersonId = current.searchParams.get('person') || null;

  return new Response(renderPeopleListFragment(people, { mode, selectedIds, selectedPersonId }), {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

export const PATCH: APIRoute = async ({ request, params, url }) => {
  const pb = serverPb(request.headers.get('cookie'));
  if (!pb.authStore.isValid || !pb.authStore.record) {
    return Response.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const id = params.id;
  if (!id) return Response.json({ error: 'A person id is required.' }, { status: 400 });

  try {
    let input: Record<string, unknown>;
    const contentType = request.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      input = await request.json();
    } else {
      const form = await request.formData();
      input = Object.fromEntries(form.entries());
    }

    const update: Record<string, unknown> = {};
    if (typeof input.name === 'string') update.Name = input.name.trim();
    if (typeof input.birth_date === 'string') update.birth_date = input.birth_date;
    if (typeof input.birth_time === 'string') update.birth_time = input.birth_time;
    if (typeof input.birth_city === 'string') update.birth_city = input.birth_city;
    if (typeof input.birth_city_id === 'string') update.birth_city_id = input.birth_city_id;
    if (typeof input.birth_city_tz === 'string') update.birth_city_tz = input.birth_city_tz;
    if (typeof input.birth_lat === 'number') update.birth_lat = input.birth_lat;
    if (typeof input.birth_lon === 'number') update.birth_lon = input.birth_lon;
    if (typeof input.color === 'string') update.color = input.color;

    if (Object.keys(update).length === 0) {
      return Response.json({ error: 'No fields to update.' }, { status: 400 });
    }

    await pb.collection('people').update(id, update);
    const people = await loadPeople(pb, pb.authStore.record.id);
    return fragmentResponse(request, url, people);
  } catch (error) {
    console.error('Unable to update person in PocketBase:', error);
    const detail = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `Unable to update person: ${detail}` }, { status: 500 });
  }
};

export const DELETE: APIRoute = async ({ request, params, url }) => {
  const pb = serverPb(request.headers.get('cookie'));
  if (!pb.authStore.isValid || !pb.authStore.record) {
    return Response.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const id = params.id;
  if (!id) return Response.json({ error: 'A person id is required.' }, { status: 400 });

  try {
    await pb.collection('people').delete(id);
    const people = await loadPeople(pb, pb.authStore.record.id);
    return fragmentResponse(request, url, people);
  } catch (error) {
    console.error('Unable to delete person from PocketBase:', error);
    const detail = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `Unable to delete person: ${detail}` }, { status: 500 });
  }
};
