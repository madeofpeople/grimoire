// Requires a valid PocketBase auth cookie for everything except the login
// page and build/dev internals. Tokens are re-verified against PocketBase
// and the result cached briefly, so most requests cost nothing extra.

import { defineMiddleware } from 'astro:middleware';
import PocketBase from 'pocketbase';

const PB_URL = process.env.PB_INTERNAL_URL || import.meta.env.PUBLIC_PB_URL || 'http://127.0.0.1:8091';
const VERIFY_TTL_MS = 5 * 60_000;

const PUBLIC_PATHS = [
  /^\/login$/,
  /^\/favicon/,
  /^\/_/,              // Astro internals (_astro, _actions, dev toolbar)
  /^\/@/,              // Vite dev internals
  /^\/src\//,          // Vite dev module serving
  /^\/node_modules\//, // Vite dev deps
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
    try {
      await pb.collection('users').authRefresh();
      if (verified.size > 500) verified.clear();
      verified.set(token, Date.now() + VERIFY_TTL_MS);
      return next();
    } catch (error) {
      console.error('PocketBase token verification failed:', error);
    }
  }

  if (pathname.startsWith('/api/') || pathname.startsWith('/fragments/')) {
    return Response.json({ error: 'Authentication required.' }, { status: 401 });
  }
  return context.redirect('/login');
});
