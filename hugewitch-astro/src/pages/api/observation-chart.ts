import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getCities } from '../../lib/cities';
import { requireUser } from '../../lib/pb-server';
import { instantToWall } from '../../lib/observation-time';
import { isValidTimezone } from '../../lib/timezone';
import { getObservationChart } from '../../lib/observation-chart-service';
import { NatalChartError } from '../../lib/natal-chart-service';
import { ObservationChartSchema } from '../../lib/api-schemas';

// The natal chart for the observation place and instant.
//
// The browser must not call Starluck directly: the Starluck base URL comes
// from a server-side environment variable, and in production Starluck is only
// reachable on the internal Docker network. This route resolves the place,
// converts the UTC instant to the city's wall time, and asks Starluck for
// the chart.

function withCacheHeaders(res: Response, status: 'HIT' | 'MISS', key: string): Response {
  res.headers.set('X-Cache', status);
  res.headers.set('X-Cache-Key', key);
  return res;
}

export const POST: APIRoute = async ({ request }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const result = ObservationChartSchema.safeParse(input);
  if (!result.success) {
    return Response.json({ 
      error: 'Invalid request parameters.',
      details: z.treeifyError(result.error)
    }, { status: 400 });
  }

  const { instantUtc, placeId } = result.data;

  try {
    const city = (await getCities()).find((item) => item.id === placeId);
    if (!city) return Response.json({ error: 'Unknown observation place.' }, { status: 400 });
    if (!isValidTimezone(city.timezone)) {
      return Response.json({ error: 'Unknown observation place timezone.' }, { status: 400 });
    }

    // The chart is cast for the wall time at the observation place, so the
    // instant is first converted to that place's local time.
    const wall = instantToWall(instantUtc, city.timezone);
    const wallDate = `${String(wall.year).padStart(4, '0')}-${String(wall.month).padStart(2, '0')}-${String(wall.day).padStart(2, '0')}`;
    const wallTime = `${String(wall.hour).padStart(2, '0')}:${String(wall.minute).padStart(2, '0')}`;

    const { chart, cache, key } = await getObservationChart(
      auth.pb,
      wallDate,
      wallTime,
      city.timezone,
      city.latitude,
      city.longitude
    );

    return withCacheHeaders(Response.json({ chart }), cache, key);
  } catch (error) {
    if (error instanceof NatalChartError) {
      return Response.json({ error: error.message }, { status: 502 });
    }
    console.error('Unable to generate the observation chart:', error);
    return Response.json({ error: 'Unable to generate the observation chart. Check the API and server logs.' }, { status: 500 });
  }
};
