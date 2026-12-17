// The Holdings tab's spot-rate currency flip (2026-12-17).
//   node backend/test/holdings-flip.test.mjs
//
// A pill beside each market's value re-expresses the whole tab -- summary card
// and every row -- in the other currency at today's rate (rand for a foreign
// tab, dollars for SA/TFSA). It is display only, so the things that can go
// wrong are all "a figure printed in the wrong currency":
//   1. a row converted twice, or not at all (a ZAR-bought coin on the Crypto
//      tab is ALREADY in rand and must not be multiplied again);
//   2. a dollar figure printed behind an "R" when no rate exists;
//   3. a money figure on the summary card that skipped the conversion;
//   4. the flip outliving its tab (it must reset on a tab switch, like the
//      pre-market toggle beside it).
// The rows are rendered for real in a vm; the card is pinned by source guards
// here and in the browser by the session's Playwright check.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import PBCore from '../../pb-core.js';
import PBContent from '../../pb-content.js';

const here = dirname(fileURLToPath(import.meta.url));
const viewSrc = readFileSync(join(here, '..', '..', 'pb-views.js'), 'utf8');

let failures = 0;
const ok = (name, cond, extra) => { console.log(`${cond ? '  ok  ' : ' FAIL '} ${name}${extra != null ? ' — ' + extra : ''}`); if (!cond) failures++; };

const el = (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(Infinity).filter(k => k != null && k !== false) });
const text = (n) => {
  if (n == null || n === false) return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  return (n.kids || []).map(text).join('');
};
const findByClass = (n, cls, out = []) => {
  if (!n || typeof n !== 'object') return out;
  const c = n.props && n.props.className;
  if (typeof c === 'string' && c.split(/\s+/).includes(cls)) out.push(n);
  (n.kids || []).forEach(k => findByClass(k, cls, out));
  return out;
};
function slice(startMarker, endMarker) {
  const a = viewSrc.indexOf(startMarker);
  if (a < 0) return null;
  const b = viewSrc.indexOf(endMarker, a);
  return b < 0 ? null : viewSrc.slice(a, b + endMarker.length);
}

// ─── 1. The REAL HoldingRow with viewCcy ─────────────────────────────────────
const ROW = slice('const HoldingRow = React.memo(function HoldingRow(_refHR) {', '\n});\n');
ok('pb-views still declares HoldingRow', !!ROW);
const SYM = PBContent.CURRENCY_SYMBOLS;
const fmtCcy = (v, code) => (SYM[code] || '$') + Math.abs(Number(v)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const RATES = { USD: 1, ZAR: 18.25, GBP: 0.79 };

function renderRow({ position, market, quote, rates = RATES, viewCcy, convertCcy = PBCore.convertCcy }) {
  let convertCalls = 0;
  const ctx = {
    React: { createElement: el, Fragment: 'Fragment', memo: (f) => f },
    useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    window: { PBApp: { positionDisplayName: (p) => p.ticker, fmtCcy, Icon: 'Icon' } },
    quoteSessionState: PBCore.quoteSessionState,
    marketSession: PBCore.marketSession,
    MARKET_CURRENCY: PBCore.MARKET_CURRENCY,
    isUnitTrustId: () => false,
    // The REAL money kernel: the row's own-currency valuation is what the flip
    // re-expresses, so it must be the shipped one.
    valuePositionInCostCcy: PBCore.valuePositionInCostCcy,
    convertCcy: (...a) => { convertCalls++; return convertCcy(...a); },
    LogoMark: 'LogoMark', Icon: 'Icon', console
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(ROW + '\nglobalThis.__ROW = HoldingRow;', ctx);
  const tree = ctx.__ROW({ position, market, quote, rates, viewCcy, showExt: false, onOpenDetail: () => {} });
  const value = text(findByClass(tree, 'holding-value')[0]);
  const gain = text(findByClass(tree, 'holding-gl-amt')[0]);
  const pct = text(findByClass(tree, 'holding-gl-pct')[0]);
  return { value, gain, pct, convertCalls };
}

const aapl = { id: 'a', ticker: 'AAPL', market: 'US', shares: 10, costBasis: 150 };
const aaplQ = { price: 200, prevClose: 198, changePct: 1.01 };
const usd = renderRow({ position: aapl, market: 'US', quote: aaplQ });
ok('US row unflipped: dollars', usd.value === '$2,000.00' && usd.gain === '+$500.00', `${usd.value} ${usd.gain}`);
ok('no viewCcy -> convertCcy is never called (the unflipped path is untouched)', usd.convertCalls === 0);
const zar = renderRow({ position: aapl, market: 'US', quote: aaplQ, viewCcy: 'ZAR' });
ok('US row flipped: value in rand at spot', zar.value === 'R36,500.00', zar.value);
ok('US row flipped: gain in rand at spot', zar.gain === '+R9,125.00', zar.gain);
ok('US row flipped: gain % unchanged', zar.pct === usd.pct && usd.pct === '+33.33%', `${usd.pct} vs ${zar.pct}`);

// A coin bought in rand already shows rand; flipping the Crypto tab to rand
// must leave it exactly as it is, not multiply it by 18 again.
const eth = { id: 'e', ticker: 'ETH', market: 'CRYPTO', shares: 1.2, costBasis: 50000, costCurrency: 'ZAR' };
const ethQ = { price: 3000, prevClose: 3030, changePct: -0.99 };
const ethOff = renderRow({ position: eth, market: 'CRYPTO', quote: ethQ });
const ethOn = renderRow({ position: eth, market: 'CRYPTO', quote: ethQ, viewCcy: 'ZAR' });
ok('rand-bought coin: already in rand', ethOff.value === 'R65,700.00', ethOff.value);
ok('rand-bought coin: flipping to rand changes nothing', ethOn.value === ethOff.value && ethOn.gain === ethOff.gain && ethOn.pct === ethOff.pct, ethOn.value);
const btc = { id: 'b', ticker: 'BTC', market: 'CRYPTO', shares: 0.05, costBasis: 60000 };
const btcOn = renderRow({ position: btc, market: 'CRYPTO', quote: { price: 100000, prevClose: 98000, changePct: 2.04 }, viewCcy: 'ZAR' });
ok('dollar-bought coin on the same tab: converts', btcOn.value === 'R91,250.00' && btcOn.gain === '+R36,500.00', `${btcOn.value} ${btcOn.gain}`);

// A rand tab flipped to dollars.
const npn = { id: 'n', ticker: 'NPN', market: 'JSE', shares: 2, costBasis: 3000 };
const npnUsd = renderRow({ position: npn, market: 'JSE', quote: { price: 3650, prevClose: 3600, changePct: 1.39 }, viewCcy: 'USD' });
ok('SA row flipped: value in dollars at spot', npnUsd.value === '$400.00', npnUsd.value);
ok('SA row flipped: gain in dollars at spot', npnUsd.gain === '+$71.23', npnUsd.gain);

// A UK row (GBP) flipped to rand: cross rate through the USD-based table.
const vod = { id: 'v', ticker: 'VOD', market: 'LSE', shares: 100, costBasis: 0.7 };
const vodZar = renderRow({ position: vod, market: 'LSE', quote: { price: 0.79, prevClose: 0.78, changePct: 1.28 }, viewCcy: 'ZAR' });
ok('UK row flipped: pounds -> rand via the cross rate', vodZar.value === 'R1,825.00', vodZar.value);

// No rate: stay in the row's own currency, never a dollar figure behind an R.
const noRate = renderRow({ position: aapl, market: 'US', quote: aaplQ, viewCcy: 'ZAR', rates: { USD: 1 } });
ok('no rate -> stays in dollars', noRate.value === '$2,000.00' && noRate.gain === '+$500.00', noRate.value);
const nullRates = renderRow({ position: aapl, market: 'US', quote: aaplQ, viewCcy: 'ZAR', rates: null });
ok('no rate table at all -> stays in dollars', nullRates.value === '$2,000.00', nullRates.value);

// ─── 2. The summary card + tab wiring (source guards on CurrentView) ─────────
const cvAt = viewSrc.indexOf('\nfunction CurrentView(');
const cvEnd = viewSrc.indexOf('\nfunction ', cvAt + 10);
const cv = viewSrc.slice(cvAt, cvEnd);
ok('CurrentView found', cvAt > 0 && cv.length > 2000);
ok('flip state is session-only (useState, not persisted)',
  /const \[flipMarket, setFlipMarket\] = useState\(null\);/.test(cv) && !/usePersistedState\([^)]*flip/i.test(cv) && !/useSetting\([^)]*flip/i.test(cv));
ok('flip resets the moment the tab changes',
  cv.includes('if (flipMarket !== null && flipMarket !== activeMarket) setFlipMarket(null);'));
ok('rand tabs flip to dollars, every other tab to rand',
  cv.includes("const flipTarget = (market) => marketCurrency(market) === 'ZAR' ? 'USD' : 'ZAR';"));
ok('a flip needs a usable rate', cv.includes('const isFlipped = (market) => flipMarket === market && flipRate(market) != null;'));

const sumAt = cv.indexOf('  const renderSummary = (rows, market) => {');
const sumEnd = cv.indexOf('\n  };\n', sumAt);
const summary = cv.slice(sumAt, sumEnd);
ok('renderSummary found', sumAt > 0 && summary.length > 500);
// Every money call on the card must go through m(); a bare s.<field> inside a
// formatter is a figure that skipped the flip.
const bare = summary.match(/fmtCcy(?:Signed)?\(s\.[a-zA-Z]+/g) || [];
ok('no money figure on the card skips the conversion', bare.length === 0, bare.join(', '));
for (const f of ['value', 'gain', 'cost', 'dayChange']) {
  ok(`card prints m(s.${f})`, summary.includes(`(m(s.${f}), ccy)`));
}
ok('the pill flips this tab and only this tab', summary.includes('onClick: () => setFlipMarket(v => v === market ? null : market)'));
ok('the pill is disabled without a rate', summary.includes('disabled: !canFlip'));
ok('the card says which rate it used when flipped', summary.includes('rateCaption(market)'));
const extAt = cv.indexOf('  const renderExtEstimate = (rows, market) => {');
const ext = cv.slice(extAt, cv.indexOf('\n  };\n', extAt));
ok('pre-market estimate band follows the card', ext.includes('const ccy = shownCcyFor(market);') && ext.includes('est.change * shownK(market)'));
ok('rows get the flipped currency', cv.includes('viewCcy: isFlipped(market) ? flipTarget(market) : null,'));
// The summary's maths is untouched: computeMarketSummary still works in the
// market's native currency (day-display.test.mjs pins its numbers).
const cms = cv.slice(cv.indexOf('  const computeMarketSummary = (rows, market) => {'), sumAt);
ok('computeMarketSummary is not flip-aware (the flip is display only)', !/flip|shownK|viewCcy/i.test(cms));

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
