# Phase 1, 1.5 and early 2 / 4 — Implementation report

Branch: `redesign` (local, **not pushed**). Production (`main` on Render) is untouched.

## Scope delivered

| Phase | Delivered | Not done (blocked) |
|---|---|---|
| 1 Design system & corporate site | Next.js + TS + Tailwind; design tokens; component library; 27 static pages: Home, About, Services + 5 detail pages, SOC Labs, Hosting, Projects, Industries, Partners & Investors, Insights + 3 articles, Contact, Privacy/Terms/Security, 404, sitemap, robots, OG image | Real photography (CSS/SVG visuals used instead) |
| 1.5 Security fixes | Atomic invoice/quote saves, audit log, lead rate-limiting, safer account linking (SQL), security headers + CSP, sign-up password ≥ 10, 0 npm vulnerabilities | MFA enrolment UI; the Supabase dashboard settings (you must change these) |
| 2 Hosting storefront | Catalogue for all 7 product lines; prices show only when verified; quote and domain-check enquiries | Checkout, orders, provisioning: **need Paymenter access** |
| 4 Admin | New **Leads** tab (website enquiries, with status workflow) | Remaining CRM, staff RBAC, reports |
| 3, 5, 6 | — | Client portal v2, Paymenter adapter, SOC integration: **need server and Paymenter inventory** |

## Files changed
- **Removed:** Vite entry and old one-page site (`index.html`, `vite.config.js`, `src/main.jsx`, `src/App.css`, `Home.jsx`, unused SVGs).
- **Moved, behaviour unchanged:** portal code to `src/portal/` and mounted at `/portal` (`BrowserRouter basename`). Route `/portal/login` is the same URL as before.
- **Portal edits:** `InvoicesTab.jsx`, `QuotesTab.jsx` (atomic save with fallback; a previously ignored error is now surfaced), `useAdminData.js` and `AdminDashboard.jsx` (Leads), new `LeadsTab.jsx` and `lib/atomicSave.js`, `PortalLogin.jsx` (password minimum, main-site link), `supabaseClient.js` (env names).
- **New:** `src/app/**`, `src/components/**`, `src/content/**`, `src/lib/supabase.ts`, `supabase/migration-v4.sql`, configs (`next.config.mjs`, `tsconfig.json`, `postcss.config.mjs`, `eslint.config.js`), `render.yaml`.

## Database changes (`supabase/migration-v4.sql`, additive only, **not applied**)
New tables `leads` and `audit_log`; functions `save_invoice`, `save_quote`, `convert_quote_to_invoice`; audit triggers on clients, invoices, quotes and profiles; a rate-limit trigger on leads; `handle_new_user` now links accounts only once the email is confirmed. No existing data is modified. The app works **before and after** the migration, because it falls back to the old behaviour.

## Tests run
- `npm run lint`: clean. `npm run typecheck`: clean. `npm run build`: 27/27 pages.
- `npm audit --omit=dev`: 0 vulnerabilities (fixed react-router and dompurify advisories).
- Visual checks with headless Edge at 1440 px and 375 px: home, hosting, SOC Labs, service detail. A mobile overflow found this way was fixed.
- Portal: `/portal/admin` with no session redirects to `/portal/login`; Supabase config is picked up from the existing `VITE_*` variables.
- **Not tested:** signing in, or invoice and quote saves against the real database (no credentials used). Test these in staging after applying v4.

## Security notes
- CSP allows `'unsafe-inline'` scripts, which a Next static export needs for its inline bootstrap. Moving to a server deployment later allows nonce-based CSP.
- Must be set in the Supabase dashboard: **Confirm email ON**; minimum password length 10; consider disabling public sign-up and inviting clients instead.
- SOC console visuals are static HTML demo data. No private consoles are linked.

## Deploy to staging (you do this)
1. Push the branch: `git push -u origin redesign`. Pushing a branch does **not** deploy production, which tracks `main`.
2. In Render: **New → Static Site** from this repo, branch `redesign`. Build command `npm ci && npm run build`, publish directory `out`. Add the same two `VITE_SUPABASE_*` env vars. Under Redirects/Rewrites add: rewrite `/portal/*` → `/portal/index.html`.
3. Back up Supabase, then run `migration-v4.sql` (ideally on a staging Supabase project first).
4. Test: contact form → Leads tab; create, edit and convert quotes and invoices; client login; PDF downloads.

## Rollback
- Staging: delete the staging service. Production is unaffected.
- After a future merge to `main`: in Render, roll back to the previous deploy, or `git revert` the merge. The Vite site comes back with `dist` as the publish path (it is in the old `render.yaml`).
- Database: rollback SQL is at the bottom of `migration-v4.sql`.

## Acceptance criteria for this phase
- [x] Responsive corporate site built from shared design tokens and components
- [x] Every service page covers problem, solution, deliverables, process, audience and CTA
- [x] No invented statistics, clients or certifications (unverified items are hidden behind flags)
- [x] Existing portal preserved, and old URLs redirected
- [ ] Owner review of the copy, legal pages and articles (marked `TODO(owner)` in `src/content` and `legal/`)
- [ ] Staging deploy and end-to-end test with migration v4
- [ ] Lighthouse run on staging (target LCP < 2.5 s, CLS < 0.1)

## Needed from you to continue (Phases 2–8)
1. **Server and Paymenter inventory:** SSH access or `docker ps`, compose files, Paymenter version, extensions and gateways, CPU/RAM/disk, backup schedule.
2. **Domain and DNS:** which domain you own and where DNS is hosted.
3. **Facts:** legal entity for "Metlamarc Group"; which clients may be named (Flank Funded, House of Scents, Vapor Connect); verified hosting prices and limits.
