import type { APIRoute } from 'astro';
import { refreshResponse } from '../../../lib/people-api';
import { pickPersonFields } from '../../../lib/people';
import { jsonError, readBody, withUser } from '../../../lib/http';

// PATCH /api/people/:id - update a person (color picker, edit dialog).
// DELETE /api/people/:id - remove a person.
//
// Both return 204 and fire `people:refresh`; the lists re-fetch their
// fragments from /fragments/people-list and /fragments/people-table.

export const PATCH: APIRoute = withUser(async ({ request, params, pb }) => {
  const id = params.id;
  if (!id) return jsonError('A person id is required.', 400);

  const input = await readBody(request);
  if (!input) return jsonError('Invalid request.', 400);

  const update = pickPersonFields(input);
  if (Object.keys(update).length === 0) {
    return jsonError('No fields to update.', 400);
  }

  try {
    await pb.collection('people').update(id, update);
    return refreshResponse();
  } catch (error) {
    console.error('Unable to update person in PocketBase:', error);
    const detail = error instanceof Error ? error.message : String(error);
    return jsonError(`Unable to update person: ${detail}`, 500);
  }
});

export const DELETE: APIRoute = withUser(async ({ params, pb }) => {
  const id = params.id;
  if (!id) return jsonError('A person id is required.', 400);

  try {
    await pb.collection('people').delete(id);
    return refreshResponse();
  } catch (error) {
    console.error('Unable to delete person from PocketBase:', error);
    const detail = error instanceof Error ? error.message : String(error);
    return jsonError(`Unable to delete person: ${detail}`, 500);
  }
});
