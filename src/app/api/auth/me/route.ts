import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getSessionUserFromRequest, mapUserRow } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ user: null }, { status: 200 });
  }
  return NextResponse.json({ user });
}

const patchSchema = z.object({
  fullName: z.string().min(2).max(100),
  companyName: z.string().max(120).optional().default(""),
  vatNumber: z.string().max(40).optional().default(""),
  phone: z.string().max(40).optional().default(""),
});

export async function PATCH(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid profile fields." }, { status: 400 });
  }

  const db = getDb();
  db.prepare(
    `UPDATE users SET full_name = ?, company_name = ?, vat_number = ?, phone = ? WHERE id = ?`
  ).run(
    parsed.data.fullName.trim(),
    parsed.data.companyName.trim(),
    parsed.data.vatNumber.trim(),
    parsed.data.phone.trim(),
    user.id
  );

  const row = db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(user.id) as Record<string, unknown>;
  return NextResponse.json({ user: mapUserRow(row) });
}
