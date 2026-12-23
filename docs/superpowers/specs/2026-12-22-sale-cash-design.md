# Sale cash and realised profit (bug report #3)

**Problem.** Overall Return = value of holdings - contributions. A sale took the holding out of the value
and put nothing in its place, so selling at a profit read as a loss.

**Decisions (Jan, 22 Dec 2026).** Keep the cash from sales in Overall Return, show realised profit
separately, count sales already recorded, and ask on each buy after a sale where the money came from.

## Rules
1. **Overall Return / Overall Profit = value + cash from sales - contributions.** Total Portfolio Value stays holdings only.
2. Cash is kept per currency; TFSA sales are a pool of their own. Shown at the live rate, like a holding.
3. A sale adds `shares x price`. Broker fees are not known, so not taken off.
4. A **buy** uses cash only when the user said so: `fromSales` on the transaction (an amount in the buy's
   currency). `fromSales: 0` = answered "new money"; no field = never asked. Own currency first, then the
   others; `saleCashUsed` then records what came out of each pool, so a later rate cannot change it.
   A TFSA buy can only use TFSA cash, and TFSA cash is only used by TFSA buys.
5. A **withdrawal** (negative contribution) uses cash first, own currency first, TFSA last. Selling and
   withdrawing therefore leaves the return where it was.
6. A pool never goes below zero. A buy dated before a sale cannot use it.
7. The question is not asked for scraps: under 1 unit of currency, or under 2% of the buy.
8. **Realised profit** = (sale price - average cost) x shares. New sales store the average cost as
   `costBasis`, in the currency of the sale.
9. **Older sales** have no cost. It is worked out from the holding (no later buys, no split answered since),
   else by replaying the recorded buys, else it is unknown: left out of the total, counted, and the
   user can type it. Untagged crypto buys are never replayed (rand top-ups were once saved as dollars).
10. Buys after a sale recorded before this existed are listed under Sales and cash so they can be answered.
    Until then their sale cash still counts, which can overstate the return, so the app says how many to check.
11. **Undoing a sale** (Jan, 22 Dec 2026: "a true undo") leaves the book as if it was never recorded. New sales
    store the holding as it was (`soldFrom`) and what really left it (`removed`). Undo carries those shares forward past
    everything since, which also corrects the recorded cost of later sales. A buy that said it was paid from that
    sale falls back to what other sales cover; for a TFSA buy the missing deposit is logged. Older sales use rule 9
    for the cost, and are refused when it is unknown. Refused too when a split was answered since.
12. **Undoing a buy** (Jan, 22 Dec 2026) mirrors rule 11. New buys store what the holding was (`boughtInto`), and their TFSA
    deposit the buy's id (`buyId`); older ones are worked out from price, day and amount. The shares come off only when they
    are still in the holding:
    - holding gone, or smaller than the buy: only the history entry goes;
    - average corrected by hand (the buys don't add up to it): the shares come off, the average stays;
    - fewer shares than the history adds up to, so edited by hand: ask;
    - split answered since, or an old coin buy whose currency was never saved: only the entry can go;
    - sold since, so that history could not exist without the buy: refused, undo the sale first.

All new fields are optional additions to `pb.transactions`; nothing stored changes format.
The growth chart followed the same day: see 2026-12-22-growth-chart-design.md.

## Finding things in the lists (Jan, 23 Dec 2026)
"I can't see which transactions relate to the crypto. Can we put in a filter?"
- Sales and cash, Deposits and withdrawals, and Transaction History have the same filter: the markets that are in the list, and for deposits
  whether the reports had it, a coin or share it was logged for, or neither. No filter when there is nothing to choose.
- The cash from sales is one pot and can't be split by market. With a market chosen the sheet shows what was sold for and made there.
- Buys a report answers for are not in "Buys after a sale". That part comes first only if something in it still needs an answer when the
  sheet opens.
