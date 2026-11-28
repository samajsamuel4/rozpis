import { asDay, monthBounds, parseISODate, toISODate } from "@/lib/dates";
import { sql } from "@/lib/db";
import { isClosedDay, openingHoursFor } from "@/lib/hours";

type LeaveSpan = {
  person_id: number;
  start_date: string;
  end_date: string;
};

function dayInLeave(iso: string, leave: LeaveSpan): boolean {
  const d = asDay(iso);
  return d >= asDay(leave.start_date) && d <= asDay(leave.end_date);
}

function eachDay(startIso: string, endIso: string): string[] {
  const out: string[] = [];
  const cur = parseISODate(startIso);
  const end = parseISODate(endIso);
  for (let d = new Date(cur); d <= end; d.setDate(d.getDate() + 1)) {
    out.push(toISODate(d));
  }
  return out;
}

/**
 * Ensure every colleague has a work shift on each open day (not Monday)
 * in the month, unless they already have Frei for that day.
 * Existing shift rows are left untouched (ON CONFLICT DO NOTHING).
 */
export async function ensureDefaultShiftsForMonth(
  year: number,
  month: number,
): Promise<void> {
  const { start, end } = monthBounds(year, month);
  const people = await sql<{ id: number }>("select id from people order by id");
  if (people.length === 0) return;

  const leave = await sql<LeaveSpan>(
    `select person_id, start_date::text as start_date, end_date::text as end_date
     from leave_requests
     where status <> 'cancelled'
       and start_date <= $2::date
       and end_date >= $1::date`,
    [start, end],
  );

  for (const iso of eachDay(start, end)) {
    if (isClosedDay(iso)) continue;
    const hours = openingHoursFor(iso);
    if (!hours) continue;

    for (const person of people) {
      const onLeave = leave.some(
        (l) => l.person_id === person.id && dayInLeave(iso, l),
      );
      if (onLeave) continue;

      await sql(
        `insert into shifts (person_id, work_date, start_time, end_time, note)
         values ($1, $2::date, $3, $4, '')
         on conflict (person_id, work_date) do nothing`,
        [person.id, iso, hours.start, hours.end],
      );
    }
  }
}

/** Remove work shifts while Frei covers those days. */
export async function clearShiftsForLeave(
  personId: number,
  startDate: string,
  endDate: string,
): Promise<void> {
  await sql(
    `delete from shifts
     where person_id = $1
       and work_date >= $2::date
       and work_date <= $3::date`,
    [personId, startDate, endDate],
  );
}
