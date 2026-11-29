"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const COLS = 10;
const ROWS = 16;
const BEST_KEY = "rozpis-food-tetris-best";

type Cell = string | null;
type PieceId = "I" | "O" | "T" | "S" | "Z" | "J" | "L";

type PieceDef = {
  id: PieceId;
  name: string;
  color: string;
  shapes: number[][][];
};

const PIECES: PieceDef[] = [
  {
    id: "I",
    name: "Baguette",
    color: "#e8c27a",
    shapes: [
      [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
      [[0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0]],
    ],
  },
  {
    id: "O",
    name: "Käse",
    color: "#f0d24a",
    shapes: [[[1, 1], [1, 1]]],
  },
  {
    id: "T",
    name: "Pilz",
    color: "#c4a484",
    shapes: [
      [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
      [[0, 1, 0], [0, 1, 1], [0, 1, 0]],
      [[0, 0, 0], [1, 1, 1], [0, 1, 0]],
      [[0, 1, 0], [1, 1, 0], [0, 1, 0]],
    ],
  },
  {
    id: "S",
    name: "Paprika",
    color: "#2f9e6a",
    shapes: [
      [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
      [[0, 1, 0], [0, 1, 1], [0, 0, 1]],
    ],
  },
  {
    id: "Z",
    name: "Tomate",
    color: "#c45c5c",
    shapes: [
      [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
      [[0, 0, 1], [0, 1, 1], [0, 1, 0]],
    ],
  },
  {
    id: "J",
    name: "Olive",
    color: "#3d5a40",
    shapes: [
      [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
      [[0, 1, 1], [0, 1, 0], [0, 1, 0]],
      [[0, 0, 0], [1, 1, 1], [0, 0, 1]],
      [[0, 1, 0], [0, 1, 0], [1, 1, 0]],
    ],
  },
  {
    id: "L",
    name: "Schnitzel",
    color: "#d9b56a",
    shapes: [
      [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
      [[0, 1, 0], [0, 1, 0], [0, 1, 1]],
      [[0, 0, 0], [1, 1, 1], [1, 0, 0]],
      [[1, 1, 0], [0, 1, 0], [0, 1, 0]],
    ],
  },
];

type Active = {
  def: PieceDef;
  rot: number;
  x: number;
  y: number;
};

function emptyBoard(): Cell[][] {
  return Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(null));
}

function shapeOf(p: Active): number[][] {
  const shapes = p.def.shapes;
  return shapes[p.rot % shapes.length]!;
}

function collides(board: Cell[][], p: Active, dx = 0, dy = 0, rot?: number): boolean {
  const next: Active = {
    ...p,
    x: p.x + dx,
    y: p.y + dy,
    rot: rot ?? p.rot,
  };
  const sh = shapeOf(next);
  for (let r = 0; r < sh.length; r++) {
    for (let c = 0; c < sh[r]!.length; c++) {
      if (!sh[r]![c]) continue;
      const x = next.x + c;
      const y = next.y + r;
      if (x < 0 || x >= COLS || y >= ROWS) return true;
      if (y >= 0 && board[y]![x]) return true;
    }
  }
  return false;
}

function merge(board: Cell[][], p: Active): Cell[][] {
  const next = board.map((row) => row.slice());
  const sh = shapeOf(p);
  for (let r = 0; r < sh.length; r++) {
    for (let c = 0; c < sh[r]!.length; c++) {
      if (!sh[r]![c]) continue;
      const x = p.x + c;
      const y = p.y + r;
      if (y >= 0 && y < ROWS && x >= 0 && x < COLS) {
        next[y]![x] = p.def.color;
      }
    }
  }
  return next;
}

function clearLines(board: Cell[][]): { board: Cell[][]; cleared: number } {
  const kept = board.filter((row) => row.some((c) => !c));
  const cleared = ROWS - kept.length;
  while (kept.length < ROWS) kept.unshift(Array<Cell>(COLS).fill(null));
  return { board: kept, cleared };
}

function spawn(): Active {
  const def = PIECES[Math.floor(Math.random() * PIECES.length)]!;
  return { def, rot: 0, x: 3, y: -1 };
}

function ghostY(board: Cell[][], p: Active): number {
  let y = 0;
  while (!collides(board, p, 0, y + 1)) y += 1;
  return p.y + y;
}

type Props = { open: boolean; onClose: () => void };

export default function SecretFoodTetris({ open, onClose }: Props) {
  const [board, setBoard] = useState<Cell[][]>(emptyBoard);
  const [piece, setPiece] = useState<Active | null>(null);
  const [score, setScore] = useState(0);
  const [lines, setLines] = useState(0);
  const [level, setLevel] = useState(1);
  const [best, setBest] = useState(0);
  const [paused, setPaused] = useState(false);
  const [over, setOver] = useState(false);
  const [running, setRunning] = useState(false);
  const touchRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const pieceRef = useRef<Active | null>(null);
  const boardRef = useRef(board);
  const overRef = useRef(false);
  const pausedRef = useRef(false);

  pieceRef.current = piece;
  boardRef.current = board;
  overRef.current = over;
  pausedRef.current = paused;

  const dropMs = useMemo(() => Math.max(120, 700 - (level - 1) * 55), [level]);

  const lockPiece = useCallback((p: Active, b: Cell[][]) => {
    let merged = merge(b, p);
    const cleared = clearLines(merged);
    merged = cleared.board;
    setBoard(merged);
    boardRef.current = merged;
    if (cleared.cleared > 0) {
      const gains = [0, 100, 300, 500, 800];
      setScore((s) => {
        const next = s + (gains[cleared.cleared] ?? 800) * level;
        setBest((b0) => {
          if (next > b0) {
            localStorage.setItem(BEST_KEY, String(next));
            return next;
          }
          return b0;
        });
        return next;
      });
      setLines((n) => {
        const total = n + cleared.cleared;
        setLevel(1 + Math.floor(total / 8));
        return total;
      });
    }
    const next = spawn();
    if (collides(merged, next)) {
      setOver(true);
      overRef.current = true;
      setRunning(false);
      setPiece(null);
      pieceRef.current = null;
      return;
    }
    setPiece(next);
    pieceRef.current = next;
  }, [level]);

  const tryMove = useCallback(
    (dx: number, dy: number, rotDelta = 0) => {
      const p = pieceRef.current;
      if (!p || overRef.current || pausedRef.current) return;
      const rot = (p.rot + rotDelta + 4) % Math.max(1, p.def.shapes.length);
      if (collides(boardRef.current, p, dx, dy, rot)) {
        if (dy > 0 && dx === 0 && rotDelta === 0) {
          lockPiece(p, boardRef.current);
        }
        return;
      }
      const next = { ...p, x: p.x + dx, y: p.y + dy, rot };
      setPiece(next);
      pieceRef.current = next;
    },
    [lockPiece],
  );

  const hardDrop = useCallback(() => {
    const p = pieceRef.current;
    if (!p || overRef.current || pausedRef.current) return;
    let y = 0;
    while (!collides(boardRef.current, p, 0, y + 1)) y += 1;
    const landed = { ...p, y: p.y + y };
    setScore((s) => s + y * 2);
    lockPiece(landed, boardRef.current);
  }, [lockPiece]);

  const startGame = useCallback(() => {
    const b = emptyBoard();
    const p = spawn();
    setBoard(b);
    boardRef.current = b;
    setPiece(p);
    pieceRef.current = p;
    setScore(0);
    setLines(0);
    setLevel(1);
    setOver(false);
    overRef.current = false;
    setPaused(false);
    pausedRef.current = false;
    setRunning(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const raw = localStorage.getItem(BEST_KEY);
    if (raw) setBest(Number(raw) || 0);
    setRunning(false);
    setOver(false);
    setPaused(false);
    setPiece(null);
    setBoard(emptyBoard());
  }, [open]);

  useEffect(() => {
    if (!open || !running || paused || over) return;
    const id = window.setInterval(() => tryMove(0, 1), dropMs);
    return () => window.clearInterval(id);
  }, [open, running, paused, over, dropMs, tryMove]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") tryMove(-1, 0);
      if (e.key === "ArrowRight") tryMove(1, 0);
      if (e.key === "ArrowDown") tryMove(0, 1);
      if (e.key === "ArrowUp" || e.key === " ") {
        e.preventDefault();
        tryMove(0, 0, 1);
      }
      if (e.key === "Enter") hardDrop();
      if (e.key === "Escape") onClose();
      if (e.key === "p" || e.key === "P") {
        setPaused((v) => {
          pausedRef.current = !v;
          return !v;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, tryMove, hardDrop, onClose]);

  const display = useMemo(() => {
    const withGhost = board.map((row) => row.slice());
    if (!piece) return withGhost;
    const gy = ghostY(board, piece);
    const sh = shapeOf(piece);
    for (let r = 0; r < sh.length; r++) {
      for (let c = 0; c < sh[r]!.length; c++) {
        if (!sh[r]![c]) continue;
        const x = piece.x + c;
        const y = gy + r;
        if (y >= 0 && y < ROWS && x >= 0 && x < COLS && !withGhost[y]![x]) {
          withGhost[y]![x] = "ghost:" + piece.def.color;
        }
      }
    }
    return merge(withGhost, piece);
  }, [board, piece]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop tetris-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="modal-sheet tetris-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tetris-title"
      >
        <div className="mb-2 flex items-start justify-between gap-3">
          <div>
            <h3 id="tetris-title" className="section-title text-2xl">
              Food Tetris
            </h3>
            <p className="text-sm text-[var(--ink-soft)]">
              Essen stapeln — wischen, tippen zum Drehen.
            </p>
          </div>
          <button type="button" className="btn btn-ghost px-3" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="tetris-hud">
          <span>Punkte {score}</span>
          <span>Level {level}</span>
          <span>Linien {lines}</span>
          <span>Best {best}</span>
        </div>

        {!running ? (
          <div className="tetris-intro">
            <p>
              Baguette, Käse, Tomate & Co. — volle Reihen abräumen. Level steigt
              alle 8 Linien. Swipe ←→↓, Tippen = drehen, Doppel-Swipe ↓ = Drop.
            </p>
            <div className="tetris-legend">
              {PIECES.map((p) => (
                <span key={p.id} style={{ color: p.color }}>
                  {p.name}
                </span>
              ))}
            </div>
            <button type="button" className="btn btn-primary w-full" onClick={startGame}>
              Kochen starten
            </button>
            <button type="button" className="btn btn-ghost mt-2 w-full" onClick={onClose}>
              Zurück zum Plan
            </button>
          </div>
        ) : (
          <>
            <div
              className="tetris-board"
              style={{
                gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))`,
              }}
              onTouchStart={(e) => {
                const t = e.changedTouches[0];
                if (!t) return;
                touchRef.current = { x: t.clientX, y: t.clientY, t: Date.now() };
              }}
              onTouchEnd={(e) => {
                const start = touchRef.current;
                const t = e.changedTouches[0];
                touchRef.current = null;
                if (!start || !t) return;
                const dx = t.clientX - start.x;
                const dy = t.clientY - start.y;
                const dt = Date.now() - start.t;
                if (Math.abs(dx) < 16 && Math.abs(dy) < 16) {
                  tryMove(0, 0, 1);
                  return;
                }
                if (Math.abs(dx) > Math.abs(dy)) {
                  tryMove(dx > 0 ? 1 : -1, 0);
                } else if (dy > 0) {
                  if (dy > 90 || (dy > 40 && dt < 180)) hardDrop();
                  else tryMove(0, 1);
                } else {
                  tryMove(0, 0, 1);
                }
              }}
            >
              {display.flatMap((row, y) =>
                row.map((cell, x) => {
                  const ghost = cell?.startsWith("ghost:") ?? false;
                  const color = ghost ? cell!.slice(6) : cell;
                  return (
                    <div
                      key={`${x}-${y}`}
                      className={`tetris-cell${cell ? " is-filled" : ""}${
                        ghost ? " is-ghost" : ""
                      }`}
                      style={
                        color
                          ? {
                              background: ghost
                                ? `color-mix(in srgb, ${color} 28%, transparent)`
                                : color,
                            }
                          : undefined
                      }
                    />
                  );
                }),
              )}
              {paused ? (
                <div className="tetris-overlay">
                  <p>Pause</p>
                </div>
              ) : null}
              {over ? (
                <div className="tetris-overlay">
                  <p>Küche voll!</p>
                  <p className="text-sm text-[var(--ink-soft)]">{score} Punkte</p>
                </div>
              ) : null}
            </div>

            {piece ? (
              <p className="tetris-piece-name" style={{ color: piece.def.color }}>
                {piece.def.name}
              </p>
            ) : null}

            <div className="tetris-pad" aria-label="Steuerung">
              <button type="button" className="tetris-pad-btn" onClick={() => tryMove(-1, 0)}>
                ←
              </button>
              <button type="button" className="tetris-pad-btn" onClick={() => tryMove(0, 0, 1)}>
                ↻
              </button>
              <button type="button" className="tetris-pad-btn" onClick={() => tryMove(1, 0)}>
                →
              </button>
              <button type="button" className="tetris-pad-btn" onClick={() => tryMove(0, 1)}>
                ↓
              </button>
              <button type="button" className="tetris-pad-btn tetris-pad-drop" onClick={hardDrop}>
                Drop
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {over ? (
                <button type="button" className="btn btn-primary" onClick={startGame}>
                  Nochmal
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setPaused((v) => {
                      pausedRef.current = !v;
                      return !v;
                    });
                  }}
                >
                  {paused ? "Weiter" : "Pause"}
                </button>
              )}
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Zum Plan
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
