// Characterization tests for the FX providers (fetchFxRates, fetchHistoricalFx)
// moved out of app.js into pb-data.js — GAPS #7, "the last network code still
// inside app.js". Mocks globalThis.fetch with a scripted response ladder.
//
// These were written BEFORE the move (run against the app.js source slice) and
// the identical matrix now runs against PBData: same 14 outcomes, byte-for-byte.
// They pin the details a rewrite would quietly lose:
//   • the FX ladder is direct-first (entry 0 is the bare url), proxies only after;
//   • fetchFxRates sends cache:'no-store', fetchHistoricalFx cache:'force-cache';
//   • a payload without `result:'success'` is still accepted when `rates` exists;
//   • USD is forced to 1 and the result needs >= 2 rates to count as a hit;
//   • historical lookups try frankfurter fully, then exchangerate.host;
//   • a SUCCESSFUL historical rate is cached, a FAILED one is not.
// FX rates feed convertCcy, so this is money-adjacent code (rule #3).
//   cd backend/test && node fx-providers.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import PBData from '../../pb-data.js';

const here = dirname(fileURLToPath(import.meta.url));
const appSrc = readFileSync(join(here, '..', '..', 'app.js'), 'utf8');
const dataSrc = readFileSync(join(here, '..', '..', 'pb-data.js'), 'utf8');

let failures = 0;
const ok = (name, cond) => { console.log(`${cond ? '  ok  ' : ' FAIL '} ${name}`); if (!cond) failures++; };
const eq = (name, a, b) => ok(`${name} (got ${JSON.stringify(a)})`, JSON.stringify(a) === JSON.stringify(b));

// app.js injects DISPLAY_CURRENCIES; pb-data must never reach for it directly.
const DISPLAY_CURRENCIES = [
  { code: 'USD', sym: '$', label: 'US Dollar' },
  { code: 'ZAR', sym: 'R', label: 'South African Rand' },
  { code: 'GBP', sym: '£', label: 'British Pound' },
  { code: 'AUD', sym: 'A$', label: 'Australian Dollar' },
  { code: 'EUR', sym: '€', label: 'Euro' }
];
PBData.configure({ displayCurrencies: DISPLAY_CURRENCIES });

// Scripted fetch: consumes `script` in order; the last entry repeats.
let calls = [];
function installFetch(script) {
  calls = [];
  let i = 0;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, cache: opts && opts.cache });
    const step = script[Math.min(i, script.length - 1)];
    i++;
    if (step === 'throw') throw new Error('network');
    if (step === 'notok') return { ok: false, json: async () => ({}) };
    if (step === 'badjson') return { ok: true, json: async () => { throw new Error('bad json'); } };
    return { ok: true, json: async () => step };
  };
}

// ─── fetchFxRates ───────────────────────────────────────────────────────────
installFetch([{ result: 'success', rates: { USD: 1, ZAR: 18.5, GBP: 0.79, JPY: 155 } }]);
let r = await PBData.fetchFxRates();
eq('fetchFxRates filters to DISPLAY_CURRENCIES (JPY dropped)', r && r.rates, { USD: 1, ZAR: 18.5, GBP: 0.79 });
ok('fetchFxRates reports base + source', r.base === 'USD' && r.source === 'open.er-api.com');
ok('fetchFxRates stamps fetchedAt', typeof r.fetchedAt === 'number' && r.fetchedAt > 0);
eq('fetchFxRates goes direct first (no proxy on the happy path)', calls.map(c => c.url),
  ['https://open.er-api.com/v6/latest/USD']);
ok("fetchFxRates sends cache:'no-store'", calls[0].cache === 'no-store');

installFetch([{ rates: { ZAR: 18.0, EUR: 0.92 } }]);
r = await PBData.fetchFxRates();
eq('fetchFxRates accepts a payload with no result field, forcing USD=1', r && r.rates, { ZAR: 18, EUR: 0.92, USD: 1 });

installFetch(['notok', { result: 'success', rates: { ZAR: 17.1, AUD: 1.5 } }]);
r = await PBData.fetchFxRates();
ok('fetchFxRates falls through to the next proxy on !ok', r && r.rates.ZAR === 17.1);
// 2026-12-12: corsmirror, cors.lol and allorigins.win were all measured dead; the
// fallbacks are now the two live raw-body proxies (FX reads res.json(), so the
// enveloping ones -- hexlet /get, jina -- cannot serve here).
eq('fetchFxRates ladder order is direct -> hexlet raw', calls.map(c => c.url), [
  'https://open.er-api.com/v6/latest/USD',
  'https://allorigins.hexlet.app/raw?url=https%3A%2F%2Fopen.er-api.com%2Fv6%2Flatest%2FUSD'
]);

installFetch([{ result: 'success', rates: { JPY: 155 } }]);
r = await PBData.fetchFxRates();
ok('fetchFxRates rejects a single-rate result (needs >= 2) and exhausts the ladder', r === null);
ok('fetchFxRates tries all 3 ladder entries before giving up', calls.length === 3);

installFetch(['throw']);
ok('fetchFxRates returns null when every attempt throws', await PBData.fetchFxRates() === null);
installFetch(['badjson']);
ok('fetchFxRates returns null when the body is not JSON', await PBData.fetchFxRates() === null);

// ─── fetchHistoricalFx ──────────────────────────────────────────────────────
PBData._resetFxCache();
installFetch(['throw']);
ok('fetchHistoricalFx short-circuits USD to 1 without fetching',
  await PBData.fetchHistoricalFx('2026-01-02', 'USD') === 1 && calls.length === 0);
ok('fetchHistoricalFx returns null for a missing date without fetching',
  await PBData.fetchHistoricalFx('', 'ZAR') === null && calls.length === 0);
ok('fetchHistoricalFx returns null for a missing code without fetching',
  await PBData.fetchHistoricalFx('2026-01-02', '') === null && calls.length === 0);

PBData._resetFxCache();
installFetch([{ rates: { ZAR: 18.42 } }]);
ok('fetchHistoricalFx reads the frankfurter endpoint first',
  await PBData.fetchHistoricalFx('2026-01-02', 'ZAR') === 18.42);
eq('fetchHistoricalFx hits frankfurter directly', calls.map(c => c.url),
  ['https://api.frankfurter.app/2026-01-02?from=USD&to=ZAR']);
ok("fetchHistoricalFx sends cache:'force-cache'", calls[0].cache === 'force-cache');

installFetch(['throw']);
ok('a successful historical rate is cached (no re-fetch)',
  await PBData.fetchHistoricalFx('2026-01-02', 'ZAR') === 18.42 && calls.length === 0);

PBData._resetFxCache();
installFetch([{ rates: { ZAR: 0 } }, { rates: { ZAR: -3 } }, { rates: { ZAR: '18' } }, { rates: {} },
              { rates: { ZAR: 19.25 } }]);
ok('fetchHistoricalFx skips zero/negative/non-numeric rates, then falls to exchangerate.host',
  await PBData.fetchHistoricalFx('2026-03-04', 'ZAR') === 19.25);
// Endpoint 1 takes the first three bad payloads (its whole ladder), endpoint 2's
// direct call gets the empty one, and its first proxy the good rate.
eq('fetchHistoricalFx exhausts all 3 ladder entries on endpoint 1 before endpoint 2',
  [calls.length, calls[3].url],
  [5, 'https://api.exchangerate.host/2026-03-04?base=USD&symbols=ZAR']);

PBData._resetFxCache();
installFetch(['notok']);
ok('fetchHistoricalFx returns null when both endpoints fail everywhere',
  await PBData.fetchHistoricalFx('2026-05-06', 'GBP') === null);
ok('fetchHistoricalFx tries 2 endpoints x 3 ladder entries = 6 attempts, then Yahoo\'s own rate',
  calls.length > 6 && !calls.slice(0, 6).some(c => /yahoo/.test(c.url)) && calls.slice(6).every(c => /GBP(%25|%)3DX/.test(c.url)), calls.map(c => c.url));
installFetch([{ rates: { GBP: 0.78 } }]);
ok('a FAILED historical lookup is not cached (a retry re-fetches)',
  await PBData.fetchHistoricalFx('2026-05-06', 'GBP') === 0.78 && calls.length === 1);

// ─── Shared limiter + in-flight de-dupe (the second half of GAPS #7) ────────
// These are the ONLY intentional behaviour changes vs the app.js original; every
// assertion above still holds unchanged, which is what makes them safe.

// A fetch that never resolves until released, so concurrency is observable.
function makeGatedFetch(payload) {
  let inFlight = 0, maxInFlight = 0, total = 0;
  const releases = [];
  globalThis.fetch = async () => {
    total++; inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise(res => releases.push(res));
    inFlight--;
    return { ok: true, json: async () => payload };
  };
  return {
    stats: () => ({ total, maxInFlight }),
    // Draining once only frees the first pLimit slice; releasing those admits the
    // next queued batch, so keep draining until nothing new is admitted.
    releaseAll: async () => {
      for (let guard = 0; guard < 100; guard++) {
        while (releases.length) releases.shift()();
        await new Promise(r => setTimeout(r, 0));
        if (!releases.length) break;
      }
    }
  };
}

PBData._resetFxCache();
let gate = makeGatedFetch({ rates: { ZAR: 18.42 } });
let trio = [
  PBData.fetchHistoricalFx('2026-07-01', 'ZAR'),
  PBData.fetchHistoricalFx('2026-07-01', 'ZAR'),
  PBData.fetchHistoricalFx('2026-07-01', 'ZAR')
];
await new Promise(r => setTimeout(r, 0));
ok('concurrent identical historical lookups collapse to ONE request', gate.stats().total === 1);
await gate.releaseAll();
let trioOut = await Promise.all(trio);
eq('all three concurrent callers get the same rate', trioOut, [18.42, 18.42, 18.42]);

PBData._resetFxCache();
gate = makeGatedFetch({ rates: { ZAR: 1, GBP: 1, EUR: 1 } });
const pair = [PBData.fetchHistoricalFx('2026-07-02', 'ZAR'), PBData.fetchHistoricalFx('2026-07-02', 'GBP')];
await new Promise(r => setTimeout(r, 0));
ok('concurrent DIFFERENT historical lookups are not collapsed', gate.stats().total === 2);
await gate.releaseAll(); await Promise.all(pair);

PBData._resetFxCache();
gate = makeGatedFetch({ result: 'success', rates: { ZAR: 18.5, GBP: 0.79 } });
const rates3 = [PBData.fetchFxRates(), PBData.fetchFxRates(), PBData.fetchFxRates()];
await new Promise(r => setTimeout(r, 0));
ok('concurrent fetchFxRates calls collapse to ONE request', gate.stats().total === 1);
await gate.releaseAll();
const rates3out = await Promise.all(rates3);
ok('all three concurrent FX-table callers get a result', rates3out.every(r => r && r.rates.ZAR === 18.5));

// After the in-flight promise settles the slot is released, so a later call re-fetches.
PBData._resetFxCache();
installFetch([{ result: 'success', rates: { ZAR: 1, GBP: 1 } }]);
await PBData.fetchFxRates();
const before = calls.length;
await PBData.fetchFxRates();
ok('a later fetchFxRates call is not served by a stale in-flight entry', calls.length === before + 1);

// A failed lookup must clear its in-flight entry too (it is not cached, so a
// retry has to be able to re-walk the ladder).
PBData._resetFxCache();
installFetch(['notok']);
ok('a failed historical lookup still returns null', await PBData.fetchHistoricalFx('2026-07-03', 'GBP') === null);
installFetch([{ rates: { GBP: 0.77 } }]);
ok('a failed historical lookup releases its in-flight slot (retry re-fetches)',
  await PBData.fetchHistoricalFx('2026-07-03', 'GBP') === 0.77);

// The shared pLimit(8) gate: 20 distinct lookups must never exceed 8 concurrent
// fetches. Before this change FX bypassed the limiter entirely.
PBData._resetFxCache();
gate = makeGatedFetch({ rates: { ZAR: 5 } });
const many = [];
for (let i = 0; i < 20; i++) many.push(PBData.fetchHistoricalFx('2026-08-' + String(i + 1).padStart(2, '0'), 'ZAR'));
await new Promise(r => setTimeout(r, 0));
ok(`FX fetches respect the shared pLimit(8) cap (max in flight = ${gate.stats().maxInFlight})`,
  gate.stats().maxInFlight <= 8 && gate.stats().maxInFlight > 0);
await gate.releaseAll();
await Promise.all(many);

// ─── A stalled body must not poison the in-flight memo for the session ──────
// Both FX readers memoise the in-flight promise, and this path had no timeout at
// all: fetch() resolves on headers, and `await res.json()` then read an open
// socket with nothing watching it. One proxy that answered 200 and stalled the
// body left _fxRatesInflight holding a promise that could never settle, so every
// later refreshFx() — including the 6-hourly timer — handed back that same dead
// promise and the rates froze at whatever was last persisted. The mock honours
// the abort signal because that is what a real Response.json() does.
function stallingJson(signal) {
  return new Promise((_resolve, reject) => {
    if (!signal) return;                       // no signal → hangs, as it used to
    if (signal.aborted) return reject(new Error('AbortError'));
    signal.addEventListener('abort', () => reject(new Error('AbortError')));
  });
}

// The real ladders are walked in full (3 entries live, 2 endpoints x 3 historical);
// only the per-attempt deadline is shortened, so the shapes under test are the
// shipped ones. The HUNG guard is an order of magnitude above the whole walk.
PBData._setFxTimeoutMs(50);
PBData._resetFxCache();
let fxStallCalls = 0;
globalThis.fetch = async (_u, opts) => {
  fxStallCalls++;
  return { ok: true, json: () => stallingJson(opts && opts.signal) };
};
const fxStalled = await Promise.race([
  PBData.fetchFxRates(),
  new Promise(r => setTimeout(() => r('HUNG'), 5000))
]);
ok('fetchFxRates: stalled body settles instead of hanging forever', fxStalled !== 'HUNG');
ok('fetchFxRates: stalled body walks the whole ladder → null',
  fxStalled === null && fxStallCalls === 3);

// …and the very next call must reach the network again, not reuse a dead promise.
installFetch([{ result: 'success', rates: { ZAR: 19.1, GBP: 0.8 } }]);
const fxAfterStall = await PBData.fetchFxRates();
ok('fetchFxRates: in-flight memo cleared after a stall',
  !!fxAfterStall && fxAfterStall.rates && fxAfterStall.rates.ZAR === 19.1);

// Same for the historical reader, whose memo is keyed per date+currency.
PBData._resetFxCache();
globalThis.fetch = async (_u, opts) => ({ ok: true, json: () => stallingJson(opts && opts.signal) });
const histStalled = await Promise.race([
  PBData.fetchHistoricalFx('2026-08-05', 'ZAR'),
  new Promise(r => setTimeout(() => r('HUNG'), 5000))
]);
ok('fetchHistoricalFx: stalled body settles', histStalled !== 'HUNG' && histStalled === null);
installFetch([{ rates: { ZAR: 18.77 } }]);
ok('fetchHistoricalFx: in-flight memo cleared after a stall',
  await PBData.fetchHistoricalFx('2026-08-05', 'ZAR') === 18.77);
PBData._setFxTimeoutMs(8000);   // restore the shipped deadline for later cases

// ─── Anti-drift guards ──────────────────────────────────────────────────────
for (const fn of ['fetchFxRates', 'fetchHistoricalFx']) {
  ok(`app.js has no local function ${fn}`, !new RegExp(`function\\s+${fn}\\s*\\(`).test(appSrc));
  ok(`app.js binds ${fn} from PBData`, new RegExp(`const\\s+${fn}\\s*=\\s*PBData\\.${fn}`).test(appSrc) || (fn === 'fetchFxRates' && /const fetchLiveRates = PBData\.fetchLiveRates/.test(appSrc)));
  ok(`pb-data.js defines ${fn}`, new RegExp(`function\\s+${fn}\\s*\\(`).test(dataSrc));
}
ok('app.js no longer declares the FX_PROXIES ladder', !/const\s+FX_PROXIES\s*=/.test(appSrc));
ok('pb-data.js owns the FX_PROXIES ladder', /const\s+FX_PROXIES\s*=/.test(dataSrc));
ok('app.js no longer declares HISTORICAL_FX_CACHE', !/const\s+HISTORICAL_FX_CACHE\s*=/.test(appSrc));
ok('app.js injects displayCurrencies via PBData.configure',
  /PBData\.configure\(\s*\{[^}]*displayCurrencies/.test(appSrc));
ok('pb-data.js reads the injected display currencies, not a global',
  /cfg\.displayCurrencies/.test(dataSrc) && !/PBContent\./.test(dataSrc));

console.log(failures ? `\n${failures} test(s) failed` : '\nAll fx-providers tests passed');
process.exit(failures ? 1 : 0);
