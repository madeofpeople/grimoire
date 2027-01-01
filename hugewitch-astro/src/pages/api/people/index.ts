import type { APIRoute } from 'astro';
import { loadPeople } from '../../../lib/people-api';
import { DEFAULT_PERSON_COLOR, pickPersonFields } from '../../../lib/people';
import { jsonError, readJsonObject, withUser } from '../../../lib/http';

// GET /api/people
//
// Query parameters:
//   format=json - return the people records as JSON (calendar data)
//
// The HTML fragments live in /fragments/people-list, /fragments/people-table
// and /fragments/people-csv.

export const GET: APIRoute = withUser(async ({ url, pb, user }) => {
  try {
    const people = await loadPeople(pb, user.id);

    if (url.searchParams.get('format') === 'json') {
      return Response.json({ people });
    }

    return jsonError('Unsupported request.', 400);
  } catch (error) {
    console.error('Unable to load people:', error);
    return jsonError('Unable to load people.', 500);
  }
});

// POST /api/people - create a person from the add-person dialog.
export const POST: APIRoute = withUser(async ({ request, pb, user }) => {
  const input = await readJsonObject(request);
  if (!input) return jsonError('Invalid request.', 400);

  const fields = pickPersonFields(input);
  const { Name: name, birth_date: birthDate, birth_time: birthTime, birth_city_id: birthCityId } = fields;
  if (!name || !birthDate || !birthTime || !birthCityId) {
    return jsonError('Please fill in a name, birth date and time, and city.', 400);
  }

  try {
    const existing = await pb.collection('people').getFullList(200, {
      filter: `user = "${user.id}"`,
      sort: 'created',
    });
    if (existing.some((record) => record.Name === name)) {
      return jsonError('A person with that name already exists.', 409);
    }

    const record = await pb.collection('people').create({
      ...fields,
      birth_city: fields.birth_city ?? '',
      birth_city_tz: fields.birth_city_tz ?? null,
      birth_lat: fields.birth_lat ?? null,
      birth_lon: fields.birth_lon ?? null,
      color: fields.color ?? DEFAULT_PERSON_COLOR,
      user: user.id,
    });

    return Response.json({ person: { id: record.id, name: record.Name } }, { status: 201 });
  } catch (error) {
    console.error('Unable to save person to PocketBase:', error);
    const detail = error instanceof Error ? error.message : String(error);
    return jsonError(`Unable to save person to PocketBase: ${detail}`, 500);
  }
});
