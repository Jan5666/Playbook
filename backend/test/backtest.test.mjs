// The Calculator tab's engine (pb-core.js "Investment calculator" section):
// parse + clean a Yahoo daily chart, replay a monthly plan, and summarise the
// share's long-run record.
//   cd backend/test && node backtest.test.mjs
//
// Three layers:
//   A-C. Ground truth on SYNTHETIC charts with hand-computed answers: the
//        cleaning rules, the buy schedule, dividend entitlement and the three
//        dividend modes, costs, the lump-sum and benchmark runs, XIRR, and the
//        long-run statistics.
//   D.   REAL payloads (fixtures/backtest/, fetched 2026-12-18): every data trap
//        the engine exists to absorb was found in one of these, and each is
//        pinned against the file it came from - a units glitch (SBK, STX40), a
//        bogus split (NPN), duplicated distributions (STX40), split-adjusted
//        dividends (NVDA), ex-dates drifting across a year end (O), and Yahoo's
//        adjclose being wrong for JSE listings while right for US ones.
//   E.   Anti-drift source guards on the wiring (tab, schema, fetcher, view).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import PBCore from '../../pb-core.js';

const here = dirname(fileURLToPath(import.meta.url));
const FIX = join(here, 'fixtures', 'backtest');
const fixture = name => JSON.parse(readFileSync(join(FIX, name), 'utf8'));

let failures = 0;
const ok = (name, cond, extra) => { console.log(`${cond ? '  ok  ' : ' FAIL '} ${name}${extra != null ? ' - ' + extra : ''}`); if (!cond) failures++; };
const near = (a, b, eps = 1e-9) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= eps;
const rel = (a, b, r) => typeof a === 'number' && typeof b === 'number' && Math.abs(a / b - 1) <= r;

const { parseBacktestChart, simulateBacktest, analyzeBacktestSeries, backtestXirr, backtestSchedule,
        normalizeBacktestPlan, backtestBenchmark, backtestDefaultTaxPct, backtestTotalReturn } = PBCore;

// ── Synthetic chart builder ──────────────────────────────────────────────────
// Weekdays only (no holiday calendar, like the rest of the app). Bars are
// stamped 14:30Z, which is a New York / Johannesburg daytime print either side
// of DST, so the market-local day is the calendar day given.
function weekdays(from, to) {
  const out = [];
  for (let t = Date.parse(from + 'T12:00:00Z'); t <= Date.parse(to + 'T12:00:00Z'); t += 86400000) {
    const d = new Date(t).getUTCDay();
    if (d !== 0 && d !== 6) out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}
const stamp = day => Date.parse(day + 'T14:30:00Z') / 1000;
function chart(days, priceOf, o = {}) {
  const ts = days.map(stamp);
  const close = days.map((d, i) => (typeof priceOf === 'function' ? priceOf(d, i) : priceOf));
  const dividends = {}, splits = {};
  (o.divs || []).forEach(([day, amount]) => { dividends[stamp(day)] = { amount, date: stamp(day) }; });
  (o.splits || []).forEach(([day, num, den]) => { splits[stamp(day)] = { date: stamp(day), numerator: num, denominator: den, splitRatio: num + ':' + den }; });
  return { chart: { result: [{
    meta: { currency: o.currency || 'USD', symbol: o.symbol || 'TEST', exchangeTimezoneName: o.tz || 'America/New_York', longName: 'Test Co' },
    timestamp: ts, events: { dividends, splits }, indicators: { quote: [{ close }] }
  }], error: null } };
}
const series2023 = (price, o) => parseBacktestChart(chart(weekdays('2023-01-02', '2023-12-29'), price, o), (o && o.market) || 'US');
const planOf = p => Object.assign({ amount: 100, initial: 0, startMonth: '2023-01', endMonth: '2023-12', buyDay: 1, divMode: 'reinvest', taxPct: 0, feePct: 0 }, p);

// ── A. Parsing and cleaning ──────────────────────────────────────────────────
{
  const s = parseBacktestChart(chart(weekdays('2024-01-01', '2024-01-31'), 10000, { currency: 'ZAc', tz: 'Africa/Johannesburg', divs: [['2024-01-15', 500]] }), 'JSE');
  ok('A1 JSE cents: price 10000 ZAc reads R100', near(s.bars[0].close, 100));
  ok('A1 JSE cents: the dividend uses the same divisor (500c -> R5)', near(s.dividends[0].amount, 5));
  ok('A1 JSE cents: currency is ZAR, not ZAc', s.currency === 'ZAR' && s.divisor === 100);
  const l = parseBacktestChart(chart(weekdays('2024-01-01', '2024-01-31'), 2500, { currency: 'GBp', tz: 'Europe/London' }), 'LSE');
  ok('A1 LSE pence: 2500 GBp reads GBP 25', near(l.bars[0].close, 25) && l.currency === 'GBP');
  const u = parseBacktestChart(chart(weekdays('2024-01-01', '2024-01-31'), 25, { currency: 'USD', tz: 'Europe/London' }), 'LSE');
  ok('A1 a dollar-quoted London listing stays in dollars, undivided', near(u.bars[0].close, 25) && u.currency === 'USD');
}
{
  const days = weekdays('2024-01-01', '2024-03-29');
  const glitch = days[20], run = [days[40], days[41], days[42]];
  const s = parseBacktestChart(chart(days, (d) => (d === glitch ? 1 : run.includes(d) ? 9000 : 100)), 'US');
  ok('A2 a one-bar 100x glitch is dropped', !s.bars.some(b => b.day === glitch));
  ok('A2 a three-bar off-level run that comes back is dropped', !s.bars.some(b => run.includes(b.day)));
  ok('A2 quality counts the four dropped bars', s.quality.droppedBars === 4, s.quality.droppedBars);
  ok('A2 every surviving bar is on the real level', s.bars.every(b => b.close === 100));
}
{
  const days = weekdays('2024-01-01', '2024-03-29');
  const s = parseBacktestChart(chart(days, (d, i) => (i === days.length - 1 ? 1 : 50)), 'US');
  ok('A3 an off-level LAST bar with no split near it is dropped (the headline reads it)', s.bars[s.bars.length - 1].close === 50 && s.quality.droppedBars === 1);
  const f = parseBacktestChart(chart(days, (d, i) => (i === 0 ? 5000 : 50)), 'US');
  ok('A3 an off-level FIRST bar whose successors agree is dropped', f.bars[0].close === 50 && f.quality.droppedBars === 1);
  const crash = parseBacktestChart(chart(days, (d, i) => (i < 30 ? 100 : 20)), 'US');
  ok('A3 a persistent level shift (no split) is kept - it may be real', crash.bars.length === days.length && crash.quality.droppedBars === 0);
}
{
  const days = weekdays('2024-01-01', '2024-06-28');
  const sd = '2024-03-15';
  // Adjusted (continuous) 2:1, a bogus 5000:1, and a 1.032 spin-off "split".
  const s = parseBacktestChart(chart(days, 40, { splits: [[sd, 2, 1], ['2024-02-01', 5000, 1], ['2024-05-01', 1032, 1000]] }), 'US');
  const st = k => s.splits.find(x => x.day === k).status;
  ok('A4 a split the prices already reflect stays reflected, prices untouched', st(sd) === 'reflected' && s.bars.every(b => b.close === 40));
  ok('A4 a 5000:1 split record is ignored as implausible', st('2024-02-01') === 'ignored' && s.quality.ignoredSplits === 1);
  ok('A4 a tiny ratio (1.032) is reflected, never repaired', st('2024-05-01') === 'reflected' && s.quality.repairedSplits === 0);
  // Unadjusted 2:1: the raw 80 -> 40 jump is still in the series.
  const un = parseBacktestChart(chart(days, d => (d < sd ? 80 : 40), { splits: [[sd, 2, 1]], divs: [['2024-02-01', 1.0], ['2024-04-01', 0.5]] }), 'US');
  ok('A4 an UNADJUSTED 2:1 is repaired: pre-split closes halved', un.splits[0].status === 'repaired' && un.bars.every(b => b.close === 40));
  ok('A4 ...and the pre-split dividend is halved with them (post-split one untouched)',
    near(un.dividends[0].amount, 0.5) && near(un.dividends[1].amount, 0.5));
  // Unadjusted 1:10 reverse split: pre prices are a tenth of post.
  const rev = parseBacktestChart(chart(days, d => (d < sd ? 2 : 20), { splits: [[sd, 1, 10]] }), 'US');
  ok('A4 an unadjusted 1:10 reverse split is repaired (pre x10)', rev.splits[0].status === 'repaired' && rev.bars.every(b => near(b.close, 20)));
  // A ratio under 1.5x is never "repaired" even with a matching jump.
  const small = parseBacktestChart(chart(days, d => (d < sd ? 41.28 : 40), { splits: [[sd, 1032, 1000]] }), 'US');
  ok('A4 a 1.032 ratio with a matching jump is still not repaired', small.splits[0].status === 'reflected' && small.bars[0].close === 41.28);
}
{
  const days = weekdays('2014-01-01', '2016-12-30');
  const divs = [
    ['2014-03-24', 20.84], ['2014-03-31', 20.84],                       // isolated pair, 7 days
    ['2014-06-23', 27.94],                                              // single
    ['2014-09-30', 38.68], ['2014-10-15', 38.68], ['2014-10-22', 38.68], // isolated triple, 22 days
    ['2014-12-31', 21.21],
    ['2015-03-31', 30], ['2015-04-30', 30],                             // isolated pair, 30 days
    ['2015-07-01', 31], ['2015-10-01', 31], ['2016-01-04', 31],         // equal QUARTERLY: never touched
  ];
  // A monthly payer at the end: the same amount for six months.
  ['2016-01-29', '2016-02-29', '2016-03-31', '2016-04-29', '2016-05-31', '2016-06-30'].forEach(d => divs.push([d, 0.25]));
  divs.push(['2016-07-29', 0.26]);
  const s = parseBacktestChart(chart(days, 1000, { divs }), 'US');
  const at = d => s.dividends.some(x => x.day === d);
  ok('A5 an isolated duplicate pair collapses to its EARLIEST date', at('2014-03-24') && !at('2014-03-31'));
  ok('A5 an isolated triple collapses to one', at('2014-09-30') && !at('2014-10-15') && !at('2014-10-22'));
  ok('A5 an isolated pair 30 days apart collapses', at('2015-03-31') && !at('2015-04-30'));
  ok('A5 equal QUARTERLY payments are untouched', at('2015-07-01') && at('2015-10-01') && at('2016-01-04'));
  ok('A5 a monthly payer\'s six equal payments are untouched', ['2016-01-29', '2016-02-29', '2016-03-31', '2016-04-29', '2016-05-31', '2016-06-30'].every(at));
  ok('A5 quality counts 4 duplicates removed', s.quality.duplicateDividends === 4, s.quality.duplicateDividends);
}
{
  const days = weekdays('2024-01-01', '2024-02-29');
  const s = parseBacktestChart(chart(days, 10, { divs: [['2024-01-10', 0.2], ['2024-01-24', 7.5], ['2024-06-01', 0.3]] }), 'US');
  ok('A6 a payment over 60% of the price is dropped as a units error', !s.dividends.some(d => d.amount === 7.5) && s.quality.suspectDividends === 1);
  ok('A6 a dividend dated after the last bar (declared, not yet ex) is dropped', !s.dividends.some(d => d.day === '2024-06-01'));
  ok('A6 an ordinary dividend survives', s.dividends.length === 1 && near(s.dividends[0].amount, 0.2));
  const c = chart(days, 10);
  c.chart.result[0].indicators.quote[0].close[3] = null;
  c.chart.result[0].timestamp.push(c.chart.result[0].timestamp[c.chart.result[0].timestamp.length - 1] + 3600);
  c.chart.result[0].indicators.quote[0].close.push(11);
  const n = parseBacktestChart(c, 'US');
  ok('A6 null closes are skipped, and a second print for the same day replaces the first',
    n.bars.length === days.length - 1 && n.bars[n.bars.length - 1].close === 11);
  ok('A6 no history -> null', parseBacktestChart({ chart: { result: [{ meta: {}, timestamp: [], indicators: { quote: [{ close: [] }] } }] } }, 'US') === null);
}

// ── B. The plan: schedule, dividends, costs, comparisons ─────────────────────
{
  const s = series2023(10);
  const r = simulateBacktest(s, planOf({}), { market: 'US' });
  ok('B1 flat R10: 12 monthly buys of 100 = 120 shares', r.ok && r.buys === 12 && near(r.shares, 120, 1e-9));
  ok('B1 flat price: value = invested = 1200, gain 0', near(r.value, 1200, 1e-9) && near(r.invested, 1200) && near(r.gain, 0, 1e-9));
  ok('B1 flat price: annual return ~0', Math.abs(r.annualReturn) < 1e-6, r.annualReturn);
  ok('B1 the first buy is the first weekday of January (2 Jan)', r.log[0].day === '2023-01-02' && r.firstDay === '2023-01-02');
  const sch = backtestSchedule(s, normalizeBacktestPlan(planOf({ buyDay: 15 })));
  // 15 Jan 2023 is a Sunday -> Monday 16th; 15 Apr is a Saturday -> 17th.
  ok('B2 buy day 15 maps to the first trading day on/after it', s.bars[sch.buys[0].idx].day === '2023-01-16' && s.bars[sch.buys[3].idx].day === '2023-04-17');
}
{
  const s = series2023(d => (d < '2023-02-01' ? 10 : 20));
  const r = simulateBacktest(s, planOf({}), { market: 'US' });
  ok('B3 price doubles after January: 10 + 11x5 = 65 shares', near(r.shares, 65, 1e-9));
  ok('B3 ...worth 1300 on 1200 invested', near(r.value, 1300, 1e-9) && near(r.gainPct, 1300 / 1200 - 1, 1e-12));
  ok('B3 average buy price = 1200/65', near(r.avgPrice, 1200 / 65, 1e-12));
}
{
  // 1 Feb 2023 is a Wednesday: the dividend goes ex on the SAME day as the Feb buy.
  const s = series2023(10, { divs: [['2023-02-01', 1.0]] });
  const base = planOf({ endMonth: '2023-03', taxPct: 20 });
  const re = simulateBacktest(s, base, { market: 'US' });
  ok('B4 entitlement: only the 10 January shares get the dividend (gross 10)', near(re.dividends.gross, 10, 1e-9) && re.dividends.count === 1);
  ok('B4 reinvest: 20% tax (2) leaves 8, buying 0.8 shares at 10', near(re.dividends.tax, 2, 1e-9) && near(re.shares, 30.8, 1e-9));
  const sc = simulateBacktest(s, Object.assign({}, base, { divMode: 'scrip' }), { market: 'US' });
  ok('B5 scrip: the GROSS dividend becomes shares, no tax (31 shares)', near(sc.shares, 31, 1e-9) && sc.dividends.tax === 0);
  const po = simulateBacktest(s, Object.assign({}, base, { divMode: 'payout' }), { market: 'US' });
  ok('B6 payout: 8 kept as cash, shares stay 30', near(po.cash, 8, 1e-9) && near(po.shares, 30, 1e-9) && near(po.total, 308, 1e-9));
  ok('B6 payout: the cash counts in the gain', near(po.gain, 8, 1e-9) && near(po.dividends.paidOut, 8, 1e-9));
  ok('B6 payout: a positive return now (dividends were cash in hand)', po.annualReturn > 0);
  const fee = simulateBacktest(s, Object.assign({}, base, { feePct: 1 }), { market: 'US' });
  // Buys: 99 -> 9.9 shares x3 = 29.7. Dividend on 9.9 Jan shares: 9.9 gross, 7.92 net, 1% fee -> 7.8408 / 10.
  ok('B7 costs: 1% off every buy (9.9 shares per 100)', near(fee.log.filter(e => e.type === 'buy')[0].shares, 9.9, 1e-12));
  ok('B7 costs: the reinvest pays them too', near(fee.shares, 29.7 + 0.78408, 1e-9) && near(fee.costs, 3 + 0.0792, 1e-9));
  const init = simulateBacktest(s, Object.assign({}, base, { initial: 500 }), { market: 'US' });
  ok('B8 a starting lump sum rides the first buy (600, then 100s)', init.log[0].amount === 600 && near(init.invested, 800));
  const only = simulateBacktest(s, Object.assign({}, base, { amount: 0, initial: 500 }), { market: 'US' });
  ok('B8 a lump-sum-only plan buys once', only.ok && only.buys === 1 && near(only.invested, 500));
}
{
  const s = series2023(10);
  ok('B9 the end month is honoured (Jan-Jun = 6 buys)', simulateBacktest(s, planOf({ endMonth: '2023-06' })).buys === 6);
  ok('B9 blank end month = keep going to the latest bar', simulateBacktest(s, planOf({ endMonth: '' })).buys === 12);
  ok('B9 a start after the history -> future-start', simulateBacktest(s, planOf({ startMonth: '2024-03', endMonth: '' })).reason === 'future-start');
  ok('B9 end before start -> end-before-start', simulateBacktest(s, planOf({ startMonth: '2023-05', endMonth: '2023-02' })).reason === 'end-before-start');
  ok('B9 no amount -> bad-amount', simulateBacktest(s, planOf({ amount: 0 })).reason === 'bad-amount');
  ok('B9 no start -> bad-start', simulateBacktest(s, planOf({ startMonth: '' })).reason === 'bad-start');
  const ipo = parseBacktestChart(chart(weekdays('2023-04-17', '2023-12-29'), 10), 'US');
  const r = simulateBacktest(ipo, planOf({}));
  ok('B9 months before the share existed are skipped (Jan-Mar), April buys at the first bar', r.ok && r.skipped === 3 && r.buys === 9 && r.firstDay === '2023-04-17');
  ok('B9 ...and a plan entirely before it -> before-data', simulateBacktest(ipo, planOf({ endMonth: '2023-02' })).reason === 'before-data');
}
{
  const s = series2023((d, i) => 10 * Math.pow(1.002, i));
  const r = simulateBacktest(s, planOf({}));
  ok('B10 rising price: a lump sum on day one beats spreading it', r.lumpSum.total > r.total && near(r.lumpSum.invested, r.invested));
  const flat = simulateBacktest(series2023(10), planOf({}));
  ok('B10 flat price: lump sum and monthly end level', near(flat.lumpSum.total, flat.total, 1e-9));
  // Benchmark alignment: only the share's months, valued on the share's last day.
  const b = simulateBacktest(s, planOf({}), { onlyMonths: new Set(['2023-03', '2023-04']), endDay: '2023-06-30' });
  ok('B11 onlyMonths limits the buys', b.buys === 2 && b.buyMonths.join() === '2023-03,2023-04');
  ok('B11 endDay caps the valuation day', b.lastDay === '2023-06-30');
  const bi = simulateBacktest(s, planOf({ initial: 1000 }), { onlyMonths: new Set(['2023-05']) });
  ok('B11 the starting lump sum moves to the first ALIGNED month', bi.buys === 1 && bi.log[0].amount === 1100);
}
{
  ok('B12 XIRR: 100 -> 110 over 365 days ~ 10%', near(backtestXirr([{ day: '2021-01-01', amount: -100 }, { day: '2022-01-01', amount: 110 }]), Math.pow(1.1, 365.25 / 365) - 1, 1e-6));
  ok('B12 XIRR: a loss reads negative', backtestXirr([{ day: '2021-01-01', amount: -100 }, { day: '2023-01-01', amount: 81 }]) < 0);
  ok('B12 XIRR: no money back -> null', backtestXirr([{ day: '2021-01-01', amount: -100 }]) === null);
  const x = backtestXirr([{ day: '2020-01-01', amount: -100 }, { day: '2020-07-01', amount: -100 }, { day: '2021-01-01', amount: 220 }]);
  const npv = r => -100 - 100 / Math.pow(1 + r, 182 / 365.25) + 220 / Math.pow(1 + r, 366 / 365.25);
  ok('B12 XIRR solves NPV = 0 for a multi-flow plan', Math.abs(npv(x)) < 1e-6, x);
}
{
  ok('B13 default dividend tax: JSE 20, US 15, TFSA 0, crypto 0, LSE 15',
    backtestDefaultTaxPct('JSE') === 20 && backtestDefaultTaxPct('US') === 15 && backtestDefaultTaxPct('TFSA') === 0
    && backtestDefaultTaxPct('CRYPTO') === 0 && backtestDefaultTaxPct('LSE') === 15);
  const n = normalizeBacktestPlan({ amount: '1 000', buyDay: 31, taxPct: -3, feePct: 'x', divMode: 'nope', startMonth: '2023-13', endMonth: '2024-02' }, 'JSE');
  ok('B13 normalize: "1 000" -> 1000, day clamped to 28, tax clamped to 0', n.amount === 1000 && n.buyDay === 28 && n.taxPct === 0);
  ok('B13 normalize: bad fee -> 0, bad mode -> reinvest, bad month -> blank', n.feePct === 0 && n.divMode === 'reinvest' && n.startMonth === '' && n.endMonth === '2024-02');
  ok('B13 normalize: a missing tax takes the market default', normalizeBacktestPlan({}, 'JSE').taxPct === 20);
  ok('B14 benchmarks: JSE and TFSA -> Satrix 40, US -> SPY', backtestBenchmark('NPN', 'JSE').ticker === 'STX40' && backtestBenchmark('NPN', 'TFSA').ticker === 'STX40' && backtestBenchmark('AAPL', 'US').ticker === 'SPY');
  ok('B14 the index fund itself has nothing to beat', backtestBenchmark('STX40', 'JSE') === null && backtestBenchmark('STX40.JO', 'TFSA') === null && backtestBenchmark('SPY', 'US') === null);
  ok('B14 Bitcoin is measured against the S&P 500', backtestBenchmark('BTC', 'CRYPTO').ticker === 'SPY' && backtestBenchmark('ETH', 'CRYPTO').ticker === 'BTC');
}

// ── C. The long-run record ───────────────────────────────────────────────────
{
  const days = weekdays('2014-01-01', '2025-12-31');
  const t0 = Date.parse('2014-01-01T12:00:00Z');
  const s = parseBacktestChart(chart(days, d => 100 * Math.pow(1.1, (Date.parse(d + 'T12:00:00Z') - t0) / (365.25 * 86400000))), 'US');
  const a = analyzeBacktestSeries(s);
  ok('C1 steady 10%/yr: 1/3/5/10-year annualised returns all ~10%',
    [1, 3, 5, 10].every(y => a.trailing[y] && Math.abs(a.trailing[y].tr - 0.1) < 0.002), JSON.stringify(Object.values(a.trailing).map(t => t && +t.tr.toFixed(4))));
  ok('C1 no dividends: price return = total return', near(a.trailing[5].tr, a.trailing[5].price, 1e-12));
  ok('C1 never fell: max drawdown 0, every 1- and 5-year hold made money',
    a.drawdown.maxPct === 0 && a.rolling.y1.pctPositive === 1 && a.rolling.y5.pctPositive === 1);
  ok('C1 steady growth has ~no volatility', a.volatility < 0.01, a.volatility);
  ok('C1 calendar years 2014-2025 are complete, each ~10%', a.calendar.length === 12 && a.calendar.every(c => !c.partial && Math.abs(c.tr - 0.1) < 0.01));
  const short = analyzeBacktestSeries(series2023(10));
  ok('C1 a one-year history has no 3/5/10-year figure', short.trailing[3] === null && short.trailing[10] === null && short.rolling.y5 === null);
}
{
  // 100 sliding to 90 through 2022 (-10%), down to 60 by 1 Mar 2023, back to
  // exactly 100 on 1 Sep 2023 (+11% year), then 120 from June 2024 (+20%).
  const days = weekdays('2022-01-03', '2024-12-31');
  const lerp = (d, a, b, va, vb) => va + (vb - va) * (Date.parse(d) - Date.parse(a)) / (Date.parse(b) - Date.parse(a));
  const px = d => (d < '2023-01-02' ? lerp(d, '2022-01-03', '2022-12-30', 100, 90)
    : d < '2023-03-01' ? lerp(d, '2023-01-02', '2023-03-01', 90, 60)
    : d < '2023-09-01' ? lerp(d, '2023-03-01', '2023-09-01', 60, 100) : d < '2024-06-03' ? 100 : 120);
  const a = analyzeBacktestSeries(parseBacktestChart(chart(days, px), 'US'));
  ok('C2 worst fall -40%, from the old high to the March low', near(a.drawdown.maxPct, -0.4, 0.002) && a.drawdown.troughDay === '2023-03-01');
  ok('C2 the old high is regained on 1 Sep 2023 (~6 months after the low)', a.drawdown.recoveredDay === '2023-09-01' && Math.abs(a.drawdown.recoveryMonths - 6) < 0.3);
  ok('C2 at a new high now: current drawdown 0', a.drawdown.currentPct === 0);
  ok('C2 best/worst complete years', a.bestYear && a.worstYear && a.bestYear.year === 2024 && a.worstYear.year === 2022, JSON.stringify([a.bestYear, a.worstYear]));
}
{
  // Quarterly 1.00 for 2016-2018, raised to 1.10 for 2019-2020, cut to 0.50 in 2021.
  const days = weekdays('2016-01-01', '2022-03-31');
  const divs = [];
  for (let y = 2016; y <= 2021; y++) ['03-15', '06-15', '09-15', '12-15'].forEach(md => divs.push([y + '-' + md, y < 2019 ? 1 : y < 2021 ? 1.1 : 0.5]));
  const s = parseBacktestChart(chart(days, 50, { divs }), 'US');
  const dv = analyzeBacktestSeries(s).dividends;
  ok('C3 quarterly payer detected (4 a year)', dv.freq === 4);
  ok('C3 yearly run rate: 4.00 (2016-18), 4.40 (2019-20), 2.00 (2021)', dv.years.map(y => +y.dps.toFixed(2)).join() === '4,4,4,4.4,4.4,2', dv.years.map(y => y.year + ':' + y.dps.toFixed(2)).join(' '));
  ok('C3 one raise, one cut, the rest flat; no current streak', dv.raises === 1 && dv.cuts === 1 && dv.flat === 3 && dv.streak === 0);
  ok('C3 5-year growth: (2.00/4.00)^(1/5)-1', near(dv.growth5, Math.pow(0.5, 0.2) - 1, 1e-12));
  // Yield uses the run rate at the last bar: the last 4 payments (all 0.50) -> 2.00 / 50.
  ok('C3 yield = run rate / price = 4%', near(dv.yield, 0.04, 1e-12));
  const tr = backtestTotalReturn(s);
  ok('C3 total return reinvests gross dividends on the ex-date', tr[tr.length - 1].tr > 1.3 && tr[0].tr === 1);
}

// ── D. Real payloads ─────────────────────────────────────────────────────────
// Each figure below was computed from the fixture by this engine and checked
// for sense against the share's actual history; they are characterization pins.
const ends = j => j.chart.result[0]._adjcloseEnds;
{
  const j = fixture('SBK.JO-2023-2026-1d.json');
  const s = parseBacktestChart(j, 'JSE');
  ok('D1 SBK: the 2025-04-25 rand-for-cents bar is dropped', !s.bars.some(b => b.day === '2025-04-25') && s.quality.droppedBars === 1);
  ok('D1 SBK: prices in rand (first close R168.09)', s.currency === 'ZAR' && near(s.bars[0].close, 168.09, 1e-9));
  ok('D1 SBK: dividends in rand (final 2022 dividend 691c = R6.91, ex 2023-04-04)', s.dividends[0].day === '2023-04-04' && near(s.dividends[0].amount, 6.91, 1e-9));
  const tr = backtestTotalReturn(s), e = ends(j);
  const trRatio = tr[tr.length - 1].tr, adjRatio = e.last / e.first, pxRatio = s.bars[s.bars.length - 1].close / s.bars[0].close;
  ok('D1 SBK: true total return ~2.20x over 2023-2026', rel(trRatio, 2.2008, 0.002), trRatio.toFixed(4));
  ok('D1 SBK: Yahoo\'s adjclose barely includes the dividends (1.675x, vs 1.671x price) - never read it',
    rel(adjRatio, 1.6754, 0.002) && Math.abs(adjRatio / pxRatio - 1) < 0.01, adjRatio.toFixed(4) + ' vs price ' + pxRatio.toFixed(4));
  const r = simulateBacktest(s, { amount: 1000, startMonth: '2023-01', endMonth: '2023-12', buyDay: 1, divMode: 'reinvest', taxPct: 20 }, { market: 'JSE' });
  ok('D1 SBK: R1,000/month through 2023, reinvested after 20% tax -> R22,858.03', r.ok && near(r.total, 22858.03, 0.05), r.total && r.total.toFixed(2));
  ok('D1 SBK: dividends R4,135.49 gross, R827.10 tax, 8 payments', near(r.dividends.gross, 4135.49, 0.05) && near(r.dividends.tax, 827.10, 0.05) && r.dividends.count === 8);
  const scrip = simulateBacktest(s, Object.assign({}, r.plan, { divMode: 'scrip' }), { market: 'JSE' });
  const payout = simulateBacktest(s, Object.assign({}, r.plan, { divMode: 'payout' }), { market: 'JSE' });
  ok('D1 SBK: scrip (tax-free shares) > reinvest > payout', scrip.total > r.total && r.total > payout.total);
}
{
  const s = parseBacktestChart(fixture('NPN.JO-2023-2026-1d.json'), 'JSE');
  const sp = k => s.splits.find(x => x.day === k);
  ok('D2 NPN: the "5000:1" record (2023-09-13) is ignored', sp('2023-09-13').status === 'ignored');
  ok('D2 NPN: the real 5:1 (2025-10-01) is already in the prices - reflected, not repaired', sp('2025-10-01').status === 'reflected' && s.quality.repairedSplits === 0);
  const i = s.bars.findIndex(b => b.day >= '2025-10-01');
  ok('D2 NPN: no jump across the split date', Math.abs(s.bars[i].close / s.bars[i - 1].close - 1) < 0.05);
  const r = simulateBacktest(s, { amount: 1000, startMonth: '2023-01', endMonth: '2023-12', buyDay: 1, divMode: 'reinvest', taxPct: 20 }, { market: 'JSE' });
  ok('D2 NPN: R1,000/month through 2023 -> R12,750.46 today', near(r.total, 12750.46, 0.05), r.total.toFixed(2));
  ok('D2 NPN: the split inside the holding period is reported', r.splits.length === 1 && r.splits[0].day === '2025-10-01');
  const dv = analyzeBacktestSeries(s).dividends;
  ok('D2 NPN: an annual payer, raised every year in the record', dv.freq === 1 && dv.cuts === 0 && dv.raises === 2);
}
{
  const j = fixture('STX40.JO-2012-2026-1mo.json');
  const raw = Object.keys(j.chart.result[0].events.dividends).length;
  const s = parseBacktestChart(j, 'JSE');
  const perYear = {};
  s.dividends.forEach(d => { const y = d.day.slice(0, 4); perYear[y] = (perYear[y] || 0) + 1; });
  ok('D3 STX40: ' + raw + ' raw distributions, duplicates collapsed', raw === 105 && s.quality.duplicateDividends === raw - s.dividends.length, s.quality.duplicateDividends);
  // Per CALENDAR year the count is not always 4: Yahoo's dating moved from
  // quarter-end to mid-month in 2024/25, so calendar 2024 holds three. What
  // proves no duplicate survived is the cadence: every gap is a quarter.
  const gaps = s.dividends.slice(1).map((d, k) => (Date.parse(d.day) - Date.parse(s.dividends[k].day)) / 86400000);
  ok('D3 STX40: every remaining gap is quarterly (45-120 days) - no duplicate survives', gaps.every(g => g >= 45 && g <= 120), JSON.stringify(perYear));
  const dv = analyzeBacktestSeries(s).dividends;
  ok('D3 STX40: quarterly payer', dv.freq === 4);
}
{
  const j = fixture('NVDA-2021-2026-1d.json');
  const s = parseBacktestChart(j, 'US');
  ok('D4 NVDA: 4:1 and 10:1 splits are reflected (Yahoo adjusted both), none repaired', s.splits.length === 2 && s.splits.every(x => x.status === 'reflected'));
  ok('D4 NVDA: pre-2024 dividends are split-adjusted (0.004)', near(s.dividends[0].amount, 0.004, 1e-9));
  const tr = backtestTotalReturn(s), e = ends(j);
  const trRatio = tr[tr.length - 1].tr, adjRatio = e.last / e.first;
  ok('D4 NVDA: close+dividends total return matches Yahoo\'s adjclose (US: adjclose is right)', rel(trRatio, adjRatio, 0.0002), trRatio.toFixed(5) + ' vs ' + adjRatio.toFixed(5));
}
{
  const j = fixture('O-2021-2026-1d.json');
  const s = parseBacktestChart(j, 'US');
  ok('D5 O: all 72 monthly dividends kept (equal amounts, not duplicates)', s.dividends.length === 72 && s.quality.duplicateDividends === 0);
  const dv = analyzeBacktestSeries(s).dividends;
  ok('D5 O: monthly payer detected', dv.freq === 12);
  ok('D5 O: 11 payments in 2024 and 13 in 2025 do NOT read as a cut', dv.cuts === 0 && dv.raises === 4, dv.years.map(y => y.year + ':' + y.dps.toFixed(3)).join(' '));
  const tr = backtestTotalReturn(s), e = ends(j);
  ok('D5 O: total return matches adjclose', rel(tr[tr.length - 1].tr, e.last / e.first, 0.0005));
}

// ── E. Wiring guards ─────────────────────────────────────────────────────────
{
  const src = f => readFileSync(join(here, '..', '..', f), 'utf8');
  const app = src('app.js'), views = src('pb-views.js'), data = src('pb-data.js'), core = src('pb-core.js'), sw = src('sw.js');
  const tabs = app.slice(app.indexOf('const ALL_TABS = ['), app.indexOf('const ALL_TAB_KEYS'));
  ok('E1 app.js registers the Calculator tab', /\['calc', 'Calculator'\]/.test(tabs));
  ok('E1 app.js binds the view from pb-views.js and does not define it', /const CalculatorView = PBViews\.CalculatorView;/.test(app) && !/function CalculatorView\b/.test(app));
  ok('E1 the tab renders inside an error boundary', /calc: React\.createElement\(ModalBoundary,/.test(app));
  const schema = app.slice(app.indexOf('const PORTFOLIO_SCHEMA = ['), app.indexOf('PBStore.configureCollections('));
  ok('E2 saved calculations are a PORTFOLIO_SCHEMA collection (pb.backtests.v1)', /name: 'backtests',\s+key: 'pb\.backtests\.v1',\s+default: \[\]/.test(schema));
  const skip = app.slice(app.indexOf('const BACKUP_SKIP'), app.indexOf(']', app.indexOf('const BACKUP_SKIP')));
  ok('E2 ...and ride the cloud backup (not in BACKUP_SKIP)', skip.length > 0 && !/pb\.backtests/.test(skip));
  ok('E3 pb-views.js defines and registers CalculatorView', /function CalculatorView\(/.test(views) && /window\.PBViews\.CalculatorView = CalculatorView;/.test(views));
  ok('E3 the view DELEGATES: no local copy of the engine', ['simulateBacktest', 'parseBacktestChart', 'analyzeBacktestSeries', 'backtestXirr', 'btRun'].every(f => !new RegExp('function ' + f + '\\b').test(views)));
  ok('E3 the view calls PBCore for the maths and PBData for the history',
    /PBCore\.simulateBacktest\(/.test(views) && /PBCore\.analyzeBacktestSeries\(/.test(views) && /PBData\.fetchBacktestSeries\(/.test(views));
  ok('E4 nothing in the engine or the view reads Yahoo\'s adjclose', !/adjclose/.test(PBCore.parseBacktestChart.toString())
    && !/adjclose/.test(PBCore.analyzeBacktestSeries.toString()) && !/adjclose/i.test(views.slice(views.indexOf('Calculator tab'))));
  ok('E5 pb-data.js parses the history with PBCore.parseBacktestChart', /PBCore\.parseBacktestChart\(/.test(data));
  const sec = core.slice(core.indexOf('Investment calculator (the Calculator tab'), core.indexOf('  const PBCore = {'));
  const secCode = sec.split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n');
  ok('E7 a plan that cannot run carries a `reason`, never a toast `code` (describe-outcome owns code:)', !/\bcode:/.test(secCode) && /reason: 'bad-amount'/.test(secCode));
}
{
  // Rand up to 2026-05-15, cents from 2026-05-18, one "ZAc" tag. Everything before the change came
  // out 100x too small: a near-total loss in the Calculator and a cliff in the growth graph.
  const s = PBCore.parseBacktestChart(fixture('EASYBF.JO-2026-units-1d.json'), 'JSE');
  const at = d => s.bars.find(b => b.day === d).close;
  ok('E4 a stretch in the wrong unit is put right (EASYBF)', near(at('2026-05-15'), 14.77, 1e-9) && near(at('2026-05-18'), 14.38, 1e-9) && s.quality.unitBars === 10, [at('2026-05-15'), at('2026-05-18'), s.quality]);
  ok('E4 ...so no day moves more than a few percent', s.bars.every((b, i) => !i || Math.abs(b.close / s.bars[i - 1].close - 1) < 0.1));
  const mk = (closes, price) => PBCore.parseBacktestChart({ chart: { result: [{ meta: { currency: 'ZAc', symbol: 'X.JO', exchangeTimezoneName: 'Africa/Johannesburg', regularMarketPrice: price },
    timestamp: closes.map((_, i) => 1780300800 + i * 86400), indicators: { quote: [{ close: closes }] } }] } }, 'JSE').bars.map(b => b.close);
  // A run of a few bars is dropped as a glitch before this; a month of them is a stretch.
  const long = [...Array(12)].map((_, i) => 500 + i), mid = [...Array(25)].map((_, i) => 5.12 + i / 100), end = [...Array(12)].map((_, i) => 537 + i);
  const flip = mk([...long, ...mid, ...end], 548);
  ok('E4 on and off: each stretch on its own', flip.length === 49 && flip.every((c, i) => near(c, 5 + i / 100, 1e-6)), flip.length);
  const crash = mk([500, 505, 510, 100, 101, 99, 40, 41, 42, 43], 43);
  ok('E4 a real crash (80%, then 60%) is left alone', near(crash[0], 5, 1e-9) && near(crash[9], 0.43, 1e-9), crash);
}
{
  const PBData = (await import('../../pb-data.js')).default;
  const urls = PBData.backtestUrls('NPN.JO', '2015-01-01', Date.UTC(2026, 11, 18, 10, 3));
  ok('E5 the history url: both Yahoo hosts, period1 = the from-day, daily, dividends + splits',
    urls.length === 2 && urls.every(u => /\/v8\/finance\/chart\/NPN\.JO\?period1=1420070400&period2=\d+&interval=1d&events=div,split$/.test(u)), urls[0]);
  ok('E5 ...with NO includePrePost (a pre/post print would stop the daily bar being a close)', urls.every(u => !/includePrePost/.test(u)));
  ok('E5 ...and period2 rounded to 10 minutes so repeat runs share a url', urls[0].includes('period2=' + Math.ceil(Date.UTC(2026, 11, 18, 10, 3) / 600000) * 600));
  ok('E5 unit trusts are not shares: no fetch, null', (await PBData.fetchBacktestSeries('F00000ABCD', 'JSE', '2015-01-01')) === null);
  const swV = +((/playbook-shell-v(\d+)/.exec(readFileSync(join(here, '..', '..', 'sw.js'), 'utf8')) || [])[1]);
  ok('E6 sw.js cache bumped past v132 for the new tab (v' + swV + ')', swV > 132);
}

console.log(failures ? `\n${failures} FAILED` : '\nall backtest checks passed');
process.exit(failures ? 1 : 0);
