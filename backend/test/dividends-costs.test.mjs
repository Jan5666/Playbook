// "Dividends and costs" on the Dashboard: PBCore.incomeSummary / costSummary, and the REAL sheets rendered in a vm.
//   node backend/test/dividends-costs.test.mjs
// Where the records come from: ee-statement.test.mjs, section J. Every name and amount here is invented.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import PBCore from '../../pb-core.js';
const { incomeSummary, costSummary } = PBCore;

let failures = 0;
const ok = (n, c, got) => { console.log(`${c ? '  ok  ' : ' FAIL '} ${n}${c ? '' : '  — got ' + JSON.stringify(got)}`); if (!c) failures++; };
const near = (a, b, e = 0.005) => typeof a === 'number' && Math.abs(a - b) < e;
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const rates = { USD: 1, ZAR: 20, GBP: 0.8 };

const div = (market, currency, ticker, date, amount, x = {}) => ({ id: market + ticker + date, kind: 'dividend', market, currency, ticker, name: ticker + ' Limited', date, amount, source: 'ee', ...x });
const LINES = [
  div('JSE', 'ZAR', 'ALM', '2025-03-01', 100, { tax: 20 }), div('JSE', 'ZAR', 'ALM', '2025-09-01', 50, { tax: 10 }),
  div('TFSA', 'ZAR', 'ALM', '2025-03-01', 30), div('US', 'USD', 'DLT', '2025-04-01', 2, { tax: 0.3 }),
  div('JSE', 'ZAR', 'EPS', '2025-05-01', 0, { shares: 2, worth: 300 }), div('JSE', 'ZAR', 'EPS', '2025-06-01', 0, { shares: 1 }),
  { kind: 'interest', market: 'TFSA', currency: 'ZAR', date: '2025-07-01', amount: 7 }, { kind: 'other', market: 'JSE', currency: 'ZAR', date: '2025-12-01', amount: 15 },
  { kind: 'cost', type: 'fx', market: 'US', currency: 'USD', date: '2025-04-02', amount: 0.5 }, { kind: 'cost', type: 'deposit', market: 'TFSA', currency: 'ZAR', date: '2025-01-02', amount: 20 }
];

console.log('Dividends');
{
  const s = incomeSummary(LINES, 'ZAR', rates);
  ok('cash, tax, and what came as shares add up to the total', near(s.cash, 220) && near(s.tax, 36) && near(s.shares, 300) && near(s.total, 484), s);
  ok('interest and rewards are apart from it', s.interest === 7 && s.other === 15);
  ok('shares with no known price are said, not guessed', s.unpriced === 1);
  ok('per market, in its own currency too, most first', s.byMarket.map(m => m.market).join() === 'JSE,US,TFSA' && near(s.byMarket[1].cash, 2) && near(s.byMarket[1].total, 34), s.byMarket);
  ok('per share, most first; one share in two accounts is one', s.byShare.map(x => x.ticker).join() === 'EPS,ALM,DLT' && near(s.byShare[1].total, 150) && s.byShare[1].markets.join() === 'JSE,TFSA' && s.byShare[1].payments === 3, s.byShare);
  ok('markets and shares both come to the total', near(s.byMarket.reduce((n, m) => n + m.total, 0), s.total) && near(s.byShare.reduce((n, x) => n + x.total, 0), s.total));
  ok('up to the last line there is', s.to === '2025-12-01');
  const usd = incomeSummary(LINES, 'USD', rates);
  ok('in dollars: the same, divided', near(usd.total, 484 / 20));
  ok('nothing imported: nothing', incomeSummary([], 'ZAR', rates).count === 0 && incomeSummary(undefined, 'ZAR', rates).total === 0);
}

console.log('Costs');
const TX = [
  { type: 'buy', market: 'JSE', ticker: 'ALM', shares: 10, price: 100, date: '2025-01-05', source: 'ee', costs: { broker: 2.5, tax: 2.5, vat: 0.4 } },
  { type: 'sell', market: 'US', ticker: 'DLT', shares: 1, price: 100, date: '2025-05-05', source: 'ee', costs: { broker: 0.25, levy: 0.1 } },
  { type: 'buy', market: 'JSE', ticker: 'EPS', shares: 1, price: 50, date: '2025-05-06' },   // typed in: its costs aren't known
  { type: 'buy', market: 'CRYPTO', ticker: 'BTC', currency: 'ZAR', shares: 0.001, price: 1000000, date: '2025-06-01', source: 'luno', notes: 'Luno - fee 0.00001 BTC (not in cost)' },
  { type: 'sell', market: 'CRYPTO', ticker: 'BTC', currency: 'ZAR', shares: 0.001, price: 1200000, date: '2025-06-05', source: 'luno', notes: 'Luno - fee 1.20 ZAR' },
  { type: 'fee', market: 'CRYPTO', ticker: 'BTC', currency: 'ZAR', shares: 0.000002, price: 0, date: '2025-06-04', source: 'luno', notes: 'Luno trading fee' }
];
{
  const c = costSummary(TX, LINES, 'ZAR', rates), m = k => c.byMarket.find(x => x.market === k), t = k => (c.byType.find(x => x.type === k) || {}).total;
  ok('a trade\'s costs, by kind', near(t('tax'), 2.5) && near(t('vat'), 0.4) && near(t('levy'), 2), c.byType);
  ok('a coin fee at the price of the trade, a rand fee as it is', near(m('CRYPTO').total, 10 + 1.2 + 2.4), m('CRYPTO'));
  ok('the costs of no trade are in as well', near(t('fx'), 10) && near(t('deposit'), 20));
  ok('per market, most first, and what share of the trading they were', c.byMarket[0].market === 'TFSA' && near(m('JSE').total, 5.4) && near(m('JSE').onTrades / m('JSE').traded * 100, 0.54) && near(m('US').own, 0.85) && near(m('US').traded, 100), c.byMarket);
  ok('a buy whose costs aren\'t known doesn\'t water that down', m('JSE').traded === 1000);
  ok('kinds and markets both come to the total', near(c.byType.reduce((n, x) => n + x.total, 0), c.total) && near(c.byMarket.reduce((n, x) => n + x.total, 0), c.total) && near(c.total, 5.4 + 7 + 13.6 + 30), c.total);
  ok('nothing known: nothing', costSummary([TX[2]], [], 'ZAR', rates).total === 0 && costSummary(undefined, undefined, 'ZAR', rates).byType.length === 0);
}

console.log('The sheets');
const views = read('pb-views.js'), app = read('app.js');
{
  const el = (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(Infinity).filter(k => k != null && k !== false) });
  const all = (n, out = []) => { if (n && typeof n === 'object') { out.push(n); (n.kids || []).forEach(k => all(k, out)); } return out; };
  const text = n => typeof n === 'object' && n ? n.kids.map(text).join('') : String(n);
  const src = views.slice(views.indexOf('const COST_LABELS = {'), views.indexOf('function DashboardView('));
  const draw = (hidden, name, props) => {
    const ctx = { React: { createElement: el, Fragment: 'F' }, useState: v => [v, () => {}], PBStore: { useSetting: () => hidden }, Sheet: 'Sheet',
      optText: (a, b) => el('span', { className: 'opt-text' }, a, b), linkRow: (label) => el('button', { className: 'opt-row' }, label),
      window: { PBApp: { fmtCcy: (n, c) => c + ' ' + n.toFixed(2), MARKET_LABELS: { JSE: 'SA', US: 'USA', TFSA: 'TFSA', CRYPTO: 'Crypto' } } } };
    vm.createContext(ctx);
    vm.runInContext(src + `\nglobalThis.out = ${name};`, ctx);
    return ctx.out(props);
  };
  const many = [...LINES, ...Array.from({ length: 12 }, (_, i) => div('JSE', 'ZAR', 'X' + i, '2025-02-01', i + 1))];
  const income = draw(false, 'IncomeSheet', { income: incomeSummary(many, 'ZAR', rates), displayCurrency: 'ZAR', onClose() {} }), i = text(income);
  ok('dividends: total, scrip, tax, markets, shares', /Paid in cash/.test(i) && /Dividend tax held back/.test(i) && /Paid in shares/.test(i) && /No price for 1 of them/.test(i) && /By market/.test(i) && /By share/.test(i) && /Interest on cash/.test(i), i);
  ok('ten shares first, the rest behind a tap', /Show all 15/.test(i) && !/X0 Limited/.test(i));
  const costs = draw(false, 'CostsSheet', { costs: costSummary(TX, LINES, 'ZAR', rates), displayCurrency: 'ZAR', fromReports: true, onClose() {} }), c = text(costs);
  ok('costs: every kind has a name, and every market is there', !/undefined|Other/.test(c) && /Currency exchange/.test(c) && /Instant deposit fees/.test(c) && /Crypto/.test(c) && /0\.54% of ZAR 1000\.00 traded/.test(c), c);
  ok('every kind the import makes has a name', ['broker', 'tax', 'levy', 'vat', 'fx', 'deposit', 'account'].every(k => new RegExp('\\b' + k + ': "').test(src)));
  const shown = n => { const blurred = new Set(all(n).filter(x => /hsum-blur-inline/.test(x.props.className || '')).flatMap(x => x.kids)); return all(n).flatMap(x => (x.kids || []).filter(k => typeof k === 'string' && /(ZAR|USD) \d/.test(k) && !blurred.has(k))); };
  ok('"Hide values" covers every amount', [['IncomeSheet', { income: incomeSummary(many, 'ZAR', rates) }], ['CostsSheet', { costs: costSummary(TX, LINES, 'ZAR', rates), fromReports: true }]].every(([n, p]) => shown(draw(true, n, { ...p, displayCurrency: 'ZAR' })).length === 0) && shown(income).length > 20);
}

console.log('Wiring');
{
  ok('the records are a stored list, so they are in every backup', /name: 'moneyLines',\s+key: 'pb\.moneyLines\.v1'/.test(app) && !/BACKUP_SKIP[\s\S]{0,900}pb\.moneyLines/.test(app));
  ok('the import saves them, and preview never shows the real ones', /setCollection\('moneyLines', plan\.moneyLines\)/.test(app) && /moneyLines: inPreview \? EMPTY_DEMO\.moneyLines : moneyLines/.test(app));
  ok('undoing shares that came instead of a dividend takes the dividend out too', /!tx\.price\) PBStore\.setCollection\('moneyLines'/.test(app));
  ok('they stay out of every return', !/moneyLines/.test(views.slice(views.indexOf('const overallReturn ='), views.indexOf('const overallReturn =') + 200)));
}
console.log(failures ? `\n${failures} FAILED` : '\nall dividend and cost checks passed');
process.exit(failures ? 1 : 0);
