import { NextRequest, NextResponse } from "next/server";
import {
  hashLoginCode,
  isAdmin,
  loginCodeTakenByOther,
  MIN_STAFF_CODE_LENGTH,
  requireAdmin,
  requireMemberAccess,
  verifyLoginCode,
} from "@/lib/access";
import { sql } from "@/lib/db";
import type { Person } from "@/lib/types";

export const dynamic = "force-dynamic";

const COLORS = [
  "#2f6f5e",
  "#3d5a80",
  "#8b5e3c",
  "#5c4d7a",
  "#6b4f3a",
  "#1f5f6b",
  "#7a4e4e",
  "#4a6741",
];

const TIME_RE = /^\d{2}:\d{2}$/;

function normalizeTime(value: string | undefined, fallback: string): string {
  const v = value?.trim() ?? "";
  return TIME_RE.test(v) ? v : fallback;
}

async function parseLoginCode(
  raw: string | null | undefined,
  restaurantId: number,
  adminCodeHash: string | null,
  excludeId?: number,
): Promise<
  | { ok: true; hash: string | null; clear: boolean }
  | { ok: false; error: string }
> {
  if (raw === undefined) {
    return { ok: true, hash: null, clear: false };
  }
  if (raw === null || raw.trim() === "") {
    return { ok: true, hash: null, clear: true };
  }
  const code = raw.trim();
  if (code.length < MIN_STAFF_CODE_LENGTH) {
    return {
      ok: false,
      error: `Login-Code muss mindestens ${MIN_STAFF_CODE_LENGTH} Zeichen haben.`,
    };
  }
  if (code.length > 64) {
    return { ok: false, error: "Login-Code ist zu lang." };
  }
  if (adminCodeHash && verifyLoginCode(code, adminCodeHash)) {
    return {
      ok: false,
      error: "Login-Code darf nicht dem Admin-Code entsprechen.",
    };
  }
  if (await loginCodeTakenByOther(code, restaurantId, excludeId)) {
    return {
      ok: false,
      error: "Dieser Login-Code ist schon vergeben.",
    };
  }
  return { ok: true, hash: hashLoginCode(code), clear: false };
}

export async function GET(request: NextRequest) {
  const auth = await requireMemberAccess(request);
  if (!auth.ok) return auth.response;

  const people = await sql<Person>(
    `select id, name, color, work_start, work_end, created_at::text,
            (login_code_hash is not null) as has_login_code
     from people
     where restaurant_id = $1
     order by name`,
    [auth.restaurant.id],
  );

  if (!isAdmin(auth.session)) {
    return NextResponse.json(
      people.map((p) => ({ ...p, has_login_code: undefined })),
    );
  }

  return NextResponse.json(people);
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    name?: string;
    color?: string;
    work_start?: string;
    work_end?: string;
    login_code?: string | null;
  };
  const name = body.name?.trim() ?? "";
  if (!name) {
    return NextResponse.json({ error: "Name ist Pflicht" }, { status: 400 });
  }
  const workStart = normalizeTime(body.work_start, "08:00");
  const workEnd = normalizeTime(body.work_end, "16:00");
  const parsed = await parseLoginCode(
    body.login_code,
    auth.restaurant.id,
    auth.restaurant.admin_code_hash,
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const count = await sql<{ c: number }>(
    "select count(*)::int as c from people where restaurant_id = $1",
    [auth.restaurant.id],
  );
  const color =
    body.color?.trim() || COLORS[(count[0]?.c ?? 0) % COLORS.length];
  const rows = await sql<Person>(
    `insert into people (restaurant_id, name, color, work_start, work_end, login_code_hash)
     values ($1, $2, $3, $4, $5, $6)
     returning id, name, color, work_start, work_end, created_at::text,
               (login_code_hash is not null) as has_login_code`,
    [auth.restaurant.id, name, color, workStart, workEnd, parsed.hash],
  );
  return NextResponse.json(rows[0], { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    id?: number;
    name?: string;
    color?: string;
    work_start?: string;
    work_end?: string;
    login_code?: string | null;
  };
  if (!body.id) {
    return NextResponse.json({ error: "ID fehlt" }, { status: 400 });
  }
  const name = body.name?.trim();
  const color = body.color?.trim();
  const workStart =
    body.work_start !== undefined
      ? normalizeTime(body.work_start, "08:00")
      : undefined;
  const workEnd =
    body.work_end !== undefined
      ? normalizeTime(body.work_end, "16:00")
      : undefined;

  const hasLoginField = Object.prototype.hasOwnProperty.call(body, "login_code");
  const parsed = hasLoginField
    ? await parseLoginCode(
        body.login_code,
        auth.restaurant.id,
        auth.restaurant.admin_code_hash,
        body.id,
      )
    : ({ ok: true as const, hash: null, clear: false } as const);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  if (
    !name &&
    !color &&
    workStart === undefined &&
    workEnd === undefined &&
    !hasLoginField
  ) {
    return NextResponse.json({ error: "Nichts zu ändern" }, { status: 400 });
  }

  const rows = await sql<Person>(
    `update people set
       name = coalesce($2, name),
       color = coalesce($3, color),
       work_start = coalesce($4, work_start),
       work_end = coalesce($5, work_end),
       login_code_hash = case
         when $6::boolean then $7
         else login_code_hash
       end
     where id = $1 and restaurant_id = $8
     returning id, name, color, work_start, work_end, created_at::text,
               (login_code_hash is not null) as has_login_code`,
    [
      body.id,
      name ?? null,
      color ?? null,
      workStart ?? null,
      workEnd ?? null,
      hasLoginField,
      hasLoginField ? (parsed.clear ? null : parsed.hash) : null,
      auth.restaurant.id,
    ],
  );
  if (!rows[0]) {
    return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
  }
  return NextResponse.json(rows[0]);
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!id) {
    return NextResponse.json({ error: "ID fehlt" }, { status: 400 });
  }
  await sql("delete from people where id = $1 and restaurant_id = $2", [
    id,
    auth.restaurant.id,
  ]);
  return new NextResponse(null, { status: 204 });
}
