// Starluck HTTP client.
//
// Starluck's endpoints are sync `def`, so FastAPI runs them in a threadpool and
// two overlapping calls race on swisseph's globals and return 500. Every call
// goes through one queue. It is a single-process queue: it protects one app
// instance, which is the deployment shape.

let queue: Promise<unknown> = Promise.resolve();

export function serializeStarluck<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function postStarluck(endpoint: string, body: unknown) {
  const baseUrl = (
    typeof process !== 'undefined' && process.env?.STARLUCK_API_URL
      ? process.env.STARLUCK_API_URL
      : 'http://127.0.0.1:8000/api/v1'
  ).replace(/\/$/, '');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (typeof process !== 'undefined' && process.env?.STARLUCK_API_KEY) {
    headers.Authorization = `Bearer ${process.env.STARLUCK_API_KEY}`;
  }
  return fetch(`${baseUrl}/${endpoint}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}
