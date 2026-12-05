import type { APIRoute } from 'astro';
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
    !('chart' in input) || typeof input.chart !== 'object' || input.chart === null ||
    !('location' in input.chart) || typeof input.chart.location !== 'object' || input.chart.location === null ||
    !('tz' in input.chart.location) || typeof input.chart.location.tz !== 'string' ||
    !('start' in input) || typeof input.start !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.start) ||
    !('days' in input) || typeof input.days !== 'number' || !Number.isInteger(input.days) ||
    input.days < 1 || input.days > 365
  ) {
    return Response.json({ error: 'A natal chart and valid calendar range are required.' }, { status: 400 });
  }

  try {
    const response = await postStarluck('forecast', {
      natal_chart: input.chart,
      timezone: input.chart.location.tz,
      start_date: input.start,
      days: input.days,
      step_hours: 24,
    });
    if (!response.ok) {
      console.error(`Starluck forecast request failed: HTTP ${response.status}`);
      return Response.json({ error: `Transit forecast failed (API HTTP ${response.status}).` }, { status: 502 });
    }
    return Response.json(await response.json());
  } catch (error) {
    console.error('Unable to fetch transit forecast:', error);
    return Response.json({ error: 'Unable to load transits. Check the API and server logs.' }, { status: 500 });
  }
};
