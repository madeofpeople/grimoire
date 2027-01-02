import type { APIRoute } from 'astro';
import { EmbedTokenSchema } from '../../lib/api-schemas';
import { EMBED_TTL_SECONDS, embedSecret, signEmbedToken } from '../../lib/embed-token';
import { jsonError, readJson, withUser } from '../../lib/http';

// POST /api/embed-token
//
// Mint a signed iframe URL for one chart. Minting requires a session: the token
// is what lets the embed render without one, so only a signed-in user may
// create it. The token carries record ids only — never birth data.
export const POST: APIRoute = withUser(async ({ request, url }) => {
  const secret = embedSecret();
  if (!secret) {
    return jsonError('Embedding is not configured: set EMBED_TOKEN_SECRET.', 503);
  }

  const body = await readJson(request, EmbedTokenSchema, 'Invalid embed parameters.');
  if (!body.ok) return body.response;

  const { person, chart_type, date, place, house_system } = body.data;

  const token = await signEmbedToken(
    {
      p: person,
      c: chart_type ?? 'biwheel',
      ...(date ? { d: date } : {}),
      ...(place ? { l: place } : {}),
      ...(house_system ? { h: house_system } : {}),
      e: Math.floor(Date.now() / 1000) + EMBED_TTL_SECONDS,
    },
    secret,
  );

  const embedUrl = new URL('/embed/chart', url.origin);
  embedUrl.searchParams.set('t', token);

  return Response.json({ url: embedUrl.toString() });
});
