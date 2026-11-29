-- Security, privacy consent and API abuse controls.
ALTER TABLE booking_requests ADD COLUMN privacy_consent_at TEXT;
ALTER TABLE booking_requests ADD COLUMN privacy_version TEXT;
ALTER TABLE business_registration_requests ADD COLUMN privacy_consent_at TEXT;
ALTER TABLE business_registration_requests ADD COLUMN privacy_version TEXT;
ALTER TABLE provider_claims ADD COLUMN privacy_consent_at TEXT;
ALTER TABLE provider_claims ADD COLUMN privacy_version TEXT;
CREATE TABLE IF NOT EXISTS api_rate_limits (
  key_hash TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  hits INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_api_rate_limits_window ON api_rate_limits(window_start);
