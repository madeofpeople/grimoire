// Singleton PocketBase client plus per-user browser-storage helpers.
// The auth token also mirrors into a cookie so the Astro middleware can
// authenticate SSR requests (pages, /api/*, /fragments/*).

import PocketBase from 'pocketbase';

// The browser client must use the public URL (PUBLIC_PB_URL is exposed to the
// client bundle). PB_INTERNAL_URL is server-only and points at the Docker
// network hostname, which the browser cannot resolve.
export const pb = new PocketBase(import.meta.env.PUBLIC_PB_URL || 'http://127.0.0.1:8093');

const COOKIE_OPTIONS = {
  httpOnly: false,
  // Secure on HTTPS so the browser keeps sending it on the production domain.
  secure: typeof window !== 'undefined' && window.location.protocol === 'https:',
  sameSite: 'Lax' as const,
  path: '/',
};

/**
 * Restores the signed-in session from the auth cookie.
 *
 * The PocketBase token is a slim JWT: it carries the record id but not the
 * record itself, so loading the cookie alone leaves authStore.record empty.
 * authRefresh() verifies the token and fills in the record, which the app
 * needs to know who owns the data it writes.
 *
 * Safe to call more than once. Resolves even when there is no session.
 */
export async function restoreSession(): Promise<void> {
  if (typeof document === 'undefined') return;
  pb.authStore.loadFromCookie(document.cookie, 'pb_auth');
  if (!pb.authStore.isValid) return;
  try {
    await pb.collection('users').authRefresh();
  } catch (error) {
    // Only clear on an auth rejection. A network blip (PocketBase restarting,
    // offline) must not log the user out and leave every request 401ing.
    const status = (error as { status?: number })?.status;
    if (status === 401 || status === 403) {
      pb.authStore.clear();
    }
  }
}

if (typeof document !== 'undefined') {
  // Load any existing session from the cookie before mirroring it back.
  restoreSession();

  document.cookie = pb.authStore.exportToCookie(COOKIE_OPTIONS, 'pb_auth');
  pb.authStore.onChange(() => {
    document.cookie = pb.authStore.exportToCookie(COOKIE_OPTIONS, 'pb_auth');
  });
}

export function getUserId(): string | null {
  return pb.authStore.isValid && pb.authStore.record ? pb.authStore.record.id : null;
}

// Namespaces a localStorage key by the signed-in user so people sharing a
// browser don't overwrite each other's data.
export function storageKey(name: string): string {
  const userId = getUserId();
  return userId ? `astrologue.${userId}.${name}` : `astrologue.${name}`;
}

export function logout(): void {
  pb.authStore.clear();
  // window is not available on the server (SSR)
  if (typeof window !== 'undefined') {
    window.location.href = '/login';
  }
}