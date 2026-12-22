> **Outdated:** the portal now stores its data in MongoDB and uses Supabase for file storage only. See [MONGODB-MIGRATION.md](MONGODB-MIGRATION.md). This guide is kept for reference and rollback.

# Recreating the Metlamarc Supabase project

> **Update 2026-12-22: the original project was RESTORED.** It has the original tables and data (schema plus v2/v3). For that project, follow only this short path, not the full guide below:
> 1. Back up: Table Editor → `clients`, `invoices`, `invoice_items`, `quotes`, `quote_items` → **Export → CSV**.
> 2. SQL Editor → paste all of [`supabase/upgrade-restored-project.sql`](../supabase/upgrade-restored-project.sql) → **Run**. It adds v4, v5 and the grants, and never touches existing records.
>    **Do not** run `setup-new-project.sql` here: it re-runs v2, which rewrites KES invoices to USD.
> 3. Do step 3 below (authentication settings: confirm email, password length 10, TOTP MFA on, redirect URLs).
> 4. Run `npm run verify:db`. Every check should pass.
> 5. Next time you sign in as admin, you'll be asked to scan a QR code (two-step verification).
>
> Note: free-tier projects pause after about a week without activity. To stop this happening again, upgrade the project, or make sure the site is used regularly.

The old project no longer exists: its address returns "non-existent domain". These steps create a new project with the full, current database (schema plus migrations v2–v5, including leads, audit log, case studies, support tickets and MFA support). It takes about 15 minutes.

> **Data:** a new project starts empty. If you have any export or backup of the old clients, invoices or quotes (CSV downloads, PDFs, emails), keep it so the records can be re-entered. Supabase support can sometimes recover a recently deleted project, so ask them first if the old data matters.

## 1. Create the project
1. Go to <https://supabase.com/dashboard> → **New project**.
2. Name: `metlamarc`. Choose a strong database password and **store it in a password manager**. Never put it in Git or in chat.
3. Region: the closest available to your clients (for Kenya, a European region such as Frankfurt or London usually works well).
4. Wait for the project to finish provisioning.

## 2. Build the database
1. **SQL Editor → New query.**
2. Open [`supabase/setup-new-project.sql`](../supabase/setup-new-project.sql), copy **all** of it, paste, and click **Run**.
3. It should finish with "Success. No rows returned". If it stops with an error, copy the error message and send it to me.

## 3. Authentication settings
Under **Authentication**:
- **Sign In / Providers → Email:** turn **Confirm email ON**. Set the **minimum password length to 10**.
- **Multi-Factor:** make sure **TOTP (authenticator app)** is **enabled**. Admin accounts require it.
- **URL Configuration:**
  - Site URL: `https://metlamarc-site.onrender.com` (change it to your real domain later).
  - Redirect URLs: add `http://localhost:3000/**` and `https://metlamarc-site.onrender.com/**`.

## 4. Connect the website
Under **Project Settings → API** (or **API Keys**), copy the **Project URL** and the **anon / publishable** key. Never copy the `service_role` / secret key into the website.

- **Locally:** in `.env.local`, replace the two values:
  ```
  VITE_SUPABASE_URL=https://<new-project-ref>.supabase.co
  VITE_SUPABASE_ANON_KEY=<anon or publishable key>
  ```
  Then run `npm run verify:db`. All checks should pass (the script never prints the key).
- **Live site (Render):** Render → `metlamarc-site` → **Environment**, update `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then **Manual Deploy → Deploy latest commit**. This brings the *current* live portal back to life on the new, empty database. The old site code works with the new schema because every change is additive.

## 5. Create your admin account
1. Go to `/portal/login` → **Create Client Account** with your own email, then confirm the email.
2. In the **SQL Editor**, run [`supabase/promote-first-admin.sql`](../supabase/promote-first-admin.sql). It already contains your email address; edit it if you used a different one.
3. Sign in. You'll be asked to **scan a QR code** with an authenticator app. That turns on two-step verification for your admin account.

## 6. Re-enter data and check
- Admin → **Clients**: add clients. Their logins link automatically when they sign up with the matching contact email, or link them manually in **Accounts**.
- Admin → **Case Studies**: the three client projects are already there as **private drafts**. Leave them private until each client approves.
- Run `npm run verify:db` again any time to confirm nothing private is exposed.

## Optional, later
Once every admin has MFA working, run **step 4** (commented out) in `supabase/migration-v5.sql`. The database will then refuse admin actions from sessions that haven't completed two-step verification.
