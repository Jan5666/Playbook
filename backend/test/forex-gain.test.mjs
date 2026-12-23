// The Dashboard's "Forex gain/loss" (PBCore.forexGain) and the live rates behind it
// (PBData.fetchLiveRates). Until 23 Dec 2026 the rate came from a table that changes once a day, so
// the figure stood still, and in rand it was wrong: it left out every US share and showed a loss
// on every South African one.
// Run: node backend/test/forex-gain.test.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const PBCore = createRequire(import.meta.url)('../../pb-core.js');
import PBData from '../../pb-data.js';
let fails = 0;
const ok = (name, cond, detail) => { if (cond) console.log('  ok  ' + name); else { fails++; console.log('  FAIL ' + name, detail === undefined ? '' : JSON.stringify(detail)); } };
const near = (a, b, e = 0.01) => a != null && Math.abs(a - b) < e;
const rates = { USD: 1, ZAR: 18, GBP: 0.8, EUR: 0.9, AUD: 1.5 }, today = '2026-12-23';
let n = 0;
const tx = (type, ticker, market, shares, price, date, x) => ({ id: 't' + (++n), type, ticker, market, shares, price, date, createdAt: date + 'T10:00:00Z', ...x });
const pos = (ticker, market, shares, costBasis, purchaseDate, x) => ({ id: market + ticker, ticker, market, shares, costBasis, purchaseDate, fxRateAtCost: 1, ...x });
const fx = (positions, transactions = [], x = {}) => PBCore.forexGain({ positions, transactions, rates, displayCurrency: 'ZAR', today, dayRates: { '2026-01-05': 16, '2026-06-01': 17, '2026-09-01': 19 }, ...x });

console.log('A. The figure');
{
  const us = pos('AAPL', 'US', 10, 100, '2026-01-05');
  ok('A1 $1,000 of shares bought at R16, now R18: R2,000 gained', near(fx([us]).gain, 2000), fx([us]));
  ok('A2 it moves with the rate', near(fx([us], [], { rates: { ...rates, ZAR: 18.05 } }).gain, 2050) && near(fx([us], [], { rates: { ...rates, ZAR: 15 } }).gain, -1000));
  const sa = pos('NPN', 'JSE', 10, 1000, '2026-01-05', { fxRateAtCost: 16 });
  ok('A3 a rand share has none for someone who counts in rand', fx([sa]).gain === 0 && fx([sa]).days.length === 0);
  ok('A4 counted in dollars it does: R10,000 was $625 then and is $555.56 now (as it always was)', near(fx([sa], [], { displayCurrency: 'USD' }).gain, 10000 / 18 - 10000 / 16) && fx([us], [], { displayCurrency: 'USD' }).gain === 0);
  const two = [tx('buy', 'AAPL', 'US', 5, 80, '2026-01-05'), tx('buy', 'AAPL', 'US', 5, 120, '2026-06-01')];
  ok('A5 each buy at the rate of its own day', near(fx([us], two).gain, 400 * 2 + 600 * 1), fx([us], two));
  const part = [tx('buy', 'AAPL', 'US', 10, 100, '2026-01-05'), tx('sell', 'AAPL', 'US', 5, 150, '2026-05-01'), tx('buy', 'AAPL', 'US', 5, 100, '2026-06-01')];
  ok('A6 what was sold takes its part of the old rate along', near(fx([us], part).gain, 500 * 2 + 500 * 1), fx([us], part));
  const typo = [tx('buy', 'AAPL', 'US', 5, 100, '2026-01-05'), tx('buy', 'AAPL', 'US', 5, 1000000, '2026-06-01')];
  ok('A7 a mistyped price in the log does not decide the rate', near(fx([us], typo).gain, 500 * 2 + 500 * 1), fx([us], typo));
  const uk = pos('BP', 'LSE', 100, 4, '2026-01-05', { fxRateAtCost: 0.75 });
  ok('A8 pounds go by way of the dollar: 400/0.75 x 16 then, 400/0.8 x 18 now', near(fx([uk]).gain, 400 / 0.8 * 18 - 400 / 0.75 * 16), fx([uk]));
  const coin = pos('BTC', 'CRYPTO', 0.01, 900000, '2026-01-05', { costCurrency: 'ZAR', fxRateAtCost: 16 });
  ok('A9 a coin paid for in rand has none', fx([coin]).gain === 0);
  const day = fx([us, pos('MSFT', 'US', 1, 100, '2026-03-03')]);
  ok('A10 a day whose rate is not in yet: no figure, and it says which day', day.gain === null && day.days.join() === '2026-03-03', day);
  ok('A11 bought today goes by the live rate', near(fx([pos('X', 'US', 1, 100, today)]).gain, 0) && fx([us], [], { rates: null }).gain === null);
  ok('A12 the rate on a Sunday is Friday\'s', JSON.stringify(PBCore.ratesOnDays([{ day: '2026-01-01', close: 15 }, { day: '2026-01-02', close: 16 }, { day: '2026-01-05', close: 17 }], ['2026-01-04', '2026-01-05', '2025-12-01'])) === '{"2026-01-04":16,"2026-01-05":17}');
}

console.log('B. Live rates');
{
  // Trimmed from Yahoo's own answer, 23 Dec 2026.
  const meta = (c, p) => ({ symbol: c + '=X', response: [{ meta: { currency: c, symbol: (c === 'GBP' ? 'USD' : '') + c + '=X', exchangeName: 'CCY', isCMEFuture: false, fullExchangeName: 'CCY', firstTradeDate: 1070236800, regularMarketTime: 1798006572, hasPrePostMarketData: false, instrumentType: 'CURRENCY', regularMarketPrice: p } }] });
  const spark = o => ({ spark: { result: Object.entries(o).map(([c, p]) => meta(c, p)), error: null } });
  const all = { ZAR: 17.8674, GBP: 0.7816, AUD: 1.5404, EUR: 0.8901 }, codes = Object.keys(all);
  ok('B1 one answer holds them all', JSON.stringify(PBCore.parseLiveRates(spark(all), codes)) === JSON.stringify(all));
  ok('B2 the other way round, or no rates at all: not used', PBCore.parseLiveRates({ spark: { result: [{ response: [{ meta: { currency: 'USD', symbol: 'GBPUSD=X', regularMarketPrice: 1.27 } }] }] } }, codes) === null && PBCore.parseLiveRates({ spark: { result: [{ response: [{ meta: { currency: 'ZAR', symbol: 'ZARUSD=X', regularMarketPrice: 0.05 } }] }] } }, ['ZAR']) === null && PBCore.parseLiveRates({ error: 'x' }, codes) === null);
  PBData.configure({ displayCurrencies: ['USD', ...codes].map(code => ({ code })) });
  let calls = [];
  const net = (live, daily) => { calls = []; PBData._resetProxyHealth(); globalThis.fetch = async url => {
    url = decodeURIComponent(String(url)); calls.push(url);
    const body = url.includes('er-api') ? daily : live;
    if (!body) throw new Error('down');
    const text = JSON.stringify(body);
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => text, json: async () => JSON.parse(text) };
  }; };
  const table = o => ({ result: 'success', rates: { USD: 1, ...o } }), held = (r, x) => ({ base: 'USD', rates: { USD: 1, ...r }, fetchedAt: Date.now() - 6e5, source: 'Yahoo Finance', ...x });
  net(spark(all), table(all));
  const a = await PBData.fetchLiveRates(held({ ...all, ZAR: 17.8 }));
  ok('B3 Yahoo, in one request, and the daily table is not asked', a.rates.ZAR === 17.8674 && a.source === 'Yahoo Finance' && calls.length === 1, calls);
  net(spark({ ZAR: 17.9 }), table(all));
  const p = await PBData.fetchLiveRates(held(all));
  ok('B3b one currency left out does not hold the others back', p.rates.ZAR === 17.9 && p.rates.GBP === 0.7816 && p.source === 'Yahoo Finance', p);
  net(null, table({ ...all, ZAR: 17.7 }));
  ok('B4 Yahoo down for a moment: the last live rate stays, not this morning\'s', await PBData.fetchLiveRates(held(all)) === null);
  net(null, table({ ...all, ZAR: 17.7 }));
  const c = await PBData.fetchLiveRates(held(all, { fetchedAt: Date.now() - 2 * 864e5 }));
  ok('B5 down for longer, or nothing held yet: the daily table', c.rates.ZAR === 17.7 && (await PBData.fetchLiveRates(null)).rates.ZAR === 17.7);
  net(spark({ ...all, ZAR: 1.78 }), table(all));
  ok('B6 a rate a tenth off is checked against the daily table, which wins', (await PBData.fetchLiveRates(held(all))).rates.ZAR === 17.8674);
  net(spark({ ...all, ZAR: 21 }), table({ ...all, ZAR: 20.8 }));
  ok('B7 ...unless the table says so too', (await PBData.fetchLiveRates(held(all))).rates.ZAR === 21);
}

console.log('C. In the app');
{
  const app = readFileSync(new URL('../../app.js', import.meta.url), 'utf8'), views = readFileSync(new URL('../../pb-views.js', import.meta.url), 'latin1');
  ok('C1 the rate is refreshed every five minutes and with the refresh button', /usePolledRefresh\(refreshFx, 5 \* 60000/.test(app) && /refreshPricesNow\(\); refreshFx\(\);/.test(app));
  ok('C2 the Dashboard shows this figure and no other', /const fxGain = useForexGain\(/.test(views) && !/computeFxSnapshot/.test(app + views));
}
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
