# ADR 0020 — App translations: English text as the key, the device's language by default

- **Status:** Proposed
- **Date:** 2026-12-06

## Context

Testers outside English-speaking countries want Wandering in their own language. The first three
are Portuguese (Brazil), Spanish (Latin America) and Hindi. The app had about 1,000 English strings
written straight into screens, helpers and error messages.

## Options

| Option | For | Against |
|---|---|---|
| **A. Own small `t()`; English text is the key** (chosen) | No new dependency or native module (no new phone build). Code stays readable. A missing translation shows English, never a blank or a key name. | Changing English wording changes the key, so the catalogs must follow (a test enforces it). |
| B. i18next / react-intl with id keys | Mature plural and format handling. | A new dependency; every string needs an invented id; more churn for the same result. |
| C. `expo-localization` for the device language | Exact device locale. | Native module: needs a new phone build. `Intl` and `navigator.languages` already give the language. |

## Decision

1. **`src/i18n`**: `t('English text', { name })` translates and fills `{placeholders}`;
   `tn(count, one, other)` picks the plural with each language's rule (Portuguese and Hindi treat 0
   as singular); `tk()` marks text in module constants and `translated()` reads such tables in the
   current language.
2. **Language**: the phone or browser language (`navigator.languages`, then `Intl`), matched to
   en, pt-BR, es-419 or hi, otherwise English. **Profile → Language** overrides it. The choice is a
   language code only (not personal data): SecureStore on phones, `localStorage` on the web, and it
   stays after sign-out like a device setting.
3. **Switching** re-renders every screen (the app shell is keyed by language). Data providers sit
   above that key, so an unsynced web change is never dropped by a language switch.
4. **Dates, times and numbers** use `Intl` with the chosen language; English keeps the device's own
   English (en-GB, en-AU…), as before.
5. **Catalogs** are JSON (`src/i18n/catalogs/<lang>.json`). `scripts/i18n-keys.mjs` lists every
   string the code translates; `scripts/i18n.test.ts` fails when a catalog misses one, keeps a
   stale one, or drops a placeholder.
6. **The welcome page** (`web/welcome/index.html`) follows the browser language too, with
   `?lang=` links in the footer.
7. Devanagari uses the system font as a fallback (Inter and Fraunces have no Devanagari glyphs).

## Consequences

- Translations were machine-made and should be reviewed by native speakers. Profile says so and
  points to Send feedback.
- New UI text must be wrapped in `t()` and added to the three catalogs, or the test fails.
- Not translated yet: server-sent text (auth emails, Notion titles), Android notification channel
  names set at install, and user content (place names, Moments).
