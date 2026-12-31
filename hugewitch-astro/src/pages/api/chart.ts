import type { APIRoute } from 'astro';
import { getCities } from '../../lib/cities';
import { postStarluck } from '../../lib/starluck';

export const GET: APIRoute = async () => {
  // GET /api/chart?person=pb_id
  // Birth data is resolved from the people list context or PocketBase
  // This endpoint expects the person to be identified via URL param
  // The actual chart data generation uses POST with birth data

  return Response.json({ error: 'Use POST method with birth data', person: null }, { status: 405 });
};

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