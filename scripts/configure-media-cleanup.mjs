#!/usr/bin/env node
// One-time setup of photo-file cleanup for a hosted Supabase project (docs/HOSTING_PLAN.md).
//
//   node scripts/configure-media-cleanup.mjs <project-ref>
//
// It creates a random shared secret and stores it in two places, so pg_cron can call the
// media-cleanup Edge Function and nobody else can:
//   1. the function's environment  (supabase secrets set MEDIA_CLEANUP_SECRET=...)
//   2. the database's Vault        (wandering_functions_url, wandering_media_cleanup_secret)
// The secret is never printed. Running it again replaces the secret in both places.
// Needs the Supabase CLI signed in and the project linked (supabase link).
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const ref = process.argv[2];
if (!ref || !/^[a-z]{20}$/.test(ref)) {
  console.error('Usage: node scripts/configure-media-cleanup.mjs <project-ref>');
  process.exit(1);
}

const secret = randomBytes(32).toString('base64url');
const url = `https://${ref}.supabase.co/functions/v1`;
const run = (args) =>
  execFileSync('supabase', args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });

run(['secrets', 'set', `MEDIA_CLEANUP_SECRET=${secret}`, '--project-ref', ref]);
console.log('Stored the secret for the media-cleanup function.');

// Replace any earlier values, then store the current ones. The values only ever travel to the
// project's own database over the CLI's authenticated connection.
const sql = `
  delete from vault.secrets where name in ('wandering_functions_url', 'wandering_media_cleanup_secret');
  select vault.create_secret('${url}', 'wandering_functions_url');
  select vault.create_secret('${secret}', 'wandering_media_cleanup_secret');
`;
run(['db', 'query', '--linked', sql]);
console.log('Stored the function address and the secret in the database Vault.');
console.log('Cleanup now runs every 15 minutes. Check it with:');
console.log(
  `  supabase db query --linked "select private.request_media_cleanup(); select status_code from net._http_response order by id desc limit 1"`,
);
