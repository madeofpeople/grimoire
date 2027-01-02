import type { APIRoute } from 'astro';
import { postKerykeion } from '../../lib/kerykeion';
import { MoonPhasesRequestSchema } from '../../lib/api-schemas';
import { jsonError, withUser } from '../../lib/http';

/**
 * Daily moon phase names for the calendar day-cell markers.
 */
export const GET: APIRoute = withUser(async ({ url }) => {
  const parsed = MoonPhasesRequestSchema.safeParse({
    start: url.searchParams.get('start') ?? '',
    days: Number(url.searchParams.get('days') ?? ''),
    timezone: url.searchParams.get('timezone') ?? 'UTC',
  });
  if (!parsed.success) {
    return jsonError('A valid start date and window are required.', 400);
  }

  try {
    const upstream = await postKerykeion('moon-phases', parsed.data);
    if (!upstream.ok) {
      console.error(`Kerykeion moon-phases request failed: HTTP ${upstream.status}`);
      return jsonError(`Moon phases failed (API HTTP ${upstream.status}).`, 502);
    }
    return Response.json(await upstream.json());
  } catch (error) {
    console.error('Unable to fetch moon phases:', error);
    return jsonError('Unable to load moon phases. Check the API and server logs.', 500);
  }
});
