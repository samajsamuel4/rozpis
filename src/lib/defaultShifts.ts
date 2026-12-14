import { asDay, monthBounds, parseISODate, toISODate } from "@/lib/dates";
import { sql } from "@/lib/db";
import { isClosedDay, openingHoursFor } from "@/lib/hours";
import {
  DEFAULT_OPENING_HOURS,
  type WeekOpeningHours,
} from "@/lib/openingHours";

type LeaveSpan = {
  person_id: number;
  start_date: string;
  end_date: string;
};

type GlobalEnsure = typeof globalThis & {
  __rozpisEnsuredMonths?: Map<string, number>;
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
 * Ensure every colleague has a work shift on each open day in the month,
 * unless they already have Frei for that day.
 */
export async function ensureDefaultShiftsForMonth(
  year: number,
  month: number,
  restaurantId: number,
  hoursCfg: WeekOpeningHours = DEFAULT_OPENING_HOURS,
  opts: { maxInserts?: number } = {},
): Promise<void> {
  const maxInserts = Math.min(Math.max(opts.maxInserts ?? 20, 1), 40);
  const key = `${restaurantId}:${year}-${month}`;
  const g = globalThis as GlobalEnsure;
  g.__rozpisEnsuredMonths ??= new Map();
  const last = g.__rozpisEnsuredMonths.get(key) ?? 0;
  if (Date.now() - last < 10 * 60_000) return;

  const { start, end } = monthBounds(year, month);
  const people = await sql<{ id: number }>(
    "select id from people where restaurant_id = $1 order by id",
    [restaurantId],
  );
  if (people.length === 0) {
    g.__rozpisEnsuredMonths.set(key, Date.now());
    return;
  }

  const leave = await sql<LeaveSpan>(
    `select person_id, start_date::text as start_date, end_date::text as end_date
     from leave_requests
     where restaurant_id = $3
       and status <> 'cancelled'
       and start_date <= $2::date
       and end_date >= $1::date`,
    [start, end, restaurantId],
  );

  const existing = await sql<{ person_id: number; work_date: string }>(
    `select person_id, work_date::text as work_date
     from shifts
     where restaurant_id = $3
       and work_date >= $1::date and work_date <= $2::date`,
    [start, end, restaurantId],
  );
  const have = new Set(
    existing.map((r) => `${r.person_id}|${asDay(r.work_date)}`),
  );

  const missing: Array<{
    personId: number;
    day: string;
    start: string;
    end: string;
  }> = [];

  for (const iso of eachDay(start, end)) {
    if (isClosedDay(iso, hoursCfg)) continue;
    const hours = openingHoursFor(iso, hoursCfg);
    if (!hours) continue;

    for (const person of people) {
      const onLeave = leave.some(
        (l) => l.person_id === person.id && dayInLeave(iso, l),
      );
      if (onLeave) continue;
      const slot = `${person.id}|${iso}`;
      if (have.has(slot)) continue;
      missing.push({
        personId: person.id,
        day: iso,
        start: hours.start,
        end: hours.end,
      });
    }
  }

  const batch = missing.slice(0, maxInserts);
  for (const row of batch) {
    await sql(
      `insert into shifts (restaurant_id, person_id, work_date, start_time, end_time, note)
       values ($1, $2, $3::date, $4, $5, '')
       on conflict (person_id, work_date) do nothing`,
      [restaurantId, row.personId, row.day, row.start, row.end],
    );
  }

  if (missing.length <= maxInserts) {
    g.__rozpisEnsuredMonths.set(key, Date.now());
  }
}

export function invalidateDefaultShiftMemo(): void {
  const g = globalThis as GlobalEnsure;
  g.__rozpisEnsuredMonths?.clear();
}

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
  invalidateDefaultShiftMemo();
}
