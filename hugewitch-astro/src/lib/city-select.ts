import TomSelect from 'tom-select';

export function createCitySelect(selector: string | HTMLSelectElement, errorTarget: HTMLElement | null) {
  let request: AbortController | undefined;
  const select: TomSelect = new TomSelect(selector, {
    valueField: 'id',
    labelField: 'label',
    searchField: [],
    maxOptions: 50,
    loadThrottle: 300,
    shouldLoad: (query: string) => query.trim().length >= 2,
    load: (query: string, callback: (results?: { id: string; label: string }[]) => void) => {
      request?.abort();
      const currentRequest = new AbortController();
      request = currentRequest;
      fetch(`/api/cities?q=${encodeURIComponent(query)}`, { signal: currentRequest.signal, credentials: 'include' })
        .then(async (response) => {
          if (!response.ok) throw new Error('City search is unavailable. Check the server setup.');
          return response.json();
        })
        .then((results) => {
          if (request !== currentRequest) return callback();
          if (errorTarget) errorTarget.textContent = '';
          select.clearOptions();
          callback(results);
        })
        .catch((error: unknown) => {
          if (currentRequest.signal.aborted) return callback();
          if (errorTarget) errorTarget.textContent = error instanceof Error ? error.message : 'City search failed.';
          callback();
        });
    },
  });
  return select;
}
