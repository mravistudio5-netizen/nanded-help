# Nanded.Help — Manual End-to-End QA Plan

Use a controlled test listing and test phone numbers. Do not use real customer personal information. Record each result, timestamp, device/browser and any request reference ID. Remove test records after verification where deletion is supported.

## A. Business registration
1. Open /register.html on desktop and mobile.
2. Submit with required fields missing; browser must block submission.
3. Submit without Privacy Policy/Terms consent; browser must block submission.
4. Submit a valid test business with consent.
5. Confirm a success reference is shown and no listing is published immediately.
6. In Admin Dashboard, review the pending registration.
7. Approve & Publish; confirm the listing appears as Source Listed, not Owner Verified.
8. Reject a second test registration and confirm it is not published.

## B. Customer booking and dealer isolation
1. Select a controlled test business from /book.html.
2. Submit a booking without consent; browser must block submission.
3. Submit a valid booking with a test phone and consent.
4. Confirm the booking appears in Admin Dashboard.
5. Create/issue a dealer access key only for the controlled test listing.
6. Login at /dealer and confirm the inquiry appears for that listing.
7. Update the inquiry status and confirm the change persists.
8. Attempt to use a second test dealer key; it must not expose the first listing's inquiry.
9. Revoke the first key and confirm it no longer authenticates.

## C. Owner claim verification
1. Submit a claim for the controlled test listing using a test identity and consent.
2. Confirm the claim appears in Admin Dashboard as pending.
3. Reject a test claim and confirm the listing remains unverified.
4. For a separate controlled test, verify the owner evidence out-of-band before approving.
5. Confirm only the approved claim changes the listing to Owner Verified.

## D. CSV import
1. Download the provided CSV template.
2. Import one valid test row and confirm it is added as Source Listed.
3. Import the same row again; confirm it is counted as a duplicate.
4. Import malformed rows and confirm they are counted as invalid.
5. Confirm CSV import requires authenticated Admin access and records an audit entry.

## E. Mobile/browser QA
- Test current Chrome Android and Safari iOS, plus desktop Chrome.
- Check no horizontal page overflow at 320px, 360px, 390px and tablet widths.
- Verify tap targets, keyboard focus, screen-reader labels, reduced-motion preference.
- Verify booking, registration, claim, directory filters and Click-to-Chat.
- Check image loading, PWA cache refresh and back/forward navigation.
- Capture screenshots for visual defects; do not mark passed without real device/browser execution.

## F. Release acceptance
- [x] GitHub Actions deployment completed successfully.
- [x] Production smoke tests passed for health, D1, public API, sitemap, policy and claim pages, business profile route, required-field guards and unauthenticated admin/dealer guards.
- [x] API flows A–D passed with synthetic production records; temporary records are cleaned after each run.
- [ ] Real-browser UI testing for forms and navigation on desktop/mobile.
- [ ] Mobile/browser QA passed.
- [ ] Operator privacy contact and data-retention schedule published.
- [ ] Legal review completed.
- [ ] Google Search Console verified and sitemap submitted.
