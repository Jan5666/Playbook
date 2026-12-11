// Characterization tests for the CORS proxy ladder moved into pb-data.js
// (fetchViaProxies + looksLikeProxyError + orderedProxies / lastGoodProxy float).
//   cd backend/test && node data-proxy.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import PBData from '../../pb-data.js';

const here = dirname(fileURLToPath(import.meta.url));
const appSrc = readFileSync(join(here, '..', '..', 'app.js'), 'utf8');

let failures = 0;
const ok = (name, cond) => { console.log(`${cond ? '  ok  ' : ' FAIL '} ${name}`); if (!cond) failures++; };

// Minimal fetch mock: each entry maps a substring → { ok, body }. Records calls.
function installFetch(routes) {
  const calls = [];
  globalThis.fetch = async (proxiedUrl) => {
    calls.push(proxiedUrl);
    for (const r of routes) {
      if (proxiedUrl.includes(r.match)) {
        if (r.throw) throw new Error('network');
        return { ok: r.ok !== false, text: async () => r.body, json: async () => JSON.parse(r.body) };
      }
    }
    return { ok: false, text: async () => '', json: async () => ({}) };
  };
  return calls;
}

// looksLikeProxyError classification
ok('exports looksLikeProxyError', typeof PBData.looksLikeProxyError === 'function');
ok('short body is error', PBData.looksLikeProxyError('x') === true);
ok('html body is error', PBData.looksLikeProxyError('<!DOCTYPE html><html>...</html>') === true);
ok('rate-limit phrase is error', PBData.looksLikeProxyError('xxxxxxxxxxxxxxxxxxxxxx Too Many Requests xxxxx') === true);
ok('clean json body is ok', PBData.looksLikeProxyError('{"chart":{"result":[{"meta":{"x":1}}]}}') === false);

// ── An upstream envelope is an ANSWER, not a proxy fault ────────────────────
// Yahoo reports a symbol it does not have as {"chart":{"result":null,"error":{…}}}.
// The generic `"error":` clause matched that, so a dead ticker was indistinguishable
// from a flaky edge and burned ALL SIX proxies — twice per sweep, because
// fetchQuoteBatch retries the misses. ~12 wasted round-trips per poll for one bad
// symbol, spent on the same shared free proxies the rest of the sweep needs, which
// is how one unresolvable holding starts costing the others their quotes.
const YAHOO_404 = '{"chart":{"result":null,"error":{"code":"Not Found","description":"No data found, symbol may be delisted"}}}';
ok('yahoo not-found envelope is NOT a proxy error', PBData.looksLikeProxyError(YAHOO_404) === false);
ok('yahoo envelope with leading whitespace is still recognised',
  PBData.looksLikeProxyError('  \n' + YAHOO_404) === false);
ok('quoteSummary envelope is NOT a proxy error',
  PBData.looksLikeProxyError('{"quoteSummary":{"result":null,"error":{"code":"Not Found"}}}') === false);
// …and the generic clause still catches a proxy's OWN error json, which is the
// case it was written for. Non-vacuous: both bodies contain `"error":`.
ok('a proxy\'s own error json is still an error',
  PBData.looksLikeProxyError('{"error":"rate limited, try again later"}') === true);
ok('the two bodies really are distinguished only by the envelope',
  /"error"\s*:/.test(YAHOO_404) && /"error"\s*:/.test('{"error":"rate limited, try again later"}'));

// End to end: a not-found body stops the ladder at the FIRST proxy instead of
// walking all six, and hands the envelope back for the parser to reject.
PBData._setLastGoodProxy(null);
let ladder = 0;
globalThis.fetch = async () => { ladder++; return { ok: true, text: async () => YAHOO_404 }; };
const nf = await PBData.fetchViaProxies('https://query1.finance.yahoo.com/v8/finance/chart/NOPE.JO');
ok('not-found: body returned to the caller, not swallowed', nf === YAHOO_404);
ok('not-found: only one proxy tried, not the whole ladder', ladder === 1, `tried ${ladder}`);

// ── ...but an upstream REFUSAL in the same envelope is about the proxy's IP ──
// Yahoo wraps "Unauthorized" / "Too Many Requests" / 5xx in the same
// {"chart"|"finance":{"result":null,"error":{…}}} shape as a not-found. Those are
// verdicts on the egress IP, not the symbol. Accepting them ended the ladder with
// no quote AND floated the refused proxy to the front as lastGoodProxy, so one
// throttled edge kept costing symbols their quotes while five others sat unused.
const YAHOO_401 = '{"finance":{"result":null,"error":{"code":"Unauthorized","description":"User is unable to access this feature"}}}';
const YAHOO_429 = '{"chart":{"result":null,"error":{"code":"Too Many Requests","description":"Rate limited"}}}';
const YAHOO_500 = '{"chart":{"result":null,"error":{"code":"Internal Server Error","description":"upstream"}}}';
ok('yahoo Unauthorized envelope IS a proxy error', PBData.looksLikeProxyError(YAHOO_401) === true);
ok('yahoo Too Many Requests envelope IS a proxy error', PBData.looksLikeProxyError(YAHOO_429) === true);
ok('yahoo 5xx envelope IS a proxy error', PBData.looksLikeProxyError(YAHOO_500) === true);
ok('a malformed-symbol answer (Bad Request) still ends the ladder',
  PBData.looksLikeProxyError('{"chart":{"result":null,"error":{"code":"Bad Request","description":"Invalid input"}}}') === false);
ok('a null result with no error code is left to the parser',
  PBData.looksLikeProxyError('{"chart":{"result":null,"error":null},"pad":"aaaaaaaa"}') === false);
// End to end: the refused edge is skipped, the next one answers, and the refused
// edge is NOT remembered as the good one.
PBData._setLastGoodProxy(null);
PBData._resetProxyHealth();
const GOOD = '{"chart":{"result":[{"meta":{"regularMarketPrice":1}}],"error":null}}';
let refusedCalls = [];
// The ladder's first entry refuses (whichever proxy that is -- the list changed
// on 2026-12-11 when three dead/key-gated proxies were removed).
const FIRST = PBData.orderedProxies()[0];
const FIRST_URL = FIRST.build('https://x.test/');
const firstHost = new URL(FIRST_URL).host + new URL(FIRST_URL).pathname;
globalThis.fetch = async (u) => {
  refusedCalls.push(u);
  const h = new URL(u).host + new URL(u).pathname;
  return { ok: true, text: async () => (h === firstHost ? YAHOO_401 : GOOD) };
};
const viaNext = await PBData.fetchViaProxies('https://query1.finance.yahoo.com/v8/finance/chart/REFUSED');
ok('refusal: the next proxy is asked and its body returned', viaNext === GOOD && refusedCalls.length === 2, `tried ${refusedCalls.length}`);
ok('refusal: the refused proxy is not floated as lastGoodProxy', PBData._lastGoodProxy !== FIRST.name);
PBData._resetProxyHealth();

// ── The price sweep rides the gate's PRIORITY lane ──────────────────────────
// Saturate the shared gate with stalled background reads (history, light quotes),
// then ask for a sweep-priority url: when ONE slot frees it must go to the sweep,
// not to the next background read in the FIFO.
{
  PBData._setLastGoodProxy(null); PBData._resetProxyHealth();
  const held = [];
  const admitted = [];
  globalThis.fetch = (u) => new Promise(res => {
    const tag = decodeURIComponent(u).match(/\/(BG\d+|SWEEP)\b/);
    admitted.push(tag ? tag[1] : '?');
    held.push(() => res({ ok: true, status: 200, text: async () => '{"chart":{"result":[{"meta":{}}]},"pad":"xxxxxxxxxx"}' }));
  });
  const bg = Array.from({ length: 12 }, (_, i) => PBData.fetchViaProxies('https://query1.finance.yahoo.com/v8/finance/chart/BG' + i));
  const sweep = PBData.fetchViaProxies('https://query1.finance.yahoo.com/v8/finance/chart/SWEEP', { priority: true });
  await new Promise(r => setTimeout(r, 5));
  ok('gate saturated by background reads (8 in flight, sweep queued)', admitted.length === 8 && !admitted.includes('SWEEP'), admitted.join(','));
  held.shift()();                       // one background read finishes
  await new Promise(r => setTimeout(r, 5));
  ok('the freed slot goes to the sweep, not the next background read', admitted[8] === 'SWEEP', admitted.slice(8).join(','));
  while (held.length) { held.shift()(); await new Promise(r => setTimeout(r, 1)); }
  await Promise.all(bg.concat([sweep]));
}
// ...and fetchQuoteBatch is what asks for it.
const dataSrc = readFileSync(join(here, '..', '..', 'pb-data.js'), 'utf8');
ok('fetchQuoteBatch requests the priority lane', /fetchQuote\(it\.ticker, it\.market, \{ cacheBust: bust, priority: true \}\)/.test(dataSrc));
ok('fetchQuote threads priority to every Yahoo/Stooq read',
  (dataSrc.match(/fetchViaProxies\((dailyUrl|intraUrl|stooqUrl), prio\)/g) || []).length === 3);
ok('the shared gate keeps a reserve for background work', /const _fetchLimit = pLimit\(8, \{ reserve: 2 \}\);/.test(dataSrc));
PBData._resetProxyHealth();

// fetchViaProxies returns the first clean body and floats lastGoodProxy
PBData._setLastGoodProxy(null);
let calls = installFetch([{ match: 'finance.yahoo.com', body: '{"ok":true,"padding":"aaaaaaaaaaaaaaaaaaaa"}' }]);
let body = await PBData.fetchViaProxies('https://query1.finance.yahoo.com/v8/finance/chart/AAPL');
ok('fetchViaProxies returns clean body', body === '{"ok":true,"padding":"aaaaaaaaaaaaaaaaaaaa"}');
ok('fetchViaProxies set lastGoodProxy', PBData._lastGoodProxy != null);

// First proxy returns an error body → falls through to the next proxy
PBData._setLastGoodProxy(null);
let n = 0;
globalThis.fetch = async (u) => {
  n++;
  // first call: rate-limited error body; second call: clean body
  return { ok: true, text: async () => (n === 1 ? 'Too Many Requests ........................' : '{"good":true,"padding":"aaaaaaaaaaaaaaaaaaaa"}') };
};
body = await PBData.fetchViaProxies('https://query1.finance.yahoo.com/x');
ok('fetchViaProxies falls through error body to next proxy', body === '{"good":true,"padding":"aaaaaaaaaaaaaaaaaaaa"}' && n === 2);

// All proxies fail → null
globalThis.fetch = async () => ({ ok: false, text: async () => '' });
body = await PBData.fetchViaProxies('https://query1.finance.yahoo.com/y');
ok('fetchViaProxies all-fail → null', body === null);

// ── in-flight de-dupe: two concurrent same-url calls → one underlying fetch ──
PBData._setLastGoodProxy(null);
let hits = 0;
globalThis.fetch = async () => { hits++; await new Promise(r => setTimeout(r, 15)); return { ok: true, text: async () => '{"x":1,"padding":"aaaaaaaaaaaaaaaaaaaa"}' }; };
let [a, b] = await Promise.all([
  PBData.fetchViaProxies('https://query1.finance.yahoo.com/dedupe'),
  PBData.fetchViaProxies('https://query1.finance.yahoo.com/dedupe')
]);
ok('de-dupe: both callers get the same body', a === b && a === '{"x":1,"padding":"aaaaaaaaaaaaaaaaaaaa"}');
ok('de-dupe: only one underlying fetch', hits === 1);

// different urls (e.g. cacheBust) are NOT de-duped
hits = 0;
await Promise.all([
  PBData.fetchViaProxies('https://query1.finance.yahoo.com/x?_=1'),
  PBData.fetchViaProxies('https://query1.finance.yahoo.com/x?_=2')
]);
ok('de-dupe: distinct urls each fetch', hits === 2);

// after settle the entry is freed (a later call refetches)
hits = 0;
await PBData.fetchViaProxies('https://query1.finance.yahoo.com/again');
await PBData.fetchViaProxies('https://query1.finance.yahoo.com/again');
ok('de-dupe: map cleared after settle', hits === 2);

// ── limiter: peak concurrent fetch() never exceeds the cap ───────────────────
let active = 0, peak = 0;
globalThis.fetch = async () => { active++; peak = Math.max(peak, active); await new Promise(r => setTimeout(r, 10)); active--; return { ok: true, text: async () => '{"ok":1,"padding":"aaaaaaaaaaaaaaaaaaaa"}' }; };
await Promise.all(Array.from({ length: 20 }, (_, i) => PBData.fetchViaProxies('https://query1.finance.yahoo.com/cap' + i)));
ok('limiter: peak concurrent fetch ≤ 8', peak <= 8 && peak > 0);

// ── STALLED BODY: the deadline must cover res.text(), not just the headers ───
// The failure this pins is not "slow" — it is UNBOUNDED. A proxy that returns
// headers and then never finishes the body used to hang forever, because the
// abort timer was cleared the moment fetch() resolved and the body was read
// outside any deadline. One stall then wedged three things at once, all of them
// permanent for the life of the page:
//   • the _inflight entry for that url (the auto-poll url is byte-identical
//     every poll — no cacheBust — so that symbol could never be fetched again);
//   • fetchQuoteBatch's Promise.allSettled, hence usePriceFeed's runFetch;
//   • loadingRef, which makes the manual refresh button a silent no-op.
// A faithful mock must honour the abort signal, because that is exactly what a
// real Response.text() does — it rejects with AbortError when the controller
// fires. With the timer alive across the body read, the ladder simply moves on.
function stallingBody(signal) {
  return new Promise((_resolve, reject) => {
    if (!signal) return;                       // no signal → hangs, as it used to
    if (signal.aborted) return reject(new Error('AbortError'));
    signal.addEventListener('abort', () => reject(new Error('AbortError')));
  });
}
const CLEAN = '{"good":true,"padding":"aaaaaaaaaaaaaaaaaaaa"}';

PBData._setLastGoodProxy(null);
let stalls = 0;
globalThis.fetch = async (_u, opts) => {
  stalls++;
  return { ok: true, text: () => stallingBody(opts && opts.signal) };
};
let t0 = Date.now();
let stalled = await Promise.race([
  PBData.fetchViaProxies('https://query1.finance.yahoo.com/stall', { timeoutMs: 150 }),
  new Promise(r => setTimeout(() => r('HUNG'), 4000))
]);
ok('stalled body: settles instead of hanging forever', stalled !== 'HUNG');
ok('stalled body: all proxies tried, returns null', stalled === null && stalls === PBData.orderedProxies().length, `tried ${stalls}`);
ok('stalled body: honours the deadline (not the 4s guard)', Date.now() - t0 < 3000);

// …and the in-flight entry must be freed, or that url is dead for the session.
stalls = 0;
globalThis.fetch = async () => ({ ok: true, text: async () => CLEAN });
let afterStall = await PBData.fetchViaProxies('https://query1.finance.yahoo.com/stall', { timeoutMs: 150 });
ok('stalled body: _inflight freed, same url refetches', afterStall === CLEAN && stalls === 0);

// A stall on the FIRST proxy must fall through to the next one, not abort the sweep.
PBData._setLastGoodProxy(null);
let idx = 0;
globalThis.fetch = async (_u, opts) => {
  idx++;
  if (idx === 1) return { ok: true, text: () => stallingBody(opts && opts.signal) };
  return { ok: true, text: async () => CLEAN };
};
body = await PBData.fetchViaProxies('https://query1.finance.yahoo.com/stall2', { timeoutMs: 150 });
ok('stalled body: ladder falls through to the next proxy', body === CLEAN && idx === 2);

// The concurrency slot must be released too — a stalled body must not permanently
// consume one of the 8 shared slots (that would starve every other provider).
PBData._setLastGoodProxy(null);
globalThis.fetch = async (u, opts) => (u.includes('slot-stall')
  ? { ok: true, text: () => stallingBody(opts && opts.signal) }
  : { ok: true, text: async () => CLEAN });
const stallers = Array.from({ length: 8 }, (_, i) =>
  PBData.fetchViaProxies('https://query1.finance.yahoo.com/slot-stall' + i, { timeoutMs: 150 }));
const passenger = await Promise.race([
  PBData.fetchViaProxies('https://query1.finance.yahoo.com/passenger', { timeoutMs: 150 }),
  new Promise(r => setTimeout(() => r('STARVED'), 4000))
]);
ok('stalled body: releases its limiter slot', passenger === CLEAN);
await Promise.all(stallers);

// Anti-drift guard
ok('app.js binds fetchViaProxies from PBData', /const\s+fetchViaProxies\s*=\s*PBData\.fetchViaProxies/.test(appSrc));
ok('app.js has no local function fetchViaProxies', !/function\s+fetchViaProxies\s*\(/.test(appSrc));
// The body read must sit INSIDE the deadline. Pinning the source shape as well as
// the behaviour, because a future refactor that hoists res.text() back out would
// still pass every behavioural test above on a mock that resolves quickly.
const dataSrcProxy = readFileSync(join(here, '..', '..', 'pb-data.js'), 'utf8');
ok('pb-data reads the body through the deadline helper',
  /fetchWithDeadline/.test(dataSrcProxy) && !/const\s+text\s*=\s*await\s+res\.text\(\)/.test(dataSrcProxy));

console.log(failures ? `\n${failures} test(s) failed` : '\nAll data-proxy tests passed');
process.exit(failures ? 1 : 0);
