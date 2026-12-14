import { NextRequest, NextResponse } from "next/server";
import {
  assertSameOrigin,
  assertSignupRateLimit,
  hashLoginCode,
  MIN_ADMIN_CODE_LENGTH,
} from "@/lib/access";
import { sql } from "@/lib/db";
import {
  DEFAULT_OPENING_HOURS,
  getRestaurantBySlug,
  normalizeSlug,
} from "@/lib/tenant";

export const dynamic = "force-dynamic";

/**
 * Create a new Betrieb (self-serve signup).
 * Body: { name, slug?, adminCode }
 */
export async function POST(request: NextRequest) {
  const originBlock = assertSameOrigin(request);
  if (originBlock) return originBlock;

  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json(
      { error: "Cross-Site-Anfrage verboten" },
      { status: 403 },
    );
  }

  const rateBlock = await assertSignupRateLimit(request);
  if (rateBlock) return rateBlock;

  let body: {
    name?: string;
    slug?: string;
    adminCode?: string;
    website?: string;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Ungültige Anfrage" }, { status: 400 });
  }

  // Honeypot: bots fill hidden fields; real forms leave it empty.
  if (body.website && body.website.trim() !== "") {
    return NextResponse.json(
      { error: "Anfrage abgelehnt." },
      { status: 400 },
    );
  }

  const name = body.name?.trim() ?? "";
  if (name.length < 2 || name.length > 80) {
    return NextResponse.json(
      { error: "Betriebsname: 2–80 Zeichen." },
      { status: 400 },
    );
  }

  const slug = normalizeSlug(body.slug || name);
  if (slug.length < 2) {
    return NextResponse.json(
      { error: "Slug ungültig (nur a-z, 0-9, -)." },
      { status: 400 },
    );
  }
  if (slug === "fitz" || slug === "admin" || slug === "api" || slug === "signup") {
    return NextResponse.json(
      { error: "Dieser Slug ist reserviert." },
      { status: 400 },
    );
  }

  const adminCode = body.adminCode?.trim() ?? "";
  const signupMinAdmin = Math.max(MIN_ADMIN_CODE_LENGTH, 12);
  if (adminCode.length < signupMinAdmin) {
    return NextResponse.json(
      {
        error: `Admin-Code muss mindestens ${signupMinAdmin} Zeichen haben.`,
      },
      { status: 400 },
    );
  }
  if (adminCode.length > 64) {
    return NextResponse.json({ error: "Admin-Code ist zu lang." }, { status: 400 });
  }

  const existing = await getRestaurantBySlug(slug);
  if (existing) {
    return NextResponse.json(
      { error: "Dieser Slug ist schon vergeben." },
      { status: 409 },
    );
  }

  const rows = await sql<{
    id: number;
    slug: string;
    name: string;
    plan: string;
  }>(
    `insert into restaurants (slug, name, timezone, opening_hours, admin_code_hash, plan)
     values ($1, $2, 'Europe/Vienna', $3::jsonb, $4, 'trial')
     returning id, slug, name, plan`,
    [
      slug,
      name,
      JSON.stringify(DEFAULT_OPENING_HOURS),
      hashLoginCode(adminCode),
    ],
  );

  const restaurant = rows[0]!;
  return NextResponse.json(
    {
      id: restaurant.id,
      slug: restaurant.slug,
      name: restaurant.name,
      plan: restaurant.plan,
      appPath: `/t/${restaurant.slug}`,
    },
    { status: 201 },
  );
}
