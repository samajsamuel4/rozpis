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
    <main className="marketing-shell relative min-h-screen overflow-hidden text-[#e8efe9]">
      <div
        className="pointer-events-none absolute inset-0 -z-10"
        aria-hidden
        style={{
          background:
            "radial-gradient(ellipse 90% 55% at 15% -10%, rgba(183,242,125,0.18), transparent 55%), radial-gradient(ellipse 70% 45% at 90% 10%, rgba(47,154,134,0.16), transparent 50%), linear-gradient(165deg, #0b1210 0%, #121a16 42%, #0a0f0d 100%)",
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.07]"
        aria-hidden
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />

      <div className="mx-auto flex w-full max-w-5xl flex-col px-5 pb-20 pt-8 sm:px-8">
        <header className="flex items-center justify-between gap-4 anim-rise">
          <p className="font-[family-name:var(--font-bricolage)] text-3xl tracking-tight sm:text-4xl">
            Rozpis
          </p>
          <div className="flex gap-2">
            <Link
              href="/t/fitz"
              className="rounded-full border border-white/15 px-4 py-2 text-sm transition hover:bg-white/5"
            >
              Demo Fitz
            </Link>
            <Link
              href="/signup"
              className="rounded-full bg-[#b7f27d] px-4 py-2 text-sm font-semibold text-[#122018] transition hover:brightness-105"
            >
              Betrieb starten
            </Link>
          </div>
        </header>

        <section className="mt-20 max-w-2xl anim-rise" style={{ animationDelay: "80ms" }}>
          <h1 className="font-[family-name:var(--font-bricolage)] text-5xl leading-[0.98] tracking-tight sm:text-7xl">
            Rozpis
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#c5d4ca] sm:text-xl">
            Schichten, Frei und Einkauf für kleine Gastro — ohne Excel-Chaos.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="inline-flex h-12 items-center justify-center rounded-full bg-[#b7f27d] px-6 text-sm font-semibold text-[#122018] transition hover:brightness-105"
            >
              Kostenlos starten
            </Link>
            <Link
              href="/t/fitz"
              className="inline-flex h-12 items-center justify-center rounded-full border border-white/15 px-6 text-sm transition hover:bg-white/5"
            >
              Demo Fitz (Code: fitz-demo-admin)
            </Link>
          </div>
        </section>

        <section className="mt-24 grid gap-8 md:grid-cols-3">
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
          ].map((item, i) => (
            <article
              key={item.t}
              className="border-t border-white/15 pt-5 anim-rise"
              style={{ animationDelay: `${140 + i * 70}ms` }}
            >
              <h2 className="font-[family-name:var(--font-bricolage)] text-2xl tracking-tight">
                {item.t}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#a8b8ae]">
                {item.d}
              </p>
            </article>
          ))}
        </section>

        <section id="preise" className="mt-24">
          <h2 className="font-[family-name:var(--font-bricolage)] text-3xl tracking-tight">
            Preise
          </h2>
          <p className="mt-2 text-[#a8b8ae]">
            Stripe-Checkout kommt als Nächstes. Jetzt: Trial anlegen und nutzen.
          </p>
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {plans.map((plan) => (
              <article
                key={plan.name}
                className={`border-t pt-5 ${
                  plan.highlight
                    ? "border-[#b7f27d]/70"
                    : "border-white/15"
                }`}
              >
                <p className="text-sm text-[#9bb59f]">{plan.name}</p>
                <p className="mt-2 font-[family-name:var(--font-bricolage)] text-3xl">
                  {plan.price}
                  <span className="text-base text-[#a8b8ae]"> / Monat</span>
                </p>
                <p className="mt-2 text-sm text-[#a8b8ae]">{plan.blurb}</p>
                <ul className="mt-4 space-y-1.5 text-sm text-[#c5d4ca]">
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
