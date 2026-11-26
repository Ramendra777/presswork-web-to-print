import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";
import { generateApprovedOrderPrintFiles } from "@/lib/print-engine";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUserFromRequest(req);
  if (!user || user.role !== "admin") {
    return NextResponse.json(
      { error: "Forbidden: Production files are strictly admin-only." },
      { status: 403 }
    );
  }

  const { id: orderId } = await context.params;
  const db = getDb();

  const latestProof = db
    .prepare(
      "SELECT id, version_number, status FROM proofs WHERE order_id = ? ORDER BY version_number DESC LIMIT 1"
    )
    .get(orderId) as Record<string, unknown> | undefined;

  const unlocked = latestProof?.status === "APPROVED";
  const files = db
    .prepare(
      "SELECT id, file_type, row_index, row_label, file_name, relative_path, file_size_bytes, dpi, bleed_mm, created_at FROM print_files WHERE order_id = ? ORDER BY file_type ASC, row_index ASC"
    )
    .all(orderId);

  return NextResponse.json({
    unlocked,
    latestProofStatus: latestProof?.status ?? "NONE",
    latestProofVersion: latestProof?.version_number ?? 0,
    files,
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUserFromRequest(req);
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const { id: orderId } = await context.params;
  try {
    const result = await generateApprovedOrderPrintFiles(orderId);
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Generation failed";
    const status = msg.startsWith("APPROVAL_GATE_LOCKED") ? 403 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
