// Copies MapLibre's web worker next to the web app (apps/mobile/public), because Metro does not
// bundle web workers. Runs after every install, so the worker always matches the installed library.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
let pkg;
try {
  pkg = require.resolve('maplibre-gl/package.json');
} catch {
  console.log('maplibre-gl is not installed; skipping the map worker copy.');
  process.exit(0);
}
const from = join(dirname(pkg), 'dist', 'maplibre-gl-worker.mjs');
const toDir = join(import.meta.dirname, '..', 'apps', 'mobile', 'public');
if (!existsSync(from)) throw new Error(`MapLibre worker not found at ${from}`);
mkdirSync(toDir, { recursive: true });
copyFileSync(from, join(toDir, 'maplibre-gl-worker.mjs'));
console.log('Copied the MapLibre web worker to apps/mobile/public.');
