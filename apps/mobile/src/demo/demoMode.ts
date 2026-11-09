import { BASE_URL } from '@/lib/publicUrl';

/**
 * True in the hosted web demo (EXPO_PUBLIC_DEMO=1 at build time): the fictional traveller Rowan
 * Avery is signed in, data lives only in the visitor's browser, and nothing is sent anywhere.
 */
export const IS_DEMO = process.env.EXPO_PUBLIC_DEMO === '1';

/**
 * "Back to Creative Universe". The demo is hosted at <site>/demos/wandering/, so the portfolio is
 * two levels up. EXPO_PUBLIC_DEMO_HOME_URL overrides it.
 */
export function demoHomeUrl(): string {
  if (process.env.EXPO_PUBLIC_DEMO_HOME_URL) return process.env.EXPO_PUBLIC_DEMO_HOME_URL;
  const site = BASE_URL.replace(/\/demos\/[^/]+$/, '');
  return new URL(`${site}/`, window.location.origin).href;
}
