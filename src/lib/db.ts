import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: pg.Pool | undefined;

type GlobalDb = typeof globalThis & {
  __rozpisPglite?: Promise<PGlite>;
};

export function isSampleMode(): boolean {
  return databaseUrl === "";
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await pool.query(text, params)).rows as T[];
  }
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

  // Sample personal login hashes for samuel-demo1 / maria-demo1 / peter-demo1 / jana-demo1
  await db.exec(`
    insert into people (name, color, login_code_hash) values
      ('Samuel', '#2f6f5e', '5065fa1a29d1f02724332a63341fa51aca0ca1364b9f7997b055f3bf614ca5b4'),
      ('Mária', '#3d5a80', 'abb9060d0fcdf79927fd4fc2f48544c5f192a3b528d7c8578aed0dd94059d884'),
      ('Peter', '#8b5e3c', '64c4b4e48b35c82a23b025e76d5d3bc73a77b270eaa26ff9456d202089e89abd'),
      ('Jana', '#5c4d7a', 'dfc32ed3594f792342e262e274e883e9ed82c4b617d33266c407d34ec13c44ac');
  `);

  const people = await db.query<{ id: number; name: string }>(
    "select id, name from people order by id",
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
      `insert into shifts (person_id, work_date, start_time, end_time)
       values ($1, $2, $3, $4)`,
      [personId, date, start, end],
    );
  }

  await db.query(
    `insert into leave_requests (person_id, start_date, end_date, note, status, leave_type)
     values ($1, $2, $3, $4, 'pending', 'vacation')`,
    [byName.Mária, iso(18), iso(20), "Familienangelegenheit"],
  );
  await db.query(
    `insert into leave_requests (person_id, start_date, end_date, note, status, leave_type)
     values ($1, $2, $3, $4, 'approved', 'free_day')`,
    [byName.Peter, iso(25), iso(26), "Frei"],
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
         (reservation_date, reservation_time, guest_count, guest_name, note)
       values ($1, $2, $3, $4, $5)`,
      [date, time, count, name, note],
    );
  }
}
