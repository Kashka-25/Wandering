#!/usr/bin/env node
// Puts the Android test app where friends can download it, and prints the link.
//
//   node scripts/publish-test-app.mjs link     # just print (and remember) the link
//   node scripts/publish-test-app.mjs upload [--notes "What's new"]
//                                              # upload the latest release build to that link, and
//                                              # tell installed apps it's ready (update notice)
// Bump expo.version and expo.android.versionCode in apps/mobile/app.json before each build, or
// installed apps won't see it as newer.
//
// The link is fixed (a long random path in staging's public `downloads` bucket, kept in
// supabase/.temp/test-app-path, git-ignored), so the same link always gives the newest build.
// The upload uses staging's secret key from the Supabase CLI; it is never printed or stored.
import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const STAGING_REF = 'pbivqtcwutiuogpyimnj';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pathFile = join(root, 'supabase/.temp/test-app-path');
const apk = join(root, 'apps/mobile/android/app/build/outputs/apk/release/app-release.apk');

function linkPath() {
  if (existsSync(pathFile)) return readFileSync(pathFile, 'utf8').trim();
  const path = `wandering-${randomBytes(12).toString('hex')}/Wandering.apk`;
  mkdirSync(dirname(pathFile), { recursive: true });
  writeFileSync(pathFile, path);
  return path;
}

const path = linkPath();
const url = `https://${STAGING_REF}.supabase.co/storage/v1/object/public/downloads/${path}`;

// The invite message in the app carries the link (EXPO_PUBLIC_BETA_URL in apps/mobile/.env.local).
const envFile = join(root, 'apps/mobile/.env.local');
if (existsSync(envFile)) {
  const env = readFileSync(envFile, 'utf8')
    .split('\n')
    .filter((l) => !l.startsWith('EXPO_PUBLIC_BETA_URL='))
    .join('\n')
    .trimEnd();
  writeFileSync(envFile, `${env}\nEXPO_PUBLIC_BETA_URL=${url}\n`);
}

if (process.argv[2] === 'upload') {
  if (!existsSync(apk)) {
    console.error(`No release build at ${apk}. Build it first.`);
    process.exit(1);
  }
  let secret;
  try {
    const out = execSync(
      `supabase projects api-keys --project-ref ${STAGING_REF} -o json --reveal`,
      {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    );
    const keys = JSON.parse(out.slice(out.indexOf('['), out.lastIndexOf(']') + 1));
    secret = (keys.find((k) => k.type === 'secret') ?? keys.find((k) => k.name === 'service_role'))
      ?.api_key;
  } catch {
    // handled below
  }
  if (!secret) {
    console.error('Could not read the staging secret key. Sign in with: supabase login');
    process.exit(1);
  }
  const res = await fetch(
    `https://${STAGING_REF}.supabase.co/storage/v1/object/downloads/${path}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secret}`,
        apikey: secret,
        'Content-Type': 'application/vnd.android.package-archive',
        'x-upsert': 'true',
        // Short cache, so friends get the newest build soon after an upload.
        'Cache-Control': 'max-age=60',
      },
      body: readFileSync(apk),
    },
  );
  if (!res.ok) {
    console.error(`Upload failed (${res.status}): ${await res.text()}`);
    process.exit(1);
  }
  console.log(`Uploaded ${(statSync(apk).size / 1048576).toFixed(1)} MB.`);

  // Tell installed apps a newer version is ready (app_releases; the in-app update notice reads it).
  const app = JSON.parse(readFileSync(join(root, 'apps/mobile/app.json'), 'utf8')).expo;
  const notesAt = process.argv.indexOf('--notes');
  const notes = notesAt > 0 ? (process.argv[notesAt + 1] ?? '').slice(0, 500) : null;
  const release = await fetch(`https://${STAGING_REF}.supabase.co/rest/v1/app_releases`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      apikey: secret,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify({
      platform: 'android',
      version_code: app.android.versionCode,
      version: app.version,
      // The version in the link stops a phone reusing an older cached download.
      url: `${url}?v=${app.android.versionCode}`,
      notes,
      published_at: new Date().toISOString(),
    }),
  });
  if (!release.ok) {
    console.error(
      `Uploaded, but the update notice wasn't set (${release.status}): ${await release.text()}`,
    );
    process.exit(1);
  }
  console.log(
    `Installed apps will offer version ${app.version} (build ${app.android.versionCode}).`,
  );
}
console.log(url);
