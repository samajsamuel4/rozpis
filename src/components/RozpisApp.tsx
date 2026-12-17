"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  asDay,
  calendarCells,
  formatDayAt,
  formatShortRange,
  monthTitle,
  toISODate,
  weekdayLabels,
} from "@/lib/dates";
import type {
  AppState,
  AuthInfo,
  LeaveRequest,
  LeaveType,
  Person,
  Reservation,
  Shift,
} from "@/lib/types";
import {
  LEAVE_TYPE_AT,
  LEAVE_TYPE_COLORS,
} from "@/lib/types";
import ShoppingList from "@/components/ShoppingList";
import GastroPack from "@/components/GastroPack";
import SecretFoodTetris from "@/components/SecretFoodTetris";
import TimeWheelPicker from "@/components/TimeWheelPicker";
import {
  formatHoursAt,
  sumShiftHours,
} from "@/lib/attendance";
import {
  formatDurationAt,
  openCountdownAt,
  type OpenCountdown,
} from "@/lib/countdown";
import {
  isClosedDay,
  openingHoursFor,
} from "@/lib/hours";
import { DEFAULT_OPENING_HOURS } from "@/lib/openingHours";

function storageKeys(slug: string) {
  const s = slug || "fitz";
  return {
    who: `rozpis:${s}:who-am-i`,
    filter: `rozpis:${s}:person-filter`,
  };
}

type EnterPhase = "idle" | "zoom-in" | "zoom-out" | "done";

type Modal =
  | { type: "day"; date: string }
  | { type: "leave" }
  | { type: "people" }
  | { type: "reservation"; date?: string }
  | { type: "shopping" }
  | { type: "gastro" }
  | null;

/** Sheets must mount on document.body — ancestors with transform (e.g. enter
 *  animation) otherwise become the fixed containing block and clip off-screen. */
function ModalPortal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  if (!mounted) return null;
  return createPortal(children, document.body);
}

const STATUS_AT: Record<LeaveRequest["status"], string> = {
  pending: "Offen",
  approved: "Genehmigt",
  cancelled: "Storniert",
};

function parseLocalDay(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

export default function RozpisApp({
  restaurantSlug = "fitz",
}: {
  restaurantSlug?: string;
}) {
  const slug = restaurantSlug.trim().toLowerCase() || "fitz";
  const keys = useMemo(() => storageKeys(slug), [slug]);
  const now = useMemo(() => new Date(), []);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [whoId, setWhoId] = useState<number | null>(null);
  /** null = Alle Kollegen. */
  const [filterPersonId, setFilterPersonId] = useState<number | null>(null);
  const [clock, setClock] = useState(() => new Date());
  const [modal, setModal] = useState<Modal>(null);
  const [busy, setBusy] = useState(false);
  const [editDraft, setEditDraft] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [auth, setAuth] = useState<AuthInfo | null>(null);
  const [booting, setBooting] = useState(true);
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [enterPhase, setEnterPhase] = useState<EnterPhase>("idle");
  const [tetrisOpen, setTetrisOpen] = useState(false);
  const [gateRestaurantName, setGateRestaurantName] = useState<string | null>(
    null,
  );
  const [demoViewable, setDemoViewable] = useState(false);
  const [showCodeLogin, setShowCodeLogin] = useState(false);
  const [tipDismissed, setTipDismissed] = useState(false);
  const logoPressRef = useRef<number | null>(null);
  const isAdmin = auth?.role === "admin";
  const isViewer = auth?.role === "viewer";
  const canEdit = unlocked && !isViewer;
  const brandName = state?.restaurant?.name || gateRestaurantName || "Rozpis";
  const hoursCfg = state?.restaurant?.openingHours || DEFAULT_OPENING_HOURS;
  const timezone = state?.restaurant?.timezone || "Europe/Vienna";

  function apiHeaders(code?: string, json = false): HeadersInit {
    const headers: HeadersInit = {
      "x-restaurant-slug": slug,
    };
    if (json) headers["content-type"] = "application/json";
    // Raw unlock code is only sent once at login; afterward the httpOnly cookie auth's.
    const token = (code ?? "").trim();
    if (token) headers["x-edit-code"] = token;
    return headers;
  }

  // Phone: lock page scroll while any sheet/picker is open — only the sheet scrolls.
  useEffect(() => {
    const open = modal != null || tetrisOpen;
    document.documentElement.classList.toggle("modal-open", open);
    document.body.classList.toggle("modal-open", open);
    return () => {
      document.documentElement.classList.remove("modal-open");
      document.body.classList.remove("modal-open");
    };
  }, [modal, tetrisOpen]);

  function clearLogoPress() {
    if (logoPressRef.current != null) {
      window.clearTimeout(logoPressRef.current);
      logoPressRef.current = null;
    }
  }

  function startLogoPress() {
    clearLogoPress();
    logoPressRef.current = window.setTimeout(() => {
      logoPressRef.current = null;
      setTetrisOpen(true);
    }, 650);
  }

  const load = useCallback(async (y: number, m: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/state?year=${y}&month=${m}`, {
        cache: "no-store",
        credentials: "same-origin",
        headers: apiHeaders(),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (res.status === 401) {
          setUnlocked(false);
          setEditDraft("");
          setAuth(null);
          setState(null);
        }
        throw new Error(
          j?.error ||
            (res.status === 429
              ? "Zu viele Anfragen. Bitte später erneut versuchen."
              : res.status === 401
                ? "Sitzung abgelaufen"
                : "Dienstplan konnte nicht geladen werden"),
        );
      }
      const data = (await res.json()) as AppState;
      setState(data);
      if (data.auth) setAuth(data.auth);
      setUnlocked(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ladefehler");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    if (!unlocked) return;
    void load(year, month);
  }, [year, month, load, unlocked]);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(`rozpis:${slug}:tip-dismissed`) === "1") {
        setTipDismissed(true);
      }
    } catch {
      /* ignore */
    }
  }, [slug]);

  function dismissTip() {
    setTipDismissed(true);
    try {
      sessionStorage.setItem(`rozpis:${slug}:tip-dismissed`, "1");
    } catch {
      /* ignore */
    }
  }

  const enterWithCode = useCallback(
    async (code: string) => {
      const trimmed = code.trim();
      if (!trimmed) {
        setGateError("Bitte Code eingeben");
        setBooting(false);
        return false;
      }
      if (trimmed.length < 8) {
        setGateError("Code muss mindestens 8 Zeichen haben");
        setBooting(false);
        return false;
      }
      setGateBusy(true);
      setGateError(null);
      try {
        const res = await fetch("/api/unlock", {
          method: "POST",
          credentials: "same-origin",
          headers: apiHeaders(trimmed, true),
          body: JSON.stringify({}),
        });
        const j = (await res.json().catch(() => null)) as {
          error?: string;
          ok?: boolean;
          role?: "admin" | "staff" | "viewer";
          personId?: number | null;
          personName?: string | null;
        } | null;
        if (!res.ok) {
          if (res.status === 429) {
            throw new Error(
              j?.error ||
                "Zu viele falsche Codes. Bitte später erneut versuchen.",
            );
          }
          throw new Error(j?.error || "Code ungültig");
        }
        let nextAuth: AuthInfo;
        if (j?.role === "admin") {
          nextAuth = { role: "admin", personId: null, personName: null };
        } else if (j?.role === "viewer") {
          nextAuth = { role: "viewer", personId: null, personName: null };
        } else {
          nextAuth = {
            role: "staff",
            personId: Number(j?.personId),
            personName: j?.personName ?? "",
          };
        }
        setAuth(nextAuth);
        if (nextAuth.role === "staff") {
          setWhoId(nextAuth.personId);
          setFilterPersonId(nextAuth.personId);
          localStorage.setItem(keys.who, String(nextAuth.personId));
          localStorage.setItem(keys.filter, String(nextAuth.personId));
        }
        setEditDraft("");
        setUnlocked(true);
        setGateError(null);
        setEnterPhase("zoom-in");
        void load(year, month);
        return true;
      } catch (e) {
        setUnlocked(false);
        setAuth(null);
        setEnterPhase("idle");
        setGateError(e instanceof Error ? e.message : "Code ungültig");
        return false;
      } finally {
        setGateBusy(false);
        setBooting(false);
      }
    },
    [load, year, month, keys.who, keys.filter, slug],
  );

  useEffect(() => {
    if (enterPhase !== "zoom-in") return;
    const t = window.setTimeout(() => setEnterPhase("zoom-out"), 780);
    return () => window.clearTimeout(t);
  }, [enterPhase]);

  useEffect(() => {
    if (enterPhase !== "zoom-out") return;
    const t = window.setTimeout(() => setEnterPhase("done"), 900);
    return () => window.clearTimeout(t);
  }, [enterPhase]);

  useEffect(() => {
    const raw = localStorage.getItem(keys.who);
    if (raw) setWhoId(Number(raw));
    const filterRaw = localStorage.getItem(keys.filter);
    if (filterRaw === "all" || filterRaw === "") {
      setFilterPersonId(null);
    } else if (filterRaw) {
      const n = Number(filterRaw);
      if (!Number.isNaN(n)) setFilterPersonId(n);
    }

    let cancelled = false;
    void (async () => {
      let canDemo = false;
      try {
        const res = await fetch("/api/gate", {
          cache: "no-store",
          credentials: "same-origin",
          headers: { "x-restaurant-slug": slug },
        });
        if (res.ok) {
          const data = (await res.json()) as {
            restaurant?: { name?: string };
            demoViewable?: boolean;
          };
          if (!cancelled) {
            if (data.restaurant?.name) {
              setGateRestaurantName(data.restaurant.name);
            }
            canDemo = Boolean(data.demoViewable);
            setDemoViewable(canDemo);
          }
        }
      } catch {
        /* restaurant name is optional on the gate */
      }

      if (cancelled) return;

      // Resume via httpOnly cookie — never restore the raw unlock code.
      try {
        const nowDate = new Date();
        const res = await fetch(
          `/api/state?year=${nowDate.getFullYear()}&month=${nowDate.getMonth()}`,
          {
            cache: "no-store",
            credentials: "same-origin",
            headers: { "x-restaurant-slug": slug },
          },
        );
        if (cancelled) return;
        if (res.ok) {
          const data = (await res.json()) as AppState;
          setState(data);
          if (data.auth) setAuth(data.auth);
          setUnlocked(true);
          setEnterPhase("done");
          setBooting(false);
          return;
        }
      } catch {
        /* fall through */
      }

      if (cancelled) return;

      // Fitz: open read-only demo immediately so the calendar is obvious.
      if (canDemo) {
        try {
          const demoRes = await fetch("/api/demo", {
            method: "POST",
            credentials: "same-origin",
            headers: {
              "content-type": "application/json",
              "x-restaurant-slug": slug,
            },
            body: "{}",
          });
          if (cancelled) return;
          if (demoRes.ok) {
            setAuth({ role: "viewer", personId: null, personName: null });
            setUnlocked(true);
            setEnterPhase("done");
            const nowDate = new Date();
            const stateRes = await fetch(
              `/api/state?year=${nowDate.getFullYear()}&month=${nowDate.getMonth()}`,
              {
                cache: "no-store",
                credentials: "same-origin",
                headers: { "x-restaurant-slug": slug },
              },
            );
            if (cancelled) return;
            if (stateRes.ok) {
              const data = (await stateRes.json()) as AppState;
              setState(data);
              if (data.auth) setAuth(data.auth);
            }
            setBooting(false);
            return;
          }
        } catch {
          /* show gate instead */
        }
      }

      if (!cancelled) setBooting(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [slug, keys.who, keys.filter]);

  useEffect(() => {
    if (!state?.people.length) return;
    if (auth?.role === "staff") {
      if (whoId !== auth.personId) {
        setWhoId(auth.personId);
        localStorage.setItem(keys.who, String(auth.personId));
      }
      return;
    }
    if (whoId && state.people.some((p) => p.id === whoId)) return;
    const first = state.people[0]?.id ?? null;
    setWhoId(first);
    if (first != null) localStorage.setItem(keys.who, String(first));
  }, [state, whoId, auth]);

  useEffect(() => {
    if (!state?.people.length) return;
    if (
      filterPersonId != null &&
      !state.people.some((p) => p.id === filterPersonId)
    ) {
      setFilterPersonId(null);
      localStorage.setItem(keys.filter, "all");
    }
  }, [state, filterPersonId]);

  const who = state?.people.find((p) => p.id === whoId) ?? null;

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const countdown = useMemo(
    () => openCountdownAt(clock, hoursCfg, timezone),
    [clock, hoursCfg, timezone],
  );

  function mutateHeaders(): HeadersInit {
    return apiHeaders(undefined, true);
  }

  function lockEditing() {
    setUnlocked(false);
    setEditDraft("");
    setAuth(null);
    setState(null);
    setGateError(null);
    setEnterPhase("idle");
    void fetch("/api/logout", {
      method: "POST",
      credentials: "same-origin",
      headers: apiHeaders(undefined, true),
    });
  }

  async function requireUnlock(): Promise<boolean> {
    if (unlocked && !isViewer) return true;
    if (isViewer) {
      setError("Demo ist nur Ansicht — keine Änderungen.");
      return false;
    }
    setError("Bitte erneut anmelden");
    return false;
  }

  async function enterDemoView() {
    setGateBusy(true);
    setGateError(null);
    try {
      const res = await fetch("/api/demo", {
        method: "POST",
        credentials: "same-origin",
        headers: apiHeaders(undefined, true),
        body: "{}",
      });
      const j = (await res.json().catch(() => null)) as {
        error?: string;
        role?: string;
      } | null;
      if (!res.ok) {
        throw new Error(j?.error || "Demo konnte nicht geladen werden");
      }
      setAuth({ role: "viewer", personId: null, personName: null });
      setUnlocked(true);
      setEnterPhase("zoom-in");
      void load(year, month);
    } catch (e) {
      setGateError(e instanceof Error ? e.message : "Demo fehlgeschlagen");
    } finally {
      setGateBusy(false);
      setBooting(false);
    }
  }

  const shiftsByDate = useMemo(() => {
    const map = new Map<string, Shift[]>();
    for (const s of state?.shifts ?? []) {
      const key = asDay(s.work_date);
      const list = map.get(key) ?? [];
      list.push({ ...s, work_date: key });
      map.set(key, list);
    }
    return map;
  }, [state]);

  const leaveByDate = useMemo(() => {
    const map = new Map<string, LeaveRequest[]>();
    for (const l of state?.leave ?? []) {
      if (l.status === "cancelled") continue;
      const start = parseLocalDay(asDay(l.start_date));
      const end = parseLocalDay(asDay(l.end_date));
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const key = toISODate(d);
        const list = map.get(key) ?? [];
        list.push({
          ...l,
          note: l.note ?? "",
          start_date: asDay(l.start_date),
          end_date: asDay(l.end_date),
        });
        map.set(key, list);
      }
    }
    return map;
  }, [state]);

  const reservationsByDate = useMemo(() => {
    const map = new Map<string, Reservation[]>();
    for (const r of state?.reservations ?? []) {
      const key = asDay(r.reservation_date);
      const list = map.get(key) ?? [];
      list.push({ ...r, reservation_date: key });
      map.set(key, list);
    }
    return map;
  }, [state]);

  const reservationTotalsByDate = useMemo(() => {
    const map = new Map<string, { count: number; guests: number }>();
    for (const t of state?.reservationTotals ?? []) {
      map.set(asDay(t.date), {
        count: Number(t.count || 0),
        guests: Number(t.guests || 0),
      });
    }
    // Fallback if older payload only had reservation rows
    if (map.size === 0) {
      for (const [key, list] of reservationsByDate) {
        map.set(key, {
          count: list.length,
          guests: list.reduce((sum, r) => sum + Number(r.guest_count || 0), 0),
        });
      }
    }
    return map;
  }, [state, reservationsByDate]);

  function pickWho(id: number) {
    setWhoId(id);
    localStorage.setItem(keys.who, String(id));
  }

  function pickFilter(id: number | null) {
    setFilterPersonId(id);
    localStorage.setItem(keys.filter, id == null ? "all" : String(id));
    if (id != null) pickWho(id);
  }

  /** Month hours per person from shift rows in the loaded month. */
  const hoursByPerson = useMemo(() => {
    const map = new Map<number, number>();
    for (const s of state?.shifts ?? []) {
      map.set(
        s.person_id,
        (map.get(s.person_id) ?? 0) +
          sumShiftHours([{ start_time: s.start_time, end_time: s.end_time }]),
      );
    }
    return map;
  }, [state]);

  function shiftMonth(delta: number) {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  }

  async function readApiError(res: Response, fallback: string) {
    const j = (await res.json().catch(() => null)) as { error?: string } | null;
    return j?.error || fallback;
  }

  async function saveShift(input: {
    person_id: number;
    work_date: string;
    start_time: string;
    end_time: string;
    note: string;
  }) {
    if (!(await requireUnlock())) return;
    setBusy(true);
    try {
      const res = await fetch("/api/shifts", {
        method: "POST",
        credentials: "same-origin",
        headers: mutateHeaders(),
        body: JSON.stringify(input),
      });
      if (!res.ok)
        throw new Error(await readApiError(res, "Schicht konnte nicht gespeichert werden"));
      await load(year, month);
      setModal(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  async function deleteShift(id: number) {
    if (!(await requireUnlock())) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/shifts?id=${id}`, {
        method: "DELETE",
        headers: apiHeaders(),
      });
      if (!res.ok)
        throw new Error(await readApiError(res, "Schicht konnte nicht gelöscht werden"));
      await load(year, month);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  async function requestLeave(input: {
    person_id: number;
    start_date: string;
    end_date: string;
    note: string;
    leave_type: LeaveType;
  }) {
    if (!(await requireUnlock())) return;
    setBusy(true);
    try {
      const res = await fetch("/api/leave", {
        method: "POST",
        credentials: "same-origin",
        headers: mutateHeaders(),
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        throw new Error(
          await readApiError(res, "Antrag konnte nicht gesendet werden"),
        );
      }
      await load(year, month);
      setModal(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  async function setLeaveStatus(id: number, status: LeaveRequest["status"]) {
    if (!(await requireUnlock())) return;
    setBusy(true);
    try {
      const res = await fetch("/api/leave", {
        method: "PATCH",
        credentials: "same-origin",
        headers: mutateHeaders(),
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok)
        throw new Error(await readApiError(res, "Status konnte nicht geändert werden"));
      await load(year, month);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  async function addPerson(
    name: string,
    workStart: string,
    workEnd: string,
    loginCode: string,
  ) {
    if (!(await requireUnlock())) return;
    setBusy(true);
    try {
      const res = await fetch("/api/people", {
        method: "POST",
        credentials: "same-origin",
        headers: mutateHeaders(),
        body: JSON.stringify({
          name,
          work_start: workStart,
          work_end: workEnd,
          login_code: loginCode.trim() || undefined,
        }),
      });
      if (!res.ok)
        throw new Error(await readApiError(res, "Kollege konnte nicht hinzugefügt werden"));
      const person = (await res.json()) as Person;
      await load(year, month);
      pickWho(person.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  async function renamePerson(
    id: number,
    name: string,
    workStart: string,
    workEnd: string,
    loginCode: string | undefined,
  ) {
    if (!(await requireUnlock())) return;
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        id,
        name,
        work_start: workStart,
        work_end: workEnd,
      };
      if (loginCode !== undefined) {
        body.login_code = loginCode;
      }
      const res = await fetch("/api/people", {
        method: "PATCH",
        credentials: "same-origin",
        headers: mutateHeaders(),
        body: JSON.stringify(body),
      });
      if (!res.ok)
        throw new Error(await readApiError(res, "Konnte nicht geändert werden"));
      await load(year, month);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  async function saveReservation(input: {
    reservation_date: string;
    reservation_time: string;
    guest_count: number;
    guest_name: string;
    note: string;
  }) {
    if (!(await requireUnlock())) return;
    setBusy(true);
    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        credentials: "same-origin",
        headers: mutateHeaders(),
        body: JSON.stringify(input),
      });
      if (!res.ok)
        throw new Error(
          await readApiError(res, "Reservierung konnte nicht gespeichert werden"),
        );
      await load(year, month);
      // Keep Reservierung sheet open (like Einkauf) so the list updates.
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  async function deleteReservation(id: number) {
    if (!confirm("Diese Reservierung wirklich löschen?")) return;
    if (!(await requireUnlock())) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/reservations?id=${id}`, {
        method: "DELETE",
        headers: apiHeaders(),
      });
      if (!res.ok)
        throw new Error(
          await readApiError(res, "Reservierung konnte nicht gelöscht werden"),
        );
      await load(year, month);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  async function removePerson(id: number) {
    if (
      !confirm(
        "Diesen Kollegen wirklich löschen – inklusive aller Schichten und Abwesenheiten?",
      )
    ) {
      return;
    }
    if (!(await requireUnlock())) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/people?id=${id}`, {
        method: "DELETE",
        headers: apiHeaders(),
      });
      if (!res.ok)
        throw new Error(await readApiError(res, "Löschen fehlgeschlagen"));
      await load(year, month);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  const todayIso = toISODate(now);
  const cells = calendarCells(year, month);

  if (booting) {
    return (
      <div className="gate-shell">
        <div className="gate-panel gate-panel-center">
          <h1 className="brand-title text-[clamp(3.6rem,17vw,5.8rem)]">
            {brandName}
          </h1>
          <p className="gate-prompt mt-5">Laden…</p>
        </div>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <div className="gate-shell">
        <div className="gate-panel gate-panel-center">
          <h1 className="brand-title text-[clamp(3.6rem,17vw,5.8rem)]">
            {brandName}
          </h1>
          <p className="gate-prompt mt-4">
            {demoViewable
              ? "Beispiel-Dienstplan — nur ansehen."
              : "Mit deinem Code öffnen."}
          </p>
          <div className="mt-6 flex w-full max-w-[20rem] flex-col gap-3">
            {demoViewable ? (
              <button
                type="button"
                className="btn btn-primary min-h-[52px] text-base"
                disabled={gateBusy}
                onClick={() => void enterDemoView()}
              >
                {gateBusy ? "Laden…" : "Kalender öffnen"}
              </button>
            ) : null}
            {demoViewable && !showCodeLogin ? (
              <button
                type="button"
                className="text-sm text-[var(--ink-muted)] underline-offset-2 hover:underline"
                onClick={() => setShowCodeLogin(true)}
              >
                Team-Login mit Code
              </button>
            ) : null}
            {(!demoViewable || showCodeLogin) && (
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void enterWithCode(editDraft);
                }}
              >
                <label className="block text-left text-sm font-semibold text-[var(--ink-soft)]">
                  Code
                  <input
                    id="team-code"
                    className="field gate-field mt-1 min-h-[56px] px-4 text-center text-2xl tracking-[0.35em]"
                    type="password"
                    inputMode="text"
                    autoComplete="current-password"
                    maxLength={64}
                    placeholder="········"
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    disabled={gateBusy}
                    autoFocus
                  />
                </label>
                {gateError ? (
                  <p className="text-sm text-[#ffc9c9]" role="alert">
                    {gateError}
                  </p>
                ) : null}
                <button
                  type="submit"
                  className="btn btn-primary min-h-[52px] text-base"
                  disabled={gateBusy || !editDraft.trim()}
                >
                  {gateBusy ? "Prüfen…" : "Öffnen"}
                </button>
              </form>
            )}
            {gateError && demoViewable && !showCodeLogin ? (
              <p className="text-sm text-[#ffc9c9]" role="alert">
                {gateError}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  const showEnterOverlay =
    enterPhase === "zoom-in" || enterPhase === "zoom-out";

  return (
    <div
      className={`app-shell mx-auto min-h-screen w-full px-3.5 pb-10 pt-5${
        enterPhase === "zoom-out" || enterPhase === "done" ? " app-enter" : ""
      }${enterPhase === "zoom-in" ? " app-enter-hidden" : ""}`}
    >
      {showEnterOverlay ? (
        <div
          className={`login-zoom-overlay is-${enterPhase}`}
          aria-hidden
        >
          <h1 className="brand-title login-zoom-logo">{brandName}</h1>
        </div>
      ) : null}

      <header className="app-header anim-rise mb-3">
        <div className="app-header-brand">
          <p className="eyebrow mb-1">Rozpis</p>
          <h1
            className="brand-title brand-secret text-[clamp(2.35rem,11vw,3rem)]"
            title={brandName}
            onPointerDown={startLogoPress}
            onPointerUp={clearLogoPress}
            onPointerLeave={clearLogoPress}
            onPointerCancel={clearLogoPress}
            onContextMenu={(e) => e.preventDefault()}
          >
            {brandName}
          </h1>
          {state?.sampleMode ? (
            <p className="mt-1.5 text-sm text-[var(--gold)]">
              Beispieldaten (lokal)
            </p>
          ) : null}
        </div>
        <CountdownCorner countdown={countdown} onLock={lockEditing} />
      </header>

      {isViewer && !tipDismissed ? (
        <div className="tip-strip anim-rise mb-3" role="status">
          <div className="tip-strip-body">
            <p className="tip-strip-title">So liest du den Plan</p>
            <p className="tip-strip-text">
              Tippe auf einen Tag → wer arbeitet, wer frei hat. Demo = nur
              ansehen, nichts speichern.
            </p>
          </div>
          <button
            type="button"
            className="tip-strip-dismiss"
            onClick={dismissTip}
            aria-label="Hinweis schließen"
          >
            Verstanden
          </button>
        </div>
      ) : null}

      {canEdit ? (
        <nav className="action-grid anim-rise mb-3" aria-label="Aktionen">
          <button
            type="button"
            className="btn btn-action btn-action-einkauf"
            onClick={() => setModal({ type: "shopping" })}
          >
            Einkauf
          </button>
          <button
            type="button"
            className="btn btn-action btn-action-reserve"
            onClick={() => setModal({ type: "gastro" })}
          >
            Gastro
          </button>
          <button
            type="button"
            className="btn btn-action btn-action-reserve"
            onClick={() => setModal({ type: "reservation" })}
          >
            Reservierung
          </button>
          <button
            type="button"
            className="btn btn-action btn-action-frei"
            disabled={(state?.people.length ?? 0) === 0}
            onClick={() => setModal({ type: "leave" })}
          >
            Frei
          </button>
          {isAdmin ? (
            <button
              type="button"
              className="btn btn-action btn-action-team"
              onClick={() => setModal({ type: "people" })}
            >
              Team
            </button>
          ) : null}
        </nav>
      ) : isViewer ? (
        <div className="mb-3 flex flex-wrap items-center gap-3 text-sm text-[var(--ink-muted)]">
          <Link href="/" className="underline-offset-2 hover:underline">
            ← Zur Startseite
          </Link>
          <Link
            href="/signup"
            className="rounded-full bg-[var(--gold)] px-3 py-1.5 font-semibold text-[var(--ink-dark)]"
          >
            Eigenen Betrieb starten
          </Link>
        </div>
      ) : null}

      {error ? (
        <div
          className="mb-3 rounded-xl border border-[var(--danger)]/35 bg-[color-mix(in_srgb,var(--danger)_18%,transparent)] px-3 py-2 text-sm text-[#ffd4d4]"
          role="alert"
        >
          {error}
          <button
            type="button"
            className="ml-2 underline"
            onClick={() => setError(null)}
          >
            schließen
          </button>
        </div>
      ) : null}

      <section className="surface calendar-surface anim-rise p-3 sm:p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-muted)]">
          Dienstplan
        </p>
        <div className="calendar-nav mb-1 flex items-center justify-between gap-2">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => shiftMonth(-1)}
            aria-label="Voriger Monat"
          >
            ‹ Monat
          </button>
          <h2 className="month-title text-center">
            {monthTitle(year, month)}
          </h2>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => shiftMonth(1)}
            aria-label="Nächster Monat"
          >
            Monat ›
          </button>
        </div>

        {(state?.people.length ?? 0) > 0 ? (
          <div
            className="person-filter"
            role="tablist"
            aria-label="Stunden im Monat"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filterPersonId == null}
              className={`person-chip${filterPersonId == null ? " is-active" : ""}`}
              onClick={() => pickFilter(null)}
            >
              <span className="person-chip-name">Alle</span>
            </button>
            {(state?.people ?? []).map((p) => {
              const hrs = hoursByPerson.get(p.id) ?? 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={filterPersonId === p.id}
                  className={`person-chip${filterPersonId === p.id ? " is-active" : ""}`}
                  onClick={() => pickFilter(p.id)}
                  title={`${p.name}: ${formatHoursAt(hrs)} in ${monthTitle(year, month)}`}
                >
                  <span className="person-chip-name">{p.name.split(" ")[0]}</span>
                  <span className="person-chip-hours">{formatHoursAt(hrs)}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="weekday-row">
          {weekdayLabels().map((d) => (
            <div key={d}>{d}</div>
          ))}
        </div>

        <div className="day-grid">
          {cells.map((cell, idx) => {
            if (!cell.date) {
              return <div key={`e-${idx}`} className="day-empty" />;
            }
            const rawShifts = shiftsByDate.get(cell.date) ?? [];
            const rawLeave = leaveByDate.get(cell.date) ?? [];
            const dayShifts =
              filterPersonId == null
                ? rawShifts
                : rawShifts.filter((s) => s.person_id === filterPersonId);
            const dayLeave =
              filterPersonId == null
                ? rawLeave
                : rawLeave.filter((l) => l.person_id === filterPersonId);
            const dayRes = reservationTotalsByDate.get(cell.date);
            const isToday = cell.date === todayIso;
            const closed = isClosedDay(cell.date, hoursCfg);
            const showRes =
              filterPersonId == null && dayRes && dayRes.guests > 0;
            return (
              <button
                key={cell.date}
                type="button"
                className={`day-cell flex flex-col items-center pt-1.5 text-center ${
                  isToday ? "is-today" : ""
                } ${closed ? "is-closed" : ""}`}
                onClick={() => setModal({ type: "day", date: cell.date! })}
              >
                <span className="day-num">{cell.day}</span>
                <div className="day-markers">
                  {closed ? (
                    <span className="chip-closed" title="geschlossen">
                      zu
                    </span>
                  ) : null}
                  {filterPersonId != null
                    ? dayShifts.slice(0, 1).map((s) => (
                        <span
                          key={s.id}
                          className="chip chip-work-time"
                          title={`Von ${s.start_time} bis ${s.end_time}`}
                        >
                          {s.start_time}–{s.end_time}
                        </span>
                      ))
                    : null}
                  {filterPersonId != null
                    ? dayLeave.slice(0, 1).map((l) => (
                        <span
                          key={`l-${l.id}`}
                          className="chip chip-leave-name"
                          title={`Frei (${STATUS_AT[l.status]})`}
                        >
                          frei
                        </span>
                      ))
                    : null}
                  {filterPersonId == null ? (
                    <div className="day-name-list">
                      {dayShifts.slice(0, 6).map((s) => (
                        <span
                          key={s.id}
                          className="day-name"
                          title={`${s.person_name} ${s.start_time}–${s.end_time}`}
                        >
                          {(s.person_name ?? "?").split(" ")[0]}
                        </span>
                      ))}
                      {dayLeave.slice(0, 4).map((l) => (
                        <span
                          key={`l-${l.id}`}
                          className="day-name day-name-frei"
                          title={`${l.person_name}: Frei`}
                        >
                          {(l.person_name ?? "?").split(" ")[0]} frei
                        </span>
                      ))}
                      {dayShifts.length > 6 ? (
                        <span className="day-name day-name-more">
                          +{dayShifts.length - 6}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                  {showRes ? (
                    <span
                      className="chip chip-reserve-below"
                      style={{
                        background: "var(--reserve-soft)",
                        color: "#efd89a",
                        border:
                          "1px solid color-mix(in srgb, var(--reserve) 40%, transparent)",
                      }}
                      title={`${dayRes!.count} Reservierung(en), ${dayRes!.guests} Gäste`}
                    >
                      {dayRes!.guests}G
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
        {loading ? (
          <p className="mt-3 text-sm text-[var(--ink-muted)]">Lade…</p>
        ) : null}
        <div className="legend" aria-label="Farblegende">
          <span className="legend-item">
            <span className="legend-dot" style={{ background: "var(--work)" }} />
            Arbeit
          </span>
          <span className="legend-item">
            <span
              className="legend-dot"
              style={{ background: "var(--free-day)" }}
            />
            Frei
          </span>
          <span className="legend-item">
            <span
              className="legend-dot"
              style={{ background: "var(--reserve)" }}
            />
            Reservierung
          </span>
          <span className="legend-item">
            <span
              className="legend-dot"
              style={{ background: "rgba(243, 235, 224, 0.35)" }}
            />
            zu = geschlossen
          </span>
        </div>
      </section>

      {!loading && (state?.people.length ?? 0) === 0 ? (
        <section className="onboard-panel anim-rise mt-4" aria-label="Erste Schritte">
          <p className="onboard-kicker">Erste Schritte</p>
          <h3 className="onboard-title">Dein Betrieb ist leer — so startest du</h3>
          {isAdmin ? (
            <ol className="onboard-steps">
              <li>
                <button
                  type="button"
                  className="onboard-step-btn"
                  onClick={() => setModal({ type: "people" })}
                >
                  1. Team anlegen
                </button>
                <span className="onboard-step-hint">
                  Kollegen + Login-Codes unter Team.
                </span>
              </li>
              <li>
                <span className="onboard-step-label">2. Tag antippen</span>
                <span className="onboard-step-hint">
                  Schicht setzen — Öffnungszeiten sind schon drin.
                </span>
              </li>
              <li>
                <span className="onboard-step-label">3. Link teilen</span>
                <span className="onboard-step-hint">
                  Jeder öffnet denselben Link und loggt sich mit seinem Code
                  ein.
                </span>
              </li>
            </ol>
          ) : (
            <p className="mt-2 text-sm text-[var(--ink-soft)]">
              Noch keine Kollegen. Admin muss das Team anlegen.
            </p>
          )}
        </section>
      ) : null}

      <section className="anim-rise mt-4 surface-quiet p-4">
        <h3 className="section-title mb-3 text-lg">Abwesenheiten</h3>
        <ul className="flex flex-col gap-2.5">
          {(state?.leave ?? []).length === 0 ? (
            <li className="text-sm text-[var(--ink-muted)]">
              Noch keine Anträge in diesem Monat.
            </li>
          ) : (
            (state?.leave ?? []).map((l) => {
              const kind = l.leave_type ?? "free_day";
              const colors = LEAVE_TYPE_COLORS[kind];
              return (
              <li
                key={l.id}
                className="list-row"
                style={{
                  background: colors.bg,
                  borderColor: colors.border,
                }}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{ background: colors.fg }}
                    />
                    <strong>{l.person_name}</strong>
                    <span
                      className="rounded-lg px-2 py-0.5 text-xs font-semibold"
                      style={{
                        background: "var(--free-day)",
                        color: "#2a1010",
                      }}
                    >
                      Frei
                    </span>
                    <span className="rounded-lg bg-black/20 px-2 py-0.5 text-xs font-semibold text-[var(--ink-soft)]">
                      {STATUS_AT[l.status]}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--ink-soft)]">
                    {formatShortRange(asDay(l.start_date), asDay(l.end_date))}
                    {l.note ? ` · ${l.note}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {l.status === "pending" && isAdmin ? (
                    <button
                      type="button"
                      className="btn btn-primary px-3 py-2 text-sm"
                      disabled={busy || !unlocked}
                      onClick={() => void setLeaveStatus(l.id, "approved")}
                    >
                      Genehmigen
                    </button>
                  ) : null}
                  {l.status !== "cancelled" &&
                  (isAdmin ||
                    (auth?.role === "staff" &&
                      auth.personId === l.person_id)) ? (
                    <button
                      type="button"
                      className="btn btn-ghost px-3 py-2 text-sm"
                      disabled={busy || !unlocked}
                      onClick={() => void setLeaveStatus(l.id, "cancelled")}
                    >
                      Stornieren
                    </button>
                  ) : null}
                </div>
              </li>
              );
            })
          )}
        </ul>
      </section>

      {modal?.type === "day" ? (
        <ModalPortal>
          <DayModal
            date={modal.date}
            people={state?.people ?? []}
            shifts={(shiftsByDate.get(modal.date) ?? []).slice()}
            leave={leaveByDate.get(modal.date) ?? []}
            reservations={(reservationsByDate.get(modal.date) ?? []).slice()}
            who={who}
            isAdmin={isAdmin}
            busy={busy}
            unlocked={unlocked}
            readOnly={isViewer || !canEdit}
            hoursCfg={hoursCfg}
            onClose={() => setModal(null)}
            onSave={saveShift}
            onDeleteShift={(id) => void deleteShift(id)}
            onAddReservation={() =>
              setModal({ type: "reservation", date: modal.date })
            }
            onDeleteReservation={(id) => void deleteReservation(id)}
          />
        </ModalPortal>
      ) : null}

      {modal?.type === "leave" && (state?.people.length ?? 0) > 0 ? (
        <ModalPortal>
          <LeaveModal
            who={who}
            people={state?.people ?? []}
            isAdmin={isAdmin}
            busy={busy}
            onClose={() => setModal(null)}
            onSubmit={requestLeave}
          />
        </ModalPortal>
      ) : null}

      {modal?.type === "people" && isAdmin ? (
        <ModalPortal>
          <PeopleModal
            people={state?.people ?? []}
            busy={busy}
            onClose={() => setModal(null)}
            onAdd={addPerson}
            onRename={renamePerson}
            onRemove={removePerson}
            onLock={lockEditing}
          />
        </ModalPortal>
      ) : null}

      {modal?.type === "reservation" ? (
        <ModalPortal>
          <ReservationSheet
            initialDate={modal.date ?? todayIso}
            busy={busy}
            unlocked={unlocked}
            reservations={state?.reservations ?? []}
            onClose={() => setModal(null)}
            onSubmit={saveReservation}
            onDelete={(id) => void deleteReservation(id)}
          />
        </ModalPortal>
      ) : null}

      {modal?.type === "shopping" ? (
        <ModalPortal>
          <ShoppingList
            open
            restaurantSlug={slug}
            onClose={() => setModal(null)}
            onError={setError}
          />
        </ModalPortal>
      ) : null}

      {modal?.type === "gastro" ? (
        <ModalPortal>
          <div
            className="modal-backdrop"
            onClick={() => setModal(null)}
            role="presentation"
          >
            <div
              className="modal-sheet"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h3 className="section-title text-2xl">Gastro Pack</h3>
                  <p className="text-sm text-[var(--ink-soft)]">
                    Kalkulation, Prep und Inventur.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost px-3"
                  onClick={() => setModal(null)}
                >
                  ✕
                </button>
              </div>
              <GastroPack restaurantSlug={slug} />
            </div>
          </div>
        </ModalPortal>
      ) : null}

      {tetrisOpen ? (
        <ModalPortal>
          <SecretFoodTetris
            open={tetrisOpen}
            onClose={() => setTetrisOpen(false)}
          />
        </ModalPortal>
      ) : null}
    </div>
  );
}

function CountdownCorner({
  countdown,
  onLock,
}: {
  countdown: OpenCountdown;
  onLock: () => void;
}) {
  let kicker = "Geschlossen";
  let value = countdown.kind === "closed" ? (countdown.nextLabel ?? "—") : "";
  let tone = "is-closed";
  if (countdown.kind === "until_open") {
    kicker = "Bis zur Arbeit";
    value = formatDurationAt(countdown.ms);
    tone = "is-open";
  } else if (countdown.kind === "until_close") {
    kicker = "Noch offen";
    value = formatDurationAt(countdown.ms);
    tone = "is-work";
  }

  return (
    <button
      type="button"
      className={`countdown-chip ${tone}`}
      aria-live="polite"
      title="Tippen zum Abmelden"
      onClick={() => {
        if (confirm("Wirklich abmelden?")) onLock();
      }}
    >
      <span className="countdown-chip-kicker">{kicker}</span>
      <span className="countdown-chip-value">{value}</span>
    </button>
  );
}

function DayModal({
  date,
  people,
  shifts,
  leave,
  reservations,
  who,
  isAdmin,
  busy,
  unlocked,
  readOnly,
  hoursCfg,
  onClose,
  onSave,
  onDeleteShift,
  onAddReservation,
  onDeleteReservation,
}: {
  date: string;
  people: Person[];
  shifts: Shift[];
  leave: LeaveRequest[];
  reservations: Reservation[];
  who: Person | null;
  isAdmin: boolean;
  busy: boolean;
  unlocked: boolean;
  readOnly: boolean;
  hoursCfg: typeof DEFAULT_OPENING_HOURS;
  onClose: () => void;
  onSave: (input: {
    person_id: number;
    work_date: string;
    start_time: string;
    end_time: string;
    note: string;
  }) => Promise<void>;
  onDeleteShift: (id: number) => void;
  onAddReservation: () => void;
  onDeleteReservation: (id: number) => void;
}) {
  const mine = shifts.find((s) => s.person_id === who?.id);
  const initialPerson = who ?? people[0] ?? null;
  const editablePeople = isAdmin
    ? people
    : people.filter((p) => p.id === who?.id);
  const hours = openingHoursFor(date, hoursCfg);
  const closed = isClosedDay(date, hoursCfg);
  const guestTotal = reservations.reduce(
    (s, r) => s + Number(r.guest_count || 0),
    0,
  );
  const [personId, setPersonId] = useState(initialPerson?.id ?? 0);
  const [start, setStart] = useState(
    mine?.start_time ?? hours?.start ?? "16:00",
  );
  const [end, setEnd] = useState(mine?.end_time ?? hours?.end ?? "22:00");
  const [note, setNote] = useState(mine?.note ?? "");

  useEffect(() => {
    const current = shifts.find((s) => s.person_id === personId);
    const dayHours = openingHoursFor(date, hoursCfg);
    setStart(current?.start_time ?? dayHours?.start ?? "16:00");
    setEnd(current?.end_time ?? dayHours?.end ?? "22:00");
    setNote(current?.note ?? "");
  }, [personId, shifts, date, hoursCfg]);

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="day-title"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 id="day-title" className="section-title text-2xl">
              {formatDayAt(date)}
            </h3>
            <p className="text-sm text-[var(--ink-soft)]">
              {closed
                ? "Geschlossen."
                : hours
                  ? `Öffnung ${hours.start}–${hours.end}`
                  : "Tagesübersicht"}
              {readOnly ? " · nur Ansicht" : ""}
            </p>
          </div>
          <button type="button" className="btn btn-ghost px-3" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="day-sheet-block mb-4">
          <p className="day-sheet-label">Wer arbeitet</p>
          {shifts.length === 0 ? (
            <p className="text-sm text-[var(--ink-soft)]">
              {closed ? "Ruhetag — keine Schichten." : "Noch keine Schichten."}
            </p>
          ) : (
            <ul className="day-sheet-list">
              {shifts.map((s) => (
                <li key={s.id} className="day-sheet-row">
                  <span
                    className="day-sheet-name"
                    style={{ color: s.person_color || undefined }}
                  >
                    {s.person_name}
                  </span>
                  <span className="day-sheet-time">
                    {s.start_time}–{s.end_time}
                  </span>
                  {!readOnly && (isAdmin || s.person_id === who?.id) ? (
                    <button
                      type="button"
                      className="day-sheet-delete"
                      onClick={() => onDeleteShift(s.id)}
                      disabled={busy}
                    >
                      Löschen
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        {leave.length > 0 ? (
          <div className="day-sheet-block mb-4">
            <p className="day-sheet-label">Frei / Abwesend</p>
            <ul className="day-sheet-list">
              {leave.map((l) => {
                const kind = l.leave_type ?? "free_day";
                const colors = LEAVE_TYPE_COLORS[kind];
                return (
                  <li
                    key={l.id}
                    className="day-sheet-row day-sheet-leave"
                    style={{
                      background: colors.bg,
                      borderColor: colors.border,
                      color: colors.fg,
                    }}
                  >
                    <span className="day-sheet-name">{l.person_name}</span>
                    <span className="day-sheet-time">
                      {LEAVE_TYPE_AT[kind]} · {STATUS_AT[l.status]}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <div className="day-sheet-block mb-4">
          <div className="flex items-center justify-between gap-2">
            <p className="day-sheet-label">
              Reservierungen
              {guestTotal > 0 ? ` · ${guestTotal} Gäste` : ""}
            </p>
            {!readOnly ? (
              <button
                type="button"
                className="btn btn-primary px-3 py-1.5 text-xs"
                disabled={!unlocked || busy}
                onClick={onAddReservation}
              >
                + Res.
              </button>
            ) : null}
          </div>
          {reservations.length === 0 ? (
            <p className="text-sm text-[var(--ink-soft)]">Keine Reservierungen.</p>
          ) : (
            <ul className="day-sheet-list">
              {reservations.map((r) => (
                <li key={r.id} className="day-sheet-row day-sheet-res">
                  <span className="day-sheet-name">
                    {r.guest_name.trim() || "Reservierung"}
                  </span>
                  <span className="day-sheet-time">
                    {r.reservation_time} · {r.guest_count} Gäste
                  </span>
                  {!readOnly ? (
                    <button
                      type="button"
                      className="day-sheet-delete"
                      onClick={() => onDeleteReservation(r.id)}
                      disabled={busy || !unlocked}
                    >
                      Löschen
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        {readOnly ? (
          <button type="button" className="btn btn-ghost w-full" onClick={onClose}>
            Schließen
          </button>
        ) : (
          <form
            className="space-y-3 border-t border-[var(--line)] pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void onSave({
                person_id: personId,
                work_date: date,
                start_time: start,
                end_time: end,
                note,
              });
            }}
          >
            <p className="day-sheet-label">Schicht setzen / ändern</p>
            <label className="block text-sm font-semibold">
              Person
              <select
                className="field mt-1"
                value={personId}
                onChange={(e) => setPersonId(Number(e.target.value))}
                disabled={!isAdmin}
              >
                {(editablePeople.length ? editablePeople : people).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold">Arbeitszeit</legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TimeWheelPicker
                  label="Von"
                  value={start}
                  onChange={setStart}
                />
                <TimeWheelPicker label="Bis" value={end} onChange={setEnd} />
              </div>
            </fieldset>
            <label className="block text-sm font-semibold">
              Notiz
              <input
                className="field mt-1"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="optional"
              />
            </label>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || !personId}
              >
                Arbeitszeit speichern
              </button>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Schließen
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function LeaveModal({
  who,
  people,
  isAdmin,
  busy,
  onClose,
  onSubmit,
}: {
  who: Person | null;
  people: Person[];
  isAdmin: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: {
    person_id: number;
    start_date: string;
    end_date: string;
    note: string;
    leave_type: LeaveType;
  }) => Promise<void>;
}) {
  const today = toISODate(new Date());
  const scopedPeople = isAdmin
    ? people
    : people.filter((p) => p.id === who?.id);
  const [personId, setPersonId] = useState(
    who?.id ?? scopedPeople[0]?.id ?? people[0]?.id ?? 0,
  );
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [note, setNote] = useState("");

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-title"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 id="leave-title" className="section-title text-2xl">
              Frei
            </h3>
            <p className="text-sm text-[var(--ink-soft)]">
              Freien Tag eintragen. Status bleibt „Offen“, bis Admin genehmigt.
            </p>
          </div>
          <button type="button" className="btn btn-ghost px-3" onClick={onClose}>
            ✕
          </button>
        </div>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void onSubmit({
              person_id: personId,
              start_date: start,
              end_date: end,
              note,
              leave_type: "free_day",
            });
          }}
        >
          <label className="block text-sm font-semibold">
            Für wen
            <select
              className="field mt-1"
              value={personId}
              onChange={(e) => setPersonId(Number(e.target.value))}
              disabled={!isAdmin}
            >
              {(scopedPeople.length ? scopedPeople : people).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              Von
              <input
                className="field mt-1"
                type="date"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                required
              />
            </label>
            <label className="block text-sm font-semibold">
              Bis
              <input
                className="field mt-1"
                type="date"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                required
              />
            </label>
          </div>
          <label className="block text-sm font-semibold">
            Notiz
            <textarea
              className="field mt-1 min-h-[88px] resize-y"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="optional"
            />
          </label>
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="submit" className="btn btn-accent" disabled={busy}>
              Antrag senden
            </button>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Schließen
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PeopleModal({
  people,
  busy,
  onClose,
  onAdd,
  onRename,
  onRemove,
  onLock,
}: {
  people: Person[];
  busy: boolean;
  onClose: () => void;
  onAdd: (
    name: string,
    workStart: string,
    workEnd: string,
    loginCode: string,
  ) => Promise<void>;
  onRename: (
    id: number,
    name: string,
    workStart: string,
    workEnd: string,
    loginCode: string | undefined,
  ) => Promise<void>;
  onRemove: (id: number) => Promise<void>;
  onLock: () => void;
}) {
  const [name, setName] = useState("");
  const [workStart, setWorkStart] = useState("08:00");
  const [workEnd, setWorkEnd] = useState("16:00");
  const [loginCode, setLoginCode] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editStart, setEditStart] = useState("08:00");
  const [editEnd, setEditEnd] = useState("16:00");
  const [editLogin, setEditLogin] = useState("");
  const [clearLogin, setClearLogin] = useState(false);

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="people-title"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 id="people-title" className="section-title text-2xl">
              Kollegen
            </h3>
            <p className="text-sm text-[var(--ink-soft)]">
              Namen, Arbeitszeit und persönlichen Login-Code setzen.
            </p>
          </div>
          <button type="button" className="btn btn-ghost px-3" onClick={onClose}>
            ✕
          </button>
        </div>

        <ul className="mb-4 space-y-2">
          {people.map((p) => (
            <li
              key={p.id}
              className="flex flex-col gap-2 rounded-xl border border-[var(--line)] bg-white/[0.05] p-3"
            >
              {editing === p.id ? (
                <form
                  className="flex w-full flex-col gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const nextCode = clearLogin
                      ? ""
                      : editLogin.trim()
                        ? editLogin.trim()
                        : undefined;
                    void onRename(
                      p.id,
                      editName,
                      editStart,
                      editEnd,
                      nextCode,
                    ).then(() => {
                      setEditing(null);
                      setEditLogin("");
                      setClearLogin(false);
                    });
                  }}
                >
                  <input
                    className="field"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    autoFocus
                  />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <TimeWheelPicker
                      label="Arbeitszeit von"
                      value={editStart}
                      onChange={setEditStart}
                    />
                    <TimeWheelPicker
                      label="bis"
                      value={editEnd}
                      onChange={setEditEnd}
                    />
                  </div>
                  <label className="block text-sm font-semibold">
                    Neuer Login-Code
                    <input
                      className="field mt-1"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={64}
                      placeholder={
                        p.has_login_code
                          ? "leer = unverändert"
                          : "mind. 8 Zeichen"
                      }
                      value={editLogin}
                      onChange={(e) => {
                        setEditLogin(e.target.value);
                        if (e.target.value) setClearLogin(false);
                      }}
                      disabled={clearLogin}
                    />
                  </label>
                  {p.has_login_code ? (
                    <label className="flex items-center gap-2 text-sm text-[var(--ink-soft)]">
                      <input
                        type="checkbox"
                        checked={clearLogin}
                        onChange={(e) => {
                          setClearLogin(e.target.checked);
                          if (e.target.checked) setEditLogin("");
                        }}
                      />
                      Login-Code entfernen
                    </label>
                  ) : null}
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="btn btn-primary px-3 py-2 text-sm"
                      disabled={busy}
                    >
                      Speichern
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost px-3 py-2 text-sm"
                      onClick={() => {
                        setEditing(null);
                        setEditLogin("");
                        setClearLogin(false);
                      }}
                    >
                      Zurück
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ background: p.color }}
                      />
                      <strong>{p.name}</strong>
                    </div>
                    <p className="mt-1 text-sm text-[var(--ink-soft)]">
                      Arbeitszeit {p.work_start ?? "08:00"}–{p.work_end ?? "16:00"}
                      {" · "}
                      {p.has_login_code ? "Login gesetzt" : "kein Login"}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="btn btn-ghost px-3 py-2 text-sm"
                      onClick={() => {
                        setEditing(p.id);
                        setEditName(p.name);
                        setEditStart(p.work_start ?? "08:00");
                        setEditEnd(p.work_end ?? "16:00");
                        setEditLogin("");
                        setClearLogin(false);
                      }}
                    >
                      Ändern
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost px-3 py-2 text-sm text-[var(--leave)]"
                      disabled={busy}
                      onClick={() => void onRemove(p.id)}
                    >
                      Löschen
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>

        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const n = name.trim();
            if (!n) return;
            void onAdd(n, workStart, workEnd, loginCode).then(() => {
              setName("");
              setWorkStart("08:00");
              setWorkEnd("16:00");
              setLoginCode("");
            });
          }}
        >
          <input
            className="field"
            placeholder="Neuer Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <TimeWheelPicker
              label="Arbeitszeit von"
              value={workStart}
              onChange={setWorkStart}
            />
            <TimeWheelPicker
              label="bis"
              value={workEnd}
              onChange={setWorkEnd}
            />
          </div>
          <label className="block text-sm font-semibold">
            Login-Code (optional, mind. 8 Zeichen)
            <input
              className="field mt-1"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={64}
              placeholder="mind. 8 Zeichen"
              value={loginCode}
              onChange={(e) => setLoginCode(e.target.value)}
            />
          </label>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || !name.trim()}
          >
            Hinzufügen
          </button>
        </form>
        <button
          type="button"
          className="btn btn-ghost mt-4 w-full"
          onClick={() => {
            onClose();
            onLock();
          }}
        >
          Abmelden
        </button>
      </div>
    </div>
  );
}

function ReservationSheet({
  initialDate,
  busy,
  unlocked,
  reservations,
  onClose,
  onSubmit,
  onDelete,
}: {
  initialDate: string;
  busy: boolean;
  unlocked: boolean;
  reservations: Reservation[];
  onClose: () => void;
  onSubmit: (input: {
    reservation_date: string;
    reservation_time: string;
    guest_count: number;
    guest_name: string;
    note: string;
  }) => Promise<void>;
  onDelete: (id: number) => void;
}) {
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState("19:00");
  const [guests, setGuests] = useState(2);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");

  return (
    <div
      className="modal-backdrop shopping-sheet-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="modal-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="res-title"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 id="res-title" className="section-title text-2xl">
              Reservierung
            </h3>
            <p className="text-sm text-[var(--ink-soft)]">
              Liste und neue Buchung — wie beim Einkauf.
            </p>
          </div>
          <button type="button" className="btn btn-ghost px-3" onClick={onClose}>
            ✕
          </button>
        </div>

        <ul className="mb-4 space-y-2 pr-0.5">
          {reservations.length === 0 ? (
            <li className="text-sm text-[var(--ink-muted)]">
              Noch keine Reservierungen in diesem Monat.
            </li>
          ) : (
            reservations.map((r) => (
              <li
                key={r.id}
                className="list-row"
                style={{
                  background: "var(--reserve-soft)",
                  borderColor:
                    "color-mix(in srgb, var(--reserve) 32%, transparent)",
                }}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{r.guest_name.trim() || "Reservierung"}</strong>
                    <span
                      className="rounded-full px-2 py-0.5 text-xs font-semibold text-[#1a1410]"
                      style={{ background: "var(--reserve)" }}
                    >
                      {r.guest_count} Gäste
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--ink-muted)]">
                    {formatDayAt(asDay(r.reservation_date))} ·{" "}
                    {r.reservation_time}
                    {r.note ? ` · ${r.note}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost px-3 py-2 text-sm text-[var(--leave)]"
                  disabled={busy || !unlocked}
                  onClick={() => onDelete(r.id)}
                >
                  Löschen
                </button>
              </li>
            ))
          )}
        </ul>

        <form
          className="space-y-3 border-t border-[var(--line)] pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void onSubmit({
              reservation_date: date,
              reservation_time: time,
              guest_count: guests,
              guest_name: name.trim(),
              note: note.trim(),
            }).then(() => {
              setName("");
              setNote("");
              setGuests(2);
            });
          }}
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            Neu
          </p>
          <label className="block text-sm font-semibold">
            Datum
            <input
              className="field mt-1"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </label>
          <TimeWheelPicker label="Uhrzeit" value={time} onChange={setTime} />
          <label className="block text-sm font-semibold">
            Gästezahl
            <input
              className="field mt-1"
              type="number"
              min={1}
              max={200}
              value={guests}
              onChange={(e) => setGuests(Number(e.target.value) || 1)}
              required
            />
          </label>
          <label className="block text-sm font-semibold">
            Name
            <input
              className="field mt-1"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name / Firma"
              required
            />
          </label>
          <label className="block text-sm font-semibold">
            Notiz / was
            <input
              className="field mt-1"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="z. B. Fenster, Geburtstag"
            />
          </label>
          <button
            type="submit"
            className="btn btn-primary w-full"
            disabled={busy || !name.trim() || !unlocked}
          >
            Speichern
          </button>
        </form>
      </div>
    </div>
  );
}
