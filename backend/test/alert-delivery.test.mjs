// How a fired alert reaches the user (BUG_REPORT #5 and #6, 2026-12-22).
//   node backend/test/alert-delivery.test.mjs
//  A. app open: ALWAYS a toast; a system notification only with permission. The app
//     used to hand the message to the service worker and return, and without
//     permission the worker shows nothing, so an alert could fire in silence.
//  B. app closed (Worker cron + service worker): MACRO indicators are never looked
//     up on Yahoo. FNG there is a leveraged ETF at ~$3, so "Fear & Greed below 20"
//     fired while the index was at 59.
// Runs the REAL fireNotification (sliced from app.js), worker.js cron and sw.js.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import PBCore from '../../pb-core.js';
import worker from '../worker.js';

let failures = 0;
const ok = (n, c, got) => { console.log(`${c ? '  ok  ' : ' FAIL '} ${n}${c ? '' : '  — got ' + JSON.stringify(got)}`); if (!c) failures++; };
const root = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');

// ─── A. the app on screen ────────────────────────────────────────────────────
const app = root('app.js');
const start = app.indexOf('const fireNotification = useCallback('), end = app.indexOf('}, [toast]);', start) + 12;
ok('found fireNotification in app.js', start > 0 && end > start);
const trig = (o = {}) => ({ id: 'a1', ticker: 'AAPL', market: 'US', direction: 'above', targetPrice: 300, triggerPrice: 342, note: '', ...o });
async function fire(trigs, { permission, controller = true, hidden = false }) {
  const out = { toasts: [], sw: [], native: [] };
  const N = function (title) { out.native.push(title); }; N.permission = permission;
  const ctx = {
    useCallback: f => f, toast: m => out.toasts.push(m), PBCore, MARKET_CURRENCY: PBCore.MARKET_CURRENCY,
    indicatorFor: (m) => m === 'MACRO' ? { unit: 'score' } : null, fmtIndicator: (_i, v) => String(v),
    document: { visibilityState: hidden ? 'hidden' : 'visible' },
    navigator: { serviceWorker: { controller: controller ? { postMessage: m => out.sw.push(m) } : null, getRegistration: async () => null } },
  };
  if (permission !== undefined) ctx.Notification = N;
  vm.createContext(ctx);
  vm.runInContext(app.slice(start, end) + '\nglobalThis.__f = fireNotification;', ctx);
  await ctx.__f(trigs);
  return out;
}
let r = await fire([trig()], { permission: 'default' });
ok('A1 service worker active, no permission: toast shown (was silent)', r.toasts.length === 1 && /AAPL above \$300\.00: Now at \$342\.00/.test(r.toasts[0]), r);
ok('A1 ...and nothing sent to a worker that cannot show it', r.sw.length === 0 && r.native.length === 0, r);
r = await fire([trig()], { permission: 'denied' });
ok('A2 permission denied: toast shown', r.toasts.length === 1 && r.sw.length === 0, r);
r = await fire([trig()], { permission: 'granted' });
ok('A3 permission granted: toast AND notification', r.toasts.length === 1 && r.sw.length === 1 && r.sw[0].type === 'notify' && r.sw[0].tag === 'alert-a1', r);
r = await fire([trig()], { permission: 'granted', hidden: true });
ok('A4 app in the background: notification only', r.toasts.length === 0 && r.sw.length === 1, r);
r = await fire([trig()], { permission: 'granted', controller: false });
ok('A5 no service worker: native notification', r.toasts.length === 1 && r.native.length === 1, r);
r = await fire([trig()], { permission: undefined });
ok('A6 no Notification API at all (iPhone browser tab): toast', r.toasts.length === 1, r);
r = await fire([trig(), trig({ id: 'a2', ticker: 'NPN', market: 'JSE', targetPrice: 700, triggerPrice: 709 })], { permission: 'granted' });
ok('A7 two at once: one toast names both, two notifications', r.toasts.length === 1 && /^2 alerts hit: AAPL above \$300\.00, NPN above R700\.00$/.test(r.toasts[0]) && r.sw.length === 2, r);
ok('A8 the engine hands over the whole batch', /fireNotification\(newTriggers\);/.test(app));

{ // A toast that is in the page but behind a popup is still silent.
  const css = root('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const layers = [...css.matchAll(/([^{}]+)\{([^{}]*?z-index:\s*(\d+)[^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), z: +m[3] }));
  const toast = layers.find(l => l.sel === '.toast');
  const above = layers.filter(l => l.z >= (toast ? toast.z : 0) && l.sel !== '.toast' && l.sel !== '.pb-loader');
  ok('A9 the toast is above every sheet, popup and dropdown', !!toast && above.length === 0, above);
}
{ // The fade-out is a CSS animation on the element, so each message needs its own.
  const tp = app.slice(app.indexOf('function ToastProvider('), app.indexOf('const useToast ='));
  ok('A10 every toast is its own element (a reused one keeps the last fade-out)', /key: toast\.id/.test(tp) && /toast\.msg\)/.test(tp));
}

// ─── B. the app closed ───────────────────────────────────────────────────────
const macro = (ticker, target) => ({ id: ticker, ticker, market: 'MACRO', direction: 'below', targetPrice: target, active: true, note: '' });
const list = [macro('FNG', 20), macro('CPI', 99), { id: 'btc', ticker: 'BTC', market: 'CRYPTO', direction: 'above', targetPrice: 100, active: true, note: '' }];
const chart = JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: 3.06 * 100, currency: 'USD' } }] } });

let urls = [];
const rec = { subscription: { endpoint: 'https://push.example/x', keys: {} }, alerts: list, seen: {}, updatedAt: Date.now(), lastActiveAt: Date.now() };
const store = new Map([['client:d', JSON.stringify(rec)]]);
const env = { VAPID_PUBLIC: 'x', VAPID_PRIVATE: 'y', PB: {
  get: async k => JSON.parse(store.get(k) || 'null'), put: async (k, v) => { store.set(k, v); }, delete: async k => { store.delete(k); },
  list: async () => ({ keys: [{ name: 'client:d' }], list_complete: true }) } };
globalThis.fetch = async (u) => { urls.push(String(u)); return new Response(chart, { status: 200 }); };
const ps = []; await worker.scheduled({}, env, { waitUntil: p => ps.push(p) }); await Promise.all(ps);
const saved = JSON.parse(store.get('client:d'));
ok('B1 Worker looks up only the coin', urls.length === 1 && /BTC-USD/.test(urls[0]), urls);
ok('B2 Worker records no Fear & Greed trigger (was: fired at $3.06)', saved.bgTriggered.map(t => t.id).join() === 'btc' && !saved.seen.FNG, saved.bgTriggered);

urls = [];
const shown = []; let state = { alerts: list, seen: {} };
const swCtx = {
  PBCore, console, URL, AbortController, setTimeout, clearTimeout, importScripts() {}, caches: {},
  fetch: async u => { urls.push(decodeURIComponent(String(u))); return new Response(chart, { status: 200 }); },
  self: { addEventListener() {}, registration: { showNotification: async t => { shown.push(t); } }, location: { origin: 'https://x' } },
};
vm.createContext(swCtx);
vm.runInContext(root('sw.js') + '\nswIdbGet = async () => globalThis.__state; swIdbSet = async (_k, v) => { globalThis.__state = v; }; globalThis.__run = swRunAlertCheck;', Object.assign(swCtx, { __state: state }));
await swCtx.__run();
ok('B3 service worker looks up only the coin', urls.length === 1 && /BTC-USD/.test(urls[0]), urls);
ok('B4 service worker notifies for the coin alone', shown.length === 1 && /^BTC above/.test(shown[0]), shown);
ok('B5 the alerts themselves are untouched, so the open app still checks them', swCtx.__state.alerts.length === 3 && saved.alerts.length === 3);
ok('B6 the app says so on MACRO alerts', (root('pb-modals.js').match(/Checked only while the app is open/g) || []).length === 2);

console.log(failures ? `\n${failures} test(s) failed` : '\nAll alert-delivery tests passed');
process.exit(failures ? 1 : 0);
