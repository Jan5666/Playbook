// The US OVERNIGHT session (NYSE Arca / Nasdaq, 21:00 -> 04:00 ET, Sunday to
// Thursday evenings, first session Sun 6 Dec 2026 21:00 EST).
//   node backend/test/overnight-session.test.mjs
//
// What changed for the app, measured against Yahoo on 2026-12-11 at 03:23-03:45 ET:
//   - the 1m chart (includePrePost) carries NO overnight bars: its last bar is
//     19:59 ET, so deriveIntradayExt can never see the session;
//   - meta.fulldayPrice DOES move live overnight (AAPL 340.40 -> 340.22 -> 340.77
//     inside 20 minutes) and is present on the daily (1d/5d) response too, while
//     regularMarketPrice / regularMarketTime stay on the 16:00 close.
// Before this, 04:00-11:00 SAST read as 'closed', every US quote was 'settled' and
// skipped by the poll, and the row kept last night's after-hours chip all morning.
// Jan's calls (2026-12-11): an "Overnight" chip like pre/post, measured from the
// last regular close; the US badge reads "Overnight"; the estimate band includes
// it; overnight names re-poll at most every 5 minutes, JSE first.
import PBCore from '../../pb-core.js';
import PBData from '../../pb-data.js';

let failures = 0;
const ok = (n, c, got) => { console.log(`${c ? '  ok  ' : ' FAIL '} ${n}${c ? '' : '  -- got ' + JSON.stringify(got)}`); if (!c) failures++; };

// December 2026 is EST (UTC-5). 10 Dec = Thursday, 11 Dec = Friday.
const et = (day, h, m = 0) => Date.UTC(2026, 11, day, h + 5, m);
const phase = (t, mk = 'US') => PBCore.marketSession(mk, t).phase;

// ─── 1. The clock ────────────────────────────────────────────────────────────
console.log('1. marketSession');
ok('Thu 21:00 ET opens the overnight session', phase(et(10, 21)) === 'overnight', phase(et(10, 21)));
ok('Fri 03:30 ET is overnight (measured live on Yahoo)', phase(et(11, 3, 30)) === 'overnight');
ok('Fri 03:59 ET still overnight', phase(et(11, 3, 59)) === 'overnight');
ok('Fri 04:00 ET hands over to pre-market', phase(et(11, 4)) === 'pre');
ok('Thu 20:00-21:00 ET is the daily break: closed', phase(et(10, 20, 30)) === 'closed' && phase(et(10, 20, 59)) === 'closed');
ok('Fri 21:00 ET: no Friday-night session', phase(et(11, 21)) === 'closed');
ok('Sat 03:00 ET closed', phase(et(12, 3)) === 'closed');
ok('Sun 20:59 ET closed', phase(et(13, 20, 59)) === 'closed');
ok('Sun 21:00 ET opens Monday\'s overnight', phase(et(13, 21)) === 'overnight');
ok('Mon 03:59 ET overnight, Mon 09:30 open, Mon 16:00 post',
  phase(et(14, 3, 59)) === 'overnight' && phase(et(14, 9, 30)) === 'open' && phase(et(14, 16)) === 'post');
ok('before the first session (Fri 4 Dec 03:00 ET) it was closed, as it really was',
  phase(et(4, 3)) === 'closed');
ok('the first session: Sun 6 Dec 20:59 EST closed, 21:00 EST overnight',
  phase(et(6, 20, 59)) === 'closed' && phase(et(6, 21)) === 'overnight');
// EDT: 23:00 EDT Mon 12 Jul 2027 = 03:00Z Tue.
ok('DST: 23:00 EDT is overnight', phase(Date.UTC(2027, 6, 13, 3, 0)) === 'overnight');
ok('JSE never has an overnight phase', ['JSE', 'TFSA', 'LSE'].every(m => phase(et(11, 3, 30), m) !== 'overnight'));
ok('overnight carries the next-open label', !!PBCore.marketSession('US', et(11, 3, 30)).nextOpen);
ok('marketOpen() is unchanged overnight (the Worker alert cron and poll cadence keep their meaning)',
  PBCore.marketOpen('US', et(11, 3, 30)) === false && PBCore.marketOpen('US', et(11, 4, 30)) === true);

// ─── 2. Session state and settling ──────────────────────────────────────────
console.log('2. quoteSessionState / quoteSettled');
const thuClose = { price: 341.43, prevClose: 352.27, sessionDay: '2026-12-10',
                   regularMarketTime: et(10, 16), fetchedAt: et(10, 20, 45) };   // quotes keep ms
ok('morning half: Thursday\'s quote reads atClose', PBCore.quoteSessionState(thuClose, 'US', et(11, 3, 30)) === 'atClose');
ok('evening half: Thursday\'s quote reads atClose', PBCore.quoteSessionState(thuClose, 'US', et(10, 22)) === 'atClose');
ok('a fetch in the 20:00-21:00 break, after the grace, is settled inside the break',
  PBCore.quoteSettled(thuClose, 'US', et(10, 20, 55)) === true);
ok('...and stops being settled the moment the overnight session opens',
  PBCore.quoteSettled(thuClose, 'US', et(10, 21)) === false);
ok('nothing is settled while overnight trades',
  PBCore.quoteSettled({ ...thuClose, fetchedAt: et(11, 3, 0) }, 'US', et(11, 3, 30)) === false);

// ─── 3. The 5-minute overnight poll throttle ─────────────────────────────────
console.log('3. quoteOvernightFresh');
const NOW = et(11, 3, 30);
const q = (fetchedAt, extra) => ({ ...thuClose, fetchedAt, ...extra });
ok('fetched 2 min ago: fresh (the poll skips it)', PBCore.quoteOvernightFresh(q(NOW - 120000), 'US', NOW) === true);
ok('fetched 4:20 ago: still fresh', PBCore.quoteOvernightFresh(q(NOW - 260000), 'US', NOW) === true);
// The 5-minute closed-market poll stamps fetchedAt when the quote LANDS, so the next
// tick sees it a few seconds under 5:00. It must be due then, or the cadence doubles.
ok('fetched 4:55 ago (next 5-min tick, after a 5 s fetch): due, not skipped to 10 min',
  PBCore.quoteOvernightFresh(q(NOW - 295000), 'US', NOW) === false);
ok('fetched 5 min ago: due', PBCore.quoteOvernightFresh(q(NOW - PBCore.OVERNIGHT_POLL_MS), 'US', NOW) === false);
ok('OVERNIGHT_POLL_MS is 5 minutes (Jan\'s call)', PBCore.OVERNIGHT_POLL_MS === 300000);
ok('a future fetchedAt never holds a symbol back', PBCore.quoteOvernightFresh(q(NOW + 60000), 'US', NOW) === false);
ok('no fetchedAt: due', PBCore.quoteOvernightFresh(q(undefined), 'US', NOW) === false);
ok('no price: due', PBCore.quoteOvernightFresh(q(NOW - 1000, { price: null }), 'US', NOW) === false);
ok('outside overnight it never throttles (pre-market)', PBCore.quoteOvernightFresh(q(et(11, 4, 29)), 'US', et(11, 4, 30)) === false);
ok('outside overnight it never throttles (JSE in session)',
  PBCore.quoteOvernightFresh({ price: 1, sessionDay: '2026-12-11', fetchedAt: NOW - 1000 }, 'JSE', NOW) === false);
// Evening half: Thursday's session has run, so a WEDNESDAY quote is 'stale'.
const wed = { price: 352.27, sessionDay: '2026-12-09', regularMarketTime: et(9, 16), fetchedAt: et(10, 21, 59) };
ok('a stale quote is never held back, however fresh the fetch', PBCore.quoteSessionState(wed, 'US', et(10, 22)) === 'stale'
  && PBCore.quoteOvernightFresh(wed, 'US', et(10, 22)) === false);

// ─── 4. The overnight reading ────────────────────────────────────────────────
console.log('4. deriveOvernightExt');
const meta = { currency: 'USD', regularMarketPrice: 341.43, fulldayPrice: 340.86 };
const r = PBCore.deriveOvernightExt(meta, 'US', 341.43, NOW);
ok('reads fulldayPrice against the last regular close', r && r.extKind === 'overnight' && r.extLive === true && r.extAsOf === NOW, r);
ok('extPrice / extChange / extChangePct', r && r.extPrice === 340.86
  && Math.abs(r.extChange - (340.86 - 341.43)) < 1e-9
  && Math.abs(r.extChangePct - (340.86 - 341.43) / 341.43 * 100) < 1e-9, r);
ok('NOT Yahoo\'s fulldayChangePercent (that one is vs the day BEFORE and folds Thursday in)',
  r && Math.abs(r.extChangePct - (-3.239)) > 1);
ok('not overnight -> null (pre/post keep the intraday chart)', PBCore.deriveOvernightExt(meta, 'US', 341.43, et(11, 4, 30)) === null);
ok('no fulldayPrice -> null', PBCore.deriveOvernightExt({ currency: 'USD' }, 'US', 341.43, NOW) === null);
ok('fulldayPrice 0 / string -> null', PBCore.deriveOvernightExt({ fulldayPrice: 0 }, 'US', 341.43, NOW) === null
  && PBCore.deriveOvernightExt({ fulldayPrice: '340' }, 'US', 341.43, NOW) === null);
ok('no trade yet (fulldayPrice == close) -> null, never a fake 0.00%',
  PBCore.deriveOvernightExt({ fulldayPrice: 341.43 }, 'US', 341.43, NOW) === null);
ok('an implausible print (100x) -> null', PBCore.deriveOvernightExt({ fulldayPrice: 34143 }, 'US', 341.43, NOW) === null);
ok('no regular close -> null', PBCore.deriveOvernightExt(meta, 'US', null, NOW) === null);
ok('JSE -> null (no overnight session)', PBCore.deriveOvernightExt({ currency: 'ZAc', fulldayPrice: 100 }, 'JSE', 1.2, NOW) === null);

// ─── 5. The Holdings estimate band and the sweep order ───────────────────────
console.log('5. extMoveEstimate / prioritizeSweep');
const est = PBCore.extMoveEstimate([
  { shares: 10, quote: { price: 100, extKind: 'overnight', extPrice: 101, extChange: 1, extChangePct: 1, extLive: true } },
  { shares: 5, quote: { price: 200, extKind: 'overnight', extPrice: 198, extChange: -2, extChangePct: -1, extLive: true } },
]);
ok('an all-overnight book reports kind "overnight"', est.kind === 'overnight' && est.counted === 2, est);
ok('share-weighted: (10*1 - 5*2) / (10*100 + 5*200) = 0%', Math.abs(est.change) < 1e-9 && Math.abs(est.pct) < 1e-9, est);
const mixed = PBCore.extMoveEstimate([
  { shares: 1, quote: { price: 100, extKind: 'overnight', extPrice: 101, extChange: 1, extChangePct: 1, extLive: true } },
  { shares: 1, quote: { price: 100, extKind: 'post', extPrice: 99, extChange: -1, extChangePct: -1, extLive: false } },
]);
ok('overnight beside a leftover after-close reading is "mixed", never claimed as one session', mixed.kind === 'mixed', mixed);
// 08:30Z Fri = 10:30 SAST (JSE open) = 03:30 ET (US overnight).
const T = Date.UTC(2026, 11, 11, 8, 30);
const prices = {
  [PBCore.priceKey('US', 'AAPL')]: { ...thuClose, fetchedAt: T - 400000 },
  [PBCore.priceKey('JSE', 'NPN')]: { price: 1200, sessionDay: '2026-12-11', fetchedAt: T - 60000 },
};
const order = PBCore.prioritizeSweep([{ market: 'US', ticker: 'AAPL' }, { market: 'JSE', ticker: 'NPN' }], prices, T);
ok('SA morning: the JSE book (in session) sweeps ahead of the overnight US book',
  order[0].ticker === 'NPN' && order[1].ticker === 'AAPL', order);

// ─── 6. fetchQuote: one request, the reading applied ─────────────────────────
console.log('6. fetchQuote overnight');
{
  const realNow = Date.now;
  Date.now = () => NOW;
  PBData.configure({ edgeBase: '' });
  PBData._setLastGoodProxy(null); PBData._resetProxyHealth(); PBData._resetStooqBackoff();
  // Daily (1d/5d) response as measured: four sessions, Thursday's close on the last
  // bar and in regularMarketPrice, the live overnight price in fulldayPrice.
  const days = [7, 8, 9, 10];
  const closes = [355.1, 350.2, 352.27, 341.43];
  const daily = (full) => JSON.stringify({ chart: { result: [{
    meta: { currency: 'USD', symbol: 'AAPL', regularMarketPrice: 341.43,
            regularMarketTime: Math.floor(et(10, 16) / 1000),
            ...(full != null ? { fulldayPrice: full } : {}) },
    timestamp: days.map(d => Math.floor(et(d, 9, 30) / 1000)),
    indicators: { quote: [{ close: closes }] } }], error: null } });
  let calls = [];
  let full = 340.86;
  globalThis.fetch = async (u) => {
    const url = decodeURIComponent(u);
    calls.push(url);
    if (url.includes('interval=1m')) return { ok: false, status: 503, text: async () => '' };
    return { ok: true, status: 200, text: async () => daily(full) };
  };
  const quote = await PBData.fetchQuote('AAPL', 'US');
  ok('the day move stays Thursday\'s (price = the regular close)', quote && Math.abs(quote.price - 341.43) < 1e-9, quote);
  ok('the Overnight chip is attached', quote && quote.extKind === 'overnight' && quote.extPrice === 340.86 && quote.extLive === true, quote);
  ok('tagged yahoo+overnight for Diagnostics', quote && quote.source === 'yahoo+overnight', quote && quote.source);
  ok('ONE request: the 1m chart (no overnight bars) is not asked for', calls.length === 1 && !calls[0].includes('interval=1m'), calls);

  // No overnight trade yet: the old path runs (intraday call for the after-close chip).
  calls = []; full = null;
  const q2 = await PBData.fetchQuote('AAPL', 'US', { cacheBust: true });
  ok('no fulldayPrice -> no overnight chip', q2 && q2.extKind !== 'overnight', q2);
  ok('...and the intraday call still runs, as before', calls.some(c => c.includes('interval=1m')), calls);
  Date.now = realNow;
}

console.log(failures ? `\n${failures} test(s) failed` : '\nall overnight-session tests passed');
process.exit(failures ? 1 : 0);
