import { NextRequest, NextResponse } from "next/server";
import { requireUnlock } from "@/lib/access";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Unlock with personal code for a selected person, or admin code
 * under any selected name (admin is never listed on the gate).
 * Body: { personId?: number }.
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
    return NextResponse.json({
      ok: true,
      role: "admin" as const,
      personId: null,
      personName: null,
      restaurant: {
        slug: auth.restaurant.slug,
        name: auth.restaurant.name,
      },
    });
  }

  if (personId == null) {
    return NextResponse.json(
      { error: "Bitte zuerst einen Namen wählen." },
      { status: 400 },
    );
  }

  if (auth.session.personId !== personId) {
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
    [personId, auth.restaurant.id],
  );
  if (!rows[0]) {
    return NextResponse.json(
      { error: "Für diese Person ist noch kein Login-Code gesetzt." },
      { status: 401 },
    );
  }

  return NextResponse.json({
    ok: true,
    role: "staff" as const,
    personId: rows[0].id,
    personName: rows[0].name,
    restaurant: {
      slug: auth.restaurant.slug,
      name: auth.restaurant.name,
    },
  });
}
