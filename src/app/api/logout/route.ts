import { NextRequest, NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/access";
import {
  clearSessionCookie,
  destroyAuthSession,
  readSessionToken,
} from "@/lib/session";

export const dynamic = "force-dynamic";

/** End the httpOnly session cookie. */
export async function POST(request: NextRequest) {
  const originBlock = assertSameOrigin(request);
  if (originBlock) return originBlock;

  const token = readSessionToken(request);
  await destroyAuthSession(token);
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
}
