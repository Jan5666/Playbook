# Past prices kept on the phone

**Problem (Jan, 23 Dec 2026).** "Each time I enter, the whole graph needs to load from scratch." It did: the daily
closes were kept for 30 minutes in memory only, so every opening of the app asked for years of them again, for every
share ever held. Measured in the browser with 60 holdings: 10 seconds to the graph and 6 to 7.5 MB, every time.

**Decision (Jan).** Keep what won't change, draw from that at once, and fetch the rest after the prices on screen.

| 60 holdings, two years | Before | Now |
|---|---|---|
| Graph on screen, opened again the same day | 10.2 s | 0.1 s, nothing asked for |
| Opened the next day | 10.2 s, 6 MB | 0.1 s, then 0.2 MB in the background |
| The very first time | 10.2 s | 10.2 s |

## Rules
1. One entry per Yahoo symbol in `pb.dailyCloses.v1`: closes, splits, currency, the day it was asked from, when it was
   last asked for (`at`) and when all of it was (`full`). Only what the growth chart uses is stored. A report import and
   the forex card read the same entries, but what only they asked for stays in memory.
2. The chart starts from what is kept (`PBData.keptDaily`), in its first frame. No skeleton and no "Updating...".
3. Nothing is asked for until a session has closed since (`PBCore.dailyDue`), counting the 40 minutes the delayed feed
   needs. Exception: a newest close that is late, which Yahoo does often, is asked for again after half an hour.
4. What is due waits for the price sweep to finish (`PBStore.afterPrices`), 30 seconds at most, and is then asked for
   from one host instead of two. Something the graph has nothing at all for is asked for at once, as before.
5. Only the last 30 days before the newest kept close are asked for, and laid over what is kept (`PBCore.joinDaily`).
   A price from half-way through a day gives way to that day's close. A day Yahoo has dropped for now stays.
6. They must agree. A split not seen before, another currency, or more than half of the shared days off by over 0.5%
   means the closes were restated (or a wrong answer was kept): all of it is asked for again.
7. All of it is asked for again every 30 days, because Yahoo fills old gaps. The graph shows what is kept meanwhile.
8. "Try again" asks for all of it, whatever is kept.
9. A request that fails leaves what is kept. A share Yahoo stops listing keeps its prices. "No such share" is
   remembered until the next close.
10. More than four days behind, the line is there but says "Updating...": the last stretch is a straight line until then.

## Storage
localStorage gives the whole app 5 MB and holds everything Jan has typed in, so:
- It is packed (`PBCore.packDaily`): 3 to 5 characters a day on real payloads, against about 35. 100 shares over four years are 0.4 MB
  and take 16 ms to read in Safari's engine.
- 1,000,000 characters at most, the newest first. Not asked for in 60 days: dropped.
- When the phone is full, these go first: `putRaw` in app.js drops them and saves again. They never push anything out.
- Not in any backup (`BACKUP_SKIP`), and damaged entries count as nothing kept.

Tests: `kept-prices.test.mjs`. The line drawn is the same, point for point, as before.
