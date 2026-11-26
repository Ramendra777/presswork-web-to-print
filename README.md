# PRESSWORK — Boutique Industrial Web-to-Print Platform

A custom, subscription-free web-to-print platform built for a six-division print house (**Labels & Stickers**, **Race & Event Numbers**, **MTB Boards**, **Stamps**, **Trophies**, and **Laser-Cut Work**).

---

## Test Credentials

| Role | Email | Password | Capabilities |
| :--- | :--- | :--- | :--- |
| **Customer (Demo 1)** | `maya.lin@trailcraft.co.uk` | `CustomerPass2026!` | Configure, design, CSV merge, approve proofs, reorder, download invoices |
| **Customer (Demo 2)** | `alex.reed@northshorelabels.co.uk` | `CustomerPass2026!` | Isolated second customer account for verifying strict data separation |
| **Administrator** | `admin@presswork.io` | `AdminPress2026!` | Production pipeline, approval-gated PDF/PNG/ZIP downloads, reports, Xero export, division/SKU manager |

> You can also click **Customer Demo** or **Admin Demo** inside the **Sign In** modal for one-click login.

---

## Tech Stack & Justification

- **Frontend**: **Next.js 15 (App Router)**, **React 19**, **Tailwind CSS**, **Lucide Icons** — mobile-first, responsive, fast SSR + interactive client studio.
- **Backend & Auth**: **Next.js Route Handlers**, **Node.js 24**, **`jose` (HS256 JWT in HTTP-only cookies + Bearer support)**, **`bcryptjs`**, **`zod`** validation.
- **Database**: **Node 24 built-in `node:sqlite`** (`src/db/schema.sql`) for zero-dependency local execution, paired with an identical **Supabase PostgreSQL + RLS migration** (`supabase/migrations/001_initial_schema.sql`) for cloud deployment.
- **Server-Side Print Engine**: **`@resvg/resvg-js`** (exact DPI high-resolution PNG rasterization), **`pdf-lib`** (print-ready PDFs with TrimBox, BleedBox, corner crop marks, production slugs & A4 tax invoices), and **`jszip`** (per-order production bundles).
- **Payments & Accounting**: **Stripe SDK** (`STRIPE_SECRET_KEY` when provided, with built-in PCI-style test gateway fallback) + **Xero-ready `ACCREC` invoice payloads** and Xero CSV/JSON export.
- **Email Notifications**: **`nodemailer`** SMTP transport when configured + persisted `email_logs` outbox inspectable in the Admin Console.

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Seed explicitly — app also auto-initializes & seeds on first run
npm run seed

# 3. Verify pricing, print-area clamping, shrink-to-fit, approval gate, CSV merge & PDF generation
npm run test:engine

# 4. Run development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Core Architecture & Features

### 1. Parameter-Driven Product Catalogue (Zero SKU Bloat)
Rather than creating one SKU per size, each product in `products` defines continuous physical limits (`min_width_mm`..`max_width_mm`, `min_height_mm`..`max_height_mm`), `safe_margin_mm`, `bleed_mm`, `dpi`, `materials_json`, `volume_tiers_json`, and normalized `placeholders_json` fitting rules.

### 2. Instant Pricing & Automatic Volume Discounts (`src/lib/pricing.ts`)
- Deterministic pricing shared between client live calculator and server order creation (server always recomputes).
- Automatic volume discounts from 50+ (`-10%`), 100+ (`-18%`), 250+ (`-28%`), 500+ (`-36%`), and 1000+ (`-44%`).
- VAT-inclusive totals (20% VAT) shown immediately.

### 3. Web-to-Print Designer (`src/components/designer/PrintDesigner.tsx`)
- Pointer-based drag, resize, rotation, font/colour/alignment editing, and logo upload.
- **Hard Print-Area Lock**: `clampElementToPrintArea()` enforces safe margins on every interaction so unprintable artwork cannot be created.
- **Per-Placeholder Fitting Rules** (`src/lib/fitting.ts`): `computeFittedFontSizePt()` automatically shrinks text between `minFontSizePt` and `maxFontSizePt` while honoring horizontal tracking (`letterSpacingEm`).
- **Real-Time Proof Preview** toggle & **Alternative Finished Artwork Upload** (`PDF`, `SVG`, `AI`, `PNG`).

### 4. Server-Side Print-File & CSV Variable-Data Engine (`src/lib/print-engine.ts`)
- Generates high-resolution PNG and print-ready PDF (TrimBox, BleedBox, 4-corner crop marks, technical slug).
- **CSV Variable-Data Merge**: Generates one PNG + one PDF per CSV row applying per-placeholder shrink-to-fit rules.
- Files are stored in order-based folders (`storage/orders/<OrderNumber>/`) following `OrderID_ProductType_Date_Output`.

### 5. Versioned Proofs & Approval Gate
- Proofs store as `v1`, `v2`, ... with immutable `approval_logs`.
- **Approval Gate**: High-res production files remain locked (`403 Forbidden`) until the customer approves the latest proof version.

---

## Scalability & Future Roadmap

- **Adding New Divisions & Templates**: Insert via Admin Console (`Divisions & SKUs` tab) or `POST /api/admin/products` with zero code changes.
- **Corporate / Multi-Account B2B**: `organizations` table is already linked to `users` and `orders`, ready for team seats and consolidated invoicing.
- **Mobile App Ready**: All endpoints accept `Authorization: Bearer <jwt>` in addition to HTTP-only cookies and exchange pure JSON payloads.
- **Full Xero OAuth2 API Sync**: Every order stores a compliant `XeroInvoicePayload` (`Type: "ACCREC"`, `TaxType: "OUTPUT2"`, division `AccountCode`) ready to POST to `https://api.xero.com/api.xro/2.0/Invoices`.

See [docs/SCHEMA.md](docs/SCHEMA.md) for the full ER diagram and table documentation.
