"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Dish = {
  id: string;
  name: string;
  unlockLevel: number;
  xp: number;
  accent: string;
};

const DISHES: Dish[] = [
  { id: "schnitzel", name: "Schnitzel", unlockLevel: 1, xp: 10, accent: "#d9b56a" },
  { id: "suppe", name: "Suppe", unlockLevel: 1, xp: 8, accent: "#c9894a" },
  { id: "salat", name: "Salat", unlockLevel: 2, xp: 12, accent: "#2f9e6a" },
  { id: "pasta", name: "Pasta", unlockLevel: 3, xp: 14, accent: "#c9a227" },
  { id: "risotto", name: "Risotto", unlockLevel: 4, xp: 16, accent: "#efd89a" },
  { id: "steak", name: "Steak", unlockLevel: 5, xp: 20, accent: "#c45c5c" },
  { id: "dessert", name: "Dessert", unlockLevel: 6, xp: 22, accent: "#d48484" },
  { id: "menue", name: "Menü", unlockLevel: 8, xp: 30, accent: "#2f9a86" },
];

const SAVE_KEY = "rozpis-kitchen-progress-v1";

type Progress = {
  xp: number;
  level: number;
  bestScore: number;
  totalServed: number;
};

function xpForLevel(level: number): number {
  return 40 + (level - 1) * 25;
}

function levelFromXp(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let remaining = xp;
  while (remaining >= xpForLevel(level)) {
    remaining -= xpForLevel(level);
    level += 1;
    if (level > 99) break;
  }
  return { level, into: remaining, need: xpForLevel(level) };
}

function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { xp: 0, level: 1, bestScore: 0, totalServed: 0 };
    const p = JSON.parse(raw) as Progress;
    return {
      xp: Number(p.xp) || 0,
      level: Math.max(1, Number(p.level) || 1),
      bestScore: Number(p.bestScore) || 0,
      totalServed: Number(p.totalServed) || 0,
    };
  } catch {
    return { xp: 0, level: 1, bestScore: 0, totalServed: 0 };
  }
}

function saveProgress(p: Progress) {
  localStorage.setItem(SAVE_KEY, JSON.stringify(p));
}

function pickOrder(unlocked: Dish[], avoidId?: string): Dish {
  const pool = unlocked.length ? unlocked : DISHES.slice(0, 2);
  const filtered = avoidId ? pool.filter((d) => d.id !== avoidId) : pool;
  const list = filtered.length ? filtered : pool;
  return list[Math.floor(Math.random() * list.length)]!;
}

function distractors(unlocked: Dish[], correct: Dish, count: number): Dish[] {
  const others = unlocked.filter((d) => d.id !== correct.id);
  const shuffled = [...others].sort(() => Math.random() - 0.5);
  const picks = shuffled.slice(0, Math.max(0, count - 1));
  while (picks.length < count - 1 && DISHES.length > picks.length + 1) {
    const fallback = DISHES.find(
      (d) => d.id !== correct.id && !picks.some((p) => p.id === d.id),
    );
    if (!fallback) break;
    picks.push(fallback);
  }
  return [correct, ...picks].sort(() => Math.random() - 0.5);
}

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function SecretKitchen({ open, onClose }: Props) {
  const [progress, setProgress] = useState<Progress>({
    xp: 0,
    level: 1,
    bestScore: 0,
    totalServed: 0,
  });
  const [running, setRunning] = useState(false);
  const [order, setOrder] = useState<Dish | null>(null);
  const [choices, setChoices] = useState<Dish[]>([]);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [lives, setLives] = useState(3);
  const [timeLeft, setTimeLeft] = useState(1);
  const [flash, setFlash] = useState<"ok" | "bad" | null>(null);
  const [roundMs, setRoundMs] = useState(3200);
  const [ended, setEnded] = useState(false);
  const [unlockToast, setUnlockToast] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const orderIdRef = useRef<string | null>(null);

  const levelInfo = useMemo(() => levelFromXp(progress.xp), [progress.xp]);
  const unlocked = useMemo(
    () => DISHES.filter((d) => d.unlockLevel <= levelInfo.level),
    [levelInfo.level],
  );

  const clearTimer = useCallback(() => {
    if (timerRef.current != null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const nextRound = useCallback(
    (lvl: number, unlockedDishes: Dish[], prevId?: string) => {
      const correct = pickOrder(unlockedDishes, prevId);
      const choiceCount = Math.min(4, 2 + Math.floor((lvl - 1) / 2));
      const opts = distractors(unlockedDishes, correct, choiceCount);
      const ms = Math.max(1600, 3400 - (lvl - 1) * 120);
      setOrder(correct);
      orderIdRef.current = correct.id;
      setChoices(opts);
      setRoundMs(ms);
      setTimeLeft(1);
      setFlash(null);
    },
    [],
  );

  const startRun = useCallback(() => {
    clearTimer();
    const p = loadProgress();
    const info = levelFromXp(p.xp);
    const unlockedDishes = DISHES.filter((d) => d.unlockLevel <= info.level);
    setProgress(p);
    setScore(0);
    setStreak(0);
    setLives(3);
    setEnded(false);
    setRunning(true);
    setUnlockToast(null);
    nextRound(info.level, unlockedDishes);
  }, [clearTimer, nextRound]);

  useEffect(() => {
    if (!open) {
      clearTimer();
      return;
    }
    setProgress(loadProgress());
    setRunning(false);
    setEnded(false);
    setOrder(null);
    setChoices([]);
    setFlash(null);
    setUnlockToast(null);
  }, [open, clearTimer]);

  useEffect(() => {
    if (!open || !running || !order || ended) {
      clearTimer();
      return;
    }
    const started = performance.now();
    clearTimer();
    timerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - started;
      const left = Math.max(0, 1 - elapsed / roundMs);
      setTimeLeft(left);
      if (left <= 0) {
        clearTimer();
        setFlash("bad");
        setStreak(0);
        setLives((L) => {
          const next = L - 1;
          if (next <= 0) {
            setEnded(true);
            setRunning(false);
          } else {
            window.setTimeout(() => {
              const info = levelFromXp(progress.xp);
              const unlockedDishes = DISHES.filter(
                (d) => d.unlockLevel <= info.level,
              );
              nextRound(info.level, unlockedDishes, orderIdRef.current ?? undefined);
            }, 280);
          }
          return next;
        });
      }
    }, 40);
    return clearTimer;
  }, [open, running, order, ended, roundMs, clearTimer, nextRound, progress.xp]);

  const applyXp = useCallback((gain: number, servedDelta: number, runScore: number) => {
    setProgress((prev) => {
      const before = levelFromXp(prev.xp);
      const xp = prev.xp + gain;
      const after = levelFromXp(xp);
      const next: Progress = {
        xp,
        level: after.level,
        bestScore: Math.max(prev.bestScore, runScore),
        totalServed: prev.totalServed + servedDelta,
      };
      saveProgress(next);
      if (after.level > before.level) {
        const newly = DISHES.filter(
          (d) => d.unlockLevel === after.level,
        ).map((d) => d.name);
        if (newly.length) {
          setUnlockToast(`Level ${after.level} — freigeschaltet: ${newly.join(", ")}`);
        } else {
          setUnlockToast(`Level ${after.level} erreicht!`);
        }
        window.setTimeout(() => setUnlockToast(null), 2200);
      }
      return next;
    });
  }, []);

  const onPick = (dish: Dish) => {
    if (!running || !order || ended) return;
    clearTimer();
    if (dish.id === order.id) {
      const mult = 1 + Math.min(5, Math.floor(streak / 3)) * 0.25;
      const gained = Math.round(order.xp * mult);
      const nextScore = score + gained;
      const nextStreak = streak + 1;
      setFlash("ok");
      setScore(nextScore);
      setStreak(nextStreak);
      applyXp(gained, 1, nextScore);
      window.setTimeout(() => {
        const info = levelFromXp(loadProgress().xp);
        const unlockedDishes = DISHES.filter((d) => d.unlockLevel <= info.level);
        nextRound(info.level, unlockedDishes, order.id);
      }, 220);
    } else {
      setFlash("bad");
      setStreak(0);
      setLives((L) => {
        const next = L - 1;
        if (next <= 0) {
          setEnded(true);
          setRunning(false);
          setProgress((p) => {
            const nextP = { ...p, bestScore: Math.max(p.bestScore, score) };
            saveProgress(nextP);
            return nextP;
          });
        } else {
          window.setTimeout(() => {
            const info = levelFromXp(progress.xp);
            const unlockedDishes = DISHES.filter(
              (d) => d.unlockLevel <= info.level,
            );
            nextRound(info.level, unlockedDishes, order.id);
          }, 280);
        }
        return next;
      });
    }
  };

  if (!open) return null;

  const pct = Math.min(100, Math.round((levelInfo.into / levelInfo.need) * 100));

  return (
    <div
      className="modal-backdrop kitchen-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="modal-sheet kitchen-sheet"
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
              Bestellungen tippen — Leveln, freischalten, Combo halten.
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
              XP {levelInfo.into}/{levelInfo.need}
            </span>
          </div>
          <div className="kitchen-xp-track" aria-hidden>
            <div className="kitchen-xp-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="kitchen-progress-meta">
            <span>Rekord {progress.bestScore}</span>
            <span>Serviert {progress.totalServed}</span>
            <span>Gerichte {unlocked.length}/{DISHES.length}</span>
          </div>
        </div>

        {unlockToast ? (
          <p className="kitchen-toast" role="status">
            {unlockToast}
          </p>
        ) : null}

        {!running && !ended ? (
          <div className="kitchen-intro">
            <p>
              Tippe das passende Gericht, bevor die Zeit abläuft. Combos geben
              mehr XP. Neue Gerichte freischalten ab höheren Levels.
            </p>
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
                      {openDish ? `+${d.xp} XP` : `Lvl ${d.unlockLevel}`}
                    </span>
                  </li>
                );
              })}
            </ul>
            <button type="button" className="btn btn-primary w-full" onClick={startRun}>
              Schicht starten
            </button>
          </div>
        ) : null}

        {running || ended ? (
          <>
            <div className="kitchen-hud">
              <span>Punkte {score}</span>
              <span>Combo ×{1 + Math.min(5, Math.floor(streak / 3)) * 0.25}</span>
              <span>Leben {"♥".repeat(Math.max(0, lives))}</span>
            </div>

            <div
              className={`kitchen-order${flash === "ok" ? " is-ok" : ""}${
                flash === "bad" ? " is-bad" : ""
              }`}
            >
              <p className="kitchen-order-label">Bestellung</p>
              <p className="kitchen-order-name">{order?.name ?? "—"}</p>
              <div className="kitchen-timer-track" aria-hidden>
                <div
                  className="kitchen-timer-fill"
                  style={{ width: `${Math.round(timeLeft * 100)}%` }}
                />
              </div>
            </div>

            <div className="kitchen-choices" role="group" aria-label="Gerichte">
              {choices.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="kitchen-choice"
                  style={{
                    borderColor: `color-mix(in srgb, ${d.accent} 55%, transparent)`,
                    background: `color-mix(in srgb, ${d.accent} 16%, transparent)`,
                  }}
                  disabled={ended}
                  onClick={() => onPick(d)}
                >
                  {d.name}
                </button>
              ))}
            </div>

            {ended ? (
              <div className="kitchen-over">
                <p className="text-lg font-bold">Schicht vorbei</p>
                <p className="text-sm text-[var(--ink-soft)]">
                  {score} Punkte · Level {levelInfo.level}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="btn btn-primary" onClick={startRun}>
                    Nochmal
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={onClose}>
                    Zurück zum Plan
                  </button>
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {!running && !ended ? (
          <button type="button" className="btn btn-ghost mt-3 w-full" onClick={onClose}>
            Zurück zum Plan
          </button>
        ) : null}
      </div>
    </div>
  );
}
