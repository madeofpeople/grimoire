// Server-side PocketBase client built from the request's auth cookie.
//
// The browser SDK (lib/pb.ts) mirrors the auth token into the pb_auth cookie
// so SSR routes can authenticate. This helper loads that cookie into a fresh
// client for a single request; it never shares state across requests.

import PocketBase from 'pocketbase';

const PB_URL = process.env.PB_INTERNAL_URL || 'http://astrologue_pb:8080';

export function serverPb(cookieHeader: string | null): PocketBase {
  const pb = new PocketBase(PB_URL);
  pb.authStore.loadFromCookie(cookieHeader ?? '', 'pb_auth');
  return pb;
}
