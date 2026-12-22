# Importing Easy Equities reports

**Problem.** The importer reads a list of holdings. An Easy Equities "Trading Statement" (.xlsx, one per account)
is a full record: every buy, sale, deposit, transfer, dividend, fee and corporate action. Fed to the old importer
its rows became nonsense holdings. With it the app can have a true history: real deposits, real sale costs, a growth
chart from the first day, and a TFSA log of what was deposited instead of what was bought.

## The file
One sheet: account summary, open positions, "Financial summary" (the cash ledger) and "Trade summary" (every trade,
with full-precision share counts). Columns are found by their headings. Prices are in cents / pence in every account.
Check before trusting: trades against the ledger, the ledger against its own closing balance, and the replayed share
counts against "Open positions". Anything that does not add up is shown in the review.

## Rules
1. **Accounts**: ZAR -> JSE, TFSA -> TFSA, USD -> US, GBP -> LSE, AUD -> ASX. Any other is refused by name.
2. **Not trades.** A rename (sold and bought at the same count and price under a new name), and rights or letters
   of allocation that come and go at one price, are left out. The renamed share's older trades take its new name.
3. **Split**: free shares booked as "Stock Split". The earlier trades are put in today's share count (count x ratio,
   price / ratio), with `splitDay` on them so the growth chart does not adjust them again. The holding gets
   the day in `splitsSeen`, so the split is not offered again (`pendingSplit` allows a week either way: the broker and
   Yahoo rarely book it on the same day).
4. **Shares instead of a dividend**: a buy at price 0.
5. **Takeover** (one share swapped for another): a sale at cost and a buy for the same amount. No profit is made
   and no money moves, which is how Easy Equities books it.
6. **Where the money came from** is worked out, not asked. The ledger says how much cash was in the account after each
   buy, so what must have come from sales is `sale cash - cash left`. Deposits are used up first, so sale cash in the
   app never exceeds cash really in the account. Sale money moved to another account stays sale money
   (`saleCashUsed` names the pool it came from).
7. **Deposits**: only money from outside Easy Equities. A transfer between the accounts is not one.
8. **TFSA log**: what went in, less the instant-deposit fee (the figure the yearly limit is measured on). Money
   moved from the ZAR account is marked `inDeposits`: it counts for the limit, but Overall Return already has it.
9. **What it replaces**: trades of the same share, and deposits, up to the statement's last day. Later entries stay.
   A deposit in the app that the statement does not have is shown, and the user says whether it stays (Luno, say).
   Importing the same or a longer statement again replaces, never doubles.
10. **Holdings**: if the statement plus later trades give the count the app has, the holding takes the statement's average
    cost and first purchase date. If not, the user chooses which to keep. Default: the app's when the
    statement is over a week old.
11. **Matching names to tickers** is confirmed with the price paid: a candidate counts only when its closing prices on the
    trade dates fit (three in four within an eighth, and the usual miss under 8%). By name alone the offline lists got
    fewer than half of 86 real product names right, some of the misses with full confidence; with the price check 91 of 92
    entries came out right and the last was left as "sold, no history". Still held and nothing fits: the user is asked.
12. **Splits after the report** (or while none were held) come from the price history. The app's prices are in today's
    share count, so the trades are saved in it too, and the review says so. Found the hard way: a 1-for-20 consolidation
    seven months after a report made one small holding look like a third of the portfolio. One the report should have
    shown and did not is not believed.
13. **Two reports for one account** are joined. Where they overlap the later one counts, because the earlier one may
    have been made in the middle of its last day. A gap between them is reported.
14. Fees paid out of sale money use up sale cash too (`saleCashUsed` can be more than `fromSales`), so what is left
    matches the closing balance.
15. Dividends, interest, tax and fees are read and totalled in the review, not stored: nothing in the app uses them yet.

## The other report: "Transaction history"
Easy Equities also exports a plain list per account: date and time, comment, amount, newest first. It covers what a
trading statement does not yet, but it says less: no account name, no trade numbers, no holdings, no running balance, share
counts to four decimals, and every "Buy" and "Sell" replaced by "Bought" and "Sold", inside product names too ("Bestsell"
becomes "BestSold"). `_eesHistory` turns it into the same shape as a statement, so everything above applies. On top of that:

16. **Which account**: worked out from lines only one account can have (securities transfer tax or money sent to the TFSA: ZAR;
    money received from ZAR: TFSA; SEC fee: USD; stamp duty: GBP). Anything less is asked (`StatementAccounts`), never guessed.
17. **Nothing counts twice.** Every day is taken from exactly one report: a trading statement before a history, because its share
    counts are exact, then the report that ends later. The exception is the last day of a statement, which can be made at
    noon: what the history has on that day and the statement does not is added, moment by moment.
18. **Again, in any order.** All files at once, one after the other, or an old one on top of a newer one gives the same records.
    A trade the app has from a statement keeps its exact count when a history covers it; what a later report added to the
    last day of an earlier one stays; and a split a later report put through is not undone by an older one.
19. **Rounding**: the count and the amount paid together pin a trade down further than four decimals. A sale of all but the
    rounding is a sale of all.
20. **Names change** between reports and part-way through one. The same trade in both reports gives away one kind; for
    the rest the book is worked out again once the shares are matched (`eeAfterMatch`), so two names with one ticker are one
    holding. A trade imported before says which share it was, ahead of any search.
21. **A split in a history** gives the ratio and the number of shares taken away ("Consolidation EXL -1900 @ 0.05"). The ratio is
    used, the number is checked. It also applies to shares held since before the report.
22. **Managed bundles** have no share count. One unit is one rand (dollar) put in; "Sold 100.00%" sells them all for what came out.
    The name is cut at 50 characters and the money can come in parts.
23. **What a history can't know is said in the review**: up to which day the counts were checked, shares sold that it never saw bought,
    money from an account that is not among the files, and any line it does not recognise.
24. Money leaves one account before it reaches another, also on the same day and whichever file is read first. The
    costs of a sale leave with the money that is moved on.

All new fields are optional additions to existing records. No stored format changes.

Tests: `backend/test/ee-statement.test.mjs`, on invented reports. The repo is public: no real statement, amount or
name list goes into it.
