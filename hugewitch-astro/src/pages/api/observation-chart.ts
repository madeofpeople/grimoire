import type { APIRoute } from 'astro';
import { getCities } from '../../lib/cities';
import { postStarluck } from '../../lib/starluck';
import { requireUser } from '../../lib/pb-server';
import { instantToWall, parseInstantToUtc } from '../../lib/observation-time';
import { isValidTimezone } from '../../lib/timezone';

// The natal chart for the observation place and instant.
//
// The browser must not call Starluck directly: the Starluck base URL comes
// from a server-side environment variable, and in production Starluck is only
// reachable on the internal Docker network. This route resolves the place,
// converts the UTC instant to the city's wall time, and asks Starluck for
// the chart.

export const POST: APIRoute = async ({ request }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  if (
    typeof input !== 'object' || input === null ||
    !('instantUtc' in input) || typeof input.instantUtc !== 'string' ||
    !('placeId' in input) || typeof input.placeId !== 'string'
  ) {
    return Response.json({ error: 'An instant and a place are required.' }, { status: 400 });
  }

  // Use the shared parser rather than a shape check. The instant may carry
  // fractional seconds or an explicit offset: the resolver falls back to the
  // current time when the URL has no date, and that always has milliseconds.
  const instantUtc = parseInstantToUtc(input.instantUtc);
  if (!instantUtc) {
    return Response.json({ error: 'The instant must be an ISO UTC timestamp.' }, { status: 400 });
  }

  try {
    const city = (await getCities()).find((item) => item.id === input.placeId);
    if (!city) return Response.json({ error: 'Unknown observation place.' }, { status: 400 });
    if (!isValidTimezone(city.timezone)) {
      return Response.json({ error: 'Unknown observation place timezone.' }, { status: 400 });
    }

    // The chart is cast for the wall time at the observation place, so the
    // instant is first converted to that place's local time.
    const wall = instantToWall(instantUtc, city.timezone);
    const wallDate = `${String(wall.year).padStart(4, '0')}-${String(wall.month).padStart(2, '0')}-${String(wall.day).padStart(2, '0')}`;
    const wallTime = `${String(wall.hour).padStart(2, '0')}:${String(wall.minute).padStart(2, '0')}`;

    const natal = await postStarluck('natal', {
      datetime_local: `${wallDate} ${wallTime}`,
      timezone: city.timezone,
      location: { lat: city.latitude, lon: city.longitude },
    });
    if (!natal.ok) {
      console.error(`Starluck natal request failed: HTTP ${natal.status}`);
      return Response.json({ error: `Observation chart failed (API HTTP ${natal.status}).` }, { status: 502 });
    }

    const chart = await natal.json();

    return Response.json({ chart });
  } catch (error) {
    console.error('Unable to generate the observation chart:', error);
    return Response.json({ error: 'Unable to generate the observation chart. Check the API and server logs.' }, { status: 500 });
  }
};
