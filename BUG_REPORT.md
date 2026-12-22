# Playbook bug report, 22 December 2026

Tested on `main` at 8aeb5cc (cache `playbook-shell-v134`). Test and report only: **no app code was changed.**

**How:** all 57 node suites, 21 browser/crypto harness scripts, and a hands-on walk of every tab in Chromium
at iPhone size (402x874), plus 320 px and desktop. Quotes were live from Yahoo; the portfolio was made up.

**Labels**
- **CONFIRMED**: I made it happen in the running app (or ran the real code, where stated).
- **LIKELY**: seen, but part of the cause could not be proven from here.
- Severity: **HIGH** = wrong money, lost trust in a number, or a broken promise. **MEDIUM** = wrong or misleading, limited reach. **LOW** = annoyance or cosmetic.

## Fixed so far

**22 December 2026: #1, #2, #5, #6** (cache `playbook-shell-v135`). #6 also needs a Worker redeploy
(`cd backend && npx wrangler deploy`) before background alerts stop checking the wrong instrument.
Two faults behind #5 were not in this report: messages appeared *behind* the alert popup, and a message
shown about 3 seconds after another one was already faded out. Both are fixed.
Existing duplicate rows combine at the next launch. Amounts already saved 1,000 times too small are **not**
repaired: the app cannot tell them from real small numbers, so check them by hand.

**22 December 2026: #13, #16, #12** (cache `playbook-shell-v136`).
- **#13**: 2027 dates for the Fed, ECB, BoE, BoJ and SARB. The Fed moved its last 2027 decision to 17 November
  and made October a strategy meeting with no rate decision.
- **#16**: renamed: MMC to MRSH, LSE to LSEG, PHNX to SDLF, AMS to VAL, RMI to OUT, PORS to P911, STM to STMPA.
  Removed, because they left the index: AHT, CRH, GLPG. The Dow list is current (GOOGL, SHW and CRM in; VZ, DOW
  and WBA out). Two more had stopped trading since: Magellan (MFG) is now BJY, and Covestro (1COV) was bought out.
- **#12**: also hidden now: the stock card's position, deposit and trade history, the TFSA room, and the
  allocation popup. All of them still showed amounts. Percentages, prices and average cost stay readable.

**22 December 2026: #4, #7 to #11, #14, #15, #17 to #19, #21 to #33** (cache `playbook-shell-v137`). Notes:
- **#33 (new):** some add-ticker suggestions had no price on Yahoo. Nine coins (UNI, MATIC, APT, SUI, GRT, PEPE, RNDR,
  STX, IMX) now use the right symbol. DIVTRX, STXID and Afterpay (ASX: APT) are gone from the market, so from the list.
  Background alerts on those coins need the Worker redeploy.
- **#4:** the app asks before adjusting. The demo book is corrected.
- **#8, #9:** not retroactive. Old rand top-ups keep their `$`, and old deposits keep the rate they were saved with:
  the app cannot tell a wrong one from a right one. To correct a deposit, delete it and log it again.
- **#10:** the choice appears for a sale in the last 12 months. Contributions logged wrongly before can be deleted by hand.
- **#15:** no Market line until at least half of the index's weight has traded.
- **#17:** Yahoo no longer sends market caps. They now come from TradingView, in dollars, for every company.
- **#27:** a junk word can still be matched to a real ticker. It cannot be imported without shares and a cost.
- **Worker check (new):** Settings, Connections says whether the deployed Worker is out of date.

**#20** needed no code: prices go through the Worker first.

**#3** (cache `playbook-shell-v138`): cash from sales counts in Overall Return, Realised Profit is shown separately, and
buys after a sale ask where the money came from. Past sales count too; the buys made after them are listed under
Growth Tracker, Cash from sales, to be answered. Rules: `docs/superpowers/specs/2026-12-22-sale-cash-design.md`.

**Second pass, 22 December 2026** (cache `playbook-shell-v139`): the items under "Not tested" that can be tested from
here. #34 to #37 are new and fixed.
- **#34, 1D chart:** High and Low included yesterday's close. Naspers read High R712.94; today's high was R710.14.
- **#35, Easy Equities screenshots:** a buy the reader could not make out was left out without a word, and so was any
  whole number of shares ("3 @ 27,500.00"). Whole numbers are read when the rand amount confirms them. Any other
  unreadable buy is listed with its shares and cost blank.
- **#36, Sales and cash:** a mistyped cost for an old sale could not be corrected. Each sale now has **Change**.
- **Checked, no fault found:** Luno and Easy Equities screenshots through the real reader, with the new sale question
  (made-up screenshots); all nine chart ranges for a US, JSE, London and crypto listing against Yahoo's own numbers;
  drag to reorder in the watchlist and the tab list; selling the last holding.
- `verify-chart-axes` and `verify-indicators` were red because the checks were out of date, not the app. Both fixed.

**#37** (cache `playbook-shell-v140`): a sale recorded by mistake could not be taken back, and since #3 its cash stayed in
Overall Return for good. Every sale now has **Undo**, in Transaction history and in Sales and cash. The shares go back at
what they cost, and the holding, later sales and the cash end up as if the sale was never recorded. Coin fees from Luno can
be undone too. It refuses, and says why, when nobody knows what the shares cost or the share has split since.

**Undo for buys** (cache `playbook-shell-v145`), what #37 left open. Every buy in Transaction history now has **Undo**. The
shares come off, the average goes back, later sales are corrected, and the TFSA deposit it logged goes too. If the holding was
deleted or corrected by hand since, only the history entry goes; if that can't be told, the app asks. When the shares were sold
since, undo that sale first. Also fixed: after undoing a sale, a later sale of the same share could keep a wrong purchase date.

## Summary

| # | Severity | Area | Problem |
|---|---|---|---|
| 1 | HIGH | All amount fields | `1,234.56` is saved as `1.23456` |
| 2 | HIGH | Holdings | Editing a ticker to one you already hold makes two rows; a sale then hits both |
| 3 | HIGH | Dashboard | Selling makes your profit disappear |
| 4 | HIGH | Holdings | Share splits are not handled (Naspers shows -81%) |
| 5 | HIGH | Alerts | An alert that fires while the app is open can be completely silent |
| 6 | HIGH | Alerts | Background Fear & Greed alert watches the wrong instrument and fires falsely |
| 7 | MEDIUM | Dashboard | Sell everything and your history and deposits become unreachable |
| 8 | MEDIUM | Transactions | Rand-cost Bitcoin top-up shows rand amounts with a `$` |
| 9 | MEDIUM | Deposits | Old rand deposits are locked at today's exchange rate |
| 10 | MEDIUM | TFSA | Selling and re-buying counts as a new contribution, with a false penalty warning |
| 11 | MEDIUM | Crypto | Small coin prices rounded to 2 decimals (SHIB = $0.00) |
| 12 | MEDIUM | Privacy | "Hide values" leaves every holding's value visible |
| 13 | MEDIUM | Hot Topics | Macro calendar is empty: the built-in list ran out on 18 December |
| 14 | MEDIUM | Hot Topics | A failed earnings load reads as "No big-name earnings" |
| 15 | MEDIUM | Rotation | US pre-market: "Market" line is just Tech |
| 16 | MEDIUM | Heatmap / Rotation | 11 dead tickers show as blank tiles |
| 17 | MEDIUM | Stock card | Market cap missing |
| 18 | MEDIUM | Deposit import | Lines it cannot read vanish without a word |
| 19 | MEDIUM | Selling | Tiny crypto balances are deleted |
| 20 | MEDIUM | Prices | One of the free price proxies is over its daily cap |
| 21-32 | LOW | Various | See below |

**Suggested order:** 1, 2, 5, 6 (small, contained fixes), then 13, 16, 12, 11, 9, 8, 10, 7, then the two bigger ones: 3 and 4 (both decided, see below).

---

## HIGH

### 1. A thousands comma shrinks the number 1,000 times. CONFIRMED
- **Do:** Holdings > Add > KO, type `1,234.56` shares and `1,234.56` price, save.
- **Expected:** 1234.56. **Got:** 1.23456 shares at $1.23456, no warning. `1,500` becomes `1.500`. The Calculator does it too (`1,000` a month = R1 a month).
- **Fine already:** `400,50` (decimal comma) and `1 500` (space).
- **Where:** `app.js:1328` `sanitizeDecimalInput` turns every comma into a dot as you type, so the proper parser (`PBCore.parseDecimal`, `pb-core.js:1684`) never sees the original. Used by 17 fields: buy, sell, add/edit, import review, deposits, alerts, calculator.
- **Fix:** keep the typed text as is and parse once on save. For the ambiguous `1,500`, show the value it was understood as.

### 2. Two rows for the same share, and one sale reduces both. CONFIRMED
- **Do:** hold AAPL and NVDA. Edit NVDA, change the ticker to AAPL, save. Then sell 1 AAPL.
- **Got:** two AAPL rows (6 @ 195, 6 @ 128). Selling 1 took 1 off **each** (5 and 5). The rows merge at the next launch, so the lost share is then hidden.
- **Where:** `app.js:2638` `updatePosition` does not merge; `app.js:2595` `sellPosition` changes every matching row.
- **Fix:** merge on save with the same averaging as Add, and have sell work on one total.

### 3. Selling wipes out the profit you made. CONFIRMED. Decided
- **Do:** AAPL bought at $195, now $342. Sell half.
- **Got:** Overall Return went from **+$1,470.10 (+75.4%)** to **-$239.95 (-12.3%)**. Overall Profit follows.
- **Why:** Overall Return = value of current holdings minus everything deposited. Sale money is treated as gone (`pb-views.js` `DashboardView`, `overallReturn`).
- **Decision (Jan, 22 Dec 2026): do both.** Track the cash from sales so Overall Return stays right, and show realised profit separately.
- **Before coding:** pin today's numbers with a test first (project rule 3). Still to settle in the spec: how later buys and withdrawals use up that cash, and what happens to sales already recorded.

### 4. Share splits are not handled. CONFIRMED. Decided
- **Do:** hold 4 Naspers bought June 2025 at R3,800 (before the 5-for-1 split of 1 Oct 2025).
- **Got:** 4 shares at about R709: **-81%**. The true position is 20 shares at R760, about -7%. The past value on the growth chart is also too low.
- **Visible today:** Preview mode's demo book has exactly this, so it shows Naspers at -81.38% (`demo-data.js:22`).
- **Decision (Jan, 22 Dec 2026): ask first.** Never change a holding silently, because some brokers' imports already include the split.
- **Fix:** Yahoo sends split events and the Calculator already uses them. Offer "Naspers split 5-for-1 since you bought. Adjust?" and remember the answer. Ignore Yahoo's bogus split records (see the Calculator notes in CLAUDE.md). Fix the demo data too.

### 5. An alert can fire with nothing on screen. CONFIRMED
- **Do:** installed app (service worker active), notification permission not granted. Set an alert the price already meets.
- **Got:** it lands in Triggered history, but no toast and no notification. Without the service worker, the toast does appear.
- **Where:** `app.js:3522` `fireNotification` hands the message to the service worker and returns, so the toast fallback never runs.
- **Fix:** always show the in-app toast when the app is visible, and only use the service worker if permission is granted.

### 6. Background indicator alerts watch the wrong thing. CONFIRMED by running the real Worker code
- **Do:** set "Fear & Greed below 20" (index is at 59), with background alerts on.
- **Got:** the Worker's check asked Yahoo for `FNG`, which is a leveraged ETF at **$3.06**, and recorded the alert as triggered.
- **Also:** `CPI`, `NFP` and `FEDFUNDS` return "not found", and `GLI` returns no price, so those background alerts can **never** fire.
- **Where:** `backend/worker.js:260` and `sw.js:284` both build a Yahoo symbol for the `MACRO` market. The alert text would also print a `$`.
- **Fix:** at minimum skip `MACRO` alerts in both places and say "checked only while the app is open". Needs a Worker redeploy.

---

## MEDIUM

### 7. Sell your last holding and your history disappears from view. CONFIRMED
The Dashboard shows only "No positions yet". Transaction history, deposits and Log deposit cannot be reached. The data is still stored. `pb-views.js` `DashboardView`: those cards sit inside the "has positions" branch.

### 8. Rand Bitcoin top-ups are logged as dollars. CONFIRMED
Buy more of a BTC holding whose cost is in rand: history shows `$808,145.62` and `-$8,081.46`, which are rand amounts. `addPosition` (`app.js:2464`) and `sellPosition` save the transaction without a currency.

### 9. Old deposits get today's exchange rate. CONFIRMED
A rand deposit dated 1 June 2021 with no landed-dollar amount was stored at 17.75, today's rate. Imported 2024 deposits too. Purchases already look up the rate for the day. This feeds Total contributions and Overall Return. `app.js:2675` `addContribution`, `app.js:2699` `importContributions`. Deposits **with** a landed-dollar amount are correct, leave those alone.

### 10. TFSA counts recycled money as new. CONFIRMED
Sell 100 STX40, use the money for 150 STXWDM: contributions rose from R30,000 to R46,500 with a "R500 over the annual limit (40% penalty applies)" warning. No new money went in. Every TFSA buy logs a deposit. Fix: ask "new money or from a sale?" when there are recent TFSA sales.

### 11. Small coin prices lose their digits. CONFIRMED
- SHIB reads $0.00 for price, average, 52-week range and chart high/low.
- Buy and Sell pre-fill `0.00` for SHIB, and `0.05` for DOGE (real price about 0.0476, so 5% wrong if you accept it).
- A DOGE alert at 0.0612 displays as $0.06 (stored correctly).
- **Where:** `toFixed(2)` in `BuyModal`, `SellModal`, `DetailModal` in `pb-modals.js`. Fix: more decimals below 1.

### 12. "Hide values" only hides the totals. CONFIRMED
Tap the eye on the Dashboard, open Holdings or TFSA: the summary is blurred but every row still shows its value and profit in full. `HoldingRow` (`pb-views.js:2561`) never receives the hidden setting.

### 13. The macro calendar has run out. CONFIRMED
Hot Topics shows "No scheduled events". The built-in list (`pb-content.js:98`) ends 18 December 2026. Add the 2027 Fed, ECB, BoE and BoJ dates. This is GAPS #14, now live.

### 14. Failed earnings load is shown as "none". LIKELY
"No big-name earnings in the next 30 days" appears when the source returned nothing, including offline (`pb-views.js:129`). The source (stockanalysis.com) is blocked from this test environment, so I cannot say whether it works on your phone. Opening the tab made about 111 requests. Fix: a separate "Couldn't load earnings" message.

### 15. Rotation, early US pre-market: "Market" is only Tech. CONFIRMED
S&P 500 "Through the day" showed Market -1.67% and Tech -1.67%, and nothing else. At that hour only the Tech fund (XLK) had traded; the other ten returned no prices. The chart drops the missing ones and averages the rest (`combineSectorSeries`, `pb-core.js`). Fix: hide the Market line until enough of the index is covered.

### 16. Eleven dead tickers in the heatmaps. CONFIRMED
Yahoo says "symbol may be delisted". They are blank tiles and are left out of Rotation. All in `data.js`.

| Index | Dead | Checked replacement |
|---|---|---|
| S&P 500 | MMC | MRSH |
| Dow 30 | WBA | needs the current Dow list |
| FTSE 100 | LSE | LSEG |
| FTSE 100 | AHT, CRH, PHNX | look up |
| JSE Top 40 | AMS | VAL |
| JSE Top 40 | RMI | OUT |
| DAX | PORS | P911 |
| CAC | STM | STMPA |
| AEX | GLPG | look up |

`LSE` is also in the add-ticker suggestions (`data.js:209`), so picking London Stock Exchange gives a holding with no price.

### 17. Market cap is missing from stock cards. CONFIRMED
Yahoo returned no market cap for AAPL, Naspers or Shell, so the row is not shown. Naspers has no P/E either. Yahoo does still send the share count (`quarterlyOrdinarySharesNumber`), so shares x price would restore it. `pb-core.js:1801`. The fallback source was blocked here, so your phone may still show it.

### 18. Deposit import drops lines silently. CONFIRMED
Pasted 7 lines, got "5 of 5 ready". `15/03/2024 R2,500.00 deposit` was one of the two that vanished. Show "2 lines could not be read" and list them.

### 19. Tiny balances are deleted on a sale. CONFIRMED
Hold 0.001 BTC, sell 0.00092: the remaining 0.00008 BTC (about $3.60) is removed. `app.js:2603` treats anything up to 0.0001 as zero. Use a far smaller limit for crypto.

### 20. A price proxy is over its limit. CONFIRMED today
`cors-get-proxy.sirjosh.workers.dev` answered 429 (daily cap). It is second in the list, and one of only two the background check uses. The first and last worked. The lasting fix is your own Worker: deploy it, then Settings > Connections > Price server.

---

## LOW

| # | Area | Problem | Status |
|---|---|---|---|
| 21 | Sell | Accepts a future date (saved 2030-01-01). Buy blocks it | CONFIRMED |
| 22 | Add position | Empty shares or zero cost: the button does nothing, no message | CONFIRMED |
| 23 | Deposits | One tap on x deletes a deposit, no confirmation or undo | CONFIRMED |
| 24 | Restore from file | Replaces your holdings with no confirmation. Anything missing from the file is kept, though the text says it "replaces current data" | CONFIRMED |
| 25 | Alerts | Triggered indicator reads "hit at $5.01" for a 5.01% yield, and shows `^TNX`, not US10Y (`pb-modals.js:3331`) | CONFIRMED |
| 26 | Search | `BRK.B` does not find Berkshire, and Yahoo needs `BRK-B`. Same for `BF.B` | CONFIRMED |
| 27 | Paste import | `Vodacom; 200; 110,50` read as 50 shares. `Coca-Cola, 1,234, 60.5` read as 1 @ 234. A junk CSV matched "hello" to a real ticker, and a "Total" row was offered as VTI. Nothing imports without your review | CONFIRMED |
| 28 | Watchlist | Two lists can have the same name | CONFIRMED |
| 29 | TFSA planner | "Equal weight" with 3 funds gives 99.9% and then tells you to reach 100%. Buy opens with shares empty although the plan worked them out | CONFIRMED |
| 30 | Heatmap | On a phone, small sectors have cut-off, overlapping percentages (JSE, bottom right). Escape does not close full screen on desktop; the x is there | CONFIRMED |
| 31 | Layout | At 320 px wide, tickers shrink to "A..." and "N...". On desktop the growth chart is blown up, with oversized labels and thick lines | CONFIRMED |
| 32 | Wording | TFSA mixes `R12,353` and `R12 352,80`. Names such as "Bitcoin USD" and "Shell plc Ord EUR0.07". Crypto sell says "shares". A BTC top-up is stored as 0.060000000000000005 | CONFIRMED |

---

## Working properly

- **Automated:** all 57 node suites pass, including the money tests. 20 of 21 harness scripts pass. The one failure, `verify-chart-axes`, is the 2 icon-tile checks CLAUDE.md already lists as red.
- **Holdings:** add with search, unknown-ticker warning, oversell blocked, edit confirmation, CSV import with merge, bulk delete, sort, pre-market view, `$ | R` switch.
- **Dashboard:** totals in USD, ZAR and EUR, all chart ranges draw, allocation by holding, sector and market.
- **Watchlist:** search, create, rename and delete lists, filters, sort by today's move and by name.
- **Heatmap and Rotation:** all nine heatmaps load; Rotation loads for S&P 500, FTSE, JSE and DAX. Portfolio heatmap and full screen work.
- **Calculator:** reinvest, scrip, pay out, index comparison, bad dates, save. The Naspers split is handled.
- **Settings:** all sections open. Backup and restore bring everything back, junk files are refused. CSV export, tab hiding, light theme, Preview (your real data is untouched).
- **Offline:** the installed app opens and shows the last prices. No sideways scrolling at 320, 402 or 1280 px. No page errors in any tab.

## Not tested

- **Blocked from here:** live news, earnings dates, FRED data (CPI, payrolls, Fed rate, liquidity), Morningstar unit trusts, the live exchange-rate service (I fed it Yahoo rates).
- **Needs your keys or phone:** Perplexity news, real push notifications, your deployed Worker, cloud backup against the live server, anything iPhone-specific.
- **Not walked by hand:** screenshot import (its parser tests pass), drag to reorder, and whether each stock-card range shows the correct prices (they all draw).
