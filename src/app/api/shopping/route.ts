import { NextRequest, NextResponse } from "next/server";
import { requireMemberAccess, requireMutate } from "@/lib/access";
import { sql } from "@/lib/db";
import {
  isShoppingCategory,
  type ShoppingItem,
} from "@/lib/shopping";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireMemberAccess(request);
  if (!auth.ok) return auth.response;

  const items = await sql<ShoppingItem>(
    `select id, category, label, done, sort_order, created_at::text
     from shopping_items
     where restaurant_id = $1
     order by category, sort_order, id`,
    [auth.restaurant.id],
  );
  return NextResponse.json({ items });
}

export async function POST(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    category?: string;
    label?: string;
  };
  const category = body.category?.trim() ?? "";
  const label = body.label?.trim() ?? "";
  if (!isShoppingCategory(category)) {
    return NextResponse.json({ error: "Kategorie ungültig" }, { status: 400 });
  }
  if (!label) {
    return NextResponse.json({ error: "Name ist Pflicht" }, { status: 400 });
  }

  const max = await sql<{ m: number }>(
    `select coalesce(max(sort_order), 0)::int as m
     from shopping_items where restaurant_id = $1 and category = $2`,
    [auth.restaurant.id, category],
  );
  const sortOrder = (max[0]?.m ?? 0) + 1;

  const rows = await sql<ShoppingItem>(
    `insert into shopping_items (restaurant_id, category, label, sort_order)
     values ($1, $2, $3, $4)
     returning id, category, label, done, sort_order, created_at::text`,
    [auth.restaurant.id, category, label, sortOrder],
  );
  return NextResponse.json(rows[0], { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    id?: number;
    done?: boolean;
    label?: string;
  };
  if (!body.id) {
    return NextResponse.json({ error: "ID fehlt" }, { status: 400 });
  }

  const existing = await sql<ShoppingItem>(
    `select id, category, label, done, sort_order, created_at::text
     from shopping_items where id = $1 and restaurant_id = $2`,
    [body.id, auth.restaurant.id],
  );
  if (!existing[0]) {
    return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
  }

  const done =
    body.done !== undefined ? Boolean(body.done) : existing[0].done;
  const label =
    body.label !== undefined ? body.label.trim() : existing[0].label;
  if (!label) {
    return NextResponse.json({ error: "Name ist Pflicht" }, { status: 400 });
  }

  const rows = await sql<ShoppingItem>(
    `update shopping_items
     set done = $2, label = $3
     where id = $1 and restaurant_id = $4
     returning id, category, label, done, sort_order, created_at::text`,
    [body.id, done, label, auth.restaurant.id],
  );
  return NextResponse.json(rows[0]);
}

export async function DELETE(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!id) {
    return NextResponse.json({ error: "ID fehlt" }, { status: 400 });
  }
  await sql(
    "delete from shopping_items where id = $1 and restaurant_id = $2",
    [id, auth.restaurant.id],
  );
  return new NextResponse(null, { status: 204 });
}
