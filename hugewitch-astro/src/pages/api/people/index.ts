import type { APIRoute } from 'astro';
import { serverPb } from '../../../lib/pb-server';
import { renderPeopleListFragment, type PeopleFragmentPerson } from '../../../lib/people-fragment';

// GET /api/people?people=pb_id1,pb_id2
//
// Returns the People tab's person list as an HTML fragment. The `people`
// parameter is the selection set; matching checkboxes are rendered checked.
// The server owns the people list (PocketBase), so the fragment is the single
// source of truth for the list markup.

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

export const GET: APIRoute = async ({ request, url }) => {
  const pb = serverPb(request.headers.get('cookie'));
  if (!pb.authStore.isValid || !pb.authStore.record) {
    return Response.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const people = await loadPeople(pb, pb.authStore.record.id);
    const selected = (url.searchParams.get('people') ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);

    return new Response(renderPeopleListFragment(people, selected), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  } catch (error) {
    console.error('Unable to load people:', error);
    return Response.json({ error: 'Unable to load people.' }, { status: 500 });
  }
};
