// Market caps in dollars from TradingView's screener. The rows are its real answers
// (22 Dec 2026), trimmed.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { marketCapSymbols, parseMarketCap, fundamentalsMoney } = createRequire(import.meta.url)('../../pb-core.js');
let fails = 0;
const eq = (n, a, b) => { const c = JSON.stringify(a) === JSON.stringify(b); if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  got ' + JSON.stringify(a))); };
const real = { data: [
  { s: 'NYSE:SHEL', d: [266510409176.65918, 'USD', 'USD', 95.28] },
  { s: 'NYSE:BRK.B', d: [1228341068403, 'USD', 'USD', 577.74] },
  { s: 'AMEX:SPY', d: [null, 'USD', 'USD', 731.48] },
  { s: 'JSE:NPN', d: [29760997853.327995, 'USD', 'ZAC', 71001] },
  { s: 'LSE:VOD', d: [37157902568.64, 'USD', 'GBX', 126.95] } ] };
const get = (t, m) => parseMarketCap(real, marketCapSymbols(t, m));
eq('US asks every US exchange', marketCapSymbols('shel', 'US'), ['NASDAQ:SHEL', 'NYSE:SHEL', 'AMEX:SHEL', 'CBOE:SHEL', 'OTC:SHEL']);
eq('class shares are written with a dot', marketCapSymbols('BRK-B', 'US')[1], 'NYSE:BRK.B');
eq('two-letter London tickers', marketCapSymbols('BP', 'LSE'), ['LSE:BP.', 'LSE:BP']);
eq('TFSA is the JSE', marketCapSymbols('NPN', 'TFSA'), ['JSE:NPN']);
eq('coins are not companies', marketCapSymbols('BTC', 'CRYPTO'), []);
eq('Shell in the US', get('SHEL', 'US').marketCapUsd, 266510409176.65918);
eq('cents and pence', [get('NPN', 'JSE').marketCapPrice, get('VOD', 'LSE').marketCapPrice], [710.01, 1.2695]);
eq('a fund has none', get('SPY', 'US'), null);
eq('not in dollars: not used', parseMarketCap({ data: [{ s: 'JSE:NPN', d: [5e11, 'ZAR', 'ZAC', 71001] }] }, ['JSE:NPN']), null);
eq('nonsense', [parseMarketCap(null, ['X']), parseMarketCap({ error: 'x' }, ['X'])], [null, null]);
const rates = { USD: 1, ZAR: 18 };
const cap = (f, m, price) => { const r = fundamentalsMoney(f, m, rates, { price }); return [r.capUsd, r.capNative]; };
eq('shown in dollars, rand underneath', cap({ marketCapUsd: 30e9, marketCapPrice: 710 }, 'JSE', 712), [30e9, 540e9]);
eq('no exchange rate: still in dollars', fundamentalsMoney({ marketCapUsd: 30e9, marketCapPrice: 710 }, 'JSE', null, { price: 712 }).capUsd, 30e9);
eq('another company\'s price: refused', cap({ marketCapUsd: 30e9, marketCapPrice: 20 }, 'US', 90), [null, null]);
eq('beats the worked-out one', cap({ marketCapUsd: 30e9, marketCapPrice: 90, marketCap: 5e9 }, 'US', 90)[0], 30e9);
eq('without it, as before', cap({ marketCap: 5e9 }, 'US', 90)[0], 5e9);
const app = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');
eq('the card asks for it', app.includes('PBData.fetchMarketCap(ticker, market)'), true);
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
