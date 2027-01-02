// Kerykeion sidecar HTTP client.
//
// The sidecar is a thin FastAPI wrapper around the Kerykeion library. It is
// stateless and serializes ephemeris calls behind its own lock, so the app
// does not need a client-side queue.

export function postKerykeion(endpoint: string, body: unknown) {
  const baseUrl = (
    typeof process !== 'undefined' && process.env?.KERYKEION_API_URL
      ? process.env.KERYKEION_API_URL
      : 'http://127.0.0.1:8004'
  ).replace(/\/$/, '');
  return fetch(`${baseUrl}/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
