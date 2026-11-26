import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getDb, getProductByIdOrSlug } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";
import { calculatePricing } from "@/lib/pricing";
import { buildProductionSvg } from "@/lib/print-engine";
import { sendNotificationEmail } from "@/lib/email";
import { buildXeroInvoicePayload } from "@/lib/xero";
import { DesignPayload, ProductConfig } from "@/types";

/**
 * One-click reorder: clones a previous customer order's configuration & saved artwork
 * into a fresh transactional order + Proof v1 without redesigning.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const sourceOrder = db
    .prepare("SELECT * FROM orders WHERE id = ? AND user_id = ? LIMIT 1")
    .get(id, user.id) as Record<string, unknown> | undefined;

  if (!sourceOrder) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  const product = getProductByIdOrSlug(String(sourceOrder.product_id));
  if (!product) {
    return NextResponse.json({ error: "Product no longer available." }, { status: 404 });
  }

  const config: ProductConfig = JSON.parse(String(sourceOrder.config_json));
  const design: DesignPayload = JSON.parse(String(sourceOrder.design_json));
  const pricing = calculatePricing(product, config);

  const newOrderId = `ord-${crypto.randomUUID().slice(0, 10)}`;
  const newOrderNumber = `ORD-${10050 + Math.floor(Math.random() * 89000)}`;
  const paymentIntentId = `pi_reorder_${crypto.randomBytes(6).toString("hex")}`;

  const xeroPayload = buildXeroInvoicePayload({
    orderNumber: newOrderNumber,
    customerName: user.fullName,
    customerEmail: user.email,
    vatNumber: user.vatNumber,
    product,
    config,
    pricing,
  });

  const proofSvg = buildProductionSvg({
    product,
    config,
    design,
    rowOverride: design.csvData?.rows?.[0],
    includeProofGuides: true,
  });

  db.prepare(
    `INSERT INTO orders (
      id, order_number, user_id, organization_id, product_id, division_slug, product_name,
      pipeline_stage, config_json, pricing_json, design_json,
      payment_status, payment_provider, payment_intent_id, xero_invoice_id, xero_payload_json, notes, archived
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PROOF', ?, ?, ?, 'PAID', 'stripe_test', ?, ?, ?, ?, 0)`
  ).run(
    newOrderId,
    newOrderNumber,
    user.id,
    user.organizationId,
    product.id,
    product.divisionSlug,
    product.name,
    JSON.stringify(config),
    JSON.stringify(pricing),
    JSON.stringify(design),
    paymentIntentId,
    xeroPayload.InvoiceNumber,
    JSON.stringify(xeroPayload),
    `One-click reorder cloned from ${String(sourceOrder.order_number)}.`
  );

  const proofId = `prf-${crypto.randomUUID().slice(0, 10)}`;
  db.prepare(
    `INSERT INTO proofs (id, order_id, version_number, status, preview_svg, design_snapshot_json, admin_note, created_by_user_id)
     VALUES (?, ?, 1, 'PENDING_REVIEW', ?, ?, ?, ?)`
  ).run(
    proofId,
    newOrderId,
    proofSvg,
    JSON.stringify(design),
    `Reorder proof v1 cloned from ${String(sourceOrder.order_number)}.`,
    user.id
  );

  await sendNotificationEmail({
    recipientEmail: user.email,
    recipientName: user.fullName,
    subject: `[PRESSWORK] Reorder ${newOrderNumber} Confirmed`,
    bodyText: `Hi ${user.fullName},\n\nYour one-click reorder ${newOrderNumber} (from ${String(sourceOrder.order_number)}) has been placed for £${pricing.totalIncVat.toFixed(2)} inc VAT.\nProof v1 is ready for final confirmation in your dashboard.\n`,
    eventType: "ORDER_CREATED",
    orderId: newOrderId,
  });

  return NextResponse.json(
    {
      order: {
        id: newOrderId,
        orderNumber: newOrderNumber,
        pricing,
        proofId,
      },
    },
    { status: 201 }
  );
}
