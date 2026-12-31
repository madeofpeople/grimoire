import type { APIRoute } from 'astro';
import { getCities } from '../../lib/cities';
import { postStarluck } from '../../lib/starluck';
import { serverPb } from '../../lib/pb-server';

// GET /api/chart?person=pb_id
//
// Resolve the person from PocketBase and return { person, chart }. The natal
// chart is cached on the person record (chart + chart_birth_hash). Starluck is
// a calculator, not the database: on a cache miss the server calls Starluck
// natal and stores the result on the person record.
export const GET: APIRoute = async ({ request, url }) => {
  const pb = serverPb(request.headers.get('cookie'));
  if (!pb.authStore.isValid || !pb.authStore.record) {
    return Response.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const personId = url.searchParams.get('person');
  if (!personId) {
    return Response.json({ error: 'A person id is required.' }, { status: 400 });
  }

  try {
    const record = await pb.collection('people').getOne(personId);
    const person = toPerson(record);
    const birthHash = `${person.birth_date}|${person.birth_time}|${person.birth_city_id}`;

    if (record.chart && record.chart_birth_hash === birthHash) {
      return Response.json({ person, chart: record.chart });
    }

    const city = (await getCities()).find((item) => item.id === person.birth_city_id);
    if (!city) {
      return Response.json({ error: 'Please choose a city from the search results.' }, { status: 400 });
    }

    const natal = await postStarluck('natal', {
      datetime_local: `${person.birth_date} ${person.birth_time}`,
      timezone: city.timezone,
      location: { lat: city.latitude, lon: city.longitude },
    });
    if (!natal.ok) {
      console.error(`Starluck natal request failed: HTTP ${natal.status}`);
      return Response.json({ error: `Birth chart calculation failed (API HTTP ${natal.status}).` }, { status: 502 });
    }

    const chart = await natal.json();

    // Cache the chart on the person record. A cache write failure must not
    // prevent returning the chart.
    try {
      await pb.collection('people').update(personId, { chart, chart_birth_hash: birthHash });
    } catch (error) {
      console.error('Unable to cache natal chart on person record:', error);
    }

    return Response.json({ person, chart });
  } catch (error) {
    console.error('Unable to load chart for person:', error);
    return Response.json({ error: 'Unable to load the chart.' }, { status: 500 });
  }
};

function toPerson(record: Record<string, unknown>) {
  return {
    id: record.id as string,
    name: record.Name as string,
    birth_date: record.birth_date as string,
    birth_time: record.birth_time as string,
    birth_city: record.birth_city as string,
    birth_city_id: record.birth_city_id as string,
    birth_city_tz: (record.birth_city_tz as string) ?? undefined,
    birth_lat: (record.birth_lat as number) ?? undefined,
    birth_lon: (record.birth_lon as number) ?? undefined,
    color: (record.color as string) || undefined,
  };
}

// POST /api/chart - natal chart for raw birth data (used by the People
// calendar's per-person forecast requests).
export const POST: APIRoute = async ({ request }) => {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  if (
    typeof input !== 'object' || input === null ||
    !('birth_date' in input) || typeof input.birth_date !== 'string' ||
    !('birth_time' in input) || typeof input.birth_time !== 'string' ||
    !('birth_city_id' in input) || typeof input.birth_city_id !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.birth_date) ||
    !/^\d{2}:\d{2}$/.test(input.birth_time)
  ) {
    return Response.json({ error: 'Choose a birth date, time, and city.' }, { status: 400 });
  }

  try {
    const city = (await getCities()).find((item) => item.id === input.birth_city_id);
    if (!city) return Response.json({ error: 'Please choose a city from the search results.' }, { status: 400 });

    const natal = await postStarluck('natal', {
      datetime_local: `${input.birth_date} ${input.birth_time}`,
      timezone: city.timezone,
      location: { lat: city.latitude, lon: city.longitude },
    });
    if (!natal.ok) {
      console.error(`Starluck natal request failed: HTTP ${natal.status}`);
      return Response.json({ error: `Birth chart calculation failed (API HTTP ${natal.status}).` }, { status: 502 });
    }

    const chart = await natal.json();

    return Response.json({ chart });
  } catch (error) {
    console.error('Unable to generate chart:', error);
    return Response.json({ error: 'Unable to generate the chart. Check the API and server logs.' }, { status: 500 });
  }
};
