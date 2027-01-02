// Server-side PocketBase client built from the request's auth cookie.
//
// The browser SDK (lib/pb.ts) mirrors the auth token into the pb_auth cookie
// so SSR routes can authenticate. This helper loads that cookie into a fresh
// client for a single request; it never shares state across requests.

import PocketBase, { type RecordModel } from 'pocketbase';

// In Docker the app reaches PocketBase over the internal network
// (PB_INTERNAL_URL). Local dev runs on the host, where that hostname does not
// resolve, so fall back to the public URL (PUBLIC_PB_URL from .env).
const PB_URL = process.env.PB_INTERNAL_URL || import.meta.env.PUBLIC_PB_URL || 'http://127.0.0.1:8093';

export function serverPb(cookieHeader: string | null): PocketBase {
  const pb = new PocketBase(PB_URL);
  pb.authStore.loadFromCookie(cookieHeader ?? '', 'pb_auth');
  return pb;
}

export type AuthResult =
  | { ok: true; pb: PocketBase; user: RecordModel }
  | { ok: false; response: Response };

let adminClient: PocketBase | null = null;

/**
 * A superuser PocketBase client, for the one path that has no session: iframe
 * embeds, which are authorized by a signed token instead of a cookie.
 *
 * Authenticated once and reused. Callers must scope what they read themselves —
 * this client bypasses every collection rule.
 */
export async function adminPb(): Promise<PocketBase> {
  // import.meta.env is the fallback because Astro's dev server loads .env into
  // it rather than into process.env.
  const email = process.env.PB_ADMIN_EMAIL ?? import.meta.env.PB_ADMIN_EMAIL;
  const password = process.env.PB_ADMIN_PASSWORD ?? import.meta.env.PB_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error('PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD must be set to serve embeds.');
  }

  if (adminClient?.authStore.isValid) return adminClient;

  const pb = new PocketBase(PB_URL);
  await pb.collection('_superusers').authWithPassword(email, password);
  adminClient = pb;
  return pb;
}

// Every API route calls this instead of repeating the auth check. Routes own
// their own auth: middleware is an early gate and a page redirect, not the
// enforcement point, and it is bypassed in dev.
//
// Returning the client and the user record (rather than a boolean) keeps one
// seam where a second auth path (a server token for machine callers) would go.
export function requireUser(request: Request): AuthResult {
  const pb = serverPb(request.headers.get('cookie'));
  const user = pb.authStore.record;
  if (!pb.authStore.isValid || !user) {
    return {
      ok: false,
      response: Response.json({ error: 'Authentication required.' }, { status: 401 }),
    };
  }
  return { ok: true, pb, user };
}
