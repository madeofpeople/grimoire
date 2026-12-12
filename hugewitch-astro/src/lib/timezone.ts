// IANA timezone validation.
//
// A regular expression cannot tell a real timezone from a made-up one, so the
// check asks the platform: Intl.DateTimeFormat throws a RangeError for an
// unknown IANA timezone name.

/**
 * True when the value is a timezone name the platform recognises.
 */
export function isValidTimezone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
