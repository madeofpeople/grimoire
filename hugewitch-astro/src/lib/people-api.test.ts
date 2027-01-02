import { describe, it, expect } from 'vitest';
import { refreshResponse } from './people-api';

describe('refreshResponse', () => {
  it('returns 204 and tells the lists to re-fetch', () => {
    const response = refreshResponse();
    expect(response.status).toBe(204);
    expect(response.headers.get('HX-Trigger')).toBe('people:refresh');
  });
});
