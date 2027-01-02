import type { APIRoute } from 'astro';
import { getForecast, KerykeionHttpError } from '../../lib/forecast-service';
import { ForecastRequestSchema } from '../../lib/api-schemas';
import { jsonError, readJson, withCacheHeaders, withUser } from '../../lib/http';
import type { KerykeionChart } from '../../types/chart';

export const POST: APIRoute = withUser(async ({ request, pb, user }) => {
  const body = await readJson(request, ForecastRequestSchema, 'A natal chart and valid calendar range are required.');
  if (!body.ok) return body.response;

  const { chart, start, days, step_hours, timezone } = body.data;

  try {
    const forecastResult = await getForecast(pb, user.id, chart as unknown as KerykeionChart, start, days, step_hours, timezone);
    return withCacheHeaders(Response.json({ transits: forecastResult.transits }), forecastResult.cache, forecastResult.key);
  } catch (error) {
    if (error instanceof KerykeionHttpError) {
      console.error(`Kerykeion forecast request failed: HTTP ${error.status}`);
      return jsonError(`Transit forecast failed (API HTTP ${error.status}).`, 502);
    }
    console.error('Unable to fetch transit forecast:', error);
    return jsonError('Unable to load transits. Check the API and server logs.', 500);
  }
});
