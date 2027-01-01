import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getCities } from '../../lib/cities';
import { requireUser } from '../../lib/pb-server';
import { ChartError, loadPersonChart } from '../../lib/person-chart';
import { computeNatalChart, NatalChartError } from '../../lib/natal-chart-service';
import { ChartRequestSchema } from '../../lib/api-schemas';

// GET /api/chart?person=pb_id
//
// Resolve the person from PocketBase and return { person, chart }. The natal
// chart is cached on the person record (chart + chart_birth_hash).
export const GET: APIRoute = async ({ request, url }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;
  const { pb } = auth;

  const personId = url.searchParams.get('person');
  if (!personId) {
    return Response.json({ error: 'A person id is required.' }, { status: 400 });
  }

  try {
    const { person, chart } = await loadPersonChart(pb, personId);
    return Response.json({ person, chart });
  } catch (error) {
    if (error instanceof ChartError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error('Unable to load chart for person:', error);
    return Response.json({ error: 'Unable to load the chart.' }, { status: 500 });
  }
};

// POST /api/chart - natal chart for raw birth data (used by the People
// calendar's per-person forecast requests).
export const POST: APIRoute = async ({ request }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const result = ChartRequestSchema.safeParse(input);
  if (!result.success) {
    return Response.json({ 
      error: 'Choose a birth date, time, and city.',
      details: z.treeifyError(result.error)
    }, { status: 400 });
  }

  const { birth_date, birth_time, birth_city_id } = result.data;

  try {
    const city = (await getCities()).find((item) => item.id === birth_city_id);
    if (!city) return Response.json({ error: 'Please choose a city from the search results.' }, { status: 400 });

    const chart = await computeNatalChart(
      birth_date,
      birth_time,
      city.timezone,
      city.latitude,
      city.longitude
    );

    return Response.json({ chart });
  } catch (error) {
    if (error instanceof NatalChartError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error('Unable to generate chart:', error);
    return Response.json({ error: 'Unable to generate the chart. Check the API and server logs.' }, { status: 500 });
  }
};
