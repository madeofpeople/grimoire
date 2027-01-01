import { describe, it, expect } from 'vitest';
import { cacheKey, shortHash } from './pb-cache';

describe('cacheKey', () => {
  it('is the version prefix plus a 16-character hash of the input', () => {
    const key = cacheKey('v1', 'input');
    expect(key).toBe(`v1:${shortHash('input')}`);
    expect(key.split(':')[1]).toHaveLength(16);
  });

  it('is stable for the same input and changes with the version', () => {
    expect(cacheKey('v1', 'input')).toBe(cacheKey('v1', 'input'));
    expect(cacheKey('v1', 'input')).not.toBe(cacheKey('v2', 'input'));
  });

  it('pins the hash of a known input (the key format is a cache contract)', () => {
    expect(cacheKey('v1', 'a|b|UTC|1|2')).toBe('v1:4f4554c571905b39');
  });
});
