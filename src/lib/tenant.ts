import { randomBytes, scryptSync } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import {
  parseOpeningHours,
  type WeekOpeningHours,
} from "@/lib/openingHours";

const BOOTSTRAP_MIN = 12;

/** Hash for one-time Fitz admin bootstrap from EDIT_CODE (same scheme as access). */
function hashAdminCode(code: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(code, salt, 32, { N: 16384, r: 8, p: 1 });
  return [
    "scrypt",
    "16384",
    "8",
    "1",
    salt.toString("hex"),
    hash.toString("hex"),
  ].join("$");
}

/**
 * If demo tenant Fitz has no admin hash yet, set it from EDIT_CODE app secret.
 * Never embeds a plaintext demo password in the repo or API responses.
 */
async function bootstrapFitzAdmin(
  restaurant: Restaurant,
): Promise<Restaurant> {
  if (restaurant.slug !== "fitz" || restaurant.admin_code_hash) {
    return restaurant;
  }
  const code = process.env.EDIT_CODE?.trim() ?? "";
  if (code.length < BOOTSTRAP_MIN) return restaurant;
  const hash = hashAdminCode(code);
  await sql(
    `update restaurants
     set admin_code_hash = $2
     where id = $1
       and (admin_code_hash is null or admin_code_hash = '')`,
    [restaurant.id, hash],
  );
  return { ...restaurant, admin_code_hash: hash };
}

export type {
  OpeningHours,
  WeekOpeningHours,
} from "@/lib/openingHours";
export {
  DEFAULT_OPENING_HOURS,
  openingHoursSummary,
  parseOpeningHours,
} from "@/lib/openingHours";

export type Restaurant = {
  id: number;
  slug: string;
  name: string;
  timezone: string;
  opening_hours: WeekOpeningHours;
  admin_code_hash: string | null;
  plan: "trial" | "starter" | "pro";
  created_at: string;
};

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

function mapRestaurant(row: {
  id: number;
  slug: string;
  name: string;
  timezone: string;
  opening_hours: unknown;
  admin_code_hash: string | null;
  plan: string;
  created_at: string;
}): Restaurant {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    timezone: row.timezone || "Europe/Vienna",
    opening_hours: parseOpeningHours(row.opening_hours),
    admin_code_hash: row.admin_code_hash,
    plan: (row.plan as Restaurant["plan"]) || "trial",
    created_at: row.created_at,
  };
}

export async function getRestaurantBySlug(
  slug: string,
): Promise<Restaurant | null> {
  const normalized = normalizeSlug(slug);
  if (!normalized) return null;
  const rows = await sql<{
    id: number;
    slug: string;
    name: string;
    timezone: string;
    opening_hours: unknown;
    admin_code_hash: string | null;
    plan: string;
    created_at: string;
  }>(
    `select id, slug, name, timezone, opening_hours, admin_code_hash, plan,
            created_at::text as created_at
     from restaurants where lower(slug) = lower($1)`,
    [normalized],
  );
  return rows[0] ? mapRestaurant(rows[0]) : null;
}

export async function getRestaurantById(
  id: number,
): Promise<Restaurant | null> {
  const rows = await sql<{
    id: number;
    slug: string;
    name: string;
    timezone: string;
    opening_hours: unknown;
    admin_code_hash: string | null;
    plan: string;
    created_at: string;
  }>(
    `select id, slug, name, timezone, opening_hours, admin_code_hash, plan,
            created_at::text as created_at
     from restaurants where id = $1`,
    [id],
  );
  return rows[0] ? mapRestaurant(rows[0]) : null;
}

/** Resolve tenant from X-Restaurant-Slug or ?slug= (default: fitz). */
export async function requireRestaurant(
  request: NextRequest,
): Promise<
  | { ok: true; restaurant: Restaurant }
  | { ok: false; response: NextResponse }
> {
  const fromHeader = request.headers.get("x-restaurant-slug")?.trim() ?? "";
  const fromQuery = request.nextUrl.searchParams.get("slug")?.trim() ?? "";
  const slug = normalizeSlug(fromHeader || fromQuery || "fitz");
  const found = await getRestaurantBySlug(slug);
  if (!found) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Betrieb nicht gefunden." },
        { status: 404 },
      ),
    };
  }
  const restaurant = await bootstrapFitzAdmin(found);
  return { ok: true, restaurant };
}
