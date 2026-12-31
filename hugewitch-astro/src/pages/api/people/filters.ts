import type { APIRoute } from 'astro';
import { serverPb } from '../../../lib/pb-server';
import { renderPeopleListFragment, type PeopleFragmentPerson } from '../../../lib/people-fragment';

// POST /api/people/filters
//
// A filter checkbox changed. The filter state itself lives in the URL
// (?people_filters=group:name,...) and is applied client-side to the calendar;
// this endpoint re-renders the people list fragment so HTMX can swap it.
//
// Form fields:
//   filter  - the filter token, e.g. "natal:Sun" or "aspect:trine"
//   checked - present ("true") when the checkbox is now checked
//   people  - the current selection set, e.g. "pb_id1,pb_id2"

async function loadPeople(pb: ReturnType<typeof serverPb>, userId: string): Promise<PeopleFragmentPerson[]> {
  const records = await pb.collection('people').getFullList(200, {
    filter: `user = "${userId}"`,
    sort: 'created',
  });
  return records.map((record) => ({
    id: record.id as string,
    name: record.Name as string,
    color: (record.color as string) || undefined,
  }));
}

export const POST: APIRoute = async ({ request }) => {
  const pb = serverPb(request.headers.get('cookie'));
  if (!pb.authStore.isValid || !pb.authStore.record) {
    return Response.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const form = await request.formData();
    const peopleParam = String(form.get('people') ?? '');
    const selected = peopleParam
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);

    const people = await loadPeople(pb, pb.authStore.record.id);

    return new Response(renderPeopleListFragment(people, selected), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  } catch (error) {
    console.error('Unable to update people filters:', error);
    return Response.json({ error: 'Unable to update people filters.' }, { status: 500 });
  }
};
