import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSessionUserFromRequest, mapUserRow } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.*,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count
       FROM users u
       ORDER BY u.created_at DESC`
    )
    .all() as Record<string, unknown>[];

  const users = rows.map((r) => ({
    ...mapUserRow(r),
    orderCount: Number(r.order_count ?? 0),
  }));

  return NextResponse.json({ users });
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const body = await req.json();
  const { userId, status, role } = body as {
    userId: string;
    status?: "ACTIVE" | "SUSPENDED";
    role?: "customer" | "admin";
  };

  if (!userId) {
    return NextResponse.json({ error: "userId required." }, { status: 400 });
  }

  const db = getDb();
  const target = db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(userId) as Record<string, unknown> | undefined;
  if (!target) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  db.prepare("UPDATE users SET status = ?, role = ? WHERE id = ?").run(
    status ?? String(target.status),
    role ?? String(target.role),
    userId
  );

  return NextResponse.json({ ok: true });
}
