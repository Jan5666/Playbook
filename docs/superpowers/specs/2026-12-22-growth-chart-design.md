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
7. No price history: a straight line through the known prices (each purchase, and now), named under the chart with a
   "Try again". No past exchange rates: today's rate, and the
   chart says so.
8. Deposits far from the value are left off a short period, and the legend gives the amount instead, so the line isn't flat.

Prices are fetched in the background lane, one dated request per listing ever held plus one per currency, and kept 30
minutes in memory. Nothing new is stored.
