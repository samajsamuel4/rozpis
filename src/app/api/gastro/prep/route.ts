import { NextRequest, NextResponse } from "next/server";
import { requireMemberAccess, requireMutate } from "@/lib/access";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export type PrepTask = {
  id: number;
  title: string;
  station: string;
  done: boolean;
  sort_order: number;
  created_at: string;
};

export async function GET(request: NextRequest) {
  const auth = await requireMemberAccess(request);
  if (!auth.ok) return auth.response;

  const items = await sql<PrepTask>(
    `select id, title, station, done, sort_order, created_at::text
     from prep_tasks
     where restaurant_id = $1
     order by sort_order, id`,
    [auth.restaurant.id],
  );
  return NextResponse.json({ items });
}

export async function POST(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    title?: string;
    station?: string;
  };
  const title = body.title?.trim() ?? "";
  if (!title) {
    return NextResponse.json({ error: "Titel ist Pflicht" }, { status: 400 });
  }
  const station = body.station?.trim() || "küche";

  const max = await sql<{ m: number }>(
    `select coalesce(max(sort_order), 0)::int as m
     from prep_tasks where restaurant_id = $1`,
    [auth.restaurant.id],
  );

  const rows = await sql<PrepTask>(
    `insert into prep_tasks (restaurant_id, title, station, sort_order)
     values ($1, $2, $3, $4)
     returning id, title, station, done, sort_order, created_at::text`,
    [auth.restaurant.id, title, station, (max[0]?.m ?? 0) + 1],
  );
  return NextResponse.json(rows[0], { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    id?: number;
    title?: string;
    station?: string;
    done?: boolean;
  };
  if (!body.id) {
    return NextResponse.json({ error: "ID fehlt" }, { status: 400 });
  }

  const existing = await sql<PrepTask>(
    `select id, title, station, done, sort_order, created_at::text
     from prep_tasks where id = $1 and restaurant_id = $2`,
    [body.id, auth.restaurant.id],
  );
  if (!existing[0]) {
    return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
  }

  const title = body.title?.trim() || existing[0].title;
  const station = body.station?.trim() || existing[0].station;
  const done =
    body.done !== undefined ? Boolean(body.done) : existing[0].done;

  const rows = await sql<PrepTask>(
    `update prep_tasks set title = $2, station = $3, done = $4
     where id = $1 and restaurant_id = $5
     returning id, title, station, done, sort_order, created_at::text`,
    [body.id, title, station, done, auth.restaurant.id],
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
  await sql("delete from prep_tasks where id = $1 and restaurant_id = $2", [
    id,
    auth.restaurant.id,
  ]);
  return new NextResponse(null, { status: 204 });
}
