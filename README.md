# FitzTeam (Rozpis)

Team duty roster for Restaurant Fitz (de-AT UI): shifts, Frei, reservations, shopping.

## Access model

Public URL + one shared team secret `EDIT_CODE` (Cursor App Secret).

- Use a **long random code (16+ characters)** — anyone with the code can read and edit all schedule and reservation data.
- Failed unlocks are rate-limited **per client**, not for the whole team.
- Rotate `EDIT_CODE` in secrets if it leaks.

## Local

```bash
env -u DATABASE_URL EDIT_CODE=dev-local-demo-code npm run dev
```

Without `DATABASE_URL` the app uses in-memory PGlite + sample data (banner in UI).

## Stack

- Next.js App Router
- Postgres via `cursor-app.json` + `migrations/` (publish-app)
- Team gate via `X-Edit-Code` (no per-user accounts)

## Scripts

- `npm run dev` — development server
- `npm run build` — production build + migrate when `DATABASE_URL` is set
- `npm start` — start production server
