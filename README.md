# Rozpis

Dienstplan + Gastro Pack für kleine Betriebe (DACH).  
Multi-tenant: jeder Betrieb hat eigenen Link `/t/[slug]`.

Früher: intern **FitzTeam** für Restaurant Fitz (`/t/fitz`).

## Features

- Dienstplan, Frei, Team-Login-Codes
- Reservierungen & Einkauf
- **Gastro Pack:** Kalkulation, Prep-Listen, Inventur
- Self-serve Signup (`/signup`) mit Admin-Code pro Betrieb
- Marketing + Preise auf `/`

## Access

- **Staff:** persönlicher Login-Code (Admin setzt ihn unter Team)
- **Admin / Team:** Code nur beim Login; danach httpOnly Session-Cookie (kein Code in sessionStorage)
- **Admin-Code:** beim Signup gesetzt. Legacy: `EDIT_CODE` nur wenn der Betrieb noch keinen eigenen Admin-Hash hat (z. B. Demo Fitz)
- API: Header `X-Edit-Code` + `X-Restaurant-Slug`

## Local

```bash
env -u DATABASE_URL EDIT_CODE=dev-local-demo-code npm run dev
```

Dann:

- Landing: http://127.0.0.1:3000/
- Demo Fitz: http://127.0.0.1:3000/t/fitz
- Signup: http://127.0.0.1:3000/signup

Sample mode (PGlite) ohne `DATABASE_URL` — Unlock mit `EDIT_CODE`.

## Stack

- Next.js App Router
- Postgres via `cursor-app.json` + `migrations/`
- Auth via codes (scrypt)

## Scripts

- `npm run dev`
- `npm run build` (+ migrate wenn `DATABASE_URL` gesetzt)
- `npm start`

## Roadmap

1. Stripe Checkout für Starter/Pro
2. AI-Rezeption als Add-on (nächster Produkt-Schritt)
