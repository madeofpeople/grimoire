import type { APIRoute } from 'astro';
import { getCities } from '../../lib/cities';
import { postStarluck } from '../../lib/starluck';

export const POST: APIRoute = async ({ request }) => {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  if (
    typeof input !== 'object' || input === null ||
    !('date' in input) || typeof input.date !== 'string' ||
    !('time' in input) || typeof input.time !== 'string' ||
    !('cityId' in input) || typeof input.cityId !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.date) ||
    !/^\d{2}:\d{2}$/.test(input.time)
  ) {
    return Response.json({ error: 'Choose a birth date, time, and city.' }, { status: 400 });
  }

  try {
    const city = (await getCities()).find((item) => item.id === input.cityId);
    if (!city) return Response.json({ error: 'Please choose a city from the search results.' }, { status: 400 });

    const natal = await postStarluck('natal', {
        datetime_local: `${input.date} ${input.time}`,
        timezone: city.timezone,
        location: { lat: city.latitude, lon: city.longitude },
    });
    if (!natal.ok) {
      console.error(`Starluck natal request failed: HTTP ${natal.status}`);
      return Response.json({ error: `Birth chart calculation failed (API HTTP ${natal.status}).` }, { status: 502 });
    }

    const chart = await natal.json();
    const svg = await postStarluck('svg', { chart_data: chart });
    if (!svg.ok) {
      console.error(`Starluck SVG request failed: HTTP ${svg.status}`);
      return Response.json({ error: `Chart rendering failed (API HTTP ${svg.status}).` }, { status: 502 });
    }
    const result = await svg.json();
    if (typeof result.svg_content !== 'string') throw new Error('Invalid SVG response from Starluck API');
    return Response.json({ svg: result.svg_content, chart });
  } catch (error) {
    console.error('Unable to generate chart:', error);
    return Response.json({ error: 'Unable to generate the chart. Check the API and server logs.' }, { status: 500 });
  }
};
