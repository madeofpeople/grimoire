import type { APIRoute } from 'astro';
import { getMundaneForecast, KerykeionHttpError } from '../../lib/forecast-service';
import { jsonError, withCacheHeaders, withUser } from '../../lib/http';

export const GET: APIRoute = withUser(async ({ url, pb, user }) => {
  const start = url.searchParams.get('start') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) {
    return jsonError('A valid start date (YYYY-MM-DD) is required.', 400);
  }

  const days = Number(url.searchParams.get('days') ?? '');
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    return jsonError('days must be an integer between 1 and 365.', 400);
  }

  const stepHours = Number(url.searchParams.get('step_hours') ?? '1');
  if (!Number.isInteger(stepHours) || stepHours < 1) {
    return jsonError('step_hours must be a positive integer.', 400);
  }

  try {
    const forecastResult = await getMundaneForecast(pb, user.id, start, days, stepHours, 'UTC');
    return withCacheHeaders(Response.json({ transits: forecastResult.transits }), forecastResult.cache, forecastResult.key);
  } catch (error) {
    if (error instanceof KerykeionHttpError) {
      console.error(`Kerykeion mundane forecast request failed: HTTP ${error.status}`);
      return jsonError(`Mundane forecast failed (API HTTP ${error.status}).`, 502);
    }
    console.error('Unable to fetch mundane forecast:', error);
    return jsonError('Unable to load mundane transits. Check the API and server logs.', 500);
  }
});
