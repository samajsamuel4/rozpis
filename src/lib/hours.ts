import { asDay, parseISODate } from "@/lib/dates";
import {
  DEFAULT_OPENING_HOURS,
  type OpeningHours,
  type WeekOpeningHours,
} from "@/lib/openingHours";

export type { OpeningHours, WeekOpeningHours };

/** 0 = Monday … 6 = Sunday (matches calendarCells Monday-first) */
export function weekdayIndex(iso: string): number {
  return (parseISODate(asDay(iso)).getDay() + 6) % 7;
}

export function isClosedDay(
  iso: string,
  hours: WeekOpeningHours = DEFAULT_OPENING_HOURS,
): boolean {
  return openingHoursFor(iso, hours) == null;
}

export function openingHoursFor(
  iso: string,
  hours: WeekOpeningHours = DEFAULT_OPENING_HOURS,
): OpeningHours | null {
  const wd = weekdayIndex(iso);
  const slot = hours[String(wd)];
  if (!slot) return null;
  return { start: slot.start, end: slot.end };
}

/** @deprecated Prefer openingHoursSummary(restaurant.opening_hours). */
export const OPENING_HOURS_SUMMARY =
  "Mo geschlossen · Di–Do 16–22 · Fr–Sa 11–22";
