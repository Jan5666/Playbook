# Heat maps, redesigned (2026-12-23)

Jan: "It's not a feature I use as much now because you can't see it as easily and it loads slowly." He asked for
that to be fixed, and for the whole tab to be brought up to the standard of a premium finance app.

## What was wrong, measured

On an iPhone-sized screen (402 x 812), S&P 500, live prices:

| | Before | Now |
|---|---|---|
| Requests for the map | 219, one or two a share | 1 (and 1 for the indexes' own moves) |
| Until it is coloured in | 9.0 s, without the slow public proxies | 0.3-0.4 s; 0.04 s the second time |
| Companies | 145, a list kept by hand | all 503, as the index is today |
| Shares you can read | about 40; some 100 were bare specks | 65, and every tile says something |
| Periods | today | before/after hours, day, week, month, 3 months, year to date, year; total for your own |

## Where the figures come from

- `PBData.fetchHeatmap(def, sectorOf)`: one POST to TradingView's screener for the whole index (`def.tv`, its member
  list), or by name where it has no list (JSE Top 40). The body is a plain string, and no proxy is needed.
- `PBCore.parseHeatScan` makes the rows. A share's weight is its size times the part that trades freely; two classes of one
  company share it. The Dow goes by share price (`byPrice`). `part: 1` in data.js marks a company that counts for only a
  part of itself (BHP and Glencore on the JSE, Rio and Newmont on the ASX): it keeps the weight of the list.
- **One session for the whole map.** The day that most of the index's weight traded on is the map's day. A share from
  another day has no day move and no colour. Fewer than 60% of the members back means no answer.
- A sector's move counts each share by what it was worth when the period began (`basketMove`). By today's size, a share
  that doubled is counted twice. Checked against the real indexes on the day: S&P -0.38 / -0.42, Dow -0.04 / -0.04,
  DAX 1.29 / 1.30, FTSE 0.93 / 0.95, JSE 0.64 / 0.66. The index's own level is what the buttons show.
- Prices are about 15 minutes late, and the tab says so. They never go into `pb.prices.v1`.
- **My holdings** uses the app's own prices for today (with the same gate as the holding rows, so yesterday's move never
  colours a tile), and the screener for a week and longer. "Total" is since you bought, in the currency you paid in.
- When TradingView does not answer: one request a share through the proxies, as it was, today only. When nothing does:
  the empty map, and "Try again".
- The last maps are kept on the phone (`pb.heatmap.lastgood.v1`, not in the backup), so there is always a map at once. It is
  asked for again after 45 s, and every minute while that market trades.

## The layout (`PBCore.heatLayout`)

- **No tile is ever too small to read.** The smallest shares of a group stand together in one "+N", and a group without
  room for even that is one tile itself. "+N" takes little room, not its true size: at true size, the 60 smallest industrials
  filled more of the screen than the 10 largest, and said nothing. Groups are true to each other, and so are the named
  shares within one.
- A sector with more than 10 companies comes apart into groups a person would name (Chips, Software, Devices & hardware:
  `HEAT_INDUSTRY` in pb-content.js). Chips down 4.2% beside software down 0.5% was one red block before.
- The strongest colour stands for a bigger move over a longer period (3% for a day, 40% for a year), and the legend says which.

## The screen

Market or My holdings; the indexes with their moves; the periods with this place's move in each; the map; the colours and the
day the prices are from; how many are up and down; then lists: sectors and the biggest moves, or the companies of the
sector you are in. The lists hold every figure on the map, which is also how a screen reader gets them.

Fingers, on the map:

- **hold**, or go sideways: read off the tile under the finger. It stays when the finger lifts, and opens on a tap.
- **tap** a share to open it, a heading or "+N" to go in.
- **spread two fingers** to go in and close them to come out. The map follows the fingers and springs back below a third.
- **up or down** scrolls the page.

Going in is one zoom: the sector's box grows until it fills the map, with its own map inside it. Tiles that fly to new
places were tried first and were a jumble halfway.

## What went

The sector pop-up (its map, size bar and the 2, 3 and 5 year moves of a US sector fund), the zoom-and-drag viewer, and the
old layout. `SECTOR_ETF` stays, for Rotation.

## Found on the way

The day's move of many New York shares was a day behind from the close until the next bell, in the whole app. See
"New York's closing auction" in CLAUDE.md.
