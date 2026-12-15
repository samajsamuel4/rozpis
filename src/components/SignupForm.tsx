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
  const [showSlug, setShowSlug] = useState(false);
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
    <main className="min-h-screen bg-[#f4f2ec] text-[#1a1916]">
      <div className="mx-auto w-full max-w-lg px-5 py-10">
        <Link href="/" className="text-sm text-[#1f6b5c] hover:underline">
          ← Zurück
        </Link>
        <h1 className="mt-6 font-[family-name:var(--font-bricolage)] text-3xl tracking-tight">
          Eigenen Betrieb anlegen
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#4a4740]">
          Zwei Felder reichen: Name und dein Admin-Code. Den Code brauchst du
          zum Einloggen — gut merken.
        </p>

        <form onSubmit={onSubmit} className="mt-8 space-y-5">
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
            <span className="font-medium">Name deines Locals</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-[#1a1916]/12 bg-white px-3 py-2.5"
              placeholder="z.B. Bar Nord"
            />
          </label>

          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Admin-Code (min. 12 Zeichen)</span>
            <input
              required
              type="password"
              minLength={12}
              value={adminCode}
              onChange={(e) => setAdminCode(e.target.value)}
              className="w-full rounded-xl border border-[#1a1916]/12 bg-white px-3 py-2.5"
              placeholder="nur für dich — nicht teilen"
            />
            <span className="text-xs text-[#6b675e]">
              Damit öffnest du später den Plan als Chef.
            </span>
          </label>

          <div>
            <button
              type="button"
              className="text-sm text-[#1f6b5c] underline-offset-2 hover:underline"
              onClick={() => setShowSlug((v) => !v)}
            >
              {showSlug ? "Link ausblenden" : "Link (URL) anpassen — optional"}
            </button>
            {showSlug ? (
              <label className="mt-3 block space-y-1.5 text-sm">
                <span>Kurzname in der URL</span>
                <input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  className="w-full rounded-xl border border-[#1a1916]/12 bg-white px-3 py-2.5"
                  placeholder="bar-nord"
                />
                <span className="text-xs text-[#6b675e]">
                  Wird: /t/{slug || "automatisch-aus-name"}
                </span>
              </label>
            ) : null}
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="h-12 w-full rounded-full bg-[#1f6b5c] text-sm font-semibold text-white disabled:opacity-60"
          >
            {busy ? "Wird angelegt…" : "Betrieb erstellen und öffnen"}
          </button>
        </form>

        <p className="mt-6 text-sm text-[#6b675e]">
          Lieber erst schauen?{" "}
          <Link href="/t/fitz" className="font-medium text-[#1f6b5c] hover:underline">
            Demo öffnen
          </Link>
        </p>
      </div>
    </main>
  );
}
