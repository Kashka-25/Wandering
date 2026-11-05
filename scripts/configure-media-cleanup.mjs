#!/usr/bin/env node
// One-time setup of photo-file cleanup for a hosted Supabase project (docs/HOSTING_PLAN.md).
//
//   node scripts/configure-media-cleanup.mjs <project-ref>
//
// It creates a random shared secret and stores it in two places, so pg_cron can call the
// media-cleanup Edge Function and nobody else can:
//   1. the function's environment  (supabase secrets set --env-file ...)
//   2. the database's Vault        (wandering_functions_url, wandering_media_cleanup_secret)
// The secret is never printed and never put on a command line: it goes through two temporary
// files that only this user can read, which are deleted at the end even if a step fails.
// Running it again replaces the secret in both places.
// Needs the Supabase CLI signed in and the project linked (supabase link).
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ref = process.argv[2];
if (!ref || !/^[a-z]{20}$/.test(ref)) {
  console.error('Usage: node scripts/configure-media-cleanup.mjs <project-ref>');
  process.exit(1);
}

/**
 * Runs the Supabase CLI. On Windows it is installed as a .cmd/.ps1 shim, which Node can only start
 * through the shell. Every argument here is a fixed word, the project ref (checked above) or a
 * temporary file path, so nothing secret or user-typed reaches the shell.
 */
function supabase(args) {
  const r = spawnSync('supabase', args, {
    shell: process.platform === 'win32',
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (r.error || r.status !== 0) {
    const detail = (r.stderr || r.error?.message || '')
      .split('\n')
      .filter(Boolean)
      .slice(-3)
      .join('\n');
    throw new Error(`supabase ${args[0]} ${args[1] ?? ''} failed:\n${detail}`);
  }
  return r.stdout;
}

/** A file path as one argument, even through the Windows shell (temp paths can contain spaces). */
const pathArg = (p) => (process.platform === 'win32' ? `"${p}"` : p);

const secret = randomBytes(32).toString('base64url');
const url = `https://${ref}.supabase.co/functions/v1`;
const dir = mkdtempSync(join(tmpdir(), 'wandering-'));
try {
  const envFile = join(dir, 'cleanup.env');
  writeFileSync(envFile, `MEDIA_CLEANUP_SECRET=${secret}\n`, { mode: 0o600 });
  supabase(['secrets', 'set', '--env-file', pathArg(envFile), '--project-ref', ref]);
  console.log('1/2 Stored the secret for the media-cleanup function.');

  const sqlFile = join(dir, 'vault.sql');
  writeFileSync(
    sqlFile,
    `delete from vault.secrets where name in ('wandering_functions_url', 'wandering_media_cleanup_secret');
select vault.create_secret('${url}', 'wandering_functions_url');
select vault.create_secret('${secret}', 'wandering_media_cleanup_secret');
`,
    { mode: 0o600 },
  );
  supabase(['db', 'query', '--linked', '--file', pathArg(sqlFile)]);
  console.log('2/2 Stored the function address and the secret in the database Vault.');
  console.log('Done. Cleanup now runs every 15 minutes.');
} catch (e) {
  console.error(`Setup did not finish: ${e.message}`);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
