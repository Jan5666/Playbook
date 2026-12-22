// Undoing a buy recorded by mistake (what bug report #37 left open). It must leave the book
// as if it was never recorded, and must not take shares off a holding the user already put
// right by hand. Runs the real pb-core kernels in the order app.js uses them.
//   node backend/test/undo-buy.test.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const PBCore = createRequire(import.meta.url)('../../pb-core.js');
const { applySale, soldRecord, averageCost, mergeTopUp, undoSale, undoBuy, boughtRecord, tagBuys, splitBuy, saleCashPools, applyCryptoTrades } = PBCore;
let fails = 0;
const ok = (n, c, got) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  got ' + JSON.stringify(got))); };
const eq = (n, a, b) => ok(n, JSON.stringify(a) === JSON.stringify(b), a);
const near = (a, b) => Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(b));
const rates = { USD: 1, ZAR: 18 };
let id = 0;
const uid = () => 'n' + ++id;
const book = (positions = []) => ({ positions, transactions: [], contributions: [], tfsaDeposits: [], rates, uid, nowIso: '2026-12-22T10:00:00Z' });
const hold = o => ({ id: 'h1', ticker: 'NPN', market: 'JSE', shares: 10, costBasis: 100, notes: 'long term', addedAt: 'x', purchaseDate: '2026-01-05', fxRateAtCost: 18.2, fxBase: 'USD', ...o });
// `old` = recorded before the app stored what a trade changed.
function buy(b, ticker, market, shares, price, date, { old, answer, notes = '', rate = 18, ...o } = {}) {
  const ex = b.positions.find(p => p.ticker === ticker && p.market === market), ccy = o.currency || PBCore.marketCurrency(market);
  const row = ex ? { ...ex, ...mergeTopUp(ex, shares, price, ccy, rate, b.rates), notes: notes ? (ex.notes ? ex.notes + '; ' + notes : notes) : ex.notes }
    : hold({ id: uid(), ticker, market, shares, costBasis: price, purchaseDate: date, notes, fxRateAtCost: rate, ...(o.currency ? { costCurrency: o.currency } : {}) });
  b.positions = ex ? b.positions.map(p => p === ex ? row : p) : [...b.positions, row];
  const [tx] = tagBuys([{ id: uid(), type: 'buy', ticker, market, shares, price, date, notes, ...o, ...(old ? {} : { boughtInto: boughtRecord(ex, row, shares, ccy) }) }], b.transactions, b.contributions, b.rates, () => answer);
  b.transactions = [...b.transactions, tx];
  const paid = splitBuy(shares * price, tx.fromSales);
  if (market === 'TFSA' && paid.deposit > 0) b.tfsaDeposits = [...b.tfsaDeposits, { id: uid(), amount: paid.deposit, date, source: 'purchase', ticker, ...(old ? {} : { buyId: tx.id }) }];
  return tx.id;
}
function sell(b, ticker, market, shares, price, date, old) {
  const after = applySale(b.positions, ticker, market, shares, b.rates), cost = averageCost(b.positions, ticker, market, b.rates);
  const tx = { id: uid(), type: 'sell', ticker, market, shares, price, date, ...(old ? {} : { costBasis: cost, ...soldRecord(b.positions, after, ticker, market, b.rates) }) };
  b.positions = after; b.transactions = [...b.transactions, tx];
  return tx.id;
}
const undo = (b, bid, choice, more) => { const r = undoBuy({ ...b, ...more }, bid, choice); if (r.ok) { b.positions = r.positions; b.transactions = r.transactions; b.tfsaDeposits = r.tfsaDeposits; } return r; };
const unsell = (b, sid) => { const r = undoSale(b, sid); b.positions = r.positions; b.transactions = r.transactions; };

// ── The plain cases ──
let b = book([hold()]), was = JSON.stringify(b), t = buy(b, 'NPN', 'JSE', 5, 130, '2026-12-20', { notes: 'oops', rate: 17 });
eq('topped up', b.positions.map(p => [p.shares, p.costBasis, p.notes]), [[15, 110, 'long term; oops']]);
eq('undone in full', undo(b, t).kind, 'full');
eq('... and the book is exactly as it was: shares, average, note, buying rate', JSON.stringify(b), was);
b = book([hold({ shares: 0.1, costBasis: 333.33 })]); was = JSON.stringify(b); undo(b, buy(b, 'NPN', 'JSE', 0.2, 77.7, '2026-12-20'));
eq('no rounding left behind', JSON.stringify(b), was);
b = book(); was = JSON.stringify(b); undo(b, buy(b, 'NPN', 'JSE', 5, 130, '2026-12-20'));
eq('a buy that started the holding takes it away again', JSON.stringify(b), was);
b = book([hold({ ticker: 'BTC', market: 'CRYPTO', costCurrency: 'ZAR', costBasis: 1800000, shares: 0.5 })]); was = JSON.stringify(b.positions);
t = buy(b, 'BTC', 'CRYPTO', 0.1, 110000, '2026-12-20', { currency: 'USD' }); b.rates = { USD: 1, ZAR: 25 }; undo(b, t);
eq('a dollar buy in a rand coin comes out at the rate it went in at', JSON.stringify(b.positions), was);
eq('an unknown id changes nothing', undoBuy(b, 'nope'), { ok: false, reason: 'gone' });

// ── As if it never happened: random books, buys and sales undone in any order ──
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const run = (events, skip, old) => {
  const k = book(), ids = [];
  events.forEach((e, i) => { ids[i] = skip.includes(i) ? null : e.sell ? sell(k, 'X', 'US', e.q, e.p, e.date, old) : buy(k, 'X', 'US', e.q, e.p, e.date, { old }); });
  return { k, ids };
};
// Is the history still possible without these events (never more sold than held)?
const possible = (events, skip) => { let h = 0; return events.every((e, i) => skip.includes(i) || (h = Math.round((h + (e.sell ? -e.q : e.q)) * 100) / 100) >= 0); };
const costs = k => k.transactions.filter(x => x.type === 'sell').map(x => x.costBasis);
const differs = (k, want, dates) => {
  const g = k.positions, w = want.positions, gc = costs(k), wc = costs(want);
  return g.length !== w.length || g.some((p, i) => !near(p.shares, w[i].shares) || !near(p.costBasis, w[i].costBasis) || (dates && p.purchaseDate !== w[i].purchaseDate))
    || gc.length !== wc.length || gc.some((c, i) => c !== wc[i] && !near(c, wc[i]));
};
for (const old of [false, true]) {
  let bad = null, undone = 0, refused = 0;
  for (let n = 0; n < 5000 && !bad; n++) {
    const events = []; let held = 0;
    for (let i = 0; i < 3 + Math.floor(rnd() * 7); i++) {
      const date = '2026-02-0' + (i + 1);
      if (rnd() < 0.4 && held > 0) { const q = rnd() < 0.3 ? held : Math.max(1, Math.round(held * rnd() * 100)) / 100; held = Math.round((held - q) * 100) / 100; events.push({ sell: true, q, p: 50 + rnd() * 200, date }); }
      else { const q = 1 + Math.floor(rnd() * 20); held += q; events.push({ q, p: 80 + rnd() * 100, date }); }
    }
    const { k, ids } = run(events, [], old), skip = [];
    for (const x of events.map((e, i) => i).sort(() => rnd() - 0.5)) {
      if (events[x].sell) { if (old) continue; unsell(k, ids[x]); skip.push(x); continue; }
      const can = possible(events, [...skip, x]), before = JSON.stringify(k), r = undo(k, ids[x]);
      if (!can) { refused++; if (r.ok || r.reason !== 'sold' || JSON.stringify(k) !== before) bad = { events, skip, x, r }; }
      else { skip.push(x); undone++; if (r.kind !== 'full' && k.positions.length) bad = { events, skip, x, r }; }
      if (!bad && differs(k, run(events, skip, old).k, true)) bad = { events, skip, x, r, g: k.positions, w: run(events, skip, old).k.positions, gc: costs(k), wc: costs(run(events, skip, old).k) };
      if (bad) break;
    }
  }
  ok('random books' + (old ? ', trades recorded before this existed' : ', sales undone in between') + ': as if it never happened, or refused when sold since (' + undone + ' undone, ' + refused + ' refused)', !bad && undone > 5000 && refused > 1000, bad);
}

// ── Already put right by hand ──
b = book([hold()]); t = buy(b, 'NPN', 'JSE', 5, 130, '2026-12-20'); b.positions = [];
let r = undo(b, t);
eq('the holding was deleted: only the entry goes', [r.kind, b.positions.length, b.transactions.length], ['entry', 0, 0]);
b = book(); buy(b, 'NPN', 'JSE', 10, 100, '2026-12-01', { old: true }); t = buy(b, 'NPN', 'JSE', 1000, 100, '2026-12-20', { old: true });
b.positions = b.positions.map(p => ({ ...p, shares: 20 })); r = undo(b, t);
eq('1000 typed for 10 and the holding corrected to 20: it stays 20', [r.kind, b.positions[0].shares, b.transactions.length], ['entry', 20, 1]);
b = book(); buy(b, 'NPN', 'JSE', 10, 100, '2026-12-01'); t = buy(b, 'NPN', 'JSE', 5, 130, '2026-12-20');
b.positions = b.positions.map(p => ({ ...p, shares: 10, costBasis: 100 })); was = JSON.stringify(b);
eq('5 taken off by hand already: asks, and touches nothing', [undo(b, t), JSON.stringify(b) === was], [{ ok: false, reason: 'ask', full: true }, true]);
undo(b, t, 'entry'); eq('... "only the entry"', [b.positions[0].shares, b.transactions.length], [10, 1]);
b = book(); buy(b, 'NPN', 'JSE', 10, 100, '2026-12-01'); b.positions = b.positions.map(p => ({ ...p, shares: 8 }));
t = buy(b, 'NPN', 'JSE', 5, 130, '2026-12-20'); undo(b, t);
eq('an older edit does not make a fresh buy doubtful', [b.positions[0].shares, b.positions[0].costBasis], [8, 100]);
b = book([hold()]); t = buy(b, 'NPN', 'JSE', 5, 130, '2026-12-20'); b.positions = b.positions.map(p => ({ ...p, costBasis: 90 })); undo(b, t);
eq('an average corrected by hand is kept', [b.positions[0].shares, b.positions[0].costBasis], [10, 90]);
ok('... and says so', undoBuy({ ...book([hold({ shares: 15, costBasis: 90 })]), transactions: [{ id: 'z', type: 'buy', ticker: 'NPN', market: 'JSE', shares: 5, price: 130, date: '2026-12-20', boughtInto: { id: 'h1', shares: 10, costBasis: 100 } }] }, 'z').keptAverage === true);
b = book(); buy(b, 'NPN', 'JSE', 10, 100, '2026-01-05', { old: true }); t = buy(b, 'NPN', 'JSE', 5, 160, '2026-02-05', { old: true });
b.positions = b.positions.map(p => ({ ...p, costBasis: 105 })); r = undo(b, t);
eq('an older one too: a wrong price in the log never reaches the average', [r.keptAverage, b.positions[0].shares, b.positions[0].costBasis], [true, 10, 105]);
b = book([hold()]); t = buy(b, 'NPN', 'JSE', 5, 130, '2026-12-10'); b.positions = b.positions.map(p => ({ ...p, shares: 45, splitsSeen: ['2026-12-15'] }));
eq('a split since: never mixed, only the entry can go', [undo(b, t).full, undo(b, t, 'full').full, undo(b, t, 'entry').kind, b.positions[0].shares], [false, false, 'entry', 45]);
b = book([hold()]); t = buy(b, 'NPN', 'JSE', 5, 130, '2026-12-10'); sell(b, 'NPN', 'JSE', 15, 150, '2026-12-12');
eq('sold since: undo the sale first', undo(b, t), { ok: false, reason: 'sold' });
b = book([hold({ ticker: 'BTC', market: 'CRYPTO', costCurrency: 'ZAR', costBasis: 1800000, shares: 0.5 })]);
t = buy(b, 'BTC', 'CRYPTO', 0.1, 1900000, '2026-06-20', { old: true, currency: 'ZAR' }); b.transactions = b.transactions.map(({ currency: _c, ...x }) => x);
eq('an old coin buy with no currency saved is never guessed at', undo(b, t), { ok: false, reason: 'ask', full: false });

// ── Older entries ──
b = book([hold()]); t = buy(b, 'NPN', 'JSE', 5, 130, '2026-12-20', { old: true, notes: 'oops', rate: 17 }); r = undo(b, t);
eq('undone from the prices alone', b.positions.map(p => [p.shares, p.costBasis, p.notes]), [[10, 100, 'long term']]);
eq('... and the buying rate is looked up again', r.needsRate, { id: 'h1', date: '2026-01-05', currency: 'ZAR' });
b = book([hold({ ticker: 'BTC', market: 'CRYPTO', costBasis: 90000, shares: 0.5 })]); b.rates = { USD: 1, ZAR: 17 };
t = buy(b, 'BTC', 'CRYPTO', 0.1, 1700000, '2026-06-20', { old: true, currency: 'ZAR' }); b.rates = { USD: 1, ZAR: 20 }; undo(b, t, null, { dayRates: { USD: 1, ZAR: 17 } });
ok('a rand buy in a dollar coin comes out at the rate of its day', near(b.positions[0].costBasis, 90000), b.positions);

// ── The money around it ──
b = book([hold(), hold({ id: 'h2', ticker: 'SOL' })]); sell(b, 'SOL', 'JSE', 10, 100, '2026-12-01'); t = buy(b, 'NPN', 'JSE', 1, 600, '2026-12-05', { answer: true });
eq('paid from a sale: R400 of it left', saleCashPools(b.transactions, [], rates), { ZAR: 400 }); undo(b, t);
eq('... undone, the whole R1000 is back', saleCashPools(b.transactions, [], rates), { ZAR: 1000 });
for (const old of [false, true]) {
  b = book([hold({ ticker: 'STX40', market: 'TFSA' })]); buy(b, 'STX40', 'TFSA', 1, 300, '2026-12-05', { old }); t = buy(b, 'STX40', 'TFSA', 1, 500, '2026-12-05', { old });
  b.tfsaDeposits.push({ id: 'm', amount: 500, date: '2026-12-05', source: 'manual' }); r = undo(b, t);
  eq('TFSA: its own deposit goes, no other' + (old ? ' (older entry)' : ''), [r.removed.length, b.tfsaDeposits.map(d => [d.amount, d.source])], [1, [[300, 'purchase'], [500, 'manual']]]);
}
b = book(); applyCryptoTrades([], [], {});
let x = applyCryptoTrades([hold({ ticker: 'BTC', market: 'CRYPTO', costCurrency: 'ZAR', costBasis: 1000000, shares: 0.5 })], [{ id: 'o1', coin: 'BTC', side: 'buy', coins: 0.0999, qty: 0.1, fee: 0.0001, price: 1200000, date: '2026-10-01' }], { rates, uid });
b.positions = x.positions; b.transactions = x.transactions; undo(b, x.transactions[0].id);
eq('a Luno buy', b.positions.map(p => [p.shares, p.costBasis]), [[0.5, 1000000]]);

// ── app.js stores the record on every way in, and goes through the kernel ──
const app = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');
ok('add, buy and import store what the buy changed', (app.match(/PBCore\.boughtRecord\(/g) || []).length === 3 && (app.match(/buyId: /g) || []).length === 2);
ok('undo is read-only in the demo book', /undoBuy: guardPreview\(undoBuy\)/.test(app));

console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
