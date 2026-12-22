// ─── Playbook push backend (Cloudflare Worker) ──────────────────────────────
// A tiny always-on service that delivers price-alert notifications even when the
// PWA is fully closed — the one thing a static site cannot do on iOS/Android.
//
//   • fetch()     — the app registers its push subscription + alert list here.
//   • scheduled() — a cron trigger (every minute) fetches quotes for active
//                   alerts whose market is open, evaluates triggers, and pushes
//                   a notification for anything newly hit. The phone does no work
//                   beyond receiving the push, so battery cost is negligible.
//
// State lives in Workers KV (binding `PB`), one record per device. We only write
// when trigger state actually changes, keeping well inside the free-tier quota.
// ─────────────────────────────────────────────────────────────────────────────

import { sendPush } from './webpush.js';
import PBCore from '../pb-core.js';
// Market hours, alert evaluation, AND symbol/price-unit helpers are SHARED with
// the client (app.js) via pb-core.js, so the foreground app and this always-on
// server can never drift on "did this alert fire?" or "which instrument/units?".
// The cron path builds number-keyed prices, exactly what evaluateAlerts expects.
const { marketOpen, evaluateAlerts: evaluate, backgroundCheckable, SESSIONS, yahooSymbol, centDivisor, MARKET_CURRENCY, fmtPrice, WORKER_VERSION } = PBCore;

const MAX_TRIGGER_HISTORY = 100;
const ACTIVE_SUPPRESS_MS = 90 * 1000;        // skip push if app was foreground this recently
const CLIENT_TTL_MS = 120 * 24 * 3600 * 1000; // forget devices silent for 120 days

// ─── HTTP API ────────────────────────────────────────────────────────────────
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400'
};
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

async function handleFetch(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (path === '/' || path === '/health') return json({ ok: true, service: 'playbook-push', edge: true, version: WORKER_VERSION });

  if (path === '/proxy') {
    if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);
    return edgeFetch(url.searchParams.get('url'));
  }

  if (path === '/vapid-public-key' && request.method === 'GET') {
    if (!env.VAPID_PUBLIC) return json({ error: 'VAPID not configured' }, 500);
    return json({ publicKey: env.VAPID_PUBLIC });
  }

  // ─── Encrypted data backup ──────────────────────────────────────────────────
  // The client stores a zero-knowledge snapshot keyed by SHA-256(recoveryCode).
  // We only ever see the hash (`key`) and opaque AES-GCM ciphertext (`blob`); the
  // recovery code never reaches the server, so we cannot read the portfolio. Kept
  // under the `backup:` prefix so the alert cron (which lists `client:`) ignores it.
  if (path === '/backup') {
    const validKey = k => typeof k === 'string' && /^[a-f0-9]{32,128}$/.test(k);
    if (request.method === 'GET') {
      const key = url.searchParams.get('key') || '';
      if (!validKey(key)) return json({ error: 'bad key' }, 400);
      const rec = await kvGet(env, 'backup:' + key);
      if (!rec) return json({ error: 'not found' }, 404);
      return json(rec);
    }
    if (request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch (_e) { return json({ error: 'bad json' }, 400); }
      if (!validKey(body.key)) return json({ error: 'bad key' }, 400);
      const b = body.blob;
      if (!b || typeof b !== 'object' || typeof b.ct !== 'string' || typeof b.iv !== 'string' || typeof b.salt !== 'string')
        return json({ error: 'bad blob' }, 400);
      if (b.ct.length > 6_000_000) return json({ error: 'too large' }, 413); // ~4.5MB plaintext cap
      const updatedAt = Date.now();
      // A failed write must not answer ok: the app would mark the backup 'synced'
      // while nothing was stored (e.g. the free tier's daily KV write cap).
      if (!(await kvPut(env, 'backup:' + body.key, { blob: b, updatedAt }))) return json({ error: 'storage unavailable' }, 503);
      return json({ ok: true, updatedAt });
    }
    return json({ error: 'method not allowed' }, 405);
  }

  if (request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch (_e) { return json({ error: 'bad json' }, 400); }
    const clientId = typeof body.clientId === 'string' ? body.clientId.slice(0, 64) : '';
    if (!clientId) return json({ error: 'clientId required' }, 400);
    const key = 'client:' + clientId;

    if (path === '/subscribe') {
      if (!body.subscription?.endpoint || !body.subscription?.keys?.p256dh) return json({ error: 'bad subscription' }, 400);
      const prev = (await kvGet(env, key)) || {};
      const stored = await kvPut(env, key, {
        ...prev,
        subscription: body.subscription,
        alerts: sanitizeAlerts(body.alerts ?? prev.alerts ?? []),
        seen: prev.seen || {},
        lastActiveAt: Date.now(),
        updatedAt: Date.now()
      });
      if (!stored) return json({ error: 'storage unavailable' }, 503);
      return json({ ok: true });
    }

    if (path === '/sync') {
      const prev = await kvGet(env, key);
      if (!prev) return json({ ok: false, reason: 'not-subscribed' }); // app will re-subscribe
      const next = { ...prev, lastActiveAt: Date.now(), updatedAt: Date.now() };
      if (Array.isArray(body.alerts)) next.alerts = sanitizeAlerts(body.alerts);
      if (body.subscription?.endpoint) next.subscription = body.subscription;
      if (!(await kvPut(env, key, next))) return json({ error: 'storage unavailable' }, 503);
      return json({ ok: true });
    }

    if (path === '/unsubscribe') {
      await env.PB.delete(key);
      return json({ ok: true });
    }

    if (path === '/test') {
      const rec = await kvGet(env, key);
      if (!rec?.subscription) return json({ error: 'not-subscribed' }, 404);
      const status = await pushTo(env, rec.subscription, {
        title: 'Playbook', body: 'Background push is connected ✓', tag: 'pb-test', data: { url: '/' }
      }).catch(() => 0);
      return json({ ok: status >= 200 && status < 300, status });
    }
  }

  return json({ error: 'not found' }, 404);
}

// ─── First-party fetch edge: GET /proxy?url=<upstream> ──────────────────────
// The app's prices used to reach Yahoo ONLY through six free public CORS proxies,
// and by December 2026 that ladder had collapsed: corsmirror's API answers its own
// 404 page for every URL, cors.lol and corsproxy.io now refuse keyless calls
// (401 api_key_required / 403 keyless_legacy_url), codetabs is down (Cloudflare
// 521), and allorigins times out on most requests. Every symbol walked that ladder
// and waited out the timeouts -- the "prices take forever" report. This route is
// the first step of SECURITY_ROADMAP 1.1: the app asks its OWN Worker, which
// fetches the upstream directly. The client puts it first in its ladder and keeps
// the public proxies as a fallback, so an undeployed or unreachable Worker costs
// one fast failure, never a blank screen.
//
// It is NOT an open proxy: only the hosts the app actually reads are allowed,
// https only, GET only, and redirects are followed by hand so an allowlisted host
// can never bounce the Worker somewhere else.
//
// Response contract (same as allorigins-get's, which the client already copes
// with): when the upstream ANSWERED, the Worker answers 200 with the upstream body
// verbatim and the upstream status in X-Upstream-Status. A Yahoo "no such symbol"
// envelope is an answer about the symbol, and the client's looksLikeProxyError
// already tells it apart from a refusal (429 / Unauthorized), which it treats as
// this edge failing. Passing the 404 through instead would make the client walk
// the entire public ladder for every unknown ticker. 502/504 = the upstream never
// answered.
const EDGE_HOSTS = new Set([
  'query1.finance.yahoo.com', 'query2.finance.yahoo.com', 'feeds.finance.yahoo.com',
  'stooq.com', 'lt.morningstar.com', 'fred.stlouisfed.org', 'stockanalysis.com'
]);
const EDGE_TIMEOUT_MS = 8000;
const EDGE_MAX_REDIRECTS = 3;
const EDGE_HEADERS = {
  ...CORS,
  'Cache-Control': 'no-store',
  'Access-Control-Expose-Headers': 'X-Upstream-Status'
};
function edgeTarget(raw) {
  if (typeof raw !== 'string' || !raw || raw.length > 2048) return null;
  let u;
  try { u = new URL(raw); } catch (_e) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  return EDGE_HOSTS.has(u.hostname.toLowerCase()) ? u : null;
}
async function edgeFetch(raw, timeoutMs = EDGE_TIMEOUT_MS) {
  let target = edgeTarget(raw);
  if (!target) return json({ error: 'url not allowed' }, 403);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    for (let hop = 0; hop <= EDGE_MAX_REDIRECTS; hop++) {
      // A browser User-Agent is load-bearing: Yahoo answers 429 to a request
      // without one (measured 2026-12-11), which the client would read as this
      // edge being rate-limited.
      const res = await fetch(target.href, {
        redirect: 'manual', signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': '*/*' }
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('Location')) {
        const next = edgeTarget(new URL(res.headers.get('Location'), target).href);
        if (!next) return json({ error: 'redirect not allowed' }, 502);
        target = next;
        continue;
      }
      // One deadline covers the body too: fetch() resolves on headers, and a
      // stalled body must not hold the request open (the client's fetchWithDeadline
      // lesson, applied here).
      const body = await res.arrayBuffer();
      return new Response(body, {
        status: 200,
        headers: {
          ...EDGE_HEADERS,
          'Content-Type': res.headers.get('Content-Type') || 'text/plain; charset=utf-8',
          'X-Upstream-Status': String(res.status)
        }
      });
    }
    return json({ error: 'too many redirects' }, 502);
  } catch (e) {
    return json({ error: e && e.name === 'AbortError' ? 'upstream timeout' : 'upstream unreachable' },
      e && e.name === 'AbortError' ? 504 : 502);
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeAlerts(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 200).map(a => ({
    id: String(a.id),
    ticker: String(a.ticker || '').toUpperCase().slice(0, 20),
    market: String(a.market || 'US').slice(0, 6),
    direction: a.direction === 'below' ? 'below' : 'above',
    targetPrice: Number(a.targetPrice),
    active: a.active !== false,
    note: a.note ? String(a.note).slice(0, 120) : ''
  })).filter(a => a.id && a.ticker && isFinite(a.targetPrice));
}

// ─── KV helpers ──────────────────────────────────────────────────────────────
async function kvGet(env, key) {
  try { return await env.PB.get(key, 'json'); } catch (_e) { return null; }
}
// Returns whether the write landed. It used to swallow every error, so callers
// answered {ok:true} for data that was never stored, and the cron re-fired the
// same crossing every minute because its 'seen' state never persisted.
async function kvPut(env, key, val) {
  try { await env.PB.put(key, JSON.stringify(val)); return true; } catch (_e) { return false; }
}

// ─── Quote fetching (server-side: direct to Yahoo) ───────────────────────────
// yahooSymbol + centDivisor are imported from pb-core.js (destructured above) —
// the worker no longer keeps its own drifted copies.
//
// Direct only. The public proxies this used to fall back to were all dead or
// key-gated when measured on 2026-12-11 (see edgeFetch below), so they added only
// timeouts, and the Worker reaches Yahoo directly in ~0.3 s.
//
// NEVER pass `cache:` in a fetch init here. At this Worker's compatibility_date
// (2024-11-01) workerd THROWS on it ("The 'cache' field on 'RequestInitializerDict'
// is not implemented" -- measured in workerd via Miniflare, 2026-12-11). It used to
// be `{ cache: 'no-store', ... }`: every attempt threw, the catch swallowed it, and
// this function returned null for every symbol, so the cron could never fire an
// alert. Node's fetch accepts the field, which is why no test saw it;
// worker-edge.test.mjs carries a source guard.
const PROXIES = [u => u];
async function fetchQuote(ticker, market) {
  const sym = yahooSymbol(ticker, market);
  for (const host of ['query1', 'query2']) {
    const base = `https://${host}.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=1d&includePrePost=true`;
    for (const build of PROXIES) {
      try {
        // One deadline covers headers AND body: fetch() resolves on headers, so
        // clearing the timer there left a proxy that stalls mid-body free to hang
        // the cron loop for every remaining client (the app's fetchWithDeadline fix).
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 6000);
        let payload;
        try {
          const res = await fetch(build(base), { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
          if (!res.ok) continue;
          payload = await res.json();
        } finally { clearTimeout(t); }
        const meta = payload?.chart?.result?.[0]?.meta;
        const px = meta?.regularMarketPrice;
        if (typeof px === 'number' && isFinite(px)) return px / centDivisor(market, meta.currency);
      } catch (_e) {}
    }
  }
  return null;
}

// Market hours + trigger evaluation now live in pb-core.js (imported above) so
// the client and this Worker share one implementation. `fetchQuote` returns
// prices already keyed/divided, which evaluate() reads as plain numbers.

function pushTo(env, subscription, payload) {
  return sendPush(subscription, payload, {
    publicKey: env.VAPID_PUBLIC,
    privateKey: env.VAPID_PRIVATE,
    subject: env.VAPID_SUBJECT || 'mailto:alerts@playbook.app'
  });
}

// ─── Cron: the heartbeat that makes alerts "always on" ───────────────────────
async function runChecks(env) {
  if (!env.VAPID_PUBLIC || !env.VAPID_PRIVATE) return;
  const now = Date.now();
  let cursor;
  do {
    const page = await env.PB.list({ prefix: 'client:', cursor });
    cursor = page.list_complete ? undefined : page.cursor;
    for (const { name } of page.keys) {
      try { await checkClient(env, name, now); } catch (_e) {}
    }
  } while (cursor);
}

async function checkClient(env, key, now) {
  const rec = await kvGet(env, key);
  if (!rec || !rec.subscription) return;

  // Garbage-collect long-silent devices.
  if (rec.updatedAt && now - rec.updatedAt > CLIENT_TTL_MS) { await env.PB.delete(key); return; }

  // MACRO indicators are left out: Yahoo has another instrument, or none, under
  // their names (PBCore.backgroundCheckable). The app checks those while it is open.
  const active = (rec.alerts || []).filter(a => a.active && backgroundCheckable(a) && marketOpen(a.market));
  if (active.length === 0) return; // nothing to check while every relevant market is closed

  // Unique symbols (several alerts can share a ticker).
  const want = new Map();
  for (const a of active) want.set(a.market + ':' + a.ticker, a);
  const prices = {};
  await Promise.all([...want.values()].map(async a => {
    const px = await fetchQuote(a.ticker, a.market);
    if (px != null) prices[a.market + ':' + a.ticker] = px;
  }));

  const { nextSeen, newTriggers, changed } = evaluate(rec.alerts || [], prices, rec.seen || {});
  if (!changed) return; // no state change → no KV write, no push

  // If the app was foregrounded very recently, its own engine already notified —
  // skip the server push to avoid a duplicate, but still persist the seen-state.
  const appActive = rec.lastActiveAt && (now - rec.lastActiveAt) < ACTIVE_SUPPRESS_MS;

  // Re-read before writing: the quote fetches above can take many seconds, and an
  // alert added/removed by /sync in that window was overwritten by this stale
  // copy -- permanently, since the app only re-sends alerts when they change.
  // Only the cron's own fields are merged onto the fresh record.
  const fresh = (await kvGet(env, key)) || rec;
  const history = [...newTriggers, ...(fresh.bgTriggered || [])].slice(0, MAX_TRIGGER_HISTORY);
  const stored = await kvPut(env, key, { ...fresh, seen: nextSeen, bgTriggered: history, lastCheck: now });
  // If the seen-state didn't persist, the next minute would see the same
  // crossing as new and push it again -- skip this push rather than repeat it.
  if (!stored || appActive) return;

  let gone = false;
  for (const t of newTriggers) {
    const sym = (MARKET_CURRENCY[t.market] || MARKET_CURRENCY.US).sym;   // R / \u00a3 / A$ / \u20ac, not '$' for every non-SA market
    const status = await pushTo(env, rec.subscription, {
      title: `${t.ticker} ${t.direction} ${sym}${fmtPrice(t.targetPrice)}`,
      body: `Now at ${sym}${fmtPrice(t.triggerPrice)}${t.note ? ` — ${t.note}` : ''}`,
      tag: 'alert-' + t.id,
      data: { url: '/', ticker: t.ticker, market: t.market }
    }).catch(() => 0);
    if (status === 404 || status === 410) gone = true;
  }
  if (gone) await env.PB.delete(key); // subscription expired/unsubscribed at the push service
}

export default {
  async fetch(request, env) { return handleFetch(request, env); },
  async scheduled(event, env, ctx) { ctx.waitUntil(runChecks(env)); }
};

// Exported for unit tests (Cloudflare only invokes the default export).
export { evaluate, marketOpen, yahooSymbol, centDivisor, sanitizeAlerts, SESSIONS, edgeFetch, EDGE_HOSTS };
