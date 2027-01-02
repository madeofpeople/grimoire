// House systems supported by Kerykeion's natal endpoint. The value is the
// canonical token used in the URL (?house_system=) and in the Kerykeion request.
export const HOUSE_SYSTEMS = ['EQUAL', 'PLACIDUS', 'WHOLE'] as const;

export type HouseSystem = (typeof HOUSE_SYSTEMS)[number];

export const DEFAULT_HOUSE_SYSTEM: HouseSystem = 'EQUAL';

/** Kerykeion house system identifiers. */
export const HOUSE_SYSTEM_IDENTIFIERS: Record<HouseSystem, 'A' | 'P' | 'W'> = {
  EQUAL: 'A',
  PLACIDUS: 'P',
  WHOLE: 'W',
};

export const HOUSE_SYSTEM_LABELS: Record<HouseSystem, string> = {
  EQUAL: 'Equal',
  PLACIDUS: 'Placidus',
  WHOLE: 'Whole Sign',
};

export function isHouseSystem(value: unknown): value is HouseSystem {
  return typeof value === 'string' && (HOUSE_SYSTEMS as readonly string[]).includes(value);
}

export function parseHouseSystem(value: unknown): HouseSystem {
  return isHouseSystem(value) ? value : DEFAULT_HOUSE_SYSTEM;
}
