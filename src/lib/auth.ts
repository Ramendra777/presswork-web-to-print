import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { getDb } from "@/db";
import { AuthUser, UserRole } from "@/types";

export const AUTH_COOKIE_NAME = "presswork_session";

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.JWT_SECRET || "presswork-dev-secret-change-in-production-2026";
  return new TextEncoder().encode(secret);
}

export interface SessionPayload {
  sub: string;
  email: string;
  role: UserRole;
  fullName: string;
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    email: payload.email,
    role: payload.role,
    fullName: payload.fullName,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (!payload.sub || !payload.role || !payload.email) return null;
    return {
      sub: String(payload.sub),
      email: String(payload.email),
      role: payload.role as UserRole,
      fullName: String(payload.fullName ?? ""),
    };
  } catch {
    return null;
  }
}

export function mapUserRow(row: Record<string, unknown>): AuthUser {
  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name),
    companyName: String(row.company_name ?? ""),
    vatNumber: String(row.vat_number ?? ""),
    phone: String(row.phone ?? ""),
    role: row.role as UserRole,
    organizationId: row.organization_id ? String(row.organization_id) : null,
    status: String(row.status),
    createdAt: String(row.created_at),
  };
}

export async function getSessionUserFromCookies(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return null;
  const session = await verifySessionToken(token);
  if (!session) return null;

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM users WHERE id = ? AND status = 'ACTIVE' LIMIT 1")
    .get(session.sub) as Record<string, unknown> | undefined;
  return row ? mapUserRow(row) : null;
}

export async function getSessionUserFromRequest(
  req: NextRequest
): Promise<AuthUser | null> {
  const cookieToken = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  const authHeader = req.headers.get("authorization");
  const bearerToken =
    authHeader && authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : null;

  const token = cookieToken || bearerToken;
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM users WHERE id = ? AND status = 'ACTIVE' LIMIT 1")
    .get(session.sub) as Record<string, unknown> | undefined;
  return row ? mapUserRow(row) : null;
}
