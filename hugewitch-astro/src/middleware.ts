// Early gate for pages and API routes. This is not the enforcement point:
// every API route calls requireUser() itself, because this middleware is
// bypassed in dev and gives routes no user identity. Here it only saves a
// render for unauthenticated page requests and redirects them to /login.

import { defineMiddleware } from 'astro:middleware';
import PocketBase from 'pocketbase';

const PB_URL = process.env.PB_INTERNAL_URL || import.meta.env.PUBLIC_PB_URL || 'http://127.0.0.1:8093';
const VERIFY_TTL_MS = 5 * 60_000;

const PUBLIC_PATHS = [
  /^\/login$/,
  /^\/favicon/,
  /^\/_/,              // Astro internals (_astro, _actions, dev toolbar)
  /^\/@/,              // Vite dev internals
  /^\/src\//,          // Vite dev module serving
  /^\/node_modules\//, // Vite dev deps
  /^\/api\/cities/,    // public GeoNames city search (read-only)
  /^\/embed\//,        // iframe embeds: the route returns its own 401, since a
                       // login redirect is useless inside a frame
];

const verified = new Map<string, number>();

export const onRequest = defineMiddleware(async (context, next) => {
  if (import.meta.env.DEV) return next();
  const { pathname } = context.url;
  if (PUBLIC_PATHS.some((pattern) => pattern.test(pathname))) return next();

  const pb = new PocketBase(PB_URL);
  pb.authStore.loadFromCookie(context.request.headers.get('cookie') ?? '', 'pb_auth');

  if (pb.authStore.isValid) {
    const token = pb.authStore.token;
    const cachedUntil = verified.get(token);
    if (cachedUntil && cachedUntil > Date.now()) return next();
    let refreshed = false;
    try {
      await pb.collection('users').authRefresh();
      refreshed = true;
    } catch (error) {
      console.error('PocketBase token verification failed:', error);
    }
    if (refreshed) {
      if (verified.size > 500) verified.clear();
      verified.set(token, Date.now() + VERIFY_TTL_MS);
      return next();
    }
  }

  if (pathname.startsWith('/api/') || pathname.startsWith('/fragments/')) {
    return Response.json({ error: 'Authentication required.' }, { status: 401 });
  }
  return context.redirect('/login');
});
