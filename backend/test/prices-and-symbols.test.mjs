// Coin symbols, share classes, small prices, market cap (BUG_REPORT #33, #26, #11, #32, #17, #15).
//   node backend/test/prices-and-symbols.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import PBCore from '../../pb-core.js';
import PBContent from '../../pb-content.js';
const { yahooSymbol, cryptoTickerFromYahoo, usClassTicker, fmtPrice, priceInputValue, fmtQty, fundamentalsMoney, combineSectorSeries, CRYPTO_YAHOO } = PBCore;
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
let failures = 0;
const ok = (n, c, got) => { console.log(`${c ? '  ok  ' : ' FAIL '} ${n}${c ? '' : '  - got ' + JSON.stringify(got)}`); if (!c) failures++; };
const eq = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), got);

// ── #33 symbols ──
eq('UNI asks for the coin that is Uniswap', yahooSymbol('UNI', 'CRYPTO'), 'UNI7083-USD');
eq('a stored "UNI-USD" too', yahooSymbol('UNI-USD', 'CRYPTO'), 'UNI7083-USD');
eq('MATIC and POL are one coin', [yahooSymbol('MATIC', 'CRYPTO'), yahooSymbol('POL', 'CRYPTO')], ['POL28321-USD', 'POL28321-USD']);
// The bare symbols are other coins with a price of their own (ARbit at $0.0006, "TON
// Token" at $0.0014), so nothing looked broken: the app just showed the wrong coin.
eq('ARB is Arbitrum and TON is Toncoin', ['ARB', 'TON', 'ARB-USD'].map(t => yahooSymbol(t, 'CRYPTO')), ['ARB11841-USD', 'TON11419-USD', 'ARB11841-USD']);
eq('and a search result for them books the plain ticker', ['ARB11841', 'TON11419'].map(cryptoTickerFromYahoo), ['ARB', 'TON']);
eq('a holding saved under the numbered code still asks for it', ['ARB11841', 'TON11419', 'TAO22974'].map(t => yahooSymbol(t, 'CRYPTO')), ['ARB11841-USD', 'TON11419-USD', 'TAO22974-USD']);
{ // A phone that saved the wrong coin's price: the right one is >100x higher, so the
  // plausibility guard holds it once, then believes it. It must not stay held.
  const t0 = Date.UTC(2026, 11, 23, 12), wrong = { price: 0.000629, fetchedAt: t0 - 60e3 }, right = { price: 0.105, fetchedAt: t0 };
  const first = PBCore.guardQuote(wrong, right, t0), later = PBCore.guardQuote(first.quote, right, t0 + 6 * 60e3);
  eq('the wrong saved price is replaced within minutes', [first.rejected, later.rejected, later.quote.price], [true, false, 0.105]);
}
eq('coins that worked are untouched', ['BTC', 'ETH', 'SHIB'].map(t => yahooSymbol(t, 'CRYPTO')), ['BTC-USD', 'ETH-USD', 'SHIB-USD']);
eq('a share with a coin\'s ticker is untouched', yahooSymbol('APT', 'US'), 'APT');
eq('a search result books the plain ticker', ['UNI7083', 'POL28321', 'RENDER', 'BTC'].map(cryptoTickerFromYahoo), ['UNI', 'POL', 'RENDER', 'BTC']);
const ctx = { window: {} }; ctx.globalThis = ctx; vm.createContext(ctx);
const data = read('data.js');
for (const gone of ["ticker:'DIVTRX'", "ticker:'STXID'", "ticker:'MATIC'", "ticker:'RNDR'", "name:'Afterpay'"]) ok('not suggested: ' + gone, !data.includes(gone));
for (const t of ['POL', 'RENDER']) ok(t + ' has a logo file entry', !!PBContent.logoFor(t, 'CRYPTO'));

// ── #26 share classes ──
eq('BRK.B is BRK-B on Yahoo', ['BRK.B', 'BF.B', 'BRK-B', 'AAPL'].map(t => yahooSymbol(t, 'US')), ['BRK-B', 'BF-B', 'BRK-B', 'AAPL']);
eq('exchange suffixes are not classes', ['VOD.L', 'BMW.F', 'NPN.JO'].map(t => usClassTicker(t, 'US')), ['VOD.L', 'BMW.F', 'NPN.JO']);
eq('other markets are left alone', usClassTicker('ABC.B', 'LSE'), 'ABC.B');

// ── #11 / #32 printing ──
eq('ordinary prices print as before', [fmtPrice(342.5), fmtPrice(64999), fmtPrice(1)], ['342.50', '64,999.00', '1.00']);
eq('small coins keep their digits', [fmtPrice(0.00000313), fmtPrice(0.0479), fmtPrice(0.5)], ['0.00000313', '0.0479', '0.50']);
eq('a move is as precise as its price', fmtPrice(0.0012, 0.0479), '0.0012');
eq('no price', [fmtPrice(null), fmtPrice(NaN), fmtPrice(0)], ['\u2014', '\u2014', '0.00']);
eq('input boxes: no grouping, no exponent', [64999, 0.00000313, 0.05, 1e-9].map(priceInputValue), ['64999.00', '0.00000313', '0.05', '0.000000001']);
eq('an input value reads back as the price', [64999, 0.00000313, 0.0479].map(v => PBCore.parseDecimal(priceInputValue(v))), [64999, 0.00000313, 0.0479]);
eq('share counts without float noise', [0.060000000000000005, 12, 1.2308].map(fmtQty), ['0.06', '12', '1.2308']);

// ── #17 market cap = shares x price, only where that is right ──
const f = (o) => ({ sharesOut: 1000e6, revenue: 50e9, currency: 'USD', marketCapCurrency: 'USD', ...o });
const rates = { USD: 1, ZAR: 18, GBP: 0.75 };
const q = (price, longName) => ({ price, longName });
let m = fundamentalsMoney(f(), 'US', rates, q(200, 'Apple Inc.'));
eq('a US company: worked out and marked', [m.capUsd, m.capDerived], [200e9, true]);
m = fundamentalsMoney(f({ marketCap: 5e9 }), 'US', rates, q(200, 'Apple Inc.'));
eq('a reported cap always wins', [m.capUsd, m.capDerived], [5e9, false]);
m = fundamentalsMoney(f({ marketCapCurrency: 'ZAR' }), 'JSE', rates, q(700, 'Naspers Limited'));
eq('Naspers: rand price, dollar statements', [m.capNative, m.capCcy, Math.round(m.capUsd)], [700e9, 'ZAR', Math.round(700e9 / 18)]);
for (const n of ['Shell plc', 'Vodafone Group Public Limited Company', 'BHP Group Limited', '']) {
  eq('no guess for a foreign or unnamed US listing: ' + (n || '(none)'), fundamentalsMoney(f(), 'US', rates, q(80, n)).capNative, null);
}
eq('statements in another currency on a US listing: no guess', fundamentalsMoney(f({ currency: 'TWD' }), 'US', rates, q(300, 'Taiwan Semiconductor')).capNative, null);
eq('share count of another class (Berkshire): no guess', fundamentalsMoney(f({ sharesOut: 1.4e6, revenue: 370e9 }), 'US', rates, q(500, 'Berkshire Hathaway Inc.')).capNative, null);
eq('without a quote nothing changes', fundamentalsMoney(f(), 'US', rates).capNative, null);
ok('the card passes the quote', /fundamentalsMoney\(f, market, fxRates\?\.rates, quote\)/.test(read('pb-modals.js')));
ok('the request asks for the share count', /'quarterlyOrdinarySharesNumber', 'annualOrdinarySharesNumber'/.test(read('app.js')));

console.log(failures ? `\n${failures} FAILED` : '\nAll passed');
process.exit(failures ? 1 : 0);
