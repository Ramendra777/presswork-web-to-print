-- PRESSWORK Web-to-Print Platform — SQLite & Relational Schema
-- Equivalent PostgreSQL/Supabase migration is located at supabase/migrations/001_initial_schema.sql

PRAGMA foreign_keys = ON;

-- Future B2B / Multi-Account Corporate Ordering Root
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  billing_email TEXT NOT NULL,
  vat_number TEXT DEFAULT '',
  xero_contact_id TEXT DEFAULT '',
  credit_terms_days INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Three-role backend users: customer | admin (visitors are unauthenticated)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  company_name TEXT DEFAULT '',
  vat_number TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('customer', 'admin')) DEFAULT 'customer',
  organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Six Print Divisions (extensible without code rework)
CREATE TABLE IF NOT EXISTS divisions (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  accent_badge TEXT NOT NULL DEFAULT 'PROD',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Parameter-driven Products (one record models all dynamic sizes, materials & rules)
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  division_id TEXT NOT NULL REFERENCES divisions(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  summary TEXT NOT NULL,
  base_setup_fee REAL NOT NULL,
  rate_per_cm2 REAL NOT NULL,
  unit_base_cost REAL NOT NULL,
  min_width_mm REAL NOT NULL,
  max_width_mm REAL NOT NULL,
  min_height_mm REAL NOT NULL,
  max_height_mm REAL NOT NULL,
  default_width_mm REAL NOT NULL,
  default_height_mm REAL NOT NULL,
  safe_margin_mm REAL NOT NULL DEFAULT 4.0,
  bleed_mm REAL NOT NULL DEFAULT 3.0,
  dpi INTEGER NOT NULL DEFAULT 300,
  supports_csv_merge INTEGER NOT NULL DEFAULT 0,
  materials_json TEXT NOT NULL,
  orientations_json TEXT NOT NULL,
  volume_tiers_json TEXT NOT NULL,
  placeholders_json TEXT NOT NULL,
  preset_sizes_json TEXT NOT NULL,
  specs_json TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Saved Customer Designs (configuration + artwork snapshot + readiness score)
CREATE TABLE IF NOT EXISTS saved_designs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  config_json TEXT NOT NULL,
  design_json TEXT NOT NULL,
  readiness_score INTEGER NOT NULL DEFAULT 100,
  thumbnail_svg TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Orders with Xero-ready Accounting Shape & Production Pipeline Stage
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  division_slug TEXT NOT NULL,
  product_name TEXT NOT NULL,
  pipeline_stage TEXT NOT NULL CHECK (
    pipeline_stage IN ('QUOTE', 'ORDER', 'ARTWORK', 'PROOF', 'PRODUCTION', 'COMPLETED')
  ) DEFAULT 'PROOF',
  config_json TEXT NOT NULL,
  pricing_json TEXT NOT NULL,
  design_json TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'PAID',
  payment_provider TEXT NOT NULL DEFAULT 'stripe_test',
  payment_intent_id TEXT NOT NULL DEFAULT '',
  xero_invoice_id TEXT NOT NULL DEFAULT '',
  xero_payload_json TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Versioned Proofs (v1, v2, ...)
CREATE TABLE IF NOT EXISTS proofs (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('PENDING_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'SUPERSEDED')
  ) DEFAULT 'PENDING_REVIEW',
  preview_svg TEXT NOT NULL,
  preview_png_path TEXT NOT NULL DEFAULT '',
  design_snapshot_json TEXT NOT NULL,
  customer_feedback TEXT NOT NULL DEFAULT '',
  admin_note TEXT NOT NULL DEFAULT '',
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(order_id, version_number)
);

-- Immutable Audit Log for Proof Approvals & Change Requests
CREATE TABLE IF NOT EXISTS approval_logs (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  proof_id TEXT NOT NULL REFERENCES proofs(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('APPROVED', 'CHANGES_REQUESTED')),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  actor_name TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Server-generated Production Print Files (Strictly Admin-only, unlocked by Approval Gate)
CREATE TABLE IF NOT EXISTS print_files (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  proof_id TEXT NOT NULL REFERENCES proofs(id) ON DELETE CASCADE,
  file_type TEXT NOT NULL CHECK (
    file_type IN ('PDF', 'PNG', 'CSV_ROW_PDF', 'CSV_ROW_PNG', 'BUNDLE_ZIP')
  ),
  row_index INTEGER DEFAULT NULL,
  row_label TEXT DEFAULT '',
  file_name TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  dpi INTEGER NOT NULL DEFAULT 300,
  bleed_mm REAL NOT NULL DEFAULT 3.0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Live Work Gallery showcasing real output by product family
CREATE TABLE IF NOT EXISTS gallery_items (
  id TEXT PRIMARY KEY,
  division_slug TEXT NOT NULL,
  title TEXT NOT NULL,
  client_label TEXT NOT NULL,
  dimensions_label TEXT NOT NULL,
  material_label TEXT NOT NULL,
  finish_label TEXT NOT NULL,
  dpi_bleed_label TEXT NOT NULL,
  svg_artwork TEXT NOT NULL,
  featured INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Email Notification Outbox (SMTP + inspectable audit log)
CREATE TABLE IF NOT EXISTS email_logs (
  id TEXT PRIMARY KEY,
  recipient_email TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  event_type TEXT NOT NULL,
  order_id TEXT DEFAULT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'LOGGED',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_stage ON orders(pipeline_stage);
CREATE INDEX IF NOT EXISTS idx_orders_division ON orders(division_slug);
CREATE INDEX IF NOT EXISTS idx_proofs_order ON proofs(order_id);
CREATE INDEX IF NOT EXISTS idx_print_files_order ON print_files(order_id);
CREATE INDEX IF NOT EXISTS idx_saved_designs_user ON saved_designs(user_id);
