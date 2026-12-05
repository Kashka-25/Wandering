#!/usr/bin/env node
// Serves apps/mobile/dist-demo like a static host would: the demo at /demos/wandering/, with
// unknown paths falling back to its index.html (as a GitHub Pages 404.html copy would).
// With --web (npm run web:serve) it serves the web app from apps/mobile/dist-web instead, at
// WEB_BASE_URL (default /Wandering/app) on port 4322.
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { URL } from 'node:url';

const web = process.argv.includes('--web');
const root = join(import.meta.dirname, '..', 'apps', 'mobile', web ? 'dist-web' : 'dist-demo');
const base = (
  web
    ? (process.env.WEB_BASE_URL ?? '/Wandering/app')
    : (process.env.DEMO_BASE_URL ?? '/demos/wandering')
).replace(/\/+$/, '');
// Same as the build: where the files sit inside the dist folder (a GitHub Pages build puts them in
// "demo" or "app").
const outDir = `/${((web ? process.env.WEB_OUT_DIR : process.env.DEMO_OUT_DIR) ?? base).split('/').filter(Boolean).join('/')}`;
const port = Number(process.env.PORT ?? (web ? 4322 : 4321));
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json',
};

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  if (path === '/') {
    res.writeHead(302, { location: `${base}/` });
    return res.end();
  }
  const local =
    path.startsWith(`${base}/`) || path === base ? outDir + path.slice(base.length) : path;
  let file = normalize(join(root, local));
  if (!file.startsWith(normalize(root))) {
    res.writeHead(403);
    return res.end();
  }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    await stat(file);
  } catch {
    if (!path.startsWith(base)) {
      res.writeHead(404);
      return res.end('Not found');
    }
    file = join(root, ...outDir.split('/').filter(Boolean), 'index.html');
  }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  res.end(await readFile(file));
}).listen(port, () =>
  console.log(`Wandering ${web ? 'web app' : 'demo'}: http://localhost:${port}${base}/`),
);
