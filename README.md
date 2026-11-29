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
- Privacy Policy and Terms pages include the published operator contact details; the data retention schedule and legal review remain outstanding.
- Server-rendered business profile, category and taluka pages, structured LocalBusiness data, dynamic XML sitemap and robots.txt.
- PWA cache versioning for the latest assets and pages.

### Not yet launch-verified
- Automated production API and browser E2E passed on 2026-11-29 at commit `c60a1043b4e1a962936fa7cdb3c16be60b9d354a` (including booking, registration, claims, CSV import, dealer access, homepage category rendering, provider pagination/deep links, and 320px mobile overflow checks).
- Actual admin and dealer credentials must be configured/issued securely.
- Operator contact email/phone are published in Privacy Policy and Terms; data retention schedule and legal review remain outstanding.
- Google Search Console ownership verification and sitemap submission require account-owner action.
- Performance, accessibility and mobile device testing remain to be completed.
- No payment gateway, commission ledger or subscription billing has been added; those are separate future product decisions.

Never treat a successful GitHub commit as proof that every user flow has passed production testing. Check the latest GitHub Actions deployment and live API responses after each release.

## Deployment architecture

Production deploys through GitHub Actions to **Cloudflare Workers with static assets and a D1 database**. The workflow in `.github/workflows/deploy-cloudflare.yml` installs Wrangler, provisions/finds the `nanded-help-db` D1 database, applies remote migrations, configures the optional admin API token when its GitHub secret is present, deploys with `npx wrangler deploy --config wrangler.toml`, and runs production smoke tests.

`wrangler.toml` defines the Worker entry point (`src/index.js`), static asset directory (`.`), `ASSETS` binding and D1 `DB` binding. The D1 ID placeholder in the repository file is replaced inside the deployment workflow before migrations and deploy; do not manually add a Pages D1 binding or use `wrangler pages deploy` for this architecture.

Required GitHub Actions secrets: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. `NANDED_ADMIN_TOKEN` is optional for deployment but required to unlock admin API access. Keep all secrets in GitHub/Cloudflare encrypted secret storage; never commit them.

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

Automated production API and browser E2E currently pass (including 320px mobile layout checks). Remaining launch work: configure and securely issue admin/dealer credentials; define and publish the data retention schedule; obtain legal review of privacy/terms; complete manual accessibility/performance checks on real devices; configure backups/monitoring; and submit the sitemap in Google Search Console. Payments, commissions and subscriptions are not part of the current free directory/inquiry scope.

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
