import { NextRequest, NextResponse } from "next/server";
import { assertGateRateLimit, assertSameOrigin } from "@/lib/access";
import {
  attachSessionCookie,
  createAuthSession,
} from "@/lib/session";
import { requireRestaurant } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/**
 * Public read-only showcase for the Fitz demo tenant.
 * No credentials — viewer sessions cannot mutate.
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

  const rateBlock = await assertGateRateLimit(request);
  if (rateBlock) return rateBlock;

  const tenant = await requireRestaurant(request);
  if (!tenant.ok) return tenant.response;
  const restaurant = tenant.restaurant;

  if (restaurant.slug !== "fitz") {
    return NextResponse.json(
      { error: "Demo nur für Restaurant Fitz." },
      { status: 403 },
    );
  }

  const token = await createAuthSession({
    restaurantId: restaurant.id,
    session: { role: "viewer" },
  });

  const response = NextResponse.json({
    ok: true,
    role: "viewer" as const,
    personId: null,
    personName: null,
    restaurant: {
      slug: restaurant.slug,
      name: restaurant.name,
    },
  });
  attachSessionCookie(response, token, { maxAgeSec: 2 * 60 * 60 });
  return response;
}
