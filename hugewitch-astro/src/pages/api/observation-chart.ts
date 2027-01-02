import type { APIRoute } from 'astro';
import { getCities } from '../../lib/cities';
import { instantToWall } from '../../lib/observation-time';
import { isValidTimezone } from '../../lib/timezone';
import { getObservationChart } from '../../lib/observation-chart-service';
import { NatalChartError } from '../../lib/natal-chart-service';
import { ObservationChartSchema } from '../../lib/api-schemas';
import { parseHouseSystem } from '../../lib/house-system';
import { jsonError, readJson, withCacheHeaders, withUser } from '../../lib/http';

// The natal chart for the observation place and instant.
//
// The browser must not call the sidecar directly: the Kerykeion base URL comes
// from a server-side environment variable, and in production the sidecar is
// only reachable on the internal Docker network. This route resolves the place,
// converts the UTC instant to the city's wall time, and asks Kerykeion for
// the chart.

export const POST: APIRoute = withUser(async ({ request, pb, user }) => {
  const body = await readJson(request, ObservationChartSchema, 'Invalid request parameters.');
  if (!body.ok) return body.response;

  const { instantUtc, placeId, house_system } = body.data;

  try {
    const city = (await getCities()).find((item) => item.id === placeId);
    if (!city) return jsonError('Unknown observation place.', 400);
    if (!isValidTimezone(city.timezone)) {
      return jsonError('Unknown observation place timezone.', 400);
    }

    // The chart is cast for the wall time at the observation place, so the
    // instant is first converted to that place's local time.
    const wall = instantToWall(instantUtc, city.timezone);
    const wallDate = `${String(wall.year).padStart(4, '0')}-${String(wall.month).padStart(2, '0')}-${String(wall.day).padStart(2, '0')}`;
    const wallTime = `${String(wall.hour).padStart(2, '0')}:${String(wall.minute).padStart(2, '0')}`;

    const { chart, cache, key } = await getObservationChart(
      pb,
      user.id,
      wallDate,
      wallTime,
      city.timezone,
      city.latitude,
      city.longitude,
      parseHouseSystem(house_system),
    );

    return withCacheHeaders(Response.json({ chart }), cache, key);
  } catch (error) {
    if (error instanceof NatalChartError) {
      return jsonError(error.message, 502);
    }
    console.error('Unable to generate the observation chart:', error);
    return jsonError('Unable to generate the observation chart. Check the API and server logs.', 500);
  }
});
