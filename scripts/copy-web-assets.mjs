// Copies files the web build loads at runtime into apps/mobile/public, because Metro does not
// bundle them: MapLibre's web worker, and sql.js's WebAssembly SQLite (used only by the web demo).
// Runs after every install, so the copies always match the installed libraries.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const toDir = join(import.meta.dirname, '..', 'apps', 'mobile', 'public');
mkdirSync(toDir, { recursive: true });

function copy(pkgName, file, as) {
  let pkg;
  try {
    pkg = require.resolve(`${pkgName}/package.json`);
  } catch {
    console.log(`${pkgName} is not installed; skipping ${as}.`);
    return;
  }
  const from = join(dirname(pkg), 'dist', file);
  if (!existsSync(from)) throw new Error(`${file} not found at ${from}`);
  copyFileSync(from, join(toDir, as));
  console.log(`Copied ${as} to apps/mobile/public.`);
}

copy('maplibre-gl', 'maplibre-gl-worker.mjs', 'maplibre-gl-worker.mjs');
copy('sql.js', 'sql-wasm.wasm', 'sql-wasm.wasm');
