// The past prices behind the growth chart are kept on the phone: opening the app draws the graph
// from them, and only what is new since is asked for, after the prices on screen.
//   node backend/test/kept-prices.test.mjs
// Rules and reasons: docs/superpowers/specs/2026-12-23-kept-prices-design.md
process.env.TZ = 'Africa/Johannesburg';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import PBCore from '../../pb-core.js';
import PBStore from '../../pb-store.js';

const require = createRequire(import.meta.url), read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
let failures = 0;
const ok = (n, c, got) => { console.log(`${c ? '  ok  ' : ' FAIL '} ${n}${c ? '' : '  — got ' + JSON.stringify(got)}`); if (!c) failures++; };
const { packDaily, unpackDaily, joinDaily, dailyDue, lastClosedDay } = PBCore;
const T = s => Date.parse(s), DAY = 864e5;
const dayOf = ms => new Date(ms).toISOString().slice(0, 10);
const weekdays = (from, to) => { const out = []; for (let t = T(from + 'T00:00:00Z'); dayOf(t) <= to; t += DAY) if (![0, 6].includes(new Date(t).getUTCDay())) out.push(dayOf(t)); return out; };

console.log('A. Packed for storage and back');
{
  const back = bars => unpackDaily(JSON.parse(JSON.stringify(packDaily({ bars, splits: [], ccy: 'USD', from: '2024-01-01', at: 1, full: 1 }))));
  const same = (a, b) => a.length === b.length && a.every((x, i) => x.day === b[i].day && Math.abs(x.close / b[i].close - 1) < 1.01e-7);
  // Real payloads: rand from cents, dollars as Yahoo's 32-bit floats, split-adjusted ones.
  for (const [f, market] of [['NPN.JO-2023-2026-1d.json', 'JSE'], ['EASYBF.JO-2026-units-1d.json', 'JSE'], ...['AAPL', 'NVDA', 'O'].flatMap(s => { try { return [[require('node:fs').readdirSync(new URL('./fixtures/backtest/', import.meta.url)).find(x => x.startsWith(s + '-')), 'US']]; } catch (_e) { return []; } })].filter(x => x[0])) {
    const { bars } = PBCore.parseBacktestChart(JSON.parse(read('backend/test/fixtures/backtest/' + f)), market), p = packDaily({ bars, splits: [], from: '', at: 1 });
    ok(`A1 ${f}: every day and close comes back, in ${((p.days.length + p.closes.length) / bars.length).toFixed(1)} characters a day`, same(bars, back(bars).bars) && (p.days.length + p.closes.length) / bars.length < 7, [bars.length, p.dp]);
  }
  const at = (day, close) => ({ day, close });
  ok('A2 a coin worth a fraction of a cent, and one worth a hundred thousand', same([at('2026-01-01', 0.00001234567), at('2026-01-02', 0.0000119)], back([at('2026-01-01', 0.00001234567), at('2026-01-02', 0.0000119)]).bars)
    && same([at('2026-01-01', 98765.4321), at('2026-01-02', 101234.5)], back([at('2026-01-01', 98765.4321), at('2026-01-02', 101234.5)]).bars));
  const gaps = [at('2025-01-01', 10), at('2025-02-04', 11), at('2025-02-05', 11), at('2025-03-12', 9), at('2026-01-02', 9.5)];
  ok('A3 weeks or months without a price', same(gaps, back(gaps).bars), back(gaps));
  const none = unpackDaily(packDaily({ bars: [], splits: [], none: true, from: '2025-01-01', at: 5, full: 5 }));
  ok('A4 "Yahoo has no such share" is kept too', none && none.none === true && none.bars.length === 0 && none.splits.length === 0, none);
  const split = unpackDaily(packDaily({ bars: gaps, splits: [{ t: 1, num: 4, den: 1, day: '2025-02-05', ratio: 4, status: 'reflected' }], from: '2025-01-01', at: 5 }));
  ok('A5 splits as the graph needs them', split.splits.length === 1 && split.splits[0].ratio === 4 && split.splits[0].status === 'reflected' && split.splits[0].day === '2025-02-05');
  const p = packDaily({ bars: gaps, splits: [], from: '2025-01-01', at: 5 });
  ok('A6 damaged ones count as nothing kept', [null, {}, { ...p, closes: p.closes.slice(0, -4) }, { ...p, days: p.days + '1' }, { ...p, at: undefined }, { ...p, dp: undefined }, { ...p, first: 'x' }].every(x => unpackDaily(x) === null));
}

console.log('B. When there is something new to ask for');
{
  ok('B1 the newest close that can be had: not while it trades, nor just after the bell', lastClosedDay('JSE', T('2026-10-14T12:00:00+02:00')) === '2026-10-13' && lastClosedDay('JSE', T('2026-10-14T17:20:00+02:00')) === '2026-10-13' && lastClosedDay('JSE', T('2026-10-14T18:00:00+02:00')) === '2026-10-14');
  ok('B2 weekends and mornings', lastClosedDay('JSE', T('2026-10-18T12:00:00+02:00')) === '2026-10-16' && lastClosedDay('JSE', T('2026-10-19T08:00:00+02:00')) === '2026-10-16' && lastClosedDay('JSE', T('2026-10-19T12:00:00+02:00')) === '2026-10-16');
  ok('B3 New York, seen from here', lastClosedDay('US', T('2026-10-14T21:59:00+02:00')) === '2026-10-13' && lastClosedDay('US', T('2026-10-14T23:00:00+02:00')) === '2026-10-14' && lastClosedDay('US', T('2026-10-15T08:00:00+02:00')) === '2026-10-14');
  ok('B4 overnight trading is not a new close', lastClosedDay('US', T('2026-12-23T05:00:00+02:00')) === '2026-12-22');
  ok('B5 coins: yesterday in UTC, weekends too', lastClosedDay('CRYPTO', T('2026-10-18T12:00:00Z')) === '2026-10-17' && lastClosedDay('CRYPTO', T('2026-10-18T00:20:00Z')) === '2026-10-16');
  const e = (at, last, x) => ({ at: T(at), bars: [{ day: '2026-10-01', close: 1 }, { day: last, close: 1 }], ...x });
  const due = (x, now, m = 'JSE') => dailyDue(x, m, T(now));
  ok('B6 opened again the same day: nothing', !due(e('2026-10-14T08:00:00+02:00', '2026-10-13'), '2026-10-14T16:00:00+02:00') && !due(e('2026-10-14T19:00:00+02:00', '2026-10-14'), '2026-10-15T09:30:00+02:00'));
  ok('B7 a session has closed since: yes, also when the day\'s own half-way price is there', due(e('2026-10-14T12:00:00+02:00', '2026-10-14'), '2026-10-15T08:00:00+02:00') && due(e('2026-10-13T19:00:00+02:00', '2026-10-13'), '2026-10-15T08:00:00+02:00'));
  ok('B8 Yahoo was late with a close: asked again, but not every minute', due(e('2026-10-15T08:00:00+02:00', '2026-10-13'), '2026-10-15T09:00:00+02:00') && !due(e('2026-10-15T08:00:00+02:00', '2026-10-13'), '2026-10-15T08:20:00+02:00'));
  ok('B9 one that stopped trading is not late: once a day', !due(e('2026-10-15T08:00:00+02:00', '2026-06-01'), '2026-10-15T12:00:00+02:00') && due(e('2026-10-14T08:00:00+02:00', '2026-06-01'), '2026-10-15T12:00:00+02:00'));
  ok('B10 nor is one Yahoo does not have', !due({ at: T('2026-10-15T08:00:00+02:00'), bars: [], none: true }, '2026-10-15T12:00:00+02:00') && due({ at: T('2026-10-14T08:00:00+02:00'), bars: [], none: true }, '2026-10-15T12:00:00+02:00'));
  ok('B11 the whole weekend: nothing', !due(e('2026-10-16T19:00:00+02:00', '2026-10-16'), '2026-10-18T20:00:00+02:00'));
}

console.log('C. The last weeks joined to what is kept');
{
  const days = weekdays('2026-08-03', '2026-10-13'), mk = (list, f = i => 100 + i) => list.map(day => ({ day, close: f(days.indexOf(day) < 0 ? days.length : days.indexOf(day)) }));
  const kept = { bars: mk(days), splits: [], ccy: 'USD' }, end = days.slice(-20);
  const tail = (list, f, x) => ({ bars: mk(list, f), splits: [], ccy: 'USD', ...x });
  let j = joinDaily(kept, tail([...end, '2026-10-14']));
  ok('C1 the new day is added, the rest stays', j && j.bars.length === days.length + 1 && j.bars.at(-1).day === '2026-10-14' && j.bars[0].close === 100);
  j = joinDaily({ ...kept, bars: [...kept.bars.slice(0, -1), { day: days.at(-1), close: 90 }] }, tail(end));
  ok('C2 a price from half-way through a day gives way to its close', j && j.bars.at(-1).close === 100 + days.length - 1 && j.bars.length === days.length, j && j.bars.at(-1));
  j = joinDaily(kept, tail(end.filter(d => d !== '2026-10-08')));
  ok('C3 a close Yahoo has dropped for now is not lost', j && j.bars.length === days.length && j.bars.some(b => b.day === '2026-10-08'));
  const s = { day: '2026-10-12', ratio: 4, status: 'reflected' };
  ok('C4 a split since: all of it again, once', joinDaily(kept, tail(end, undefined, { splits: [s] })) === null && joinDaily({ ...kept, splits: [s] }, tail(end, undefined, { splits: [{ ...s }] })) !== null);
  ok('C5 prices that no longer agree: all of it again', joinDaily(kept, tail(end, i => (100 + i) / 4)) === null && joinDaily(kept, tail(end, i => (100 + i) * 1.03)) === null);
  ok('C6 one corrected day is just taken over', (joinDaily(kept, tail(end, i => i === days.length - 5 ? 80 : 100 + i)) || { bars: [] }).bars.some(b => b.close === 80));
  ok('C7 another currency, or no days in common: all of it again', joinDaily(kept, tail(end, undefined, { ccy: 'EUR' })) === null && joinDaily(kept, tail(['2026-12-01', '2026-12-02', '2026-12-03'])) === null);
}

console.log('D. What is asked for');
// A phone: pb-data.js fresh from the start each time the app opens, with what the last time stored.
const realNow = Date.now;
function phone() {
  const p = { now: T('2026-10-14T08:00:00+02:00'), stored: null, writes: 0, asked: [], answer: {} };
  const close = day => 100 + (T(day) - T('2020-01-01')) / DAY * 0.05;
  Date.now = () => p.now;
  globalThis.fetch = async u => {
    const url = new URL(decodeURIComponent(String(u).split('url=')[1] || String(u).split('r.jina.ai/')[1]));
    const sym = decodeURIComponent(url.pathname.split('/').pop()), from = +url.searchParams.get('period1') * 1000, a = p.answer[sym] || {};
    p.asked.push({ sym, from: dayOf(from), host: url.host });
    if (a.wait) await a.wait;
    if (a.fail) return new Response('busy', { status: 503 });
    if (a.gone) return new Response(JSON.stringify({ chart: { result: null, error: { code: 'Not Found', description: 'No data found, symbol may be delisted' } } }), { status: 200 });
    const rate = /^([A-Z]{3})=X$/.exec(sym), tz = 'America/New_York', days = weekdays(dayOf(from), dayOf(p.now)).filter(d => T(d + 'T14:30:00Z') <= p.now);
    return new Response(JSON.stringify({ chart: { result: [{ meta: { currency: a.ccy || (rate ? rate[1] : 'USD'), symbol: sym, exchangeTimezoneName: tz }, timestamp: days.map(d => T(d + 'T14:30:00Z') / 1000),
      indicators: { quote: [{ close: days.map(d => (a.close || close)(d)) }] }, events: a.splits ? { splits: a.splits } : {} }], error: null } }), { status: 200 });
  };
  p.open = () => {
    delete require.cache[require.resolve('../../pb-data.js')];
    const d = require('../../pb-data.js');
    d.configure({ dailyStore: { read: () => JSON.parse(p.stored), changed: () => { p.writes++; } } });
    p.data = d; p.asked = []; p.save = () => { p.stored = JSON.stringify(d.dailyToStore()); };
    return p;
  };
  // What the graph does on opening: draw what is kept, ask for the rest.
  p.need = { start: '2024-01-01', codes: ['ZAR'], listings: [{ key: 'US:AAA', ticker: 'AAA', market: 'US', from: '2024-01-01' }, { key: 'US:BBB', ticker: 'BBB', market: 'US', from: '2025-03-03' }] };
  p.run = async (fresh) => {
    const jobs = p.data.dailyJobs(p.need), k = p.data.keptDaily(jobs), feed = k.feed;
    const before = { history: { ...feed.history }, fx: { ...feed.fx }, lacking: k.lacking.map(j => j.sym), due: k.due.map(j => j.sym), old: k.old };
    for (const j of fresh ? jobs : [...k.lacking, ...k.due]) await p.data.fetchDaily(feed, j, fresh);
    p.save();
    return { before, feed, asked: p.asked };
  };
  return p.open();
}
{
  const p = phone();
  let r = await p.run();
  ok('D1 the first time: everything', r.before.lacking.length === 3 && Object.keys(r.before.history).length === 0 && r.feed.history['US:AAA'].bars.length > 650 && r.feed.fx.ZAR.length > 650 && r.asked.every(a => a.from === '2024-01-01' || a.sym === 'BBB'), r.asked);
  const first = r.feed.history['US:AAA'].bars, size = p.stored.length;
  p.now += 3 * 36e5; r = await p.open().run();
  ok('D2 opened again: the graph is there at once and nothing is asked for', r.asked.length === 0 && r.before.lacking.length + r.before.due.length === 0 && r.before.history['US:AAA'].bars.length === first.length && r.before.fx.ZAR.length > 650, [r.asked, r.before.lacking]);
  const close = (a, b) => a.length === b.length && a.every((x, i) => x.day === b[i].day && Math.abs(x.close / b[i].close - 1) < 1.01e-7);
  ok('D3 with the same prices', close(r.before.history['US:AAA'].bars, first), r.before.history['US:AAA'].bars.length);
  p.now = T('2026-10-15T08:00:00+02:00'); r = await p.open().run();
  ok('D4 the next day: the graph at once, then the last weeks only, from one host', r.before.lacking.length === 0 && r.before.due.length === 3 && !r.before.old && r.asked.length === 3 && r.asked.every(a => a.from >= '2026-09-10') && r.feed.history['US:AAA'].bars.at(-1).day === '2026-10-14' && r.feed.history['US:AAA'].bars.length === first.length + 1, r.asked);
  ok('D5 the years stay as they were', r.feed.history['US:AAA'].bars[0].day === first[0].day && Math.abs(p.stored.length - size) < 60, [size, p.stored.length]);
  p.now = T('2026-10-16T08:00:00+02:00'); p.answer = { AAA: { fail: true } }; r = await p.open().run();
  ok('D6 it does not load: what is kept stays, and is asked for again next time', r.feed.history['US:AAA'].bars.at(-1).day === '2026-10-14' && r.feed.history['US:BBB'].bars.at(-1).day === '2026-10-15' && (await p.open().run()).before.due.join() === 'AAA', r.feed.history['US:AAA'].bars.at(-1));
  p.answer = {}; p.now = T('2026-10-22T08:00:00+02:00'); r = await p.open().run();
  ok('D7 a week away: says it is behind', r.before.old && r.feed.history['US:AAA'].bars.at(-1).day === '2026-10-21');
}
{
  const p = phone(); await p.run();
  // Four for one: Yahoo restates every close there is.
  p.now = T('2026-10-15T08:00:00+02:00');
  p.answer = { AAA: { close: d => (100 + (T(d) - T('2020-01-01')) / DAY * 0.05) / 4, splits: { a: { date: T('2026-10-14T14:30:00Z') / 1000, numerator: 4, denominator: 1 } } } };
  let r = await p.open().run(); const h = r.feed.history['US:AAA'];
  ok('D8 a split: all of it is asked for again, in today\'s shares', r.asked.some(a => a.sym === 'AAA' && a.from === '2024-01-01') && h.bars[0].close < 50 && h.splits.length === 1 && Math.max(...h.bars.slice(1).map((b, i) => Math.abs(b.close / h.bars[i].close - 1))) < 0.05, [r.asked, h.bars[0]]);
  p.now = T('2026-10-16T08:00:00+02:00'); r = await p.open().run();
  ok('D9 and only that once', r.asked.filter(a => a.sym === 'AAA').length === 1 && r.asked.every(a => a.from > '2026-09-01'), r.asked);
  p.now = T('2026-10-19T08:00:00+02:00'); p.answer = { ...p.answer, BBB: { gone: true } }; r = await p.open().run();
  ok('D10 a share Yahoo stops listing keeps the prices it had', r.feed.history['US:BBB'].bars.length > 300 && !r.feed.history['US:BBB'].none, r.feed.history['US:BBB'].bars.length);
  p.now += 45 * DAY; r = await p.open().run();
  ok('D11 now and then all of it is asked for again', r.asked.some(a => a.sym === 'AAA' && a.from === '2024-01-01'), r.asked);
}
{
  const p = phone(); await p.run();
  p.need = { ...p.need, listings: [{ ...p.need.listings[0], from: '2023-01-02' }, p.need.listings[1], { key: 'JSE:CCC', ticker: 'CCC', market: 'JSE', from: '2026-01-05' }, { key: 'TFSA:CCC', ticker: 'CCC', market: 'TFSA', from: '2025-01-06' }] };
  let r = await p.open().run();
  ok('D12 bought earlier than thought, or new: just those', r.before.lacking.join() === 'AAA,CCC.JO' && r.feed.history['US:AAA'].bars[0].day === '2023-01-02' && !r.asked.some(a => a.sym === 'BBB'), r.asked);
  ok('D13 meanwhile the graph has the part that is kept', r.before.history['US:AAA'].bars[0].day === '2024-01-01');
  ok('D14 one share in two accounts is asked for once, from the earlier day', r.feed.history['JSE:CCC'] === r.feed.history['TFSA:CCC'] && r.asked.filter(a => a.sym === 'CCC.JO').every(a => a.from === '2025-01-06'), r.asked);
  r = await p.open().run(true);
  ok('D15 "Try again" asks for all of it, whatever is kept', new Set(r.asked.filter(a => a.from < '2025-06-01').map(a => a.sym)).size === 4, r.asked);
}
{
  const p = phone(); p.answer = { 'ZAR=X': { ccy: 'EUR' }, AAA: { gone: true } };
  let r = await p.run();
  ok('D16 another currency\'s rates are not kept', !r.feed.fx.ZAR && !Object.keys(JSON.parse(p.stored)).some(k => /ZAR/.test(k)));
  ok('D17 a share Yahoo does not have: remembered for the day', r.feed.history['US:AAA'].none && (p.now += 36e5, p.answer = {}, r = await p.open().run(), !r.asked.some(a => a.sym === 'AAA')) && r.before.history['US:AAA'].none, r.asked);
  p.now += DAY; r = await p.open().run();
  ok('D18 and then asked for again', r.feed.history['US:AAA'].bars.length > 600);
}
{
  // A report import and the forex card ask for the same prices, and don't store them.
  const p = phone(); await p.data.fetchDailyCloses('AAA', 'US', '2024-01-01'); await p.data.fetchDailyCloses('ZZZ', 'US', '2026-01-01');
  ok('D19 only what the graph uses is stored', p.writes === 0 && Object.keys(p.data.dailyToStore()).length === 0);
  const n = p.asked.length, r = await p.run();
  ok('D20 it takes over what they already have', !p.asked.slice(n).some(a => a.sym === 'AAA') && r.before.history['US:AAA'] && Object.keys(JSON.parse(p.stored)).sort().join() === 'AAA,BBB,ZAR%3DX', Object.keys(JSON.parse(p.stored)));
}
{
  // Both at once, the shorter one landing last: it must not push out the longer one.
  const p = phone(); let go; const jobs = p.data.dailyJobs(p.need), zar = jobs.find(j => j.ccy);
  const real = globalThis.fetch; globalThis.fetch = async u => { if (/period1%3D1767/.test(String(u))) await new Promise(f => { go = f; }); return real(u); };
  const short = p.data.fetchDailyRates('ZAR', '2026-01-05'); await new Promise(f => setTimeout(f, 5));
  await p.data.fetchDaily({ history: {}, fx: {} }, zar); go && go(); const got = await short; p.save();
  ok('D21 two requests at once: the longer one is kept', got.length > 0 && JSON.parse(p.stored)['ZAR%3DX'].from === '2024-01-01', JSON.parse(p.stored)['ZAR%3DX']);
}
{
  const p = phone(); await p.run();
  const st = JSON.parse(p.stored); st.OLD = { ...st.AAA, at: p.now - 61 * DAY };
  for (let i = 0; i < 600; i++) st['X' + i] = { ...st.AAA, at: p.now - DAY - i };
  p.stored = JSON.stringify(st); p.open(); p.data.keptDaily(p.data.dailyJobs(p.need));
  const out = p.data.dailyToStore(), n = Object.keys(out).length;
  ok('D22 stays within its room, the newest first, and drops what is no longer in the book', JSON.stringify(out).length < 1.01e6 && n > 100 && n < 603 && out.AAA && out.BBB && !out.OLD && out.X0 && !out.X599, [n, JSON.stringify(out).length]);
  p.stored = '{"AAA":{"at":5,"from":"2024-01-01","days":"01","closes":"+5"},"BBB":7}';
  ok('D23 damaged storage: asked for as if new', (await p.open().run()).before.lacking.length === 3);
  p.stored = 'null'; ok('D24 so is none', (await p.open().run()).before.lacking.length === 3);
}
Date.now = realNow;

console.log('E. After the prices on screen');
{
  const timers = []; const mk = () => PBStore.createAfterPrices({ setTimeout: (f, ms) => timers.push({ f, ms }) - 1, clearTimeout: i => { if (timers[i]) timers[i].f = () => {}; } });
  let a = mk(), log = []; a.afterPrices(() => log.push(1));
  const waited = log.length === 0; a.sweeping(true); a.sweeping(false);
  ok('E1 waits for the sweep the app opens with, even before it starts', waited && log.join() === '1');
  a.afterPrices(() => log.push(2)); ok('E2 at once when none is running', log.join() === '1,2');
  a.sweeping(true); a.afterPrices(() => log.push(3)); const off = a.afterPrices(() => log.push(4)); off(); a.sweeping(false); a.sweeping(false);
  ok('E3 waits for a later one too, runs once, and can be called off', log.join() === '1,2,3', log);
  a = mk(); log = []; a.afterPrices(() => log.push('late')); timers.at(-1).f(); a.sweeping(false);
  ok('E4 a sweep that never ends does not hold it for ever', log.join() === 'late' && timers.at(-1).ms <= 60000, log);
}

console.log('F. The graph');
{
  const src = read('pb-views.js'), code = src.slice(src.indexOf('const CHART_MONTHS'), src.indexOf('// "This share split since you bought it"')) + '\n' + src.slice(src.indexOf('function calcNiceStep('), src.indexOf('function calcAxisMoney('));
  const now = T('2026-10-14T10:00:00Z'), bars = weekdays('2025-10-01', '2026-10-13').map((day, i) => ({ day, close: 100 + i * 0.2 }));
  function mount(kept, props) {
    const effects = [], sets = [], asked = []; let i = 0, go = null;
    class FDate extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }
    const ctx = { Date: FDate, setTimeout, clearTimeout, React: { Fragment: 'F', memo: f => f, createElement: (t, p, ...k) => ({ t, p: p || {}, k }) },
      useState: v => { const n = i++; return [typeof v === 'function' ? v() : v, x => sets.push([n, x])]; }, useCallback: f => f, useMemo: f => f(), useRef: v => ({ current: v }), useEffect: f => effects.push(f), useContainerWidth: () => [{ current: null }, 340],
      window: { PBApp: { fmtCcy: (v, c) => c + v.toFixed(2), fmtCcySigned: (v, c) => c + v.toFixed(2) } }, marketCurrency: PBCore.marketCurrency, CURRENCY_SYMBOLS: { USD: '$' },
      PBStore: { usePricesMap: () => ({ 'US:X': { price: 160 } }), useSetting: () => false, whenCalm: f => f(), afterPrices: f => { go = f; return () => { go = null; }; } },
      PBCore: { ...PBCore, localDateKey: ms => PBCore.localDateKey(ms == null ? now : ms) },
      PBData: { dailyJobs: n => n.listings.map(l => ({ sym: l.ticker, keys: [l.key] })), keptDaily: jobs => { const k = kept(jobs); return { feed: { history: {}, fx: {} }, lacking: [], due: [], old: false, ...k }; }, fetchDaily: async (feed, j, fresh) => { asked.push(j.sym + (fresh ? '!' : '')); feed.history[j.keys[0]] = { bars, splits: [] }; } } };
    vm.createContext(ctx); vm.runInContext(code + ';out = PortfolioLineChart;', ctx);
    const seen = []; const walk = x => { if (Array.isArray(x)) return x.forEach(walk); if (!x || !x.t) return; if (typeof x.t === 'function') return walk(x.t(x.p)); seen.push(...String(x.p.className || '').split(' ')); walk(x.k); };
    walk(ctx.out({ positions: [{ id: 'x', ticker: 'X', market: 'US', shares: 10, costBasis: 100, purchaseDate: '2025-10-01' }], transactions: [], contributions: [], displayCurrency: 'USD', fxRates: { rates: { USD: 1 } }, ...props }));
    return { seen, sets, asked, effect: effects[0], prices: () => go && go(), waits: () => !!go };
  }
  const tick = () => new Promise(f => setTimeout(f, 5)), feed = { history: { 'US:X': { bars, splits: [] } }, fx: {} };
  let m = mount(() => ({ feed }));
  ok('F1 drawn from the first frame out of what is kept, with no sign of loading', m.seen.includes('growth-line') && !m.seen.includes('growth-skeleton') && !m.seen.includes('growth-busy'), m.seen);
  m.effect(); await tick(); ok('F2 nothing new: nothing is asked for', m.asked.length === 0 && !m.waits());
  m = mount(jobs => ({ feed, due: jobs })); const quiet = !m.seen.includes('growth-busy'); m.effect(); await tick(); const before = m.asked.length;
  m.prices(); await tick(); ok('F3 a day behind: asked for once the prices are in, without a word', quiet && before === 0 && m.asked.join() === 'X' && !m.sets.some(([n, v]) => n === 2 && v === true), [before, m.asked, m.sets]);
  m = mount(jobs => ({ lacking: jobs })); m.effect(); await tick(); ok('F4 nothing kept: the skeleton, and asked for at once', m.seen.includes('growth-skeleton') && m.asked.join() === 'X' && !m.waits() && m.sets.some(([n, v]) => n === 2 && v === false), m.asked);
  m = mount(jobs => ({ feed, due: jobs, old: true })); ok('F5 days behind: the line is there and says it is being updated', m.seen.includes('growth-line') && m.seen.includes('growth-busy'));
  m = mount(jobs => ({ feed, due: jobs })); const stop = m.effect(); await tick(); stop(); ok('F6 left before the prices were in: called off', !m.waits() && m.asked.length === 0);
}

console.log('G. In app.js');
{
  const app = read('app.js'), block = app.slice(app.indexOf('const BACKUP_PREFIX'), app.indexOf('// ─── Cloud-backup crypto'));
  function full(room) {
    const map = new Map(), localStorage = { get length() { return map.size; }, key: i => [...map.keys()][i] ?? null, getItem: k => map.has(k) ? map.get(k) : null, removeItem: k => map.delete(k),
      setItem: (k, v) => { let n = v.length; map.forEach((x, y) => { if (y !== k) n += x.length; }); if (n > room) throw new Error('QuotaExceededError'); map.set(k, v); } };
    const ctx = vm.createContext({ localStorage, console: { warn() {} } }); vm.runInContext(block + ';out = { LS, gatherBackup, applyBackup, DAILY_KEY };', ctx);
    return { ...ctx.out, map };
  }
  let a = full(1000); a.LS.set(a.DAILY_KEY, 'x'.repeat(800));
  ok('G1 the phone is full: the kept prices go, the trade is saved', a.LS.set('pb.transactions.v1', 'y'.repeat(500)) === true && a.LS.get('pb.transactions.v1').length === 500 && a.map.get(a.DAILY_KEY) === undefined);
  ok('G2 they never push anything out themselves', a.LS.set(a.DAILY_KEY, 'x'.repeat(800)) === false && a.LS.get('pb.transactions.v1').length === 500);
  a = full(1000); a.LS.set(a.DAILY_KEY, 'x'.repeat(800));
  ok('G3 the same when a backup is put back', a.applyBackup({ keys: { 'pb.positions.v2': JSON.stringify('z'.repeat(600)) } }) === 1 && a.LS.get('pb.positions.v2').length === 600);
  a = full(1000); ok('G4 still full without them: said so, as before', a.LS.set('pb.transactions.v1', 'y'.repeat(2000)) === false);
  a = full(5000); a.LS.set(a.DAILY_KEY, 'x'); ok('G5 they are not in a backup', !(a.DAILY_KEY in a.gatherBackup().keys));
  ok('G6 wired: read, written when it settles and when the app is put away, and the sweep says when it is over', /dailyStore: \{ read: \(\) => LS\.get\(DAILY_KEY, null\), changed: dailyWrites\.schedule \}/.test(app) && /if \(document\.hidden\) dailyWrites\.flush\(\)/.test(app)
    && /sweepActiveRef\.current = true;\s*PBStore\.sweeping\(true\)/.test(app) && /if \(seq === sweepSeqRef\.current\) PBStore\.sweeping\(false\)/.test(app));
}

if (failures) { console.log(`\n${failures} FAILED`); process.exit(1); }
console.log('\nALL PASSED');
