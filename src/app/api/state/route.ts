import { NextRequest, NextResponse } from "next/server";
import {
  ACCESS_BUILD,
  adminCodeIsWeak,
  isAdmin,
  requireAccess,
} from "@/lib/access";
import { monthBounds } from "@/lib/dates";
import { isSampleMode, sql } from "@/lib/db";
import { ensureDefaultShiftsForMonth } from "@/lib/defaultShifts";
import { openingHoursSummary } from "@/lib/openingHours";
import type {
  LeaveRequest,
  Person,
  Reservation,
  ReservationDayTotal,
  Shift,
} from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Authenticated schedule read. Requires admin code or a personal login code.
 * Staff: login-code flags hidden.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAccess(request);
  if (!auth.ok) return auth.response;

  const restaurant = auth.restaurant;
  const now = new Date();
  const year = Number(
    request.nextUrl.searchParams.get("year") ?? now.getFullYear(),
  );
  const month = Number(
    request.nextUrl.searchParams.get("month") ?? now.getMonth(),
  );
  const { start, end } = monthBounds(year, month);
  const admin = isAdmin(auth.session);

  const peopleRaw = await sql<Person>(
    `select id, name, color, work_start, work_end, created_at::text,
            (login_code_hash is not null) as has_login_code
     from people
     where restaurant_id = $1
     order by name`,
    [restaurant.id],
  );
  const isViewer = auth.session.role === "viewer";
  const people = admin
    ? peopleRaw
    : peopleRaw.map((p) => ({
        ...p,
        has_login_code: undefined,
        // Demo: first names only, no work-hour defaults.
        ...(isViewer
          ? {
              name: p.name.split(/\s+/)[0] || p.name,
              work_start: "",
              work_end: "",
            }
          : {}),
      }));

  // Seed missing default shifts only for admins, in small batches,
  // so anonymous/authenticated reads cannot trigger heavy writes.
  if (admin) {
    await ensureDefaultShiftsForMonth(
      year,
      month,
      restaurant.id,
      restaurant.opening_hours,
      { maxInserts: 20 },
    );
  }

  const shiftsRaw = await sql<Shift>(
    `select s.id, s.person_id, s.work_date::text as work_date,
            s.start_time, s.end_time, s.note,
            p.name as person_name, p.color as person_color
     from shifts s
     join people p on p.id = s.person_id
     where s.restaurant_id = $3
       and s.work_date >= $1::date and s.work_date <= $2::date
     order by s.work_date, s.start_time, p.name`,
    [start, end, restaurant.id],
  );
  const shifts = isViewer
    ? shiftsRaw.map((s) => ({
        ...s,
        note: "",
        person_name: (s.person_name || "").split(/\s+/)[0] || s.person_name,
      }))
    : shiftsRaw;

  const leaveRaw = await sql<LeaveRequest>(
    `select l.id, l.person_id, l.start_date::text as start_date,
            l.end_date::text as end_date, l.note, l.status,
            coalesce(l.leave_type, 'free_day') as leave_type,
            l.created_at::text as created_at,
            p.name as person_name, p.color as person_color
     from leave_requests l
     join people p on p.id = l.person_id
     where l.restaurant_id = $3
       and l.status <> 'cancelled'
       and l.start_date <= $2::date
       and l.end_date >= $1::date
     order by l.start_date, p.name`,
    [start, end, restaurant.id],
  );
  const leave = isViewer
    ? leaveRaw.map((l) => ({
        ...l,
        note: "",
        person_name: (l.person_name || "").split(/\s+/)[0] || l.person_name,
      }))
    : leaveRaw;

  const reservationsRaw = await sql<Reservation>(
    `select id, reservation_date::text as reservation_date,
            reservation_time, guest_count, guest_name, note,
            created_at::text
     from reservations
     where restaurant_id = $3
       and reservation_date >= $1::date and reservation_date <= $2::date
     order by reservation_date, reservation_time, guest_name`,
    [start, end, restaurant.id],
  );
  // Public demo: only occupancy totals — no guest names/notes/rows.
  const reservations = isViewer ? [] : reservationsRaw;

  const reservationTotals: ReservationDayTotal[] = [];
  for (const r of isViewer ? reservationsRaw : reservations) {
    const date = r.reservation_date;
    const existing = reservationTotals.find((t) => t.date === date);
    if (existing) {
      existing.guests += Number(r.guest_count || 0);
      existing.count += 1;
    } else {
      reservationTotals.push({
        date,
        guests: Number(r.guest_count || 0),
        count: 1,
      });
    }
  }

  const authPayload =
    auth.session.role === "admin"
      ? { role: "admin" as const, personId: null, personName: null }
      : auth.session.role === "viewer"
        ? { role: "viewer" as const, personId: null, personName: null }
        : {
            role: "staff" as const,
            personId: auth.session.personId,
            personName: auth.session.personName,
          };

  return NextResponse.json({
    sampleMode: isSampleMode(),
    build: ACCESS_BUILD,
    auth: authPayload,
    adminCodeWeak: admin ? adminCodeIsWeak(restaurant) : false,
    restaurant: {
      id: restaurant.id,
      slug: restaurant.slug,
      name: restaurant.name,
      timezone: restaurant.timezone,
      openingHours: restaurant.opening_hours,
      openingHoursSummary: openingHoursSummary(restaurant.opening_hours),
      plan: restaurant.plan,
    },
    people,
    shifts,
    leave,
    reservations,
    reservationTotals,
    year,
    month,
  });
}
