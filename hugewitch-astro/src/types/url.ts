// Canonical URL parameter names.
//
// Every canonical parameter gets: a constant here, an entry in
// CANONICAL_URL_PARAMS, a resolver branch, a builder branch, and a test.

export const URL_PARAM_TAB = 'tab';
export const URL_PARAM_DATE = 'date';
export const URL_PARAM_PLACE = 'place';
// A single person, used by the Chart tab.
export const URL_PARAM_PERSON = 'person';
// A list of people, used by the People tab.
export const URL_PARAM_PEOPLE = 'people';
// Enabled calendar filters for the People tab, e.g. "aspect:trine,motion:Direct".
export const URL_PARAM_PEOPLE_FILTERS = 'people_filters';
// House system for chart rendering, e.g. "EQUAL" | "PLACIDUS" | "WHOLE".
export const URL_PARAM_HOUSE_SYSTEM = 'house_system';
// Chart sub-view on the Chart tab: "natal" | "transit" | "biwheel".
export const URL_PARAM_CHART_TYPE = 'chart_type';

export const URL_PEOPLE_SEPARATOR = ',';

// Canonical URL parameter names for iteration/validation
export const CANONICAL_URL_PARAMS = [
  URL_PARAM_TAB,
  URL_PARAM_DATE,
  URL_PARAM_PLACE,
  URL_PARAM_PERSON,
  URL_PARAM_PEOPLE,
  URL_PARAM_PEOPLE_FILTERS,
  URL_PARAM_HOUSE_SYSTEM,
  URL_PARAM_CHART_TYPE,
] as const;

export type CanonicalUrlParam = (typeof CANONICAL_URL_PARAMS)[number];
