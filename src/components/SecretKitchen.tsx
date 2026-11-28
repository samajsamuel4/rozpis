"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Dish = {
  id: string;
  name: string;
  unlockLevel: number;
  baseXp: number;
  accent: string;
  cookMs: number;
};

const DISHES: Dish[] = [
  { id: "suppe", name: "Suppe", unlockLevel: 1, baseXp: 12, accent: "#c9894a", cookMs: 2200 },
  { id: "schnitzel", name: "Schnitzel", unlockLevel: 1, baseXp: 14, accent: "#d9b56a", cookMs: 2400 },
  { id: "salat", name: "Salat", unlockLevel: 2, baseXp: 16, accent: "#2f9e6a", cookMs: 2000 },
  { id: "pasta", name: "Pasta", unlockLevel: 3, baseXp: 18, accent: "#c9a227", cookMs: 2300 },
  { id: "risotto", name: "Risotto", unlockLevel: 4, baseXp: 22, accent: "#efd89a", cookMs: 2500 },
  { id: "steak", name: "Steak", unlockLevel: 5, baseXp: 26, accent: "#c45c5c", cookMs: 2100 },
  { id: "dessert", name: "Palatschinke", unlockLevel: 6, baseXp: 28, accent: "#d48484", cookMs: 2300 },
  { id: "menue", name: "Menü", unlockLevel: 8, baseXp: 36, accent: "#2f9a86", cookMs: 1800 },
];

type UpgradeId = "slow" | "heart" | "frenzy";

type Progress = {
  xp: number;
  coins: number;
  bestScore: number;
  totalPerfect: number;
  upgrades: Record<UpgradeId, number>;
};

const SAVE_KEY = "rozpis-kitchen-v2";

const UPGRADES: Array<{
  id: UpgradeId;
  name: string;
  blurb: string;
  cost: number;
  max: number;
}> = [
  { id: "slow", name: "Ruhige Hand", blurb: "Größeres Timing-Fenster", cost: 40, max: 3 },
  { id: "heart", name: "Extra Herz", blurb: "+1 Leben am Start", cost: 55, max: 2 },
  { id: "frenzy", name: "Flamenco", blurb: "Combo startet heißer", cost: 70, max: 2 },
];

function xpNeed(level: number): number {
  return 50 + (level - 1) * 30;
}

function levelFromXp(xp: number) {
  let level = 1;
  let left = xp;
  while (left >= xpNeed(level) && level < 99) {
    left -= xpNeed(level);
    level += 1;
  }
  return { level, into: left, need: xpNeed(level) };
}

function defaultProgress(): Progress {
  return {
    xp: 0,
    coins: 0,
    bestScore: 0,
    totalPerfect: 0,
    upgrades: { slow: 0, heart: 0, frenzy: 0 },
  };
}

function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultProgress();
    const p = JSON.parse(raw) as Partial<Progress>;
    return {
      xp: Number(p.xp) || 0,
      coins: Number(p.coins) || 0,
      bestScore: Number(p.bestScore) || 0,
      totalPerfect: Number(p.totalPerfect) || 0,
      upgrades: {
        slow: Number(p.upgrades?.slow) || 0,
        heart: Number(p.upgrades?.heart) || 0,
        frenzy: Number(p.upgrades?.frenzy) || 0,
      },
    };
  } catch {
    return defaultProgress();
  }
}

function saveProgress(p: Progress) {
  localStorage.setItem(SAVE_KEY, JSON.stringify(p));
}

function windowSize(slowLvl: number): number {
  return 0.14 + slowLvl * 0.035;
}

type HitKind = "perfect" | "good" | "miss";

type Props = { open: boolean; onClose: () => void };

export default function SecretKitchen({ open, onClose }: Props) {
  const [progress, setProgress] = useState<Progress>(defaultProgress);
  const [screen, setScreen] = useState<"hub" | "play" | "over">("hub");
  const [dish, setDish] = useState<Dish | null>(null);
  const [marker, setMarker] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [lives, setLives] = useState(3);
  const [feedback, setFeedback] = useState<HitKind | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [served, setServed] = useState(0);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef(0);
  const dishRef = useRef<Dish | null>(null);
  const busyRef = useRef(false);

  const levelInfo = useMemo(() => levelFromXp(progress.xp), [progress.xp]);
  const unlocked = useMemo(
    () => DISHES.filter((d) => d.unlockLevel <= levelInfo.level),
    [levelInfo.level],
  );

  const stopLoop = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const persist = useCallback((next: Progress) => {
    setProgress(next);
    saveProgress(next);
  }, []);

  const pickDish = useCallback((list: Dish[], avoid?: string) => {
    const pool = avoid ? list.filter((d) => d.id !== avoid) : list;
    const use = pool.length ? pool : list;
    return use[Math.floor(Math.random() * use.length)]!;
  }, []);

  const startCook = useCallback(
    (list: Dish[], avoid?: string) => {
      const next = pickDish(list, avoid);
      dishRef.current = next;
      setDish(next);
      setMarker(0);
      setFeedback(null);
      busyRef.current = false;
      startRef.current = performance.now();
      stopLoop();
      const tick = (now: number) => {
        const d = dishRef.current;
        if (!d) return;
        const t = ((now - startRef.current) % d.cookMs) / d.cookMs;
        setMarker(t);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [pickDish, stopLoop],
  );

  const beginShift = useCallback(() => {
    const p = loadProgress();
    persist(p);
    const info = levelFromXp(p.xp);
    const list = DISHES.filter((d) => d.unlockLevel <= info.level);
    setScore(0);
    setCombo(p.upgrades.frenzy);
    setLives(3 + p.upgrades.heart);
    setServed(0);
    setFeedback(null);
    setToast(null);
    setScreen("play");
    startCook(list);
  }, [persist, startCook]);

  useEffect(() => {
    if (!open) {
      stopLoop();
      return;
    }
    setProgress(loadProgress());
    setScreen("hub");
    setDish(null);
    setFeedback(null);
    setToast(null);
    stopLoop();
  }, [open, stopLoop]);

  useEffect(() => () => stopLoop(), [stopLoop]);

  const buyUpgrade = (id: UpgradeId) => {
    const def = UPGRADES.find((u) => u.id === id);
    if (!def) return;
    setProgress((prev) => {
      const lvl = prev.upgrades[id] ?? 0;
      if (lvl >= def.max || prev.coins < def.cost) return prev;
      const next: Progress = {
        ...prev,
        coins: prev.coins - def.cost,
        upgrades: { ...prev.upgrades, [id]: lvl + 1 },
      };
      saveProgress(next);
      setToast(`${def.name} Level ${lvl + 1}`);
      window.setTimeout(() => setToast(null), 1400);
      return next;
    });
  };

  const hit = () => {
    if (screen !== "play" || !dish || busyRef.current) return;
    busyRef.current = true;
    stopLoop();

    const sweet = 0.72;
    const half = windowSize(progress.upgrades.slow) / 2;
    const dist = Math.abs(marker - sweet);
    let kind: HitKind = "miss";
    if (dist <= half * 0.45) kind = "perfect";
    else if (dist <= half) kind = "good";

    setFeedback(kind);
    setShake(kind === "miss");
    if (kind === "miss") window.setTimeout(() => setShake(false), 280);

    const info = levelFromXp(progress.xp);
    const list = DISHES.filter((d) => d.unlockLevel <= info.level);

    if (kind === "miss") {
      setCombo(0);
      setLives((L) => {
        const next = L - 1;
        if (next <= 0) {
          setScreen("over");
          setProgress((prev) => {
            const done: Progress = {
              ...prev,
              bestScore: Math.max(prev.bestScore, score),
            };
            saveProgress(done);
            return done;
          });
        } else {
          window.setTimeout(() => startCook(list, dish.id), 420);
        }
        return next;
      });
      return;
    }

    const mult = 1 + Math.min(6, combo) * 0.2;
    const gainedXp = Math.round(dish.baseXp * mult * (kind === "perfect" ? 1.35 : 1));
    const coins = kind === "perfect" ? 4 + Math.min(6, combo) : 2;
    const nextScore = score + gainedXp;
    const nextCombo = combo + 1;
    setScore(nextScore);
    setCombo(nextCombo);
    setServed((s) => s + 1);

    setProgress((prev) => {
      const before = levelFromXp(prev.xp);
      const xp = prev.xp + gainedXp;
      const after = levelFromXp(xp);
      const next: Progress = {
        ...prev,
        xp,
        coins: prev.coins + coins,
        bestScore: Math.max(prev.bestScore, nextScore),
        totalPerfect: prev.totalPerfect + (kind === "perfect" ? 1 : 0),
      };
      saveProgress(next);
      if (after.level > before.level) {
        const unlockedNames = DISHES.filter((d) => d.unlockLevel === after.level)
          .map((d) => d.name)
          .join(", ");
        setToast(
          unlockedNames
            ? `Level ${after.level}! Neu: ${unlockedNames}`
            : `Level ${after.level}!`,
        );
        window.setTimeout(() => setToast(null), 2000);
      }
      return next;
    });

    window.setTimeout(() => {
      const fresh = levelFromXp(loadProgress().xp);
      const nextList = DISHES.filter((d) => d.unlockLevel <= fresh.level);
      startCook(nextList, dish.id);
    }, 380);
  };

  if (!open) return null;

  const pct = Math.min(100, Math.round((levelInfo.into / levelInfo.need) * 100));
  const half = windowSize(progress.upgrades.slow) / 2;
  const sweetStart = Math.max(0, 0.72 - half);
  const sweetEnd = Math.min(1, 0.72 + half);

  return (
    <div
      className="modal-backdrop kitchen-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        className={`modal-sheet kitchen-sheet${shake ? " is-shake" : ""}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kitchen-title"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 id="kitchen-title" className="section-title text-2xl">
              FitzKüche
            </h3>
            <p className="text-sm text-[var(--ink-soft)]">
              Timing am Herd — Perfect-Hits, Combos, Upgrades.
            </p>
          </div>
          <button type="button" className="btn btn-ghost px-3" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="kitchen-progress">
          <div className="kitchen-progress-top">
            <strong>Level {levelInfo.level}</strong>
            <span>
              {progress.coins} ★ · XP {levelInfo.into}/{levelInfo.need}
            </span>
          </div>
          <div className="kitchen-xp-track" aria-hidden>
            <div className="kitchen-xp-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="kitchen-progress-meta">
            <span>Rekord {progress.bestScore}</span>
            <span>Perfects {progress.totalPerfect}</span>
            <span>
              Gerichte {unlocked.length}/{DISHES.length}
            </span>
          </div>
        </div>

        {toast ? (
          <p className="kitchen-toast" role="status">
            {toast}
          </p>
        ) : null}

        {screen === "hub" ? (
          <div className="kitchen-intro">
            <p>
              Lass den Ring laufen und tippe im goldenen Fenster. Perfect hält
              die Combo — mit Sternen kaufst du Küchen-Upgrades.
            </p>
            <div className="kitchen-upgrade-grid">
              {UPGRADES.map((u) => {
                const lvl = progress.upgrades[u.id] ?? 0;
                const maxed = lvl >= u.max;
                const can = !maxed && progress.coins >= u.cost;
                return (
                  <button
                    key={u.id}
                    type="button"
                    className="kitchen-upgrade"
                    disabled={!can}
                    onClick={() => buyUpgrade(u.id)}
                  >
                    <strong>
                      {u.name} · {lvl}/{u.max}
                    </strong>
                    <span>{u.blurb}</span>
                    <span className="kitchen-upgrade-cost">
                      {maxed ? "MAX" : `${u.cost} ★`}
                    </span>
                  </button>
                );
              })}
            </div>
            <ul className="kitchen-unlock-list">
              {DISHES.map((d) => {
                const openDish = d.unlockLevel <= levelInfo.level;
                return (
                  <li
                    key={d.id}
                    className={openDish ? "is-open" : "is-locked"}
                    style={openDish ? { borderColor: d.accent } : undefined}
                  >
                    <span>{openDish ? d.name : "???"}</span>
                    <span className="text-xs opacity-70">
                      {openDish ? `+${d.baseXp}` : `Lvl ${d.unlockLevel}`}
                    </span>
                  </li>
                );
              })}
            </ul>
            <button type="button" className="btn btn-primary w-full" onClick={beginShift}>
              Herd anwerfen
            </button>
            <button type="button" className="btn btn-ghost mt-2 w-full" onClick={onClose}>
              Zurück zum Plan
            </button>
          </div>
        ) : null}

        {screen === "play" || screen === "over" ? (
          <>
            <div className="kitchen-hud">
              <span>Punkte {score}</span>
              <span>Combo {combo}</span>
              <span>{"♥".repeat(Math.max(0, lives))}</span>
              <span>Serviert {served}</span>
            </div>

            <div
              className={`kitchen-cook${feedback === "perfect" ? " is-perfect" : ""}${
                feedback === "good" ? " is-good" : ""
              }${feedback === "miss" ? " is-miss" : ""}`}
            >
              <p className="kitchen-order-label">Jetzt braten</p>
              <p className="kitchen-order-name">{dish?.name ?? "—"}</p>

              <div className="kitchen-ring" aria-hidden>
                <div
                  className="kitchen-sweet"
                  style={{
                    left: `${sweetStart * 100}%`,
                    width: `${(sweetEnd - sweetStart) * 100}%`,
                  }}
                />
                <div
                  className="kitchen-marker"
                  style={{ left: `${marker * 100}%` }}
                />
              </div>

              <button
                type="button"
                className="kitchen-hit"
                disabled={screen !== "play"}
                onPointerDown={(e) => {
                  e.preventDefault();
                  hit();
                }}
              >
                {feedback === "perfect"
                  ? "PERFECT!"
                  : feedback === "good"
                    ? "Gut!"
                    : feedback === "miss"
                      ? "Verbrannt…"
                      : "JETZT tippen"}
              </button>
            </div>

            {screen === "over" ? (
              <div className="kitchen-over">
                <p className="text-lg font-bold">Küche zu</p>
                <p className="text-sm text-[var(--ink-soft)]">
                  {score} Punkte · Level {levelInfo.level} · {progress.coins} ★
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <button type="button" className="btn btn-primary" onClick={beginShift}>
                    Nochmal
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      stopLoop();
                      setScreen("hub");
                    }}
                  >
                    Upgrades
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={onClose}>
                    Zum Plan
                  </button>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
