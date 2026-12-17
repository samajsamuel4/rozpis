import { NextRequest, NextResponse } from "next/server";
import { requireMemberAccess, requireMutate } from "@/lib/access";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export type MenuCost = {
  id: number;
  dish_name: string;
  portion_cost: number;
  sell_price: number;
  notes: string;
  updated_at: string;
  margin?: number;
};

function withMargin(row: MenuCost): MenuCost {
  const cost = Number(row.portion_cost) || 0;
  const sell = Number(row.sell_price) || 0;
  const margin = sell > 0 ? ((sell - cost) / sell) * 100 : 0;
  return { ...row, portion_cost: cost, sell_price: sell, margin };
}

export async function GET(request: NextRequest) {
  const auth = await requireMemberAccess(request);
  if (!auth.ok) return auth.response;

  const rows = await sql<MenuCost>(
    `select id, dish_name, portion_cost::float8 as portion_cost,
            sell_price::float8 as sell_price, notes,
            updated_at::text as updated_at
     from menu_costs
     where restaurant_id = $1
     order by dish_name`,
    [auth.restaurant.id],
  );
  return NextResponse.json({ items: rows.map(withMargin) });
}

export async function POST(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    dish_name?: string;
    portion_cost?: number;
    sell_price?: number;
    notes?: string;
  };
  const dish = body.dish_name?.trim() ?? "";
  if (!dish) {
    return NextResponse.json({ error: "Gericht ist Pflicht" }, { status: 400 });
  }
  const cost = Number(body.portion_cost ?? 0);
  const sell = Number(body.sell_price ?? 0);
  if (!Number.isFinite(cost) || cost < 0 || !Number.isFinite(sell) || sell < 0) {
    return NextResponse.json({ error: "Ungültige Preise" }, { status: 400 });
  }

  const rows = await sql<MenuCost>(
    `insert into menu_costs
       (restaurant_id, dish_name, portion_cost, sell_price, notes)
     values ($1, $2, $3, $4, $5)
     returning id, dish_name, portion_cost::float8 as portion_cost,
               sell_price::float8 as sell_price, notes,
               updated_at::text as updated_at`,
    [auth.restaurant.id, dish, cost, sell, body.notes?.trim() ?? ""],
  );
  return NextResponse.json(withMargin(rows[0]!), { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    id?: number;
    dish_name?: string;
    portion_cost?: number;
    sell_price?: number;
    notes?: string;
  };
  if (!body.id) {
    return NextResponse.json({ error: "ID fehlt" }, { status: 400 });
  }

  const existing = await sql<MenuCost>(
    `select id, dish_name, portion_cost::float8 as portion_cost,
            sell_price::float8 as sell_price, notes,
            updated_at::text as updated_at
     from menu_costs where id = $1 and restaurant_id = $2`,
    [body.id, auth.restaurant.id],
  );
  if (!existing[0]) {
    return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
  }

  const dish = body.dish_name?.trim() || existing[0].dish_name;
  const cost =
    body.portion_cost !== undefined
      ? Number(body.portion_cost)
      : existing[0].portion_cost;
  const sell =
    body.sell_price !== undefined
      ? Number(body.sell_price)
      : existing[0].sell_price;
  const notes =
    body.notes !== undefined ? body.notes.trim() : existing[0].notes;

  if (!dish || !Number.isFinite(cost) || cost < 0 || !Number.isFinite(sell) || sell < 0) {
    return NextResponse.json({ error: "Ungültige Daten" }, { status: 400 });
  }

  const rows = await sql<MenuCost>(
    `update menu_costs set
       dish_name = $2,
       portion_cost = $3,
       sell_price = $4,
       notes = $5,
       updated_at = now()
     where id = $1 and restaurant_id = $6
     returning id, dish_name, portion_cost::float8 as portion_cost,
               sell_price::float8 as sell_price, notes,
               updated_at::text as updated_at`,
    [body.id, dish, cost, sell, notes, auth.restaurant.id],
  );
  return NextResponse.json(withMargin(rows[0]!));
}

export async function DELETE(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;
  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!id) {
    return NextResponse.json({ error: "ID fehlt" }, { status: 400 });
  }
  await sql("delete from menu_costs where id = $1 and restaurant_id = $2", [
    id,
    auth.restaurant.id,
  ]);
  return new NextResponse(null, { status: 204 });
}
