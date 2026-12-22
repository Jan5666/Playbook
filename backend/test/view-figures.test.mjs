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
const chart = mount(modals, 'PriceChart', { fmtUnitPrice: v => 'R' + v.toFixed(2), CURRENCY_SYMBOLS: { ZAR: 'R' }, CHART_RANGES: [{ key: '1d', label: '1D' }, { key: '1mo', label: '1M' }],
  window: { PBApp: { fmt: v => v.toFixed(2), fmtNum: v => v.toFixed(2), fmtCcy: v => 'R' + v.toFixed(2), fmtIndicator: (c, v) => String(v), Icon: 'Icon' } } });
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

// ── Correcting the cost of a sale ──
const calls = [];
const optText = (label, help) => ['opt', label, help];
const sheet = mount(read('pb-views.js'), 'SalesSheet', { Sheet: 'Sheet', optText, AmountHint: 'AmountHint', PBStore: { useSetting: () => false }, CURRENCY_SYMBOLS: { USD: '$' },
  window: { PBApp: { Icon: 'Icon', fmtCcy: v => '$' + v, fmtCcySigned: v => '+$' + v } } });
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
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
