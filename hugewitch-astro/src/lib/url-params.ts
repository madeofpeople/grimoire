// Query-parameter mutation for the URL writers.
//
// The URL is the source of truth for the view state, so parameters are always
// edited as a patch on the current URL rather than rebuilt from pieces.

export type ParamPatch = Record<string, string | null>;

/**
 * A copy of `url` with `patch` applied. A null value deletes the parameter.
 */
export function withParams(url: URL, patch: ParamPatch): URL {
  const next = new URL(url.toString());
  for (const [name, value] of Object.entries(patch)) {
    if (value === null) {
      next.searchParams.delete(name);
    } else {
      next.searchParams.set(name, value);
    }
  }
  return next;
}

/**
 * `pathname + search` of `url` with `patch` applied. HTMX pushes this form
 * because it resolves it against the current page.
 */
export function pathWithParams(url: URL, patch: ParamPatch): string {
  const next = withParams(url, patch);
  return next.pathname + next.search;
}
