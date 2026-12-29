// Shared by the web builds (demo:web, web:build): turns Expo's exported page into an installable
// web app for iPhone testers ("Add to Home Screen"). ADR 0024.
//
// - manifest.webmanifest, an Apple touch icon and Apple's standalone-app meta tags,
// - theme colours from the design tokens,
// - viewport-fit=cover so safe-area insets apply, a 100dvh layout, and inputs at least 16px so
//   Safari does not zoom into a field,
// - a service worker that caches only the app's own static, content-hashed files. It never caches
//   pages, API responses, photos or anything from another origin.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * From packages/design-tokens (WEB_COLORS.background, WEB_COLORS.theme). Copied, because this
 * script runs on plain Node; scripts/web-pwa.test.ts fails if they drift apart.
 */
export const WEB_COLORS = { background: '#FBF7EE', theme: '#1F3A2C' };

const root = join(import.meta.dirname, '..');
const icons = join(root, 'apps', 'mobile', 'assets', 'web');

/** Bumped when sw.js itself changes, so old caches are dropped. */
const SW_VERSION = 1;

export function serviceWorker(base) {
  return `// Wandering service worker (ADR 0024): static files only, never data.
const CACHE = 'wandering-static-v${SW_VERSION}';
const BASE = ${JSON.stringify(base)};
const STATIC = [BASE + '/_expo/static/', BASE + '/assets/', BASE + '/icons/'];
const FILES = [BASE + '/sql-wasm.wasm', BASE + '/maplibre-gl-worker.mjs', BASE + '/favicon.ico'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Only this site's own build files. Pages, the API, storage links and map tiles go to the network.
  if (url.origin !== self.location.origin || url.search) return;
  const isStatic = STATIC.some((p) => url.pathname.startsWith(p)) || FILES.includes(url.pathname);
  if (!isStatic) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    }),
  );
});
`;
}

export function manifest({ base, name, shortName, description }) {
  return {
    name,
    short_name: shortName,
    description,
    id: `${base}/`,
    start_url: `${base}/`,
    scope: `${base}/`,
    display: 'standalone',
    orientation: 'portrait',
    background_color: WEB_COLORS.background,
    theme_color: WEB_COLORS.theme,
    icons: [
      { src: `${base}/icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
      { src: `${base}/icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
      {
        src: `${base}/icons/icon-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

/** The extra <head> for iPhone/PWA, and the service worker registration. */
export function headTags({ base, shortName }) {
  return `
    <meta name="theme-color" content="${WEB_COLORS.theme}" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <meta name="apple-mobile-web-app-title" content="${shortName}" />
    <meta name="format-detection" content="telephone=no" />
    <link rel="manifest" href="${base}/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="${base}/icons/apple-touch-icon.png" />
    <style id="wandering-web">
      html, body { background-color: ${WEB_COLORS.background}; overscroll-behavior: none; }
      /* iOS Safari: 100% leaves the toolbar overlapping; dvh follows the visible viewport. */
      @supports (height: 100dvh) { html, body, #root { height: 100dvh; } }
      /* Safari zooms into any field under 16px. */
      input, textarea, select { font-size: max(16px, 1em) !important; }
      body { -webkit-text-size-adjust: 100%; -webkit-tap-highlight-color: transparent; }
    </style>
    <script>
      if ('serviceWorker' in navigator && location.protocol === 'https:') {
        addEventListener('load', () => {
          navigator.serviceWorker.register('${base}/sw.js', { scope: '${base}/' }).catch(() => {});
        });
      }
    </script>
`;
}

const VIEWPORT = /<meta name="viewport"[^>]*>/;

/** Adds the PWA files to `out` (the folder served at `base`) and patches its index.html. */
export function addPwa(out, { base, name, shortName, description, build, version }) {
  mkdirSync(join(out, 'icons'), { recursive: true });
  for (const f of ['apple-touch-icon.png', 'icon-192.png', 'icon-512.png'])
    copyFileSync(join(icons, f), join(out, 'icons', f));
  writeFileSync(
    join(out, 'manifest.webmanifest'),
    `${JSON.stringify(manifest({ base, name, shortName, description }), null, 2)}\n`,
  );
  writeFileSync(join(out, 'sw.js'), serviceWorker(base));
  // The open app compares this with its own build and offers to reload (features/beta/webUpdate.ts).
  if (build) writeFileSync(join(out, 'version.json'), `${JSON.stringify({ build, version })}\n`);

  const page = readFileSync(join(out, 'index.html'), 'utf8');
  if (!VIEWPORT.test(page)) throw new Error('index.html has no viewport meta tag to replace.');
  const patched = page
    .replace(
      VIEWPORT,
      '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />',
    )
    .replace('</head>', `${headTags({ base, shortName })}</head>`);
  writeFileSync(join(out, 'index.html'), patched);
  return patched;
}
