import type { APIRoute } from 'astro';
import { getDualAspects, KerykeionDualError } from '../../lib/dual-service';
import { DualRequestSchema } from '../../lib/api-schemas';
import { jsonError, readJson, withUser } from '../../lib/http';
import type { KerykeionChart } from '../../types/chart';

/**
 * Dual-chart aspects between the natal and observation charts. Consumed by the
 * biwheel/transit wheel aspect lines.
 */
export const POST: APIRoute = withUser(async ({ request }) => {
  const body = await readJson(request, DualRequestSchema, 'A natal and outer chart are required.');
  if (!body.ok) return body.response;

  try {
    const aspects = await getDualAspects(
      body.data.natal as unknown as KerykeionChart,
      body.data.outer as unknown as KerykeionChart,
    );
    return Response.json({ aspects });
  } catch (error) {
    if (error instanceof KerykeionDualError) {
      console.error(`Kerykeion dual request failed: HTTP ${error.status}`);
      return jsonError(`Dual chart aspects failed (API HTTP ${error.status}).`, 502);
    }
    console.error('Unable to fetch dual aspects:', error);
    return jsonError('Unable to load dual aspects. Check the API and server logs.', 500);
  }
});
