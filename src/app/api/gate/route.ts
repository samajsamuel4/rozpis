import { NextRequest, NextResponse } from "next/server";
import { assertGateRateLimit, assertSameOrigin } from "@/lib/access";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export type GatePerson = {
  id: number;
  name: string;
};

/**
 * Public-ish roster for the login gate: names + ids only.
 * Does not reveal whether a personal login code is set (no has_login_code).
 * Same-origin + per-client rate limit.
 */
export async function GET(request: NextRequest) {
  const originBlock = assertSameOrigin(request);
  if (originBlock) return originBlock;

  const rateBlock = await assertGateRateLimit(request);
  if (rateBlock) return rateBlock;

  const people = await sql<GatePerson>(
    `select id, name
     from people
     order by name`,
  );

  return NextResponse.json({
    people,
    adminAvailable: Boolean(process.env.EDIT_CODE?.trim()),
  });
}
