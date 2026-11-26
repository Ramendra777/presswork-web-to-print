import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";
import { xeroPayloadsToCsv } from "@/lib/xero";
import { PIPELINE_STAGES, XeroInvoicePayload } from "@/types";

export async function GET(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const format = req.nextUrl.searchParams.get("format");
  const db = await getDb();

  const orders = await db.all<Record<string, unknown>>(
    "SELECT * FROM orders ORDER BY created_at DESC"
  );

  if (format === "xero-csv") {
    const payloads = orders.map(
      (o) => JSON.parse(String(o.xero_payload_json)) as XeroInvoicePayload
    );
    const csv = xeroPayloadsToCsv(payloads);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="PRESSWORK_Xero_Export_${new Date()
          .toISOString()
          .slice(0, 10)}.csv"`,
      },
    });
  }

  if (format === "xero-json") {
    const invoices = orders.map((o) => JSON.parse(String(o.xero_payload_json)));
    return NextResponse.json({ Invoices: invoices });
  }

  let totalRevenueIncVat = 0;
  let totalRevenueExVat = 0;
  let totalUnits = 0;
  let approvedJobs = 0;

  const byStage: Record<string, number> = {};
  for (const s of PIPELINE_STAGES) byStage[s] = 0;

  const byDivision: Record<
    string,
    { divisionSlug: string; orders: number; units: number; revenueIncVat: number }
  > = {};

  for (const o of orders) {
    const pricing = JSON.parse(String(o.pricing_json)) as {
      totalIncVat: number;
      subtotalExVat: number;
      quantity: number;
    };
    const stage = String(o.pipeline_stage);
    const div = String(o.division_slug);

    totalRevenueIncVat += pricing.totalIncVat;
    totalRevenueExVat += pricing.subtotalExVat;
    totalUnits += pricing.quantity;
    byStage[stage] = (byStage[stage] || 0) + 1;

    if (!byDivision[div]) {
      byDivision[div] = { divisionSlug: div, orders: 0, units: 0, revenueIncVat: 0 };
    }
    byDivision[div].orders += 1;
    byDivision[div].units += pricing.quantity;
    byDivision[div].revenueIncVat = Number(
      (byDivision[div].revenueIncVat + pricing.totalIncVat).toFixed(2)
    );

    const latestProof = await db.get<{ status: string }>(
      "SELECT status FROM proofs WHERE order_id = ? ORDER BY version_number DESC LIMIT 1",
      String(o.id)
    );
    if (latestProof?.status === "APPROVED") approvedJobs += 1;
  }

  const emails = await db.all(
    "SELECT * FROM email_logs ORDER BY created_at DESC LIMIT 40"
  );

  const recentApprovals = await db.all(
    `SELECT al.*, o.order_number
     FROM approval_logs al
     JOIN orders o ON o.id = al.order_id
     ORDER BY al.created_at DESC LIMIT 20`
  );

  return NextResponse.json({
    summary: {
      totalOrders: orders.length,
      totalRevenueIncVat: Number(totalRevenueIncVat.toFixed(2)),
      totalRevenueExVat: Number(totalRevenueExVat.toFixed(2)),
      averageOrderValueIncVat:
        orders.length > 0
          ? Number((totalRevenueIncVat / orders.length).toFixed(2))
          : 0,
      totalUnits,
      approvedJobs,
      awaitingApproval: orders.length - approvedJobs,
    },
    byStage,
    byDivision: Object.values(byDivision).sort(
      (a, b) => b.revenueIncVat - a.revenueIncVat
    ),
    emails,
    recentApprovals,
  });
}
