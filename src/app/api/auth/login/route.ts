import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getDb } from "@/db";
import {
  AUTH_COOKIE_NAME,
  mapUserRow,
  signSessionToken,
} from "@/lib/auth";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please provide a valid email and password." },
        { status: 400 }
      );
    }

    const db = getDb();
    const row = db
      .prepare("SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1")
      .get(parsed.data.email.trim()) as Record<string, unknown> | undefined;

    if (!row || !bcrypt.compareSync(parsed.data.password, String(row.password_hash))) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    if (row.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "Account is suspended. Contact PRESSWORK support." },
        { status: 403 }
      );
    }

    const user = mapUserRow(row);
    const token = await signSessionToken({
      sub: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
    });

    const res = NextResponse.json({ user, token });
    res.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    console.error("[Auth Login]", err);
    return NextResponse.json({ error: "Authentication failed." }, { status: 500 });
  }
}
