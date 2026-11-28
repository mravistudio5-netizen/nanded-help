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
3. Set build command empty and build output directory to the repository root (`/` or `.`, depending on the dashboard UI).
4. Create a D1 database named `nanded-help-db`.
5. Update `wrangler.toml` with the D1 database ID shown by Cloudflare. Keep the binding name exactly `DB`.
6. Apply migrations from the project root:
   ```bash
   npx wrangler d1 migrations apply nanded-help-db --remote
   ```
7. In the Pages project settings, ensure the D1 binding is named `DB` and points to the same database. If Wrangler's Pages configuration is used, verify the Pages project is using this `wrangler.toml`.
8. Deploy, then test:
   - `/api/health` should return `{"ok":true,"service":"nanded-help-api","database":"connected"}`
   - `/api/businesses` should return a JSON object with a `businesses` array.

The repository currently has a placeholder D1 database ID. The API will return a configuration error until a real D1 database and binding are configured.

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
