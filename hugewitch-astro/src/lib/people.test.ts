import { describe, it, expect } from 'vitest';
import { personFromRecord, pickPersonFields } from './people';

/**
 * The mapper is the only place that knows the "people" collection's field
 * names. These tests pin the pocketbase -> app translation so a renamed field
 * or a dropped key shows up here rather than in a fragment.
 */

// A record as PocketBase returns it for a person without optional data.
const pbRecord = () => ({
  id: 'pb_1',
  created: '2026-01-01 00:00:00.000Z',
  updated: '2026-01-02 00:00:00.000Z',
  user: 'user_1',
  Name: 'Ada',
  birth_date: '1815-12-10',
  birth_time: '23:45',
  birth_city: 'London',
  birth_city_id: '2643743',
  birth_city_tz: '',
  birth_lat: 0,
  birth_lon: 0,
  color: '',
});

describe('personFromRecord', () => {
  it('maps the PocketBase field names to the Person shape', () => {
    expect(personFromRecord(pbRecord())).toEqual({
      id: 'pb_1',
      name: 'Ada',
      birth_date: '1815-12-10',
      birth_time: '23:45',
      birth_city: 'London',
      birth_city_id: '2643743',
      birth_city_tz: undefined,
      birth_lat: 0,
      birth_lon: 0,
      birth_city_label: undefined,
      color: undefined,
    });
  });

  it('normalizes empty text fields: required ones to "", optional ones to undefined', () => {
    const record = { ...pbRecord(), birth_date: '', birth_time: '', birth_city: '', Name: '' };
    const person = personFromRecord(record);
    expect(person.birth_date).toBe('');
    expect(person.birth_time).toBe('');
    expect(person.birth_city).toBe('');
    expect(person.name).toBe('');
  });

  it('passes the GeoNames label through, and leaves it undefined without one', () => {
    expect(personFromRecord(pbRecord(), 'London, England, United Kingdom').birth_city_label)
      .toBe('London, England, United Kingdom');
    expect(personFromRecord(pbRecord()).birth_city_label).toBeUndefined();
  });

  it('keeps the coordinates and color when the record has them', () => {
    const person = personFromRecord({ ...pbRecord(), birth_lat: 51.5085, birth_lon: -0.1257, color: '#ff14af' });
    expect(person.birth_lat).toBe(51.5085);
    expect(person.birth_lon).toBe(-0.1257);
    expect(person.color).toBe('#ff14af');
  });

  it('does not leak the record-only fields (user, created, updated)', () => {
    const person = personFromRecord(pbRecord()) as unknown as Record<string, unknown>;
    expect(person.user).toBeUndefined();
    expect(person.created).toBeUndefined();
    expect(person.updated).toBeUndefined();
    expect(person.Name).toBeUndefined();
  });
});

describe('pickPersonFields', () => {
  it('picks the writable fields and trims the name', () => {
    expect(pickPersonFields({
      name: '  Ada  ',
      birth_date: '1815-12-10',
      birth_time: '23:45',
      birth_city: 'London',
      birth_city_id: '2643743',
      birth_city_tz: 'Europe/London',
      birth_lat: 51.5,
      birth_lon: -0.12,
      color: '#ff14af',
    })).toEqual({
      Name: 'Ada',
      birth_date: '1815-12-10',
      birth_time: '23:45',
      birth_city: 'London',
      birth_city_id: '2643743',
      birth_city_tz: 'Europe/London',
      birth_lat: 51.5,
      birth_lon: -0.12,
      color: '#ff14af',
    });
  });

  it('returns only the fields present, so one helper serves create and patch', () => {
    expect(pickPersonFields({ color: '#123456' })).toEqual({ color: '#123456' });
  });

  it('ignores values of the wrong type and unknown fields', () => {
    expect(pickPersonFields({ name: 42, birth_lat: '51.5', id: 'pb_1', user: 'user_1' })).toEqual({});
  });
});
