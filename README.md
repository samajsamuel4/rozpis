# FitzTeam (Rozpis)

Team duty roster for Restaurant Fitz (de-AT UI): shifts, Frei, reservations, shopping.

## Access model

Public URL with **personal login codes** per colleague, plus one **admin** secret `EDIT_CODE` (Cursor App Secret).

- **Gate:** pick your name, then enter that person’s code / the admin secret (admin works under any name; Admin is not listed).
- **Staff:** each person gets their own login code (set by admin under Team, **min. 12 characters**). They can open the app, edit their own shifts/Frei, and handle reservations/shopping.
- **Admin:** `EDIT_CODE` unlocks full control (team roster, login codes, approve Frei, edit anyone’s shifts). Use a long random secret (**16+ characters** recommended; 8+ still accepted for existing deploys).
- Failed unlocks are rate-limited **per client**, not for the whole team.
- Personal codes are stored as **salted scrypt** hashes (legacy unsalted SHA-256 is verified once and upgraded on login). The admin code stays only in app secrets.
- Public `/api/gate` returns names only (no “has login code” flags) and is rate-limited.

## Local

```bash
env -u DATABASE_URL EDIT_CODE=dev-local-demo-code npm run dev
```

Sample mode (in-memory PGlite) has **no personal login codes** — unlock with `EDIT_CODE` only. Production refuses sample mode unless `DATABASE_URL` is set (or `ALLOW_SAMPLE_MODE=1` for intentional demos).

Without `DATABASE_URL` the app uses in-memory PGlite + sample schedule data (banner in UI).

## Stack

- Next.js App Router
- Postgres via `cursor-app.json` + `migrations/` (publish-app)
- Auth via `X-Edit-Code` (admin secret or personal login code)

## Scripts

- `npm run dev` — development server
- `npm run build` — production build + migrate when `DATABASE_URL` is set
- `npm start` — start production server
