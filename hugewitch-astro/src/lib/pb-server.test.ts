import { describe, it, expect, vi, beforeEach } from 'vitest';

// The auth decision is the one thing every API route depends on, so it is
// tested through the real requireUser() path with a fake PocketBase client.
const store = vi.hoisted(() => ({
  valid: false,
  record: null as Record<string, unknown> | null,
  cookie: null as string | null,
}));

vi.mock('pocketbase', () => {
  class FakePocketBase {
    authStore = {
      get isValid() {
        return store.valid;
      },
      get record() {
        return store.record;
      },
      loadFromCookie(cookie: string) {
        store.cookie = cookie;
      },
    };
  }
  return { default: FakePocketBase };
});

import { requireUser } from './pb-server';

describe('requireUser', () => {
  beforeEach(() => {
    store.valid = false;
    store.record = null;
    store.cookie = null;
  });

  it('returns 401 when there is no session', async () => {
    const result = requireUser(new Request('http://localhost/api/forecast', { method: 'POST' }));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(401);
      expect(await result.response.json()).toEqual({ error: 'Authentication required.' });
    }
  });

  it('returns 401 when the token is valid but carries no record', () => {
    store.valid = true;

    const result = requireUser(new Request('http://localhost/api/forecast'));

    expect(result.ok).toBe(false);
  });

  it('returns the client and user when the session is valid', () => {
    store.valid = true;
    store.record = { id: 'user_1' };

    const result = requireUser(
      new Request('http://localhost/api/forecast', { headers: { cookie: 'pb_auth=token' } })
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.user.id).toBe('user_1');
      expect(store.cookie).toBe('pb_auth=token');
    }
  });
});
