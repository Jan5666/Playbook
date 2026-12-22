// Bug report #37: a sale recorded by mistake could not be taken back. Undoing it must
// leave the book as if it was never recorded. Runs the real pb-core kernels in the order
// app.js uses them (sellPosition / addPosition).
//   node backend/test/undo-sale.test.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const PBCore = createRequire(import.meta.url)('../../pb-core.js');
const { applySale, soldRecord, averageCost, mergeTopUp, undoSale, withSaleCost, tagBuys, splitBuy, saleCashPools, applyCryptoTrades } = PBCore;
let fails = 0;
const ok = (n, c, got) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  got ' + JSON.stringify(got))); };
const eq = (n, a, b) => ok(n, JSON.stringify(a) === JSON.stringify(b), a);
const near = (a, b) => Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(b));
const rates = { USD: 1, ZAR: 18 };
let id = 0;
const uid = () => 'n' + ++id;
const book = (positions = []) => ({ positions, transactions: [], contributions: [], tfsaDeposits: [], rates, uid, nowIso: '2026-12-22T10:00:00Z' });
const hold = o => ({ id: 'h1', ticker: 'NPN', market: 'JSE', shares: 10, costBasis: 100, notes: 'long term', addedAt: 'x', purchaseDate: '2026-01-05', fxRateAtCost: 18.2, fxBase: 'USD', ...o });
function buy(b, ticker, market, shares, price, date, o = {}) {
  const ex = b.positions.find(p => p.ticker === ticker && p.market === market);
  const ccy = o.currency || PBCore.marketCurrency(market);
  b.positions = ex ? b.positions.map(p => p === ex ? { ...p, ...mergeTopUp(ex, shares, price, ccy, 18, b.rates) } : p)
    : [...b.positions, hold({ id: uid(), ticker, market, shares, costBasis: price, purchaseDate: date, notes: '' })];
  const [tx] = tagBuys([{ id: uid(), type: 'buy', ticker, market, shares, price, date, ...o }], b.transactions, b.contributions, b.rates, () => o.answer);
  delete tx.answer;
  b.transactions = [...b.transactions, tx];
  const paid = splitBuy(shares * price, tx.fromSales);
  if (market === 'TFSA' && paid.deposit > 0) b.tfsaDeposits = [...b.tfsaDeposits, { id: uid(), amount: paid.deposit, date, source: 'purchase', ticker }];
  return tx.id;
}
function sell(b, ticker, market, shares, price, date, old) {
  const after = applySale(b.positions, ticker, market, shares, b.rates), cost = averageCost(b.positions, ticker, market, b.rates);
  const tx = { id: uid(), type: 'sell', ticker, market, shares, price, date, ...(old ? {} : { costBasis: cost, ...soldRecord(b.positions, after, ticker, market, b.rates) }) };
  b.positions = after; b.transactions = [...b.transactions, tx];
  return tx.id;
}
const undo = (b, sid) => { const r = undoSale(b, sid); if (r.ok) { b.positions = r.positions; b.transactions = r.transactions; b.tfsaDeposits = [...b.tfsaDeposits, ...r.deposits]; } return r; };

// ── The plain cases ──
let b = book([hold()]), s = sell(b, 'NPN', 'JSE', 4, 150, '2026-12-20');
eq('sold 4 of 10', b.positions[0].shares, 6);
undo(b, s);
eq('part sale undone: the holding is exactly as it was', b.positions, [hold()]);
eq('... the sale is gone, and its cash', [b.transactions, saleCashPools(b.transactions, [], rates)], [[], {}]);
s = sell(b, 'NPN', 'JSE', 10, 150, '2026-12-20');
eq('sold out', b.positions, []);
undo(b, s);
eq('sold out, undone: date, note, name and buying rate all come back', b.positions, [hold()]);
s = sell(b, 'NPN', 'JSE', 9.99995, 150, '2026-12-20'); undo(b, s);
eq('the scrap a sell-out drops comes back too', b.positions[0].shares, 10);
b = book([hold({ ticker: 'BTC', market: 'CRYPTO', costCurrency: 'ZAR', costBasis: 1800000, shares: 0.5 })]);
s = sell(b, 'BTC', 'CRYPTO', 0.5, 110000, '2026-12-20'); b.rates = { USD: 1, ZAR: 19 }; undo(b, s);
eq('a coin costed in rand comes back in rand, whatever the rate did', [b.positions[0].costBasis, b.positions[0].costCurrency], [1800000, 'ZAR']);
eq('an unknown id changes nothing', undoSale(b, 'nope'), { ok: false, reason: 'gone' });
b = book(); const only = buy(b, 'NPN', 'JSE', 1, 100, '2026-12-01');
eq('a buy is not a sale', undoSale(b, only), { ok: false, reason: 'gone' });

// ── As if it never happened: random books ──
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// Record the same events twice, the second time without the sales in `skip`.
const run = (events, skip) => {
  const k = book(), ids = [];
  events.forEach((e, i) => { ids[i] = skip.includes(i) ? null : e.sell ? sell(k, 'X', 'US', e.q, e.p, e.date) : buy(k, 'X', 'US', e.q, e.p, e.date); });
  return { k, ids };
};
const costs = k => k.transactions.filter(t => t.type === 'sell').map(t => t.costBasis);
let bad = null, checked = 0;
for (let n = 0; n < 4000 && !bad; n++) {
  const events = [{ q: 10, p: 100, date: '2026-01-01' }];
  let held = 10;
  for (let i = 0; i < 2 + Math.floor(rnd() * 7); i++) {
    const date = '2026-02-0' + (i + 1);
    if (rnd() < 0.5 && held > 0) { const q = rnd() < 0.4 ? held : Math.max(1, Math.round(held * rnd() * 100)) / 100; held = Math.round((held - q) * 100) / 100; events.push({ sell: true, q, p: 50 + rnd() * 200, date }); }
    else { const q = 1 + Math.floor(rnd() * 20); held += q; events.push({ q, p: 10 + rnd() * 300, date }); }
  }
  const sales = events.map((e, i) => e.sell ? i : -1).filter(i => i >= 0).sort(() => rnd() - 0.5);
  const { k, ids } = run(events, []);
  sales.forEach((x, d) => {
    if (bad) return;
    undo(k, ids[x]);
    const want = run(events, sales.slice(0, d + 1)).k, g = k.positions, w = want.positions, gc = costs(k), wc = costs(want);
    checked++;
    if (g.length !== w.length || g.some((p, i) => !near(p.shares, w[i].shares) || !near(p.costBasis, w[i].costBasis) || p.purchaseDate !== w[i].purchaseDate)
      || gc.length !== wc.length || gc.some((c, i) => !near(c, wc[i]))) bad = { events, undone: sales.slice(0, d + 1), g, w, gc, wc };
  });
}
ok('random books, any order: after each undo, the holding and every other sale are as if it never happened (' + checked + ')', !bad && checked > 5000, bad);

// ── After the sale ──
b = book([hold()]); s = sell(b, 'NPN', 'JSE', 4, 150, '2026-12-20');
b.positions = b.positions.map(p => ({ ...p, costBasis: 90 })); undo(b, s);
eq('a cost corrected since the sale is kept', [b.positions[0].shares, b.positions[0].costBasis], [10, 90]);
b = book([hold()]); s = sell(b, 'NPN', 'JSE', 10, 150, '2026-12-20');
b.transactions = b.transactions.map(t => withSaleCost(t, 80, rates)); undo(b, s);
eq('so is one corrected under Sales and cash', b.positions[0].costBasis, 80);
b = book([hold()]); s = sell(b, 'NPN', 'JSE', 4, 150, '2026-12-20');
b.positions = b.positions.map(p => ({ ...p, ticker: 'PRX' })); undo(b, s);
eq('the holding was pointed at another share: one holding, not two', b.positions.map(p => [p.ticker, p.shares]), [['PRX', 10]]);
b = book([hold()]); s = sell(b, 'NPN', 'JSE', 4, 150, '2026-12-10');
b.positions = b.positions.map(p => ({ ...p, shares: 30, splitsSeen: ['2026-12-15'] }));
eq('a split since: refused, never mixed', undoSale(b, s), { ok: false, reason: 'split' });
b = book([hold({ splitsSeen: ['2026-12-15'] })]); s = sell(b, 'NPN', 'JSE', 4, 150, '2026-12-10');
ok('a split answered before the sale was logged is fine', undo(b, s).ok);

b = book([hold({ market: 'US', fxRateAtCost: 1 }), hold({ id: 'h2' })]); s = sell(b, 'NPN', 'JSE', 10, 150, '2026-12-01'); buy(b, 'NPN', 'JSE', 10, 200, '2026-12-05'); b.positions[1].fxRateAtCost = 19; undo(b, s);
eq('sold out, bought again, undone: one holding with its first date and note, newest rate', b.positions.slice(1).map(p => [p.id, p.shares, p.costBasis, p.purchaseDate, p.notes, p.fxRateAtCost]), [['h2', 20, 150, '2026-01-05', 'long term', 19]]);

// ── Sales recorded before the app stored what was sold ──
b = book(); buy(b, 'NPN', 'JSE', 10, 100, '2026-01-05'); s = sell(b, 'NPN', 'JSE', 10, 150, '2026-12-20', true);
let r = undo(b, s);
eq('sold out: rebuilt from the recorded buys', b.positions.map(p => [p.shares, p.costBasis, p.purchaseDate]), [[10, 100, '2026-01-05']]);
eq('... and the buying rate is asked for', r.needsRate, { id: b.positions[0].id, date: '2026-01-05', currency: 'ZAR' });
b = book([hold()]); s = sell(b, 'NPN', 'JSE', 4, 150, '2026-12-20', true); undo(b, s);
eq('part sale: back to 10 at the same cost', b.positions, [hold()]);
b = book([hold()]); s = sell(b, 'NPN', 'JSE', 10, 150, '2026-12-20', true);
const was = JSON.stringify(b);
eq('nobody knows what it cost: refused', undoSale(b, s), { ok: false, reason: 'cost' });
eq('... and nothing was touched', JSON.stringify(b), was);
b.transactions = b.transactions.map(t => withSaleCost(t, 100, rates));
ok('... until the cost is filled in', undo(b, s).ok && b.positions[0].costBasis === 100, b.positions);

// ── Buys that said they used the money ──
b = book([hold()]); s = sell(b, 'NPN', 'JSE', 10, 100, '2026-12-01');
buy(b, 'SHP', 'JSE', 1, 600, '2026-12-05', { answer: true }); undo(b, s);
eq('the buy is no longer paid for by a sale that never was', b.transactions.map(t => t.fromSales), [undefined]);
b = book([hold(), hold({ id: 'h2', ticker: 'SOL' })]);
s = sell(b, 'NPN', 'JSE', 10, 100, '2026-12-01'); sell(b, 'SOL', 'JSE', 10, 50, '2026-12-01');
buy(b, 'SHP', 'JSE', 1, 600, '2026-12-05', { answer: true }); buy(b, 'CPI', 'JSE', 1, 400, '2026-12-06', { answer: true }); undo(b, s);
eq('another sale still covers part: the oldest buy keeps it', b.transactions.filter(t => t.type === 'buy').map(t => t.fromSales), [500, undefined]);
b = book([hold(), hold({ id: 'h2', ticker: 'SOL' })]);
sell(b, 'SOL', 'JSE', 10, 100, '2026-11-01'); buy(b, 'SHP', 'JSE', 1, 600, '2026-11-05', { answer: true });
b.contributions = [{ amount: -1000, currency: 'ZAR', date: '2026-11-10' }];
s = sell(b, 'NPN', 'JSE', 1, 100, '2026-12-01'); undo(b, s);
eq('a buy paid from a different sale is left alone', b.transactions.find(t => t.type === 'buy').fromSales, 600);
b = book([hold({ ticker: 'STX40', market: 'TFSA' })]); s = sell(b, 'STX40', 'TFSA', 10, 100, '2026-12-01');
buy(b, 'STXNDQ', 'TFSA', 1, 1500, '2026-12-05', { answer: true });
eq('TFSA: only the new R500 was logged as a deposit', b.tfsaDeposits.map(d => d.amount), [500]);
undo(b, s);
eq('... undone, the whole R1500 counts against the limit', b.tfsaDeposits.map(d => d.amount), [500, 1000]);
b = book([hold({ ticker: 'STX40', market: 'TFSA' })]); s = sell(b, 'STX40', 'TFSA', 10, 100, '2026-12-01');
const late = buy(b, 'STXNDQ', 'TFSA', 1, 1500, '2026-12-05');
b.transactions = b.transactions.map(t => t.id === late ? tagBuys([t], b.transactions.filter(x => x !== t), [], rates, () => true)[0] : t);
undo(b, s);
eq('answered afterwards: the log was already right', b.tfsaDeposits.map(d => d.amount), [1500]);

// ── Luno ──
const luno = (b, trades) => { const x = applyCryptoTrades(b.positions, trades, { rates, uid, nowIso: 'now', today: '2026-12-22' }); b.positions = x.positions; b.transactions = [...b.transactions, ...x.transactions]; };
b = book(); luno(b, [{ id: 'o1', coin: 'BTC', side: 'buy', coins: 0.5, qty: 0.5, price: 1000000, date: '2026-10-01' }]);
const first = JSON.stringify(b);
luno(b, [{ id: 'o2', coin: 'BTC', side: 'sell', coins: 0.101, qty: 0.1, fee: 0.001, price: 1100000, date: '2026-11-01' }]);
const lunoSale = b.transactions[1]; undo(b, lunoSale.id);
eq('a Luno sale gives back the coin fee as well', JSON.stringify(b), first);
b.positions = b.positions.map(p => ({ ...p, shares: 0.399 }));
const { soldFrom: _s, removed: _r, ...before } = lunoSale; b.transactions = [...b.transactions, before]; undo(b, before.id);
eq('... an older one too, from its note', b.positions[0].shares, 0.5);
luno(b, [{ id: 'f1', coin: 'BTC', side: 'fee', coins: 0.001, date: '2026-11-01' }]); undo(b, b.transactions[1].id);
eq('a fee line can be undone', [b.positions[0].shares, b.transactions.length], [0.5, 1]);

// ── app.js stores the record and goes through the kernel ──
const app = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');
ok('sellPosition stores what was sold', /PBCore\.soldRecord\(/.test(app) && /\.\.\.sold,/.test(app));
ok('undo is read-only in the demo book', /undoSale: guardPreview\(undoSale\)/.test(app));

console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
