#!/usr/bin/env node
/**
 * Writes the Celestial Atlas interpretations as a readable document for review (e.g. by an
 * astrologer): docs/celestial/INTERPRETATIONS.md.
 *
 *   node --experimental-strip-types scripts/export-interpretations.mjs
 *
 * The source of truth stays packages/celestial/src/interpretations.ts: edit there, then re-run.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { URL, fileURLToPath } from 'node:url';

const src = await import('../packages/celestial/src/interpretations.ts');
const { BODY_NAMES, ANGLE_NAMES, CELESTIAL_BODIES, ANGLES } =
  await import('../packages/celestial/src/bodies.ts');

const lines = [
  '# Celestial Atlas interpretations',
  '',
  `*Version ${src.INTERPRETATIONS_VERSION}. Generated from \`packages/celestial/src/interpretations.ts\` by`,
  '`scripts/export-interpretations.mjs`; edit the source, not this file.*',
  '',
  'Drafted for Wandering, for review by an astrologer before release. Voice: reflective, warm, never',
  'fatalistic. No line is good or bad. Each entry has a one-line summary, a reflection, a question to',
  'sit with, and the themes it leans towards (shown in the app as words, never scores).',
  '',
  `> ${src.DISCLAIMER}`,
  '',
  '## The angles',
  '',
  ...ANGLES.map((a) => `- **${a} (${ANGLE_NAMES[a]})**: ${src.ANGLE_MEANINGS[a]}`),
  '',
];
for (const b of CELESTIAL_BODIES) {
  lines.push(`## ${BODY_NAMES[b]}`, '', `*${src.BODY_ESSENCES[b]}*`, '');
  for (const a of ANGLES) {
    const i = src.INTERPRETATIONS[b][a];
    lines.push(
      `### ${BODY_NAMES[b]} ${a} (${ANGLE_NAMES[a]})`,
      '',
      `**${i.summary}**`,
      '',
      i.reflection,
      '',
      `*${i.invitation}*`,
      '',
      `Themes: ${i.themes.join(', ')}`,
      '',
      'Reviewer notes:',
      '',
    );
  }
}

const out = fileURLToPath(new URL('../docs/celestial/INTERPRETATIONS.md', import.meta.url));
mkdirSync(fileURLToPath(new URL('../docs/celestial/', import.meta.url)), { recursive: true });
writeFileSync(out, lines.join('\n'));
console.log(`Wrote ${out}`);
