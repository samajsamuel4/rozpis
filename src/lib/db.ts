import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const allowSample =
  process.env.ALLOW_SAMPLE_MODE === "1" ||
  process.env.NODE_ENV !== "production";

let pool: pg.Pool | undefined;

type GlobalDb = typeof globalThis & {
  __rozpisPglite?: Promise<PGlite>;
};

export function isSampleMode(): boolean {
  return databaseUrl === "";
}

function assertSampleAllowed(): void {
  if (databaseUrl !== "") return;
  if (allowSample) return;
  throw new Error(
    "Production requires DATABASE_URL. Sample/PGlite mode is disabled " +
      "(set ALLOW_SAMPLE_MODE=1 only for intentional local demos).",
  );
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await pool.query(text, params)).rows as T[];
  }
  assertSampleAllowed();
  const g = globalThis as GlobalDb;
  g.__rozpisPglite ??= startLocal().catch((error: unknown) => {
    g.__rozpisPglite = undefined;
    throw error;
  });
  return (await (await g.__rozpisPglite).query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  await seedSample(db);
  return db;
}

async function seedSample(db: PGlite): Promise<void> {
  const existing = await db.query<{ c: number }>(
    "select count(*)::int as c from people",
  );
  if ((existing.rows[0]?.c ?? 0) > 0) return;

  const rest = await db.query<{ id: number }>(
    `select id from restaurants where slug = 'fitz' limit 1`,
  );
  const restaurantId = rest.rows[0]?.id;
  if (!restaurantId) return;

  // Demo Fitz admin: fitz-demo-admin (same hash as migration 012).
  await db.query(
    `update restaurants
     set admin_code_hash = $2
     where id = $1 and (admin_code_hash is null or admin_code_hash = '')`,
    [
      restaurantId,
      "scrypt$16384$8$1$375b1f006aeb4dccf759c0882e3b3ff4$b2507afee63357bbed2477e861427167d1f7f992a2d5f43415b04559861e2ecf",
    ],
  );

  await db.query(
    `insert into people (restaurant_id, name, color) values
      ($1, 'Samuel', '#2f6f5e'),
      ($1, 'Mária', '#3d5a80'),
      ($1, 'Peter', '#8b5e3c'),
      ($1, 'Jana', '#5c4d7a')`,
    [restaurantId],
  );

  const people = await db.query<{ id: number; name: string }>(
    "select id, name from people where restaurant_id = $1 order by id",
    [restaurantId],
  );
  const byName = Object.fromEntries(people.rows.map((p) => [p.name, p.id]));
  const today = new Date();
  const y = today.getFullYear();
  const m = today.getMonth();
  const iso = (d: number) =>
    `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  const shifts: Array<[number, string, string, string]> = [
    [byName.Samuel, iso(3), "08:00", "16:00"],
    [byName.Samuel, iso(5), "08:00", "16:00"],
    [byName.Samuel, iso(10), "09:00", "17:00"],
    [byName.Mária, iso(3), "08:00", "14:00"],
    [byName.Mária, iso(4), "08:00", "16:00"],
    [byName.Peter, iso(5), "12:00", "20:00"],
    [byName.Peter, iso(11), "08:00", "16:00"],
    [byName.Jana, iso(6), "08:00", "16:00"],
    [byName.Jana, iso(12), "10:00", "18:00"],
  ];

  for (const [personId, date, start, end] of shifts) {
    await db.query(
      `insert into shifts (restaurant_id, person_id, work_date, start_time, end_time)
       values ($1, $2, $3, $4, $5)`,
      [restaurantId, personId, date, start, end],
    );
  }

  await db.query(
    `insert into leave_requests
       (restaurant_id, person_id, start_date, end_date, note, status, leave_type)
     values ($1, $2, $3, $4, $5, 'pending', 'vacation')`,
    [restaurantId, byName.Mária, iso(18), iso(20), "Familienangelegenheit"],
  );
  await db.query(
    `insert into leave_requests
       (restaurant_id, person_id, start_date, end_date, note, status, leave_type)
     values ($1, $2, $3, $4, $5, 'approved', 'free_day')`,
    [restaurantId, byName.Peter, iso(25), iso(26), "Frei"],
  );

  const reservations: Array<[string, string, number, string, string]> = [
    [iso(5), "18:30", 4, "Müller", "Fensterplatz"],
    [iso(5), "20:00", 2, "Horváth", ""],
    [iso(12), "19:00", 6, "Firma Adler", "Business"],
    [iso(18), "12:30", 3, "Novak", "Mittag"],
  ];
  for (const [date, time, count, name, note] of reservations) {
    await db.query(
      `insert into reservations
         (restaurant_id, reservation_date, reservation_time, guest_count, guest_name, note)
       values ($1, $2, $3, $4, $5, $6)`,
      [restaurantId, date, time, count, name, note],
    );
  }
}
