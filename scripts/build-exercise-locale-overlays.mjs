#!/usr/bin/env node
/**
 * Write react-app/public/exercises.<lang>.json (the translated setupNotes
 * overlay that src/data/exercises.ts fetches for a non-English visitor) from
 * the live `exercises` table.
 *
 * The admin panel is the source of truth, and production already holds
 * setup_notes_<lang> for every app language. This only copies those columns
 * into the static overlay, keyed by the bundled row id (matched on slug: the
 * bundle and Supabase use different ids). Read-only against Supabase; uses the
 * public anon key, so it only ever sees published rows.
 *
 *   VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... \
 *     node scripts/build-exercise-locale-overlays.mjs zh ru it nl pl tr id ja ko hi
 *
 * The URL and key are also read from react-app/.env.local when not exported.
 * Existing overlays (de/es/fr/pt) are left alone unless named explicitly.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(__dirname, '..', 'react-app');
const BUNDLE = path.join(APP, 'public', 'exercises.json');
const outFor = (lang) => path.join(APP, 'public', `exercises.${lang}.json`);

function env(name) {
  if (process.env[name]) return process.env[name];
  const file = path.join(APP, '.env.local');
  if (!fs.existsSync(file)) return undefined;
  const line = fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .find((l) => l.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim() : undefined;
}

const langs = process.argv.slice(2).filter((l) => /^[a-z]{2}$/.test(l));
if (langs.length === 0) {
  console.error('usage: node scripts/build-exercise-locale-overlays.mjs <lang> [<lang> ...]');
  process.exit(1);
}
const url = env('VITE_SUPABASE_URL');
const key = env('VITE_SUPABASE_ANON_KEY');
if (!url || !key) {
  console.error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY not set');
  process.exit(1);
}

const columns = ['slug', ...langs.map((l) => `setup_notes_${l}`)].join(',');
const rows = [];
for (let from = 0; ; from += 1000) {
  const res = await fetch(
    `${url}/rest/v1/exercises?select=${columns}&status=eq.published&order=slug`,
    {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Range: `${from}-${from + 999}`,
      },
    },
  );
  if (!res.ok) {
    console.error(`Supabase ${res.status}: ${await res.text()}`);
    process.exit(1);
  }
  const page = await res.json();
  rows.push(...page);
  if (page.length < 1000) break;
}

const bySlug = new Map(rows.map((r) => [r.slug, r]));
const bundle = JSON.parse(fs.readFileSync(BUNDLE, 'utf8'));

for (const lang of langs) {
  const overlay = {};
  for (const ex of bundle) {
    const notes = bySlug.get(ex.slug)?.[`setup_notes_${lang}`];
    if (typeof notes === 'string' && notes.trim()) overlay[ex.id] = { setupNotes: notes.trim() };
  }
  fs.writeFileSync(outFor(lang), JSON.stringify(overlay, null, 2) + '\n');
  console.log(`exercises.${lang}.json: ${Object.keys(overlay).length}/${bundle.length} rows`);
}
