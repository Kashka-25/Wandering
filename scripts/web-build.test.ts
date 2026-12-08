import { describe, expect, it } from 'vitest';
import { lightTheme, palette } from '../packages/design-tokens/src/tokens';
// @ts-expect-error plain JavaScript build scripts
import { checkServer, staticRoutes } from './build-web-app.mjs';
// @ts-expect-error plain JavaScript build scripts
import { notFoundPage } from './pages-404.mjs';
// @ts-expect-error plain JavaScript build scripts
import { headTags, manifest, serviceWorker, WEB_COLORS } from './web-pwa.mjs';

/** The web builds for iPhone testers (ADR 0019). */
describe('web app build', () => {
  it('takes only a hosted address and a publishable key', () => {
    const url = 'https://pbivqtcwutiuogpyimnj.supabase.co';
    expect(() => checkServer(url, 'sb_publishable_abcdefghijklmnop')).not.toThrow();
    expect(() => checkServer(url, 'sb_secret_abcdefghijklmnop')).toThrow(/secret/);
    expect(() => checkServer('http://127.0.0.1:54321', 'sb_publishable_x')).toThrow();
    expect(() => checkServer(url, '')).toThrow();
    const jwt = (role: string) =>
      `x.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.y`;
    expect(() => checkServer(url, jwt('anon'))).not.toThrow();
    expect(() => checkServer(url, jwt('service_role'))).toThrow(/secret/);
  });

  it('copies the page to every fixed route, leaving groups and dynamic routes out', () => {
    const routes: string[] = staticRoutes();
    expect(routes).toEqual(expect.arrayContaining(['atlas', 'sign-in', 'place/new', 'friends']));
    expect(routes.some((r) => /[[\]()+]|_layout|index/.test(r))).toBe(false);
  });
});

describe('installable web app', () => {
  it('uses the design tokens’ colours', () => {
    expect(WEB_COLORS).toEqual({ background: lightTheme.background, theme: palette.forest[700] });
  });

  it('describes a standalone app under its own path', () => {
    const m = manifest({ base: '/Wandering/app', name: 'Wandering', shortName: 'Wandering' });
    expect(m).toMatchObject({ display: 'standalone', scope: '/Wandering/app/' });
    expect(m.icons.map((i: { src: string }) => i.src)).toContain(
      '/Wandering/app/icons/icon-512.png',
    );
  });

  it('adds the iPhone home-screen tags and layout fixes', () => {
    const head = headTags({ base: '/Wandering/app', shortName: 'Wandering' });
    expect(head).toContain('apple-mobile-web-app-capable');
    expect(head).toContain('/Wandering/app/icons/apple-touch-icon.png');
    expect(head).toContain('100dvh');
    expect(head).toMatch(/input, textarea, select \{ font-size: max\(16px/);
  });

  it('caches only the site’s own static files, never data', () => {
    const sw = serviceWorker('/Wandering/app');
    expect(sw).toContain('url.origin !== self.location.origin');
    expect(sw).toContain("req.method !== 'GET'");
    expect(sw).not.toMatch(/supabase|rest\/v1|storage\/v1/);
    // Pages are not cached: only build files under these prefixes.
    expect(sw).toContain("BASE + '/_expo/static/'");
  });

  it('routes a deep link on GitHub Pages to the right app', () => {
    const page = notFoundPage(['/Wandering/demo', '/Wandering/app']);
    expect(page).toContain('["/Wandering/demo","/Wandering/app"]');
    expect(page).toContain("fetch(base + '/index.html'");
  });
});
