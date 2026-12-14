import { NextRequest, NextResponse } from "next/server";
import { assertPersonScope, requireMutate } from "@/lib/access";
import { sql } from "@/lib/db";
import type { Shift } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    person_id?: number;
    work_date?: string;
    start_time?: string;
    end_time?: string;
    note?: string;
  };
  if (!body.person_id || !body.work_date) {
    return NextResponse.json(
      { error: "Person und Datum sind Pflicht" },
      { status: 400 },
    );
  }
  const scope = assertPersonScope(auth.session, body.person_id);
  if (scope) return scope;

  const owned = await sql<{ id: number }>(
    `select id from people where id = $1 and restaurant_id = $2`,
    [body.person_id, auth.restaurant.id],
  );
  if (!owned[0]) {
    return NextResponse.json({ error: "Person nicht gefunden" }, { status: 404 });
  }

  const start = body.start_time?.trim() || "08:00";
  const end = body.end_time?.trim() || "16:00";
  const note = body.note?.trim() ?? "";

  const rows = await sql<Shift>(
    `insert into shifts (restaurant_id, person_id, work_date, start_time, end_time, note, updated_at)
     values ($1, $2, $3::date, $4, $5, $6, now())
     on conflict (person_id, work_date) do update set
       start_time = excluded.start_time,
       end_time = excluded.end_time,
       note = excluded.note,
       restaurant_id = excluded.restaurant_id,
       updated_at = now()
     returning id, person_id, work_date::text as work_date,
               start_time, end_time, note`,
    [auth.restaurant.id, body.person_id, body.work_date, start, end, note],
  );
  return NextResponse.json(rows[0], { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const id = Number(request.nextUrl.searchParams.get("id"));
  const personId = Number(request.nextUrl.searchParams.get("person_id"));
  const workDate = request.nextUrl.searchParams.get("work_date");

  if (id) {
    const existing = await sql<{ person_id: number }>(
      "select person_id from shifts where id = $1 and restaurant_id = $2",
      [id, auth.restaurant.id],
    );
    if (!existing[0]) {
      return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
    }
    const scope = assertPersonScope(auth.session, existing[0].person_id);
    if (scope) return scope;
    await sql("delete from shifts where id = $1 and restaurant_id = $2", [
      id,
      auth.restaurant.id,
    ]);
    return new NextResponse(null, { status: 204 });
  }
  if (personId && workDate) {
    const scope = assertPersonScope(auth.session, personId);
    if (scope) return scope;
    await sql(
      `delete from shifts
       where person_id = $1 and work_date = $2::date and restaurant_id = $3`,
      [personId, workDate, auth.restaurant.id],
    );
    return new NextResponse(null, { status: 204 });
  }
  return NextResponse.json(
    { error: "ID oder Person+Datum fehlt" },
    { status: 400 },
  );
}
