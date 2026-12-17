import { NextRequest, NextResponse } from "next/server";
import { requireMemberAccess, requireMutate } from "@/lib/access";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export type InventoryItem = {
  id: number;
  label: string;
  unit: string;
  quantity: number;
  min_quantity: number;
  updated_at: string;
  low?: boolean;
};

function withLow(row: InventoryItem): InventoryItem {
  const quantity = Number(row.quantity) || 0;
  const min = Number(row.min_quantity) || 0;
  return {
    ...row,
    quantity,
    min_quantity: min,
    low: quantity <= min,
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireMemberAccess(request);
  if (!auth.ok) return auth.response;

  const rows = await sql<InventoryItem>(
    `select id, label, unit, quantity::float8 as quantity,
            min_quantity::float8 as min_quantity,
            updated_at::text as updated_at
     from inventory_items
     where restaurant_id = $1
     order by label`,
    [auth.restaurant.id],
  );
  return NextResponse.json({ items: rows.map(withLow) });
}

export async function POST(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    label?: string;
    unit?: string;
    quantity?: number;
    min_quantity?: number;
  };
  const label = body.label?.trim() ?? "";
  if (!label) {
    return NextResponse.json({ error: "Name ist Pflicht" }, { status: 400 });
  }
  const quantity = Number(body.quantity ?? 0);
  const min = Number(body.min_quantity ?? 0);
  if (
    !Number.isFinite(quantity) ||
    quantity < 0 ||
    !Number.isFinite(min) ||
    min < 0
  ) {
    return NextResponse.json({ error: "Ungültige Mengen" }, { status: 400 });
  }

  const rows = await sql<InventoryItem>(
    `insert into inventory_items
       (restaurant_id, label, unit, quantity, min_quantity)
     values ($1, $2, $3, $4, $5)
     returning id, label, unit, quantity::float8 as quantity,
               min_quantity::float8 as min_quantity,
               updated_at::text as updated_at`,
    [
      auth.restaurant.id,
      label,
      body.unit?.trim() || "kg",
      quantity,
      min,
    ],
  );
  return NextResponse.json(withLow(rows[0]!), { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    id?: number;
    label?: string;
    unit?: string;
    quantity?: number;
    min_quantity?: number;
  };
  if (!body.id) {
    return NextResponse.json({ error: "ID fehlt" }, { status: 400 });
  }

  const existing = await sql<InventoryItem>(
    `select id, label, unit, quantity::float8 as quantity,
            min_quantity::float8 as min_quantity,
            updated_at::text as updated_at
     from inventory_items where id = $1 and restaurant_id = $2`,
    [body.id, auth.restaurant.id],
  );
  if (!existing[0]) {
    return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
  }

  const label = body.label?.trim() || existing[0].label;
  const unit = body.unit?.trim() || existing[0].unit;
  const quantity =
    body.quantity !== undefined ? Number(body.quantity) : existing[0].quantity;
  const min =
    body.min_quantity !== undefined
      ? Number(body.min_quantity)
      : existing[0].min_quantity;

  if (
    !label ||
    !Number.isFinite(quantity) ||
    quantity < 0 ||
    !Number.isFinite(min) ||
    min < 0
  ) {
    return NextResponse.json({ error: "Ungültige Daten" }, { status: 400 });
  }

  const rows = await sql<InventoryItem>(
    `update inventory_items set
       label = $2, unit = $3, quantity = $4, min_quantity = $5,
       updated_at = now()
     where id = $1 and restaurant_id = $6
     returning id, label, unit, quantity::float8 as quantity,
               min_quantity::float8 as min_quantity,
               updated_at::text as updated_at`,
    [body.id, label, unit, quantity, min, auth.restaurant.id],
  );
  return NextResponse.json(withLow(rows[0]!));
}

export async function DELETE(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;
  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!id) {
    return NextResponse.json({ error: "ID fehlt" }, { status: 400 });
  }
  await sql(
    "delete from inventory_items where id = $1 and restaurant_id = $2",
    [id, auth.restaurant.id],
  );
  return new NextResponse(null, { status: 204 });
}
