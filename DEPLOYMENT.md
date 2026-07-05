# Mohalla Connect — Deployment Runbook

This is the complete, step-by-step guide for taking this codebase from your machine to a live, publicly reachable production deployment. Everything in this document is a manual step **you** perform (account creation, clicking buttons in dashboards, pasting credentials) — I cannot create accounts or spend money on your behalf. Where a step can be automated by me (git commits/pushes, config files), it's already done; this doc calls that out explicitly.

Target stack (chosen by you): **Railway** (app + Postgres/PostGIS + Redis, all in one project) + **Cloudflare R2** (media storage/CDN). Everything else (OTP SMS, push notifications, maps) is optional and the app runs in a safe "demo mode" without it.

---

## 0. What's already done for you

- ✅ Code is implemented per the tech spec: identity (OTP auth), feed (H3+PostGIS hybrid ranking/caching), business listings, society verification (3 methods), media uploads, i18n (11 languages fully translated, 22 scheduled languages represented in the language switcher).
- ✅ `git` repo initialized locally and pushed to `https://github.com/alvionixedge/Mohalla.git` (see §1 below for how this was authenticated).
- ✅ `Dockerfile`, `railway.json`, and `.github/workflows/ci.yml` are in the repo, ready for Railway to build from.
- ✅ `.env.example` documents every environment variable the app reads, with inline comments on what happens if you leave it blank (almost everything has a safe fallback — nothing is a hard blocker to first boot except the database in production).

What's **not** done (needs you): every account below, all payment/billing setup, DNS, and anything requiring a phone number, credit card, or identity verification.

---

## Part A — Pre-deployment: accounts you need to create

Do these first, in this order. Each has a free tier sufficient for testing; production traffic may require upgrading.

### A1. GitHub (done)
Already authenticated and pushed via GitHub CLI during this session, to `github.com/alvionixedge/Mohalla`. Nothing for you to do here unless you want to review the repo.

### A2. Railway account
1. Go to railway.com and sign up (GitHub OAuth login is easiest — it also simplifies repo linking in Part D).
2. Add a payment method under **Account Settings → Billing**. Railway's free "Trial" tier is time/usage limited; for anything beyond initial testing you'll need the **Hobby ($5/mo)** or **Pro** plan. Do this now so you don't hit a paywall mid-setup.

### A3. Cloudflare account (for R2 media storage)
1. Sign up at cloudflare.com.
2. You do **not** need a domain in Cloudflare to use R2 — R2 is available standalone under the dashboard's **R2 Object Storage** section. (You'll optionally add a domain later in Part H if you want a custom URL.)

### A4. Optional: MSG91 (real OTP SMS for India)
Only needed if you want real SMS instead of demo-mode OTP (which always uses code `123456` and never sends an SMS — fine for early testing, not for real users).
1. Sign up at msg91.com, complete their KYC (needed to send transactional SMS in India — this can take 1–2 business days for DLT registration, which is legally required for sending SMS to Indian numbers).
2. Create an OTP template in **OTP → Templates**. Note the `authkey` and `template_id`.

### A5. Optional: Firebase project (push notifications + alternate OTP)
Only needed for real device push notifications (alerts, lost & found) or if you prefer Firebase Phone Auth over MSG91/Twilio.
1. Go to console.firebase.google.com → **Add project**.
2. **Project Settings → Service accounts → Generate new private key** — downloads a JSON file. You'll need `project_id`, `client_email`, and `private_key` from it for FCM push (§E).
3. If also using Firebase Phone Auth: **Authentication → Sign-in method → enable Phone**, then **Project Settings → General** to get the web app config (`apiKey`, `authDomain`, etc.) — these are public client values, safe to expose.

### A6. Optional: Google Cloud project (Places search + Vision OCR)
Only needed for Google-quality place autocomplete (otherwise falls back to free OpenStreetMap Nominatim automatically) and automatic OCR pre-fill on society verification documents (otherwise documents still work, just go straight to manual committee review without extracted-text hints).
1. console.cloud.google.com → new project.
2. Enable **Places API**, **Geocoding API**, and (optionally) **Cloud Vision API**.
3. Create an API key under **APIs & Services → Credentials**. Restrict it (HTTP referrer or IP) before using in production — an unrestricted key is a billing risk.

### A7. Optional: a domain name
If you want `mohalla.in` or similar instead of the auto-generated `*.up.railway.app` URL. Buy from any registrar (Namecheap, GoDaddy, Cloudflare Registrar). Not needed to launch — Railway gives you a working HTTPS URL immediately.

---

## Part B — Cloudflare R2 setup (media storage)

1. Cloudflare dashboard → **R2 Object Storage** → **Create bucket**. Name it e.g. `mohalla-media`. Location hint: choose **Asia-Pacific (APAC)** if offered, for lower latency to Indian users.
2. **R2 → Manage API tokens → Create API token**. Permissions: **Object Read & Write**, scoped to the `mohalla-media` bucket only (least privilege). Save the generated **Access Key ID** and **Secret Access Key** — the secret is shown only once.
3. Note your **Account ID** (shown in the R2 dashboard sidebar / right panel).
4. Decide how the bucket will be publicly readable:
   - **Easiest**: R2 → your bucket → **Settings → Public Access → Allow Access**, which gives you an `https://pub-xxxxxxxx.r2.dev` URL. Use this as `R2_PUBLIC_BASE`.
   - **Better for production**: R2 → your bucket → **Settings → Custom Domains → Connect Domain**, pointing a subdomain like `cdn.yourdomain.com` at the bucket through Cloudflare's CDN (requires the domain to be on Cloudflare — see Part H). Use `https://cdn.yourdomain.com` as `R2_PUBLIC_BASE`.
5. You now have four values for later: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE`.

---

## Part C — Railway project setup

### C1. Create the project
1. Railway dashboard → **New Project → Deploy from GitHub repo**.
2. Authorize Railway's GitHub App if prompted, and select `alvionixedge/Mohalla`.
3. Railway detects the `Dockerfile` and `railway.json` automatically — accept the defaults. This becomes your **web** service.

### C2. Add PostGIS-enabled Postgres (important — do not use the plain "Postgres" plugin)
Railway's one-click "Add Database → PostgreSQL" template does **not** include the PostGIS extension, and `CREATE EXTENSION postgis;` will fail against it (the extension binary isn't in that image). Instead:
1. In your project, click **+ New → Template**, search for **PostGIS**, and deploy Railway's official **PostGIS** template (backed by the `postgis/postgis` Docker image with PostgreSQL + PostGIS + a persistent volume already configured). Alternatively deploy directly via `railway.com/deploy/postgis-spatial-database`.
2. This creates a service (call it `PostGIS` or similar) exposing a `DATABASE_URL`-style reference variable, e.g. `${{PostGIS.DATABASE_URL}}`.
3. On your **web** service → **Variables**, add:
   ```
   DATABASE_URL=${{PostGIS.DATABASE_URL}}
   ```
   (Use Railway's variable-reference picker — typing `${{` triggers autocomplete across services in the project.)

### C3. Add Redis
1. **+ New → Database → Add Redis**. Railway's standard Redis template is plain Redis — that's all we need (no extensions required).
2. On your **web** service → **Variables**, add:
   ```
   REDIS_URL=${{Redis.REDIS_URL}}
   ```

### C4. Set the remaining environment variables
On the **web** service → **Variables**, add everything relevant from `.env.example`. Minimum for a working production boot:
```
NODE_ENV=production
JWT_SECRET=<run: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))">
CORS_ORIGIN=https://<your-railway-app-url-or-custom-domain>
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET=mohalla-media
R2_PUBLIC_BASE=https://pub-xxxxxxxx.r2.dev
```
Add the optional blocks (MSG91/Twilio/Firebase/Google) only if you completed the matching step in Part A — leaving them blank keeps the app in its documented fallback/demo modes, which is fine for initial testing.

### C5. Run database migrations
Migrations are a one-off command, not something that should run automatically on every boot (safer — you control exactly when schema changes apply).
1. Install the Railway CLI locally: `npm install -g @railway/cli` (or `brew install railway`).
2. `railway login`, then `railway link` (select this project) from the repo directory.
3. `railway run npm run migrate` — this runs `server/db/migrate.js` against the linked service's `DATABASE_URL`, applying `server/db/migrations/0001_init.sql` and `0002_rls.sql`.
4. Re-run this same command after pulling any future migration file additions — the migration runner tracks what's already applied in a `schema_migrations` table, so it's always safe to re-run.

### C6. Add the background worker as a second service
BullMQ job processing (OCR retry, push fan-out) and feed cache pre-warming need a long-running worker process, separate from the request-handling web service.
1. In the same Railway project: **+ New → GitHub Repo**, select `alvionixedge/Mohalla` again (yes, the same repo — Railway supports multiple services from one repo with different start commands).
2. On this new service → **Settings → Deploy → Custom Start Command**, set: `node server/jobs/worker.js` (this overrides the Dockerfile's default `CMD`).
3. Give it the same `DATABASE_URL` and `REDIS_URL` variable references as the web service (Part C2/C3), plus any FCM/OCR-related vars from Part A5/A6 it needs to actually send pushes/run OCR retries.
4. Without this service, the app still works — see `server/jobs/queue.js` — jobs just run inline in the web process instead of as a proper background queue, which is fine for low traffic but won't survive a web-service restart mid-job and won't scale with request volume.

### C7. Trigger the first deploy
Railway auto-deploys on every push to `main` once connected (this is separate from the GitHub Actions CI in `.github/workflows/ci.yml`, which only lints/tests — it does not deploy). The initial connection in C1 should have already triggered a build; watch **Deployments** tab for build logs. A successful boot logs:
```
[boot] database connection OK
[boot] Mohalla Connect listening on :5050 (production)
```
4. Railway → your web service → **Settings → Networking → Generate Domain** gives you a public `https://<name>.up.railway.app` URL immediately (free, HTTPS included).

---

## Part D — Post-deployment verification checklist

Run through this against your live Railway URL (not localhost — per your instruction, all testing happens against the deployed environment):

1. **Health check**: `curl https://<your-app>.up.railway.app/healthz` → `{"ok":true,"env":"production"}`.
2. **Static site loads**: visit the URL in a browser — you should see the Mohalla Connect login screen.
3. **OTP login**: enter any phone number in E.164 format (e.g. `+919876543210`). If MSG91/Twilio/Firebase aren't configured, you're in demo mode — the code is always `123456` (also shown on-screen). Verify you land on the location-setup screen after entering it.
4. **Location**: allow browser geolocation (or search a locality) — confirm the feed loads (empty is expected on a fresh database).
5. **Post creation**: use the **+** composer to create an "Update" post. Confirm it appears in the feed.
6. **Business listing**: add a test business via the Business tab, confirm it appears and the "New to area" tab shows it.
7. **Society flow**: register a society, then (as the same user, since you're auto-admin) open **Manage** and confirm the admin panel loads with empty pending lists. Optionally create a second test account (different phone number) and try each of the 3 join methods.
8. **Language switcher**: change the header dropdown to Hindi/Tamil/etc. and confirm the UI text changes.
9. **Media upload**: attach a photo to a post; confirm it renders (this exercises the real R2 pre-signed upload path if configured, or the local fallback otherwise — check which by looking at the image URL: `/media/...` means local fallback, an R2/CDN domain means it's real).
10. **Logs**: Railway → **Observability/Logs** tab — confirm no repeating errors on each of the above actions.

---

## Part E — Optional integrations reference

These map directly to blocks in `.env.example`. All are safe to add later — nothing here blocks initial launch.

| Feature | Env vars | Without it |
|---|---|---|
| Real OTP SMS | `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`, `MSG91_SENDER` (or `TWILIO_*`) | Demo mode: code is always `123456`, no SMS sent |
| Firebase Phone Auth (alt. OTP) | `FIREBASE_*` | MSG91/Twilio path used instead, or demo mode |
| Push notifications (FCM) | `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` | Alerts/lost-found still post to the feed; no device push |
| Google Places search | `GOOGLE_MAPS_API_KEY` | Falls back to free OpenStreetMap Nominatim |
| Document OCR pre-fill | `GOOGLE_VISION_API_KEY` | Verification docs still upload; skip straight to manual committee review |

---

## Part F — Custom domain (optional)

1. Buy/own a domain, add it to Cloudflare (**Add a site**) if not already there — this also lets you reuse it for the R2 custom domain in Part B.
2. Railway → web service → **Settings → Networking → Custom Domain** → enter e.g. `app.yourdomain.com`. Railway shows you a CNAME target.
3. In Cloudflare DNS, add that CNAME record (proxy status: DNS-only or proxied — proxied gives you Cloudflare's CDN/WAF in front of Railway too, recommended).
4. Update `CORS_ORIGIN` on the web service to the new domain, redeploy.
5. Wait for DNS propagation (usually minutes, up to ~24h) then re-run the Part D checklist against the new domain.

---

## Part G — Ongoing operations

- **Deploys**: every `git push` to `main` auto-deploys on Railway. Since I pushed the initial commit for you, any further changes you (or I, in a future session) make and push will redeploy automatically — watch the **Deployments** tab.
- **Rolling back**: Railway → **Deployments** → pick a previous successful deploy → **Redeploy**. Do this immediately if a deploy breaks production; investigate after.
- **Database backups**: Railway's PostGIS template stores data on a persistent volume, but that is not the same as a backup. Set up scheduled backups: Railway → PostGIS service → **Backups** tab if available on your plan, or run `pg_dump` via the Railway CLI on a schedule (e.g. a GitHub Actions cron job that runs `railway run pg_dump ... | ` uploads to R2). Do this before you have real user data you can't afford to lose.
- **Scaling**: Railway lets you bump the web service's vertical resources (CPU/RAM) under **Settings → Resources**. The architecture (§4.1 of the tech spec — H3 cell cache collapsing, pre-warming, read replicas) is designed so a single dense neighborhood going viral degrades gracefully; if you outgrow a single Postgres instance, read replicas are the next lever, which the spec anticipates but which isn't wired up in this initial deployment.
- **Monitoring**: Railway's built-in **Observability** tab covers CPU/memory/logs out of the box. For anything beyond that (uptime alerts, error tracking), consider adding a free tier of an external service (e.g. UptimeRobot for a `/healthz` ping, or Sentry for error tracking) — not set up in this codebase yet.
- **Secrets rotation**: if you ever suspect a leaked credential (R2 keys, JWT secret, MSG91 key), rotate it directly in the relevant dashboard and update the Railway variable — do this immediately, don't wait.

---

## Part H — Data residency & compliance notes (DPDP Act 2023)

The tech spec calls for AWS/GCP **Mumbai (ap-south-1)** specifically for Indian data-residency compliance. Railway's regions are US/EU-based (Railway does not currently offer an India region), so **this deployment does not satisfy strict in-India data residency**. This is a real trade-off you accepted by choosing Railway for simplicity/cost over the spec's original AWS Mumbai recommendation. If DPDP compliance becomes a hard legal requirement (e.g. you're handling verified real user PII/documents at scale, not just testing), you'll want to revisit hosting on AWS/GCP Mumbai directly — flag this to counsel before a real production launch with real users' documents (society verification uploads are exactly the kind of sensitive PII the DPDP Act is aimed at).

Other things already handled in code, independent of hosting region:
- Verification documents live in a private storage path, never publicly listed (`server/lib/storage.js` `uploadPrivateDocument`/`signedReadUrl`).
- Refresh tokens and invite tokens are stored only as SHA-256 hashes, never in plaintext.
- `ON DELETE CASCADE` is used throughout the schema so deleting a user cleans up their data (right-to-erasure).
- Row-Level Security (`server/db/migrations/0002_rls.sql`) enforces society-post isolation at the database layer, not just in application code.

What's **not** yet implemented and would need addressing before a real launch: an actual account-deletion API endpoint (the cascade exists at the DB level, but there's no `DELETE /v1/users/me` route yet), a documented data-retention/auto-purge window for verification documents, and a privacy policy / consent flow for location collection.

---

## Troubleshooting

- **Build fails on Railway**: check the build logs tab; most common cause is a missing/misnamed env var referenced in `railway.json`'s healthcheck failing because the app can't reach Postgres — confirm `DATABASE_URL` is set and points at the PostGIS service, not a plain Postgres one.
- **`CREATE EXTENSION postgis` fails**: you're pointed at a non-PostGIS Postgres instance — see Part C2.
- **OTP always shows `123456` and you expected real SMS**: `MSG91_AUTH_KEY`/`TWILIO_ACCOUNT_SID`/`FIREBASE_API_KEY` are all unset on the web service — demo mode is automatic and silent by design (see `server/config.js` `otp.demoMode`).
- **Uploaded images 404 after a redeploy**: you're on the local-fallback storage path (no `R2_ACCOUNT_ID` set) — local uploads live on the container's ephemeral filesystem and do not survive a redeploy/restart. Configure R2 (Part B) before relying on uploads persisting.
- **401s in a loop from the browser**: usually a stale `refresh_token` in `localStorage` from an earlier deploy with a different `JWT_SECRET` (which invalidates all existing tokens). Clear site data / log out and back in.
