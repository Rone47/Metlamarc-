# Round 2: case studies, support, MFA, audit log, CI

Branch: `redesign` (local, not pushed). Production untouched.

## Delivered

| Phase | Feature | Where |
|---|---|---|
| 1 / 4 | **Case studies you can publish from the admin.** Flank Funded, House of Scents and Vapor Connect are seeded as **private drafts**. Admin → Case Studies → Edit → tick "Client has approved" → **Publish**. They appear on `/projects/` right away, with no redeploy. **Unpublish** removes them right away. | `migration-v5.sql`, `admin/CaseStudiesTab.jsx`, `projects/PublishedCaseStudies.tsx` |
| 3 / 4 | **Support tickets.** Clients open tickets and reply (Client portal → Support). Admins see a queue sorted by priority, reply, add internal notes the client never sees, and set status and priority. Status follows the conversation automatically. | `migration-v5.sql`, `components/Tickets.jsx`, `ClientSupport.jsx`, `admin/SupportTab.jsx` |
| 3 | **Two-step verification (authenticator app).** **Required for admins**: on first sign-in they must scan a QR code, then enter a code on every sign-in. Optional for clients (Security tab). Password change is in the same tab. | `components/Mfa.jsx`, `ProtectedRoute.jsx` |
| 4 | **Audit log viewer**: who changed which invoice, quote, client, account, ticket or case study, and the before and after values. Read-only. | `admin/AuditLogTab.jsx` |
| 7 | **CI**: lint, type-check, build and dependency audit on every push or PR. | `.github/workflows/ci.yml` |

## How "private until approved" is enforced
1. **In the database, not the website code.** Row-level security returns unpublished case studies only to admins. Drafts never reach a visitor's browser, even through the API.
2. **A database rule** (`case_studies_publish_requires_approval`) blocks publishing unless "client approved" is recorded.
3. Withdrawing approval also unpublishes. Every publish and unpublish is written to the audit log.

Note: published client case studies load in the browser after the page opens, so search engines may index them more slowly than the static pages. Once a client is permanently live, the case study can be moved into the static content for full SEO.

## Database changes (`supabase/migration-v5.sql`, additive only, not applied)
New tables `case_studies`, `tickets` and `ticket_messages`, with RLS; helper `my_client_id()`; triggers for ticket status, case-study timestamps and auditing; 3 private seed rows (inserted only if they don't already exist). Step 4 (database-enforced admin MFA) is **commented out**. Enable it only after every admin has enrolled.

Apply in order: **v4, then v5**. Both passed the Postgres SQL parser (libpg-query); the logic inside function bodies is checked only when run against Postgres.

## Tests run
- `lint`, `typecheck`, `build` (27 pages): all pass.
- **Not tested against a live database:** ticket flows, publishing, MFA enrolment, audit entries. Run the staging checklist below.

## Staging checklist (after applying v4 and v5 on a backed-up or staging database)
- [ ] Supabase → Authentication → **Multi-Factor: TOTP enabled**. Sign in as admin: QR enrolment, then code on the next sign-in.
- [ ] Admin → Case Studies: edit Flank Funded, try Publish without approval (should be blocked), approve, publish, check `/projects/`, unpublish, check it's gone.
- [ ] While signed out, confirm the drafts are not returned by `…/rest/v1/case_studies`.
- [ ] Client account: open a ticket. Admin replies, and adds an internal note the client can't see. Client replies and the status goes back to "Open".
- [ ] A second client cannot see the first client's tickets.
- [ ] The Audit Log shows each change above.

## Rollback
Code: discard the branch or revert. Database: rollback SQL is at the bottom of `migration-v5.sql` (export the tables first). If MFA blocks an admin, remove their factor in Supabase → Authentication → Users → the user → MFA factors.

## Still blocked (need your server and Paymenter access)
Hosting checkout, the Paymenter adapter (orders, invoices, payment webhooks, provisioning), live service status in the portal, SOC alert feeds and report delivery, ticket and renewal email notifications (need a server-side sender: Supabase Edge Function or Paymenter), and the production migration and DNS cutover.

---

# Round 3: running the app, audit and fixes (2026-12-22)

## ⚠️ Critical: the Supabase project cannot be reached
The Supabase URL in `.env.local` **and in the live production bundle** (`metlamarc-site.onrender.com`) returns *non-existent domain* from public DNS (checked with Google DNS 8.8.8.8). Client and admin login on the **current live site** is therefore most likely broken.
Likely causes: the project was paused and then deleted (Supabase removes long-paused free projects), or the project URL in Render's environment is wrong.
**Action:** open the Supabase dashboard. If the project is paused, restore it. If it is gone, check whether a backup exists; otherwise create a new project, run `schema.sql` and v2–v5, and update the URL and anon key in Render and `.env.local`.

## Fixed this round
- **Accounts tab (admin):** link portal logins to client companies and manage roles in the UI (previously this needed SQL). Several logins can share one company (business accounts). You can't remove your own admin role. Promoting someone to admin requires confirmation and is audit-logged.
- **Prefetch 404s:** Next 16 static export writes prefetch files as nested folders but the router requests dotted names. `scripts/flatten-prefetch.mjs` runs automatically after `npm run build`.
- **Accessibility (WCAG AA contrast):** primary buttons and badges moved to a darker blue, small console and tag text lightened or darkened, and heading order fixed on Insights.
- **Duplicate Supabase client warning:** the public site now uses one cached client with its own storage key, separate from portal logins.
- **Clear login error** when the portal backend is unreachable, instead of "Failed to fetch".

## Lighthouse (production build, simulated mobile)
| Page | Perf | A11y | Best practices | SEO | LCP | CLS |
|---|---|---|---|---|---|---|
| Home | 97 | 100 | 100 | 100 | 2.1 s | 0 |
| SOC Labs | 98 | 100 | 100 | 100 | 2.0 s | 0 |
| Hosting | 98 | 100 | 100 | 100 | 2.0 s | 0 |
| Contact | 100 | 100 | 100 | 100 | 1.5 s | 0 |
| Projects | 99 | 100 | 96* | 100 | 1.5 s | 0 |

\*The only deduction is the unreachable Supabase project (see above). Targets met: LCP < 2.5 s, CLS < 0.1.
