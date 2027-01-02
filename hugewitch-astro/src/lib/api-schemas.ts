import { z } from 'zod';
import { HOUSE_SYSTEMS } from './house-system';

const HouseSystemSchema = z.enum(HOUSE_SYSTEMS).optional();

/**
 * Schema for the observation chart request.
 * Used by POST /api/observation-chart
 */
export const ObservationChartSchema = z.object({
  instantUtc: z.string().datetime({ offset: true }), // Handles 'Z' or offset
  placeId: z.string().min(1),
  house_system: HouseSystemSchema,
});

/**
 * Schema for the natal chart request (raw birth data).
 * Used by POST /api/chart
 */
export const ChartRequestSchema = z.object({
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  birth_time: z.string().regex(/^\d{2}:\d{2}$/, 'Must be HH:mm'),
  birth_city_id: z.string().min(1),
  house_system: HouseSystemSchema,
});

/**
 * Schema for the transit forecast request.
 * Used by POST /api/forecast
 */
const KerykeionSubjectSchema = z
  .object({
    name: z.string(),
    iso_formatted_utc_datetime: z.string(),
    lat: z.number(),
    lng: z.number(),
    tz_str: z.string(),
    houses_system_identifier: z.string(),
  })
  .passthrough();

const KerykeionChartSchema = z.object({ subject: KerykeionSubjectSchema }).passthrough();

export const ForecastRequestSchema = z.object({
  chart: KerykeionChartSchema,
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  days: z.number().int().min(1).max(365),
  step_hours: z.number().int().positive().max(168).default(1),
  timezone: z.string().default('UTC'),
});

/**
 * Schema for the dual-chart aspect request.
 * Used by POST /api/dual (biwheel/transit wheel aspect lines)
 */
export const DualRequestSchema = z.object({
  natal: KerykeionChartSchema,
  outer: KerykeionChartSchema,
});

/**
 * Schema for the embed token request.
 * Used by POST /api/embed-token
 */
export const EmbedTokenSchema = z.object({
  person: z.string().min(1),
  chart_type: z.enum(['natal', 'transit', 'biwheel']).optional(),
  // z.string().datetime() rather than z.iso.datetime(): the project's zod types
  // resolve to v3, where z.iso does not exist.
  date: z.string().datetime({ offset: true }).optional(),
  place: z.string().min(1).optional(),
  house_system: HouseSystemSchema,
});

/**
 * Schema for the body motion series request.
 * Used by POST /api/positions (transit trail)
 */
export const PositionsRequestSchema = z.object({
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  timezone: z.string().default('UTC'),
  days: z.number().int().min(1).max(1095),
  step_hours: z.number().int().min(1).max(744).default(24),
  bodies: z.array(z.string().min(1)).optional(),
});

/**
 * Schema for the station request.
 * Used by POST /api/stations (transit trail markers)
 */
export const StationsRequestSchema = z.object({
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  timezone: z.string().default('UTC'),
  days: z.number().int().min(1).max(1095),
  bodies: z.array(z.string().min(1)).optional(),
});

/**
 * Schema for the moon phase request.
 * Used by GET /api/moon-phases (calendar day-cell markers)
 */
export const MoonPhasesRequestSchema = z.object({
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  days: z.number().int().min(1).max(365),
  timezone: z.string().default('UTC'),
});
