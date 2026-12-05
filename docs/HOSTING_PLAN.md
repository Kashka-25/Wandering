# Wandering — Hosting plan

Status: **Stage 1 mostly done, 2026-11-05.** Each step that costs money or creates an account still needs the owner's go-ahead.

## Current state

| | |
|---|---|
| Organisation | **Wandering** (`iccjjlytpkyjnrtwheof`), **Pro** (upgraded by the owner on 2026-11-05) |
| Staging project | **wandering-staging**, ref `pbivqtcwutiuogpyimnj`, **Sydney (`ap-southeast-2`)**, `https://pbivqtcwutiuogpyimnj.supabase.co` |
| Database | All 5 migrations applied with `supabase db push`, including pg_cron and the hourly deletion purge |
| Auth settings | Pushed from `supabase/config.toml` with `supabase config push`: 10-character passwords, the `wandering://` redirect, 6-digit codes and the branded code email |
| Privacy tests | **All 122 pgTAP tests pass against staging.** `supabase db lint` reports no errors. |
| App | `npm run env:staging` points the app at staging. `npm run env:local` switches back. |
| Functions | `geocode` (place search proxy) and `media-cleanup` (removes deleted photos' files), deployed with `supabase functions deploy <name>` |
| Photo cleanup | **Needs one-time setup by the owner:** `node scripts/configure-media-cleanup.mjs pbivqtcwutiuogpyimnj`. It stores a shared secret for the function and in Vault. Until then deleted photos' files stay in storage. |
| Database password | Kept only in `supabase/.env.staging.local` (git-ignored) and the Supabase dashboard |

**Still open before anyone else signs up:**

1. **Email sender: Resend (chosen 2026-11-05). On hold until the product name is final (owner, 2026-11-05).** Until then, staging accepts password sign-up from anyone, but emailed codes reach only members of the Wandering Supabase organisation. Testers must not be added to the organisation, because that would give them dashboard access to everyone's data. Supabase's built-in email only delivers to the organisation's own team addresses, so sign-in codes to anyone else need Resend. The config is ready: `[remotes.staging.auth.email.smtp]` in `supabase/config.toml` applies only to staging. The local stack keeps Mailpit. Steps:
   - **Owner:** create a Resend account (Free: 3,000 emails a month, at most 100 a day; Pro $20/month removes the daily cap).
   - **Owner:** add and verify a sending domain in Resend. Resend's Supabase guide requires a verified domain. Verifying means adding the DNS records Resend shows at the domain's registrar. A subdomain such as `mail.yourdomain.com` keeps it separate from any other email.
   - **Owner:** create a Resend API key with "Sending access" only. Put it, and the sender address (e.g. `codes@mail.yourdomain.com`), in `supabase/.env.staging.local` as `RESEND_API_KEY=` and `WANDERING_SENDER_EMAIL=`. The file is git-ignored. Never paste the key in chat or commit it.
   - **Claude:** `supabase config push` (the key is sent to Supabase, stored hashed), then send a test code to the owner's address and check the rate limit (`auth.rate_limit.email_sent`).
2. **Email confirmation is off, by decision (owner, 2026-11-10).** People sign up with email and password and stay signed in on their phone. The trade-off (someone could sign up with an address that isn't theirs) is written up in `docs/release/DECISIONS.md`; confirmation can be switched on later in one setting.
3. Regions can't be changed in place. Moving means a new project and a backup and restore (Supabase "Migrating within Supabase").


## Web: demo and iPhone web app (ADR 0019, 5 Dec 2026)

| | |
|---|---|
| Demo | `npm run demo:web` (fictional Rowan Avery, no backend, no keys). Deployed by `.github/workflows/pages.yml` to `https://kashka-25.github.io/Wandering/demo/` on every push to `main`. |
| Web app | `npm run web:build` with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` (the staging **publishable** key; the build refuses a secret key). The same workflow deploys it to `https://kashka-25.github.io/Wandering/app/` once the repository variables `WEB_SUPABASE_URL` and `WEB_SUPABASE_KEY` are set. Preview locally with `npm run web:serve`. |
| Deep links | Each fixed route gets a copy of the page; `scripts/pages-404.mjs` writes a root `404.html` that loads the right app for any other path. A `_redirects` file is included for Cloudflare Pages. |
| Caching | The service worker caches only the site's own build files, never pages, API data, signed links, photos or tiles. |
| Auth | `[remotes.staging.auth]` in `supabase/config.toml` adds the web origin to `site_url` / `additional_redirect_urls`. Applied with `supabase config push` (not yet pushed). |

**Proposed host: GitHub Pages** (no new account; one site for both). Needs, by the owner:

1. Settings → Pages → Source: **GitHub Actions**. Pages for a private repository needs a paid GitHub
   plan (Pro, $4/month); the published site is public either way (it holds only the app's code and the
   publishable key, which are public by design).
2. Settings → Secrets and variables → Actions → **Variables**: `WEB_SUPABASE_URL` =
   `https://pbivqtcwutiuogpyimnj.supabase.co`, `WEB_SUPABASE_KEY` = the publishable key
   (`supabase projects api-keys --project-ref pbivqtcwutiuogpyimnj`).
3. `supabase config push` for the staging redirect URLs (Claude, on request).

**Alternative: Cloudflare Pages** (free, works with a private repo on GitHub's free plan, custom
headers). Needs a Cloudflare account (owner). The same `web:build` output works as-is (`_redirects`
included); its base path would be `/` (`WEB_BASE_URL=`), and the origin in `config.toml` changes.

## Why

The backend runs in Docker on one laptop. Only phones on the same Wi-Fi can reach it. It stops when the laptop sleeps, and nothing is backed up. Before anyone else uses Wandering, it needs a hosted Supabase project. The code doesn't change: the same migrations, privacy rules and tests apply, and the app gets a new address and key.

## What the account looks like today (checked 2026-11-05)

| | |
|---|---|
| Supabase organisation | **CommYOUnity**, Free plan |
| Projects in it | 1: **CommYOUnity** (YOU), `eu-west-1`, active |
| Cost of another free project there | $0 (Supabase's own cost check) |

Wandering must stay independent of YOU (PRODUCT_SPEC principle, ADR 0003). That's why this plan uses a **separate "Wandering" organisation** rather than a second project inside CommYOUnity. A separate organisation gets its own:

- billing
- plan
- team members
- path to being handed over or sold without touching YOU

Upgrading CommYOUnity to Pro would also change how YOU is billed.

## Supabase plans (supabase.com/pricing, read 2026-11-05)

| | Free | Pro |
|---|---|---|
| Price | $0 | from $25/month per organisation, which includes one Micro project (1 GB RAM) |
| Database | 500 MB | 8 GB, then $0.125/GB |
| Monthly active users | 50,000 | 100,000, then $0.00325 each |
| File storage | 1 GB | 100 GB |
| Data out (egress) | 5 GB | 250 GB, then $0.09/GB |
| Pauses when idle | **after 1 week of inactivity** | never |
| Backups | **none** | daily, kept 7 days. Point-in-time recovery costs $100/month extra. |
| Spend cap | — | on by default, so the bill cannot run away |

On Pro, the plan's $10 monthly compute credit covers one Micro project, so staging adds nothing beyond the $25 base. A second project (production) adds about $10 a month.

Free is fine for the developer and a few testers. It is **not** fine for real users, because it pauses, has no backups and allows only 5 GB of data out. Photos and Stories (Phases 2 and 4) will use up that 5 GB quickly.

## The plan

### Stage 1: Staging, free (now)

1. **Owner:** create a Supabase organisation named "Wandering" in the dashboard (about a minute). Organisations can't be created through Claude's tools, and account creation is the owner's step.
2. **Claude:** create the project `wandering-staging` in that organisation. The region is `eu-west-2` (London) or `eu-west-1` (Ireland), next to the owner. A cost check runs first and must show $0.
3. **Claude:** link the CLI and apply the migrations (`supabase db push`), including pg_cron, which hosted Supabase supports. Then apply the auth settings in `supabase/config.toml` (password length, the `wandering://` redirect, the sign-in code email) with `supabase config push`.
4. **Owner:** set up an email sender. Supabase's built-in email is for trying things out only. It is heavily rate-limited, and on current projects it may only deliver to the project team's own addresses. Sign-up codes for anyone else need a proper sender (Resend, Postmark or Amazon SES). They have free tiers at low volume, and most want a domain they can verify. Claude then wires it into `[auth.email.smtp]`. The key goes in the dashboard or a git-ignored env file, never in git.
5. **Claude:** run the privacy tests against staging. They use throwaway users inside a rolled-back transaction, so nothing is left behind. Then sign up through the app pointed at staging.
6. **Claude:** add a `staging` environment to the app (`npm run env:staging`), so a phone works from anywhere and not only on home Wi-Fi.

Result: you and a few testers can use Wandering from anywhere. Cost: $0, plus a domain if the email provider needs one.

### Stage 2: Production, Pro (before opening to the public)

1. **Owner:** upgrade the Wandering organisation to Pro: $25/month with the spend cap left on.
2. **Claude:** create `wandering-prod`, push the same migrations, and copy the auth and email settings. Staging stays on Free for testing changes first.
3. **Claude:** add a GitHub Action that applies migrations to staging on merge to `main`, and to production only on a tagged release. It runs the privacy tests first.
4. Turn on the dashboard's security and performance advisors, set up uptime alerts, and write a short restore drill (test restoring a backup once).

### What else "many people" needs (later phases, not hosting)

- **Map tiles:** OpenFreeMap has no limits, but it is a free service with no SLA. Under heavy use, either self-host its tiles or switch to MapTiler (one setting, ADR 0004).
- **Photos and Stories:** storage and egress grow with media. Images are compressed on the phone before upload (Phase 2).
- **Android release:** Play Store listing, privacy policy page and data-safety form. Background-location review applies in Phase 3.
- **Realtime at scale:** see the ADR 0003 consequences (broadcast fan-out if needed).

## Decisions for the owner

1. Create the separate **Wandering** organisation? (Recommended. The alternative is a free project inside CommYOUnity.)
2. Region: London or Ireland?
3. Email sender for sign-up codes, and whether you have a domain to send from.
4. When to move to Pro (Stage 2). Recommended: just before people outside your test group are invited.
