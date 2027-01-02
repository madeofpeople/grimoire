// Temporary: verify the embed env vars and the PocketBase superuser.
import { readFileSync, existsSync } from 'node:fs';

function loadEnv(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    out[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const astroEnv = loadEnv('hugewitch-astro/.env');
const rootEnv = loadEnv('.env');

const pick = (key) => process.env[key] ?? astroEnv[key] ?? rootEnv[key] ?? '';

const secret = pick('EMBED_TOKEN_SECRET');
const email = pick('PB_ADMIN_EMAIL');
const password = pick('PB_ADMIN_PASSWORD');

console.log('--- presence ---');
console.log('EMBED_TOKEN_SECRET:', secret ? `set (${secret.length} chars)` : 'MISSING');
console.log('PB_ADMIN_EMAIL:', email ? `set (${email})` : 'MISSING');
console.log('PB_ADMIN_PASSWORD:', password ? `set (${password.length} chars)` : 'MISSING');
console.log('secret long enough (>=16):', secret.length >= 16);
console.log('astro .env has them:', Boolean(astroEnv.PB_ADMIN_EMAIL && astroEnv.PB_ADMIN_PASSWORD));
console.log('root .env has them:', Boolean(rootEnv.PB_ADMIN_EMAIL && rootEnv.PB_ADMIN_PASSWORD));

if (!email || !password) {
  console.log('\nCannot test auth: credentials missing.');
  process.exit(1);
}

const PB = 'http://127.0.0.1:8093';

console.log('\n--- superuser auth ---');
const authResponse = await fetch(`${PB}/api/collections/_superusers/auth-with-password`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ identity: email, password }),
});
const authBody = await authResponse.json().catch(() => null);
console.log('status:', authResponse.status);
if (!authResponse.ok) {
  console.log('error:', JSON.stringify(authBody));
  process.exit(1);
}
console.log('authenticated as:', authBody?.record?.email, '| id:', authBody?.record?.id);
console.log('token issued:', Boolean(authBody?.token));

const token = authBody.token;

console.log('\n--- can it read people? ---');
const peopleResponse = await fetch(`${PB}/api/collections/people/records?perPage=1`, {
  headers: { Authorization: token },
});
const peopleBody = await peopleResponse.json().catch(() => null);
console.log('status:', peopleResponse.status);
console.log('total people records:', peopleBody?.totalItems ?? 'n/a');
if (peopleBody?.items?.length) {
  const person = peopleBody.items[0];
  console.log('sample record id:', person.id, '| owner set:', Boolean(person.user), '| has cached chart:', Boolean(person.chart));
}

console.log('\n--- can it read the cache collections? ---');
for (const collection of ['natal_cache', 'transit_cache']) {
  const response = await fetch(`${PB}/api/collections/${collection}/records?perPage=1`, {
    headers: { Authorization: token },
  });
  console.log(collection, '->', response.status);
}
