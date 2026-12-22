// Learning Hub: built-in guides, integration notes, checklists and templates.
// Admins can edit, replace or hide any of these from Admin > Website > Learning Hub
// (a saved copy with the same slug takes over), and add their own.
// TODO(owner): review each resource before launch. Facts about other providers
// come from their public documentation; check it again before relying on details.

export type LearnCategory = 'guide' | 'integration' | 'checklist' | 'template' | 'whitepaper'
export type LearnLevel = 'beginner' | 'intermediate' | 'advanced'

export type LearnResource = {
  slug: string
  title: string
  category: LearnCategory
  level: LearnLevel
  summary: string
  body: string
  tags: string[]
  read_minutes: number
  author: string
  published: boolean
  featured: boolean
  file_url: string | null
  file_name: string | null
  external_url: string | null
  updated_at: string
  builtin: boolean
  downloads: number
}

export const LEARN_CATEGORIES: { value: LearnCategory; label: string; plural: string; description: string }[] = [
  { value: 'guide', label: 'Guide', plural: 'Guides', description: 'Step by step explanations of how things work.' },
  { value: 'integration', label: 'Integration', plural: 'Integration docs', description: 'How to connect systems, with the request and response shapes.' },
  { value: 'checklist', label: 'Checklist', plural: 'Checklists', description: 'Lists to work through before a launch or an audit.' },
  { value: 'template', label: 'Template', plural: 'Templates', description: 'Documents to download, fill in and adapt.' },
  { value: 'whitepaper', label: 'Whitepaper', plural: 'Whitepapers', description: 'Longer reading on approach and architecture.' },
]
export const LEARN_LEVELS: { value: LearnLevel; label: string }[] = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
]

const r = (x: Omit<LearnResource, 'published' | 'featured' | 'file_url' | 'file_name' | 'external_url' | 'builtin' | 'downloads' | 'author' | 'updated_at'> & Partial<LearnResource>): LearnResource => ({
  published: true,
  featured: false,
  file_url: null,
  file_name: null,
  external_url: null,
  builtin: true,
  downloads: 0,
  author: 'Metlamarc Engineering',
  updated_at: '2026-12-22',
  ...x,
})

export const builtinResources: LearnResource[] = [
  r({
    slug: 'mpesa-daraja-stk-push-integration',
    title: 'M-Pesa Daraja STK Push: a production integration guide',
    category: 'integration',
    level: 'intermediate',
    featured: true,
    read_minutes: 9,
    tags: ['M-Pesa', 'Payments', 'API', 'Kenya'],
    summary: 'How Lipa na M-Pesa Online (STK Push) works end to end: getting a token, building the password, sending the prompt, handling the callback, and confirming payment safely.',
    body: `## What STK Push does

STK Push (Lipa na M-Pesa Online) sends a payment prompt to the customer's phone. The customer enters their M-Pesa PIN, and Safaricom tells your server the result through a callback. It is the most common way Kenyan websites and apps take M-Pesa payments.

You need a Daraja account, an app with the Lipa na M-Pesa product, a Paybill or Till, and the passkey Safaricom issues for it. Build against the sandbox first.

| Environment | Base URL |
| --- | --- |
| Sandbox | https://sandbox.safaricom.co.ke |
| Production | https://api.safaricom.co.ke |

## Step 1: get an access token

Every call needs an OAuth token. Send your consumer key and secret as HTTP Basic credentials.

\`\`\`http
GET /oauth/v1/generate?grant_type=client_credentials
Authorization: Basic base64(CONSUMER_KEY:CONSUMER_SECRET)
\`\`\`

The response contains \`access_token\` and \`expires_in\` (about an hour). Cache the token on the server and refresh it shortly before it expires. Never put the key or secret in browser or mobile code.

## Step 2: build the password and timestamp

- **Timestamp:** the current time as \`YYYYMMDDHHmmss\`, for example 20261222143005.
- **Password:** Base64 of shortcode + passkey + timestamp, joined with no separators.

\`\`\`js
const timestamp = formatAsYYYYMMDDHHmmss(new Date())
const password = Buffer.from(shortcode + passkey + timestamp).toString('base64')
\`\`\`

## Step 3: send the STK Push request

\`\`\`http
POST /mpesa/stkpush/v1/processrequest
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "BusinessShortCode": "174379",
  "Password": "<password>",
  "Timestamp": "20261222143005",
  "TransactionType": "CustomerPayBillOnline",
  "Amount": 1500,
  "PartyA": "2547XXXXXXXX",
  "PartyB": "174379",
  "PhoneNumber": "2547XXXXXXXX",
  "CallBackURL": "https://api.example.co.ke/payments/mpesa/callback",
  "AccountReference": "INV-1042",
  "TransactionDesc": "Invoice 1042"
}
\`\`\`

- Use \`CustomerPayBillOnline\` for a Paybill. For a Till, use \`CustomerBuyGoodsOnline\`, with the till number as \`PartyB\` and the store number as \`BusinessShortCode\`.
- Phone numbers use the 2547XXXXXXXX format. Normalise 07... and +254... before sending.
- Amount is a whole number of shillings.
- Keep \`AccountReference\` and \`TransactionDesc\` short; Safaricom limits their length.

A successful request returns \`ResponseCode: "0"\` with a \`MerchantRequestID\` and \`CheckoutRequestID\`. This only means the prompt was sent. **It does not mean the customer paid.** Save the \`CheckoutRequestID\` against your order now.

## Step 4: handle the callback

Safaricom posts the result to your \`CallBackURL\`:

\`\`\`json
{
  "Body": {
    "stkCallback": {
      "MerchantRequestID": "29115-34620561-1",
      "CheckoutRequestID": "ws_CO_191220191020363925",
      "ResultCode": 0,
      "ResultDesc": "The service request is processed successfully.",
      "CallbackMetadata": {
        "Item": [
          { "Name": "Amount", "Value": 1500 },
          { "Name": "MpesaReceiptNumber", "Value": "NLJ7RT61SV" },
          { "Name": "TransactionDate", "Value": 20261222143102 },
          { "Name": "PhoneNumber", "Value": 254700000000 }
        ]
      }
    }
  }
}
\`\`\`

\`ResultCode\` 0 means paid. Any other code is a failure; 1032, for example, means the customer cancelled. Store \`ResultDesc\` so support can explain what happened.

> **Security:** the callback is not signed. Anyone who learns the URL can post to it. Treat the callback as a hint, then confirm the payment with the query API (step 5) before you mark anything paid.

## Step 5: confirm with the query API

\`\`\`http
POST /mpesa/stkpushquery/v1/query
Authorization: Bearer ACCESS_TOKEN

{ "BusinessShortCode": "174379", "Password": "<password>", "Timestamp": "<timestamp>", "CheckoutRequestID": "ws_CO_..." }
\`\`\`

Run the query when the callback arrives, and also on a timer for payments that never get a callback (phones go offline, callbacks get lost).

## Production checklist

- Match the callback to a payment you created, using \`CheckoutRequestID\`. Ignore unknown IDs.
- Check that the amount paid equals the amount due.
- Make the handler **idempotent**: store \`MpesaReceiptNumber\` with a unique index so a repeated callback cannot pay an invoice twice.
- Answer the callback quickly with HTTP 200, and do slow work afterwards.
- Log every request and callback without secrets, and keep the logs.
- Use a hard-to-guess callback path over HTTPS, and restrict it to Safaricom's published IP ranges at your firewall if you can.
- Reconcile daily against your M-Pesa statement.

## Common mistakes

- Marking an order paid when the STK request is accepted, before the callback.
- Building the timestamp in a different time zone from the one used in the password.
- Exposing consumer secrets in a mobile app.
- Not handling customers who close the prompt: show a "check payment" button that runs the query.`,
  }),

  r({
    slug: 'payment-webhooks-signatures-idempotency',
    title: 'Payment webhooks done right: signatures, retries and idempotency',
    category: 'integration',
    level: 'advanced',
    read_minutes: 8,
    tags: ['Payments', 'Webhooks', 'Security', 'API'],
    summary: 'The patterns payment providers document for webhooks, and how to build a receiver that never loses a payment and never counts one twice.',
    body: `## Why webhooks are hard

A webhook is an HTTP request a provider sends you when something happens, such as a payment succeeding. It may arrive late, twice, out of order, or never. It may also be forged by someone who found your URL. A good receiver handles all of these.

## How established providers sign webhooks

Most large providers sign each webhook with a shared secret so you can prove it came from them. Their public documentation describes schemes like these:

| Provider | Header | Scheme |
| --- | --- | --- |
| Stripe | Stripe-Signature | HMAC SHA-256 of the timestamp and raw body, with a timestamp to stop replays |
| GitHub | X-Hub-Signature-256 | HMAC SHA-256 of the raw body, hex encoded |
| Shopify | X-Shopify-Hmac-Sha256 | HMAC SHA-256 of the raw body, Base64 encoded |

Some providers, M-Pesa Daraja callbacks among them, do not sign. For those, confirm the result by calling the provider's query API before acting on it.

## Verifying a signature

\`\`\`js
import crypto from 'node:crypto'

function verify(rawBody, header, secret) {
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
  const a = Buffer.from(expected)
  const b = Buffer.from(header || '')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
\`\`\`

- Sign the **raw** request body exactly as received. Parsing and re-serialising JSON changes the bytes and breaks the check.
- Compare with a constant-time function such as \`timingSafeEqual\`.
- If the scheme includes a timestamp, reject requests older than a few minutes.
- Keep the secret in the server environment, never in Git.

## Idempotency: count each payment once

Providers retry until you answer with a success status, so the same event will arrive more than once. Protect against double processing:

1. Store each event's unique ID (event ID or provider transaction reference) in a table with a **unique index**.
2. Insert the ID first. If the insert fails because it already exists, answer 200 and stop.
3. Apply the change (mark the invoice paid) in the same database transaction where possible.

## Answer fast, work later

Return 2xx within a few seconds. Put slow work such as emails, PDFs and provisioning on a queue. A slow receiver causes timeouts, and timeouts cause retries.

## Do not trust the payload alone

- Look the payment up by its reference and check the amount and currency against what is owed.
- For high-value events, fetch the object from the provider's API instead of trusting the webhook body.
- Ignore events for objects you did not create.

## Reconcile

Webhooks are a fast path, not the record. Run a daily job that lists recent payments from the provider and compares them with your database. It catches missed webhooks and manual refunds.

## Receiver checklist

- HTTPS only, with a path that is not guessable.
- Signature verified on the raw body, constant-time compare, replay window.
- Event ID stored with a unique index.
- Amount, currency and reference checked against the order.
- 2xx returned quickly; heavy work queued.
- Every event logged with its outcome.
- Daily reconciliation job with alerts on mismatches.`,
  }),

  r({
    slug: 'point-a-domain-to-your-hosting',
    title: 'Pointing a domain to your website and email (DNS explained)',
    category: 'guide',
    level: 'beginner',
    featured: true,
    read_minutes: 7,
    tags: ['Domains', 'DNS', 'Hosting', 'Email'],
    summary: 'What nameservers, A, CNAME, MX and TXT records do, how to connect a domain to hosting and email, and how to check your changes.',
    body: `## Two ways to connect a domain

1. **Change the nameservers** at your registrar to your host's nameservers. The host then manages every record for you.
2. **Keep your nameservers** and add individual records (A, CNAME, MX) that point to the host.

Changing nameservers is simpler. Adding records gives you more control, for example when your website and email are with different providers.

## The records you will meet

| Record | What it does | Example |
| --- | --- | --- |
| A | Points a name to an IPv4 address | example.co.ke to 203.0.113.10 |
| AAAA | Points a name to an IPv6 address | example.co.ke to 2001:db8::10 |
| CNAME | Makes one name an alias of another | www to example.co.ke |
| MX | Says which servers receive email | priority 10, mail.example.co.ke |
| TXT | Holds text, used for verification, SPF, DKIM and DMARC | v=spf1 ... |
| CAA | Lists which certificate authorities may issue SSL for you | 0 issue "letsencrypt.org" |

> **Note:** the bare domain (example.co.ke) cannot normally be a CNAME. Use an A record there, and a CNAME for www. Some DNS providers offer "CNAME flattening" to work around this.

## Connecting a website

1. Get the server IP address from your host.
2. Add an **A** record for the bare domain (often written @) with that IP.
3. Add a **CNAME** for www pointing to the bare domain.
4. On the server, add both names to the site and issue an SSL certificate.
5. Redirect one version to the other so visitors and search engines see a single address.

## Connecting email

Your email provider gives you MX records, plus TXT records for verification, SPF and DKIM. Add them exactly as given. Remove old MX records from a previous provider, or mail may go to the wrong place. Then follow our SPF, DKIM and DMARC guide.

## TTL and propagation

Every record has a TTL (time to live) in seconds: how long other servers may cache it. Before a planned move, lower the TTL to 300 a day ahead, make the change, then raise it again. Changing nameservers can take longer because the parent registry's records are cached too.

## Checking your work

\`\`\`bash
dig +short example.co.ke A
dig +short www.example.co.ke CNAME
dig +short example.co.ke MX
dig +short example.co.ke TXT
dig +short example.co.ke NS
\`\`\`

On Windows, \`nslookup -type=MX example.co.ke\` does the same job. Check from more than one network, or use a public DNS checker, to see what the rest of the world sees.

## Common problems

- Two A records for the same name pointing at old and new servers, so visitors randomly see either.
- Website works but email stops: MX records were lost when nameservers changed.
- SSL fails right after the move: the certificate was requested before DNS pointed at the new server.`,
  }),

  r({
    slug: 'email-authentication-spf-dkim-dmarc',
    title: 'SPF, DKIM and DMARC: stop your email landing in spam',
    category: 'guide',
    level: 'intermediate',
    read_minutes: 8,
    tags: ['Email', 'DNS', 'Security', 'Deliverability'],
    summary: 'How the three email authentication standards work together, the exact records to publish, and a safe rollout from monitoring to enforcement.',
    body: `## Why it matters

Mailbox providers check whether mail claiming to come from your domain really does. Without authentication, your invoices and password resets go to spam, and criminals can send mail that looks like it is from you. Since February 2024, Google and Yahoo require SPF, DKIM and DMARC from bulk senders, and authenticated mail is treated better by everyone.

## SPF: who may send for you

SPF is one TXT record on your domain listing the servers allowed to send its mail.

\`\`\`text
example.co.ke.  TXT  "v=spf1 include:_spf.google.com ~all"
\`\`\`

- Google Workspace uses \`include:_spf.google.com\`. Microsoft 365 uses \`include:spf.protection.outlook.com\`. Add an include for every service that sends as you: your website, billing system, newsletter tool.
- Publish **one** SPF record only. Two records make SPF fail.
- SPF allows at most **10 DNS lookups**. Every include counts. Too many includes also make SPF fail.
- \`~all\` (soft fail) is a safe start; \`-all\` is strict.

## DKIM: a signature on every message

The sending server signs each message with a private key. You publish the public key in DNS under a selector, and receivers check the signature.

\`\`\`text
google._domainkey.example.co.ke.  TXT  "v=DKIM1; k=rsa; p=MIIBIjANBgkqh..."
\`\`\`

Your provider generates the key and tells you the selector and record. Microsoft 365, for example, uses two CNAME records (selector1 and selector2) that point to keys it manages. Use 2048-bit keys where offered.

## DMARC: the policy and the reports

DMARC tells receivers what to do when a message fails, and where to send reports. It passes when SPF or DKIM passes **and** the domain it checked matches the visible From address (alignment).

\`\`\`text
_dmarc.example.co.ke.  TXT  "v=DMARC1; p=none; rua=mailto:dmarc-reports@example.co.ke"
\`\`\`

## A safe rollout

1. Publish SPF and turn on DKIM for every service that sends as you.
2. Publish DMARC with \`p=none\` and a report address. Nothing is blocked yet.
3. Read the reports for two to four weeks. Find every legitimate sender that fails and fix it.
4. Move to \`p=quarantine\`, optionally with \`pct=25\` to start with a share of mail.
5. When reports are clean, move to \`p=reject\`.

## Checking

\`\`\`bash
dig +short TXT example.co.ke
dig +short TXT google._domainkey.example.co.ke
dig +short TXT _dmarc.example.co.ke
\`\`\`

Send a message to a Gmail address and choose "Show original": it shows SPF, DKIM and DMARC results.

## Common mistakes

- A second SPF record added by a new tool instead of merging into the first.
- Website contact forms sending "From" the visitor's address, which fails DMARC. Send from your own domain and put the visitor in Reply-To.
- Jumping straight to \`p=reject\` and blocking your own billing emails.`,
  }),

  r({
    slug: 'linux-server-hardening-checklist',
    title: 'Linux server hardening checklist',
    category: 'checklist',
    level: 'intermediate',
    featured: true,
    read_minutes: 6,
    tags: ['Security', 'Linux', 'SSH', 'Servers'],
    summary: 'A practical checklist for a new Ubuntu or Debian server: accounts, SSH, firewall, updates, logging and backups, with the commands to run.',
    body: `Work through this on every new server before it goes live. Keep one SSH session open while you change SSH settings, so a mistake cannot lock you out.

## Accounts

- [ ] Create a named admin user and give it sudo: \`adduser deploy && usermod -aG sudo deploy\`
- [ ] Log in with SSH keys. Generate one on your computer with \`ssh-keygen -t ed25519\` and copy it with \`ssh-copy-id deploy@server\`
- [ ] Remove or lock accounts nobody uses.

## SSH

Edit \`/etc/ssh/sshd_config\` (or a file in \`/etc/ssh/sshd_config.d/\`):

\`\`\`text
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
MaxAuthTries 3
AllowUsers deploy
\`\`\`

- [ ] Test the file with \`sudo sshd -t\`, then reload with \`sudo systemctl reload ssh\`
- [ ] Open a **new** session to confirm you can still log in before closing the old one.

## Firewall

\`\`\`bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp
sudo ufw enable
\`\`\`

- [ ] Only open the ports the server needs. Databases, Redis and admin dashboards should not be reachable from the internet.
- [ ] Check what is listening with \`sudo ss -tulpn\`

## Updates

- [ ] \`sudo apt update && sudo apt upgrade\`
- [ ] Turn on automatic security updates: \`sudo apt install unattended-upgrades\` then \`sudo dpkg-reconfigure unattended-upgrades\`
- [ ] Plan reboots for kernel updates.

## Brute force protection

- [ ] Install fail2ban (\`sudo apt install fail2ban\`) and enable the sshd jail in \`/etc/fail2ban/jail.local\`.

## Logging and monitoring

- [ ] Keep system time correct (\`timedatectl\`): logs are useless with the wrong time.
- [ ] Ship logs to a central place. A SIEM such as Wazuh can watch for failed logins, new users and file changes.
- [ ] Add uptime and disk space alerts.

## Backups

- [ ] Back up data and configuration on a schedule, to a different machine or provider.
- [ ] Encrypt backups.
- [ ] **Test a restore.** A backup you have never restored is a hope, not a backup.

## Before go-live

- [ ] Secrets live in environment files outside Git, readable only by the service user.
- [ ] Services run as their own non-root users.
- [ ] Rollback steps for the deployment are written down.`,
  }),

  r({
    slug: 'docker-in-production-basics',
    title: 'Running Docker Compose in production without losing data',
    category: 'guide',
    level: 'intermediate',
    read_minutes: 7,
    tags: ['Docker', 'DevOps', 'Deployment', 'Backups'],
    summary: 'Restart policies, health checks, volumes, secrets, logging and the commands that are safe (and the one that is not) on a live server.',
    body: `## The one command to be careful with

\`docker compose down -v\` stops the stack **and deletes its named volumes**: your database, uploads and everything else stored in them. Never run it on production. To stop or restart, use \`docker compose stop\`, \`docker compose restart\` or \`docker compose up -d\`.

## A sound compose file

\`\`\`yaml
services:
  app:
    image: registry.example.com/shop:1.4.2
    restart: unless-stopped
    env_file: /srv/shop/.env
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "127.0.0.1:3000:3000"
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:3000/health"]
      interval: 30s
      timeout: 5s
      retries: 3
    logging:
      driver: json-file
      options: { max-size: "10m", max-file: "5" }

  db:
    image: mariadb:11
    restart: unless-stopped
    env_file: /srv/shop/db.env
    volumes:
      - db-data:/var/lib/mysql
    healthcheck:
      test: ["CMD", "healthcheck.sh", "--connect"]
      interval: 30s

volumes:
  db-data:
\`\`\`

What each choice does:

- **Pinned image tags** (1.4.2, not latest) so a restart never pulls a surprise version.
- **restart: unless-stopped** brings services back after a crash or reboot.
- **Health checks** let Compose wait for the database, and let monitoring see a stuck app.
- **127.0.0.1 port binding** keeps the app off the public internet; a reverse proxy (Nginx, Caddy, Traefik) handles HTTPS in front.
- **No ports on the database** at all: only other containers reach it.
- **Log rotation** stops logs filling the disk.
- **env_file outside the repository** keeps secrets out of Git.

## Deploying an update

\`\`\`bash
docker compose pull app
docker compose up -d app
docker compose ps
docker compose logs --tail=100 app
\`\`\`

Keep the previous tag written down so rolling back is one edit and one \`up -d\`.

## Backups

Back up from inside the database, not by copying volume files while it runs:

\`\`\`bash
docker compose exec -T db sh -c 'mariadb-dump --all-databases -uroot -p"$MARIADB_ROOT_PASSWORD"' | gzip > backup-$(date +%F).sql.gz
\`\`\`

Copy backups off the server, encrypt them, keep several days, and test a restore on a staging machine.

## Staging first

Run the same compose file on a staging server with its own volumes and secrets. Test every change there before production.

## Housekeeping

- \`docker system df\` shows disk use. Remove old images with \`docker image prune\`. Do not prune volumes on production.
- Run containers as non-root users where the image allows it.
- Scan images for known vulnerabilities as part of your build.`,
  }),

  r({
    slug: 'wazuh-agent-onboarding',
    title: 'Onboarding servers to Wazuh: agent installation and first checks',
    category: 'integration',
    level: 'intermediate',
    read_minutes: 6,
    tags: ['Wazuh', 'SIEM', 'Security', 'SOC'],
    summary: 'How a Wazuh agent connects to the manager, how to install and enrol it on Linux and Windows, and what to verify once data starts flowing.',
    body: `## How it fits together

The Wazuh agent runs on each server or workstation. It collects logs, checks file integrity, inventories software and runs configuration checks, then sends events to the Wazuh manager. The manager applies rules and raises alerts, which analysts see in the dashboard.

The agent needs to reach the manager on two ports:

| Port | Purpose |
| --- | --- |
| 1514/TCP | Agent event traffic |
| 1515/TCP | Enrolment (registration) |

Open them from your servers to the manager only. The dashboard and API should not be on the public internet.

## Before you start

- Note the manager's address that agents will use.
- Use an agent version that is the **same as or older than** the manager. Newer agents are not supported by older managers.
- Decide on agent groups (for example web-servers, databases, windows) so each group gets the right configuration.

## Linux (Debian or Ubuntu)

Add the Wazuh package repository as described in the official Wazuh documentation, then install with the manager address set:

\`\`\`bash
sudo WAZUH_MANAGER="10.0.0.2" WAZUH_AGENT_GROUP="web-servers" apt-get install wazuh-agent
sudo systemctl daemon-reload
sudo systemctl enable wazuh-agent
sudo systemctl start wazuh-agent
\`\`\`

Then hold the package so routine upgrades do not move the agent past the manager's version: \`sudo apt-mark hold wazuh-agent\`.

## Windows

Install the MSI from an elevated prompt, passing the manager address:

\`\`\`powershell
.\\wazuh-agent.msi /q WAZUH_MANAGER="10.0.0.2" WAZUH_AGENT_GROUP="windows"
NET START WazuhSvc
\`\`\`

## Verify

- On the manager: \`/var/ossec/bin/agent_control -l\` lists agents and whether they are active.
- In the dashboard, open the agent and check that events, file integrity and vulnerability data appear.
- On the agent, the log is at \`/var/ossec/logs/ossec.log\` (Linux). Connection errors there usually mean a firewall or the wrong manager address.

## First week tuning

- Review the noisiest rules and tune them for this server's normal behaviour.
- Add file integrity monitoring for the application's config and web root.
- Make sure authentication failures, new users, sudo use and service changes raise alerts.
- Agree who responds to which alert level, and how fast.

## Keep it private

Never expose the Wazuh dashboard, API or indexer publicly. Reach them through a VPN or an allow-listed network. Share sanitised screenshots or reports with clients, not live access.`,
  }),

  r({
    slug: 'website-launch-checklist',
    title: 'Website launch checklist',
    category: 'checklist',
    level: 'beginner',
    read_minutes: 5,
    tags: ['Websites', 'Launch', 'SEO', 'Security'],
    summary: 'Everything to check before a business website goes live: domain and SSL, forms, SEO, speed, accessibility, privacy, backups and monitoring.',
    body: `## Domain and SSL

- [ ] Domain renews automatically, and the renewal contact is a shared company email, not one person's.
- [ ] HTTPS works on the bare domain and www, and HTTP redirects to HTTPS.
- [ ] One preferred address (with or without www); the other redirects to it.
- [ ] SPF, DKIM and DMARC are set for the domain's email.

## Content and forms

- [ ] Every page proofread; no placeholder text or test images.
- [ ] Contact details, prices and legal company name are correct.
- [ ] Every form sends to the right inbox, shows a clear success message, and is protected against spam.
- [ ] 404 page is helpful and links back to the main sections.

## Search

- [ ] Every page has a unique title and description.
- [ ] sitemap.xml exists and is submitted to Google Search Console and Bing Webmaster Tools.
- [ ] robots.txt does not block the live site (a common leftover from staging).
- [ ] Sharing a link shows the right title and image.

## Speed and quality

- [ ] Images are compressed and sized for the screen.
- [ ] Pages pass a Lighthouse or PageSpeed check on mobile.
- [ ] Tested on a phone, a tablet and the main browsers.
- [ ] Keyboard navigation works and images have alt text.

## Privacy and legal

- [ ] Privacy policy explains what is collected and why. In Kenya, the Data Protection Act, 2019 applies to personal data you collect.
- [ ] Analytics and marketing tags respect consent where required.
- [ ] Terms of service published if you sell online.

## Security

- [ ] Admin accounts use strong passwords and two-step verification.
- [ ] CMS, plugins and server packages are up to date.
- [ ] Security headers set (HSTS, X-Content-Type-Options, a sensible Content-Security-Policy).
- [ ] Staging sites are password protected and not indexed.

## Operations

- [ ] Automatic backups run, are stored off the server, and a restore has been tested.
- [ ] Uptime monitoring alerts a real person.
- [ ] Rollback steps for the launch are written down.
- [ ] Someone owns the site after launch: updates, renewals and content.`,
  }),

  r({
    slug: 'incident-response-plan-template',
    title: 'Incident response plan template',
    category: 'template',
    level: 'intermediate',
    read_minutes: 7,
    tags: ['Security', 'Incident response', 'Template', 'Compliance'],
    summary: 'A fill-in plan for small and growing teams: roles, severity levels, the response phases, contact lists and a post-incident review. Download and adapt it.',
    body: `Replace everything in [square brackets]. Review the plan every six months and after every serious incident. The structure follows the phases in NIST SP 800-61: prepare, detect and analyse, contain, eradicate and recover, then learn.

## 1. Purpose and scope

This plan explains how [Company name] detects, responds to and recovers from security incidents affecting [systems, data, offices]. It applies to all staff and contractors.

## 2. Roles

| Role | Name | Backup | Phone |
| --- | --- | --- | --- |
| Incident lead | [Name] | [Name] | [Number] |
| Technical lead | [Name] | [Name] | [Number] |
| Communications | [Name] | [Name] | [Number] |
| Management decision maker | [Name] | [Name] | [Number] |
| Legal and data protection | [Name or firm] | [Name] | [Number] |

## 3. Severity levels

| Level | Description | Response time |
| --- | --- | --- |
| Critical | Customer data exposed, ransomware, payment systems affected | Immediately, any hour |
| High | A server or account compromised, no data loss confirmed | Within 1 hour |
| Medium | Malware contained on one device, suspicious activity | Same business day |
| Low | Policy breach, blocked attack, phishing reported and not clicked | Within 3 business days |

## 4. How to report an incident

Anyone who suspects an incident contacts [email / phone / chat channel] immediately. Do not investigate alone, delete evidence, or switch off affected machines unless told to.

## 5. Response phases

### Detect and analyse
- Record what was seen, when, and by whom.
- Confirm whether it is a real incident and set the severity.
- Open an incident record: [ticket system or document].

### Contain
- Isolate affected devices from the network (unplug or block, do not wipe).
- Disable compromised accounts and reset credentials.
- Preserve logs and evidence before changes.

### Eradicate and recover
- Remove the cause: malware, unauthorised accounts, vulnerable software.
- Restore from known-good backups and patch.
- Watch closely for signs of return before declaring recovery.

### Learn
- Hold a review within [5] working days.
- Record the timeline, root cause, what worked, and actions with owners and dates.

## 6. Notification

- Data protection: if personal data is affected, assess notification duties under [the Data Protection Act, 2019 and other applicable laws] with [legal contact]. Note any deadlines here: [deadlines].
- Customers and partners: [who approves messages, which templates to use].
- Law enforcement and insurers: [when and how to contact them].

## 7. Key contacts

| Organisation | Purpose | Contact |
| --- | --- | --- |
| [Hosting / cloud provider] | Server and network support | [Contact] |
| [Bank] | Fraud and payments | [Contact] |
| [Cyber insurer] | Claims | [Contact] |
| [Managed SOC provider] | Monitoring and response | [Contact] |
| [National CERT] | Reporting | [Contact] |

## 8. Post-incident review template

- Incident ID and severity:
- Summary (two or three sentences):
- Timeline of detection, containment and recovery:
- Root cause:
- Data and systems affected:
- What went well:
- What to improve:
- Actions (owner, due date):`,
  }),
]
