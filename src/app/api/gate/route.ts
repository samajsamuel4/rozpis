import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/access";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export type GatePerson = {
  id: number;
  name: string;
  has_login_code: boolean;
};

/**
 * Public-ish roster for the login gate: names only + whether a personal
 * code is set. No schedule/reservation data. Same-origin required.
 */
export async function GET(request: NextRequest) {
  const originBlock = assertSameOrigin(request);
  if (originBlock) return originBlock;

  const people = await sql<GatePerson>(
    `select id, name,
            (login_code_hash is not null) as has_login_code
     from people
     order by name`,
  );

  return NextResponse.json({
    people,
    adminAvailable: Boolean(process.env.EDIT_CODE?.trim()),
  });
}
