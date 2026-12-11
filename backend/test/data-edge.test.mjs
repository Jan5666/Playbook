// The first-party edge in the client ladder (pb-data.js), the trimmed public
// ladder, and the Stooq back-off.
//   node backend/test/data-edge.test.mjs
//
// 2026-12-11: five of the six free CORS proxies were measured dead or key-gated,
// allorigins timed out on 4 of 5 calls, and Stooq answered a JavaScript browser
// check to every CSV url. The user's own Worker (backend/worker.js /proxy)
// answered the same Yahoo urls in ~0.3 s. These pin how the client uses it:
//   1. edge FIRST for the hosts it serves, ahead of lastGoodProxy; never for others
//   2. an edge that ANSWERED is healthy, even when the upstream refused (that
//      falls through to the public ladder without cooling the edge)
//   3. an edge that did NOT answer (down, old Worker without /proxy) cools and
//      drops to the back, so it costs one failure per cooldown, not one per symbol
//   4. a relayed Yahoo 404 envelope is an answer: the ladder stops
//   5. the client's host list cannot drift from the Worker's allowlist
//   6. Stooq is skipped for a while once no route yields any body at all
import PBData from '../../pb-data.js';
import { EDGE_HOSTS as WORKER_EDGE_HOSTS } from '../worker.js';

let failures = 0;
const ok = (n, c, got) => { console.log(`${c ? '  ok  ' : ' FAIL '} ${n}${c ? '' : '  — got ' + JSON.stringify(got)}`); if (!c) failures++; };
const reset = () => { PBData._setLastGoodProxy(null); PBData._resetProxyHealth(); PBData._resetStooqBackoff(); };
const EDGE = 'https://playbook-push.example.workers.dev';
const GOOD = '{"chart":{"result":[{"meta":{"regularMarketPrice":1,"currency":"USD"}}],"error":null}}';
const YAHOO_404 = '{"chart":{"result":null,"error":{"code":"Not Found","description":"No data found, symbol may be delisted"}}}';
const YAHOO_429 = '{"chart":{"result":null,"error":{"code":"Too Many Requests","description":"Rate limited"}}}';
const Y = s => `https://query1.finance.yahoo.com/v8/finance/chart/${s}?interval=1d&range=5d`;
const isEdge = u => u.startsWith(EDGE + '/proxy?url=');
const PUBLIC = PBData.orderedProxies().length;   // public ladder length (no edge configured at import)
const res = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => body });

// ─── 0. the public ladder ────────────────────────────────────────────────────
console.log('0. public ladder');
PBData.configure({ edgeBase: '' }); reset();
{
  const names = PBData.orderedProxies().map(p => p.name);
  ok('dead/key-gated proxies removed (corsmirror, cors.lol, corsproxy.io)',
    !names.some(n => /corsmirror|cors\.lol|corsproxy/.test(n)), names);
  // 2026-12-12: allorigins.win (500/timeouts) and codetabs (521) died too; these four
  // were the only keyless proxies of 19 probed that returned a Yahoo chart with CORS.
  ok('the public ladder is the 2026-12-12 survivors, in order', names.join(',') === 'hexlet-raw,sirjosh,hexlet-get,jina', names);
  ok('allorigins.win and codetabs are gone', !names.some(n => /allorigins-|codetabs/.test(n)), names);
  ok('no edge configured -> no edge entry even with a url', !PBData.orderedProxies(Y('AAPL')).some(p => p.edge));
}

// ─── 1. ordering ─────────────────────────────────────────────────────────────
console.log('1. edge ordering');
PBData.configure({ edgeBase: EDGE + '/' }); reset();
{
  const ladder = PBData.orderedProxies(Y('AAPL'));
  ok('edge first for a Yahoo url', ladder[0].edge && ladder[0].build(Y('AAPL')) === EDGE + '/proxy?url=' + encodeURIComponent(Y('AAPL')), ladder.map(p => p.name));
  ok('trailing slash on the base is tolerated', !ladder[0].build('https://stooq.com/q').includes('//proxy'));
  ok('edge is NOT used for a host it does not serve', !PBData.orderedProxies('https://example.com/x').some(p => p.edge));
  PBData._setLastGoodProxy('jina');
  ok('edge stays ahead of lastGoodProxy', PBData.orderedProxies(Y('AAPL'))[0].edge
    && PBData.orderedProxies(Y('AAPL'))[1].name === 'jina', PBData.orderedProxies(Y('AAPL')).map(p => p.name));
  for (const bad of ['http://insecure.example', 'not a url', '   ', 42]) {
    PBData.configure({ edgeBase: bad });
    ok(`invalid edge base ignored (${JSON.stringify(bad)})`, !PBData.orderedProxies(Y('AAPL')).some(p => p.edge));
  }
  PBData.configure({ edgeBase: EDGE });
}

// ─── 2. the edge answered ────────────────────────────────────────────────────
console.log('2. edge answered');
{
  reset();
  const calls = [];
  globalThis.fetch = async (u) => { calls.push(u); return isEdge(u) ? res(200, GOOD) : res(200, '{"wrong":"public proxy used","pad":"xxxxxxxx"}'); };
  const body = await PBData.fetchViaProxies(Y('E1'));
  ok('edge 200 -> its body, one request, public ladder untouched', body === GOOD && calls.length === 1 && isEdge(calls[0]), calls);
  ok('the edge is never recorded as lastGoodProxy (that float is for the public list)', PBData._lastGoodProxy !== 'edge', PBData._lastGoodProxy);
}
{
  reset();
  const calls = [];
  globalThis.fetch = async (u) => { calls.push(u); return isEdge(u) ? res(200, YAHOO_404) : res(200, GOOD); };
  const body = await PBData.fetchViaProxies(Y('NOSUCH'));
  ok('edge relays Yahoo not-found -> answer, ladder stops at the edge', body === YAHOO_404 && calls.length === 1, calls.length);
}
{
  reset();
  const calls = [];
  globalThis.fetch = async (u) => { calls.push(u); return isEdge(u) ? res(200, YAHOO_429) : res(200, GOOD); };
  for (let i = 0; i < 3; i++) await PBData.fetchViaProxies(Y('THROTTLED' + i));
  ok('Yahoo refusing the edge -> public ladder answers', calls.filter(u => !isEdge(u)).length === 3, calls.length);
  ok('...and the edge is NOT cooled (it answered; cooling would slow every other symbol)',
    PBData.orderedProxies(Y('X'))[0].edge, PBData.orderedProxies(Y('X')).map(p => p.name));
}
{
  reset();
  const html = '<!DOCTYPE html><html><body><noscript>This site requires JavaScript to verify your browser.</noscript></body></html>';
  globalThis.fetch = async (u) => res(200, html);
  await PBData.fetchViaProxies('https://stooq.com/q/d/l/?s=aapl.us&i=d');
  await PBData.fetchViaProxies('https://stooq.com/q/d/l/?s=msft.us&i=d');
  ok("Stooq's browser-check page does not cool the edge", PBData.orderedProxies(Y('X'))[0].edge);
}

// ─── 3. the edge did not answer ──────────────────────────────────────────────
console.log('3. edge down');
{
  reset();
  const calls = [];
  globalThis.fetch = async (u) => { calls.push(u); if (isEdge(u)) throw new TypeError('Failed to fetch'); return res(200, GOOD); };
  const first = await PBData.fetchViaProxies(Y('D1'));
  ok('edge unreachable -> public ladder answers', first === GOOD && isEdge(calls[0]) && calls.length === 2, calls.length);
  await PBData.fetchViaProxies(Y('D2'));
  ok('after PROXY_TRIP failures the edge drops to the BACK', !PBData.orderedProxies(Y('X'))[0].edge
    && PBData.orderedProxies(Y('X')).slice(-1)[0].edge, PBData.orderedProxies(Y('X')).map(p => p.name));
  calls.length = 0;
  for (let i = 0; i < 10; i++) await PBData.fetchViaProxies(Y('D' + (i + 3)));
  ok('...so 10 more symbols spend 0 requests on the dead edge', calls.filter(isEdge).length === 0, calls.filter(isEdge).length);
}
{
  reset();
  // A Worker deployed from before this change has no /proxy route.
  globalThis.fetch = async (u) => isEdge(u) ? res(404, '{"error":"not found"}') : res(200, GOOD);
  await PBData.fetchViaProxies(Y('OLD1'));
  await PBData.fetchViaProxies(Y('OLD2'));
  ok('an old Worker without /proxy (its own 404) cools like a dead edge', !PBData.orderedProxies(Y('X'))[0].edge,
    PBData.orderedProxies(Y('X')).map(p => p.name));
}
{
  reset();
  globalThis.fetch = async (u) => isEdge(u) ? res(502, '{"error":"upstream unreachable"}') : res(200, GOOD);
  const b = await PBData.fetchViaProxies(Y('GW'));
  ok('edge 502 (upstream never answered) -> public ladder', b === GOOD);
}

// ─── 4. relayed 404 envelope via a pass-through proxy ────────────────────────
console.log('4. relayed 404');
{
  PBData.configure({ edgeBase: '' }); reset();
  const calls = [];
  globalThis.fetch = async (u) => { calls.push(u); return res(404, YAHOO_404); };
  const b = await PBData.fetchViaProxies(Y('GONE'));
  ok('a proxy relaying Yahoo\'s 404 + envelope -> answer, ladder stops (was: walked every proxy)', b === YAHOO_404 && calls.length === 1, calls.length);
  calls.length = 0;
  globalThis.fetch = async (u) => { calls.push(u); return res(404, '<html>proxy page</html>'); };
  const b2 = await PBData.fetchViaProxies(Y('GONE2'));
  ok('a 404 that is NOT an upstream envelope still walks on, and trips nothing', b2 === null && calls.length === PUBLIC
    && PBData.orderedProxies()[0].name === 'hexlet-raw', calls.length);
  PBData.configure({ edgeBase: EDGE });
}

// ─── 5. anti-drift: client host list == Worker allowlist ─────────────────────
console.log('5. drift guard');
ok('pb-data EDGE_HOSTS equals worker.js EDGE_HOSTS',
  JSON.stringify([...PBData.EDGE_HOSTS].sort()) === JSON.stringify([...WORKER_EDGE_HOSTS].sort()),
  { client: PBData.EDGE_HOSTS, worker: [...WORKER_EDGE_HOSTS] });

// ─── 6. Stooq back-off ───────────────────────────────────────────────────────
console.log('6. Stooq back-off');
{
  PBData.configure({ edgeBase: '' }); reset();
  let stooq = 0;
  globalThis.fetch = async (u) => {
    if (decodeURIComponent(u).includes('stooq.com')) { stooq++; return res(200, '<!DOCTYPE html><html>verify your browser</html>'); }
    return res(503, '');   // Yahoo unreachable through every proxy
  };
  const q1 = await PBData.fetchQuote('AAA', 'US');
  ok('a miss asks Stooq (through the whole ladder)', q1 === null && stooq === PUBLIC, stooq);
  // The SAME symbol again (the sweep's retry pass) is not new evidence.
  await PBData.fetchQuote('AAA', 'US');
  ok('one symbol missed twice does not trip the back-off', stooq === 2 * PUBLIC, stooq);
  await PBData.fetchQuote('BBB', 'US');
  await PBData.fetchQuote('CCC', 'JSE');
  const afterTrip = stooq;
  ok('three different symbols missed in a row: each walked the ladder', afterTrip === 4 * PUBLIC, afterTrip);
  const q4 = await PBData.fetchQuote('DDD', 'US');
  const q5 = await PBData.fetchQuote('EEE', 'JSE');
  ok('then later misses skip Stooq while it is backing off (was: a full ladder walk each, twice per sweep)', q4 === null && q5 === null && stooq === afterTrip, stooq);
  // A Stooq answer between misses clears the count.
  PBData._resetStooqBackoff();
  stooq = 0;
  let answer = false;
  globalThis.fetch = async (u) => {
    if (!decodeURIComponent(u).includes('stooq.com')) return res(503, '');
    stooq++;
    return answer ? res(200, 'Date,Open,High,Low,Close,Volume\n') : res(200, '<!DOCTYPE html><html>verify your browser</html>');
  };
  await PBData.fetchQuote('F1', 'US'); await PBData.fetchQuote('F2', 'US');
  answer = true; await PBData.fetchQuote('F3', 'US'); answer = false;
  await PBData.fetchQuote('F4', 'US'); await PBData.fetchQuote('F5', 'US');
  const beforeLast = stooq;
  await PBData.fetchQuote('F6', 'US');
  ok('an answer in between resets the run (F4, F5 are misses 1-2, so F6 still asks)', stooq > beforeLast, { beforeLast, stooq });
  PBData._resetStooqBackoff();
  stooq = 0;
  // A real CSV reply with no rows: Stooq answered, the symbol just has no data.
  globalThis.fetch = async (u) => decodeURIComponent(u).includes('stooq.com')
    ? (stooq++, res(200, 'Date,Open,High,Low,Close,Volume\n')) : res(503, '');
  await PBData.fetchQuote('DDD', 'US');
  await PBData.fetchQuote('EEE', 'US');
  ok('a Stooq body that merely fails to parse (no rows) trips nothing', stooq === 2, stooq);
}

// ─── 7. Settings probe (only a working Worker is saved) ──────────────────────
console.log('7. probeEdge');
{
  const route = (h) => { globalThis.fetch = async (u) => h(String(u)); };
  ok('empty url -> price-server-no-url', (await PBData.probeEdge('  ')).code === 'price-server-no-url');
  ok('http url -> price-server-not-https', (await PBData.probeEdge('http://x.workers.dev')).code === 'price-server-not-https');
  route(u => u.endsWith('/health') ? res(200, '{"ok":true,"service":"playbook-push"}') : res(404, '{"error":"not found"}'));
  ok('a Worker without the edge route -> price-server-old-worker', (await PBData.probeEdge(EDGE)).code === 'price-server-old-worker');
  route(() => { throw new TypeError('Failed to fetch'); });
  ok('nothing there -> price-server-unreachable', (await PBData.probeEdge(EDGE)).code === 'price-server-unreachable');
  route(u => u.endsWith('/health') ? res(200, '<html>not a worker</html>') : res(200, GOOD));
  ok('some other site -> price-server-unreachable', (await PBData.probeEdge(EDGE)).code === 'price-server-unreachable');
  route(u => u.endsWith('/health') ? res(200, '{"ok":true,"edge":true}') : res(200, YAHOO_429));
  ok('edge up but Yahoo refusing -> price-server-no-quotes', (await PBData.probeEdge(EDGE)).code === 'price-server-no-quotes');
  const asked = [];
  route(u => { asked.push(u); return u.endsWith('/health') ? res(200, '{"ok":true,"edge":true}') : res(200, GOOD); });
  const good = await PBData.probeEdge(EDGE + '//');
  ok('working Worker -> ok with a latency', good.ok && good.code === 'price-server-connected' && typeof good.ms === 'number', good);
  ok('probe asks /health then one real quote through /proxy', asked.length === 2 && asked[0] === EDGE + '/health'
    && asked[1].startsWith(EDGE + '/proxy?url=' + encodeURIComponent('https://query1.finance.yahoo.com/')), asked);
}

PBData.configure({ edgeBase: '' }); reset();
console.log(failures ? `\n${failures} FAILED` : '\nall data-edge tests passed');
process.exit(failures ? 1 : 0);
