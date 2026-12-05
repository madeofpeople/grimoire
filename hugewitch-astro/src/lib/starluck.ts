export function postStarluck(endpoint: string, body: unknown) {
  const baseUrl = (process.env.STARLUCK_API_URL || 'http://127.0.0.1:8000/api/v1').replace(/\/$/, '');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (process.env.STARLUCK_API_KEY) headers.Authorization = `Bearer ${process.env.STARLUCK_API_KEY}`;
  return fetch(`${baseUrl}/${endpoint}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}
