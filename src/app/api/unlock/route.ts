import { NextRequest, NextResponse } from "next/server";
import { requireMutate } from "@/lib/access";

export const dynamic = "force-dynamic";

/** Verify admin EDIT_CODE or a personal staff login code. */
export async function POST(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  if (auth.session.role === "admin") {
    return NextResponse.json({
      ok: true,
      role: "admin" as const,
      personId: null,
      personName: null,
    });
  }

  return NextResponse.json({
    ok: true,
    role: "staff" as const,
    personId: auth.session.personId,
    personName: auth.session.personName,
  });
}
