# Sectors: shares filed right, funds split by themselves

Jan, 23 Dec 2026: "improve the ability of the app to allocate stocks to certain sectors by itself [...] and make ETF
allocation more seamless and less manual, because it's usually split between a lot of sectors."

What was wrong:
- An ETF sat in one "ETFs & Funds" block until its sectors were typed in by hand.
- The lookup for unknown shares had been dead since July (its source shut the address) and only ever ran for US shares.
- 95 of 1,376 shares that could be compared were filed differently from Yahoo. All were read through; the wrong ones are corrected.
- The Add form saved the sector it had only *detected* as if it had been chosen, so a wrong one could never be corrected later.

## Which sector a share gets

First one that answers (`DATA.resolveSector`):
1. what the user chose (`pb.sectorWeights.v1`; one row at 100% is a single sector);
2. a choice saved the old way (up to v159, in `pb.sectorCache.v1`): it has no `kind`, and counts only when it is not
   something the app says or used to say itself (`savedSectorPick`, `_SECTOR_WAS`);
3. the app's lists: the heatmap's own label, then `_US_SECTORS` / `_INTL_SECTORS`, with `_correctSectors` applied last;
4. the lookup (`PBData.fetchSectorFacts`): one TradingView request for everything unknown, on any market, then Yahoo's
   sector per share. Not found is remembered for a week (`kind: 'none'`), a failed request is not remembered;
5. the sector on the stock card, then words in the name.

Sectors are Yahoo's. So Naspers and Prosus are Consumer Cyclical (internet retail), not Technology as in South African
fact sheets, and the fact-sheet splits below are written the same way. Left different on purpose: APP, ADP, SHP, CLS, PIK, BNR.

## What a fund is made of

`DATA.fundSplit` finds the fund by ticker (`FUND_TICKERS`), else by name (`FUND_NAME_RULES`), and gives the split of the index it
follows (`FUND_SPLITS`). The user's own split always wins.
- "~" in the tables is a near match: a fund on almost the same shares. The screen says "a close match".
- A name that says part of an index, a bet on it, or a manager's own picks matches nothing (`FUND_NAME_SKIP`).
- 14 indexes are worked out from their members, each at its value in free float (`PBCore.indexSplit`; the Dow by price).
  They come within about a point of the published figures. `node tools/build-fund-splits.mjs --write` renews them, `--check`
  compares every listed ticker with the name its exchange gives it.
- The app does the same for an index the user holds when its split is over 30 days old, and keeps the result only if it passes
  `indexSplitOk`. Stored in `pb.fundSplits.v1`, a cache, so not in the backup.
- The rest are typed from fact sheets, with their date. Cash is left out and the rest scaled to 100.
- Not worked out from members: the ASX 200 and every South African index. Rio, Newmont, BHP and BAT have only part of their
  shares there, but the list gives each company its whole size.
- No split on file, so still "ETFs & Funds": funds where a manager picks the shares (EasyETFs, Coronation, Allan Gray), themed
  ones, FNB MidCap, 10X Top 20 / Next 40. The screen says so and offers: copy an index, or read a screenshot of the
  fact sheet's sector table (`PBCore.parseSectorText`).

## Sources of the typed-in splits

Satrix fact sheets (STXCAP, STXIND, STXDIV, STXRAF, STXSHA, STXQUA, STXLVL, STXMMT, STXEMG, STXACW, STXNDA, STXCHN, STXIFR), MSCI (Japan, EM Asia),
S&P (MidCap 400, SmallCap 600), Invesco (RSP), Schwab's fund pages (SCHD, VIG, VYM, VUG, VTV). The date of each is in the table.

Tests: `backend/test/fund-sectors.test.mjs`.
