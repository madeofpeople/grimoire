// Signed capability tokens for iframe embeds.
//
// A token authorizes exactly one chart — the person, chart type, observation
// instant, place and house system it was minted for — until it expires. It is
// signed with EMBED_TOKEN_SECRET, so /embed/chart can trust it without a
// PocketBase session and without exposing the person id in a guessable form.
//
// The payload is base64url, not encrypted: it carries record ids only, never
// birth data.

export interface EmbedPayload {
  /** Person record id. */
  p: string;
  /** Chart sub-view: natal | transit | biwheel. */
  c: string;
  /** Observation instant, ISO 8601 UTC. */
  d?: string;
  /** Observation place id (GeoNames). */
  l?: string;
  /** House system token. */
  h?: string;
  /** Expiry, unix seconds. */
  e: number;
}

/** How long a minted embed link stays valid. */
export const EMBED_TTL_SECONDS = 30 * 24 * 60 * 60;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '='));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/**
 * The signing secret, or null when embedding is not configured. A short secret
 * is rejected rather than silently weakening every token.
 */
export function embedSecret(): string | null {
  const secret = process.env.EMBED_TOKEN_SECRET ?? import.meta.env.EMBED_TOKEN_SECRET;
  return typeof secret === 'string' && secret.length >= 16 ? secret : null;
}

export async function signEmbedToken(payload: EmbedPayload, secret: string): Promise<string> {
  const body = base64url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(body));
  return `${body}.${base64url(new Uint8Array(signature))}`;
}

/** The payload when the signature is valid and unexpired, otherwise null. */
export async function verifyEmbedToken(token: string, secret: string): Promise<EmbedPayload | null> {
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;

  try {
    const valid = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret),
      fromBase64url(signature),
      encoder.encode(body),
    );
    if (!valid) return null;

    const payload = JSON.parse(decoder.decode(fromBase64url(body))) as EmbedPayload;
    if (!payload?.p || typeof payload.e !== 'number') return null;
    if (payload.e * 1000 <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}
