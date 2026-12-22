// The crypto stock card's USD/ZAR switch (2026-12-17).
//   node backend/test/quote-ccy.test.mjs
//
// The card re-prices a dollar quote in rand at ONE live rate. Four ways that goes
// quietly wrong, each pinned below:
//   1. a price field is missed and keeps printing dollars behind an "R" (the
//      field list is checked against the REAL quote the parser builds, so a new
//      amount field added there fails here until someone decides about it);
//   2. a percentage gets scaled as if it were an amount;
//   3. no rate yet -> a dollar figure printed as rand (must decline instead);
//   4. a rand alert target is stored as if it were dollars (the Worker cron and
//      PBCore alert eval watch the native price, so the card must convert back).
import PBCore from '../../pb-core.js';
import PBContent from '../../pb-content.js';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const modSrc = readFileSync(join(ROOT, 'pb-modals.js'), 'utf8');
const appSrc = readFileSync(join(ROOT, 'app.js'), 'utf8');

let failures = 0;
const ok = (name, cond, extra) => { console.log(`${cond ? '  ok  ' : ' FAIL '} ${name}${extra ? ' — ' + extra : ''}`); if (!cond) failures++; };
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));
const { convertQuoteCcy, QUOTE_PRICE_FIELDS, parseYahooQuote } = PBCore;
const rates = { USD: 1, ZAR: 18.25, GBP: 0.79 };

ok('exports convertQuoteCcy', typeof convertQuoteCcy === 'function');
ok('exports QUOTE_PRICE_FIELDS', Array.isArray(QUOTE_PRICE_FIELDS) && QUOTE_PRICE_FIELDS.length > 0);

// ── 1. The conversion itself ────────────────────────────────────────────────
const btc = {
  price: 100000, prevClose: 98000, change: 2000, changePct: 2000 / 98000 * 100,
  yearHigh: 126000, yearLow: 74000, dayHigh: 101000, dayLow: 97500, volume: 4.2e10,
  extPrice: null, extChange: null, extChangePct: null, extKind: null,
  currency: 'USD', marketState: 'REGULAR', shortName: 'Bitcoin USD',
  regularMarketTime: 1765900000000, sessionDay: '2026-12-16', fetchedAt: 1765900001000, source: 'yahoo'
};
const z = convertQuoteCcy(btc, 'USD', 'ZAR', rates);
ok('price scales at the live rate', near(z.price, 1825000));
ok('prevClose scales', near(z.prevClose, 98000 * 18.25));
ok('change (an amount) scales', near(z.change, 2000 * 18.25));
ok('52W high/low scale', near(z.yearHigh, 126000 * 18.25) && near(z.yearLow, 74000 * 18.25));
ok('day high/low scale', near(z.dayHigh, 101000 * 18.25) && near(z.dayLow, 97500 * 18.25));
ok('changePct is NOT scaled (a % is the same at one rate)', z.changePct === btc.changePct);
ok('...and still agrees with the converted amounts', near((z.price - z.prevClose) / z.prevClose * 100, z.changePct));
ok('volume (a count) is not scaled', z.volume === btc.volume);
ok('times, session and labels pass through', z.regularMarketTime === btc.regularMarketTime
  && z.sessionDay === btc.sessionDay && z.fetchedAt === btc.fetchedAt && z.shortName === btc.shortName && z.source === 'yahoo');
ok('null ext fields stay null (not 0, not NaN)', z.extPrice === null && z.extChange === null && z.extChangePct === null);
ok('currency is relabelled', z.currency === 'ZAR');
ok('the input quote is not mutated', btc.price === 100000 && btc.currency === 'USD');

const ext = convertQuoteCcy({ ...btc, extPrice: 100500, extChange: 500, extChangePct: 0.5, extKind: 'post', regPrice: 100000 }, 'USD', 'ZAR', rates);
ok('ext price + ext change scale; ext % does not', near(ext.extPrice, 100500 * 18.25) && near(ext.extChange, 500 * 18.25) && ext.extChangePct === 0.5);
ok('regPrice (spread in from an ext reading) scales', near(ext.regPrice, 100000 * 18.25));

ok('same currency → the SAME object (keeps React.memo happy)', convertQuoteCcy(btc, 'USD', 'USD', rates) === btc);
ok('no rate table → null, never a dollar figure dressed as rand', convertQuoteCcy(btc, 'USD', 'ZAR', null) === null);
ok('rate missing for the target → null', convertQuoteCcy(btc, 'USD', 'ZAR', { USD: 1 }) === null);
ok('zero rate → null', convertQuoteCcy(btc, 'USD', 'ZAR', { USD: 1, ZAR: 0 }) === null);
ok('no quote → passes through', convertQuoteCcy(null, 'USD', 'ZAR', rates) === null && convertQuoteCcy(undefined, 'USD', 'ZAR', rates) === undefined);
ok('round trip USD→ZAR→USD is the identity', near(convertQuoteCcy(z, 'ZAR', 'USD', rates).price, 100000));

// ── 2. The field list vs the quote the parser REALLY builds ─────────────────
// Every numeric field on a real parsed quote must be either an amount (in
// QUOTE_PRICE_FIELDS, so it converts) or on this list of non-amounts. A new
// field that is neither fails here: decide which it is before it ships.
const NOT_AMOUNTS = new Set(['changePct', 'extChangePct', 'volume', 'regularMarketTime', 'fetchedAt', 'extAsOf', 'regAsOf']);
const T = Date.parse('2026-12-16T12:00:00Z') / 1000;
const parsed = parseYahooQuote({
  meta: {
    currency: 'USD', symbol: 'BTC-USD', instrumentType: 'CRYPTOCURRENCY',
    regularMarketPrice: 100000, regularMarketPreviousClose: 98000, chartPreviousClose: 97000,
    fiftyTwoWeekHigh: 126000, fiftyTwoWeekLow: 74000, regularMarketDayHigh: 101000, regularMarketDayLow: 97500,
    regularMarketVolume: 4.2e10, regularMarketTime: T, shortName: 'Bitcoin USD', marketState: 'REGULAR'
  },
  timestamp: [T - 86400, T],
  indicators: { quote: [{ close: [98000, 100000], open: [97000, 98000], high: [99000, 101000], low: [96000, 97500], volume: [1, 1] }] }
}, 'CRYPTO', { now: T * 1000 + 60000 });
ok('fixture parses to a quote', !!parsed && near(parsed.price, 100000));
const numericKeys = Object.keys(parsed || {}).filter(k => typeof parsed[k] === 'number');
const unclassified = numericKeys.filter(k => !QUOTE_PRICE_FIELDS.includes(k) && !NOT_AMOUNTS.has(k));
ok('every numeric field of a real quote is classified', unclassified.length === 0, unclassified.join(', '));
// The ext reading is spread onto the quote in pb-data; its amount fields too.
const extSrc = PBCore.deriveIntradayExt.toString();
for (const k of ['extPrice', 'extChange', 'regPrice']) {
  ok(`ext reading field ${k} is still produced and is in the list`, new RegExp('\\b' + k + '\\s*[:,]').test(extSrc) && QUOTE_PRICE_FIELDS.includes(k));
}
const pz = convertQuoteCcy(parsed, 'USD', 'ZAR', rates);
ok('every amount on the real quote converts', QUOTE_PRICE_FIELDS.every(k => typeof parsed[k] !== 'number' || near(pz[k], parsed[k] * 18.25)));

// ── 3. Key stats in rand (the REAL FundamentalsBlock, rendered in a vm) ──────
const fbStart = modSrc.indexOf('\nfunction fmtLarge(');
const fbAt = modSrc.indexOf('\nfunction FundamentalsBlock(');
ok('pb-modals still declares fmtLarge and FundamentalsBlock', fbStart > 0 && fbAt > fbStart);
const fbEnd = modSrc.indexOf('\n}\n', fbAt);
const el = (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(Infinity).filter(k => k != null && k !== false) });
const ctx = {
  React: { createElement: el, Fragment: 'Fragment', memo: (x) => x },
  PBCore, PBContent,
  MARKET_CURRENCY: PBCore.MARKET_CURRENCY,
  CURRENCY_SYMBOLS: PBContent.CURRENCY_SYMBOLS,
  window: { PBApp: { fmt: (n, m) => (PBCore.MARKET_CURRENCY[m] || PBCore.MARKET_CURRENCY.US).sym + Number(n).toFixed(2) } },
  console
};
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(modSrc.slice(fbStart, fbEnd + 3) + '\nglobalThis.__FB = FundamentalsBlock;', ctx);
const FB = ctx.__FB;
const cells = (tree) => {
  const out = {};
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (n.props && n.props.className === 'fund-cell') {
      const [label, value, sub] = n.kids;
      out[label.kids[0]] = [value.kids[0], sub ? sub.kids[0] : null];
      return;
    }
    (n.kids || []).forEach(walk);
  };
  walk(tree);
  return out;
};
const cryptoFund = { data: { marketCap: 2.0e12, marketCapCurrency: 'USD', currency: 'USD' } };
const usdCard = cells(FB({ fundamentals: cryptoFund, quote: btc, market: 'CRYPTO', fxRates: { rates } }));
ok('USD view unchanged: cap in dollars, no sub', usdCard['Market cap'][0] === '$2.00T' && usdCard['Market cap'][1] === null);
ok('USD view unchanged: day range in dollars', usdCard['Day range'][0] === '$97,500.00 – $101,000.00');
ok('USD view unchanged: 52W range in dollars', usdCard['52W range'][0] === '$74,000.00 – $126,000.00');
const zarCard = cells(FB({ fundamentals: cryptoFund, quote: btc, market: 'CRYPTO', fxRates: { rates }, priceView: 'ZAR' }));
ok('ZAR view: cap in rand with the dollar figure beneath', zarCard['Market cap'][0] === 'R36.50T' && zarCard['Market cap'][1] === '$2.00T');
ok('ZAR view: day range in rand', zarCard['Day range'][0] === 'R1,779,375.00 – R1,843,250.00', zarCard['Day range'][0]);
ok('ZAR view: 52W range in rand', zarCard['52W range'][0] === 'R1,350,500.00 – R2,299,500.00', zarCard['52W range'][0]);
ok('ZAR view: volume is a count, untouched', zarCard['Volume'][0] === usdCard['Volume'][0]);
const noRate = cells(FB({ fundamentals: cryptoFund, quote: btc, market: 'CRYPTO', fxRates: { rates: { USD: 1 } }, priceView: 'ZAR' }));
ok('ZAR view with no rate falls back to dollars (never $ figures behind R)',
  noRate['Day range'][0] === '$97,500.00 – $101,000.00' && noRate['Market cap'][0] === '$2.00T');

// ── 4. The card's wiring (source guards on DetailModal) ─────────────────────
const dmAt = modSrc.indexOf('\nfunction DetailModal(');
const dmEnd = modSrc.indexOf('\nfunction ', dmAt + 10);
const dm = modSrc.slice(dmAt, dmEnd);
ok('DetailModal found', dmAt > 0 && dm.length > 1000);
ok('the switch is crypto-only', /const isCryptoCard = !isIndicator && market === 'CRYPTO';/.test(dm));
ok('it opens in dollars every time: plain useState, reset per coin, never persisted',
  /useState\(ccy\)/.test(dm) && /setViewCcy\(ccy\);\s*\}, \[ticker, market\]\)/.test(dm)
  && !/usePersistedState\([^)]*[vV]iewCcy/.test(dm) && !/useSetting\([^)]*[cC]cy/.test(dm));
ok('converts through PBCore.convertQuoteCcy (one kernel)', dm.includes('PBCore.convertQuoteCcy(quote, ccy, \'ZAR\', fxTable)'));
ok('headline price, chart and 52W read the shown quote',
  dm.includes('React.createElement(PriceBlock, { quote: shownQuote,') && dm.includes('quote: shownQuote,') && dm.includes('fmtPx(shownQuote.yearHigh)'));
ok('chart gets the converted history', dm.includes('history: shownHistory,'));
ok('key stats get the view currency', dm.includes("priceView: showZar ? 'ZAR' : null"));
ok('"Your position" still values in its cost currency off the RAW quote', dm.includes('valuePositionInCostCcy(pos, quote, rates)'));
ok('a rand alert target is converted back before it is stored',
  dm.includes('const tn = targetToNative(t);') && dm.includes('onAddAlert(ticker, market, dir, tn, note);')
  && !dm.includes('onAddAlert(ticker, market, dir, t, note);'));
ok('stored alert targets are shown in the view currency', dm.includes('fmtStoredTarget(a.targetPrice)'));
ok('PriceBlock accepts a currency override', /const sym = currency && CURRENCY_SYMBOLS\[currency\]/.test(appSrc));

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
