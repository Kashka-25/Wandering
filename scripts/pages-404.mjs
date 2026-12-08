#!/usr/bin/env node
// Writes the root 404.html of a GitHub Pages site that hosts more than one web build (the demo and
// the web app, ADR 0019). Pages serves only that one 404 page, so it loads the right app's page for
// the path asked for, keeping the address, and the app then routes in the browser.
//
//   node scripts/pages-404.mjs <site dir> /Wandering/demo /Wandering/app
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function notFoundPage(bases) {
  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Wandering</title></head>
  <body>
    <p id="msg"></p>
    <script>
      (function () {
        var bases = ${JSON.stringify(bases)};
        var path = location.pathname;
        var base = bases.find(function (b) { return path === b || path.indexOf(b + '/') === 0; });
        if (!base) { document.getElementById('msg').textContent = 'Page not found.'; return; }
        fetch(base + '/index.html', { cache: 'no-cache' })
          .then(function (r) { if (!r.ok) throw new Error(); return r.text(); })
          .then(function (html) { document.open(); document.write(html); document.close(); })
          .catch(function () { location.replace(base + '/'); });
      })();
    </script>
  </body>
</html>
`;
}

if (process.argv[1]?.endsWith('pages-404.mjs')) {
  const [site, ...bases] = process.argv.slice(2);
  if (!site || bases.length === 0) {
    console.error('Usage: node scripts/pages-404.mjs <site dir> <base> [<base> …]');
    process.exit(1);
  }
  writeFileSync(join(site, '404.html'), notFoundPage(bases.map((b) => b.replace(/\/+$/, ''))));
  console.log(`Wrote ${join(site, '404.html')} for ${bases.join(', ')}`);
}
