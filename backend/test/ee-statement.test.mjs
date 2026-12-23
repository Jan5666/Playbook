// Easy Equities reports (trading statement and transaction history): PBImport.parseEeStatement -> buildEeBook -> matchEeListing ->
// planEeImport, and what PBCore then makes of the records.
//   node backend/test/ee-statement.test.mjs
// Rules and reasons: docs/superpowers/specs/2026-12-22-ee-statement-import-design.md
// EVERY company, amount and number in here is invented. The repo is public: never paste rows of a
// real statement into it.
process.env.TZ = 'Africa/Johannesburg';
import { readFileSync } from 'node:fs';
import PBCore from '../../pb-core.js';
import PBImport from '../../pb-import.js';
const { parseEeStatement, eeForAccount, buildEeBook, eeListings, eeAfterMatch, eeSearchName, eePriceFit, eeFreeCloses, matchEeListing, planEeImport } = PBImport;

let failures = 0;
const ok = (n, c, got) => { console.log(`${c ? '  ok  ' : ' FAIL '} ${n}${c ? '' : '  — got ' + JSON.stringify(got)}`); if (!c) failures++; };
const near = (a, b, e = 0.005) => typeof a === 'number' && Math.abs(a - b) < e;
const text = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');

// ── A statement writer, in the layout of the real file ──
const cash = (day, line, kind, amount) => ({ day, line, kind, amount });
const trade = (ref, day, name, side, shares, cents, fee = 0) => ({ ref, day, name, side, shares, cents, fee });
const corp = (ref, day, code, name, side, shares, cents, kind) => ({ ref, day, code, name, side, shares, cents, kind, corporate: true });
const dmy = d => d.split('-').reverse().join('/');
const at = (o) => { const r = []; Object.keys(o).forEach(i => { r[i] = o[i]; }); return Array.from(r, x => x === undefined ? null : x); };
function statement(account, events, from, to) {
  const open = {}, ledger = [], trades = [];
  let bal = 0, opening = 0;
  const put = (day, line, kind, amount) => {
    bal = Math.round((bal + amount) * 100) / 100;
    if (day >= from && day <= to) ledger.push(at({ 1: day + 'T00:00:00', 4: line, 17: kind, 22: amount < 0 ? amount : 0, 26: amount > 0 ? amount : 0, 28: bal }));
    if (day < from) opening = bal;
  };
  events.filter(e => e.day <= to).forEach(e => {
    if (!e.name) { put(e.day, e.line, e.kind, e.amount); return; }
    const sign = e.side === 'buy' ? 1 : -1;
    open[e.name] = Math.round(((open[e.name] || 0) + sign * e.shares) * 1e8) / 1e8;
    if (e.corporate) put(e.day, `Corporate Action ${e.code} ${sign * e.shares} @ ${e.cents}`, e.kind, 0);
    else {
      put(e.day, ` ${e.side === 'buy' ? 'Buy' : 'Sell'} ${e.name} ${e.shares.toFixed(4)} @ ${e.cents}.00`, 'Margin Movement', -sign * e.shares * e.cents / 100);
      if (e.fee) put(e.day, `${e.ref}: Broker Commission ${e.name} @ 0.25%`, 'Market Makers Profit Margin', -e.fee);
      (e.also || []).forEach(([line, amount]) => put(e.day, line, 'Securities Transfer Tax', amount));
    }
    if (e.day >= from) trades.push(at({ 1: e.ref, 3: dmy(e.day), 7: e.corporate ? 'NO_PREVIOUS_ACTION' : 'CONVERT_ORDER', 11: e.name, 19: e.side === 'buy' ? 'Buy' : 'Sell', 21: e.shares, 23: e.cents }));
  });
  const edge = (day, w, b) => at({ 1: day + 'T00:00:00', 4: 'Account Balance ' + w, 17: 'Account Balance ' + w, 22: 0, 26: b, 28: b });
  return [at({ 2: 'User ID:', 6: 1234567 }), at({ 2: 'Client:', 6: 'A Person' }), at({ 2: 'Trading Currency:', 6: account === 'TFSA' ? 'TFSA' : 'EasyEquities ' + account }),
    at({ 2: 'Trading Period:', 6: dmy(from) + ' to ' + dmy(to) }), at({ 1: 'ACCOUNT SUMMARY' }), at({ 1: 'Description', 8: 'Balance' }), at({ 1: 'Bank Deposit', 8: 1200 }),
    at({ 1: 'NETT EQUITY' }), at({ 1: 'OPEN POSITIONS' }), at({ 1: 'Product', 16: 'Shares' }), ...Object.keys(open).filter(k => open[k] > 1e-7).map(k => at({ 1: k, 16: open[k] })),
    at({ 1: 'FINANCIAL SUMMARY' }), at({ 1: 'Date', 4: 'Description', 17: 'Trust Account Action', 22: 'Debit', 26: 'Credit', 28: 'Balance' }),
    edge(from, 'Brought Foward', opening), ...ledger, edge(to, 'Carried Foward', bal),
    at({ 1: 'TRADE SUMMARY' }), at({ 1: 'Trade ID', 3: 'Trade Date', 7: 'Action', 11: 'Product', 19: 'Buy/Sell', 21: 'Shares', 23: 'Price' }), ...trades];
}
const FROM = '2024-01-01', TO = '2024-12-31';
const ZAR = [
  cash('2024-01-08', 'EE-1', 'Bank Deposit', 1000),
  trade(101, '2024-01-09', 'Alpha Mining Limited', 'buy', 10, 5000, 2.5),                    // cash 497.50
  trade(102, '2024-03-01', 'Beta Foods Limited', 'buy', 20, 2000, 2),                         // 95.50
  corp(103, '2024-06-03', 'ALM', 'Alpha Mining Limited', 'buy', 10, 0, 'Stock Split'),        // 2-for-1
  trade(104, '2024-08-01', 'Beta Foods Limited', 'sell', 10, 3000, 1.5),                      // 394.00, 300 of it from the sale
  cash('2024-08-02', 'EE-1', 'Bank Deposit', 200),                                            // 594.00
  trade(105, '2024-08-05', 'Alpha Mining Limited', 'buy', 10, 3000, 1.5),                     // 292.50
  cash('2024-08-06', 'Inter-account transfer', 'Inter Trust Account Transfer Out', -100),     // 192.50
  cash('2024-08-07', 'Transfer into 3', 'Forex Transfer Out', -180),                          // 12.50
  cash('2024-08-08', 'Withdrawal', 'Automated Withdrawal', -10),                              // 2.50
  corp(106, '2024-09-02', 'BFO', 'Beta Foods Limited', 'sell', 10, 2000, 'Name Change'),
  corp(107, '2024-09-02', 'BFG', 'Beta Foods Group Limited', 'buy', 10, 2000, 'Name Change'),
  cash('2024-09-10', 'Alpha Mining Limited-Dividends @100', 'Dividends', 30),
  cash('2024-09-10', 'ALM-Dividend Withholding Tax  @20%', 'Dividends Witholding Tax', -6),   // 26.50
];
const TFSA = [
  cash('2024-08-06', 'Inter-account transfer', 'Inter Trust Account Transfer In TFSA', 100),
  cash('2024-08-06', 'Instant Deposit', 'Payments Gateway Deposit', 1020),
  cash('2024-08-06', 'Instant Deposit Fee', 'Gateway Transaction Fee', -17.4),
  cash('2024-08-06', 'VAT on Instant Deposit Fee', 'VAT on Gateway Transaction Fee', -2.61),  // 1099.99
  trade(201, '2024-08-07', 'Gamma Top 40 ETF', 'buy', 10, 5000, 1),                           // 598.99
  trade(202, '2024-08-08', 'Gamma Top 40 ETF', 'buy', 11, 5000, 0.99),                        // 48.00
];
const USD = [
  cash('2024-08-07', 'Forex Transfer  @ 18.000000', 'Forex Transfer In', 10),
  trade(301, '2024-08-08', 'Delta Corp-Cl A', 'buy', 0.05, 18000, 0.5),                       // 0.50
];
const read = (list, from = FROM, to = TO) => list.map(([a, e]) => parseEeStatement(statement(a, e, from, to)));
const ALL = [['ZAR', ZAR], ['TFSA', TFSA], ['USD', USD]];
const TO_TICKER = { 'JSE|Alpha Mining Limited': 'ALM', 'JSE|Beta Foods Group Limited': 'BFG', 'JSE|Beta Foods Limited': 'BFG', 'TFSA|Gamma Top 40 ETF': 'GMT', 'US|Delta Corp-Cl A': 'DLT' };
const listings = Object.fromEntries(Object.entries(TO_TICKER).map(([k, ticker]) => [k, { ticker, name: ticker + ' name' }]));
const rates = { USD: 1, ZAR: 20 };
const daily = { ZAR: [{ day: '2023-12-01', close: 18 }] };   // R18 to the dollar all year
let ids = 0;
const plan = (statements, x = {}) => planEeImport({ book: buildEeBook(statements, x.pools), listings, daily, rates, holdings: 'reports', today: '2025-01-05', nowIso: '2025-01-05T08:00:00Z', uid: () => 'n' + ++ids, ...x });
const pos = (p, t) => p.positions.find(x => x.ticker === t);
const lists = p => ({ positions: p.positions, transactions: p.transactions, contributions: p.contributions, tfsaDeposits: p.tfsaDeposits, moneyLines: p.moneyLines });

console.log('A. Reading the file');
{
  const [z] = read([['ZAR', ZAR]]);
  ok('A1 anything else is not a statement', parseEeStatement([['Name', 'Shares'], ['Alpha', 10]]) === null && parseEeStatement([]) === null && parseEeStatement(null) === null);
  ok('A2 the account, its market and the period', z.account === 'ZAR' && z.market === 'JSE' && z.ccy === 'ZAR' && z.from === FROM && z.to === TO && z.opening === 0 && z.closing === 26.5, z);
  ok('A3 prices are in cents in every account', z.trades[0].price === 50 && read([['USD', USD]])[0].trades[0].price === 180, z.trades[0]);
  ok('A4 full share counts, day first', z.trades[0].day === '2024-01-09' && z.trades[0].shares === 10 && z.open.length === 2, z.open);
  ok('A5 an account the app has no market for says so', parseEeStatement(statement('EUR', [], FROM, TO)).unsupported === 'EasyEquities EUR');
  ok('A6 cash lines that don\'t add up are reported', (() => { const r = statement('ZAR', ZAR, FROM, TO); r.find(x => x[17] === 'Dividends')[26] = 300; return parseEeStatement(r).problems.some(p => p.kind === 'cash'); })());
  const csv = statement('ZAR', ZAR, FROM, TO).map(r => r.map(c => c == null ? '' : typeof c === 'number' && Math.abs(c) >= 1000 ? `"${c.toLocaleString('en-US')}"` : String(c)).join(','));
  const fromCsv = parseEeStatement(csv.map(l => PBImport.splitCsvLine(l, ',')));
  ok('A7 the same file saved as CSV reads the same', JSON.stringify(fromCsv) === JSON.stringify(z), fromCsv && fromCsv.trades[0]);
}

console.log('B. What happened, in order');
{
  const book = buildEeBook(read(ALL)), [z, t, u] = book.accounts, by = ref => book.accounts.flatMap(a => a.trades).find(x => x.ref === String(ref));
  ok('B1 no problems', book.problems.length === 0, book.problems);
  ok('B2 a split: earlier buys in today\'s share count, no buy of its own', by(101).shares === 20 && by(101).price === 25 && by(101).splitDay === '2024-06-03' && !by(103) && z.splits['Alpha Mining Limited'][0].ratio === 2, by(101));
  ok('B3 a buy after it is left alone', by(105).shares === 10 && !by(105).splitDay);
  ok('B4 a new name is the same holding, with no sale', !by(106) && !by(107) && by(102).name === 'Beta Foods Group Limited' && by(104).name === 'Beta Foods Group Limited');
  ok('B5 the statement gives some of the codes', z.st.codes['Alpha Mining Limited'] === 'ALM', z.st.codes);
  ok('B6 deposited money is used before sale money', by(101).fromSales === 0 && by(105).fromSales === 7.5, [by(101).fromSales, by(105).fromSales]);
  ok('B7 sale money is followed into another account', by(201).fromSales === 0 && by(202).fromSales === 52 && near(by(202).saleCashUsed.ZAR, 52), by(202));
  ok('B8 ...and into another currency, with the fee on top', by(301).fromSales === 9 && near(by(301).saleCashUsed.ZAR, 171), by(301));
  ok('B9 only money from outside is a deposit', JSON.stringify(book.deposits.map(d => [d.day, d.amount])) === '[["2024-01-08",1000],["2024-08-02",200],["2024-08-08",-10]]', book.deposits);
  ok('B10 a withdrawal knows how much of it was sale money', near(book.deposits[2].saleCashUsed.ZAR, 10));
  ok('B11 TFSA deposits: after the fee, and moved money marked', JSON.stringify(book.tfsa.map(d => [d.amount, d.moved])) === '[[100,true],[999.99,false]]', book.tfsa);
  ok('B12 dividends, tax and fees are added up', near(book.totals.ZAR.income, 30) && near(book.totals.ZAR.tax, 6) && near(book.totals.ZAR.fees, 7.5) && near(book.totals.TFSA.fees, 22), book.totals);
  ok('B13 sale money left is never more than the cash there is', near(z.saleCash, 2.5) && near(t.saleCash, 48) && near(u.saleCash, 0.5), [z.saleCash, t.saleCash, u.saleCash]);
}
{
  const E = [cash('2024-01-08', 'EE-1', 'Bank Deposit', 1000), trade(1, '2024-01-09', 'Epsilon Limited', 'buy', 100, 500),
    cash('2024-02-01', 'Reserve funds for Buying Instruction: : 2', 'Value Order Reservation', -400),
    trade(3, '2024-02-02', 'Epsilon Limited', 'sell', 20, 600), trade(4, '2024-02-02', 'Zeta Limited', 'buy', 10, 1000),
    cash('2024-02-05', 'RELEASE Reserved funds for Buying Instruction: 2', 'Value Order Release', 400),
    corp(5, '2024-03-01', 'EPS', 'Epsilon Limited', 'buy', 5, 0, 'Dividend Option'),
    corp(6, '2024-05-01', 'EPS', 'Epsilon Limited', 'sell', 85, 700, 'Acquisitions & Mergers'), corp(7, '2024-05-01', 'ETA', 'Eta Limited', 'buy', 59.5, 1000, 'Acquisitions & Mergers')];
  const book = buildEeBook(read([['ZAR', E]])), by = r => book.accounts[0].trades.find(x => x.ref === String(r));
  ok('B14 cash set aside for an order is still there: the buy used deposits', by(4).fromSales === 0, by(4));
  ok('B15 shares instead of a dividend: a buy at nothing', by(5).side === 'buy' && by(5).price === 0 && by(5).fromSales === undefined, by(5));
  ok('B16 a takeover paid in shares: a sale, and a buy paid with it', by(6).swap === 'Eta Limited' && by(7).swap === 'Epsilon Limited' && by(7).fromSales === 595, [by(6), by(7)]);
}

console.log('C. What goes into the app');
const full = plan(read(ALL));
{
  const p = full;
  ok('C1 holdings, with average cost', p.positions.length === 4 && pos(p, 'ALM').shares === 30 && near(pos(p, 'ALM').costBasis, 800 / 30) && pos(p, 'BFG').shares === 10 && pos(p, 'BFG').costBasis === 20 && pos(p, 'GMT').shares === 21, p.positions);
  ok('C2 first bought, and the rate of the day', pos(p, 'ALM').purchaseDate === '2024-01-09' && near(pos(p, 'ALM').fxRateAtCost, 18) && pos(p, 'DLT').fxRateAtCost === 1, pos(p, 'ALM'));
  ok('C3 the split counts as answered', JSON.stringify(pos(p, 'ALM').splitsSeen) === '["2024-06-03"]' && PBCore.pendingSplit(pos(p, 'ALM'), [{ day: '2024-06-05', ratio: 2 }], p.transactions, '2025-01-05') === null);
  ok('C4 ...but not one months away', PBCore.pendingSplit(pos(p, 'ALM'), [{ day: '2024-11-05', ratio: 2 }], [], '2025-01-05') !== null);
  const pools = PBCore.saleCashPools(p.transactions, p.contributions, rates);
  ok('C5 the app\'s cash from sales is what the accounts still hold', near(pools.ZAR, 2.5 + 48 + 9) && !(pools.TFSA > 0.005), pools);
  ok('C6 no buy is left to ask about', PBCore.buysAfterSales(p.transactions, p.contributions, rates).every(b => b.answered));
  const tf = PBCore.tfsaContributions(p.tfsaDeposits, p.contributions, p.transactions);
  ok('C7 money moved from ZAR to the TFSA is counted once', near(tf.total, 1020) && tf.twice === 0 && p.tfsaDeposits[0].inDeposits === true, tf);
  ok('C7b a card fee was put in too; what the yearly limit counts is without it', near(tf.fees, 20.01) && p.tfsaDeposits.filter(d => d.fee).length === 1 && near(p.tfsaDeposits.find(d => d.fee).amount, 999.99) && near(p.tfsaDeposits.find(d => d.fee).fee, 20.01), p.tfsaDeposits);
  const put = [...p.contributions, ...tf.entries];
  ok('C8 the records add up', PBCore.recordGap({ positions: p.positions, transactions: p.transactions, contributions: put, rates, displayCurrency: 'ZAR' }).level === 'ok');
  const sale = p.transactions.find(t => t.type === 'sell');
  ok('C9 a sale knows its cost', sale.costBasis === 20 && sale.soldFrom.shares === 20 && sale.removed === 10, sale);
  const undone = PBCore.undoSale({ positions: p.positions, transactions: p.transactions, contributions: p.contributions, tfsaDeposits: p.tfsaDeposits, rates }, sale.id);
  const back = undone.positions && undone.positions.find(x => x.ticker === 'BFG');
  ok('C10 ...and can be undone', back && near(back.shares, 20) && near(back.costBasis, 20), undone);
  const T = plan(read([['TFSA', [cash('2024-02-01', 'EE-2', 'Bank Deposit', 500), trade(1, '2024-02-02', 'Gamma Top 40 ETF', 'buy', 10, 5000), trade(2, '2024-03-02', 'Gamma Top 40 ETF', 'sell', 4, 6000), trade(3, '2024-04-02', 'Gamma Top 40 ETF', 'buy', 4, 6000)]]]));
  const tu = PBCore.undoSale({ ...lists(T), rates }, T.transactions[1].id);
  ok('C12 undoing a TFSA sale logs no deposit: the real ones are in already', T.transactions[2].fromSales === 240 && tu.ok && tu.deposits.length === 0 && near(tu.positions[0].shares, 14), tu);
  // Undoing an imported buy leaves what the other trades come to on their own.
  const without = id => { let n = 0, c = 0; p.transactions.filter(t => t.ticker === 'ALM' && t.id !== id).forEach(t => { c = (n * c + t.shares * t.price) / (n + t.shares); n += t.shares; }); return [n, c]; };
  const buys = p.transactions.filter(t => t.ticker === 'ALM');
  ok('C13 a buy can be undone too, also one from before the split', buys.length === 2 && buys.every(t => {
    const u = PBCore.undoBuy({ ...lists(p), rates }, t.id), row = u.ok && u.kind === 'full' && u.positions.find(x => x.ticker === 'ALM'), [n, c] = without(t.id);
    return row && near(row.shares, n) && near(row.costBasis, c) && u.removed.length === 0 && !u.needsRate;
  }), buys.map(t => PBCore.undoBuy({ ...lists(p), rates }, t.id).reason));
  // The growth graph: what is in it must end at the same profit as Overall Return.
  const days = ['2024-01-09', '2024-03-01', '2024-05-31', '2024-06-03', '2024-08-08', '2024-12-31'];
  const flat = (c, splits = []) => ({ bars: days.map(day => ({ day, close: c })), splits });
  const history = { 'JSE:ALM': flat(25, [{ day: '2024-06-05', ratio: 2, status: 'reflected' }]), 'JSE:BFG': flat(20), 'TFSA:GMT': flat(50), 'US:DLT': flat(180) };
  const prices = { 'JSE:ALM': { price: 25 }, 'JSE:BFG': { price: 20 }, 'TFSA:GMT': { price: 50 }, 'US:DLT': { price: 180 } };
  const g = PBCore.growthSeries({ positions: p.positions, transactions: p.transactions, contributions: put, prices, history, fx: { ZAR: daily.ZAR }, displayCurrency: 'ZAR', rates, today: '2025-01-05' });
  const on = d => g.points.filter(x => x.date <= d).pop().value;
  ok('C11 the graph does not count the split twice (Yahoo has it two days later)', near(on('2024-01-09'), 500) && near(on('2024-05-31'), 900) && near(on('2024-06-03'), 900), [on('2024-01-09'), on('2024-05-31'), on('2024-06-03')]);
}

console.log('D. Doing it again, and in parts');
const same = (a, b) => JSON.stringify(a, (k, v) => ['id', 'createdAt', 'addedAt', 'note'].includes(k) ? undefined : v) === JSON.stringify(b, (k, v) => ['id', 'createdAt', 'addedAt', 'note'].includes(k) ? undefined : v);
{
  const again = plan(read(ALL), { current: lists(full) });
  ok('D1 the same reports twice change nothing', same(lists(again), lists(full)) && again.compare.every(c => c.agrees) && !again.extra.length && !again.trimmed.length);
  ok('D2 ...and each holding keeps its id', again.positions.every(p => full.positions.some(q => q.id === p.id && q.ticker === p.ticker)));
  const early = read(ALL, FROM, '2024-08-05'), late = read(ALL, '2024-08-06', TO);
  ok('D3 two reports chosen together are one', same(lists(plan([...early, ...late])), lists(full)));
  const wide = read(ALL, '2024-06-01', TO);
  ok('D4 ...also when they overlap', same(lists(plan([...early, ...wide])), lists(full)));
  const first = plan(early);
  const after = PBCore.saleCashPools(first.transactions, first.contributions, rates);
  const second = plan(late, { current: lists(first), pools: after });
  ok('D5 the later report on its own, months after, continues the first', same(second.positions, full.positions) && second.transactions.length === full.transactions.length && second.contributions.length === full.contributions.length, [second.positions, full.positions]);
  ok('D6 ...with the same cash from sales', near(PBCore.saleCashPools(second.transactions, second.contributions, rates).ZAR, 59.5), PBCore.saleCashPools(second.transactions, second.contributions, rates));
  const hole = buildEeBook([...read([['ZAR', ZAR]], FROM, '2024-06-30'), ...read([['ZAR', ZAR]], '2024-08-03', TO)]);
  ok('D7 a gap between two reports is said', hole.problems.some(p => p.kind === 'hole'), hole.problems);
}

console.log('E. What is already in the app');
{
  const cur = {
    positions: [{ id: 'a', ticker: 'ALM', market: 'JSE', shares: 32, costBasis: 30, purchaseDate: '2024-11-20', notes: 'mine' }, { id: 'c', ticker: 'BTC', market: 'CRYPTO', shares: 1, costBasis: 5 }, { id: 'g', ticker: 'GMT', market: 'TFSA', shares: 5, costBasis: 50 }],
    transactions: [{ id: 'x1', type: 'buy', ticker: 'ALM', market: 'JSE', shares: 30, price: 26, date: '2024-08-20' }, { id: 'x2', type: 'buy', ticker: 'BTC', market: 'CRYPTO', shares: 1, price: 5, date: '2024-02-01' },
      { id: 'x3', type: 'buy', ticker: 'ALM', market: 'JSE', shares: 2, price: 31, date: '2025-01-03' }],
    contributions: [{ id: 'd1', amount: 1000, currency: 'ZAR', date: '2024-01-09', note: 'pay day', fxRateAtContrib: 18.5, usdLanded: 54 }, { id: 'd2', amount: 700, currency: 'ZAR', date: '2024-05-05', note: 'Luno' }, { id: 'd3', amount: 40, currency: 'ZAR', date: '2025-01-02' }, { id: 'd4', amount: 1020, currency: 'ZAR', date: '2024-08-06' }],
    tfsaDeposits: [{ id: 't1', amount: 500, date: '2024-08-07', source: 'purchase', ticker: 'GMT' }, { id: 't2', amount: 250, date: '2024-04-04' }, { id: 't3', amount: 60, date: '2025-01-02' }]
  };
  const p = plan(read(ALL), { current: cur });
  ok('E1 a buy typed in for the same period is replaced; one after it stays', !p.transactions.some(t => t.id === 'x1') && p.transactions.some(t => t.id === 'x3') && p.replaced.trades === 1);
  ok('E2 ...so the holding is the reports plus what came after', pos(p, 'ALM').id === 'a' && near(pos(p, 'ALM').shares, 32) && near(pos(p, 'ALM').costBasis, (800 + 62) / 32) && pos(p, 'ALM').notes === 'mine', pos(p, 'ALM'));
  ok('E3 crypto and anything else is not touched', pos(p, 'BTC').shares === 1 && p.transactions.some(t => t.id === 'x2'));
  const d = p.contributions.find(c => c.id === 'd1');
  ok('E4 a deposit already logged is not logged twice, and keeps its landed dollars', p.contributions.filter(c => c.amount === 1000).length === 1 && d.usdLanded === 54 && d.fxRateAtContrib === 18.5 && d.note === 'pay day' && d.date === '2024-01-08', d);
  ok('E5 a TFSA deposit kept among the normal ones moves over', !p.contributions.some(c => c.id === 'd4') && !p.extra.some(x => x.id === 'd4'));
  ok('E6 a deposit the reports don\'t have is asked about, and kept', JSON.stringify(p.extra.map(x => x.id)) === '["d2","t2"]' && p.contributions.some(c => c.id === 'd2') && p.contributions.some(c => c.id === 'd3'), p.extra);
  ok('E7 ...unless told to take it out', !plan(read(ALL), { current: cur, remove: ['d2'] }).contributions.some(c => c.id === 'd2'));
  ok('E8 a TFSA buy no longer counts as a deposit', !p.tfsaDeposits.some(x => x.id === 't1') && p.tfsaDeposits.some(x => x.id === 't3'));
  const x3 = p.transactions.find(t => t.id === 'x3'), un = PBCore.undoBuy({ ...lists(p), rates }, 'x3');
  ok('E8b a later buy sits on the reports\' holding now, so undoing it gives that back', x3.boughtInto.shares === 30 && un.ok && near(un.positions.find(x => x.id === 'a').costBasis, 800 / 30), [x3, un.reason]);
  const keep = plan(read(ALL), { current: cur, holdings: 'app' });
  ok('E9 "Keep Playbook\'s": what is held now stays', pos(keep, 'GMT').shares === 5 && !pos(keep, 'BFG') && keep.transactions.length === p.transactions.length, keep.positions);
  ok('E10 the difference is shown', p.compare.some(c => c.ticker === 'GMT' && c.app === 5 && c.after === 21 && !c.agrees) && p.compare.find(c => c.ticker === 'ALM').agrees, p.compare);
}
{
  // Added to the app after the report with its whole history in one entry.
  const cur = { positions: [{ id: 'a', ticker: 'ALM', market: 'JSE', shares: 34, costBasis: 30, purchaseDate: '2025-01-02' }], transactions: [{ id: 'x', type: 'buy', ticker: 'ALM', market: 'JSE', shares: 34, price: 30, date: '2025-01-02', fromSales: 1000 }] };
  const p = plan(read(ALL), { current: cur, holdings: 'app' }), x = p.transactions.find(t => t.id === 'x');
  ok('E11 shares the reports have already come off a later entry', near(x.shares, 4) && x.fromSales === 120 && p.trimmed.length === 1 && near(p.trimmed[0].shares, 30) && near(pos(p, 'ALM').shares, 34), [x, p.trimmed]);
}

console.log('F. Splits the report can\'t show');
{
  const s = (day, ratio, status = 'reflected') => ({ day, ratio, status });
  const p = plan(read(ALL), { splits: { 'JSE:BFG': [s('2025-01-03', 0.1)] } });
  ok('F1 after its last day: saved in today\'s count, at the same total cost', near(pos(p, 'BFG').shares, 1) && near(pos(p, 'BFG').costBasis, 200) && pos(p, 'BFG').splitsSeen.includes('2025-01-03'), pos(p, 'BFG'));
  ok('F2 ...and shown', p.split.length === 1 && near(p.split[0].before, 10) && near(p.split[0].after, 1), p.split);
  const old = { positions: [{ id: 'b', ticker: 'BFG', market: 'JSE', shares: 10, costBasis: 20, purchaseDate: '2024-03-01' }] };
  const kept = plan(read(ALL), { splits: { 'JSE:BFG': [s('2025-01-03', 0.1)] }, current: old, holdings: 'app' });
  ok('F3 a holding in the app that has not been adjusted yet goes along', near(pos(kept, 'BFG').shares, 1) && near(pos(kept, 'BFG').costBasis, 200) && kept.compare.find(c => c.ticker === 'BFG').agrees, pos(kept, 'BFG'));
  const did = { positions: [{ ...old.positions[0], shares: 1, costBasis: 200, splitsSeen: ['2025-01-03'] }] };
  ok('F4 ...one that has is left alone', near(pos(plan(read(ALL), { splits: { 'JSE:BFG': [s('2025-01-03', 0.1)] }, current: did, holdings: 'app' }), 'BFG').shares, 1));
  ok('F5 one it should show and does not is not believed', pos(plan(read(ALL), { splits: { 'JSE:BFG': [s('2024-10-10', 5)] } }), 'BFG').shares === 10);
  ok('F6 nor one the price history ignored', pos(plan(read(ALL), { splits: { 'JSE:BFG': [s('2025-01-03', 5000, 'ignored')] } }), 'BFG').shares === 10);
}

console.log('G. Which share is it?');
{
  PBImport.configure({ allTickers: [{ ticker: 'GMT', market: 'JSE', name: 'Gamma Top 40 ETF' }, { ticker: 'GMS', market: 'JSE', name: 'Gamma Top 40 Swix ETF' }] });
  const l = eeListings(buildEeBook(read(ALL)));
  const g = l.find(x => x.name === 'Gamma Top 40 ETF'), a = l.find(x => x.name === 'Alpha Mining Limited');
  ok('G1 one entry per share, with what was paid', l.length === 4 && a.code === 'ALM' && a.held === 30 && a.trades[0].price === 25 && a.from === '2024-01-09', a);
  const bars = (c, days = ['2024-01-09', '2024-08-05', '2024-08-07', '2024-08-08']) => days.map(day => ({ day, close: c }));
  ok('G2 the price has to fit', eePriceFit(g.trades, bars(50.5)).ok && !eePriceFit(g.trades, bars(56)).ok && !eePriceFit(g.trades, bars(55)).ok && !eePriceFit(g.trades, []).ok);
  ok('G3 ...in today\'s shares, when it split since', eePriceFit(g.trades, bars(500), [{ day: '2025-01-03', ratio: 0.1 }]).ok);
  const io = (closes, found = []) => ({ closes: async t => closes[t] ? { bars: closes[t], splits: [] } : null, search: async () => found });
  const m1 = await matchEeListing(g, io({ GMT: bars(90), GMS: bars(50) }));
  ok('G4 the better name loses to the right price', m1.ticker === 'GMS' && m1.how === 'price', m1);
  const m2 = await matchEeListing(g, io({ GMT: bars(90), GMS: bars(91), GMX: bars(50) }, [{ ticker: 'GMX', market: 'JSE', name: 'Gamma Capped Top 40' }, { ticker: 'GMX', market: 'US', name: 'Gamma Top 40 ETF' }]));
  ok('G5 not in the app\'s own list: the live search, same market only', m2.ticker === 'GMX' && m2.how === 'price', m2);
  ok('G6 the statement\'s code when there is no history to check', (await matchEeListing(a, io({}))).how === 'code');
  const none = await matchEeListing(g, io({ GMT: bars(90) }));
  ok('G7 still held and nothing fits: ask, never guess', none.ticker === '' && none.how === null, none);
  const sold = await matchEeListing({ ...g, held: 0 }, io({}));
  ok('G8 sold and nothing found: keep its history under a code of its own', sold.how === 'sold' && sold.ticker === 'GAMMAT4E', sold);
  ok('G9 a search or a price that fails is not the end of it', (await matchEeListing(g, { closes: async () => { throw new Error('x'); }, search: async () => { throw new Error('x'); } })).how === null);
  ok('G10 names as a search box wants them', eeSearchName('Delta Corp-Cl A') === 'Delta Corp' && eeSearchName('PQR PQR Global Fund') === 'PQR Global Fund', [eeSearchName('Delta Corp-Cl A'), eeSearchName('PQR PQR Global Fund')]);
  const left = planEeImport({ book: buildEeBook(read(ALL)), listings: { 'JSE|Alpha Mining Limited': { ticker: 'ALM' } }, daily, rates, holdings: 'reports', today: '2025-01-05', uid: () => 'k' + ++ids });
  ok('G11 a share left out takes only its own trades with it', left.positions.length === 1 && left.transactions.length === 2 && left.contributions.length === 3, left.transactions);
}

// ── The other report, "Transaction history", in the layout of the real file: newest first, a time on each
// line, four decimals, and every "Buy" and "Sell" turned into "Bought" and "Sold", inside names too. The
// same events as above; `names` = what this report calls a share.
const swap = t => t.replace(/buy/gi, 'Bought').replace(/sell/gi, 'Sold');
function history(events, from, to, { names = {}, opening = 0, closing } = {}) {
  const moments = [], six = n => String(Number(n.toPrecision(6)));
  let bal = opening;
  events.forEach((e, i) => {
    if (e.day < from || e.day > to) return;
    const time = e.day + 'T' + (e.time || String(8 + (i % 10)).padStart(2, '0') + ':' + String(i % 60).padStart(2, '0') + ':07');
    const lines = [], put = (text, amount) => { const a = Math.round(amount * 100) / 100; bal += a; lines.push([time, text, a]); };
    const name = names[e.name] || e.name, sign = e.side === 'buy' ? 1 : -1;
    if (!e.name) put(e.line.replace(/^(?=.+-Dividends)/, 'Dividend ').replace(/^(?=.+-Dividend Withholding)/, 'Dividend Withholding Tax '), e.amount);
    else if (e.corporate) put(`Corporate Action ${/split|consolidation/i.test(e.kind) && e.factor ? 'Consolidation ' : ''}${e.code} ${sign < 0 ? '-' : ''}${six(e.shares)} @ ${e.factor || e.cents}`, 0);
    else {
      put(`${e.side === 'buy' ? 'Bought' : 'Sold'} ${swap(name)} ${e.shares.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} @ ${e.cents.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, -sign * e.shares * e.cents / 100);
      if (e.fee) put(`Broker Commission ${swap(name)} @ 0.25%`, -e.fee);
      (e.also || []).forEach(([text, amount]) => put(text, amount));
    }
    moments.push(lines);
  });
  const ledger = moments.sort((a, b) => b[0][0].localeCompare(a[0][0])).flat();
  return [['Date', 'Comment', 'Debit/Credit'], [to + 'T23:59:00', 'Account Balance Carried Forward', closing ?? Math.round(bal * 100) / 100], ...ledger, [from + 'T00:00:00', 'Account Balance Brought Forward', opening], [null, null, null]];
}
console.log('H. The transaction history');
{
  // What happened after the statements above, and the statement's last day going on after it was made.
  const ZAR2 = [...ZAR,
    { ...cash('2024-12-31', 'Realtime Partner Deposit - EE-1', 'Partner Deposit', 1000), time: '16:00:00' },
    { ...trade(108, '2025-01-10', 'Beta Foods Group Limited', 'buy', 12.34567, 2500, 2), also: [['Securities transfer tax and administration', -0.5]] },
    cash('2025-01-11', 'Alpha Mining Limited-Dividends @10', 'Dividends', 3),
    cash('2025-01-11', 'ALM-Dividend Withholding Tax  @20%', 'Dividends Witholding Tax', -0.6),
    cash('2025-01-20', 'Inter-account transfer to TFSA-1', 'Inter Trust Account Transfer Out', -150),
    { ...corp(109, '2025-02-03', 'ALM', 'Alpha Mining Limited', 'sell', 27, 0, 'Consolidation'), factor: 0.1 },
    corp(110, '2025-02-10', 'BFG', 'Beta Foods Group Limited', 'buy', 0.51234, 0, 'Dividend Option'),
    trade(111, '2025-02-14', 'Beta Foods Group Limited', 'sell', 22.85801, 2600, 2),
    trade(112, '2025-03-03', 'Bestsell Buyright Limited', 'buy', 3.00004, 10000, 1)];
  const TFSA2 = [...TFSA, cash('2025-01-20', 'Inter-account transfer from EasyEquities ZAR-1', 'Inter Trust Account Transfer In TFSA', 150)];
  const END = '2025-03-31', START = '2024-08-02', NAMES = { 'Beta Foods Group Limited': 'BFG Foods Limited', 'Gamma Top 40 ETF': 'Gamma Index Top 40 ETF' };
  const hist = (e, x) => parseEeStatement(history(e, x && x.from || START, x && x.to || END, x));
  const z = hist(ZAR2, { names: NAMES }), t = hist(TFSA2, { names: NAMES });
  ok('H1 the account is worked out from its lines', z.history && z.account === 'ZAR' && z.market === 'JSE' && t.account === 'TFSA' && z.from === START && z.to === END && !z.problems.length && !t.problems.length, [z.account, t.account, z.problems, t.problems]);
  ok('H2 oldest first, prices from cents, costs with their trade', z.trades[0].name === 'Alpha Mining Limited' && z.trades[0].day === '2024-08-05' && z.trades[0].price === 30 && z.trades[0].fees === 1.5, z.trades[0]);
  ok('H3 "Sold" and "Bought" inside a name are put right', z.trades.some(x => x.name === 'Bestsell Buyright Limited'), z.trades.map(x => x.name));
  ok('H4 the amount pins a count down past four decimals', near(z.trades.find(x => x.day === '2025-01-10').shares, 12.34567, 6e-5) && near(z.trades.find(x => x.day === '2025-03-03').shares, 3.00004, 6e-5), z.trades.map(x => x.shares));
  const fund = history([cash('2025-01-02', 'EE-1', 'Bank Deposit', 100), { ...trade(1, '2025-01-03', 'Gamma Top 40 ETF', 'buy', 1, 5000), also: [['Settlement and administration', -0.1]] }], '2025-01-01', END);
  const asked = parseEeStatement(fund);
  ok('H5 ...or asked for, when they fit two accounts', asked.market === null && JSON.stringify(asked.ask) === '["ZAR","TFSA"]' && eeForAccount(asked, 'TFSA').market === 'TFSA' && !eeForAccount(asked, 'TFSA').ask, asked.ask);
  const dollars = parseEeStatement(history([{ ...trade(1, '2025-01-03', 'Delta Corp-Cl A', 'sell', 1, 5000), also: [['SEC Fees', -0.01]] }], '2025-01-01', END));
  ok('H6 a fee only one account has settles it', dollars.account === 'USD', dollars);
  // CSV, and the file's own serial dates
  const rows = history(ZAR2, START, END, { names: NAMES }), serial = rows.map((r, i) => i && r[0] ? [Date.parse(r[0] + 'Z') / 864e5 + 25569, r[1], r[2]] : r);
  const lines = rows.map(r => r.map(c => c == null ? '' : /,/.test(String(c)) ? `"${c}"` : String(c)).join(',').replace(/^(\d{4})-(\d\d)-(\d\d)T/, '$3/$2/$1 '));
  ok('H7 the same from the spreadsheet\'s own dates, or saved as CSV', JSON.stringify(parseEeStatement(serial)) === JSON.stringify(z) && JSON.stringify(parseEeStatement(lines.map(l => PBImport.splitCsvLine(l, ',')))) === JSON.stringify(z));

  // Both kinds together. The truth is one long statement of everything.
  const truth = plan([parseEeStatement(statement('ZAR', ZAR2, FROM, END)), parseEeStatement(statement('TFSA', TFSA2, FROM, END)), ...read([['USD', USD]])], { today: '2025-04-01', listings: { ...listings, 'JSE|Bestsell Buyright Limited': { ticker: 'BST', name: 'BST name' } } });
  const old = read(ALL);
  const T = { ...TO_TICKER, 'JSE|BFG Foods Limited': 'BFG', 'JSE|BFG': 'BFG', 'JSE|ALM': 'ALM', 'JSE|Bestsell Buyright Limited': 'BST', 'TFSA|Gamma Index Top 40 ETF': 'GMT' };
  const both = (list, cur = {}, x = {}) => {
    const from = list.reduce((d, r) => r.from < d ? r.from : d, '9999'), pools = cur.transactions ? PBCore.saleCashPools(cur.transactions.filter(q => q.date < from), cur.contributions.filter(q => q.date < from), rates) : null;
    const first = buildEeBook(list, pools), ls = eeListings(first);
    const match = Object.fromEntries(ls.map(l => [l.key, { ticker: T[l.key], name: T[l.key] + ' name', how: l.trades.length ? 'price' : 'code', splits: [] }]));
    const book = buildEeBook(list, pools, eeAfterMatch(first, ls, match, cur.transactions || []));
    return { book, plan: planEeImport({ book, listings: match, daily, rates, holdings: 'reports', today: '2025-04-01', nowIso: '2025-04-01T08:00:00Z', uid: () => 'h' + ++ids, current: cur, ...x }) };
  };
  const all = both([...old, z, t]), p = all.plan, sum = l => l.reduce((n, c) => n + c.amount, 0);
  const alike = (a, b) => a.positions.length === b.positions.length && a.positions.every(x => { const y = b.positions.find(q => q.ticker === x.ticker && q.market === x.market); return y && near(x.shares, y.shares, 2e-4) && near(x.costBasis, y.costBasis, 0.01); })
    && a.transactions.length === b.transactions.length && a.contributions.length === b.contributions.length && near(sum(a.contributions), sum(b.contributions)) && a.tfsaDeposits.length === b.tfsaDeposits.length && near(sum(a.tfsaDeposits), sum(b.tfsaDeposits));
  ok('H8 a statement and a history that overlap come to the same as one long statement', alike(p, truth) && all.book.problems.length === 0, [lists(p).positions, truth.positions, p.transactions.length, truth.transactions.length, all.book.problems]);
  ok('H9 ...the statement\'s exact counts are used as far as it goes', p.transactions.filter(x => x.date <= TO).every(x => /^\d+$/.test(x.ref)) && p.transactions.filter(x => x.date > TO).every(x => /#1$/.test(x.ref)), p.transactions.map(x => x.ref));
  ok('H10 ...and what came later on its last day is added, once', p.contributions.filter(c => c.date === TO).length === 1 && p.contributions.find(c => c.date === TO).amount === 1000);
  ok('H11 two names for one share are one holding, sold out to the last bit', !pos(p, 'BFG') && eeListings(all.book).filter(l => /BFG|Beta/.test(l.name)).length === 1 && p.transactions.filter(x => x.ticker === 'BFG').length === 5, [pos(p, 'BFG'), eeListings(all.book).map(l => l.name)]);
  ok('H12 a consolidation in the history is put through once', near(pos(p, 'ALM').shares, 3) && near(pos(p, 'ALM').costBasis, 800 / 3) && all.book.accounts[0].splits['Alpha Mining Limited'].length === 2, pos(p, 'ALM'));
  const priced = both([...old, z, t], {}, { splits: { 'JSE:ALM': [{ day: '2025-02-05', ratio: 0.1, status: 'reflected' }] } }).plan;
  ok('H13 ...also when the price history has it too', near(pos(priced, 'ALM').shares, 3) && !priced.split.length, [pos(priced, 'ALM'), priced.split]);
  ok('H14 the balance carries on from the statement', near(all.book.accounts[0].st.closing, buildEeBook([parseEeStatement(statement('ZAR', ZAR2, FROM, END))]).accounts[0].st.closing, 0.02));
  ok('H15 the order the files are chosen in does not matter', same(lists(both([t, z, ...old.slice().reverse()]).plan), lists(p)));
  ok('H16 ...nor does choosing one of them twice', same(lists(both([z, ...old, z, t, ...old]).plan), lists(p)));

  // In parts, and again.
  const cur = lists(p);
  ok('H17 everything a second time changes nothing', same(lists(both([...old, z, t], cur).plan), cur));
  ok('H18 the histories alone, on top: nothing doubles and the exact counts stay', same(lists(both([z, t], cur).plan).positions, cur.positions) && alike(both([z, t], cur).plan, p) && both([z, t], cur).plan.transactions.every(x => cur.transactions.some(y => y.ref === x.ref && y.market === x.market && y.shares === x.shares)), both([z, t], cur).plan.transactions);
  ok('H19 the statements alone, on top: the rest of their last day stays', alike(both(old, cur).plan, p), both(old, cur).plan.contributions.map(c => [c.date, c.amount]));
  const step = both([z, t], lists(both(old).plan));
  ok('H20 the statements first and the histories another day', alike(step.plan, p) && step.book.problems.length === 0, [step.plan.positions, step.book.problems]);
  const later = both([hist(ZAR2, { names: NAMES, from: '2025-01-05' }), hist(TFSA2, { names: NAMES, from: '2025-01-05' })], lists(both([...old, hist(ZAR2, { names: NAMES, to: '2025-02-05' }), hist(TFSA2, { names: NAMES, to: '2025-02-05' })]).plan));
  ok('H21 a newer history next year continues from what the app holds', alike(later.plan, p) && later.book.problems.length === 0, [later.plan.positions, later.book.problems]);

  // What a history can't know is said.
  const alone = both([z, t]);
  ok('H22 sold without having been bought in it: said', alone.book.problems.some(x => x.kind === 'early' && /Foods/.test(x.name)) && all.book.accounts[0].st.checked === TO && alone.book.accounts[0].st.checked === null, alone.book.problems);
  const odd = parseEeStatement(history([...ZAR2, cash('2025-03-05', 'Something new', 'x', 12), cash('2025-03-06', 'Forex Transfer @ 10', 'Forex Transfer In', 9.12)], START, END));
  const oddBook = buildEeBook([odd]);
  ok('H23 a line it doesn\'t know, and money from an account that is not here: said', oddBook.problems.some(x => x.kind === 'unread' && x.text === 'Something new') && oddBook.problems.some(x => x.kind === 'transfer' && x.amount === 9.12), oddBook.problems);
  ok('H24 lines that don\'t come to the closing balance: said, unless the file gives none', parseEeStatement(history(ZAR2, START, END, { closing: 5 })).problems.some(x => x.kind === 'cash') && (q => !q.problems.length && q.opening === null)(parseEeStatement(history(ZAR2, START, END, { closing: 0 }))));
}
{
  // A managed bundle: money in, money out, no share count, its name cut off at 50 characters.
  const line = (day, time, text, amount) => ({ ...cash(day, text, '', amount), time });
  const E = [line('2025-01-02', '09:00:00', 'Forex Transfer @ 18', 200), line('2025-01-03', '09:00:00', 'Bought Example Wealth Managed Growth USD Bundle', -100), line('2025-01-04', '09:00:00', 'Bought Example Wealth Managed Growth USD Bundle', -50),
    { ...trade(1, '2025-01-05', 'Delta Corp-Cl A', 'buy', 0.1, 18000, 0.1), also: [['Clearing Services', -0.1]] },
    line('2025-02-03', '10:00:00', 'Sold 100.00% Example Wealth Managed Growth USD Bun', 158), { ...line('2025-02-03', '10:00:00', 'Sold 100.00% Example Wealth Managed Growth USD Bun', 1.5) }, line('2025-02-20', '10:00:00', 'Sold 100.00% Example Wealth Managed Growth USD Bundle', 0.02)];
  const book = buildEeBook([eeForAccount(parseEeStatement(history(E, '2025-01-01', '2025-03-31')), 'USD')]), b = book.accounts[0].trades.filter(x => x.bundle), l = eeListings(book).find(x => x.bundle);
  ok('H25 a bundle is held in dollars put in, and sold for what came out', b.length === 3 && b[2].shares === 150 && near(b[2].shares * b[2].price, 159.52) && near(l.held, 0), b);
  const m = await matchEeListing(l, { known: [], search: async () => { throw new Error('should not search'); }, closes: async () => { throw new Error('nor look for a price'); } });
  ok('H26 ...and is not mistaken for a share', m.how === 'sold' && m.ticker === 'EXAMPLWMGUB', m);
}
{
  // On the day itself: out of one account and into another, whichever file comes first.
  const out = history([trade(1, '2025-01-03', 'Theta PLC', 'buy', 1, 1000), { ...trade(2, '2025-02-03', 'Theta PLC', 'sell', 1, 2000, 0.4), also: [['Stamp Duty', -0.1]] }, { ...cash('2025-02-03', 'Transfer into 2', '', -19.5), time: '23:00:00' }], '2025-01-01', '2025-03-31', { opening: 10 });
  const into = history([{ ...cash('2025-02-03', 'Forex Transfer @ 0.75', '', 26), time: '23:30:00' }, { ...trade(3, '2025-02-04', 'Delta Corp-Cl A', 'buy', 0.13, 19900), also: [['SEC Fees', 0]] }], '2025-01-01', '2025-03-31');
  const one = buildEeBook([parseEeStatement(into), parseEeStatement(out)]), two = buildEeBook([parseEeStatement(out), parseEeStatement(into)]);
  const usd = b => b.accounts.find(a => a.st.account === 'USD').trades[0], gbp = b => b.accounts.find(a => a.st.account === 'GBP');
  ok('H27 a transfer is followed whichever file comes first', !one.problems.length && !two.problems.length && usd(one).fromSales > 25 && usd(one).fromSales === usd(two).fromSales, [one.problems, usd(one)]);
  ok('H28 ...and the sale\'s own costs leave with it', near(gbp(one).saleCash, 0) && near(gbp(one).st.closing, 0), gbp(one).saleCash);
}
{
  const l = { key: 'JSE|Iota Limited', name: 'Iota Limited', market: 'JSE', code: null, held: 0, from: '2025-01-03', trades: [{ day: '2025-01-03', side: 'buy', shares: 4.1234, price: 10 }] };
  const past = [{ source: 'ee', market: 'JSE', ticker: 'IOT', type: 'buy', date: '2025-01-03', shares: 4.12344, price: 10 }], io = { known: [], search: async () => [], closes: async () => null };
  ok('H29 a share imported before stays the same share', (await matchEeListing({ ...l, held: 4 }, { ...io, past })).ticker === 'IOT' && (await matchEeListing({ ...l, held: 4 }, { ...io, past })).how === 'before' && (await matchEeListing({ ...l, held: 4 }, io)).ticker === '');
  const asked = [];
  await matchEeListing({ ...l, name: 'Iota Heavy Works Limited' }, { ...io, search: async q => { asked.push(q); return []; } });
  ok('H30 nothing found: one more search with the first two words', JSON.stringify(asked) === '["Iota Heavy Works Limited","Iota Heavy"]', asked);
  const code = async name => (await matchEeListing({ ...l, name }, io)).ticker;
  ok('H31 two sold funds of one house get two codes', await code('Example House Global Equity Feeder Fund') !== await code('Example House Global Balanced Feeder Fund'));
}

console.log('J. Dividends and costs');
{
  const lines = full.moneyLines, kind = k => lines.filter(m => m.kind === k);
  const [d] = kind('dividend');
  ok('J1 a dividend and its tax are one line, on the share', kind('dividend').length === 1 && d.amount === 30 && d.tax === 6 && d.ticker === 'ALM' && d.market === 'JSE' && d.currency === 'ZAR' && d.date === '2024-09-10' && d.source === 'ee', kind('dividend'));
  ok('J2 a trade carries its own costs', JSON.stringify(full.transactions.find(t => t.ref === '101').costs) === '{"broker":2.5}', full.transactions.find(t => t.ref === '101'));
  ok('J3 a cost of no trade is a line, with its VAT', JSON.stringify(kind('cost').map(m => [m.market, m.type, m.amount])) === '[["TFSA","deposit",20.01]]', kind('cost'));
  const cost = m => full.transactions.filter(t => t.market === m).reduce((n, t) => n + Object.values(t.costs || {}).reduce((a, b) => a + b, 0), 0) + kind('cost').filter(x => x.market === m).reduce((n, x) => n + x.amount, 0);
  ok('J4 together they are every cost in the reports', near(cost('JSE'), 7.5) && near(cost('TFSA'), 22) && near(cost('US'), 0.5), [cost('JSE'), cost('TFSA'), cost('US')]);
  const E = [cash('2024-01-08', 'EE-1', 'Bank Deposit', 1000), { ...trade(1, '2024-01-09', 'Epsilon Limited', 'buy', 10, 5000, 2), also: [['Securities Transfer Tax', -1.25]] },
    cash('2024-01-31', 'Interest', 'Interest on Uninvested Funds', 1.1), cash('2024-02-20', 'Epsilon Limited-Special Dividends @10', 'Special Dividends', 1), cash('2024-02-20', 'Epsilon Limited-Dividends @10', 'Dividends', 2),
    corp(5, '2024-03-02', 'EPS', 'Epsilon Limited', 'buy', 0.5, 0, 'Dividend Option'), cash('2024-04-01', 'Theta PLC-Foreign Dividends @1', 'Foreign Dividends', 4), cash('2024-05-01', 'Forex Transfer @ 0.055', 'Forex Transfer In', 15)];
  const st = read([['ZAR', E], ['USD', USD.slice(0, 0).concat(cash('2024-01-08', 'EE-1', 'Bank Deposit', 5))]]), book = buildEeBook(st), l = eeListings(book).find(x => x.name === 'Epsilon Limited');
  const worth = eeFreeCloses(l, [{ day: '2024-02-28', close: 48 }, { day: '2024-03-01', close: 52 }, { day: '2024-03-04', close: 99 }]);
  ok('J5 shares instead of a dividend: the last close up to that day', JSON.stringify([l.free, worth]) === '[["2024-03-02"],{"2024-03-02":52}]' && JSON.stringify(eeFreeCloses(l, [{ day: '2024-01-01', close: 9 }])) === '{}', [l.free, worth]);
  const eps = { 'JSE|Epsilon Limited': { ticker: 'EPS', name: 'Epsilon', worth } };
  const p = plan(st, { listings: eps }), of = k => p.moneyLines.filter(m => m.kind === k);
  ok('J6 ...is a dividend worth that much, not cash', of('dividend').some(m => m.shares === 0.5 && m.worth === 26 && m.amount === 0 && m.ticker === 'EPS'), of('dividend'));
  ok('J7 a special and a normal dividend on one day are one payment', of('dividend').filter(m => m.date === '2024-02-20').length === 1 && of('dividend').find(m => m.date === '2024-02-20').amount === 3);
  ok('J8 a dividend on a share it can\'t place keeps its name', of('dividend').some(m => m.name === 'Theta PLC' && !m.ticker && m.amount === 4));
  ok('J9 interest, and money the other account didn\'t send (rewards)', near(of('interest')[0].amount, 1.1) && of('other').length === 1 && of('other')[0].amount === 15, p.moneyLines);
  ok('J10 tax on the trade is told from the broker\'s fee', JSON.stringify(p.transactions.find(t => t.ref === '1').costs) === '{"broker":2,"tax":1.25}', p.transactions[0]);
  const alone = plan(st.slice(0, 1), { listings: eps });
  ok('J11 without the other account it can\'t be known, so it isn\'t called one', !alone.moneyLines.some(m => m.kind === 'other') && alone.contributions.length === 1);
  ok('J12 ...and an import that can\'t know leaves what a fuller one found', same(plan(st.slice(0, 1), { listings: eps, current: lists(p) }).moneyLines, p.moneyLines));
  const blind = plan(st, { listings: { 'JSE|Epsilon Limited': { ticker: 'EPS', name: 'Epsilon' } }, current: lists(p) });
  ok('J13 no price this time: the worth from last time stays', same(blind.moneyLines, p.moneyLines));
  ok('J14 an import that covers part of it leaves the rest', plan(read([['ZAR', E]], '2024-03-15', TO), { listings: eps, current: lists(p) }).moneyLines.filter(m => m.date < '2024-03-15').length === p.moneyLines.filter(m => m.date < '2024-03-15').length);
}
{
  // The new report first, the old one after it. The app has less than the two together, which is not a double entry.
  const zeta = (n, day) => trade(n, day, 'Zeta Limited', 'buy', 1.00004, 2000);   // a history has 1.0000 of it
  const H = [cash('2024-01-08', 'EE-1', 'Bank Deposit', 1000), trade(1, '2024-02-02', 'Epsilon Limited', 'buy', 5, 5000), zeta(2, '2024-08-05'), zeta(3, '2024-08-06'), zeta(4, '2024-08-07'),
    { ...trade(5, '2024-09-02', 'Epsilon Limited', 'buy', 2, 6000, 1), also: [['Securities transfer tax and administration', -0.3]] }, trade(6, '2024-11-02', 'Zeta Limited', 'sell', 3.00012, 2500)];
  const L = { 'JSE|Epsilon Limited': { ticker: 'EPS', name: 'Epsilon' }, 'JSE|Zeta Limited': { ticker: 'ZET', name: 'Zeta' } };
  const old = parseEeStatement(statement('ZAR', H, FROM, '2024-08-20')), late = parseEeStatement(history(H, '2024-08-01', TO)), go = (s, current) => plan(s, { listings: L, current });
  const both = go([old, late]), later = go([old], lists(go([late])));
  ok('J15 newest first, then the older one: no buy is cut', !later.trimmed.length && near(pos(later, 'EPS').shares, 7) && near(pos(both, 'EPS').shares, 7) && later.transactions.length === 6 && both.transactions.length === 6, [later.trimmed, later.positions]);
  ok('J15c ...so the older one is not taken for out of date, and its holdings go in without being asked', later.stale === false && later.compare.every(c => !c.old), later.compare);
  const typed = go([old], { positions: [{ id: 'h', ticker: 'EPS', market: 'JSE', shares: 9, costBasis: 50 }] });
  ok('J15d on its own, beside holdings typed in, an old report is: Playbook\'s are kept unless told otherwise', typed.stale === true && typed.compare.find(c => c.ticker === 'EPS').old === true, typed.compare);
  ok('J15b ...and what was sold out in a rounded count stays sold out', !pos(later, 'ZET') && !pos(both, 'ZET'), later.positions);
}
{
  const cur = { positions: [{ id: 'q', ticker: 'GMT', market: 'JSE', shares: 5, costBasis: 50 }, { id: 'b', ticker: 'BTC', market: 'CRYPTO', shares: 1, costBasis: 900, costCurrency: 'ZAR' }],
    transactions: [{ id: 'x', type: 'buy', ticker: 'GMT', market: 'JSE', shares: 5, price: 50, date: '2024-08-07' }, { id: 'y', type: 'buy', ticker: 'BTC', market: 'CRYPTO', currency: 'ZAR', shares: 1, price: 900, fromSales: 100, date: '2024-08-07' }] };
  const p = plan(read(ALL), { current: cur }), review = c => PBCore.reviewRecords(p, c, { rates, displayCurrency: 'ZAR', spans: p.spans, today: '2025-01-05' });
  const all = review({}), out = review({ drop: ['JSE:GMT'] }).book;
  ok('J16 what no report has is left alone by the plan and found by the check, and only that', p.positions.some(x => x.id === 'q') && p.transactions.some(t => t.id === 'x') && JSON.stringify(all.strays.map(x => x.key)) === '["JSE:GMT"]', all.strays);
  ok('J17 taken out, its history goes too, and nothing else', !out.positions.some(x => x.id === 'q') && !out.transactions.some(t => t.id === 'x') && out.positions.length === p.positions.length - 1 && out.transactions.length === p.transactions.length - 1 && out.positions.some(x => x.id === 'b'));
  ok('J18 what the deposits kept should come to: new money spent outside the reports. Of the 100 the coin was marked as paid from a sale, the reports leave 59.50', near(all.missing.spent, 1090.5) && near(review({ drop: ['JSE:GMT'] }).missing.spent, 840.5), all.missing);
  // Sold before the import, under a code no report has: no holding left, so nothing used to mention it.
  const sold = { positions: [], transactions: [{ id: 'old', type: 'sell', ticker: 'OLD', market: 'JSE', shares: 10, price: 5000, date: '2024-04-11' }] };
  const q = plan(read(ALL), { current: sold }), r = PBCore.reviewRecords(q, {}, { rates, displayCurrency: 'ZAR', spans: q.spans, today: '2025-01-05' });
  ok('J19 an old sale of something no longer held is found too', r.strays.length === 1 && r.strays[0].key === 'JSE:OLD' && near(r.missing.total, 50000), r.missing);
  // Logged by hand between two reports, deposit and all; the next report has both.
  const e = made => made.transactions.find(t => t.source === 'ee' && t.type === 'buy' && t.price > 0), b = e(p), k = b.market + ':' + b.ticker;
  const between = plan(read(ALL), { current: { transactions: [{ id: 'hand', type: 'buy', ticker: b.ticker, market: b.market, shares: b.shares, price: b.price, date: b.date }],
    contributions: [{ id: 'mine', amount: 1000, currency: 'ZAR', date: b.date, buyKey: k, buyId: 'hand' }, { id: 'other', amount: 9, currency: 'ZAR', date: b.date, buyKey: 'CRYPTO:BTC', buyId: 'z' }] } });
  ok('J22 a deposit logged for a buy goes when a report brings that buy and its real deposit', !between.contributions.some(c => c.id === 'mine') && between.contributions.some(c => c.id === 'other') && !between.transactions.some(t => t.id === 'hand'));
  // The same report again, but a share came out under another code this time.
  const first = plan(read(ALL)), to = first.positions[0], name = Object.keys(listings).find(k => listings[k] && listings[k].ticker === to.ticker && k.startsWith(to.market + '|'));
  const again = plan(read(ALL), { current: lists(first), listings: { ...listings, [name]: { ...listings[name], ticker: 'NEWCODE' } } });
  ok('J21 a share that gets another code than last time is not counted twice', again.transactions.length === first.transactions.length && again.positions.length === first.positions.length && !again.transactions.some(t => t.ticker === to.ticker && t.market === to.market)
    && near(again.positions.find(x => x.ticker === 'NEWCODE').shares, to.shares), [first.transactions.length, again.transactions.length, again.positions.map(x => x.ticker)]);
  ok('J20 a deposit logged for a buy no report has is never taken for a report\'s own', plan(read(ALL), { current: { contributions: [{ id: 'k', amount: 1000, currency: 'ZAR', date: p.contributions.find(c => c.amount > 0).date, buyKey: 'CRYPTO:BTC' }] } }).contributions.some(c => c.id === 'k'));
}

console.log('I. Wiring');
{
  const app = text('app.js'), modals = text('pb-modals.js');
  const review = modals.slice(modals.indexOf('function StatementReview('), modals.indexOf('// A price of one unit, in a currency code'));
  ok('I1 a spreadsheet and a CSV are both tried as a statement first', (app.match(/PBImport\.parseEeStatement\(/g) || []).length === 2 && /raw: true/.test(app));
  ok('I2 the import is worked out again from the live store, read-only in preview', /const importStatements = async[\s\S]{0,120}current: readBook\(\)/.test(app) && /const readBook = \(\) => [^\n]*PBStore\.getCollection/.test(app) && /importStatements: guardPreview\(importStatements\)/.test(app));
  ok('I3 several files at once', /ref: fileRef, type: "file", multiple: true/.test(modals));
  ok('I4 "Hide values": every amount and share count goes through M or Q', review.length > 5000 && (review.match(/fmtCcy\(/g) || []).length === 1 && (review.match(/fmtQty\(/g) || []).length === 1 && /M = \(n, ccy\) => h\("span", \{ className: hidden/.test(review) && /Q = n => h\("span", \{ className: hidden/.test(review));
  ok('I7 an account that can\'t be worked out is asked for before the review', /statements\.some\(s => !s\.market\) \? React\.createElement\(StatementAccounts/.test(modals) && /PBImport\.eeForAccount\(s, picked\[i\]\)/.test(modals));
  ok('I8 the review counts a share under two names once', /buildEeBook\(statements, pools, found\)/.test(review) && /const shares = found\.same \?/.test(review) && /past: transactions/.test(review));
  ok('I9 the whole book is checked before it is saved, and Import waits for the answer', /useRecords\(chosen, /.test(review) && /h\(RecordRows, /.test(review) && /\|\| !records\.ready \}/.test(review) && /records: records\.choice/.test(review)
    && /PBCore\.reviewRecords\(plan, args\.records, recordContext\(plan\.spans\)\)/.test(app));
  ok('I5 leaving the review asks first', /stage === 'crypto' \|\| stage === 'statement'\) setConfirmClose\(true\)/.test(modals));
  ok('I6 no real statement is in the repo', !/EasyEquities (ZAR|USD|GBP)-\d{5,}|EE-\d{6,}/.test(text('backend/test/ee-statement.test.mjs').replace(/ok\('I6.*/, '')));
}
console.log(failures ? `\n${failures} FAILED` : '\nall statement checks passed');
process.exit(failures ? 1 : 0);
