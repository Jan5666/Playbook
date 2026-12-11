// The Worker's first-party fetch edge (GET /proxy?url=) and the cron's fetch init.
//   node backend/test/worker-edge.test.mjs
//
// Why this exists (2026-12-11): every price the app showed came through six free
// public CORS proxies, and measured that morning five were dead or key-gated
// (corsmirror 404 page for every URL, cors.lol 401 api_key_required, corsproxy.io
// 403 keyless_legacy_url, codetabs 521) and allorigins timed out on 4 of 5 calls.
// /proxy is the app's own edge. These tests pin:
//   1. it is NOT an open proxy (host allowlist, https only, no userinfo/port, GET);
//   2. the response contract the client depends on: an upstream that ANSWERED is
//      a 200 carrying the body verbatim + X-Upstream-Status, so a Yahoo
//      "no such symbol" envelope ends the client's ladder instead of walking it;
//   3. redirects are followed only inside the allowlist;
//   4. one deadline covers headers AND body (a stalled body -> 504, not a hang);
//   5. the cron's quote fetch never passes `cache:` -- workerd at this Worker's
//      compatibility_date THROWS on it (measured via Miniflare), which made every
//      cron quote null and every background alert silent. Node's fetch accepts the
//      field, so the mock below throws the way workerd does.
import worker, { edgeFetch, EDGE_HOSTS } from '../worker.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

let failures = 0;
const ok = (n, c, got) => { console.log(`${c ? '  ok  ' : ' FAIL '} ${n}${c ? '' : '  — got ' + JSON.stringify(got)}`); if (!c) failures++; };
const enc = encodeURIComponent;
const req = (path, init) => worker.fetch(new Request('https://w' + path, init), {});
let calls = [];
const mockFetch = (handler) => { calls = []; globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init: init || {} }); return handler(String(url), init || {}); }; };
const yahooOk = () => new Response(JSON.stringify({ chart: { result: [{ meta: { symbol: 'AAPL', regularMarketPrice: 341.43 } }], error: null } }),
  { status: 200, headers: { 'Content-Type': 'application/json;charset=utf-8' } });

// ─── 1. allowlist ────────────────────────────────────────────────────────────
console.log('1. allowlist');
mockFetch(() => yahooOk());
for (const host of ['query1.finance.yahoo.com', 'query2.finance.yahoo.com', 'stooq.com', 'lt.morningstar.com', 'fred.stlouisfed.org', 'stockanalysis.com', 'feeds.finance.yahoo.com']) {
  const r = await req('/proxy?url=' + enc(`https://${host}/x?y=1`));
  ok(`allows ${host}`, r.status === 200 && EDGE_HOSTS.has(host), r.status);
}
const refused = [
  ['another host', 'https://example.com/'],
  ['plain http', 'http://query1.finance.yahoo.com/v8/finance/chart/AAPL'],
  ['userinfo smuggling', 'https://query1.finance.yahoo.com@example.com/'],
  ['credentials on an allowed host', 'https://u:p@query1.finance.yahoo.com/'],
  ['explicit port', 'https://query1.finance.yahoo.com:8443/'],
  ['suffix look-alike', 'https://query1.finance.yahoo.com.evil.test/'],
  ['not a url', 'javascript:alert(1)'],
];
for (const [name, u] of refused) {
  calls = [];
  const r = await req('/proxy?url=' + enc(u));
  ok(`refuses ${name} (403, nothing fetched)`, r.status === 403 && calls.length === 0, { status: r.status, calls: calls.length });
}
{
  const r = await req('/proxy');
  ok('missing url -> 403', r.status === 403, r.status);
  const p = await req('/proxy?url=' + enc('https://query1.finance.yahoo.com/'), { method: 'POST', body: 'x' });
  ok('POST -> 405', p.status === 405, p.status);
  const o = await req('/proxy', { method: 'OPTIONS' });
  ok('OPTIONS preflight -> 204 with CORS', o.status === 204 && o.headers.get('Access-Control-Allow-Origin') === '*', o.status);
}

// ─── 2. response contract ────────────────────────────────────────────────────
console.log('2. response contract');
{
  mockFetch(() => yahooOk());
  const r = await req('/proxy?url=' + enc('https://query1.finance.yahoo.com/v8/finance/chart/AAPL?interval=1d&range=5d&_b=1'));
  const body = await r.text();
  ok('upstream 200 -> 200, body verbatim', r.status === 200 && JSON.parse(body).chart.result[0].meta.regularMarketPrice === 341.43, body.slice(0, 80));
  ok('X-Upstream-Status 200 + exposed to the page', r.headers.get('X-Upstream-Status') === '200'
    && /X-Upstream-Status/.test(r.headers.get('Access-Control-Expose-Headers') || ''), [...r.headers]);
  ok('CORS + no-store on the edge response', r.headers.get('Access-Control-Allow-Origin') === '*' && r.headers.get('Cache-Control') === 'no-store');
  ok('content-type passed through', /application\/json/.test(r.headers.get('Content-Type') || ''), r.headers.get('Content-Type'));
  ok('upstream asked with the exact url (cache-busters intact)', calls[0].url === 'https://query1.finance.yahoo.com/v8/finance/chart/AAPL?interval=1d&range=5d&_b=1', calls[0].url);
  // Yahoo answers 429 to a request with no browser User-Agent (measured
  // 2026-12-11) -- the client would read that as this edge being rate-limited.
  const ua = new Headers(calls[0].init.headers).get('User-Agent');
  ok('sends a browser User-Agent upstream', /Mozilla/.test(ua || ''), ua);
  ok('redirects are NOT auto-followed by fetch', calls[0].init.redirect === 'manual', calls[0].init.redirect);
}
{
  const nf = '{"chart":{"result":null,"error":{"code":"Not Found","description":"No data found, symbol may be delisted"}}}';
  mockFetch(() => new Response(nf, { status: 404, headers: { 'Content-Type': 'application/json' } }));
  const r = await req('/proxy?url=' + enc('https://query1.finance.yahoo.com/v8/finance/chart/NOSUCH?interval=1d'));
  ok('upstream 404 envelope -> 200 + X-Upstream-Status 404 + same body', r.status === 200
    && r.headers.get('X-Upstream-Status') === '404' && (await r.text()) === nf, r.status);
}
{
  mockFetch(() => new Response('<html>busy</html>', { status: 503 }));
  const r = await req('/proxy?url=' + enc('https://query1.finance.yahoo.com/v8/finance/chart/AAPL'));
  ok('upstream 503 -> 200 + X-Upstream-Status 503 (client body checks decide)', r.status === 200 && r.headers.get('X-Upstream-Status') === '503', r.status);
}
{
  mockFetch(() => { throw new TypeError('network down'); });
  const r = await req('/proxy?url=' + enc('https://query1.finance.yahoo.com/v8/finance/chart/AAPL'));
  ok('upstream unreachable -> 502 (a real edge failure)', r.status === 502, r.status);
}

// ─── 3. redirects ────────────────────────────────────────────────────────────
console.log('3. redirects');
{
  mockFetch((url) => url.startsWith('https://query1.')
    ? new Response(null, { status: 302, headers: { Location: 'https://query2.finance.yahoo.com/v8/finance/chart/AAPL' } })
    : yahooOk());
  const r = await req('/proxy?url=' + enc('https://query1.finance.yahoo.com/v8/finance/chart/AAPL'));
  ok('redirect inside the allowlist is followed', r.status === 200 && calls.length === 2 && calls[1].url.startsWith('https://query2.'), calls.map(c => c.url));
}
{
  mockFetch(() => new Response(null, { status: 302, headers: { Location: 'https://example.com/steal' } }));
  const r = await req('/proxy?url=' + enc('https://query1.finance.yahoo.com/v8/finance/chart/AAPL'));
  ok('redirect OUT of the allowlist is refused (502) and never fetched', r.status === 502 && calls.length === 1, { status: r.status, calls: calls.map(c => c.url) });
}
{
  mockFetch(() => new Response(null, { status: 301, headers: { Location: '/v8/finance/chart/AAPL?again=1' } }));
  const r = await req('/proxy?url=' + enc('https://query1.finance.yahoo.com/v8/finance/chart/AAPL'));
  ok('redirect loop stops (502 after a bounded number of hops)', r.status === 502 && calls.length <= 4, { status: r.status, calls: calls.length });
}

// ─── 4. one deadline covers the body ─────────────────────────────────────────
console.log('4. deadline');
{
  // Headers arrive at once; the body never does unless the request is aborted.
  globalThis.fetch = async (_url, init) => {
    const signal = init.signal;
    const stream = new ReadableStream({ start(c) { signal.addEventListener('abort', () => c.error(Object.assign(new Error('aborted'), { name: 'AbortError' }))); } });
    return new Response(stream, { status: 200 });
  };
  const t0 = Date.now();
  const r = await edgeFetch('https://query1.finance.yahoo.com/v8/finance/chart/AAPL', 60);
  const ms = Date.now() - t0;
  ok('stalled body -> 504 inside the deadline (was: would hang)', r.status === 504 && ms < 1000, { status: r.status, ms });
}

// ─── 5. the cron's fetch init (workerd throws on `cache`) ────────────────────
console.log('5. cron fetch init');
{
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, '..', 'worker.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  ok('worker.js passes no `cache:` field in any fetch init (source guard)', !/\bcache\s*:/.test(src), (src.match(/.{0,40}\bcache\s*:.{0,40}/) || [])[0]);
  // Behavioural: emulate workerd -- a `cache` field throws -- and run the real cron.
  const store = new Map([['client:dev1', JSON.stringify({
    subscription: { endpoint: 'https://push.example/x', keys: { p256dh: 'x', auth: 'y' } },
    alerts: [{ id: 'a1', ticker: 'BTC', market: 'CRYPTO', direction: 'above', targetPrice: 1, active: true }],
    seen: {}, updatedAt: Date.now(), lastActiveAt: Date.now() // app "active" -> no push attempted, state still saved
  })]]);
  const env = { VAPID_PUBLIC: 'x', VAPID_PRIVATE: 'y', PB: {
    async get(k) { const v = store.get(k); return v == null ? null : JSON.parse(v); },
    async put(k, v) { store.set(k, v); }, async delete(k) { store.delete(k); },
    async list() { return { keys: [...store.keys()].map(name => ({ name })), list_complete: true }; } } };
  let threw = 0, asked = 0;
  globalThis.fetch = async (url, init = {}) => {
    if ('cache' in init) { threw++; throw new TypeError("The 'cache' field on 'RequestInitializerDict' is not implemented."); }
    asked++;
    return new Response(JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: 90000, currency: 'USD' } }] } }), { status: 200 });
  };
  const ps = []; await worker.scheduled({}, env, { waitUntil: p => ps.push(p) }); await Promise.all(ps);
  const rec = JSON.parse(store.get('client:dev1'));
  ok('cron reaches Yahoo under workerd rules and records the crossing (was: 0 quotes, silent)', threw === 0 && asked >= 1 && (rec.bgTriggered || []).length === 1, { threw, asked, trig: (rec.bgTriggered || []).length });
}

console.log(failures ? `\n${failures} FAILED` : '\nall worker-edge tests passed');
process.exit(failures ? 1 : 0);
