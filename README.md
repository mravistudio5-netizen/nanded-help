# Nanded.Help

Marathi-first business discovery and local services directory for Nanded district.

## Current implementation status

The repository now includes a Cloudflare Worker + D1 application with public directory, business registration, booking requests, provider claims, admin moderation, dealer inquiry dashboard, Click-to-Chat contact links and server-rendered SEO pages.

### Implemented in code
- Public business directory API with category, taluka, type, search and slug filters.
- Public homepage, directory and service booking pages.
- Business registration with required Privacy Policy / Terms consent.
- Customer booking with required Privacy Policy consent.
- Provider listing claim submission with consent and admin review.
- D1 rate limiting for booking, registration, claims, admin and dealer API routes. Client IP identifiers are hashed before storage.
- Admin-protected business moderation, registration review, claim review, booking management, dealer access and CSV import with duplicate detection.
- Dealer-specific access keys stored as hashes; dealers can access only their own business inquiries.
- Customer-initiated WhatsApp Click-to-Chat. The customer reviews and sends the message; no WhatsApp Business API integration is required.
- Privacy Policy and Terms pages (initial drafts; operator contact and retention schedule still need final confirmation).
- Server-rendered business profile, category and taluka pages, structured LocalBusiness data, dynamic XML sitemap and robots.txt.
- PWA cache versioning for the latest assets and pages.

### Not yet launch-verified
- Automated production API and browser E2E passed on 2026-11-29 at commit `c60a1043b4e1a962936fa7cdb3c16be60b9d354a` (including booking, registration, claims, CSV import, dealer access, homepage category rendering, provider pagination/deep links, and 320px mobile overflow checks).
- Actual admin and dealer credentials must be configured/issued securely.
- Privacy contact email/phone, data retention schedule and legal review must be finalized.
- Google Search Console ownership verification and sitemap submission require account-owner action.
- Performance, accessibility and mobile device testing remain to be completed.
- No payment gateway, commission ledger or subscription billing has been added; those are separate future product decisions.

Never treat a successful GitHub commit as proof that every user flow has passed production testing. Check the latest GitHub Actions deployment and live API responses after each release.

## Fix for the current Cloudflare build log

The log line `Executing user deploy command: npx wrangler deploy` indicates a Workers Builds deploy-command field is being executed. The subsequent `Missing entry-point to Worker script or to assets directory` is caused by using the Worker deploy command for a Pages site.

Choose exactly one deployment mode:

### Option A — Recommended: Cloudflare Pages Git integration
- Create/connect the project under **Workers & Pages → Create application → Pages → Connect to Git**.
- Select repository `mravistudio5-netizen/nanded-help`, production branch `main`, framework preset `None`.
- Build command: leave blank.
- Build output directory: `.` (repository root).
- Root directory: repository root/default.
- Do not configure a Workers Builds deploy command. Pages Git integration deploys automatically after pushes.

### Option B — If you are intentionally keeping this under Workers Builds
In the project's **Builds → Build configuration**, replace the Deploy command `npx wrangler deploy` with:

```bash
npx wrangler pages deploy . --project-name=nanded-help
```

Keep the Pages project name exactly as the existing Pages project name. This path requires a Pages project named `nanded-help` to already exist and the build environment to have Cloudflare credentials. If you see a D1 config error because `wrangler.toml` still contains the placeholder ID, configure the real D1 database ID and binding before deploying.

Do not use `npx wrangler deploy` for this static Pages project. It attempts to deploy a Worker script.

Official Cloudflare docs:
- https://developers.cloudflare.com/pages/configuration/git-integration/
- https://developers.cloudflare.com/pages/configuration/build-configuration/
- https://developers.cloudflare.com/pages/get-started/direct-upload/
- https://developers.cloudflare.com/workers/ci-cd/builds/configuration/

## Cloudflare Pages — correct Git integration settings

The build log showed that Cloudflare ran `npx wrangler deploy`. This is the wrong command for a Cloudflare Pages project. It asks Wrangler to deploy a Worker script and results in **Missing entry-point to Worker script or to assets directory**.

For a Pages project connected to GitHub:

1. Open **Cloudflare Dashboard → Workers & Pages → nanded-help → Settings → Builds & deployments**.
2. Set production branch `main`, framework preset `None`, build command blank (or `exit 0` if required), build output directory `.` and root directory `/` (repository root).
3. Remove `npx wrangler deploy` from any custom build/deploy command field. Pages Git integration automatically deploys pushes to the connected branch.
4. Open **Deployments** and retry the latest production deployment, or push a new commit to `main`.

Official references:
- https://developers.cloudflare.com/pages/configuration/git-integration/
- https://developers.cloudflare.com/pages/functions/wrangler-configuration/

## Cloudflare D1 setup

The repository's `wrangler.toml` still contains a placeholder D1 database ID. It must be replaced with the real ID before running remote migrations using this Wrangler configuration.

1. Create D1 database `nanded-help-db` in Cloudflare.
2. Copy its Database ID and replace `REPLACE_WITH_CLOUDFLARE_D1_DATABASE_ID` in `wrangler.toml`.
3. In the Pages project open **Settings → Bindings → Add → D1 database**.
4. Set the variable name to exactly `DB`, choose the `nanded-help-db` database, save and redeploy.
5. Apply migrations with `npx wrangler d1 migrations apply nanded-help-db --remote`.

Do not run `npx wrangler deploy` for this Pages project.

Test after binding/migrations:
- `/api/health` should return `{"ok":true,"service":"nanded-help-api","database":"connected"}`.
- `/api/businesses` should return a JSON object containing a `businesses` array.

## Google Sheets workflow

Google Sheets is optional for preparing/importing public business data. Use `data/business-import-template.csv`: import it into Google Sheets, edit public business rows while retaining source name, source URL, source checked date and verification status, then download as CSV. Import only through a secured admin importer or validated migration process once implemented.

Do not put customer booking details, passwords, admin tokens, API keys or private provider documents in a public Sheet.

## Verification states

- `source_listed`: online public listing found; not owner verified.
- `official_directory_listed`: found in an official institution/government directory; not necessarily contact checked.
- `contact_checked`: contact information tested; record date and method.
- `owner_verified`: owner or authorized representative confirmed control of the listing.
- `rejected` / `closed`: not shown in public directory.

Never fabricate businesses, phone numbers, addresses, ratings or availability. Keep source attribution and last-checked date.

## Remaining production checks

Automated production API and browser E2E currently pass (including 320px mobile layout checks). Remaining launch work: configure and securely issue admin/dealer credentials; publish operator contact and data retention details; obtain legal review of privacy/terms; complete manual accessibility/performance checks on real devices; configure backups/monitoring; and submit the sitemap in Google Search Console. Payments, commissions and subscriptions are not part of the current free directory/inquiry scope.

## Secrets

Never commit Cloudflare API tokens, database secrets, admin tokens, OTP keys, service-role keys, customer data or `.env` files. Store secrets only in Cloudflare encrypted environment variables.
## Dealer Inquiry System

The dealer inquiry module is implemented in the Worker and D1:

- Dealer portal: `/dealer`
- Admin issues a dealer-specific access key from **Admin → Businesses → Create Dealer Login**. The business must be active and `owner_verified`.
- Share the generated key privately with the verified business owner. It is shown only once; generating another key revokes the previous active key.
- Dealer keys are stored as SHA-256 hashes in `dealer_access_tokens`, expire after 365 days, and can be revoked by issuing a replacement or using the admin revoke endpoint.
- Dealers can see and update only bookings belonging to their own `business_id`.
- Booking records remain in the existing `booking_requests` table. WhatsApp delivery attempts are recorded in `booking_notification_logs`.

### WhatsApp contact flow

- Listings with an explicitly provided `whatsapp` number show a WhatsApp Click-to-Chat link.
- The link opens the customer's WhatsApp app (or WhatsApp Web) with a prefilled Marathi message. The customer reviews and taps **Send**.
- A normal phone number is not assumed to be a WhatsApp number. If only `phone` exists, the directory shows **Call** instead.
- The existing `booking_requests` table, admin bookings view, and dealer dashboard remain available for customers who submit the website inquiry form.
- No WhatsApp Business Cloud API, message template, API token, or paid messaging integration is required for Click-to-Chat. Customer and dealer need internet access; the customer sends the message manually.
- The old `booking_notification_logs` table is retained for compatibility/history, but new booking requests no longer attempt automated WhatsApp delivery.
