# Calculator tab: implementation record

**Spec:** [`docs/superpowers/specs/2026-12-18-calculator-tab-design.md`](../specs/2026-12-18-calculator-tab-design.md)

**Goal:** a Calculator tab that replays a monthly plan through a share's real price
and dividend history (splits, dividends tax, scrip, costs), saves calculations, and
reports the share's long-run record, with no new runtime file.

## Constraints honoured

- No JSX; no new runtime script (so no `index.html` / `SHELL_ASSETS` / `static.yml` /
  harness-shell edits); `sw.js` `CACHE_NAME` bumped v132 -> **v133**.
- `pb-views.js` (BOM + 2 NUL bytes) and `app.js` (BOM) were edited with byte-safe
  Python splices; new code is ASCII with `\uXXXX` escapes for glyphs.
- Rule 5: one new durable key, `pb.backtests.v1`, via `PORTFOLIO_SCHEMA` + `LS`; no
  existing key's format changed; `BACKUP_SKIP` untouched (still 9).
- Rule 6: all maths in `pb-core.js`; the view delegates (source-guarded).
- Mutator-outcome contract: the engine's refusals carry `{ ok: false, reason }`, not
  `code`. `describe-outcome.test.mjs` holds every `code:` in a runtime file to having
  toast copy, and these are inline messages, never toasts. (The first draft used
  `code` and that suite caught it.)

## Tasks

- [x] **Measure first.** Fetched real Yahoo charts (`events=div,split`) for AAPL,
      NVDA, O, NPN.JO, SBK.JO, STX40.JO, the index funds and USDZAR. Found the seven
      data traps listed in the spec before writing any code.
- [x] **Engine** (`pb-core.js`): `parseBacktestChart`, `normalizeBacktestPlan`,
      `backtestSchedule`, `backtestXirr`, `simulateBacktest`, `backtestTotalReturn`,
      `analyzeBacktestSeries`, `backtestDefaultTaxPct`, `backtestBenchmark`,
      `BACKTEST_BENCHMARKS`, `BACKTEST_DIV_MODES`.
- [x] **Fixtures** (`backend/test/fixtures/backtest/`): six trimmed real payloads
      (closes + events; adjclose kept only at the two ends for the cross-check).
- [x] **Node suite** `backend/test/backtest.test.mjs` (128 checks): synthetic
      ground truth (cleaning, schedule, entitlement, the three modes, costs, lump
      sum, benchmark alignment, XIRR, the long-run statistics) + the real-data pins
      + wiring guards. Suite 59 -> 60 files.
- [x] **Fetcher** (`pb-data.js`): `fetchBacktestSeries(ticker, market, fromDay)`,
      `backtestUrls`; both Yahoo hosts raced, one retry sweep, priority lane, 30-min
      session cache; unit trusts and macro indicators return null. Verified live
      through the real proxy ladder from Node (NPN + STX40, 12 years daily, < 1 s).
- [x] **View** (`pb-views.js`): `CalculatorView` + `CalcGrowthChart`, `CalcRecord`,
      `CalcLog`, `CalcSaved`, `CalcStat`; `resetCalculatorMemory` for the boundary.
- [x] **Wiring** (`app.js`): `['calc', 'Calculator']` appended to `ALL_TABS`;
      `backtests` in `PORTFOLIO_SCHEMA`; view bound; tab wrapped in `ModalBoundary`
      (a bad payload costs the tab, never the app, and clears the draft).
- [x] **Styles** (`styles.css`, `.calc-*`).
- [x] **Browser harness** `backend/test/verify-calculator.mjs` (41 checks): search ->
      pick -> figures equal PBCore on the same fixture bytes; scrip/pay-out; tax field;
      Satrix 40 comparison; split note; request shape; long-term card; save / update /
      confirm-delete; tab switch keeps the work; reload keeps saved calculations and
      one tap reloads one; a share with no history shows "Try again"; no overflow at
      375 px; sign/colour contract; a forced engine crash costs only the tab (toast,
      draft cleared, saved calculations intact).

## Verification (this container, 2026-12-18)

- All 60 node suites green, money gate included.
- Browser gates via the vendored-React recipe in CLAUDE.md: `verify-refresh-behavior`
  (mount gate; it opens every tab, `calc` included), `verify-watchlist`,
  `verify-settings`, `verify-modals`, `verify-preview-mode`, `verify-cloud-backup`,
  `verify-calculator`: all pass.
