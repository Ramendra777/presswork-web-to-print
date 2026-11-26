import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { z } from "zod";
import { getDb, getProductByIdOrSlug } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";
import { computeDesignReadinessScore } from "@/lib/fitting";
import { buildProductionSvg } from "@/lib/print-engine";

export async function GET(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT sd.*, p.name AS product_name, p.slug AS product_slug, d.slug AS division_slug
       FROM saved_designs sd
       JOIN products p ON p.id = sd.product_id
       JOIN divisions d ON d.id = p.division_id
       WHERE sd.user_id = ?
       ORDER BY sd.updated_at DESC`
    )
    .all(user.id) as Record<string, unknown>[];

  const designs = rows.map((r) => ({
    id: String(r.id),
    productId: String(r.product_id),
    productName: String(r.product_name),
    productSlug: String(r.product_slug),
    divisionSlug: String(r.division_slug),
    name: String(r.name),
    config: JSON.parse(String(r.config_json)),
    design: JSON.parse(String(r.design_json)),
    readinessScore: Number(r.readiness_score),
    thumbnailSvg: String(r.thumbnail_svg),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  return NextResponse.json({ designs });
}

const saveSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(2).max(120),
  productId: z.string().min(1),
  config: z.object({
    productId: z.string(),
    widthMm: z.number().positive(),
    heightMm: z.number().positive(),
    orientation: z.enum(["landscape", "portrait", "square"]),
    materialId: z.string(),
    quantity: z.number().int().min(1),
  }),
  design: z.any(),
});

export async function POST(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Please sign in to save designs." }, { status: 401 });
  }

  const body = await req.json();
  const parsed = saveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid design payload." }, { status: 400 });
  }

  const product = getProductByIdOrSlug(parsed.data.productId);
  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  const readinessScore = computeDesignReadinessScore(
    product,
    parsed.data.config.widthMm,
    parsed.data.config.heightMm,
    parsed.data.design
  );

  const thumbnailSvg = buildProductionSvg({
    product,
    config: parsed.data.config,
    design: parsed.data.design,
    includeProofGuides: false,
  });

  const db = getDb();
  if (parsed.data.id) {
    const existing = db
      .prepare("SELECT id FROM saved_designs WHERE id = ? AND user_id = ?")
      .get(parsed.data.id, user.id);
    if (existing) {
      db.prepare(
        `UPDATE saved_designs
         SET name = ?, config_json = ?, design_json = ?, readiness_score = ?, thumbnail_svg = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`
      ).run(
        parsed.data.name.trim(),
        JSON.stringify(parsed.data.config),
        JSON.stringify(parsed.data.design),
        readinessScore,
        thumbnailSvg,
        parsed.data.id,
        user.id
      );
      return NextResponse.json({ id: parsed.data.id, readinessScore });
    }
  }

  const id = `dsn-${crypto.randomUUID().slice(0, 12)}`;
  db.prepare(
    `INSERT INTO saved_designs (id, user_id, product_id, name, config_json, design_json, readiness_score, thumbnail_svg)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    user.id,
    product.id,
    parsed.data.name.trim(),
    JSON.stringify(parsed.data.config),
    JSON.stringify(parsed.data.design),
    readinessScore,
    thumbnailSvg
  );

  return NextResponse.json({ id, readinessScore }, { status: 201 });
}
