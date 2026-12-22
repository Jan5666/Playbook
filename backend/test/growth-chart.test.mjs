// The Dashboard's growth chart: PBCore.growthSeries / growthWindow (the sums), the daily
// fetch in pb-data.js, and the real PortfolioLineChart rendered in a vm.
//   node backend/test/growth-chart.test.mjs
// Rules and reasons: docs/superpowers/specs/2026-12-22-growth-chart-design.md
process.env.TZ = 'Africa/Johannesburg';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import PBCore from '../../pb-core.js';
import PBData from '../../pb-data.js';

let failures = 0;
const ok = (n, c, got) => { console.log(`${c ? '  ok  ' : ' FAIL '} ${n}${c ? '' : '  — got ' + JSON.stringify(got)}`); if (!c) failures++; };
const near = (a, b, e = 0.01) => typeof a === 'number' && Math.abs(a - b) < e;
const bars = o => Object.keys(o).sort().map(day => ({ day, close: o[day] }));
const run = o => PBCore.growthSeries({ transactions: [], contributions: [], prices: {}, history: {}, fx: {}, displayCurrency: 'USD', rates: { USD: 1, ZAR: 18 }, today: '2026-10-14', ...o });
const by = (r, key = 'value') => Object.fromEntries(r.points.map(p => [p.date, Math.round(p[key] * 100) / 100]));
const pos = (ticker, market, shares, costBasis, purchaseDate, x) => ({ id: ticker, ticker, market, shares, costBasis, purchaseDate, ...x });
const tx = (type, ticker, market, shares, price, date, x) => ({ id: type + ticker + date, type, ticker, market, shares, price, date, ...x });
const flat = (days, p) => ({ bars: days.map(day => ({ day, close: p })), splits: [] });
const DAYS = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-12', '2026-10-13'];

console.log('A. Each day is worth what was held that day');
{
  // Two buys. The old chart put today's 10 shares on the first day already.
  const r = by(run({ positions: [pos('X', 'US', 10, 100, '2026-10-05')], history: { 'US:X': flat(DAYS, 100) }, prices: { 'US:X': { price: 110 } },
    transactions: [tx('buy', 'X', 'US', 4, 100, '2026-10-05'), tx('buy', 'X', 'US', 6, 100, '2026-10-08')] }));
  ok('A1 a top-up only counts from its own day', r['2026-10-05'] === 400 && r['2026-10-07'] === 400 && r['2026-10-08'] === 1000, r);
  ok('A2 the last point is today, at the live price', Object.keys(r).pop() === '2026-10-14' && r['2026-10-14'] === 1100, r);
}
{
  // 10 held, only a 5-share top-up logged: the other 5 date from the holding.
  const r = by(run({ positions: [pos('X', 'US', 10, 100, '2026-10-05')], history: { 'US:X': flat(DAYS, 100) }, prices: { 'US:X': { price: 100 } },
    transactions: [tx('buy', 'X', 'US', 5, 100, '2026-10-08')] }));
  ok('A3 shares with no logged buy count from the purchase date; the top-up stays put', r['2026-10-05'] === 500 && r['2026-10-08'] === 1000, r);
}
{
  const r = run({ positions: [pos('X', 'US', 10, 100, '2026-10-05')], history: { 'US:X': flat(DAYS, 100) }, prices: { 'US:X': { price: 100 } },
    transactions: [tx('buy', 'X', 'US', 10, 100, '2026-10-12')] });
  ok('A4 a purchase date corrected later moves the logged buy with it', by(r)['2026-10-05'] === 1000, by(r));
}
{
  // Bought on a Sunday: Friday's close, not nothing.
  const r = by(run({ positions: [pos('X', 'US', 10, 100, '2026-10-11')], history: { 'US:X': flat(DAYS, 100) }, prices: { 'US:X': { price: 100 } } }));
  ok('A5 a weekend purchase takes the close before it', r['2026-10-11'] === 1000, r);
}
{
  // Different holidays: the value carries, no dip.
  const r = by(run({ positions: [pos('X', 'US', 1, 1, '2026-10-05'), pos('Y', 'JSE', 1, 1, '2026-10-05')], displayCurrency: 'USD', rates: { USD: 1, ZAR: 10 },
    history: { 'US:X': flat(DAYS, 100), 'JSE:Y': flat(DAYS.filter(d => d !== '2026-10-08'), 500) }, prices: { 'US:X': { price: 100 }, 'JSE:Y': { price: 500 } } }));
  ok('A6 a market holiday carries the last close', Object.values(r).every(v => v === 150), r);
}

console.log('B. Splits');
{
  // Closes come in today's shares. 2 shares at 500 became 10 at 100.
  const h = { 'US:S': { ...flat(DAYS, 100), splits: [{ day: '2026-10-08', ratio: 5, status: 'reflected' }] } };
  const t = [tx('buy', 'S', 'US', 2, 500, '2026-10-05')];
  let r = by(run({ positions: [pos('S', 'US', 10, 100, '2026-10-05')], transactions: t, history: h, prices: { 'US:S': { price: 100 } } }));
  ok('B1 a trade before the split is counted in today\'s shares', Object.values(r).every(v => v === 1000), r);
  r = by(run({ positions: [pos('S', 'US', 10, 100, '2026-10-05')], transactions: [tx('buy', 'S', 'US', 10, 100, '2026-10-05')], history: h, prices: { 'US:S': { price: 100 } } }));
  ok('B2 a trade typed in after the split is left alone', Object.values(r).every(v => v === 1000), r);
}

console.log('C. Sales: the cash stays in, so the gap to deposits is Overall Return');
const sold = { positions: [pos('X', 'US', 10, 100, '2026-10-05')], history: { 'US:X': flat(DAYS, 100), 'US:T': flat(DAYS, 60) }, prices: { 'US:X': { price: 100 } },
  contributions: [{ id: 'c', amount: 1500, currency: 'USD', date: '2026-10-05' }],
  transactions: [tx('buy', 'X', 'US', 10, 100, '2026-10-05'), tx('buy', 'T', 'US', 10, 50, '2026-10-05'), tx('sell', 'T', 'US', 10, 70, '2026-10-08')] };
{
  const r = run(sold), v = by(r);
  ok('C1 sold shares are there until the sale', v['2026-10-07'] === 1600, v);
  ok('C2 and their cash after it (used to be a drop)', v['2026-10-08'] === 1700 && v['2026-10-14'] === 1700 && r.cash === 700, v);
  const w = PBCore.growthWindow(r.points, null);
  const card = 10 * 100 + PBCore.saleCashTotal(PBCore.saleCashPools(sold.transactions, sold.contributions, { USD: 1 }), 'USD', { USD: 1 }) - 1500;
  ok('C3 profit over everything = the Overall Return sum', near(w.profit, card) && near(w.pct, card / 1500 * 100), w);
}
{
  const c = [...sold.contributions, { id: 'w', amount: -700, currency: 'USD', date: '2026-10-12' }];
  const r = run({ ...sold, contributions: c });
  const v = by(r), d = by(r, 'contributed');
  ok('C4 withdrawing it lowers both lines and leaves the profit alone', v['2026-10-09'] === 1700 && v['2026-10-12'] === 1000 && d['2026-10-12'] === 800 && near(PBCore.growthWindow(r.points, null).profit, 200), [v, d]);
}
{
  const r = by(run({ ...sold, transactions: [sold.transactions[0], tx('sell', 'T', 'US', 10, 70, '2026-10-08', { costBasis: 50 })] }));
  ok('C5 sold, but its purchase was never logged: counted from the start, no jump', r['2026-10-05'] === 1600 && r['2026-10-08'] === 1700, r);
  const gone = by(run({ ...sold, transactions: [sold.transactions[0], tx('buy', 'Z', 'US', 10, 70, '2026-10-06')] }));
  ok('C6 a holding deleted without a sale is not drawn', gone['2026-10-07'] === 1000, gone);
}

console.log('D. Exchange rates and deposits');
{
  const fx = { ZAR: bars({ '2026-10-02': 20, '2026-10-08': 16 }) };
  const o = { positions: [pos('X', 'US', 10, 100, '2026-10-05')], history: { 'US:X': flat(DAYS, 100) }, prices: { 'US:X': { price: 100 } }, displayCurrency: 'ZAR',
    contributions: [{ id: 'c', amount: 20000, currency: 'ZAR', date: '2026-10-05', fxRateAtContrib: 20 }] };
  const r = by(run({ ...o, fx }));
  ok('D1 a past day uses that day\'s rate (was today\'s: 18000 throughout)', r['2026-10-05'] === 20000 && r['2026-10-08'] === 16000 && r['2026-10-14'] === 18000, r);
  ok('D2 no past rates: today\'s stands in', by(run(o))['2026-10-05'] === 18000);
}
{
  // Deposit locked at 18.5, rand now 17.5, shown in dollars.
  const r = run({ positions: [pos('X', 'US', 10, 90, '2026-10-05')], rates: { USD: 1, ZAR: 17.5 }, history: { 'US:X': flat(DAYS, 100) }, prices: { 'US:X': { price: 100 } },
    contributions: [{ id: 'c', amount: 18500, currency: 'ZAR', date: '2026-10-06', fxRateAtContrib: 18.5 }] });
  const d = by(r, 'contributed');
  ok('D3 deposits count at their locked rate on every day', d['2026-10-05'] === 0 && Object.keys(d).filter(k => k > '2026-10-05').every(k => d[k] === 1000), d);
}
{
  const r = run({ positions: [pos('X', 'US', 10, 95, '2026-10-05')], history: { 'US:X': flat(DAYS, 100) }, prices: { 'US:X': { price: 100 } },
    transactions: [tx('buy', 'X', 'US', 4, 80, '2026-10-05'), tx('buy', 'X', 'US', 6, 105, '2026-10-08')] });
  const d = by(r, 'contributed');
  ok('D4 no deposits logged: what was paid for the shares stands in (was a line at 0)', r.basis === 'cost' && d['2026-10-05'] === 320 && d['2026-10-14'] === 950, d);
}

console.log('E. No price history');
{
  const o = { positions: [pos('X', 'US', 10, 90, '2026-10-05'), pos('Y', 'US', 5, 100, null, { addedAt: '2026-10-10T09:00:00Z' })],
    history: { 'US:X': flat(DAYS, 100) }, prices: { 'US:X': { price: 100 }, 'US:Y': { price: 140 } } };
  const r = run(o), v = by(r);
  ok('E1 its first day keeps every other holding', v['2026-10-09'] === 1000 && v['2026-10-10'] === 1500, v);
  ok('E2 a straight line to the live price, not cost and then a jump', v['2026-10-12'] === 1600 && v['2026-10-14'] === 1700, v);
  ok('E3 and it is reported', r.missing.join() === 'US:Y', r.missing);
  ok('E4 bought today needs no history', run({ ...o, positions: [o.positions[0], pos('Y', 'US', 5, 100, '2026-10-14')] }).missing.length === 0);
}

console.log('F. Periods');
{
  ok('F1 month ends are clamped', PBCore.growthCutoff('1mo', '2026-03-31') === '2026-02-28' && PBCore.growthCutoff('1y', '2026-12-22') === '2025-12-22' && PBCore.growthCutoff('all', '2026-12-22') === null);
  const pts = [['2026-01-01', 100, 100], ['2026-02-01', 150, 100], ['2026-03-01', 260, 200], ['2026-04-01', 270, 200]].map(([date, value, contributed]) => ({ date, value, contributed }));
  const w = PBCore.growthWindow(pts, '2026-02-10');
  ok('F2 a period starts on its first day, at the value known then', w.points[0].date === '2026-02-10' && w.points[0].value === 150 && !w.whole, w.points[0]);
  ok('F3 profit leaves deposits out: +120 in value, 100 of it deposited', w.profit === 20 && near(w.pct, 8), w);
  ok('F4 a period older than the portfolio is the whole of it', PBCore.growthWindow(pts, '2020-01-01').whole && PBCore.growthWindow(pts, '2020-01-01').profit === 70);
  ok('F5 nothing held, nothing thrown', run({ positions: [] }).points.length === 0 && PBCore.growthWindow([], null).points.length === 0);
}

console.log('G. The fetch asks for daily prices');
{
  const urls = []; const real = globalThis.fetch;
  const t0 = Date.parse('2026-10-05T14:30:00Z') / 1000;
  globalThis.fetch = async u => { urls.push(decodeURIComponent(String(u))); const zar = /ZAR(%3D|=)X/.test(decodeURIComponent(String(u)));
    return new Response(JSON.stringify({ chart: { result: [{ meta: { currency: zar ? 'ZAR' : 'USD', symbol: 'X', exchangeTimezoneName: 'America/New_York' }, timestamp: [t0, t0 + 86400, t0 + 172800], indicators: { quote: [{ close: [18, 18.1, 18.2] }] } }], error: null } }), { status: 200 }); };
  const d = await PBData.fetchDailyCloses('AAPL', 'US', '2026-09-25');
  const z = await PBData.fetchDailyRates('ZAR', '2026-09-25');
  const wrong = await PBData.fetchDailyRates('EUR', '2026-09-25');
  globalThis.fetch = real;
  ok('G1 dated range, never range=max (Yahoo answers that with quarterly prices)', urls.length > 0 && urls.every(u => /period1=\d+/.test(u) && /interval=1d/.test(u) && !/range=max/.test(u)), urls);
  ok('G2 one close per day', d && d.bars.map(b => b.day).join() === '2026-10-05,2026-10-06,2026-10-07', d);
  ok('G3 exchange rates by day; another currency\'s chart is refused', z && z[0].close === 18 && wrong === null, [z, wrong]);
}

console.log('H. The real component');
const src = readFileSync(new URL('../../pb-views.js', import.meta.url), 'utf8');
const code = src.slice(src.indexOf('const CHART_MONTHS'), src.indexOf('// "This share split since you bought it"'))
  + '\n' + src.slice(src.indexOf('function calcNiceStep('), src.indexOf('function calcAxisMoney('));
function render({ range = '1y', feed, loading = false, hover = null, hidden = false, ...props }) {
  const preset = [range, feed || { history: {}, fx: {} }, loading, hover, 0]; let n = 0;
  const now = Date.parse('2026-10-14T10:00:00Z');
  class FDate extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }
  const ctx = { Date: FDate, React: { createElement: (t, p, ...k) => ({ t, p: p || {}, k }) },
    useState: () => [preset[n++], () => {}], useEffect: () => {}, useMemo: f => f(), useContainerWidth: () => [{ current: null }, 340],
    window: { PBApp: { fmtCcy: (v, c) => c + v.toFixed(2), fmtCcySigned: (v, c) => (v < 0 ? '\u2212' : '+') + c + Math.abs(v).toFixed(2) } },
    PBStore: { usePricesMap: () => props.prices, useSetting: () => hidden }, marketCurrency: PBCore.marketCurrency,
    PBCore: { ...PBCore, localDateKey: ms => PBCore.localDateKey(ms == null ? now : ms) }, PBData, CURRENCY_SYMBOLS: { USD: '$', ZAR: 'R' }, out: null };
  vm.createContext(ctx);
  vm.runInContext(code + ';out = PortfolioLineChart;', ctx);
  const tree = ctx.out({ transactions: [], contributions: [], displayCurrency: 'USD', fxRates: { rates: { USD: 1, ZAR: 18 } }, ...props });
  const nodes = [];
  const walk = x => { if (Array.isArray(x)) return x.forEach(walk); if (x && x.t) { nodes.push(x); walk(x.k); } };
  walk(tree);
  const text = x => Array.isArray(x) ? x.map(text).join('') : x == null || typeof x === 'boolean' ? '' : x.t ? text(x.k) : String(x);
  return { nodes, text: text(tree), cls: c => nodes.filter(x => String(x.p.className || '').split(' ').includes(c)), label: text };
}
const months = []; for (let d = Date.UTC(2025, 9, 1); d < Date.UTC(2026, 9, 14); d += 864e5) { const day = new Date(d).toISOString().slice(0, 10), w = new Date(d).getUTCDay(); if (w && w < 6) months.push({ day, close: 100 + months.length * 0.2 }); }
const book = { positions: [pos('X', 'US', 10, 100, '2025-10-01')], prices: { 'US:X': { price: 160 } }, contributions: [{ id: 'c', amount: 1000, currency: 'USD', date: '2025-10-01' }], feed: { history: { 'US:X': { bars: months, splits: [] } }, fx: {} } };
{
  const v = render({ ...book, range: 'all' });
  ok('H1 headline: profit and percent since the start', /\+USD600\.00\+60\.0%/.test(v.text) && /Since 1 Oct/.test(v.text), v.text);
  const axis = v.cls('growth-axis').map(x => v.label(x));
  ok('H2 dates and round amounts on the axes', axis.includes('2026') && axis.filter(t => /^\$/.test(t)).length >= 3 && axis.length === new Set(axis).size, axis);
  // Placed by date: two days a week apart sit seven times as far apart as neighbours.
  const xs = v.cls('growth-line')[0].p.d.slice(1).split('L').map(s => +s.split(',')[0]);
  const gaps = xs.slice(1).map((x, i) => x - xs[i]);
  ok('H3 weekends take up room on the time axis', near(Math.max(...gaps.slice(0, -1)) / Math.min(...gaps.slice(0, -1)), 3, 0.5), [Math.max(...gaps), Math.min(...gaps)]);
}
{
  const v = render({ ...book, range: '1mo', hover: 0 });
  ok('H4 touched: that day\'s date, value and deposits', /14 Sep .26 \u00b7 deposited USD1000\.00/.test(v.text) && !/\+USD/.test(v.text), v.text);
  ok('H5 far-off deposits do not flatten the line, and the legend says so', v.cls('growth-line-in').length === 0 && /below this view/.test(v.text), v.text);
}
{
  const v = render({ ...book, hidden: true });
  const open = v.nodes.filter(x => x.t !== 'svg' && x.k.some(k => typeof k === 'string' && /USD\d|\$\d/.test(k)) && !/val-blur/.test(x.p.className || ''));
  ok('H6 hidden values: every amount is blurred or dotted, the percent stays', open.length === 0 && /%/.test(v.text) && !/\d/.test((v.nodes.find(x => x.t === 'svg').p['aria-label'].split('today')[1] || '')), open);
}
{
  const v = render({ ...book, feed: { history: {}, fx: {} } });
  ok('H7 a failed history is named, with a way to try again', /No price history for X/.test(v.text) && v.cls('growth-retry').length === 1, v.text);
  const z = c => render({ ...book, displayCurrency: 'ZAR', feed: { ...book.feed, fx: c } }).text;
  ok('H7b so are missing exchange rates', /Past exchange rates didn't load/.test(z({})) && !/exchange rates/.test(z({ ZAR: bars({ '2025-09-20': 18 }) })));
  ok('H8 first load holds the skeleton', render({ ...book, feed: { history: {}, fx: {} }, loading: true }).cls('growth-skeleton').length === 1);
  ok('H9 bought today: says when the graph starts', /day after your first purchase/.test(render({ ...book, positions: [pos('X', 'US', 1, 1, '2026-10-14')], contributions: [] }).text));
}
ok('H10 a vertical drag on the graph still scrolls the page', /\.chart-line-svg \{[^}]*touch-action: pan-y/.test(readFileSync(new URL('../../styles.css', import.meta.url), 'utf8')));
ok('H12 history parsers reject non-positive closes', /!isFinite\(c\) \|\| c <= 0/.test(readFileSync(new URL('../../pb-data.js', import.meta.url), 'utf8')));
ok('H11 the Dashboard hands over the trades', /PortfolioLineChart, \{ positions, transactions,/.test(src));

if (failures) { console.log(`\n${failures} FAILED`); process.exit(1); }
console.log('\nALL PASSED');
