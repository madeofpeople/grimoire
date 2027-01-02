// Shared shapes for the JSON API routes.
//
// Every route repeats the same steps: reject an unauthenticated request, read
// the request body, and answer with a JSON error. Those live here so a route
// file reads as its own logic.

import type { APIContext, APIRoute } from 'astro';
import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import { z } from 'zod';
import { requireUser } from './pb-server';

/** A JSON error body: `{ error }`, plus `details` when there is a schema error to explain. */
export function jsonError(message: string, status: number, details?: unknown): Response {
  return Response.json(details === undefined ? { error: message } : { error: message, details }, { status });
}

/** Attach the cache status a Kerykeion-derived response reports. */
export function withCacheHeaders(response: Response, cache: 'HIT' | 'MISS', key: string): Response {
  response.headers.set('X-Cache', cache);
  response.headers.set('X-Cache-Key', key);
  return response;
}

/**
 * Wrap an API route so it only runs for a signed-in user. `pb` (built from the
 * request's auth cookie) and `user` are handed to the handler; a request with
 * no session gets the 401 response without the handler running.
 *
 * Routes own their own auth: middleware is an early gate and a page redirect,
 * not the enforcement point, and it is bypassed in dev.
 */
export function withUser(
  handler: (context: APIContext & { pb: PocketBase; user: RecordModel }) => Response | Promise<Response>,
): APIRoute {
  return async (context) => {
    const auth = requireUser(context.request);
    if (!auth.ok) return auth.response;
    return handler({ ...context, pb: auth.pb, user: auth.user });
  };
}

export type JsonBody<T> = { ok: true; data: T } | { ok: false; response: Response };

/**
 * Read and validate a JSON request body against a schema. An unreadable body
 * is a 400 with the generic message; a schema failure is a 400 with `message`
 * and the field errors as `details`.
 */
export async function readJson<T>(
  request: Request,
  // Input is `unknown` so T is the schema's *output* type: a field with a
  // `.default()` is required after parsing even though it is optional on input.
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  message: string,
): Promise<JsonBody<T>> {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return { ok: false, response: jsonError('Invalid request.', 400) };
  }

  const result = schema.safeParse(input);
  if (!result.success) {
    // zod v3: `treeifyError` is a v4 API and is undefined here.
    return { ok: false, response: jsonError(message, 400, result.error.flatten()) };
  }

  return { ok: true, data: result.data };
}

/**
 * Parse a JSON request body as an object. Returns null when the body is not a
 * JSON object (or cannot be read at all).
 */
export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * The request body as a plain object: JSON for an application/json request,
 * form fields for a form post (htmx's default). Returns null when the body
 * cannot be read.
 */
export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) return readJsonObject(request);

  try {
    const form = await request.formData();
    return Object.fromEntries(form.entries());
  } catch {
    return null;
  }
}
