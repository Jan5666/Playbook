# Growth chart: what the portfolio was really worth each day

**Problem.** The chart asked Yahoo for `range=max&interval=1wk`. Yahoo ignores the interval there and returns
quarterly prices for US shares and monthly ones for JSE and crypto, so 1M and 3M drew a handful of points. It also
put today's share count on every past day, dropped sold shares from the whole history while keeping the deposits that
paid for them, and converted past values at today's exchange rate.

**Decisions (Jan, 22 Dec 2026).** Keep the cash from sales in the line. Headline above the graph, period buttons below it.

## Rules
1. Value on a day = shares held that day x that day's close x that day's exchange rate, plus cash from sales not yet
   spent or withdrawn. The last point is today, at live prices.
2. Share counts are worked back from today's holding through the transactions. Shares no buy accounts for count from the
   holding's purchase date; sold shares with no buy on record count from the first day of the portfolio.
3. A holding deleted without a sale is not drawn: the Dashboard counts neither its value nor any cash.
4. Closes are in today's shares. A trade before a split is converted only if that makes the trades add up to the holding.
5. The dashed line is contributions, valued as Overall Return values them. With none logged it is what was paid for the shares.
6. Period profit = change in value - change in deposits. Over everything it equals Overall Return. Percent = profit over
   (value at the start + deposits made since); over everything, over total contributions.
7. No price history: a straight line through the known prices (each purchase, and now). One that didn't load (`missing`)
   is named under the chart with a "Try again". One Yahoo doesn't have (`gone`) is named without it, or, if it has been
   sold, only mentioned under "Look closer": trying again can't help. No past exchange rates: today's rate, and the
   chart says so.
8. Deposits far from the value are left off a short period, and the legend gives the amount instead, so the line isn't flat.

## Comparing two days, and "Without new deposits"
**Decision (Jan, 22 Dec 2026).** "If I had not contributed anything since September" means the portfolio frozen on that
day. Two other readings were tried on the same data and rejected: taking the deposits off today's value keeps the profit
the new money made (R250k put in at a low turned -4.9% into +6.9%), and a time-weighted return still includes the later buys.

9. Frozen = the shares and sale cash held at the end of the first day shown, priced forward. Every later buy, sale and
   swap is ignored. Trades made on that first day itself count as held. The real line stays behind it, faded.
10. "Your buys and sells since" = what the shares are worth now, less what the frozen ones are, less the money the later
    trades moved in or out. Counted from the trades, so a deposit that has not been spent is not a loss. It can differ
    a little from the gap between the two headlines, which counts deposits.
11. "Compare two days" sets any two days; each end takes the last value known by then. Two fingers on the graph do the
    same on what is shown. Neither is remembered: the graph opens on 1Y.

## Reading the graph (Jan, 23 Dec 2026)
"I'm not completely understanding what the chart is telling me in terms of profit, but I like the 2 lines."

12. The profit is what is between the two lines, so it is filled in: green where the value is above the deposits, red
    where it is below.
13. The legend says what each line stands at and what the difference is, in the Dashboard's own words ("Overall profit").
    Today's at rest, that day's under a finger, how much each moved between two days. Value less deposits is always the
    third figure.
14. The headline says what it is: "Profit in the past 2 years", "Overall profit on 10 Aug", "Loss, 2 Mar - 4 Nov". The
    period's and the overall figure differ by what was made before the period.
15. YTD runs from the last value of the old year, so 1 January itself counts. 5Y only once there are five years.
16. "Without new deposits", "Compare two days" and "Go to your highest profit" are folded under "Look closer", which
    names the one that is on. The highest profit is the day with the most value less deposits, over everything. It keeps
    the period if the day is in it, else takes the shortest that has it.

## Touch
17. Native, non-passive touch events on the box around the drawing (`useGraphTouch`), not pointer events and never on
    the drawing itself. With pointer events the browser could start scrolling halfway and drop both fingers, and a
    finger that landed on a line or a dot was lost when that was redrawn.
18. Up or down first: the page scrolls, and the graph stays out of it. Sideways, resting 120 ms, or a second finger: the
    graph has it until every finger is gone.
19. The marks follow the finger between days, on the lines; the figures are those of the nearest day. Jumping from day
    to day is what felt rough on short periods.
20. Two fingers never lift together, so the comparison is settled when the first one goes, and stays. One finger can drag
    either end. A tap on the graph or "Done" ends it.
21. The marks are a drawing of their own on top; the lines are drawn once per period, not once per move.

Prices are fetched in the background lane, one dated request per listing ever held plus one per currency. Since
23 Dec 2026 they are kept on the phone and only the last weeks are asked for again: 2026-12-23-kept-prices-design.md.
When the deposits don't add up the graph uses the shares alone: see 2026-12-22-records-add-up-design.md.

## What a buy cost (added later the same day)

Without deposits (basis `cost`), the graph's second line is what was paid for the shares, taken
from the transaction log. The log can be wrong about that: rand coins were saved without their
currency, a price can be in cents, and a cost corrected on the holding never reached the log.
One rand coin read in dollars is a loss of 17 times its cost.

1. A logged price more than 2x away from that day's close is read in the holding's cost currency,
   in rand or in cents, whichever comes within 2x. If none does, it stays.
2. A listing's buys are then scaled so they add up to what the holding cost plus what the sold
   shares cost. Skipped when a sale's cost is not known.
3. So over "All" the profit is unrealised + realised profit, the figures on the cards beside it.
4. Separately, `fillCoinCurrency` writes the missing currency into the log at startup, only where
   the holding's own cost proves it, and works out again any "paid with cash from a sale" on it.

A price history that ended more than ten days ago runs on to the live price in a straight line,
and one that ends nowhere near the live price (over 3x) is not used.
