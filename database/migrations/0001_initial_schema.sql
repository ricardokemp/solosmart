-- SoloSmart | Initial schema for Turso (libSQL / SQLite)
-- Authentication is handled by Better Auth in its own tables:
-- user, session, account and verification.
-- This migration creates the SoloSmart business profile and domain tables.
-- Never store passwords or Turso credentials in this database or frontend.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  legal_name TEXT,
  tax_id TEXT,
  email TEXT,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  auth_user_id TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'invited', 'blocked')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (email)
);

CREATE TABLE IF NOT EXISTS company_memberships (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member'
    CHECK (role IN ('owner', 'admin', 'agronomist', 'field_operator', 'viewer')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'invited', 'revoked')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (company_id, user_id),
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS properties (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  name TEXT NOT NULL,
  registration_code TEXT,
  description TEXT,
  address TEXT,
  municipality TEXT,
  state_code TEXT,
  country_code TEXT NOT NULL DEFAULT 'BR',
  total_area_ha REAL CHECK (total_area_ha IS NULL OR total_area_ha >= 0),
  centroid_lat REAL CHECK (centroid_lat IS NULL OR centroid_lat BETWEEN -90 AND 90),
  centroid_lon REAL CHECK (centroid_lon IS NULL OR centroid_lon BETWEEN -180 AND 180),
  boundary_geojson TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive', 'archived')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS fields (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  name TEXT NOT NULL,
  code TEXT,
  area_ha REAL CHECK (area_ha IS NULL OR area_ha >= 0),
  boundary_geojson TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive', 'archived')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, property_id) REFERENCES properties(company_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sampling_campaigns (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  field_id TEXT,
  name TEXT NOT NULL,
  campaign_type TEXT NOT NULL DEFAULT 'soil_sampling',
  planned_date TEXT,
  started_at TEXT,
  completed_at TEXT,
  responsible_user_id TEXT,
  status TEXT NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'in_progress', 'completed', 'cancelled')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, property_id) REFERENCES properties(company_id, id),
  FOREIGN KEY (company_id, field_id) REFERENCES fields(company_id, id),
  FOREIGN KEY (responsible_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS sampling_points (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  field_id TEXT,
  point_code TEXT NOT NULL,
  latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  altitude_m REAL,
  accuracy_m REAL CHECK (accuracy_m IS NULL OR accuracy_m >= 0),
  collection_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (collection_status IN ('pending', 'collected', 'skipped')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (company_id, id),
  UNIQUE (campaign_id, point_code),
  FOREIGN KEY (company_id, campaign_id) REFERENCES sampling_campaigns(company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, field_id) REFERENCES fields(company_id, id)
);

CREATE TABLE IF NOT EXISTS soil_samples (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  sampling_point_id TEXT NOT NULL,
  sample_code TEXT NOT NULL,
  collected_at TEXT,
  collected_by_user_id TEXT,
  depth_from_cm REAL NOT NULL DEFAULT 0 CHECK (depth_from_cm >= 0),
  depth_to_cm REAL NOT NULL CHECK (depth_to_cm > depth_from_cm),
  sample_kind TEXT NOT NULL DEFAULT 'soil',
  laboratory_name TEXT,
  laboratory_reference TEXT,
  status TEXT NOT NULL DEFAULT 'collected'
    CHECK (status IN ('collected', 'sent_to_lab', 'analysed', 'rejected')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (company_id, id),
  UNIQUE (company_id, sample_code),
  FOREIGN KEY (company_id, sampling_point_id) REFERENCES sampling_points(company_id, id),
  FOREIGN KEY (collected_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS soil_analyses (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  sample_id TEXT NOT NULL,
  laboratory_name TEXT,
  report_code TEXT,
  analysed_at TEXT,
  method_reference TEXT,
  report_file_id TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, sample_id) REFERENCES soil_samples(company_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS soil_analysis_results (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  analysis_id TEXT NOT NULL,
  parameter_code TEXT NOT NULL,
  parameter_name TEXT NOT NULL,
  value_numeric REAL,
  value_text TEXT,
  unit TEXT,
  reference_range TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (company_id, analysis_id) REFERENCES soil_analyses(company_id, id) ON DELETE CASCADE,
  CHECK (value_numeric IS NOT NULL OR value_text IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS stored_files (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  storage_provider TEXT NOT NULL DEFAULT 'cloudflare_r2',
  object_key TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT,
  size_bytes INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
  checksum_sha256 TEXT,
  uploaded_by_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (company_id, id),
  UNIQUE (storage_provider, object_key),
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  FOREIGN KEY (uploaded_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS sample_attachments (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  sample_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  caption TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (company_id, sample_id) REFERENCES soil_samples(company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, file_id) REFERENCES stored_files(company_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  property_id TEXT,
  field_id TEXT,
  device_code TEXT NOT NULL,
  name TEXT NOT NULL,
  device_type TEXT NOT NULL,
  manufacturer TEXT,
  model TEXT,
  firmware_version TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive', 'maintenance', 'retired')),
  installed_at TEXT,
  last_seen_at TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (company_id, id),
  UNIQUE (company_id, device_code),
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, property_id) REFERENCES properties(company_id, id),
  FOREIGN KEY (company_id, field_id) REFERENCES fields(company_id, id)
);

CREATE TABLE IF NOT EXISTS sensor_readings (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  sensor_code TEXT NOT NULL,
  measured_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  value_numeric REAL NOT NULL,
  unit TEXT NOT NULL,
  quality_code TEXT,
  metadata_json TEXT,
  FOREIGN KEY (company_id, device_id) REFERENCES devices(company_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  plan_code TEXT NOT NULL,
  billing_provider TEXT,
  external_subscription_id TEXT,
  status TEXT NOT NULL DEFAULT 'trial'
    CHECK (status IN ('trial', 'active', 'past_due', 'cancelled', 'expired')),
  current_period_start TEXT,
  current_period_end TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_memberships_user ON company_memberships(user_id, status);
CREATE INDEX IF NOT EXISTS idx_properties_company ON properties(company_id, status);
CREATE INDEX IF NOT EXISTS idx_fields_property ON fields(company_id, property_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_company_date ON sampling_campaigns(company_id, planned_date);
CREATE INDEX IF NOT EXISTS idx_points_campaign ON sampling_points(company_id, campaign_id);
CREATE INDEX IF NOT EXISTS idx_samples_point ON soil_samples(company_id, sampling_point_id);
CREATE INDEX IF NOT EXISTS idx_analyses_sample ON soil_analyses(company_id, sample_id);
CREATE INDEX IF NOT EXISTS idx_results_analysis ON soil_analysis_results(company_id, analysis_id);
CREATE INDEX IF NOT EXISTS idx_files_company ON stored_files(company_id, created_at);
CREATE INDEX IF NOT EXISTS idx_devices_property ON devices(company_id, property_id, field_id);
CREATE INDEX IF NOT EXISTS idx_readings_device_time ON sensor_readings(company_id, device_id, measured_at);
CREATE INDEX IF NOT EXISTS idx_readings_sensor_time ON sensor_readings(company_id, sensor_code, measured_at);
CREATE INDEX IF NOT EXISTS idx_subscriptions_company ON subscriptions(company_id, status);
