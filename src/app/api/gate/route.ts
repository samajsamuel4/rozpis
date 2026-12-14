import { NextRequest, NextResponse } from "next/server";
import { assertGateRateLimit, assertSameOrigin } from "@/lib/access";
import { requireRestaurant } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/**
 * Public gate metadata only — no staff roster.
 * Names are revealed after a successful unlock (authenticated /api/state).
 */
export async function GET(request: NextRequest) {
  const originBlock = assertSameOrigin(request);
  if (originBlock) return originBlock;

  const rateBlock = await assertGateRateLimit(request);
  if (rateBlock) return rateBlock;

  const tenant = await requireRestaurant(request);
  if (!tenant.ok) return tenant.response;
  const restaurant = tenant.restaurant;

  const envCode = process.env.EDIT_CODE?.trim() ?? "";
  const adminAvailable = Boolean(restaurant.admin_code_hash)
    ? true
    : envCode.length >= 8;

  return NextResponse.json({
    people: [] as Array<{ id: number; name: string }>,
    adminAvailable,
    restaurant: {
      slug: restaurant.slug,
      name: restaurant.name,
      plan: restaurant.plan,
    },
  });
}
