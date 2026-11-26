import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";
import { generateInvoicePdf } from "@/lib/invoice-pdf";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT o.*, u.full_name, u.email, u.company_name, u.vat_number
       FROM orders o
       JOIN users u ON u.id = o.user_id
       WHERE o.id = ? LIMIT 1`
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!row) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  // Customer can only download their own invoice; admin can download any
  if (user.role !== "admin" && String(row.user_id) !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const pdfBuffer = await generateInvoicePdf({
    orderNumber: String(row.order_number),
    createdAt: String(row.created_at),
    customerName: String(row.full_name),
    customerEmail: String(row.email),
    companyName: String(row.company_name ?? ""),
    vatNumber: String(row.vat_number ?? ""),
    productName: String(row.product_name),
    divisionSlug: String(row.division_slug),
    config: JSON.parse(String(row.config_json)),
    pricing: JSON.parse(String(row.pricing_json)),
    xeroPayload: JSON.parse(String(row.xero_payload_json)),
    paymentIntentId: String(row.payment_intent_id),
  });

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Invoice_${String(row.order_number)}.pdf"`,
    },
  });
}
