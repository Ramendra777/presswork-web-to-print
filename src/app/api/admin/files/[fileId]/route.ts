import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { getDb } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
  const user = await getSessionUserFromRequest(req);
  if (!user || user.role !== "admin") {
    return NextResponse.json(
      { error: "Forbidden: Only production administrators may download print files." },
      { status: 403 }
    );
  }

  const { fileId } = await context.params;
  const db = getDb();
  const fileRow = db
    .prepare(
      `SELECT pf.*, pr.status AS proof_status
       FROM print_files pf
       JOIN proofs pr ON pr.id = pf.proof_id
       WHERE pf.id = ? LIMIT 1`
    )
    .get(fileId) as Record<string, unknown> | undefined;

  if (!fileRow) {
    return NextResponse.json({ error: "Print file not found." }, { status: 404 });
  }

  if (fileRow.proof_status !== "APPROVED") {
    return NextResponse.json(
      { error: "Approval gate locked: Proof is not approved." },
      { status: 403 }
    );
  }

  const absPath = path.join(process.cwd(), String(fileRow.relative_path));
  if (!fs.existsSync(absPath)) {
    return NextResponse.json({ error: "File missing on disk. Regenerate from order." }, { status: 404 });
  }

  const buf = fs.readFileSync(absPath);
  const fileName = String(fileRow.file_name);
  const contentType = fileName.endsWith(".pdf")
    ? "application/pdf"
    : fileName.endsWith(".zip")
    ? "application/zip"
    : "image/png";

  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${fileName}"`,
    },
  });
}
