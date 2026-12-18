# Calculator tab: "what would it be worth now?" (2026-12-18)

## Ask

A new tab where Jan can look up **any** share and see what a monthly investment
would have grown to: e.g. R1,000 a month into a share for the whole of 2023, valued
today. It must account for **share splits**, offer **reinvested dividends**, account
for **dividends tax** and for **scrip dividends**, show the **total dividends**
received, let a calculation be **saved**, and add a few, not many, extra checks that
say whether the share has been a good **long-term** investment.

## Decisions (interviewed 2026-12-18)

| Question | Jan's answer |
|---|---|
| Currency of the monthly amount for a foreign share | **The share's own currency only** ($50/month into Apple, result in dollars). No FX enters the maths. |
| Default dividend tax | **JSE 20%, US 15% (W-8BEN withholding), TFSA 0%**; other markets 15% (treaty rate), crypto 0%. Editable per calculation; scrip mode ignores it. |
| Extra long-term checks | **All four offered**: beat the index, risk, dividend quality, return consistency. A lump-sum vs monthly comparison is included regardless. |
| Broker costs | **Optional field, default 0%**, applied to every buy and every reinvestment. |

## What it does

* **Search** any share (the watchlist's `useStockSearch`: local lists + live Yahoo
  search), pick it, and set: amount per month, from/to month (or "keep investing
  until now"), dividends **Reinvest / Scrip / Pay out**, dividend tax, and under
  "More options" a starting amount, the buy day of the month and costs per buy.
* **Result**: money put in -> value today, gain, money-weighted annual return
  (XIRR, shown only for spans of a year or more), shares held, average buy price,
  dividends received (gross), dividend tax paid, dividends a year now (yield on
  what was put in), and in pay-out mode the cash collected. A chart of value vs
  money put in per month, with the index fund's same plan dashed behind it.
* **Compared with**: the same money all on day one (lump sum), and the same plan in
  the market's **index fund**: SPY (US), Satrix 40 (JSE/TFSA), ISF/FTSE 100 (LSE),
  STW/ASX 200, EXS1/DAX (FRA), CAC 40 (PAR), IAEX/AEX (AMS), Bitcoin for crypto
  (the S&P 500 for Bitcoin itself). Same currency, same months, valued the same day.
  A scrip plan is compared with a reinvesting index fund (funds pay cash).
* **Long-term check** (the share, independent of the plan, over up to ~12 years):
  annualised total return over 1/3/5/10 years beside the index and price-only; the
  share of 1-year and 5-year holds that made money (worst/best); worst fall with its
  recovery, distance below the high now, volatility, best/worst calendar year; and
  the dividend record: yield, 5/10-year growth, raises vs cuts, streak, frequency.
* **Saved calculations** at the top of the tab: one tap re-runs a saved plan on
  fresh prices (and refreshes its stored summary); saving the same plan again
  updates it; delete asks for a second tap.

## Where it lives (no new runtime file)

| Piece | File | Why there |
|---|---|---|
| Engine: parse + clean, simulate, XIRR, long-run stats, defaults, benchmarks | `pb-core.js` ("Investment calculator" section) | Rule 6: pb-core is the single source of truth for money math; pure, Node-testable. |
| History fetch (`fetchBacktestSeries`) | `pb-data.js` | The network layer; rides `fetchViaProxies` (Worker edge first, public ladder after). |
| `CalculatorView` + chart/record/log/saved sub-components | `pb-views.js` | The tab-view bucket; reads `useStockSearch`, `Icon`, `prettyName`, `uid`, `sanitizeDecimalInput` from the existing bridge (no bridge growth). |
| Tab entry, view binding, error boundary, `backtests` collection | `app.js` | `ALL_TABS` (appended, so existing installs get it at the end of their saved order), `PORTFOLIO_SCHEMA`. |
| Styles | `styles.css` (`.calc-*`) | |

Storage (rule 5): one new durable key, `pb.backtests.v1`, through `PORTFOLIO_SCHEMA`
and the `LS` adapter, so it rides the cloud backup like every other `pb.*` key. Not
in `BACKUP_SKIP`. No format change to any existing key. The draft form and the
fetched charts are **session memory** only (`CALC_MEMORY` in pb-views.js): the tab
view unmounts on every tab switch and should not lose the work, but nothing about a
draft deserves a storage key. A Yahoo payload is never persisted (~250 KB per share
per 12 years).

## The data traps (each measured on a real payload, each pinned in a test)

1. **Prices and dividends arrive split-adjusted.** AAPL's 2019 dividend reads
   0.1925 (= 0.77/4); NVDA's pre-2024 ones read 0.004. So the engine works in
   adjusted units and every share count comes out in **today's** shares: a split
   needs no arithmetic. What it does need is detecting a split Yahoo did **not**
   adjust for: that leaves the raw jump in the series at the split date, matching the
   ratio, and only then are the earlier closes (and dividends) rescaled. Ratios under
   1.5x are never "repaired": they are indistinguishable from an ordinary day.
2. **Bogus split records.** NPN.JO carries a "5000:1" on 2023-09-13 that the prices
   never reflected (its real 5:1 of 2025-10-01 is reflected). Ratios outside 1/50..50
   are ignored.
3. **Unit-glitch bars.** SBK.JO and STX40.JO each have one bar on 2025-04-25 in
   rand instead of cents (x0.01, back the next day). A run of up to 5 bars that leaves
   the level by more than 3x and comes straight back is dropped; so is an off-level
   first bar, and an off-level last bar with no split near it (the headline is
   computed from the last bar).
4. **Duplicated dividends.** STX40.JO lists most 2014-2024 distributions two or three
   times, 2-30 days apart, identical amounts (105 raw entries in 15 years for a
   quarterly payer). An isolated cluster of equal amounts spanning <= 35 days with
   >= 45 quiet days either side collapses to its **earliest** date (an earlier
   ex-date can only make fewer shares entitled: never overstated). Realty Income (O)
   pays equal amounts monthly for months at a time; its long, non-isolated clusters
   are untouched.
5. **Yahoo's `adjclose` is wrong for JSE listings.** For SBK 2023-2026 it shows
   1.675x against a price ratio of 1.671x, i.e. it barely includes the dividends; the
   true total return is 2.20x (a ~4% yield twice a year). For NVDA and O it agrees with
   close + dividends to 0.001-0.02%. Total return is therefore rebuilt from close +
   dividends, and nothing reads `adjclose`.
6. **JSE dividends are in cents**, like JSE prices (SBK's final 2022 dividend reads
   691 = 691c), so one `centDivisor` serves both.
7. **Calendar-year dividend sums invent cuts.** O moved its ex-dates from month-end
   to month-start in mid-2024: 11 payments fall in calendar 2024 and 13 in 2025, which
   a calendar sum reads as a cut then a raise. The dividend record uses a **run
   rate**: the last N payments before each year end, N = payments a year inferred from
   the median gap. Fewer than N in the window means a payment was skipped (a real cut).

## Calculation rules (stated in the UI, in plain words)

* A month's buy happens at the **close of the first trading day on or after the buy
  day** (default the 1st). A month that ends before the share's first price is
  skipped and reported; a buy day still in the future ends the plan.
* A dividend counts for shares held **before the ex-date**: on a bar, dividends are
  settled before that day's buy. Reinvest: the after-tax dividend buys shares at the
  ex-date close, less costs. Scrip: the gross dividend becomes shares (no tax, no
  costs). Pay out: the after-tax dividend is kept as cash and counts in the total.
* The starting amount rides the first month actually bought.
* Annual return = XIRR of the dated flows (buys out, pay-out cash in, final value).

## Not done (deliberately)

* No FX (Jan's choice). A rand view of a dollar plan would need historical USD/ZAR
  per buy; the Holdings tab's spot `$ | R` pill is a different, simpler idea.
* No escalation (yearly increase of the debit order), no weekly/quarterly plans.
* No "open the calculator from the stock card" button: it would add App state and a
  DetailModal prop for a second way into a tab that is one tap away.
* Dividend timing uses Yahoo's ex-dates for both entitlement and reinvestment (a
  real DRIP buys on the payment date, typically 1-4 weeks later). Immaterial over a
  long plan, and stated in the UI's method note.
