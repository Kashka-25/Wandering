#!/usr/bin/env node
// Connects tester feedback to Cassidy's Notion Build Notes, once.
//
//   npm run notion:connect
//
// Reads NOTION_TOKEN from supabase/.env.notion.local (git-ignored; Cassidy creates it, see
// docs/release/FRIENDS_BETA.md) and stores it as a secret of the `feedback-to-notion` function on
// staging. The token is never printed. After this, every piece of feedback is filed in Build Notes
// (Project = Wandering, Source = Beta feedback, Status = New) as it's sent, and any sent before
// is filed the next time that person sends feedback.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const STAGING_REF = 'pbivqtcwutiuogpyimnj';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'supabase/.env.notion.local');

if (!existsSync(file)) {
  console.error('Create supabase/.env.notion.local with one line: NOTION_TOKEN=ntn_...');
  process.exit(1);
}
const line = readFileSync(file, 'utf8')
  .split(/\r?\n/)
  .find((l) => l.startsWith('NOTION_TOKEN='));
const token = line?.slice('NOTION_TOKEN='.length).trim() ?? '';
if (!/^(ntn_|secret_)[A-Za-z0-9]{20,}$/.test(token)) {
  console.error(
    'NOTION_TOKEN in supabase/.env.notion.local doesn’t look like a Notion secret (ntn_…).',
  );
  process.exit(1);
}

// Check the token can reach Build Notes before storing it.
const res = await fetch(
  'https://api.notion.com/v1/data_sources/7b064bad-ef21-4baf-86da-641d067224a2',
  {
    headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2025-09-03' },
  },
);
if (!res.ok) {
  console.error(
    res.status === 404 || res.status === 403
      ? 'The key works, but it can’t see Build Notes yet. In Notion: Build Notes → ⋯ → Connections → add your integration.'
      : `Notion didn’t accept the key (${res.status}). Copy the Internal Integration Secret again.`,
  );
  process.exit(1);
}

execFileSync(
  'npx',
  ['supabase', 'secrets', 'set', '--env-file', file, '--project-ref', STAGING_REF],
  { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' },
);
console.log('Connected: tester feedback now goes to Notion Build Notes (Project = Wandering).');
