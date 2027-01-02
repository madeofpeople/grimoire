import type { APIRoute } from 'astro';
import { getForecast, StarluckHttpError } from '../../lib/forecast-service';
import { ForecastRequestSchema } from '../../lib/api-schemas';
import { jsonError, readJson, withCacheHeaders, withUser } from '../../lib/http';

export const POST: APIRoute = withUser(async ({ request, pb, user }) => {
  const body = await readJson(request, ForecastRequestSchema, 'A natal chart and valid calendar range are required.');
  if (!body.ok) return body.response;

  const { chart, start, days, step_hours, timezone } = body.data;

  try {
    const forecastResult = await getForecast(pb, user.id, chart, start, days, step_hours, timezone);
    return withCacheHeaders(Response.json({ transits: forecastResult.transits }), forecastResult.cache, forecastResult.key);
  } catch (error) {
    if (error instanceof StarluckHttpError) {
      console.error(`Starluck forecast request failed: HTTP ${error.status}`);
      return jsonError(`Transit forecast failed (API HTTP ${error.status}).`, 502);
    }
    console.error('Unable to fetch transit forecast:', error);
    return jsonError('Unable to load transits. Check the API and server logs.', 500);
  }
});
