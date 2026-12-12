import type { APIRoute } from 'astro';
import { postStarluck } from '../../lib/starluck';

export const POST: APIRoute = async ({ request }) => {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  if (
    typeof input !== 'object' || input === null ||
    !('chart' in input) || typeof input.chart !== 'object' || input.chart === null ||
    !('location' in input.chart) || typeof input.chart.location !== 'object' || input.chart.location === null ||
    !('start' in input) || typeof input.start !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.start) ||
    !('days' in input) || typeof input.days !== 'number' || !Number.isInteger(input.days) ||
    input.days < 1 || input.days > 365
  ) {
    return Response.json({ error: 'A natal chart and valid calendar range are required.' }, { status: 400 });
  }

  // R1: Parse and validate step_hours (default 1)
  let stepHours = 1;
  if ('step_hours' in input && typeof input.step_hours === 'number' && Number.isInteger(input.step_hours) && input.step_hours > 0) {
    stepHours = input.step_hours;
  } else if ('step_hours' in input) {
    return Response.json({ error: 'step_hours must be a positive integer.' }, { status: 400 });
  }

  try {
    // R1: Send timezone: 'UTC' (never the natal chart's timezone)
    const response = await postStarluck('forecast', {
      natal_chart: input.chart,
      timezone: 'UTC',
      start_date: input.start,   // UTC date
      days: input.days,
      step_hours: stepHours,
    });
    if (!response.ok) {
      console.error(`Starluck forecast request failed: HTTP ${response.status}`);
      return Response.json({ error: `Transit forecast failed (API HTTP ${response.status}).` }, { status: 502 });
    }
    return Response.json(await response.json());
  } catch (error) {
    console.error('Unable to fetch transit forecast:', error);
    return Response.json({ error: 'Unable to load transits. Check the API and server logs.' }, { status: 500 });
  }
};