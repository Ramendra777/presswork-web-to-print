import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionUserFromRequest } from "@/lib/auth";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const db = await getDb();
  const result = await db.run(
    "DELETE FROM saved_designs WHERE id = ? AND user_id = ?",
    id,
    user.id
  );

  if (result.changes === 0) {
    return NextResponse.json({ error: "Design not found" }, { status: 404 });
  }
  return NextResponse.json({ deleted: true });
}
