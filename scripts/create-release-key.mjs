#!/usr/bin/env node
// Creates Wandering's Android upload key on this computer, once.
//
// The key goes to ~/.wandering/wandering-upload.jks and its passwords to ~/.gradle/gradle.properties,
// outside the repo. Back up both: losing the upload key means asking Google to reset it, and a new
// key can't install over an app signed with the old one.
//
//   node scripts/create-release-key.mjs
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const dir = join(homedir(), '.wandering');
const store = join(dir, 'wandering-upload.jks');
const gradleProps = join(homedir(), '.gradle', 'gradle.properties');

if (existsSync(store)) {
  console.log(`The upload key already exists: ${store}`);
  process.exit(0);
}

const javaHome = process.env.JAVA_HOME;
const keytool = javaHome ? join(javaHome, 'bin', 'keytool') : 'keytool';
const password = randomBytes(24).toString('base64url');

mkdirSync(dir, { recursive: true });
execFileSync(
  keytool,
  [
    '-genkeypair',
    '-v',
    '-storetype',
    'PKCS12',
    '-keystore',
    store,
    '-alias',
    'wandering-upload',
    '-keyalg',
    'RSA',
    '-keysize',
    '4096',
    '-validity',
    '10000',
    '-storepass',
    password,
    '-keypass',
    password,
    '-dname',
    'CN=Wandering, O=Wandering, C=AU',
  ],
  { stdio: 'ignore' },
);

mkdirSync(join(homedir(), '.gradle'), { recursive: true });
const existing = existsSync(gradleProps) ? readFileSync(gradleProps, 'utf8') : '';
if (!existing.includes('WANDERING_UPLOAD_STORE_FILE')) {
  appendFileSync(
    gradleProps,
    [
      '',
      '# Wandering upload key (scripts/create-release-key.mjs). Keep private; back up with the .jks.',
      `WANDERING_UPLOAD_STORE_FILE=${store.replaceAll('\\', '/')}`,
      `WANDERING_UPLOAD_STORE_PASSWORD=${password}`,
      'WANDERING_UPLOAD_KEY_ALIAS=wandering-upload',
      `WANDERING_UPLOAD_KEY_PASSWORD=${password}`,
      '',
    ].join('\n'),
  );
}
console.log(`Created the upload key: ${store}`);
console.log(`Its passwords are in ${gradleProps}. Back up both files somewhere safe.`);
