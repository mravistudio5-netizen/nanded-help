# Nanded.Help — Implementation and launch checklist

## Implemented in repository
- [x] Cloudflare Worker + D1 API and migrations.
- [x] Public business directory, search, category and taluka filters.
- [x] Customer booking API and dealer inquiry dashboard.
- [x] Business registration with admin review.
- [x] Provider claim submission and admin review.
- [x] Dealer-specific access tokens, hashed at rest and revocable.
- [x] Admin API token protection and audit log.
- [x] D1 rate limiting on public write endpoints and authenticated admin/dealer APIs.
- [x] Privacy consent stored with booking, registration and claim records.
- [x] Privacy Policy and Terms pages (initial drafts).
- [x] CSV importer with phone or name/address duplicate detection.
- [x] Business profile, category and taluka SEO routes.
- [x] LocalBusiness structured data, dynamic sitemap and robots.txt.
- [x] PWA cache refresh for current pages and image assets.

## Required before public launch
- [x] Automated production smoke tests: Worker health, D1 connection, business API, sitemap, robots, policy pages, claim page, business profile route, consent/required-field guards and unauthenticated admin/dealer API guards.
- [x] Production API end-to-end test with synthetic records: registration approval/rejection, source-listed publication, owner claim approval, booking creation, dealer login and inquiry isolation/status update, dealer key revocation, CSV import, duplicate detection and invalid-row handling. Test records are automatically cleaned.
- [ ] Real-browser end-to-end UI testing on desktop/mobile; the API test does not verify visual interaction.
- [ ] Set/verify admin API token in GitHub Actions secret NANDED_ADMIN_TOKEN.
- [ ] Issue dealer keys only after the owner identity is independently verified; share keys privately.
- [ ] Add the official operator privacy contact email/phone to Privacy Policy and Terms.
- [ ] Decide and publish a clear data retention and deletion-request procedure.
- [ ] Obtain legal review of Privacy Policy and Terms under applicable Indian law.
- [ ] Test on actual Android/iOS devices and common mobile browsers; verify forms, keyboard, sticky elements, touch targets and horizontal overflow.
- [ ] Verify Core Web Vitals, accessibility and all contact links; automated smoke tests do not replace visual/browser QA.
- [ ] Verify domain ownership in Google Search Console and submit https://nanded.help/sitemap.xml.
- [ ] Confirm Cloudflare D1 backups/Time Travel and operational monitoring.

## Notes
- A GitHub Actions success confirms deployment steps, not complete end-to-end product QA.
- WhatsApp is customer-initiated Click-to-Chat; there is no automated WhatsApp API send.
- Payments, subscriptions and commission settlement are not implemented and are not assumed to be part of this free discovery/inquiry product.
- Never commit secrets, access tokens, customer personal data or identity documents.
