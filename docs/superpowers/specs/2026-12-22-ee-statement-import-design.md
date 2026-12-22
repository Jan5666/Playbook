# Importing Easy Equities trading statements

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

All new fields are optional additions to existing records. No stored format changes.

Tests: `backend/test/ee-statement.test.mjs`, on an invented statement. The repo is public: no real statement, amount or
name list goes into it.
