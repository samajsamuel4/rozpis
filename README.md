# FitzTeam (Rozpis)

Team duty roster for Restaurant Fitz (de-AT UI): shifts, Frei, reservations, shopping.

## Access model

Public URL with **personal login codes** per colleague, plus one **admin** secret `EDIT_CODE` (Cursor App Secret).

- **Gate:** pick your name (or **Admin**), then enter that person’s code / the admin secret.
- **Staff:** each person gets their own login code (set by admin under Team). They can open the app, edit their own shifts/Frei, and handle reservations/shopping.
- **Admin:** `EDIT_CODE` unlocks full control (team roster, login codes, approve Frei, edit anyone’s shifts). Treat it as a long random secret (16+ characters) and rotate it if it leaks.
- Failed unlocks are rate-limited **per client**, not for the whole team.
- Personal codes are stored hashed; the admin code stays only in app secrets.

## Local

```bash
env -u DATABASE_URL EDIT_CODE=dev-local-demo-code npm run dev
```

Sample staff codes (local PGlite only): `samuel-demo1`, `maria-demo1`, `peter-demo1`, `jana-demo1`.

Without `DATABASE_URL` the app uses in-memory PGlite + sample data (banner in UI).

## Stack

- Next.js App Router
- Postgres via `cursor-app.json` + `migrations/` (publish-app)
- Auth via `X-Edit-Code` (admin secret or personal login code)

## Scripts

- `npm run dev` — development server
- `npm run build` — production build + migrate when `DATABASE_URL` is set
- `npm start` — start production server
