# Nanded Help
Marathi-first responsive PWA prototype for local services discovery in Nanded district.

## Included
- Service categories, search and location filters
- Booking request form with client-side checks
- Provider registration form
- PWA manifest and basic service worker
- Sample cards marked as preview, not verified providers

## Important: prototype only
Booking and provider registrations are stored in the visitor's browser via localStorage. They are **not** sent to a server, shared between users, or visible to an administrator. Sample listings are not real/verified businesses. There is no production authentication, shared database, admin approval workflow, payments, subscriptions, commissions, SMS, or WhatsApp. Do not collect real customer data or accept real bookings until a secure backend is connected.

## Local run
Open index.html, or serve this directory with `npx serve .` to test PWA features.

## Cloudflare Pages deployment
1. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git.
2. Choose `mravistudio5-netizen/nanded-help`, branch `main`.
3. Framework preset: None. Build command: leave empty. Build output directory: project root (`/` or `.`, as accepted by the dashboard).
4. Deploy and verify the build log and live URL.

## Before production
Add a managed backend such as Supabase Auth + Postgres; implement role-based access control, Row Level Security, server-side booking transitions, provider verification, audit logs, privacy/terms, cancellation/refund process, backups, and abuse controls. Never put service-role keys or secrets in this public repository.

No license has been selected; all rights reserved by default.