import type { APIRoute } from 'astro';
import { z } from 'zod';
import { requireUser } from '../../lib/pb-server';
import { getForecast, StarluckHttpError } from '../../lib/forecast-service';
import { ForecastRequestSchema } from '../../lib/api-schemas';

function withCacheHeaders(res: Response, status: 'HIT' | 'MISS', key: string): Response {
  res.headers.set('X-Cache', status);
  res.headers.set('X-Cache-Key', key);
  return res;
}

export const POST: APIRoute = async ({ request }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;
  const { pb, user } = auth;

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const result = ForecastRequestSchema.safeParse(input);
  if (!result.success) {
    return Response.json({ 
      error: 'A natal chart and valid calendar range are required.',
      details: z.treeifyError(result.error)
    }, { status: 400 });
  }

  const { chart, start, days, step_hours, timezone } = result.data;

  try {
    const forecastResult = await getForecast(pb, user.id, chart, start, days, step_hours, timezone);
    return withCacheHeaders(Response.json({ transits: forecastResult.transits }), forecastResult.cache, forecastResult.key);
  } catch (error) {
    if (error instanceof StarluckHttpError) {
      console.error(`Starluck forecast request failed: HTTP ${error.status}`);
      return Response.json({ error: `Transit forecast failed (API HTTP ${error.status}).` }, { status: 502 });
    }
    console.error('Unable to fetch transit forecast:', error);
    return Response.json({ error: 'Unable to load transits. Check the API and server logs.' }, { status: 500 });
  }
};
