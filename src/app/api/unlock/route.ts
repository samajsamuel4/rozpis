import { NextRequest, NextResponse } from "next/server";
import { requireUnlock } from "@/lib/access";
import { sql } from "@/lib/db";
import {
  attachSessionCookie,
  createAuthSession,
} from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Unlock with personal or admin code.
 * Staff: code alone identifies the person (no public name roster).
 * Admin: optional personId only remembers “acting as” on the client.
 * Sets an httpOnly session cookie — the raw code is not kept client-side.
 */
export async function POST(request: NextRequest) {
  const auth = await requireUnlock(request);
  if (!auth.ok) return auth.response;

  let body: { personId?: number | null } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const personId =
    body.personId != null && Number.isFinite(Number(body.personId))
      ? Number(body.personId)
      : null;

  if (auth.session.role === "admin") {
    const token = await createAuthSession({
      restaurantId: auth.restaurant.id,
      session: { role: "admin" },
    });
    const response = NextResponse.json({
      ok: true,
      role: "admin" as const,
      personId: null,
      personName: null,
      actingAsPersonId: personId,
      restaurant: {
        slug: auth.restaurant.slug,
        name: auth.restaurant.name,
      },
    });
    attachSessionCookie(response, token);
    return response;
  }

  if (auth.session.role !== "staff") {
    return NextResponse.json({ error: "Code ungültig." }, { status: 401 });
  }

  if (personId != null && auth.session.personId !== personId) {
    return NextResponse.json(
      { error: "Code gehört nicht zu dieser Person." },
      { status: 401 },
    );
  }

  const rows = await sql<{ id: number; name: string }>(
    `select id, name from people
     where id = $1
       and restaurant_id = $2
       and login_code_hash is not null`,
    [auth.session.personId, auth.restaurant.id],
  );
  if (!rows[0]) {
    return NextResponse.json(
      { error: "Für diese Person ist noch kein Login-Code gesetzt." },
      { status: 401 },
    );
  }

  const token = await createAuthSession({
    restaurantId: auth.restaurant.id,
    session: {
      role: "staff",
      personId: rows[0].id,
      personName: rows[0].name,
    },
  });
  const response = NextResponse.json({
    ok: true,
    role: "staff" as const,
    personId: rows[0].id,
    personName: rows[0].name,
    restaurant: {
      slug: auth.restaurant.slug,
      name: auth.restaurant.name,
    },
  });
  attachSessionCookie(response, token);
  return response;
}
