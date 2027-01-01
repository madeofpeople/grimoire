import type { APIRoute } from 'astro';
import { requireUser } from '../../../lib/pb-server';
import { renderPeopleCsvEditor, renderPeopleListFragment, renderPeopleTableRows } from '../../../lib/people-fragment';
import {
  loadPeople,
  parseSelection,
  currentPageUrl,
  peopleCsvText,
  withPeopleParam,
  withPersonParam,
} from '../../../lib/people-api';

// GET /api/people
//
// Query parameters:
//   format=json        - return the people records as JSON (calendar data)
//   mode=checkbox|radio - render the list fragment (default: checkbox)
//   view=table         - render bulk-editor table rows
//   view=csv           - render the settings CSV import/export field
//   people=id1,id2     - selection set (also accepted as repeated `people=`)
//   person=id          - Chart-tab selection (radio mode)
//   select=all|none    - select all / none (checkbox mode)
//   from=form          - the request came from a selection change; the server
//                        sets HX-Push-Url so the browser URL tracks the selection
//
// When no selection parameter is present, the selection is read from the
// HX-Current-URL header (the page URL HTMX sends with every request).

export const GET: APIRoute = async ({ request, url }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;
  const { pb, user } = auth;

  try {
    const people = await loadPeople(pb, user.id);

    if (url.searchParams.get('format') === 'json') {
      return Response.json({ people });
    }

    const current = currentPageUrl(request);

    if (url.searchParams.get('view') === 'table') {
      return new Response(renderPeopleTableRows(people), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    if (url.searchParams.get('view') === 'csv') {
      return new Response(renderPeopleCsvEditor(await peopleCsvText(people)), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    const mode = url.searchParams.get('mode') === 'radio' ? 'radio' : 'checkbox';
    let selectedIds: string[] = [];
    let selectedPersonId: string | null = null;
    let pushUrl: string | null = null;

    if (mode === 'checkbox') {
      const select = url.searchParams.get('select');
      if (select === 'all') {
        selectedIds = people.map((person) => person.id);
        pushUrl = withPeopleParam(current, selectedIds);
      } else if (select === 'none') {
        selectedIds = [];
        pushUrl = withPeopleParam(current, selectedIds);
      } else if (url.searchParams.get('from') === 'form') {
        selectedIds = parseSelection(url.searchParams.getAll('people'));
        pushUrl = withPeopleParam(current, selectedIds);
      } else {
        selectedIds = parseSelection([current.searchParams.get('people') ?? '']);
      }
    } else {
      if (url.searchParams.get('from') === 'form') {
        selectedPersonId = url.searchParams.get('person') || null;
        pushUrl = withPersonParam(current, selectedPersonId);
      } else {
        selectedPersonId = current.searchParams.get('person') || null;
      }
    }

    const html = renderPeopleListFragment(people, {
      mode,
      selectedIds,
      selectedPersonId,
      idPrefix: url.searchParams.get('id') ?? undefined,
    });
    const headers: Record<string, string> = { 'Content-Type': 'text/html; charset=utf-8' };
    if (pushUrl) headers['HX-Push-Url'] = pushUrl;
    return new Response(html, { headers });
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
