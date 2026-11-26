import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { Division, Product } from "@/types";
import { seedDatabaseIfEmpty } from "./seed-data";

export type SqlParam = string | number | null;

export interface DbClient {
  dialect: "sqlite" | "postgres";
  get<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T[]>;
  run(sql: string, ...params: SqlParam[]): Promise<{ changes: number }>;
  exec(sql: string): Promise<void>;
}

const globalForDb = globalThis as unknown as {
  __pressworkDbPromise?: Promise<DbClient>;
};

function getSqlitePath(): string {
  if (process.env.SQLITE_DB_PATH) return process.env.SQLITE_DB_PATH;
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, "presswork.db");
}

function toPostgresSql(sql: string): string {
  let idx = 0;
  return sql
    .replace(/datetime\('now'\)/gi, "now()")
    .replace(/date\(([^)]+)\)/gi, "($1)::date")
    .replace(/\?/g, () => `$${++idx}`);
}

function normalizePgRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v instanceof Date) {
      out[k] = v.toISOString();
    } else if (v !== null && typeof v === "object") {
      out[k] = JSON.stringify(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

async function initClient(): Promise<DbClient> {
  const databaseUrl = process.env.DATABASE_URL;

  if (databaseUrl) {
    const pool = new Pool({
      connectionString: databaseUrl,
      ssl: databaseUrl.includes("localhost")
        ? false
        : { rejectUnauthorized: false },
    });

    const client: DbClient = {
      dialect: "postgres",
      async get<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]) {
        const res = await pool.query(toPostgresSql(sql), params);
        const row = res.rows[0] as Record<string, unknown> | undefined;
        return (row ? normalizePgRow(row) : undefined) as T | undefined;
      },
      async all<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]) {
        const res = await pool.query(toPostgresSql(sql), params);
        return res.rows.map((r) => normalizePgRow(r as Record<string, unknown>)) as T[];
      },
      async run(sql: string, ...params: SqlParam[]) {
        const res = await pool.query(toPostgresSql(sql), params);
        return { changes: res.rowCount ?? 0 };
      },
      async exec(sql: string) {
        await pool.query(sql);
      },
    };

    const migrationPath = path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "001_initial_schema.sql"
    );
    if (fs.existsSync(migrationPath)) {
      const migrationSql = fs.readFileSync(migrationPath, "utf8");
      await client.exec(migrationSql);
    }

    await seedDatabaseIfEmpty(client);
    return client;
  }

  // Local zero-config SQLite fallback via Node 24 built-in node:sqlite
  const { DatabaseSync } = await import("node:sqlite");
  const sqlite = new DatabaseSync(getSqlitePath());
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  const schemaPath = path.join(process.cwd(), "src", "db", "schema.sql");
  const schemaSql = fs.readFileSync(schemaPath, "utf8");
  sqlite.exec(schemaSql);

  const client: DbClient = {
    dialect: "sqlite",
    async get<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]) {
      return sqlite.prepare(sql).get(...params) as T | undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]) {
      return sqlite.prepare(sql).all(...params) as T[];
    },
    async run(sql: string, ...params: SqlParam[]) {
      const res = sqlite.prepare(sql).run(...params);
      return { changes: Number(res.changes ?? 0) };
    },
    async exec(sql: string) {
      sqlite.exec(sql);
    },
  };

  await seedDatabaseIfEmpty(client);
  return client;
}

export async function getDb(): Promise<DbClient> {
  if (!globalForDb.__pressworkDbPromise) {
    globalForDb.__pressworkDbPromise = initClient();
  }
  return globalForDb.__pressworkDbPromise;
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

export async function listDivisions(includeInactive = false): Promise<Division[]> {
  const db = await getDb();
  const sql = includeInactive
    ? "SELECT * FROM divisions ORDER BY sort_order ASC"
    : "SELECT * FROM divisions WHERE active = 1 ORDER BY sort_order ASC";
  const rows = await db.all<Record<string, unknown>>(sql);
  return rows.map(mapDivisionRow);
}

export async function listProducts(
  divisionSlug?: string,
  includeInactive = false
): Promise<Product[]> {
  const db = await getDb();
  let sql = `
    SELECT p.*, d.slug AS division_slug, d.name AS division_name
    FROM products p
    JOIN divisions d ON d.id = p.division_id
  `;
  const conditions: string[] = [];
  const params: SqlParam[] = [];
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
  const rows = await db.all<Record<string, unknown>>(sql, ...params);
  return rows.map(mapProductRow);
}

export async function getProductByIdOrSlug(
  idOrSlug: string
): Promise<Product | null> {
  const db = await getDb();
  const row = await db.get<Record<string, unknown>>(
    `SELECT p.*, d.slug AS division_slug, d.name AS division_name
     FROM products p
     JOIN divisions d ON d.id = p.division_id
     WHERE p.id = ? OR p.slug = ?
     LIMIT 1`,
    idOrSlug,
    idOrSlug
  );
  return row ? mapProductRow(row) : null;
}
