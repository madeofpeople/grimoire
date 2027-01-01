import type { APIRoute } from 'astro';
import { requireUser } from '../../../lib/pb-server';
import { loadPeople } from '../../../lib/people-api';

// GET /api/people
//
// Query parameters:
//   format=json - return the people records as JSON (calendar data)
//
// The HTML fragments live in /fragments/people-list, /fragments/people-table
// and /fragments/people-csv.

export const GET: APIRoute = async ({ request, url }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;
  const { pb, user } = auth;

  try {
    const people = await loadPeople(pb, user.id);

    if (url.searchParams.get('format') === 'json') {
      return Response.json({ people });
    }

    return Response.json({ error: 'Unsupported request.' }, { status: 400 });
  } catch (error) {
    console.error('Unable to load people:', error);
    return Response.json({ error: 'Unable to load people.' }, { status: 500 });
  }
};

// POST /api/people - create a person from the add-person dialog.
export const POST: APIRoute = async ({ request }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;
  const { pb, user } = auth;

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
      filter: `user = "${user.id}"`,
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
      user: user.id,
    });

    return Response.json({ person: { id: record.id, name: record.Name } }, { status: 201 });
  } catch (error) {
    console.error('Unable to save person to PocketBase:', error);
    const detail = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `Unable to save person to PocketBase: ${detail}` }, { status: 500 });
  }
};
