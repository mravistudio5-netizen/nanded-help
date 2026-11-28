# Nanded.Help

Marathi-first business discovery and local services directory for Nanded district.

## Current repository status

This repository contains an existing static prototype plus the initial Cloudflare Pages Functions + D1 backend foundation.

- Public directory API: `GET /api/businesses`
- Health endpoint: `GET /api/health`
- D1 schema: `migrations/`
- Existing public pages: `index.html` and `directory.html`

**Important:** The live customer-facing booking and provider-registration flows are not yet connected to this backend. Do not treat the app as a production marketplace until the deployment and security checklist below is completed.

## Architecture

- **GitHub:** source control and deployment source.
- **Cloudflare Pages:** static website and Pages Functions API.
- **Cloudflare D1:** authoritative database for businesses, categories, talukas, claims, bookings and audit records.
- **Google Sheets:** optional offline data preparation/editing. Import/export CSV; do not use a publicly shared Sheet as the live database.
- **PWA:** existing manifest/service worker; cache strategy still needs production hardening.

D1 is the source of truth. Google Sheets should only be used to prepare/import public business directory data. Never put customer phone numbers, booking details, admin tokens, API keys or private provider documents in a public Sheet.

## Cloudflare setup

1. In Cloudflare Dashboard, open **Workers & Pages → Create → Pages → Connect to Git**.
2. Select `mravistudio5-netizen/nanded-help`, branch `main`, framework preset **None**.
3. Set **Build command** to empty (or `exit 0`) and **Build output directory** to `.` (repository root).
4. **Do not set the build/deploy command to `npx wrangler deploy`.** That command deploys a Worker script, not a Pages site, and causes the “Missing entry-point to Worker script or to assets directory” error. With Git integration, Cloudflare Pages builds and deploys the connected branch automatically.
5. If Cloudflare is showing a field labelled **Deploy command**, clear it for this Git-integrated Pages project. Do not use Worker deploy commands here.
6. Trigger a new deployment from **Workers & Pages → your Pages project → Deployments → Retry deployment**, or make a new commit to `main`.
7. Create a D1 database named `nanded-help-db`.
8. Replace the placeholder database ID in `wrangler.toml` with the actual D1 database ID. Keep the binding name exactly `DB`.
9. Apply migrations from the project root:
   ```bash
   npx wrangler d1 migrations apply nanded-help-db --remote
   ```
10. In the Pages project, open **Settings → Functions → D1 database bindings → Add binding**. Set Variable name to `DB` and choose `nanded-help-db`. Save and redeploy. Cloudflare documents this as a dashboard-supported binding configuration.
11. Deploy, then test:
   - `/api/health` should return `{"ok":true,"service":"nanded-help-api","database":"connected"}`
   - `/api/businesses` should return a JSON object with a `businesses` array.

The repository still contains a placeholder D1 database ID until the actual Cloudflare database ID is supplied. The API will return a configuration error until a real D1 database and binding are configured. If you create D1 only through the dashboard, bind it to Pages as described above; do not expect the placeholder ID to work.

## Local development

```bash
npm install --save-dev wrangler
npx wrangler pages dev .
``

## Google Sheets workflow

Google Drive / Google Sheets connection is not currently available to this project from the connected ChatGPT tools. Use the CSV template in `data/business-import-template.csv`:

1. Upload/import the CSV into Google Sheets.
2. Edit public business listing rows and retain source URL, source name, source checked date and verification status.
3. Download as CSV.
4. Validate and import through a future secured admin import screen / controlled migration process.

Do not publish a Sheet containing personal or private data. Public listings must be checked against their source and must not be labelled owner-verified without the owner's explicit confirmation.

## Data and trust rules

- `source_listed`: public online listing found; not owner verified.
- `official_directory_listed`: listed in an official government/institutional directory; not necessarily currently contact-checked.
- `contact_checked`: phone/contact was tested by the Nanded.Help team; record the date.
- `owner_verified`: owner/authorized representative confirmed control of the listing.
- `rejected` / `closed`: do not show in public search.

Do not fabricate businesses, phone numbers, ratings, addresses, or availability. Preserve source attribution and last-checked dates.

## Production blockers

Before accepting real bookings or provider claims, implement:
- Customer/provider authentication and role-based access control.
- Server-side booking and provider-claim endpoints with validation, abuse protection and audit logging.
- Admin dashboard and secure admin session (never expose admin secrets in frontend code).
- Consent, privacy policy, terms, data retention/deletion and grievance contact.
- Provider identity/ownership verification process.
- Booking notifications and cancellation/dispute process.
- Payment gateway, commission ledger and subscription billing only after legal, tax and operational review.
- Backups, monitoring, error logging, rate limiting, spam protection and security review.
- SEO metadata, sitemap, structured data, accessibility and mobile performance checks.

## Secrets

Never commit `.env`, Cloudflare API tokens, D1 credentials, admin tokens, service-role keys, OTP provider credentials or customer data. Store secrets only in Cloudflare Pages/Workers encrypted environment variables.
