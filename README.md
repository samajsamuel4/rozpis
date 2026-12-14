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
- **Admin:** Admin-Code des Betriebs (beim Signup gesetzt)
- Nach Login: httpOnly Session-Cookie (Code bleibt nicht im Browser)
- Demo Fitz: Admin-Code `fitz-demo-admin`
- API Login: Header `X-Edit-Code` + `X-Restaurant-Slug` (danach Cookie)

## Local

```bash
env -u DATABASE_URL npm run dev
```

Dann:

- Landing: http://127.0.0.1:3000/
- Demo Fitz: http://127.0.0.1:3000/t/fitz → Code `fitz-demo-admin`
- Signup: http://127.0.0.1:3000/signup

Sample mode (PGlite) ohne `DATABASE_URL`.

## Stack

- Next.js App Router
- Postgres via `cursor-app.json` + `migrations/`
- Auth via codes (scrypt) + session cookies

## Scripts

- `npm run dev`
- `npm run build` (+ migrate wenn `DATABASE_URL` gesetzt)
- `npm start`

## Roadmap

- Stripe Checkout
- AI-Rezeption als Add-on
