"use client";

import { useCallback, useEffect, useState } from "react";

type Tab = "costs" | "prep" | "inventory";

type CostRow = {
  id: number;
  dish_name: string;
  portion_cost: number;
  sell_price: number;
  margin?: number;
};

type PrepRow = {
  id: number;
  title: string;
  station: string;
  done: boolean;
};

type InvRow = {
  id: number;
  label: string;
  unit: string;
  quantity: number;
  min_quantity: number;
  low?: boolean;
};

export default function GastroPack({
  restaurantSlug,
}: {
  restaurantSlug: string;
}) {
  const [tab, setTab] = useState<Tab>("costs");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [costs, setCosts] = useState<CostRow[]>([]);
  const [prep, setPrep] = useState<PrepRow[]>([]);
  const [inv, setInv] = useState<InvRow[]>([]);

  const [dish, setDish] = useState("");
  const [cost, setCost] = useState("4.50");
  const [sell, setSell] = useState("14.90");
  const [prepTitle, setPrepTitle] = useState("");
  const [invLabel, setInvLabel] = useState("");
  const [invQty, setInvQty] = useState("1");

  const headers = useCallback((): HeadersInit => {
    return {
      "content-type": "application/json",
      "x-restaurant-slug": restaurantSlug,
    };
  }, [restaurantSlug]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [c, p, i] = await Promise.all([
        fetch("/api/gastro/costs", {
        credentials: "same-origin", headers: headers(), cache: "no-store" }),
        fetch("/api/gastro/prep", {
        credentials: "same-origin", headers: headers(), cache: "no-store" }),
        fetch("/api/gastro/inventory", {
        credentials: "same-origin",
          headers: headers(),
          cache: "no-store",
        }),
      ]);
      if (!c.ok || !p.ok || !i.ok) {
        throw new Error("Gastro-Daten konnten nicht geladen werden.");
      }
      const cj = (await c.json()) as { items: CostRow[] };
      const pj = (await p.json()) as { items: PrepRow[] };
      const ij = (await i.json()) as { items: InvRow[] };
      setCosts(cj.items);
      setPrep(pj.items);
      setInv(ij.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    }
  }, [headers]);

  useEffect(() => {
    void load();
  }, [load]);

  async function addCost() {
    if (!dish.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/gastro/costs", {
        credentials: "same-origin",
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          dish_name: dish.trim(),
          portion_cost: Number(cost),
          sell_price: Number(sell),
        }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(j?.error || "Speichern fehlgeschlagen");
      }
      setDish("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  async function addPrep() {
    if (!prepTitle.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/gastro/prep", {
        credentials: "same-origin",
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ title: prepTitle.trim() }),
      });
      if (!res.ok) throw new Error("Speichern fehlgeschlagen");
      setPrepTitle("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  async function togglePrep(row: PrepRow) {
    await fetch("/api/gastro/prep", {
        credentials: "same-origin",
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ id: row.id, done: !row.done }),
    });
    await load();
  }

  async function addInv() {
    if (!invLabel.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/gastro/inventory", {
        credentials: "same-origin",
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          label: invLabel.trim(),
          quantity: Number(invQty),
          min_quantity: 1,
        }),
      });
      if (!res.ok) throw new Error("Speichern fehlgeschlagen");
      setInvLabel("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {(
          [
            ["costs", "Kalkulation"],
            ["prep", "Prep"],
            ["inventory", "Inventur"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`rounded-full px-3 py-1.5 text-sm ${
              tab === id ? "bg-[var(--work)] text-white" : "bg-black/10"
            }`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {tab === "costs" && (
        <div className="space-y-3">
          <p className="text-sm opacity-70">
            Wareneinsatz vs. Verkaufspreis — Marge auf einen Blick.
          </p>
          <div className="grid gap-2 sm:grid-cols-4">
            <input
              className="rounded-xl border px-3 py-2 text-sm"
              placeholder="Gericht"
              value={dish}
              onChange={(e) => setDish(e.target.value)}
            />
            <input
              className="rounded-xl border px-3 py-2 text-sm"
              placeholder="Kosten €"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
            <input
              className="rounded-xl border px-3 py-2 text-sm"
              placeholder="VK €"
              value={sell}
              onChange={(e) => setSell(e.target.value)}
            />
            <button
              type="button"
              disabled={busy}
              className="rounded-xl bg-[var(--work)] px-3 py-2 text-sm text-white"
              onClick={() => void addCost()}
            >
              Hinzufügen
            </button>
          </div>
          <ul className="space-y-2">
            {costs.map((row) => (
              <li
                key={row.id}
                className="flex items-center justify-between rounded-xl bg-black/5 px-3 py-2 text-sm"
              >
                <span className="font-medium">{row.dish_name}</span>
                <span className="opacity-80">
                  {row.portion_cost.toFixed(2)} → {row.sell_price.toFixed(2)} €
                  {" · "}
                  {(row.margin ?? 0).toFixed(0)}% Marge
                </span>
              </li>
            ))}
            {costs.length === 0 && (
              <li className="text-sm opacity-60">Noch keine Gerichte.</li>
            )}
          </ul>
        </div>
      )}

      {tab === "prep" && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              className="flex-1 rounded-xl border px-3 py-2 text-sm"
              placeholder="Prep-Aufgabe (z.B. Fonds ansetzen)"
              value={prepTitle}
              onChange={(e) => setPrepTitle(e.target.value)}
            />
            <button
              type="button"
              disabled={busy}
              className="rounded-xl bg-[var(--work)] px-3 py-2 text-sm text-white"
              onClick={() => void addPrep()}
            >
              Add
            </button>
          </div>
          <ul className="space-y-2">
            {prep.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 rounded-xl bg-black/5 px-3 py-2 text-left text-sm"
                  onClick={() => void togglePrep(row)}
                >
                  <span
                    className={`size-4 rounded border ${
                      row.done ? "bg-[var(--work)]" : "bg-transparent"
                    }`}
                  />
                  <span className={row.done ? "line-through opacity-50" : ""}>
                    {row.title}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === "inventory" && (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <input
              className="rounded-xl border px-3 py-2 text-sm"
              placeholder="Artikel"
              value={invLabel}
              onChange={(e) => setInvLabel(e.target.value)}
            />
            <input
              className="rounded-xl border px-3 py-2 text-sm"
              placeholder="Menge"
              value={invQty}
              onChange={(e) => setInvQty(e.target.value)}
            />
            <button
              type="button"
              disabled={busy}
              className="rounded-xl bg-[var(--work)] px-3 py-2 text-sm text-white"
              onClick={() => void addInv()}
            >
              Hinzufügen
            </button>
          </div>
          <ul className="space-y-2">
            {inv.map((row) => (
              <li
                key={row.id}
                className={`flex justify-between rounded-xl px-3 py-2 text-sm ${
                  row.low ? "bg-amber-500/15" : "bg-black/5"
                }`}
              >
                <span>{row.label}</span>
                <span>
                  {row.quantity} {row.unit}
                  {row.low ? " · niedrig" : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
