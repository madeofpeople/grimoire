// HTMX request helpers shared by the fragment routes.

/**
 * The page URL an HTMX request came from, read from the HX-Current-URL header.
 * Fragment routes use it to read the state the controls wrote to the URL.
 */
export function currentPageUrl(request: Request): URL {
  const header = request.headers.get('HX-Current-URL');
  try {
    return new URL(header ?? '/', 'http://localhost');
  } catch {
    return new URL('/', 'http://localhost');
  }
}
