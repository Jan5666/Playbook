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

## Records no report has (23 Dec 2026)
**Problem.** After a statement import the graph jumped in one month and "Your records don't add up" came back, although the
reports add up to the cent. The import replaces the trades of every share a report has. An old sale under another code,
with nothing held any more, matched no report, was kept, and was never shown: the review only listed shares still held.
Its proceeds then counted as cash. It was missed in testing because the made-up book had no old sales, and because only
the reports were checked, never the reports together with what was in the app already.

**Decisions (Jan).** Compare what was put in with what was spent. Fix the book as it is now, and catch this in the next import.

10. **Reports are checked on their own** (`reviewRecords().reports`), the rest separately (`missing`). A fault is then in one or the other.
11. **Not in the reports** (`outsideReports`): every share, held or sold, that no report trade has. In a market the reports cover it
    is a `stray`. One first bought after the reports end is not (`later`).
12. A stray whose trades repeat a report's (same side, four days, half a percent of the shares) names that share (`twin`).
13. **Missing money** (`unfunded`): what was bought outside the reports less what was put in outside them. A deposit logged for a buy
    pays for that buy, the rest for the oldest first. A buy paid from
    a sale needs only the rest. The TFSA is left out: a buy there logs its own deposit. Under 2% is rounding.
14. **Shares sold with no buy on record** need money too: what they cost, or, not known, what they sold for. So no profit is claimed on them.
    `recordGap` still gives such a sale the benefit of the doubt (rule 5), which is why it alone did not explain this.
15. **The review asks, never decides.** Strays are always listed. If the money doesn't add up, or one is a twin, it must be answered
    before Import. Taken out, a share goes with its trades, its TFSA purchase deposits, and the deposits logged for it (`buyKey`).
16. "Count as deposits" logs one deposit for each buy without money behind it, on its day, at that day's rate (`buyKey`, `buyId`).
    A later import never takes one for a report's deposit, drops it once a report has that buy, and undoing the buy removes it.
17. The same questions are on the Dashboard ("Check your records") for a book that was imported before this: a note over 0.5% of the
    money, and no return or deposit line over 10%, as in rule 2.
18. Buys that said they were paid from a sale now taken out are worked out again, never upwards. A report's own are left alone.
19. **Coins priced in rand and read as dollars.** A coin trade without a currency is told by the coin's price that day (rand is 16 times
    off, so it can't be confused). Once per trade, at startup. No price that day: left alone, with a switch in the check.
    A coin is now sold in the currency it was bought in, like "Buy more".

Tests: `backend/test/records-gap.test.mjs` E and F, `ee-statement.test.mjs` J15-J22.

## Correction, 23 Dec 2026: the log is not proof of what was paid

Rule 16 as first shipped added up the prices in the transaction log. A price typed wrong stays there after the holding is corrected,
and a buy stays after its holding is deleted, so on Jan's phone it logged over a billion rand of deposits. The tests only had
books whose log agreed with their holdings.

20. **What outside shares cost** (`outsideBuys`) is the holding's cost plus the cost of the shares sold: what Unrealised and Realised
    profit go by. If the log agrees within 1% its own amounts are used; if not, that cost is spread over the buys by their shares.
    A deleted holding with no sale costs nothing. Beside a report's own buys, the log is only ever brought down.
21. A sale's cost worked out from the log is not known if it is over ten times what the shares sold for.
22. A buy takes no more sale money than it really cost.
23. **Repair** (`repairLoggedDeposits`): deposits logged before this lack `atCost`. They are taken out and logged again under rules
    20-22, once, when the app opens. Typed deposits and the reports' own are not touched.
24. The check lists every buy behind "Count as deposits", largest first.

So with every buy funded, Overall Return = realised + unrealised profit, whatever the log says. `records-gap.test.mjs` G holds that over random
books with prices wrong by x100, x0.01, x18, zero, and the total typed as the price.

## Second correction, 23 Dec 2026: "paid from a sale" needs that sale

A typed coin buy said it was paid with cash from a sale. An import then replaced that sale with the report's, whose cash
the reports had already spent. The buy kept its mark, so its money came from nowhere and read as profit. Nothing noticed.

25. **Sale money is checked against what is left** (`settleSaleCash`): the reports' own uses go first, on their days. A
    typed buy or withdrawal then takes only what is free from its day on, all later uses counted. Never more than it said.
26. It runs wherever the sales can change under the buys: every review of the records, the coin currency repair, and once
    at startup for a book that has logged deposits (`repairLoggedDeposits`), which are then logged again to fit.
27. A withdrawal no sale paid for takes back money that was put in, so it lowers what is free to have paid for buys.
28. Sums under half a percent are let go (it was 2%, which hid a fault of this size).
29. Checked by importing the reports one after the other with coins bought in between, against importing all at once:
    the same shares, trades, deposits, dividends and costs, and no money from nowhere.

## A share that was never there (Jan, 23 Dec 2026)

"Was there a profit on a sale on a euro holding? I never had a euro holding." A US share had been added under Amsterdam with the
count and dollar cost the broker showed, read as euros, and sold the same day at the Amsterdam price to get rid of it. That booked a
profit nobody made. The check missed it because no report covers Amsterdam, and because its money added up.

30. **The same ticker, count (half a percent) and cost (one percent, as a bare number) as a report's holding at any time, under another
    market, is a repeat** (`sameHoldingAs`, a `twin` with `held`). In any market except crypto, where tickers are other things.
31. It is asked about even when the money adds up, in the import review and on the Dashboard. "Keep" is remembered on the entry
    (`ownShares`), so it is asked once.
32. **A deposit logged for a buy stays with that buy.** What was missing used to be logged for the newest buys, whichever they were: the
    total was right, but undoing one of those took off too much. `reassignDeposits` moves older ones once, at startup, total unchanged.
33. Answering "New money or cash from a sale?" redoes the deposit logged for that buy (`relogDeposits`), or it was paid for twice.
34. **Withdrawals.** "Log a withdrawal" is in Sales and cash and in Deposits and withdrawals; it used to be only a switch inside "Log deposit".
    The form says what the cash from sales is, and warns above it: money that was never put in or made by a sale on record reads as profit.
    "Crypto" on it (`market: 'CRYPTO'`) puts it under that filter, and no import or TFSA deposit is matched with it.

## Sale money that was already spent (Jan, 23 Dec 2026)

"Check if this looks correct against the transaction logs." The shares, their cost, the dividends and the costs did; "Cash from sales" and
the profit did not, by the same amount: money from a sale was still counted after it had been taken out. Four things were behind it.

35. **A withdrawal is settled when it is logged**, not at the next launch. It says how much it took of which sale money, after everything the
    reports show being spent (rule 26). It is worked out again when the rate of its day is known.
36. **"Crypto" on a withdrawal means coin sales first**, whatever currency they were booked in.
37. **Undoing a sale changes a report's buys only if the sale was that report's.** A book it was done to is told by a report buy without
    `fromSales`, which no import leaves behind, and gets its sale money back once (`restoreReportBuys`): only money the reports never
    spend, and a partly paid buy only when the whole of it is there. Without that sign nothing is touched, since part sale money and part
    new money is a normal answer. Importing the reports again also puts it right.
38. **A deposit logged for a cost no buy explains is held against that cost** (`reassignDeposits`), so one logged twice is taken back. How it
    came to be logged twice, less than a second apart, was not found: random taps did not repeat it.
39. **A coin only ever bought in one currency was sold in it.** The old form knew only dollars; such a sale is turned into that day's rand once.
40. **"No, take them out" means it.** A single entry has no switch any more (a tap on it put the share back while the button still said No), says
    "Taken out", and with several the buttons follow the switches.
41. Checked on the real records (not in this repo): opening the app once, opening it again, and importing the same reports again all give the
    same holdings, trades, deposits and profit.
42. **A buy left behind by a holding that was deleted and added again goes** (`dropDeletedBuys`). The totals were right with it, but the past was
    not: the graph works back from what is held now through every buy, so the real buy counted for nothing until the day of the wrong entry. The
    count has to prove it: the buys logged before the holding was added are exactly the shares there are too many of. Not in the TFSA, nor
    beside a report's trades, a split, an older sale, or when that buy took sale money. What was logged for it goes to the buys that are left.

## Fees (Jan, 23 Dec 2026)

"Also take that out, and make sure that I can clearly distinguish what my fees are."

43. **The card fee on a TFSA deposit counts as money put in**, like it already did for the other accounts: the deposit was logged after the fee, so
    the profit was too high by it. The TFSA log and the yearly limit stay on what reached the account.
44. **Transaction costs has three parts, each with its own total**: buying and selling, paying in by card (per account, and each deposit with
    what the card paid when that is certain), and the rest. VAT on a currency transfer is part of that transfer, not of trading.
45. **The "Transaction history" report has every fee the detailed statement has.** Compared trade by trade over the months both cover: no difference.
46. **A screenshot's fees are kept, on the buy, out of its price.** A confirmation lists them, and they have to come to its printed total; what can't
    be told apart is "Other fees". The history list shows them as cards of their own, given to the trade of that day they are the right part
    of, or left out. A holding page has none. Later the report replaces the buy, fees and all, so nothing is counted twice.
47. **Such a buy needs its price and its fees paid for** (`buyCost`): in the TFSA log, in "no deposit logged", and out of a sale's money.
48. A screenshot goes to the market picked in the import. It used to go by the tab the import was opened on, so a TFSA buy could land in SA.
