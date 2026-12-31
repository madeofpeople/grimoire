import type { APIRoute } from 'astro';
import { serverPb } from '../../../lib/pb-server';
import { renderPeopleListFragment, type PeopleFragmentPerson } from '../../../lib/people-fragment';
import {
  parsePeopleFilters,
  serializePeopleFilters,
  defaultPeopleFilters,
  type PeopleFilterState,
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

function toggleFilter(state: PeopleFilterState, token: string, checked: boolean): PeopleFilterState {
  const next: PeopleFilterState = {
    natal: { ...state.natal },
    aspect: { ...state.aspect },
    motion: { ...state.motion },
    mundaneTransits: state.mundaneTransits,
  };
  if (token === 'mundaneTransits') {
    next.mundaneTransits = checked;
    return next;
  }
  const [group, ...rest] = token.split(':');
  const name = rest.join(':');
  if ((group === 'natal' || group === 'aspect' || group === 'motion') && name in next[group]) {
    next[group][name] = checked;
  }
  return next;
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

export const POST: APIRoute = async ({ request }) => {
  const pb = serverPb(request.headers.get('cookie'));
  if (!pb.authStore.isValid || !pb.authStore.record) {
    return Response.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const form = await request.formData();
    const filter = String(form.get('filter') ?? '');
    const checked = form.get('checked') === 'true';

    let current: URL;
    try {
      current = new URL(request.headers.get('HX-Current-URL') ?? '/', 'http://localhost');
    } catch {
      current = new URL('/', 'http://localhost');
    }

    const rawFilters = current.searchParams.get('people_filters');
    const state = rawFilters !== null ? parsePeopleFilters(rawFilters) : defaultPeopleFilters();
    const next = toggleFilter(state, filter, checked);
    current.searchParams.set('people_filters', serializePeopleFilters(next));
    const pushUrl = current.pathname + current.search;

    const people = await loadPeople(pb, pb.authStore.record.id);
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
