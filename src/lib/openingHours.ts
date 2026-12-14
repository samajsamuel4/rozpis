export type OpeningHours = { start: string; end: string };

export type WeekOpeningHours = Record<string, OpeningHours | null>;

export const DEFAULT_OPENING_HOURS: WeekOpeningHours = {
  "0": null,
  "1": { start: "16:00", end: "22:00" },
  "2": { start: "16:00", end: "22:00" },
  "3": { start: "16:00", end: "22:00" },
  "4": { start: "11:00", end: "22:00" },
  "5": { start: "11:00", end: "22:00" },
  "6": { start: "11:00", end: "22:00" },
};

export function parseOpeningHours(raw: unknown): WeekOpeningHours {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_OPENING_HOURS };
  const src = raw as Record<string, unknown>;
  const out: WeekOpeningHours = { ...DEFAULT_OPENING_HOURS };
  for (let i = 0; i <= 6; i++) {
    const key = String(i);
    const val = src[key];
    if (val == null) {
      out[key] = null;
      continue;
    }
    if (
      typeof val === "object" &&
      val !== null &&
      "start" in val &&
      "end" in val &&
      typeof (val as OpeningHours).start === "string" &&
      typeof (val as OpeningHours).end === "string"
    ) {
      out[key] = {
        start: (val as OpeningHours).start,
        end: (val as OpeningHours).end,
      };
    }
  }
  return out;
}

export function openingHoursSummary(hours: WeekOpeningHours): string {
  const label = (i: number) =>
    ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][i]!;
  const parts: string[] = [];
  for (let i = 0; i <= 6; i++) {
    const h = hours[String(i)];
    if (!h) {
      parts.push(`${label(i)} zu`);
    } else {
      parts.push(`${label(i)} ${h.start.slice(0, 5)}–${h.end.slice(0, 5)}`);
    }
  }
  const same =
    hours["0"] == null &&
    hours["1"]?.start === "16:00" &&
    hours["1"]?.end === "22:00" &&
    hours["4"]?.start === "11:00";
  if (same) {
    return "Mo geschlossen · Di–Do 16–22 · Fr–So 11–22";
  }
  return parts.join(" · ");
}
