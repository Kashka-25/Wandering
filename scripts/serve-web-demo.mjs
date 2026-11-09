#!/usr/bin/env node
// Serves apps/mobile/dist-demo like a static host would: the demo at /demos/wandering/, with
// unknown paths falling back to its index.html (as a GitHub Pages 404.html copy would).
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { URL } from 'node:url';

const root = join(import.meta.dirname, '..', 'apps', 'mobile', 'dist-demo');
const base = process.env.DEMO_BASE_URL ?? '/demos/wandering';
const port = Number(process.env.PORT ?? 4321);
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
};

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  if (path === '/') {
    res.writeHead(302, { location: `${base}/` });
    return res.end();
  }
  let file = normalize(join(root, path));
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
    file = join(root, ...base.split('/').filter(Boolean), 'index.html');
  }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  res.end(await readFile(file));
}).listen(port, () => console.log(`Wandering demo: http://localhost:${port}${base}/`));
