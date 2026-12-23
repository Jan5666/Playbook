// The Heatmap tab in a real browser, on a phone-sized screen: one request for a whole index, the
// drawing itself, and the fingers: hold to read, tap or pinch to go into a sector, drag to scroll.
// Prices are a captured answer of TradingView's screener (fixtures/heatmap).
// Run: node backend/test/verify-heatmap.mjs
import http from 'node:http';
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..');
const SHOTS = join(ROOT, 'test-screenshots');
const PORT = 9933;
const DBG = 9243;
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const FIXTURE = JSON.parse(readFileSync(join(here, 'fixtures/heatmap/tradingview-2026-12-23.json'), 'utf8')).dow;
const holding = (id, ticker, shares) => ({ id, ticker, market: 'US', name: ticker, shares, costBasis: 100, costBasisCurrency: 'USD' });
const SEED = {
  'pb.heatmap.exchange.v1': 'dow',
  'pb.positions.v2': [holding('p1', 'AAPL', 10), holding('p2', 'JPM', 5)],
};

const seedJson = JSON.stringify(SEED).replace(/</g, '\\u003c');
const VERIFY_HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="stylesheet" href="/styles.css">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
</head><body>
<div id="root"></div>
<script>
  try { const s = ${seedJson}; for (const k in s) localStorage.setItem(k, JSON.stringify(s[k])); } catch(e){}
  const realFetch = window.fetch;
  window.__asked = []; window.__dead = /dead/.test(location.search);
  window.fetch = (u, o) => {
    const s = String(u || '');
    if (!s.startsWith('http')) return realFetch(u, o);
    window.__asked.push(s);
    if (window.__dead || !s.includes('scanner.tradingview.com')) return Promise.reject(new Error('offline-verify'));
    const whole = String(o.body).includes('symbolset');
    return Promise.resolve(new Response(JSON.stringify({ data: whole ? ${JSON.stringify(FIXTURE.data)} : [${JSON.stringify(FIXTURE.index)}] })));
  };
</script>
<script crossorigin src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
<script crossorigin src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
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
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/' || p === '/__verify.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(VERIFY_HTML); }
  if (p === '/sw.js') { res.writeHead(404); return res.end('no sw'); }
  const f = normalize(join(ROOT, p));
  if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': MIME[f.slice(f.lastIndexOf('.')).toLowerCase()] || 'application/octet-stream' });
  res.end(readFileSync(f));
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function cdp(ws, method, params = {}, id = Math.floor(Math.random() * 1e9)) {
  return new Promise((resolve, reject) => {
    const on = (ev) => { const m = JSON.parse(ev.data); if (m.id === id) { ws.removeEventListener('message', on); m.error ? reject(new Error(m.error.message)) : resolve(m.result); } };
    ws.addEventListener('message', on); ws.send(JSON.stringify({ id, method, params }));
  });
}
// Transient CDP failures, NOT page failures. Chrome creates an execution context
// for the initial about:blank and destroys it when the harness URL commits, so an
// evaluate issued in that window dies with "Execution context was destroyed"
// before the page has done anything wrong. We attach as soon as /json lists the
// target -- which is exactly that window -- so the race is structural, not
// unlucky: on a slow or loaded machine it reproduces every run. This retry is the
// one verify-refresh-behavior.mjs (the mount gate) has always had; GAPS.md #12(b)
// is propagating it to the harnesses that were left flaky without it.
//
// Only the transient CDP error is retried, NEVER a page exception: that is a real
// failure, and re-running an expression with side effects would be wrong. Retrying
// the transient case is safe because a destroyed context ran nothing.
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
const PROBE = `
  const $ = s => document.querySelector(s), wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (f, ms = 9000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = f(); if (v) return v; await wait(60); } return null; };
  const crumbs = () => $('.heat-crumbs') ? [...document.querySelectorAll('.heat-crumb')].map(e => e.textContent).join(' > ') : '';
`;
let chrome, userDir, failures = 0;
const ok = (name, cond, got) => { console.log(`${cond ? '  ok  ' : ' FAIL '} ${name}${cond || got === undefined ? '' : ' \u2014 ' + JSON.stringify(got)}`); if (!cond) failures++; };
try {
  await new Promise(r => server.listen(PORT, r));
  userDir = mkdtempSync(join(tmpdir(), 'pb-heat-'));
  chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-dev-shm-usage', '--window-size=402,812',
    `--remote-debugging-port=${DBG}`, `--user-data-dir=${userDir}`, `http://localhost:${PORT}/__verify.html`], { stdio: 'ignore' });
  let target = null;
  for (let i = 0; i < 60 && !target; i++) { await sleep(200); try { const list = await (await fetch(`http://localhost:${DBG}/json`)).json(); target = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl); } catch {} }
  if (!target) throw new Error('devtools endpoint never came up');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  await cdp(ws, 'Runtime.enable'); await cdp(ws, 'Page.enable');
  const screen = width => cdp(ws, 'Emulation.setDeviceMetricsOverride', { width, height: 812, deviceScaleFactor: 1, mobile: true });
  await screen(402);
  await cdp(ws, 'Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const page = expr => evals(ws, PROBE + expr);
  const touch = (type, ...pts) => cdp(ws, 'Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const open = () => page(`await until(() => { const b = $('[data-tab="heatmap"]'); if (b) b.click(); return $('.heat-canvas'); }, 15000);
    await until(() => !$('.pb-loader') && !$('#pb-splash'));                  // it lies over the whole page, touches included
    return await until(() => $('.heat-breadth')) ? true : false;`);

  // ── What is drawn ──
  ok('the tab opens with a map on it', await open());
  await sleep(500);
  const asked = await page('return window.__asked.filter(u => /tradingview/.test(u)).length;');
  ok('a whole index and the indexes\u2019 own moves: two requests', asked === 2, asked);
  const drawn = await page(`const c = $('.heat-canvas'), g = c.getContext('2d'), seen = { red: 0, green: 0 };
    const px = g.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < px.length; i += 4 * 97) { if (px[i] > px[i + 1] + 25) seen.red++; else if (px[i + 1] > px[i] + 25) seen.green++; }
    return { ...seen, all: Math.ceil(px.length / 4 / 97) };`);
  ok('nearly all of it is red and green tiles', drawn.red > 50 && drawn.green > 50 && (drawn.red + drawn.green) / drawn.all > 0.7, drawn);
  const text = await page(`return { status: $('.heat-status').textContent, breadth: $('.heat-breadth').textContent, chip: $('.heat-chip.active').textContent, periods: document.querySelectorAll('.heat-period').length, sectors: document.querySelectorAll('.heat-card .heat-line').length };`);
  ok('it says which day the prices are from', /^At close, Tue 22 Dec$/.test(text.status), text.status);
  ok('the index\u2019s own move is on its button', /Dow Jones 30\s*\u22120\.04%/.test(text.chip), text.chip);
  ok('seven periods, the sectors in a list, and how many are up and down', text.periods === 7 && text.sectors >= 7 && /\d+ up\d+ down/.test(text.breadth.replace(/ (?=\d)/g, '')), text);

  // ── Fingers ──
  const box = await page(`const r = $('.heat-map').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };`);
  const at = (x, y) => [box.x + x, box.y + y];
  await touch('touchStart', at(60, 80)); await sleep(260);
  const name1 = await page(`return $('.heat-read-name') && $('.heat-read-name').textContent;`);
  await touch('touchMove', at(box.w - 60, 200)); await sleep(80);
  const name2 = await page(`return $('.heat-read-name') && $('.heat-read-name').textContent;`);
  ok('hold: the readout names what is under the finger, and follows it', name1 && name2 && name1 !== name2, [name1, name2]);
  await touch('touchEnd'); await sleep(80);
  ok('it stays once the finger is off, as a button', await page(`return $('.heat-read').tagName;`) === 'BUTTON');
  await touch('touchStart', at(60, 250)); await touch('touchEnd'); await sleep(150);
  ok('a tap anywhere else puts it away and opens nothing', await page(`return !$('.heat-read') && !$('.modal') && !crumbs();`));
  await touch('touchStart', at(40, 9)); await touch('touchEnd'); await sleep(700);
  const inside = await page(`return { path: crumbs(), list: $('.heat-card:last-of-type h3').textContent };`);
  ok('a tap on a heading goes into that sector, and lists its companies', /^Dow Jones 30 > \S/.test(inside.path) && inside.list === 'Companies', inside);
  await page(`$('.heat-back').click();`); await sleep(600);
  ok('and back', await page(`return !crumbs() && !!$('.heat-chips');`));
  const pinch = async (from, to) => { const y = 80, mid = box.w / 4; await touch('touchStart', at(mid - from, y), at(mid + from, y)); for (let i = 1; i <= 4; i++) await touch('touchMove', at(mid - from - (to - from) * i / 4, y), at(mid + from + (to - from) * i / 4, y)); await touch('touchEnd'); await sleep(500); return page('return crumbs();'); };
  ok('a small pinch springs back', await pinch(30, 34) === '');
  ok('spreading two fingers goes in', /^Dow Jones 30 > \S/.test(await pinch(20, 60)));
  ok('closing them comes out again', await pinch(60, 20) === '');
  await touch('touchStart', at(100, 300)); for (const y of [290, 250, 180, 100]) await touch('touchMove', at(101, y)); await touch('touchEnd'); await sleep(500);
  const moved = await page('const y = window.scrollY; window.scrollTo(0, 0); return { y, read: !!$(".heat-read") };');
  ok('a finger going up scrolls the page and reads nothing off', moved.y > 60 && !moved.read, moved);

  // ── The rest of the tab ──
  await page(`document.querySelectorAll('.heat-period')[6].click();`); await sleep(500);
  ok('a year has its own scale', /40%/.test(await page(`return $('.heat-scale').textContent;`)));
  await page(`$('[aria-label="Fill the screen"]').click();`); await sleep(300);
  ok('full screen: the map takes what is left of it', await page(`const m = $('.heatmap-fs .heat-map').getBoundingClientRect(); return m.height > 560 && m.bottom <= innerHeight;`));
  await page(`$('.heat-fs-top [aria-label="Close"]').click();`); await sleep(200);
  await page(`[...document.querySelectorAll('.heat-top .seg-opt')][1].click();`);
  const mine = await page(`await until(() => /2 holdings|AAPL/.test($('.heat').textContent)); return { periods: [...document.querySelectorAll('.heat-period span')].map(e => e.textContent).join(), about: $('.heat-about').textContent };`);
  ok('my own holdings, with what they made since bought', /Total$/.test(mine.periods) && /more you own/.test(mine.about), mine);
  for (const width of [320, 375, 430]) { await screen(width); await sleep(250); const w = await page('return document.documentElement.scrollWidth;'); ok(`nothing sticks out at ${width}px`, w <= width, w); }
  await screen(402);

  // ── Nothing answers ──
  await page('localStorage.clear(); setTimeout(() => { location.href = "/__verify.html?dead"; }, 0);'); await sleep(900);
  ok('no connection: the map is still there, and says so', await page(`await until(() => { const b = $('[data-tab="heatmap"]'); if (b && !$('.heat-canvas')) b.click(); return $('.heat-failed'); }, 20000); return !!$('.heat-failed') && /Try again/.test($('.heat-failed').textContent) && !!$('.heat-canvas');`));
  await page(`window.__dead = false; $('.heat-failed button').click();`);
  ok('and "Try again" fills it in', await page(`return !!(await until(() => $('.heat-breadth') && !$('.heat-failed')));`));
  ws.close();
  console.log(`\n${failures === 0 ? 'ALL PASSED' : failures + ' FAILED'}`);
} catch (e) {
  console.error('ERROR', e); failures++;
} finally {
  try { chrome && chrome.kill(); } catch {}
  try { server.close(); } catch {}
  process.exit(failures === 0 ? 0 : 1);
}
