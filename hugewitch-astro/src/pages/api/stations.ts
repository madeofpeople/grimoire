import type { APIRoute } from 'astro';
import { postStarluck } from '../../lib/starluck';
import { StationsRequestSchema } from '../../lib/api-schemas';
import { jsonError, readJson, withUser } from '../../lib/http';

/**
 * Retrograde/direct stations over a window. Consumed by the transit trail
 * markers on the chart. No cache — Starluck's station search is cheap.
 */
export const POST: APIRoute = withUser(async ({ request }) => {
  const body = await readJson(request, StationsRequestSchema, 'A valid start date and window are required.');
  if (!body.ok) return body.response;

  const { start, timezone, days, step_hours, bodies } = body.data;

  try {
    const upstream = await postStarluck('stations', {
      start_date: `${start}T00:00:00`,
      timezone,
      days,
      step_hours,
      ...(bodies ? { bodies } : {}),
    });
    if (!upstream.ok) {
      console.error(`Starluck stations request failed: HTTP ${upstream.status}`);
      return jsonError(`Station search failed (API HTTP ${upstream.status}).`, 502);
    }
    return Response.json(await upstream.json());
  } catch (error) {
    console.error('Unable to fetch stations:', error);
    return jsonError('Unable to load stations. Check the API and server logs.', 500);
  }
});
