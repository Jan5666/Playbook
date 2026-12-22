// Bug report #3: selling at a profit read as a loss. Pins the rules in
// docs/superpowers/specs/2026-12-22-sale-cash-design.md on the real pb-core kernels.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const PBCore = createRequire(import.meta.url)('../../pb-core.js');
const { saleCashPools, saleCashTotal, saleCashFor, saleCashAsks, tagBuys, buysAfterSales, saleProfits, contribInDisplay, applyCryptoTrades } = PBCore;
let fails = 0;
const ok = (n, c, got) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  got ' + JSON.stringify(got))); };
const eq = (n, a, b) => ok(n, JSON.stringify(a) === JSON.stringify(b), a);
const near = (n, a, b) => ok(n, Math.abs(a - b) < 0.01, a);
const rates = { USD: 1, ZAR: 18, GBP: 0.75 };
let id = 0;
const tx = (type, market, ticker, date, shares, price, o = {}) => ({ id: 't' + ++id, type, market, ticker, date, shares, price, createdAt: date + 'T10:00:00Z', ...o });
const overall = (value, txs, contribs, ccy = 'USD') => value + saleCashTotal(saleCashPools(txs, contribs, rates), ccy, rates)
  - contribs.reduce((n, c) => n + contribInDisplay(c, ccy, rates), 0);
const dep = (amount, currency = 'USD', date = '2026-01-01', fxRateAtContrib = null) => ({ amount, currency, date, fxRateAtContrib });

// ── The report: 10 AAPL bought at 195, now 342, half sold ──
const deposits = [dep(1950)];
const bought = [tx('buy', 'US', 'AAPL', '2026-01-02', 10, 195)];
near('no sale: value minus contributions, as before', overall(3420, bought, deposits), 1470);
const sold = [...bought, tx('sell', 'US', 'AAPL', '2026-06-01', 5, 342)];
near('selling half changes nothing (it read -240)', overall(1710, sold, deposits), 1470);
near('selling everything changes nothing', overall(0, [...bought, tx('sell', 'US', 'AAPL', '2026-06-01', 10, 342)], deposits), 1470);
// ── What happens to the cash next ──
const [reb] = tagBuys([tx('buy', 'US', 'MSFT', '2026-06-05', 2, 500)], sold, deposits, rates, () => true);
eq('a buy paid from it records how much', reb.fromSales, 1000);
near('... and the return does not move', overall(1710 + 1000, [...sold, reb], deposits), 1470);
const [fresh] = tagBuys([tx('buy', 'US', 'MSFT', '2026-06-05', 2, 500)], sold, deposits, rates, () => false);
near('new money, logged as a deposit: no change either', overall(2710, [...sold, fresh], [...deposits, dep(1000, 'USD', '2026-06-05')]), 1470);
eq('"new money" is stored as an answer', fresh.fromSales, 0);
near('withdrawing it: no change', overall(1710, sold, [...deposits, dep(-1710, 'USD', '2026-06-05')]), 1470);
near('withdrawing in rand at the rate of the day', overall(1710, sold, [...deposits, dep(-17000, 'ZAR', '2026-06-05', 17)]), 1470);
eq('a withdrawal before the sale does not touch it', saleCashPools(sold, [dep(-500, 'USD', '2026-05-01')], rates), { USD: 1710 });
eq('never below zero', saleCashPools(sold, [dep(-9999, 'USD', '2026-07-01')], rates), { USD: 0 });
// ── Currencies and accounts ──
const mixed = [tx('sell', 'US', 'AAPL', '2026-06-01', 1, 100), tx('sell', 'JSE', 'NPN', '2026-06-01', 1, 900), tx('sell', 'TFSA', 'STX40', '2026-06-01', 10, 100)];
const cashFor = (market, ccy, txs = mixed) => saleCashFor({ transactions: txs, contributions: [], rates, market, ccy, day: '2026-07-01' });
eq('JSE buy: rand first, dollars too, never the TFSA', cashFor('JSE', 'ZAR'), 900 + 1800);
eq('TFSA buy: only the TFSA', cashFor('TFSA', 'ZAR'), 1000);
const [cross] = tagBuys([tx('buy', 'JSE', 'SBK', '2026-06-05', 10, 180)], mixed, [], rates, () => true);
eq('own currency first, then the others, amounts locked', cross.saleCashUsed, { ZAR: 900, USD: 50 });
eq('a later rate cannot change it', saleCashPools([...mixed, cross], [], { USD: 1, ZAR: 30 }).USD, 50);
eq('without rates only the same currency counts', saleCashFor({ transactions: mixed, contributions: [], rates: null, market: 'JSE', ccy: 'ZAR', day: '2026-07-01' }), 900);
const two = tagBuys([tx('buy', 'US', 'B', '2026-06-06', 1, 80), tx('buy', 'US', 'A', '2026-06-05', 1, 60)], [mixed[0]], [], rates, () => true);
eq('a batch is filled oldest first, returned in order', two.map(t => [t.ticker, t.fromSales]), [['B', 40], ['A', 60]]);
eq('scraps are not worth a question', [saleCashAsks(50, 5000), saleCashAsks(0.4, 1), saleCashAsks(500, 5000), saleCashAsks(500, 0)], [false, false, true, false]);
// ── Buys already recorded ──
const past = [...sold, tx('buy', 'US', 'KO', '2026-06-10', 10, 60), tx('buy', 'US', 'OLD', '2026-02-01', 1, 60)];
eq('listed: buys after a sale, not before it', buysAfterSales(past, [], rates).map(b => [b.tx.ticker, b.answered]), [['KO', false]]);
const answered = past.map(t => t.ticker === 'KO' ? tagBuys([t], past.filter(x => x !== t), [], rates, () => true)[0] : t);
eq('answered ones stay listed so they can be changed', buysAfterSales(answered, [], rates).map(b => [b.tx.ticker, b.answered]), [['KO', true]]);
eq('and the cash went down', saleCashPools(answered, [], rates), { USD: 1110 });
// ── Realised profit ──
const one = (txs, pos) => { const p = saleProfits(txs, pos, rates)[0]; return [p.cost, p.profit]; };
const aapl = { ticker: 'AAPL', market: 'US', shares: 5, costBasis: 195 };
eq('stored cost', one([tx('sell', 'US', 'AAPL', '2026-06-01', 5, 342, { costBasis: 195 })], []), [195, 735]);
eq('older sale: cost of what is still held', one([tx('sell', 'US', 'AAPL', '2026-06-01', 5, 342)], [aapl]), [195, 735]);
eq('sold out: from the recorded buys', one([tx('buy', 'US', 'X', '2026-01-01', 5, 100), tx('buy', 'US', 'X', '2026-02-01', 5, 200), tx('sell', 'US', 'X', '2026-06-01', 10, 160)], []), [150, 100]);
eq('bought more since: the average of that day, not today\'s', one([...bought, tx('sell', 'US', 'AAPL', '2026-06-01', 5, 342), tx('buy', 'US', 'AAPL', '2026-07-01', 5, 400)], [{ ...aapl, shares: 10, costBasis: 297.5 }]), [195, 735]);
eq('no record of the buys: unknown, not a guess', one([tx('sell', 'US', 'X', '2026-06-01', 10, 160)], []), [null, null]);
eq('sold before a split that was answered since: unknown', one([tx('sell', 'JSE', 'NPN', '2025-08-01', 1, 5000)], [{ ticker: 'NPN', market: 'JSE', shares: 20, costBasis: 760, splitsSeen: ['2025-10-01'] }]), [null, null]);
eq('untagged crypto buys are not trusted', one([tx('buy', 'CRYPTO', 'BTC', '2026-01-01', 1, 800000), tx('sell', 'CRYPTO', 'BTC', '2026-06-01', 1, 60000)], []), [null, null]);
near('rand cost against a dollar sale', one([tx('sell', 'CRYPTO', 'BTC', '2026-06-01', 1, 60000)], [{ ticker: 'BTC', market: 'CRYPTO', shares: 1, costBasis: 900000, costCurrency: 'ZAR' }])[1], 10000);
const luno = applyCryptoTrades([{ id: 'b', ticker: 'BTC', market: 'CRYPTO', shares: 2, costBasis: 900000, costCurrency: 'ZAR' }], [{ coin: 'BTC', side: 'sell', coins: 1, qty: 1, price: 1000000, date: '2026-06-01' }], { rates, today: '2026-06-01' });
eq('an imported crypto sale stores its cost', luno.transactions[0].costBasis, 900000);
// ── Wiring ──
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
ok('the dashboard adds the cash', read('pb-views.js').includes('totalValue + salesInfo.cash - totalContribDisplay'));
ok('no second copy of the sum', !/totalValue - totalContrib/.test(read('pb-views.js')));
ok('a sale stores what the shares cost', /cost > 0 \? \{ costBasis: cost \}/.test(read('app.js')));
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
