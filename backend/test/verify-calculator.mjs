// Real-browser verification of the Calculator tab. The node suite
// (backtest.test.mjs) pins the engine; this proves the TAB: search -> pick a
// share -> the real view renders the engine's numbers, the dividend modes and
// the tax field behave, the index comparison lands, calculations save to
// pb.backtests.v1 (and survive a reload), delete with a confirm, a tab switch
// keeps the work, a share with no history shows a retry instead of crashing,
// nothing overflows a phone-width viewport, and no number wears the wrong
// colour.
//
// Network is fully mocked. The calculator's history requests (period1 +
// events=div,split) are answered with the REAL fixtures in fixtures/backtest/
// (Naspers + Satrix 40, fetched 2026-12-18), so the figures on screen are
// checked against PBCore run on the very same bytes in this process.
// Run: node backend/test/verify-calculator.mjs
//   CHROME_PATH=/path/to/chrome   (defaults to Jan's Windows Chrome)
//   PB_REACT_DIR=/path/to/umd     serves React locally instead of the unpkg CDN,
//                                 for sandboxes with no route to unpkg.
import http from 'node:http';
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import PBCore from '../../pb-core.js';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..');
const SHOTS = join(ROOT, 'test-screenshots');
const PORT = 9937;
const DBG = 9247;
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const REACT_DIR = process.env.PB_REACT_DIR || '';
// Chrome refuses to start sandboxed as root (a Linux container); a desktop never is.
const NO_SANDBOX = typeof process.getuid === 'function' && process.getuid() === 0 ? ['--no-sandbox'] : [];

// ── Expected figures: the engine on the same fixture bytes the page gets ─────
const FIX = {
  'NPN.JO': 'backend/test/fixtures/backtest/NPN.JO-2023-2026-1d.json',
  'STX40.JO': 'backend/test/fixtures/backtest/STX40.JO-2023-2026-1d.json',
};
const load = sym => PBCore.parseBacktestChart(JSON.parse(readFileSync(join(ROOT, FIX[sym]), 'utf8')), 'JSE');
const npn = load('NPN.JO'), stx = load('STX40.JO');
const PLAN = { amount: 1000, startMonth: '2023-01', endMonth: '2023-12', buyDay: 1, divMode: 'reinvest', taxPct: 20, feePct: 0 };
const run = (s, p, o) => PBCore.simulateBacktest(s, p, Object.assign({ market: 'JSE' }, o || {}));
const exp = {};
exp.reinvest = run(npn, PLAN);
exp.scrip = run(npn, Object.assign({}, PLAN, { divMode: 'scrip' }));
exp.payout = run(npn, Object.assign({}, PLAN, { divMode: 'payout' }));
exp.bench = run(stx, PLAN, { onlyMonths: new Set(exp.reinvest.buyMonths), endDay: exp.reinvest.lastDay });
exp.amount500 = run(npn, Object.assign({}, PLAN, { amount: 500 }));
// The view's own money format: whole rand from R1,000 up.
const rand = n => { const d = Math.abs(n) >= 1000 || Math.round(n * 100) % 100 === 0 ? 0 : 2; return (n < 0 ? '\u2212' : '') + 'R' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };

const reactTags = REACT_DIR
  ? `<script src="/__react/react.production.min.js"></script>
<script src="/__react/react-dom.production.min.js"></script>`
  : `<script crossorigin src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
<script crossorigin src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>`;
const VERIFY_HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="stylesheet" href="/styles.css">
</head><body>
<div id="root"></div>
<script>
  window.__bt = [];
  const FIX = ${JSON.stringify(Object.fromEntries(Object.entries(FIX).map(([k, v]) => [k, '/' + v])))};
  const realFetch = window.fetch.bind(window);
  const envelope404 = () => new Response(JSON.stringify({ chart: { result: null, error: { code: 'Not Found', description: 'No data found, symbol may be delisted' } } }), { status: 404, headers: { 'content-type': 'application/json' } });
  function quoteJSON(sym) {
    return JSON.stringify({ chart: { result: [ { meta: {
      regularMarketPrice: 100, chartPreviousClose: 99, regularMarketPreviousClose: 99, previousClose: 99,
      currency: 'USD', regularMarketTime: Math.floor(Date.now()/1000), shortName: sym, marketState: 'REGULAR'
    } } ] } });
  }
  window.fetch = async (u, o) => {
    const s = String(u || '');
    if (!s.startsWith('http')) return realFetch(u, o);
    let inner = null;
    try { inner = new URL(s).searchParams.get('url'); } catch (e) {}
    if (inner && inner.includes('/v8/finance/chart/')) {
      let sym = '';
      try { sym = decodeURIComponent(inner.split('/chart/')[1].split('?')[0]); } catch (e) {}
      if (/[?&]period1=/.test(inner) && /events=div/.test(inner)) {
        window.__bt.push({ sym, url: inner });
        return FIX[sym] ? realFetch(FIX[sym]) : envelope404();
      }
      return new Response(quoteJSON(sym), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };
</script>
${reactTags}
<script src="/pb-core.js"></script>
<script src="/pb-data.js"></script>
<script src="/pb-store.js"></script>
<script src="/pb-content.js"></script>
<script src="/pb-import.js"></script>
<script src="/pb-views.js"></script>
<script src="/pb-modals.js"></script>
<script src="/data.js"></script>
<script src="/app.js"></script>
</body></html>`;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const NOSTORE = { 'cache-control': 'no-store, must-revalidate' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/' || p === '/__verify.html') { res.writeHead(200, Object.assign({ 'content-type': 'text/html' }, NOSTORE)); return res.end(VERIFY_HTML); }
  if (p === '/sw.js') { res.writeHead(404); return res.end('no sw'); }
  if (REACT_DIR && p.startsWith('/__react/')) {
    const rf = normalize(join(REACT_DIR, p.slice('/__react/'.length)));
    if (!existsSync(rf)) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'content-type': 'text/javascript' });
    return res.end(readFileSync(rf));
  }
  const f = normalize(join(ROOT, p));
  if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, Object.assign({ 'content-type': MIME[f.slice(f.lastIndexOf('.')).toLowerCase()] || 'application/octet-stream' }, NOSTORE));
  res.end(readFileSync(f));
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function cdp(ws, method, params = {}, id = Math.floor(Math.random() * 1e9)) {
  return new Promise((resolve, reject) => {
    const on = (ev) => { const m = JSON.parse(ev.data); if (m.id === id) { ws.removeEventListener('message', on); m.error ? reject(new Error(m.error.message)) : resolve(m.result); } };
    ws.addEventListener('message', on); ws.send(JSON.stringify({ id, method, params }));
  });
}
// Chrome destroys the about:blank context when the harness URL commits, and we
// attach in that window (see verify-refresh-behavior.mjs): retry that one error.
const TRANSIENT_CDP = /context was destroyed|Cannot find context|Execution context with given id not found|Inspected target navigated or closed/i;
async function evals(ws, expr, timeout = 20000) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await cdp(ws, 'Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true, timeout });
      if (r.exceptionDetails) throw new Error('page exception: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails));
      return r.result.value;
    } catch (e) {
      last = e;
      if (!TRANSIENT_CDP.test(String((e && e.message) || e))) throw e;
      await sleep(300 * (attempt + 1));
    }
  }
  throw last;
}
async function shot(ws, name) {
  const r = await cdp(ws, 'Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  writeFileSync(join(SHOTS, `calc-${name}.png`), Buffer.from(r.data, 'base64'));
  console.log(`  shot calc-${name}.png`);
}
// Page helpers, injected once per document.
const HELPERS = `
  window.__h = {
    wait: async (fn, ms) => { const dl = Date.now() + (ms || 8000); while (Date.now() < dl) { try { const v = fn(); if (v) return v; } catch (e) {} await new Promise(r => setTimeout(r, 60)); } return null; },
    txt: s => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; },
    setInput: (el, v) => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d.set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); },
    setSelect: (el, v) => { const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value'); d.set.call(el, String(v)); el.dispatchEvent(new Event('change', { bubbles: true })); },
    tab: name => { const b = [...document.querySelectorAll('.nav-btn')].find(x => x.textContent.trim() === name); if (b) b.click(); return !!b; },
    mode: label => { const b = [...document.querySelectorAll('.calc-modes .toggle-opt')].find(x => x.textContent.trim() === label); if (b) b.click(); return !!b; },
  };
  return true;`;
const isNegativeText = (t) => /[-\u2212]\s*[A-Z$]*\s*\d/.test(String(t || ''));

let chrome, userDir, pass = true;
const check = (label, ok, extra) => { console.log((ok ? '  PASS: ' : '  FAIL: ') + label + (extra != null ? '  -- ' + extra : '')); if (!ok) pass = false; };
try {
  if (!existsSync(SHOTS)) mkdirSync(SHOTS, { recursive: true });
  await new Promise(r => server.listen(PORT, r));
  userDir = mkdtempSync(join(tmpdir(), 'pb-calc-'));
  chrome = spawn(CHROME, ['--headless=new', ...NO_SANDBOX, '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-dev-shm-usage', '--window-size=390,1600', '--force-device-scale-factor=2',
    `--remote-debugging-port=${DBG}`, `--user-data-dir=${userDir}`, `http://localhost:${PORT}/__verify.html`], { stdio: 'ignore' });
  let target = null;
  for (let i = 0; i < 60 && !target; i++) { await sleep(200); try { const list = await (await fetch(`http://localhost:${DBG}/json`)).json(); target = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl); } catch {} }
  if (!target) throw new Error('devtools endpoint never came up');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  await cdp(ws, 'Runtime.enable'); await cdp(ws, 'Page.enable');
  await cdp(ws, 'Emulation.setDeviceMetricsOverride', { width: 375, height: 1600, deviceScaleFactor: 2, mobile: true });

  const boot = async () => {
    const mounted = await evals(ws, `const dl=Date.now()+15000; while(Date.now()<dl){ const r=document.querySelector('#root'); if(r&&r.children.length>0) return true; await new Promise(r=>setTimeout(r,100)); } return false;`);
    await evals(ws, `const dl=Date.now()+12000; while(Date.now()<dl){ if(!document.querySelector('.pb-loader')) return true; await new Promise(r=>setTimeout(r,150)); } return false;`);
    await evals(ws, HELPERS);
    return mounted;
  };
  check('app mounted', await boot());

  // ── 1. Open the tab, search, pick Naspers ──────────────────────────────────
  check('Calculator tab exists and opens', await evals(ws, `return __h.tab('Calculator');`));
  check('empty state: search box + intro, no results yet', await evals(ws, `
    await __h.wait(() => document.querySelector('.calc-search input'));
    return !!document.querySelector('.calc-search input') && !!document.querySelector('.calc-intro') && !document.querySelector('.calc-result');`));
  const picked = await evals(ws, `
    __h.setInput(document.querySelector('.calc-search input'), 'NPN');
    const row = await __h.wait(() => [...document.querySelectorAll('.calc-results .wl-result')].find(b => (b.querySelector('.wl-result-tkr') || {}).textContent === 'NPN'));
    if (!row) return 'no NPN result';
    row.click(); return 'ok';`);
  check('search finds NPN and picking it selects the share', picked === 'ok', picked);
  // Pin the plan to the fixture's span (the default follows the calendar).
  await evals(ws, `
    if (!await __h.wait(() => document.querySelectorAll('.calc-month select').length === 4)) return false;
    const s = document.querySelectorAll('.calc-month select');
    __h.setSelect(s[1], 2023); __h.setSelect(s[0], 1); __h.setSelect(s[3], 2023); __h.setSelect(s[2], 12);
    __h.setInput(document.querySelector('input[aria-label="Each month"]'), '1000');
    return true;`);
  const res1 = JSON.parse(await evals(ws, `
    await __h.wait(() => document.querySelector('.calc-hl-total'), 10000);
    await __h.wait(() => [...document.querySelectorAll('.calc-cmp-title')].some(e => /Satrix 40/.test(e.textContent)), 8000);
    return JSON.stringify({
      stock: __h.txt('.calc-stock-tkr'), total: __h.txt('.calc-hl-total'), put: __h.txt('.calc-hl-in'),
      tax: (document.querySelector('input[aria-label="Dividend tax"]') || {}).value,
      cmp: [...document.querySelectorAll('.calc-cmp-row')].map(r => r.textContent),
      bt: window.__bt.map(b => b.sym + ' ' + b.url),
      chart: !!document.querySelector('.calc-chart svg path.calc-line-value'),
      bench: !!document.querySelector('.calc-chart svg path.calc-line-bench'),
      splits: [...document.querySelectorAll('.calc-note')].map(n => n.textContent).filter(t => /split/.test(t)),
    });`));
  check('selected share is NPN on the JSE', /NPN/.test(res1.stock || '') && /JSE/.test(res1.stock || ''), res1.stock);
  check('dividend tax defaults to 20% for a JSE share', res1.tax === '20', res1.tax);
  check('put in = R12,000', res1.put === 'R12,000', res1.put);
  check('total = the engine on the same bytes (reinvest, 20% tax): ' + rand(exp.reinvest.total), res1.total === rand(exp.reinvest.total), res1.total);
  check('lump-sum row shows the engine\'s figure', res1.cmp.some(t => t.includes(rand(exp.reinvest.lumpSum.total))), res1.cmp.join(' | '));
  check('Satrix 40 same-plan row shows the engine\'s figure: ' + rand(exp.bench.total), res1.cmp.some(t => /Satrix 40/.test(t) && t.includes(rand(exp.bench.total))), res1.cmp.join(' | '));
  check('chart draws the value line and the index line', res1.chart && res1.bench);
  check('the 5-for-1 split inside the holding period is reported', res1.splits.some(t => /5-for-1 split on 1 Oct 2025/.test(t)), res1.splits.join(' | '));
  const urls = res1.bt;
  check('history requests: NPN and STX40, daily, with dividends + splits, no pre/post',
    urls.some(u => u.startsWith('NPN.JO ')) && urls.some(u => u.startsWith('STX40.JO '))
    && urls.every(u => /interval=1d/.test(u) && /events=div,split/.test(u) && !/includePrePost/.test(u)), urls.join('\n      '));
  await shot(ws, 'result');

  // ── 2. Dividend modes ─────────────────────────────────────────────────────
  const scrip = JSON.parse(await evals(ws, `
    __h.mode('Scrip');
    await new Promise(r => setTimeout(r, 250));
    const tax = document.querySelector('input[aria-label="Dividend tax"]');
    return JSON.stringify({ total: __h.txt('.calc-hl-total'), taxDisabled: !!(tax && tax.disabled), taxVal: tax && tax.value });`));
  check('scrip: total = engine scrip figure ' + rand(exp.scrip.total), scrip.total === rand(exp.scrip.total), scrip.total);
  check('scrip: the tax field is disabled and reads 0', scrip.taxDisabled && scrip.taxVal === '0');
  const payout = JSON.parse(await evals(ws, `
    __h.mode('Pay out');
    await new Promise(r => setTimeout(r, 250));
    return JSON.stringify({ total: __h.txt('.calc-hl-total'), labels: [...document.querySelectorAll('.calc-result .kv-label')].map(e => e.textContent) });`));
  check('payout: total = engine payout figure ' + rand(exp.payout.total), payout.total === rand(exp.payout.total), payout.total);
  check('payout: a "Cash from dividends" stat appears', payout.labels.includes('Cash from dividends'));
  await evals(ws, `__h.mode('Reinvest'); await new Promise(r => setTimeout(r, 200)); return true;`);

  // ── 3. Long-term check ─────────────────────────────────────────────────────
  const rec = JSON.parse(await evals(ws, `
    const card = document.querySelector('.calc-record');
    return JSON.stringify({
      has: !!card,
      head: card ? [...card.querySelectorAll('th')].map(t => t.textContent) : [],
      rows: card ? [...card.querySelectorAll('tbody tr')].map(r => r.textContent) : [],
      holds: card ? card.querySelectorAll('.calc-hold').length : 0,
      labels: card ? [...card.querySelectorAll('.kv-label')].map(e => e.textContent) : [],
    });`));
  check('long-term check card renders', rec.has);
  check('returns table compares with Satrix 40', rec.head.includes('Satrix 40'), rec.head.join(','));
  check('returns rows for 1 and 3 years (the fixture holds ~4 years)', rec.rows.length === 2 && /1 year/.test(rec.rows[0]) && /3 years/.test(rec.rows[1]), rec.rows.join(' | '));
  check('a 1-year hold consistency box renders', rec.holds >= 1);
  check('risk + dividend stats render', ['Worst fall', 'Volatility', 'Best / worst year', 'Dividend yield', 'Raised / cut'].every(l => rec.labels.includes(l)), rec.labels.join(','));

  // ── 4. Save, edit, save again, delete ──────────────────────────────────────
  const saved1 = JSON.parse(await evals(ws, `
    [...document.querySelectorAll('.calc-actions .btn')][0].click();
    await __h.wait(() => document.querySelectorAll('.calc-saved-row').length === 1);
    const ls = JSON.parse(localStorage.getItem('pb.backtests.v1') || '[]');
    return JSON.stringify({ rows: document.querySelectorAll('.calc-saved-row').length, ls, btn: __h.txt('.calc-actions .btn') });`));
  check('save adds one saved calculation', saved1.rows === 1);
  check('...stored in pb.backtests.v1 with the plan and a summary',
    saved1.ls.length === 1 && saved1.ls[0].ticker === 'NPN' && saved1.ls[0].market === 'JSE' && saved1.ls[0].plan.amount === 1000
    && saved1.ls[0].plan.startMonth === '2023-01' && Math.abs(saved1.ls[0].summary.total - exp.reinvest.total) < 0.01, JSON.stringify(saved1.ls[0]));
  check('the button confirms the save', /Saved/.test(saved1.btn || ''), saved1.btn);
  const saved2 = JSON.parse(await evals(ws, `
    __h.setInput(document.querySelector('input[aria-label="Each month"]'), '500');
    await new Promise(r => setTimeout(r, 300));
    const total = __h.txt('.calc-hl-total');
    [...document.querySelectorAll('.calc-actions .btn')][0].click();
    await __h.wait(() => document.querySelectorAll('.calc-saved-row').length === 2);
    return JSON.stringify({ total, rows: document.querySelectorAll('.calc-saved-row').length, ls: JSON.parse(localStorage.getItem('pb.backtests.v1') || '[]').length });`));
  check('changing the amount re-runs the plan (R500/month = ' + rand(exp.amount500.total) + ')', saved2.total === rand(exp.amount500.total), saved2.total);
  check('a different plan saves as a second calculation', saved2.rows === 2 && saved2.ls === 2);
  const saved3 = JSON.parse(await evals(ws, `
    [...document.querySelectorAll('.calc-actions .btn')][0].click();
    await new Promise(r => setTimeout(r, 300));
    return JSON.stringify({ rows: document.querySelectorAll('.calc-saved-row').length, btn: __h.txt('.calc-actions .btn') });`));
  check('saving the SAME plan again updates instead of duplicating', saved3.rows === 2 && /Updated|Saved/.test(saved3.btn || ''), JSON.stringify(saved3));
  const del = JSON.parse(await evals(ws, `
    const x = document.querySelectorAll('.calc-saved-row')[1].querySelector('.calc-saved-x');
    x.click();
    const confirm = await __h.wait(() => document.querySelector('.calc-saved-del'));
    const before = document.querySelectorAll('.calc-saved-row').length;
    if (confirm) confirm.click();
    await __h.wait(() => document.querySelectorAll('.calc-saved-row').length === 1);
    return JSON.stringify({ confirm: !!confirm, before, after: document.querySelectorAll('.calc-saved-row').length, ls: JSON.parse(localStorage.getItem('pb.backtests.v1') || '[]').length });`));
  check('delete asks to confirm first, then removes one', del.confirm && del.before === 2 && del.after === 1 && del.ls === 1, JSON.stringify(del));

  // ── 5. A tab switch keeps the work ─────────────────────────────────────────
  const kept = JSON.parse(await evals(ws, `
    const before = __h.txt('.calc-hl-total');
    __h.tab('Dashboard'); await new Promise(r => setTimeout(r, 400));
    const gone = !document.querySelector('.calc-view');
    __h.tab('Calculator');
    await __h.wait(() => document.querySelector('.calc-view'));
    const immediate = !!document.querySelector('.calc-hl-total') && !document.querySelector('.calc-loading');
    return JSON.stringify({ before, after: __h.txt('.calc-hl-total'), gone, immediate });`));
  check('leaving the tab unmounts it, coming back restores the result at once', kept.gone && kept.immediate && kept.before === kept.after, JSON.stringify(kept));

  // ── 6. Layout + colour contracts (375px) ───────────────────────────────────
  const layout = JSON.parse(await evals(ws, `
    const sw = document.documentElement.scrollWidth, vw = window.innerWidth;
    const out = [];
    const walk = document.createTreeWalker(document.querySelector('.calc-view'), NodeFilter.SHOW_ELEMENT);
    while (walk.nextNode()) {
      const el = walk.currentNode;
      if (el.children.length > 0) continue;
      const t = (el.textContent || '').trim();
      if (!/^[+\\u2212-]?\\s*(R|\\$)?\\s*[\\d.,]+\\s*%?$/.test(t)) continue;
      const m = /rgba?\\(([^)]+)\\)/.exec(getComputedStyle(el).color);
      const key = m ? m[1].split(',').slice(0, 3).map(x => Math.round(parseFloat(x))).join(',') : null;
      if (/^[-\\u2212]/.test(t) && key === '16,185,129') out.push(t + ' negative in emerald');
      if (/^\\+/.test(t) && key === '244,63,94') out.push(t + ' positive in rose');
    }
    return JSON.stringify({ sw, vw, bad: out });`));
  check('no horizontal overflow at 375px', layout.sw <= layout.vw, 'scrollWidth ' + layout.sw + ', viewport ' + layout.vw);
  check('no number wears the wrong colour', layout.bad.length === 0, layout.bad.join(' | '));
  await evals(ws, `document.querySelector('.calc-record').scrollIntoView(); return true;`);
  await shot(ws, 'record');

  // ── 7. Saved calculations survive a reload and load in one tap ─────────────
  await cdp(ws, 'Page.reload', { ignoreCache: true });
  await sleep(500);
  await boot();
  const reloaded = JSON.parse(await evals(ws, `
    __h.tab('Calculator');
    const row = await __h.wait(() => document.querySelector('.calc-saved-row .calc-saved-main'));
    if (!row) return JSON.stringify({ row: false });
    const plan = row.textContent;
    row.click();
    const total = await __h.wait(() => __h.txt('.calc-hl-total'), 10000);
    return JSON.stringify({ row: true, plan, total, active: !!document.querySelector('.calc-saved-row.active'), btn: __h.txt('.calc-actions .btn') });`));
  check('after a reload the saved calculation is listed', reloaded.row, reloaded.plan);
  // The survivor of the delete above is the R500/month plan (newest first).
  check('the saved row reads compactly: R500/mo for the whole of 2023', /R500\/mo \u00b7 2023/.test(reloaded.plan || ''), reloaded.plan);
  check('tapping it reloads the share and plan and recomputes (' + rand(exp.amount500.total) + ')', reloaded.total === rand(exp.amount500.total) && reloaded.active, JSON.stringify(reloaded));
  check('a loaded, unchanged calculation reads "Saved"', /^Saved$/.test(reloaded.btn || ''), reloaded.btn);
  await shot(ws, 'saved');

  // ── 8. A share with no history: a retry, not a crash ───────────────────────
  const nodata = JSON.parse(await evals(ws, `
    [...document.querySelectorAll('.calc-stock .btn')][0].click();
    const input = await __h.wait(() => document.querySelector('.calc-search input'));
    __h.setInput(input, 'MTN');
    const row = await __h.wait(() => [...document.querySelectorAll('.calc-results .wl-result')].find(b => (b.querySelector('.wl-result-tkr') || {}).textContent === 'MTN'));
    if (!row) return JSON.stringify({ row: false });
    row.click();
    const err = await __h.wait(() => document.querySelector('.calc-error'), 10000);
    return JSON.stringify({ row: true, err: err ? err.textContent : null, retry: !!(err && err.querySelector('button')), alive: !!document.querySelector('.nav') });`));
  check('a share Yahoo has no history for shows an error with "Try again"', nodata.row && /Couldn't load MTN/.test(nodata.err || '') && nodata.retry, nodata.err);
  check('...and the app is still alive', nodata.alive);

  // ── 9. A crash costs the tab, never the app ───────────────────────────────
  // Force the engine to throw mid-render: the ModalBoundary around the tab must
  // catch it, toast, clear the remembered draft, and let the tab come back fresh.
  const crash = JSON.parse(await evals(ws, `
    const real = PBCore.simulateBacktest;
    [...document.querySelectorAll('.calc-search .calc-cancel, .calc-stock .btn')].forEach(b => b.textContent === 'Cancel' && b.click());
    await new Promise(r => setTimeout(r, 200));
    const row = document.querySelector('.calc-saved-row .calc-saved-main');
    PBCore.simulateBacktest = () => { throw new Error('verify: forced engine failure'); };
    if (row) row.click();
    const gone = await __h.wait(() => !document.querySelector('.calc-view'), 5000);
    const toast = await __h.wait(() => [...document.querySelectorAll('body *')].find(e => e.children.length === 0 && /calculator hit a snag/i.test(e.textContent)), 5000);
    PBCore.simulateBacktest = real;
    const alive = !!document.querySelector('.nav') && !!document.querySelector('header');
    __h.tab('Dashboard'); await new Promise(r => setTimeout(r, 300));
    __h.tab('Calculator');
    const back = await __h.wait(() => document.querySelector('.calc-view'), 5000);
    return JSON.stringify({ row: !!row, gone: !!gone, toast: toast ? toast.textContent : null, alive, back: !!back,
      fresh: !!document.querySelector('.calc-search input') && !document.querySelector('.calc-result'),
      savedKept: document.querySelectorAll('.calc-saved-row').length });`));
  check('a render crash removes only the tab', crash.row && crash.gone && crash.alive, JSON.stringify(crash));
  check('...with a toast saying it was reset', /calculator hit a snag/i.test(crash.toast || ''), crash.toast);
  check('...and the tab comes back fresh, saved calculations intact', crash.back && crash.fresh && crash.savedKept === 1, JSON.stringify(crash));
} catch (e) {
  console.error('  ERROR:', e && e.stack || e);
  pass = false;
} finally {
  try { chrome && chrome.kill(); } catch {}
  server.close();
}
console.log(pass ? '\nALL PASSED' : '\nSOME CHECKS FAILED');
process.exit(pass ? 0 : 1);
