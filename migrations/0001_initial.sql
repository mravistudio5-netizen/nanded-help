PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name_en TEXT NOT NULL,
  name_mr TEXT,
  parent_id TEXT REFERENCES categories(id),
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS talukas (
  id TEXT PRIMARY KEY,
  name_en TEXT NOT NULL UNIQUE,
  name_mr TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS businesses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE,
  category_id TEXT REFERENCES categories(id),
  subcategory TEXT,
  business_type TEXT NOT NULL DEFAULT 'business',
  description TEXT,
  phone TEXT,
  whatsapp TEXT,
  email TEXT,
  website TEXT,
  address TEXT,
  locality TEXT,
  village TEXT,
  taluka_id TEXT REFERENCES talukas(id),
  pincode TEXT,
  latitude REAL,
  longitude REAL,
  google_maps_url TEXT,
  source_name TEXT,
  source_url TEXT,
  source_checked_at TEXT,
  verification_status TEXT NOT NULL DEFAULT 'source_listed'
    CHECK (verification_status IN ('source_listed','official_directory_listed','contact_checked','owner_verified','rejected','closed')),
  owner_user_id TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_business_category ON businesses(category_id, active);
CREATE INDEX IF NOT EXISTS idx_business_taluka ON businesses(taluka_id, active);
CREATE INDEX IF NOT EXISTS idx_business_status ON businesses(verification_status, active);
CREATE INDEX IF NOT EXISTS idx_business_name ON businesses(name);

CREATE TABLE IF NOT EXISTS provider_claims (
  id TEXT PRIMARY KEY,
  business_id TEXT REFERENCES businesses(id),
  claimant_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  proof_note TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS booking_requests (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  service_requested TEXT NOT NULL,
  details TEXT,
  service_address TEXT,
  preferred_date TEXT,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new','contacted','accepted','rejected','completed','cancelled')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_booking_status ON booking_requests(status, created_at);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
