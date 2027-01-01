import { z } from 'zod';

/**
 * Schema for the observation chart request.
 * Used by POST /api/observation-chart
 */
export const ObservationChartSchema = z.object({
  instantUtc: z.iso.datetime({ offset: true }), // Handles 'Z' or offset
  placeId: z.string().min(1),
});

export type ObservationChartRequest = z.infer<typeof ObservationChartSchema>;

/**
 * Schema for the natal chart request (raw birth data).
 * Used by POST /api/chart
 */
export const ChartRequestSchema = z.object({
  birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  birth_time: z.string().regex(/^\d{2}:\d{2}$/, 'Must be HH:mm'),
  birth_city_id: z.string().min(1),
});

export type ChartRequest = z.infer<typeof ChartRequestSchema>;

/**
 * Schema for the transit forecast request.
 * Used by POST /api/forecast
 */
export const ForecastRequestSchema = z.object({
  chart: z.object({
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

export type ForecastRequest = z.infer<typeof ForecastRequestSchema>;
