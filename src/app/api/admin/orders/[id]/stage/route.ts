import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";
import { sendNotificationEmail } from "@/lib/email";

const stageSchema = z.object({
  pipelineStage: z
    .enum(["QUOTE", "ORDER", "ARTWORK", "PROOF", "PRODUCTION", "COMPLETED"])
    .optional(),
  archived: z.boolean().optional(),
  notes: z.string().max(1500).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUserFromRequest(req);
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const { id } = await context.params;
  const body = await req.json();
  const parsed = stageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid stage update." }, { status: 400 });
  }

  const db = getDb();
  const order = db
    .prepare(
      `SELECT o.*, u.full_name AS customer_name, u.email AS customer_email
       FROM orders o JOIN users u ON u.id = o.user_id
       WHERE o.id = ? LIMIT 1`
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  // Enforce approval gate if advancing into PRODUCTION or COMPLETED
  if (
    parsed.data.pipelineStage === "PRODUCTION" ||
    parsed.data.pipelineStage === "COMPLETED"
  ) {
    const latestProof = db
      .prepare(
        "SELECT status FROM proofs WHERE order_id = ? ORDER BY version_number DESC LIMIT 1"
      )
      .get(id) as { status: string } | undefined;

    if (!latestProof || latestProof.status !== "APPROVED") {
      return NextResponse.json(
        {
          error:
            "Cannot enter PRODUCTION/COMPLETED before customer approves the latest proof.",
        },
        { status: 409 }
      );
    }
  }

  const nextStage = parsed.data.pipelineStage ?? String(order.pipeline_stage);
  const nextArchived =
    parsed.data.archived !== undefined
      ? parsed.data.archived
        ? 1
        : 0
      : Number(order.archived);
  const nextNotes =
    parsed.data.notes !== undefined ? parsed.data.notes : String(order.notes);

  db.prepare(
    `UPDATE orders SET pipeline_stage = ?, archived = ?, notes = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(nextStage, nextArchived, nextNotes, id);

  if (parsed.data.pipelineStage && parsed.data.pipelineStage !== order.pipeline_stage) {
    const isCompleted = nextStage === "COMPLETED";
    await sendNotificationEmail({
      recipientEmail: String(order.customer_email),
      recipientName: String(order.customer_name),
      subject: `[PRESSWORK] ${String(order.order_number)} — Status Updated to ${nextStage}`,
      bodyText: `Hi ${String(order.customer_name)},\n\nYour order ${String(order.order_number)} (${String(order.product_name)}) has moved to stage: ${nextStage}.${
        isCompleted ? "\n\nYour print job is complete and ready for dispatch." : ""
      }\n`,
      eventType: isCompleted ? "ORDER_COMPLETED" : "STAGE_UPDATED",
      orderId: id,
    });
  }

  return NextResponse.json({
    ok: true,
    pipelineStage: nextStage,
    archived: Boolean(nextArchived),
  });
}
