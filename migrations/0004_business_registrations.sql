CREATE TABLE IF NOT EXISTS business_registration_requests (
  id TEXT PRIMARY KEY,
  business_name TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories(id),
  business_type TEXT NOT NULL DEFAULT 'business' CHECK (business_type IN ('business','service')),
  service_name TEXT,
  phone TEXT NOT NULL,
  whatsapp TEXT,
  website TEXT,
  address TEXT NOT NULL,
  locality TEXT,
  taluka_id TEXT NOT NULL REFERENCES talukas(id),
  description TEXT,
  owner_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_business_id TEXT REFERENCES businesses(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_registration_status ON business_registration_requests(status, created_at);
