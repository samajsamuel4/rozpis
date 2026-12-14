"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SignupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [adminCode, setAdminCode] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/restaurants", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          slug: slug || undefined,
          adminCode,
          website,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        appPath?: string;
        slug?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error || "Anlage fehlgeschlagen");
      }
      const path = data?.appPath || `/t/${data?.slug}`;
      router.push(path);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fehler");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#0f1412] text-[#e8efe9]">
      <div className="mx-auto w-full max-w-lg px-5 py-10">
        <Link href="/" className="text-sm text-[#9bb59f] hover:underline">
          ← Rozpis
        </Link>
        <h1 className="mt-6 font-[family-name:var(--font-bricolage)] text-3xl tracking-tight">
          Betrieb anlegen
        </h1>
        <p className="mt-2 text-sm text-[#a8b8ae]">
          Du bekommst einen eigenen Link und Admin-Code. Team-Codes setzt du
          danach im Dienstplan.
        </p>

        <form onSubmit={onSubmit} className="mt-8 space-y-4">
          <label className="sr-only" aria-hidden="true">
            Website
            <input
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span>Name der Betriebsstätte</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2.5"
              placeholder="z.B. Bar Nord"
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span>Slug (URL)</span>
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2.5"
              placeholder="bar-nord (optional)"
            />
            <span className="text-xs text-[#7f9186]">
              App-Link: /t/{slug || "dein-slug"}
            </span>
          </label>
          <label className="block space-y-1.5 text-sm">
            <span>Admin-Code (min. 12 Zeichen)</span>
            <input
              required
              type="password"
              minLength={12}
              value={adminCode}
              onChange={(e) => setAdminCode(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2.5"
              placeholder="nur für dich"
            />
          </label>

          {error && <p className="text-sm text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="h-11 w-full rounded-full bg-[#b7f27d] text-sm font-semibold text-[#122018] disabled:opacity-60"
          >
            {busy ? "Wird angelegt…" : "Betrieb erstellen"}
          </button>
        </form>
      </div>
    </main>
  );
}
