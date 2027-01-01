import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';

// requireUser is mocked so withUser can be exercised without a PocketBase server.
const auth = vi.hoisted(() => ({
  current: null as null | { ok: true; pb: unknown; user: unknown } | { ok: false; response: Response },
}));

vi.mock('./pb-server', () => ({
  requireUser: () => auth.current,
}));

import { jsonError, readBody, readJson, readJsonObject, withCacheHeaders, withUser } from './http';

const jsonRequest = (body: string) => new Request('http://localhost/api', {
  method: 'POST',
  body,
  headers: { 'content-type': 'application/json' },
});

describe('jsonError', () => {
  it('returns the message and status', async () => {
    const response = jsonError('Nope.', 400);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Nope.' });
  });

  it('adds details when given', async () => {
    const response = jsonError('Invalid.', 400, { field: 'missing' });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Invalid.', details: { field: 'missing' } });
  });
});

describe('withCacheHeaders', () => {
  it('reports the cache status and key on the response', () => {
    const response = withCacheHeaders(Response.json({ ok: true }), 'MISS', 'v1:abc');
    expect(response.headers.get('X-Cache')).toBe('MISS');
    expect(response.headers.get('X-Cache-Key')).toBe('v1:abc');
  });
});

describe('readJson', () => {
  const schema = z.object({ n: z.number() });

  it('returns the parsed data for a valid body', async () => {
    const result = await readJson(jsonRequest('{"n":1}'), schema, 'Bad number.');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toEqual({ n: 1 });
  });

  it('answers 400 when the body is not JSON', async () => {
    const result = await readJson(jsonRequest('not json'), schema, 'Bad number.');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(400);
      expect(await result.response.json()).toEqual({ error: 'Invalid request.' });
    }
  });

  it('answers 400 with the message and the field errors when the schema fails', async () => {
    const result = await readJson(jsonRequest('{"n":"x"}'), schema, 'Bad number.');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(400);
      const body = await result.response.json();
      expect(body.error).toBe('Bad number.');
      expect(JSON.stringify(body.details)).toContain('n');
    }
  });
});

describe('readJsonObject', () => {
  it('returns a JSON object as given', async () => {
    expect(await readJsonObject(jsonRequest('{"a":1}'))).toEqual({ a: 1 });
  });

  it('returns null for anything that is not a JSON object', async () => {
    expect(await readJsonObject(jsonRequest('[1,2]'))).toBeNull();
    expect(await readJsonObject(jsonRequest('"text"'))).toBeNull();
    expect(await readJsonObject(jsonRequest('not json'))).toBeNull();
  });
});

describe('readBody', () => {
  it('reads a JSON object body', async () => {
    expect(await readBody(jsonRequest('{"name":"Ada"}'))).toEqual({ name: 'Ada' });
  });

  it('reads form fields as an object', async () => {
    const request = new Request('http://localhost/api', {
      method: 'POST',
      body: new URLSearchParams({ filter: 'natal:Sun', checked: 'true' }),
    });
    expect(await readBody(request)).toEqual({ filter: 'natal:Sun', checked: 'true' });
  });

  it('returns null when the JSON body is not an object', async () => {
    expect(await readBody(jsonRequest('[1,2]'))).toBeNull();
    expect(await readBody(jsonRequest('not json'))).toBeNull();
  });
});

describe('withUser', () => {
  beforeEach(() => {
    auth.current = null;
  });

  const context = () => ({
    request: new Request('http://localhost/api'),
    url: new URL('http://localhost/api'),
  }) as never;

  it('runs the handler with the client and user when there is a session', async () => {
    const pb = { collection: () => null };
    const user = { id: 'user_1' };
    auth.current = { ok: true, pb, user };

    const seen: unknown[] = [];
    const route = withUser(async (ctx) => {
      seen.push(ctx.pb, ctx.user);
      return Response.json({ ok: true });
    });

    const response = await route(context());
    expect(response.status).toBe(200);
    expect(seen).toEqual([pb, user]);
  });

  it('answers 401 without running the handler when there is no session', async () => {
    const denied = jsonError('Authentication required.', 401);
    auth.current = { ok: false, response: denied };

    let called = false;
    const route = withUser(async () => {
      called = true;
      return Response.json({ ok: true });
    });

    const response = await route(context());
    expect(response).toBe(denied);
    expect(called).toBe(false);
  });
});
