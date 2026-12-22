# Metlamarc Group — website and client portal

Corporate website, hosting catalogue and client/admin portal for Metlamarc Group.

- **Framework:** Next.js 16 (App Router, static export) + TypeScript + Tailwind CSS 4
- **Data/auth:** Supabase (Postgres + Row-Level Security)
- **Hosting:** Render static site (`render.yaml`) behind Cloudflare

## Develop

```bash
npm install
cp .env.example .env.local   # add Supabase URL + anon key
npm run dev                  # http://localhost:3000
npm run lint && npm run typecheck
npm run build                # static site in ./out
```

## Structure

```
src/app/(site)/      marketing pages (home, services, soc-labs, hosting, projects, …)
src/app/portal/      mounts the client/admin portal (browser-only) at /portal/*
src/components/      design system: ui/ primitives, blocks/, layout/, visuals/
src/content/         ALL public copy and facts: site, services, hosting, projects, industries, insights
src/portal/          existing React Router portal (login, client dashboard, admin, PDFs)
supabase/            schema + migrations (apply in order in the Supabase SQL editor)
docs/                discovery report and phase reports
```

## Content rules

- Hosting prices and resource limits are shown only for plans marked `verified: true` in `src/content/hosting.ts`.
- Client case studies are shown only when `published: true` in `src/content/projects.ts`.
- Don't invent figures, clients, certifications or uptime claims.
- SOC visuals are sanitized demos. Never embed or link to the real Wazuh, Grafana or Prometheus interfaces.
