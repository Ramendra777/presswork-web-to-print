# PRESSWORK Database Schema & Architecture

PRESSWORK uses a single relational backend shared across three user roles (**Public Visitor**, **Registered Customer**, **Administrator**).

- **Local Development / Zero-Config Runtime**: Built-in Node 24 `node:sqlite` (`src/db/schema.sql`, persisted in `data/presswork.db` with WAL mode & foreign keys enabled).
- **Production Cloud Deployment (Supabase PostgreSQL)**: Full PostgreSQL migration with Row-Level Security (RLS) policies in `supabase/migrations/001_initial_schema.sql`.

## Entity-Relationship Diagram

```mermaid
erDiagram
    organizations ||--o{ users : "contains"
    organizations ||--o{ orders : "billed_to"
    users ||--o{ saved_designs : "owns"
    users ||--o{ orders : "places"
    divisions ||--o{ products : "groups"
    products ||--o{ saved_designs : "configures"
    products ||--o{ orders : "ordered_as"
    orders ||--o{ proofs : "versions"
    orders ||--o{ approval_logs : "audits"
    orders ||--o{ print_files : "outputs"
    proofs ||--o{ approval_logs : "records"
    proofs ||--o{ print_files : "unlocks"
```

## Table Reference

| Table | Purpose | Key Columns & Constraints |
| :--- | :--- | :--- |
| `organizations` | Multi-account B2B corporate ordering root | `id`, `name`, `billing_email`, `vat_number`, `xero_contact_id`, `credit_terms_days` |
| `users` | Auth accounts with role separation (`customer` \| `admin`) | `id`, `email` (unique), `password_hash` (bcrypt), `role`, `organization_id`, `status` |
| `divisions` | Six extensible print divisions | `id`, `slug` (unique), `name`, `tagline`, `sort_order`, `accent_badge`, `active` |
| `products` | Parameter-driven product models (zero SKU bloat) | `min_width_mm`..`max_height_mm`, `bleed_mm`, `dpi`, `safe_margin_mm`, `materials_json`, `volume_tiers_json`, `placeholders_json` |
| `saved_designs` | Reusable customer designs & readiness score | `user_id`, `product_id`, `config_json`, `design_json`, `readiness_score`, `thumbnail_svg` |
| `orders` | Per-order records with Xero ACCREC payload & pipeline stage | `order_number`, `pipeline_stage` (`QUOTE`..`COMPLETED`), `pricing_json`, `xero_payload_json`, `archived` |
| `proofs` | Versioned proof history (`v1`, `v2`, ...) | `order_id`, `version_number`, `status` (`PENDING_REVIEW`, `CHANGES_REQUESTED`, `APPROVED`, `SUPERSEDED`), `preview_svg` |
| `approval_logs` | Immutable audit trail of proof approvals/revisions | `order_id`, `proof_id`, `version_number`, `action`, `actor_user_id`, `actor_email`, `ip_address`, `created_at` |
| `print_files` | Server-generated PDF/PNG/ZIP files (Admin-only, Approval-Gated) | `order_id`, `proof_id`, `file_type`, `row_index`, `file_name` (`OrderID_ProductType_Date_Output`), `relative_path`, `dpi`, `bleed_mm` |
| `gallery_items` | Real print output gallery grouped by division | `division_slug`, `title`, `dimensions_label`, `material_label`, `dpi_bleed_label`, `svg_artwork` |
| `email_logs` | Transactional notification log & SMTP audit | `recipient_email`, `subject`, `event_type`, `order_id`, `delivery_status` |

## Role Isolation & Security Rules

1. **Public Visitor**: Reads `/api/catalogue` and `/api/pricing`. Cannot access orders, designs, proofs, or print files.
2. **Registered Customer**: JWT HTTP-only cookie (`presswork_session`). Queries on `/api/orders`, `/api/designs`, `/api/orders/[id]/invoice`, and `/api/proofs/[id]/decision` strictly filter `WHERE user_id = currentUser.id`. Production `print_files` metadata and binary downloads are **never** returned to customer roles.
3. **Administrator**: Role `'admin'` unlocks `/api/orders?scope=admin`, `/api/admin/orders/[id]/stage`, `/api/admin/orders/[id]/files`, `/api/admin/files/[fileId]`, `/api/admin/products`, `/api/admin/users`, and `/api/admin/reports`.
4. **Approval Gate**: `generateApprovedOrderPrintFiles()` and `/api/admin/files/[fileId]` refuse execution (`403 Forbidden`) unless the order's latest proof row has `status = 'APPROVED'`.
