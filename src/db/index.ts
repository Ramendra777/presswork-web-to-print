import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { Division, Product } from "@/types";
import { seedDatabaseIfEmpty } from "./seed-data";

const globalForDb = globalThis as unknown as {
  __pressworkDb?: DatabaseSync;
};

function getDbPath(): string {
  if (process.env.SQLITE_DB_PATH) return process.env.SQLITE_DB_PATH;
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, "presswork.db");
}

function createDatabase(): DatabaseSync {
  const dbPath = getDbPath();
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  const schemaPath = path.join(process.cwd(), "src", "db", "schema.sql");
  const schemaSql = fs.readFileSync(schemaPath, "utf8");
  db.exec(schemaSql);

  seedDatabaseIfEmpty(db);
  return db;
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__pressworkDb) {
    globalForDb.__pressworkDb = createDatabase();
  }
  return globalForDb.__pressworkDb;
}

export function mapDivisionRow(row: Record<string, unknown>): Division {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    tagline: String(row.tagline),
    description: String(row.description),
    sortOrder: Number(row.sort_order),
    accentBadge: String(row.accent_badge),
    active: Boolean(row.active),
  };
}

export function mapProductRow(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    divisionId: String(row.division_id),
    divisionSlug: String(row.division_slug ?? ""),
    divisionName: String(row.division_name ?? ""),
    slug: String(row.slug),
    name: String(row.name),
    summary: String(row.summary),
    baseSetupFee: Number(row.base_setup_fee),
    ratePerCm2: Number(row.rate_per_cm2),
    unitBaseCost: Number(row.unit_base_cost),
    minWidthMm: Number(row.min_width_mm),
    maxWidthMm: Number(row.max_width_mm),
    minHeightMm: Number(row.min_height_mm),
    maxHeightMm: Number(row.max_height_mm),
    defaultWidthMm: Number(row.default_width_mm),
    defaultHeightMm: Number(row.default_height_mm),
    safeMarginMm: Number(row.safe_margin_mm),
    bleedMm: Number(row.bleed_mm),
    dpi: Number(row.dpi),
    supportsCsvMerge: Boolean(row.supports_csv_merge),
    materials: JSON.parse(String(row.materials_json)),
    orientations: JSON.parse(String(row.orientations_json)),
    volumeTiers: JSON.parse(String(row.volume_tiers_json)),
    placeholders: JSON.parse(String(row.placeholders_json)),
    presetSizes: JSON.parse(String(row.preset_sizes_json)),
    specs: JSON.parse(String(row.specs_json)),
    active: Boolean(row.active),
  };
}

export function listDivisions(includeInactive = false): Division[] {
  const db = getDb();
  const sql = includeInactive
    ? "SELECT * FROM divisions ORDER BY sort_order ASC"
    : "SELECT * FROM divisions WHERE active = 1 ORDER BY sort_order ASC";
  const rows = db.prepare(sql).all() as Record<string, unknown>[];
  return rows.map(mapDivisionRow);
}

export function listProducts(divisionSlug?: string, includeInactive = false): Product[] {
  const db = getDb();
  let sql = `
    SELECT p.*, d.slug AS division_slug, d.name AS division_name
    FROM products p
    JOIN divisions d ON d.id = p.division_id
  `;
  const conditions: string[] = [];
  const params: string[] = [];
  if (!includeInactive) {
    conditions.push("p.active = 1 AND d.active = 1");
  }
  if (divisionSlug) {
    conditions.push("d.slug = ?");
    params.push(divisionSlug);
  }
  if (conditions.length > 0) {
    sql += " WHERE " + conditions.join(" AND ");
  }
  sql += " ORDER BY d.sort_order ASC, p.name ASC";
  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  return rows.map(mapProductRow);
}

export function getProductByIdOrSlug(idOrSlug: string): Product | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT p.*, d.slug AS division_slug, d.name AS division_name
       FROM products p
       JOIN divisions d ON d.id = p.division_id
       WHERE p.id = ? OR p.slug = ?
       LIMIT 1`
    )
    .get(idOrSlug, idOrSlug) as Record<string, unknown> | undefined;
  return row ? mapProductRow(row) : null;
}
