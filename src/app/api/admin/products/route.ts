import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { z } from "zod";
import { getDb, listDivisions, listProducts } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  return NextResponse.json({
    divisions: listDivisions(true),
    products: listProducts(undefined, true),
  });
}

const createProductOrDivisionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("division"),
    name: z.string().min(2).max(80),
    slug: z.string().min(2).max(60),
    tagline: z.string().min(4).max(160),
    description: z.string().min(4).max(400),
    accentBadge: z.string().max(16).optional().default("NEW"),
  }),
  z.object({
    kind: z.literal("product"),
    divisionId: z.string().min(1),
    name: z.string().min(2).max(120),
    slug: z.string().min(2).max(80),
    summary: z.string().min(4).max(300),
    baseSetupFee: z.number().min(0),
    ratePerCm2: z.number().positive(),
    unitBaseCost: z.number().min(0),
    minWidthMm: z.number().positive(),
    maxWidthMm: z.number().positive(),
    minHeightMm: z.number().positive(),
    maxHeightMm: z.number().positive(),
    defaultWidthMm: z.number().positive(),
    defaultHeightMm: z.number().positive(),
    bleedMm: z.number().min(0).max(20),
    dpi: z.number().int().min(150).max(1200),
    supportsCsvMerge: z.boolean().default(false),
  }),
]);

export async function POST(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const body = await req.json();
  const parsed = createProductOrDivisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid payload." },
      { status: 400 }
    );
  }

  const db = getDb();

  if (parsed.data.kind === "division") {
    const id = `div-${crypto.randomUUID().slice(0, 8)}`;
    const maxOrder = (
      db.prepare("SELECT MAX(sort_order) as m FROM divisions").get() as { m: number | null }
    )?.m ?? 6;
    db.prepare(
      `INSERT INTO divisions (id, slug, name, tagline, description, sort_order, accent_badge, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(
      id,
      parsed.data.slug.trim().toLowerCase(),
      parsed.data.name.trim(),
      parsed.data.tagline.trim(),
      parsed.data.description.trim(),
      maxOrder + 1,
      parsed.data.accentBadge
    );
    return NextResponse.json({ id }, { status: 201 });
  }

  const d = parsed.data;
  const id = `prod-${crypto.randomUUID().slice(0, 8)}`;
  const defaultMaterials = [
    {
      id: "mat-standard",
      code: "STD-100",
      name: "Standard Production Stock",
      multiplier: 1.0,
      thicknessMm: 0.5,
      finish: "Industrial Matte",
      outdoorRated: true,
      notes: "Default calibrated stock",
    },
  ];
  const defaultTiers = [
    { minQty: 1, discountPercent: 0, label: "Standard run" },
    { minQty: 50, discountPercent: 10, label: "Batch 50+ (-10%)" },
    { minQty: 100, discountPercent: 18, label: "Production 100+ (-18%)" },
    { minQty: 250, discountPercent: 28, label: "Trade 250+ (-28%)" },
  ];
  const defaultPlaceholders = [
    {
      id: `ph-${id}-title`,
      label: "Primary Headline",
      fieldKey: "headline",
      defaultText: d.name.toUpperCase(),
      relX: 0.08,
      relY: 0.25,
      relW: 0.84,
      relH: 0.45,
      minFontSizePt: 10,
      maxFontSizePt: 48,
      letterSpacingEm: 0.05,
      shrinkToFit: true,
      align: "center",
      color: "#141517",
      fontFamily: "Space Grotesk",
      fontWeight: 700,
    },
  ];

  db.prepare(
    `INSERT INTO products (
      id, division_id, slug, name, summary, base_setup_fee, rate_per_cm2, unit_base_cost,
      min_width_mm, max_width_mm, min_height_mm, max_height_mm, default_width_mm, default_height_mm,
      safe_margin_mm, bleed_mm, dpi, supports_csv_merge,
      materials_json, orientations_json, volume_tiers_json, placeholders_json, preset_sizes_json, specs_json, active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(
    id,
    d.divisionId,
    d.slug.trim().toLowerCase(),
    d.name.trim(),
    d.summary.trim(),
    d.baseSetupFee,
    d.ratePerCm2,
    d.unitBaseCost,
    d.minWidthMm,
    d.maxWidthMm,
    d.minHeightMm,
    d.maxHeightMm,
    d.defaultWidthMm,
    d.defaultHeightMm,
    d.bleedMm,
    d.dpi,
    d.supportsCsvMerge ? 1 : 0,
    JSON.stringify(defaultMaterials),
    JSON.stringify(["landscape", "portrait", "square"]),
    JSON.stringify(defaultTiers),
    JSON.stringify(defaultPlaceholders),
    JSON.stringify([
      { label: `${d.defaultWidthMm} × ${d.defaultHeightMm} mm (Default)`, widthMm: d.defaultWidthMm, heightMm: d.defaultHeightMm },
    ]),
    JSON.stringify({
      turnaroundDays: "3–4 business days",
      cuttingMethod: "Precision CNC / Plotter",
      colorProfile: `CMYK (${d.dpi} DPI + ${d.bleedMm}mm bleed)`,
      minOrderQty: 1,
    })
  );

  return NextResponse.json({ id }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const body = await req.json();
  const { productId, baseSetupFee, ratePerCm2, unitBaseCost, active } = body as {
    productId: string;
    baseSetupFee?: number;
    ratePerCm2?: number;
    unitBaseCost?: number;
    active?: boolean;
  };
  if (!productId) {
    return NextResponse.json({ error: "productId required" }, { status: 400 });
  }

  const db = getDb();
  const current = db
    .prepare("SELECT * FROM products WHERE id = ?")
    .get(productId) as Record<string, unknown> | undefined;
  if (!current) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  db.prepare(
    `UPDATE products SET base_setup_fee = ?, rate_per_cm2 = ?, unit_base_cost = ?, active = ? WHERE id = ?`
  ).run(
    baseSetupFee ?? Number(current.base_setup_fee),
    ratePerCm2 ?? Number(current.rate_per_cm2),
    unitBaseCost ?? Number(current.unit_base_cost),
    active !== undefined ? (active ? 1 : 0) : Number(current.active),
    productId
  );

  return NextResponse.json({ ok: true });
}
