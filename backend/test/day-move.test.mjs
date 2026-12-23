// The daily move %, and its separation from extended hours.
//   node backend/test/day-move.test.mjs
//
// Jan reported Oracle's day move reading +11.x% in the app while Yahoo Finance
// showed +9.x% for the same session. Three defects stacked, and this file pins
// all three plus the session matrix around them.
//
// The root cause is one wrong assumption about the feed: Yahoo's chart
// `meta.regularMarketPrice` is the last TRADED price, not the last REGULAR price.
// During pre/post it is the extended-hours price. pb-core treated it as a
// regular-session price in two places:
//
//   1. parseYahooQuote fed it into `price`, so `price - prevClose` silently
//      became (regular move + after-hours move). ORCL: +11.18% vs Yahoo's +9.00%.
//   2. deriveIntradayExt measured the ext move AGAINST it — i.e. against the ext
//      price itself — collapsing every after-hours readout to ~0.00%. That is why
//      the Holdings pre-market toggle showed nothing useful.
//
// And separately, inherited from derivePrevClose:
//
//   3. Before a market's open Yahoo has no daily bar for today, so the previous
//      close came from TWO sessions back. Combined with a spliced pre-market
//      price that reported yesterday's whole move PLUS today's pre-market move.
//      (today-gate.test.mjs pins the same trap from the Dashboard's side; the row
//      chips never had the gate, which is why Jan saw it and the hero pill didn't.)
//
// The fix resolves WHICH regular session `price` belongs to first, then picks the
// previous close relative to that session — so the pair can never straddle two
// sessions — and derives both the regular price and the ext baseline from the
// BARS rather than from meta.
//
// Note the fix is behaviour-preserving whenever the feed does return a clean
// regular price: deriving from the bars then yields the identical number. The
// "unchanged" cases below are asserted for exactly that reason.
import PBCore from '../../pb-core.js';
import PBData from '../../pb-data.js';

const { parseYahooQuote, deriveDayMove, deriveIntradayExt, resolveTradingWindows,
        lastCloseInWindow, marketDayKey } = PBCore;

let failures = 0;
const ok = (name, cond, extra) => {
  console.log(`${cond ? '  ok  ' : ' FAIL '} ${name}${extra !== undefined ? ' — ' + extra : ''}`);
  if (!cond) failures++;
};
const near = (a, b, eps = 1e-6) => a != null && b != null && Math.abs(a - b) < eps;
const S = iso => Math.floor(Date.parse(iso) / 1000); // Yahoo timestamps are seconds
const pct = n => (typeof n === 'number' && isFinite(n)) ? n.toFixed(2) : String(n);

for (const [n, f] of [['deriveDayMove', deriveDayMove], ['resolveTradingWindows', resolveTradingWindows],
  ['lastCloseInWindow', lastCloseInWindow]]) ok(`PBCore exports ${n}`, typeof f === 'function');

// ─── The ORCL scenario ───────────────────────────────────────────────────────
// Real calendar: 2026-08-04 is a Tuesday, 2026-08-03 Monday, 2026-07-31 Friday.
// Yahoo stamps daily bars at the regular open, 09:30 ET = 13:30 UTC.
//   Fri 31 Jul close 196
//   Mon  3 Aug close 200   (+2.04% — the session BEFORE the one we care about)
//   Tue  4 Aug close 218   (+9.00% — the move Yahoo shows)
//   Tue  4 Aug after-hours 222.36  (+2.00% on top of the close)
// 218/200 = +9.00%; 222.36/200 = +11.18%; 222.36/196 = +13.45%.
const FRI = S('2026-07-31T13:30:00Z'), MON = S('2026-08-03T13:30:00Z'), TUE = S('2026-08-04T13:30:00Z');
const REG_TUE = { start: S('2026-08-04T13:30:00Z'), end: S('2026-08-04T20:00:00Z') };
const PRE_TUE = { start: S('2026-08-04T08:00:00Z'), end: REG_TUE.start };
const POST_TUE = { start: REG_TUE.end, end: S('2026-08-05T00:00:00Z') };

// A daily 5d chart. `metaPrice` is what Yahoo puts in meta.regularMarketPrice —
// the LAST TRADED price, which after the close is the after-hours price.
const dailyChart = (closes, tss, metaPrice, tickIso) => ({
  meta: {
    regularMarketPrice: metaPrice, currency: 'USD', shortName: 'Oracle',
    chartPreviousClose: closes.length > 1 ? closes[closes.length - 2] : closes[0],
    regularMarketTime: S(tickIso)
  },
  timestamp: tss,
  indicators: { quote: [{ close: closes }] }
});

// ── Defect 1: after-hours folded into the day move ───────────────────────────
{
  const res = dailyChart([196, 200, 218], [FRI, MON, TUE], 222.36, '2026-08-04T21:30:00Z');
  const q = parseYahooQuote(res, 'US', { now: Date.parse('2026-08-04T21:35:00Z') });
  ok('POST: day move is the REGULAR session only', pct(q.changePct) === '9.00', pct(q.changePct) + '% (was 11.18%)');
  ok('POST: price is the regular close, not the after-hours print', q.price === 218, q.price);
  ok('POST: prevClose is the prior session close', q.prevClose === 200, q.prevClose);
  ok('POST: sessionDay is the session that produced the price', q.sessionDay === '2026-08-04', q.sessionDay);
}

// ── Defect 2: prevClose a session too far back, before the open ──────────────
// 04:13 ET Tuesday. No Tuesday bar yet; meta already carries a pre-market print.
{
  const res = dailyChart([196, 200], [FRI, MON], 222.36, '2026-08-04T08:10:00Z');
  const q = parseYahooQuote(res, 'US', { now: Date.parse('2026-08-04T08:13:00Z') });
  ok('PRE-OPEN: shows the last COMPLETED session move', pct(q.changePct) === '2.04', pct(q.changePct) + '% (was 13.45%)');
  ok('PRE-OPEN: price is Monday\'s close, not the pre-market print', q.price === 200, q.price);
  ok('PRE-OPEN: prevClose is Friday, one session back — not two', q.prevClose === 196, q.prevClose);
  ok('PRE-OPEN: sessionDay is Monday, so the Today gates exclude it', q.sessionDay === '2026-08-03', q.sessionDay);
}

// ── Defect 3: the ext baseline was the ext price itself ──────────────────────
{
  const ts = [], closes = [];
  for (let t = REG_TUE.start; t < REG_TUE.end; t += 3600) { ts.push(t); closes.push(218); }
  ts.push(S('2026-08-04T20:30:00Z')); closes.push(220);
  ts.push(S('2026-08-04T21:30:00Z')); closes.push(222.36);
  const intra = {
    meta: { regularMarketPrice: 222.36, currency: 'USD',
            currentTradingPeriod: { pre: PRE_TUE, regular: REG_TUE, post: POST_TUE } },
    timestamp: ts, indicators: { quote: [{ close: closes }] }
  };
  const e = deriveIntradayExt(intra, 'US', Date.parse('2026-08-04T21:35:00Z'));
  ok('POST ext: measured from the regular CLOSE', pct(e.extChangePct) === '2.00', pct(e.extChangePct) + '% (was 0.00%)');
  ok('POST ext: regPrice carries the regular close out', e.regPrice === 218, e.regPrice);
  ok('POST ext: extPrice is the last after-hours trade', near(e.extPrice, 222.36), e.extPrice);
  ok('POST ext: live session asserts POST', e.extKind === 'post' && e.extLive === true && e.marketState === 'POST');
}

// A PRE session is the case the chart alone cannot answer: today's regular window
// is still empty, so the baseline must be supplied by the caller (the daily
// quote's price = yesterday's close). Without it the baseline falls back to meta,
// which in pre-market is the pre-market price — the 0.00% collapse again.
{
  const ts = [], closes = [];
  for (let t = PRE_TUE.start; t < S('2026-08-04T12:00:00Z'); t += 1800) { ts.push(t); closes.push(204); }
  const intra = {
    meta: { regularMarketPrice: 204, currency: 'USD',
            currentTradingPeriod: { pre: PRE_TUE, regular: REG_TUE, post: POST_TUE } },
    timestamp: ts, indicators: { quote: [{ close: closes }] }
  };
  const now = Date.parse('2026-08-04T12:05:00Z');
  const withBase = deriveIntradayExt(intra, 'US', now, { regularClose: 200 });
  ok('PRE ext: measured from YESTERDAY\'s close via opts.regularClose',
    pct(withBase.extChangePct) === '2.00', pct(withBase.extChangePct) + '% (204 vs 200)');
  ok('PRE ext: kind is pre and live', withBase.extKind === 'pre' && withBase.extLive === true);
  const noBase = deriveIntradayExt(intra, 'US', now);
  ok('PRE ext: with no baseline supplied it self-cancels (why the caller passes one)',
    noBase === null || pct(noBase.extChangePct) === '0.00', noBase && pct(noBase.extChangePct));
}

// A pence listing: the supplied baseline is in display units and makes a divisor
// round-trip, so the flat/forward-filled test must not depend on exact equality.
{
  const ts = [], closes = [];
  for (let t = PRE_TUE.start; t < S('2026-08-04T12:00:00Z'); t += 1800) { ts.push(t); closes.push(50000); }
  const intra = {
    meta: { regularMarketPrice: 50000, currency: 'GBp',
            currentTradingPeriod: { pre: PRE_TUE, regular: REG_TUE, post: POST_TUE } },
    timestamp: ts, indicators: { quote: [{ close: closes }] }
  };
  const e = deriveIntradayExt(intra, 'LSE', Date.parse('2026-08-04T12:05:00Z'), { regularClose: 500 });
  ok('LSE pence: forward-filled flat still suppressed across the divisor round-trip', e === null, e && pct(e.extChangePct));
}

// ── Defect 4: the daily series lagging its own tape ──────────────────────────
// Jan, 07:53 SAST on Wed 2026-08-05 (JSE opens 09:00): the SA and TFSA books
// showed a market value and a total growth that did not include TUESDAY's rise,
// while every row chip read "+x.xx% At close".
//
// Both figures are shares x quote.price, so a stale value means a stale QUOTE —
// chip included. The cause: `price = lastBar.p` outside the regular session
// assumed the newest daily bar is always the last completed close. Yahoo's daily
// series can lag its own tape — the bar for a finished session arrives late, or
// arrives with a null close, which buildDailyBars drops — and then `lastBar` is a
// session too far back. deriveDayMove's else branch anchored prevClose one further
// back again, so price AND chip slid together and the quote stayed internally
// consistent: nothing on screen could reveal it.
//
// Before the open, the "no daily bar yet" branch cannot fire: it is gated on
// regularSessionStartedToday, false until the bell. regularTickAfterBars is the
// branch that catches a FINISHED session the series has not printed.
//
// JSE prices arrive in cents (ZAc), so these fixtures also exercise the divisor.
// Yahoo stamps .JO daily bars at the 09:00 SAST open = 07:00 UTC.
const J_FRI = S('2026-07-31T07:00:00Z'), J_MON = S('2026-08-03T07:00:00Z'), J_TUE = S('2026-08-04T07:00:00Z');
const JSE_PRE_OPEN = Date.parse('2026-08-05T05:53:00Z');   // 07:53 SAST Wednesday
const TICK_TUE_CLOSE = S('2026-08-04T15:00:00Z');          // 17:00 SAST Tuesday
const jseChart = (closes, tss, metaPrice, tickSec) => ({
  meta: {
    regularMarketPrice: metaPrice, currency: 'ZAc', shortName: 'Naspers',
    regularMarketPreviousClose: closes.filter(c => c != null).slice(-2)[0],
    chartPreviousClose: closes.filter(c => c != null).slice(-2)[0],
    regularMarketTime: tickSec, marketState: 'PREPRE'
  },
  timestamp: tss, indicators: { quote: [{ close: closes }] }
});
// Mon closed at R48.00, Tue at R49.4112 (+2.94%), Fri at R47.00.
const C_FRI = 470000, C_MON = 480000, C_TUE = 494112;
{
  const healthy = parseYahooQuote(jseChart([C_FRI, C_MON, C_TUE], [J_FRI, J_MON, J_TUE], C_TUE, TICK_TUE_CLOSE),
    'JSE', { now: JSE_PRE_OPEN });
  ok('JSE pre-open, series healthy: Tuesday\'s close', healthy.price === 4941.12, healthy.price);
  ok('JSE pre-open, series healthy: +2.94%', pct(healthy.changePct) === '2.94', pct(healthy.changePct));

  // The bug: Tuesday's bar simply absent from the 5d series.
  const missing = parseYahooQuote(jseChart([C_FRI, C_MON], [J_FRI, J_MON], C_TUE, TICK_TUE_CLOSE),
    'JSE', { now: JSE_PRE_OPEN });
  ok('LAGGING SERIES: price is Tuesday\'s close, not Monday\'s (was 4800)',
    missing.price === 4941.12, missing.price);
  ok('LAGGING SERIES: prevClose is Monday, one session back (was Friday)',
    missing.prevClose === 4800, missing.prevClose);
  ok('LAGGING SERIES: chip is Tuesday\'s move (was 2.13%)',
    pct(missing.changePct) === '2.94', pct(missing.changePct));
  ok('LAGGING SERIES: sessionDay is Tuesday (was 2026-08-03)',
    missing.sessionDay === '2026-08-04', missing.sessionDay);

  // Same defect, the other shape: Yahoo returns the bar but has not finalised it,
  // so buildDailyBars drops the null close and the series is short by one again.
  const nulled = parseYahooQuote(jseChart([C_FRI, C_MON, null], [J_FRI, J_MON, J_TUE], C_TUE, TICK_TUE_CLOSE),
    'JSE', { now: JSE_PRE_OPEN });
  ok('LAGGING SERIES (null close): identical to the healthy series',
    nulled.price === healthy.price && nulled.prevClose === healthy.prevClose
    && nulled.sessionDay === healthy.sessionDay, `${nulled.price}/${nulled.prevClose}`);

  // A cents/rand divisor glitch must not ride in on the new path: meta 100x off
  // vs the bars means the bar (same units as prevClose) still wins.
  const glitched = parseYahooQuote(jseChart([C_FRI, C_MON], [J_FRI, J_MON], C_TUE * 100, TICK_TUE_CLOSE),
    'JSE', { now: JSE_PRE_OPEN });
  ok('LAGGING SERIES: implausible meta price rejected, bar kept',
    glitched.price === 4800, glitched.price);

  // No tick timestamp → no evidence the series lags → unchanged behaviour.
  const noTick = jseChart([C_FRI, C_MON], [J_FRI, J_MON], C_TUE, TICK_TUE_CLOSE);
  delete noTick.meta.regularMarketTime;
  ok('no regularMarketTime: falls back to the bar, unchanged',
    parseYahooQuote(noTick, 'JSE', { now: JSE_PRE_OPEN }).price === 4800);
}

// ─── The hole ONE SESSION BACK: mid-session, market open (2026-08-13) ────────
// The section above fixes a hole at the TAIL of the daily series — the newest bar
// is behind the tape — and regularTickAfterBars catches it. A hole one session
// FURTHER back was never caught by anything: every branch of deriveDayMove picks
// "the most recent bar on an earlier day" and trusts it to be the previous session.
// It is not, when Yahoo's bar for that session arrived late or arrived with a null
// close that buildDailyBars drops — the same feed behaviour, one row up.
//
// Jan reported it from his phone at 10:06 SAST, 66 minutes after the JSE open:
// "the today % is incorrect ... it looks like its still showing part of yesterday's
// movement". It was. Wednesday's true +1.19% printed as +4.17%, which is that
// figure compounded onto TUESDAY's +2.94%.
//
// Nothing downstream could catch it: sessionDay is still Wednesday, so
// quoteSessionState reads 'live', HoldingRow prints the number bare with no
// caption, and it counts in the "N of M" numerator and both Today sums. Every gate
// in the app validates which session the PRICE came from. None validated which
// session the PREV CLOSE came from.
//
// The repair is Yahoo's own regularMarketPreviousClose, which was sitting unused in
// the very same payload, gated behind weekdaysBetween so it is consulted ONLY when
// the calendar says a trading day is missing.
{
  const NOW_WED_OPEN = Date.parse('2026-08-05T08:07:00Z');   // 10:07 SAST, JSE open
  const TICK_WED = S('2026-08-05T08:05:00Z');
  const J_WED = S('2026-08-05T07:00:00Z');
  const LIVE_WED = 500000;                                   // R50.00 in ZAc
  // metaPrev is explicit per-case: it is the whole subject of this section.
  // chartPreviousClose is deliberately set to a WRONG, far-back value (Friday) in
  // every fixture — on range=5d that is what Yahoo actually sends, and the repair
  // must never reach for it.
  const wedChart = (closes, tss, metaPrev) => ({
    meta: {
      regularMarketPrice: LIVE_WED, currency: 'ZAc', shortName: 'Naspers',
      regularMarketPreviousClose: metaPrev, chartPreviousClose: C_FRI,
      regularMarketTime: TICK_WED, marketState: 'REGULAR'
    },
    timestamp: tss, indicators: { quote: [{ close: closes }] }
  });
  const healthy = parseYahooQuote(wedChart([C_FRI, C_MON, C_TUE], [J_FRI, J_MON, J_TUE], C_TUE),
    'JSE', { now: NOW_WED_OPEN });
  ok('mid-session healthy: prevClose is Tuesday', healthy.prevClose === 4941.12, healthy.prevClose);
  ok('mid-session healthy: +1.19%', pct(healthy.changePct) === '1.19', pct(healthy.changePct));
  ok('mid-session healthy: session is Wednesday', healthy.sessionDay === '2026-08-05', healthy.sessionDay);

  // The three shapes the hole arrives in. All three read +4.17% before the fix.
  const gone = parseYahooQuote(wedChart([C_FRI, C_MON], [J_FRI, J_MON], C_TUE), 'JSE', { now: NOW_WED_OPEN });
  ok('GAP (Tuesday bar absent): prevClose repaired to Tuesday (was 4800)',
    gone.prevClose === 4941.12, gone.prevClose);
  ok('GAP (Tuesday bar absent): +1.19%, not yesterday folded in (was 4.17%)',
    pct(gone.changePct) === '1.19', pct(gone.changePct));

  const nulled = parseYahooQuote(wedChart([C_FRI, C_MON, null], [J_FRI, J_MON, J_TUE], C_TUE),
    'JSE', { now: NOW_WED_OPEN });
  ok('GAP (Tuesday close null): identical to the healthy series',
    nulled.prevClose === healthy.prevClose && pct(nulled.changePct) === '1.19', nulled.prevClose);

  // Today's bar HAS printed, but Tuesday's is missing: the first branch of
  // deriveDayMove, which regularTickAfterBars never even looks at.
  const todayOnChart = parseYahooQuote(wedChart([C_FRI, C_MON, LIVE_WED], [J_FRI, J_MON, J_WED], C_TUE),
    'JSE', { now: NOW_WED_OPEN });
  ok('GAP (today on chart, Tuesday absent): +1.19% (was 4.17%)',
    pct(todayOnChart.changePct) === '1.19', pct(todayOnChart.changePct));

  // ── and the four ways the repair must decline ──────────────────────────────
  // A public HOLIDAY on Tuesday is the same calendar shape as a hole, and there is
  // no holiday calendar to tell them apart — but Yahoo's own previous close then
  // AGREES with the bar, so the disagreement test settles it with no calendar.
  // +4.17% is the CORRECT reading here: Monday really is the previous session.
  const holiday = parseYahooQuote(wedChart([C_FRI, C_MON], [J_FRI, J_MON], C_MON), 'JSE', { now: NOW_WED_OPEN });
  ok('HOLIDAY (meta agrees with the bar): Monday kept, +4.17%',
    holiday.prevClose === 4800 && pct(holiday.changePct) === '4.17', holiday.prevClose);

  // A ZAc/ZAR divisor flip puts meta at ~98.8x the live price, which slips UNDER
  // the 0.01x-100x band the bar candidate is held to and would print -98.99%.
  // Hence the tighter plausiblePriceMove check against the bars.
  const glitchedPrev = parseYahooQuote(wedChart([C_FRI, C_MON], [J_FRI, J_MON], C_TUE * 100),
    'JSE', { now: NOW_WED_OPEN });
  ok('DIVISOR FLIP in meta previousClose: rejected, bar kept',
    glitchedPrev.prevClose === 4800, glitchedPrev.prevClose);

  // No meta previous close at all: unchanged behaviour, never a repair built on the
  // `price` the fallback chain collapses to (which would read 0.00%).
  const noMeta = parseYahooQuote(wedChart([C_FRI, C_MON], [J_FRI, J_MON], undefined),
    'JSE', { now: NOW_WED_OPEN });
  ok('NO meta previousClose: bar kept, behaviour unchanged',
    noMeta.prevClose === 4800, noMeta.prevClose);

  // A long weekend is NOT a gap, so a stale meta cannot hijack a healthy series.
  // Fri -> Mon: weekdaysBetween is 0, meta is never consulted. This is the guard
  // that lets the repair coexist with derivePrevClose's documented distrust of meta.
  const MON_OPEN = Date.parse('2026-08-03T08:07:00Z');
  const monChart = {
    meta: {
      regularMarketPrice: 490000, currency: 'ZAc', shortName: 'Naspers',
      regularMarketPreviousClose: 400000,       // stale/wrong on purpose
      chartPreviousClose: C_FRI,
      regularMarketTime: S('2026-08-03T08:05:00Z'), marketState: 'REGULAR'
    },
    timestamp: [S('2026-07-30T07:00:00Z'), J_FRI], indicators: { quote: [{ close: [460000, C_FRI] }] }
  };
  const longWeekend = parseYahooQuote(monChart, 'JSE', { now: MON_OPEN });
  ok('LONG WEEKEND (Fri->Mon): no gap, stale meta ignored, Friday kept',
    longWeekend.prevClose === 4700, longWeekend.prevClose);

  // deriveDayMove reports which source won, so a repair cannot pass unnoticed.
  const bars = [{ t: J_FRI * 1000, p: 47 }, { t: J_MON * 1000, p: 48 }];
  ok('prevCloseSource: bars when the series is trusted',
    deriveDayMove(bars, 50, 48, 'JSE', { now: NOW_WED_OPEN, lastTick: TICK_WED * 1000 }).prevCloseSource === 'bars');
  ok('prevCloseSource: meta when the gap is repaired',
    deriveDayMove(bars, 50, 48, 'JSE', { now: NOW_WED_OPEN, lastTick: TICK_WED * 1000, metaPrevClose: 49.4112 })
      .prevCloseSource === 'meta');
}

// weekdaysBetween — the gap detector on its own.
{
  const w = PBCore.weekdaysBetween;
  ok('exports weekdaysBetween', typeof w === 'function');
  ok('wB: adjacent weekdays → 0', w('2026-08-04', '2026-08-05') === 0);
  ok('wB: Fri -> Mon (a weekend is not a missing session) → 0', w('2026-07-31', '2026-08-03') === 0);
  ok('wB: Mon -> Wed (one session missing) → 1', w('2026-08-03', '2026-08-05') === 1);
  ok('wB: Fri -> Tue (one session missing across a weekend) → 1', w('2026-07-31', '2026-08-04') === 1);
  ok('wB: same day → 0', w('2026-08-05', '2026-08-05') === 0);
  ok('wB: reversed order → 0 (never negative)', w('2026-08-05', '2026-08-03') === 0);
  ok('wB: non-string input → 0', w(null, '2026-08-05') === 0 && w('2026-08-05', undefined) === 0);
  ok('wB: absurd span short-circuits instead of walking', w('2020-01-02', '2026-08-05') === 99);
  // A DST boundary must not shift a date across midnight: both keys are parsed at
  // UTC noon precisely so this stays true in every zone (hot-topics-dates.test.mjs
  // pins the same trap for the earnings calendar). 2026-03-08 is a 23-hour day in
  // New York.
  ok('wB: DST day-roll (US spring forward) still reads as adjacent',
    w('2026-03-06', '2026-03-09') === 0);
}

// regularTickAfterBars directly — the guard's whole truth table. The regular-HOURS
// condition is what keeps the ORCL fix intact: a US pre/post print also lands on a
// day the daily series has no bar for, and must never be believed as a close.
{
  const bar = t => ({ t: t * 1000, p: 1 });
  const jseBars = [bar(J_MON)], usBars = [bar(MON), bar(TUE)];
  ok('exports regularTickAfterBars', typeof PBCore.regularTickAfterBars === 'function');
  ok('rTAB: JSE close print on a day the series lacks → that day',
    PBCore.regularTickAfterBars(jseBars, Date.parse('2026-08-04T15:00:00Z'), 'JSE') === '2026-08-04');
  ok('rTAB: series level with the tape → null',
    PBCore.regularTickAfterBars([bar(J_MON), bar(J_TUE)], Date.parse('2026-08-04T15:00:00Z'), 'JSE') === null);
  ok('rTAB: US PRE-market print on a later day → null (the ORCL trap)',
    PBCore.regularTickAfterBars(usBars, Date.parse('2026-08-05T10:00:00Z'), 'US') === null);
  ok('rTAB: US POST print on a later day → null',
    PBCore.regularTickAfterBars([bar(FRI), bar(MON)], Date.parse('2026-08-04T22:00:00Z'), 'US') === null);
  ok('rTAB: US regular-hours print with no bar yet → today (agrees with the open branch)',
    PBCore.regularTickAfterBars(usBars, Date.parse('2026-08-05T13:45:00Z'), 'US') === '2026-08-05');
  ok('rTAB: tick older than the last bar → null',
    PBCore.regularTickAfterBars([bar(J_MON), bar(J_TUE)], Date.parse('2026-08-03T15:00:00Z'), 'JSE') === null);
  ok('rTAB: no tick → null', PBCore.regularTickAfterBars(jseBars, null, 'JSE') === null);
  ok('rTAB: empty bars → null', PBCore.regularTickAfterBars([], Date.parse('2026-08-04T15:00:00Z'), 'JSE') === null);
  ok('rTAB: untimestamped bar → null',
    PBCore.regularTickAfterBars([{ t: null, p: 1 }], Date.parse('2026-08-04T15:00:00Z'), 'JSE') === null);
}

// ─── Session matrix — price and prevClose always bracket ONE session ──────────
const matrix = [
  ['REGULAR HOURS (live)', [196, 200, 218], [FRI, MON, TUE], 218, '2026-08-04T15:00:00Z', '2026-08-04T15:00:00Z', 218, 200, '9.00'],
  ['JUST AFTER OPEN (no daily bar yet)', [196, 200], [FRI, MON], 218, '2026-08-04T13:35:00Z', '2026-08-04T13:35:00Z', 218, 200, '9.00'],
  ['OVERNIGHT (closed, post over)', [196, 200, 218], [FRI, MON, TUE], 222.36, '2026-08-04T21:30:00Z', '2026-08-05T06:00:00Z', 218, 200, '9.00'],
  ['WEEKEND (Saturday)', [196, 200, 218], [FRI, MON, TUE], 222.36, '2026-08-04T21:30:00Z', '2026-08-08T12:00:00Z', 218, 200, '9.00'],
  ['HOLIDAY (clock says open, nothing traded)', [196, 200], [FRI, MON], 200, '2026-08-03T20:00:00Z', '2026-08-04T15:00:00Z', 200, 196, '2.04']
];
for (const [label, closes, tss, metaPrice, tickIso, nowIso, wantPrice, wantPrev, wantPct] of matrix) {
  const q = parseYahooQuote(dailyChart(closes, tss, metaPrice, tickIso), 'US', { now: Date.parse(nowIso) });
  ok(`${label}: ${wantPct}%`,
    q.price === wantPrice && q.prevClose === wantPrev && pct(q.changePct) === wantPct,
    `price=${q.price} prev=${q.prevClose} pct=${pct(q.changePct)}`);
}

// CRYPTO trades 24/7, so meta's price is always the "regular" price and the
// session rule must never rewrite it to a bar close.
{
  const res = dailyChart([60000, 62000], [MON, TUE], 63000, '2026-08-04T21:30:00Z');
  res.meta.currency = 'USD';
  const q = parseYahooQuote(res, 'CRYPTO', { now: Date.parse('2026-08-04T21:35:00Z') });
  ok('CRYPTO: keeps the live meta price (no session to be outside of)', q.price === 63000, q.price);
}

// ─── deriveDayMove directly: fallbacks and guards ────────────────────────────
{
  const bars = [{ t: FRI * 1000, p: 196 }, { t: MON * 1000, p: 200 }, { t: TUE * 1000, p: 218 }];
  const at = iso => ({ now: Date.parse(iso) });
  ok('deriveDayMove: empty bars → fallback untouched',
    deriveDayMove([], 218, 999, 'US', at('2026-08-04T21:00:00Z')).prevClose === 999);
  ok('deriveDayMove: livePrice <= 0 → fallback untouched',
    deriveDayMove(bars, 0, 999, 'US', at('2026-08-04T21:00:00Z')).prevClose === 999);
  // Unit mismatch (cents vs dollars): 200/0.5 = 400x → rejected, same guard as
  // derivePrevClose. Real moves, including flash crashes, still pass through.
  ok('deriveDayMove: unit-mismatch ratio guard rejects the candidate',
    deriveDayMove(bars, 0.5, 999, 'US', at('2026-08-04T21:00:00Z')).prevClose === 999);
  // An intraday chart's bars all share one day. The previous close must come from
  // the caller's fallback, never from the adjacent bar (= the previous MINUTE),
  // which would report a ~0.00% day move.
  const minutes = [];
  for (let t = REG_TUE.start; t < REG_TUE.start + 600; t += 60) minutes.push({ t: t * 1000, p: 217.9 });
  minutes.push({ t: (REG_TUE.start + 600) * 1000, p: 218 });
  const intraMove = deriveDayMove(minutes, 218, 200, 'US', at('2026-08-04T15:00:00Z'));
  ok('deriveDayMove: single-day (intraday) bars fall back, not to the previous minute',
    intraMove.prevClose === 200, intraMove.prevClose);
}

// ─── End-to-end through the real fetchQuote ──────────────────────────────────
// Both numbers Yahoo shows, separately, out of the actual provider path.
//
// fetchQuote reads the wall clock (no injectable `now`), so the fixtures here are
// built RELATIVE to it: the daily chart's last bar is dated today and the intraday
// chart's post window brackets this instant. That pins the same 9.00% / 2.00%
// split at any hour the suite happens to run, instead of only during the one
// session the literal 2026-08-04 timestamps above would land in.
{
  PBData.configure({ indicatorCatalog: {} });
  const nowSec = Math.floor(Date.now() / 1000);
  const DAY = 86400;
  const dTs = [nowSec - 4 * DAY, nowSec - 3 * DAY, nowSec];
  // marketState POST is what makes this deterministic at any wall-clock hour: it
  // is the same signal a half-day early close sends, and it is what tells
  // fetchQuote to go get the intraday chart regardless of the clock kernel.
  const daily = { chart: { result: [{
    meta: { regularMarketPrice: 222.36, currency: 'USD', shortName: 'Oracle',
            chartPreviousClose: 200, regularMarketTime: nowSec, marketState: 'POST' },
    timestamp: dTs, indicators: { quote: [{ close: [196, 200, 218] }] }
  }] } };
  // now sits inside `post`; the regular window just ended and holds the 218 close.
  const reg = { start: nowSec - 8 * 3600, end: nowSec - 3600 };
  const wins = { pre: { start: reg.start - 5 * 3600, end: reg.start }, regular: reg,
                 post: { start: reg.end, end: nowSec + 3600 } };
  const ts = [], closes = [];
  for (let t = reg.start; t < reg.end; t += 3600) { ts.push(t); closes.push(218); }
  ts.push(reg.end + 60); closes.push(220);
  ts.push(nowSec - 60); closes.push(222.36);
  const intra = { chart: { result: [{
    meta: { regularMarketPrice: 222.36, currency: 'USD', regularMarketTime: nowSec,
            currentTradingPeriod: wins },
    timestamp: ts, indicators: { quote: [{ close: closes }] }
  }] } };
  const seen = [];
  globalThis.fetch = async (u) => {
    const dec = decodeURIComponent(u);
    seen.push(dec);
    return { ok: true, text: async () => JSON.stringify(dec.includes('interval=1m') ? intra : daily) };
  };
  const q = await PBData.fetchQuote('ORCL', 'US');
  // The daily chart must NOT carry includePrePost: with it, the current day's
  // daily bar absorbs after-hours trades and the "regular close" is no longer one.
  const dailyReq = seen.find(u => u.includes('interval=1d'));
  ok('fetchQuote: daily chart requested WITHOUT includePrePost', !!dailyReq && !dailyReq.includes('includePrePost'), dailyReq);
  const intraReq = seen.find(u => u.includes('interval=1m'));
  ok('fetchQuote: intraday chart still requested WITH includePrePost',
    !intraReq || intraReq.includes('includePrePost=true'), intraReq);
  if (q) {
    ok('fetchQuote: day move = regular session', pct(q.changePct) === '9.00', pct(q.changePct) + '%');
    ok('fetchQuote: price is the regular close', q.price === 218, q.price);
    ok('fetchQuote: after-hours reported separately', pct(q.extChangePct) === '2.00', pct(q.extChangePct) + '%');
    ok('fetchQuote: extPrice is the after-hours print', near(q.extPrice, 222.36), q.extPrice);
    // 9.00 + 2.00 = 11.18% compounded — the number Jan saw. The whole point is
    // that it never appears as one figure again.
    ok('fetchQuote: the two are never combined into one chip',
      pct(q.changePct) === '9.00' && pct((q.price * (1 + q.extChangePct / 100) / q.prevClose - 1) * 100) === '11.18');
  } else {
    ok('fetchQuote returned a quote', false);
  }
}

// ─── fetchQuoteLight: the heatmap must not disagree with the holding row ─────
// Same price-selection rule, same lagging-series hole. Fixtures are built
// relative to the wall clock (fetchQuoteLight takes no injectable `now`), with
// the tick placed at 12:00 SAST so it lands inside the JSE regular window on a
// market-local day AFTER the newest bar.
{
  PBData.configure({ indicatorCatalog: {} });
  const DAY = 86400;
  const utcMid = (backDays, hh) => {
    const d = new Date(Date.now() - backDays * DAY * 1000);
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hh, 0, 0) / 1000);
  };
  const bars = [utcMid(3, 7), utcMid(2, 7)];   // 09:00 SAST opens
  const tick = utcMid(1, 10);                  // 12:00 SAST, one market day later
  const payload = { chart: { result: [{
    // POSTPOST rather than CLOSED so `outsideRegular` is asserted by the FEED, not
    // by the wall clock: the only thing that can then switch it back off is the
    // lagging-series guard under test, at any hour the suite runs.
    meta: { regularMarketPrice: C_TUE, currency: 'ZAc', chartPreviousClose: C_MON,
            regularMarketTime: tick, marketState: 'POSTPOST' },
    timestamp: bars, indicators: { quote: [{ close: [C_FRI, C_MON] }] }
  }] } };
  globalThis.fetch = async () => ({ ok: true, text: async () => JSON.stringify(payload) });
  const light = await PBData.fetchQuoteLight('NPN', 'JSE');
  ok('fetchQuoteLight: lagging series → meta close, not the stale bar (was 4800)',
    light && light.price === 4941.12, light && light.price);
  ok('fetchQuoteLight: and its % is that session\'s move',
    light && pct(light.changePct) === '2.94', light && pct(light.changePct));
}

// ─── The intraday splice must not drag the price back a session ──────────────
// The daily and 1m charts are separate requests and can land on different proxies
// with different cache ages. A 1m chart still serving the PREVIOUS session hands
// back an ext.regPrice from that session; splicing it would undo the fix above.
// Runs against whichever of US/ASX is currently outside its regular session, so
// the `phase` branch under test is reached at any hour.
{
  PBData.configure({ indicatorCatalog: {} });
  const MKT = ['US', 'ASX'].find(m => PBCore.marketSession(m).phase !== 'open') || 'US';
  const CCY = MKT === 'US' ? 'USD' : 'AUD';
  const nowSec = Math.floor(Date.now() / 1000), DAY = 86400, HOUR = 3600;
  // Daily chart: healthy, newest bar dated today, close 218.
  const daily = { chart: { result: [{
    meta: { regularMarketPrice: 218, currency: CCY, chartPreviousClose: 200,
            regularMarketTime: nowSec, marketState: 'POST' },
    timestamp: [nowSec - 2 * DAY, nowSec - DAY, nowSec],
    indicators: { quote: [{ close: [196, 200, 218] }] }
  }] } };
  // Intraday chart: a whole session behind — its regular window sits ~27h back,
  // and its post window is over, so deriveIntradayExt returns a FINAL reading
  // whose regPrice (190) belongs to that earlier session.
  const reg = { start: nowSec - 30 * HOUR, end: nowSec - 27 * HOUR };
  const wins = { pre: { start: reg.start - 5 * HOUR, end: reg.start }, regular: reg,
                 post: { start: reg.end, end: reg.end + HOUR } };
  const ts = [], closes = [];
  for (let t = reg.start; t < reg.end; t += HOUR) { ts.push(t); closes.push(190); }
  ts.push(reg.end + 60); closes.push(193);
  const intra = { chart: { result: [{
    meta: { regularMarketPrice: 193, currency: CCY, regularMarketTime: reg.end,
            currentTradingPeriod: wins },
    timestamp: ts, indicators: { quote: [{ close: closes }] }
  }] } };
  globalThis.fetch = async (u) => {
    const dec = decodeURIComponent(u);
    return { ok: true, text: async () => JSON.stringify(dec.includes('interval=1m') ? intra : daily) };
  };
  const q = await PBData.fetchQuote('TEST', MKT);
  ok(`splice guard (${MKT}): a session-behind intraday chart cannot override the daily close`,
    !!q && q.price === 218, q && q.price);
  ok(`splice guard (${MKT}): the day move stays the daily pair`,
    !!q && pct(q.changePct) === '9.00', q && pct(q.changePct));
}

// ─── The JSE morning of 2026-12-22, on Yahoo's REAL payloads ─────────────────
// Every fixture above that repairs a gap hands parseYahooQuote a
// regularMarketPreviousClose. Yahoo had stopped sending that field on the daily
// chart, so those tests were green while the repair could never fire in the app and
// the SA book showed Monday + Tuesday as "today" (Naspers +4.84%, truly -0.77%).
// These are the untouched responses, checked against Yahoo's own change figure.
{
  const { quotes } = JSON.parse(readFileSync(new URL('./fixtures/day-move/yahoo-2026-12-22.json', import.meta.url), 'utf8'));
  const { yahooPreviousClose } = PBCore;
  const was = { 'NPN.JO': 4.70, 'GND.JO': 7.59, 'STX40.JO': 2.22, 'STXNDQ.JO': 2.83,
                'VOD.L': 1.18, 'AZN.L': -0.44, 'SAP.DE': 2.10, 'MC.PA': 1.41, 'ASML.AS': 1.82 };
  for (const [sym, { market, capturedAt, result }] of Object.entries(quotes)) {
    const m = result.meta;
    ok(`REAL ${sym}: the payload carries no previous-close field`,
      !('regularMarketPreviousClose' in m) && !('previousClose' in m));
    if (market === 'CRYPTO') continue;
    const q = parseYahooQuote(result, market, { now: capturedAt });
    ok(`REAL ${sym} (${market}): day move is Yahoo's own ${m.regularMarketChangePercent}%${sym in was ? ` (was ${was[sym]}%)` : ''}`,
      near(q.changePct, m.regularMarketChangePercent, 0.002), q.changePct.toFixed(3));
    ok(`REAL ${sym}: filed under the session its last tick came from`,
      q.sessionDay === marketDayKey(m.regularMarketTime * 1000, market), q.sessionDay);
  }
  const at = sym => parseYahooQuote(quotes[sym].result, quotes[sym].market, { now: quotes[sym].capturedAt });
  // Exact, not back-solved from a percentage rounded to 3 decimals.
  ok('REAL NPN: prevClose is Monday\'s official close, R712.94', at('NPN.JO').prevClose === 712.94, at('NPN.JO').prevClose);
  // Friday AND Monday are null here: "today" was three sessions long.
  ok('REAL STX40: two missing bars still land on Monday, R101.90', at('STX40.JO').prevClose === 101.9, at('STX40.JO').prevClose);
  // The closing-auction print (16:50 against a 16:35 close) is not extended hours.
  ok('REAL VOD: Monday\'s 125.6p close, not Friday\'s 124.45p', near(at('VOD.L').price, 1.256), at('VOD.L').price);
  // Yahoo's crypto change is a rolling 24h one: the UTC-day bar stays in charge.
  const btc = quotes['BTC-USD'];
  ok('REAL BTC: the 24h change is never used as a previous close',
    yahooPreviousClose(btc.result.meta, 'CRYPTO') === null
    && near(at('BTC-USD').prevClose, btc.result.indicators.quote[0].close.at(-2), 1e-3), at('BTC-USD').prevClose);

  // Which of Yahoo's two change figures is believed.
  const m = { regularMarketPrice: 100, regularMarketChangePercent: 2.041 };           // true close 98
  ok('yahooPreviousClose: fullday supplies the exact close when it agrees',
    yahooPreviousClose({ ...m, fulldayPrice: 100, fulldayChange: 2 }, 'US') === 98);
  ok('yahooPreviousClose: a fullday figure from another session is ignored',
    near(yahooPreviousClose({ ...m, fulldayPrice: 104, fulldayChange: 4 }, 'US'), 98, 0.001));
  ok('yahooPreviousClose: an explicit previous close still wins',
    yahooPreviousClose({ ...m, regularMarketPreviousClose: 97 }, 'US') === 97);
  ok('yahooPreviousClose: chartPreviousClose alone is no evidence',
    yahooPreviousClose({ regularMarketPrice: 100, chartPreviousClose: 90 }, 'US') === null);

  // Meta describes the session of its own tick; it may not repair another one.
  const bars = [{ t: Date.parse('2026-12-17T07:00:00Z'), p: 100 }, { t: Date.parse('2026-12-22T07:00:00Z'), p: 110 }];
  const move = lastTick => deriveDayMove(bars, 110, 100, 'JSE',
    { now: Date.parse('2026-12-22T08:00:00Z'), lastTick, metaPrevClose: 108 });
  ok('gap repair: applies when the tick is from the session being priced',
    move(Date.parse('2026-12-22T07:40:00Z')).prevClose === 108);
  ok('gap repair: declines when the tick is from an earlier session',
    move(Date.parse('2026-12-21T14:00:00Z')).prevClose === 100);

  // End to end through both fetch paths, at the captured moment: the row and the
  // heatmap tile must agree, and the TFSA book must be right as well as the SA one.
  const realNow = Date.now;
  PBData.configure({ indicatorCatalog: {} });
  try {
    for (const [sym, ticker, mkt] of [['GND.JO', 'GND', 'JSE'], ['STX40.JO', 'STX40', 'TFSA']]) {
      const { capturedAt, result } = quotes[sym];
      Date.now = () => capturedAt;
      globalThis.fetch = async () => ({ ok: true, text: async () => JSON.stringify({ chart: { result: [result] } }) });
      const want = result.meta.regularMarketChangePercent;
      const full = await PBData.fetchQuote(ticker, mkt), light = await PBData.fetchQuoteLight(ticker, mkt);
      ok(`REAL ${sym} via fetchQuote (${mkt}): ${want}%`, !!full && near(full.changePct, want, 0.002), full && full.changePct);
      ok(`REAL ${sym} via fetchQuoteLight: same number`, !!light && near(light.changePct, full.changePct), light && light.changePct);
      ok(`REAL ${sym}: reads as live and counts in Today`,
        PBCore.quoteSessionState(full, mkt, capturedAt) === 'live' && full.sessionDay === '2026-12-22');
    }
  } finally { Date.now = realNow; }
}

// ─── New York's closing auction prints AFTER 16:00 (2026-12-23) ──────────────
// 29 of the 145 largest US shares closed at 16:02-16:03 the day before, all on the NYSE. That
// was refused as an extended-hours print, and Yahoo's bar for the day stays null until the next
// one opens, so all night Oracle read $120.98, +0.43% (Monday's) for a true $118.06, -2.41%.
{
  const { quotes } = JSON.parse(readFileSync(new URL('./fixtures/day-move/yahoo-2026-12-23-nyse.json', import.meta.url), 'utf8'));
  for (const [sym, { market, capturedAt, result }] of Object.entries(quotes)) {
    const m = result.meta, q = parseYahooQuote(result, market, { now: capturedAt });
    ok(`REAL ${sym}: the last close is Yahoo's own, ${m.regularMarketPrice}`, q.price === m.regularMarketPrice, q.price);
    ok(`REAL ${sym}: and so is the move, ${m.regularMarketChangePercent}%`, near(q.changePct, m.regularMarketChangePercent, 0.002), q.changePct);
    ok(`REAL ${sym}: filed under the day it closed`, q.sessionDay === '2026-12-22', q.sessionDay);
  }
  const monday = [{ t: Date.parse('2026-12-18T14:30:00Z'), p: 100 }, { t: Date.parse('2026-12-21T14:30:00Z'), p: 101 }];
  const at = hhmm => PBCore.regularTickAfterBars(monday, Date.parse(`2026-12-22T${hhmm}:00Z`), 'US');
  ok('a print up to ten past four is the auction', at('21:03') === '2026-12-22' && at('21:10') === '2026-12-22');
  ok('a later one is after-hours trading, and never a close', at('21:11') === null && at('23:30') === null && at('14:29') === null);
}

// ─── Anti-drift source guards ────────────────────────────────────────────────
import { readFileSync } from 'node:fs';
const coreSrc = readFileSync(new URL('../../pb-core.js', import.meta.url), 'utf8');
const dataSrc = readFileSync(new URL('../../pb-data.js', import.meta.url), 'utf8');
ok('pb-core defines deriveDayMove', /function\s+deriveDayMove\s*\(/.test(coreSrc));
// The window is a proximity heuristic, not the assertion — what matters is that
// parseYahooQuote still DELEGATES rather than deriving the move inline. It went
// red at 5000 purely because the metaPrevClose comment landed in between, which is
// a false negative: the delegation was untouched. Sized with headroom so prose
// cannot fail it again.
ok('parseYahooQuote routes through deriveDayMove',
  /function\s+parseYahooQuote[\s\S]{0,6500}?deriveDayMove\(/.test(coreSrc));
ok('deriveIntradayExt no longer baselines on meta.regularMarketPrice',
  !/regularPrice\s*=\s*meta\.regularMarketPrice/.test(coreSrc));
ok('the daily quote URLs carry no includePrePost',
  !/interval=1d&range=5d&includePrePost/.test(dataSrc));
ok('the intraday quote URL still carries includePrePost',
  /interval=1m&range=1d&includePrePost=true/.test(dataSrc));
ok('the splice never writes meta price straight into `price`',
  !/price:\s*fresh\.price,/.test(dataSrc));
ok('pb-core defines regularTickAfterBars', /function\s+regularTickAfterBars\s*\(/.test(coreSrc));
ok('pb-core exports regularTickAfterBars', /\n\s*regularTickAfterBars,/.test(coreSrc));
ok('deriveDayMove consults regularTickAfterBars',
  /function\s+deriveDayMove[\s\S]{0,3000}?regularTickAfterBars\(/.test(coreSrc));
ok('parseYahooQuote consults regularTickAfterBars before taking the bar',
  /function\s+parseYahooQuote[\s\S]{0,5000}?regularTickAfterBars\([\s\S]{0,600}?price\s*=\s*lastBar\.p/.test(coreSrc));
// The regular-hours condition is the ORCL fix's load-bearing half: without it a
// pre/post print on a later day would be believed as a regular close again.
ok('regularTickAfterBars gates on the regular window, not just the day',
  /function\s+regularTickAfterBars[\s\S]{0,2000}?mins\s*>=\s*regOpen\s*&&\s*mins\s*<=\s*regClose \+ CLOSING_PRINT_MINS/.test(coreSrc));
ok('fetchQuoteLight delegates to the same guard, no private copy',
  /outsideRegular[\s\S]{0,400}?regularTickAfterBars\(/.test(dataSrc));
ok('the intraday splice checks the ext reading is not a session behind',
  /extRegUsable[\s\S]{0,200}?extRegDay\s*>=\s*quote\.sessionDay/.test(dataSrc));
ok('parseStooqCsv reads its own session date, not just the closes',
  /function\s+parseStooqCsv[\s\S]{0,2500}?sessionDay:\s*dateCol/.test(dataSrc));
ok('quoteTradedToday rejects a quote anchored to another session',
  /function\s+quoteTradedToday[\s\S]{0,1500}?quote\.sessionDay\s*!==\s*marketDayKey\(nowMs, market\)/.test(coreSrc));

ok('both quote paths read Yahoo\'s previous close through the one helper',
  /function\s+parseYahooQuote[\s\S]{0,2000}?yahooPreviousClose\(/.test(coreSrc)
  && /function\s+fetchQuoteLight[\s\S]{0,5000}?yahooPreviousClose\(/.test(dataSrc)
  && !/meta\.regularMarketPreviousClose/.test(dataSrc));

// 4-day closure (JSE Easter 2027: Thu 25-03 -> Tue 30-03). Bars are stamped at the
// OPEN, so at 09:20 the last bar is 5 days + 20 min old; the 5-day staleness bound
// rejected it and Wednesday's close became the anchor (+3.92% for a true +1.92%).
{
  const bar = (d, p) => ({ t: Date.parse(d + 'T07:00:00Z'), p });
  const bars = [bar('2027-03-22', 100), bar('2027-03-23', 101), bar('2027-03-24', 102), bar('2027-03-25', 104)];
  const m = PBCore.deriveDayMove(bars, 106, 103, 'JSE', { now: Date.parse('2027-03-30T07:20:00Z'), lastTick: Date.parse('2027-03-30T07:19:00Z'), metaPrevClose: 104 });
  ok('Easter Tuesday anchors to Thursday\'s close, not Wednesday\'s', m.prevClose === 104 && m.sessionDay === '2027-03-30', JSON.stringify(m));
}

// Making a date reader is slow (30 ms per US price in Safari's engine when every one-minute bar got its
// own), and it held up whatever was under a finger. One per kind and time zone, however many bars.
{
  const Real = Intl.DateTimeFormat; let made = 0;
  Intl.DateTimeFormat = function (...a) { made++; return new Real(...a); };
  const t0 = Date.parse('2026-12-22T14:30:00Z') / 1000, now = (t0 + 389 * 60) * 1000;
  const minutes = Array.from({ length: 390 }, (_, i) => t0 + i * 60), result = { meta: { currency: 'USD', regularMarketPrice: 110, regularMarketTime: t0 + 389 * 60, chartPreviousClose: 109 }, timestamp: minutes, indicators: { quote: [{ close: minutes.map((_, i) => 100 + i / 39) }] } };
  const day = new Set();
  for (let i = 0; i < 20; i++) { const q = parseYahooQuote(result, 'US', { now }); day.add(q.sessionDay + ' ' + PBCore.quoteTradedToday(q, 'US', now) + ' ' + PBCore.marketSession('US', now).phase); }
  Intl.DateTimeFormat = Real;
  ok('20 US prices of 390 bars make at most one date reader of each kind', made <= 3, made);
  ok('and read the same day every time', day.size === 1 && [...day][0].startsWith('2026-12-22 '), [...day].join());
}

console.log(failures === 0 ? '\nAll day-move tests passed' : `\n${failures} test(s) failed`);
process.exit(failures === 0 ? 0 : 1);
