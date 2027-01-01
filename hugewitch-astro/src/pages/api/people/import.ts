import type { APIRoute } from 'astro';
import { requireUser } from '../../../lib/pb-server';
import { cityLabel, resolveCity, type CityMatch } from '../../../lib/cities';
import { parsePeopleCsv } from '../../../lib/people-csv';
import { renderPeopleCsvEditor } from '../../../lib/people-fragment';
import { loadPeople, peopleCsvText } from '../../../lib/people-api';

// POST /api/people/import - apply the settings CSV text field.
//
// Upsert by name: an existing name updates the birth fields, a new name creates
// a person. Nothing is ever deleted. Lines that cannot be parsed or whose place
// does not resolve are reported and handed back in the textarea, so the user
// can fix them and resubmit.
//
// The response is the CSV editor fragment (canonical export + failed lines) and
// fires `people:refresh` after the swap so the bulk table and calendars reload.

const DEFAULT_COLOR = '#ff14af';
const MAX_REPORTED_ISSUES = 4;

function summarize(created: number, updated: number, issues: string[]): string {
  const parts: string[] = [];
  if (created || updated) parts.push(`${created} added, ${updated} updated.`);
  else if (!issues.length) parts.push('Nothing to import.');
  if (issues.length) {
    parts.push(issues.slice(0, MAX_REPORTED_ISSUES).join(' '));
    if (issues.length > MAX_REPORTED_ISSUES) {
      parts.push(`…and ${issues.length - MAX_REPORTED_ISSUES} more.`);
    }
  }
  return parts.join(' ');
}

function wordCount(value: string): number {
  return value.replace(/[,;]/g, ' ').trim().split(/\s+/).filter(Boolean).length;
}

/**
 * HTTP headers are latin-1, so a place label like "Jundiaí" would arrive as
 * mojibake. Escaping every non-ASCII character as \uXXXX keeps the header
 * ASCII; htmx JSON.parses it back to the original string.
 */
function asciiJson(value: unknown): string {
  return JSON.stringify(value).replace(
    /[\u007f-\uffff]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

export const POST: APIRoute = async ({ request }) => {
  const auth = requireUser(request);
  if (!auth.ok) return auth.response;
  const { pb, user } = auth;

  let text = '';
  try {
    const contentType = request.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const body = (await request.json()) as { text?: unknown };
      text = typeof body.text === 'string' ? body.text : '';
    } else {
      const form = await request.formData();
      text = String(form.get('people_csv') ?? '');
    }
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const parsed = parsePeopleCsv(text);
  const issues = parsed.errors.map((error) => `Line ${error.line}: ${error.error}`);
  const failed = parsed.errors.map((error) => error.raw);

  let created = 0;
  let updated = 0;

  try {
    const records = await pb.collection('people').getFullList(200, {
      filter: `user = "${user.id}"`,
      sort: 'created',
    });
    const byName = new Map(records.map((record) => [String(record.Name).trim(), record]));
    const resolved = new Map<string, CityMatch | null>();

    for (const row of parsed.rows) {
      let match = resolved.get(row.place);
      if (match === undefined) {
        match = await resolveCity(row.place);
        resolved.set(row.place, match);
      }

      if (!match) {
        issues.push(`Line ${row.line}: no city found for "${row.place}".`);
        failed.push(row.raw);
        continue;
      }

      const { city } = match;
      const payload = {
        birth_date: row.birthDate,
        birth_time: row.birthTime,
        birth_city: city.name,
        birth_city_id: city.id,
        birth_city_tz: city.timezone,
        birth_lat: city.latitude,
        birth_lon: city.longitude,
      };

      const existing = byName.get(row.name);
      if (existing) {
        await pb.collection('people').update(existing.id, payload);
        updated++;
      } else {
        const record = await pb.collection('people').create({
          Name: row.name,
          ...payload,
          color: DEFAULT_COLOR,
          user: user.id,
        });
        byName.set(row.name, record);
        created++;
      }

      // A partial match means trailing words were dropped; say what it became
      // so a wrong city is visible instead of silent.
      if (match.query.split(' ').length < wordCount(row.place)) {
        issues.push(`Line ${row.line}: "${row.place}" matched ${cityLabel(city)}.`);
      }
    }

    const people = await loadPeople(pb, user.id);
    const canonical = await peopleCsvText(people);
    const editorText = [canonical, ...failed].filter(Boolean).join('\n');

    return new Response(renderPeopleCsvEditor(editorText), {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'HX-Trigger-After-Swap': asciiJson({
          'people:refresh': true,
          notify: {
            type: issues.length ? 'warning' : 'success',
            message: summarize(created, updated, issues),
          },
        }),
      },
    });
  } catch (error) {
    console.error('Unable to import people:', error);
    const detail = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `Unable to import people: ${detail}` }, { status: 500 });
  }
};
