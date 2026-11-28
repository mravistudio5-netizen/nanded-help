# Nanded.Help — Setup checklist

## What has been committed
- Cloudflare Pages configuration scaffold (`wrangler.toml`)
- D1 initial schema for businesses, categories, talukas, claims, bookings and audit log
- Public read-only directory API (`GET /api/businesses`)
- API health endpoint (`GET /api/health`)
- D1 catalog seed for 16 talukas and broad service categories
- CSV import template designed for Google Sheets editing

## Required Cloudflare account actions
These cannot be completed from the current GitHub connection:
1. Create a Cloudflare D1 database named `nanded-help-db`.
2. Copy its database ID into `wrangler.toml` in place of `REPLACE_WITH_CLOUDFLARE_D1_DATABASE_ID`.
3. Configure the Pages project D1 binding as `DB`.
4. Apply migrations:
   `npx wrangler d1 migrations apply nanded-help-db --remote`
5. Trigger a new Pages deployment and test `/api/health`.

## Google Sheets
Google Sheets is an optional editing tool, not the live database. Import `data/business-import-template.csv` into a Sheet, edit rows, export CSV, then use a secured admin importer once that is implemented. Never put customer booking data or secrets in the Sheet.

## Still not implemented
- Authentication / customer and provider accounts
- Secure provider claim and booking write APIs
- Admin UI and protected CRUD/import endpoint
- Payment, subscriptions, commission and notification integrations
- Existing homepage integration with the D1 directory API
- Live Cloudflare deployment verification
