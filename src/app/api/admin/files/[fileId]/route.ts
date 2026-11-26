import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";
import { readStorageFile } from "@/lib/storage";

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
  const db = await getDb();
  const fileRow = await db.get<Record<string, unknown>>(
    `SELECT pf.*, pr.status AS proof_status
     FROM print_files pf
     JOIN proofs pr ON pr.id = pf.proof_id
     WHERE pf.id = ? LIMIT 1`,
    fileId
  );

  if (!fileRow) {
    return NextResponse.json({ error: "Print file not found." }, { status: 404 });
  }

  if (fileRow.proof_status !== "APPROVED") {
    return NextResponse.json(
      { error: "Approval gate locked: Proof is not approved." },
      { status: 403 }
    );
  }

  const buf = await readStorageFile(String(fileRow.relative_path));
  if (!buf) {
    return NextResponse.json(
      { error: "File missing in storage. Regenerate from order." },
      { status: 404 }
    );
  }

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
