"use client";

import Link from "next/link";

/**
 * Landing patterns borrowed from DACH/US gastro schedulers
 * (Staffomatic, gastromatic, 7shifts): pain→fix, one primary path,
 * calendar as the product visual, short how-it-works.
 */
export default function MarketingHome() {
  return (
    <main className="min-h-screen bg-[#f4f2ec] text-[#1a1916]">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[70vh]"
        aria-hidden
        style={{
          background:
            "radial-gradient(ellipse 80% 60% at 70% 0%, rgba(47,154,134,0.14), transparent 55%), linear-gradient(180deg, #ebe7dc 0%, #f4f2ec 70%)",
        }}
      />

      <div className="relative mx-auto flex w-full max-w-5xl flex-col px-5 pb-24 pt-7 sm:px-8">
        <header className="flex items-center justify-between gap-4">
          <p className="font-[family-name:var(--font-bricolage)] text-3xl tracking-tight text-[#1a1916]">
            Rozpis
          </p>
          <div className="flex items-center gap-2">
            <Link
              href="/t/fitz"
              className="hidden rounded-full px-4 py-2 text-sm text-[#3d3a34] hover:bg-black/5 sm:inline-flex"
            >
              Demo
            </Link>
            <Link
              href="/signup"
              className="rounded-full bg-[#1f6b5c] px-4 py-2 text-sm font-semibold text-white"
            >
              Kostenlos starten
            </Link>
          </div>
        </header>

        {/* Hero: brand + one job + one CTA path */}
        <section className="mt-14 max-w-2xl sm:mt-20">
          <p className="text-sm font-medium tracking-wide text-[#1f6b5c]">
            Für kleine Restaurants &amp; Bars
          </p>
          <h1 className="mt-3 font-[family-name:var(--font-bricolage)] text-5xl leading-[0.96] tracking-tight text-[#1a1916] sm:text-6xl">
            Rozpis
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#4a4740] sm:text-xl">
            Der Dienstplan ohne Excel und WhatsApp-Chaos. Schichten, Frei und
            Einkauf — klar auf dem Handy.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href="/t/fitz"
              className="inline-flex h-12 items-center justify-center rounded-full bg-[#1f6b5c] px-7 text-sm font-semibold text-white"
            >
              Demo öffnen
            </Link>
            <Link
              href="/signup"
              className="inline-flex h-12 items-center justify-center rounded-full border border-[#1a1916]/15 bg-white/70 px-7 text-sm font-medium text-[#1a1916]"
            >
              Eigenen Betrieb anlegen
            </Link>
          </div>
          <p className="mt-3 text-sm text-[#6b675e]">
            Demo = nur Kalender ansehen · Tippe auf einen Tag · Trial gratis
          </p>
        </section>

        {/* Product visual: calendar mock (competitor pattern) */}
        <section
          className="mt-14 overflow-hidden rounded-[1.25rem] border border-[#1a1916]/08 bg-white shadow-[0_24px_60px_rgba(26,25,22,0.08)]"
          aria-label="Beispiel-Dienstplan"
        >
          <div className="flex items-center justify-between border-b border-[#1a1916]/06 px-4 py-3 sm:px-5">
            <p className="font-[family-name:var(--font-bricolage)] text-lg tracking-tight">
              Dienstplan
            </p>
            <p className="text-sm text-[#6b675e]">März · Demo Fitz</p>
          </div>
          <div className="grid grid-cols-7 gap-px bg-[#1a1916]/06 p-px text-center text-[0.65rem] font-medium uppercase tracking-wider text-[#6b675e] sm:text-xs">
            {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((d) => (
              <div key={d} className="bg-[#faf9f6] py-2">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px bg-[#1a1916]/06 p-px">
            {Array.from({ length: 28 }, (_, i) => {
              const day = i + 1;
              const work = [1, 2, 4, 5, 8, 9, 11, 12, 15, 16, 18, 19].includes(
                day,
              );
              const frei = [3, 10, 17].includes(day);
              return (
                <div
                  key={day}
                  className="min-h-[4.2rem] bg-white p-1.5 text-left sm:min-h-[5rem] sm:p-2"
                >
                  <span className="text-xs font-semibold text-[#1a1916]">
                    {day}
                  </span>
                  {work ? (
                    <span className="mt-1 block rounded-md bg-[#1f6b5c]/12 px-1 py-0.5 text-[0.65rem] font-medium text-[#1f6b5c]">
                      Arbeit
                    </span>
                  ) : null}
                  {frei ? (
                    <span className="mt-1 block rounded-md bg-[#c45c5c]/12 px-1 py-0.5 text-[0.65rem] font-medium text-[#a04444]">
                      Frei
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>

        {/* Pain → fix (Staffomatic / gastromatic) */}
        <section className="mt-20">
          <h2 className="font-[family-name:var(--font-bricolage)] text-3xl tracking-tight">
            Excel war gestern
          </h2>
          <div className="mt-6 overflow-hidden rounded-2xl border border-[#1a1916]/08 bg-white">
            <div className="grid sm:grid-cols-2">
              <div className="border-b border-[#1a1916]/08 p-5 sm:border-b-0 sm:border-r">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6b675e]">
                  Heute oft so
                </p>
                <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#4a4740]">
                  <li>· Plan in Excel, Foto in die WhatsApp-Gruppe</li>
                  <li>· Frei per Zuruf — niemand hat den Überblick</li>
                  <li>· Einkauf und Schichten an zwei Orten</li>
                </ul>
              </div>
              <div className="bg-[#1f6b5c]/06 p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#1f6b5c]">
                  Mit Rozpis
                </p>
                <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#1a1916]">
                  <li>· Ein Kalender fürs ganze Team</li>
                  <li>· Frei beantragen, Admin sieht es sofort</li>
                  <li>· Einkauf &amp; Gastro Pack neben dem Plan</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-20">
          <h2 className="font-[family-name:var(--font-bricolage)] text-3xl tracking-tight">
            Drei Klicks zum Start
          </h2>
          <ol className="mt-8 space-y-8">
            {[
              {
                n: "1",
                t: "Demo öffnen",
                d: "Restaurant Fitz — Kalender ansehen, nichts kaputt machen.",
              },
              {
                n: "2",
                t: "Betrieb anlegen",
                d: "Name + Admin-Code. Du bekommst deinen Link /t/…",
              },
              {
                n: "3",
                t: "Team einladen",
                d: "Unter Team Kollegen anlegen und jedem einen Code geben.",
              },
            ].map((step) => (
              <li key={step.n} className="flex gap-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1f6b5c] text-sm font-bold text-white">
                  {step.n}
                </span>
                <div>
                  <p className="font-[family-name:var(--font-bricolage)] text-xl tracking-tight">
                    {step.t}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[#4a4740]">
                    {step.d}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/t/fitz"
              className="inline-flex h-12 items-center justify-center rounded-full bg-[#1f6b5c] px-7 text-sm font-semibold text-white"
            >
              Jetzt Demo öffnen
            </Link>
            <Link
              href="/signup"
              className="inline-flex h-12 items-center justify-center rounded-full border border-[#1a1916]/15 bg-white px-7 text-sm font-medium"
            >
              Betrieb anlegen
            </Link>
          </div>
        </section>

        <footer className="mt-20 border-t border-[#1a1916]/1 pt-6 text-sm text-[#6b675e]">
          Rozpis · gebaut für kleine Gastro-Teams · Stripe &amp; AI-Rezeption
          folgen
        </footer>
      </div>
    </main>
  );
}
