# CLAUDE.md — Playbook

Personal investment-tracking PWA (React 18 UMD, **no build step, no JSX**), deployed
to GitHub Pages, with an optional Cloudflare Worker for push + encrypted backup.

- **[PROJECT.md](PROJECT.md)** — architecture, data flow, design decisions, critical paths. Read before any structural change.
- **[GAPS.md](GAPS.md)** — every known weakness, ranked by severity, each with a scoped fix.
- **[SECURITY_ROADMAP.md](SECURITY_ROADMAP.md)** — the post-refactor security/platform plan. **The refactor is finished (2026-07-26), so this is now the active plan.**
- **docs/superpowers/{specs,plans}/** — the spec + plan for every refactor increment; the written history of why each seam exists.

## Commands

There is **no build, no lint, no npm scripts** at the root.

```bash
# Run the app: serve the repo root over HTTP (any static server), open index.html
npx serve .                       # or: python -m http.server

# Unit tests — zero-framework Node scripts, run individually (cwd doesn't matter):
node backend/test/money-math.test.mjs
for f in backend/test/*.test.mjs; do node "$f" || break; done   # full suite (83)

# MONEY GATE — must be green on ANY change touching money/import code:
#   money-math, cost-basis, import-matching, ee-ocr-parse, fx-providers, holdings-export, sale-cash, money-records, ee-statement, records-gap, forex-gain

# Browser smoke (spawns local Chrome + HTTP server, mocks Yahoo). THE mount gate:
node backend/test/verify-refresh-behavior.mjs
# Reliable smokes: verify-refresh-behavior, verify-watchlist, verify-settings,
# verify-calculator (the Calculator tab, fed real fixtures; honours PB_REACT_DIR and
# adds --no-sandbox itself when run as root, so it needs no patching here).
# The patcher recipe below must also match `let p = decodeURIComponent(...)`
# (verify-indicators spells it with let; miss it and React is never served, and the
# harness dies on "fetchQuote is not defined" - which looks like an app bug and is not).
# All 20 harnesses pass as of 2026-12-22. Several share a PORT/DBG number: run in
# parallel they fail falsely unless each patched copy gets its own.
#
# IN A CLOUD CONTAINER the gate CAN be run — the last few increments said it could
# not and fell back to node stubs, which is weaker than it needed to be. Three
# things block it, all fixable from outside the repo (2026-08-06):
#   1. CHROME is hardcoded to Jan's Windows path but already honours $CHROME_PATH;
#      Chromium is pre-installed at /opt/pw-browsers/chromium.
#   2. It needs --no-sandbox when the container runs as root.
#   3. The harness loads React from unpkg.com, which egress blocks — but the npm
#      REGISTRY is reachable, so `npm pack react@18.3.1 react-dom@18.3.1`, unpack
#      umd/*.production.min.js, serve them from a /__vendor/ route and rewrite the
#      two <script> tags. Copy the harness to a scratch dir and patch it there;
#      don't edit the 17 committed harnesses for this.
# Done that way, verify-refresh-behavior, verify-watchlist, verify-modals AND
# verify-settings all pass here (2026-08-10). The older note that verify-settings
# "fails at app mounted in this container, pre-existing and environmental" is WRONG
# — it was failing for the SAME unpkg reason as the rest, and the vendor patch fixes
# it. Also drop the Google-Fonts <link> in the patched copy; it is blocked too.
# There is a ready-made patcher recipe: rewrite ROOT to an absolute path, rewrite the
# `from '../../x.js'` imports, add '--no-sandbox' after '--headless=new', swap the two
# unpkg tags for /__vendor/, strip the fonts link, and hook the /__vendor/ route onto
# the handler's first line (every harness spells it `const p = decodeURIComponent(...)`).
# The CDP "Execution context destroyed" race is FIXED (GAPS.md #12, 2026-07-26): it
# was structural, not luck — Chrome destroys the about:blank context when the harness
# URL commits and harnesses attach in exactly that window — and the retry that
# verify-refresh-behavior always had is now in all 16 others. If you still see it,
# suspect a NEW cause, don't write it off as the old flake.
# verify-indicators' 2 ribbon FAILs and verify-settings' "Alerts: menu overflows" are
# also fixed, so they are no longer expected-red. Chrome path is hardcoded:
# C:\Program Files\Google\Chrome\Application\chrome.exe

# Syntax check (necessary, NOT sufficient — see Gotchas):
node --check app.js

# webpush crypto tests need a dep once:  cd backend/test && npm install

# Deploy: push to main = live site (Pages workflow stages an ALLOWLIST, static.yml).
# It tries the Pages step three times, because GitHub often can't see a fresh upload yet.
# A yellow/red first try inside a GREEN run is that, and needs nothing from you.
# The Worker NEVER auto-deploys — Jan runs:  cd backend && npx wrangler deploy
```

## The rules (non-negotiable)

1. **Small, finished work you may merge to `main` yourself** (Jan, 2026-12-22: "if it's not
   like a massive job or big feature change, you can merge it"). Big jobs and big feature
   changes wait for his go-ahead. Build + verify on a branch off latest `origin/main` first;
   never revert tweaks he made between increments.
2. **A push to main is a production deploy.** Every suite and browser harness green before it,
   and check the Pages run after it. Never commit
   anything credential-shaped (scan `git diff --cached`); anything committed can end
   up public.
3. **Never refactor money or alert code without a characterization test pinning
   current behavior first.** Cost basis excludes broker fees; deposit profit uses
   the locked landed-USD rate — these semantics are user-confirmed, don't "fix" them.
4. **Do NOT re-add `SessionBadge` to `HoldingRow`** — Jan removed it deliberately;
   a smoke test asserts its absence.
5. **Keep cloud backup byte-compatible**: all durable state = `pb.*` localStorage
   keys through the `LS` adapter (app.js:37); backup is "all `pb.*` minus
   `BACKUP_SKIP`". Never bypass `LS`, never change stored formats without a
   `LEGACY_KEY_MAP` migration.
6. **`backend/worker.js` is canonical** (no root copies). `worker.js` and `sw.js`
   must NOT import `pb-data.js` (browser-only). `pb-core.js` is the single source
   of truth for market hours / alert eval / symbols / money math.

## The wiring checklist (miss one and the live site breaks)

Any change to shipped files → **bump `CACHE_NAME` in sw.js** (currently
`playbook-shell-v170`), or installed PWAs serve stale assets offline.
(`LOGO_CACHE` is separate and `node tools/build-logos.mjs` bumps it itself — logo
filenames are stable across rebuilds and `/logos/` is served cache-first, so a
rebuilt pack would otherwise never reach an installed PWA.)

**Re-check this number when merging `main` into a branch that has been open a
while.** Two branches that each bump v103 -> v104 are making the *identical*
change, so git merges them with **no conflict at all** — and the survivor ships
under a cache name that has already been served to installed PWAs, which
therefore never re-fetch the new assets. It compiles, every test passes, and
nothing goes red. It happened on PR #63/#64 (2026-08-10, both v104, resolved to
v105). After any merge from main: `grep -n "playbook-shell-v" sw.js CLAUDE.md`
and make sure it is **ahead of** whatever main is on, not equal to it.

Rebuilding the **logo pack** (`node tools/build-logos.mjs`) also needs `LOGO_CACHE`
bumped in sw.js: `logos/*.png` are served cache-first under stable filenames, so
without it every installed PWA keeps the old marks forever.

Rebuilding the **iOS launch images** (`node tools/build-splash.mjs` -> `brand/splash/*.png`)
means re-wiring the `apple-touch-startup-image` links in index.html to match: that generator
owns the device list, the media queries and the fill colours, and `splash-boot.test.mjs`
fails if index.html, the built files' actual pixel dimensions, or `--pb-bg` in styles.css
drift apart. These are what stop iOS flashing a white screen on launch (Safari ignores the
manifest's `background_color`), and iOS silently ignores any image whose size isn't an exact
device match — so every failure mode here is invisible except as "the flicker is back".
They are deliberately NOT in `SHELL_ASSETS` (see the note there).

Adding a **new runtime file** additionally requires ALL of:
1. `<script>` tag in `index.html` (real order, verified: pb-core → pb-data → pb-store →
   pb-content → pb-import → **pb-views → pb-modals** → data.js → demo-data.js → app.js —
   pb-core first, always; app.js last. The buckets load BEFORE data.js, which is why they
   read `DATA`/`PB_DATA` at render time rather than at IIFE top);
2. `sw.js` `SHELL_ASSETS` entry + cache bump;
3. `.github/workflows/static.yml` — BOTH the `cp` list AND the Guard-1 loop;
4. the 16 app-mounting `backend/test/verify-*.mjs` harness shells (each embeds its
   own `<script>` list).
`demo-data.js` currently violates #3 — that's GAPS.md #1, don't copy that pattern.

## Conventions

- **No JSX anywhere** — hand-written `React.createElement`. Match it.
- **New shared module** = dual-mode classic script: IIFE + `module.exports` +
  `globalThis.PBX`; app.js binds via `const x = PBX.x` at the old definition site.
  Prefer extending an existing pb-* file over adding a new script (see checklist).
- **State**: durable settings → `SETTINGS_SCHEMA` + `useSetting`; durable
  collections → `PORTFOLIO_SCHEMA` + `useCollection`; prices → `PBStore` only
  (`mergePrices` is a shallow merge — untouched quotes MUST keep their object
  reference, that's what makes `React.memo` work). Raw `usePersistedState` is for
  view-local UI state only. Volatile/re-derivable keys go in `BACKUP_SKIP`.
- **Mutators return `{ok, code, ...}` outcomes — never call toast in the data
  layer.** All user-facing copy lives in `describeOutcome` (app.js:2528); wire new
  mutators through `useToastEvents` at the App edge.
- **Tests**: characterization first, then move code; add an anti-drift source guard
  (tests grep app.js/worker.js to assert delegation, e.g. no `function centDivisor`
  reappears). Node suites never load app.js — extraction bugs only show in the
  browser smoke.
- **Refactor workflow**: each increment gets a spec + plan under
  `docs/superpowers/`, built branch-per-increment off latest `origin/main`.

## Gotchas (things that look right but aren't)

- **Encoding**: app.js has a BOM and **LF** line endings (measured: 0 CRLF — an older note here said
  CRLF, it is wrong); `£ € · —` are authored as `\uXXXX` ASCII
  escapes. The Edit tool decodes typed `\uXXXX` into literal glyphs — you cannot
  retype these strings. Move content with Node slice scripts (read → splice →
  write). In Node scripts, a `.replace()` search spanning a line break needs
  `\r?\n` or it silently no-ops.
- **`pb-views.js` is invisible to ripgrep.** It contains 2 NUL bytes (~offsets 21687/21833),
  so `rg`/Grep classify it as binary and **silently skip it** — grepping `quoteTradedToday`
  returns *no hits* in the very file holding both call sites, with no warning. Use `grep -a`
  (or `python`) for pb-views.js, and never conclude "this symbol is unused" from a Grep miss
  alone. ~2,700 lines of view code hide behind this.
- **`node --check` + green node suites can still mean a broken app** (e.g. app.js
  referencing a const you moved out). Always run
  `verify-refresh-behavior.mjs` after touching module boundaries; also sanity-check
  `node -e "console.log(typeof require('./pb-core.js').fnYouAdded)"`.
- **`window.PBCore`/`PBData`/`PBStore`/`PBContent`/`PBImport` must exist before
  app.js runs.** The `const X = PBCore.X` binds are TDZ-safe only because every
  call site is inside a function body.
- Import matching: `IMPORT_SYNONYMS.total` has **no bare "total"**; "Book Cost" is
  deliberately claimed as a TOTAL column, not per-share cost.
- **Easy Equities redesigned its transaction history (2026-11) and the screenshot import
  read it as junk.** The labelled table (`DATE` / `COMMENT` / `DEBIT/CREDIT`) became a card
  per trade with no labels: `24 Nov 2026` / `Bought Naspers Limited 1.2308 @ 64,999.00` /
  `-R800.00` right-aligned and vertically centred, so Tesseract drops the amount wherever its
  centre line falls. Real OCR of Jan's screenshot put it **between `@` and the price**. The
  parser therefore lifts every currency-signed amount out *before* matching the comment, and
  cuts the page into cards at each date so a scrolled list yields one row per buy. Three
  things are load-bearing, and `ee-ocr-parse.test.mjs` pins each: history is checked
  **before** the broker note (the list's separate fee rows, "Broker Commission" and
  "Securities Transfer Tax", are two note markers, so with the note checked first a list of
  buys read as ONE note); a history row's market comes from the **rand sign**, never
  `eeDetectMarket` (a history page has no EXCHANGE field, and that scan read "Satrix
  **Nasdaq** 100" as the US exchange); and two identical cards on ONE screenshot stay two
  trades (`eeShot`), while the same card on two overlapping screenshots collapses to one.
  The "@" price is still in **cents** on the JSE and the debit cross-check still picks the
  reading; a TFSA row with no readable debit is now divided too (only `'JSE'` used to be).
  Real OCR also reads the bold minus as **`_`** (`9.2166 _R200.00\n@ 2,170.00`, 2026-12-15):
  lifting the amount out left the `_` stranded between the quantity and `@`, and the card
  imported nothing. `_` is now a minus in `EE_CASH_RE`, and both `EE_BOUGHT_RE` and the
  history detector tolerate a stray glyph or two before `@`.
- `marketOpen` **fails open** (returns true) if Intl throws; CRYPTO is always open.
- **The crypto card's USD/ZAR switch is a VIEW, never a storage currency (2026-12-17).** It re-prices
  the card at the live rate through `PBCore.convertQuoteCcy` (percentages untouched; `null` without a
  rate, so no dollar figure is ever printed behind an "R"). A rand alert target is converted back and
  **stored in dollars**, because the Worker cron and the alert eval watch the native price. "Your
  position" deliberately does not switch. `quote-ccy.test.mjs` pins the field list against the real parser.
- **The Holdings tab's `$ | R` pill is the same idea for a whole market (2026-12-17).** It re-expresses
  the summary card and every row at ONE spot rate (rand for a foreign tab, dollars for SA/TFSA), resets
  on a tab switch, and never touches `computeMarketSummary`. A rand-bought coin already shows rand, so
  `HoldingRow`'s `viewCcy` converts from the row's OWN currency, never from the market's. `holdings-flip.test.mjs`.
- The live Worker runs an older bundle until Jan redeploys (GAPS.md #3) — don't
  chase "server fired a weird alert" bugs in repo code first.
- Git history was **rewritten 2026-06-28** (secret purge) and again **2026-12-23** (personal details: every commit
  got a new SHA), so SHAs in old notes do not resolve. **Never push or merge anything from a clone made before then**: it
  brings the old history back. `git merge` refusing with "unrelated histories" is that; clone again and re-apply the change.
- `pb.iconTheme.v1` is also written by inline script in `index.html` (before React
  loads) — it has two writers, mind both when touching icon theming.
- Yahoo pence/cents: JSE quotes arrive in cents (`ZAc`/`ZAX`), LSE in pence
  (`GBp`/`GBX`, and bare `GBP` on LSE is treated as pence too) — `centDivisor`
  in pb-core handles it; never hand-divide by 100 elsewhere.
- **A fundamentals object carries TWO currencies and you must not collapse them.**
  `currency` = what the STATEMENTS are filed in (revenue, EBITDA, cash flow, EPS,
  NAV); `marketCapCurrency` = what the share TRADES in, which is the only thing a
  market cap can be denominated in. They differ for real holdings — Naspers and
  Datatec are rand-listed, dollar-reporting — and Yahoo's timeseries tags *every*
  row (valuation rows included) with the reporting currency, so its tag can never
  be trusted for the cap. Collapsing them printed R570bn as **"$600B"** with no
  conversion. Read both through `PBCore.fundamentalsMoney(f, market, rates)`;
  never do the FX in a view. `fundamentals-parse.test.mjs` renders the real
  `FundamentalsBlock` in a `vm` to pin the labels, not just the numbers.
- **`meta.regularMarketPrice` is the last TRADED price, not the last REGULAR one.**
  During pre/post it is the extended-hours price (and `meta.regularMarketTime` is
  that print's time — `quoteTradedToday` already documents the same trap). Never
  use it as a regular-session price without checking `marketSession(market).phase`
  first; that mistake read Oracle's day as **+11.18%** against Yahoo's **+9.00%**
  and separately collapsed every after-hours % to ~0.00% by measuring the session
  against itself. Day move → `PBCore.deriveDayMove`; ext baseline → the regular
  window's own last bar. `backend/test/day-move.test.mjs` pins both.
- **The last daily bar is NOT unconditionally "the last completed regular close."**
  Yahoo's daily series can lag its own tape: the bar for a finished session arrives
  late, or arrives with a `null` close that `buildDailyBars` drops. Taking `lastBar.p`
  there costs a whole session — and `deriveDayMove` then anchors `prevClose` one
  session further back too, so `price` and the "At close" chip slide together and the
  quote looks perfectly consistent. That is invisible by construction: it is what left
  the entire SA/TFSA book short yesterday's rise before the JSE open (2026-08-05), with
  a green refresh dot. `PBCore.regularTickAfterBars` is the detector — a REGULAR-hours
  `meta.regularMarketTime` on a market-local day *after* the newest bar means meta's
  price is the newer close. The regular-hours half is load-bearing: a US pre/post print
  also post-dates the series and must never be trusted as a close (that is the Oracle
  +11.18% trap). Pre-open is the window where **only** this branch can fire — the
  "no bar yet" branch is gated on `regularSessionStartedToday`, false until the bell.
- **A gap in the daily series one session BACK folds yesterday's move into today's, and
  every gate in the app passes it.** `regularTickAfterBars` catches a hole at the TAIL of
  the series (the newest bar is behind the tape). It cannot see a hole one row up — and
  every branch of `deriveDayMove` picks "the most recent bar on an earlier day" and trusts
  it to be the previous session. When Yahoo's bar for that session arrives late, or arrives
  with a `null` close `buildDailyBars` drops, `closeBefore` reaches straight past it.
  Measured on the real kernel (Naspers, 10:07 SAST, JSE open): a true **+1.19%** printed as
  **+4.17%** — that figure compounded onto Tuesday's **+2.94%**. It reproduces in three
  shapes: bar absent, close `null`, and today's bar present with yesterday's absent.
  **Nothing downstream could catch it**, which is why it survived every session fix above:
  `sessionDay` is still today, so `quoteSessionState` reads `'live'`, `HoldingRow` prints
  the number bare with no caption, and it counts in the "N of M" numerator and both Today
  sums. Every one of those gates validates which session the **price** came from; none
  validated which session the **prevClose** came from. `PBCore.weekdaysBetween` is the
  detector (Fri->Mon is 0 — a weekend is not a missing session) and Yahoo's own
  `meta.regularMarketPreviousClose`, which was sitting unused in the same payload, is the
  repair. Three things are load-bearing: meta is consulted **only** when the calendar says
  a day is missing, so a stale meta can never hijack a healthy series; a public **holiday**
  reads as the same gap but meta then *agrees* with the bar, so no holiday calendar is
  needed; and the unit guard has to be **tighter than 0.01x-100x**, because a ZAc/ZAR
  divisor flip lands meta at ~98.8x the live price, slips under 100x, and would print
  **-98.99%**. `meta.chartPreviousClose` is deliberately NOT part of the anchor — on
  `range=5d` it is the close before the chart's FIRST bar, five sessions back.
  `day-move.test.mjs` pins all of it, including the four ways the repair must decline.
- **That repair was dead in production until 2026-12-22, and its tests were green.** Yahoo no
  longer sends `regularMarketPreviousClose` (or `previousClose`) on ANY `range=5d&interval=1d`
  response; the fixtures were hand-written with it. Monday's JSE bar came back `null`, so the
  whole SA/TFSA book read Monday + Tuesday as "today" (Naspers +4.84% for a true -0.77%;
  STX40 had Friday null too, so three sessions). `PBCore.yahooPreviousClose(meta, market,
  divisor)` is now the only reader: an explicit field if one returns, else the close implied
  by `regularMarketChangePercent` (3 decimals), made exact by `fulldayPrice - fulldayChange`
  when the two agree. Never for CRYPTO (that change is a rolling 24h one), and
  `deriveDayMove` uses it only when meta's tick is from the session being priced. **Pin feed
  behaviour on captured payloads** (`backend/test/fixtures/day-move/`), not invented ones.
  Same day, same class: closing-auction prints land AFTER `SESSIONS`' close (LSE
  16:36-16:50, Xetra/Paris/Amsterdam 17:37-17:39 local), and `regularTickAfterBars` refused
  them as extended hours, dropping the session until the next open. A market with no
  pre/post tier now has no upper bound there; the US bound is unchanged.
- **The price sweep used to stack on itself, and that was the "prices take 45 minutes"
  bug.** One sweep covers the user's whole universe (~100+ symbols; every US name fetches
  *twice* while it sits in pre-market, so ~200 proxied requests) through six shared free
  CORS proxies, 8 at a time. That outruns `SWEEP_WATCHDOG_MS`, the watchdog clears
  `loadingRef` to free the UI — correct, and it deliberately does **not** cancel the sweep
  — and 45 s later the auto-poll saw `loadingRef` false and started a **second concurrent
  sweep** on the same `pLimit(8)` gate. Then a third. The proxies rate-limit, which sends
  every symbol through all six edges, and the next sweep is slower again. `sweepActiveRef`
  now tracks the sweep's REAL lifetime (released in a `finally` — a stuck one would kill
  the poll for the session) and is what the auto-poll gates on; `loadingRef` stays the
  UI's flag. Two corollaries: the auto-poll skips `PBCore.quoteSettled` quotes (market
  shut + already that session's close = it cannot change, and its 24 h age bound is what
  stops a symbol that quietly died being skipped all night), and a **manual refresh never
  skips anything** — the button has to stay strictly more powerful than the poll.
- **The refresh button SUPERSEDES the sweep; it does not wait for it (2026-10-30).** The
  2026-08-13 design (a capped `collectUnhealthy`/`runRecovery` side-pass, then a forced sweep
  queued *behind* the in-flight one) left the button a no-op in exactly the SA morning: before
  the bell every quote reads `'atClose'`, so nothing counted as "unhealthy" and the press waited
  minutes for a sweep walking ~100 closed US names. Now `refreshNow` bumps the sweep sequence,
  the old sweep stops taking new symbols (`fetchQuoteBatch`'s `shouldStop`, and a
  stopped sweep publishes no miss list), and a forced sweep starts at once. Every sweep is
  ordered by `PBCore.prioritizeSweep`: no quote / `'stale'` / held / missed first, then markets
  in their regular session, then the rest. A **tab switch** still uses `queueRefresh` (the old
  polite queue) so browsing can't keep restarting the sweep. Note `hasExtendedSession` also
  drops the redundant second Yahoo call on markets with no pre/post tier — measured 2 requests
  -> 1 for JSE/TFSA in session.
- **The sweep is a worker POOL on the gate's PRIORITY lane, not lock-step batches
  (2026-11-12).** `fetchQuoteBatch` used to take 8 symbols, await ALL of them, then take
  the next 8 -- so one symbol stalled on a dead proxy (8 s per edge, then the same walk
  again for Stooq) held the other seven slots idle, and every batch ran as slow as its
  worst symbol. That is what made the US book crawl at the open, when ~100 US quotes go a
  session behind together. It also queued FIFO beside the Dashboard's max-range history
  (every holding, BOTH Yahoo hosts) and the heatmap's 16-at-a-time light quotes, so a
  launch gave most of the 8 slots to background reads. Now 8 workers each take the next
  symbol as theirs settles (landed quotes coalesce into `onBatch` every 8 or 300 ms), and
  `pLimit(8, { reserve: 2 })` serves `{ priority: true }` calls first while keeping 2
  slots for background work whenever it has any -- never starved, just second. Modelled
  on the real `pb-data.js` against simulated free proxies (stalls, rate limits, a 403
  edge), 95 symbols: half the book painted 39.9 s -> 10.3 s, sweep 71.9 s -> 32.1 s; with
  launch history running, 53.1 s -> 12.5 s and 112.9 s -> 35.8 s; same request count.
  `morning-feed.test.mjs` E1/E1b and `plimit.test.mjs` pin it (E1b and the priority
  tests fail on the old code). A superseded sweep starts no new symbol; up to 8 in flight
  still finish and merge, as an in-flight batch always did. Knock-on: against the mount
  gate's mocked feed the forced sweep now finishes INSIDE one CDP round trip ("Updating…"
  ~5 ms after the tap, "Updated ✓" 4-6 ms later), so `verify-refresh-behavior`'s
  "flips to Updating… instantly" check -- a single read after the click -- went 2-of-3 red
  while the control was behaving perfectly. It now records every label with a
  MutationObserver installed before the tap and asserts the FIRST change; passes on both
  old and new code. A one-shot read of a transient UI state is a race, not a check.
- **`lastUpdate` means "the network just delivered"; only the CHIP falls back to the cache
  (2026-12-15).** Opened with every market shut and settled quotes cached (a weekend), the
  unforced sweep has nothing due, rightly never calls `setLastUpdate`, and the chip read
  **"Loading…" indefinitely** over current prices (reproduced in the browser: 0 quote
  requests, chip stuck). The chip now shows `PBCore.newestFetchedAt(PBStore.getPrices())`
  until a sweep reports ("Updated 3h ago"). Do **not** fix it by seeding `lastUpdate` from
  the cache, which is what the closed PR #71 did: two other readers treat it as a network
  event. The success-flash effect then said **"Updated ✓" on every launch** with zero
  requests, and the splash gate dropped the loader at **2.5 s** instead of waiting **4.1 s**
  for a cold open's late holdings (both measured). `refresh-chip.test.mjs` guards all three.
- **A merge must never step a symbol BACKWARDS in time.** `guardBatch` used to accept any
  plausible quote, and old ones arrive constantly: a proxy replaying its cached pre-open
  response, Stooq's EOD row (yesterday by construction), a superseded sweep's last batch. Each
  put yesterday back on a row that had moved to today. `PBCore.quoteOlderThan` (sessionDay,
  then tick; unknown never blocks; a future-ticked held quote never locks a symbol out) now
  drops them before `guardQuote`. Two companions: the auto-poll URL carries a per-MINUTE key
  `&_b=` (it had none, so a proxy cache's age was unbounded — the browser gate tells `_b` from
  the manual `_`), and `fetchViaProxies` keeps per-proxy health — 2 consecutive failures send a
  proxy to the BACK of the ladder for 3 min (a 404 is about the symbol, not the proxy, and
  counts for nothing). Simulated with three dead edges and two rate-limited live ones: 80
  requests to dead edges per 20 URLs before, 8 after (`morning-feed.test.mjs` E3).
- **`quoteSettled` must not freeze a close the delayed feed hasn't printed yet.** Yahoo's JSE
  and LSE data run ~15 min late and both exchanges close with an auction, so a quote fetched
  at 17:06 SAST is a ~16:50 pre-auction print. It used to be settled on the spot and served as
  "At close" until the next bell. Now settled needs a fetch >= 40 min after the market shut
  (`QUOTE_SETTLE_GRACE_MS`) and a `sessionDay` equal to `PBCore.lastSessionDay` — a quote two
  sessions old is no longer skipped all night. (The ~15 min delay is Yahoo's published
  exchange delay, not measured from here: this container cannot reach Yahoo.)
- **A row's tick is judged on the MARKET's calendar; the "Today" sums keep the VIEWER's.**
  `quoteSessionState` compared the tick with the device's local day, so on an SA phone every US
  row was `'stale'` (withheld) from 00:00 SAST until NY midnight — 06:00 SAST in EDT, **07:00
  SAST once US clocks change** — every night. A tick on the market's own today now reads as that
  session (`'atClose'` after the bell). `quoteTradedToday` deliberately still uses the viewer's
  day, so the US session stays out of the user's "Today" after SA midnight; the
  never-contradict invariant in `traded-today.test.mjs` still holds.
- **A quote's `sessionDay` is a claim about which session it came from — honour it.**
  `quoteTradedToday` rejects a quote whose `sessionDay` isn't today's market day;
  `null` still passes. Stooq's CSV is end-of-day and carries no `regularMarketTime`,
  so without this its previous-session row fell through to the market clock and got
  counted as *today's* move the instant the JSE opened. `parseStooqCsv` now reads
  column 0 (the row's own date) for exactly this reason.
- **Gating the AGGREGATES is only half a session fix — the ROWS render too.** Every
  session-anchoring fix through 2026-08-05 landed in the quote layer or the two "Today"
  sums, and they were all correct: a quote a session behind carries the right
  `sessionDay` and is correctly dropped from the totals. But `HoldingRow` read
  `q.changePct` with **no gate at all** and decided its "At close" caption from the
  **wall clock** (`marketSession(market).phase !== 'open'`), so at 09:30 SAST a
  session-behind JSE quote printed **+2.94% bare** — yesterday's move, wearing no
  caption, right after the chip said "Updated". (The refresh dot tracks the SWEEP,
  never an individual quote's session; a proxy-cached pre-open response refreshes
  "successfully" forever.) `PBCore.quoteSessionState(q, market)` is now the one
  kernel — `'live' | 'atClose' | 'stale' | 'none'` — and the row, the watchlist card
  and the portfolio heatmap all route through it; `'stale'` **withholds** the number
  (Jan's call). `traded-today.test.mjs` proves it never contradicts
  `quoteTradedToday`, and `day-display.test.mjs` renders the REAL `HoldingRow` in a
  `vm` to pin all three states. Node suites never load view code — that is exactly
  why this survived so long.
- **A `fetch()` promise resolves on HEADERS, so an abort timer cleared at that point
  leaves the BODY read unguarded.** `fetchViaProxies` did precisely that
  (`clearTimeout` in the fetch's `finally`, then a bare `await res.text()`), and a
  proxy that answered 200 then stalled the body hung **forever** — not slowly,
  unboundedly. One stall wedged the `_inflight` entry for that URL (byte-identical
  on every auto-poll, which omits `cacheBust`, so that symbol died for the session),
  then `Promise.allSettled` in `fetchQuoteBatch`, then `loadingRef` in
  `usePriceFeed` — which is what made the refresh button a **silent no-op**. Both
  halves now run inside one `AbortController` via `fetchWithDeadline`, `fxFetch`
  gained a deadline it never had, and `runFetch` has a `SWEEP_WATCHDOG_MS` release
  so the chip can never latch on "Updating…". Pinned in `data-proxy.test.mjs` with a
  mock that honours the abort signal (a real `Response.text()` does).
- **`meta.regularMarketPrice` is never a valid baseline for an extended-hours move** —
  inside a live pre/post session it IS the ext price, so measuring against it compares
  the session to itself and prints **0.00%**. It was `deriveIntradayExt`'s last-resort
  fallback, and it was reached routinely, not rarely: in PRE the regular window has no
  bar yet, and `opts.regularClose` is absent whenever the daily fetch failed. That is
  the "pre-market rates aren't loading" report — they were loading and reading zero.
  The baseline is now resolved AFTER the session is classified, because which close is
  correct depends on which session it is: POST needs **today's** regular close (the
  bars have it), PRE needs the **previous** close (`meta.chartPreviousClose`, from the
  same response, in the bars' own raw units). No baseline → return `null`, never guess.
- **Never put `includePrePost` on an `interval=1d` quote fetch.** It lets the
  current day's *daily* bar absorb pre/post trades, so the bar the day move treats
  as "the regular close" quietly stops being one. The intraday (`1m`) fetch keeps
  the flag — that is where extended hours legitimately comes from.
- **The `width: 1px` visually-hidden recipe does NOT hide a `<table>`'s box.** A table
  can't shrink below its min-content width, so `width: 1px` is a *floor* there, and
  `overflow: hidden` clips its rows while the box itself — 403px measured — still counts
  toward `documentElement.scrollWidth`. `.rot-sr` sat on the Rotation tab's screen-reader
  table exactly like that and drove scrollWidth to **429 at every viewport below it**;
  on an installed iOS PWA (where html/body's `overflow-x: hidden` leaks) that let Jan drag
  the **entire app** sideways, black gutter and all, on that one tab. The class must stay
  on a **div wrapper**. Two corollaries worth keeping: a horizontal-overflow hunt must
  measure `documentElement.scrollWidth`, not "elements past the right edge" (everything
  inside `.nav` / `.heatmap-toggle` always is, and scrolls internally — those are not
  offenders); and `overflow-x: clip` on an ancestor does **not** contain an absolutely
  positioned descendant whose containing block is outside it, which is why `.rot-view`
  now carries `position: relative` alongside the clip. `verify-rotation.mjs` Part C pins
  all of it at 320/375/402/430 — it goes red on pristine HEAD naming `TABLE.rot-sr @429`.
  Chrome clips this properly, so `scrollLeft` reads 0 in the harness either way; the
  symptom is iOS-only but the cause is measurable anywhere.
- **The stock card's black band was the WEB VIEW, not the sheet — and vh/lvh lie on
  iOS.** MEASURED on Jan's iPhone 16 Pro via **Settings -> Diagnostics** (2026-08-11,
  Safari 26.6, installed standalone): `screen 402x874`, but `inner/client 402x812` and
  `fixed inset:0 -> top 0 bottom 812`. The web view is **62 px short and anchored at
  y=0**, so the bottom 62 px of the glass is OUTSIDE the document and no CSS can paint
  there. 62 px is exactly `safe-area-inset-top` — iOS sized the view as
  screen-minus-status-bar but positioned it at the top, dumping the reserved strip at
  the bottom. `100lvh` (874) vs `100svh` (812) differing by that same 62 px is the tell:
  iOS treats the status bar as retractable UI, which is the one thing `black-translucent`
  is supposed to deny. Fixed by dropping `apple-mobile-web-app-status-bar-style` from
  `black-translucent` to **`black`** — but note that on an ALREADY-INSTALLED icon this
  did **not** take effect: the app kept drawing under the status bar after the deploy,
  because iOS captures the status-bar style when the icon is added to the home screen
  and does not re-read it on launch. Changing it needs the icon deleted and re-added
  (back up first: Settings -> Data -> Save backup file, and note the Recovery code —
  deleting a home-screen web app clears its storage). Settings -> Diagnostics now
  carries a **build stamp** (the live status-bar + viewport meta contents and the active
  `playbook-shell-*` cache name) precisely so "iOS ignored the meta" and "the app is
  still booting an old index.html" can be told apart — they look identical from the
  outside and need completely different fixes. Intended effect of `black`: iOS lays the
  view out BELOW the status bar (origin y=62, height 812, bottom 874) instead of sizing
  it short, at the cost of the full-bleed top. Knock-on:
  `--safe-top` becomes 0, correctly, and every consumer of it degrades to "no extra top
  inset". **`height=device-height` on the viewport meta was tried first and MEASURED
  INERT** on iOS 26 (`inner 402 x 812` before and after, byte-identical) — it is the
  obvious-looking fix and it is not one, so don't re-add it.
  The second half matters just as much: **`100vh` and `100lvh` reported 874 (the full
  SCREEN) while the ICB was 812**; `100dvh`/`100svh` were honest at 812. Two increments
  chased this in the sheet CSS and the second one shipped
  `.modal { height: max(100vh, 100dvh, 100lvh) }`, which resolved to 874 and pushed the
  card's bottom 62 px BELOW the visible area — the band looked unchanged while 62 px of
  content quietly went missing. **Never size a full-viewport overlay with vh or lvh**;
  `inset: 0` is the browser's own answer and is the one that is right. `.heatmap-fs` had
  this correct all along by letting `100dvh` win. `verify-modals.mjs` §7 is a source
  guard on the `.modal` rule, because **Chrome cannot reproduce the discrepancy** — every
  unit agrees there, which is exactly why two rounds of reasoning-from-Chrome got it
  wrong. Re-check any of this in one tap: **Settings -> Diagnostics**. Read it in this
  order — `safe t/b/l/r` first (a non-zero FIRST value means the app is drawing under
  the status bar, i.e. black-translucent is back), then `Glass below view` (screen left
  uncovered beneath the web view; should be 0), then `Sheet vs fixed` (the app's own
  job; must always be 0). Do NOT read "vs screen" rows as failures on their own: a web
  view that is 62 px short but offset 62 px DOWN reaches the glass and is correct, and
  those rows cannot tell that apart from a broken one — that is why `screenY` is
  reported alongside them.
- **A sheet's top gap is safe to derive from a viewport unit; its BOTTOM edge is not.**
  `.modal-panel` uses `align-self: stretch` + `margin-top: 48px` (no unit, no
  percentage) and `.stock-detail-panel` uses `align-self: flex-end` +
  `max-height: calc(100dvh - 48px)`. The asymmetry is deliberate: an under-reporting
  unit in a *max-height* only grows the gap at the top, which is cosmetic, whereas the
  same unit in a *height* on the overlay opens one at the bottom, which is the bug
  above. A percentage is also out — it would require `.modal` to carry a definite
  height, which is the mistake being reverted.
- **The stock card is the one sheet that spends its safe-area inset on content**
  (Jan's call, 2026-08-10). `.modal-panel.stock-detail-panel > .modal-body` drops the
  `var(--safe-bottom)` reservation so the chart/fundamentals/news reach the physical
  bottom edge; every other sheet keeps it because its pinned action row has to stay
  clear of the home indicator. `verify-modals.mjs` §6 asserts **both sides** of that
  asymmetry — dropping the inset app-wide would pass half the section and fail the other.
- **"N of M" on the Holdings summary is NOT a fetch counter, and a blank Today cell was not a
  render bug.** `computeMarketSummary`'s denominator (`dayPriced`) counts holdings with a finite
  price; the numerator (`dayCounted`) additionally demands `prevClose > 0` + `quoteTradedToday` +
  `sessionDay === today`. So "17 of 18" means **all 18 are priced** and one cannot be anchored to
  today's session — a completely different bug from "the price won't load", which is what it looks
  like, because `HoldingRow` used to render that cell as literally `null` (it now renders the
  `.holding-day-empty` dash in both modes, not just pre-market). Three unrelated faults produce
  that one screen and **nothing distinguished them**: `fetchQuoteBatch` keeps failures out of
  `results` and a `fetchQuote` resolving `null` logs nothing; `mergePrices` is a shallow merge, so
  a missed symbol keeps rendering its last stored quote at a believable price; `failStreak` resets
  to 0 whenever *any* symbol lands, so the "feed unreachable" toast can never fire on a partial
  sweep; and `guardBatch` read only `.quote`, discarding `guardQuote`'s `rejected` verdict, so a
  symbol the plausibility gate had frozen was invisible too. **Settings -> Diagnostics -> Price
  feed** now answers it in one tap (`PBModals.priceFeedRows`, pure, pinned by
  `price-feed-rows.test.mjs`): read `src` first (`stooq`/`morningstar` means end-of-day *by
  construction*, not broken), then `day` (the quote's own session vs the market's today), then the
  `MISSED SWEEP` / `HELD` flags. The Yahoo symbol is printed **encoded** on purpose — a doubled
  suffix or a stray character is the thing you are looking for. It stays quiet before the bell,
  where the today-gate is vacuously false for every holding and a row would carry no information.
- **`looksLikeProxyError`'s generic `"error":` test matched Yahoo's OWN not-found envelope.**
  `{"chart":{"result":null,"error":{...}}}` is an *answer*, not a proxy fault, but it read as one —
  so a ticker Yahoo simply does not have burned **all six proxies, twice per sweep** (main pass +
  `fetchQuoteBatch`'s retry). ~12 wasted round-trips per poll for one dead symbol, against the same
  shared free proxies everything else needs: that is how ONE unresolvable holding starts costing
  the others their quotes. The `{"chart"|"quoteSummary"|"finance":` guard now returns the body and
  lets the parsers reject it. Related: the retry pass now **always** cache-busts (it inherited the
  auto-poll's no-bust and re-requested a byte-identical url, so a proxy-cached failure was served
  right back — a retry that cannot see past the cache is not a retry).
- **`yahooSymbol` doubled an exchange suffix that was already there.** Only CRYPTO had an
  idempotency guard; JSE/TFSA/LSE/ASX/FRA/PAR/AMS concatenated blindly, so a position stored as
  `SOL.JO` asked Yahoo for `SOL.JO.JO` and Stooq for `sol.jo.jo` — both nothing. The symbol then
  never updates again while still rendering its last stored quote, i.e. priced (in the denominator)
  but a session behind (never in the numerator), forever. Reachable in one tap: the Add-Holding
  modal saves the **raw typed text** when live verification fails and the user force-adds. Those
  branches now also `encodeURIComponent` like the US/CRYPTO ones.
- **The Rotation tab aggregates ONE session, chosen by quoted cap (2026-10-31 audit).** Its
  snapshot sums ~30-150 light quotes fetched separately through shared proxies, and some always
  come back a session behind (cached proxy reply, lagging daily series, halted name). They used to
  be blended straight into "today": one stale +10% SAP turned a true **+1.00%** DAX day into
  **~+2.29%**, and every flow and verdict inherited it. `fetchQuoteLight` now returns
  `sessionDay` (it computed and discarded it) and `changePct: null` when there is no previous
  close (it returned **0**, i.e. "unchanged", into breadth and the cap-weighted move);
  `PBCore.aggregateSectorSnapshot` keeps only the session holding the most quoted cap (ties ->
  newer; `null` sessionDay passes) and reports the rest as `offSession`. Plurality, not "newest
  wins", so one odd quote can't flip the whole snapshot. Also: a THIN sector can no longer anchor
  a 'rotation' verdict (one stock is not a sector), and `rankMovers` breaks ties in reverse order
  at the worst end — first-seen at both ends put a tied ticker on both the best AND worst list.
- **`verify-modals.mjs`'s stock-detail section had never once opened the card.** Its row
  selector was a `[class*="holding"]` union, which matches the `.holdings-summary`
  container first; the section printed `(no stock detail)` and, having no assertion behind
  it, read as green for its whole life. Fixed to `.holding-row`. A `console.log`-only
  "check" in a browser harness is not a check.
- **The free CORS proxies are (nearly) all dead, so prices go through Jan's own Worker
  (2026-12-11).** Measured: corsmirror returns its own 404 page for every URL, cors.lol
  401 `api_key_required`, corsproxy.io 403 `keyless_legacy_url`, codetabs 521,
  allorigins-raw timed out 3/3, allorigins-get answers ~1 call in 5 (the rest time out
  at 8 s). Stooq answers a JavaScript browser check, never a CSV. That ladder is why
  "prices take a long time": modelled on the real `pb-data.js`, 40 symbols took ~348 s
  and 815 requests and still left 11 unpriced. `backend/worker.js` `GET /proxy?url=` is
  now the first rung whenever a Worker URL is known (Settings -> Connections -> Price
  server, else the push server URL). **The public ladder was replaced wholesale on
  2026-12-12**: allorigins.win went to 500/timeouts and codetabs stayed 521, so 15 other
  keyless proxies were probed with the Pages origin. Only four returned a Yahoo chart
  WITH `Access-Control-Allow-Origin`: allorigins.hexlet.app (`/raw`, `/get`), the
  `cors-get-proxy.sirjosh.workers.dev` Worker and `r.jina.ai`. All four went 96/96 at
  8-way concurrency. The ladder is hexlet-raw > sirjosh > hexlet-get > jina. jina wraps
  the body in a `Markdown Content:` header, which its `unwrap` strips. sirjosh is one
  person's free Worker with a daily cap. **Re-probe before trusting any free proxy for
  long**: this list has died twice in two days. FX and sw.js use only the two raw-body ones.
  Three things are load-bearing. (1) `EDGE_HOSTS` exists twice (worker allowlist,
  client routing) and `data-edge.test.mjs` pins them equal. (2) An edge that ANSWERED
  is healthy even when the upstream refused: Yahoo's 429 envelope or Stooq's bot wall
  falls through to the public ladder without cooling the edge, and only an edge that
  doesn't answer (down, or an old Worker with no `/proxy`) cools to the back. (3) The
  Worker relays the upstream status in `X-Upstream-Status` and always answers 200, so
  a relayed Yahoo 404 envelope is an answer and stops the ladder. **The Worker does
  not auto-deploy**: until Jan runs `wrangler deploy` and connects it, the app is on
  the public fallback and is still slow. That is the expected state, not a bug in this code.
- **workerd THROWS on `fetch(url, { cache: 'no-store' })` at this
  `compatibility_date` (2024-11-01)** -- "The 'cache' field on 'RequestInitializerDict'
  is not implemented". Node and browsers accept it, so every node suite passed while
  the Worker's alert cron, which set it on every quote fetch, could never get a price.
  It would never have fired a background alert. Measured by bundling with
  `wrangler deploy --dry-run` and running the bundle in Miniflare.
  `worker-edge.test.mjs` source-guards worker.js against any `cache:` field and runs
  the cron against a fetch that throws on one. A Node pass is not evidence for workerd.
- **The US trades OVERNIGHT now (since Sun 6 Dec 2026): 21:00 -> 04:00 ET, Sun-Thu
  evenings** (NYSE Arca / Nasdaq), i.e. 04:00-11:00 SAST in winter. It is
  `marketSession(...).phase === 'overnight'`, deliberately NOT `'open'`, so every
  `phase === 'open'` gate, `marketOpen` (the Worker cron, the poll cadence) and the day
  move are unchanged, and a row reads "At close" with an **Overnight** chip beside it.
  `SESSIONS.US.overnight.since` date-gates it, so older timestamps classify as they did
  at the time. Yahoo's 1m chart has **no overnight bars** (the last is 19:59 ET), but
  `meta.fulldayPrice` moves live overnight and is on the daily (1d/5d) response.
  `PBCore.deriveOvernightExt` measures it against the **last regular close**, never
  against Yahoo's `fulldayChange`, which is vs the day BEFORE and folds the whole
  regular day in (AAPL read -3.24% where the overnight move was -0.17%). Such a
  quote costs one request, because the 1m call is skipped. Overnight quotes are no
  longer "settled", and `quoteOvernightFresh` throttles them to one poll per ~5 min.
  Its 30 s slack matters: with nothing else open the poll itself ticks every 5 min,
  and a bare `< 5 min` skipped every other tick. No holiday calendar, same as
  everywhere else. On a night with no session, `fulldayPrice` sits at the after-hours
  print and the chip shows the after-hours move labelled "Overnight".
  `overnight-session.test.mjs` pins all of it.
- **The Calculator tab's history is Yahoo's, and Yahoo's history has traps (2026-12-18).**
  All of them were measured on real payloads and are pinned in `backtest.test.mjs`
  against trimmed copies in `backend/test/fixtures/backtest/`; the engine is the
  "Investment calculator" section of `pb-core.js`. (1) Closes AND dividends arrive
  **split-adjusted** (AAPL's 2019 dividend reads 0.1925 = 0.77/4), so share counts come
  out in today's shares and a split needs no arithmetic; only a split Yahoo did NOT
  adjust (a raw jump matching the ratio at the split date) is rescaled. (2) **Bogus
  split records** exist: NPN.JO has a "5000:1" on 2023-09-13 its prices never
  reflected; ratios outside 1/50..50 are ignored. (3) **One-bar unit glitches**:
  SBK.JO and STX40.JO each have a 2025-04-25 bar in rand, not cents (x0.01, back the
  next day); a short off-level run that comes straight back is dropped. (4) **Duplicated
  dividends**: STX40.JO lists most 2014-2024 distributions 2-3 times (105 raw entries
  in 15 years for a quarterly payer); isolated equal-amount clusters spanning <= 35 days
  collapse to their earliest date, and O's genuine equal monthly payments are not
  touched. (5) **`adjclose` is WRONG for JSE listings**: SBK 2023-26 reads 1.675x vs a
  1.671x price ratio, i.e. almost no dividends, against a true total return of 2.20x
  (it is right to 0.001% for NVDA). Total return is rebuilt from close + dividends;
  never read `adjclose`. (6) JSE dividends are in **cents** like JSE prices (one
  `centDivisor` for both). (7) **Calendar-year dividend sums invent cuts**: O's ex-dates
  drifted from month-end to month-start in 2024 (11 payments in 2024, 13 in 2025), so
  the dividend record uses a run rate (the last N payments before each year end, N
  inferred from the median gap). The engine refuses a bad plan with `{ ok: false,
  reason }`, never `code`: `describe-outcome.test.mjs` holds every `code:` in a runtime
  file to having toast copy, and these are inline messages, not toasts.

- **Typed amounts keep their commas; only % boxes use `sanitizeDecimalInput` (2026-12-22).** Every
  amount box used to turn commas into dots per keystroke, so `1,234.56` was saved as 1.23456. Amount
  boxes now use `PBCore.cleanAmountInput` + `parseDecimal` on save, with `AmountHint` under them:
  `1,500` is read as 1500 and offers `1.500`, because a comma-only keypad has no other way to type
  three decimals. In a % box a comma is always a decimal. A new amount box needs both halves;
  `typed-amounts.test.mjs` counts them.
- **One listing is one holding.** Edit, sale and the startup fold go through
  `PBCore.applyPositionEdit` / `applySale` / `mergeDuplicatePositions`. Rows with costs in different
  currencies and no FX rate stay separate, never averaged. `one-holding.test.mjs`.
- **A toast in the DOM is not a toast on screen.** Fired alerts were silent for three separate reasons:
  the service worker accepted the message without permission to show it; `.toast` (z 100) sat behind the
  elevated alert popup (110); and a second toast reused the first one's element, inheriting its CSS
  fade-out at opacity 0. Check opacity and layering, not presence. `alert-delivery.test.mjs`.
- **`MACRO` indicators cannot be checked in the background** (`PBCore.backgroundCheckable`): on Yahoo
  `FNG` is a leveraged ETF at ~$3, not Fear & Greed. The Worker and sw.js skip them; the app checks
  them while it is open and says so.
- **"Hide values" covers every figure that says how much you own**, not just totals: rows, share counts,
  deposits, trades, the TFSA room, the allocation popup. Percentages, prices and average cost stay
  readable. A new screen that prints such an amount must read `valueHidden` and add `val-blur` (or
  `hsum-blur-inline`). `hide-values.test.mjs`.
- **Print a unit price with `PBCore.fmtPrice` (box: `priceInputValue`), a sum of money with `fmt`/`fmtCcy`.**
  Two decimals turned SHIB into $0.00, and Buy pre-filled that. Share counts: `fmtQty`. `prices-and-symbols.test.mjs`.
- **Some coins have a numbered Yahoo symbol** (`CRYPTO_YAHOO` in pb-core: UNI is `UNI7083-USD`; the bare one has no
  price). Check a new coin suggestion by name AND price: a bare symbol can be another coin with a price of its own (ARB, TON). US classes are written `BRK-B` (`usClassTicker`).
- **Market caps come from TradingView's screener, in dollars** (`PBData.fetchMarketCap`): Yahoo stopped sending them.
  It needs no proxy, but the body must stay a plain string (a JSON content type is refused). `marketCapPrice` guards
  against another company under the same ticker. Shares x price is only the fallback: one US ADR can be 2, 5 or 10
  shares, so don't loosen `sharesTimesPrice`. `market-cap.test.mjs`.
- **Splits are offered, never applied.** `PBCore.pendingSplit` + `SplitNotice`; the answer is `splitsSeen` on the
  holding. Records cached in `pb.splitEvents.v1` (in `BACKUP_SKIP`).
- **Overall Return = holdings + cash from sales - contributions.** Every buy made while sale cash is unspent asks where
  the money came from: `fromSales` on the buy (0 = new money, missing = never asked). A TFSA buy is logged as a deposit
  only for the new part. Withdrawals use the cash first. Sales store `costBasis` for Realised Profit. Rules:
  `docs/superpowers/specs/2026-12-22-sale-cash-design.md`; `sale-cash.test.mjs`.
- **Never print Overall Return without `PBCore.recordGap`.** A deposit not logged, or a buy after a sale not answered, reads as
  pure profit, which can be more than the whole portfolio. Level 'bad' hides the figure and puts the graph on `sharesOnly`. TFSA deposits count
  too, through `tfsaContributions`: use the Dashboard's `allContribs`, not raw `contributions`, for any return.
  Rules: `docs/superpowers/specs/2026-12-22-records-add-up-design.md`; `records-gap.test.mjs`.
- **Undoing a sale (`PBCore.undoSale`) must equal never having recorded it**, for the holding AND every later sale's cost.
  A sale stores `soldFrom` + `removed` for that; anything new that takes shares off a holding must store them too.
  `undo-sale.test.mjs` replays thousands of random books. **`undoBuy` is the same for a buy** (`boughtInto` on the buy, `buyId`
  on its TFSA deposit; anything new that adds shares must store them), with one more duty: people repair a wrong buy by editing
  or deleting the holding, so it only takes shares off when they are still in it, and asks when it can't tell. `undo-buy.test.mjs`.
- **A foreign deposit dated before today is stored with `fxRateAtContrib: null`** until an effect finds that day's
  rate; never fill it with today's.
- **The live Worker says how old it is.** `/health` returns `PBCore.WORKER_VERSION`; Settings -> Connections compares.
  Raise the number with any change to what the Worker does.
- **An import must never drop a trade silently.** A buy the Easy Equities reader cannot make out is returned with `shares: null`,
  and the review asks for it. A whole-number quantity counts only if the cash amount confirms it (OCR loses decimal points).
- **`PriceChart` min/max are the AXIS** (they stretch to the previous close); High / Low read `high`/`low`. `view-figures.test.mjs`.
- **Yahoo ignores `interval` on `range=max`**: it sends one price a quarter for US shares and one a month for JSE and
  crypto. The growth chart ran on that until 2026-12-22. For daily history use `period1`/`period2`
  (`PBData.fetchDailyCloses`, `fetchDailyRates`, `fetchBacktestSeries`).
- **Growth chart = `PBCore.growthSeries`**: shares held that day x that day's close x that day's exchange rate, plus cash
  from sales. Its "All" profit must equal Overall Return. Share counts come from the transactions, worked back from what
  is held now. Rules: `docs/superpowers/specs/2026-12-22-growth-chart-design.md`; `growth-chart.test.mjs`.
- **The growth chart's past prices are kept on the phone (`pb.dailyCloses.v1`), and only the last 30 days are asked for again**, once a day,
  after the price sweep (`PBStore.afterPrices`). Before, every opening fetched years of them: 10 s and 6 MB. The parts: `dailySeries` / `keptDaily`
  (pb-data.js), `dailyDue` / `joinDaily` / `packDaily` (pb-core.js). Closes are in today's shares, so a split restates every kept one: the
  overlap must agree, or all of it is asked for again. It is only a cache: `putRaw` (app.js) drops it before a trade fails to save. A test that
  feeds the chart replaces `PBData.fetchDaily`, not `fetchDailyCloses`. Rules: `docs/superpowers/specs/2026-12-23-kept-prices-design.md`; `kept-prices.test.mjs`.
- **"Without new deposits" on that chart freezes the portfolio** on the first day shown (`growthSeries({ freeze })`): the
  shares and sale cash held then, priced forward. Later buys AND sells are ignored, by Jan's choice. "Your buys and sells
  since" is counted from the trades, never from deposits, or money not yet spent would read as a trading loss.
- **New Dashboard UI uses the `--t-*` text styles and the rows `switchRow` / `linkRow` / `moneyRow`** (pb-views.js, `.opt-*`
  in styles.css). Match THIS app's density (rows 13px, notes 12px, one 28px figure on the screen: the total), not a style
  guide's default: Apple's 15/17/28px here got "comically large" back from Jan. Gaps are 4/8/12/16/24, tap areas at least
  44px (small controls get an invisible `::after`), and coloured text uses `--link` / `--warn` because `--brand` and
  `--amber` are too faint as small text. Judge it on a screenshot of the WHOLE phone screen, never a cropped card.
  `growth-ui.test.mjs` checks all of it, contrast included.
- **Touch on the growth graph is `useGraphTouch`: native non-passive touch events on `.growth-plot`, the box AROUND the drawing.** Not pointer
  events (the browser starts scrolling halfway and cancels both fingers), and never on the svg: a finger that lands on a line or dot is that
  element's, and its later events are lost once React redraws it. A one-finger test misses that; test two, started on top of a mark, and with
  the fingers lifted one after the other. Marks live in their own `.growth-marks` svg so a move never redraws the lines. `growth-chart.test.mjs` T.
- **The stock card's chart (`PriceChart`) uses the same `useGraphTouch`**, on `.chart-wrap`. Its line (`PriceLines`, from `priceChartPlot`) is drawn
  once; the marks are their own `.chart-marks` svg, across in percent and down in pixels, or the stretched 600-wide drawing squashes the dots.
  Its readout changes ends only when the line reaches it (`held.low`): decided by the chart's middle, it flipped all along a line that ran there.
  `view-figures.test.mjs`.
- **The strip along the top is `useRibbonMotion` (app.js), and left alone it is ONE endless `element.animate()`, never a script moving it each frame.**
  Prices landing keep the page busy, and a scripted strip stood still each time (measured on the screen: 0 px in 700 ms, now 18). A finger takes it
  over where it is; let go, the glide back to its own pace is the browser's too, one animation worked out beforehand (Chrome runs two at once on one
  element by script, so never lay one over another). Check it on screenshots while the page is kept busy, not in the DOM. Test it with every touch move reported from the first pixel, as
  iOS does: desktop Chrome holds back the first 15 px. `ribbon-motion.test.mjs`.
- **Nothing is drawn under a finger while prices land** (`createCalm` in pb-store.js): `mergePrices` changes the store at once and tells React when the
  finger is off (8 s at most). Anything heavy that finishes by itself goes through `PBStore.whenCalm(fn)`, as the growth chart's history does.
  The strip was laggy only while the app opened, and that was why. `store.test.mjs`.
- **Test opening with answers of the size Yahoo really sends** (a daily history is 53 KB and 480 days, per holding, from two hosts): with 5-day
  stand-ins opening looked perfect here while it stuttered on the phone. Safari's whole engine runs here too: `apt-get install webkit2gtk-driver xvfb`.
- **"Laggy" is usually the page being busy, not the thing under the finger. Measure with a full book and prices coming in (60 holdings, the refresh
  button pressed), never on a quiet page.** The strip and the stock chart were rebuilt first and still felt laggy: every US price held the page up for
  30 ms in Safari's engine, because each of its up to 960 one-minute bars got its own `Intl.DateTimeFormat`. Readers are kept in `zoneReader`
  (pb-core.js); never make one inside a loop. Bun (`npm pack @oven/bun-linux-x64-baseline`) is Safari's engine and runs here, so it can be timed.
- **No `backdrop-filter` over the whole screen on a phone.** Something always moves behind a sheet (the strip), so the blur is redone every frame:
  the stock chart ran at 41 frames a second, 60 without it. `.modal-backdrop` only dims below 640px. `view-figures.test.mjs`, `day-move.test.mjs`.
- **A history Yahoo does not have (`none: true` -> `series.gone`) is not one that didn't load (`missing`).** Only the second gets "Try again".
- **Boxes in one part of the Growth Tracker get their gap from `.growth-stat > * + *`**, never a rule per pair: the pair nobody thought of
  ("Check your records" under the list) sat at 0px. A long list of trades or deposits gets `listFilter` (pb-views.js); a report's own buys
  are left out of "Buys after a sale", since the report already says what paid for them. `growth-ui.test.mjs`, `view-figures.test.mjs`.
- **A new Dashboard sheet is `Sheet` (pb-views.js), never a hand-built `.modal`**: it holds the swipe-down-to-close and the page lock.
  Three hand-built ones had neither, so on the iPhone the swipe scrolled the page behind. `growth-ui.test.mjs`, `verify-modals.mjs` §8.
- **Never let iOS draw a date box you care about**: it puts the text at the top edge. `.growth-date` prints the date itself
  and lays the real input over it, invisible.
- **The transaction log's prices are not proof of what was paid.** Rand coins bought before 22 Dec 2026 have no `currency`
  (R1,800 reads as $1,800), and a cost can be corrected on the holding only. `growthSeries` settles each buy against that
  day's close and the holding's cost (`settleSteps`), so without deposits its profit is unrealised + realised;
  `fillCoinCurrency` repairs the coins in the log itself at startup. `growth-chart.test.mjs` M.
- **Yahoo's JSE history can change unit part-way.** Some listings' closes are in rand up to a day (2026-05-18 for EASYBF,
  June for FNBWDM) and in cents after it, under one `ZAc` tag, so older prices came out 100x too small. `btRepairUnits` walks
  back from the live price and scales each stretch; `quality.unitBars` counts them. Dividends are in cents throughout.
- **Easy Equities trading statements (.xlsx, or the same saved as CSV)** go through `parseEeStatement` -> `buildEeBook` ->
  `matchEeListing` -> `planEeImport` (pb-import.js) and `StatementReview` (pb-modals.js). Rules:
  `docs/superpowers/specs/2026-12-22-ee-statement-import-design.md`; `ee-statement.test.mjs`. Fields it adds, which other
  code must respect: `source: 'ee'` + `ref`; `splitDay` on a trade (already in that day's share count, never adjust it for an
  earlier split again); `inDeposits` on a TFSA deposit (counts for the yearly limit, not for any return); `saleCashUsed` on a
  withdrawal. A share is matched by whether the price paid fits its closes, not by name.
- **Easy Equities has a second export, "Transaction history"** (date, comment, amount; no account, trade numbers or holdings).
  `_eesHistory` gives it the statement's shape. Each day comes from ONE report (`_eesJoin`: statement first), so overlapping files never
  count twice, and importing them again in any order gives the same records. Keep it so: `ee-statement.test.mjs` H8-H21.
- **Dividends and costs are shown, never added to a return** (`pb.moneyLines.v1` + `costs` on a trade; `PBCore.incomeSummary` / `costSummary`). Overall
  Return already has them, through the shares a dividend bought and a fee didn't. Shares paid instead of a dividend count at that day's close
  (`worth`). Anything that removes a trade paid that way must remove its line too. `dividends-costs.test.mjs`.
- **Reports adding up is not the book adding up.** What was in the app before an import and no report has (`PBCore.outsideReports`: sold shares
  too, not just held ones) is checked and asked about by `PBCore.reviewRecords`, in the import review and in the Dashboard's
  `RecordsSheet`, with the same rows (`useRecords` + `RecordRows`, pb-views.js). Anything that merges into an existing book goes through it, and is
  tested on a book with old sales in it. `buyKey` on a deposit = logged for a buy no report has. Rules 10-19 of
  `docs/superpowers/specs/2026-12-22-records-add-up-design.md`; `records-gap.test.mjs` E.
- **A buy "paid from a sale" is only as good as that sale.** Anything that adds, removes or replaces sales must run `PBCore.settleSaleCash`
  after it, or the buy's money comes from nowhere and reads as profit (it did, with every check green). `records-gap.test.mjs` H.
- **Never add up the transaction log's prices.** "Count as deposits" did, and logged over a billion rand on Jan's phone: a mistyped price
  stays in the log after the holding is corrected, and so does a buy whose holding was deleted. What outside shares cost is
  `PBCore.outsideBuys` (the holding's cost + the sales' cost, which is what Unrealised and Realised profit go by). `atCost` on a logged
  deposit = made that way; `repairLoggedDeposits` redoes older ones at startup. Test money code on a log that is WRONG
  (x100, x0.01, the total as the price, x18, a deleted holding), never only on clean books. `records-gap.test.mjs` G.
- **A share added under the wrong market is a repeat, and its money can add up perfectly** (a dollar cost read as euros, then sold to get rid
  of it: profit from nowhere). `outsideReports` finds it by ticker, count and cost (`twin.held`); `ownShares` = the user said it is their own.
- **A logged deposit (`buyKey`/`buyId`) belongs to ONE buy**: undo and "take it out" remove it with that buy. Never spread missing money over
  "the newest buys". `unfunded` pays each buy from its own first; anything that changes a buy's need goes through `relogDeposits`.
  Compared with the old rule on 16,000 random books: same totals. `records-gap.test.mjs` E18-E22, P1-P6.
- **A withdrawal must say what it took the moment it is logged** (`settleCash` in app.js -> `settleSaleCash`), and again when its day's rate
  arrives (`withDayRate`). Left open it guessed a pot in alphabetical order, took pounds the reports spend a month later, and that money
  was counted twice until the next launch. Marked crypto, it is coin money first. `records-gap.test.mjs` W.
- **Only a report may change what paid for a report's buys.** Undoing a typed-in sale lowered them (`unspendSale`), and nothing flagged it:
  uninvested cash in the accounts hid the gap. An import always writes `fromSales` on a priced buy, so one without it means that happened
  (`restoreReportBuys`). A gap check with slack in it cannot prove a book is right; replaying the reports next to it can.
- **A holding deleted and added again leaves its first buy in the log**, and the graph works back through every buy, so the holding read as
  worth nothing until the day of the wrong entry. `dropDeletedBuys` takes it out at startup, only when the share count proves it. `records-gap.test.mjs` X.
- **Coins bought in rand are sold in rand.** The old sell form booked dollars, whose rand value then moved every day (`dollarSales`).
- **Forex gain = `PBCore.forexGain`**: cost at today's rate less cost at the rate on each buy's day, only for shares paid for in another
  currency than the one shown. The old one measured against the dollar whatever was shown: in rand it left out every US share and
  showed a loss on every rand one. Live rates are Yahoo's, every 5 minutes (`PBData.fetchLiveRates`); open.er-api.com changes once a
  day and is only the fallback. Yahoo names the pound `GBP=X` one minute and `USDGBP=X` the next. `forex-gain.test.mjs`.
- **A coin trade without `currency` may be in rand.** `settleCoinCurrency` tells by the coin's price that day; new ones always store it.
- **Anything that waits uses `waiting('key')` (pb-views.js; `'lg'` in an empty box), `busyLabel(text)` in a button.** The words sit in
  `LOADING_WORDS`; the first line must be the plain one. A price not here yet is `PriceWait`, which ends as a dash after 15 s: only show a
  wait that is sure to end. The bars slide inside their slots (`transform` only), so they keep moving while the page is busy. It is the
  Playbook logo on purpose, not Claude's star. The opening screen (`#pb-splash`) is the same mark, spelled out in index.html; the
  light over its name is a veil that slides (`pb-shine`), because a text gradient (`.load-words`) stands still while scripts run. `loading.test.mjs` fails on a bare "Loading...".
- **A card fee on a TFSA deposit is money put in, but not towards the yearly limit.** The log keeps the net amount (`amount`, with `fee`); only
  `PBCore.tfsaContributions` adds the fee, so read any return through it and any limit from the log. `cardFee` finds it in the note of older imports.
- **A scanned confirmation's fees are `costs` on the buy, never in its price** (`_eeNoteCosts`, `_eeFeeRows`). What such a buy took out of the
  account is `PBCore.buyCost(t)`: use that, not shares x price, wherever a deposit or sale money pays for a buy. For a report's buy and a coin
  it is just the price. `ee-ocr-parse.test.mjs`, `dividends-costs.test.mjs`.
- **A holding's sector: what the user chose (`pb.sectorWeights.v1`) > the app's lists > the lookup > the name** (`DATA.resolveSector`). Never save one the
  app worked out as if it were chosen: that is how wrong labels got stuck. `pb.sectorCache.v1` is only a cache (`kind` = looked up; no `kind` = from
  before v160). Sectors are Yahoo's, so Naspers and Prosus are Consumer Cyclical. A correction goes in `_correctSectors`, which also keeps what it was before.
- **A fund gets the split of its index** (`DATA.fundSplit`; `FUND_SPLITS`, `FUND_TICKERS`, `FUND_NAME_RULES` in pb-content.js, "~" = near match).
  `node tools/build-fund-splits.mjs --write` renews the worked-out ones, `--check` every ticker. No South African index or the ASX 200 that way: Rio or BHP
  would count at their whole size. Rules: `docs/superpowers/specs/2026-12-23-fund-sector-splits-design.md`; `fund-sectors.test.mjs`.
- **Never commit a real statement, or a table of names taken from one.** The repo is public. Invent test data. That goes for the text of a
  screenshot too: account number, name, and the trades themselves. `no-private-data.test.mjs` looks for the usual kinds. Commit as
  `noreply@anthropic.com` or a `users.noreply.github.com` address, never with a personal email.
- **A logo is looked up with the NAME too: `logoFor(ticker, market, name)`** (`LogoMark` takes `name`). It is how a unit trust or a brand-new ETF gets
  its fund house's mark, so a new screen must pass it. The list is packed (`LOGO_PACK` in pb-content.js, written by `tools/build-logos.mjs`): never
  edit it by hand. A coin can be stored under Yahoo's numbered code (`TAO22974`): give it a line in `CANONICAL_ART`. Look at every new picture yourself: a wrong company's logo passes most checks. `logo-funds.test.mjs`, LOGOS_STATUS.md Rev 6.
- **Two colour themes: Shrine Vermilion is Dark plus `data-palette` on `<html>`, Kyoto Moss is Light plus it** (`pb.theme.v2` = `shrine` / `moss`; Moss was dark for one
  day and Jan did not like it). Never test for a theme by name, and never write a colour into a rule: use the tokens at the top of styles.css, by role. `--blue` is the accent as a FILL, whatever its colour;
  as text it is `--accent-ink`, and text on it is `--on-accent` (cream in Moss). The day chips are `--fill-up` / `--fill-down`. A new token with a plain colour in
  Dark or Light needs a value in the theme that lies on it. Colours drawn by script (donut, heatmap) are in `APP_THEMES` (pb-content.js). Vermilion is near a loss and moss near
  a gain, so both themes move those two away from it. `themes.test.mjs` measures it; rules: `docs/superpowers/specs/2026-12-23-colour-themes-design.md`.
- **Style is a setting apart from the theme: Modern (the default) or Classic, with any of the four** (`pb.look.v1`, `data-look` on `<html>`, set before the first paint). Classic is
  every shared rule as it stands; Modern is the block "The Modern style" in styles.css, laid over it, and names no colour of its own. So a shared rule writes `var(--r-m, 10px)`, never a bare
  `10px`, and `var(--caps, uppercase)` / `var(--track, 0.1em)`, or Modern falls back to the old look there; and look at any new screen in BOTH, in a dark and a light theme. In Modern a frame
  means "press me" and a colour means up, down or careful. A theme brings `--band` for it. The graph's line is `--graph`, not `--brand`: the full vermilion was too bright that long.
  Why, with sources: `docs/superpowers/specs/2026-12-23-modern-style-design.md`; `themes.test.mjs`.
- **iOS 26 paints the strip behind the clock from the PAGE's background, not from `theme-color`, and does not look again when the theme changes.** Others
  report it does when a layer at the top edge comes or goes, so app.js puts a `.clock-strip` there for 0.4 s. The colours were measured on Jan's screenshots; the fix itself can only be checked on his phone.
- **Blur only the figure, never a box as wide as the card**: on Jan's iPhone the total had a purple line across it, right along the top edge of such a box.
- **Index lists and the macro calendar go stale by themselves.** `BUILTIN_MACRO` (pb-content.js) needs the
  next year's dates each autumn; `content.test.mjs` goes red when under 45 days are left. Tickers in
  `HEATMAPS` get renamed or delisted: a frozen price (last trade weeks ago) is the same fault as a blank
  tile. `index-lists.test.mjs` pins the known dead ones.

## Current state (2026-07-26)

> ## ✅ THE REFACTOR IS COMPLETE. **Phase 5 is CLOSED — do not implement it.**
>
> Phases 0-4 are done and verified; **Phase 5 (IndexedDB) was closed 2026-07-26 by Jan's decision
> (Option A, resolved by evidence)** — measurement showed no size ceiling (**261 KB = 5.1%** of the
> 5 MB budget) and that ITP evicts IndexedDB too, so the swap fixes nothing it was proposed for.
> **No Phase 5 code was ever written and none should be.** If a doc or a memory tells you to start
> it, that doc is stale — the evidence is in
> `docs/superpowers/specs/2026-07-25-phase-5-indexeddb-storage-design.md`, and the bar for
> reopening is that spec's appendix footprint script reporting >~1 MB on Jan's real device.
>
> **➡️ The next phase is [SECURITY_ROADMAP.md](SECURITY_ROADMAP.md)** — now unblocked (its Phase 5
> storage prerequisite was rewritten; Roadmap Phase 3 owns that work and it reduces to quota
> handling + diagnostics). Residual small items live in [GAPS.md](GAPS.md).

Refactor Phases 0-3 complete. **Phase 4 view/modal extraction is COMPLETE — the `window.PBApp` bridge has
reached its floor (38 members)** as of **inc-35**, and inc-36 **verified that floor member-by-member**
(the previous three increments each corrected an unverified "floor reached" claim; this one enumerated all
38 and counted real callers — it holds). **It is 37 since 2026-09-08**: removing the Thesis tab took
`THESIS_SNAPSHOT` (OverviewView's only reader) with it. That is a tab removal, not a floor correction —
the other 37 are unchanged and still at their audited floor. **38 again since 2026-12-11**: `useStockSearch`
(the watchlist's search-any-stock, an impure `DATA`+network reader) joined it — a product
addition, not a floor correction. **37 since 2026-12-23**: `computeFxSnapshot` became `PBCore.forexGain`. The living roadmap a fresh chat should read is
**[docs/superpowers/REFACTOR_STATUS.md](docs/superpowers/REFACTOR_STATUS.md)**. `pb-views.js` holds the
**7** tab views (11 until the New picks / Hedges / Rules / Thesis tabs were removed 2026-09-08) + the
Heatmap cluster + the growth-chart cluster; `pb-modals.js` holds all 11 modals (incl. the
three rule-#3 money modals) + the detail/settings subtrees + `SectorWeightRows` + `useSwipeDownToClose` +
`fetchSectorTrend`. Every bridge member is genuinely shared across both buckets, consumed by the root `App`,
or an impure/anchored reader coupled to `DATA`/root infra.

**inc-36** then closed **GAPS #7** by moving the FX providers (`fetchFxRates`/`fetchHistoricalFx` +
`FX_PROXIES` + `HISTORICAL_FX_CACHE`) into `pb-data.js` — **app.js now contains no network code** (5037 ->
4999 lines). `DISPLAY_CURRENCIES` is injected via `PBData.configure` (pb-data is dual-mode and must never
read `PBContent`). A follow-up commit closed **GAPS #7's second half**: the FX readers now share the
app-wide `pLimit(8)` gate + in-flight de-dupe, but deliberately still do NOT call `fetchViaProxies` (that
path is proxy-only, hard-codes `no-store`, and returns text — the FX cache modes are load-bearing).
**inc-37** closed the **GAPS #9 interim task by correcting its premise**: the `pb.prices.v1` write was
**already debounced** (since the repo's first commit — both merge paths rode it, and `onBatch` fires once
per 8-symbol batch, so a sweep always collapsed to one `JSON.stringify`), so the stringify-per-merge perf
cost GAPS described never existed. The real defects were durability ones — no flush on hide/unmount (iOS
kills pending timers on a backgrounded PWA, losing the last sweep), no max-wait, and a stale-snapshot
capture — all three now fixed behind `PBStore.createWriteScheduler` in `pb-store.js`, with the 1200 ms
quiet period proven unchanged by a 7-scenario characterization matrix
(`backend/test/write-scheduler.test.mjs`, 36 tests; suite 29 -> 30). app.js 4999 -> 5025 lines.
`sw` `CACHE_NAME` = `playbook-shell-v91` (instrument logos, rev 2 —
see [docs/superpowers/LOGOS_STATUS.md](docs/superpowers/LOGOS_STATUS.md)).

**inc-38** spec'd **Phase 5** and stopped at the gate: it touches rule #5, so it needs Jan's sign-off
before any code, and none was written. Checking the premise first killed it —
`docs/superpowers/specs/2026-07-25-phase-5-indexeddb-storage-design.md` shows the app uses **261 KB =
5.1%** of the 5 MB localStorage budget (**812 KB / 15.9%** on a 5-year model), so there is **no size
ceiling**; Safari's ITP evicts **IndexedDB too** (and exempts installed PWAs), so the substrate swap
doesn't fix the eviction risk either; and the "seam already exists" claim is false — **three paths
bypass `LS`** (`gatherBackup` enumerates, `applyBackup` writes raw strings, `pb-data.js:142/154`) plus
`index.html:33/38`. The real problem is that `LS` is **synchronous and read at module-eval time** while
IDB is async. **Four options went to Jan; he chose Option A — close it. See the banner above.**
inc-38 also landed the pin Phase 5 needed under any option:
`backend/test/backup-roundtrip.test.mjs` (21 tests, suite 30 -> 31) tests the **real** `app.js` backup
block via a `vm` slice, closing GAPS #13's backup half — and it caught `verify-cloud-backup.mjs` having
drifted (7-key vs 9-key `BACKUP_SKIP`; the legacy-restore branch untested anywhere). Also corrected:
there are **44** `pb.*` keys, not 40 — `pb-views.js` owns 8 the schemas don't list.

**inc-39 closed the refactor.** Jan reviewed inc-38's measurements and **closed Phase 5 (Option A)**;
every doc that promised IndexedDB was corrected (`GAPS.md` #9, `PROJECT.md`, `REFACTOR_STATUS.md`, the
spec + plan, and the **four** `SECURITY_ROADMAP.md` references that treated refactor Phase 5 as the
canonical home for roadmap storage work — that roadmap would otherwise have started blocked on a phase
that will never run). It also cleared the last two unblocked GAPS items and took the **one** durable
action item out of the Phase 5 spec: `pb.tfsa.targets.v1` + `pb.tfsa.contribution.v1` were
user-entered planning data stored with the **view-local-UI idiom** (raw `usePersistedState`), riding
cloud backup only by accident of the `pb.` prefix rule — both now live in `PORTFOLIO_SCHEMA` beside
`tfsaDeposits`. **`PORTFOLIO_SCHEMA`, not `SETTINGS_SCHEMA`**: `setTargets` is called with an updater
function and only `setCollection` accepts one. The other six unschema'd `pb-views.js` keys are
genuinely view-local and correctly stay put. **Bridge unchanged (38)**; rule #5 proven by a
before/after render probe with an **identical digest** plus a write-path probe whose stored JSON is
byte-identical to the same probe on pristine code. `CACHE_NAME` -> **v89**.

inc-39 also closed the last two GAPS items. **#13**: `hot-topics-dates.test.mjs` (8 tests) pins the
`toISOString` day-roll trap in positive-offset zones (re-run in 3 zones via `TZ` re-spawn) and the
**DST** trap — `2026-03-08->09` is empirically a **23-hour** day, so `Math.floor` would render
tomorrow's earnings as "today"; `describe-outcome.test.mjs` (18 tests) adds a bidirectional
code<->case guard (a returned code with no `case` is a *silent missing toast*) and **found nothing
wrong** — 37/37, zero orphans. Suite **31 -> 33**. **#12**: the CDP "Execution context destroyed"
flake is **structural**, not luck (Chrome destroys the `about:blank` context when the harness URL
commits, and harnesses attach in exactly that window — pristine `verify-indicators` failed 3/3
here), and **the fix already existed** in `verify-refresh-behavior.mjs`, never propagated; it now
covers **16** harnesses (mount gate left untouched). `verify-indicators` Part B2 now seeds
`pb.ribbonItems.v1` before app.js evaluates (`Hero` takes only `onOpenDetail` — all three props it
was passed were ignored). The stale `verify-settings` scroll assertion was **unpassable in any
environment**: the scroller is `.modal-panel > .modal-body`, so querying `.modal-panel` made
overflow always 0 — and its partner assertion was passing vacuously.

**The pattern held to the very end: seven increments running, the written roadmap was wrong about
something load-bearing.** Phase 5's whole premise (inc-38), `PROJECT.md`'s Phase 4 status, GAPS
#12's "flake" (structural, and already fixed elsewhere in the repo), and GAPS #12(c)'s "one stale
assertion" (two — its partner was a false green). Every one was caught by a grep or a 30-line
script. **Measure the claim before building on it.**

## Fundamentals currency audit (2026-08-04)

Jan reported non-US market caps being wildly wrong (Naspers **$600B**, Datatec **$20B** — both
were the *rand* figure wearing a dollar sign). Root cause: a fundamentals object mixes a
**statement** currency and a **listing** currency, and the code carried **one** field for both.
`parseFundamentalsTimeseries` set it from the first `currencyCode` it met walking Yahoo's payload —
a statement row — so for the many JSE names that report in USD the card took its `nativeCode ===
'USD'` branch and skipped conversion entirely. It was never market-specific: a rand-*reporting*
JSE name (Shoprite) converted fine, and a US-listed EUR reporter was silently ~8% high the other
way. Fixed by splitting the field (`currency` + `marketCapCurrency`) and moving the valuation into
`PBCore.fundamentalsMoney` — see the gotcha above. Cached objects heal on their own: the
fundamentals TTL cache is `useState`-only, never persisted, and the helper falls back to the
market's currency.

The same sweep fixed, in the same pipeline: statement figures (revenue/EBITDA/FCF/EPS/NAV) labelled
with the **market's** symbol instead of the reporting one; quoteSummary's 52-week range and 50/200-day
averages left un-divided (100x on LSE/JSE); margins pairing a **TTM** numerator with a **fiscal-year**
denominator; `v(a) || v(b)` chains discarding a legitimate `0`; a NAV premium computed across two
currencies; analyst targets compared against the price without checking the target's currency (the S&P
Global pool quotes some JSE names in USD → a ~-95% "upside"); a P/E captioned "Q ended" off
`quarterlyMarketCap`'s **valuation** date; and `push()`'s sub-line silently dropped by the stats grid.
Dividend yield — which no keyless source carries any more — is now derived from the chart API's own
`events=div` payments (`PBCore.parseDividendEvents`, TTM sum ÷ price, so the pence/cents divisor
cancels). `CACHE_NAME` -> **v101**.

**The browser gate could not run for this change**: this container's egress policy 403s both
`query1.finance.yahoo.com` and `unpkg.com`, and every `verify-*.mjs` harness loads React from unpkg.
Substitute evidence: all 41 node suites green, `fundamentals-parse.test.mjs` grown 35 -> 103
assertions (including a `vm` render of the real `FundamentalsBlock`), plus an ad-hoc evaluation of all
10 shipped scripts in index.html order under browser stubs — 11 modals, 17 views, **38** bridge
members, i.e. the `window.PBApp` floor is unchanged. (Those counts are as of 2026-08-04; four views and
one bridge member went with the tab removal of 2026-09-08. The "gate could not run" claim is also stale
— see the Commands block: it runs here with a vendored-React patch, and it ran for that removal.)
