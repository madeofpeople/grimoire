import type { APIRoute } from 'astro';
import { getCities } from '../../lib/cities';
import { ChartError, loadPersonChart } from '../../lib/person-chart';
import { computeNatalChart, NatalChartError } from '../../lib/natal-chart-service';
import { ChartRequestSchema } from '../../lib/api-schemas';
import { parseHouseSystem } from '../../lib/house-system';
import { jsonError, readJson, withUser } from '../../lib/http';

// GET /api/chart?person=pb_id
//
// Resolve the person from PocketBase and return { person, chart }. The natal
// chart is cached on the person record (chart + chart_birth_hash).
export const GET: APIRoute = withUser(async ({ pb, url }) => {
  const personId = url.searchParams.get('person');
  if (!personId) {
    return jsonError('A person id is required.', 400);
  }

  try {
    const houseSystem = parseHouseSystem(url.searchParams.get('house_system'));
    const { person, chart } = await loadPersonChart(pb, personId, houseSystem);
    return Response.json({ person, chart });
  } catch (error) {
    if (error instanceof ChartError) {
      return jsonError(error.message, error.status);
    }
    console.error('Unable to load chart for person:', error);
    return jsonError('Unable to load the chart.', 500);
  }
});

// POST /api/chart - natal chart for raw birth data (used by the People
// calendar's per-person forecast requests).
export const POST: APIRoute = withUser(async ({ request }) => {
  const body = await readJson(request, ChartRequestSchema, 'Choose a birth date, time, and city.');
  if (!body.ok) return body.response;

  const { birth_date, birth_time, birth_city_id, house_system } = body.data;

  try {
    const city = (await getCities()).find((item) => item.id === birth_city_id);
    if (!city) return jsonError('Please choose a city from the search results.', 400);

    const chart = await computeNatalChart(
      birth_date,
      birth_time,
      city.timezone,
      city.latitude,
      city.longitude,
      parseHouseSystem(house_system),
    );

    return Response.json({ chart });
  } catch (error) {
    if (error instanceof NatalChartError) {
      return jsonError(error.message, error.status);
    }
    console.error('Unable to generate chart:', error);
    return jsonError('Unable to generate the chart. Check the API and server logs.', 500);
  }
});
