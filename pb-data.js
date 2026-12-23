// ─── Playbook data layer ─────────────────────────────────────────────────────
// The client-only network layer carved out of app.js: the rotating CORS-proxy
// chain plus every quote/price/history provider (Yahoo, Stooq, Morningstar unit
// trusts, FRED/indicator) and the ticker→name cache. It is IMPURE (network,
// localStorage) and is loaded only in the browser — the Cloudflare worker
// (backend/worker.js) and the service worker (sw.js) keep their own inline fetch
// and must NOT import this. It depends only upward on pb-core.js (pure helpers).
//
// Dual-mode footer like pb-core.js: CommonJS module.exports (Node tests) +
// globalThis.PBData (browser <script> before app.js).
"use strict";
(function () {
  const PBCore = (typeof module !== 'undefined' && module.exports && typeof require !== 'undefined')
    ? require('./pb-core.js')
    : globalThis.PBCore;
  // These core helpers are used by the providers added in Task 3; pulled here so
  // the destructure is established once. (priceKey is the only one the proxy
  // ladder itself could need; the rest are forward-looking.)
  const { yahooSymbol, centDivisor, parseYahooQuote, buildDailyBars,
          deriveDayMove, deriveIntradayExt, deriveOvernightExt, plausiblePriceMove, marketSession,
          marketDayKey, regularTickAfterBars, yahooPreviousClose, hasExtendedSession, resolveTradingWindows,
          MARKET_CURRENCY, priceKey, pLimit } = PBCore;

  // App-injected config (set once from app.js via PBData.configure). Kept here so
  // pb-data never reaches into app.js globals (which would break the Node tests).
  // dailyStore: { read(), changed() }, where the growth chart's closes are kept (dailySeries).
  const cfg = { indicatorCatalog: null, displayCurrencies: null, dailyStore: null };
  function configure(opts) { if (opts && typeof opts === 'object') Object.assign(cfg, opts); }

  // ─── Rotating CORS proxy chain ──────────────────────────────────────────────
  // CORS proxies for endpoints that don't allow direct browser fetches
  // (Yahoo Finance, Stooq). Tried in order; first valid response wins. Ordering
  // is by observed reliability when called from a deployed origin (not localhost).
  // Each entry has an `unwrap` so proxies that wrap the upstream body in JSON
  // (allorigins /get → {contents:"..."}) can still be parsed by callers that
  // expect raw upstream text.
  //
  // `lastGoodProxy` floats the most-recently-successful proxy to the front of the
  // next call so we don't waste the user's latency budget on a known-failing edge.
  //
  // MEASURED 2026-12-11 (real Yahoo URLs, every proxy, from a datacenter IP): the
  // free ladder had collapsed, and that -- not the sweep -- was "prices take a long
  // time to load". corsmirror answered its own 404 page for EVERY url (example.com
  // included: the API is gone), cors.lol now answers 401 api_key_required,
  // corsproxy.io 403 keyless_legacy_url ("Anonymous legacy proxy URLs are no longer
  // supported"), codetabs Cloudflare 521, and allorigins timed out on 4 of 5 calls
  // (the 5th took 2-7 s). The three that are gone for good are removed rather than
  // left to fail: a key-gated proxy never recovers keyless, and corsmirror's 404
  // was invisible to the health tracker (a 404 is normally the upstream's verdict on
  // the symbol).
  //
  // RE-MEASURED 2026-12-12: allorigins now answers 500 or times out on every call
  // and codetabs is still 521, so that whole ladder was dead. 15 other keyless
  // proxies were probed with the Pages origin; four returned a real Yahoo chart WITH
  // an Access-Control-Allow-Origin header, and each then passed 96/96 mixed requests
  // (US/JSE/LSE, daily + 1m) at 8-way concurrency with no rate limiting:
  //   hexlet-raw  median 331 ms  allorigins' own code, hosted by Hexlet
  //   sirjosh     median 113 ms  one person's public Cloudflare Worker -- fastest,
  //                              but a free Worker has a daily cap (another public
  //                              Worker probed the same day answered 1027 = over it)
  //   hexlet-get  median 346 ms  same host as hexlet-raw, {contents} envelope
  //   jina        median 328 ms  r.jina.ai's reader; wraps the body in a text header
  //                              and rate-limits keyless use, so it is last
  // Rejected: test.cors.workers.dev (1027), cors.eu.org / cors.redoc.ly (403),
  // whateverorigin (500), everyorigin (429), corsproxy.org (redirects elsewhere),
  // corsfix (domain_not_registered), thingproxy / jsonp.afeld.me / yacdn (no answer),
  // cors-proxy.htmldriven (404), cors.x2u.in (mangles the URL).
  // Order is a starting point only: lastGoodProxy floats the one that answers and
  // the health tracker sends a failing one to the back for PROXY_COOL_MS.
  //
  // The durable fix is the EDGE below: the user's own Cloudflare Worker
  // (backend/worker.js, GET /proxy?url=) answered the same Yahoo URLs in ~0.3 s.
  const CORS_PROXIES = [
    { name: 'hexlet-raw', build: url => `https://allorigins.hexlet.app/raw?url=${encodeURIComponent(url)}`, unwrap: t => t },
    { name: 'sirjosh',    build: url => `https://cors-get-proxy.sirjosh.workers.dev/?url=${encodeURIComponent(url)}`, unwrap: t => t },
    { name: 'hexlet-get', build: url => `https://allorigins.hexlet.app/get?url=${encodeURIComponent(url)}`, unwrap: t => {
        try { const d = JSON.parse(t); return typeof d.contents === 'string' ? d.contents : t; } catch { return t; }
      } },
    // "Title: ...\nURL Source: ...\nMarkdown Content:\n<the upstream body>". No
    // marker means jina answered with its own error, so hand back '' (a proxy failure).
    { name: 'jina',       build: url => `https://r.jina.ai/${url}`, unwrap: t => {
        const i = typeof t === 'string' ? t.indexOf('Markdown Content:') : -1;
        return i < 0 ? '' : t.slice(i + 17).trim();
      } }
  ];
  // ─── The first-party edge (SECURITY_ROADMAP 1.1, first step) ────────────────
  // When the app knows the user's Worker URL (cfg.edgeBase, injected by app.js via
  // PBData.configure), every allowlisted upstream is asked through it FIRST, ahead
  // of lastGoodProxy, and the public ladder is the fallback. It mirrors the
  // Worker's EDGE_HOSTS: asking the edge for a host it refuses would be a 403 that
  // reads as the edge failing and cools it for everything else.
  const EDGE_NAME = 'edge';
  const EDGE_HOSTS = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com', 'feeds.finance.yahoo.com',
    'stooq.com', 'lt.morningstar.com', 'fred.stlouisfed.org', 'stockanalysis.com'];
  function edgeBase() {
    const b = typeof cfg.edgeBase === 'string' ? cfg.edgeBase.trim().replace(/\/+$/, '') : '';
    return /^https:\/\/[^\s/?#]+/i.test(b) ? b : '';
  }
  function edgeFor(url) {
    const base = edgeBase();
    if (!base) return null;
    let host = '';
    try { host = new URL(url).hostname.toLowerCase(); } catch (_e) { return null; }
    if (EDGE_HOSTS.indexOf(host) < 0) return null;
    return { name: EDGE_NAME, edge: true, build: u => `${base}/proxy?url=${encodeURIComponent(u)}`, unwrap: t => t };
  }
  let lastGoodProxy = null;
  // Per-proxy health. Floating the last success to the front was the only memory
  // the ladder had, so a proxy that had DIED stayed in its slot and every URL that
  // missed the front-runner walked into it and waited out the full timeout — 8s a
  // dead edge, per URL, for every symbol in the sweep. Free proxies die and get
  // rate-limited all the time, and that is exactly when the sweep crawls: "the
  // prices only load after midday". A proxy that fails PROXY_TRIP times in a row
  // now sits at the BACK of the ladder for PROXY_COOLDOWN_MS. Never removed — if
  // every edge is cooling the order is just the normal one, and one success clears
  // the record. A 404 is the upstream's answer about the symbol, not the proxy's
  // health, so it neither trips nor clears anything.
  const PROXY_TRIP = 2;
  const PROXY_COOLDOWN_MS = 3 * 60 * 1000;
  const proxyHealth = {};   // name -> { fails, at }
  function proxyCooling(name, now) {
    const h = proxyHealth[name];
    return !!h && h.fails >= PROXY_TRIP && (now - h.at) < PROXY_COOLDOWN_MS;
  }
  function noteProxy(name, ok) {
    if (ok) { delete proxyHealth[name]; return; }
    const h = proxyHealth[name] || (proxyHealth[name] = { fails: 0, at: 0 });
    h.fails++; h.at = Date.now();
  }
  // `url` (optional) lets the edge join the ladder: FIRST, ahead of lastGoodProxy,
  // unless it is cooling -- then LAST, so an unreachable Worker costs one quick
  // failure per cooldown instead of one per symbol. Without a url (or with no
  // edge configured, or a host the edge does not serve) this is the public ladder.
  function orderedProxies(url) {
    let base = CORS_PROXIES;
    if (lastGoodProxy) {
      const idx = CORS_PROXIES.findIndex(p => p.name === lastGoodProxy);
      if (idx > 0) base = [CORS_PROXIES[idx], ...CORS_PROXIES.slice(0, idx), ...CORS_PROXIES.slice(idx + 1)];
    }
    const now = Date.now();
    const cooling = base.filter(p => proxyCooling(p.name, now));
    const pub = cooling.length ? base.filter(p => !proxyCooling(p.name, now)).concat(cooling) : base;
    const edge = url ? edgeFor(url) : null;
    if (!edge) return pub;
    return proxyCooling(EDGE_NAME, now) ? pub.concat(edge) : [edge].concat(pub);
  }
  // Detect proxy responses that returned 200 but contain an upstream error or
  // rate-limit message. Treating these as success would silently propagate
  // stale/wrong data to the UI — better to fall through to the next proxy.
  // Yahoo error codes that are a verdict on the REQUEST (the symbol does not
  // exist / is malformed), as opposed to a verdict on whoever sent it. Asking
  // another proxy cannot change these, so they end the ladder.
  const UPSTREAM_ANSWER_CODES = /^(not found|bad request|unprocessable entity)$/i;
  const UPSTREAM_ENVELOPE = /^\s*\{\s*"(chart|quoteSummary|finance)"\s*:/;
  function looksLikeProxyError(body) {
    if (!body || body.length < 20) return true;
    const head = body.slice(0, 200);
    if (head.startsWith('<!DOCTYPE') || head.startsWith('<html') || head.startsWith('<HTML')) return true;
    // An upstream envelope is an ANSWER, not a proxy fault — including a negative
    // one. Yahoo reports an unknown symbol as {"chart":{"result":null,"error":{…}}},
    // which the generic `"error":` test below matched, so a ticker Yahoo simply
    // does not have was indistinguishable from a flaky edge: all six proxies got
    // tried, twice per sweep (main pass + fetchQuoteBatch's retry pass). That is
    // ~12 wasted round-trips per poll for one bad symbol, spent on the same shared
    // free proxies the rest of the sweep needs — which is how ONE unresolvable
    // holding starts costing the others their quotes. Every parser downstream
    // already copes with a null result (fetchQuote's `data?.chart?.result?.[0]`
    // guard falls through to Stooq), so hand the body back and let them decide.
    //
    // ...but only when the negative answer is ABOUT THE SYMBOL. Yahoo wraps its
    // own edge refusals in the very same envelope -- "Unauthorized", "Too Many
    // Requests", "Internal Server Error" -- and those are verdicts on the IP the
    // request came from, i.e. on this proxy, not on the ticker. Accepting them as
    // answers was worse than a wasted round-trip: the ladder stopped at that
    // proxy, the caller got no quote, AND the proxy was recorded as healthy and
    // floated to the front as lastGoodProxy -- so an edge Yahoo had started
    // refusing kept first place and kept costing symbols their quotes, while the
    // five edges behind it were never asked. A refusal now falls through to the
    // next proxy (a different egress IP) and counts against this one's health.
    if (UPSTREAM_ENVELOPE.test(head)) {
      if (!/"result"\s*:\s*null/.test(head)) return false;
      const code = (/"code"\s*:\s*"([^"]*)"/.exec(head) || [])[1];
      return !!code && !UPSTREAM_ANSWER_CODES.test(code);
    }
    if (/Too Many Requests|Rate limit exceeded|Server-side requests are not allowed|Free usage is limited|domain_not_registered|"error"\s*:/i.test(head)) return true;
    return false;
  }
  // Collapse concurrent identical upstream requests, and cap total simultaneous
  // fetch() calls across every provider, so an auto-poll + a manual refresh + a
  // detail view don't stack into one proxy-tripping burst. cacheBust appends a
  // unique &_=<ts> so manual refreshes are distinct urls and bypass de-dupe.
  const _inflight = new Map();
  // Priority lane: the price sweep (fetchQuoteBatch) goes ahead of background
  // reads -- growth-chart history, heatmap/rotation light quotes, fundamentals.
  // Those used to queue FIFO beside it, so opening the Dashboard (max-range
  // history for every holding, on BOTH Yahoo hosts) or the Heatmap (16 light
  // quotes at a time) took most of the 8 slots from the prices the user was
  // waiting on. 2 slots stay reserved for background work while it has any.
  const _fetchLimit = pLimit(8, { reserve: 2 });
  // ONE deadline covering the headers AND the body, run inside the limiter.
  //
  // The obvious shape — abort the fetch, then read the body — is wrong, and was
  // wrong here for a long time: `fetch()` resolves as soon as the RESPONSE HEADERS
  // land, so clearing the timer at that point leaves `res.text()`/`res.json()`
  // reading an open socket with nothing watching it. A proxy that answers 200 and
  // then stalls the body hangs that read FOREVER — not slowly, unboundedly — and a
  // single stall used to wedge the whole app: the _inflight entry for that url
  // (byte-identical on every auto-poll, which omits cacheBust), the
  // Promise.allSettled inside fetchQuoteBatch, and through it usePriceFeed's
  // loadingRef — which is what made the manual refresh button a silent no-op.
  //
  // `read` runs BEFORE the finally clears the timer, so the same AbortController
  // covers both halves. The timer starts when the limiter ADMITS the call, not
  // while it is queued for a slot — a request shouldn't time out waiting its turn,
  // so wall-clock-to-failure can still exceed timeoutMs by the queue wait.
  // Returns { ok, status, value }; `value` is whatever `read` produced.
  function fetchWithDeadline(url, init, timeoutMs, read, priority) {
    return _fetchLimit(async () => {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const t = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
      try {
        const res = await fetch(url, ctrl ? Object.assign({}, init, { signal: ctrl.signal }) : init);
        // A 404's body is read too (same deadline): a pass-through proxy relays
        // Yahoo's "no such symbol" envelope with Yahoo's own 404, and that is an
        // answer the ladder should stop on, not a reason to ask every other proxy.
        if (!res.ok) return { ok: false, status: res.status, value: res.status === 404 ? await read(res) : null };
        return { ok: true, status: res.status, value: await read(res) };
      } finally { if (t) clearTimeout(t); }
    }, { priority: !!priority });
  }
  function fetchViaProxies(url, { timeoutMs = 8000, priority = false } = {}) {
    const existing = _inflight.get(url);
    if (existing) return existing;
    const run = (async () => {
      for (const px of orderedProxies(url)) {
        try {
          const out = await fetchWithDeadline(px.build(url), { cache: 'no-store' }, timeoutMs, r => r.text(), priority);
          if (!out.ok) {
            // The upstream's own not-found envelope, relayed with its 404: an answer.
            if (out.status === 404 && typeof out.value === 'string' && UPSTREAM_ENVELOPE.test(out.value.slice(0, 200))
                && !looksLikeProxyError(out.value)) {
              return out.value;
            }
            if (out.status !== 404 || px.edge) noteProxy(px.name, false);
            continue;
          }
          const body = px.unwrap(out.value);
          if (px.edge) {
            // The edge ANSWERED, so it is healthy whatever the upstream said: it
            // relays every upstream reply as a 200 (see worker.js edgeFetch). A body
            // that is a refusal (Yahoo throttling the Worker's IP, Stooq's browser
            // check) falls through to the public ladder WITHOUT cooling the edge --
            // cooling it would send every other symbol down the slow ladder too.
            noteProxy(px.name, true);
            if (looksLikeProxyError(body)) continue;
            return body;
          }
          if (looksLikeProxyError(body)) { noteProxy(px.name, false); continue; }
          lastGoodProxy = px.name;
          noteProxy(px.name, true);
          return body;
        } catch (e) { noteProxy(px.name, false); }   // timeout / network failure
      }
      return null;
    })();
    _inflight.set(url, run);
    run.finally(() => _inflight.delete(url));
    return run;
  }

  // Settings -> Connections -> Price server: is this URL a Worker that can serve
  // prices? Two round-trips, both bounded: /health must report the edge route
  // (a Worker deployed before it existed answers {ok:true} without `edge`), then
  // one real quote must come back through /proxy. Returns an outcome, never throws;
  // its copy lives in app.js (the App edge toasts it, like every outcome).
  async function probeEdge(rawBase) {
    const b = typeof rawBase === 'string' ? rawBase.trim().replace(/\/+$/, '') : '';
    if (!b) return { ok: false, code: 'price-server-no-url' };
    if (!/^https:\/\/[^\s/?#]+/i.test(b)) return { ok: false, code: 'price-server-not-https' };
    try {
      const h = await fetchWithDeadline(b + '/health', { cache: 'no-store' }, 8000, r => r.text(), true);
      let health = null;
      try { health = h.ok ? JSON.parse(h.value) : null; } catch (_e) {}
      if (!health || health.ok !== true) return { ok: false, code: 'price-server-unreachable', status: h.status };
      if (health.edge !== true) return { ok: false, code: 'price-server-old-worker' };
      const t0 = Date.now();
      const probe = 'https://query1.finance.yahoo.com/v8/finance/chart/SPY?interval=1d&range=1d';
      const q = await fetchWithDeadline(`${b}/proxy?url=${encodeURIComponent(probe)}`, { cache: 'no-store' }, 8000, r => r.text(), true);
      if (!q.ok || !/"regularMarketPrice"\s*:/.test(q.value || '')) return { ok: false, code: 'price-server-no-quotes' };
      return { ok: true, code: 'price-server-connected', ms: Date.now() - t0 };
    } catch (_e) {
      return { ok: false, code: 'price-server-unreachable' };
    }
  }

  // Is the deployed Worker behind this app? 'current' | 'outdated' | null (no answer).
  // One before versions existed answers without the number, so it reads as outdated.
  async function workerStatus(rawBase) {
    const b = typeof rawBase === 'string' ? rawBase.trim().replace(/\/+$/, '') : '';
    if (!/^https:\/\/[^\s/?#]+/i.test(b)) return null;
    try {
      const h = await fetchWithDeadline(b + '/health', { cache: 'no-store' }, 8000, r => r.text(), true);
      const j = h.ok ? JSON.parse(h.value) : null;
      if (!j || j.ok !== true || j.service !== 'playbook-push') return null;
      return j.version >= PBCore.WORKER_VERSION ? 'current' : 'outdated';
    } catch (_e) { return null; }
  }

  // Test seams (Node only; harmless in browser).
  function _setLastGoodProxy(v) { lastGoodProxy = v; }
  function _resetProxyHealth() { for (const k in proxyHealth) delete proxyHealth[k]; }

  // ─── Company-name cache ─────────────────────────────────────────────────────
  // Heatmap constituents (and many Yahoo-searched tickers) ship without a curated
  // name, so a bare ticker like AVGO would otherwise show with no company name.
  // We keep a persistent market:ticker → name map that fills from every live quote
  // we see (full + light), seeded with a curated map of the most-browsed names so
  // they read correctly on first paint before any network call lands.
  const CURATED_NAMES = {
    'US:AVGO': 'Broadcom', 'US:AAPL': 'Apple', 'US:MSFT': 'Microsoft', 'US:NVDA': 'NVIDIA',
    'US:GOOGL': 'Alphabet (Class A)', 'US:GOOG': 'Alphabet (Class C)', 'US:AMZN': 'Amazon',
    'US:META': 'Meta Platforms', 'US:TSLA': 'Tesla', 'US:ORCL': 'Oracle', 'US:CRM': 'Salesforce',
    'US:ADBE': 'Adobe', 'US:AMD': 'Advanced Micro Devices', 'US:CSCO': 'Cisco Systems',
    'US:ACN': 'Accenture', 'US:NOW': 'ServiceNow', 'US:IBM': 'IBM', 'US:INTU': 'Intuit',
    'US:QCOM': 'Qualcomm', 'US:TXN': 'Texas Instruments', 'US:AMAT': 'Applied Materials',
    'US:ANET': 'Arista Networks', 'US:PLTR': 'Palantir Technologies', 'US:ADI': 'Analog Devices',
    'US:MU': 'Micron Technology', 'US:APH': 'Amphenol', 'US:LRCX': 'Lam Research', 'US:INTC': 'Intel',
    'US:CRWD': 'CrowdStrike', 'US:KLAC': 'KLA Corp', 'US:SNPS': 'Synopsys', 'US:CDNS': 'Cadence Design',
    'US:DELL': 'Dell Technologies', 'US:APP': 'AppLovin', 'US:GLW': 'Corning', 'US:MPWR': 'Monolithic Power',
    'US:NFLX': 'Netflix', 'US:TMUS': 'T-Mobile US', 'US:DIS': 'Walt Disney', 'US:CMCSA': 'Comcast',
    'US:JPM': 'JPMorgan Chase', 'US:V': 'Visa', 'US:MA': 'Mastercard', 'US:BAC': 'Bank of America',
    'US:WFC': 'Wells Fargo', 'US:GS': 'Goldman Sachs', 'US:MS': 'Morgan Stanley', 'US:AXP': 'American Express',
    'US:BRK-B': 'Berkshire Hathaway', 'US:C': 'Citigroup', 'US:UNH': 'UnitedHealth', 'US:LLY': 'Eli Lilly',
    'US:JNJ': 'Johnson & Johnson', 'US:ABBV': 'AbbVie', 'US:MRK': 'Merck', 'US:PFE': 'Pfizer',
    'US:TMO': 'Thermo Fisher', 'US:ABT': 'Abbott Laboratories', 'US:VRTX': 'Vertex Pharmaceuticals',
    'US:XOM': 'Exxon Mobil', 'US:CVX': 'Chevron', 'US:OXY': 'Occidental Petroleum', 'US:COP': 'ConocoPhillips',
    'US:WMT': 'Walmart', 'US:COST': 'Costco', 'US:PG': 'Procter & Gamble', 'US:KO': 'Coca-Cola',
    'US:PEP': 'PepsiCo', 'US:HD': 'Home Depot', 'US:MCD': "McDonald's", 'US:NKE': 'Nike',
    'US:CAT': 'Caterpillar', 'US:GE': 'GE Aerospace', 'US:BA': 'Boeing', 'US:HON': 'Honeywell',
    'US:ETN': 'Eaton', 'US:GD': 'General Dynamics', 'US:GEV': 'GE Vernova', 'US:CEG': 'Constellation Energy',
    'US:TSM': 'Taiwan Semiconductor', 'US:ASML': 'ASML Holding', 'US:NBIS': 'Nebius Group',
    'US:MSTR': 'Strategy (MicroStrategy)', 'US:ASPI': 'ASP Isotopes',
  };
  const NAME_CACHE_KEY = 'pb.nameCache.v1';
  const NAME_CACHE = (() => {
    const seed = { ...CURATED_NAMES };
    try {
      const raw = (typeof localStorage !== 'undefined') ? localStorage.getItem(NAME_CACHE_KEY) : null;
      if (raw) Object.assign(seed, JSON.parse(raw) || {});
    } catch (_e) {}
    return seed;
  })();
  let _nameCacheDirty = false;
  function _flushNameCache() {
    if (!_nameCacheDirty) return;
    _nameCacheDirty = false;
    // Don't persist the curated seed — only learned names — to keep the blob small.
    const learned = {};
    for (const k in NAME_CACHE) { if (CURATED_NAMES[k] !== NAME_CACHE[k]) learned[k] = NAME_CACHE[k]; }
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(NAME_CACHE_KEY, JSON.stringify(learned)); } catch (_e) {}
  }
  function cacheName(market, ticker, name) {
    if (!market || !ticker || !name) return;
    const clean = String(name).trim();
    if (!clean || clean.toUpperCase() === String(ticker).toUpperCase()) return;
    const key = market + ':' + ticker;
    if (NAME_CACHE[key] === clean) return;
    NAME_CACHE[key] = clean;
    _nameCacheDirty = true;
    // Debounced persist so a batch of quotes writes once.
    if (typeof setTimeout === 'function') { clearTimeout(cacheName._t); cacheName._t = setTimeout(_flushNameCache, 1500); }
  }
  function cachedName(market, ticker) {
    return NAME_CACHE[market + ':' + ticker] || null;
  }

  // ─── Stooq fallback ─────────────────────────────────────────────────────────
  function stooqSymbol(ticker, market) {
    // Idempotent like PBCore.yahooSymbol: a position stored as "SOL.JO" must not ask for "sol.jo.jo".
    if (market === 'JSE' || market === 'TFSA') return ticker.toLowerCase().replace(/\.jo$/, '') + '.jo';
    // Stooq quotes crypto as e.g. "btcusd" (no exchange suffix).
    if (market === 'CRYPTO') return ticker.toLowerCase().replace(/-usd$/, '') + 'usd';
    if (ticker === '^SPX' || ticker === '^GSPC') return '%5Espx';
    if (ticker === '^VIX') return '%5Evix';
    return ticker.toLowerCase().replace('-', '.') + '.us';
  }
  // Stooq returns CSV: header row, then one row per session. Last two rows are
  // today and the prior session; pull close[4] from each.
  function parseStooqCsv(text, market) {
    const lines = (text || '').trim().split('\n');
    if (lines.length < 3) return null;
    const last = lines[lines.length - 1].split(',');
    const prev = lines[lines.length - 2].split(',');
    let close = parseFloat(last[4]);
    let priorClose = parseFloat(prev[4]);
    if (!isFinite(close) || !isFinite(priorClose) || priorClose === 0) return null;
    // TFSA is the same .JO listing as JSE (stooqSymbol above already treats them as
    // one), so it needs the same cents divisor and the same currency. Testing only
    // for 'JSE' left every TFSA holding that fell back to Stooq priced 100x too
    // high and labelled USD, which then got FX-converted a second time.
    const zar = market === 'JSE' || market === 'TFSA';
    if (zar) { close = close / 100; priorClose = priorClose / 100; }
    // Column 0 is the row's own session date (YYYY-MM-DD — already exactly the
    // sessionDay format). Carrying it is what stops an END-OF-DAY row being read as
    // today's live move: this file is EOD and its latest .jo row is routinely the
    // previous session, and a Stooq quote has no regularMarketTime, so
    // quoteTradedToday used to fall through to the market clock and count yesterday's
    // close as today's the instant the JSE opened.
    const dateCol = /^\d{4}-\d{2}-\d{2}$/.test((last[0] || '').trim()) ? last[0].trim() : null;
    return {
      price: close,
      prevClose: priorClose,
      change: close - priorClose,
      changePct: (close - priorClose) / priorClose * 100,
      currency: zar ? 'ZAR' : 'USD',
      marketState: 'UNKNOWN',
      sessionDay: dateCol,
      fetchedAt: Date.now(),
      source: 'stooq'
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // South African unit trusts (collective investment schemes). These aren't
  // exchange-listed, so Yahoo and Stooq carry no data for them — every SA fund
  // (Coronation, Allan Gray, Ninety One, …) used to fail import matching with "no
  // live match". We price them off Morningstar's public fund feed (the same data
  // behind SA fund fact sheets) using a fund's Morningstar SecId as its ticker.
  // The SecId shape (F + 9 alphanumerics, e.g. F000002CRJ) is unmistakable, so
  // fetchQuote / fetchHistory route these to Morningstar instead of Yahoo and the
  // rest of the app treats a unit trust like any other JSE/TFSA (ZAR) holding —
  // quoted in rand, no cents divisor (Morningstar NAVs are already in rand).
  // ─────────────────────────────────────────────────────────────────────────
  const MORNINGSTAR_KEY = 'klr5zyak8x';                 // public Morningstar tools API key
  const MORNINGSTAR_UNIVERSE = 'FOZAF$$ALL';            // open-ended funds domiciled in South Africa
  function isUnitTrustId(t) { return /^F[0-9A-Z]{9}$/.test(String(t || '').toUpperCase()); }
  // Morningstar's term search returns nothing for "… Unit Trust" and mis-ranks
  // "… Fund", so strip the generic words SA investors append and let the import's
  // companyNameScore re-rank the share classes it returns.
  function unitTrustSearchTerm(q) {
    return String(q || '')
      .replace(/\(.*?\)/g, ' ')
      .replace(/\b(unit\s+trusts?|collective\s+investment(\s+schemes?)?|fund\s+of\s+funds|feeder\s+funds?|funds?)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  async function fetchMorningstarRows(term, pageSize) {
    const t = String(term || '').trim();
    if (!t) return [];
    const dp = 'SecId|Name|ClosePrice|PriceCurrency|ReturnD1|ClosePriceDate';
    const url = `https://lt.morningstar.com/api/rest.svc/${MORNINGSTAR_KEY}/security/screener`
      + `?page=1&pageSize=${pageSize || 12}&outputType=json&version=1&languageId=en&currencyId=ZAR`
      + `&universeIds=${encodeURIComponent(MORNINGSTAR_UNIVERSE)}`
      + `&securityDataPoints=${encodeURIComponent(dp)}`
      + `&term=${encodeURIComponent(t)}`;
    const text = await fetchViaProxies(url, { timeoutMs: 9000 });
    if (!text) return [];
    try { const d = JSON.parse(text); return Array.isArray(d.rows) ? d.rows : []; } catch (_e) { return []; }
  }
  // Name-search SA unit trusts for the import matcher. Returns candidate listings
  // in the same shape Yahoo search yields, tagged to the chosen ZAR account so the
  // ranker keeps them on-market.
  async function searchUnitTrusts(query, market) {
    const rows = await fetchMorningstarRows(unitTrustSearchTerm(query), 12);
    const mkt = (market === 'TFSA') ? 'TFSA' : 'JSE';
    return rows
      .filter(r => r && r.SecId && r.Name && Number(r.ClosePrice) > 0)
      .map(r => { cacheName(mkt, r.SecId, r.Name); return { ticker: r.SecId, market: mkt, name: r.Name, exchange: 'Unit trust' }; });
  }
  function morningstarRowToQuote(r) {
    const price = Number(r.ClosePrice);
    if (!isFinite(price) || price <= 0) return null;
    // Which session does this NAV belong to? A unit trust strikes one NAV per day
    // and Morningstar publishes it in arrears, so ClosePriceDate is routinely the
    // PREVIOUS business day — exactly the case the "Today" gates exist to reject.
    //
    // Two things were wrong here and they compounded. The quote carried no
    // sessionDay at all, so quoteTradedToday's strongest gate was skipped; and
    // when ClosePriceDate was missing it stamped regularMarketTime with Date.now(),
    // fabricating a tick for a NAV that might be days old. Together they made the
    // gate return true unconditionally, and ReturnD1 — a PREVIOUS-day move — was
    // summed straight into the Dashboard's "Today" pill every morning.
    // A null tick is honest about not knowing; an invented one is not.
    const navMs = r.ClosePriceDate ? Date.parse(r.ClosePriceDate) : NaN;
    const navAt = isFinite(navMs) ? navMs : null;
    // ReturnD1 is the 1-day NAV move (%) — back out yesterday's NAV for change.
    // With no ClosePriceDate we cannot say WHICH day's move it is, and ReturnD1 is
    // a completed-session figure by construction, so the day move is withheld
    // entirely rather than guessed. The price still stands (valuation is unaffected
    // and a NAV doesn't go stale the way a live tick does); only the move is
    // suppressed, which drops the holding out of both "Today" sums via their
    // prevClose gate and blanks its row chip. Guessing here is what put a
    // previous-day NAV move into today's pill.
    const ret = Number(r.ReturnD1);
    const dated = navAt != null;
    const prevClose = !dated ? null
      : ((isFinite(ret) && ret > -100) ? price / (1 + ret / 100) : price);
    const change = dated ? price - prevClose : null;
    return {
      price, prevClose, change,
      changePct: dated ? (prevClose > 0 ? (change / prevClose) * 100 : 0) : null,
      yearHigh: null, yearLow: null, dayHigh: null, dayLow: null, volume: null,
      extPrice: null, extChange: null, extChangePct: null, extKind: null, extLive: null, extAsOf: null,
      currency: 'ZAR',
      marketState: 'CLOSED',     // a unit trust strikes one NAV per day, not live
      shortName: r.Name, longName: r.Name,
      regularMarketTime: navAt,
      // Unit trusts are JSE/TFSA instruments, so the NAV's session is judged on
      // the Johannesburg calendar like every other quote on those tabs.
      sessionDay: navAt != null ? marketDayKey(navAt, 'JSE') : null,
      fetchedAt: Date.now(),
      source: 'morningstar'
    };
  }
  async function fetchUnitTrustQuote(secId) {
    const id = String(secId || '').toUpperCase();
    const rows = await fetchMorningstarRows(id, 3);
    const row = rows.find(r => String(r.SecId).toUpperCase() === id) || (rows.length === 1 ? rows[0] : null);
    if (!row) return null;
    cacheName('JSE', id, row.Name); cacheName('TFSA', id, row.Name);
    return morningstarRowToQuote(row);
  }
  function unitTrustRangeStart(range) {
    const d = new Date();
    switch (range) {
      case '1d': case '5d': d.setDate(d.getDate() - 12); break;
      case '1mo': d.setMonth(d.getMonth() - 1); break;
      case '3mo': d.setMonth(d.getMonth() - 3); break;
      case '6mo': d.setMonth(d.getMonth() - 6); break;
      case 'ytd': d.setMonth(0, 1); break;
      case '1y': d.setFullYear(d.getFullYear() - 1); break;
      case '5y': d.setFullYear(d.getFullYear() - 5); break;
      case 'max': d.setFullYear(d.getFullYear() - 25); break;
      default: d.setFullYear(d.getFullYear() - 1);
    }
    return d;
  }
  async function fetchUnitTrustHistory(secId, range) {
    const id = String(secId || '').toUpperCase();
    const r = range || '1y';
    const isoDay = (dt) => dt.toISOString().slice(0, 10);
    const url = `https://lt.morningstar.com/api/rest.svc/timeseries_price/${MORNINGSTAR_KEY}`
      + `?currencyId=ZAR&idtype=Morningstar&frequency=daily&outputType=COMPACTJSON&applyTrackRecordExtension=true`
      + `&startDate=${isoDay(unitTrustRangeStart(r))}&endDate=${isoDay(new Date())}`
      + `&id=${encodeURIComponent(id + ']2]1]')}`;
    const text = await fetchViaProxies(url, { timeoutMs: 9000 });
    if (!text) return null;
    let arr;
    try { arr = JSON.parse(text); } catch (_e) { return null; }
    if (!Array.isArray(arr)) return null;
    const points = [];
    for (const row of arr) {
      if (!Array.isArray(row) || row.length < 2) continue;
      const t = Number(row[0]), p = Number(row[1]);
      if (!isFinite(t) || !isFinite(p) || p <= 0) continue;
      points.push({ t, p, session: 'regular' });
    }
    if (points.length < 2) return null;
    return { points, range: r, fetchedAt: Date.now(), regularStart: null, regularEnd: null };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Macro / market indicators (the ribbon "stock cards"). These aren't ordinary
  // Yahoo tickers — they're sourced from FRED (the public fredgraph.csv endpoint,
  // no API key), a transparent central-bank balance-sheet proxy for global
  // liquidity, and a VIX-derived market-mood gauge. Each produces the SAME quote
  // and history shapes the rest of the app consumes, so charts, price triggers
  // and the ribbon all work unchanged. fetchQuote / fetchHistory route to these
  // based on the catalog descriptor's `source`.
  // ─────────────────────────────────────────────────────────────────────────
  const FRED_TTL_MS = 6 * 60 * 60 * 1000; // FRED series update daily at most
  const _fredCache = {}; // id -> { ts, data: [{date, value}] }
  function parseFredCsv(text) {
    const lines = String(text || '').trim().split('\n');
    const out = [];
    for (let i = 1; i < lines.length; i++) { // row 0 is the header
      const row = lines[i].split(',');
      const date = row[0];
      const value = parseFloat(row[1]);
      if (!date || !isFinite(value)) continue; // FRED writes '.' for missing days
      out.push({ date, value });
    }
    return out;
  }
  async function fetchFredSeries(id) {
    const cached = _fredCache[id];
    if (cached && Date.now() - cached.ts < FRED_TTL_MS) return cached.data;
    const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`;
    const text = await fetchViaProxies(url, { timeoutMs: 10000 });
    if (text) {
      const data = parseFredCsv(text);
      if (data.length) { _fredCache[id] = { ts: Date.now(), data }; return data; }
    }
    return cached ? cached.data : null; // fall back to any stale copy on failure
  }
  // Most-recent value at or before a YYYY-MM-DD date (series is chronological;
  // lexical string compare is valid for zero-padded ISO dates).
  function fredAsOf(series, dateStr) {
    if (!series) return null;
    let v = null;
    for (let i = 0; i < series.length; i++) {
      if (series[i].date <= dateStr) v = series[i].value; else break;
    }
    return v;
  }
  // Re-express a raw FRED series in the indicator's display unit: as-is (level),
  // year-over-year % (CPI inflation), or month-over-month change (payrolls).
  function fredTransformSeries(series, transform) {
    if (!Array.isArray(series) || !series.length) return [];
    if (transform === 'yoy') {
      const out = [];
      for (let i = 12; i < series.length; i++) {
        const base = series[i - 12].value;
        if (base) out.push({ date: series[i].date, value: (series[i].value / base - 1) * 100 });
      }
      return out;
    }
    if (transform === 'mom_change') {
      const out = [];
      for (let i = 1; i < series.length; i++) {
        out.push({ date: series[i].date, value: series[i].value - series[i - 1].value });
      }
      return out;
    }
    return series.map(p => ({ date: p.date, value: p.value }));
  }
  function rangeCutoffMs(range) {
    const day = 86400000;
    switch (range) {
      case '1d': return day;          case '5d': return 5 * day;
      case '1mo': return 31 * day;    case '3mo': return 92 * day;
      case '6mo': return 184 * day;   case '1y': return 366 * day;
      case '2y': return 731 * day;    case '5y': return 1827 * day;
      case 'ytd': {
        const jan1 = new Date(new Date().getFullYear(), 0, 1).getTime();
        return Math.max(day, Date.now() - jan1);   // ≥1 day so early-January still charts
      }
      default: return Infinity;       // max / all
    }
  }
  // Build a quote ({price, prevClose, change, changePct, asOf}) from the last two
  // points of a transformed [{date, value}] series.
  function indicatorQuoteFromSeries(series, source) {
    if (!series || series.length < 2) return null;
    const last = series[series.length - 1];
    const prev = series[series.length - 2];
    const price = last.value, prevClose = prev.value;
    return {
      price, prevClose,
      change: price - prevClose,
      changePct: prevClose !== 0 ? (price - prevClose) / prevClose * 100 : 0,
      currency: 'USD', marketState: 'UNKNOWN',
      asOf: last.date,            // the data's own timestamp (release date)
      fetchedAt: Date.now(), source
    };
  }
  // Build a chart history ({points:[{t,p,session}]}) from a transformed series,
  // clipped to the requested range.
  function indicatorHistoryFromSeries(series, range) {
    if (!series || series.length < 2) return null;
    const cutoff = Date.now() - rangeCutoffMs(range);
    const points = [];
    for (const p of series) {
      const t = new Date(p.date + 'T00:00:00Z').getTime();
      if (!isFinite(t) || t < cutoff) continue;
      points.push({ t, p: p.value, session: 'regular' });
    }
    if (points.length < 2) return null;
    return { points, range, fetchedAt: Date.now(), regularStart: null, regularEnd: null };
  }
  async function fetchFredIndicatorQuote(cat) {
    const series = await fetchFredSeries(cat.fredSeries);
    return series ? indicatorQuoteFromSeries(fredTransformSeries(series, cat.fredTransform), 'fred:' + cat.fredSeries) : null;
  }
  async function fetchFredIndicatorHistory(cat, range) {
    const series = await fetchFredSeries(cat.fredSeries);
    return series ? indicatorHistoryFromSeries(fredTransformSeries(series, cat.fredTransform), range) : null;
  }
  // Combined major-central-bank balance sheets (Fed + ECB + BoJ) in USD trillions
  // — a transparent "global liquidity" proxy. ECB (EUR millions) and BoJ
  // (100-million-yen units) are converted with contemporaneous FRED FX so the
  // historical line reflects real USD scale, not just today's exchange rate.
  async function buildGliSeries() {
    const [fed, ecb, boj, eur, jpy] = await Promise.all([
      fetchFredSeries('WALCL'),      // $ millions, weekly
      fetchFredSeries('ECBASSETSW'), // EUR millions, weekly
      fetchFredSeries('JPNASSETS'),  // 100-million-yen, monthly
      fetchFredSeries('DEXUSEU'),    // USD per 1 EUR, daily
      fetchFredSeries('DEXJPUS')     // JPY per 1 USD, daily
    ]);
    if (!fed || !ecb || !boj) return null;
    const out = [];
    for (const row of fed) {
      const d = row.date;
      const eurusd = fredAsOf(eur, d), jpyusd = fredAsOf(jpy, d);
      const ecbV = fredAsOf(ecb, d), bojV = fredAsOf(boj, d);
      if (ecbV == null || bojV == null || !eurusd || !jpyusd) continue;
      const fedT = row.value / 1e6;          // $M → $T
      const ecbT = ecbV * eurusd / 1e6;      // €M → $M → $T
      const bojT = bojV / jpyusd / 1e4;      // 100M-yen → yen → $ → $T
      out.push({ date: d, value: fedT + ecbT + bojT });
    }
    return out.length ? out : null;
  }
  async function fetchGliQuote() {
    return indicatorQuoteFromSeries(await buildGliSeries(), 'gli');
  }
  async function fetchGliHistory(range) {
    return indicatorHistoryFromSeries(await buildGliSeries(), range);
  }
  // 0–100 market-mood gauge from the VIX: low volatility → greed, high → fear.
  // Anchored so VIX ~13 ≈ 72 (greed), ~20 ≈ neutral, ~35 ≈ deep fear. A
  // transparent proxy for the popular Fear & Greed gauge using data we already
  // fetch reliably.
  function vixToMood(vix) {
    if (vix == null || !isFinite(vix)) return null;
    return Math.max(2, Math.min(98, Math.round(72 - 2.76 * (vix - 13))));
  }
  async function fetchVixMoodQuote() {
    const q = await fetchQuote('^VIX', 'US');
    if (!q) return null;
    const price = vixToMood(q.price);
    if (price == null) return null;
    const prevClose = vixToMood(q.prevClose);
    const pc = prevClose != null ? prevClose : price;
    return {
      price, prevClose: pc,
      change: price - pc,
      changePct: pc !== 0 ? (price - pc) / pc * 100 : 0,
      currency: 'USD', marketState: q.marketState || 'UNKNOWN',
      vix: q.price, fetchedAt: Date.now(), source: 'vixmood'
    };
  }
  async function fetchVixMoodHistory(range) {
    const h = await fetchHistory('^VIX', 'US', range);
    if (!h || !Array.isArray(h.points)) return null;
    const points = h.points.map(p => ({ t: p.t, p: vixToMood(p.p), session: p.session }))
                           .filter(p => p.p != null);
    return points.length >= 2 ? { ...h, points } : null;
  }
  // Dispatch a non-Yahoo indicator quote based on its catalog `source`.
  async function fetchIndicatorQuote(cat) {
    if (cat.source === 'fred') return fetchFredIndicatorQuote(cat);
    if (cat.source === 'gli') return fetchGliQuote();
    if (cat.source === 'vixmood') return fetchVixMoodQuote();
    return null;
  }
  async function fetchIndicatorHistory(cat, range) {
    if (cat.source === 'fred') return fetchFredIndicatorHistory(cat, range);
    if (cat.source === 'gli') return fetchGliHistory(range);
    if (cat.source === 'vixmood') return fetchVixMoodHistory(range);
    return null;
  }

  // ─── Yahoo quote / history providers ────────────────────────────────────────
  async function fetchQuote(ticker, market, opts = {}) {
    // Macro indicators sourced outside Yahoo (FRED / liquidity proxy / VIX mood)
    // route here before the Yahoo path. Yahoo-native indicators (^TNX, DXY, ^DJT)
    // carry no `source` and fall through to the normal fetch below.
    const _indCat = cfg.indicatorCatalog && cfg.indicatorCatalog[priceKey(market, ticker)];
    if (_indCat && _indCat.source) return fetchIndicatorQuote(_indCat);
    // SA unit trusts are priced off Morningstar's NAV feed, not Yahoo.
    if (isUnitTrustId(ticker)) return fetchUnitTrustQuote(ticker);
    // Two ranges in parallel-of-attempts: 5d for daily prevClose context, 1d/1m
    // for intraday freshness on actively-traded sessions. We try 5d first because
    // its daily bars feed deriveDayMove; if Yahoo's regularMarketTime on that
    // response is suspiciously old, we re-shoot with the 1m chart which carries
    // a fresher tick on extended-hours sessions.
    const sym = yahooSymbol(ticker, market);
    // A manual refresh passes cacheBust so a unique query param sidesteps any
    // response the shared CORS proxies have cached — that stale-proxy cache is a
    // big reason tapping "refresh" could return the same numbers. Yahoo ignores
    // the extra param.
    //
    // The auto-poll used to send NO key at all, which left the age of what it got
    // back up to each proxy's cache — a TTL we neither set nor can see. A proxy
    // replaying the pre-open response through the morning would make every poll
    // "succeed" with yesterday's quote, and nothing retries a success. A per-MINUTE
    // key bounds any proxy cache to ~60s while identical requests inside the same
    // minute still de-dupe in _inflight. (`_b`, not `_`: the browser gate tells the
    // two apart — only a manual press carries the per-call `_`.)
    const cb = opts.cacheBust ? `&_=${Date.now()}` : `&_b=${Math.floor(Date.now() / 60000)}`;
    // NO includePrePost on the daily chart, deliberately: with it, the current
    // day's daily bar absorbs pre/post trades, so the bar that derivePrevClose /
    // deriveDayMove treat as "the regular close" silently becomes an after-hours
    // price and the day move overstates (Oracle read +11% against Yahoo's +9%).
    // Extended hours comes from the intraday chart below, which keeps the flag.
    const dailyUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=5d${cb}`;
    const prio = { priority: !!opts.priority };
    const dailyText = await fetchViaProxies(dailyUrl, prio);
    let quote = null;
    let dailyMeta = null;
    if (dailyText) {
      try {
        const data = JSON.parse(dailyText);
        const result = data?.chart?.result?.[0];
        if (result) { quote = parseYahooQuote(result, market); dailyMeta = result.meta || null; }
      } catch (_e) {}
    }
    // If the regular-session price is older than ~30 minutes, ask Yahoo for the
    // 1-minute intraday chart and prefer its most recent bar — futures and
    // crypto trade nearly 24h, and the 5d-daily endpoint sometimes lags by an
    // hour or more after a session boundary. We keep the prevClose / 52w / etc.
    // from the daily quote since the intraday endpoint doesn't carry those.
    const PRICE_FRESH_MS = 30 * 60 * 1000;
    const ageMs = quote && quote.fetchedAt ? Date.now() - (quote.regularMarketTime || quote.fetchedAt) : Infinity;
    const looksStale = !quote || ageMs > PRICE_FRESH_MS;
    // Extended hours needs this fetch too, and `looksStale` does not imply it: a
    // pre-market print stamps regularMarketTime with a fresh time, so the daily
    // quote looks current, the intraday call was skipped, and the pre-market
    // readout never appeared at all. Ask whenever the clock says pre or post —
    // OR whenever Yahoo itself says so. `marketState` is the half-day escape
    // hatch: on an early close (13:00 ET) the clock kernel still reads 'open'
    // (SESSIONS has no holiday calendar) while the tape is already POST, and
    // without this the day move would silently absorb that afternoon's
    // after-hours trading — the very bug this all exists to prevent.
    const phase = market === 'CRYPTO' ? 'open' : marketSession(market).phase;
    const feedState = (quote && quote.marketState || '').toUpperCase();
    const inExtHours = phase === 'pre' || phase === 'post'
      || feedState === 'PRE' || feedState === 'PREPRE'
      || feedState === 'POST' || feedState === 'POSTPOST';
    // ...but not when the second call provably cannot tell us anything new. On a
    // market with NO pre/post session (JSE, TFSA, LSE, ASX, FRA, PAR, AMS — see
    // SESSIONS), sitting inside its regular session, with a daily quote already
    // anchored to today: deriveIntradayExt returns null outside a pre/post window
    // and these markets have none, and inside regular hours parseYahooQuote on the
    // 1m chart just hands back meta.regularMarketPrice — the same field, from the
    // same meta block, that the daily response already carried. `looksStale` fires
    // here constantly and for a benign reason: an illiquid JSE ETF whose last trade
    // was 40 minutes ago is not stale, it is simply thin. Paying a second proxy
    // round-trip per symbol for a byte-identical answer is exactly what makes the
    // sweep outrun its own poll interval.
    //
    // CRYPTO is excluded explicitly: it has no pre/post session either, but it
    // trades 24h and the 5d-daily endpoint really can lag it by an hour or more,
    // which is what the intraday call is for. Same for a failed daily fetch (the
    // intraday one is a genuine fallback) and for anything outside regular hours,
    // where ext.regPrice from the bars is load-bearing.
    const intradayRedundant = market !== 'CRYPTO' && !hasExtendedSession(market)
      && phase === 'open' && !!quote
      && quote.sessionDay != null && quote.sessionDay === marketDayKey(Date.now(), market);
    // OVERNIGHT (US, 21:00-04:00 ET): the daily response already holds the whole
    // answer -- meta.fulldayPrice is the overnight price and quote.price the last
    // regular close it is measured from (see PBCore.deriveOvernightExt). The 1m
    // chart has no overnight bars, so the second request could only add the
    // after-close reading this one supersedes. Skipping it halves an overnight
    // sweep, which matters: the whole US book is due every 5 minutes through the
    // SA morning, beside the JSE open. With no reading (no fulldayPrice, no move
    // yet) the intraday call runs as before and the after-close chip stays.
    const overnight = (quote && phase === 'overnight')
      ? deriveOvernightExt(dailyMeta, market, quote.price, Date.now()) : null;
    if (overnight) quote = { ...quote, ...overnight, source: 'yahoo+overnight' };
    if ((looksStale || inExtHours) && !intradayRedundant && !overnight) {
      const intraUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${sym}?interval=1m&range=1d&includePrePost=true${cb}`;
      const intraText = await fetchViaProxies(intraUrl, prio);
      if (intraText) {
        try {
          const data = JSON.parse(intraText);
          const result = data?.chart?.result?.[0];
          // The extended-hours quote can only be derived from the intraday bars
          // (the daily endpoint has no pre/post data); null outside ext hours.
          // The daily quote's price is the previous regular close, which is the
          // baseline a PRE session must measure against — today's regular window
          // is still empty at that hour, so the chart alone cannot supply it.
          const ext = result
            ? deriveIntradayExt(result, market, Date.now(), { regularClose: quote ? quote.price : undefined })
            : null;
          // Prefer a bar-derived regular price over meta.regularMarketPrice: in
          // pre/post the latter is the extended-hours price, and letting it land
          // in `price` is what folded after-hours movement into the day move.
          const fresh = result
            ? parseYahooQuote(result, market, { regularPrice: ext ? ext.regPrice : undefined })
            : null;
          if (fresh && fresh.price > 0) {
            // Unit-mismatch guard for the splice: parseYahooQuote normalises
            // `currency` to the filed market, so a divisor disagreement between
            // the daily and intraday responses is only visible as an
            // implausible gap between the two prices. Skip the splice rather
            // than mix pence onto a pounds quote (a ~100x day move).
            if (quote) {
              if (plausiblePriceMove(quote.price, fresh.price)) {
                // Which price may be spliced in? Only one that belongs to the SAME
                // regular session as the daily quote's prevClose — otherwise the
                // pair straddles two sessions and the chip reports the sum of both
                // moves. A bar-derived regular close wins whenever we have one:
                // it comes from the chart's OWN trading windows, which know about
                // half-days and holiday closes that the clock kernel does not, and
                // its presence means the chart has already left the regular
                // session. Only with no ext reading at all do we fall back to the
                // clock — and then meta's "last traded" price is the live regular
                // price, which is exactly what we want.
                // ...but only if the intraday response is not itself a session
                // BEHIND the daily one. The two calls are separate requests and can
                // land on different proxies with different cache ages, so a 1m chart
                // still serving the previous session would otherwise drag a correct
                // daily price back a day — undoing the lagging-series fix one line
                // upstream. Both keys are YYYY-MM-DD, so a string compare is a date
                // compare; an unknown day on either side stays permissive.
                const extRegDay = (ext && ext.regAsOf) ? marketDayKey(ext.regAsOf, market) : null;
                const extRegUsable = !!(ext && ext.regPrice > 0)
                  && (extRegDay == null || quote.sessionDay == null || extRegDay >= quote.sessionDay);
                const sessionPrice = extRegUsable
                  ? ext.regPrice
                  : (phase === 'open' ? fresh.price : quote.price);
                // Splice fresher price/change/extended-hours onto the daily quote.
                quote = {
                  ...quote,
                  price: sessionPrice,
                  change: sessionPrice - quote.prevClose,
                  changePct: quote.prevClose > 0 ? (sessionPrice - quote.prevClose) / quote.prevClose * 100 : 0,
                  dayHigh: fresh.dayHigh || quote.dayHigh,
                  dayLow: fresh.dayLow || quote.dayLow,
                  extPrice: ext ? ext.extPrice : null,
                  extChange: ext ? ext.extChange : null,
                  extChangePct: ext ? ext.extChangePct : null,
                  extKind: ext ? ext.extKind : null,
                  extLive: ext ? ext.extLive : null,
                  extAsOf: ext ? ext.extAsOf : null,
                  regularMarketTime: fresh.regularMarketTime || quote.regularMarketTime,
                  // A FINAL (session-over) ext reading carries no marketState — only
                  // a live pre/post session may override the daily quote's state.
                  marketState: (ext && ext.marketState) ? ext.marketState : (fresh.marketState || quote.marketState),
                  fetchedAt: Date.now(),
                  source: 'yahoo+intraday'
                };
              } // implausible gap: keep the daily quote untouched
            } else {
              quote = ext ? { ...fresh, ...ext } : fresh;
            }
          }
        } catch (_e) {}
      }
    }
    if (quote) {
      cacheName(market, ticker, quote.shortName || quote.longName);
      return quote;
    }
    // Stooq fallback only covers US, JSE and TFSA; other markets just fail here.
    // TFSA belongs here for the same reason it does in stooqSymbol and
    // parseStooqCsv (both of which already name it): a TFSA is a tax wrapper around
    // the SAME .JO listing, so excluding it left a TFSA ETF with no fallback at all
    // where the byte-identical JSE row recovered.
    if (market !== 'US' && market !== 'JSE' && market !== 'TFSA') {
      console.warn(`Price fetch failed for ${ticker} (${market})`);
      return null;
    }
    // Stooq sits behind a JavaScript browser check now (measured 2026-12-11: every
    // CSV url answers an HTML "This site requires JavaScript to verify your
    // browser" page), which no proxy can pass. Each Yahoo miss used to walk the
    // WHOLE ladder again for Stooq -- twice per sweep, with the retry pass -- and
    // get nothing. When no route yields a body for STOOQ_TRIP_SYMBOLS DIFFERENT
    // symbols in a row, Stooq is skipped for STOOQ_BACKOFF_MS. Distinct symbols,
    // because one ticker Stooq doesn't know (its bare "No data" reply is under
    // looksLikeProxyError's 20-char floor, so it reads as a miss) -- missed again
    // by the retry pass -- must not switch the fallback off for the whole book.
    // Any Stooq answer clears the count; a CSV that merely has no rows is about the
    // symbol and counts as an answer.
    if (Date.now() < stooqBackoffUntil) {
      console.warn(`Price fetch failed for ${ticker} (${market})`);
      return null;
    }
    const stooqUrl = `https://stooq.com/q/d/l/?s=${stooqSymbol(ticker, market)}&i=d`;
    const stooqText = await fetchViaProxies(stooqUrl, prio);
    if (stooqText) {
      stooqMisses.clear();
      const stooqQuote = parseStooqCsv(stooqText, market);
      if (stooqQuote) return stooqQuote;
    } else {
      stooqMisses.add(stooqUrl);
      if (stooqMisses.size >= STOOQ_TRIP_SYMBOLS) {
        stooqBackoffUntil = Date.now() + STOOQ_BACKOFF_MS;
        stooqMisses.clear();
      }
    }
    console.warn(`Price fetch failed for ${ticker} (${market})`);
    return null;
  }
  const STOOQ_BACKOFF_MS = 30 * 60 * 1000;
  const STOOQ_TRIP_SYMBOLS = 3;
  let stooqBackoffUntil = 0;
  const stooqMisses = new Set();
  // At most SWEEP_WORKERS symbols are in flight at once (below), so the sweep never
  // bursts the shared CORS proxies into their rate limits, and its reads ride the
  // gate's priority lane. Per-symbol failures are kept out of `results` so callers
  // can treat absence as "no data"; the rejection reason is logged for diagnostics.
  async function fetchQuoteBatch(items, opts = {}) {
    const { onBatch, onMissing, onAttempt, cacheBust, shouldStop } = opts;
    // A superseded sweep stops issuing new symbols (see usePriceFeed's
    // refreshNow). Symbols already in flight finish and still merge -- only new
    // ones are not started -- and a stopped sweep reports no miss list, because a
    // plan it abandoned half-way has no verdict on the symbols it never asked for.
    const stopped = () => !!(shouldStop && shouldStop());
    const results = {};
    // A POOL of SWEEP_WORKERS, not lock-step batches. The sweep used to take 8
    // symbols, await ALL of them, then take the next 8 -- so one symbol walking the
    // proxy ladder into a stalled edge (8s per dead proxy, and a failed Yahoo read
    // then walks it again for Stooq) held the other seven slots idle until it gave
    // up. Free proxies stall often enough that most batches contained one, which
    // made every batch as slow as its worst symbol: the "US market takes forever
    // at the open" report, when ~100 US names all go a session behind at once and
    // the whole book has to be re-fetched. Each worker now takes the next symbol
    // the moment its last one settles. Same concurrency, same proxy load -- the
    // slots just stop waiting on each other.
    const SWEEP_WORKERS = 8;
    // Painting: coalesce landed quotes so a ~100-symbol sweep still merges in a
    // handful of store updates (each merge re-renders every price subscriber), but
    // never sit on a quote for long -- a flush is due SWEEP_FLUSH_MS after the
    // first quote of a run lands, or as soon as SWEEP_FLUSH_COUNT have.
    const SWEEP_FLUSH_COUNT = 8;
    const SWEEP_FLUSH_MS = 300;
    let pending = {}, pendingN = 0, flushTimer = null;
    const flush = () => {
      if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
      if (!pendingN) return;
      const fresh = pending; pending = {}; pendingN = 0;
      if (onBatch) onBatch(fresh);
    };
    const land = (key, quote) => {
      pending[key] = quote; pendingN++;
      if (pendingN >= SWEEP_FLUSH_COUNT) flush();
      else if (!flushTimer && typeof setTimeout === 'function') flushTimer = setTimeout(flush, SWEEP_FLUSH_MS);
    };
    const runPass = async (list, bust) => {
      let next = 0;
      const worker = async () => {
        while (next < list.length) {
          if (stopped()) return;
          const it = list[next++];
          const key = priceKey(it.market, it.ticker);
          let q = null;
          try {
            q = await fetchQuote(it.ticker, it.market, { cacheBust: bust, priority: true });
          } catch (e) {
            console.warn(`fetchQuoteBatch: ${key} rejected`, e);
          }
          if (q) { results[key] = q; land(key, q); }
          // Per-symbol record of a symbol that got no quote at all. onMissing below
          // is a whole-sweep verdict and is withheld from a sweep the refresh button
          // superseded -- so a user pressing refresh while symbols fail (exactly
          // when they would) never saw those failures in Diagnostics. This fires as
          // each symbol settles, superseded or not.
          else if (onAttempt) onAttempt(it);
        }
      };
      const n = Math.min(SWEEP_WORKERS, list.length);
      await Promise.all(Array.from({ length: n }, worker));
      flush();
    };
    await runPass(items, cacheBust);
    // Second pass for any symbols that came back empty. Non-US markets (JSE/LSE/
    // ASX/EU) are queried after the US names and trade outside US hours, so they
    // disproportionately hit shared-proxy rate limits on the first sweep and come
    // back null — a single retry recovers most of them so the watchlist isn't
    // left showing prices for US tickers only.
    //
    // The retry ALWAYS cache-busts, even on the auto-poll (which deliberately
    // omits it on the first pass to keep benefiting from proxy caching). Without
    // that the retry re-requested a byte-identical url and any proxy-cached error
    // — the very thing that made pass 1 fail — was served straight back, so the
    // "retry" could not recover a symbol whose failure lived in a proxy's cache.
    if (stopped()) return results;
    const missing = items.filter(it => !results[priceKey(it.market, it.ticker)]);
    if (missing.length) await runPass(missing, true);
    if (stopped()) return results;
    // Per-symbol misses are the ONLY place the sweep knows which holdings it
    // failed to price: `results` carries successes, a fetchQuote that returns null
    // (the common failure — fetchViaProxies resolves null rather than throwing)
    // logs nothing, and mergePrices is a shallow merge, so a missed symbol just
    // keeps rendering its last stored quote. Reported unconditionally — an empty
    // call is what lets a caller clear a symbol that has since recovered.
    if (onMissing) onMissing(items.filter(it => !results[priceKey(it.market, it.ticker)]));
    return results;
  }
  async function fetchQuoteLight(ticker, market) {
    if (isUnitTrustId(ticker)) {
      const q = await fetchUnitTrustQuote(ticker);
      return q ? { price: q.price, changePct: q.changePct, fetchedAt: q.fetchedAt } : null;
    }
    const sym = yahooSymbol(ticker, market);
    // No includePrePost — same reason as fetchQuote's daily URL: it contaminates
    // the current day's bar with extended-hours trades.
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=5d`;
    const text = await fetchViaProxies(url, { timeoutMs: 6000 });
    if (!text) return null;
    try {
      const data = JSON.parse(text);
      const result = data?.chart?.result?.[0];
      if (!result) return null;
      const meta = result?.meta;
      if (!meta || typeof meta.regularMarketPrice !== 'number') return null;
      cacheName(market, ticker, meta.shortName || meta.longName);
      const currency = meta.currency || (MARKET_CURRENCY[market]?.code || 'USD');
      const divisor = centDivisor(market, currency);
      const bars = buildDailyBars(result, divisor);
      // Same session-anchoring rule as the full fetchQuote path: meta's price is
      // the last TRADED price, so outside the regular session the last daily bar
      // (a completed regular close) is the one the day move is measured from.
      const lastBar = bars.length ? bars[bars.length - 1] : null;
      // marketState covers the half-day case the clock kernel misses (see the
      // same guard in fetchQuote); this path never fetches an intraday chart, so
      // it is the only signal available here.
      const feedState = (meta.marketState || '').toUpperCase();
      const lastTick = typeof meta.regularMarketTime === 'number' ? meta.regularMarketTime * 1000 : null;
      // Same lagging-series exception as parseYahooQuote: when the feed's own last
      // regular print post-dates the newest daily bar, that bar is a session behind
      // and meta carries the real close. Without this the heatmap tile disagrees
      // with the holding row for the same symbol.
      const outsideRegular = market !== 'CRYPTO' && bars.length >= 2
        && (marketSession(market).phase !== 'open'
            || feedState === 'PRE' || feedState === 'PREPRE'
            || feedState === 'POST' || feedState === 'POSTPOST')
        && regularTickAfterBars(bars, lastTick, market) == null;
      const price = outsideRegular ? lastBar.p : meta.regularMarketPrice / divisor;
      // Same meta anchor parseYahooQuote builds, for the same reason: a hole in the
      // daily series otherwise anchors prevClose a session too far back and folds
      // yesterday's move into today's. chartPreviousClose is excluded on purpose —
      // on range=5d it is the close before the FIRST bar. Without this the heatmap
      // tile and the holding row would disagree for the same symbol.
      const metaPrevClose = yahooPreviousClose(meta, market, divisor);
      const move = deriveDayMove(bars, price, metaPrevClose != null ? metaPrevClose : meta.chartPreviousClose / divisor,
        market, { lastTick, metaPrevClose });
      const prevClose = move.prevClose;
      // No previous close = the day move is UNKNOWN, not 0%. Reporting 0 counted
      // the name as "unchanged" in the Rotation tab's breadth and cap-weighted
      // move and painted it a neutral heatmap tile; null is what every consumer
      // (heatmap, rotation, hot-stocks) already treats as "no data".
      const changePct = prevClose > 0 ? (price - prevClose) / prevClose * 100 : null;
      // sessionDay = the market-local day this move belongs to (deriveDayMove's
      // verdict). The Rotation tab aggregates ~30-150 of these into one session's
      // figures and needs it to drop quotes a session behind; it used to be
      // computed here and thrown away.
      return { price, changePct, sessionDay: move.sessionDay != null ? move.sessionDay : null, fetchedAt: Date.now() };
    } catch (_e) { return null; }
  }
  async function fetchQuoteBatchLight(items, onProgress) {
    const results = {};
    // Larger batches finish the whole grid sooner; the light endpoint is a single
    // request per symbol so this stays well within proxy limits. Partial results
    // are streamed back via onProgress so callers can paint as data lands.
    const batchSize = 16;
    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      const settled = await Promise.allSettled(batch.map(it => fetchQuoteLight(it.ticker, it.market)));
      settled.forEach((r, idx) => {
        const { market, ticker } = batch[idx];
        const key = priceKey(market, ticker);
        if (r.status === 'fulfilled' && r.value) results[key] = r.value;
      });
      if (onProgress) onProgress(Math.min(i + batchSize, items.length), items.length, results);
    }
    // Second pass: retry any symbols that failed (proxy hiccups / rate limits) so
    // the heatmap shows daily movement for *all* constituents, not a partial grid.
    const missing = items.filter(it => !results[priceKey(it.market, it.ticker)]);
    if (missing.length) {
      const retrySize = 8;
      for (let i = 0; i < missing.length; i += retrySize) {
        const batch = missing.slice(i, i + retrySize);
        const settled = await Promise.allSettled(batch.map(it => fetchQuoteLight(it.ticker, it.market)));
        settled.forEach((r, idx) => {
          const { market, ticker } = batch[idx];
          if (r.status === 'fulfilled' && r.value) results[priceKey(market, ticker)] = r.value;
        });
        if (onProgress) onProgress(items.length, items.length, results);
      }
    }
    return results;
  }
  function parseHistoryResult(result, ticker, market, r) {
    if (!result) return null;
    const ts = result.timestamp;
    const closes = result?.indicators?.quote?.[0]?.close;
    if (!Array.isArray(ts) || !Array.isArray(closes)) return null;
    const meta = result.meta || {};
    const currency = meta.currency || (MARKET_CURRENCY[market]?.code || 'USD');
    const divisor = centDivisor(market, currency);
    // Cache the company name off the chart meta while we have it — chart history
    // is often the first call to land for a stock opened from the heatmap.
    cacheName(market, ticker, meta.shortName || meta.longName);
    // Regular-session window (epoch ms). Only meaningful on the intraday (1d)
    // chart, where we classify each bar as pre-market / regular / after-hours so
    // the UI can shade the extended-hours portion distinctly.
    const ctp = meta.currentTradingPeriod || {};
    const regularStart = r === '1d' && ctp.regular?.start ? ctp.regular.start * 1000 : null;
    const regularEnd = r === '1d' && ctp.regular?.end ? ctp.regular.end * 1000 : null;
    const points = [];
    for (let i = 0; i < ts.length; i++) {
      const c = closes[i];
      // Same bar-validity rule as buildDailyBars (pb-core): a zero/negative
      // close is a data hole, not a price — it would spike any chart it lands in.
      if (c == null || !isFinite(c) || c <= 0) continue;
      const tms = ts[i] * 1000;
      let session = 'regular';
      if (r === '1d' && regularStart != null && regularEnd != null) {
        if (tms < regularStart) session = 'pre';
        else if (tms > regularEnd) session = 'post';
      }
      points.push({ t: tms, p: c / divisor, session });
    }
    if (points.length < 2) return null;
    return { points, range: r, fetchedAt: Date.now(), regularStart, regularEnd };
  }
  // Resolve to the first promise that yields a non-null value; null if all do.
  // Lets the two Yahoo hosts race so a dead host/proxy edge costs nothing instead
  // of an 8s timeout before we even try the fallback.
  function firstNonNull(promises) {
    return new Promise((resolve) => {
      let remaining = promises.length;
      if (!remaining) { resolve(null); return; }
      let done = false;
      const settle = (v) => {
        if (done) return;
        if (v != null) { done = true; resolve(v); return; }
        if (--remaining === 0) resolve(null);
      };
      promises.forEach(p => p.then(settle, () => settle(null)));
    });
  }
  async function fetchHistory(ticker, market, range) {
    const _indCat = cfg.indicatorCatalog && cfg.indicatorCatalog[priceKey(market, ticker)];
    if (_indCat && _indCat.source) return fetchIndicatorHistory(_indCat, range || '1y');
    if (isUnitTrustId(ticker)) return fetchUnitTrustHistory(ticker, range);
    const sym = yahooSymbol(ticker, market);
    const r = range || '1y';
    const interval = r === '1d' ? '5m' : (r === '5d' ? '15m' : (r === '1mo' || r === '3mo' || r === '6mo' || r === 'ytd' || r === '1y') ? '1d' : '1wk');
    // Pre/post-market bars belong ONLY on the 1-day chart. Every other range
    // shows actual regular-session trading only.
    const includePrePost = r === '1d' ? '&includePrePost=true' : '';
    // Hit both Yahoo hosts. Proxy edges fail intermittently and one host often
    // works when the other 5xx's.
    const urls = [
      `https://query1.finance.yahoo.com/v8/finance/chart/${sym}?interval=${interval}&range=${r}${includePrePost}`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${sym}?interval=${interval}&range=${r}${includePrePost}`,
    ];
    // One sweep = race both hosts in parallel, first that parses wins.
    const sweep = () => firstNonNull(urls.map(async (u) => {
      const text = await fetchViaProxies(u);
      if (!text) return null;
      try {
        const result = JSON.parse(text)?.chart?.result?.[0];
        return result ? parseHistoryResult(result, ticker, market, r) : null;
      } catch (_e) { return null; }
    }));
    // Second-pass retry when a whole sweep comes back empty — proxy edges fail
    // intermittently, exactly like the quote batchers' missing-symbol retry. The
    // chart used to fetch once and give up, so a transient miss left the card blank
    // until the user toggled ranges; now it self-heals like the live prices do.
    return (await sweep()) || (await sweep());
  }
  // Like parseHistoryResult's 1d branch (same cent-divisor + pre/regular/post
  // classification) but KEEPS per-bar volume, for the Rotation tab's intraday
  // sector lines and its dollar-volume activity proxy. parseHistoryResult stays
  // untouched (its callers don't want the extra field). Volume is a share count,
  // so it is NOT divided by the pence/cents divisor (only prices are). Cumulative
  // % is computed downstream from ratios, so the divisor cancels there anyway —
  // dividing here just keeps prevClose in the same unit as the bars.
  function parseIntradayResult(result, ticker, market) {
    if (!result) return null;
    const ts = result.timestamp;
    const closes = result?.indicators?.quote?.[0]?.close;
    if (!Array.isArray(ts) || !Array.isArray(closes)) return null;
    const vols = result?.indicators?.quote?.[0]?.volume;
    const meta = result.meta || {};
    const currency = meta.currency || (MARKET_CURRENCY[market]?.code || 'USD');
    const divisor = centDivisor(market, currency);
    cacheName(market, ticker, meta.shortName || meta.longName);
    // The regular window of the bars' OWN day. currentTradingPeriod alone rolls
    // to the NEXT session at exchange midnight, so a weekend or pre-open fetch
    // (which returns the last session's bars) classified every bar as 'pre' and
    // the chart's x-range — anchored to that window — excluded all of them.
    // resolveTradingWindows is the kernel the ext-hours path already uses for
    // exactly this.
    const win = resolveTradingWindows(result);
    const regularStart = win && win.regular ? win.regular.start * 1000 : null;
    const regularEnd = win && win.regular ? win.regular.end * 1000 : null;
    const points = [];
    for (let i = 0; i < ts.length; i++) {
      const c = closes[i];
      // Same bar-validity rule as buildDailyBars (pb-core): a zero/negative
      // close is a data hole, not a price — it would spike any chart it lands in.
      if (c == null || !isFinite(c) || c <= 0) continue;
      const tms = ts[i] * 1000;
      let session = 'regular';
      if (regularStart != null && regularEnd != null) {
        if (tms < regularStart) session = 'pre';
        else if (tms > regularEnd) session = 'post';
      }
      const v = (Array.isArray(vols) && vols[i] != null && isFinite(vols[i])) ? vols[i] : null;
      points.push({ t: tms, p: c / divisor, v, session });
    }
    if (points.length < 2) return null;
    const prevClose = isFinite(meta.chartPreviousClose) ? meta.chartPreviousClose / divisor : null;
    return { points, prevClose, regularStart, regularEnd, fetchedAt: Date.now() };
  }
  // 5-minute intraday bars for one symbol, for the Rotation tab. Deliberately
  // hits ONE host per sweep (query1, then query2 only if it comes back empty)
  // rather than fetchHistory's race-both-hosts pattern: a non-US index fires
  // ~20-27 of these at once, and racing both hosts would double the burst
  // through the shared CORS-proxy pool. fetchViaProxies still applies the global
  // pLimit(8) + in-flight de-dupe.
  async function fetchIntradayBars(ticker, market) {
    const sym = yahooSymbol(ticker, market);
    const path = `/v8/finance/chart/${sym}?interval=5m&range=1d&includePrePost=true`;
    const sweep = async (host) => {
      const text = await fetchViaProxies(`https://${host}.finance.yahoo.com${path}`);
      if (!text) return null;
      try {
        const result = JSON.parse(text)?.chart?.result?.[0];
        return result ? parseIntradayResult(result, ticker, market) : null;
      } catch (_e) { return null; }
    };
    return (await sweep('query1')) || (await sweep('query2'));
  }

  // ─── Hot stocks (watchlist suggestions) ─────────────────────────────────────
  // "What's moving right now" for the watchlist's suggestion strip: Yahoo's
  // trending-tickers feed plus two predefined screeners (day gainers / most
  // actives), merged and rank-weighted. Every source is best-effort — the proxy
  // chain flakes and Yahoo occasionally auth-walls the screener endpoint — so
  // each returns [] on any failure and the merge works with whatever landed.
  // Symbols are normalised to the app's {ticker, market} shape: trending is the
  // US region feed, so plain symbols book as US; crypto pairs (BTC-USD) book on
  // CRYPTO under the bare base symbol (same rule as the ticker search); indices,
  // futures/FX and exchange-suffixed listings are dropped.
  // ─── Investment calculator history (the Calculator tab) ─────────────────────
  // ONE daily chart with dividends and splits, from `fromDay` to now, parsed and
  // cleaned by PBCore.parseBacktestChart (which owns every data trap - see its
  // header). Its own url, like fetchDividendEventsYahoo: interval=1d and NO
  // includePrePost (a pre/post print folded into a daily bar stops it being a
  // close - see CLAUDE.md), and period1/period2 rather than a range, so the span
  // is exactly what the plan plus the 10-year record need. Kept for the session
  // (30 min) so flipping the dividend mode, tax or costs re-runs the maths with
  // no network at all; never persisted - a 10-year daily chart is ~250 KB.
  // Unit trusts (Morningstar ids) and macro indicators are not shares: null.
  const BACKTEST_TTL_MS = 30 * 60 * 1000;
  const _backtestCache = new Map();
  function backtestUrls(sym, fromDay, nowMs) {
    const p1 = Math.floor(Date.parse(fromDay + 'T00:00:00Z') / 1000);
    // Rounded up to the next 10 minutes so repeat runs share a url: the in-flight
    // de-dupe and any proxy cache both key on it.
    const p2 = Math.ceil(nowMs / 600000) * 600;
    return ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'].map(h =>
      `https://${h}/v8/finance/chart/${sym}?period1=${p1}&period2=${p2}&interval=1d&events=div,split`);
  }
  async function fetchBacktestSeries(ticker, market, fromDay) {
    if (!ticker || isUnitTrustId(ticker)) return null;
    if (cfg.indicatorCatalog && cfg.indicatorCatalog[priceKey(market, ticker)]) return null;
    if (typeof fromDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fromDay)) return null;
    const sym = yahooSymbol(ticker, market), key = sym + '|' + fromDay, hit = _backtestCache.get(key);
    if (hit && Date.now() - hit.at < BACKTEST_TTL_MS) return hit.data;
    const d = await fetchDailyChart(sym, market, fromDay, { priority: true });
    if (!d || d.none) return null;
    _backtestCache.set(key, { at: Date.now(), data: d });
    return d;
  }
  // Daily closes for the Dashboard's growth chart: { bars: [{ day, close }], splits }, or null when
  // it didn't load. `none`: Yahoo says it has no such share, which asking again won't change. NOT
  // range=max: Yahoo ignores the interval there and sends one price a quarter for US shares and one
  // a month for JSE and crypto. In the background lane, so prices on screen always come first.
  function fetchDailyCloses(ticker, market, fromDay) { return dailySeries(dailyJob(ticker, market, fromDay)); }
  // Units of `code` per dollar, day by day, or null.
  async function fetchDailyRates(code, fromDay) {
    const e = await dailySeries(rateJob(code, fromDay));
    return e && !e.none ? e.bars : null;
  }
  const dailyJob = (ticker, market, from) => ({ sym: isUnitTrustId(ticker) ? ticker : yahooSymbol(ticker, market), ticker, market, from });
  const rateJob = (code, from) => ({ sym: code + '%3DX', market: 'US', from, ccy: code });

  // ─── Closes kept on the phone ───────────────────────────────────────────────
  // The growth chart needs years of closes for every share ever held, and asked for all of them each
  // time the app opened: ten seconds and 6 MB for 60 holdings. A close that is over doesn't
  // change, so they are kept (cfg.dailyStore), and PBCore.dailyDue says when there is a new one.
  // docs/superpowers/specs/2026-12-23-kept-prices-design.md
  const DAILY_WHOLE_MS = 30 * 86400000;     // all of it again now and then: Yahoo fills old gaps
  const DAILY_DROP_MS = 60 * 86400000;      // not asked for in this long: no longer in the book
  const DAILY_ROOM = 1e6;                   // characters. The phone gives the whole app 5 MB
  const _daily = new Map();                 // Yahoo symbol -> entry
  let _dailyPacked = null;                  // the same as stored: symbol -> PBCore.packDaily
  function dailyEntry(sym) {
    if (!_dailyPacked) _dailyPacked = Object.assign({}, cfg.dailyStore && cfg.dailyStore.read());
    if (!_daily.has(sym) && _dailyPacked[sym]) {
      let e = null;
      try { e = PBCore.unpackDaily(_dailyPacked[sym]); } catch (_e) {}      // damaged: asked for again
      if (e) _daily.set(sym, e); else delete _dailyPacked[sym];
    }
    return _daily.get(sym) || null;
  }
  // The same, for the graph: it may have been asked for by something that doesn't store it (a report
  // import, the exchange rate of a buy), and is stored from now on.
  function graphEntry(sym) {
    const e = dailyEntry(sym);
    return e && !_dailyPacked[sym] ? keepDaily(sym, e, true) : e;
  }
  function keepDaily(sym, e, keep) {
    _daily.set(sym, e);
    if (keep || _dailyPacked[sym]) {
      _dailyPacked[sym] = PBCore.packDaily(e);
      if (cfg.dailyStore) cfg.dailyStore.changed();
    }
    return e;
  }
  // What goes to storage: what is in use, the newest first, as far as there is room.
  function dailyToStore() {
    const out = {}, now = Date.now();
    let room = DAILY_ROOM;
    Object.entries(_dailyPacked || {}).filter(([, p]) => now - p.at < DAILY_DROP_MS).sort((a, b) => b[1].at - a[1].at).forEach(([sym, p]) => {
      const size = JSON.stringify(p).length + sym.length;
      if (size <= room) { out[sym] = p; room -= size; }
    });
    return out;
  }
  // One entry, from what is kept as far as that goes; null when it isn't there and didn't load. `keep`:
  // for the growth chart, so it is stored. `fresh`: all of it again ("Try again").
  async function dailySeries(job, { keep, fresh } = {}) {
    const { sym, market, from } = job, had = keep ? graphEntry(sym) : dailyEntry(sym), now = Date.now();
    const whole = !had || had.from > from || fresh;
    if (!whole && !PBCore.dailyDue(had, market, now)) return had;
    const ask = async (day, opts) => {
      if (isUnitTrustId(sym)) {
        const h = await fetchHistory(sym, market, 'max');
        return h ? { bars: h.points.map(p => ({ day: PBCore.marketDayKey(p.t, market), close: p.p })), splits: [] } : null;
      }
      const d = await fetchDailyChart(sym, market, day, opts);
      return !d || (job.ccy && !d.none && d.currency !== job.ccy) ? null
        : { bars: d.bars, splits: d.splits, ...(d.none ? { none: true } : { ccy: d.currency }) };
    };
    if (!whole && had.bars.length && now - had.full < DAILY_WHOLE_MS && !isUnitTrustId(sym)) {
      const last = Date.parse(had.bars[had.bars.length - 1].day);
      const tail = await ask(new Date(last - 30 * 86400000).toISOString().slice(0, 10), { quiet: true });
      if (!tail) return had;
      // One that Yahoo has stopped listing keeps the prices it had.
      const joined = tail.none ? had : PBCore.joinDaily(had, tail);
      if (joined) return keepDaily(sym, { ...had, bars: joined.bars, splits: joined.splits, at: now }, keep);
    }
    const day = had && had.from < from ? had.from : from, all = await ask(day);
    // Asked for twice at once, once from a later day: that one must not push out the longer one.
    const other = _daily.get(sym);
    if (other && other !== had && other.from <= day) return keep ? graphEntry(sym) : other;
    if (!all) return whole ? null : had;
    return keepDaily(sym, all.none && had && had.bars.length ? { ...had, at: now, full: now } : { ...all, from: day, at: now, full: now }, keep);
  }
  // The growth chart's list ({ listings, start, codes }) as jobs, one per Yahoo symbol: a share
  // held on the JSE and in the TFSA is one.
  function dailyJobs(need) {
    const jobs = new Map();
    const add = (job, key) => {
      const j = jobs.get(job.sym) || { ...job, keys: [] };
      if (job.from < j.from) j.from = job.from;
      if (key) j.keys.push(key);
      jobs.set(job.sym, j);
    };
    need.codes.forEach(c => add(rateJob(c, need.start)));
    need.listings.forEach(l => add(dailyJob(l.ticker, l.market, l.from), l.key));
    return [...jobs.values()];
  }
  // An answer put where growthSeries looks for it: { history: { 'US:AAPL': entry }, fx: { ZAR: bars } }.
  function addDaily(feed, job, e) {
    if (!e) return;
    if (!job.ccy) job.keys.forEach(k => { feed.history[k] = e; });
    else if (!e.none) feed.fx[job.ccy] = e.bars;
  }
  // What is kept of these, without asking anyone. `lacking`: the jobs to ask for at once. `due`: those
  // with a new close since. `old`: some are more than four days behind, which shows on the line.
  function keptDaily(jobs) {
    const out = { feed: { history: {}, fx: {} }, lacking: [], due: [], old: false }, now = Date.now();
    jobs.forEach(j => {
      const e = graphEntry(j.sym);
      addDaily(out.feed, j, e);
      if (!e || e.from > j.from) out.lacking.push(j);
      else if (PBCore.dailyDue(e, j.market, now)) { out.due.push(j); if (now - e.at > 4 * 86400000) out.old = true; }
    });
    return out;
  }
  async function fetchDaily(feed, job, fresh) { addDaily(feed, job, await dailySeries(job, { keep: true, fresh })); }

  async function fetchDailyChart(sym, market, fromDay, { priority, quiet } = {}) {
    const urls = backtestUrls(sym, fromDay, Date.now());
    // Race both hosts; a whole sweep coming back empty gets one more, exactly
    // like fetchHistory. The Calculator is user-initiated, so it rides the gate's
    // priority lane; the growth chart does not. `quiet`: nobody is waiting for it, so
    // one host, and the other only if that fails: half the requests.
    const sweep = list => firstNonNull(list.map(async (u) => {
      const text = await fetchViaProxies(u, { timeoutMs: 15000, priority });
      if (!text) return null;
      try {
        const json = JSON.parse(text), bad = json.chart && json.chart.error;
        return bad && bad.code === 'Not Found' ? { bars: [], splits: [], none: true } : PBCore.parseBacktestChart(json, market);
      } catch (_e) { return null; }
    }));
    return quiet ? (await sweep(urls.slice(0, 1))) || (await sweep(urls.slice(1))) : (await sweep(urls)) || (await sweep(urls));
  }
  // Splits since `fromDay` (PBCore.parseSplitEvents owns the bogus-record filter).
  // Monthly bars keep it to a few KB. null = the request failed; [] = none.
  async function fetchSplitEvents(ticker, market, fromDay) {
    if (!ticker || isUnitTrustId(ticker) || !/^\d{4}-\d{2}-\d{2}$/.test(fromDay || '')) return null;
    const p1 = Math.floor(Date.parse(fromDay + 'T00:00:00Z') / 1000);
    const p2 = Math.ceil(Date.now() / 86400000) * 86400;
    for (const h of ['query1', 'query2']) {
      const text = await fetchViaProxies(`https://${h}.finance.yahoo.com/v8/finance/chart/${yahooSymbol(ticker, market)}?period1=${p1}&period2=${p2}&interval=1mo&events=split`, { timeoutMs: 9000 });
      if (!text) continue;
      try { const out = PBCore.parseSplitEvents(JSON.parse(text), market); if (out) return out; } catch (_e) {}
    }
    return null;
  }
  // The company's market cap in dollars (PBCore.parseMarketCap), or null. One direct
  // request: the screener lets any site read it. A string body keeps it a "simple"
  // request, because it refuses the check a JSON content type would trigger.
  async function fetchMarketCap(ticker, market) {
    const tickers = isUnitTrustId(ticker) ? [] : PBCore.marketCapSymbols(ticker, market);
    if (!tickers.length) return null;
    try {
      const r = await fetchWithDeadline('https://scanner.tradingview.com/global/scan', {
        method: 'POST', body: JSON.stringify({ symbols: { tickers }, columns: PBCore.CAP_COLUMNS })
      }, 6000, res => res.json());
      return r.ok ? PBCore.parseMarketCap(r.value, tickers) : null;
    } catch (_e) { return null; }
  }
  // One screener request, straight to TradingView (see fetchMarketCap for the string body).
  async function tvScan(query, timeoutMs) {
    try {
      const r = await fetchWithDeadline('https://scanner.tradingview.com/global/scan', {
        method: 'POST', body: JSON.stringify({ options: { lang: 'en' }, ...query })
      }, timeoutMs, res => res.json());
      return r.ok && r.value && Array.isArray(r.value.data) ? r.value : null;
    } catch (_e) { return null; }
  }
  // What each listing is: { key: { sector, industry, name, kind } }, for shares and funds on
  // every market the app has. One request says share or fund; a share's sector then comes from
  // Yahoo (whose sectors the app uses), with the screener's own industry as the fallback.
  // null when the screener did not answer, so nothing is remembered as "not found".
  async function fetchSectorFacts(list) {
    const wanted = (list || []).filter(p => !isUnitTrustId(p.ticker))
      .map(p => ({ key: p.market + ':' + p.ticker, p, symbols: PBCore.marketCapSymbols(p.ticker, p.market) })).filter(w => w.symbols.length);
    if (!wanted.length) return {};
    const json = await tvScan({ symbols: { tickers: [...new Set(wanted.flatMap(w => w.symbols))] }, columns: PBCore.SECTOR_COLUMNS }, 9000);
    if (!json) return null;
    const out = PBCore.parseSectorScan(json, wanted);
    await Promise.all(wanted.map(async w => {
      if (out[w.key] && out[w.key].kind === 'fund') return;
      const symbol = decodeURIComponent(yahooSymbol(w.p.ticker, w.p.market));
      const text = await fetchViaProxies(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(symbol)}&quotesCount=6&newsCount=0&listsCount=0`, { timeoutMs: 8000 });
      let hit = null;
      try { hit = text ? PBCore.parseSectorSearch(JSON.parse(text), symbol) : null; } catch (_e) {}
      if (hit) out[w.key] = { name: null, kind: 'stock', ...out[w.key], ...hit };
    }));
    return out;
  }
  // An index's sector split worked out from its members as they are now, or null when the
  // answer isn't good enough to replace what the app has (PBCore.indexSplitOk).
  async function fetchIndexSplit(split, sectors, sectorOf) {
    if (!split || !split.tv) return null;
    const json = await tvScan({ symbols: { symbolset: ['SYML:' + split.tv] }, columns: PBCore.INDEX_COLUMNS, range: [0, 4000] }, 20000);
    const got = json && PBCore.indexSplit(json, sectors, sectorOf, split.byPrice);
    return PBCore.indexSplitOk(got, split) ? got.w : null;
  }
  function hotSymbolToItem(symbol, name) {
    const sym = String(symbol || '').trim().toUpperCase();
    if (!sym || /[\^=\/]/.test(sym)) return null;                 // ^GSPC, ES=F, EURUSD=X
    const cm = sym.match(/^([A-Z0-9]{2,10})-USD$/);
    if (cm) return { ticker: PBCore.cryptoTickerFromYahoo(cm[1]), market: 'CRYPTO', name: name || null };
    if (sym.includes('.')) return null;                           // ABC.JO / XYZ.L etc.
    if (!/^[A-Z0-9]{1,7}(-[A-Z])?$/.test(sym)) return null;       // allow BRK-B class shares
    return { ticker: sym, market: 'US', name: name || null };
  }
  async function fetchJsonViaProxies(url, timeoutMs) {
    const text = await fetchViaProxies(url, { timeoutMs: timeoutMs || 9000 });
    if (!text) return null;
    try { return JSON.parse(text); } catch (_e) { return null; }
  }
  async function fetchTrendingSymbols(count) {
    const n = count || 20;
    for (const host of ['query1', 'query2']) {
      const data = await fetchJsonViaProxies(`https://${host}.finance.yahoo.com/v1/finance/trending/US?count=${n}`);
      const quotes = data?.finance?.result?.[0]?.quotes;
      if (Array.isArray(quotes) && quotes.length) return quotes.map(q => q && q.symbol).filter(Boolean);
    }
    return [];
  }
  // Predefined-screener rows -> { symbol, name, changePct }. changePct tolerates
  // both formatted:false (plain number) and the {raw} wrapper Yahoo sometimes
  // returns anyway.
  async function fetchScreenerSymbols(scrId, count) {
    const n = count || 15;
    for (const host of ['query1', 'query2']) {
      const url = `https://${host}.finance.yahoo.com/v1/finance/screener/predefined/saved?scrIds=${encodeURIComponent(scrId)}&count=${n}&formatted=false`;
      const data = await fetchJsonViaProxies(url);
      const quotes = data?.finance?.result?.[0]?.quotes;
      if (Array.isArray(quotes) && quotes.length) {
        return quotes.map(q => {
          if (!q || !q.symbol) return null;
          const rc = q.regularMarketChangePercent;
          const pct = typeof rc === 'number' ? rc : (rc && typeof rc.raw === 'number' ? rc.raw : null);
          return { symbol: q.symbol, name: q.shortName || q.longName || null, changePct: pct };
        }).filter(Boolean);
      }
    }
    return [];
  }
  async function fetchHotStocks() {
    const [trend, gainers, actives] = await Promise.all([
      fetchTrendingSymbols(20).catch(() => []),
      fetchScreenerSymbols('day_gainers', 15).catch(() => []),
      fetchScreenerSymbols('most_actives', 15).catch(() => []),
    ]);
    const byKey = new Map();
    // Weight per source, decayed by list rank; a symbol on several lists sums
    // its weights, so "trending AND a top gainer" floats to the front.
    const fold = (list, weight, decay) => {
      (list || []).forEach((entry, i) => {
        const isObj = entry != null && typeof entry === 'object';
        const item = hotSymbolToItem(isObj ? entry.symbol : entry, isObj ? entry.name : null);
        if (!item) return;
        const key = priceKey(item.market, item.ticker);
        const rankBoost = weight * Math.max(0.4, 1 - i * decay);
        const pct = isObj && typeof entry.changePct === 'number' && isFinite(entry.changePct) ? entry.changePct : null;
        const ex = byKey.get(key);
        if (ex) {
          ex.hotScore += rankBoost;
          if (ex.name == null && item.name) ex.name = item.name;
          if (ex.changePct == null && pct != null) ex.changePct = pct;
        } else {
          byKey.set(key, { ...item, changePct: pct, hotScore: rankBoost });
        }
      });
    };
    fold(trend, 3, 0.04);
    fold(gainers, 2.5, 0.05);
    fold(actives, 1.5, 0.05);
    const all = Array.from(byKey.values()).sort((a, b) => b.hotScore - a.hotScore);
    // Cap crypto so a meme-coin day doesn't crowd out the equity suggestions.
    let cryptoSeen = 0;
    const out = all.filter(o => o.market !== 'CRYPTO' || ++cryptoSeen <= 2).slice(0, 24);
    out.forEach(o => { if (o.name) cacheName(o.market, o.ticker, o.name); });
    return out;
  }

  // ─── FX providers ─────────────────────────────────────────────────────
  // Moved out of app.js in GAPS #7 - it was the last network code left in the
  // monolith. This is a SECOND, deliberately simpler ladder than the hardened
  // fetchViaProxies chain above: FX endpoints usually allow direct CORS, so entry 0
  // is the bare url and the proxies are only a fallback.
  //
  // These do NOT call fetchViaProxies, and that is deliberate: that path is
  // proxy-only (it would drop the direct-first attempt), hard-codes cache:'no-store',
  // and returns text. The per-request cache directive here is load-bearing -
  // historical rates are immutable so they are force-cached, live rates never are.
  // What they DO share is the app-wide fetch limiter and in-flight de-dupe, which
  // is the part of the hardened path that actually matters (see fxFetch below).
  // Behaviour is pinned by backend/test/fx-providers.test.mjs.
  // FX endpoints often allow direct CORS; fall back to proxies only on failure.
  const FX_PROXIES = [
    url => url,
    // Fallbacks only (every FX source answers browsers directly). The previous three
    // -- corsmirror, cors.lol, allorigins.win -- were all measured dead 2026-12-12.
    url => `https://allorigins.hexlet.app/raw?url=${encodeURIComponent(url)}`,
    url => `https://cors-get-proxy.sirjosh.workers.dev/?url=${encodeURIComponent(url)}`
  ];
  // Every FX request goes through the same pLimit(8) gate as the quote providers,
  // so a portfolio import's historical lookups can't stack on top of a price sweep
  // and trip the shared proxies' rate limits. Unlike fetchViaProxies this keeps the
  // caller's cache mode; it parses through fetchWithDeadline so ONE AbortController
  // covers the headers and the JSON body alike.
  //
  // This path had no timeout AT ALL, which was worse than the quote ladder's: both
  // FX readers memoise the in-flight promise (_fxRatesInflight / _fxInflight), so a
  // single stalled response poisoned that entry for the whole session — every later
  // refreshFx() handed back the same promise that would never settle, and the rates
  // silently froze at whatever was last persisted.
  // Mutable for tests only: the historical ladder is 2 endpoints x 4 proxies, so a
  // full walk at the shipped 8s is ~64s of wall clock — far too slow to sit in a
  // node suite, and shortening the ladder instead would stop testing the real one.
  let FX_TIMEOUT_MS = 8000;
  function fxFetch(url, cacheMode, read) {
    return fetchWithDeadline(url, { cache: cacheMode }, FX_TIMEOUT_MS, read);
  }
  const HISTORICAL_FX_CACHE = {};
  // Collapse concurrent identical lookups. The completed-value cache below already
  // covers sequential repeats (the import loop awaits row by row), so this only
  // bites when callers run in parallel - but it costs nothing and means parallelising
  // that loop later can't turn one date into N ladder walks.
  const _fxInflight = new Map();
  function fetchHistoricalFx(dateISO, code) {
    if (!dateISO || !code || code === 'USD') return Promise.resolve(code === 'USD' ? 1 : null);
    const cacheKey = dateISO + ':' + code;
    if (HISTORICAL_FX_CACHE[cacheKey] != null) return Promise.resolve(HISTORICAL_FX_CACHE[cacheKey]);
    const existing = _fxInflight.get(cacheKey);
    if (existing) return existing;
    const run = _fetchHistoricalFxUncached(dateISO, code, cacheKey);
    _fxInflight.set(cacheKey, run);
    run.finally(() => _fxInflight.delete(cacheKey));
    return run;
  }
  async function _fetchHistoricalFxUncached(dateISO, code, cacheKey) {
    const endpoints = [
      `https://api.frankfurter.app/${dateISO}?from=USD&to=${code}`,
      `https://api.exchangerate.host/${dateISO}?base=USD&symbols=${code}`
    ];
    for (const url of endpoints) {
      for (const build of FX_PROXIES) {
        try {
          const out = await fxFetch(build(url), 'force-cache', r => r.json());
          if (!out.ok) continue;
          const d = out.value;
          const rate = d?.rates?.[code];
          if (typeof rate === 'number' && isFinite(rate) && rate > 0) {
            HISTORICAL_FX_CACHE[cacheKey] = rate;
            return rate;
          }
        } catch (e) {}
      }
    }
    // Last resort: Yahoo's own daily rate for the pair, through the price ladder (so
    // the user's Worker serves it too). The last close on or before the day.
    try {
      const day = Date.parse(dateISO + 'T00:00:00Z') / 1000;
      const text = await fetchViaProxies(`https://query1.finance.yahoo.com/v8/finance/chart/${code}%3DX?period1=${day - 7 * 86400}&period2=${day + 86400}&interval=1d`, { timeoutMs: 9000 });
      const rate = text ? PBCore.fxRateOnDay(JSON.parse(text), dateISO, code) : null;
      if (rate) { HISTORICAL_FX_CACHE[cacheKey] = rate; return rate; }
    } catch (e) {}
    return null;
  }
  // Same de-dupe for the live table: an auto-refresh landing on top of a manual
  // one should be one request, not two.
  let _fxRatesInflight = null;
  function fetchFxRates() {
    if (_fxRatesInflight) return _fxRatesInflight;
    const run = _fetchFxRatesUncached();
    _fxRatesInflight = run;
    run.finally(() => { if (_fxRatesInflight === run) _fxRatesInflight = null; });
    return run;
  }
  async function _fetchFxRatesUncached() {
    // Injected from app.js via PBData.configure - pb-data must not reach into
    // app.js / pb-content globals (that would break the Node tests).
    const DISPLAY_CURRENCIES = cfg.displayCurrencies || [];
    const url = 'https://open.er-api.com/v6/latest/USD';
    for (const build of FX_PROXIES) {
      try {
        const out = await fxFetch(build(url), 'no-store', r => r.json());
        if (!out.ok) continue;
        const d = out.value;
        if (d && (d.result === 'success' || d.rates)) {
          const pick = {};
          DISPLAY_CURRENCIES.forEach(c => {
            if (d.rates && typeof d.rates[c.code] === 'number') pick[c.code] = d.rates[c.code];
          });
          if (!pick.USD) pick.USD = 1;
          if (Object.keys(pick).length >= 2) {
            return { base: 'USD', rates: pick, fetchedAt: Date.now(), source: 'open.er-api.com' };
          }
        }
      } catch (e) {}
    }
    return null;
  }

  // The live rates, as the share prices are: Yahoo, all currencies in one request. The table above
  // changes once a day, which left the forex figure standing still all day; it is the fallback,
  // and the second opinion on a rate more than a tenth away from the one held. `held` = what the app has now.
  // null = keep that: a day-old rate must not replace one from five minutes ago.
  const near = (a, b, by) => Object.keys(a).every(c => !(b && b[c] > 0) || Math.abs(a[c] / b[c] - 1) < by);
  async function fetchLiveRates(held) {
    const codes = (cfg.displayCurrencies || []).map(c => c.code).filter(c => c !== 'USD');
    let live = null;
    for (const host of ['query1', 'query2']) {
      const text = await fetchViaProxies(`https://${host}.finance.yahoo.com/v7/finance/spark?symbols=${codes.map(c => c + '%3DX').join('%2C')}&range=1d&interval=1d&_b=${Math.floor(Date.now() / 60000)}`, { timeoutMs: 9000, priority: true });
      try { live = text ? PBCore.parseLiveRates(JSON.parse(text), codes) : null; } catch (_e) { live = null; }
      if (live) break;
    }
    // A currency it left out keeps the rate held; with none held, the daily table has to do.
    const all = live && { ...(held && held.rates), ...live, USD: 1 };
    const out = all && codes.every(c => all[c] > 0) ? { base: 'USD', rates: all, fetchedAt: Date.now(), source: 'Yahoo Finance' } : null;
    if (out && held && near(live, held.rates, 0.1)) return out;
    if (!out && held && held.source === 'Yahoo Finance' && Date.now() - held.fetchedAt < 864e5) return null;
    const daily = await fetchFxRates();
    return out && (!daily || near(live, daily.rates, 0.1)) ? out : daily;
  }

  const PBData = {
    configure,
    fetchViaProxies, looksLikeProxyError, orderedProxies, EDGE_HOSTS, probeEdge,
    fetchQuote, fetchQuoteBatch, fetchQuoteLight, fetchQuoteBatchLight, fetchHistory, fetchDailyCloses, fetchDailyRates, dailyJobs, keptDaily, fetchDaily, dailyToStore,
    parseIntradayResult, fetchIntradayBars,
    fetchBacktestSeries, backtestUrls,
    fetchTrendingSymbols, fetchScreenerSymbols, fetchHotStocks,
    parseStooqCsv, stooqSymbol,
    isUnitTrustId, searchUnitTrusts, fetchUnitTrustQuote, fetchUnitTrustHistory,
    fetchIndicatorQuote, fetchIndicatorHistory,
    cacheName, cachedName,
    fetchFxRates, fetchLiveRates, fetchHistoricalFx, fetchSplitEvents, fetchMarketCap, fetchSectorFacts, fetchIndexSplit, workerStatus,
    _setLastGoodProxy,
    _resetProxyHealth,
    _resetStooqBackoff() { stooqBackoffUntil = 0; stooqMisses.clear(); },
    _resetBacktestCache() { _backtestCache.clear(); },
    // Test hook: the FX cache + in-flight maps are module-private, so the
    // characterization suite needs a way to start each scenario cold.
    _resetFxCache() {
      for (const k of Object.keys(HISTORICAL_FX_CACHE)) delete HISTORICAL_FX_CACHE[k];
      _fxInflight.clear();
      _fxRatesInflight = null;
    },
    // Test seam: shrink the per-attempt FX deadline so a suite can walk the real
    // ladder end-to-end in milliseconds. Never called from app code.
    _setFxTimeoutMs(ms) { FX_TIMEOUT_MS = ms > 0 ? ms : 8000; },
    get _lastGoodProxy() { return lastGoodProxy; }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PBData;
  if (typeof globalThis !== 'undefined') globalThis.PBData = PBData;
})();
