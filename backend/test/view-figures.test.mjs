// Two figures the views got wrong with correct data underneath, rendered from the
// REAL components in a vm (node suites never load view code otherwise):
//  - the 1D chart's High / Low included yesterday's close: Naspers read High
//    R712.94 on a day whose high was R710.14
//  - a mistyped cost for an old sale could never be corrected
//   node backend/test/view-figures.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import PBCore from '../../pb-core.js';
let fails = 0;
const ok = (n, c, got) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  got ' + JSON.stringify(got))); };
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const fn = (src, name) => { const a = src.indexOf('\nfunction ' + name + '('); const b = src.slice(a + 1).search(/\n}\r?\n/); return src.slice(a, a + 1 + b + 3); };
const el = (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(Infinity).filter(k => k != null && k !== false) });
const text = n => typeof n === 'object' ? n.kids.map(text).join(' ') : String(n);
const all = (n, test, out = []) => { if (typeof n === 'object') { if (test(n)) out.push(n); n.kids.forEach(k => all(k, test, out)); } return out; };

// State is kept by call order, so a component can be clicked and rendered again.
function mount(src, name, extra) {
  let slots = [], i = 0;
  const useState = init => { const k = i++; if (!(k in slots)) slots[k] = init; return [slots[k], v => { slots[k] = typeof v === 'function' ? v(slots[k]) : v; }]; };
  const ctx = { React: { createElement: el, Fragment: 'Fragment' }, console, PBCore, useState, useEffect: () => {}, useRef: v => ({ current: v }), useMemo: f => f(), ...PBCore, ...extra };
  vm.createContext(ctx);
  vm.runInContext(fn(src, name) + '\nglobalThis.__C = ' + name + ';', ctx);
  return props => { i = 0; return ctx.__C(props); };
}

// ── 1D High / Low ──
const modals = read('pb-modals.js');
const plotKit = new Function(modals.slice(modals.indexOf('const CHART_BOX'), modals.indexOf('// The line and what is behind it.')) + ';return { CHART_BOX, priceChartPlot };')();
let touch = null;                       // what the chart does with fingers; it is 300 px wide here
const chart = mount(modals, 'PriceChart', { ...plotKit, PriceLines: 'PriceLines', useRef: () => ({ current: { getBoundingClientRect: () => ({ left: 0, width: 300 }) } }), fmtUnitPrice: v => 'R' + v.toFixed(2), CURRENCY_SYMBOLS: { ZAR: 'R' }, CHART_RANGES: [{ key: '1d', label: '1D' }, { key: '1mo', label: '1M' }],
  window: { PBViews: { useGraphTouch: (ref, ready, on) => { touch = on; } }, PBApp: { fmt: v => v.toFixed(2), fmtNum: v => v.toFixed(2), fmtCcy: v => 'R' + v.toFixed(2), fmtIndicator: (c, v) => String(v), Icon: 'Icon' } } });
const stats = (prices, prevClose, range = '1d') => {
  const points = prices.map((p, k) => ({ t: Date.UTC(2026, 11, 22, 8, k * 5), p, session: 'regular' }));
  const tree = chart({ history: { data: { points } }, range, currency: 'ZAR', quote: { price: prices.at(-1), prevClose }, onRangeChange() {} });
  const t = text(all(tree, n => n.props.className === 'chart-range-stats')[0]).replace(/,/g, '');
  const num = l => Number(t.split(l)[1].match(/[\d.]+/)[0]);
  return { prev: t.includes('Prev close') ? num('Prev close') : null, high: num('High'), low: num('Low') };
};
const s = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), got);
s('a day spent below yesterday: High is today\'s high', stats([707.55, 710.14, 697.44, 707.1], 712.94), { prev: 712.94, high: 710.14, low: 697.44 });
s('a day spent above yesterday: Low is today\'s low', stats([37.65, 38.08, 37.63, 38.02], 37.23), { prev: 37.23, high: 38.08, low: 37.63 });
s('other ranges have no previous close', stats([10, 30, 20], 5, '1mo'), { prev: null, high: 30, low: 10 });

// ── Fingers on the stock card's chart ──
{
  const day = k => Date.UTC(2026, 10, 2 + k, 12);
  const show = (prices, range = '1mo') => { const p = { history: { data: { points: prices.map((p, k) => ({ t: day(k), p })) } }, range, currency: 'USD', onRangeChange() {} };
    return () => { const t = chart(p); return { t, dots: all(t, n => n.type === 'circle').map(n => [parseFloat(n.props.cx) * 3, n.props.cy]), tip: all(t, n => /chart-tooltip( |$)/.test(n.props.className || ''))[0],
      plot: all(t, n => n.type === 'PriceLines')[0].props.plot }; }; };
  let draw = show([100, 110, 120, 110, 100]);          // a price every 74 px
  draw(); touch.hold([100]); let v = draw();
  ok('between two prices the dot is on the line, under the finger', v.dots.length === 1 && Math.abs(v.dots[0][0] - 100) < 0.01 && Math.abs(v.dots[0][1] - (6 + 168 * (1 - (99 / 74.5 + 0) / 2))) < 0.6, v.dots);
  ok('the figures are of the nearest price', /\$110\.00/.test(text(v.tip)) && /\+10\.00%/.test(text(v.tip)), text(v.tip));
  const steps = []; let was = null;
  for (let x = 20; x < 280; x += 4) { touch.hold([x]); const at = draw().dots[0][0]; if (was != null) steps.push(at - was); was = at; }
  ok('it slides with the finger instead of jumping from price to price', steps.every(d => Math.abs(d - 4) < 0.01), steps);
  touch.hold([-40]); const l = draw(); touch.hold([400]); const r = draw();
  ok('past either end it stays on the line', l.dots[0][0] === 1 && Math.abs(r.dots[0][0] - 299) < 0.01, [l.dots, r.dots]);
  touch.hold([225, 75]); v = draw();
  ok('two fingers, either way round: the move between them', v.dots.length === 2 && v.dots[0][0] < v.dots[1][0] && /\+0\.00%/.test(text(v.tip)), [v.dots, text(v.tip)]);
  touch.hold([2, 150]); ok('and the figures are of real prices', /\+20\.00%/.test(text(draw().tip)), text(draw().tip));
  touch.hold([150, 151]); v = draw(); ok('both on one price: that price', v.dots.length === 1 && /\$120\.00/.test(text(v.tip)), text(v.tip));
  touch.drop('pair'); v = draw(); ok('lifted: gone', !v.dots.length && !v.tip);
  // A line that runs along the middle.
  draw = show([200, 151, 149, 152, 148, 151, 149, 152, 148, 151, 100]); draw(); touch.drop();
  const ends = []; for (let x = 45; x < 260; x += 5) { touch.hold([x]); ends.push(draw().tip.props.style.top); }
  ok('the readout does not flip up and down along the middle', new Set(ends).size === 1, ends);
  touch.hold([2]); const high = draw().tip.props.style; touch.hold([298]); const lowEnd = draw().tip.props.style;
  ok('but never covers the dot', high.bottom === 0 && lowEnd.top === 0, [high, lowEnd]); touch.drop();
  ok('one touch for both graphs, taken by the box and not by the drawing in it', /useGraphTouch\(plotRef, ready,/.test(modals) && /PBViews\.useGraphTouch = useGraphTouch/.test(read('pb-views.js')) && !/addEventListener\('touch/.test(fn(modals, 'PriceChart'))
    && /\.chart-wrap \{[^}]*touch-action: pan-y/.test(read('styles.css')) && /\.chart-svg \{[^}]*pointer-events: none/.test(read('styles.css')) && /\.chart-marks, \.growth-marks \{[^}]*pointer-events: none/.test(read('styles.css')));
  ok('a phone never blurs the whole screen behind a sheet (41 frames a second instead of 60)', !/\.modal-backdrop \{[^}]*backdrop-filter/.test(read('styles.css').replace(/@media \(min-width: 640px\) \{ \.modal-backdrop[^\n]*/, '')));
  ok('the line is drawn once, not for every move', /const PriceLines = React\.memo\(/.test(modals) && /const plot = useMemo\(\(\) => ready \? priceChartPlot/.test(modals));
}

// ── Correcting the cost of a sale ──
const calls = [];
const optText = (label, help) => ['opt', label, help];
const views = read('pb-views.js'), PBApp = { Icon: 'Icon', fmtCcy: v => '$' + v, fmtCcySigned: v => '+$' + v, MARKET_LABELS: { US: 'USA', JSE: 'SA', FRA: 'EUR', PAR: 'EUR', CRYPTO: 'Crypto' } };
const listFilter = new Function('window', 'React', views.slice(views.indexOf('const LIST_KINDS'), views.indexOf('// A profit or loss, with its')) + ';return listFilter;')({ PBApp }, { createElement: el });
const sheet = mount(views, 'SalesSheet', { listFilter, convertCcy: (v, from, to) => from === to ? v : v / 18, marketCurrency: m => m === 'JSE' ? 'ZAR' : 'USD', Sheet: 'Sheet', linkRow: (label, help, value, onClick) => el('button', { onClick }, label), optText, AmountHint: 'AmountHint', PBStore: { useSetting: () => false }, CURRENCY_SYMBOLS: { USD: '$' },
  window: { PBApp } });
const sale = o => ({ tx: { id: 't1', ticker: 'NVDA', market: 'US', shares: 5, price: 150, date: '2026-05-05' }, ccy: 'USD', cost: null, profit: null, ...o });
const props = x => ({ sales: [x], buys: [], cash: 750, profit: x.profit || 0, unknown: x.cost == null ? 1 : 0, displayCurrency: 'USD', onSetSaleCost: (...a) => calls.push(a), onUndo: t => undone.push(t.id) });
const undone = [];
const input = t => all(t, n => n.type === 'input')[0], button = (t, label) => all(t, n => n.type === 'button' && text(n) === label)[0];
let t = sheet(props(sale()));
ok('unknown cost: asked for, and no made-up +$0 profit', !!input(t) && !button(t, 'Change cost') && !text(t).includes('+$0'), text(t));
input(t).props.onChange({ target: { value: '10' } });
button(sheet(props(sale())), 'Save').props.onClick();
const typo = props(sale({ cost: 10, profit: 700 }));
t = sheet(typo);
ok('saved: the box closes and Change appears', !input(t) && !!button(t, 'Change cost'));
button(t, 'Change cost').props.onClick();
t = sheet(typo);
button(t, 'Undo sale').props.onClick();
ok('every sale can be undone from here', undone.join() === 't1', undone);
ok('Change opens the box with the saved cost', input(t) && Number(input(t).props.value) === 10, input(t) && input(t).props);
input(t).props.onChange({ target: { value: '100' } });
button(sheet(typo), 'Save').props.onClick();
ok('both costs reached the store', JSON.stringify(calls) === '[["t1",10],["t1",100]]', calls);

// ── Finding the crypto in it ──
{
  const x = (id, market, ticker, more) => ({ tx: { id, ticker, market, shares: 2, price: 100, date: '2026-05-0' + id }, ccy: market === 'JSE' ? 'ZAR' : 'USD', cost: 60, profit: 80, ...more });
  const b = (id, market, ticker, source) => ({ answered: true, cash: 1, tx: { id, ticker, market, shares: 1, price: 5, date: '2026-06-01', fromSales: 0, ...(source ? { source } : {}) } });
  const book = { sales: [x('1', 'JSE', 'NPN'), x('2', 'CRYPTO', 'BTC'), x('3', 'CRYPTO', 'ETH', { cost: null, profit: null })], buys: [b('4', 'JSE', 'SBK', 'ee'), b('5', 'CRYPTO', 'XRP')], cash: 750, profit: 90, unknown: 1, displayCurrency: 'USD', rates: {} };
  const fresh = () => mount(views, 'SalesSheet', { ...{ listFilter, convertCcy: (v, from, to) => from === to ? v : v / 18, marketCurrency: m => m === 'JSE' ? 'ZAR' : 'USD', Sheet: 'Sheet', linkRow: (label, help, value, onClick) => el('button', { onClick }, label), optText, AmountHint: 'AmountHint', PBStore: { useSetting: () => false }, CURRENCY_SYMBOLS: { USD: '$', ZAR: 'R' } }, window: { PBApp } });
  let open = fresh(), t = open(book);
  const chips = t => all(t, n => n.type === 'button' && /tx-filter-btn/.test(n.props.className)).map(text);
  ok('sales can be filtered by the markets that are in them', chips(t).join() === 'All,SA,Crypto', chips(t));
  ok('a buy the report answers for is not asked about, and it says why', !text(t).includes('SBK') && text(t).includes('XRP') && /reports answer it/.test(text(t)), text(t));
  ok('nothing left to answer: what was sold comes first; an open question comes before it', text(t).indexOf('Sales  ') < text(t).indexOf('Buys after a sale') && text(t).indexOf('NPN') < text(t).indexOf('XRP')
    && (q => q.indexOf('XRP') < q.indexOf('NPN'))(text(fresh()({ ...book, buys: [{ ...book.buys[1], answered: false }] }))), text(t));
  const ask = fresh(); ask({ ...book, buys: [{ ...book.buys[1], answered: false }] });
  ok('the last answer does not swap the two parts under your finger', (q => q.indexOf('XRP') < q.indexOf('NPN'))(text(ask(book))));
  button(t, 'Crypto').props.onClick();
  t = open(book);
  ok('Crypto shows only coins, with what they sold for and made', !text(t).includes('NPN') && ['BTC', 'ETH', 'XRP'].every(c => text(t).includes(c)) && text(t).includes('$400') && text(t).includes('+$80') && !text(t).includes('$750'), text(t));
  button(t, 'SA').props.onClick();
  t = open(book);
  ok('another currency is converted, and an empty part leaves no heading', text(t).includes('NPN') && !text(t).includes('Buys after a sale') && text(t).includes('$' + 200 / 18), text(t));
  t = open({ ...book, sales: book.sales.slice(1), buys: [] });
  ok('the last one of a market gone: back to all, and no filter with one market left', text(t).includes('BTC') && chips(t).length === 0, text(t));
  const two = listFilter(['FRA', 'PAR', 'ee', 'other'], 'all', () => {})[1].kids.map(text);
  ok('markets that share a name are told apart', two.join() === 'All,FRA,PAR,Easy Equities,Other', two);
}

// ── Logging a withdrawal ──
{
  const saved = [];
  const form = mount(modals, 'ContributionModal', { useSwipeDownToClose() {}, amountHint: () => null, CURRENCY_SYMBOLS: { USD: '$', ZAR: 'R' }, window: { PBApp: { Icon: 'Icon', useBodyScrollLock() {} } } });
  const props = { startAs: 'withdraw', startMarket: 'CRYPTO', startCurrency: 'ZAR', cashHint: (n, ccy) => el('hint', null, ccy + ' ' + n), onSave: (...a) => saved.push(a), onClose() {} };
  let t = form(props);
  const pick = t => all(t, n => n.type === 'select').map(n => n.props.value).join();
  ok('opened for a withdrawal of crypto money, in the currency on screen', text(t).includes('Log withdrawal') && pick(t) === 'CRYPTO,ZAR', pick(t));
  all(t, n => n.type === 'input')[0].props.onChange({ target: { value: '5000' } });
  t = form(props);
  ok('it is held against the cash from sales as you type', text(t).includes('ZAR 5000'), text(t));
  button(t, 'Add withdrawal').props.onClick();
  ok('saved as money out, marked as crypto', saved[0][0] === -5000 && saved[0][1] === 'ZAR' && saved[0][5] === 'CRYPTO', saved);
  const plain = mount(modals, 'ContributionModal', { useSwipeDownToClose() {}, amountHint: () => null, CURRENCY_SYMBOLS: { USD: '$' }, window: { PBApp: { Icon: 'Icon', useBodyScrollLock() {} } } });
  t = plain({ onSave() {}, onClose() {} });
  ok('without any of that it is still the deposit form in dollars', text(t).includes('Log deposit') && pick(t) === ',USD', pick(t));
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
