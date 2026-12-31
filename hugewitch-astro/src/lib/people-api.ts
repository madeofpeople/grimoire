// Shared helpers for the /api/people routes.

import type { serverPb } from './pb-server';
import {
  renderPeopleListFragment,
  renderPeopleTableRows,
  type PeopleFragmentPerson,
} from './people-fragment';

export async function loadPeople(
  pb: ReturnType<typeof serverPb>,
  userId: string,
): Promise<PeopleFragmentPerson[]> {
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

export function parseSelection(values: string[]): string[] {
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

export function currentPageUrl(request: Request): URL {
  const header = request.headers.get('HX-Current-URL');
  try {
    return new URL(header ?? '/', 'http://localhost');
  } catch {
    return new URL('/', 'http://localhost');
  }
}

export function withPeopleParam(current: URL, ids: string[]): string {
  const url = new URL(current.toString());
  url.searchParams.set('people', ids.join(','));
  return url.pathname + url.search;
}

export function withPersonParam(current: URL, id: string | null): string {
  const url = new URL(current.toString());
  if (id) {
    url.searchParams.set('person', id);
  } else {
    url.searchParams.delete('person');
  }
  return url.pathname + url.search;
}

export function fragmentResponse(
  request: Request,
  url: URL,
  people: PeopleFragmentPerson[],
): Response {
  if (url.searchParams.get('view') === 'table') {
    return new Response(renderPeopleTableRows(people), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  const mode = url.searchParams.get('mode') === 'radio' ? 'radio' : 'checkbox';
  const current = currentPageUrl(request);
  const selectedIds = parseSelection([current.searchParams.get('people') ?? '']);
  const selectedPersonId = current.searchParams.get('person') || null;

  return new Response(renderPeopleListFragment(people, { mode, selectedIds, selectedPersonId }), {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
