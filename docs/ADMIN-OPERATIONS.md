# Admin operations guide

The admin portal (`/portal/admin/`) controls the company: clients, billing,
support, website content, hardware sourcing and service health. This guide
covers the parts that need setup outside the portal.

## Service Health

Admin > Operations > Service Health shows live status, uptime and server
metrics. Three kinds of check:

| Type | What it does | Example |
| --- | --- | --- |
| Website (HTTP) | The portal server requests the address and checks the status code, and optionally a piece of text on the page | `https://metlamarc.com/` |
| Port (TCP) | Opens a connection to `host:port` | `mail.metlamarc.com:587` |
| Server agent | A script on the server reports CPU, memory, disk, load and service states every minute | SOC Labs Wazuh server |

Uptime is the share of recorded checks that passed. Results are kept for 30
days; status changes for 90 days.

Safety rules built in:

- Checks never reach loopback, link-local (cloud metadata) or multicast addresses.
- Agent tokens are shown once and stored only as a SHA-256 hash. Issuing a new token revokes the old one.
- The public `/status` page shows only checks marked public, by their public name and status. No addresses, metrics or internal names.
- Private dashboards (Grafana, Wazuh, Prometheus, server admin panels) are never exposed.

### Checks around the clock

Checks run every minute while an admin has the page open. For 24/7 checks:

1. Set `MONITOR_CRON_SECRET` on the server to a long random value.
2. Have a scheduler call, every 1 to 5 minutes:

   ```
   POST https://<site>/api/monitor/run/
   Authorization: Bearer <MONITOR_CRON_SECRET>
   ```

   Any cron service, a crontab on one of your servers
   (`curl -fsS -X POST -H "Authorization: Bearer $SECRET" https://<site>/api/monitor/run/`)
   or the hosting platform's scheduler works.

### Installing the server agent (Linux)

1. In Service Health, add a check of type **Server agent** and copy the token shown.
2. Copy `scripts/agent/metlamarc-agent.sh` to `/usr/local/bin/` on the server and `chmod +x` it.
3. Create `/etc/metlamarc-agent.env` (mode 600):

   ```
   MM_URL=https://<site>/api/monitor/heartbeat/
   MM_TOKEN=mmhb_...
   MM_SERVICES="wazuh-manager nginx docker"
   MM_DOCKER=1            # optional, see Docker containers below
   ```

4. Add `/etc/cron.d/metlamarc-agent`:

   ```
   * * * * * root /usr/local/bin/metlamarc-agent.sh
   ```

The agent sends only numbers and service states. A server is marked degraded
at 90% CPU, memory or disk, or when a listed service is not active, and down
after two missed heartbeats.

## Docker containers

Admin > Operations > Containers lists the Docker containers on each server
that runs the agent, with their state, CPU and memory. From there an admin
can start, stop or restart a container, link it to a client and project, and
set automatic rules.

How it works: the portal never connects to a Docker socket. The agent reports
its containers with each heartbeat and receives any queued commands in the
reply. It only ever runs `docker start`, `docker stop` or `docker restart`,
never `rm`, `prune` or volume commands. Commands not picked up within 15
minutes expire.

To turn it on for a server, add to `/etc/metlamarc-agent.env`:

```
MM_DOCKER=1            # report containers
MM_DOCKER_CONTROL=1    # allow start / stop / restart from the portal
```

Then, in Containers, open a container's settings and switch on **Allow
control**. Containers without it are view only. Leave control off for
infrastructure such as Paymenter, MariaDB and Redis.

Automatic rules (need Allow control):

| Rule | What it does |
| --- | --- |
| Suspend when invoices are overdue | Stops the container while its client has an unpaid invoice more than N days past due, and starts it again once paid. A client's manual suspend or keep-active setting wins. |
| Restart if it stops | Starts the container again if it exits or turns unhealthy, at most once every 10 minutes. |

A manual start or stop clears an automatic suspension. Every command is in the
audit log and in the Recent commands list.

## Maintenance mode

System > Settings > Website > Maintenance mode replaces every public page with
a maintenance notice (message, expected return time, contact details). The
portal keeps working. Switching it on or off applies at once; a scheduled
start or end time takes effect within about 5 minutes.

## Invoices and receipts

Recording a payment marks the invoice paid on the server, sets the paid date
and amount, and assigns a receipt number (`RCT-YYYY-NNNNN`, in sequence, never
reused). The receipt is at `/portal/receipts/<invoice id>/` and opens from the
invoice, the Invoices list and the client portal. Marking an invoice unpaid
stamps its receipt CANCELLED.

The receipt is laid out like an ETR slip but it is **not a KRA tax invoice**,
and it says so. If a payment was also put through a KRA-registered ETR or
eTIMS device, enter that device's CU invoice number when recording the payment
and it prints on the receipt. The portal never generates CU numbers.

Company legal name, KRA PIN, tax name and rate, and the receipt footer are in
System > Settings > Invoices. Amounts are entered tax inclusive.

**Who signs.** Invoices are signed by Finance, not the CEO. Set the default
name and title in System > Settings > Invoices ("Invoices signed by"). Each
invoice can override them in its editor under "Signed by" before it is sent.
Leave the name empty to show only the department. A stamp over the signature
shows the status: UNPAID (with the due date), OVERDUE, PAID (with the paid
date) or VOID. Quotes still carry the CEO signature.

**Printing.** Invoices print and download on one A4 page with no browser
header or footer. Receipts print and download at 80 mm wide, the size of a
thermal ETR roll, and as long as the slip needs.

## Administrator access

A super admin decides what each administrator sees: Clients > Accounts, row
menu, "Set admin access". Each section is No access, View only or Full. Presets
(Finance, Sales, Support, Operations, Website editor) are starting points.

- The server enforces it. A section that is off returns nothing, and changes
  without Full access are refused, even if someone calls the API directly.
- Administrators with nothing saved keep full access (how accounts worked
  before). Super admins always have full access.
- Overview and the person's own Security page are always available.
- On a View only page the admin sees a notice. Buttons still show, but the
  server refuses the change with a message.
- Only super admins can manage administrators, change access and clear data.
  Every access change is in the audit log.

## Finance

Billing > Finance shows money in and out, daily, weekly, monthly or yearly.

- **Money in:** paid invoices are counted automatically, by paid date and
  amount paid. Other income (investment, loans, refunds, interest, sales not
  invoiced) is recorded with "Income".
- **Money out:** expenses are recorded with "Expense", by category.
- Each currency is shown separately and never converted.
- Also shown: money owed to us by how late it is, where money came from and
  went, how clients paid, and a searchable ledger with CSV export. Click a bar
  in the chart to see just that period.
- Entries are audited and can be cleared from Settings > Data ("Finance entries").

## Domains

**Search.** Searching on /domains opens a results page (/domains/search) that
checks every extension turned on in Pricing & Quotes > Domains, live with each registry
(RDAP). Results show Available, Taken or "To confirm" (registries without a
public lookup, such as .io, .co, .me and .us), with filters, sorting, name
suggestions, first year, renewal and transfer prices. Taken names offer
Transfer (for people who already own them).

**Premium names.** A name is shown as "Premium" only when you list it in
Pricing & Quotes > Domains > Premium names with the price you confirmed with the
registrar. Short names (3 characters or fewer by default) show "Premium price
possible", because the website cannot know registry premium prices on its own.
Always confirm those before invoicing.

**Cart and checkout.** Visitors add names to a cart (kept in their browser),
choose years (1, 2, 3, 5 or 10), add-ons and auto renewal, then give contact
and registrant details (legal owner, address, country), choose how they want
to pay, accept the order terms and place the order. **No payment is taken
online.** Every price is recalculated on the server; names are checked again
for availability when the order is placed. Turn ordering off in Settings >
Domains to fall back to requests only.

**Add-ons.** Edit them in Pricing & Quotes > Domains > Add-ons: name, description,
price, billed per year, per month or once, and charged per domain or per order.
An empty price shows "Quoted for you" (price it on the invoice); 0 shows
"Included". Yearly prices multiply by the years chosen; monthly ones are shown
separately and are not in the "due" total. Starting add-ons have no prices
except Managed DNS (included). Set real prices before relying on them.

**Domain orders.** Orders arrive in Sales > Domain Orders with a number such as
DOM-261222-ABCDE. The order drawer shows progress (New, Contacted, Awaiting
payment, Paid, Registered), what to check before invoicing, every domain with
its add-ons and prices, the customer, the registrant and address, the payment
choice, notes and a timeline. Actions: email, call, WhatsApp, copy details,
create or link a client, **Create invoice** (opens a draft invoice with every
line filled in), link an existing invoice (the drawer tells you when it is
paid), mark each domain registered (expiry date set from the years, editable).
Prices and customer details on an order cannot be changed after it is placed.
Registration itself is done by hand at the registrar. For transfers, collect
the authorisation (EPP) code by phone or a secure channel; the website never
asks for it.

**Requests.** "Ask us" sends a request into Sales > Leads as a Domain request.
The lead drawer shows the domain, registration or transfer, years, prices
shown, estimated total, the visitor's note and preferred contact method, with
Check availability and Create invoice buttons.

**Prices.** Set in Pricing & Quotes > Domains. For each extension either type "Your
price" (charged exactly, for example .co.ke and .ke), or enter the cost and
let the markup apply (rounded up to .99). Extensions with no price show "Price
on request". Starting cost prices are Cloudflare Registrar's at-cost list from
cfdomainpricing.com on 22 Dec 2026; confirm them with the registrar Metlamarc
actually buys from. Order emails go to the customer (and to
ORDERS_NOTIFY_EMAIL if set) only when SMTP is configured.

## Learning Hub

The public Learning Hub at /learn holds guides, integration docs, checklists,
templates and whitepapers. Nine built-in resources ship with the website
(M-Pesa STK Push, payment webhooks, DNS, SPF/DKIM/DMARC, server hardening,
Docker in production, Wazuh onboarding, website launch checklist, incident
response template). Review them before launch.

Manage everything in Website > Learning Hub: add, edit, publish or hide,
feature, duplicate and delete. Editing or hiding a built-in saves your own
copy, which replaces it; "Reset to original" removes the copy. Content is
written in simple Markdown (the editor has a formatting help panel and a
preview). Each resource can have an attached PDF, Word, PowerPoint, Excel or
ZIP file (uploads need Supabase storage set up) or a link; without one,
visitors download the content as a Markdown file. Visitors can also print or
save any page as PDF. Downloads are counted (a few per visitor per hour).

### Watermark and copyright

Every Learning Hub page carries the Metlamarc branding automatically:

- **On screen:** a faint repeated METLAMARC watermark behind the article, and
  a copyright box at the end with the usage terms and the original link.
- **Printed or saved as PDF:** the dark page header, menus and sidebar are
  replaced by a Metlamarc letterhead (logo, title, reference number such as
  MG-LH-LSHC, and the page link). Every sheet has a diagonal METLAMARC
  watermark, a header line, and a footer with "© year Metlamarc Investments
  Limited. All rights reserved.", the original link and "Page x of y". The
  header and footer lines on each sheet work in Chrome and Edge; other
  browsers still print the letterhead, watermark and copyright box.
- **Markdown downloads:** start and end with the copyright notice and the
  usage terms.

The usage terms say people may read, print and share a document inside their
own organisation, but may not republish, resell or remove the branding
without written permission. The legal name comes from src/content/site.ts and
still needs confirming.

Uploaded files (PDF, Word and so on) are served exactly as uploaded. Add the
logo, watermark and copyright line to the file itself before uploading it.

## Pricing & Quotes

Every price the company charges lives in Sales > Pricing & Quotes, in five views:

- **Quotes**: quote anything, including work you do not normally offer. Pick a
  type (custom, software, website, hosting, domains, hardware, security,
  consulting, support). The type suggests payment terms, delivery time and
  validity, but never overwrites text you typed. Each quote has a title, scope
  text, payment terms, a deposit percentage, delivery time and notes. Lines can
  be section headings, one-off or monthly or yearly charges, priced per unit
  (hour, day, device, server, user and more), or marked optional. Optional
  lines print as "Optional extras" and are not added to the total. "Add from
  price list" searches the price list, hosting plans, domain prices and
  hardware. The printed quote shows one-off and recurring totals, "Then ... per
  month", the deposit and an acceptance block. Converting to an invoice skips
  headings and optional lines.
- **Price list**: your standard rates for services, labour, security work and
  third-party items. Each rate has a unit, billing period, an internal cost
  (shows the margin, never public) and a "Show on the website" switch. Public
  rates appear on the matching service page, SOC Labs or the Hardware page.
- **Hosting plans** and **Domains**: moved here from Settings (details below).
- **Hardware**: set prices and "Show the price" for many catalogue items at once.

Admins with only the Quotes section can edit pricing, hosting and domains, but
not company or billing settings.

## SOC Labs services

The SOC Labs page lists four areas: Detect and respond, Prevent and harden,
Website security (malware clean-up, patching, WAF, hardening) and Govern and
recover, plus six ways to engage. The catalogue is in src/content/soc.ts.
Services we do not run yet are still listed because they are delivered on
request; publish prices for them only from the price list once costs are known.

## Social links

Company social handles (LinkedIn, Facebook, X, Instagram, YouTube, TikTok,
GitHub, WhatsApp, Threads) are set in System > Settings > Company & contact and
appear as icons in the footer. Only https links are shown. Each team member can
also have up to 10 extra links (website, X, Facebook and others) in Website >
Team; they show as icons on their Leadership card.

## Hosting plans

Pricing & Quotes > Hosting plans controls every card on the public Hosting page:
categories (name, icon, tagline, description, show or hide, order) and their
plans (name, description, features, resource limits, Recommended badge, show
or hide, order, duplicate, remove).

Each plan can have a price, currency, billing period (month, year or one-off),
an optional "From" label, a one-off setup fee and a short note. A price and its
resource limits appear on the website only after "Show this price" is ticked,
which confirms they match the real server. Without that, or with no price, the
card shows "Pricing on request" and a "Request a Quote" button.

With a published price you choose the buttons: "Order Now", "Request a Quote",
or both (the quote becomes a link under the order button). Online checkout is
not connected yet, so "Order Now" opens the contact form with "I would like to
order: plan" filled in. "Restore original plans" brings back the starting
catalogue. Changes reach the website within a few seconds of saving.

## Photos (Cloudinary)

Website photos (team, services, hardware, case studies, media) are uploaded to
Cloudinary through the server, which signs each upload; the secret never
reaches the browser. Photos are delivered in an optimised format. Removing a
photo in the admin deletes it from Cloudinary. Photos uploaded earlier to
Supabase keep working. PDF and Word documents and Learning Hub downloads stay
in Supabase. The server needs CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and
CLOUDINARY_API_SECRET; without them uploads fall back to Supabase.

## Leadership (Meet our team)

Until a profile is saved in Website > Team, the About page shows the built-in
team (Byrone Aketch, Chief Executive Officer, from src/content/team.ts). The
Team page lists these built-in people with an Edit button. Saving one copies
it into the database, and from then on the website uses only the database
list, so the other built-in people are copied at the same time.

## Projects on the website

A project appears on the public Projects page (under "Recent work") only when
"Show on the website" is ticked in its editor, from its row menu or with the
bulk action. Visitors see the title, service, public summary and, once the
project is live, its live link. The client's name is shown only if "Show the
client's name" is also ticked, which needs the client's permission. The
description stays internal. The page refreshes within five minutes.

## Two-step verification and account recovery

- **Authenticator app:** required for administrators, optional for clients.
- **Recovery codes:** ten one-time codes, made after setting up the app or from
  Security settings. Each works once. Making new codes cancels the old ones.
- **Email codes:** optional backup. They only work once `SMTP_HOST` and
  `SMTP_FROM` (plus `SMTP_USER`, `SMTP_PASS` and `SMTP_PORT` if needed)
  are set on the server. Until then the option shows as unavailable.
- **Text message codes:** not built. They need an SMS provider account (for
  example Africa's Talking) and its API key.
- **Admin recovery:** in Clients > Accounts, the row menu has "Reset two-step
  verification" and "Change login email". Confirm the person's identity first
  (a call to a known number, or a message from the company's registered
  email). A reset signs the user out everywhere, and they sign in with only
  their password and set two-step up again. Only a super admin can do this for
  another administrator, and nobody can do it for their own account. Every
  reset and email change is written to the audit log.

## Clearing data

System > Settings > Data clears chosen groups of records (audit log,
monitoring history, leads, case studies, settings, quotes, invoices, clients
and more). It needs a super admin, the super admin's password and typing
DELETE.

Before anything is deleted it is copied to a backup that is kept for 30 days.
The same page lists backups to download as JSON or restore (password
needed). Login accounts, sessions and receipt counters are never cleared here,
and files in storage are kept.

## Website content

| What | Where in admin | Notes |
| --- | --- | --- |
| Services, service pages, menu | Operations > Services | Edit text, hide, reorder, mark limited or paused, add new services. Changes appear within seconds. |
| Contact details, social links | System > Settings > Company & contact | Footer icons, contact page and search engine data. |
| Announcement bar | System > Settings > Website | Shown at the top of every page. |
| Public status page | System > Settings > Website | Toggle `/status` and its footer link. |
| Hardware catalog | Sales > Hardware & Sourcing > Catalog | Prices are hidden unless "Show the price" is ticked. |
| Case studies, team, photos | Website group | Case studies stay private until client approval is recorded. |

## Payments

System > Settings > Payment methods sets the instructions printed on unpaid
invoices: bank transfer, M-Pesa Paybill or Till, a PayPal link and a card
checkout link. Gateway secret keys are never entered in the portal.
Online card payment through Paymenter is not connected yet; it needs
server-side payment verification, webhook authentication and idempotency
before it goes live.
