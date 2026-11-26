import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { z } from "zod";
import { getDb, getProductByIdOrSlug } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";
import { buildProductionSvg } from "@/lib/print-engine";
import { sendNotificationEmail } from "@/lib/email";
import { DesignPayload, ProductConfig } from "@/types";

const newProofSchema = z.object({
  adminNote: z.string().min(2).max(1000),
  design: z.any().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUserFromRequest(req);
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const { id: orderId } = await context.params;
  const body = await req.json();
  const parsed = newProofSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please include a pre-press note." }, { status: 400 });
  }

  const db = getDb();
  const order = db
    .prepare(
      `SELECT o.*, u.full_name AS customer_name, u.email AS customer_email
       FROM orders o JOIN users u ON u.id = o.user_id
       WHERE o.id = ? LIMIT 1`
    )
    .get(orderId) as Record<string, unknown> | undefined;

  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  const product = getProductByIdOrSlug(String(order.product_id));
  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  const latest = db
    .prepare(
      "SELECT MAX(version_number) as maxVer FROM proofs WHERE order_id = ?"
    )
    .get(orderId) as { maxVer: number | null };

  const nextVersion = (latest?.maxVer ?? 0) + 1;
  const config: ProductConfig = JSON.parse(String(order.config_json));
  const design: DesignPayload = parsed.data.design
    ? (parsed.data.design as DesignPayload)
    : JSON.parse(String(order.design_json));

  const previewSvg = buildProductionSvg({
    product,
    config,
    design,
    rowOverride: design.csvData?.rows?.[0],
    includeProofGuides: true,
  });

  db.prepare(
    `UPDATE proofs SET status = 'SUPERSEDED' WHERE order_id = ? AND status IN ('PENDING_REVIEW', 'CHANGES_REQUESTED', 'APPROVED')`
  ).run(orderId);

  const proofId = `prf-${crypto.randomUUID().slice(0, 10)}`;
  db.prepare(
    `INSERT INTO proofs (id, order_id, version_number, status, preview_svg, design_snapshot_json, admin_note, created_by_user_id)
     VALUES (?, ?, ?, 'PENDING_REVIEW', ?, ?, ?, ?)`
  ).run(
    proofId,
    orderId,
    nextVersion,
    previewSvg,
    JSON.stringify(design),
    parsed.data.adminNote,
    user.id
  );

  db.prepare(
    `UPDATE orders SET design_json = ?, pipeline_stage = 'PROOF', updated_at = datetime('now') WHERE id = ?`
  ).run(JSON.stringify(design), orderId);

  await sendNotificationEmail({
    recipientEmail: String(order.customer_email),
    recipientName: String(order.customer_name),
    subject: `[PRESSWORK] Proof v${nextVersion} Ready for Review — ${String(order.order_number)}`,
    bodyText: `Hi ${String(order.customer_name)},\n\nPre-press proof v${nextVersion} for order ${String(order.order_number)} is now ready for your review.\nNote: ${parsed.data.adminNote}\n`,
    eventType: "PROOF_READY",
    orderId,
  });

  return NextResponse.json({ id: proofId, versionNumber: nextVersion }, { status: 201 });
}
