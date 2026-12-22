# Do the records add up? (and TFSA deposits)

**Problem.** Overall Profit = holdings + cash from sales - deposits. It could print a profit bigger than the
whole portfolio: sale cash still counted because the buys made with it were never answered, and most deposits were
never logged. The graph follows the same sum, so it was as wrong. Nothing said so. TFSA deposits have a log of
their own, which that sum never took off, although it counts the TFSA shares.

**Decisions (Jan, 22 Dec 2026).** Don't print a profit the records can't support; say what is missing. Count TFSA
deposits, without counting any twice.

## Rules
1. **The test.** With complete records, Overall Return is never more than unrealised + realised profit (idle deposits
   only lower it). The excess is the gap: `held + sale cash - deposits - realised`. `PBCore.recordGap`.
2. Over 10% of the money (`held + sale cash`): **bad**. The card says "Check your records", Growth Tracker says what is
   missing, and the graph leaves deposits and sale cash out. 2% to 10%: **a note** under Total contributions. The room is
   for dividends that bought shares: those are real profit, and the app does not know about them.
3. Two causes, told apart: buys after a sale with no answer (`open`), and `deposits`, what is still missing if all of those
   were paid from sales.
4. Added up in dollars at each purchase's and deposit's own rate, so a move in the rate is not a gap. TFSA: live rate on
   both sides, because its deposits have no locked rate. No exchange rates: no verdict.
5. A sale of unknown cost counts as all profit, so the gap is never overstated.
6. **The graph without the deposits** (`growthSeries({ sharesOnly })`, basis 'cost'; also used when no deposit is logged):
   shares only, over what was paid for them less what sales brought in. That profit is realised + unrealised at each day's
   exchange rate, and needs neither deposits nor answers. Its percentage is of the most money in shares at once, so
   selling and rebuying does not count as new money.
7. **TFSA deposits** (`PBCore.tfsaContributions`) are added to contributions. Left out: one with the same rand amount as a
   normal deposit within three days (one for one). A buy logged in full and later answered "from a sale" counts for the rest only.
8. One bigger normal deposit that covers several TFSA buys cannot be recognised, so Total contributions has a switch:
   "Count them" / "Already in this list" (`pb.tfsaInDeposits.v1`, default count).
9. In a display currency other than rand, TFSA deposits are valued at the live rate.
