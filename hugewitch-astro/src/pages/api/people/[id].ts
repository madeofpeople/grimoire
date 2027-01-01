import type { APIRoute } from 'astro';
import { requireUser } from '../../../lib/pb-server';
import { loadPeople, fragmentResponse } from '../../../lib/people-api';

// PATCH /api/people/:id - update a person (color picker, edit dialog).
// DELETE /api/people/:id - remove a person and return the updated fragment.
//
// Both accept `mode=checkbox|radio` (list fragment) or `view=table` (bulk
// table rows) to choose the response shape.

export const PATCH: APIRoute = async ({ request, params, url }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;
  const { pb, user } = auth;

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
    const people = await loadPeople(pb, user.id);
    return fragmentResponse(request, url, people);
  } catch (error) {
    console.error('Unable to update person in PocketBase:', error);
    const detail = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `Unable to update person: ${detail}` }, { status: 500 });
  }
};

export const DELETE: APIRoute = async ({ request, params, url }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;
  const { pb, user } = auth;

  const id = params.id;
  if (!id) return Response.json({ error: 'A person id is required.' }, { status: 400 });

  try {
    await pb.collection('people').delete(id);
    const people = await loadPeople(pb, user.id);
    return fragmentResponse(request, url, people);
  } catch (error) {
    console.error('Unable to delete person from PocketBase:', error);
    const detail = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `Unable to delete person: ${detail}` }, { status: 500 });
  }
};
