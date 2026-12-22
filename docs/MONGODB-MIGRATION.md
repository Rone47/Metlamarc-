# Moving the portal from Supabase to MongoDB

## What changed

| Before | Now |
| --- | --- |
| Supabase Postgres held logins, clients, projects, invoices, quotes, tickets, leads, team, photos list, audit log | **MongoDB** holds all of it |
| Supabase Auth handled sign in and two-step verification | The site's own server handles sign in (bcrypt passwords, httpOnly session cookie, TOTP two-step) |
| Browser talked to Supabase directly, protected by row-level security | Browser talks only to this site's API (`/api/...`); the same access rules are enforced on the server (`src/server/tables.ts`) |
| Static site on Render | Next.js server on Render (pages are still prebuilt) |
| Supabase Storage for photos | Supabase is **file storage only**: website photos (public) and PDF/Word documents (private) |

New: a **super admin** level (only super admins can grant or remove administrator access) and **Documents** (admins share PDF/Word files with a client; clients download through one-minute links).

## Safety

* The migration script opens Supabase **read only**. Nothing in Supabase is changed or deleted, so Supabase remains a complete fallback until you decide otherwise.
* MongoDB records are only **added**; re-running never overwrites changes made since.
* Passwords move as bcrypt hashes (users keep their passwords). Verified Supabase authenticators move too.

## Steps (local first)

1. Add to `.env.local` (never commit it):
   * `SUPABASE_DB_URL`: Supabase > **Connect** > *Session pooler* URI, with your database password.
   * `SUPABASE_SERVICE_ROLE_KEY` (or the new *secret* key): Supabase > Project Settings > API Keys. Server only.
2. Preview: `npm run migrate:mongo -- --dry-run`
3. Copy: `npm run migrate:mongo`
4. Your login: `npm run admin:user -- set-password you@example.com` then `npm run admin:user -- make-superadmin you@example.com`
5. Check: `npm run verify:db`
6. `npm run dev`, sign in at `/portal/login/`, set up your authenticator app, and check clients, invoices and quotes.

## Deploying (ON HOLD: not using Render yet)

Hosting is undecided, so `render.yaml` is unchanged and still describes the live static site. A draft config for running this version on Render as a server is kept in `docs/deploy/render.server.yaml.draft` in case it is chosen later. Any host that runs Node.js works (`npm run build`, then `npm start`) with the env vars listed in `.env.example`.

If Render is chosen later:

1. MongoDB Atlas > Network Access: allow Render's outbound IPs (Render dashboard > service > Outbound) or, less strictly, `0.0.0.0/0` with a strong database password.
2. Render: create the new web service from `render.yaml` (`metlamarc-app`) and set the secret env vars listed there.
3. Verify the new service URL end to end (sign in, invoices, documents, contact form).
4. Move the custom domain to the new service. Keep the old static service suspended (not deleted) for a while as a rollback.

## Rollback

* Code: redeploy the previous commit on the old static service (`metlamarc-site`); it still uses Supabase, which the migration never modified.
* Data created in MongoDB after the switch (new invoices, tickets) would need copying back by hand, so decide on rollback early if something is wrong.

## Account tools

```
npm run admin:user -- show <email>
npm run admin:user -- set-password <email>
npm run admin:user -- make-superadmin <email>
npm run admin:user -- make-admin <email>
npm run admin:user -- create-superadmin <email>
npm run admin:user -- reset-2fa <email>      # lost phone
```
