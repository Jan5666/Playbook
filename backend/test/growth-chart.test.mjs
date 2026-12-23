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
  const none = run({ ...o, history: { ...o.history, 'US:Y': { bars: [], splits: [], none: true } } });
  ok('E5 one Yahoo does not have is kept apart from one that did not load, and drawn the same', none.gone.join() === 'US:Y' && none.missing.length === 0 && r.gone.length === 0 && JSON.stringify(by(none)) === JSON.stringify(v), [none.gone, none.missing]);
  ok('E4 bought today needs no history', run({ ...o, positions: [o.positions[0], pos('Y', 'US', 5, 100, '2026-10-14')] }).missing.length === 0);
}

console.log('F. Periods');
{
  const ny = [['2025-12-31', 100, 100], ['2026-01-01', 130, 120]].map(([date, value, contributed]) => ({ date, value, contributed }));
  const nyw = PBCore.growthWindow(ny, PBCore.growthCutoff('ytd', '2026-01-01'), null, 'deposits');
  ok('F0 this year runs from the last value of the old one, also on 1 January', PBCore.growthCutoff('ytd', '2026-12-22') === '2025-12-31' && nyw.points.length === 2 && nyw.profit === 10, nyw);
  ok('F1 month ends are clamped', PBCore.growthCutoff('1mo', '2026-03-31') === '2026-02-28' && PBCore.growthCutoff('1y', '2026-12-22') === '2025-12-22' && PBCore.growthCutoff('all', '2026-12-22') === null);
  const pts = [['2026-01-01', 100, 100], ['2026-02-01', 150, 100], ['2026-03-01', 260, 200], ['2026-04-01', 270, 200]].map(([date, value, contributed]) => ({ date, value, contributed }));
  const w = PBCore.growthWindow(pts, '2026-02-10');
  ok('F2 a period starts on its first day, at the value known then', w.points[0].date === '2026-02-10' && w.points[0].value === 150 && !w.whole, w.points[0]);
  ok('F3 profit leaves deposits out: +120 in value, 100 of it deposited', w.profit === 20 && near(w.pct, 8), w);
  ok('F4 a period older than the portfolio is the whole of it', PBCore.growthWindow(pts, '2020-01-01').whole && PBCore.growthWindow(pts, '2020-01-01').profit === 70);
  ok('F5 nothing held, nothing thrown', run({ positions: [] }).points.length === 0 && PBCore.growthWindow([], null).points.length === 0);
}

console.log('F2. If you had left it alone');
{
  // 10 X held on 7 Oct. Then: 5 more X at 100, and all of T (10 at 60) sold for 70 each.
  const o = { ...sold, contributions: [...sold.contributions, { id: 'n', amount: 500, currency: 'USD', date: '2026-10-09' }], positions: [pos('X', 'US', 15, 100, '2026-10-05')],
    transactions: [...sold.transactions, tx('buy', 'X', 'US', 5, 100, '2026-10-09')], prices: { 'US:X': { price: 130 } } };
  const plain = run(o), r = run({ ...o, freeze: '2026-10-07' }), at = d => r.points.find(p => p.date === d), end = at('2026-10-14');
  ok('L1 the real line does not change', r.points.every((p, i) => p.value === plain.points[i].value && p.contributed === plain.points[i].contributed));
  ok('L2 nothing before the freeze; on the day both lines meet', at('2026-10-06').frozen === undefined && at('2026-10-07').frozen === at('2026-10-07').value && at('2026-10-07').value === 1600, at('2026-10-07'));
  ok('L3 after it: only what was held that day, later buys and sells both ignored', end.frozen === 10 * 130 + 10 * 60, end);
  // Trades: 5 X bought at 100, now 130 = +150. 10 T sold at 70, now 60 = +100.
  ok('L4 what the buys and sells since have made', near(end.since, 250) && end.trades === 2, end);
  ok('L5 and it ties up with the real profit when every deposit was spent', near(PBCore.growthWindow(r.points, '2026-10-07').profit - PBCore.growthWindow(r.points, '2026-10-07').frozen.change, 250));
  const idle = run({ ...o, contributions: [...o.contributions, { id: 'i', amount: 900, currency: 'USD', date: '2026-10-12' }], freeze: '2026-10-07' }).points.pop();
  ok('L6 a deposit not spent yet is not a trading loss', near(idle.since, 250), idle);
  const w = PBCore.growthWindow(r.points, '2026-10-07').frozen;
  ok('L7 change and percent of the untouched portfolio', near(w.change, 300) && near(w.pct, 18.75) && w.value === 1900, w);
}
{
  // Sale cash held on the day stays as cash; spending it later is a trade like any other.
  const o = { ...sold, positions: [pos('X', 'US', 17, 100, '2026-10-05')], transactions: [...sold.transactions, tx('buy', 'X', 'US', 7, 100, '2026-10-12', { fromSales: 700 })], prices: { 'US:X': { price: 110 } } };
  const end = run({ ...o, freeze: '2026-10-09' }).points.pop();
  ok('L8 sale cash held then stays cash', end.frozen === 10 * 110 + 700 && end.value === 17 * 110 && near(end.since, 70), end);
}
{
  const h = { 'US:S': { ...flat(DAYS, 100), splits: [{ day: '2026-10-08', ratio: 5, status: 'reflected' }] } };
  const r = run({ positions: [pos('S', 'US', 10, 100, '2026-10-05')], transactions: [tx('buy', 'S', 'US', 2, 500, '2026-10-05')], history: h, prices: { 'US:S': { price: 100 } }, freeze: '2026-10-06' });
  ok('L9 a split after the freeze is not a change', r.points.filter(p => p.date >= '2026-10-06').every(p => p.frozen === 1000 && p.since === 0 && p.trades === 0), by(r, 'value'));
}
{
  const pts = [['2026-01-01', 100, 100], ['2026-02-01', 150, 100], ['2026-03-01', 260, 200], ['2026-04-01', 270, 200]].map(([date, value, contributed]) => ({ date, value, contributed }));
  const w = PBCore.growthWindow(pts, '2026-01-15', '2026-03-10');
  ok('L10 between two dates: both ends at the value known then', w.points[0].date === '2026-01-15' && w.points.at(-1).date === '2026-03-10' && w.points.at(-1).value === 260 && w.profit === 60, w);
  ok('L11 an end before the start of everything is empty, not a crash', PBCore.growthWindow(pts, null, '2025-01-01').points.length === 0);
  const same = PBCore.growthWindow(pts, '2026-02-01', '2026-02-10');
  ok('L12 no prices between the two dates: flat, two points', same.points.length === 2 && same.profit === 0, same);
}

{
  // Sell 4 of 10 X, then undo it: both lines are what they were before the sale.
  const before = { ...sold, transactions: sold.transactions.filter(t => t.type !== 'sell'), positions: [pos('X', 'US', 10, 100, '2026-10-05'), pos('T', 'US', 10, 60, '2026-10-05')], prices: { 'US:X': { price: 110 }, 'US:T': { price: 60 } }, freeze: '2026-10-07' };
  const after = PBCore.applySale(before.positions, 'X', 'US', 4, null);
  const sale = { ...tx('sell', 'X', 'US', 4, 105, '2026-10-09', { costBasis: 100 }), ...PBCore.soldRecord(before.positions, after, 'X', 'US', null) };
  const u = PBCore.undoSale({ positions: after, transactions: [...before.transactions, sale], contributions: before.contributions, tfsaDeposits: [], rates: null, uid: () => 'u', nowIso: '' }, sale.id);
  const a = run({ ...before, positions: after, transactions: [...before.transactions, sale] }).points, b = run(before).points, c = run({ ...before, positions: u.positions, transactions: u.transactions }).points;
  ok('L13 undoing a sale puts the graph back exactly', u.ok && JSON.stringify(b) === JSON.stringify(c) && JSON.stringify(a) !== JSON.stringify(b), u);
}

console.log('M. Without deposits, the profit is unrealised + realised, whatever the log says was paid');
{
  // Two rand coins logged before a buy kept its currency: R1,800 read as $1,800.
  const zar = { displayCurrency: 'ZAR', sharesOnly: true, fx: { ZAR: bars(Object.fromEntries(DAYS.map(d => [d, 18]))) } };
  const coin = { ...zar, positions: [pos('SOL', 'CRYPTO', 2, 1800, '2026-10-05', { costCurrency: 'ZAR' })], prices: { 'CRYPTO:SOL': { price: 110 } },
    transactions: [tx('buy', 'SOL', 'CRYPTO', 1, 1800, '2026-10-05'), tx('buy', 'SOL', 'CRYPTO', 1, 1800, '2026-10-08')] };
  const profit = o => { const r = run(o); return PBCore.growthWindow(r.points, null, null, r.basis).profit; };
  ok('M1 rand coins logged without their currency', near(profit({ ...coin, history: { 'CRYPTO:SOL': flat(DAYS, 100) } }), 360), profit({ ...coin, history: { 'CRYPTO:SOL': flat(DAYS, 100) } }));
  ok('M2 the same before their price history is in', near(profit(coin), 360), profit(coin));
  const jse = { ...zar, positions: [pos('J', 'JSE', 10, 100, '2026-10-05')], prices: { 'JSE:J': { price: 105 } }, history: { 'JSE:J': flat(DAYS, 100) }, transactions: [tx('buy', 'J', 'JSE', 10, 10000, '2026-10-05')] };
  ok('M3 a buy logged in cents', near(profit(jse), 50), profit(jse));
  const late = { ...jse, transactions: [tx('buy', 'J', 'JSE', 10, 130, '2026-10-05')] };
  ok('M4 a cost corrected on the holding afterwards', near(profit(late), 50), profit(late));
  // Any book, prices in the log off by any amount: always what the two cards say.
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  let worst = 0, n = 0;
  for (let i = 0; i < 400; i++) {
    const list = [], transactions = []; let made = 0; const prices = {}, history = {};
    for (const k of ['A', 'B', 'C']) {
      let held = 0, cost = 0; const base = 50 + rnd() * 100;
      DAYS.slice(0, 5).forEach(day => {
        const p = base * (0.8 + rnd() * 0.4), q = 1 + Math.floor(rnd() * 9);
        if (held > 2 && rnd() < 0.3) { const s = Math.min(held, q); transactions.push(tx('sell', k, 'US', s, p, day, { costBasis: cost })); made += s * (p - cost); held -= s; }
        else if (rnd() < 0.7 || !held) { cost = (held * cost + q * p) / (held + q); held += q; transactions.push(tx('buy', k, 'US', q, p * (rnd() < 0.3 ? 100 : 1) * (0.7 + rnd() * 0.6), day)); }
      });
      const live = base * (0.7 + rnd() * 0.6); prices['US:' + k] = { price: live };
      if (rnd() < 0.7) history['US:' + k] = flat(DAYS, base);
      if (held > 0) { list.push(pos(k, 'US', held, cost, transactions.find(t => t.ticker === k).date)); made += held * (live - cost); }
    }
    n++; worst = Math.max(worst, Math.abs(profit({ sharesOnly: true, positions: list, transactions, prices, history }) - made) / Math.max(1, transactions.reduce((a, t) => a + t.shares * 100, 0)));
  }
  ok(`M5 ${n} random books within 1% of the money that went through them`, worst < 0.01, worst);
}
{
  const rates = { USD: 1, ZAR: 18 }, held = pos('SOL', 'CRYPTO', 2, 1800, '2026-01-05', { costCurrency: 'ZAR' });
  const old = tx('buy', 'SOL', 'CRYPTO', 1, 1750, '2026-01-05'), usd = tx('buy', 'SOL', 'CRYPTO', 1, 101, '2026-02-05');
  const fix = (t, p) => PBCore.fillCoinCurrency(t, p, [], rates);
  ok('M6 an old rand buy gets its currency, a dollar one is left alone', JSON.stringify(fix([old, usd], [held])) === JSON.stringify([{ ...old, currency: 'ZAR' }, usd]), fix([old, usd], [held]));
  const done = fix([old, usd], [held]);
  ok('M7 done once: the second time it hands back the same list', fix(done, [held]) === done && fix([usd], [held])[0] === usd);
  ok('M8 not without proof: no holding, or one that cost dollars', [[], [pos('SOL', 'CRYPTO', 2, 100, '2026-01-05')]].every(p => fix([old], p)[0] === old) && PBCore.fillCoinCurrency([old], [held], [], null)[0] === old);
  const sale = tx('sell', 'SOL', 'CRYPTO', 2, 1900, '2026-03-05', { currency: 'ZAR', soldFrom: held });
  ok('M9 sold out: the row the sale came from is the proof', fix([old, sale], [])[0].currency === 'ZAR');
  const cash = tx('sell', 'BTC', 'CRYPTO', 1, 1000, '2026-01-02', { currency: 'ZAR', costBasis: 900 });
  const again = fix([cash, { ...old, fromSales: 1000 / 18 }], [held])[1];
  ok('M10 "paid with cash from a sale" is worked out again in rand', again.currency === 'ZAR' && near(again.fromSales, 1000), again);
}
{
  // A history that stops, or belongs to something else, must not jump on the last day.
  const o = { positions: [pos('X', 'US', 1, 100, '2026-08-03')], prices: { 'US:X': { price: 160 } } };
  let r = by(run({ ...o, history: { 'US:X': { bars: bars({ '2026-08-03': 100, '2026-08-14': 100 }), splits: [] } }, freeze: '2026-09-14' }));
  ok('M11 a history that stopped runs on to the live price', r['2026-09-14'] > 120 && r['2026-09-14'] < 140 && r['2026-10-14'] === 160, r);
  r = run({ ...o, history: { 'US:X': flat(DAYS, 9000) } });
  ok('M12 a history in another unit is not used, and says so', r.missing.join() === 'US:X' && Math.max(...r.points.map(p => p.value)) === 160, by(r));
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
  globalThis.fetch = async u => { urls.push('gone'); return new Response(JSON.stringify({ chart: { result: null, error: { code: 'Not Found', description: 'No data found, symbol may be delisted' } } }), { status: 200 }); };
  const before = urls.length, gone = await PBData.fetchDailyCloses('OLDCO', 'JSE', '2026-09-25'), asked = urls.length - before;
  await PBData.fetchDailyCloses('OLDCO', 'JSE', '2026-09-25');
  const never = [await PBData.fetchBacktestSeries('OLDCO', 'JSE', '2026-09-25'), await PBData.fetchDailyRates('OLD', '2026-09-25')];
  urls.splice(before);
  globalThis.fetch = async () => new Response('busy', { status: 503 });
  const broken = await PBData.fetchDailyCloses('SLOWCO', 'JSE', '2026-09-25');
  globalThis.fetch = real;
  ok('G4 a share Yahoo does not have: said so, and not asked for twice', gone && gone.none === true && gone.bars.length === 0 && asked <= 2 && never.every(x => x === null), [gone, asked, never]);
  ok('G5 one that did not load is not "gone"', broken === null, broken);
  ok('G1 dated range, never range=max (Yahoo answers that with quarterly prices)', urls.length > 0 && urls.every(u => /period1=\d+/.test(u) && /interval=1d/.test(u) && !/range=max/.test(u)), urls);
  ok('G2 one close per day', d && d.bars.map(b => b.day).join() === '2026-10-05,2026-10-06,2026-10-07', d);
  ok('G3 exchange rates by day; another currency\'s chart is refused', z && z[0].close === 18 && wrong === null, [z, wrong]);
}

console.log('H. The real component');
const src = readFileSync(new URL('../../pb-views.js', import.meta.url), 'utf8');
const code = src.slice(src.indexOf('const CHART_MONTHS'), src.indexOf('// "This share split since you bought it"'))
  + '\n' + src.slice(src.indexOf('function calcNiceStep('), src.indexOf('function calcAxisMoney('));
function render({ range = '1y', feed, loading = false, held = null, more = false, alone = false, custom = null, hidden = false, ...props }) {
  const preset = [range, feed || { history: {}, fx: {} }, loading, held, more, 0, alone, custom]; let n = 0; const calls = [];
  const now = Date.parse('2026-10-14T10:00:00Z');
  class FDate extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }
  const ctx = { Date: FDate, React: { Fragment: 'F', memo: f => f, createElement: (t, p, ...k) => ({ t, p: p || {}, k }) },
    useState: v0 => { const i = n++; return [i < preset.length ? preset[i] : v0, v => calls.push([i, v])]; }, useCallback: f => f, useEffect: () => {}, useRef: v => ({ current: v }), useMemo: f => f(), useContainerWidth: () => [{ current: null }, 340],
    window: { PBApp: { fmtCcy: (v, c) => c + v.toFixed(2), fmtCcySigned: (v, c) => (v < 0 ? '\u2212' : '+') + c + Math.abs(v).toFixed(2) } },
    PBStore: { usePricesMap: () => props.prices, useSetting: () => hidden }, marketCurrency: PBCore.marketCurrency,
    PBCore: { ...PBCore, localDateKey: ms => PBCore.localDateKey(ms == null ? now : ms) }, PBData, CURRENCY_SYMBOLS: { USD: '$', ZAR: 'R' }, out: null };
  vm.createContext(ctx);
  vm.runInContext(code + ';out = PortfolioLineChart;', ctx);
  const tree = ctx.out({ transactions: [], contributions: [], displayCurrency: 'USD', fxRates: { rates: { USD: 1, ZAR: 18 } }, ...props });
  const nodes = [];
  const open = x => Array.isArray(x) ? x.map(open) : !x || !x.t ? x : typeof x.t === 'function' ? open(x.t(x.p)) : { ...x, k: x.k.map(open) };
  const drawn = open(tree);
  const walk = x => { if (Array.isArray(x)) return x.forEach(walk); if (x && x.t) { nodes.push(x); walk(x.k); } };
  walk(drawn);
  const text = x => Array.isArray(x) ? x.map(text).join('') : x == null || typeof x === 'boolean' ? '' : x.t ? text(x.k) : String(x);
  return { nodes, calls, text: text(drawn), cls: c => nodes.filter(x => String(x.p.className || '').split(' ').includes(c)), label: text };
}
const months = []; for (let d = Date.UTC(2025, 9, 1); d < Date.UTC(2026, 9, 14); d += 864e5) { const day = new Date(d).toISOString().slice(0, 10), w = new Date(d).getUTCDay(); if (w && w < 6) months.push({ day, close: 100 + months.length * 0.2 }); }
const book = { positions: [pos('X', 'US', 10, 100, '2025-10-01')], prices: { 'US:X': { price: 160 } }, contributions: [{ id: 'c', amount: 1000, currency: 'USD', date: '2025-10-01' }], feed: { history: { 'US:X': { bars: months, splits: [] } }, fx: {} } };
{
  const v = render({ ...book, range: 'all' });
  ok('H1 headline: profit and percent since the start', /\+USD600\.00\+60\.0%Profit since 1 Oct .25/.test(v.text), v.text);
  const axis = v.cls('growth-axis').map(x => v.label(x));
  ok('H2 dates and round amounts on the axes', axis.includes('2026') && axis.filter(t => /^\$/.test(t)).length >= 3 && axis.length === new Set(axis).size, axis);
  // Placed by date: two days a week apart sit seven times as far apart as neighbours.
  const xs = v.cls('growth-line')[0].p.d.slice(1).split('L').map(s => +s.split(',')[0]);
  const gaps = xs.slice(1).map((x, i) => x - xs[i]);
  ok('H3 weekends take up room on the time axis', near(Math.max(...gaps.slice(0, -1)) / Math.min(...gaps.slice(0, -1)), 3, 0.5), [Math.max(...gaps), Math.min(...gaps)]);
}
{
  const v = render({ ...book, range: '1mo', held: { days: ['2026-09-14'] } });
  const said = v.cls('growth-key').map(v.label);
  ok('H4 touched: the overall profit that day, with the value and the deposits it comes from', /Overall profit on 14 Sep .26/.test(v.text) && said.length === 3
    && near(+said[0].split('USD')[1] - +said[1].split('USD')[1], +said[2].split('USD')[1], 1), said);
  ok('H5 far-off deposits do not flatten the line, and the legend says so', v.cls('growth-line-in').length === 0 && /below view/.test(v.text), v.text);
}
{
  const v = render({ ...book, hidden: true });
  const open = v.nodes.filter(x => x.t !== 'svg' && x.k.some(k => typeof k === 'string' && /USD\d|\$\d/.test(k)) && !/val-blur/.test(x.p.className || ''));
  ok('H6 hidden values: every amount is blurred or dotted, the percent stays', open.length === 0 && /%/.test(v.text) && !/USD/.test(v.nodes.find(x => x.t === 'svg').p['aria-label']), open);
}
{
  const v = render({ ...book, feed: { history: {}, fx: {} } });
  ok('H7 a failed history is named, with a way to try again', /No price history for X/.test(v.text) && v.cls('growth-retry').length === 1, v.text);
  const z = c => render({ ...book, displayCurrency: 'ZAR', feed: { ...book.feed, fx: c } }).text;
  ok('H7b so are missing exchange rates', /Past exchange rates didn't load/.test(z({})) && !/exchange rates/.test(z({ ZAR: bars({ '2025-09-20': 18 }) })));
  const wait = render({ ...book, feed: { history: {}, fx: {} }, loading: true });
  ok('H8 first load holds the skeleton, and says what it is doing', wait.cls('growth-skeleton').length === 1 && wait.cls('load-words').map(wait.label).join() === 'Getting past prices\u2026', wait.cls('load-words').map(wait.label));
  ok('H9 bought today: says when the graph starts', /day after your first purchase/.test(render({ ...book, positions: [pos('X', 'US', 1, 1, '2026-10-14')], contributions: [] }).text));
}
{
  const more = { ...book, positions: [pos('X', 'US', 15, 1700 / 15, '2025-10-01')], contributions: [...book.contributions, { id: 'd', amount: 700, currency: 'USD', date: '2026-09-15' }],
    transactions: [tx('buy', 'X', 'US', 10, 100, '2025-10-01'), tx('buy', 'X', 'US', 5, 140, '2026-09-15')] };
  let v = render({ ...more, range: '3mo', alone: true, more: true });
  ok('H13 without new deposits: its own change, end value, and what the later buys made', /Left alone since 14 Jul .26: USD1600/.test(v.text) && /have made \+USD100\.00/.test(v.text), v.text);
  ok('H14 with the real line behind it', v.cls('growth-line-real').length === 1 && v.cls('growth-line-in').length === 0 && /What really happened/.test(v.text));
  ok('H15 no trades since: says the lines are the same', /both lines are the same/.test(render({ ...book, range: '3mo', alone: true }).text));
  v = render({ ...more, more: true, custom: { from: '2026-09-01', to: '2026-10-01' } });
  ok('H16 picked dates set the period', /Profit, 1 Sep .26 \u2013 1 Oct .26/.test(v.text) && v.nodes.filter(x => x.t === 'input').length === 2, v.text);
  ok('H17 dates the wrong way round: says so and shows everything', /From date before the To date/.test(render({ ...more, more: true, custom: { from: '2026-10-01', to: '2026-09-01' } }).text));
  v = render({ ...more, held: { days: ['2026-10-01', '2026-09-01'], px: [300, 270] } });
  ok('H18 two fingers compare two days, in either order', /Profit, 1 Sep .26 \u2013 1 Oct .26/.test(render({ ...more, held: { days: ['2026-10-01', '2026-09-01'] } }).text) && v.cls('growth-between').length === 1 && v.cls('growth-between')[0].p.width === 30 && !v.cls('growth-done').length, v.text);
  v = render({ ...more, held: { days: ['2026-09-01', '2026-10-01'], kept: true } });
  const moved = v.cls('growth-key').map(x => +v.label(x).replace(/^.*?([+\u2212])USD/, '$1').replace('\u2212', '-'));
  ok('H20 it stays once the fingers are gone, says what each line did, and has a way out', v.cls('growth-done').length === 1 && v.cls('growth-handle').length === 2 && near(moved[0] - moved[1], moved[2], 1) && moved[1] === 700, moved);
  v = render({ ...more, range: '3mo', alone: true, hidden: true });
  const open = v.nodes.filter(x => x.t !== 'svg' && x.k.some(k => typeof k === 'string' && /USD\d|\$\d/.test(k)) && !/val-blur/.test(x.p.className || ''));
  ok('H19 hidden values cover the new figures', open.length === 0 && !/USD/.test(v.nodes.find(x => x.t === 'svg').p['aria-label']), open);
}
{
  // Up, then most of it lost again: the best day is not the last one.
  const up = months.map((b, i) => ({ ...b, close: b.day <= '2026-06-15' ? 100 + i : 130 }));
  const hill = { ...book, prices: { 'US:X': { price: 130 } }, feed: { history: { 'US:X': { bars: up, splits: [] } }, fx: {} } };
  const top = up.filter(b => b.day <= '2026-06-15').at(-1).day, profit = up.find(b => b.day === top).close * 10 - 1000;
  let v = render({ ...hill, more: true });
  const row = v.cls('opt-row').find(x => /highest profit/.test(v.label(x)));
  ok('H21 the highest profit is offered with its day and amount', row && new RegExp('15 Jun .26\\+USD' + Math.round(profit)).test(v.label(row)), row && v.label(row));
  row.p.onClick();
  ok('H22 tapping it goes to that day', v.calls.some(([, x]) => x && x.peak && x.days.join() === top && x.kept), v.calls);
  v = render({ ...hill, range: '1mo', more: true });
  v.cls('opt-row').find(x => /highest profit/.test(v.label(x))).p.onClick();
  ok('H23 and picks a period that has it', v.calls.some(([i, x]) => i === 0 && x === '1y'), v.calls);
  v = render({ ...hill, held: { days: [top], kept: true, peak: true } });
  ok('H24 it says how much more than now', new RegExp('Your highest profit, on 15 Jun .26 \u00b7 USD' + Math.round(profit - 300)).test(v.text), v.text);
  const loss = { ...book, prices: { 'US:X': { price: 60 } }, feed: { history: { 'US:X': { bars: months.map(b => ({ ...b, close: 60 })), splits: [] } }, fx: {} } };
  v = render({ ...loss, more: true });
  ok('H25 never in profit: not offered, and a loss is called a loss', !/highest profit/.test(v.text) && /\u2212USD/.test(v.text) && /Overall loss/.test(v.text), v.text);
  v = render({ ...hill, range: 'ytd' });
  ok('H26 this year', /this year/.test(v.text) && /growth-ranges/.test(JSON.stringify(v.nodes.map(x => x.p.className))) && v.nodes.some(x => x.p['aria-pressed'] === true && v.label(x) === 'YTD'), v.text);
  ok('H27 the closer looks are folded away, and say so when one is on', !/Compare two days/.test(v.text) && /Look closer/.test(v.text) && /Look closerWithout new deposits/.test(render({ ...hill, alone: true }).text));
  ok('H28 5Y only once there are more than five years', !v.nodes.some(x => v.label(x) === '5Y') && render({ ...hill, range: '5y' }).nodes.some(x => v.label(x) === '5Y'));
}
{
  // Yahoo says there is no such share: trying again can't help.
  const none = { bars: [], splits: [], none: true };
  const sold = { ...book, transactions: [tx('buy', 'X', 'US', 10, 100, '2025-10-01'), tx('buy', 'OLD', 'JSE', 10, 5, '2025-11-03'), tx('sell', 'OLD', 'JSE', 10, 6, '2026-02-02')], feed: { history: { ...book.feed.history, 'JSE:OLD': none }, fx: { ZAR: bars({ '2025-09-20': 18 }) } } };
  let v = render(sold);
  ok('H29 a sold share without a history is no warning', !/No price history/.test(v.text) && !v.cls('growth-retry').length, v.text);
  ok('H30 it is mentioned under Look closer', /1 share you sold has no price history any more/.test(render({ ...sold, more: true }).text));
  v = render({ ...book, feed: { history: { 'US:X': none }, fx: {} } });
  ok('H31 one still held is named, without a pointless "Try again"', /No price history for X/.test(v.text) && !v.cls('growth-retry').length, v.text);
}
console.log('T. Fingers on the graph');
{
  const at = (...xs) => xs.map(p => ({ clientX: p[0], clientY: p[1] }));
  function finger(handle) {
    const on = {}, log = []; let now = 0, id = 0; const later = new Map();
    const el = { addEventListener: (t, f) => { on[t] = f; }, removeEventListener: t => { delete on[t]; }, getBoundingClientRect: () => ({ left: 10 }) };
    const ctx = { useRef: v => ({ current: v }), useEffect: f => { ctx.stop = f(); }, clearTimeout: i => later.delete(i), setTimeout: (f, ms) => { later.set(++id, { f, at: now + ms }); return id; },
      requestAnimationFrame: f => { later.set(++id, { f, at: now + 16 }); return id; }, cancelAnimationFrame: i => later.delete(i) };
    vm.createContext(ctx);
    vm.runInContext(src.slice(src.indexOf('function useGraphTouch('), src.indexOf('// Where everything on the growth graph goes')) + ';hook = useGraphTouch;', ctx);
    ctx.hook({ current: el }, true, { grab: x => handle != null && Math.abs(x - handle) < 28, hold: (xs, d) => log.push((d ? 'drag ' : '') + xs.join()), drop: m => log.push('drop ' + m) });
    const send = (type, ...ps) => { let stopped = false; on[type]({ targetTouches: at(...ps), cancelable: true, preventDefault: () => { stopped = true; } }); return stopped; };
    const wait = ms => { now += ms; for (const [i, t] of [...later]) if (t.at <= now) { later.delete(i); t.f(); } };
    return { send, wait, log, on, ctx };
  }
  let f = finger(); f.send('touchstart', [100, 50]);
  const page = [f.send('touchmove', [101, 60]), f.send('touchmove', [140, 90])]; f.wait(200); f.send('touchend');
  ok('T1 up and down scrolls the page, whatever the finger does after', !page.includes(true) && f.log.length === 0, f.log);
  f = finger(); f.send('touchstart', [100, 50]); const side = f.send('touchmove', [108, 51]); f.wait(16); const down = f.send('touchmove', [110, 120]); f.wait(16); f.send('touchend');
  ok('T2 sideways reads the graph, and the page stays still even if it then moves down', side && down && f.log.join(' | ') === '98 | 100 | drop one', f.log);
  f = finger(); f.send('touchstart', [100, 50]); f.wait(130); f.send('touchend');
  ok('T3 resting on a day reads it', f.log.join(' | ') === '90 | drop one', f.log);
  f = finger(); f.send('touchstart', [100, 50]); f.wait(40); f.send('touchend'); f.wait(200);
  ok('T4 a tap is only a tap', f.log.join() === 'drop null', f.log);
  f = finger(); f.send('touchstart', [100, 50]); const two = f.send('touchstart', [100, 50], [200, 50]); f.wait(16);
  const held = f.send('touchmove', [90, 80], [210, 20]); f.wait(16); f.send('touchend', [90, 80]); f.send('touchmove', [60, 80]); f.wait(16); f.send('touchend');
  ok('T5 two fingers: the page stays still, and lifting one first changes nothing', two && held && f.log.join(' | ') === '90,190 | 80,200 | drop pair', f.log);
  f = finger(150); f.send('touchstart', [165, 50]); f.wait(16); f.send('touchmove', [170, 90]); f.wait(16); f.send('touchend');
  ok('T6 an end of a comparison follows one finger at once', f.log.join(' | ') === 'drag 155 | drag 160 | drop drag', f.log);
  f = finger(); f.send('touchstart', [100, 50]); f.send('touchmove', [110, 50]); for (let i = 1; i < 9; i++) f.send('touchmove', [110 + i, 50]); f.wait(16);
  ok('T7 redrawn once a frame, ending where the finger is', f.log.join(' | ') === '100 | 108', f.log);
  f.ctx.stop(); ok('T8 nothing left behind', Object.keys(f.on).length === 0);
  const css = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8');
  // A finger on a line or a dot belongs to that element, and is lost when it is redrawn.
  ok('H10 the box takes the touches, not the drawing in it, and up-down still scrolls', /\.growth-plot \{[^}]*touch-action: pan-y/.test(css) && /\.chart-line-svg \{[^}]*pointer-events: none/.test(css) && /\.growth-marks \{[^}]*pointer-events: none/.test(css));
}
ok('H12 history parsers reject non-positive closes', /!isFinite\(c\) \|\| c <= 0/.test(readFileSync(new URL('../../pb-data.js', import.meta.url), 'utf8')));
ok('H11 the Dashboard hands over the trades', /PortfolioLineChart, \{ positions, transactions,/.test(src));

if (failures) { console.log(`\n${failures} FAILED`); process.exit(1); }
console.log('\nALL PASSED');
