#!/usr/bin/env node
// Smoke test of the web app on an iPhone 15 viewport (ADR 0019), against the LOCAL stack only:
// sign-in renders, a new local account signs up, the map loads, a place is added, and after a
// reload (empty in-memory database) the place comes back from the server.
//
//   npm run db:start
//   EXPO_PUBLIC_SUPABASE_URL=… EXPO_PUBLIC_SUPABASE_KEY=… WEB_ALLOW_LOCAL=1 npm run web:build
//   npm run web:serve &
//   node scripts/web-smoke.mjs [webkit|chromium] [screenshot dir]
//
// Never point it at staging: it creates an account.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices, webkit } = require('playwright');

const browserName = process.argv[2] ?? 'webkit';
const shots = process.argv[3] ?? 'web-smoke';
const appUrl = process.env.WEB_APP_URL ?? 'http://localhost:4322/Wandering/app/';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(appUrl))
  throw new Error('The smoke test signs up a new account: run it only against a local build.');
mkdirSync(shots, { recursive: true });

const browser = await (browserName === 'chromium' ? chromium : webkit).launch();
const context = await browser.newContext({
  ...devices['iPhone 15'],
  geolocation: { latitude: 38.7223, longitude: -9.1393 },
  permissions: ['geolocation'],
});
const page = await context.newPage();
const errors = [];
// Leaving a page cancels any request still running (here, a sync started by the previous page).
// WebKit reports that as "Fetch API cannot load … due to access control checks"; it is not a fault
// in the app. Every other page error fails the test.
const cancelledByNavigation = (m) => /due to access control checks\.?$/.test(m);
page.on('pageerror', (e) => {
  if (!cancelledByNavigation(e.message)) errors.push(e.message);
});
const shot = (name) => page.screenshot({ path: `${shots}/${name}.png` });
const step = (s) => console.log(`✓ ${s}`);
// The stack keeps earlier screens mounted underneath, so always act on the visible one.
const field = (label) =>
  page.getByRole('textbox', { name: label, exact: true }).filter({ visible: true });
const button = (label) =>
  page.getByRole('button', { name: label, exact: true }).filter({ visible: true });

await page.goto(appUrl);
await button('Sign in').waitFor();
await shot('1-sign-in');
step('sign-in screen renders');

await button('Create an account').click();
await page.waitForURL(/\/sign-up/);
const email = `smoke-${Date.now()}@wandering.test`;
await field('Your name').fill('Smoke Tester');
await field('Email').fill(email);
await field('Password').fill('correct-horse-battery');
await field('Confirm password').fill('correct-horse-battery');
await button('Create account').click();
await page.waitForURL(/\/atlas/, { timeout: 30_000 });
step(`signed up (${email}, local stack)`);

await page.locator('.maplibregl-canvas').waitFor({ timeout: 30_000 });
await page.waitForTimeout(2000);
await shot('2-atlas-map');
step('map loads');

const name = `Smoke place ${Date.now() % 100000}`;
await page.goto(`${appUrl}place/new?lat=38.7223&lng=-9.1393`);
await field('Name').fill(name);
await button('Save place').click();
await page.waitForURL(/\/atlas/, { timeout: 30_000 });
await page.waitForTimeout(3000); // the debounced sync sends it
await shot('3-place-added');
step('place added');

// A fresh page load: the in-memory database starts empty and must download the place again.
// The check-in screen lists your places near the position the browser reports.
await page.goto(`${appUrl}check-in`);
await button('Use my location').click();
await page.getByText(name).filter({ visible: true }).first().waitFor({ timeout: 30_000 });
await shot('4-after-reload');
step('browser location works, and after a reload the place re-syncs from the server');

await page.goto(`${appUrl}journey/automatic`);
await page.getByText('Android app only').waitFor();
await shot('5-android-only');
step('Android-only features explain themselves');

const manifest = await page.locator('link[rel="manifest"]').getAttribute('href');
if (!manifest?.endsWith('manifest.webmanifest')) throw new Error('No web manifest linked.');
step('web manifest linked');

await browser.close();
if (errors.length) {
  console.error('Page errors:', errors);
  process.exit(1);
}
console.log(`Smoke test passed in ${browserName}. Screenshots in ${shots}/`);
