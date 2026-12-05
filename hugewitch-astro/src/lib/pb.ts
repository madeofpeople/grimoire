// Singleton PocketBase client plus per-user browser-storage helpers.
// The auth token also mirrors into a cookie so the Astro middleware can
// authenticate SSR requests (pages, /api/*, /fragments/*).

import PocketBase from 'pocketbase';

export const pb = new PocketBase(import.meta.env.PUBLIC_PB_URL || 'http://127.0.0.1:8091');

const COOKIE_OPTIONS = { httpOnly: false, secure: false, sameSite: 'Lax' as const, path: '/' };

if (typeof document !== 'undefined') {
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
  return userId ? `hugewitch.${userId}.${name}` : `hugewitch.${name}`;
}

export function logout(): void {
  pb.authStore.clear();
  window.location.href = '/login';
}
