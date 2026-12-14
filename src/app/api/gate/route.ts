import { NextRequest, NextResponse } from "next/server";
import { assertGateRateLimit, assertSameOrigin } from "@/lib/access";
import { sql } from "@/lib/db";
import { requireRestaurant } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export type GatePerson = {
  id: number;
  name: string;
};

/**
 * Public-ish roster for the login gate: names + ids only.
 * Tenant via X-Restaurant-Slug (default fitz).
 */
export async function GET(request: NextRequest) {
  const originBlock = assertSameOrigin(request);
  if (originBlock) return originBlock;

  const rateBlock = await assertGateRateLimit(request);
  if (rateBlock) return rateBlock;

  const tenant = await requireRestaurant(request);
  if (!tenant.ok) return tenant.response;
  const restaurant = tenant.restaurant;

  const people = await sql<GatePerson>(
    `select id, name
     from people
     where restaurant_id = $1
     order by name`,
    [restaurant.id],
  );

  const envCode = process.env.EDIT_CODE?.trim() ?? "";
  const adminAvailable = Boolean(restaurant.admin_code_hash)
    ? true
    : envCode.length >= 8;

  return NextResponse.json({
    people,
    adminAvailable,
    restaurant: {
      slug: restaurant.slug,
      name: restaurant.name,
      plan: restaurant.plan,
    },
  });
}
