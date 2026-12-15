import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";

export type SessionIdentity =
  | { role: "admin" }
  | { role: "staff"; personId: number; personName: string }
  | { role: "viewer" };

export const SESSION_COOKIE = "rozpis_sid";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const VIEWER_TTL_MS = 2 * 60 * 60 * 1000;

export type StoredSession = {
  id: string;
  restaurant_id: number;
  role: "admin" | "staff" | "viewer";
  person_id: number | null;
  person_name: string | null;
  token_hash: string;
  expires_at_ms: number | string;
};

function num(value: number | string | undefined): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value !== "") return Number(value);
  return 0;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function cookieSecure(): boolean {
  return process.env.NODE_ENV === "production";
}

/** Create a DB-backed session and return the raw cookie token. */
export async function createAuthSession(opts: {
  restaurantId: number;
  session: SessionIdentity;
}): Promise<string> {
  const id = randomBytes(16).toString("base64url");
  const secret = randomBytes(24).toString("base64url");
  const token = `${id}.${secret}`;
  const tokenHash = hashToken(token);
  const ttl =
    opts.session.role === "viewer" ? VIEWER_TTL_MS : SESSION_TTL_MS;
  const expiresAt = Date.now() + ttl;
  const personId = opts.session.role === "staff" ? opts.session.personId : null;
  const personName =
    opts.session.role === "staff" ? opts.session.personName : null;

  await sql(
    `insert into auth_sessions
       (id, restaurant_id, role, person_id, person_name, token_hash, expires_at_ms)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      opts.restaurantId,
      opts.session.role,
      personId,
      personName,
      tokenHash,
      expiresAt,
    ],
  );

  return token;
}

export function attachSessionCookie(
  response: NextResponse,
  token: string,
  opts?: { maxAgeSec?: number },
): void {
  const maxAge =
    opts?.maxAgeSec ?? Math.floor(SESSION_TTL_MS / 1000);
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: cookieSecure(),
    path: "/",
    maxAge,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: cookieSecure(),
    path: "/",
    maxAge: 0,
  });
}

export function readSessionToken(request: NextRequest): string | null {
  const raw = request.cookies.get(SESSION_COOKIE)?.value?.trim() ?? "";
  return raw || null;
}

export async function loadAuthSession(
  token: string,
  restaurantId: number,
): Promise<SessionIdentity | null> {
  const tokenHash = hashToken(token);
  const now = Date.now();
  const rows = await sql<StoredSession>(
    `select id, restaurant_id, role, person_id, person_name, token_hash, expires_at_ms
     from auth_sessions
     where token_hash = $1 and restaurant_id = $2
     limit 1`,
    [tokenHash, restaurantId],
  );
  const row = rows[0];
  if (!row) return null;
  if (num(row.expires_at_ms) <= now) {
    await sql(`delete from auth_sessions where id = $1`, [row.id]);
    return null;
  }
  if (row.role === "admin") return { role: "admin" };
  if (row.role === "viewer") return { role: "viewer" };
  if (row.person_id == null) return null;
  return {
    role: "staff",
    personId: row.person_id,
    personName: row.person_name ?? "",
  };
}

export async function destroyAuthSession(token: string | null): Promise<void> {
  if (!token) return;
  await sql(`delete from auth_sessions where token_hash = $1`, [
    hashToken(token),
  ]);
}

/** Best-effort purge of expired rows (called occasionally from auth paths). */
export async function purgeExpiredSessions(): Promise<void> {
  try {
    await sql(`delete from auth_sessions where expires_at_ms < $1`, [
      Date.now(),
    ]);
  } catch {
    /* ignore */
  }
}
