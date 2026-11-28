"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Dir = "up" | "down" | "left" | "right";
type Cell = { x: number; y: number };

const COLS = 12;
const ROWS = 16;
const TICK_MS = 140;
const BEST_KEY = "rozpis-snake-best";

const OPPOSITE: Record<Dir, Dir> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
};

function randomFood(snake: Cell[]): Cell {
  const taken = new Set(snake.map((c) => `${c.x},${c.y}`));
  for (let i = 0; i < 200; i++) {
    const cell = {
      x: Math.floor(Math.random() * COLS),
      y: Math.floor(Math.random() * ROWS),
    };
    if (!taken.has(`${cell.x},${cell.y}`)) return cell;
  }
  return { x: 0, y: 0 };
}

function startSnake(): Cell[] {
  const midX = Math.floor(COLS / 2);
  const midY = Math.floor(ROWS / 2);
  return [
    { x: midX, y: midY },
    { x: midX, y: midY + 1 },
    { x: midX, y: midY + 2 },
  ];
}

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function SecretSnake({ open, onClose }: Props) {
  const [snake, setSnake] = useState<Cell[]>(startSnake);
  const [food, setFood] = useState<Cell>(() => randomFood(startSnake()));
  const [dir, setDir] = useState<Dir>("up");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [alive, setAlive] = useState(true);
  const [running, setRunning] = useState(false);
  const dirRef = useRef<Dir>("up");
  const pendingRef = useRef<Dir | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const reset = useCallback(() => {
    const s = startSnake();
    setSnake(s);
    setFood(randomFood(s));
    setDir("up");
    dirRef.current = "up";
    pendingRef.current = null;
    setScore(0);
    setAlive(true);
    setRunning(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const raw = localStorage.getItem(BEST_KEY);
    if (raw) setBest(Number(raw) || 0);
    reset();
  }, [open, reset]);

  const queueDir = useCallback((next: Dir) => {
    if (OPPOSITE[dirRef.current] === next) return;
    pendingRef.current = next;
  }, []);

  useEffect(() => {
    if (!open || !running || !alive) return;
    const id = window.setInterval(() => {
      const nextDir = pendingRef.current ?? dirRef.current;
      pendingRef.current = null;
      dirRef.current = nextDir;
      setDir(nextDir);

      setSnake((prev) => {
        const head = prev[0]!;
        const nxt: Cell =
          nextDir === "up"
            ? { x: head.x, y: head.y - 1 }
            : nextDir === "down"
              ? { x: head.x, y: head.y + 1 }
              : nextDir === "left"
                ? { x: head.x - 1, y: head.y }
                : { x: head.x + 1, y: head.y };

        if (nxt.x < 0 || nxt.y < 0 || nxt.x >= COLS || nxt.y >= ROWS) {
          setAlive(false);
          setRunning(false);
          return prev;
        }
        if (prev.some((c) => c.x === nxt.x && c.y === nxt.y)) {
          setAlive(false);
          setRunning(false);
          return prev;
        }

        const grew = nxt.x === food.x && nxt.y === food.y;
        const body = [nxt, ...prev];
        if (!grew) body.pop();
        else {
          setScore((s) => {
            const n = s + 1;
            setBest((b) => {
              if (n > b) {
                localStorage.setItem(BEST_KEY, String(n));
                return n;
              }
              return b;
            });
            return n;
          });
          setFood(randomFood(body));
        }
        return body;
      });
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [open, running, alive, food]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp" || e.key === "w") queueDir("up");
      if (e.key === "ArrowDown" || e.key === "s") queueDir("down");
      if (e.key === "ArrowLeft" || e.key === "a") queueDir("left");
      if (e.key === "ArrowRight" || e.key === "d") queueDir("right");
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, queueDir, onClose]);

  if (!open) return null;

  const occupied = new Set(snake.map((c) => `${c.x},${c.y}`));
  const head = snake[0];

  return (
    <div
      className="modal-backdrop snake-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="modal-sheet snake-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="snake-title"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 id="snake-title" className="section-title text-2xl">
              FitzSnake
            </h3>
            <p className="text-sm text-[var(--ink-soft)]">
              Pause vom Dienstplan — wischen oder Tippen.
            </p>
          </div>
          <button type="button" className="btn btn-ghost px-3" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="snake-scorebar">
          <span>Punkte {score}</span>
          <span>Best {best}</span>
          <span className="snake-dir-hint">{dirLabel(dir)}</span>
        </div>

        <div
          className="snake-board"
          style={{
            gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))`,
          }}
          onTouchStart={(e) => {
            const t = e.changedTouches[0];
            if (!t) return;
            touchStart.current = { x: t.clientX, y: t.clientY };
          }}
          onTouchEnd={(e) => {
            const start = touchStart.current;
            const t = e.changedTouches[0];
            touchStart.current = null;
            if (!start || !t) return;
            const dx = t.clientX - start.x;
            const dy = t.clientY - start.y;
            if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
            if (Math.abs(dx) > Math.abs(dy)) {
              queueDir(dx > 0 ? "right" : "left");
            } else {
              queueDir(dy > 0 ? "down" : "up");
            }
          }}
        >
          {Array.from({ length: COLS * ROWS }, (_, i) => {
            const x = i % COLS;
            const y = Math.floor(i / COLS);
            const key = `${x},${y}`;
            const isHead = head?.x === x && head?.y === y;
            const isBody = occupied.has(key);
            const isFood = food.x === x && food.y === y;
            return (
              <div
                key={key}
                className={`snake-cell${isHead ? " is-head" : ""}${
                  isBody && !isHead ? " is-body" : ""
                }${isFood ? " is-food" : ""}`}
              />
            );
          })}
          {!alive ? (
            <div className="snake-overlay">
              <p>Game over</p>
              <p className="text-sm text-[var(--ink-soft)]">{score} Punkte</p>
            </div>
          ) : null}
        </div>

        <div className="snake-pad" aria-label="Richtung">
          <button
            type="button"
            className="snake-pad-btn snake-pad-up"
            onClick={() => queueDir("up")}
          >
            ▲
          </button>
          <button
            type="button"
            className="snake-pad-btn snake-pad-left"
            onClick={() => queueDir("left")}
          >
            ◀
          </button>
          <button
            type="button"
            className="snake-pad-btn snake-pad-down"
            onClick={() => queueDir("down")}
          >
            ▼
          </button>
          <button
            type="button"
            className="snake-pad-btn snake-pad-right"
            onClick={() => queueDir("right")}
          >
            ▶
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={reset}>
            Nochmal
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Zurück zum Plan
          </button>
        </div>
      </div>
    </div>
  );
}

function dirLabel(dir: Dir): string {
  if (dir === "up") return "↑";
  if (dir === "down") return "↓";
  if (dir === "left") return "←";
  return "→";
}
