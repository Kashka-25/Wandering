#!/usr/bin/env node
// Builds the hosted web demo: the real app, exported for the web, with the fictional traveller
// Rowan Avery seeded in the visitor's browser and no backend at all.
//
//   npm run demo:web     → apps/mobile/dist-demo/demos/wandering (static files, host as-is)
//
// .env files are ignored (EXPO_NO_DOTENV), so no server address or key can reach the bundle.
// The build fails if one does. Refresh the data first with npm run demo:seed && npm run demo:fixture.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const base = process.env.DEMO_BASE_URL ?? '/demos/wandering';
const out = join(root, 'apps', 'mobile', 'dist-demo', ...base.split('/').filter(Boolean));
rmSync(join(root, 'apps', 'mobile', 'dist-demo'), { recursive: true, force: true });

const env = {
  ...process.env,
  EXPO_NO_DOTENV: '1',
  EXPO_PUBLIC_DEMO: '1',
  EXPO_PUBLIC_BASE_URL: base,
};
delete env.EXPO_PUBLIC_SUPABASE_URL;
delete env.EXPO_PUBLIC_SUPABASE_KEY;
const r = spawnSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', out], {
  cwd: join(root, 'apps', 'mobile'),
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
if (r.status !== 0) process.exit(r.status ?? 1);

const jsDir = join(out, '_expo', 'static', 'js', 'web');
for (const f of readdirSync(jsDir)) {
  // A real project address or key (the library's own wildcard and prefix strings don't match).
  const code = readFileSync(join(jsDir, f), 'utf8');
  if (
    /https:\/\/[a-z0-9]{20}\.supabase\.co|sb_(publishable|secret)_[A-Za-z0-9_-]{16,}/.test(code)
  ) {
    throw new Error(`${f} contains a server address or key; the demo must have no backend.`);
  }
}
// Static hosts (GitHub Pages) answer only for files that exist. A copy of the app's page at each
// fixed route lets a refresh or shared link work there too; the app then routes in the browser.
const page = readFileSync(join(out, 'index.html'));
const routes = ['demo', 'atlas', 'social', 'plan', 'journal', 'profile', 'privacy', 'capture'];
for (const r of [...routes, 'place/new', 'moment/new', 'expedition/new', 'route/new', 'check-in']) {
  mkdirSync(join(out, ...r.split('/')), { recursive: true });
  writeFileSync(join(out, ...r.split('/'), 'index.html'), page);
}
writeFileSync(join(out, '404.html'), page);

console.log(`\nWeb demo ready in ${out} (served at ${base}/). Preview: npm run demo:serve`);
