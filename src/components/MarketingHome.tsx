"use client";

import Link from "next/link";

const plans = [
  {
    name: "Trial",
    price: "0 €",
    blurb: "14 Tage testen — ein Betrieb, voller Dienstplan.",
    features: ["Dienstplan + Frei", "Reservierungen", "Einkauf", "Gastro Pack"],
  },
  {
    name: "Starter",
    price: "39 €",
    blurb: "Für kleine Küchen und Bars bis ~15 Leute.",
    features: [
      "Alles aus Trial",
      "Kalkulation / Prep / Inventur",
      "Eigener Admin-Code",
      "E-Mail Support",
    ],
    highlight: true,
  },
  {
    name: "Pro",
    price: "79 €",
    blurb: "Mehr Team, Priority Support, frühe Features.",
    features: [
      "Alles aus Starter",
      "Priority Support",
      "Früher Zugang zu AI-Rezeption (bald)",
      "Onboarding-Hilfe",
    ],
  },
];

export default function MarketingHome() {
  return (
    <main className="min-h-screen bg-[#0f1412] text-[#e8efe9]">
      <div className="mx-auto flex w-full max-w-5xl flex-col px-5 pb-20 pt-8 sm:px-8">
        <header className="flex items-center justify-between gap-4">
          <p className="font-[family-name:var(--font-bricolage)] text-2xl tracking-tight">
            Rozpis
          </p>
          <div className="flex gap-2">
            <Link
              href="/t/fitz"
              className="rounded-full border border-white/15 px-4 py-2 text-sm hover:bg-white/5"
            >
              Demo Fitz
            </Link>
            <Link
              href="/signup"
              className="rounded-full bg-[#b7f27d] px-4 py-2 text-sm font-semibold text-[#122018]"
            >
              Betrieb starten
            </Link>
          </div>
        </header>

        <section className="mt-16 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9bb59f]">
            Dienstplan für Gastro · DACH
          </p>
          <h1 className="mt-4 font-[family-name:var(--font-bricolage)] text-4xl leading-[1.05] tracking-tight sm:text-6xl">
            Schichten, Frei, Einkauf — ohne Excel-Chaos.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#a8b8ae] sm:text-lg">
            Rozpis ist der schlanke Ops-Planer für kleine Restaurants und Bars.
            Gebaut aus echter Küchenpraxis — nicht aus einem HR-Konzern.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="inline-flex h-12 items-center justify-center rounded-full bg-[#b7f27d] px-6 text-sm font-semibold text-[#122018]"
            >
              Kostenlos starten
            </Link>
            <Link
              href="/t/fitz"
              className="inline-flex h-12 items-center justify-center rounded-full border border-white/15 px-6 text-sm"
            >
              Live-Demo öffnen
            </Link>
          </div>
        </section>

        <section className="mt-20 grid gap-4 md:grid-cols-3">
          {[
            {
              t: "Dienstplan",
              d: "Auto-Schichten aus Öffnungszeiten, Frei-Workflow, Stunden-Übersicht.",
            },
            {
              t: "Gastro Pack",
              d: "Kalkulation, Prep-Listen und Inventur — direkt neben dem Plan.",
            },
            {
              t: "Mehrere Betriebe",
              d: "Jeder Betrieb hat eigenen Link, Team und Admin-Code.",
            },
          ].map((item) => (
            <article
              key={item.t}
              className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"
            >
              <h2 className="font-[family-name:var(--font-bricolage)] text-xl">
                {item.t}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#a8b8ae]">
                {item.d}
              </p>
            </article>
          ))}
        </section>

        <section id="preise" className="mt-20">
          <h2 className="font-[family-name:var(--font-bricolage)] text-3xl tracking-tight">
            Preise
          </h2>
          <p className="mt-2 text-[#a8b8ae]">
            Stripe-Checkout kommt als Nächstes. Jetzt: Trial anlegen und nutzen.
          </p>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {plans.map((plan) => (
              <article
                key={plan.name}
                className={`rounded-2xl border p-5 ${
                  plan.highlight
                    ? "border-[#b7f27d]/50 bg-[#b7f27d]/10"
                    : "border-white/10 bg-white/[0.03]"
                }`}
              >
                <p className="text-sm text-[#9bb59f]">{plan.name}</p>
                <p className="mt-2 font-[family-name:var(--font-bricolage)] text-3xl">
                  {plan.price}
                  <span className="text-base text-[#a8b8ae]"> / Monat</span>
                </p>
                <p className="mt-2 text-sm text-[#a8b8ae]">{plan.blurb}</p>
                <ul className="mt-4 space-y-1.5 text-sm">
                  {plan.features.map((f) => (
                    <li key={f}>· {f}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <footer className="mt-16 border-t border-white/10 pt-6 text-sm text-[#7f9186]">
          Rozpis · gebaut für kleine Gastro-Teams · AI-Rezeption folgt als Add-on
        </footer>
      </div>
    </main>
  );
}
