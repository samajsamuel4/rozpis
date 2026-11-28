import { NextRequest, NextResponse } from "next/server";
import { requireUnlock } from "@/lib/access";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Verify admin EDIT_CODE or a personal staff login code.
 * Body: { asAdmin?: true } or { personId: number }.
 */
export async function POST(request: NextRequest) {
  const auth = await requireUnlock(request);
  if (!auth.ok) return auth.response;

  let body: { personId?: number | null; asAdmin?: boolean } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const wantAdmin =
    body.asAdmin === true ||
    body.personId === null ||
    body.personId === undefined;
  const personId =
    !wantAdmin && Number.isFinite(Number(body.personId))
      ? Number(body.personId)
      : null;

  if (wantAdmin || personId == null) {
    if (auth.session.role !== "admin") {
      return NextResponse.json(
        { error: "Admin-Code ungültig. Persönlichen Login über den Namen wählen." },
        { status: 401 },
      );
    }
    return NextResponse.json({
      ok: true,
      role: "admin" as const,
      personId: null,
      personName: null,
    });
  }

  if (auth.session.role === "admin") {
    return NextResponse.json(
      {
        error:
          "Das ist der Admin-Code. Oben „Admin“ wählen, oder den persönlichen Code eingeben.",
      },
      { status: 401 },
    );
  }

  if (auth.session.personId !== personId) {
    return NextResponse.json(
      { error: "Code gehört nicht zu dieser Person." },
      { status: 401 },
    );
  }

  const rows = await sql<{ id: number; name: string }>(
    `select id, name from people where id = $1 and login_code_hash is not null`,
    [personId],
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
  });
}
