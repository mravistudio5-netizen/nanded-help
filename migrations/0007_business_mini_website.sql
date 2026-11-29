-- Mini website fields for verified business owners.
ALTER TABLE businesses ADD COLUMN profile_logo TEXT;
ALTER TABLE businesses ADD COLUMN cover_image TEXT;
ALTER TABLE businesses ADD COLUMN gallery_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE businesses ADD COLUMN services_json TEXT NOT NULL DEFAULT '[]';
