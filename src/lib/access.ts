import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import {
  loadAuthSession,
  purgeExpiredSessions,
  readSessionToken,
} from "@/lib/session";
import {
  requireRestaurant,
  type Restaurant,
} from "@/lib/tenant";

/**
 * Min length for admin EDIT_CODE (existing deploys may use 8+).
 * Prefer 16+ — UI warns when shorter.
 */
export const MIN_ADMIN_CODE_LENGTH = 8;
/** Min length for new personal staff login codes. */
export const MIN_STAFF_CODE_LENGTH = 8;
/** @deprecated Use MIN_ADMIN_CODE_LENGTH / MIN_STAFF_CODE_LENGTH. */
export const MIN_CODE_LENGTH = MIN_ADMIN_CODE_LENGTH;
/** Non-secret build stamp for deploy freshness. */
export const ACCESS_BUILD = "2026-12-14-session-r3";
const SIGNUP_WINDOW_MS = 60 * 60 * 1000;
const SIGNUP_MAX = 3;
const SIGNUP_GLOBAL_WINDOW_MS = 24 * 60 * 60 * 1000;
const SIGNUP_GLOBAL_MAX = 25;

const FAIL_WINDOW_MS = 15 * 60 * 1000;
const FAIL_MAX = 5;
const LOCK_MS = 15 * 60 * 1000;
const MUTATE_WINDOW_MS = 60 * 1000;
const MUTATE_MAX = 40;
const GATE_WINDOW_MS = 60 * 1000;
const GATE_MAX = 30;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 32;
const SCRYPT_PREFIX = "scrypt$";

export type AuthSession =
  | { role: "admin" }
  | { role: "staff"; personId: number; personName: string };

export type AuthOk = { ok: true; session: AuthSession; restaurant: Restaurant };
export type AuthFail = { ok: false; response: NextResponse };

type RateRow = {
  bucket: string;
  fail_count: number;
  window_start_ms: number | string;
  locked_until_ms: number | string;
  mutate_count: number;
  mutate_window_start_ms: number | string;
};

function num(value: number | string | undefined): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value !== "") return Number(value);
  return 0;
}

/**
 * Stable-ish client key for rate buckets (hash of forwarded IP + UA).
 * Lockouts are per-client so one attacker cannot lock the whole team.
 */
function clientKey(request: NextRequest): string {
  const fwd =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const realIp = request.headers.get("x-real-ip")?.trim() ?? "";
  const ua = request.headers.get("user-agent")?.slice(0, 96) ?? "";
  const raw = `${fwd || realIp || "unknown"}|${ua}`;
  return createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

function authBucket(request: NextRequest): string {
  return `auth:${clientKey(request)}`;
}

function mutateBucket(request: NextRequest): string {
  return `mutate:${clientKey(request)}`;
}

function gateBucket(request: NextRequest): string {
  return `gate:${clientKey(request)}`;
}

async function ensureBucket(bucket: string): Promise<void> {
  await sql(
    `insert into rate_limits (bucket) values ($1)
     on conflict (bucket) do nothing`,
    [bucket],
  );
}

async function loadBucket(bucket: string): Promise<RateRow> {
  await ensureBucket(bucket);
  const rows = await sql<RateRow>(
    `select bucket, fail_count, window_start_ms, locked_until_ms,
            mutate_count, mutate_window_start_ms
     from rate_limits where bucket = $1`,
    [bucket],
  );
  return rows[0]!;
}

async function lockedUntilMs(
  bucket: string,
  now: number,
): Promise<number | null> {
  const row = await loadBucket(bucket);
  const until = num(row.locked_until_ms);
  return until > now ? until : null;
}

async function recordAuthFailure(
  bucket: string,
  now: number,
): Promise<number | null> {
  await ensureBucket(bucket);
  const row = await loadBucket(bucket);
  let failCount = num(row.fail_count);
  let windowStart = num(row.window_start_ms);
  let lockedUntil = num(row.locked_until_ms);

  if (lockedUntil > now) return lockedUntil;

  if (windowStart === 0 || now - windowStart > FAIL_WINDOW_MS) {
    failCount = 0;
    windowStart = now;
  }
  failCount += 1;
  if (failCount >= FAIL_MAX) {
    lockedUntil = now + LOCK_MS;
    failCount = 0;
    windowStart = now;
  }

  await sql(
    `update rate_limits
     set fail_count = $2,
         window_start_ms = $3,
         locked_until_ms = $4,
         updated_at = now()
     where bucket = $1`,
    [bucket, failCount, windowStart, lockedUntil],
  );
  return lockedUntil > now ? lockedUntil : null;
}

async function clearAuthFailures(bucket: string): Promise<void> {
  await sql(
    `update rate_limits
     set fail_count = 0,
         window_start_ms = 0,
         locked_until_ms = 0,
         updated_at = now()
     where bucket = $1`,
    [bucket],
  );
}

async function recordMutation(bucket: string, now: number): Promise<boolean> {
  await ensureBucket(bucket);
  const row = await loadBucket(bucket);
  let mutateCount = num(row.mutate_count);
  let mutateWindow = num(row.mutate_window_start_ms);

  if (mutateWindow === 0 || now - mutateWindow > MUTATE_WINDOW_MS) {
    mutateCount = 0;
    mutateWindow = now;
  }
  if (mutateCount >= MUTATE_MAX) {
    return false;
  }
  mutateCount += 1;
  await sql(
    `update rate_limits
     set mutate_count = $2,
         mutate_window_start_ms = $3,
         updated_at = now()
     where bucket = $1`,
    [bucket, mutateCount, mutateWindow],
  );
  return true;
}

/**
 * Soft rate limit for the public gate roster (names only).
 * Reuses mutate_count on a dedicated bucket.
 */
export async function assertGateRateLimit(
  request: NextRequest,
): Promise<NextResponse | null> {
  const now = Date.now();
  const bucket = gateBucket(request);
  await ensureBucket(bucket);
  const row = await loadBucket(bucket);
  let count = num(row.mutate_count);
  let windowStart = num(row.mutate_window_start_ms);

  if (windowStart === 0 || now - windowStart > GATE_WINDOW_MS) {
    count = 0;
    windowStart = now;
  }
  if (count >= GATE_MAX) {
    return NextResponse.json(
      { error: "Zu viele Anfragen. Bitte kurz warten." },
      {
        status: 429,
        headers: { "Retry-After": "60" },
      },
    );
  }
  count += 1;
  await sql(
    `update rate_limits
     set mutate_count = $2,
         mutate_window_start_ms = $3,
         updated_at = now()
     where bucket = $1`,
    [bucket, count, windowStart],
  );
  return null;
}

function signupBucket(request: NextRequest): string {
  return `signup:${clientKey(request)}`;
}

async function bumpWindowCounter(
  bucket: string,
  windowMs: number,
  max: number,
  now: number,
): Promise<{ limited: boolean; retryAfter: number }> {
  await ensureBucket(bucket);
  const row = await loadBucket(bucket);
  let count = num(row.fail_count);
  let windowStart = num(row.window_start_ms);

  if (windowStart === 0 || now - windowStart > windowMs) {
    count = 0;
    windowStart = now;
  }
  if (count >= max) {
    return {
      limited: true,
      retryAfter: Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000)),
    };
  }
  count += 1;
  await sql(
    `update rate_limits
     set fail_count = $2,
         window_start_ms = $3,
         updated_at = now()
     where bucket = $1`,
    [bucket, count, windowStart],
  );
  return { limited: false, retryAfter: 0 };
}

/**
 * Rate limit self-serve Betrieb creation (per client + global daily cap).
 */
export async function assertSignupRateLimit(
  request: NextRequest,
): Promise<NextResponse | null> {
  const now = Date.now();
  const global = await bumpWindowCounter(
    "signup:global",
    SIGNUP_GLOBAL_WINDOW_MS,
    SIGNUP_GLOBAL_MAX,
    now,
  );
  if (global.limited) {
    return NextResponse.json(
      { error: "Heute keine weiteren Betriebe möglich. Bitte morgen erneut." },
      {
        status: 429,
        headers: { "Retry-After": String(global.retryAfter) },
      },
    );
  }

  const local = await bumpWindowCounter(
    signupBucket(request),
    SIGNUP_WINDOW_MS,
    SIGNUP_MAX,
    now,
  );
  if (local.limited) {
    return NextResponse.json(
      { error: "Zu viele neue Betriebe. Bitte später erneut versuchen." },
      {
        status: 429,
        headers: { "Retry-After": String(local.retryAfter) },
      },
    );
  }
  return null;
}

function configuredEditCode(): string | null {
  const fromEnv = process.env.EDIT_CODE?.trim() ?? "";
  return fromEnv !== "" ? fromEnv : null;
}

function codesMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function isLegacySha256Hash(stored: string): boolean {
  return /^[0-9a-f]{64}$/i.test(stored);
}

function isScryptHash(stored: string): boolean {
  return stored.startsWith(SCRYPT_PREFIX);
}

/** Salted scrypt digest for storing personal login codes. */
export function hashLoginCode(code: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(code, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return [
    "scrypt",
    String(SCRYPT_N),
    String(SCRYPT_R),
    String(SCRYPT_P),
    salt.toString("hex"),
    hash.toString("hex"),
  ].join("$");
}

/** Verify a personal login code against a stored hash (scrypt or legacy SHA-256). */
export function verifyLoginCode(code: string, stored: string): boolean {
  if (!stored) return false;

  if (isScryptHash(stored)) {
    const parts = stored.split("$");
    // scrypt$N$r$p$saltHex$hashHex
    if (parts.length !== 6) return false;
    const n = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const saltHex = parts[4]!;
    const hashHex = parts[5]!;
    if (!Number.isFinite(n) || !Number.isFinite(r) || !Number.isFinite(p)) {
      return false;
    }
    try {
      const expected = Buffer.from(hashHex, "hex");
      const actual = scryptSync(code, Buffer.from(saltHex, "hex"), expected.length, {
        N: n,
        r,
        p,
      });
      if (actual.length !== expected.length) return false;
      return timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }

  if (isLegacySha256Hash(stored)) {
    const legacy = createHash("sha256").update(code, "utf8").digest("hex");
    return codesMatch(legacy.toLowerCase(), stored.toLowerCase());
  }

  return false;
}

/** True when stored hash is unsalted legacy SHA-256 and should be upgraded. */
export function needsLoginHashUpgrade(stored: string): boolean {
  return isLegacySha256Hash(stored);
}

function requestHosts(request: NextRequest): Set<string> {
  const hosts = new Set<string>();
  const add = (raw: string | null | undefined) => {
    if (!raw) return;
    for (const part of raw.split(",")) {
      const h = part.trim().toLowerCase();
      if (!h) continue;
      hosts.add(h);
      hosts.add(h.split(":")[0]!);
    }
  };
  add(request.headers.get("x-forwarded-host"));
  add(request.headers.get("host"));
  // Published apps often rewrite Host to an internal name; Next's
  // resolved URL still carries the public hostname the browser used.
  try {
    add(request.nextUrl.host);
    add(request.nextUrl.hostname);
  } catch {
    /* ignore */
  }
  return hosts;
}

function originHost(originOrUrl: string | null): string | null {
  if (!originOrUrl) return null;
  try {
    return new URL(originOrUrl).host.toLowerCase();
  } catch {
    return null;
  }
}

function lockedResponse(lockedUntil: number, now: number): NextResponse {
  const retryAfter = Math.max(1, Math.ceil((lockedUntil - now) / 1000));
  return NextResponse.json(
    {
      error: "Zu viele falsche Codes. Bitte später erneut versuchen.",
    },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfter) },
    },
  );
}

/**
 * CSRF / cross-origin defense.
 * Allows same-origin / same-site. For missing or "none" Sec-Fetch-Site
 * (common on some mobile browsers), require Origin/Referer to match the
 * public host Next resolved — not only the possibly-rewritten Host header.
 */
export function assertSameOrigin(request: NextRequest): NextResponse | null {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");

  if (site === "cross-site") {
    return NextResponse.json(
      { error: "Cross-Site-Anfrage verboten" },
      { status: 403 },
    );
  }
  if (site === "same-origin" || site === "same-site") {
    return null;
  }

  const fromOrigin = originHost(origin) ?? originHost(referer);
  if (!fromOrigin) {
    return NextResponse.json(
      { error: "Anfrage-Ursprung fehlt" },
      { status: 403 },
    );
  }

  const allowed = requestHosts(request);
  if (allowed.size === 0) {
    return NextResponse.json(
      { error: "Anfrage-Ursprung verboten" },
      { status: 403 },
    );
  }
  if (allowed.has(fromOrigin) || allowed.has(fromOrigin.split(":")[0]!)) {
    return null;
  }

  return NextResponse.json(
    { error: "Anfrage-Ursprung verboten" },
    { status: 403 },
  );
}

async function upgradeLoginHashIfNeeded(
  personId: number,
  code: string,
  stored: string,
): Promise<void> {
  if (!needsLoginHashUpgrade(stored)) return;
  try {
    await sql(
      `update people set login_code_hash = $2 where id = $1`,
      [personId, hashLoginCode(code)],
    );
  } catch {
    /* best-effort upgrade */
  }
}

/**
 * Resolve X-Edit-Code as per-tenant admin hash, personal staff code,
 * or legacy platform EDIT_CODE only when this restaurant has no own admin hash.
 * EDIT_CODE must never unlock arbitrary tenants in multi-tenant mode.
 */
async function resolveCode(
  provided: string,
  restaurant: Restaurant,
): Promise<AuthSession | null> {
  if (
    restaurant.admin_code_hash &&
    verifyLoginCode(provided, restaurant.admin_code_hash)
  ) {
    return { role: "admin" };
  }

  // Legacy single-secret path (e.g. Fitz before tenant admin hash).
  if (!restaurant.admin_code_hash) {
    const expected = configuredEditCode();
    if (
      expected &&
      expected.length >= MIN_ADMIN_CODE_LENGTH &&
      codesMatch(provided, expected)
    ) {
      return { role: "admin" };
    }
  }

  const rows = await sql<{
    id: number;
    name: string;
    login_code_hash: string;
  }>(
    `select id, name, login_code_hash from people
     where restaurant_id = $1 and login_code_hash is not null`,
    [restaurant.id],
  );

  let matched: { id: number; name: string; stored: string } | null = null;
  for (const row of rows) {
    if (verifyLoginCode(provided, row.login_code_hash)) {
      matched = { id: row.id, name: row.name, stored: row.login_code_hash };
    }
  }
  if (matched) {
    await upgradeLoginHashIfNeeded(matched.id, provided, matched.stored);
    return {
      role: "staff",
      personId: matched.id,
      personName: matched.name,
    };
  }
  return null;
}

/**
 * Whether the plaintext code is already used by another person
 * in the same restaurant (scrypt salts prevent hash equality checks).
 */
export async function loginCodeTakenByOther(
  code: string,
  restaurantId: number,
  excludeId?: number,
): Promise<boolean> {
  const rows = await sql<{ id: number; login_code_hash: string }>(
    `select id, login_code_hash from people
     where restaurant_id = $1 and login_code_hash is not null`,
    [restaurantId],
  );
  for (const row of rows) {
    if (excludeId != null && row.id === excludeId) continue;
    if (verifyLoginCode(code, row.login_code_hash)) return true;
  }
  return false;
}

export function adminCodeIsWeak(restaurant?: Restaurant): boolean {
  if (restaurant?.admin_code_hash) return false;
  const expected = configuredEditCode();
  if (!expected) return true;
  return expected.length < 16;
}

async function authenticate(
  request: NextRequest,
  opts: {
    mutate: boolean;
    missingCodeError: string;
    /** When true, only accept X-Edit-Code (login), not an existing cookie. */
    codeOnly?: boolean;
  },
): Promise<AuthOk | AuthFail> {
  const originBlock = assertSameOrigin(request);
  if (originBlock) return { ok: false, response: originBlock };

  const tenant = await requireRestaurant(request);
  if (!tenant.ok) return tenant;
  const restaurant = tenant.restaurant;

  const now = Date.now();
  const aBucket = authBucket(request);

  const lockedUntil = await lockedUntilMs(aBucket, now);
  if (lockedUntil) {
    return { ok: false, response: lockedResponse(lockedUntil, now) };
  }

  // Preferred path: opaque httpOnly session cookie (no raw code on the client).
  if (!opts.codeOnly) {
    const cookieToken = readSessionToken(request);
    if (cookieToken) {
      const cookieSession = await loadAuthSession(cookieToken, restaurant.id);
      if (cookieSession) {
        if (opts.mutate) {
          const mBucket = mutateBucket(request);
          if (!(await recordMutation(mBucket, now))) {
            return {
              ok: false,
              response: NextResponse.json(
                { error: "Zu viele Änderungen. Bitte kurz warten." },
                {
                  status: 429,
                  headers: { "Retry-After": "60" },
                },
              ),
            };
          }
        }
        return { ok: true, session: cookieSession, restaurant };
      }
    }
  }

  const expected = configuredEditCode();
  const hasTenantAdmin = Boolean(restaurant.admin_code_hash);
  const legacyEnvOk =
    !hasTenantAdmin &&
    Boolean(expected) &&
    (expected?.length ?? 0) >= MIN_ADMIN_CODE_LENGTH;
  if (!hasTenantAdmin && !legacyEnvOk) {
    if (expected && expected.length > 0 && expected.length < MIN_ADMIN_CODE_LENGTH) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: `EDIT_CODE muss mindestens ${MIN_ADMIN_CODE_LENGTH} Zeichen haben.`,
          },
          { status: 503 },
        ),
      };
    }
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Zugang deaktiviert: kein Admin-Code für diesen Betrieb.",
        },
        { status: 503 },
      ),
    };
  }

  const provided = request.headers.get("x-edit-code")?.trim() ?? "";
  if (!provided || provided.length < MIN_ADMIN_CODE_LENGTH) {
    if (provided) {
      const until = await recordAuthFailure(aBucket, now);
      if (until) {
        return { ok: false, response: lockedResponse(until, now) };
      }
    }
    return {
      ok: false,
      response: NextResponse.json(
        { error: opts.missingCodeError },
        { status: 401 },
      ),
    };
  }

  const session = await resolveCode(provided, restaurant);
  if (!session) {
    const until = await recordAuthFailure(aBucket, now);
    if (until) {
      return { ok: false, response: lockedResponse(until, now) };
    }
    return {
      ok: false,
      response: NextResponse.json(
        { error: opts.missingCodeError },
        { status: 401 },
      ),
    };
  }

  await clearAuthFailures(aBucket);
  void purgeExpiredSessions();

  if (opts.mutate) {
    const mBucket = mutateBucket(request);
    if (!(await recordMutation(mBucket, now))) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Zu viele Änderungen. Bitte kurz warten." },
          {
            status: 429,
            headers: { "Retry-After": "60" },
          },
        ),
      };
    }
  }

  return { ok: true, session, restaurant };
}

/** Authenticated read (schedule / shopping). */
export async function requireAccess(
  request: NextRequest,
): Promise<AuthOk | AuthFail> {
  return authenticate(request, {
    mutate: false,
    missingCodeError: "Sitzung abgelaufen — bitte erneut anmelden.",
  });
}

/**
 * Login gate check — code header only (issues a session cookie afterward).
 */
export async function requireUnlock(
  request: NextRequest,
): Promise<AuthOk | AuthFail> {
  return authenticate(request, {
    mutate: false,
    missingCodeError: "Code ungültig.",
    codeOnly: true,
  });
}

/** Authenticated write (CSRF + mutation throttle). */
export async function requireMutate(
  request: NextRequest,
): Promise<AuthOk | AuthFail> {
  return authenticate(request, {
    mutate: true,
    missingCodeError: "Für Änderungen Code senden (Header X-Edit-Code).",
  });
}

/** Admin-only write gate. */
export async function requireAdmin(
  request: NextRequest,
): Promise<AuthOk | AuthFail> {
  const result = await requireMutate(request);
  if (!result.ok) return result;
  if (result.session.role !== "admin") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Nur Admin darf das ändern." },
        { status: 403 },
      ),
    };
  }
  return result;
}

export function isAdmin(session: AuthSession): boolean {
  return session.role === "admin";
}

export function sessionPersonId(session: AuthSession): number | null {
  return session.role === "staff" ? session.personId : null;
}

/** Staff may only act on their own person_id; admin on anyone. */
export function assertPersonScope(
  session: AuthSession,
  personId: number,
): NextResponse | null {
  if (session.role === "admin") return null;
  if (session.personId === personId) return null;
  return NextResponse.json(
    { error: "Nur eigene Einträge erlaubt." },
    { status: 403 },
  );
}

/** @deprecated Prefer requireAccess — kept for gradual call-site updates. */
export async function assertCanAccess(
  request: NextRequest,
): Promise<NextResponse | null> {
  const result = await requireAccess(request);
  return result.ok ? null : result.response;
}

/** @deprecated Prefer requireMutate. */
export async function assertCanMutate(
  request: NextRequest,
): Promise<NextResponse | null> {
  const result = await requireMutate(request);
  return result.ok ? null : result.response;
}
