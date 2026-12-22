# Metlamarc Group — Phase 0 Discovery Report

Date: 2026-12-22 · Scope: what can be checked from this repository and the public internet. No production changes were made.

## 0. What was and was not inspected

| Area | Status | Notes |
|---|---|---|
| GitHub repo `Rone47/Metlamarc-` (branch `main`, clean) | **Inspected** | All source, SQL, config |
| Live site `metlamarc-site.onrender.com` | **Inspected** | Headers + HTML shell |
| Supabase project (data, auth settings) | Not accessible | Only schema SQL in repo; `.env.local` deliberately not read |
| Paymenter, MariaDB, Redis | **Not found** | No reference anywhere in the repo |
| Docker / Compose, Nginx Proxy Manager | **Not found** | No Dockerfile or compose files in the repo |
| SOC stack (Wazuh, Grafana, Prometheus) | **Not found** | Not in the repo |
| Server CPU/RAM/disk, backups | Not accessible | Needs server access |
| DNS for `metlamarc.com` etc. | **Does not resolve** | `metlamarc.com` and `billing.metlamarc.com` return NXDOMAIN / time out |

**Main finding:** the master spec describes a server stack (Paymenter, MariaDB, Redis, Docker, NPM, Wazuh) that is **not part of this repository**. If that stack exists, it is on a separate server I have no access to. Phases 2, 5, 6 and 8 cannot be planned in detail until it is inventoried (see §9).

## 1. Existing architecture

```
Browser ──► Cloudflare ──► Render static site (metlamarc-site)
                              └─ Vite + React 19 SPA (empty #root, client-rendered)
                                    └─ supabase-js (anon key) ──► Supabase
                                          Postgres + Auth + Row Level Security
```

- **Frontend:** React 19, Vite 8, React Router 7, plain CSS (`App.css` is about 2,000 lines). JavaScript, not TypeScript.
- **Backend:** none of its own. All data access goes directly from the browser to Supabase, guarded by RLS.
- **Hosting:** Render static site (`render.yaml`), auto-deploys on every commit to `main`, served through Cloudflare (HSTS preload, `nosniff`).
- **Production equals `main` HEAD:** the deployed bundle `index-ktVS0MRy.js` is identical to a local build. Last deploy: 2026-11-05.

### Routes
| Route | Purpose | Guard |
|---|---|---|
| `/` | One long marketing page (`Home.jsx`, 1,121 lines) | public |
| `/portal/login` | Sign in and **open self sign-up** | public |
| `/client` | Client portal: projects, invoices, quotes, suspension state | role=client |
| `/admin` | Admin: Overview, Clients, Projects, Quotes, Invoices | role=admin |
| `/invoices/:id`, `/quotes/:id` | Printable / PDF documents (jsPDF + html2canvas) | none in the UI (protected by RLS) |

### Database (Supabase Postgres)
`clients`, `projects`, `invoices`, `invoice_items`, `quotes`, `quote_items`, `profiles` (role `admin|client`, `client_id`). RLS is on for all tables. `is_admin()` is a security-definer helper. The `handle_new_user` trigger auto-links a new sign-up to a client **by matching the email address**. Migrations v2 and v3 are applied by hand in the SQL editor; there is no migration tool.

## 2. Existing features
- Marketing page: services, sectors, delivery process, placeholder testimonials, legal modals.
- Contact form that only opens a `mailto:` link. **No leads are stored or tracked.**
- Client portal: project status, invoices, overdue/suspension banner, quotes.
- Admin: client CRUD, manual suspension override, projects, itemised invoices (one-time / monthly recurring), quotes with discounts, convert a quote into an invoice, mark paid / unpaid.
- Invoice and quote PDF generation.
- Billing rules: 7-day grace period, then automatic "suspended" status (computed in the browser).

## 3. Features to preserve
1. **All Supabase data:** clients, projects, invoices and items, quotes and items, profiles and auth users.
2. Admin invoicing and quoting workflow, including PDF output and numbering.
3. Suspension and grace-period logic, and the manual override.
4. Existing client logins (Supabase Auth). Clients must not have to re-register.
5. The current Render URL, which should stay live until cutover approval.

## 4. Technical debt
- A single 1,121-line `Home.jsx` and one 2,000-line CSS file; no design tokens or component library.
- Client-side-only rendering: search engines and link previews see an empty page (no SSR, no OG tags). This hurts investor and client discovery.
- **Out-of-date positioning:** the copy talks about "small software company" business tips and revenue strategy, which reads as internal notes rather than client-facing text. The meta description mentions penetration testing and forensics that the page never covers. SOC Labs and hosting are absent.
- Three names are in use: "Metlamarc Investments Limited", "Metlamarc Tech Solutions", and the target "Metlamarc Group".
- Main JS bundle is 558 kB (154 kB gzipped). PDF libraries are not lazy-loaded on every route.
- Invoice and quote saves are **not atomic**: items are deleted, then re-inserted from the browser. A failure partway through leaves an invoice with no line items. Converting a quote to an invoice ignores the error from its final `update`.
- Business logic (suspension, totals) runs only in the browser, so it cannot drive automation such as reminders or provisioning.
- SQL migrations are run by hand. There are no tests, no CI, and no staging environment (every push to `main` deploys to production).
- Contact details are a Gmail address and personal phone numbers.

## 5. Security weaknesses (ranked)
1. **Account linking by email, plus open sign-up.** Anyone who signs up with a client's `contact_email` is linked to that client and can see its invoices and projects. That is only safe if Supabase **"Confirm email" is enabled**. This must be checked in the Supabase dashboard (I can't see it). `promote-first-admin.sql` also bypasses confirmation for the admin account.
2. **No MFA** on admin accounts that can create, delete and mark invoices as paid.
3. **No audit log** for financial actions such as marking paid, deleting invoices or changing suspension.
4. Minimum password length is 6.
5. No Content-Security-Policy or `X-Frame-Options` / `frame-ancestors` (clickjacking risk on the portal).
6. `npm audit`: 3 vulnerabilities (1 moderate, 2 high) in production dependencies.
7. The admin email and personal phone numbers are committed to the repo (`company.js`, `promote-first-admin.sql`). This matters if the GitHub repo is public.

What is good: secrets are kept out of Git (`.env.local` is ignored and was never committed), RLS is enabled with admin-only writes, and roles cannot be self-assigned.

## 6. Production dependencies
Render (static hosting and auto-deploy), Cloudflare (CDN and TLS), Supabase (database and auth; the anon key is baked in at build time), GitHub (deploy trigger). The Paymenter server, its domain and the SOC stack are **unknown**.

## 7. Proposed migration architecture

```
                 Cloudflare (DNS + CDN + WAF)
   ┌──────────────┬───────────────┼───────────────┬───────────────┐
 metlamarc.com  clients.        admin.          billing.        status.
 Next.js (SSG)  Next.js app     Next.js app     Paymenter       public status
 marketing      (portal)        (separate       (EXISTING,      page only
                                 deploy, MFA)    untouched)
        └─────────────┬────────────┘                 ▲
                 API layer (Next.js route handlers or NestJS)
                 ├─ Supabase Postgres: app data (existing, preserved)
                 ├─ Paymenter adapter: server-side only, webhooks, idempotency
                 └─ Audit log, jobs (renewal reminders, reconciliation)
   Wazuh / Grafana / Prometheus: PRIVATE network only, never public.
   SOC Labs pages use sanitised screenshots and demo data.
```

**Recommendation:** use Next.js + TypeScript + Tailwind as a monorepo with `apps/web`, `apps/portal` and `packages/ui` (shared design tokens). Static generation of the marketing site fixes SEO and link previews, which matter most for investors. **Keep Supabase** as the application database rather than adding a new PostgreSQL instance; it already is Postgres and already holds the data. Paymenter stays the source of truth for hosting billing once it has been inventoried.

A cheaper option is to keep Vite and add pre-rendering. It is faster to ship, but it leaves the portal and admin without a server layer, and Paymenter webhooks and payment verification need one. I don't recommend it.

## 8. Implementation risks
| Risk | Mitigation |
|---|---|
| The spec's server stack can't be verified | Get an inventory before Phases 2, 5 and 6 |
| Pushing to `main` deploys to production immediately | Work on a `redesign` branch deployed to a separate Render staging service |
| Invented claims in the mockups (99.9% uptime, 100+/500+ clients, 50+ projects, 7+ years, client logos) | Publish only figures and clients you confirm in writing (the spec also forbids invented ones) |
| Breaking existing client logins | Keep the same Supabase project and auth; change only the UI |
| Data loss during schema changes | Additive migrations only; take a `pg_dump` and test a restore before each migration |
| Paymenter double-billing or double-provisioning | Server-side verification, idempotency keys, sandbox gateway first |
| Domain not resolving | Confirm which domain you own and where its DNS is hosted |

## 9. Staged plan (first stages in detail)

**Phase 0b — closing access gaps (needs you)**
- Server: SSH or a written inventory (`docker ps`, compose files, NPM hosts, Paymenter version and extensions, gateways, resource usage, backup schedule).
- Domains: which domain is owned, the registrar, and the DNS provider.
- Supabase: confirm "Confirm email" is ON; take a backup export.
- Facts: legal entity name; real client names, with permission to show logos; real figures, if any.

**Phase 1 — design system and corporate website (staging only)**
- Scope: Next.js app on a `redesign` branch and a Render staging service. Pages: Home, About, Services (problem → solution → deliverables → process → audience → CTA), SOC Labs, Managed Infrastructure, Software Engineering, Cloud & DevOps, Hosting (catalogue display only, no checkout), Projects, Industries, Partners & Investors, Insights, Contact (leads stored in a new Supabase `leads` table with rate limiting).
- Visual direction: navy, electric blue and white, following the mockups and the Sentinel-style reference. Dark hero and SOC sections, light content sections.
- Database: additive only (`leads`).
- Rollback: the production Render service and `main` are untouched; delete the staging service to roll back.
- Acceptance: Lighthouse ≥ 90, LCP < 2.5 s, CLS < 0.1, WCAG AA contrast, every claim verified.

**Phase 1.5 — quick security fixes to the current production (needs approval)**
- Atomic invoice and quote saves (a Postgres RPC function), an audit-log table and trigger, MFA for admins, a minimum password length of 10+, CSP headers in `render.yaml`, and `npm audit fix`.

**Phases 2–8:** as in the master spec, planned in detail once Phase 0b is done.
