CREATE TABLE IF NOT EXISTS dealer_access_tokens (
 id TEXT PRIMARY KEY,business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,token_hash TEXT NOT NULL UNIQUE,active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,last_used_at TEXT,expires_at TEXT,revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_dealer_access_business ON dealer_access_tokens(business_id,active);
CREATE TABLE IF NOT EXISTS booking_notification_logs (
 id TEXT PRIMARY KEY,booking_id TEXT NOT NULL REFERENCES booking_requests(id) ON DELETE CASCADE,business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,channel TEXT NOT NULL CHECK(channel IN ('whatsapp')),status TEXT NOT NULL CHECK(status IN ('sent','failed','not_configured')),provider_message_id TEXT,error_message TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_booking_notifications_booking ON booking_notification_logs(booking_id,created_at);