# Playbook push backend

A tiny Cloudflare Worker that delivers price-alert notifications to your phone
**even when the app is fully closed** — the one thing a static PWA can't do by
itself (especially on iOS). It checks your alerts once a minute during market
hours and pushes the moment a target is crossed. Your phone does nothing but
receive the push, so battery cost is negligible.

Everything runs on Cloudflare's **free** tier (Workers + Cron Triggers + KV).

It is also the app's **price server** (`GET /proxy`, added 2026-12-11): the app
fetches Yahoo quotes through it instead of through free public CORS proxies.
Those proxies were measured on 2026-12-11: five of six were dead or wanted an API
key, and the sixth timed out on about 4 calls in 5. Through the Worker, a Yahoo
chart came back in about 0.3 s. **If prices load slowly, deploy this Worker even
if you don't want push alerts.**

```
backend/
  worker.js      Worker: HTTP API (subscribe/sync) + cron price-check + push
  webpush.js     Dependency-free Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID)
  wrangler.toml  Deploy config (KV binding + 1-minute cron)
  gen-vapid.mjs  One-shot VAPID key generator
  test/          Node tests (crypto verified against canonical http_ece)
```

## Deploy (≈5 minutes)

You need [Node](https://nodejs.org) and a free [Cloudflare](https://dash.cloudflare.com) account.

```bash
npm install -g wrangler        # Cloudflare CLI
cd backend
wrangler login                 # opens a browser to authorise
```

**1. Create the KV namespace** and paste the printed `id` into `wrangler.toml`
(replacing `PASTE_KV_NAMESPACE_ID_HERE`):

```bash
wrangler kv namespace create PB
```

**2. Generate VAPID keys** and set them as secrets:

```bash
node gen-vapid.mjs
wrangler secret put VAPID_PUBLIC      # paste the VAPID_PUBLIC value
wrangler secret put VAPID_PRIVATE     # paste the VAPID_PRIVATE value
wrangler secret put VAPID_SUBJECT     # e.g. mailto:you@example.com
```

**3. Deploy:**

```bash
wrangler deploy
```

You'll get a URL like `https://playbook-push.<your-subdomain>.workers.dev`.

> **Prices only?** Steps 1 and 3 are all you need (KV namespace, then deploy).
> The VAPID secrets in step 2 are only for push alerts. Then open Playbook →
> **Settings → Connections → Price server**, paste the URL and tap **Connect**.
> The app checks `/health` and fetches one test quote before it saves the URL.
> If you connect a push server (step 4), prices use that same Worker
> automatically, and the Price server field is only needed for a different one.
>
> **Already deployed before 2026-12-11?** Redeploy (`wrangler deploy`). An older
> Worker has no `/proxy` route, and the app reports "That Worker predates the
> price route". The redeploy also fixes background alerts. Until 2026-12-11 the
> cron in this repo sent `cache: 'no-store'` on every quote fetch, and the Workers
> runtime throws on that field at this `compatibility_date` (measured under
> workerd). Built from that code, the cron never got a quote and never fired.

**4. Connect the app:** open Playbook → **Alerts** (bell icon) → paste that URL
into **Background push server** → **Connect**. That's it — the app fetches the
VAPID key, subscribes this device, and keeps your alert list synced. On iPhone,
install to the Home Screen first (iOS 16.4+) and open from the icon.

Tap **Send test push** to confirm delivery.

## How it works

- **`POST /subscribe`** — the app registers `{ clientId, subscription, alerts }`;
  stored as one KV record per device (`client:<id>`).
- **`POST /sync`** — the app re-sends its alert list whenever it changes, and
  sends a heartbeat when foregrounded (so the server suppresses duplicate pushes
  while you're actively looking at the app).
- **`scheduled` (cron, every minute)** — for each device, fetch quotes for active
  alerts whose market is currently open, evaluate triggers, and push anything
  newly hit. KV is written **only when trigger state changes**, so a normal
  trading day stays far inside the free-tier write quota; off-hours runs fetch
  nothing.
- **`GET /vapid-public-key`**, **`POST /unsubscribe`**, **`POST /test`** round it out.
- **`GET /proxy?url=…`** — the app's price route. It fetches one `https://` URL,
  only on an allowlist of hosts (`EDGE_HOSTS` in worker.js: the Yahoo chart and
  quote hosts, Stooq, Morningstar, FRED and stockanalysis.com). It refuses
  credentials, ports and redirects that leave the list, and returns 403 otherwise.
  The upstream body comes back verbatim with status 200, and the upstream's own
  status goes in `X-Upstream-Status`. The Worker sends a browser User-Agent,
  because Yahoo answers 429 without one. It returns 502 when the upstream is
  unreachable and 504 after 8 s. `GET /health` reports `edge: true` so the app can
  tell this version from an older one. There is no caching or rate limiting yet;
  that is SECURITY_ROADMAP 1.1.
- **`POST /backup`** / **`GET /backup?key=…`** — encrypted data backup. The app
  stores a zero-knowledge snapshot of all its data keyed by `SHA-256(recoveryCode)`
  under `backup:<hash>`. The server only ever sees the hash and **opaque AES-GCM
  ciphertext** — the recovery code never leaves the device, so a KV dump can't
  reveal anyone's portfolio. This is what lets data survive deleting + re-adding
  the iOS home-screen icon (which wipes on-device storage). Connect it in the app
  under **Settings → Data → Cloud backup** (reuses the push server URL).

Trigger semantics (cross-once, 5-minute cooldown before re-arming) mirror the
in-app and service-worker engines exactly, so the three layers never double-fire.

## Cost / limits

| Resource | Free tier | This worker |
|----------|-----------|-------------|
| Worker requests | 100k/day | ~1,440 cron + a handful of API calls + price fetches |

Price fetches are the big line: one request per symbol per sweep, plus one more
for a US name in pre/post. A ~100-symbol book polled every 45 s comes to about
8k requests for each hour the app sits open on screen while its markets trade.
The app polls only while it is visible, and it skips quotes that cannot change,
so normal use stays well inside the limit. If the limit is ever hit, the Worker
starts failing, the app cools it and falls back to the public proxies, and it
recovers when the quota resets.
| KV reads | 100k/day | ~1,440 × (devices) |
| KV writes | 1k/day | only on trigger-state change (≪ quota) |

Holidays aren't special-cased: on a market holiday quotes are flat, so no trigger
transitions occur and nothing fires.

## Tests

```bash
cd backend/test
npm install
node verify.mjs        # encryption cross-checked against canonical http_ece + VAPID JWT
node worker.test.mjs   # trigger evaluation + market-hours logic
node worker-edge.test.mjs   # /proxy allowlist, redirects, deadline, and the cron's fetch init
node verify-cloud-backup.mjs   # /backup routes + client encrypt/restore round-trip
```
