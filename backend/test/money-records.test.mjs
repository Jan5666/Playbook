// Splits, TFSA sale cash, tiny coin balances, dated deposit rates, pasted lines
// (BUG_REPORT #4, #10, #19, #9, #18, #27).   node backend/test/money-records.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import PBCore from '../../pb-core.js';
import PBImport from '../../pb-import.js';
const { parseSplitEvents, pendingSplit, answerSplit, applyPositionEdit, saleCashFor, splitBuy, applySale, contributionsNeedingRate, contribInDisplay, fxRateOnDay } = PBCore;
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const fixture = f => JSON.parse(readFileSync(new URL('./fixtures/splits/' + f, import.meta.url), 'utf8'));
let failures = 0;
const ok = (n, c, got) => { console.log(`${c ? '  ok  ' : ' FAIL '} ${n}${c ? '' : '  - got ' + JSON.stringify(got)}`); if (!c) failures++; };
const eq = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), got);

// ── splits: Yahoo's real Naspers record, bogus 5000:1 of 2023 included ──
const splits = parseSplitEvents(fixture('npn-splits.json'), 'JSE');
eq('only the real split survives', splits, [{ day: '2025-10-01', num: 5, den: 1, ratio: 5 }]);
const npn = { id: 'n', ticker: 'NPN', market: 'JSE', shares: 4, costBasis: 3800, purchaseDate: '2025-06-10', name: 'Naspers' };
const p = pendingSplit(npn, splits, [], '2026-12-22');
eq('4 @ 3800 becomes 20 @ 760', [p.shares, p.costBasis], [20, 760]);
ok('what was paid does not change', p.shares * p.costBasis === npn.shares * npn.costBasis);
const done = answerSplit(npn, p, true);
eq('adjusted, and never offered again', [done.shares, done.costBasis, done.name, pendingSplit(done, splits, [], '2026-12-22')], [20, 760, 'Naspers', null]);
const kept = answerSplit(npn, p, false);
eq('"Already included" changes nothing but the note', [kept.shares, kept.costBasis, pendingSplit(kept, splits, [], '2026-12-22')], [4, 3800, null]);
eq('bought on or after the day: no offer', ['2025-10-01', '2025-11-01'].map(d => pendingSplit({ ...npn, purchaseDate: d }, splits, [], '2026-12-22')), [null, null]);
eq('no purchase date: no guess', pendingSplit({ ...npn, purchaseDate: null }, splits, [], '2026-12-22'), null);
const top = pendingSplit({ ...npn, shares: 14, costBasis: (4 * 3800 + 10 * 700) / 14 }, splits,
  [{ type: 'buy', ticker: 'NPN', market: 'JSE', shares: 10, price: 700, date: '2025-11-03' }], '2026-12-22');
ok('shares bought after the split are left as they are: 4x5 + 10', top.shares === 30 && Math.abs(top.shares * top.costBasis - 22200) < 1e-6, top);
const rev = pendingSplit({ ...npn, shares: 100, costBasis: 2 }, [{ day: '2025-10-01', num: 1, den: 10, ratio: 0.1 }], [], '2026-12-22');
eq('a reverse split', [rev.shares, rev.costBasis], [10, 20]);
eq('a failed request is not "no splits"', parseSplitEvents({ chart: { result: null } }, 'JSE'), null);
const ed = applyPositionEdit([{ ...done }], 'n', { ticker: 'SBK', market: 'JSE', shares: 20, costBasis: 760 }, { fxRates: null, today: '2026-12-22', historicalFx: null });
ok('another ticker on the row forgets the answers', !ed.positions[0].splitsSeen, ed.positions[0]);

// ── TFSA money from a sale ──
const t = (type, date, shares, price, o = {}) => ({ type, market: 'TFSA', ticker: 'STX40', date, shares, price, ...o });
const tfsaCash = (transactions, day) => saleCashFor({ transactions, contributions: [], rates: null, market: 'TFSA', ccy: 'ZAR', day });
eq('no sale, no cash', tfsaCash([t('buy', '2026-05-01', 10, 100)], '2026-06-01'), 0);
const log = [t('buy', '2026-05-01', 100, 100), t('sell', '2026-06-01', 50, 120)];
eq('a sale frees its proceeds', tfsaCash(log, '2026-06-02'), 6000);
eq('not for a buy dated before it', tfsaCash(log, '2026-05-20'), 0);
eq('unspent money is still there after a year', tfsaCash(log, '2027-06-02'), 6000);
eq('used cash is used once', tfsaCash([...log, t('buy', '2026-06-03', 40, 100, { fromSales: 4000 })], '2026-06-04'), 2000);
eq('other accounts\' sales do not count', tfsaCash([{ ...log[1], market: 'JSE' }], '2026-06-02'), 0);
eq('split: all, part, none', [splitBuy(4000, 6000), splitBuy(8000, 6000), splitBuy(4000, 0)],
  [{ fromSales: 4000, deposit: 0 }, { fromSales: 6000, deposit: 2000 }, { fromSales: 0, deposit: 4000 }]);

// ── a coin remainder is money, a share remainder is noise ──
const h = (market, shares) => [{ id: 'x', ticker: 'X', market, shares, costBasis: 1 }];
ok('0.00008 BTC stays', Math.abs(applySale(h('CRYPTO', 0.00058), 'X', 'CRYPTO', 0.0005, null)[0].shares - 0.00008) < 1e-12);
eq('selling all of a coin closes it, float noise included', applySale(h('CRYPTO', 0.1 + 0.2), 'X', 'CRYPTO', 0.3, null), []);
eq('0.00008 of a share still closes the holding', applySale(h('US', 1.00008), 'X', 'US', 1, null), []);

// ── deposits ──
const c = (o) => ({ id: 'c', amount: 18000, currency: 'ZAR', date: '2021-06-01', fxRateAtContrib: null, ...o });
eq('which deposits still need their day\'s rate', [c(), c({ usdLanded: 1000 }), c({ fxRateAtContrib: 14 }), c({ currency: 'USD' }), c({ date: '2026-12-22' })]
  .map(x => contributionsNeedingRate([x], '2026-12-22').length), [1, 0, 0, 0, 0]);
const zar = fixture('usdzar-2021-06.json');
ok('the day\'s own rate, and Friday\'s for a Sunday', Math.abs(fxRateOnDay(zar, '2021-06-01', 'ZAR') - 13.7073) < 1e-3 && Math.abs(fxRateOnDay(zar, '2021-05-30', 'ZAR') - 13.7565) < 1e-3);
eq('another pair is refused', fxRateOnDay(zar, '2021-06-01', 'GBP'), null);
ok('rand in rand is untouched by any rate', contribInDisplay(c({ fxRateAtContrib: 13.7 }), 'ZAR', { ZAR: 18 }) === 18000);

// ── pasted lines ──
const app = read('app.js');
const from = app.indexOf('function parseFlexibleDate('), to = app.indexOf('async function parseCashFlowFile(');
const ctx = vm.createContext({ ...PBImport, parseDecimal: PBCore.parseDecimal, PBCore, PBImport, window: {}, console });
const start = Math.min(...['function mkDate(', 'const mkDate ='].map(s => app.indexOf(s)).filter(i => i > 0), from);
vm.runInContext(app.slice(start, to) + '\nglobalThis.__p = parseCashFlowsFromText;', ctx);
const flows = ctx.__p('Date, Amount\n2026-01-15, 1000, deposit\n15/03/2024 R2,500.00 deposit\nsomething 42\n2026-02-20, 500, withdrawal');
eq('three rows read, single spaces included', flows.map(x => [x.date, Math.abs(x.amount)]), [['2026-01-15', 1000], ['2024-03-15', 2500], ['2026-02-20', 500]]);
eq('the unread line is reported, the heading is not', [...flows.skipped], ['something 42']);
const paste = (s) => { const ls = s.split('\n'), d = PBImport.detectDelimiter ? PBImport.detectDelimiter(ls) : null;
  return PBImport.rowsToHoldings(ls.map(l => PBImport.splitLine(l, d))).map(x => [x.query, x.shares, x.costBasis]); };
eq('a semicolon line among comma lines', PBImport.splitLine('Vodacom; 200; 110,50', ','), ['Vodacom', '200', '110,50']);
eq('a thousands comma', paste('Coca-Cola, 1,234, 60.5'), [['Coca-Cola', 1234, 60.5]]);
eq('...but not when it would eat a figure', paste('Apple, 10,150'), [['Apple', 10, 150]]);
eq('tight commas are cells', paste('AAPL,10,150'), [['AAPL', 10, 150]]);
eq('a Total row is not a holding, TotalEnergies is', paste('TotalEnergies, 5, 60\nTotal, 5, 300'), [['TotalEnergies', 5, 60]]);

console.log(failures ? `\n${failures} FAILED` : '\nAll passed');
process.exit(failures ? 1 : 0);
