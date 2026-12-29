#!/usr/bin/env node
// Builds the web app for iPhone testers (ADR 0024): the real app, signed in with the tester's own
// account against a hosted Supabase project (wandering-staging), installable from Safari.
//
//   EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_… \
//   WEB_BASE_URL=/Wandering/app npm run web:build      → apps/mobile/dist-web/…
//
// Unlike the demo, the server address and *publishable* key come from the environment (never from
// .env files, which are ignored here). The build refuses a secret or service-role key, and a
// local-only address. WEB_OUT_DIR sets where the files go inside dist-web (default: the base path;
// a GitHub Pages project site sets the part after /<repo>/).
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { addPwa } from './web-pwa.mjs';

const root = join(import.meta.dirname, '..');
const app = join(root, 'apps', 'mobile');

export function checkServer(url, key) {
  if (!url || !key)
    throw new Error('Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY (publishable key).');
  // WEB_ALLOW_LOCAL=1 builds against the local stack (npm run db:start), for testing only.
  const local =
    process.env.WEB_ALLOW_LOCAL === '1' && /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(url);
  if (!local && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url))
    throw new Error(`${url} is not a hosted Supabase project address (https://<ref>.supabase.co).`);
  if (/^sb_secret_/.test(key) || /service_role/.test(decodeJwtRole(key) ?? ''))
    throw new Error('That is a secret key. The web app takes only the publishable key.');
  if (!/^sb_publishable_/.test(key) && decodeJwtRole(key) !== 'anon')
    throw new Error('The key must be the project’s publishable (anon) key.');
}

function decodeJwtRole(key) {
  const part = key.split('.')[1];
  if (!part) return null;
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')).role ?? null;
  } catch {
    return null;
  }
}

/**
 * Every fixed route in src/app as a URL path ("atlas", "place/new", …). Groups like "(tabs)" are
 * not part of the URL; dynamic routes ("[id]") are left to the 404 fallback.
 */
export function staticRoutes(appDir = join(app, 'src', 'app')) {
  const out = new Set();
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.tsx?$/.test(name)) continue;
      const segments = relative(appDir, full)
        .replace(/\.tsx?$/, '')
        .split(sep);
      if (segments.some((s) => s.startsWith('[') || s.startsWith('+') || s === '_layout')) continue;
      const path = segments.filter((s) => !/^\(.*\)$/.test(s) && s !== 'index').join('/');
      if (path) out.add(path);
    }
  };
  walk(appDir);
  return [...out].sort();
}

function main() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  checkServer(url, key);
  const base = (process.env.WEB_BASE_URL ?? '/Wandering/app').replace(/\/+$/, '');
  const dist = join(app, 'dist-web');
  const out = join(dist, ...(process.env.WEB_OUT_DIR ?? base).split('/').filter(Boolean));
  rmSync(dist, { recursive: true, force: true });

  // Tells an open home-screen app that a newer build is on the site.
  const git = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
  const build = (process.env.GITHUB_SHA ?? git.stdout?.trim() ?? '') || String(Date.now());
  const { version } = JSON.parse(readFileSync(join(app, 'app.json'), 'utf8')).expo;

  const env = {
    ...process.env,
    EXPO_NO_DOTENV: '1',
    EXPO_PUBLIC_BASE_URL: base,
    EXPO_PUBLIC_SUPABASE_URL: url,
    EXPO_PUBLIC_SUPABASE_KEY: key,
    EXPO_PUBLIC_BUILD_ID: build,
  };
  delete env.EXPO_PUBLIC_DEMO;
  const r = spawnSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', out], {
    cwd: app,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (r.status !== 0) process.exit(r.status ?? 1);

  const jsDir = join(out, '_expo', 'static', 'js', 'web');
  for (const f of readdirSync(jsDir)) {
    const code = readFileSync(join(jsDir, f), 'utf8');
    if (/sb_secret_[A-Za-z0-9_-]{16,}/.test(code))
      throw new Error(`${f} contains a secret key; the web app must never carry one.`);
  }

  const page = addPwa(out, {
    base,
    name: 'Wandering (test)',
    shortName: 'Wandering',
    description: 'A modern explorer’s atlas. Test version for friends.',
    build,
    version,
  });
  // Static hosts answer only for files that exist: a copy of the page at each fixed route lets a
  // refresh or a link work; dynamic routes use 404.html (GitHub Pages) or _redirects (Cloudflare).
  for (const route of staticRoutes()) {
    mkdirSync(join(out, ...route.split('/')), { recursive: true });
    writeFileSync(join(out, ...route.split('/'), 'index.html'), page);
  }
  writeFileSync(join(out, '404.html'), page);
  writeFileSync(join(out, '_redirects'), `${base || ''}/* ${base || ''}/index.html 200\n`);
  console.log(`\nWeb app ready in ${out} (served at ${base}/, server ${url}).`);
}

if (process.argv[1]?.endsWith('build-web-app.mjs')) main();
