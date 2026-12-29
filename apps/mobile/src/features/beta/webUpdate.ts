import { BASE_URL } from '@/lib/publicUrl';

/**
 * Updates for the web app (iPhone testers, ADR 0024). A home-screen app can stay open in the
 * background for days and keep running the version it started with, so each build carries an id and
 * the site publishes the newest one in version.json (written by scripts/web-pwa.mjs).
 */
export const BUILD_ID = process.env.EXPO_PUBLIC_BUILD_ID ?? '';

/** The id and version of a newer build on the site, or null when this is it (or can't tell). */
export async function newerWebBuild(
  current = BUILD_ID,
  get: typeof fetch = fetch,
): Promise<{ build: string; version: string } | null> {
  if (!current) return null; // the demo and local development
  const res = await get(`${BASE_URL}/version.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) return null;
  const v = (await res.json()) as { build?: unknown; version?: unknown };
  if (typeof v.build !== 'string' || !v.build || v.build === current) return null;
  return { build: v.build, version: typeof v.version === 'string' ? v.version : '' };
}

/** Fetches the page past the browser's cache, then starts it again. The sign-in is kept. */
export async function reloadToNewest(): Promise<void> {
  await fetch(`${BASE_URL}/`, { cache: 'reload' }).catch(() => undefined);
  window.location.replace(`${BASE_URL}/`);
}
