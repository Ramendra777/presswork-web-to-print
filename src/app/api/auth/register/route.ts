import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { z } from "zod";
import { getDb } from "@/db";
import { AUTH_COOKIE_NAME, mapUserRow, signSessionToken } from "@/lib/auth";

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  fullName: z.string().min(2),
  companyName: z.string().optional().default(""),
  vatNumber: z.string().optional().default(""),
  phone: z.string().optional().default(""),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid signup details." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const existing = await db.get(
      "SELECT id FROM users WHERE lower(email) = lower(?) LIMIT 1",
      parsed.data.email.trim()
    );

    if (existing) {
      return NextResponse.json(
        { error: "An account with that email already exists." },
        { status: 409 }
      );
    }

    const id = `usr-${crypto.randomUUID().slice(0, 12)}`;
    const hash = bcrypt.hashSync(parsed.data.password, 10);

    // Public registration always creates 'customer' role; admin escalation is disallowed
    await db.run(
      `INSERT INTO users (id, email, password_hash, full_name, company_name, vat_number, phone, role, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'customer', 'ACTIVE')`,
      id,
      parsed.data.email.trim().toLowerCase(),
      hash,
      parsed.data.fullName.trim(),
      parsed.data.companyName.trim(),
      parsed.data.vatNumber.trim(),
      parsed.data.phone.trim()
    );

    const row = (await db.get<Record<string, unknown>>(
      "SELECT * FROM users WHERE id = ?",
      id
    ))!;
    const user = mapUserRow(row);

    const token = await signSessionToken({
      sub: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
    });

    const res = NextResponse.json({ user, token }, { status: 201 });
    res.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    console.error("[Auth Register]", err);
    return NextResponse.json({ error: "Registration failed." }, { status: 500 });
  }
}
