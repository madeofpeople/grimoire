import type { APIRoute } from 'astro';
import { postStarluck } from '../../lib/starluck';
import { PositionsRequestSchema } from '../../lib/api-schemas';
import { jsonError, readJson, withUser } from '../../lib/http';

/**
 * Body motion series (longitude + speed per body) over a window.
 * Consumed by the transit trail overlay; no cache — Starluck computes it cheaply.
 */
export const POST: APIRoute = withUser(async ({ request }) => {
  const body = await readJson(request, PositionsRequestSchema, 'A valid start date and window are required.');
  if (!body.ok) return body.response;

  const { start, timezone, days, step_hours, bodies } = body.data;

  try {
    const upstream = await postStarluck('positions', {
      start_date: `${start}T00:00:00`,
      timezone,
      days,
      step_hours,
      ...(bodies ? { bodies } : {}),
    });
    if (!upstream.ok) {
      console.error(`Starluck positions request failed: HTTP ${upstream.status}`);
      return jsonError(`Position series failed (API HTTP ${upstream.status}).`, 502);
    }
    return Response.json(await upstream.json());
  } catch (error) {
    console.error('Unable to fetch positions:', error);
    return jsonError('Unable to load the position series. Check the API and server logs.', 500);
  }
});
