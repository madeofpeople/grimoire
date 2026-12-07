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
    !('natal_chart' in input) || typeof input.natal_chart !== 'object' || input.natal_chart === null ||
    !('location' in input.natal_chart) || typeof input.natal_chart.location !== 'object' || input.natal_chart.location === null ||
    !('lat' in input.natal_chart.location) || typeof input.natal_chart.location.lat !== 'number' ||
    !('lon' in input.natal_chart.location) || typeof input.natal_chart.location.lon !== 'number' ||
    !('elevation_m' in input.natal_chart.location) || typeof input.natal_chart.location.elevation_m !== 'number' ||
    !('datetime_local' in input.natal_chart) || typeof input.natal_chart.datetime_local !== 'string' ||
    !('timezone' in input.natal_chart) || typeof input.natal_chart.timezone !== 'string' ||
    !('start_date' in input) || typeof input.start_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.start_date) ||
    !('days' in input) || typeof input.days !== 'number' || !Number.isInteger(input.days) ||
    input.days < 1 || input.days > 365
  ) {
    return Response.json({ error: 'A natal chart, location (lat/lon/elevation_m), datetime_local, timezone, start_date, and days are required.' }, { status: 400 });
  }

  try {
    const response = await postStarluck('forecast', input);
    if (!response.ok) {
      console.error(`Starluck forecast request failed: HTTP ${response.status}`);
      return Response.json({ error: `Transit forecast failed (API HTTP ${response.status}).` }, { status: 502 });
    }
    
    const starluckResponse = await response.json();
    
    // Starluck returns {"transits": [...]} at top level
    if (!starluckResponse.transits) {
      return Response.json({ error: 'Invalid response from Starluck API.' }, { status: 502 });
    }

    return Response.json({ transits: starluckResponse.transits });
  } catch (error) {
    console.error('Unable to fetch transit forecast:', error);
    return Response.json({ error: 'Unable to load transits. Check the API and server logs.' }, { status: 500 });
  }
};
