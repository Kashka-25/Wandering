/**
 * The site path the web build is served from, e.g. "/demos/wandering" for the hosted demo
 * (EXPO_PUBLIC_BASE_URL, also passed to Expo Router as experiments.baseUrl in app.config.js).
 * Empty for the phone app and for a web build served from the root.
 */
export const BASE_URL = (process.env.EXPO_PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');

/** Absolute URL of a file in public/ (workers and WebAssembly must be loaded by absolute URL). */
export function publicUrl(file: string): string {
  return new URL(`${BASE_URL}/${file}`, window.location.origin).href;
}
