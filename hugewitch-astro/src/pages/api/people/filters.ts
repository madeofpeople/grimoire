import type { APIRoute } from 'astro';
import { requireUser } from '../../../lib/pb-server';
import { renderPeopleListFragment } from '../../../lib/people-fragment';
import { loadPeople, parseSelection, currentPageUrl } from '../../../lib/people-api';
import {
  serializePeopleFilters,
  togglePeopleFilter,
} from '../../../lib/url-resolver';

// POST /api/people/filters
//
// A filter checkbox changed. The filter state lives in the URL
// (?people_filters=group:name,...); this endpoint toggles the filter in the
// current URL, pushes it via HX-Push-Url, and re-renders the people list
// fragment so HTMX can swap it.
//
// Form fields:
//   filter  - the filter token, e.g. "natal:Sun", "aspect:trine",
//             "motion:Direct", or "mundaneTransits"
//   checked - present ("true") when the checkbox is now checked

export const POST: APIRoute = async ({ request }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;
  const { pb, user } = auth;

  try {
    const form = await request.formData();
    const filter = String(form.get('filter') ?? '');
    const checked = form.get('checked') === 'true';

    const current = currentPageUrl(request);

    const rawFilters = current.searchParams.get('people_filters');
    const next = togglePeopleFilter(rawFilters, filter, checked);
    current.searchParams.set('people_filters', serializePeopleFilters(next));
    const pushUrl = current.pathname + current.search;

    const people = await loadPeople(pb, user.id);
    const selected = parseSelection([current.searchParams.get('people') ?? '']);

    return new Response(renderPeopleListFragment(people, { mode: 'checkbox', selectedIds: selected }), {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'HX-Push-Url': pushUrl,
      },
    });
  } catch (error) {
    console.error('Unable to update people filters:', error);
    return Response.json({ error: 'Unable to update people filters.' }, { status: 500 });
  }
};
