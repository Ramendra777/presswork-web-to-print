import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { z } from "zod";
import { getDb, getProductByIdOrSlug } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";
import { sendNotificationEmail } from "@/lib/email";
import { buildProductionSvg, generateApprovedOrderPrintFiles } from "@/lib/print-engine";
import { DesignPayload, ProductConfig } from "@/types";

const decisionSchema = z.object({
  action: z.enum(["APPROVED", "CHANGES_REQUESTED"]),
  comment: z.string().max(1000).optional().default(""),
  revisedDesign: z.any().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: proofId } = await context.params;
  const body = await req.json();
  const parsed = decisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid proof decision." }, { status: 400 });
  }

  const db = await getDb();
  const proofRow = await db.get<Record<string, unknown>>(
    `SELECT p.*, o.id AS ord_id, o.order_number, o.user_id AS ord_user_id, o.product_id, o.config_json,
            u.full_name AS customer_name, u.email AS customer_email
     FROM proofs p
     JOIN orders o ON o.id = p.order_id
     JOIN users u ON u.id = o.user_id
     WHERE p.id = ? LIMIT 1`,
    proofId
  );

  if (!proofRow) {
    return NextResponse.json({ error: "Proof not found." }, { status: 404 });
  }

  if (user.role !== "admin" && String(proofRow.ord_user_id) !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const orderId = String(proofRow.ord_id);
  const orderNumber = String(proofRow.order_number);
  const versionNumber = Number(proofRow.version_number);
  const ipAddress =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

  // Immutable approval log record
  await db.run(
    `INSERT INTO approval_logs (id, order_id, proof_id, version_number, action, actor_user_id, actor_name, actor_email, comment, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    orderId,
    proofId,
    versionNumber,
    parsed.data.action,
    user.id,
    user.fullName,
    user.email,
    parsed.data.comment || "",
    ipAddress
  );

  if (parsed.data.action === "APPROVED") {
    await db.run(
      `UPDATE proofs SET status = 'APPROVED', customer_feedback = ? WHERE id = ?`,
      parsed.data.comment || "Approved for production.",
      proofId
    );

    // Advance order to PRODUCTION once proof is approved
    await db.run(
      `UPDATE orders SET pipeline_stage = 'PRODUCTION', updated_at = datetime('now') WHERE id = ?`,
      orderId
    );

    // Approval gate unlocked -> execute server-side high-res PDF/PNG & CSV merge generation
    const printOutput = await generateApprovedOrderPrintFiles(orderId);

    await sendNotificationEmail({
      recipientEmail: String(proofRow.customer_email),
      recipientName: String(proofRow.customer_name),
      subject: `[PRESSWORK] Proof v${versionNumber} Approved — ${orderNumber} Entering Production`,
      bodyText: `Hi ${String(proofRow.customer_name)},\n\nProof v${versionNumber} for ${orderNumber} has been approved and logged. Your job has now moved to PRODUCTION.\n`,
      eventType: "PROOF_APPROVED",
      orderId,
    });

    return NextResponse.json({
      status: "APPROVED",
      versionNumber,
      pipelineStage: "PRODUCTION",
      generatedPrintFiles: printOutput.generatedCount,
    });
  }

  // CHANGES_REQUESTED path
  await db.run(
    `UPDATE proofs SET status = 'CHANGES_REQUESTED', customer_feedback = ? WHERE id = ?`,
    parsed.data.comment || "Customer requested changes.",
    proofId
  );

  let nextVersionNumber: number | null = null;
  if (parsed.data.revisedDesign) {
    // Customer submitted an inline artwork revision -> automatically mint next proof version (v2, v3...)
    const product = await getProductByIdOrSlug(String(proofRow.product_id));
    if (product) {
      const config: ProductConfig = JSON.parse(String(proofRow.config_json));
      const revisedDesign = parsed.data.revisedDesign as DesignPayload;
      const newSvg = buildProductionSvg({
        product,
        config,
        design: revisedDesign,
        rowOverride: revisedDesign.csvData?.rows?.[0],
        includeProofGuides: true,
      });
      nextVersionNumber = versionNumber + 1;
      await db.run(`UPDATE proofs SET status = 'SUPERSEDED' WHERE id = ?`, proofId);
      await db.run(
        `INSERT INTO proofs (id, order_id, version_number, status, preview_svg, design_snapshot_json, admin_note, created_by_user_id)
         VALUES (?, ?, ?, 'PENDING_REVIEW', ?, ?, ?, ?)`,
        `prf-${crypto.randomUUID().slice(0, 10)}`,
        orderId,
        nextVersionNumber,
        newSvg,
        JSON.stringify(revisedDesign),
        `Revised by customer: ${parsed.data.comment || "Updated artwork"}`,
        user.id
      );
      await db.run(
        `UPDATE orders SET design_json = ?, pipeline_stage = 'PROOF', updated_at = datetime('now') WHERE id = ?`,
        JSON.stringify(revisedDesign),
        orderId
      );
    }
  } else {
    await db.run(
      `UPDATE orders SET pipeline_stage = 'ARTWORK', updated_at = datetime('now') WHERE id = ?`,
      orderId
    );
  }

  await sendNotificationEmail({
    recipientEmail: "admin@presswork.io",
    recipientName: "PRESSWORK Pre-Press Team",
    subject: `[PRESSWORK] Revision Requested on ${orderNumber} (Proof v${versionNumber})`,
    bodyText: `${user.fullName} requested changes on ${orderNumber} (Proof v${versionNumber}):\n"${parsed.data.comment}"`,
    eventType: "CHANGES_REQUESTED",
    orderId,
  });

  return NextResponse.json({
    status: "CHANGES_REQUESTED",
    nextVersionNumber,
    pipelineStage: nextVersionNumber ? "PROOF" : "ARTWORK",
  });
}
