import type { APIRoute } from 'astro';
import { currentPageUrl } from '../../../lib/htmx';
import { jsonError, readBody, withUser } from '../../../lib/http';
import {
  serializePeopleFilters,
  togglePeopleFilter,
} from '../../../lib/url-resolver';

// POST /api/people/filters
//
// A filter checkbox changed. The filter state lives in the URL
// (?people_filters=group:name,...); this endpoint toggles the filter in the
// current URL and pushes it via HX-Push-Url. The response has no body and
// HX-Reswap: none, so HTMX updates history and fires htmx:pushedIntoHistory
// (the calendar refreshes on that) without swapping anything.
//
// Form fields:
//   filter  - the filter token, e.g. "natal:Sun", "aspect:trine",
//             "motion:Direct", or "mundaneTransits"
//   checked - present ("true") when the checkbox is now checked

export const POST: APIRoute = withUser(async ({ request }) => {
  const body = await readBody(request);
  if (!body) return jsonError('Invalid request.', 400);

  const filter = String(body.filter ?? '');
  const checked = body.checked === 'true';

  try {
    const current = currentPageUrl(request);

    const rawFilters = current.searchParams.get('people_filters');
    const next = togglePeopleFilter(rawFilters, filter, checked);
    current.searchParams.set('people_filters', serializePeopleFilters(next));
    const pushUrl = current.pathname + current.search;

    return new Response(null, {
      status: 200,
      headers: {
        'HX-Reswap': 'none',
        'HX-Push-Url': pushUrl,
      },
    });
  } catch (error) {
    console.error('Unable to update people filters:', error);
    return jsonError('Unable to update people filters.', 500);
  }
});
