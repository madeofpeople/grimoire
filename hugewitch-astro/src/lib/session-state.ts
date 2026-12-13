// Session-scoped storage helpers. Session storage is tab-scoped by default,
// so different tabs naturally have different state. Keys are namespaced by
// the signed-in user (mirroring storageKey in pb.ts) so people sharing a
// browser don't collide.

import { getUserId } from './pb';

export function sessionKey(name: string): string {
  const userId = getUserId();
  return userId ? `astrologue.${userId}.session.${name}` : `astrologue.session.${name}`;
}

export function getSession(name: string): string | null {
  if (typeof sessionStorage === 'undefined') return null;
  return sessionStorage.getItem(sessionKey(name));
}

export function setSession(name: string, value: string): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.setItem(sessionKey(name), value);
}

export function removeSession(name: string): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.removeItem(sessionKey(name));
}
