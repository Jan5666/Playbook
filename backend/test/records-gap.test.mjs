// Do the deposits and sales on record explain the shares? (PBCore.recordGap,
// tfsaContributions, and growthSeries' sharesOnly.) An unanswered buy after a sale and a
// deposit nobody logged both used to print as profit, sometimes more than the whole portfolio.
// Run: node backend/test/records-gap.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const PBCore = createRequire(import.meta.url)('../../pb-core.js');
let fails = 0;
const ok = (name, cond, detail) => { if (cond) console.log('  ok  ' + name); else { fails++; console.log('  FAIL ' + name, detail === undefined ? '' : JSON.stringify(detail)); } };
const near = (a, b, e = 0.01) => Math.abs(a - b) < e;
const rates = { USD: 1, ZAR: 18, GBP: 0.8 };
let n = 0;
const tx = (type, ticker, market, shares, price, date, x) => ({ id: 't' + (++n), type, ticker, market, shares, price, date, createdAt: date + 'T10:00:00Z', ...x });
const pos = (ticker, market, shares, costBasis, x) => ({ id: market + ticker, ticker, market, shares, costBasis, purchaseDate: '2026-01-05', ...x });
const dep = (amount, date, currency = 'ZAR', x) => ({ id: 'c' + (++n), amount, currency, date, fxRateAtContrib: null, ...x });
const td = (amount, date, x) => ({ id: 'd' + (++n), amount, date, source: 'manual', ...x });
const gap = o => PBCore.recordGap({ positions: [], transactions: [], contributions: [], rates, displayCurrency: 'ZAR', ...o });

console.log('A. The gap');
{
  const buy = tx('buy', 'A', 'JSE', 100, 100, '2026-01-05');
  const base = { positions: [pos('A', 'JSE', 100, 100)], transactions: [buy], contributions: [dep(10000, '2026-01-01')] };
  ok('A1 a deposit that paid for the shares: no gap', gap(base).gap === 0 && gap(base).level === 'ok', gap(base));
  ok('A2 a deposit not spent yet is no gap either', gap({ ...base, contributions: [dep(50000, '2026-01-01')] }).gap === 0);
  const some = gap({ ...base, contributions: [dep(4000, '2026-01-01')] });
  ok('A3 R6,000 never logged: the gap is R6,000 of deposits', near(some.gap, 6000) && near(some.deposits, 6000) && some.level === 'bad' && some.open === 0, some);
  ok('A4 a little missing is a note, not a refusal', gap({ ...base, contributions: [dep(9500, '2026-01-01')] }).level === 'note' && gap({ ...base, contributions: [dep(9900, '2026-01-01')] }).level === 'ok');
  ok('A5 without exchange rates it does not judge', PBCore.recordGap({ ...base, rates: null, displayCurrency: 'ZAR' }) === null);
}
{
  // R10,000 sold and rebought five times at no gain. It used to read as +R50,000.
  const t = [], contributions = [dep(10000, '2026-01-01')];
  for (let i = 1; i <= 6; i++) {
    t.push(tx('buy', 'X' + i, 'JSE', 100, 100, `2026-0${i}-05`));
    if (i < 6) t.push(tx('sell', 'X' + i, 'JSE', 100, 100, `2026-0${i}-20`, { costBasis: 100 }));
  }
  const o = { positions: [pos('X6', 'JSE', 100, 100)], transactions: t, contributions }, g = gap(o);
  ok('A6 unanswered buys after sales: all of it is them, no deposit is missing', near(g.gap, 50000) && near(g.deposits, 0) && g.open === 5 && g.level === 'bad', g);
  const rest = t.filter(x => x.type === 'sell' || x === t[0]);
  const done = gap({ ...o, transactions: [...rest, ...PBCore.tagBuys(t.filter(x => !rest.includes(x)), rest, contributions, rates, () => true)] });
  ok('A7 answered: the gap is gone', done.gap === 0 && done.open === 0 && done.level === 'ok', done);
  const both = gap({ ...o, contributions: [dep(1000, '2026-01-01')] });
  ok('A8 both at once are told apart', near(both.gap, 59000) && near(both.deposits, 9000), both);
}
{
  const s = { transactions: [tx('buy', 'S', 'JSE', 10, 100, '2026-01-05'), tx('sell', 'S', 'JSE', 10, 300, '2026-02-05', { costBasis: 100 })], contributions: [dep(1000, '2026-01-01')] };
  ok('A9 a real profit on a sale is not a gap', gap(s).gap === 0 && gap(s).level === 'ok', gap(s));
  const u = { transactions: [tx('sell', 'S', 'JSE', 10, 300, '2026-02-05')], contributions: [dep(1000, '2026-01-01')] };
  ok('A10 a sale of unknown cost is given the benefit of the doubt', gap(u).gap === 0, gap(u));
}
{
  // The rand went from 14 to 18: the shares cost R1,400 then and R1,800 at today's rate.
  const fx = { positions: [pos('U', 'US', 1, 100, { fxRateAtCost: 1 })], contributions: [dep(1400, '2024-01-01', 'ZAR', { fxRateAtContrib: 14 })] };
  ok('A11 a move in the exchange rate is not missing money', near(gap(fx).gap, 0), gap(fx));
  const j = { positions: [pos('J', 'JSE', 14, 100, { fxRateAtCost: 14 })], contributions: [dep(100, '2024-01-01', 'USD', { fxRateAtContrib: 1 })] };
  ok('A12 nor for rand shares bought with dollars', near(gap(j).gap, 0), gap(j));
}
{
  // Any book whose deposits and sale money really paid for its buys has no gap.
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  let worst = 0, missed = 0, runs = 0;
  for (let k = 0; k < 2000; k++) {
    let cash = 0, positions = [], txs = [], contributions = [], short = 0;
    for (let i = 0; i < 14; i++) {
      const date = `2026-${String(1 + (i >> 1)).padStart(2, '0')}-${i % 2 ? 20 : 10}`, held = positions.filter(p => p.shares > 0);
      if (held.length && rnd() < 0.4) {
        const p = held[Math.floor(rnd() * held.length)], q = rnd() < 0.5 ? p.shares : Math.ceil(p.shares / 2), price = 20 + Math.floor(rnd() * 200);
        const after = PBCore.applySale(positions, p.ticker, 'JSE', q, rates);
        txs.push(tx('sell', p.ticker, 'JSE', q, price, date, { costBasis: p.costBasis, ...PBCore.soldRecord(positions, after, p.ticker, 'JSE', rates) }));
        positions = after; cash += q * price;
      } else {
        const ticker = 'ABCD'[Math.floor(rnd() * 4)], q = 1 + Math.floor(rnd() * 50), price = 20 + Math.floor(rnd() * 200), cost = q * price;
        const own = Math.min(cash, cost);
        const [b] = PBCore.tagBuys([tx('buy', ticker, 'JSE', q, price, date)], txs, contributions, rates, () => own > 0);
        cash -= own; txs.push(b);
        if (cost - own > 0.005) { if (rnd() < 0.85) contributions.push(dep(cost - own, date)); else short += cost - own; }
        const ex = positions.find(p => p.ticker === ticker);
        positions = ex ? positions.map(p => p === ex ? { ...p, ...PBCore.mergeTopUp(p, q, price, 'ZAR', null, rates) } : p) : [...positions, pos(ticker, 'JSE', q, price)];
      }
    }
    if (!positions.length) continue;
    const g = gap({ positions, transactions: txs, contributions }), e = Math.abs(g.gap - short);
    runs++; if (e > worst) worst = e; if (e > 0.05) missed++;
  }
  ok(`A13 ${runs} random books: the gap is exactly what was left unlogged`, runs > 1500 && missed === 0, { worst, missed });
}

console.log('B. TFSA deposits');
{
  const r = PBCore.tfsaContributions([td(5000, '2026-03-01'), td(3000, '2026-04-01')], [], []);
  ok('B1 the log counts as deposits, in rand', r.total === 8000 && r.twice === 0 && r.entries.every(e => e.currency === 'ZAR' && e.tfsa), r);
  const both = PBCore.tfsaContributions([td(5000, '2026-03-01'), td(3000, '2026-04-01')], [dep(5000, '2026-03-02'), dep(3000, '2026-06-01')], []);
  ok('B2 also logged as a normal deposit within three days: counted once', both.total === 3000 && both.twice === 5000, both);
  const twins = PBCore.tfsaContributions([td(1000, '2026-03-01'), td(1000, '2026-03-01')], [dep(1000, '2026-03-01')], []);
  ok('B3 one normal deposit covers one TFSA deposit, not two', twins.total === 1000 && twins.twice === 1000, twins);
  ok('B4 dollars, or a withdrawal, of the same number do not match', PBCore.tfsaContributions([td(1000, '2026-03-01')], [dep(1000, '2026-03-01', 'USD'), dep(-1000, '2026-03-01')], []).total === 1000);
}
{
  // Bought STXWDM with R1,000 from selling STX40, before the app asked: logged in full.
  const auto = td(1500, '2026-05-01', { source: 'purchase', ticker: 'STXWDM' });
  const buy = x => [tx('buy', 'STXWDM', 'TFSA', 15, 100, '2026-05-01', x)];
  ok('B5 a TFSA buy paid from a sale put in only the rest', near(PBCore.tfsaContributions([auto], [], buy({ fromSales: 1000 })).total, 500));
  ok('B6 one logged for the rest already is left alone', near(PBCore.tfsaContributions([{ ...auto, amount: 500 }], [], buy({ fromSales: 1000 })).total, 500));
  ok('B7 as is one with no answer, or whose buy is gone', PBCore.tfsaContributions([auto], [], buy()).total === 1500 && PBCore.tfsaContributions([auto], [], []).total === 1500);
}
{
  const t = PBCore.tfsaContributions([td(9500, '2024-03-01')], [], []);
  const o = { positions: [pos('STX40', 'TFSA', 100, 95, { fxRateAtCost: 15 })], contributions: t.entries };
  ok('B8 TFSA shares are explained by TFSA deposits, whatever the dollar did', near(gap(o).gap, 0) && near(gap({ ...o, contributions: [] }).gap, 9500), gap(o));
}

console.log('C. The graph without the deposits');
{
  const DAYS = []; for (let d = Date.UTC(2026, 0, 5); d <= Date.UTC(2026, 1, 27); d += 864e5) DAYS.push(new Date(d).toISOString().slice(0, 10));
  const flat = v => ({ bars: DAYS.map(day => ({ day, close: v })), splits: [] });
  const o = { positions: [pos('B', 'JSE', 20, 100, { purchaseDate: '2026-01-20' })], contributions: [dep(100, '2026-01-01')], displayCurrency: 'ZAR', rates, fx: {}, today: '2026-02-27',
    transactions: [tx('buy', 'A', 'JSE', 10, 100, '2026-01-05', { price: 100 }), tx('sell', 'A', 'JSE', 10, 150, '2026-01-15', { costBasis: 100 }), tx('buy', 'B', 'JSE', 20, 100, '2026-01-20')],
    prices: { 'JSE:B': { price: 110 } }, history: { 'JSE:A': flat(120), 'JSE:B': flat(105) } };
  const wrong = PBCore.growthWindow(PBCore.growthSeries(o).points);
  const s = PBCore.growthSeries({ ...o, sharesOnly: true }), end = s.points[s.points.length - 1], w = PBCore.growthWindow(s.points, null, null, s.basis);
  ok('C1 the line ends at the value of the shares, without the sale cash', s.basis === 'cost' && end.value === 2200 && s.cash === 0, end);
  ok('C2 its profit is realised + unrealised: 500 + 200 (with those records it was +3,600)', near(w.profit, 700) && near(wrong.profit, 3600), [w.profit, wrong.profit]);
  ok('C3 the percentage is of the most money that was in shares at once', near(w.pct, 700 / 1500 * 100), w.pct);
  const part = PBCore.growthWindow(s.points, '2026-01-10', null, s.basis);
  ok('C4 over a period: the change in value less the money that went in', near(part.profit, 2200 - 1200 - 500) && near(part.pct, 500 / (1200 + 500) * 100), part);
  const whole = PBCore.growthSeries({ ...o, contributions: [dep(1500, '2026-01-01')] });
  ok('C5 left as it was when the deposits are used', whole.basis === 'deposits' && whole.points[whole.points.length - 1].value === 3700);
}

console.log('D. On screen');
{
  const views = readFileSync(new URL('../../pb-views.js', import.meta.url), 'latin1'), app = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');
  ok('D1 the Dashboard gets the TFSA log', /dashboard: React\.createElement\(DashboardView, \{[^}]*tfsaDeposits: tfsaDeposits/.test(app));
  ok('D2 card, tracker and graph all go by the same verdict', /broken \? React\.createElement\("button", \{ className: "summary-check"/.test(views) && /broken \? React\.createElement\("div", \{ className: "records-gap"/.test(views) && /sharesOnly: broken/.test(views));
  const w = {}; vm.runInNewContext(readFileSync(new URL('../../demo-data.js', import.meta.url), 'utf8'), { window: w });
  const d = w.PB_DEMO, t = PBCore.tfsaContributions(d.tfsaDeposits, d.contributions, d.transactions);
  const g = PBCore.recordGap({ ...d, contributions: [...d.contributions, ...t.entries], rates: { USD: 1, ZAR: 18, GBP: 0.78 }, displayCurrency: 'USD' });
  ok('D3 the demo portfolio adds up', g.level === 'ok', g);
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
