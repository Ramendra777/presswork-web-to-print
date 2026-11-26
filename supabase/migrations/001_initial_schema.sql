-- Supabase / PostgreSQL Migration — PRESSWORK Web-to-Print Platform
-- Run in a fresh Supabase project SQL editor to deploy with PostgreSQL + RLS.

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name TEXT NOT NULL,
  billing_email TEXT NOT NULL,
  vat_number TEXT DEFAULT '',
  xero_contact_id TEXT DEFAULT '',
  credit_terms_days INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  company_name TEXT DEFAULT '',
  vat_number TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('customer', 'admin')) DEFAULT 'customer',
  organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS divisions (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  accent_badge TEXT NOT NULL DEFAULT 'PROD',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  division_id TEXT NOT NULL REFERENCES divisions(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  summary TEXT NOT NULL,
  base_setup_fee NUMERIC(10, 2) NOT NULL,
  rate_per_cm2 NUMERIC(10, 4) NOT NULL,
  unit_base_cost NUMERIC(10, 4) NOT NULL,
  min_width_mm NUMERIC(8, 2) NOT NULL,
  max_width_mm NUMERIC(8, 2) NOT NULL,
  min_height_mm NUMERIC(8, 2) NOT NULL,
  max_height_mm NUMERIC(8, 2) NOT NULL,
  default_width_mm NUMERIC(8, 2) NOT NULL,
  default_height_mm NUMERIC(8, 2) NOT NULL,
  safe_margin_mm NUMERIC(6, 2) NOT NULL DEFAULT 4.0,
  bleed_mm NUMERIC(6, 2) NOT NULL DEFAULT 3.0,
  dpi INTEGER NOT NULL DEFAULT 300,
  supports_csv_merge INTEGER NOT NULL DEFAULT 0,
  materials_json JSONB NOT NULL,
  orientations_json JSONB NOT NULL,
  volume_tiers_json JSONB NOT NULL,
  placeholders_json JSONB NOT NULL,
  preset_sizes_json JSONB NOT NULL,
  specs_json JSONB NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS saved_designs (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  config_json JSONB NOT NULL,
  design_json JSONB NOT NULL,
  readiness_score INTEGER NOT NULL DEFAULT 100,
  thumbnail_svg TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  order_number TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  division_slug TEXT NOT NULL,
  product_name TEXT NOT NULL,
  pipeline_stage TEXT NOT NULL CHECK (
    pipeline_stage IN ('QUOTE', 'ORDER', 'ARTWORK', 'PROOF', 'PRODUCTION', 'COMPLETED')
  ) DEFAULT 'PROOF',
  config_json JSONB NOT NULL,
  pricing_json JSONB NOT NULL,
  design_json JSONB NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'PAID',
  payment_provider TEXT NOT NULL DEFAULT 'stripe',
  payment_intent_id TEXT NOT NULL DEFAULT '',
  xero_invoice_id TEXT NOT NULL DEFAULT '',
  xero_payload_json JSONB NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS proofs (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('PENDING_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'SUPERSEDED')
  ) DEFAULT 'PENDING_REVIEW',
  preview_svg TEXT NOT NULL,
  preview_png_path TEXT NOT NULL DEFAULT '',
  design_snapshot_json JSONB NOT NULL,
  customer_feedback TEXT NOT NULL DEFAULT '',
  admin_note TEXT NOT NULL DEFAULT '',
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(order_id, version_number)
);

CREATE TABLE IF NOT EXISTS approval_logs (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  proof_id TEXT NOT NULL REFERENCES proofs(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('APPROVED', 'CHANGES_REQUESTED')),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  actor_name TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS print_files (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  proof_id TEXT NOT NULL REFERENCES proofs(id) ON DELETE CASCADE,
  file_type TEXT NOT NULL CHECK (
    file_type IN ('PDF', 'PNG', 'CSV_ROW_PDF', 'CSV_ROW_PNG', 'BUNDLE_ZIP')
  ),
  row_index INTEGER,
  row_label TEXT DEFAULT '',
  file_name TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL DEFAULT 0,
  dpi INTEGER NOT NULL DEFAULT 300,
  bleed_mm NUMERIC(6, 2) NOT NULL DEFAULT 3.0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gallery_items (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  division_slug TEXT NOT NULL,
  title TEXT NOT NULL,
  client_label TEXT NOT NULL,
  dimensions_label TEXT NOT NULL,
  material_label TEXT NOT NULL,
  finish_label TEXT NOT NULL,
  dpi_bleed_label TEXT NOT NULL,
  svg_artwork TEXT NOT NULL,
  featured INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS email_logs (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  recipient_email TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  event_type TEXT NOT NULL,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  delivery_status TEXT NOT NULL DEFAULT 'LOGGED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_stage ON orders(pipeline_stage);
CREATE INDEX IF NOT EXISTS idx_orders_division ON orders(division_slug);
CREATE INDEX IF NOT EXISTS idx_proofs_order ON proofs(order_id);
CREATE INDEX IF NOT EXISTS idx_print_files_order ON print_files(order_id);
CREATE INDEX IF NOT EXISTS idx_saved_designs_user ON saved_designs(user_id);

-- Row-Level Security (strict customer isolation; server-side postgres / service_role bypasses)
ALTER TABLE saved_designs ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE print_files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS customer_own_designs ON saved_designs;
CREATE POLICY customer_own_designs ON saved_designs
  FOR ALL USING (user_id = auth.uid()::text);

DROP POLICY IF EXISTS customer_own_orders ON orders;
CREATE POLICY customer_own_orders ON orders
  FOR SELECT USING (user_id = auth.uid()::text);

DROP POLICY IF EXISTS customer_own_proofs ON proofs;
CREATE POLICY customer_own_proofs ON proofs
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM orders WHERE orders.id = proofs.order_id AND orders.user_id = auth.uid()::text)
  );
-- Note: NO customer SELECT policy on print_files — customers can never read production files.
