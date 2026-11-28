import { NextRequest, NextResponse } from "next/server";
import {
  assertPersonScope,
  isAdmin,
  requireMutate,
} from "@/lib/access";
import {
  clearShiftsForLeave,
  invalidateDefaultShiftMemo,
} from "@/lib/defaultShifts";
import { sql } from "@/lib/db";
import type { LeaveRequest, LeaveType } from "@/lib/types";

export const dynamic = "force-dynamic";

const LEAVE_TYPES: LeaveType[] = ["free_day", "vacation"];

export async function POST(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    person_id?: number;
    start_date?: string;
    end_date?: string;
    note?: string;
    leave_type?: string;
  };
  if (!body.person_id || !body.start_date || !body.end_date) {
    return NextResponse.json(
      { error: "Person und Zeitraum sind Pflicht" },
      { status: 400 },
    );
  }
  const scope = assertPersonScope(auth.session, body.person_id);
  if (scope) return scope;

  if (body.end_date < body.start_date) {
    return NextResponse.json(
      { error: "Ende muss nach dem Start liegen" },
      { status: 400 },
    );
  }
  const leaveType = (body.leave_type ?? "free_day") as LeaveType;
  if (!LEAVE_TYPES.includes(leaveType)) {
    return NextResponse.json(
      { error: "Ungültiger Abwesenheitstyp" },
      { status: 400 },
    );
  }
  const rows = await sql<LeaveRequest>(
    `insert into leave_requests (person_id, start_date, end_date, note, status, leave_type)
     values ($1, $2::date, $3::date, $4, 'pending', $5)
     returning id, person_id, start_date::text as start_date,
               end_date::text as end_date, note, status, leave_type,
               created_at::text`,
    [
      body.person_id,
      body.start_date,
      body.end_date,
      body.note?.trim() ?? "",
      leaveType,
    ],
  );
  // Frei replaces default Arbeit for those days.
  await clearShiftsForLeave(body.person_id, body.start_date, body.end_date);
  return NextResponse.json(rows[0], { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireMutate(request);
  if (!auth.ok) return auth.response;

  const body = (await request.json()) as {
    id?: number;
    status?: "pending" | "approved" | "cancelled";
  };
  if (!body.id || !body.status) {
    return NextResponse.json({ error: "ID oder Status fehlt" }, { status: 400 });
  }
  if (!["pending", "approved", "cancelled"].includes(body.status)) {
    return NextResponse.json({ error: "Ungültiger Status" }, { status: 400 });
  }

  const existing = await sql<{ person_id: number }>(
    "select person_id from leave_requests where id = $1",
    [body.id],
  );
  if (!existing[0]) {
    return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
  }

  // Approve / reopen: admin only. Staff may cancel their own request.
  if (body.status !== "cancelled" && !isAdmin(auth.session)) {
    return NextResponse.json(
      { error: "Nur Admin darf genehmigen." },
      { status: 403 },
    );
  }
  if (body.status === "cancelled") {
    const scope = assertPersonScope(auth.session, existing[0].person_id);
    if (scope) return scope;
  }

  const rows = await sql<LeaveRequest>(
    `update leave_requests set status = $2
     where id = $1
     returning id, person_id, start_date::text as start_date,
               end_date::text as end_date, note, status,
               coalesce(leave_type, 'free_day') as leave_type,
               created_at::text`,
    [body.id, body.status],
  );
  if (!rows[0]) {
    return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
  }
  if (body.status === "pending" || body.status === "approved") {
    await clearShiftsForLeave(
      rows[0].person_id,
      rows[0].start_date,
      rows[0].end_date,
    );
  } else if (body.status === "cancelled") {
    // Allow default Arbeit refill on next calendar load.
    invalidateDefaultShiftMemo();
  }
  return NextResponse.json(rows[0]);
}
