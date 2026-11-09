#!/usr/bin/env node
// Seeds the fictional demo traveller "Rowan Avery" into the LOCAL Supabase stack, from scratch.
//
//   npm run demo:seed
//
// Running it again resets the demo: the old demo account (and, through cascades, all its data)
// is deleted first. It refuses to run against anything but a local stack, so it can never touch
// wandering-staging or real users. The demo account's password is generated on each run and
// written to supabase/.temp/demo-account.txt (git-ignored). The data itself lives in
// supabase/seed-demo/rowan-avery.sql, so a future web demo can load the same story.
import { execFileSync, execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const EMAIL = 'rowan.avery@wandering.test';
const SQL_FILE = join(root, 'supabase', 'seed-demo', 'rowan-avery.sql');

function localStatus() {
  let out;
  try {
    out = execSync('supabase status -o json', {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    throw new Error('Local Supabase is not running. Start it with: npm run db:start');
  }
  const status = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
  const key = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
  if (!status.API_URL || !key) throw new Error('supabase status reported no API URL or key.');
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(status.API_URL)) {
    throw new Error(
      `Refusing to seed ${status.API_URL}: demo data goes only into the local stack.`,
    );
  }
  return { url: status.API_URL, key };
}

function projectId() {
  const toml = readFileSync(join(root, 'supabase', 'config.toml'), 'utf8');
  const id = /^project_id\s*=\s*"([^"]+)"/m.exec(toml)?.[1];
  if (!id) throw new Error('No project_id in supabase/config.toml.');
  return id;
}

/** Runs SQL as postgres inside the local database container. */
function psql(sql, vars = {}) {
  const args = [
    'exec',
    '-i',
    `supabase_db_${projectId()}`,
    'psql',
    '-U',
    'postgres',
    '-d',
    'postgres',
  ];
  args.push('-v', 'ON_ERROR_STOP=1', '-q');
  for (const [k, v] of Object.entries(vars)) args.push('-v', `${k}=${v}`);
  return execFileSync('docker', args, { input: sql, encoding: 'utf8' });
}

const { url, key } = localStatus();

// 1. Remove the previous demo account; its places, Moments, expeditions and routes cascade with it.
psql(`delete from auth.users where email = '${EMAIL}';`);

// 2. Create the account through the normal sign-up, so its profile and settings are made as usual.
const password = `demo-${randomBytes(12).toString('base64url')}`;
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { data, error } = await client.auth.signUp({
  email: EMAIL,
  password,
  options: { data: { display_name: 'Rowan Avery', handle: 'rowan_wanders' } },
});
if (error || !data.user) throw new Error(`Sign-up failed: ${error?.message ?? 'no user'}`);

mkdirSync(join(root, 'supabase', '.temp'), { recursive: true });
writeFileSync(
  join(root, 'supabase', '.temp', 'demo-account.txt'),
  `Demo account for the LOCAL stack only (fictional traveller Rowan Avery).\nemail=${EMAIL}\npassword=${password}\nuser_id=${data.user.id}\n`,
);

// 3. Load the story.
const summary = psql(readFileSync(SQL_FILE, 'utf8'), { owner: data.user.id });
console.log(summary.trim());
console.log(`\nSeeded Rowan Avery (${EMAIL}). Sign-in details: supabase/.temp/demo-account.txt`);
