// Lists every English string the app translates: the first argument of t() and tk(), and both forms
// given to tn(). `node scripts/i18n-keys.mjs` prints them; scripts/i18n.test.ts checks the catalogs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SRC = path.join(here, '..', 'apps', 'mobile', 'src');

function files(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!['__tests__', 'catalogs'].includes(e.name)) files(p, out);
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

/** Map of English key → files that use it. Also returns calls whose text isn't a plain literal. */
export function extractKeys(root = SRC) {
  const keys = new Map();
  const dynamic = [];
  for (const file of files(root)) {
    const src = fs.readFileSync(file, 'utf8');
    if (!/\b(t|tn|tk)\(/.test(src)) continue;
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
    const rel = path.relative(root, file);
    const add = (node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        if (!keys.has(node.text)) keys.set(node.text, new Set());
        keys.get(node.text).add(rel);
      } else {
        const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
        dynamic.push(`${rel}:${line + 1}`);
      }
    };
    const visit = (node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const name = node.expression.text;
        if ((name === 't' || name === 'tk') && node.arguments[0]) add(node.arguments[0]);
        if (name === 'tn' && node.arguments.length >= 3) {
          add(node.arguments[1]);
          add(node.arguments[2]);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return { keys, dynamic };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { keys, dynamic } = extractKeys();
  for (const k of [...keys.keys()].sort()) console.log(JSON.stringify(k));
  console.error(
    `${keys.size} keys; ${dynamic.length} t() calls with computed text: ${dynamic.join(', ')}`,
  );
}
