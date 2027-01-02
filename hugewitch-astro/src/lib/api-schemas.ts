import { z } from 'zod';
import { HOUSE_SYSTEMS } from './house-system';

const HouseSystemSchema = z.enum(HOUSE_SYSTEMS).optional();

/**
 * Schema for the observation chart request.
 * Used by POST /api/observation-chart
 */
export const ObservationChartSchema = z.object({
  instantUtc: z.iso.datetime({ offset: true }), // Handles 'Z' or offset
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
export const ForecastRequestSchema = z.object({
  chart: z.looseObject({
    location: z.object({
      lat: z.number(),
      lon: z.number(),
    }),
  }),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  days: z.number().int().min(1).max(365),
  step_hours: z.number().int().positive().default(1),
  timezone: z.string().default('UTC'),
});
