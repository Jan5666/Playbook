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

console.log('E. Records no report has');
{
  // A report's trades add up. Around them: old shares sold under codes no report has, and a coin.
  const ee = (type, ticker, shares, price, date, x) => tx(type, ticker, 'JSE', shares, price, date, { source: 'ee', ref: 'R' + n, ...(type === 'buy' ? { fromSales: 0 } : { costBasis: 100 }), ...x });
  const report = { positions: [pos('A', 'JSE', 80, 100)], moneyLines: [], tfsaDeposits: [],
    transactions: [ee('buy', 'A', 100, 100, '2026-01-05'), ee('sell', 'A', 20, 150, '2026-09-01'), ee('buy', 'B', 30, 100, '2026-09-02', { fromSales: 3000 }), ee('sell', 'B', 30, 110, '2026-12-01')],
    contributions: [dep(10000, '2026-01-04', 'ZAR', { source: 'ee', account: 'ZAR' })] };
  const btc = tx('buy', 'BTC', 'CRYPTO', 0.01, 500000, '2026-05-04', { currency: 'ZAR' }), coin = pos('BTC', 'CRYPTO', 0.01, 500000, { costCurrency: 'ZAR', purchaseDate: '2026-05-04' });
  const old = [tx('sell', 'OLD', 'JSE', 700, 100, '2026-05-28'), tx('buy', 'GONE', 'JSE', 100, 100, '2026-03-01'), tx('sell', 'GONE', 'JSE', 100, 130, '2026-05-28', { costBasis: 100 })];
  const book = { ...report, positions: [...report.positions, coin], transactions: [...report.transactions, ...old, btc] };
  const ctx = { rates, displayCurrency: 'ZAR', today: '2026-12-22' }, look = (c, b = book) => PBCore.reviewRecords(b, c, ctx);
  const r = look({});
  ok('E1 the reports are checked on their own and add up', near(r.reports.gap, 0) && r.reports.level === 'ok', r.reports);
  ok('E2 the days they cover come from their trades', JSON.stringify(PBCore.reportSpans(book.transactions, [])) === '{"JSE":{"from":"2026-01-05","to":"2026-12-01"}}');
  ok('E3 what no report has is named, sold or not; a coin is no stray', r.strays.map(x => x.key).sort().join() === 'JSE:GONE,JSE:OLD' && r.rows.length === 3, r.rows.map(x => x.key));
  ok('E4 an old sale with no buy on record needs money behind it: 70,000 + 10,000 + the coin', near(r.missing.total, 85000), r.missing);
  ok('E5 ...which recordGap alone gives the benefit of the doubt', r.gap.gap < 20000, r.gap);
  const done = look({ drop: ['JSE:OLD', 'JSE:GONE'], fund: true });
  ok('E6 taken out: the reports and the coin stay, and a deposit is logged for the coin', done.book.transactions.length === 5 && done.book.positions.length === 2 && done.missing.total === 0 && near(done.gap.gap, 0)
    && JSON.stringify(done.book.contributions.filter(c => c.buyKey).map(c => [c.amount, c.currency, c.date, c.buyId, c.fxRateAtContrib])) === JSON.stringify([[5000, 'ZAR', '2026-05-04', btc.id, null]]), done.book.contributions);
  const cash = b => PBCore.saleCashTotal(PBCore.saleCashPools(b.transactions, b.contributions, rates), 'ZAR', rates);
  ok('E7 the sale cash that was made up is gone', near(cash(book), 86300) && near(cash(done.book), 3300), [cash(book), cash(done.book)]);
  ok('E8 doing it again changes nothing', JSON.stringify(look({ fund: true }, done.book).book) === JSON.stringify(done.book));
  const kept = look({ fund: true });
  // Overall Return = value + sale cash - deposits. On the reports: 2,300 made on the two sales. On GONE: 3,000. On OLD: nothing.
  const profit = b => 80 * 100 + 5000 + cash(b) - b.contributions.reduce((s, c) => s + c.amount, 0);
  ok('E9 kept instead: every buy gets its deposit, and no profit is claimed on what has no buy', kept.missing.total === 0 && near(profit(kept.book), 1300 + 3000) && near(profit(done.book), 1300), [profit(kept.book), profit(done.book)]);
  ok('E10 a deposit logged for something else pays for it first', near(look({}, { ...book, contributions: [...book.contributions, dep(20000, '2026-01-01')] }).missing.total, 65000));
  ok('E11 a buy paid from its own sales needs no deposit', look({}, { ...report, transactions: [...report.transactions, tx('buy', 'BTC', 'CRYPTO', 0.01, 500000, '2026-01-06', { currency: 'ZAR' }), tx('sell', 'BTC', 'CRYPTO', 0.01, 600000, '2026-02-06', { currency: 'ZAR', costBasis: 500000 }),
    tx('buy', 'ETH', 'CRYPTO', 0.1, 60000, '2026-03-01', { currency: 'ZAR', fromSales: 6000 })], positions: [...report.positions, pos('ETH', 'CRYPTO', 0.1, 60000, { costCurrency: 'ZAR' })] }).missing.total === 5000);
  const twin = look({}, { ...report, transactions: [...report.transactions, tx('buy', 'AX', 'TFSA', 100, 100.2, '2026-01-06')], positions: [...report.positions, pos('AX', 'TFSA', 100, 100.2)] });
  ok('E12 only markets a report covers have strays', twin.strays.length === 0 && twin.rows.length === 1);
  const same = look({}, { ...report, transactions: [...report.transactions, tx('buy', 'AX', 'JSE', 100, 100.2, '2026-01-06')], positions: [...report.positions, pos('AX', 'JSE', 100, 100.2)] });
  ok('E13 the same trade as a report\'s, under another code, says so', same.strays.length === 1 && same.strays[0].twin.ticker === 'A', same.strays);
  const after = look({}, { ...report, transactions: [...report.transactions, tx('buy', 'NEW', 'JSE', 10, 100, '2026-12-10')], positions: [...report.positions, pos('NEW', 'JSE', 10, 100, { purchaseDate: '2026-12-10' })] });
  ok('E14 a share first bought after the reports end is not a stray, but does need a deposit', after.strays.length === 0 && after.missing.total === 1000, after);
  const tf = look({ drop: ['TFSA:OLDT'] }, { ...report, transactions: [...report.transactions.map(t => ({ ...t, market: 'TFSA' })), tx('buy', 'OLDT', 'TFSA', 1, 500, '2026-03-01')], positions: [], tfsaDeposits: [td(500, '2026-03-01', { source: 'purchase', ticker: 'OLDT' }), td(700, '2026-03-02')] });
  ok('E15 the TFSA deposit a buy logged goes with it', tf.book.tfsaDeposits.length === 1 && tf.book.tfsaDeposits[0].amount === 700, tf.book.tfsaDeposits);
  ok('E16 without reports nothing is a stray', look({}, { ...book, transactions: book.transactions.map(({ ref, source, ...t }) => t) }).strays.length === 0);
  const paid = look({ drop: ['JSE:OLD'] }, { ...book, transactions: [...report.transactions, old[0], { ...btc, date: '2026-07-01', fromSales: 5000 }] });
  ok('E17 a buy that was paid for with a sale now taken out needs money again', near(paid.missing.total, 5000) && paid.book.transactions.find(t => t.id === btc.id).fromSales === 0, paid.missing);
  // Added under the wrong exchange at the cost the broker shows, then sold the same day to get rid of it.
  const wrong = (shares, cost, market = 'AMS') => ({ ...report, transactions: [...report.transactions, tx('buy', 'A', market, shares, cost, '2026-06-20', { fromSales: 0 }), tx('sell', 'A', market, shares, 250, '2026-06-20', { costBasis: cost })],
    contributions: [...report.contributions, dep(shares * cost, '2026-06-20', 'EUR', { buyKey: market + ':A', atCost: true })] });
  const ghost = look({}, wrong(99.8, 100.4));
  ok('E18 a repeat in a market no report covers is found by its count and cost, though the money adds up', ghost.missing.total === 0 && ghost.strays.length === 1
    && JSON.stringify(ghost.strays[0].twin) === '{"market":"JSE","ticker":"A","held":true}', ghost.strays);
  const gone = look({ kept: false, drop: ['AMS:A'], fund: true }, wrong(99.8, 100.4));
  ok('E19 taken out, it leaves exactly the reports: no sale cash, profit or deposit of its own', JSON.stringify(gone.book.transactions) === JSON.stringify(report.transactions) && JSON.stringify(gone.book.contributions) === JSON.stringify(report.contributions), gone.book);
  const mine = look({ kept: true, drop: [], fund: true }, wrong(99.8, 100.4));
  ok('E20 kept, it is not asked about again, and nothing else changed', look({}, mine.book).strays.length === 0
    && JSON.stringify(mine.book.transactions.map(({ ownShares, ...t }) => t)) === JSON.stringify(wrong(99.8, 100.4).transactions.map((t, i) => ({ ...t, id: mine.book.transactions[i].id }))), mine.book.transactions);
  ok('E21 another count or another cost is somebody\'s own share, and a coin is never a repeat', !look({}, wrong(90, 100)).strays.length && !look({}, wrong(100, 120)).strays.length && !look({}, wrong(100, 100, 'CRYPTO')).strays.length);
  ok('E22 one still held is found too, by what the report held before a later sale', look({}, { ...report, positions: [...report.positions, pos('A', 'FRA', 100, 100)] }).strays.length === 1
    && look({}, { ...report, positions: [...report.positions, pos('A', 'FRA', 80, 100)] }).strays.length === 1);
}

console.log('F. Coins priced in rand and read as dollars');
{
  const bars = (a, b) => Array.from({ length: 60 }, (_, i) => ({ day: new Date(Date.UTC(2026, 4, 1) + i * 864e5).toISOString().slice(0, 10), close: a + (b - a) * i / 59 }));
  const closes = { ETH: bars(2600, 2700), PEPE: [] }, fx = { ZAR: bars(18, 18.2) };
  const buy = tx('buy', 'ETH', 'CRYPTO', 0.1, 47000, '2026-05-10'), sell = tx('sell', 'ETH', 'CRYPTO', 0.1, 47500, '2026-05-28'), real = tx('buy', 'ETH', 'CRYPTO', 0.2, 2610, '2026-05-11'), odd = tx('buy', 'PEPE', 'CRYPTO', 9e6, 0.0002, '2026-05-11');
  const list = [buy, sell, real, odd], done = PBCore.settleCoinCurrency(list, [], [], rates, closes, fx);
  ok('F1 a sold coin with no holding left: told by its price that day', done[0].currency === 'ZAR' && done[1].currency === 'ZAR' && done[2].currency === 'USD' && !done[3].currency, done);
  ok('F2 the sale is worth R4,750, not $4,750, and its cost is known', near(PBCore.saleCashTotal(PBCore.saleCashPools([done[0], done[1]], [], rates), 'ZAR', rates), 4750) && near(PBCore.saleProfits([done[0], done[1]], [], rates)[0].profit, 50) && near(PBCore.saleCashTotal(PBCore.saleCashPools([buy, sell], [], rates), 'ZAR', rates), 85500));
  ok('F3 settled once: the second time there is nothing to do', PBCore.settleCoinCurrency(done, [], [], rates, closes, fx) === done);
  ok('F4 no price from around that day: left alone', PBCore.settleCoinCurrency([{ ...buy, date: '2026-09-10' }], [], [], rates, closes, fx)[0].currency === undefined && PBCore.settleCoinCurrency(list, [], [], rates, {}, fx) === list);
  const spent = PBCore.settleCoinCurrency([buy, sell, tx('buy', 'BTC', 'CRYPTO', 0.01, 1e6, '2026-06-22', { currency: 'ZAR', fromSales: 10000 })], [], [], rates, closes, fx);
  ok('F5 a buy paid from that sale takes what there really was', near(spent[2].fromSales, 4750), spent[2]);
  const stored = PBCore.settleCoinCurrency([{ ...sell, costBasis: 2600 }, { ...sell, id: 'u', costBasis: 47000 }], [], [], rates, closes, fx);
  ok('F6 a cost worked out in dollars moves to rand with it; one typed in rand stays', near(stored[0].costBasis, 46800) && stored[1].costBasis === 47000, stored);
  const app = readFileSync(new URL('../../app.js', import.meta.url), 'utf8'), modals = readFileSync(new URL('../../pb-modals.js', import.meta.url), 'utf8');
  ok('F7 a coin is sold in the currency it was bought in', /onSell\(position\.ticker, position\.market, numShares, numPrice, sellDate, notes, costCcy\)/.test(modals) && /"Sell price per coin \(" \+ costCcy/.test(modals) && /\(ccy \? \{ currency: ccy \} : \{\}\)/.test(app));
}

console.log('G. The log is not proof of what was paid');
{
  // On 23 Dec 2026 "Count as deposits" added up the log's own prices, and logged over a billion rand.
  const report = { positions: [pos('A', 'JSE', 100, 100)], moneyLines: [], tfsaDeposits: [], contributions: [dep(10000, '2026-01-04', 'ZAR', { source: 'ee' })],
    transactions: [tx('buy', 'A', 'JSE', 100, 100, '2026-01-05', { source: 'ee', ref: 'R1', fromSales: 0 })] };
  const ctx = { rates, displayCurrency: 'ZAR', today: '2026-12-23' };
  const coin = (ticker, shares, price, date, x) => tx('buy', ticker, 'CRYPTO', shares, price, date, { currency: 'ZAR', ...x });
  const held = (ticker, shares, cost, purchaseDate) => pos(ticker, 'CRYPTO', shares, cost, { costCurrency: 'ZAR', purchaseDate });
  const plus = (positions, transactions, x) => ({ ...report, positions: [...report.positions, ...positions], transactions: [...report.transactions, ...transactions], ...x });
  const fund = b => PBCore.reviewRecords(b, { fund: true }, ctx).book;
  const logged = b => b.contributions.filter(c => c.buyKey).map(c => c.amount);
  const cash = b => PBCore.saleCashTotal(PBCore.saleCashPools(b.transactions, b.contributions, rates), 'ZAR', rates);

  const total = plus([held('DOGE', 4000, 2, '2026-03-02')], [coin('DOGE', 4000, 8000, '2026-03-02')]);
  ok('G1 the total typed as the price, the holding corrected after: a deposit of what it cost', JSON.stringify(logged(fund(total))) === '[8000]', logged(fund(total)));
  const again = plus([held('XRP', 50, 30, '2026-03-02')], [coin('ADA', 9000, 9000, '2026-03-02'), coin('XRP', 50, 30, '2026-03-02')]);
  ok('G2 a buy typed wrong whose holding was deleted: no deposit at all', JSON.stringify(logged(fund(again))) === '[1500]', logged(fund(again)));
  const cents = plus([held('SOL', 3, 1500, '2026-03-02')], [coin('SOL', 1, 1200, '2026-03-02'), coin('SOL', 2, 16.5, '2026-04-02')]);
  ok('G3 a price typed too low: brought up to what the holding cost', near(logged(fund(cents)).reduce((a, b) => a + b, 0), 4500) && logged(fund(cents)).length === 2, logged(fund(cents)));
  const fine = plus([held('BTC', 0.03, 700000, '2026-03-02')], [coin('BTC', 0.01, 900000, '2026-03-02'), coin('BTC', 0.02, 600000, '2026-04-02')]);
  ok('G4 a log that agrees with the holding is taken as it is, buy by buy', JSON.stringify(logged(fund(fine))) === '[9000,12000]', logged(fund(fine)));
  const sold = plus([], [coin('ETH', 1, 3000000, '2026-03-02'), tx('sell', 'ETH', 'CRYPTO', 1, 33000, '2026-05-02', { currency: 'ZAR' })]);
  ok('G5 sold, at a cost worked out from a wrong price: that cost is not known, and no loss of millions', PBCore.saleProfits(sold.transactions, sold.positions, rates)[0].cost === null && JSON.stringify(logged(fund(sold))) === '[33000]', logged(fund(sold)));
  const crash = plus([], [coin('LUNC', 10, 1000, '2026-03-02'), tx('sell', 'LUNC', 'CRYPTO', 10, 20, '2026-05-02', { currency: 'ZAR', costBasis: 1000 })]);
  ok('G6 ...but a real loss of 98%, cost and log agreeing, is kept', JSON.stringify(logged(fund(crash))) === '[10000]', logged(fund(crash)));
  const beside = { ...report, positions: [pos('A', 'JSE', 110, 100)], transactions: [...report.transactions, tx('buy', 'A', 'JSE', 10, 100000, '2026-06-01')] };
  ok('G7 a typed buy beside a report\'s own, a thousand times too dear', near(logged(fund(beside))[0], 1000), logged(fund(beside)));
  const spare = plus([held('DOGE', 4000, 2, '2026-06-02')], [tx('buy', 'S', 'JSE', 10, 100, '2026-02-01', { fromSales: 0 }), tx('sell', 'S', 'JSE', 10, 1200, '2026-05-02', { costBasis: 100 }), coin('DOGE', 4000, 8000, '2026-06-02')]);
  ok('G8 it takes no more sale money than it cost either', near(cash(fund(spare)), 4000) && JSON.stringify(logged(fund(spare))) === '[1000]', [cash(fund(spare)), logged(fund(spare))]);

  // The book as that version left it: the deposit at the log's price, and it said nothing about how it got there.
  const broken = { ...total, contributions: [...total.contributions, dep(700, '2026-01-02'), { id: 'bad', amount: 32000000, currency: 'ZAR', date: '2026-03-02', note: 'Paid for DOGE', fxRateAtContrib: null, fxBase: 'USD', buyKey: 'CRYPTO:DOGE', buyId: total.transactions[1].id }] };
  const fixed = PBCore.repairLoggedDeposits(broken, ctx);
  ok('G9 it puts itself right: only its own deposit changes, less what was typed in', JSON.stringify(logged(fixed)) === '[7300]' && fixed.contributions.length === 3 && fixed.contributions.some(c => c.source === 'ee' && c.amount === 10000) && fixed.contributions.some(c => c.amount === 700), fixed.contributions);
  ok('G10 once: after that there is nothing to do, whatever is logged later', PBCore.repairLoggedDeposits(fixed, ctx) === fixed && PBCore.repairLoggedDeposits({ ...fixed, contributions: [...fixed.contributions, dep(9999, '2026-12-23')] }, ctx).contributions.length === 4);
  ok('G11 nothing to repair, or no rates yet: the same book back', PBCore.repairLoggedDeposits(total, ctx) === total && PBCore.repairLoggedDeposits(broken, { ...ctx, rates: null }) === broken);
  const greedy = { ...spare, transactions: spare.transactions.map(t => t.ticker === 'DOGE' ? { ...t, fromSales: 12000 } : t), contributions: [...spare.contributions, { id: 'bad', amount: 31988000, currency: 'ZAR', date: '2026-06-02', buyKey: 'CRYPTO:DOGE' }] };
  const back = PBCore.repairLoggedDeposits(greedy, ctx);
  ok('G12 the sale money a wrong price swallowed comes back', near(cash(back), 4000) && near(back.transactions.find(t => t.ticker === 'DOGE').fromSales, 8000), [cash(back), logged(back)]);

  // Random books, prices wrong in every way seen so far: with each buy funded, the return is the profit on the shares.
  let seed = 23, off = 0, dear = 0;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const R = (a, b) => a + rnd() * (b - a), day = i => new Date(Date.UTC(2026, 0, 6) + i * 864e5).toISOString().slice(0, 10);
  for (let k = 0; k < 400; k++) {
    const P = [], T = [];
    for (let i = 0; i < 4; i++) {
      const level = 10 ** R(-4, 5); let have = 0, cost = 0, d = 0, first = null;
      for (let j = 0; j < 3; j++) {
        d += Math.floor(R(1, 50)); first = first || day(d);
        const price = level * R(0.6, 1.7), shares = R(200, 6000) / price, wrong = [1, 1, 1, 100, 0.01, shares, 18, 0][Math.floor(rnd() * 8)];
        cost = (have * cost + shares * price) / (have + shares); have += shares;
        T.push(coin('C' + i, shares, price * wrong, day(d)));
        if (rnd() < 0.3) { const q = have * R(0.1, 0.9); d += 3; T.push(tx('sell', 'C' + i, 'CRYPTO', q, cost * R(0.6, 1.7), day(d), { currency: 'ZAR', costBasis: cost })); have -= q; }
      }
      P.push(held('C' + i, have, cost, first));
    }
    const b = plus(P, T), out = fund(b), atCost = b.positions.reduce((s, p) => s + p.shares * p.costBasis, 0);
    const made = PBCore.saleProfits(T, P, rates).reduce((s, x) => s + x.profit, 0), put = out.contributions.reduce((s, c) => s + c.amount, 0);
    if (Math.abs(atCost + cash(out) - put - made) > atCost * 0.02) off++;
    if (put > atCost + T.filter(t => t.type === 'sell').reduce((s, t) => s + t.shares * t.costBasis, 0) + 100) dear++;
  }
  ok('G13 400 random books: deposits = what was paid, return = realised + unrealised', off === 0 && dear === 0, [off, dear]);
  const app = readFileSync(new URL('../../app.js', import.meta.url), 'utf8'), views = readFileSync(new URL('../../pb-views.js', import.meta.url), 'latin1');
  ok('G14 the repair runs when the app opens, once the coins know their currency', /if \(!open\.length\) \{ repairDeposits\(\); return; \}/.test(app) && /\{ ZAR: zar \}\)\);\n\s+repairDeposits\(\);/.test(app));
  ok('G15 the sheet can show every buy behind the amount', /left\.entries\.slice\(\)\.sort/.test(views));
}

console.log('H. Paid from a sale that is not there any more');
{
  // The report sold for 6,000 on 1 May and spent it on 1 June. Before the import the same sale was typed in, and a coin
  // was marked as bought with it.
  const ee = { source: 'ee', ref: '1' }, ctx = { rates, displayCurrency: 'ZAR', today: '2026-12-22', uid: () => 'h' + (++n) };
  const coin = (ticker, amount, date, x) => tx('buy', ticker, 'CRYPTO', amount / 1000, 1000, date, { currency: 'ZAR', ...x });
  const held = (ticker, amount) => pos(ticker, 'CRYPTO', amount / 1000, 1000, { costCurrency: 'ZAR', purchaseDate: '2026-05-10' });
  const report = { positions: [pos('B', 'JSE', 60, 100)], tfsaDeposits: [], moneyLines: [], contributions: [dep(5000, '2026-01-01', 'ZAR', { source: 'ee' })],
    transactions: [tx('buy', 'A', 'JSE', 50, 100, '2026-01-05', { ...ee, fromSales: 0 }), tx('sell', 'A', 'JSE', 50, 120, '2026-05-01', { ...ee, costBasis: 100 }), tx('buy', 'B', 'JSE', 60, 100, '2026-06-01', { ...ee, fromSales: 6000 })] };
  const plus = (positions, transactions, contributions = []) => ({ ...report, positions: [...report.positions, ...positions], transactions: [...report.transactions, ...transactions], contributions: [...report.contributions, ...contributions] });
  const fund = b => PBCore.reviewRecords(b, { fund: true }, ctx), cash = b => PBCore.saleCashTotal(PBCore.saleCashPools(b.transactions, b.contributions, rates), 'ZAR', rates);
  // What was put in and what it made, against what the shares cost and the sales brought in. 0 when every rand is counted once.
  const off = b => b.positions.reduce((s, p) => s + p.shares * p.costBasis, 0) + cash(b) - b.contributions.reduce((s, c) => s + c.amount, 0) - PBCore.saleProfits(b.transactions, b.positions, rates).reduce((s, x) => s + x.profit, 0);
  const lost = plus([held('ETH', 2500)], [coin('ETH', 2500, '2026-05-10', { fromSales: 2500 })]);
  ok('H1 the coin and the report spent the same money: 2,500 too much profit', near(off(lost), 2500));
  const r = fund(lost);
  ok('H2 ...so that coin needs a deposit, and then it adds up', near(PBCore.reviewRecords(lost, {}, ctx).missing.total, 2500) && near(off(r.book), 0) && r.book.contributions.some(c => c.buyKey === 'CRYPTO:ETH' && c.amount === 2500), r.missing);
  ok('H3 the report\'s own buys are not touched', r.book.transactions.filter(t => t.ref).every(t => report.transactions.includes(t)));
  const early = plus([held('ETH', 2500)], [coin('SOL', 3000, '2026-02-01', { fromSales: 0 }), tx('sell', 'SOL', 'CRYPTO', 3, 1100, '2026-05-02', { currency: 'ZAR', costBasis: 1000 }), coin('ETH', 2500, '2026-05-10', { fromSales: 2500 })], [dep(3000, '2026-02-01')]);
  ok('H4 paid from a coin sale of its own, beside the report\'s: it stays as it is, with the same list back', near(off(early), 0) && fund(early).book.transactions === early.transactions && fund(early).missing.total === 0, fund(early).missing);
  const half = plus([held('ETH', 2500)], early.transactions.slice(3).map(t => t.type === 'sell' ? { ...t, shares: 1, price: 1100 } : t).concat(tx('sell', 'SOL', 'CRYPTO', 2, 1000, '2026-08-02', { currency: 'ZAR', costBasis: 1000 })), [dep(3000, '2026-02-01')]);
  ok('H5 only part of it was there: a deposit for the rest', near(off(half), 1400) && near(off(fund(half).book), 0) && near(fund(half).book.transactions.find(t => t.ticker === 'ETH').fromSales, 1100), fund(half).book.transactions.find(t => t.ticker === 'ETH'));
  // As Jan's phone was: the deposits already logged at cost, one of those coins among them.
  const phone = plus([held('ETH', 2500), held('BTC', 4000)], [coin('ETH', 2500, '2026-05-10', { fromSales: 2500 }), coin('BTC', 4000, '2026-05-11', { fromSales: 0 })], [dep(4000, '2026-05-11', 'ZAR', { buyKey: 'CRYPTO:BTC', atCost: true })]);
  const fixed = PBCore.repairLoggedDeposits(phone, ctx);
  ok('H6 a book that has "Count as deposits" puts this right when the app opens, once', near(off(phone), 2500) && near(off(fixed), 0) && fixed.contributions.length === 3 && PBCore.repairLoggedDeposits(fixed, ctx) === fixed, fixed.contributions);
  ok('H7 ...and one that has not is only told', PBCore.repairLoggedDeposits(lost, ctx) === lost && /outside\.missing\.total > \(totalValue \+ salesInfo\.cash\) \* 0\.005/.test(readFileSync(new URL('../../pb-views.js', import.meta.url), 'latin1')));
  const out = plus([held('ETH', 2500)], [coin('ETH', 2500, '2026-05-10')], [dep(2500, '2026-05-01'), dep(-2500, '2026-05-05')]);
  ok('H8 money put in and taken out again paid for nothing', near(PBCore.reviewRecords(out, {}, ctx).missing.total, 2500));
  const twin = plus([held('ETH', 2500)], [coin('ETH', 2500, '2026-05-10')], [dep(2500, '2026-05-10', 'ZAR', { buyKey: 'CRYPTO:ETH', atCost: true })]);
  ok('H9 a deposit logged for a coin is never taken for a TFSA deposit of the same size', near(PBCore.tfsaContributions([td(2500, '2026-05-10')], twin.contributions, twin.transactions).total, 2500));
  // Three coins, the oldest with no deposit. Until 23 Dec 2026 the missing money was logged for the newest one.
  const three = [coin('AA', 2000, '2026-05-10', { fromSales: 0 }), coin('BB', 1000, '2026-05-11', { fromSales: 0 }), coin('CC', 1500, '2026-05-12', { fromSales: 0 })];
  const own = (t, amount) => dep(amount, t.date, 'ZAR', { buyKey: 'CRYPTO:' + t.ticker, buyId: t.id, atCost: true }), coins = [held('AA', 2000), held('BB', 1000), held('CC', 1500)];
  const per = b => three.map(t => b.contributions.filter(c => c.buyId === t.id).reduce((n, c) => n + c.amount, 0)).join();
  const some = plus(coins, three, [own(three[1], 1000), own(three[2], 1500)]);
  ok('P1 a logged deposit pays for its own buy, so what is missing is the one without', JSON.stringify(PBCore.reviewRecords(some, {}, ctx).missing.entries.map(e => [e.ticker, e.amount])) === '[["AA",2000]]' && per(fund(some).book) === '2000,1000,1500', PBCore.reviewRecords(some, {}, ctx).missing);
  const mixed = plus(coins, three, [own(three[1], 1000), own(three[1], 500), own(three[2], 1500), own(three[2], 1500)]);
  const sorted = PBCore.repairLoggedDeposits(mixed, ctx);
  ok('P2 those logged for the wrong buy move to the right one when the app opens, once, and the total stays', per(sorted) === '2000,1000,1500' && near(off(mixed), 0) && near(off(sorted), 0) && PBCore.repairLoggedDeposits(sorted, ctx) === sorted, per(sorted));
  // "New money or cash from a sale?", answered after the deposit was logged.
  const sold = tx('sell', 'DD', 'CRYPTO', 1, 1200, '2026-05-09', { currency: 'ZAR', costBasis: 1000 }), dd = coin('DD', 1000, '2026-03-01', { fromSales: 0 });
  const had = { ...sorted, transactions: [...sorted.transactions, dd, sold], contributions: [...sorted.contributions, own(dd, 1000)] };
  const say = (b, n) => { const next = { ...b, transactions: b.transactions.map(t => t.id === three[1].id ? { ...t, fromSales: n } : t) }; return PBCore.relogDeposits(b, next, [three[1].id], ctx); };
  const fromSale = say(had, 1000), again = say(fromSale, 0);
  ok('P3 from a sale: its deposit goes, or it was paid for twice; new money again: it is back', near(off(had), 0) && per(fromSale) === '2000,0,1500' && near(off(fromSale), 0) && per(again) === '2000,1000,1500' && near(off(again), 0), [per(fromSale), per(again), off(fromSale)]);
  const never = { ...had, contributions: had.contributions.filter(c => !c.buyKey) };
  ok('P4 a book where nothing was ever logged is left alone', PBCore.relogDeposits(never, never, [three[1].id], ctx) === never);
  ok('P5 the app does this when the question is answered', /PBCore\.relogDeposits\(before, now, ids, recordContext\(\)\)/.test(readFileSync(new URL('../../app.js', import.meta.url), 'utf8')));
  ok('P6 money logged as crypto is never taken for a TFSA deposit of the same size', near(PBCore.tfsaContributions([td(2500, '2026-05-10')], [dep(2500, '2026-05-10', 'ZAR', { market: 'CRYPTO' })], []).total, 2500));
  const mix = plus([{ ...held('ETH', 3600), fxRateAtCost: 18 }], [tx('buy', 'ETH', 'CRYPTO', 3.6, 1000 / 20, '2026-05-10', { currency: 'USD', fromSales: 0 })]);
  ok('H10 bought in dollars, held at a rand cost: the deposit is that cost, exactly', near(off(fund(mix).book), 0) && fund(mix).book.contributions.some(c => c.buyKey && c.currency === 'ZAR' && c.amount === 3600), fund(mix).book.contributions);

  // Books kept day by day, every answer given when it was asked: all of it holds. Then a report replaces some of the sales.
  let seed = 7, changed = 0, wrong = 0, twice = 0, hit = 0;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const day = i => new Date(Date.UTC(2026, 0, 6) + i * 864e5).toISOString().slice(0, 10);
  for (let k = 0; k < 300; k++) {
    let T = report.transactions.slice(), C = report.contributions.slice(), d = 0; const own = {};
    for (let i = 0; i < 12; i++) {
      d += 1 + Math.floor(rnd() * 25);
      const t = 'C' + Math.floor(rnd() * 4), o = own[t] = own[t] || { sh: 0, cost: 0 };
      if (o.sh > 0 && rnd() < 0.4) { const q = o.sh * (rnd() < 0.4 ? 1 : rnd()); T.push(tx('sell', t, 'CRYPTO', q, 700 + rnd() * 900, day(d), { currency: 'ZAR', costBasis: o.cost, gone: rnd() < 0.3 })); o.sh -= q; continue; }
      const amount = 200 + rnd() * 3000, price = 700 + rnd() * 900, sh = amount / price;
      const b = PBCore.tagBuys([tx('buy', t, 'CRYPTO', sh, price, day(d), { currency: 'ZAR' })], T, C, rates, () => rnd() < 0.7)[0];
      T.push(b); o.cost = (o.cost * o.sh + amount) / (o.sh + sh); o.sh += sh;
      const left = PBCore.splitBuy(amount, b.fromSales).deposit; if (left) C.push(dep(left, day(d)));
    }
    const P = Object.keys(own).filter(t => own[t].sh > 1e-9).map(t => pos(t, 'CRYPTO', own[t].sh, own[t].cost, { costCurrency: 'ZAR', purchaseDate: day(1) }));
    const b = { ...report, positions: [...report.positions, ...P], transactions: T, contributions: C };
    if (fund(b).book.transactions !== T) changed++;
    // The sales marked `gone` leave, and with them what the coins cost: only the buys they paid for are short.
    const less = { ...b, transactions: T.filter(t => !t.gone), positions: b.positions };
    const x = fund(less).book; if (Math.abs(off(x) - off({ ...b, transactions: T })) > 1 && PBCore.reviewRecords(less, {}, ctx).missing.total > 0) hit++;
    const again = fund(x).book; if (again.transactions !== x.transactions) twice++;
    if (off(x) > 100) wrong++;   // under half a percent is rounding
  }
  ok('H11 300 random books: answers that hold are left alone', changed === 0, changed);
  ok('H12 ...with some of their sales gone, no profit out of nowhere, and once is enough', wrong === 0 && twice === 0, [wrong, twice, hit]);
}

console.log('W. Money taken out, and sales taken back');
{
  // Two report sales. The pounds of the September one pay for the dollar buy in October; a coin is sold in between and that
  // money goes to the bank. All of it adds up: nothing is left over.
  const ee = { source: 'ee', ref: '1' }, at = { USD: 1, ZAR: 18, GBP: 0.8, EUR: 0.9 }, ctx = { rates: at, displayCurrency: 'ZAR', today: '2026-12-22', uid: () => 'w' + (++n) };
  const own = (t, amount) => dep(amount, t.date, 'ZAR', { buyKey: 'CRYPTO:' + t.ticker, buyId: t.id, atCost: true, fxRateAtContrib: 18 });
  const coin = tx('buy', 'SOL', 'CRYPTO', 2, 1500, '2026-03-02', { currency: 'ZAR', fromSales: 0 });
  const report = [tx('buy', 'A', 'US', 10, 20, '2026-01-05', { ...ee, fromSales: 0 }), tx('sell', 'A', 'US', 5, 30, '2026-07-01', { ...ee, costBasis: 20 }), tx('buy', 'B', 'US', 3, 50, '2026-07-01', { ...ee, fromSales: 150, costs: { broker: 0.4 } }),
    tx('buy', 'C', 'LSE', 4, 50, '2026-02-02', { ...ee, fromSales: 0 }), tx('sell', 'C', 'LSE', 4, 60, '2026-09-10', { ...ee, costBasis: 50 }), tx('buy', 'D', 'US', 6, 50, '2026-10-05', { ...ee, fromSales: 300, saleCashUsed: { GBP: 240 } })];
  const sold = tx('sell', 'SOL', 'CRYPTO', 1, 3600, '2026-09-15', { currency: 'ZAR', costBasis: 1500, soldFrom: { id: 'x' } });
  const out = x => dep(-3600, '2026-09-15', 'ZAR', { fxRateAtContrib: 18, market: 'CRYPTO', ...x });
  const book = (sale, taken) => ({ positions: [pos('A', 'US', 5, 20), pos('B', 'US', 3, 50), pos('D', 'US', 6, 50), pos('SOL', 'CRYPTO', 1, 1500, { costCurrency: 'ZAR' })], tfsaDeposits: [], moneyLines: [],
    transactions: [...report, coin, sale], contributions: [dep(200 * 18, '2026-01-04', 'ZAR', { source: 'ee', fxRateAtContrib: 18 }), dep(200 * 22.5, '2026-02-01', 'ZAR', { source: 'ee', fxRateAtContrib: 18 }), own(coin, 3000), ...(taken ? [taken] : [])] });
  const cash = (b, r = at) => PBCore.saleCashTotal(PBCore.saleCashPools(b.transactions, b.contributions, r), 'ZAR', r);
  const settle = b => ({ ...b, ...PBCore.settleSaleCash(b.transactions, b.contributions, at) });
  // The coin was sold in dollars here, so an unsettled withdrawal looks at the pounds first (they come before dollars).
  const usd = { ...sold, currency: 'USD', price: 200 }, plain = book(usd, out({ market: undefined })), done = settle(plain);
  ok('W1 a withdrawal that took the pounds a report spends later leaves money that isn\'t there', cash(plain) > 3000, cash(plain));
  ok('W2 ...settled, it took what the coin brought in', near(cash(settle(plain)), 0) && near(settle(plain).contributions.at(-1).saleCashUsed.USD, 200), settle(plain).contributions.at(-1));
  ok('W3 ...the reports\' own buys are not touched, and once is enough', done.transactions === plain.transactions && settle(done).contributions === done.contributions);
  ok('W4 logged as crypto it is coin money from the start', near(cash(book(usd, out())), 0) && near(cash(book(sold, out())), 0), [cash(book(usd, out())), cash(book(sold, out()))]);
  const late = settle(book(usd, out({ market: undefined, fxRateAtContrib: null }))).contributions.at(-1), rated = PBCore.withDayRate(late, 16);
  ok('W5 what it took is worked out again when the rate of its day is known; a report\'s own answer stays', !!late.saleCashUsed && !rated.saleCashUsed && rated.fxRateAtContrib === 16 && PBCore.withDayRate({ ...late, source: 'ee' }, 16).saleCashUsed === late.saleCashUsed);
  const app = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');
  ok('W6 the app does this when it is logged, and when its rate comes in, not at the next launch', /if \(amt < 0\) settleCash\(\);/.test(app) && /PBCore\.withDayRate\(x, rate\)[\s\S]{0,260}settleCash\(\);/.test(app));

  // A sale typed in for a share that was never there, taken back.
  const typed = [tx('buy', 'E', 'AMS', 2, 40, '2026-06-20', { fromSales: 0 }), tx('sell', 'E', 'AMS', 2, 90, '2026-06-20', { costBasis: 40 })];
  const base = book(sold, out()), undo = (b, id) => { const r = PBCore.undoSale({ ...b, rates: at, uid: ctx.uid, nowIso: '2026-12-22T08:00:00Z' }, id); return { ...b, positions: r.positions, transactions: r.transactions }; };
  const back = undo({ ...base, transactions: [...base.transactions, ...typed] }, typed[1].id);
  ok('W7 undoing a typed-in sale changes no buy of the reports', report.every(t => back.transactions.includes(t)));
  const less = undo({ ...base, transactions: report, contributions: base.contributions.slice(0, 2) }, report[1].id).transactions.find(t => t.ticker === 'B');
  ok('W8 undoing a sale of a report does: that money is gone', !(less.fromSales > 0), less);
  // As an older version left it: B lowered, and one of a few cents with nothing left of its answer.
  const small = tx('buy', 'F', 'US', 1, 9, '2026-07-01', { ...ee }), bare = report.map(t => t.ticker === 'B' ? { ...t, fromSales: 1.24 } : t);
  const hurt = { ...base, transactions: [...bare, small, coin, sold] }, healed = PBCore.repairLoggedDeposits(hurt, ctx), b = healed.transactions.find(t => t.ticker === 'B');
  ok('W9 a book it was done to gets the buy back, once', cash(hurt) > 2600 && b.fromSales === 150 && near(cash(healed), 0) && healed.transactions.find(t => t.ticker === 'F').fromSales === 0 && PBCore.repairLoggedDeposits(healed, ctx) === healed, [cash(hurt), b, cash(healed)]);
  ok('W10 a book it was not done to is the same list', PBCore.restoreReportBuys(base.transactions, base.contributions) === base.transactions && PBCore.repairLoggedDeposits(base, ctx) === base);
  const part = report.map(t => t.ticker === 'B' ? { ...t, fromSales: 100 } : t);
  ok('W11 part sale money and part new is an answer too: left alone when nothing was undone', PBCore.restoreReportBuys([...part, coin, sold], base.contributions).find(t => t.ticker === 'B').fromSales === 100);

  // Coins with a cost no buy on record explains: that part has no buy to go by.
  const more = { ...base, positions: base.positions.map(p => p.market === 'CRYPTO' ? { ...p, shares: 2 } : p) }, bit = dep(400, '2026-03-02', 'ZAR', { buyKey: 'CRYPTO:SOL', atCost: true, fxRateAtContrib: 18 });
  const logged = b => b.contributions.filter(c => c.buyKey).reduce((n, c) => n + c.amount, 0), rest = dep(1100, '2026-03-02', 'ZAR', { buyKey: 'CRYPTO:SOL', atCost: true, fxRateAtContrib: 18 });
  const twice = { ...more, contributions: [...more.contributions, rest, bit, { ...bit, id: 'again' }] }, once = PBCore.repairLoggedDeposits(twice, ctx), right = { ...more, contributions: [...more.contributions, rest, bit] };
  ok('W12 a deposit logged twice for such a part is counted once again', near(logged(twice), 4900) && near(logged(once), 4500) && PBCore.repairLoggedDeposits(once, ctx) === once, logged(once));
  ok('W13 ...and one logged in two parts is left alone', PBCore.repairLoggedDeposits(right, ctx) === right, logged(right));

  // The old form booked every coin sale in dollars. Luno paid out rand.
  const fx = { ZAR: [{ day: '2026-09-14', close: 16 }] }, old = { ...usd, soldFrom: undefined, costBasis: undefined }, turn = (l, f = fx) => PBCore.settleCoinCurrency(l, base.positions, base.contributions, at, {}, f);
  const rand = turn([coin, old]).find(t => t.type === 'sell');
  ok('W14 a coin only ever bought in rand, sold "in dollars": the rand of that day', rand.currency === 'ZAR' && rand.price === 3200 && PBCore.dollarSales([coin, rand], ['ZAR']).size === 0, rand);
  ok('W15 not one logged since, one also bought in dollars, or without that day\'s rate', [[[coin, { ...old, soldFrom: { id: 'x' } }]], [[coin, { ...coin, id: 'us', currency: 'USD', price: 90 }, old]], [[coin, old], { ZAR: [] }]].every(a => turn(...a) === a[0]));

  // Any book: sales typed in and taken back again in any order leave the reports as they were, and no money from nowhere.
  let seed = 5, touched = 0, free = 0; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, day = i => new Date(Date.UTC(2026, 0, 6 + i)).toISOString().slice(0, 10);
  for (let k = 0; k < 300; k++) {
    const T = report.slice(), C = base.contributions.filter(c => c.source === 'ee'), P = base.positions.filter(p => p.market !== 'CRYPTO'), fake = [];
    for (let i = 0; i < 3; i++) { const d = day(Math.floor(rnd() * 330)), px = 20 + rnd() * 200, m = ['AMS', 'JSE', 'US'][Math.floor(rnd() * 3)], s = tx('sell', 'Z' + i, m, 2, px * 1.5, d, { costBasis: px }); T.push(tx('buy', 'Z' + i, m, 2, px, d, { fromSales: 0 }), s); fake.push(s.id); }
    if (rnd() < 0.7) C.push(dep(-(500 + rnd() * 4000), day(150 + Math.floor(rnd() * 180)), 'ZAR', { fxRateAtContrib: 18 }));
    let q = { ...base, positions: P, transactions: T, contributions: C };
    fake.sort(() => rnd() - 0.5).forEach(id => { q = undo(q, id); });
    q = settle(q);
    if (!report.every(t => q.transactions.includes(t))) touched++;
    if (cash(q) > 0.01) free++;
  }
  ok('W16 300 random books with sales typed in and undone', touched === 0 && free === 0, [touched, free]);

  // After "No, take them out" the only row was a switch, and a tap on it quietly put the share back.
  const views = readFileSync(new URL('../../pb-views.js', import.meta.url), 'latin1');
  ok('W17 one entry has no switch, and the buttons say what the switches say', /choice\.kept == null \|\| base\.strays\.length === 1\s+\? big\(base\.strays\)/.test(views) && /"aria-pressed": answer === v/.test(views) && /gone \? "Taken out" : "Kept"/.test(views));
}

console.log('X. A holding deleted and added again');
{
  // Added on 10 June with the total typed as the price, deleted, and added again the same day with the real date and price.
  // The first buy stays in the log, and the deposit was split over the two.
  const at = { USD: 1, ZAR: 18, GBP: 0.8, EUR: 0.9 }, ctx = { rates: at, displayCurrency: 'ZAR', today: '2026-12-22', uid: () => 'x' + (++n) };
  const own = (t, amount) => dep(amount, t.date, 'ZAR', { buyKey: PBCore.priceKey(t.market, t.ticker), buyId: t.id, atCost: true, fxRateAtContrib: 18 });
  const wrong = tx('buy', 'SOL', 'CRYPTO', 1.25, 2000, '2026-06-10', { currency: 'ZAR', createdAt: '2026-06-10T08:00:00.000Z', fromSales: 0 });
  const right = tx('buy', 'SOL', 'CRYPTO', 1.25, 1600, '2026-02-02', { currency: 'ZAR', createdAt: '2026-06-10T17:00:00.004Z' });
  const more = tx('buy', 'SOL', 'CRYPTO', 0.5, 1200, '2026-08-08', { currency: 'ZAR', createdAt: '2026-08-08T09:00:00.000Z', fromSales: 0 });
  const some = tx('sell', 'SOL', 'CRYPTO', 0.75, 1500, '2026-09-09', { currency: 'ZAR', createdAt: '2026-09-09T09:00:00.000Z' });
  const held = pos('SOL', 'CRYPTO', 1, 2600 / 1.75, { costCurrency: 'ZAR', purchaseDate: '2026-02-02', addedAt: '2026-06-10T17:00:00.000Z' });
  const other = tx('buy', 'A', 'US', 10, 20, '2026-01-05', { fromSales: 0 });
  const book = x => ({ positions: [held, pos('A', 'US', 10, 20)], transactions: [other, wrong, right, more, some], tfsaDeposits: [], moneyLines: [],
    contributions: [dep(3600, '2026-01-04', 'ZAR', { fxRateAtContrib: 18 }), own(right, 1000), own(wrong, 1000), own(more, 600)], ...x });
  const put = b => b.contributions.reduce((s, c) => s + c.amount, 0), fix = b => PBCore.repairLoggedDeposits(b, ctx);
  const bars = { 'CRYPTO:SOL': { bars: ['2026-02-02', '2026-03-03', '2026-06-10', '2026-08-08', '2026-09-09'].map(day => ({ day, close: 90 })), splits: [] } };
  const on = (b, day) => PBCore.growthSeries({ positions: b.positions, transactions: b.transactions, contributions: b.contributions, prices: { 'CRYPTO:SOL': { price: 90 }, 'US:A': { price: 20 } }, history: bars, fx: {}, displayCurrency: 'ZAR', rates: at, today: '2026-12-22' }).points.filter(p => p.date <= day).at(-1);
  const was = book(), now = fix(was);
  ok('X1 the leftover buy goes, and nothing else does', now.transactions.length === 4 && !now.transactions.includes(wrong) && [other, right, more, some].every(t => now.transactions.includes(t)) && now.positions === was.positions, now.transactions.map(t => t.date));
  const mine = now.contributions.filter(c => c.buyId === right.id);
  ok('X2 its deposit goes to the buy it was part of, on that day; the total stays the same', mine.length === 1 && near(mine[0].amount, 2000, 0.5) && mine[0].date === '2026-02-02' && !now.contributions.some(c => c.buyId === wrong.id) && near(put(now), put(was), 0.5), now.contributions);
  ok('X3 a second time changes nothing', fix(now) === now);
  ok('X4 the graph has the coins from the day they were bought (they were worth nothing until June)', near(on(was, '2026-03-03').value, 3600, 0.5) && near(on(now, '2026-03-03').value, 3600 + 1.25 * 90 * 18, 0.5) && near(on(now, '2026-03-03').contributed, 5600, 0.5), [on(was, '2026-03-03'), on(now, '2026-03-03')]);
  const end = b => on(b, '2026-12-22'), cost = b => PBCore.saleProfits(b.transactions, b.positions, at).map(x => x.profit);
  ok('X5 today\'s profit and the profit on what was sold do not move', near(end(now).value - end(now).contributed, end(was).value - end(was).contributed, 0.5) && near(cost(now)[0], cost(was)[0]), [cost(was), cost(now)]);
  const same = (name, x) => { const b = book(x), r = fix(b); ok(name, r.transactions.length === b.transactions.length, r.transactions.map(t => [t.date, t.type])); };
  const log = f => ({ transactions: [other, wrong, right, more, some].map(f) });
  same('X6 a count that doesn\'t match proves nothing: left alone', { positions: [{ ...held, shares: 1.4 }, pos('A', 'US', 10, 20)] });
  same('X7 ...nor when the holding was there before the buy (its count was corrected by hand)', { positions: [{ ...held, addedAt: '2026-06-10T07:59:00.000Z' }, pos('A', 'US', 10, 20)] });
  same('X8 ...nor when the shares are still held', { positions: [{ ...held, shares: 2.25 }, pos('A', 'US', 10, 20)] });
  same('X9 ...nor without a time on the holding', { positions: [{ ...held, addedAt: undefined }, pos('A', 'US', 10, 20)] });
  const sale = tx('sell', 'A', 'US', 2, 30, '2026-04-04', { costBasis: 20 });
  same('X10 a leftover that took sale money stays: taking it out would leave that money free', { positions: [held, pos('A', 'US', 8, 20)], transactions: [other, sale, { ...wrong, fromSales: 500, saleCashUsed: { USD: 500 / 18 } }, right, more, some] });
  same('X11 a report\'s buys are never taken out', log(t => t === wrong ? { ...t, source: 'ee', ref: '7' } : t));
  const none = book({ contributions: [] }), bare = fix(none);
  ok('X12 no deposits logged: only the leftover goes, none is made up', bare.transactions.length === 4 && bare.contributions.length === 0);
}

console.log('D. On screen');
{
  const views = readFileSync(new URL('../../pb-views.js', import.meta.url), 'latin1'), app = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');
  ok('D1 the Dashboard gets the TFSA log', /dashboard: React\.createElement\(DashboardView, \{[^}]*tfsaDeposits: tfsaDeposits/.test(app));
  ok('D2 card, tracker and graph all go by the same verdict', /broken \? React\.createElement\("button", \{ className: "summary-check"/.test(views) && /broken \? React\.createElement\("div", \{ className: "records-gap"/.test(views) && /sharesOnly: broken/.test(views));
  const w = {}; vm.runInNewContext(readFileSync(new URL('../../demo-data.js', import.meta.url), 'utf8'), { window: w });
  const d = w.PB_DEMO, t = PBCore.tfsaContributions(d.tfsaDeposits, d.contributions, d.transactions);
  const g = PBCore.recordGap({ ...d, contributions: [...d.contributions, ...t.entries], rates: { USD: 1, ZAR: 18, GBP: 0.78 }, displayCurrency: 'USD' });
  ok('D4 the records no report has decide it too, and the sheet to fix them is one tap away', /const broken = totalContribDisplay > 0 && \(\(!!gap && gap\.level === 'bad'\) \|\| unexplained > /.test(views) && /React\.createElement\(RecordsSheet, \{ book: recordBook/.test(views) && /fixRecords: guardPreview\(fixRecords\)/.test(app));
  ok('D3 the demo portfolio adds up', g.level === 'ok', g);
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
