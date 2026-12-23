// Playbook static content — the indicator/index catalog, plain-English indicator
// explanations, and the built-in macro calendar. Pure data (no logic, no React,
// no DOM). Dual-mode: browser global `window.PBContent` + CommonJS for Node tests.
// Loaded before app.js; app.js binds each value via `const X = PBContent.X`.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PBContent = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {

const RIBBON_CATALOG = [
  { key: 'US:^SPX',    ticker: '^SPX',    market: 'US', label: 'S&P 500',         short: 'S&P',  decimals: 0, invertColor: false },
  { key: 'US:^VIX',    ticker: '^VIX',    market: 'US', label: 'VIX',             short: 'VIX',  decimals: 2, invertColor: true  },
  { key: 'US:^DJI',    ticker: '^DJI',    market: 'US', label: 'Dow Jones',       short: 'DOW',  decimals: 0, invertColor: false },
  { key: 'US:^IXIC',   ticker: '^IXIC',   market: 'US', label: 'Nasdaq',          short: 'NDQ',  decimals: 0, invertColor: false },
  { key: 'US:^FTSE',   ticker: '^FTSE',   market: 'US', label: 'FTSE 100',        short: 'FTSE', decimals: 0, invertColor: false },
  { key: 'US:^N225',   ticker: '^N225',   market: 'US', label: 'Nikkei 225',      short: 'N225', decimals: 0, invertColor: false },
  { key: 'US:^GDAXI',  ticker: '^GDAXI',  market: 'US', label: 'DAX',             short: 'DAX',  decimals: 0, invertColor: false },
  { key: 'US:GC=F',    ticker: 'GC=F',    market: 'US', label: 'Gold',            short: 'GOLD', decimals: 2, invertColor: false },
  { key: 'US:SI=F',    ticker: 'SI=F',    market: 'US', label: 'Silver',          short: 'SLVR', decimals: 2, invertColor: false },
  { key: 'US:CL=F',    ticker: 'CL=F',    market: 'US', label: 'Crude Oil (WTI)', short: 'OIL',  decimals: 2, invertColor: false },
  { key: 'US:BZ=F',    ticker: 'BZ=F',    market: 'US', label: 'Brent Crude',     short: 'BRNT', decimals: 2, invertColor: false },
  { key: 'US:NG=F',    ticker: 'NG=F',    market: 'US', label: 'Natural Gas',     short: 'NGAS', decimals: 3, invertColor: false },
  { key: 'US:HG=F',    ticker: 'HG=F',    market: 'US', label: 'Copper',          short: 'CPPR', decimals: 3, invertColor: false },
  { key: 'US:PL=F',    ticker: 'PL=F',    market: 'US', label: 'Platinum',        short: 'PLAT', decimals: 2, invertColor: false },
  { key: 'US:BTC-USD', ticker: 'BTC-USD', market: 'US', label: 'Bitcoin',         short: 'BTC',  decimals: 0, invertColor: false },
  { key: 'US:ETH-USD', ticker: 'ETH-USD', market: 'US', label: 'Ethereum',        short: 'ETH',  decimals: 0, invertColor: false },
  // ── Macro & rates ──────────────────────────────────────────────────────────
  // These carry a `unit` (so the app formats them as %/points/score, not "$…"),
  // an optional non-Yahoo `source`, and chart range hints. `unit` is also the
  // flag the UI uses to switch a card into "indicator" mode (explanation card,
  // unit-aware price block, no fundamentals/news).
  { key: 'US:^TNX', ticker: '^TNX', market: 'US', label: '10-Year Treasury Yield', short: 'US10Y', decimals: 2, invertColor: false,
    group: 'macro', unit: 'pct',   defaultRange: '1y' },
  { key: 'US:DX-Y.NYB', ticker: 'DX-Y.NYB', market: 'US', label: 'U.S. Dollar Index (DXY)', short: 'DXY', decimals: 2, invertColor: false,
    group: 'macro', unit: 'index', defaultRange: '1y' },
  { key: 'US:^DJT', ticker: '^DJT', market: 'US', label: 'Dow Jones Transports (DJT)', short: 'DJT', decimals: 0, invertColor: false,
    group: 'macro', unit: 'index', defaultRange: '1y' },
  { key: 'MACRO:FEDFUNDS', ticker: 'FEDFUNDS', market: 'MACRO', label: 'Federal Funds Rate', short: 'FEDFUNDS', decimals: 2, invertColor: false,
    group: 'macro', unit: 'pct',   source: 'fred', fredSeries: 'DFF',       fredTransform: 'level',      defaultRange: '1y', chartRanges: ['3mo','6mo','1y','5y','max'] },
  { key: 'MACRO:CPI', ticker: 'CPI', market: 'MACRO', label: 'Inflation — CPI (YoY)', short: 'CPI', decimals: 1, invertColor: false,
    group: 'macro', unit: 'pct',   source: 'fred', fredSeries: 'CPIAUCSL',  fredTransform: 'yoy',        defaultRange: '5y', chartRanges: ['1y','5y','max'] },
  { key: 'MACRO:NFP', ticker: 'NFP', market: 'MACRO', label: 'Non-Farm Payrolls', short: 'NFP', decimals: 0, invertColor: false,
    group: 'macro', unit: 'k_jobs', source: 'fred', fredSeries: 'PAYEMS',   fredTransform: 'mom_change', defaultRange: '5y', chartRanges: ['1y','5y','max'] },
  { key: 'MACRO:GLI', ticker: 'GLI', market: 'MACRO', label: 'Global Liquidity (proxy)', short: 'GLI', decimals: 2, invertColor: false,
    group: 'macro', unit: 'usd_t', source: 'gli',                                                        defaultRange: '5y', chartRanges: ['1y','5y','max'] },
  { key: 'MACRO:FNG', ticker: 'FNG', market: 'MACRO', label: 'Fear & Greed (VIX-based)', short: 'F&G', decimals: 0, invertColor: false,
    group: 'macro', unit: 'score', source: 'vixmood',                                                    defaultRange: '1y', chartRanges: ['1mo','3mo','6mo','1y','5y','max'] },
];
const RIBBON_CATALOG_MAP = Object.fromEntries(RIBBON_CATALOG.map(r => [r.key, r]));

// Plain-English deep-dives shown on each indicator's card. Kept short and
// jargon-light on purpose — the goal is to help a retail investor understand
// what the number means and how to read it. Keyed by the catalog `key`.
const INDICATOR_INFO = {
  'US:^TNX': {
    what: "The interest rate the U.S. government pays to borrow money for 10 years. It's the world's benchmark “risk-free” rate — it sets the tone for mortgages, loans, and how every other asset (stocks included) gets valued.",
    interpret: "Rising yields make borrowing pricier and bonds more competitive with stocks — usually a headwind, especially for expensive growth names. Falling yields mean cheaper money and are generally supportive for stocks. Watch the trend more than today's exact number.",
    levels: [{ label: 'Low', range: 'below 3%' }, { label: 'Normal (recent years)', range: '3–4.5%' }, { label: 'Elevated', range: 'above 5%' }]
  },
  'US:DX-Y.NYB': {
    what: "Measures the U.S. dollar's strength against a basket of major currencies (euro, yen, pound and others). Around 100 is the long-run baseline.",
    interpret: "A rising dollar (higher DXY) tends to pressure commodities like gold and oil, emerging markets, and U.S. companies that earn a lot overseas. A falling dollar is usually a tailwind for those same assets.",
    levels: [{ label: 'Weak', range: 'below ~95' }, { label: 'Neutral', range: '~100' }, { label: 'Strong', range: 'above ~105' }]
  },
  'US:^DJT': {
    what: "Tracks 20 major U.S. transport companies — airlines, railroads, trucking and delivery firms. Because they physically move goods, they're an early read on real economic activity.",
    interpret: "When transports rise alongside the broader market it confirms a healthy economy (the old “Dow Theory”). When they fall or lag while the Dow keeps climbing, it can be an early warning that growth is slowing."
  },
  'MACRO:FEDFUNDS': {
    what: "The Federal Reserve's key short-term interest rate — what U.S. banks charge each other overnight. The Fed raises it to cool inflation and cuts it to support growth. (Shown here is the effective rate; the Fed actually sets a target range.)",
    interpret: "Higher rates make borrowing more expensive and slow the economy — generally a headwind for stocks, especially growth. Lower rates mean cheaper money and are usually supportive. Markets care most about the direction and the Fed's next likely move."
  },
  'MACRO:CPI': {
    what: "The main inflation gauge: how much prices for everyday goods and services have risen over the past 12 months (year-over-year). Updated monthly.",
    interpret: "The Fed targets about 2%. Hotter CPI pushes the Fed toward higher rates (a headwind for stocks and bonds); cooling CPI gives the Fed room to ease, which markets usually welcome.",
    levels: [{ label: 'Fed target', range: '~2%' }, { label: 'Elevated', range: '3–5%' }, { label: 'Hot', range: 'above 5%' }]
  },
  'MACRO:NFP': {
    what: "The number of jobs the U.S. economy added (or lost) last month, excluding farms. Released the first Friday of each month — one of the most market-moving data points there is.",
    interpret: "Strong job growth signals a healthy economy, but if it runs too hot it can keep the Fed hawkish (rates higher for longer). Weak or negative payrolls point to a slowing economy and can push the Fed to cut. Markets judge it against expectations.",
    levels: [{ label: 'Soft', range: 'below ~100K' }, { label: 'Solid', range: '~150–250K' }, { label: 'Hot', range: 'above ~300K' }]
  },
  'MACRO:GLI': {
    what: "A transparent proxy for “global liquidity” — the combined balance sheets of the world's three biggest central banks (U.S. Fed, European Central Bank, Bank of Japan), converted to U.S. dollars. (A do-it-yourself proxy, not the proprietary CrossBorder Capital index.)",
    interpret: "Rising liquidity (central banks expanding) tends to lift risk assets — stocks, crypto, gold. Falling liquidity (tightening / quantitative tightening) is often a headwind. Think of it as a slow-moving tide: watch the direction over months, not days."
  },
  'MACRO:FNG': {
    what: "A 0–100 market-mood gauge built from the VIX (Wall Street's “fear index”): 0 = extreme fear, 100 = extreme greed. A transparent VIX-based stand-in for the popular Fear & Greed gauge.",
    interpret: "Extreme fear (low readings) often marks moments of maximum pessimism — historically closer to bottoms than tops. Extreme greed (high readings) suggests complacency and can precede pullbacks. The classic contrarian rule: be cautious when others are greedy, look for opportunity when others are fearful. Use it as a sentiment check, not a precise timing tool.",
    levels: [{ label: 'Extreme fear', range: '0–24' }, { label: 'Neutral', range: '~50' }, { label: 'Extreme greed', range: '76–100' }]
  }
};

// Scheduled central-bank decision days, as an offline baseline. Each date is the
// day the decision is ANNOUNCED (day two of a two-day meeting). When a Perplexity
// key is set, live AI events are merged in and take precedence.
//
// 2027 dates checked 2026-12-22 against each bank's own published schedule. The Fed
// revised its 2027 calendar on 12 Nov 2026: October is a strategy meeting with no
// rate decision, and the last decision moved from December to 17 November.
//
// Add the next year's dates every autumn. content.test.mjs goes red once the newest
// date is less than 45 days away, because past that the list starts showing empty.
const BUILTIN_MACRO = [
  { date: '2027-01-27', title: 'FOMC rate decision', type: 'Fed' },
  { date: '2027-03-17', title: 'FOMC rate decision + projections', type: 'Fed' },
  { date: '2027-04-28', title: 'FOMC rate decision', type: 'Fed' },
  { date: '2027-06-09', title: 'FOMC rate decision + projections', type: 'Fed' },
  { date: '2027-07-28', title: 'FOMC rate decision', type: 'Fed' },
  { date: '2027-09-15', title: 'FOMC rate decision + projections', type: 'Fed' },
  { date: '2027-10-27', title: 'FOMC strategy meeting (no rate decision)', type: 'Fed' },
  { date: '2027-11-17', title: 'FOMC rate decision + projections', type: 'Fed' },
  { date: '2027-01-22', title: 'Bank of Japan policy decision', type: 'BOJ' },
  { date: '2027-03-18', title: 'Bank of Japan policy decision', type: 'BOJ' },
  { date: '2027-04-28', title: 'Bank of Japan policy decision', type: 'BOJ' },
  { date: '2027-06-11', title: 'Bank of Japan policy decision', type: 'BOJ' },
  { date: '2027-07-22', title: 'Bank of Japan policy decision', type: 'BOJ' },
  { date: '2027-09-22', title: 'Bank of Japan policy decision', type: 'BOJ' },
  { date: '2027-10-29', title: 'Bank of Japan policy decision', type: 'BOJ' },
  { date: '2027-12-17', title: 'Bank of Japan policy decision', type: 'BOJ' },
  { date: '2027-02-04', title: 'ECB monetary policy decision', type: 'ECB' },
  { date: '2027-03-18', title: 'ECB monetary policy decision', type: 'ECB' },
  { date: '2027-04-29', title: 'ECB monetary policy decision', type: 'ECB' },
  { date: '2027-06-10', title: 'ECB monetary policy decision', type: 'ECB' },
  { date: '2027-07-22', title: 'ECB monetary policy decision', type: 'ECB' },
  { date: '2027-09-09', title: 'ECB monetary policy decision', type: 'ECB' },
  { date: '2027-10-28', title: 'ECB monetary policy decision', type: 'ECB' },
  { date: '2027-12-16', title: 'ECB monetary policy decision', type: 'ECB' },
  { date: '2027-02-04', title: 'Bank of England Bank Rate decision', type: 'BOE' },
  { date: '2027-03-18', title: 'Bank of England Bank Rate decision', type: 'BOE' },
  { date: '2027-04-29', title: 'Bank of England Bank Rate decision', type: 'BOE' },
  { date: '2027-06-17', title: 'Bank of England Bank Rate decision', type: 'BOE' },
  { date: '2027-07-29', title: 'Bank of England Bank Rate decision', type: 'BOE' },
  { date: '2027-09-16', title: 'Bank of England Bank Rate decision', type: 'BOE' },
  { date: '2027-11-04', title: 'Bank of England Bank Rate decision', type: 'BOE' },
  { date: '2027-12-16', title: 'Bank of England Bank Rate decision', type: 'BOE' },
  { date: '2027-01-28', title: 'SARB MPC rate decision (South Africa)', type: 'SARB' },
  { date: '2027-03-18', title: 'SARB MPC rate decision (South Africa)', type: 'SARB' },
  { date: '2027-05-27', title: 'SARB MPC rate decision (South Africa)', type: 'SARB' },
  { date: '2027-07-22', title: 'SARB MPC rate decision (South Africa)', type: 'SARB' },
  { date: '2027-09-29', title: 'SARB MPC rate decision (South Africa)', type: 'SARB' },
  { date: '2027-11-25', title: 'SARB MPC rate decision (South Africa)', type: 'SARB' }
];

  // The Rules tab's content (RULES: trim rules, thesis-break triggers, SA tax-year
  // discipline) was removed 2026-09-08 with the tab and RulesView. It had no other
  // reader. content.test.mjs guards it staying gone.

const SECTOR_ETF = {
  'Technology':              { etf: 'XLK',  name: 'Technology Select Sector' },
  'Communication Services':  { etf: 'XLC',  name: 'Communication Services' },
  'Consumer Cyclical':       { etf: 'XLY',  name: 'Consumer Discretionary' },
  'Consumer Defensive':      { etf: 'XLP',  name: 'Consumer Staples' },
  'Energy':                  { etf: 'XLE',  name: 'Energy Select Sector' },
  'Financial Services':      { etf: 'XLF',  name: 'Financial Select Sector' },
  'Financials':             { etf: 'XLF',  name: 'Financial Select Sector' },
  'Healthcare':              { etf: 'XLV',  name: 'Health Care Select Sector' },
  'Industrials':             { etf: 'XLI',  name: 'Industrial Select Sector' },
  'Basic Materials':         { etf: 'XLB',  name: 'Materials Select Sector' },
  'Materials':               { etf: 'XLB',  name: 'Materials Select Sector' },
  'Real Estate':             { etf: 'XLRE', name: 'Real Estate Select Sector' },
  'Utilities':               { etf: 'XLU',  name: 'Utilities Select Sector' },
};
const SECTOR_FWD_PE = {
  'technology': 27, 'information technology': 27,
  'communication services': 19, 'communications': 19,
  'consumer cyclical': 22, 'consumer discretionary': 22,
  'consumer defensive': 19, 'consumer staples': 19,
  'healthcare': 17, 'health care': 17,
  'financial services': 15, 'financials': 15, 'financial': 15,
  'industrials': 20, 'industrial': 20,
  'energy': 12,
  'basic materials': 16, 'materials': 16,
  'real estate': 18,
  'utilities': 17,
};

// UI config: markets & display currencies (client-only, pure data)
const MARKETS = [
  { value: 'US',   label: 'US',   country: 'USA',          exchange: 'NYSE / NASDAQ' },
  { value: 'JSE',  label: 'JSE',  country: 'South Africa',  exchange: 'JSE' },
  { value: 'TFSA', label: 'TFSA', country: 'South Africa',  exchange: 'JSE (Tax-Free)' },
  { value: 'LSE', label: 'LSE', country: 'UK',          exchange: 'London (LSE)' },
  { value: 'ASX', label: 'ASX', country: 'Australia',   exchange: 'ASX' },
  { value: 'FRA', label: 'FRA', country: 'Germany',     exchange: 'XETRA Frankfurt' },
  { value: 'PAR', label: 'PAR', country: 'France',      exchange: 'Euronext Paris' },
  { value: 'AMS', label: 'AMS', country: 'Netherlands', exchange: 'Euronext Amsterdam' },
  { value: 'CRYPTO', label: 'Crypto', country: 'Crypto', exchange: 'Spot \u00b7 24/7' },
];
// The app's themes, in the order Settings shows them. `colors` is the five-colour strip
// under each preview; the two colour themes are named after, and use, the palettes Jan
// picked (23 Dec 2026). The colours themselves are CSS: styles.css, "Colour themes".
//   palette  data-palette on <html>; missing for plain Light and Dark
//   bar      the strip behind the clock on an installed iPhone app, and the browser's own bar.
//            A light theme's is still dark enough for white text: iOS may keep its clock white
//   donut    the Allocation donut in this theme: `ramp` is the one-family scale (stored as
//            'indigo'), `hues` the distinct one ('spectrum'), `other` the grouped rest
//   heat     the heatmap's tiles, [near 0%, at 3% and beyond]: this theme's gain and loss;
//            ink = the text on a pale tile, none = a tile with no figure, in a light theme
const APP_THEMES = [
  { key: 'light', label: 'Light', mode: 'light', bar: '#F4F4F2',
    page: '#fafafa', card: '#ffffff', line: '#e4e4e7', text: '#09090b', dim: '#a1a1aa', accent: '#6E6EF0', up: '#059669',
    colors: ['#ffffff', '#e4e4e7', '#2563eb', '#5A5AD0', '#09090b'] },
  { key: 'dark', label: 'Dark', mode: 'dark', bar: '#09090b',
    page: '#09090b', card: '#18181b', line: '#27272a', text: '#fafafa', dim: '#71717a', accent: '#6E6EF0', up: '#10b981',
    colors: ['#09090b', '#3f3f46', '#3b82f6', '#6E6EF0', '#fafafa'] },
  { key: 'shrine', label: 'Shrine Vermilion', mode: 'dark', palette: 'shrine', bar: '#121010',
    page: '#121010', card: '#1c1a1a', line: '#302b2a', text: '#f6f3f1', dim: '#918e8e', accent: '#d85510', up: '#2bb88a',
    colors: ['#1C1A1A', '#802A19', '#585556', '#D85510', '#A5AAAF'],
    donut: { name: 'Vermilion', other: '#3d3736',
      ramp: ['#F2A36B', '#D85510', '#A63A1B', '#802A19', '#585556', '#A5AAAF'],
      hues: ['#D85510', '#A5AAAF', '#9A3420', '#E8B84A', '#4F8F8A', '#F2A36B', '#7A6A8E', '#C9C2B8', '#B5472F', '#7C90C4', '#A8813A', '#D98C86'] },
    heat: { up: [[33, 58, 48], [30, 146, 106]], down: [[64, 34, 40], [194, 45, 80]] } },
  { key: 'moss', label: 'Kyoto Moss', mode: 'light', palette: 'moss', bar: '#475838',
    page: '#e7e5de', card: '#f8f7f2', line: '#d8d6c7', text: '#05120f', dim: '#5a6151', accent: '#8f904a', up: '#00754a',
    colors: ['#05120F', '#475838', '#8F904A', '#C4C4A9', '#E7E5DE'],
    donut: { name: 'Moss', other: '#9b9d92',
      ramp: ['#C4C4A9', '#8F904A', '#6B7441', '#475838', '#2F5546', '#5E8C78'],
      hues: ['#8F904A', '#475838', '#C4C4A9', '#A8653A', '#4C9486', '#D9A05B', '#4A6B8C', '#B5B65A', '#8E4A55', '#6BA0BF', '#7A6A94', '#D08F8C'] },
    heat: { up: [[211, 226, 212], [23, 121, 90]], down: [[240, 216, 216], [187, 56, 80]], ink: ['#0b3a29', '#6b1428'], none: [222, 220, 207] } },
];
// A theme nobody knows (from a newer version's backup, say) is Dark.
const appTheme = key => APP_THEMES.find(t => t.key === key) || APP_THEMES[1];

const DISPLAY_CURRENCIES = [
  { code: 'USD', sym: '$',  label: 'US Dollar' },
  { code: 'ZAR', sym: 'R',  label: 'South African Rand' },
  { code: 'GBP', sym: '\u00a3', label: 'British Pound' },
  { code: 'AUD', sym: 'A$', label: 'Australian Dollar' },
  { code: 'EUR', sym: '\u20ac', label: 'Euro' },
];
const CURRENCY_SYMBOLS = { USD: '$', ZAR: 'R', GBP: '\u00a3', AUD: 'A$', EUR: '\u20ac' };

// Rotation tab copy. Verdict titles keyed by classifyRotation()'s verdict; the
// dynamic detail sentence is built by PBCore.rotationSummary(). Phase labels
// keyed by marketSession()'s phase. ASCII only (no build step; special glyphs
// would need \uXXXX escapes).
const ROTATION_COPY = {
  verdicts: {
    inflow: 'Money is flowing into the market',
    outflow: 'Money is leaving the market',
    rotation: 'Money is rotating, not leaving',
    'inflow-rotation': 'Inflows, with rotation underneath',
    'outflow-rotation': 'Outflows, with rotation underneath',
    mixed: 'Mixed signals',
    quiet: 'Quiet session',
  },
  phase: {
    pre: 'Pre-market',
    open: 'Market open',
    post: 'After hours',
    overnight: 'Overnight - last session',
    closed: 'Closed - last session',
  },
  method: 'Flow estimate = index weight x day move (market-cap delta). A price-based proxy, not traded volume. Index weights are static reference caps, so read the bp shares as reliable and the currency totals as indicative.',
};
// Plain-language definitions for the verdict card's stat tiles. Every one of
// these was previously an unexplained number ("Dispersion 0.42pp"), which is
// jargon the user has no way to resolve. Copy lives here, never in the math.
// ASCII only, like the rest of this file.
const ROTATION_GLOSSARY = {
  participation: 'The share of index market cap that rose today. Cap-weighted, so a handful of giants moving counts for more than a long tail of small names. This is the figure the flow estimate rests on.',
  breadth: 'The share of quoted names that rose - one vote each, regardless of size. Compare it against participation: high participation with low breadth means a few large names carried the day.',
  dispersion: 'How far apart the sectors moved, in percentage points around the market. "2.0x the move" means sectors disagreed with each other twice as much as the market moved overall - that is what rotation looks like.',
  matched: 'How much of the estimated outflow is matched by inflow elsewhere, i.e. money that appears to have changed sectors rather than left. Shown in basis points of index cap.',
};
// Shortened sector names for the tight flow-diagram blocks and legend chips.
const ROTATION_SECTOR_SHORT = {
  'Technology': 'Tech',
  'Communication Services': 'Comm Svcs',
  'Consumer Cyclical': 'Cons Cyclical',
  'Consumer Defensive': 'Cons Defensive',
  'Financial Services': 'Financials',
  'Financials': 'Financials',
  'Healthcare': 'Healthcare',
  'Industrials': 'Industrials',
  'Basic Materials': 'Materials',
  'Materials': 'Materials',
  'Real Estate': 'Real Estate',
  'Energy': 'Energy',
  'Utilities': 'Utilities',
};

// ─── The groups inside a sector on the heat map ──────────────────────────────
// TradingView files a share under one of about 130 industries: too fine for a phone, and some
// read oddly (Apple is "Telecommunications Equipment"). These are the ones worth a heading. An
// industry not named here stands under "Other", and a sector without an entry has no groups.
const HEAT_INDUSTRY = {
  'Technology': {
    'Chips': 'Semiconductors|Electronic Production Equipment|Industrial Machinery',
    'Software': 'Packaged Software|Internet Software/Services',
    'Devices & hardware': 'Telecommunications Equipment|Computer Peripherals|Computer Processing Hardware|Computer Communications|Electronic Components|Electronic Equipment/Instruments|Electronics/Appliances',
    'IT services': 'Information Technology Services|Data Processing Services',
  },
  'Communication Services': {
    'Internet & media': 'Internet Software/Services|Movies/Entertainment|Broadcasting|Media Conglomerates|Advertising/Marketing Services|Publishing: Newspapers|Publishing: Books/Magazines|Packaged Software',
    'Telecoms': 'Wireless Telecommunications|Major Telecommunications|Specialty Telecommunications|Cable/Satellite TV',
  },
  'Consumer Cyclical': {
    'Online': 'Internet Retail',
    'Cars': 'Motor Vehicles|Auto Parts: OEM|Automotive Aftermarket',
    'Shops': 'Home Improvement Chains|Apparel/Footwear Retail|Specialty Stores|Department Stores|Electronics/Appliance Stores|Catalog/Specialty Distribution|Wholesale Distributors|Discount Stores',
    'Travel & eating out': 'Restaurants|Hotels/Resorts/Cruise lines|Casinos/Gaming|Other Consumer Services|Air Freight/Couriers|Airlines',
    'Clothes & luxury': 'Apparel/Footwear|Other Consumer Specialties|Textiles',
    'Homes': 'Homebuilding|Home Furnishings|Electronics/Appliances',
  },
  'Consumer Defensive': {
    'Food shops': 'Specialty Stores|Food Retail|Discount Stores|Food Distributors|Drugstore Chains|Department Stores',
    'Food': 'Food: Specialty/Candy|Food: Major Diversified|Food: Meat/Fish/Dairy|Agricultural Commodities/Milling',
    'Drinks': 'Beverages: Non-Alcoholic|Beverages: Alcoholic',
    'Household': 'Household/Personal Care|Consumer Sundries',
    'Tobacco': 'Tobacco',
  },
  'Healthcare': {
    'Drugmakers': 'Pharmaceuticals: Major|Pharmaceuticals: Other|Pharmaceuticals: Generic|Biotechnology',
    'Devices & labs': 'Medical Specialties|Medical/Nursing Services|Services to the Health Industry',
    'Insurers & care': 'Managed Health Care|Hospital/Nursing Management|Medical Distributors|Drugstore Chains',
  },
  'Financial Services': {
    'Banks': 'Major Banks|Regional Banks|Savings Banks',
    'Payments & lending': 'Finance/Rental/Leasing|Data Processing Services|Packaged Software|Miscellaneous Commercial Services',
    'Insurance': 'Property/Casualty Insurance|Multi-Line Insurance|Life/Health Insurance|Specialty Insurance|Insurance Brokers/Services',
    'Markets & funds': 'Investment Banks/Brokers|Investment Managers|Financial Conglomerates|Financial Publishing/Services|Investment Trusts/Mutual Funds',
  },
  'Industrials': {
    'Defence & aircraft': 'Aerospace & Defense',
    'Machinery': 'Trucks/Construction/Farm Machinery|Industrial Machinery|Industrial Conglomerates|Tools & Hardware|Auto Parts: OEM|Metal Fabrication|Miscellaneous Manufacturing',
    'Electrical': 'Electrical Products|Electronic Production Equipment|Electronic Equipment/Instruments|Electronic Components',
    'Transport': 'Railroads|Air Freight/Couriers|Airlines|Trucking|Marine Shipping|Other Transportation',
    'Building & services': 'Engineering & Construction|Building Products|Construction Materials|Environmental Services|Packaged Software|Data Processing Services|Miscellaneous Commercial Services|Personnel Services|Financial Publishing/Services|Wholesale Distributors|Finance/Rental/Leasing',
  },
  'Energy': {
    'Oil & gas producers': 'Integrated Oil|Oil & Gas Production|Coal',
    'Pipes & refineries': 'Oil & Gas Pipelines|Oil Refining/Marketing|Gas Distributors',
    'Drilling & services': 'Contract Drilling|Oilfield Services/Equipment',
  },
  'Basic Materials': {
    'Gold & platinum': 'Precious Metals',
    'Mining & steel': 'Other Metals/Minerals|Aluminum|Steel',
    'Chemicals': 'Chemicals: Specialty|Chemicals: Major Diversified|Chemicals: Agricultural|Industrial Specialties|Food: Specialty/Candy',
    'Building & packaging': 'Construction Materials|Containers/Packaging|Pulp & Paper|Forest Products',
  },
};
const _heatIndustry = {};
for (const s in HEAT_INDUSTRY) for (const g in HEAT_INDUSTRY[s]) HEAT_INDUSTRY[s][g].split('|').forEach(i => { _heatIndustry[s + ':' + i] = g; });
const heatIndustry = (sector, industry) => _heatIndustry[sector + ':' + industry] || null;

// ─── What a fund is made of, by sector ───────────────────────────────────────
// So an ETF lands in the sectors it really holds, without anyone typing them in.
// `w` is in the order of SPLIT_SECTORS below, in % (cash left out). Rules and
// sources: docs/superpowers/specs/2026-12-23-fund-sector-splits-design.md.
//   tv + rows   the index's own member list on TradingView, and how many members it
//               has. The app works these out again about once a month (PBData.fetchIndexSplit),
//               so the numbers here are only the starting point. `node tools/build-fund-splits.mjs`
//               prints fresh ones.
//   (no tv)     copied from the fund's or index's own fact sheet, dated `asOf`.
const SPLIT_SECTORS = ['Technology', 'Communication Services', 'Consumer Cyclical', 'Consumer Defensive', 'Healthcare',
  'Financial Services', 'Industrials', 'Energy', 'Basic Materials', 'Real Estate', 'Utilities'];
const FUND_SPLITS = {
  // <<< INDEX_SPLITS_START
  sp500:     { name: 'S&P 500', asOf: '2026-12-23', tv: 'SP;SPX', rows: 503, w: [34.4, 10.2, 10.3, 5, 10.1, 12.6, 8.2, 3.5, 1.7, 1.9, 2.1] },
  ndx:       { name: 'Nasdaq 100', asOf: '2026-12-23', tv: 'NASDAQ;NDX', rows: 101, w: [60, 15.5, 14.1, 4, 2.9, 0.1, 1.9, 0.2, 0.6, 0, 0.7] },
  dow:       { name: 'Dow Jones Industrial Average', asOf: '2026-12-23', tv: 'DJ;DJI', rows: 30, byPrice: true, w: [17.9, 5, 11, 4.7, 14.3, 26.8, 13.7, 2.5, 4.1, 0, 0] },
  r1000:     { name: 'Russell 1000', asOf: '2026-12-23', tv: 'TVC;RUI', rows: 1001, w: [34.7, 9.7, 9.9, 4.8, 10.1, 12.6, 8.8, 3.5, 1.9, 2.1, 2] },
  r3000:     { name: 'Russell 3000 (all US shares)', asOf: '2026-12-23', tv: 'TVC;RUA', rows: 2501, w: [33.9, 9.5, 9.9, 4.7, 10.5, 12.7, 9.1, 3.5, 2, 2.2, 2.1] },
  r2000:     { name: 'Russell 2000', asOf: '2026-12-23', tv: 'TVC;RUT', rows: 1894, w: [13.5, 2.4, 9.7, 1.9, 21.6, 17.4, 15, 5.2, 3.9, 6.8, 2.6] },
  world:     { name: 'MSCI World', asOf: '2026-12-23', tv: 'STOXX;SXW1E', rows: 1800, w: [28.9, 8, 9.4, 5.4, 10, 15.8, 10.9, 3.9, 3.4, 1.8, 2.5] },
  worldxna:  { name: 'Developed markets outside North America', asOf: '2026-12-23', tv: 'STOXX;SXW0E', rows: 1200, w: [9.7, 3.4, 8.5, 7.6, 11.2, 23.8, 19.1, 3.8, 6.8, 2.2, 3.9] },
  europe:    { name: 'STOXX Europe 600', asOf: '2026-12-23', tv: 'TVC;SXXP', rows: 600, w: [8.1, 2.7, 6.9, 8.7, 14, 24, 19.2, 5.1, 5.4, 1.1, 4.9] },
  euro50:    { name: 'Euro Stoxx 50', asOf: '2026-12-23', tv: 'TVC;SX5E', rows: 50, w: [17.7, 2.8, 9.8, 5.4, 6.1, 25.2, 18.6, 4.7, 3.5, 0, 6.1] },
  uk100:     { name: 'FTSE 100', asOf: '2026-12-23', tv: 'TVC;UKX', rows: 100, w: [0.5, 2.7, 4.6, 14.3, 13.3, 23.2, 15.5, 12.2, 7.6, 1.3, 4.9] },
  dax:       { name: 'DAX', asOf: '2026-12-23', tv: 'XETR;DAX', rows: 40, w: [13.7, 7.2, 7.8, 1.9, 9.3, 21.1, 29.3, 0, 4.1, 0.8, 4.7] },
  cac40:     { name: 'CAC 40', asOf: '2026-12-23', tv: 'EURONEXT;PX1', rows: 40, w: [3.3, 3.1, 12.9, 8.8, 8.7, 13.8, 30.2, 8.8, 7.3, 0.6, 2.6] },
  worldxus:  { name: 'World shares outside the US', asOf: '2026-12-23', w: [19.1, 4.1, 8.2, 6.1, 8.8, 22.6, 15.3, 3.7, 6.5, 2, 3.3] },
  // INDEX_SPLITS_END >>>
  mag7:      { name: 'Magnificent Seven',            asOf: '2026-12-23', w: [42.8, 28.6, 28.6, 0, 0, 0, 0, 0, 0, 0, 0] },
  sp400:     { name: 'S&P MidCap 400',               asOf: '2026-07-31', w: [13.7, 1.6, 10.4, 3.3, 10.2, 15.6, 24.8, 4.9, 5.5, 7.0, 3.0] },
  sp600:     { name: 'S&P SmallCap 600',             asOf: '2026-12-21', w: [12.54, 3.8, 13.18, 4.0, 10.78, 16.63, 18.48, 5.79, 4.58, 7.24, 2.02] },
  sp500eq:   { name: 'S&P 500 Equal Weight',         asOf: '2026-11-30', w: [13.65, 3.76, 9.84, 6.99, 13.12, 15.09, 16.79, 3.83, 4.72, 5.95, 6.26] },
  usgrowth:  { name: 'US large growth shares',       asOf: '2026-04-28', w: [59.9, 14.8, 10.0, 1.3, 4.3, 4.0, 4.2, 0.3, 0.4, 0.9, 0] },
  usvalue:   { name: 'US large value shares',        asOf: '2026-04-28', w: [12.8, 3.0, 3.8, 8.7, 16.8, 22.7, 14.0, 8.2, 3.2, 2.5, 4.2] },
  schd:      { name: 'Dow Jones US Dividend 100',    asOf: '2026-12-21', w: [11.6, 6.8, 6.7, 20.4, 18.9, 8.5, 12.3, 14.6, 0, 0, 0.1] },
  vig:       { name: 'S&P US Dividend Growers',      asOf: '2026-05-28', w: [26.9, 0, 3.7, 9.2, 18.7, 20.8, 11.2, 3.6, 3.2, 0, 2.7] },
  vym:       { name: 'FTSE High Dividend Yield',     asOf: '2026-02-27', w: [16.5, 3.3, 5.8, 8.3, 14.1, 21.1, 12.1, 10.2, 3.7, 0, 5.1] },
  acwi:      { name: 'MSCI ACWI (whole world)',      asOf: '2026-10-31', w: [30.92, 6.87, 8.40, 4.90, 9.16, 18.22, 9.97, 4.24, 3.22, 1.49, 2.26] },
  em:        { name: 'MSCI Emerging Markets',        asOf: '2026-10-31', w: [40.12, 5.72, 7.63, 2.83, 3.46, 19.96, 6.96, 3.45, 5.90, 1.49, 1.97] },
  emasia:    { name: 'MSCI Emerging Markets Asia',   asOf: '2026-06-30', w: [53.96, 6.00, 7.78, 1.91, 2.67, 13.56, 6.99, 2.12, 3.20, 0.59, 1.23] },
  china:     { name: 'MSCI China',                   asOf: '2026-09-30', w: [11.49, 17.94, 22.56, 2.81, 6.38, 20.98, 5.38, 3.59, 5.46, 1.54, 1.89] },
  india:     { name: 'MSCI India',                   asOf: '2026-11-30', w: [7.19, 5.27, 12.8, 5.04, 7.14, 31.75, 10.07, 7.71, 7.83, 1.5, 3.69] },
  japan:     { name: 'MSCI Japan',                   asOf: '2026-08-31', w: [17.64, 6.67, 15.17, 3.71, 5.42, 19.21, 24.58, 0.95, 3.89, 1.77, 0.99] },
  asx200:    { name: 'S&P/ASX 200',                  asOf: '2026-12-23', w: [2.5, 4.2, 6.5, 3.8, 7.6, 29.4, 8.5, 4.7, 25.3, 5.8, 1.7] },   // approximate, see the tool
  infra:     { name: 'Satrix Global Infrastructure', asOf: '2025-07-31', w: [0, 1.70, 0, 0, 0, 0, 20.18, 14.92, 0, 5.62, 53.72] },
  // South Africa. The fact sheets call Naspers and Prosus "Technology"; here they are
  // Consumer Cyclical, the same as when the shares are held directly, so that part of
  // each table is in Consumer Cyclical. Retailers and Richemont are in there too.
  jse40:     { name: 'JSE Top 40',                   asOf: '2026-10-31', w: [0, 6.72, 13.86, 9.07, 0.89, 32.91, 1.19, 0, 33.33, 2.04, 0] },
  jsecap:    { name: 'JSE Capped All Share',         asOf: '2026-10-31', w: [0, 6.05, 14.35, 9.70, 1.25, 30.62, 2.22, 0.76, 29.93, 5.12, 0] },
  jseindi:   { name: 'JSE Industrial 25',            asOf: '2026-10-31', w: [0, 18.92, 44.23, 28.28, 4.07, 0, 4.50, 0, 0, 0, 0] },
  jsedivi:   { name: 'JSE Dividend Plus',            asOf: '2026-10-31', w: [0, 3.00, 14.45, 12.35, 2.98, 40.71, 2.45, 4.16, 19.89, 0, 0] },
  jserafi:   { name: 'JSE RAFI 40',                  asOf: '2026-10-31', w: [0, 5.55, 9.49, 11.41, 0.77, 20.96, 3.28, 1.29, 45.76, 1.49, 0] },
  jsesharia: { name: 'JSE Shariah Top 40',           asOf: '2026-02-28', w: [0, 11.85, 1.19, 1.91, 0, 0, 3.09, 0, 79.71, 2.25, 0] },
  jsequal:   { name: 'Satrix Quality South Africa',  asOf: '2025-11-30', w: [0, 6.62, 18.09, 11.58, 0, 29.45, 0, 0, 33.75, 0, 0] },
  jselowvol: { name: 'Satrix Low Volatility',        asOf: '2025-11-30', w: [0, 2.43, 9.86, 21.92, 5.50, 31.99, 2.99, 0.69, 23.91, 0, 0] },
  jsemom:    { name: 'Satrix Momentum',              asOf: '2025-12-31', w: [0, 8.56, 15.05, 7.45, 0.65, 32.13, 0, 0, 35.63, 0, 0] },
};
// Which funds follow which of those. A "~" means the fund follows something slightly
// different (another provider's version of the same market); the app says so.
const FUND_TICKERS = {
  US: {
    sp500: 'SPY VOO IVV SPLG SPYM ~QUAL ~OEF ~MGC ~ESGU ~SPHQ', ndx: 'QQQ QQQM ~ONEQ ~JEPQ ~QYLD', dow: 'DIA', mag7: 'MAGS',
    r1000: 'IWB VONE ~SCHX ~VV ~SPTM ~SCHK', r3000: 'IWV VTHR ~VTI ~ITOT ~SCHB ~DFUS ~DFAC ~AVUS', r2000: 'IWM VTWO ~SCHA',
    sp400: 'IJH SPMD MDY IVOO ~VO ~SCHM ~IWR', sp600: 'IJR SPSM VIOO ~VB', sp500eq: 'RSP',
    usgrowth: 'VUG ~SCHG ~IWF ~VONG ~SPYG ~IVW ~MGK ~IWY ~VOOG', usvalue: 'VTV ~IWD ~VONV ~SPYV ~IVE ~MGV ~SCHV ~VOOV',
    schd: 'SCHD', vig: 'VIG', vym: 'VYM', world: 'URTH', acwi: 'ACWI ~VT ~SPGM', worldxna: '~VEA ~EFA ~IEFA ~SCHF ~SPDW ~IDEV ~DFAI ~AVDE',
    worldxus: '~VXUS ~VEU ~ACWX ~IXUS ~CWI ~DFAX', em: 'EEM ~VWO ~IEMG ~SCHE ~SPEM ~DFAE ~AVEM', emasia: 'EEMA', china: 'MCHI ~GXC', india: 'INDA ~FLIN ~EPI ~INDY',
    japan: 'EWJ ~BBJP ~DXJ ~FLJP', europe: '~VGK ~IEUR ~BBEU ~IEV', euro50: 'FEZ ~EZU ~HEDJ', uk100: '~EWU', dax: '~EWG', asx200: '~EWA', jse40: '~EZA'
  },
  JSE: {
    sp500: 'STX500 CSP500 SYG500 ETF500 FNB500 ~SYGUS', ndx: 'STXNDQ', world: 'STXWDM SYGWD ETFWLD FNBWDM MWETNC MWETNQ ~ETFSRI ~STXESG ~SYGESG ~FNBEQF ~SRETNC', acwi: 'STXACW ~GLOBAL',
    em: 'STXEMG FNBEMG ~STXEME', emasia: 'ETFEMA', india: 'STXNDA', china: 'STXCHN', japan: 'SYGJP STXJPN JAETNC', uk100: 'SYGUK', euro50: 'SYGEU EXETNC', europe: 'STXEUR', infra: 'STXIFR',
    jse40: 'STX40 SYGT40 ETFT40 FNBT40 ~CTOP50 ~ORBT30', jsecap: 'STXCAP ~STXSWX ~ETFSWX', jseindi: 'STXIND', jsedivi: 'STXDIV',
    jserafi: 'STXRAF', jsesharia: 'STXSHA', jsequal: 'STXQUA', jselowvol: 'STXLVL', jsemom: 'STXMMT'
  },
  LSE: {
    sp500: 'VUSA VUAG VUAA CSPX CSP1 IUSA IGUS SPX5 SPY5 SPXP HSPX XSPX', ndx: 'EQQQ EQGB CNDX CNX1', world: 'IWDA SWDA SWRD XDWD HMWO IWRD ~LGGG ~VEVE ~VHVG',
    acwi: 'SSAC ISAC ACWI ~VWRL ~VWRP ~VWRA ~FWRG', em: 'IEEM ~EMIM ~EIMI ~VFEM ~VFEG', uk100: 'ISF VUKE VUKG CUKX HUKX', europe: 'MEUD', euro50: 'EUE'
  },
  ASX: { asx200: 'STW IOZ ~A200 ~VAS', sp500: 'IVV', ndx: 'NDQ', world: '~VGS ~BGBL', em: '~VGE IEM', r3000: '~VTS', worldxus: '~VEU' },
  FRA: { sp500: 'SXR8 VUSA VUAA IUSA SPY5', ndx: 'SXRV EQQQ', world: 'EUNL XDWD IQQW', acwi: 'IUSQ SPYY ~VWCE ~VGWL', em: '~IS3N IQQE', dax: 'EXS1 DBXD', europe: 'EXSA', euro50: 'EXW1' },
  PAR: { sp500: 'ESE 500 PE500', world: 'CW8 EWLD', ndx: 'PUST UST PANX', cac40: 'CAC C40 E40' },
  AMS: { sp500: 'VUSA CSPX VUAA IUSA', world: 'IWDA', acwi: '~VWRL ~VWCE ISAC', em: '~EMIM IEMA' }
};
// The same by name, for a fund that isn't listed above. First match wins, and a name
// that says it is only part of an index ("S&P 500 Info Tech"), or bets on its
// direction, matches none.
const FUND_NAME_SKIP = /\b(info(rmation)?|tech(nology)?|health|financials?|banks?|energy|consumer|communications?|industrials?|materials?|utilit(y|ies)|real estate|property|bonds?|treasury|income|yield|dividends?|aristocrats?|premium|covered|buffer|low vol\w*|min(imum)? vol\w*|momentum|quality|shariah|islamic|vix|volatility|futures?|short|inverse|bear|bull|ultra\w*|leveraged?|[2-5]x|x[2-5]|catholic|ai|dogs|pure|high beta|balanced|target|active(ly)?|ametf|coronation|select|opportunit\w*|flexible)\b/i;
const FUND_NAME_NEAR = /\b(esg|sri|screened|climate|paris|sustainab\w*|responsible|low carbon)\b/i;
// [ must match, must also match (or null), split id (null = no split) ]
const FUND_NAME_RULES = [
  [/equal[- ]?weight/i, /s&p ?500|s and p 500/i, 'sp500eq'],
  [/equal[- ]?weight/i, null, null],
  [/russell ?1000|s&p ?500|s and p 500/i, /\bgrowth\b/i, '~usgrowth'],
  [/russell ?1000|s&p ?500|s and p 500/i, /\bvalue\b/i, '~usvalue'],
  [/\b(growth|value)\b/i, null, null],
  [/s&p ?(mid[- ]?cap )?400/i, null, 'sp400'],
  [/s&p ?(small[- ]?cap )?600/i, null, 'sp600'],
  [/russell ?2000/i, null, 'r2000'],
  [/\b(small|mid)([- ]?caps?)?\b/i, null, null],
  [/s&p ?500|s and p 500/i, /\bex\b|excluding/i, null],
  [/s&p ?500|s and p 500/i, null, 'sp500'],
  [/nasdaq[- ]?100/i, null, 'ndx'],
  [/dow jones industrial/i, null, 'dow'],
  [/russell ?1000/i, null, 'r1000'],
  [/russell ?3000/i, null, 'r3000'],
  [/total (us |u\.s\. )?(stock )?market/i, null, '~r3000'],
  [/magnificent (7|seven)/i, null, 'mag7'],
  [/\bworld|acwi|all[- ]?country|international/i, /\bex[- ]?(us|usa|u\.s\.)|total international/i, '~worldxus'],
  [/\beafe\b/i, null, '~worldxna'],
  [/\bworld|acwi/i, /\bex\b|excluding/i, null],
  [/\bmsci acwi\b|all[- ]?country world/i, null, 'acwi'],
  [/ftse all[- ]?world|total world|global all[- ]?cap/i, null, '~acwi'],
  [/\bmsci world\b/i, null, 'world'],
  [/developed world|\bworld (equity )?index|global 1200/i, null, '~world'],
  [/\b(em|emerging markets?) asia/i, null, 'emasia'],
  [/\b(em|emerging markets?)\b/i, /\b(ex|latin|europe|africa|50|debt)\b/i, null],
  [/msci (em|emerging markets?)\b/i, null, 'em'],
  [/emerging markets?/i, null, '~em'],
  [/msci india|nifty ?50/i, null, 'india'],
  [/msci china(?! a\b)/i, null, 'china'],
  [/msci japan|topix/i, null, 'japan'],
  [/euro ?stoxx ?50/i, null, 'euro50'],
  [/stoxx (europe )?600/i, null, 'europe'],
  [/msci europe|ftse (developed )?europe/i, null, '~europe'],
  [/ftse ?100\b/i, null, 'uk100'],
  [/\bdax\b/i, null, 'dax'],
  [/\bcac ?40\b/i, null, 'cac40'],
  [/asx ?200/i, null, 'asx200'],
  [/\btop ?40\b|satrix 40\b/i, null, 'jse40'],
  [/capped (all share|alsi|swix)/i, null, 'jsecap'],
  [/\bswix\b|jse all share/i, null, '~jsecap'],
  [/\bindi ?25\b/i, null, 'jseindi'],
  [/rafi ?40/i, null, 'jserafi'],
];

// Instrument logo pack. GENERATED — do not hand-edit; run `node tools/build-logos.mjs`.
// Packed, because it covers ~25 000 listings: a list is written `US: AAPL MSFT JSE: CPI`,
// where a word ending in ":" sets the market of every ticker after it. logoIndex()
// below unpacks it once, the first time a logo is asked for.
//   own       the art is at the key's own path, `logos/US-AAPL.png`.
//   shared    file -> every listing that shows it: one fund house, one mark (every
//             iShares fund), or one company listed under several codes.
//   chip      brand colour -> listings with no legible mark; it tints the monogram.
//   houses    file -> how that house's fund NAMES begin, for a fund that is not
//             listed above. saHouses is the same for South African funds, kept
//             apart because the names repeat: Amplify is a different firm there.
// <<< LOGO_MANIFEST_START
const LOGO_PACK = {
  own: `AMS: AALB ABN AD ADYEN AGN AKZA ALLFG AMG APAM ARCAD ASM ASML ASRNL
BAMNB BESI BFIT BNJ BRNL
COLT CRBN CSG CTPNV CVC
DXDC
ECMPA EXO
FAST FERGR FFARM FLOW
GLPG
HAL HAVAS HEIA
IMCD INGA
JDEP
KPN
LIGHT
MT
NN NSI
OCI
PHIA PNL PRX
RAND REN
SBMO SLIGR SWICH
THEON TKWY TOM2 TRIO TWEKA
UMG UNA
VLK VPK
WKL
ASX: 29M
3DA
4DX
A1M A200 A2M A4N AAC ABB ABG ACF ACL AEF AEL AFG AFI AFP AGI AGL AIA AIS AIZ ALL ALQ ALU ALX AMC AMI AMP ANN ANZ AOV APA APE APT APX APZ ARB ARF ARG ARU ASB ASX ATM AUB AUI AX1 AYA AZJ
BAP BC8 BCI BEN BFG BFL BGA BGL BHP BJY BLX BMN BNZ BOE BOQ BPT BRE BRG BSL BTL BTR BWP BXB
C79 CAR CAT CBA CBO CCL CCP CDA CDP CEN CGF CGS CHC CHN CIP CKF CMM CMW CNU COF COG COH COL CPU CQE CSL CTD CU6 CUP CVL CWP CWY CXO CYL
DBI DDR DGT DMP DN1 DNL DOW DRO DRR DTL DUR DVP DXC DXS DYL
EBO EDV EGH EHL EIQ ELD ELS EMR EOL EOS EQR EQT EVN EVT EWC
FBU FCL FDC FFM FLT FMG FML FPH FPR FRS FRW
GCI GDG GDI GG8 GL1 GLF GLOB GLS GMD GMG GNC GNE GNG GNP GPT GTK GWA GYG
HAV HCW HDN HGH HLI HLS HMC HSN HUB HUGE HVN HYGG HZN
IAG IDX IEL IFT IGL IGO IIGF ILU IMD IMR INA ING IPG IPH IRE ISLM
JBH JDO JHX JIN JMS
KAR KCN KGN KLS KOA KSC KSL
L1G LFG LFS LGF LIC LIN LLC LOV LTR LYC LYL
MA1 MAD MAF MAH MAQ MC2 MCY MEI MEK MEZ MFF MFG MGH MGR MGX MI6 MIN MIR MLX MM8 MMI MMS MND MP1 MQG MTS MXT MYR MYS MYX
NAB NAN NCK NEC NEM NEU NGI NHF NIC NMG NST NUF NWH NWL NXL NXT
OBL OBM OCA OCL OMA ORA ORG ORI
PDI PEB PFP PGA1 PGF PLA PLS PME PMGOLD PMT PMV PNI PNR PNV PPC PPM PPS PRN PWH PXA PYC
QAL QAN QBE QRI
RDX REA REG REH RFF RGN RHC RIC RIO RMC RMD RMS RPL RRL RXL RYM
S32 SBM SCG SDF SDR SEK SFR SGH SGLLV SGM SGP SGQ SGR SHA SHL SHV SIG SIQ SKC SKG SKS SKT SLC SLS SMI SMR SNL SNZ SOL SRG SRV SSM STO STX SUL SUN SXE SYL
TAH TCG TCL TEA THL TLC TLS TNE TPG TRA TRE TUA TVN TWE TWR TYR
UNI UOS
V1AC VCX VEA VGL VMM VNGS VNT VSL VUL VYS
WA1 WAF WAM WBC WBT WC8 WDS WEB WES WGN WHC WHI WIA WMX WOR WOW WPR WTC
XRF XRO
YAL
ZIM ZIP
CRYPTO: AAVE ADA AERO ALGO APT AR ARB ATOM AVAX AXS
BCH BLUR BNB BONK BTC
CAKE CHZ COMP CRO CRV
DASH DOGE DOT
EGLD ENA ENS ETC ETH
FET FIL FLOKI FLOW
GALA GRT
HBAR
ICP IMX INJ
JASMY JUP
KAS
LDO LINK LTC
MANA MATIC MKR MOVE
NEAR NEO
ONDO OP
PEPE PYTH
QNT
RNDR RUNE
SAND SEI SHIB SNX SOL STRK STX SUI
TAO THETA TIA TON TRX
UNI USDC USDT
VET
WIF WLD
XLM XMR XRP XTZ
ZEC
FRA: 0R1
19T 1COV 1F80 1FC 1INN 1MS 1SXP 1U1 1WE 1YQA
22Z 2GB 2VO
4AJ0 4BE 4F1
5CI
65C 6R9
7M1 7PI 7U7
8FS 8TRA 8ZI
9PC
ABS2 ACE1 ADS ADV AFX AGB2 AIR AIXA ALV AOO AOR AT1 AUS AXF1 AXNA AZ2 AZU
B3K BAS BAYN BBZA BC8 BEI BFSA BMW BNR BOSS BPM BV0 BV3 BVB BWB BYNN
C9DF C9DY CBK CCNA CEC CLRN CN2A CN2B COK CON CSYZ CWC
DAU0 DB1 DBAN DBK DEQ DEZ DIO DMP DOQ DOU DPW DQW DTE DUE DWNI
E3B EG4 ELG ELXC ENR ENXB EOAN EUAI EUBG EUZ EVN
F703 FIE FNTN FQT FRA FRE FTK
G1A GBF GIL GLJ GNN GXI GYC
HDD HEI HEN3 HFG HLAG HLE HNR1 HOT HYQ
IFX IJU INH INY0 IOB IOS
JST JYS1
K34 KPSN KRN KTN KWS
LEG LEN LIN LNXB LQEU LXS
M12 MBG ME9 MEQA MEX MRK MTX MUV2 MUX MYM
N0XA N2S NCH2 NDX1 NJB NKT NRE NXS
O3P OBCK OEWA OR8
P911 PAH3 PAT PBB PFI PFS0 PFV PI3 PKTM PNE3 PSM PUM
QIA QJQ
R3D R3NK RAA RDC REJA RHK RRTL RWE
S7MB S92 SAP SAX SDF SDRC SFQ SGL SHA0 SHL SIE SIS SIX2 SKWA SLL SOL SPEA SPG STM SY1 SZG SZU
T0J2 T2V1 TA1 TABC TEG TGHN TKMS TLX TMV TNIE TZ8
UIPN UN0 UN9 UQV2 USIQ UTDI UZAA
V1NC VAS VH2 VHM VIS VNA VOS VOW3 VRTB VTLN
WAC WAF WCH WDH1 WIB WO61 WPHB WSU WSV2 WUW
XUP
ZAL ZIL2
JSE: 27FGMF 27FGSE 27FLCE
4SI
91DINC
AAGEET ABG ACS ACT ADETNC ADH ADR ADXWWE AEG AEL AFE AFH AFT AGL AGOGB AGOGE ALT AME AMPSTI AMS ANG ANH ANI AON APACXJ APF APH APN AQUA ARI ARL ART ASHGEQ ASIETF ASR ATT AVI AVL AWWHC AXX
BAC BAT BAW BCF BEL BHP BID BIK BLU BOX BRN BTI BTN BVT BWN BYI
CAA CAT CCC CCD CFR CGR CHP CKS CLH CLS CMH CML CNP COUSDI CPI CPP CPR CRG CSB
DCCUS2 DCP DIB DLT DNB DRD DSY DTC
EMH EMI ENX EOH EPE EPS EQU ETF500 ETFSAB EUZ EXP EXX
FBR FFA FFB FGL FNBEQF FNBGEG FTA FTH
GCT GFI GLD GLN GML GND GPI GRSP GRT
HAR HCI HDC HET HLM HMN HUG HYP
IMP INP INV ISA ISB ISO ITE IVYAI
JBL JSE
KAL KAP KIO KP2 KRO KST
LAB LBR LEW LHC LHG LSK
MCZ MDI MHB MKR MMP MND MNP MPT MRF MRP MSP MST MTA MTH MTM MTN MTU MUR
NCS NED NPH NPK NPN NRL NRP NTC NTU NVS NWL
OAO OAS OCE OCT OMN OMU OPA ORBIGG ORN OUT OYSTER
PAN PBT PHP PIK PMR PMV PMXINC PPC PPE PPH PPR PSV PWR
QFH QLT
RBO RBX RCL RDF REM RES RFFI RHB RLO RMH RMI RNG RNI RTO RWAGP
SAC SAP SBCOP SBP SCD SDL SDO SEA SEB SEP SHC SHG SHP SKA SLG SLM SNT SNV SOH SOL SPG SPP SRE SRI SSK SSS SSU STX40 STXSAI SUI SUR SYFANG SZK
TBIGTF TBIMAI TBS TCP TEX TFG TGA THA TKG TLM TMT TPC TRL TRU TSG
UPL
VKE VOD VUN VUNGLE
WBC WBO WEZ WHL WVR
XII
YRK YYLBEE
ZED ZZD
LSE: 0A05 0A0C 0A0X 0A18 0A1K 0A1S 0A1U 0A1W 0A27 0A2B 0A2I 0A2T 0A2V 0A2X 0A2Z 0A32 0A33 0A37 0A39 0A3H 0A3L 0A3N 0A3O 0A3P 0A3U 0A41 0A43 0A44 0A4A 0A4B 0A4D 0A4H 0A4L 0A4S 0A4V 0A4Y 0A4Z 0A50 0A52 0A54 0A5H 0A5S 0A61 0A6A 0A6D 0A6I 0A6K 0A6N 0A6Q 0A6W 0A6X 0A6Y 0A70 0A71 0A74 0A75 0A77 0A78 0A79 0A7B 0A7D 0A7F 0A7G 0A7I 0A7K 0A7L 0A7M 0A7N 0A7O 0A7R 0A7S 0A7X 0A7Y 0A89 0A8A 0A8C 0A8D 0A8E 0A8F 0A8H 0A8I 0A8L 0A8O 0A8P 0A8Q 0A8S 0A8U 0A8W 0A8X 0A8Y 0A8Z 0A91 0A95 0A96 0A99 0A9G 0A9L 0A9M 0A9N 0A9V 0A9W 0A9Z 0AA3 0AA6 0AA7 0AAA 0AAB 0AAI 0AAJ 0AAU 0AAW 0AB0 0AB4 0AB6 0AB9 0ABI 0ABJ 0ABN 0ABR 0ABT 0ABV 0ABW 0AC0 0AC3 0ACA 0ACB 0ACE 0ACH 0ACI 0ACJ 0ACK 0ACL 0ACP 0ACT 0ACY 0AD3 0AD5 0ADC 0ADE 0ADF 0ADJ 0ADL 0ADT 0ADV 0ADY 0AH3 0AH7 0AHI 0AHJ 0AI3 0AJ1 0AMJ 0ANT 0AO4 0APM 0BMI 0BNS 0BOE 0BQD 0CDX 0CHZ 0CIH 0CUN 0CX9 0CXS 0D00 0D1W 0D1X 0D20 0D25 0D53 0DEQ 0DEY 0DG8 0DGZ 0DH7 0DHA 0DI7 0DIP 0DJN 0DK7 0DLI 0DM3 0DO2 0DO7 0DOG 0DOL 0DQP 0DRP 0DRV 0DSJ 0DT1 0DTF 0DTK 0DTR 0DUI 0DWL 0DWV 0DXG 0DXU 0DYL 0DYQ 0DZJ 0E1L 0E2F 0E3F 0E4J 0E63 0E9P 0E9V 0E9W 0EA2 0EAQ 0EDD 0EDE 0EDL 0EE0 0EEA 0EEV 0EFO 0EHB 0EJQ 0EKI 0EL9 0ELH 0ELV 0EMK 0ENE 0ENJ 0ENN 0EOI 0EPM 0ERM 0ERY 0ET5 0EV1 0EVB 0EVE 0EWJ 0EWR 0EX6 0EYY 0EZK 0F0J 0F1C 0F1U 0F29 0F2N 0F2Z 0F4L 0F4O 0F55 0F5M 0F6L 0F7F 0F8T 0F8V 0F9V 0FBM 0FBX 0FCK 0FCT 0FDB 0FDN 0FGS 0FH7 0FHO 0FHS 0FI5 0FIW 0FNZ 0FOS 0FP0 0FPJ 0FQ8 0FQS 0FRE 0FRI 0FRW 0FSJ 0FT3 0FTQ 0FUT 0FUW 0FWN 0FXT 0G19 0G1T 0G29 0G2C 0G2Z 0G33 0G3L 0G40 0G45 0G4W 0G5B 0G5H 0G67 0G68 0G6J 0G6X 0G73 0G8X 0G99 0GBU 0GCJ 0GCM 0GD5 0GE8 0GEA 0GED 0GEG 0GFE 0GFN 0GFY 0GH9 0GHZ 0GID 0GJ1 0GJA 0GJS 0GLY 0GMG 0GN6 0GNV 0GO6 0GOI 0GOS 0GOX 0GP7 0GQU 0GRO 0GRX 0GSE 0GSS 0GT3 0GT8 0GTI 0GTO 0GU8 0GUO 0GUX 0GWI 0GWJ 0GX2 0GX5 0GXK 0GYZ 0H0L 0H0U 0H14 0H2J 0H38 0H68 0H6E 0H6G 0H7R 0H8I 0H8M 0H8T 0H90 0H9G 0H9N 0HAL 0HAQ 0HAV 0HB0 0HBH 0HBQ 0HC2 0HC3 0HC7 0HCB 0HCC 0HCH 0HCI 0HCK 0HCR 0HCT 0HCZ 0HD0 0HD2 0HD6 0HDK 0HDQ 0HDU 0HDY 0HE2 0HEC 0HEJ 0HEU 0HEW 0HEZ 0HF6 0HF7 0HFB 0HFH 0HFP 0HFQ 0HFR 0HG8 0HGC 0HGM 0HGR 0HGV 0HH6 0HHB 0HHI 0HHP 0HHR 0HHU 0HI1 0HI3 0HIN 0HIY 0HJF 0HJH 0HJI 0HJL 0HJO 0HJR 0HK4 0HKD 0HKE 0HKF 0HKP 0HKY 0HL1 0HL5 0HL8 0HL9 0HLE 0HLQ 0HLU 0HM0 0HMG 0HMZ 0HN5 0HNC 0HO8 0HOB 0HOT 0HOU 0HOX 0HOY 0HP1 0HPH 0HPW 0HQ1 0HQ3 0HQ7 0HQI 0HQK 0HQN 0HQP 0HQQ 0HQU 0HQW 0HR2 0HR4 0HRB 0HRJ 0HRR 0HRS 0HRT 0HS2 0HS4 0HS8 0HST 0HSU 0HT4 0HTF 0HTG 0HTQ 0HTZ 0HUR 0HVB 0HVD 0HVF 0HVP 0HW0 0HW4 0HW9 0HWG 0HWH 0HX1 0HX7 0HXW 0HY2 0HYA 0HYE 0HYI 0HYJ 0HYP 0HZW 0I04 0I0B 0I0H 0I0J 0I0P 0I0T 0I0X 0I14 0I1B 0I1W 0I26 0I2P 0I35 0I3G 0I3I 0I3Q 0I47 0I4A 0I4T 0I4W 0I4X 0I50 0I58 0I5O 0I5Z 0I6K 0I6Q 0I6U 0I74 0I76 0I77 0I7E 0I8C 0I8F 0I8W 0I9F 0IB7 0IC7 0IC8 0IC9 0ICP 0ID1 0IDG 0IDR 0IDU 0IF3 0IF4 0IFA 0IFJ 0IFK 0IFM 0IFS 0IFX 0IGA 0IGX 0IH3 0IH4 0IHP 0IHQ 0II3 0II4 0IIB 0IID 0IIO 0IIR 0IIW 0IJ2 0IJ3 0IJN 0IJO 0IJR 0IJV 0IJW 0IK3 0IKK 0IKW 0IKZ 0IL0 0IL1 0IL6 0IL8 0ILL 0ILW 0IM1 0IMT 0IN0 0IP1 0IP9 0IPB 0IPD 0IPT 0IPY 0IQC 0IQE 0IR9 0IRE 0IRH 0IRK 0IRN 0IS8 0ISM 0ITL 0ITS 0ITV 0IU9 0IUC 0IUS 0IUV 0IUX 0IV3 0IVB 0IVQ 0IW3 0IW6 0IW7 0IWU 0IWV 0IX0 0IXL 0IY1 0IYQ 0IYU 0IZ2 0IZ6 0IZI 0IZM 0J0E 0J0N 0J0P 0J0V 0J1B 0J1G 0J1R 0J22 0J2E 0J2I 0J2O 0J2Z 0J38 0J3H 0J3K 0J46 0J4G 0J4L 0J4M 0J4V 0J4X 0J5B 0J5H 0J5I 0J5T 0J5Z 0J66 0J6U 0J6Z 0J71 0J72 0J74 0J75 0J76 0J77 0J7D 0J7G 0J7X 0J86 0J8I 0J8P 0J8S 0J8W 0J8Z 0J9J 0J9P 0J9S 0JAV 0JAX 0JBD 0JBJ 0JBU 0JBY 0JC3 0JCO 0JCT 0JD3 0JD8 0JDI 0JDK 0JDM 0JDO 0JDP 0JDU 0JEV 0JEZ 0JG5 0JGO 0JH0 0JI3 0JI9 0JJM 0JKF 0JMU 0JOD 0JOI 0JOP 0JOQ 0JOT 0JPB 0JPI 0JPN 0JPO 0JQ2 0JQQ 0JQR 0JQZ 0JR1 0JR2 0JRJ 0JRL 0JRR 0JS0 0JS2 0JSC 0JSI 0JSJ 0JSP 0JSU 0JSY 0JSZ 0JT4 0JT5 0JTM 0JTQ 0JTT 0JTZ 0JU0 0JV3 0JVB 0JVD 0JVI 0JVQ 0JVT 0JVV 0JW2 0JW9 0JWC 0JWG 0JX5 0JX9 0JXD 0JXI 0JXQ 0JYA 0JYM 0JYW 0JZ0 0JZ1 0JZH 0JZS 0JZU 0JZZ 0K05 0K0E 0K0X 0K10 0K17 0K19 0K1E 0K1G 0K1Q 0K1R 0K1W 0K1Y 0K2D 0K2F 0K2H 0K2K 0K2P 0K34 0K36 0K3B 0K3H 0K3S 0K3W 0K45 0K4C 0K4T 0K50 0K5R 0K6G 0K6M 0K6P 0K6R 0K75 0K76 0K7J 0K7U 0K7X 0K80 0K85 0K87 0K8D 0K8M 0K91 0K92 0K97 0K9E 0K9J 0K9L 0K9O 0K9U 0KA1 0KAB 0KAK 0KAN 0KAS 0KAV 0KB7 0KBI 0KBK 0KBL 0KBU 0KBV 0KBY 0KC4 0KCC 0KCI 0KCS 0KD1 0KDD 0KDH 0KDI 0KDU 0KE0 0KEC 0KEF 0KEH 0KEI 0KEJ 0KEQ 0KET 0KEZ 0KF1 0KF3 0KF5 0KFH 0KFL 0KFU 0KFZ 0KG2 0KGE 0KGH 0KGQ 0KGR 0KGS 0KGY 0KH0 0KHE 0KHP 0KIQ 0KIT 0KIZ 0KJ7 0KJD 0KJQ 0KJZ 0KKZ 0KNY 0KO0 0KO5 0KOC 0KOD 0KRR 0KRX 0KS2 0KS3 0KS6 0KSA 0KSJ 0KSR 0KSX 0KT6 0KTF 0KTI 0KTS 0KTW 0KTX 0KU1 0KUE 0KUR 0KUT 0KV3 0KW1 0KX0 0KX9 0KXA 0KXI 0KXM 0KXO 0KXS 0KYY 0KYZ 0KZ6 0KZA 0L1G 0L2T 0L35 0L3C 0L3H 0L3I 0L45 0L49 0L5A 0L5N 0L5R 0L5V 0L6P 0L77 0L7A 0L7F 0L7G 0L7L 0L7O 0L7R 0L7S 0L83 0L85 0L8A 0L8B 0L8F 0L8Z 0L98 0L9E 0L9F 0L9G 0L9Q 0L9Y 0L9Z 0LAF 0LB2 0LBP 0LC3 0LC6 0LC7 0LCE 0LCX 0LD4 0LD5 0LD8 0LD9 0LDR 0LEA 0LEC 0LEE 0LEF 0LF0 0LF5 0LF8 0LFS 0LG5 0LGI 0LH0 0LH4 0LHL 0LHR 0LHS 0LHW 0LHX 0LHY 0LIB 0LID 0LIF 0LIK 0LIY 0LJB 0LJE 0LJL 0LJN 0LJQ 0LK3 0LK6 0LKB 0LLP 0LNT 0LO3 0LO4 0LOV 0LOZ 0LP3 0LP5 0LPE 0LQ0 0LQQ 0LR2 0LRK 0LRL 0LS8 0LSL 0LSO 0LTG 0LTI 0LTO 0LUG 0LUS 0LVI 0LVJ 0LVK 0LWG 0LWH 0LXB 0LXC 0LY1 0M09 0M0F 0M0Q 0M18 0M1M 0M1O 0M1R 0M1X 0M29 0M2N 0M2Q 0M2T 0M30 0M3L 0M3Q 0M3T 0M5U 0M6I 0M6J 0M7V 0M8Z 0MAU 0MCB 0MCJ 0MD5 0MDP 0MDR 0MDX 0MEF 0MEL 0MHQ 0MJH 0MK3 0MKP 0MKQ 0ML7 0MN5 0MO8 0MOE 0MOS 0MPF 0MPW 0MQ0 0MQC 0MRM 0MS9 0MSE 0MSQ 0MT8 0MTP 0MTZ 0MUF 0MV6 0MV8 0MVJ 0MVY 0MW2 0N08 0N0B 0N0L 0N0X 0N1H 0N1O 0N2B 0N2C 0N2K 0N2Q 0N5A 0N5I 0N5X 0N66 0N6O 0N7N 0N7Y 0N8R 0N99 0N9F 0N9O 0N9P 0N9V 0N9W 0N9Z 0NA0 0NAS 0NB0 0NB2 0NC0 0NC5 0NC8 0NCA 0ND9 0NDG 0NDP 0NEL 0NEN 0NES 0NFG 0NFS 0NG6 0NGP 0NGR 0NHL 0NHS 0NIB 0NIQ 0NJB 0NJP 0NKH 0NL1 0NL8 0NLD 0NLT 0NLV 0NLY 0NMO 0NN5 0NNC 0NNU 0NO6 0NOF 0NPJ 0NQ3 0NQ7 0NQJ 0NST 0NUR 0NV0 0NV3 0NVU 0NWC 0NWK 0NWQ 0NWW 0NXT 0NY3 0NYT 0NZN 0O0E 0O1O 0O27 0O2B 0O2M 0O2X 0O2Z 0O3X 0O40 0O45 0O5V 0O66 0O6D 0O6G 0O6Z 0O79 0O80 0O82 0O9C 0O9Y 0OA2 0OA4 0OA7 0OA9 0OAL 0OB3 0OCD 0OCQ 0OD6 0OEJ 0OEY 0OF2 0OF9 0OFO 0OG5 0OG6 0OGG 0OGV 0OHC 0OHK 0OHY 0OI0 0OIY 0OJ4 0OJJ 0OK9 0OKB 0OM7 0ONR 0OOS 0OPA 0OPJ 0OPN 0OPY 0OPZ 0OQ0 0OQ2 0OQQ 0OQX 0OR2 0ORK 0P07 0P0O 0P2A 0P2J 0P30 0P3C 0P3K 0P3O 0P3V 0P49 0P4F 0P59 0P5C 0P5I 0P5L 0P6E 0Q0J 0Q15 0Q16 0Q18 0Q19 0Q1F 0Q1N 0Q1S 0Q3C 0Q4C 0Q4G 0Q51 0Q59 0Q6P 0Q76 0Q77 0Q7L 0Q7U 0Q89 0Q92 0Q98 0Q9C 0QAB 0QAG 0QAH 0QAI 0QAU 0QAV 0QB4 0QEJ 0QF8 0QFK 0QG6 0QGS 0QHC 0QHK 0QI2 0QI6 0QI9 0QIE 0QIH 0QIP 0QIT 0QIV 0QJ4 0QJQ 0QJX 0QK5 0QK8 0QKA 0QKB 0QKD 0QKG 0QKL 0QKN 0QKP 0QKQ 0QKR 0QKU 0QL5 0QL7 0QLD 0QLM 0QLN 0QLQ 0QLT 0QLU 0QLW 0QLX 0QLZ 0QM2 0QM4 0QM5 0QM6 0QME 0QML 0QMR 0QMS 0QMX 0QN0 0QN1 0QN2 0QN6 0QN7 0QNA 0QND 0QNE 0QNG 0QNH 0QNK 0QNM 0QNN 0QNO 0QNQ 0QNU 0QNV 0QNZ 0QO2 0QO8 0QO9 0QOB 0QOC 0QOH 0QOI 0QOJ 0QOL 0QON 0QOQ 0QOS 0QOT 0QOW 0QP3 0QP7 0QPD 0QPF 0QPJ 0QPR 0QPU 0QPW 0QQ0 0QQ4 0QQ6 0QQA 0QQE 0QQF 0QQG 0QQI 0QQJ 0QQK 0QQM 0QQN 0QQO 0QQR 0QQT 0QQZ 0QR1 0QR3 0QR5 0QRA 0QS4 0QS5 0QS9 0QSU 0QSV 0QT0 0QTJ 0QTY 0QU6 0QUS 0QUT 0QV2 0QV6 0QVE 0QVR 0QVW 0QW1 0QW5 0QW7 0QWB 0QWF 0QWK 0QWR 0QXA 0QXF 0QXW 0QXX 0QY2 0QY4 0QYD 0QYE 0QYF 0QYH 0QYI 0QYJ 0QYK 0QYL 0QYM 0QYN 0QYP 0QYR 0QYU 0QYZ 0QZ0 0QZ1 0QZ2 0QZ4 0QZ5 0QZ6 0QZA 0QZF 0QZI 0QZO 0QZS 0QZU 0QZX 0QZZ 0R03 0R06 0R07 0R08 0R0A 0R0E 0R0G 0R0H 0R0K 0R0O 0R0P 0R0T 0R0U 0R0X 0R16 0R18 0R19 0R1B 0R1C 0R1D 0R1G 0R1H 0R1M 0R1O 0R1T 0R1W 0R1X 0R1Z 0R20 0R23 0R24 0R25 0R29 0R2B 0R2C 0R2E 0R2H 0R2J 0R2L 0R2M 0R2P 0R2Q 0R2S 0R2X 0R2Y 0R2Z 0R30 0R32 0R33 0R34 0R35 0R37 0R3D 0R3E 0R3G 0R3M 0R3Q 0R40 0R43 0R44 0R4M 0R4P 0R4W 0R53 0R6B 0R6G 0R6H 0R6M 0R6S 0R6V 0R7S 0R7T 0R86 0R8F 0R8H 0R8N 0R8X 0R9B 0R9G 0R9Q 0R9T 0R9U 0RA7 0RA9 0RAD 0RAE 0RAG 0RAJ 0RAM 0RAR 0RB1 0RBA 0RBL 0RCQ 0RCU 0RCW 0RD0 0RD1 0RD4 0RD9 0RDB 0RDE 0RDH 0RDI 0RE6 0REK 0REL 0REW 0REZ 0RF1 0RF6 0RFI 0RFM 0RFO 0RFX 0RG5 0RG7 0RGB 0RGI 0RGK 0RGN 0RGW 0RH1 0RH3 0RH8 0RHB 0RHM 0RHR 0RHT 0RHU 0RHV 0RI3 0RIA 0RIL 0RIM 0RIR 0RIS 0RIX 0RJ6 0RJY 0RK5 0RK9 0RKK 0RKL 0RKW 0RL1 0RL2 0RL4 0RL9 0RLO 0RNH 0RNK 0RNP 0RNS 0RNT 0RNW 0RNZ 0ROG 0ROH 0ROI 0ROQ 0ROS 0ROZ 0RP0 0RP3 0RP4 0RP8 0RPG 0RPP 0RPS 0RPY 0RPZ 0RQ7 0RQB 0RQC 0RQH 0RQI 0RQJ 0RQK 0RQO 0RQV 0RQY 0RR8 0RRB 0RRC 0RS1 0RS2 0RT6 0RTJ 0RTK 0RTL 0RTZ 0RU5 0RU6 0RU7 0RUJ 0RUM 0RUQ 0RUU 0RUW 0RV4 0RWM 0S23 0S9E 0SAN 0SAY 0SE5 0SE9 0SGO 0SOM 0SPC 0SPT 0SZI 0T3W 0T6G 0T9J 0TCU 0TCZ 0TD0 0TD7 0TDD 0TDG 0TGA 0TIQ 0TIV 0TMV 0TVQ 0TXW 0TZZ 0U6C 0U8N 0U95 0U96 0UB6 0UC0 0UC3 0UGP 0UGS 0UHC 0UIT 0UJK 0UJN 0UKH 0UKI 0UNA 0UNI 0UNL 0UNS 0UNV 0UP5 0UR4 0URG 0URY 0UU0 0UV1 0UVO 0UWG 0UWL 0UYN 0V1N 0V3P 0V3V 0V46 0V50 0V5G 0V5H 0V6R 0V7X 0V9D 0V9N 0VA3 0VAG 0VBE 0VCO 0VFA 0VGE 0VHA 0VIK 0VJA 0VL5 0VL8 0VLY 0VNO 0VOA 0VOU 0VQA 0VQD 0VRQ 0VVY 0W19 0W1Q 0W1V 0W2J 0W2Y 0W30 0W3X 0W4N 0W8Y 0WAG 0XCY 0XGF 0XHL 0XNH 0XOD 0XVU 0XWG 0Y0Y 0Y3K 0Y3M 0Y4Q 0Y5C 0Y5E 0Y5X 0Y6X 0Y7S 0Y9S 0YB1 0YCG 0YG8 0YI6 0YQA 0YSU 0YTR 0YU1 0YXG 0YY7 0Z0F 0Z1Q 0Z1W 0Z4I 0Z62 0ZFN 0ZNF 0ZQ7 0ZW8
1SN
39IB 3IN
49GP 4BB
53GW
72HN
80M 88E
AAEV AAF AAU AAZ ABDP ABDX ABF AC8 ACG ACRM ACSO ADF ADM ADVT AEET AEG AEO AEP AERI AET AEWU AEX AFP AFRK AGT AGVI AGY AHT AIBG AIC AIE AIEA AIPG AIQ AIRE AJB AKN ALF ALFA ALK ALL ALNA ALRT ALT ALTN ALU ALW AMCO AMG AMGO AMIF AML AMOI AMP AMRQ AMS ANCR ANG ANGS ANIC ANP ANTO AO. AOF AOM AOTI APN APTA APTD ARA ARBB ARC ARCM AREC ARK ARR ARS ART ASAI ASBE ASC ASHI ASHM ASPL AST ASY AT. ATC ATG ATM ATN ATOM ATR ATY ATYM AURA AURR AUTG AUTO AV AVAP AVCT AVG AVON AVST AWEM AXL AXS AYM AZN
B90 BA BAB BAF BAG BANK BARC BASC BAY BBOX BBSN BBY BCE BCG BDEV BEM BEMO BEZ BFSP BGCG BGEO BGO BHL BHMG BIG BILN BIOG BIRD BKG BKS BKY BLND BLOE BLU BMD BME BMIN BMS BMT BMV BMY BNKR BNZL BOKU BOOK BOOM BOOT BOR BOW BOWL BOY BPCP BPM BPT BRBY BRCK BREE BRES BRIK BRK BSC BSFA BSIF BSRT BT-A BTC BTG BTRW BUC BUR BUT BVC BVS BVXP BWRA BWY BXP BYG BZT
CABP CAD CAM CAML CAPD CAR CARD CASP CAV CBG CBOX CCC CCJI CCP CCR CCT CDFF CDGP CDL CEPS CER CFX CFYN CGEO CGI CGL CGNR CGO CGS CGT CHAR CHF CHG CHH CHI CHLL CHRT CHRY CHSS CIC CINH CIZ CKI CKN CKT CLA CLBS CLBX CLC CLCO CLDN CLI CLIG CLON CLX CMCL CMCX CMET CML CMRS CMX CNA CNC CNE CNS CNSL COA COBR CODE COG COIL COM COPC COR CORA CORD CORO COST CPAI CPG CPH2 CPI CPX CRCL CRDL CRE CREI CREO CRH CRN CRPR CRS CRST CRTA CRTM CRTX CRU CRW CSC CSN CSSG CTA CTAI CTEC CTG CTHT CTL CURY CVCE CVSG CWK CWR CYAN CYKL CYN
DAR DATA DBOX DCC DCH DCI DEBS DEC DELT DEVO DFCH DFI DFS DGE DGI9 DIA DIAL DIG DIS DISH DKL DLN DNLM DNM DOCS DOM DOTD DOTL DPA DPLM DRX DSCV DSG DSW DUKE DVNO DXRX
EAAS EAH EARN EBQ ECEL ECO ECOB ECOR ECR EDEN EDIN EDV EDX EEE EGL EGT EGY EJFI EKF ELCO ELIX ELLA ELM EMAN EME EMG EMH EML EMR EMVC ENET ENOG ENQ ENRG ENSI ENT ENW EOG EOT EPP ESCT ESNT ESO EST EUA EVOK EVPL EVR EVST EWG EXPN EXR EYE EZJ
FAB FADL FAIR FAN FAR FARN FAS FCH FCIT FCM FDBK FDEV FDM FDR FEVR FGEN FGP FGT FIH FIL FIN FIPP FKE FLK FLO FLTR FMET FNTL FNX FORG FORT FOUR FOX FOXT FPO FPP FRAN FRAS FRES FRG FRMI FRP FSFL FSG FSJ FTC FUM FUTR FVA FVEN FXPO
G4M GABI GAL GAMA GANA GATC GAW GBG GCL GCM GCP GDP GDR GDWN GELN GEMD GEMR GEN GENF GENI GENL GEO GETB GEX GFIN GFM GFRD GFTU GGP GHH GHV1 GKP GLB GLE GLR GLV GMET GMR GMS GNC GNIP GNS GOLB GOT GPE GPM GRG GRID GRL GROC GROW GRX GSC GSCT GSCU GSF GSK GST GTC GTCO GTE GTLY GUN GVCT GVMH GWI GWMO GYM
HALO HAMA HAN HAS HAYD HBR HDD HE1 HEAD HEMO HERC HEX HFD HFEL HFG HGT HHV HICL HIK HILS HKLD HLCL HLMA HLN HMI HOC HOME HPOW HREE HRI HSBA HSD HSL HSM HSP HSV HSW HSX HTG HTWS HUD HUI HUW HVO HVPD HVT HWDN HWG HYG
IAG IBAI IBST IBT ICFG ICG ICGC ICGT ICON IDHC IEM IES IFRX IGC IGE IGG IGP IGR IHC IHG IHP IIG III IKA IMB IMC IMI IMM INAC INCH INF ING INPP INSG INT INV IOF IOM IPC IPF IPO IPX IQE IRON ITH ITIM ITM ITRK ITV ITX IWG IXI
JAGI JAN JAR JD JDG JDW JEL JET2 JHD JIM JMAT JNEO JOG JPEL JSE JSG JTC JUP JZCP
KAKU KAV KCR KDNC KDR KEFI KEN KETL KEYS KGF KGH KIE KIST KLR KLSO KMK KMR KNM KNOS KOD KOO KOS KR1 KRM KRPZ KYGA KZG
LAND LBG LDG LEND LEX LGEN LIKE LINV LIO LIT LIV LIVE LLOY LMP LMS LND LORD LPA LRE LSAA LSC LSE LSL LST LTHM LTI LUCE LWDB
MAB MAB1 MAC MACF MAFL MAI MAJE MANO MARS MATD MAV4 MAY MBH MBO MCB MCG MCON MCTP MDH MDZ MEGP MER MERC MET MET1 MEX MFAI MFX MGAM MGCI MGNS MHA MICC MIDW MIGO MII MILA MIND MKA MKS MLHL MLVN MNG MNL MNO MNTL MODE MONY MOON MOTR MPAC MPAL MPE MPL MPO MRC MRK MRO MRV MSI MSLH MTC MTE MTEC MTL MTLN MTO MTRO MTVW MUL MUT MVI MWE MWY MYI MYX
NAH NANO NAR NARF NAS NAVF NBB NBPE NBS NCC NCYT NEO NESF NET NEWS NEXS NFG NFM NFX NG NICL NIOX NOG NRR NTBR NTEA NTN NTVO NWBD NWF NWG NWT NXQ NXR NXT
OAP3 OBD OBI OCDO OCI OGN OHGR OIG OIT OMG OMI OMIP ONDO ONT ONWD OPT OPTI ORCA ORCH ORCP ORIT ORNT ORR OSB OT1 OTB OVCT OXB OXIG
PAC PACS PAG PAGE PAIM PALM PAM PANR PAT PAY PBEE PCA PCFT PCH PCIP PCT PCTN PDL PEB PEEL PEG PEMB PEN PET PETS PFD PGH PGOO PHAR PHE PHNX PHSC PIN PINE PINT PIP PLAZ PLSR PLUS PMG PMP PNL PNN PNS POLB POLN POS POW PPH PPHC PR1 PRD PRE PREM PRIM PRIS PRM PRN PRO PROC PRTC PRU PRV PSDL PSH PSN PSON PTAL PTEC PTSB PULS PWR PXC PXEN PXS PYC PZC
QBT QDE QED QQ QTX QUBE
RAT RBN RBW RCFX RCGH RCH RCN RCOI RCP RDT RE. REAT REC RECI RENX RESI REVB RFG RFX RGG RGL RHAI RHIM RHR RICA RICO RIFT RIII RKH RKT RKW RLE RM. RMII RMMC RMR RMV RNEP RNK RNWH ROAD ROCK ROR ROSE RPI RR RRR RS1 RSE RSG RST RSW RTC RTO RTW RUA RVRB RWA RWS
SAA SAAS SAFE SAG SAGA SAL SALT SAR SAV SBAR SBRE SBRY SBTX SCGL SCLP SCT SDG SDI SDLF SDR SDRC SDV SDY SEA SEE SEED SEEN SEI SEIT SELK SEPL SEQI SFOR SFR SFT SGE SGRO SHAW SHEL SHI SHIP SHOE SHR SIGC SIHL SKL SLP SMIF SMIN SMJ SML SMT SMWH SN SNDA SNR SNT SNWS SNX SOLI SOM SOS SOU SOUC SPDI SPEC SPI SPR SPSY SPX SQZ SRAD SRB SRC SRES SRP SRT SRVL SSE SSIC SSPG SST SSTY STAF STAN STB STCM STEM STG STJ STVG STX SUH SUN SUNB SUP SURE SUS SVML SVS SVT SWC SWG SWT SXS SYM SYN SYNC SYNT SYS SYS1
TAM TAN TAND TAP TAPH TAR TATE TAVI TBCG TBLD TBTG TCAP TCF TEAM TEK TEM TENG TEP TERA TERN TFG TFW TGE TGP TGR THAL THAT THG THR THRL THRU THX TIA TIDE TIG TIME TIN TLM TLW TMG TMO TMPL TMT TND TNE TOM TON TOO TORG TOWN TPFG TPK TPT TPV TPX TRAC TRB TRCS TRD TRI TRIG TRN TRP TRST TRT TRU TRUE TRY TSCO TST TSTL TTG TUI TUN TUNE TW TXP TYM
UAV UEM UFO UJO UKOG UKR UKW ULTP UMR UOG UPL UPR URU USF UTG UTL UU
VAL VANQ VAST VCP VCT VEID VEL VIC VID VINO VIP VLE VLG VLX VNET VNH VOF VOX VP. VRCI VSL VSVS VTA VTU VTY VUL VZLA
W7L WATR WCAT WEIR WFR WIL WINE WINK WISE WIX WIZ WIZZ WJG WKP WKS WNX WOSG WPHO WPM WPP WRKS WSBN WSL WSP WTB WTE WVIA WYN
XAR XPF XPP XPS XSG XTR
YCA YNGA YOU YU.
ZAM ZEG ZEN ZIG ZIN ZIOC ZOO ZOYO ZPHR ZTF
PAR: ADP AI AL2SI ALHG ALO ALPG ALSEM AMUN ANTIN AREIT ARTO ATE ATO AYV
BB BEN BIM BN BNP BVI
CA CAP CARM CLARI CM5E CS
DBG DG DSY DXEU
EDEN EL ELIOR ELIS EMEIS EN ENGI ERA ERF EXENS EXPL
FII FNAC FR FREY
GET GFC GLE
HO
ICAD IPN IPS ITP
JCQ
KER KOF
LR LSS
MALT MC MERY MF ML MLHK MLMTP MMB MMT MRN MTU
NK
OFIEU OPM OR ORA ORIA
PEUG PLNW PLX PUB
QDT
RCO RF RI RMS
SAF SBT SELER SESG SGO SMCP STLAP STM SU
TEP TFI THEP TRI
URW
VCT VIE VIRI VIRP VIV VRLA
US: A AAA AAAA AAAD AACI AACO AADR AADX AAEQ AAL AAMI AAON AAOX AAPD AAPG AAPL AAPR AAPX AAT AAUC AB ABBRF ABBV ABCB ABCL ABEQ ABEV ABFL ABG ABI ABIG ABM ABNB ABND ABR ABSI ABT ABTC ABUF ABUS ACAA ACAD ACCO ACCV ACCYY ACDC ACEL ACEP ACGL ACGO ACHC ACHR ACI ACIC ACIW ACKY ACLLF ACLLY ACLO ACLS ACM ACMR ACN ACNB ACP ACRE ACSAY ACT ACTG ACTS ACVF ACVT ACWI AD ADAM ADBE ADC ADEA ADI ADIV ADM ADMA ADNT ADPT ADPV ADRX ADSE ADSK ADT ADTN ADTTF ADUS ADX AEAQ AEBI AEG AEHL AEHR AEIS AEM AEO AER AERO AESI AESR AEVA AEXA AFG AFIX AFLR AFLYY AFOS AFRM AFYA AG AGBK AGCC AGCO AGESY AGGA AGGH AGGS AGI AGL AGLT AGM AGNC AGNT AGO AGOX AGYS AHCO AHG AHKSY AHLT AHR AHRT AI AIAGY AIFU AIG AII AIIR AIMS AIN AIO AIP AIPI AIPO AIR AIRC AIS AIT AIXI AJG AJNMY AKAM AKAN AKO-A AKR AKRE AKTS ALAB ALAI ALB ALC ALE ALEC ALFVY ALG ALGM ALGN ALGT ALH ALHC ALIT ALKEF ALKS ALKT ALL ALLE ALLO ALLZ ALM ALMR ALMS ALNT ALNY ALOV ALOY ALPMY ALRS ALSN ALT ALUB ALVO ALX AM AMADF AMAL AMAT AMBA AMBP AMBQ AMC AMCR AMCX AMD AME AMED AMGN AMH AMKBY AMKR AMLX AMN AMOD AMP AMPH AMPL AMPX AMR AMRX AMRZ AMSC AMSF AMT AMTB AMTD AMTM AMVIF AMWL AMX AMZA AMZN AN ANCTF ANDE ANDG ANET ANF ANGL ANGO ANGU ANGX ANIP ANL ANNX ANRO ANT ANVS ANYYY AOHY AON AONNY AORT AOSL AOTG APA APAM APC APCB APEI APG APH API APLD APLE APO APOG APP APPF APPN APRZ APTV APUS APXT AQEC AQLG AQN AQST AR ARB ARCB ARCC ARCI ARCO ARDT ARDX ARES ARGX ARHS ARIS ARKAY ARKB ARKO ARL ARLO ARLP ARM ARMK AROC AROW ARP ARQQ ARQT ARRY ARTC ARTNA ARTV ARVN ARX ARXS ARZGF AS ASA ASAN ASAZF ASB ASC ASCCF ASG ASH ASIA ASIC ASIX ASMB ASML ASND ASO ASPN ASR ASST ASTE ASTH ASTL ASTS ASUR ASX ATAT ATEC ATEN ATER ATEX ATGFF ATHM ATI ATLC ATLCY ATMU ATNI ATO ATR ATRC ATRO ATS ATTR ATZAF AU AUB AUGO AUID AUPH AUR AURA AUXX AVA AVAH AVAT AVAV AVB AVBC AVBH AVBP AVDE AVEX AVGO AVIR AVLN AVNT AVO AVOS AVPT AVR AVRX AVRY AVT AVTR AVTX AVY AVZO AWI AWK AWR AX AXIAY AXON AXP AXS AXTI AYA AYX AZEK AZN AZO AZTD AZUL AZZ
B BA BABA BAC BACC BACHY BAGX BAH BAK BAL BALL BALY BAM BAMA BANC BAND BANF BANR BAR BATRA BAWAY BAX BBAI BBBI BBCP BBD BBDC BBDO BBHL BBIO BBNX BBSEY BBSI BBT BBUC BBVA BBW BBY BC BCAL BCAX BCC BCE BCEM BCFN BCGS BCH BCO BCPC BCPL BCRX BCS BCSF BCSS BD BDBT BDC BDCI BDGS BDN BDNNY BDOUY BDRAF BDRX BE BEAM BEEX BEKE BELFA BENF BENJ BERZ BESF BETA BETR BF-B BFAM BFC BFLB BFLY BFS BFST BG BGC BGDV BGIN BGLC BGS BGSI BH BHB BHC BHE BHP BHRB BHVN BIBL BIDU BIG BIL BILL BINV BIO BIOA BIP BIRDF BIRK BITF BITI BITQ BITX BIV BIXI BJ BJRI BK BKD BKH BKHYY BKLN BKNG BKNIY BKR BKRIY BKRKY BKSY BKU BKV BL BLBD BLCO BLD BLDG BLDP BLDR BLK BLKB BLLN BLMN BLOK BLOX BLSH BLTE BLUX BLX BLZE BLZR BMA BMBL BMI BMNR BMO BMPSY BMRC BMRN BMY BN BNAI BNDI BNDSY BNED BNL BNO BNS BNTX BOAT BOBS BOC BOH BOIVF BOKF BOLSY BOOT BORR BOT BOTT BP BPOP BPRE BR BRBI BRBR BRBS BRC BRCB BRCE BRDCY BREE BRES BRK-A BRK-B BRKR BRO BROS BRRLY BRRR BRSL BRSP BRUN BRVE BRW BRX BRZE BSAC BSBR BSJO BSM BSP BSR BSRR BSRT BSVN BSX BSY BTAL BTBT BTC BTDR BTE BTG BTGO BTI BTO BTQ BTSG BTU BUD BUG BULL BURL BUSE BUUU BUYW BV BVN BVS BW BWAY BWB BWFG BWIN BWLB BWLP BWMX BWXT BX BXC BXP BY BYD BYND BZ BZAI BZZUF
C CAAP CABO CAC CACC CACI CADL CAE CAFX CAG CAGE CAH CAI CAIXY CAJPY CAKE CAL CALM CALX CALY CAMT CAMX CANC CANE CAPE CAPL CAPR CAQ CARE CARG CARK CARL CARR CART CASH CASK CASS CASY CAT CATY CAVA CB CBAN CBC CBIL CBIO CBK CBLL CBNA CBNK CBOE CBRE CBRL CBRS CBSE CBSH CBT CBU CC CCAP CCB CCBG CCC CCCC CCDBF CCEC CCFE CCI CCII CCJ CCK CCL CCLO CCNE CCOI CCOR CCS CCSI CCTG CCU CD CDIG CDNA CDNAF CDNL CDP CDPYF CDRE CDRO CDUAF CDW CE CECO CEFZ CEG CELC CELH CENT CENX CEPF CEPU CERS CERT CET CEVA CEVMF CF CFFI CFFN CFG CFLT CFR CG CGBCF CGBD CGBI CGEM CGJTF CGNT CGON CGV CHA CHCO CHCT CHD CHDN CHE CHEF CHGCF CHGX CHH CHK CHKP CHMG CHPT CHRD CHRW CHT CHTR CHWY CHYM CI CIAFF CIB CIBR CICHF CIEN CIFR CIG CIGI CIHKY CINT CIRC CIVB CIVI CIX CKHUF CL CLB CLBK CLBR CLBT CLCG CLDT CLDX CLFD CLH CLLNY CLM CLMB CLMT CLOC CLOO CLOV CLOX CLOZ CLPBF CLPHY CLRO CLS CLSE CLSK CLSM CLVT CLX CLYM CM CMBT CMC CMCO CMCSA CMDB CMI CMP CMPR CMPS CMRE CMTDF CMTV CNA CNAV CNEY CNH CNI CNK CNL CNM CNMD CNNE CNO CNOB CNQ CNQQ CNR CNS CNSWF CNX CNXC CNXN COAG COAL COCO CODI COF COFS COGT COHR COHU COIN COKE COLB COLD COLL COLM CON COP COR CORZ COST COTY COUR COWZ CP CPA CPAC CPAG CPAI CPAY CPB CPF CPK CPLB CPNG CPRI CPRT CPS CPT CPXWF CR CRAI CRAN CRAQ CRBG CRC CRCL CRCT CRD-A CRDO CRESY CRF CRGY CRH CRI CRK CRL CRLFF CRM CRMD CRML CRNC CRON CROX CRS CRSP CRUS CRVL CRVS CRWD CRWV CSAI CSBR CSCCF CSCO CSGP CSIO CSIQ CSL CSQR CSR CSTL CSTM CSV CSW CSWC CSWI CSX CTATF CTBI CTEV CTGO CTKB CTMX CTNM CTO CTOS CTRA CTRE CTRI CTRN CTS CTSH CTVA CTXAY CUBE CUE CURB CURI CURLF CUZ CV CVAR CVBF CVCO CVE CVEO CVGD CVIE CVLG CVLT CVNA CVRD CVS CVX CW CWBC CWCO CWEN CWK CWSRF CWST CWT CWYUF CX CXM CXW CYBR CYD CYPH CYRX CYTK CZFS CZNC
D DAC DAIUF DAK DAKT DAL DAN DANA DAO DAR DASH DAVE DB DBCA DBD DBL DBMF DBSDF DBVT DC DCBO DCI DCO DCOM DCTH DD DDI DDL DDOG DDS DDX DE DEA DECK DEFI DEI DELHY DELL DFAE DFH DFIN DFNL DFP DFTT DFTX DFYFF DG DGICA DGII DGLEF DGXX DH DHC DHI DHLGY DHLX DHR DHSB DHT DIDIY DIN DINO DIOD DIS DISPF DIVD DIVP DIVS DIVY DJCO DJT DKILF DKL DKNG DKS DLAKY DLB DLICY DLMAF DLO DLR DLX DMAA DMAC DMC DMLP DMRA DNA DNBBF DNKEY DNLI DNN DNNGY DNP DNTH DNUT DNZOY DOC DOCN DOCS DOCU DOGZ DOLE DOO DORM DOW DOX DPMLF DPZ DQJCY DRD DRDB DRES DREUF DRH DRS DRTS DRUG DRVN DSAC DSDVF DSFIY DSGN DSGX DSMC DSNKY DSP DSX DT DTIL DTM DTREF DUK DUKZ DUOL DVA DVAX DVCMY DVND DWAHY DX DXCM DXPE DXYZ DY DYFI DYLD DYN DYTA
E EA EAGL EARN EASY EAT EBAY EBC EBCOY EBF EBI EBKDY EC ECC ECF-PA ECG ECHO ECL ECML ECO ECPG ECVT ED EDGF EDHL EDN EDPFY EE EEFT EFC EFGSY EFOR EFR EFSC EFX EFXT EG EGBN EGG EGGQ EGO EGP EHC EHLS EIC EIG EJPRY EL ELAN ELCV ELE ELEEF ELEZY ELF ELM ELMT ELOG ELPC ELS ELV ELVN ELVR EMA EMAT EMBC EMBJ EMD EME EMLAF EMN EMO EMPB ENB ENLT ENPH ENR ENRG ENS ENSG ENTG ENTX ENVA ENVX EOG EOLS EOSE EPAC EPAM EPC EPD EPR EPRT EPRX EQBBF EQBK EQGPF EQH EQNR EQPT EQR EQT EQTY EQX ERAS ERIC ERIE ERII ERO EROK ESAB ESE ESEA ESI ESLG ESLT ESN ESQ ESRT ESS ESTA ESTC ET ETD ETN ETON ETOR ETR ETSY EUAD EVAC EVC EVCM EVER EVEX EVGO EVH EVKIY EVLV EVMN EVO EVOX EVR EVRG EVTC EVVTY EW EWBC EWTX EXAS EXC EXE EXLS EXP EXPE EXPO EYE EZGO EZPW
F FA FAC FAF FAMI FANG FAST FBIN FBIZ FBK FBNC FBP FBRT FBYD FCBBF FCBC FCEL FCF FCFS FCN FCNCA FCPT FCRS FCSH FCTE FCUS FCUV FCX FDAT FDBC FDIV FDS FDUS FDX FEGE FEIM FELE FELTY FENC FER FERA FERG FET FFBC FFC FFIN FFIU FFLS FFOX FFTY FG FGII FGL FHB FHN FI FIBK FICO FIG FIGR FIGS FINS FINV FIS FISI FITB FITZ FIVE FIX FJIKY FJTSY FLEX FLGT FLIN FLNC FLNG FLO FLOC FLS FLUT FLY FLYW FMAO FMBH FMC FMCE FMNB FMS FMX FN FNB FND FNF FNKO FNLC FNV FOJCY FOR FORM FORTY FOSL FOTO FOUR FOXF FPAA FPH FPI FPLSF FPS FR FRBA FRCOY FRD FRDM FRFHF FRGN FRHC FRME FRNM FRO FROG FRPH FRPT FRSH FRST FRVO FSBC FSCO FSK FSLR FSS FSSL FSTR FSUN FSV FTAI FTDR FTI FTK FTNT FTRE FTS FTV FTW FUBO FUJHY FUJIY FUL FULT FUN FUPBY FUTU FUWAF FVAV FVR FVRR FWDI FWONA FWRD FWRG
G GABC GALDY GAM GARY GASNY GATO GATX GBAB GBCI GBERY GBNXF GBOOF GBX GCBC GCMG GCO GCT GD GDDY GDMA GDRX GDS GDYN GE GEF GEL GELHY GEME GENB GENC GEND GENI GENT GEO GEV GFF GFI GFL GFR GFS GFUZ GGAL GGB GGG GH GHC GHM GHRS GHTA GHY GIBO GIC GIII GIL GILD GILT GIS GIW GIX GKAT GKOS GL GLBE GLOB GLP GLPEY GLPI GLRE GLUE GLW GLXY GM GMAB GME GMED GMINF GMM GMRS GNK GNLN GNRC GNTX GNW GO GOFPY GOLD GOLF GOLY GOOG GOOGL GOP GORO GP GPC GPCR GPI GPK GPOR GPS GQGU GQI GRAB GRAL GRBK GRC GRDN GRFS GRMN GRND GRNI GRNT GROY GRRR GRVY GS GSAT GSBC GSHD GSIB GSL GSM GSPY GSRF GT GTBIF GTEN GTES GTLB GTLS GTM GTN GTND GTX GTY GVA GVDBF GWRE GWW GXO GXYYY GYLD GYRE GZPZY
H HACQ HAE HAFC HAFN HAL HALO HAPN HASI HAYW HBAN HBB HBCP HBDC HBNB HBNC HBR HBT HCC HCIC HCKT HCMLF HCSG HD HDB HDL HE HECA HEDG HEFT HEGD HEI HELE HELP HEPS HES HESM HFA HFGM HFRO HFWA HG HGRAF HGTY HGV HHH HIFS HIG HII HIMS HIO HIPO HIS HIVE HIW HKXCF HLAL HLF HLI HLIO HLMN HLN HLNE HLT HLTOY HMC HMH HMN HNGE HNI HNNMY HNRG HNST HOCPF HOG HOLX HOMB HOMZ HON HOOD HOPE HOS HOV HP HPE HPK HPP HPQ HQ HQY HR HRL HRMY HRNNF HROW HRSK HRTG HSAI HSBC HSHCY HSHP HSLV HST HSTM HSY HTB HTEC HTFL HTH HTHIF HTHT HTLD HTO HTUS HTZ HUBB HUBG HUBS HUM HUN HURN HUT HVMC HVT HWC HWKN HWM HXL HY HYLB HYLN HYMC HYP HZN
IA IACO IAFNF IAG IAM IART IBCP IBDR IBDRY IBEX IBIDY IBKR IBM IBN IBOC IBP IBRX IBTA ICE ICFI ICL ICLR ICPY ICUI IDA IDCBY IDCC IDEXF IDT IDXX IDYA IE IEAG IEP IESC IEX IFCZF IFF IFS IGD IGIC IGIFF IHG IHICY IHS III IIIN IIIV IITSF ILLU ILMN ILPT ILS IMAX IMCR IMKTA IMMR IMMX IMNM IMO IMOS IMSR IMTX IMVT IMXI INBX INCY INDI INDP INFA INFQ INFU INFY INGM INGR INIO INMD INN INNV INOD INQQ INR INSP INSW INTA INTC INTR INTU INVA INVH INVVQ INVX IOND IONQ IOT IPAR IPG IPI IPO IPSC IPX IPXHY IQ IQMX IQV IR IRD IREN IRLA IRM IRMD IRON IRS IRT IRWD ISLMF ISMAY ISOU ISRG ISTR ISUZY IT ITAN ITG ITHA ITIC ITOCF ITRG ITRI ITRN ITT ITUB ITW IVES IVOL IVPAF IVSS IVT IX
J JACK JAGX JAKK JAN JANX JAPAY JAZZ JBARF JBGS JBI JBIO JBL JBS JBSS JBTM JCAP JCDXY JCI JD JEF JENA JFR JGRW JHX JJSF JKHY JKS JLHL JLL JMKE JNJ JNPKF JOBY JOE JPM JPPTY JPXGY JSTC JTTT JUNS JWN JXG
K KAI KALU KAMO KB KBCSY KBDC KBGGY KBH KBON KC KCOP KD KDDIY KDEF KDK KDP KE KEAT KEEL KEI KELTF KELYA KEN KEP KEX KEY KEYS KEYUF KFRC KFY KGC KGS KGSPY KHC KHNGY KHPI KIDS KIGRY KIO KKR KLAC KLAR KLIC KLPPY KLRA KMB KMDA KMPR KMT KMTS KMTUF KNF KNO KNOP KNSA KNSL KNTK KNTNF KNX KNYJF KO KOD KOP KOPN KPLT KQQQ KR KRC KRG KRKNF KRMN KRNT KRNY KRO KRP KRSP KRT KRUS KRYS KSPI KSS KT KTB KTOS KUBTF KURA KVUE KVYO KWEB KWHIY KWR KXHCF KXSCF KYCCF KYIV KYMR KYOAY KYTX
L LAC LAD LAES LAMR LANC LASR LAUR LAW LB LBLCF LBRT LBRX LBTYA LCID LCII LCLG LCLN LCO LCR LDDR LDOS LECO LEGH LEGN LEGO LENS LEU LEVI LEXI LFST LFTO LFUS LGDX LGN LGND LH LI LICN LIDR LIF LIFE LII LIMAF LIME LIN LINC LIND LINE LION LIVN LKFN LKNCY LKQ LLY LMAT LMB LMND LMRI LMT LNG LNN LNT LNTH LNVGF LNWO LOAR LOB LOCO LOGC LOGI LOGO LOMA LOPE LOTMY LOW LPLA LPRE LPX LQDA LQDT LRCX LRN LRND LSCC LSI LSPD LSRCF LSTR LTH LTM LU LUCK LULU LUNMF LUNR LUV LUXE LVS LW LWAC LWLG LWSCF LXEO LXRX LXU LYB LYCA LYEL LYFT LYG LYR LYTS LYV LZ LZB LZM
M MAA MAAS MAGN MAGS MAIR MAKO MAMA MAMB MAN MANE MANH MAR MARA MARUF MASS MAT MATE MATV MATX MAVF MAX MAZE MBC MBGL MBIN MBLY MBSF MBUU MBVI MBWM MBX MC MCB MCBS MCD MCFT MCHB MCHP MCK MCO MCRI MCS MCVT MCY MD MDA MDAA MDB MDBKY MDCKF MDLN MDLV MDLZ MDST MDT MDU MDXG MEC MEDP MEGI MEI MELI MEOBF MEOH MESH MET METC MEVO MFA MFC MFG MFI MFIC MG MGA MGEE MGM MGMT MGRC MGRT MGTX MGY MH MIAX MIGO MINN MINT MIR MIRM MITSF MKC MKL MKTW MKTX MLAB MLCO MLI MLKN MLM MLR MLTX MLYS MMC MMD MMED MMI MMKT MMM MMS MMSI MMYT MNDY MNKD MNPR MNR MNRO MNSO MNST MNTN MNVT MNZL MO MOBI MOBX MOD MODG MOG-A MOG-B MOH MONRY MOOD MORN MOV MP MPB MPC MPFRY MPLT MPLX MPNGY MPW MQ MRAAF MRCY MRK MRNA MRO MRP MRSH MRTN MRUWY MRVI MRVL MRX MS MSA MSADF MSAI MSBI MSDL MSEX MSFT MSGE MSGS MSI MSIF MSM MSMR MSTB MSTR MT MTA MTAL MTCH MTDR MTG MTH MTHRY MTLS MTRAF MTRI MTRN MTSFY MTSI MTUS MTW MTX MTZ MU MUSA MUX MVPA MWA MWH MXL MYE MYND MYRG MZTI MZYX
NABL NACP NAMS NARI NATL NATO NAUT NAVN NB NBBK NBCM NBGRY NBHC NBIS NBIX NBN NBNKF NBR NBTB NCBDY NCDL NCLH NCNO NCT NDAA NDAQ NDEKY NDOW NDSN NE NECB NECPY NEE NELS NEM NEMKY NEO NEOG NESR NET NETL NEU NEWP NEXA NEXN NEXT NFG NFGC NFLX NFRX NG NGL NGNE NGS NGVC NGVT NHC NHI NHP NHPEF NHYDY NIC NICE NINE NIO NIQ NITE NJR NKE NL NLY NMAX NMFC NMIH NMM NMR NMRK NN NNBR NNDM NNE NNI NNN NNNN NNOX NNWWF NOAH NOC NOG NOMD NOPMF NOV NP NPAC NPB NPCE NPFE NPIFF NPK NPKI NPO NPPXF NRC NRDS NREF NRG NRGV NRILY NRIM NRIX NRP NSA NSANF NSC NSI NSIG NSIT NSP NSRGF NSSC NTAP NTAQ NTB NTCT NTES NTGR NTIOF NTLA NTOIY NTR NTRA NTSK NTST NU NUAI NUE NUS NUTX NUVB NVAX NVCR NVCT NVDA NVEC NVGS NVMI NVO NVR NVRI NVS NVST NVT NVTS NVZMF NWAX NWBI NWBO NWCL NWE NWFL NWN NWPX NWS NWSA NX NXDR NXE NXG NXPI NXST NXT NXXT NYAX NYT
O OABI OACP OAKG OBA OBDC OBE OBICY OBIO OBK OBT OBTC OC OCC OCFC OCGN OCIO OCS OCSL OCTV OCUL ODC ODD ODFL ODTX OFG OFRM OGC OGE OGG OGS OHI OI OII OIM OIS OKE OKLO OKTA OLLI OLMA OLN OLP OLPX OMAB OMC OMCL OMDA OMF OMVKY ON ONB ONC ONDS ONEXF ONON ONTO OOMA OPCH OPEN OPFI OPI OPLN OPRA OPRT OPTZ OPY OR ORA ORC ORI ORIC ORKA ORR ORRF ORZCF OSBC OSCR OSCV OSIS OSPN OSS OSW OTEX OTGA OTGL OTIS OTLY OTSKY OTTR OUKPY OUST OUT OVB OVCHY OVID OVV OWL OWNS OXLC OXM OXY OYSE OZK
PAA PAAS PAC PACB PACH PACS PAG PAGP PAGS PAHC PALAF PAM PANL PANW PAR PARR PARXF PATH PATK PAX PAY PAYC PAYO PAYP PAYS PAYX PB PBA PBAM PBCRY PBCS PBDC PBFS PBH PBI PBLS PBR PBR-A PBYI PCAP PCAR PCB PCG PCOR PCT PCTY PCVX PD PDD PDFS PDLB PDM PDS PEAK PEB PEBO PECO PEG PEN PENG PENN PEP PEPG PERI PFBC PFDE PFE PFG PFGC PFIS PFS PFSI PG PGC PGEN PGNY PGR PGY PH PHAR PHAT PHG PHI PHIN PHM PHOE PHR PHVS PIAIF PICS PINE PINS PIPR PJT PKBK PKE PKOH PKX PL PLAB PLAY PLBC PLBL PLCEQ PLD PLGI PLMR PLOW PLPC PLSE PLTK PLTR PLUG PLUS PLX PLXS PM PMREF PMT PMTR PMTS PNC PNDRY PNFP PNR PNRG PNTG POAS PODD POET POLA POMG PONY POOL POR POWI POWL PPBCF PPC PPCB PPERY PPRQF PPTY PQUS PR PRAA PRAE PRAX PRBKY PRBZF PRCH PRCS PRCT PRDO PRG PRGS PRI PRIM PRK PRKS PRLD PRM PRMB PRME PRMR PRMRF PROK PRSU PRTH PRVA PRXG PRYMF PSIX PSMT PSN PSNY PSQA PSQL PSTG PSTL PSX PSZKY PTC PTCT PTEN PTGX PTLO PTON PTOR PTRN PUBM PUMP PURR PUSA PVH PWCDF PWP PWR PWRL PXED PYPL PZIV PZZA
Q QBCRF QBTS QCOM QCRH QDEL QFIN QGEN QIDX QLYS QNBC QNC QNST QNT QRVO QS QSI QSR QTAC QTWO QUAD QUBT QUIT QXO
R RAAA RACE RAIFF RAL RANG RAPP RARE RAUS RAYA RBA RBB RBC RBCAA RBLX RBRK RCAT RCBC RCEL RCGE RCI RCKY RCL RCRRF RCUS RDAG RDDT RDEIY RDN RDNT RDVT RDW RDWR RDY REAL REAX REGN RELX RELY REMG REPL REPX REPYY RERE RES REX REXR REYN REZI RF RGA RGC RGEF RGEN RGLD RGNX RGR RGTI RHLD RHP RIGL RIO RIOCF RIOT RISR RIV RIVN RJET RKLB RKT RKUNY RLAY RLGT RLI RLJ RLMD RLX RMBS RMD RMIX RMNI RMR RMT RNECF RNG RNIN RNLSY RNMBF RNR RNST RNW ROAD ROCK ROG ROIV ROK ROKU ROL ROOT ROP ROST RPAR RPAY RPC RPGSF RPM RPRX RRBI RRC RREV RRR RRX RS RSBA RSG RSHGY RSI RSKD RSVR RTAC RTX RUM RUNN RUSHA RUSMF RVER RVLV RVMD RVTY RWEM RWT RXEEY RXO RXRX RXST RXT RY RYAAY RYAM RYAN RYN RYTM RYZ RZLT RZLV
S SA SAABF SAAQ SABR SAC SAFE SAFT SAFX SAGP SAH SAIA SAIC SAIL SAM SAN SANA SAND SANM SAPIF SARO SASS SATL SAUHF SAXPY SB SBAC SBC SBCF SBET SBGI SBH SBLK SBR SBRA SBS SBSI SBSW SBUX SBXE SCCO SCCTY SCEC SCHL SCHO SCHW SCHYY SCI SCL SCMWY SCSC SD SDGR SDHC SDHI SDRL SDVKF SDXAY SE SEAT SEB SECZ SEI SEIC SEMG SENEA SENS SEPI SEPN SEPQ SEQ SERV SES SEZL SF SFBS SFD SFGV SFGYY SFIX SFL SFM SFNC SFST SG SGAPY SGHC SGHT SGI SGML SGMT SGP SGRT SGRY SGSOF SGU SGYEF SHAK SHAZ SHBI SHC SHDG SHECF SHEL SHEN SHFS SHG SHIP SHLS SHMXY SHO SHOE SHOO SHOP SHTDY SHW SI SIBN SID SIDU SIEVF SIFY SIG SIGI SILC SILXY SIM SIMO SIND SINGF SIRI SITC SITE SITM SIVEF SIXA SJM SKE SKHSY SKHY SKIL SKRE SKWD SKX SKY SKYD SKYH SKYW SLAB SLB SLDB SLDE SLDP SLF SLGL SLGN SLM SLN SLOIF SLS SLSR SLVM SLWS SM SMA SMBC SMBK SMC SMCAY SMCI SMCO SMFG SMMT SMMYY SMNNY SMOM SMP SMPL SMPNY SMR SMRT SMTC SMTI SMTOF SMWB SMX SN SNA SNAP SNCAF SNDA SNDK SNDL SNDR SNDX SNEX SNMRY SNN SNOW SNPS SNTH SNWGF SNX SNY SO SOBO SOC SOFI SOHU SOLS SOLV SOMLY SON SONVY SOPH SORN SOUN SPB SPCE SPDF SPFI SPG SPGI SPH SPIIY SPIT SPKKY SPNT SPOT SPR SPRE SPRX SPRY SPSC SPT SPTX SPWH SPXC SPXCF SPYA SPYU SQM SQS SR SRAD SRCE SRE SREMF SRHQ SRPT SRRK SRTA SRV SRZN SSB SSD SSDOY SSMR SSNC SSP SSPY SSREY SSRM SSUMF SSYS ST STAA STAG STBA STBF STC STDN STE STEP STEW STGW STHRF STIM STLA STLD STLJF STLN STM STN STNC STNG STOK STRA STRL STRN STRW STRZ STTK STUB STVN STWD STX STZ SU SUHJY SUI SUJA SUMO SUN SUNC SUPN SUZ SVC SVNDY SVRA SVRE SVV SW SWBI SWDBY SWIM SWK SWP SWX SXC SXGCF SXI SXT SXYAY SYBT SYF SYM SYNA SYRE SYY SZKMY SZLMY
T TABD TAC TACH TACO TAK TALO TAP TARS TASK TATT TBBB TBBK TBFC TBG TBI TBIT TBLA TBLD TBN TCBK TCBX TCEHY TCI TCMD TCPB TCV TD TDAQ TDAX TDS TDW TDY TE TEAM TECH TECK TECX TEL TELNY TELWY TEM TEN TENB TEO TER TEVA TEX TEZNY TFC TFFI TFII TFIN TFPM TFSL TFX TGB TGLS TGS TGT TGTX TH THC THFF THG THIR THNBY THRM THS TIC TIGO TIIAY TILE TIMB TIPT TITN TJX TKAMY TKC TKNO TKO TKOMF TKR TLK TLN TLNC TLRY TLS TLTZY TLX TMC TMCI TMDX TME TMFC TMO TMP TMTNF TMTS TMUS TMXXF TNC TNDM TNET TNEYF TNGX TNL TOAK TOGA TOITF TOL TOP TOST TOV TOWN TPB TPC TPFC TPG TPL TPLWF TPR TPZEF TR TRAX TRC TREE TREX TRGP TRI TRIN TRIO TRLN TRLV TRMB TRMD TRMK TRMLF TRN TRNO TRNS TROW TROX TRP TRS TRST TRU TRUMY TRV TRVG TRVI TRXB TS TSAT TSBK TSCM TSCO TSEM TSHA TSLA TSLX TSM TSN TT TTAM TTAN TTC TTD TTDKF TTEC TTEK TTI TTMI TTNDY TTWO TU TUYA TV TVTX TW TWFG TWG TWIN TWLO TWN TWST TX TXN TXO TXRH TY TYHOY TYL TYOYF TYRA
U UA UAL UAMY UAN UBER UBS UBSFY UBSI UCB UCBJY UE UEC UFCS UFO UFPI UFPT UGI UGP UHAL UHT UI ULCC ULH ULS ULTA UMAC UMBF UMC UMH UMICY UNCFF UNF UNFI UNICY UNM UNP UNTY UOVEY UPAR UPBD UPMMY UPS UPST UPWK URBN URG URI UROY USAC USAR USAS USB USCB USFD USLM USLRF USNA USPH UTG UTHR UTI UTL UTZ UUUU UVE UVSP UVV UWMC
V VAC VACNY VAIE VALE VALU VBIO VC VCEL VCTR VCX VCYT VECO VEEV VEGN VEL VEON VERA VET VETZ VFC VFS VG VGNT VGSR VHCP VHI VIA VIAV VICI VICR VIK VINP VIR VIRT VISN VIST VITL VIV VLGEA VLO VLOWY VLTO VLVLY VLY VMD VMET VMI VNET VNOM VNT VOR VOYA VOYG VPG VPX VREX VRRM VRSA VRSK VRSN VRT VRTX VSCO VSH VSNT VST VSTS VSXY VTEX VTMX VTOL VTR VTRS VTS VUZI VVPL VVV VVX VWDRY VYLR VZ VZLA
W WAB WABC WAFD WAGN WAL WASH WAY WBA WBD WBI WBIG WBS WBTN WCAP WCC WCCB WCN WCPB WCPRF WD WDAY WDC WDFC WDH WDS WEC WEEI WEEL WEGZY WELL WEN WENN WERN WES WEST WETO WEX WEYS WF WFC WFG WFRD WGO WGS WGXRF WHD WHGLY WHK WIMI WINA WING WIT WIX WK WKC WLDN WLFC WLKP WLMIY WLTG WLTH WLY WM WMB WMG WMK WMS WMT WNGRF WOLF WOOF WOR WPM WRBY WRD WRLD WRTBY WRTH WS WSBC WSC WSFS WSGE WSM WSO WSPOF WST WTBA WTFC WTI WTM WTRG WTS WTTR WTW WULF WVE WWD WWW WXXWY WY WYFI WYNN
X XE XEL XENE XFLT XHR XIFR XMAX XMTR XNCR XNDU XOM XOVR XP XPEL XPEV XPO XPRO XRPC XRPFF XTND XYL XYZ XZO
YAAS YALA YALL YARIY YASKY YB YDES YELP YETI YMM YOKE YORW YOU YPF YSS YSWY YUM YUMC
Z ZBH ZBIO ZBRA ZD ZETA ZFSVF ZGN ZHDG ZIG ZIJMY ZIM ZIP ZJYL ZKBGF ZKH ZKP ZLAB ZM ZOAR ZS ZTS ZVRA ZWS ZYME`,
  shared: {
    "AMS-AALB.png": "FRA: AACA",
    "AMS-ABN.png": "FRA: AB2 US: AAVMY",
    "AMS-AD.png": "FRA: AHOG US: ADRNY",
    "AMS-ADYEN.png": "FRA: 1N8 US: ADYEY ADYYF",
    "AMS-AKZA.png": "FRA: AKU1 US: AKZOF AKZOY",
    "AMS-ALLFG.png": "FRA: UQB1 UQB2 UQE1 UQE2 UQM1",
    "AMS-AMG.png": "FRA: ADG",
    "AMS-APAM.png": "FRA: 7AA",
    "AMS-ARCAD.png": "FRA: HIJ2",
    "AMS-ASM.png": "FRA: AVS US: ASMIY ASMXF",
    "AMS-ASML.png": "FRA: ASME LSE: 0M42 US: ASMLF",
    "AMS-ASRNL.png": "FRA: A16 US: ARNNY",
    "AMS-BESI.png": "FRA: BSI US: BESIY",
    "AMS-CRBN.png": "FRA: CSUA",
    "AMS-CSG.png": "FRA: NW0",
    "AMS-CTPNV.png": "FRA: 3YZ",
    "AMS-DXDC.png": "PAR: DXDC DXDCH",
    "AMS-EXO.png": "FRA: EYX US: EXXRF",
    "AMS-FAST.png": "FRA: FSF",
    "AMS-GLPG.png": "AMS: LKFT FRA: GXE US: LKFT",
    "AMS-HEIA.png": "AMS: HEIO FRA: HNK1 US: HEINY HINKF HKHHF HKHHY",
    "AMS-IMCD.png": "FRA: INX US: IMCDY",
    "AMS-INGA.png": "FRA: INN1 LSE: 0A2K 0MNY US: ING INGVF",
    "AMS-KPN.png": "FRA: KPN US: KKPNF KKPNY",
    "AMS-LIGHT.png": "FRA: G14",
    "AMS-MT.png": "FRA: ARRD JSE: ACL US: AMSYF",
    "AMS-NN.png": "FRA: 2NN US: NNGRY",
    "AMS-PHIA.png": "FRA: PHI1 LSE: 0A2M US: RYLPF",
    "AMS-PNL.png": "FRA: TNTC",
    "AMS-PRX.png": "FRA: 1TY JSE: PRX US: PROSF PROSY",
    "AMS-RAND.png": "FRA: RSH US: RANJY",
    "AMS-REN.png": "FRA: RDEB LSE: REL US: RLXXF",
    "AMS-SBMO.png": "FRA: IHCB",
    "AMS-UMG.png": "FRA: 0VD LSE: 0UMG US: UMGNF UNVGY",
    "AMS-UNA.png": "FRA: UNV0 LSE: ULVR US: UL UNLYF",
    "AMS-WKL.png": "FRA: WOSB US: WTKWY",
    "ASX-A200.png": `ASX: AAA AEBD AECV AGVT AQLT ARMR ASIA ATEC AUST
BBOZ BBUS BEAR BEMG BGBL BHYB BNDS BNKS BSUB
CFLO CLDD CRED CRYP
DBBF DGGF DHHF DRUG DZZF
ECRD ERTH ETHI EX20 EXUS
F100 FAIR FOOD FUEL
G200 GAME GBND GEAR GECV GGBL GGOV GGUS GHHF GNDQ GTUM
H100 HACK HBRD HCRD HETH HEUR HGBL HJPN HNDQ HQLT HQUS HVST HYLD
IIND INCM
MMKT MNRS MTUM
NDQ
OOO OZBD
QAU QBTC QETH QFN QLTY QMAX QOZ QPON QRE QUS
RBTZ RCKT ROYL
SMLL
TIR2 TOLL
UMAX URNM US10 USD UTIP
WBND WRLD
XMET
YMAX`,
    "ASX-ALL.png": "US: ARLUF",
    "ASX-AMC.png": "US: AMCCF",
    "ASX-ANZ.png": "US: ANZGY",
    "ASX-ASX.png": "US: ASXFY",
    "ASX-BHP.png": "JSE: BHG LSE: 0HN3 BHP US: BHPLF",
    "ASX-BXB.png": "US: BXBLY",
    "ASX-CBA.png": "US: CMWAY",
    "ASX-CHC.png": "ASX: CLW",
    "ASX-CIP.png": "ASX: CNI",
    "ASX-COH.png": "US: CHEOY",
    "ASX-CPU.png": "US: CMSQY",
    "ASX-CQE.png": "ASX: CQR",
    "ASX-CSL.png": "US: CSLLY",
    "ASX-DXC.png": "ASX: DXI",
    "ASX-EVN.png": "US: EVMNY",
    "ASX-FMG.png": "US: FSUGY FSUMF",
    "ASX-GLOB.png": "ASX: PPT",
    "ASX-GLS.png": "ASX: LSF",
    "ASX-GMG.png": "US: GMGSF",
    "ASX-HUGE.png": "ASX: WWWW",
    "ASX-IIGF.png": "ASX: INES INIF",
    "ASX-JHX.png": "FRA: JHA1 US: JHIUF",
    "ASX-LYC.png": "LSE: 0A2N US: LYSCF LYSDY",
    "ASX-MFG.png": "ASX: MICH",
    "ASX-MIN.png": "US: MALRY",
    "ASX-MQG.png": "ASX: MQAE MQEG MQSD US: MQBKY",
    "ASX-NAB.png": "US: NABZY NAUBF",
    "ASX-NEM.png": "FRA: NMM US: NEMCL",
    "ASX-NST.png": "US: NESRF",
    "ASX-ORG.png": "US: OGFGY",
    "ASX-QAN.png": "US: QABSY QUBSF",
    "ASX-QBE.png": "US: QBIEY",
    "ASX-REA.png": "US: RPGRY",
    "ASX-RIO.png": "FRA: RIO1 LSE: 0KWZ RIO",
    "ASX-RMD.png": "FRA: RME LSE: 0KW4",
    "ASX-S32.png": "JSE: S32 LSE: S32 US: SHTLF SOUHY",
    "ASX-SHL.png": "US: SKHHY",
    "ASX-STO.png": "US: SSLZY",
    "ASX-SUN.png": "US: SNMCY",
    "ASX-TLS.png": "US: TLGPY",
    "ASX-VUL.png": "FRA: VUL",
    "ASX-WAM.png": "ASX: WLE",
    "ASX-WBC.png": "US: WBKCY WEBNF",
    "ASX-WES.png": "US: WFAFF WFAFY",
    "ASX-WTC.png": "US: WIGBY WTCHF",
    "ASX-XRO.png": "US: XROLF",
    "CRYPTO-AERO.png": "CRYPTO: AERO29270",
    "CRYPTO-APT.png": "CRYPTO: APT21794",
    "CRYPTO-ARB.png": "CRYPTO: ARB11841",
    "CRYPTO-COMP.png": "CRYPTO: COMP5692",
    "CRYPTO-GRT.png": "CRYPTO: GRT6719",
    "CRYPTO-IMX.png": "CRYPTO: IMX10603",
    "CRYPTO-JUP.png": "CRYPTO: JUP29210",
    "CRYPTO-MATIC.png": "CRYPTO: POL POL28321",
    "CRYPTO-MOVE.png": "CRYPTO: MOVE32452",
    "CRYPTO-PEPE.png": "CRYPTO: PEPE24478",
    "CRYPTO-RNDR.png": "CRYPTO: RENDER",
    "CRYPTO-STRK.png": "CRYPTO: STRK22691",
    "CRYPTO-STX.png": "CRYPTO: STX4847",
    "CRYPTO-SUI.png": "CRYPTO: SUI20947",
    "CRYPTO-TAO.png": "CRYPTO: TAO22974",
    "CRYPTO-TON.png": "CRYPTO: TON11419",
    "CRYPTO-UNI.png": "CRYPTO: UNI7083",
    "FRA-1COV.png": "FRA: COV",
    "FRA-1WE.png": "PAR: FDJU",
    "FRA-65C.png": "PAR: COFA",
    "FRA-7U7.png": "PAR: OVH",
    "FRA-ADS.png": "US: ADDYY",
    "FRA-AIR.png": "PAR: AIR US: EADSF EADSY",
    "FRA-ALV.png": `FRA: AZBQ AZBW AZC0 AZCQ AZFQ AZIB AZIV
LSE: ATT AZEQ AZGQ AZGS AZUQ AZUS
PAR: AZCO AZEQ AZGQ AZGV AZUQ
US: AIOO ALIZF ALIZY APRT APRW ARLU AUGT AUGU AUGW
DECT DECU DECW
FEBT FEBU FEBW FLAO
JANT JANU JANW JNEU JULT JULU JULW JUNT JUNW
MART MARU MARW MAYT MAYU MAYW
NVBT NVBU NVBW
OCTT OCTU OCTW
QBQV QBSF QBSV
SEPT SEPU SEPW SIXD SIXF SIXJ SIXO SIXP SIXZ SPBU SPBW SPBX`,
    "FRA-BAS.png": "US: BASFY",
    "FRA-BAYN.png": "US: BAYRY BAYZF",
    "FRA-BEI.png": "US: BDRFY",
    "FRA-BMW.png": "US: BAMXF BMWKY",
    "FRA-BNR.png": "US: BNTGY",
    "FRA-BYNN.png": "PAR: RUI",
    "FRA-C9DF.png": "FRA: FJ7E FJ7I",
    "FRA-CBK.png": "US: CRZBY",
    "FRA-CCNA.png": "FRA: CCNB CCNC CCNE CCNG CCNH CCNI PAR: CCNA CCNB CCNC CCNE CCNG CCNH CCNI",
    "FRA-CN2A.png": "FRA: T7HD T7HE T7HF T7HH PAR: YIEG YIEG3 YIEG5 YII5P YIIG3 YIIG5 YINAS YIUGH",
    "FRA-CN2B.png": "FRA: T7H3 T7HB T7HG PAR: YARA2 YEICB YICAU YIEUS YIEUU YIJU YINA2 YIUGU YIUS2 YIUU2 YIWSU YIWUU",
    "FRA-CON.png": "US: CTTAF CTTAY",
    "FRA-CSYZ.png": "FRA: FCSYZ PAR: GREIT",
    "FRA-DAU0.png": "PAR: AM",
    "FRA-DB1.png": "FRA: 4GLD US: DBOEF DBOEY",
    "FRA-DBK.png": "US: DGP",
    "FRA-DIO.png": "PAR: CDI",
    "FRA-DTE.png": "LSE: 0NUG US: DTEGF DTEGY",
    "FRA-E3B.png": "PAR: ETL",
    "FRA-ENR.png": "LSE: 0SEA US: SMEGF SMERY",
    "FRA-ENXB.png": "PAR: ENX",
    "FRA-EOAN.png": "US: EONGY",
    "FRA-F703.png": "FRA: FF703 PAR: HYBB PAEJ PINR PMEH",
    "FRA-FRE.png": "FRA: FME US: FSNUF FSNUY",
    "FRA-HEI.png": "US: HDLMY HLBZF",
    "FRA-HEN3.png": "FRA: HEN US: HENKY HENOY",
    "FRA-HNR1.png": "US: HVRRY",
    "FRA-HOT.png": "US: HOCFF",
    "FRA-IFX.png": "US: IFNNF IFNNY",
    "FRA-LEG.png": "LSE: 0QC9",
    "FRA-LIN.png": "LSE: 0M2B",
    "FRA-LNXB.png": "FRA: LNXC PAR: LINXB LINXC WITA",
    "FRA-MBG.png": "US: MBGAF MBGYY",
    "FRA-MRK.png": "US: MKKGY",
    "FRA-MTX.png": "US: MTUAF MTUAY",
    "FRA-MUV2.png": "US: MURGF MURGY",
    "FRA-NXS.png": "PAR: NEX",
    "FRA-OR8.png": "PAR: SOP",
    "FRA-P911.png": "FRA: PORS",
    "FRA-PAH3.png": "US: DRPRY POAHY",
    "FRA-PUM.png": "US: PUMSY",
    "FRA-RWE.png": "US: RWEOY RWNFF",
    "FRA-SAP.png": "US: SAP SAPGF",
    "FRA-SDRC.png": "PAR: SCR",
    "FRA-SHL.png": "LSE: 0PMJ US: SEMHF SMMNY",
    "FRA-SIE.png": "US: SIEGY SMAWF",
    "FRA-SIX2.png": "FRA: SIX3",
    "FRA-SKWA.png": "FRA: SKWC",
    "FRA-SY1.png": "US: SYIEF SYIEY",
    "FRA-TABC.png": "PAR: COOL",
    "FRA-VNA.png": "US: VONOY",
    "FRA-VOW3.png": "FRA: VOW US: VWAGY VWAPY",
    "FRA-VRTB.png": "FRA: VRTC VRTX",
    "FRA-WO61.png": "PAR: WLN",
    "FRA-XUP.png": "PAR: GNFT",
    "FRA-ZAL.png": "US: ZLNDY",
    "JSE-27FGMF.png": "JSE: 27FSMF TFSA: 27FGMF 27FSMF",
    "JSE-27FGSE.png": "TFSA: 27FGSE",
    "JSE-27FLCE.png": "TFSA: 27FLCE",
    "JSE-91DINC.png": "JSE: 91GEQ 91GINC 91SAEQ N91 NIN NY1 LSE: N91 TFSA: 91DINC 91GEQ 91GINC 91SAEQ",
    "JSE-AAGEET.png": "JSE: AASAET BEST BGFMAI CARTBL EASY3 EASY5 EASY7 EASYAI EASYBF EASYGE MITONC SQRL TFSA: AAGEET AASAET BEST BGFMAI CARTBL EASY3 EASY5 EASY7 EASYAI EASYBF EASYGE MITONC SQRL",
    "JSE-ABG.png": "JSE: ABSP BGA NEWEUR NEWGBP NEWPLT NEWSLV NEWUSD NFEDEF NFEMOM NFGOVI NFILBI NFSWIX NFTRCI TFSA: NEWEUR NEWGBP NEWPLT NEWSLV NEWUSD NFEDEF NFEMOM NFGOVI NFILBI NFSWIX NFTRCI US: AGRPY",
    "JSE-ADETNC.png": `JSE: ADETNQ ALETNC ALETNQ AMETNC AMETNQ APETNC APETNQ ASETNC ASETNQ AVETNC AVETNQ
BBETNC BBETNQ BCETNC BCETNQ BHETNC BHETNQ BKETNC BRETNC BRETNQ
COETNC COETNQ
EGETNC EGETNQ EXETNC
FAETNC FAETNQ FDETNC FDETNQ FSR
GSETNC GSETNQ
JAETNC JPETNC JPETNQ
LLETNC LLETNQ LVETNC LVETNQ
MCETNC MCETNQ MMETNC MSETNC MSETNQ MWETNC MWETNQ
NFETNC NFETNQ NNETNC NNETNQ NVETNC NVETNQ
PAETNC PAETNQ PPETNC PPETNQ PTETNC PTETNQ
SRETNC
TSETNC TSETNQ
VSETNC VSETNQ
WDETNC WDETNQ WWETNC WWETNQ
TFSA: ADETNC ADETNQ ALETNC ALETNQ AMETNC AMETNQ APETNC APETNQ ASETNC ASETNQ AVETNC AVETNQ
BBETNC BBETNQ BCETNC BCETNQ BHETNC BHETNQ BKETNC BRETNC BRETNQ
COETNC COETNQ
EGETNC EGETNQ EXETNC
FAETNC FAETNQ FDETNC FDETNQ
GSETNC GSETNQ
JAETNC JPETNC JPETNQ
LLETNC LLETNQ LVETNC LVETNQ
MCETNC MCETNQ MMETNC MSETNC MSETNQ MWETNC MWETNQ
NFETNC NFETNQ NNETNC NNETNQ NVETNC NVETNQ
PAETNC PAETNQ PPETNC PPETNQ PTETNC PTETNQ
SRETNC
TSETNC TSETNQ
VSETNC VSETNQ
WDETNC WDETNQ WWETNC WWETNQ`,
    "JSE-ADH.png": "JSE: ADV",
    "JSE-ADXWWE.png": "TFSA: ADXWWE",
    "JSE-AFH.png": "JSE: AFXBAL AFXFLX AFXGLP TFSA: AFXBAL AFXFLX AFXGLP",
    "JSE-AGL.png": "FRA: NGL0 LSE: AAL VALT US: AAUKF ANGPY NGLOY",
    "JSE-AGOGB.png": "TFSA: AGOGB",
    "JSE-AGOGE.png": "TFSA: AGOGE",
    "JSE-AMPSTI.png": "TFSA: AMPSTI",
    "JSE-AMS.png": "JSE: VAL",
    "JSE-ANG.png": "FRA: HT3",
    "JSE-ANH.png": "FRA: 1NBA LSE: 0A22 US: BUDFF",
    "JSE-APACXJ.png": "JSE: CSEW40 CSGOVI CSNDQ CSP500 CSPROP CSTOP50 CSYSB CTOP50 DIVTRX GLOBAL GLODIV GLPROP INCOME WNXT40 WTOP20 TFSA: APACXJ CSEW40 CSGOVI CSNDQ CSP500 CSPROP CSTOP50 CSYSB CTOP50 DIVTRX GLOBAL GLODIV GLPROP INCOME WNXT40 WTOP20",
    "JSE-APH.png": "US: AFMJF",
    "JSE-AQUA.png": "JSE: PIPETF RWESG TFSA: AQUA PIPETF RWESG",
    "JSE-ARI.png": "JSE: ARM",
    "JSE-ASHGEQ.png": "JSE: ASHMID ASHT40 TFSA: ASHGEQ ASHMID ASHT40",
    "JSE-ASIETF.png": "TFSA: ASIETF",
    "JSE-AWWHC.png": "TFSA: AWWHC",
    "JSE-BRN.png": "JSE: BRT",
    "JSE-BTI.png": "FRA: BMT LSE: 0A76 BATS US: BTAFF",
    "JSE-BTN.png": "JSE: INL INPR",
    "JSE-BVT.png": "US: BDVSY",
    "JSE-BYI.png": "LSE: BYIT",
    "JSE-CFR.png": "FRA: RITN US: CFRHF CFRUY",
    "JSE-CLS.png": "US: CLCGY",
    "JSE-CML.png": "JSE: COGCAP COGEM COGES COGMAN COGOE COOPTI TFSA: COGCAP COGEM COGES COGMAN COGOE COOPTI",
    "JSE-CNP.png": "LSE: CAN",
    "JSE-COGEM.png": "JSE: PANDA PBLNCD PREGIP TFSA: PANDA PBLNCD PREGIP",
    "JSE-COUSDI.png": "TFSA: COUSDI",
    "JSE-CPI.png": "JSE: CPIP US: CKHGY",
    "JSE-CSGOVI.png": "FRA: 1KJ LSE: 0A88 US: TXG",
    "JSE-DCCUS2.png": "JSE: DCCUSD TFSA: DCCUS2 DCCUSD",
    "JSE-DRD.png": "LSE: 0ICU",
    "JSE-DSY.png": "JSE: DSBP",
    "JSE-EMH.png": "JSE: EMN",
    "JSE-EOH.png": "JSE: IOC",
    "JSE-ETF500.png": "JSE: ETF5IT ETFBND ETFEMA ETFGGB ETFGLD ETFGRE ETFPLD ETFPLT ETFRHO ETFSAP ETFSRI ETFSWX ETFT40 ETFUSD ETFWLD TFSA: ETF500 ETF5IT ETFBND ETFEMA ETFGGB ETFGLD ETFGRE ETFPLD ETFPLT ETFRHO ETFSAP ETFSRI ETFSWX ETFT40 ETFUSD ETFWLD",
    "JSE-ETFSAB.png": "TFSA: ETFSAB",
    "JSE-EUZ.png": "ASX: EUZ",
    "JSE-FNBEQF.png": "JSE: FNB500 FNBEMG FNBINF FNBMID FNBT40 FNBWDM FNBWGB TFSA: FNB500 FNBEMG FNBEQF FNBINF FNBMID FNBT40 FNBWDM FNBWGB",
    "JSE-FNBGEG.png": `AMS: AWSR
CBSE
HKDE
JPSR
U1FA UBU3 UBU7 UBU9 UBUM UBUR UBUS UBUT UBUX UE24 UE25 UE27 UE28 UE31 UEF0 UEF5 UEF6 UEF7 UEF9 UEFD UEFF UIM1 UIM2 UIM4 UIM5 UIM9 UIMA UIMD UIMI UIMM UIMP UIMR UIMT UIMZ UKSR
FRA: 0UB
4UB1 4UB9 4UBB 4UBD 4UBF 4UBH 4UBI 4UBK 4UBL 4UBQ 4UBR
AW10 AW12 AW14 AW15 AW16 AW1B AW1C AW1H AW1M AW1P AW1Q AW1R AW1T AW1V
BCFD BCFE BCFH BCFI BCFJ BCFM BCFN BCFP BCFQ BCFR BCFS BCFT BCFU
CHSD CHSE CHSF CHSI CHSJ CHSK CHSN CHSP CHSR CHSU CHSV CNUA CNUB CNUC CNUD CSY1 CSY2 CSY5 CSY7 CSY8 CSY9
EMIE EMIG
F4UBB FCSY1 FCSY2 FCSY5 FCSY7 FCSY8 FCSY9 FRC3 FRCJ FRCK
MDBA MDBE
S5SD S5SG SEAA SEAB SEAC SEAD
U1FB UBF6 UBF8 UBU3 UBU5 UBU7 UBU9 UBUD UBUJ UBUM UBUR UBUS UBUT UBUX UEF0 UEF4 UEF5 UEF6 UEF7 UEF8 UEF9 UEFD UEFE UEFF UEFS UEFY UEFZ UEQ3 UEQC UEQD UEQU UEQV UET0 UET1 UET5 UETC UETE UETW UFMA UFMB UIC1 UIC2 UIM1 UIM2 UIM3 UIM4 UIM5 UIM6 UIM7 UIM9 UIMA UIMB UIMC UIMD UIME UIMF UIMI UIMM UIMP UIMR UIMS UIMT UIMZ UIQ1 UIQ4 UIQG UIQI UIQK UIQL UIW1 USUE USUP
JSE: FNBGSE
UMMIES
LSE: 0A5L 0A5N 0AOJ 0DB7 0DYW 0DZP 0DZW 0E14 0E1J 0E5Y 0E5Z 0E60 0E6X 0EMB 0GP2 0HCF 0HCJ 0HCP 0HCS 0HCU 0HD8 0HD9 0HDM 0HDS 0HE3 0HFI 0HGJ 0HOW 0MKL 0MKN 0MKV 0MKY 0MT0 0MU1 0MW8 0MWI 0VPZ 0VQ6 0VQM 0VQN 0VQR 0VQT 0VQV 0VQW 0VR0 0VR1 0VRD 0VRE 0VRF 0Y07 0Y0L 0Y10 0Y2B 0Y2C 0Y2G 0Y36 0Y37 0Y43 0Y48 0Y49 0Y4F 0Y4G 0Y4K 0Y5Z 0Y7J 0Y7Q 0Y7U 0Y7W 0Y85 0Y8H 0Y8I 0Y8J 0Y92 0Y9J
4UBB
AUAD AUST AWSG AWSR
BCCU BSUS
CANA CBSE CCUA CHSU CHTE CHTU CNSG CNUA CXAP CXAU
EGOV EII1 EMIG EMLO EMSR EURD EUSR
GBPO GENE
HKDU
INDA
JPNA JPNH JPSO JPSR JT13
MDBG MESR MJPU MSEA MSEH
QQQA QQQE
S5ED S5EE S5SD S5UA S5UH S5UU SBEG SBEM SDBG SDBH SEMC SRIA SRIU SRIW SRUG
T10A
UB00 UB01 UB02 UB03 UB06 UB0D UB0E UB0F UB12 UB17 UB20 UB23 UB30 UB32 UB39 UB45 UB69 UB74 UBIF UBTA UBTL UBTP UBTS UC03 UC04 UC07 UC13 UC14 UC15 UC44 UC46 UC48 UC55 UC63 UC64 UC65 UC67 UC68 UC76 UC79 UC81 UC84 UC86 UC87 UC90 UC94 UC95 UC96 UC97 UC98 UC99 UD03 UD04 UD06 UD07 UIMA UKSR UQLT USDO USPG
WDGA WOMC WRDA WRDB WRDD WRDG WRDK WRSD WRSG WSCR WXUD
PAR: 100EUA
5ESGE
ACPA ACWIA ACWIE AJEUAS ASREUA AUHEUA AUSAUW AWESG AWSRIA AWSRIE
CAHEUA CANA CANEUA CBEU5 CBSEU CBSUS CBSUSA CBSUSE CBUS CBUS5 CBUS5E CBUSE CCEUAS CCUSAS CHINA CINESG CIT CITE CLO CMXUS
E15S E50ESG E50EUA ECE EGE EGO EMGEAS EMIGE EMLOC EMMEUA EMMUSC EMPAB EMUAA EMUESG EMUEUA EMUSRI EMVEUA EPVLD EQLTD ESREUA EUEUA EUREUA EURSRI
GLDVD GLDVDE GOM GSM
INDIA INF1A INFL1
JPA JPE JPNA JPNE JPNEUA JPSR JPSRE JT13
MDB5 MDB5E MDBA MDBE MSRUSA MSRUSB
OVER
PACEUA PSREUA
SB10 SB5 SBEM SBEME SHEMB SHEME SHORT SP5EUY SPELE SPESG SS1EUA SVE SW2CHB
TIP10D TIP10E TIP1A TIP1D TIP1E
U15E UBEUR UBSPX UKE UKGBPB ULOVD UPVLD UQLTD UQLTE USAEUA USAEUY USAPA USAUSW USESG USEUWH USSMC USSRF USSRI USSRIE UST10F UST1F USVEUY UT1EUA
WDESG WDESGE WDMVO WRDA WRDE WRDEUA WRDSC WSC WSREUA WSRIA WSRIE WSRUS WXUPAB WXUS
TFSA: FNBGEG FNBGSE
UMMIES
US: AMUB
GLDI
MLPB
SLVO
USOI`,
    "JSE-FTA.png": "JSE: FTB",
    "JSE-GCT.png": "LSE: GRP",
    "JSE-GFI.png": "LSE: 0IYR",
    "JSE-GLD.png": "JSE: NGPLD NGPLT TFSA: GLD NGPLD NGPLT",
    "JSE-GLN.png": "ASX: GLC LSE: 0IVW GLEN US: GLCNF GLNCY",
    "JSE-GML.png": "LSE: GEM",
    "JSE-GND.png": "JSE: GNDP",
    "JSE-GPI.png": "JSE: GPL",
    "JSE-GRT.png": "ASX: GOZ",
    "JSE-HAR.png": "LSE: 0J39 US: HMY",
    "JSE-HMN.png": "LSE: HMSO",
    "JSE-IMP.png": "LSE: 0S2J US: IMPUY",
    "JSE-INP.png": "JSE: INPP INPPR LSE: INVP INVR",
    "JSE-INV.png": "JSE: IVT",
    "JSE-ISO.png": "FRA: W62 US: ASPI",
    "JSE-IVYAI.png": "TFSA: IVYAI",
    "JSE-JBL.png": "LSE: JLP",
    "JSE-KIO.png": "US: KIROY",
    "JSE-KP2.png": "ASX: KP2 LSE: KP2",
    "JSE-KRO.png": "US: KARO",
    "JSE-LHC.png": "US: LTGHY",
    "JSE-LHG.png": "JSE: LTE",
    "JSE-LSK.png": "US: LSAK",
    "JSE-MCZ.png": "ASX: MCM",
    "JSE-MKR.png": "US: MNTK",
    "JSE-MNP.png": "LSE: MNDI US: MONDY",
    "JSE-MTN.png": "US: MTNOY",
    "JSE-NED.png": "US: NDBKY",
    "JSE-NPH.png": "JSE: NHM",
    "JSE-NPN.png": "US: NPSNY",
    "JSE-NRP.png": "AMS: NRP LSE: 0RU4",
    "JSE-NTC.png": "JSE: NTCP",
    "JSE-OMU.png": "LSE: OMU",
    "JSE-ORBIGG.png": "JSE: ORBT30 TFSA: ORBIGG ORBT30",
    "JSE-OYSTER.png": "TFSA: OYSTER",
    "JSE-PAN.png": "ASX: PAF LSE: PAF",
    "JSE-PHP.png": "LSE: PHP",
    "JSE-PMXINC.png": "TFSA: PMXINC",
    "JSE-PWR.png": "US: AIOT",
    "JSE-QLT.png": "LSE: QLT",
    "JSE-RFFI.png": "TFSA: RFFI",
    "JSE-RMH.png": "JSE: RMB",
    "JSE-RNI.png": "AMS: REINA LSE: 0JR9",
    "JSE-RWAGP.png": "JSE: RWDVF RWGPR RWINC TFSA: RWAGP RWDVF RWGPR RWINC",
    "JSE-SBCOP.png": "JSE: SBK SBOIL SBPP TFSA: SBCOP SBOIL US: SBGOF SGBLY",
    "JSE-SCD.png": "LSE: SERE",
    "JSE-SDL.png": "ASX: SPD",
    "JSE-SHC.png": "LSE: SHC",
    "JSE-SHP.png": "US: SRGHY",
    "JSE-SKA.png": "LSE: SKA",
    "JSE-SLM.png": "US: SLLDY",
    "JSE-SOL.png": "JSE: SOLBE1 US: SSL",
    "JSE-SRE.png": "LSE: SRE",
    "JSE-SRI.png": "LSE: SUPR",
    "JSE-STX40.png": `JSE: STX100 STX500 STXACW STXCAP STXCHN STXDIV STXEME STXEMG STXESG STXEUR STXFIN STXGBD STXGLB STXGLP STXGOV STXGVI STXID STXIFR STXILB STXINC STXIND STXJGE STXJPN STXLIS STXLVL STXMMT STXNAM STXNDA STXNDQ STXPRO STXQUA STXRAF STXRES STXSHA STXSWX STXTRA STXVEQ STXWDM STXWIS
TFSA: STX100 STX40 STX500 STXACW STXCAP STXCHN STXDIV STXEME STXEMG STXESG STXEUR STXFIN STXGBD STXGLB STXGLP STXGOV STXGVI STXID STXIFR STXILB STXINC STXIND STXJGE STXJPN STXLIS STXLVL STXMMT STXNAM STXNDA STXNDQ STXPRO STXQUA STXRAF STXRES STXSHA STXSWX STXTRA STXVEQ STXWDM STXWIS`,
    "JSE-STXSAI.png": "TFSA: STXSAI",
    "JSE-SYFANG.png": "JSE: SYG SYG4IR SYG500 SYGCN SYGEMF SYGESG SYGEU SYGGLD SYGH SYGJP SYGP SYGSW4 SYGT40 SYGUK SYGUS SYGWD TFSA: SYFANG SYG SYG4IR SYG500 SYGCN SYGEMF SYGESG SYGEU SYGGLD SYGH SYGJP SYGP SYGSW4 SYGT40 SYGUK SYGUS SYGWD",
    "JSE-TBIGTF.png": "TFSA: TBIGTF",
    "JSE-TBIMAI.png": "TFSA: TBIMAI",
    "JSE-TGA.png": "LSE: TGA",
    "JSE-THA.png": "LSE: THS",
    "JSE-VOD.png": "US: VDMCY",
    "JSE-VUNGLE.png": "TFSA: VUNGLE",
    "LSE-0A0C.png": "FRA: 6RL",
    "LSE-0A0X.png": "FRA: FO5 FO5B LSE: 0A0Y US: FOX FOXA",
    "LSE-0A18.png": "US: GIB",
    "LSE-0A1U.png": "FRA: UT8",
    "LSE-0A1W.png": "FRA: 2X0 US: CTA-PA CTA-PB",
    "LSE-0A2B.png": "FRA: BOY LSE: BVA US: BBAR BBVXF",
    "LSE-0A2T.png": "US: HTT",
    "LSE-0A2V.png": "FRA: SNW PAR: SAN US: SNYNF",
    "LSE-0A2X.png": "US: TAL",
    "LSE-0A32.png": "US: TIGR",
    "LSE-0A33.png": "US: ZTO",
    "LSE-0A3L.png": "US: VERX",
    "LSE-0A3N.png": "FRA: 45C",
    "LSE-0A3O.png": "FRA: 3QD",
    "LSE-0A3P.png": "FRA: 2Y7 US: FSLY",
    "LSE-0A3U.png": "US: WKHS",
    "LSE-0A41.png": "US: GEVO",
    "LSE-0A43.png": "US: INO",
    "LSE-0A44.png": "US: JMIA",
    "LSE-0A4A.png": "FRA: 1WF",
    "LSE-0A4B.png": "US: UAVS",
    "LSE-0A4D.png": "US: EQ",
    "LSE-0A4H.png": "US: STNE",
    "LSE-0A4L.png": "FRA: 1ZB",
    "LSE-0A4S.png": "FRA: 3S9 US: RUN",
    "LSE-0A4Y.png": "US: AIM",
    "LSE-0A4Z.png": "US: CHGG",
    "LSE-0A50.png": "US: CODX",
    "LSE-0A52.png": "US: INSG",
    "LSE-0A54.png": "US: NIU",
    "LSE-0A5H.png": "FRA: GFG",
    "LSE-0A5S.png": "FRA: HAG US: HAGHY",
    "LSE-0A61.png": "US: DSVSF",
    "LSE-0A6A.png": "US: APPS",
    "LSE-0A6I.png": "US: SNGX",
    "LSE-0A6N.png": "US: AMXEF",
    "LSE-0A6Q.png": "US: AAGIY AAIGF",
    "LSE-0A6W.png": "FRA: ABJ US: ABBNY ABLZF",
    "LSE-0A6Y.png": "US: XRX",
    "LSE-0A70.png": "US: AMRC",
    "LSE-0A71.png": "FRA: 7A6",
    "LSE-0A75.png": "FRA: 0M5",
    "LSE-0A77.png": "FRA: CGN",
    "LSE-0A78.png": "US: CZR",
    "LSE-0A79.png": "FRA: CV0",
    "LSE-0A7B.png": "US: CIM CIM-PA CIM-PB CIM-PC CIM-PD CIMN",
    "LSE-0A7D.png": "FRA: 12DA",
    "LSE-0A7F.png": "US: STOHF",
    "LSE-0A7G.png": "US: GOTU",
    "LSE-0A7K.png": "US: AGIG",
    "LSE-0A7L.png": "US: IRTC",
    "LSE-0A7N.png": "FRA: 1KT",
    "LSE-0A7O.png": "FRA: MIGA US: STRC STRD STRF STRK",
    "LSE-0A7R.png": "FRA: PTX",
    "LSE-0A7S.png": "US: QMCO",
    "LSE-0A7Y.png": "FRA: WB2",
    "LSE-0A8A.png": "FRA: 68F PAR: TE US: THNPY",
    "LSE-0A8C.png": "FRA: 6Z1",
    "LSE-0A8D.png": "US: QCLS",
    "LSE-0A8E.png": "US: XERS",
    "LSE-0A8F.png": "US: SSTK",
    "LSE-0A8H.png": "US: FTFT",
    "LSE-0A8I.png": "US: GNPX",
    "LSE-0A8O.png": "FRA: 0V6",
    "LSE-0A8Q.png": "US: CNET",
    "LSE-0A8S.png": "US: SINT",
    "LSE-0A8W.png": "US: LPG",
    "LSE-0A8X.png": "US: MHO",
    "LSE-0A8Y.png": "FRA: 3HM US: MSCI",
    "LSE-0A8Z.png": "FRA: 1MA",
    "LSE-0A91.png": "FRA: LE0",
    "LSE-0A95.png": "US: CRSR",
    "LSE-0A99.png": "US: MGNI",
    "LSE-0A9G.png": "US: MREO",
    "LSE-0A9L.png": "FRA: AG1",
    "LSE-0A9N.png": "PAR: NACON",
    "LSE-0A9V.png": "FRA: MRX",
    "LSE-0AA3.png": "FRA: NA9",
    "LSE-0AAA.png": "PAR: ARAMI",
    "LSE-0AAU.png": "FRA: 4P41",
    "LSE-0AAW.png": "FRA: BKHT",
    "LSE-0AB0.png": "PAR: ALPJT",
    "LSE-0AB9.png": "FRA: DTG US: DTRUY",
    "LSE-0ABR.png": "FRA: LDBB",
    "LSE-0ABT.png": "PAR: ALKAL",
    "LSE-0AC3.png": "FRA: VIH1",
    "LSE-0ACA.png": "FRA: MS1",
    "LSE-0ACE.png": "FRA: PMTA",
    "LSE-0ACH.png": "PAR: MEDCL",
    "LSE-0ACI.png": "FRA: CO6",
    "LSE-0ACJ.png": "FRA: 9MW",
    "LSE-0ACT.png": "FRA: ACT0",
    "LSE-0ACY.png": "FRA: TUI1",
    "LSE-0AD3.png": "FRA: 847",
    "LSE-0AD5.png": "FRA: SYM US: GEN",
    "LSE-0ADC.png": "FRA: NQG US: MPWR",
    "LSE-0ADE.png": "FRA: 6RV",
    "LSE-0ADJ.png": "FRA: Q23",
    "LSE-0ADL.png": "FRA: L0T US: GEHC",
    "LSE-0ADT.png": "FRA: BTW",
    "LSE-0ADV.png": "FRA: 4PG",
    "LSE-0AH3.png": "US: GWLIF",
    "LSE-0AH7.png": "FRA: BYW BYW6 LSE: 0AH6",
    "LSE-0AHI.png": "PAR: CNDF",
    "LSE-0AHJ.png": "US: HBM",
    "LSE-0AI3.png": "FRA: CBGB US: CABGY",
    "LSE-0AMJ.png": "US: TRRSF",
    "LSE-0APM.png": "LSE: 0N4I",
    "LSE-0BNS.png": "US: KKOYY",
    "LSE-0BOE.png": "FRA: BCO US: BA-PA",
    "LSE-0BQD.png": "FRA: KSB KSB3 LSE: 0BQE",
    "LSE-0CDX.png": "FRA: SB1",
    "LSE-0CHZ.png": "FRA: QBY0",
    "LSE-0CIH.png": "LSE: 0CIJ",
    "LSE-0CX9.png": "FRA: ENUR US: SEOAY",
    "LSE-0D00.png": "PAR: ALMDG",
    "LSE-0D1W.png": "PAR: ALBPS",
    "LSE-0D1X.png": "PAR: ALGIL",
    "LSE-0D25.png": "PAR: ALDRV",
    "LSE-0DI7.png": "AMS: AJAX",
    "LSE-0DLI.png": "AMS: ACOMO FRA: 8AC",
    "LSE-0DM3.png": "PAR: PRC",
    "LSE-0DO7.png": "PAR: AVT",
    "LSE-0DOL.png": "FRA: B8FK US: BFRI",
    "LSE-0DQP.png": "PAR: MBWS",
    "LSE-0DTF.png": "PAR: BOI",
    "LSE-0DTK.png": "PAR: SAVE",
    "LSE-0DUI.png": "FRA: BSL",
    "LSE-0DWL.png": "US: AGRO",
    "LSE-0DWV.png": "FRA: C6F",
    "LSE-0DYL.png": "PAR: ACAN",
    "LSE-0DYQ.png": "PAR: ALCGM",
    "LSE-0DZJ.png": "PAR: CEN",
    "LSE-0E2F.png": "AMS: CTAC",
    "LSE-0E3F.png": "FRA: DAM",
    "LSE-0E63.png": "AMS: EAS2P",
    "LSE-0E9V.png": "FRA: EKT",
    "LSE-0EAQ.png": "US: SEAL-PA SEAL-PB TK TNK",
    "LSE-0EDD.png": "FRA: DLY",
    "LSE-0EDE.png": "FRA: VNX",
    "LSE-0EE0.png": "FRA: UQ1 US: QURE",
    "LSE-0EEA.png": "FRA: EWGC",
    "LSE-0EL9.png": "FRA: GME",
    "LSE-0ELV.png": "PAR: GBT",
    "LSE-0ENJ.png": "FRA: HAW",
    "LSE-0ENN.png": "FRA: HBH",
    "LSE-0EOI.png": "PAR: ALHF",
    "LSE-0EPM.png": "AMS: HOLCO",
    "LSE-0EWJ.png": "FRA: IUR",
    "LSE-0EWR.png": "FRA: IXX",
    "LSE-0F1U.png": "PAR: LACR",
    "LSE-0F2N.png": "PAR: ALLDL",
    "LSE-0F2Z.png": "FRA: LEI",
    "LSE-0F4O.png": "FRA: 7LB",
    "LSE-0F6L.png": "PAR: MAU",
    "LSE-0F8T.png": "PAR: ALHEX",
    "LSE-0F8V.png": "PAR: AKW",
    "LSE-0FCK.png": "FRA: MVV1",
    "LSE-0FCT.png": "FRA: MZX",
    "LSE-0FH7.png": "FRA: OHB",
    "LSE-0FOS.png": "PAR: ALPM",
    "LSE-0FPJ.png": "PAR: ALPRG",
    "LSE-0FRI.png": "PAR: LBIRD",
    "LSE-0FT3.png": "PAR: ALRIB",
    "LSE-0G1T.png": "PAR: WAVE",
    "LSE-0G2C.png": "PAR: ALTPC",
    "LSE-0G5B.png": "FRA: STO3",
    "LSE-0G68.png": "AMS: KENDR",
    "LSE-0G6J.png": "FRA: SWA",
    "LSE-0GED.png": "FRA: V6C",
    "LSE-0GFE.png": "FRA: TH92",
    "LSE-0GJS.png": "PAR: ALXIL",
    "LSE-0GLY.png": "PAR: SAMS",
    "LSE-0GN6.png": "FRA: 1AW LSE: 0HHO PAR: ARG US: AGX",
    "LSE-0GRX.png": "FRA: HXG US: HXGBY",
    "LSE-0GTI.png": "FRA: XCA LSE: 0AHX 0IJ7 0IQP 0ITP 0MK6 0O2R 0O3Q 0O3R 0OQK PAR: ACA CAF CAT31 CMO CRAP CRAV CRBP2 CRLA CRLO CRSU CRTO US: CRARY",
    "LSE-0GWI.png": "US: HSQVY",
    "LSE-0GX2.png": "PAR: NRO",
    "LSE-0H68.png": "FRA: AFL US: AFL",
    "LSE-0H6E.png": "US: AGNCL AGNCM AGNCN AGNCO AGNCP AGNCZ",
    "LSE-0H6G.png": "US: AES",
    "LSE-0H7R.png": "US: ABEO",
    "LSE-0H8T.png": "US: ACRS",
    "LSE-0H90.png": "FRA: AQ8 US: AYI",
    "LSE-0H9G.png": "FRA: AWN US: AAP",
    "LSE-0H9N.png": "FRA: E6Z",
    "LSE-0HAL.png": "FRA: JPX",
    "LSE-0HAQ.png": "FRA: AFS US: AMG COPY",
    "LSE-0HAV.png": "FRA: AG8",
    "LSE-0HB0.png": "US: AGIO",
    "LSE-0HBH.png": "FRA: AP3 US: APD",
    "LSE-0HBQ.png": "FRA: AK3",
    "LSE-0HC2.png": "US: ALRM",
    "LSE-0HC3.png": "US: ALK",
    "LSE-0HC7.png": "FRA: AMC US: ALB-PA",
    "LSE-0HCB.png": "ASX: AAI US: AA",
    "LSE-0HCC.png": "FRA: UUU",
    "LSE-0HCH.png": "US: ARE",
    "LSE-0HCI.png": "FRA: AHLA US: BABAF",
    "LSE-0HCK.png": "FRA: AFW",
    "LSE-0HCR.png": "US: BFH BFH-PA BFH-PB BFH-PC",
    "LSE-0HCZ.png": "FRA: ALS US: ALL-PB ALL-PH ALL-PI ALL-PJ",
    "LSE-0HD0.png": "US: ALLY",
    "LSE-0HD2.png": "FRA: DUL",
    "LSE-0HD6.png": "FRA: ABEA ABEC LSE: 0RIH US: GOOGM GOOGN",
    "LSE-0HDQ.png": "PAR: SDG",
    "LSE-0HDY.png": "US: GLNG",
    "LSE-0HE2.png": "US: AEE",
    "LSE-0HEC.png": "FRA: AEP US: AEP",
    "LSE-0HEJ.png": "US: AMH-PG AMH-PH",
    "LSE-0HEW.png": "FRA: AWC",
    "LSE-0HF6.png": "FRA: A4S QRED QREM QREU QREX QRGE QRGU QRUS QRUU LSE: QRDE QRED QREG QREM QREU QRGE QRME QRSU QRUE QRUS PAR: QRUS",
    "LSE-0HF7.png": "FRA: AK1",
    "LSE-0HFB.png": "FRA: XPH",
    "LSE-0HFH.png": "FRA: 0EMU 0G71 0USE EUP0 EUPC EUPE MEUR OG35 OP2E OP4E OP5E OP5H OP6E OP7E OSX6 SNTE USCP LSE: CAPE CAPU L6EW LCPE S6EW UCAP PAR: 0CAC 0EMU 0UCA 0USE CAPE CAPH CAPU MEUR OG35 OP2E OP4E OP5E OP5H OP6E OP7E OP9E S6EW SNTE",
    "LSE-0HFQ.png": "US: ANAB",
    "LSE-0HFR.png": "US: AVXL",
    "LSE-0HG8.png": "FRA: A58",
    "LSE-0HGC.png": "FRA: 2S3",
    "LSE-0HGR.png": "FRA: AT4",
    "LSE-0HGV.png": "FRA: A59 US: AAOI",
    "LSE-0HH6.png": "US: AQMS",
    "LSE-0HHB.png": "FRA: 0AK",
    "LSE-0HHR.png": "FRA: 1170",
    "LSE-0HHU.png": "US: ARR ARR-PC",
    "LSE-0HI1.png": "US: ARW",
    "LSE-0HI3.png": "FRA: HDP1 US: ARWR",
    "LSE-0HIN.png": "FRA: ZAS US: AIZ",
    "LSE-0HIY.png": "US: ATRA",
    "LSE-0HJF.png": "FRA: AUD",
    "LSE-0HJH.png": "FRA: LIV US: ALV",
    "LSE-0HJI.png": "FRA: ADP US: ADP",
    "LSE-0HJL.png": "FRA: AZ5",
    "LSE-0HJR.png": "FRA: AV3",
    "LSE-0HK4.png": "FRA: CUCA US: CAR",
    "LSE-0HKD.png": "US: AXGN",
    "LSE-0HKE.png": "FRA: TCS",
    "LSE-0HKF.png": "FRA: 19X US: AXSM",
    "LSE-0HKP.png": "FRA: BPE5 LSE: BP BP-A BP-B US: BPAQF",
    "LSE-0HKY.png": "US: BYDDF BYDDY",
    "LSE-0HLE.png": "FRA: BSD2 LSE: BNC SAN SANB US: BCDRF",
    "LSE-0HLQ.png": "FRA: BN9 US: BNY BNY-PK",
    "LSE-0HLU.png": "US: BZUN",
    "LSE-0HMZ.png": "US: WRB WRB-PH",
    "LSE-0HO8.png": "FRA: BBN1 US: BGB BXDC BXMT BXSL",
    "LSE-0HOB.png": "FRA: HRB US: HRB",
    "LSE-0HOT.png": "FRA: BZ9",
    "LSE-0HOU.png": "US: BWA",
    "LSE-0HOY.png": "FRA: BSX",
    "LSE-0HP1.png": "US: BOX",
    "LSE-0HPH.png": "US: BHF BHFAM BHFAN BHFAO BHFAP",
    "LSE-0HPW.png": "FRA: 5B9",
    "LSE-0HQ1.png": "US: AZTA",
    "LSE-0HQ3.png": "FRA: BF5B US: BF-A",
    "LSE-0HQ7.png": "US: BKE",
    "LSE-0HQK.png": "US: CBL",
    "LSE-0HQN.png": "FRA: C67",
    "LSE-0HQP.png": "FRA: RF6 US: IGR",
    "LSE-0HQQ.png": "FRA: FEV",
    "LSE-0HQU.png": "FRA: C4F",
    "LSE-0HQW.png": "FRA: CH1A",
    "LSE-0HR2.png": "FRA: MX4A US: CME",
    "LSE-0HR4.png": "FRA: CSG US: CMS CMS-PC CMSA CMSD",
    "LSE-0HRB.png": "PAR: ALCAF",
    "LSE-0HRJ.png": "FRA: CXR",
    "LSE-0HRR.png": "US: CVI",
    "LSE-0HRS.png": "FRA: CVS",
    "LSE-0HS2.png": "FRA: CDS US: CDNS",
    "LSE-0HS4.png": "US: CDZI CDZIP",
    "LSE-0HS8.png": "US: LSTA",
    "LSE-0HST.png": "FRA: CSC",
    "LSE-0HSU.png": "US: CWH",
    "LSE-0HT4.png": "FRA: CFX US: COF-PI COF-PJ COF-PK COF-PL COF-PN",
    "LSE-0HTG.png": "FRA: CLH",
    "LSE-0HTQ.png": "US: KMX",
    "LSE-0HTZ.png": "US: CARS",
    "LSE-0HUR.png": "FRA: DG3",
    "LSE-0HVB.png": "FRA: QEN US: CNC",
    "LSE-0HVD.png": "FRA: YZ8",
    "LSE-0HVF.png": "FRA: HOU US: CNP",
    "LSE-0HVP.png": "US: LUMN",
    "LSE-0HW4.png": "FRA: CQD",
    "LSE-0HWH.png": "FRA: CHQ1 US: CQP",
    "LSE-0HX1.png": "PAR: OLG",
    "LSE-0HX7.png": "US: ACET",
    "LSE-0HXW.png": "FRA: C9F US: CMG",
    "LSE-0HYA.png": "FRA: CIE1",
    "LSE-0HYE.png": "FRA: CCJ US: CINF",
    "LSE-0HYI.png": "FRA: CRU",
    "LSE-0HYJ.png": "FRA: CIT US: CTAS",
    "LSE-0HYP.png": "FRA: 1C5 US: CFG-PE CFG-PH CFG-PI",
    "LSE-0HZW.png": "PAR: VIL",
    "LSE-0I04.png": "US: CLNE",
    "LSE-0I0B.png": "US: CLIR",
    "LSE-0I0H.png": "FRA: CVA US: CLF",
    "LSE-0I0J.png": "FRA: CXX",
    "LSE-0I0P.png": "PAR: IDIP",
    "LSE-0I0T.png": "AMS: CCEP FRA: CCC3 JSE: CHB LSE: 0QZK CCEP CCH US: CCEP CCHGY KOF",
    "LSE-0I0X.png": "US: CDXS",
    "LSE-0I14.png": "US: CGNX",
    "LSE-0I1B.png": "US: ENOV",
    "LSE-0I2P.png": "FRA: CAO",
    "LSE-0I35.png": "FRA: EDC",
    "LSE-0I3G.png": "US: VLRS",
    "LSE-0I3I.png": "FRA: CP60 US: COO",
    "LSE-0I3Q.png": "US: CORT",
    "LSE-0I47.png": "FRA: CTO",
    "LSE-0I4A.png": "PAR: COTY",
    "LSE-0I4T.png": "US: CRTO",
    "LSE-0I50.png": "US: TCOM",
    "LSE-0I58.png": "FRA: CUM",
    "LSE-0I5Z.png": "US: CUBI",
    "LSE-0I6K.png": "FRA: HO2",
    "LSE-0I6Q.png": "FRA: DGY US: DTE DTK",
    "LSE-0I6U.png": "US: DXC",
    "LSE-0I74.png": "US: DQ",
    "LSE-0I76.png": "PAR: CBDG",
    "LSE-0I77.png": "FRA: DDN US: DRI",
    "LSE-0I7E.png": "FRA: TRL",
    "LSE-0I8F.png": "US: XRAY",
    "LSE-0I8W.png": "US: DVN",
    "LSE-0I9F.png": "US: DLR-PJ DLR-PK DLR-PL",
    "LSE-0IB7.png": "PAR: ALECP",
    "LSE-0IC7.png": "FRA: 7DG",
    "LSE-0IC8.png": "FRA: DT3 US: DLTR",
    "LSE-0IC9.png": "FRA: DOD",
    "LSE-0ICP.png": "FRA: DOV US: DOV",
    "LSE-0ID1.png": "FRA: D2MN US: DUK-PA",
    "LSE-0IDG.png": "PAR: INEA",
    "LSE-0IDR.png": "FRA: EO5",
    "LSE-0IDU.png": "FRA: EQ6",
    "LSE-0IF3.png": "FRA: EAC",
    "LSE-0IF4.png": "US: KODK",
    "LSE-0IFA.png": "FRA: ECJ",
    "LSE-0IFJ.png": "FRA: EIX US: EIX",
    "LSE-0IFK.png": "US: EDIT",
    "LSE-0IFM.png": "US: EGAN",
    "LSE-0IFS.png": "US: EGHT",
    "LSE-0IGA.png": "US: EBS",
    "LSE-0IH3.png": "US: WATT",
    "LSE-0IH4.png": "PAR: TFF",
    "LSE-0IHP.png": "FRA: ETY",
    "LSE-0IHQ.png": "FRA: EBK",
    "LSE-0II3.png": "FRA: EFX",
    "LSE-0II4.png": "US: EQIX",
    "LSE-0IIB.png": "US: VMRK",
    "LSE-0IID.png": "FRA: ERCB ERCG LSE: 0O86 US: ERIXF",
    "LSE-0IIW.png": "FRA: 3E2",
    "LSE-0IJ2.png": "US: ES",
    "LSE-0IJ3.png": "FRA: E5N US: MRAM",
    "LSE-0IJN.png": "FRA: PEO",
    "LSE-0IJO.png": "US: EXEL",
    "LSE-0IJR.png": "US: EXPD",
    "LSE-0IJV.png": "US: EXR",
    "LSE-0IJW.png": "US: EXTR",
    "LSE-0IK3.png": "FRA: FMQ",
    "LSE-0IKW.png": "FRA: FAS",
    "LSE-0IKZ.png": "US: FMCC FMCKJ FMCKL FMCKM",
    "LSE-0IL0.png": "US: FNMA FNMAJ FNMAO FNMAP FNMAS FNMAT FNMFN FNMFO",
    "LSE-0IL1.png": "US: FRT FRT-PC",
    "LSE-0IL6.png": "FRA: FFV US: FFIV",
    "LSE-0IL8.png": "US: KYNB",
    "LSE-0ILL.png": "FRA: 41L",
    "LSE-0ILW.png": "FRA: ZGY",
    "LSE-0IM1.png": "FRA: FFH US: FITB-PA FITB-PI FITB-PK FITB-PM",
    "LSE-0IN0.png": "PAR: CIV",
    "LSE-0IP1.png": "PAR: BLC",
    "LSE-0IP9.png": "FRA: FIV",
    "LSE-0IPB.png": "FRA: FE7 US: FE",
    "LSE-0IPD.png": "FRA: 6F1",
    "LSE-0IPY.png": "PAR: AUB",
    "LSE-0IQC.png": "FRA: FLU US: FLR",
    "LSE-0IQE.png": "FRA: FWV",
    "LSE-0IR9.png": "FRA: FO8",
    "LSE-0IRE.png": "FRA: F03",
    "LSE-0IRK.png": "PAR: ALTA",
    "LSE-0IS8.png": "PAR: COV COVH",
    "LSE-0ITL.png": "FRA: GAH",
    "LSE-0ITS.png": "FRA: GAP US: GAP",
    "LSE-0ITV.png": "FRA: GGRA",
    "LSE-0IUC.png": "FRA: GDX",
    "LSE-0IUS.png": "US: GNE",
    "LSE-0IUV.png": "FRA: TOTB LSE: TTE PAR: EC TTE US: TTE",
    "LSE-0IV3.png": "US: GERN",
    "LSE-0IVB.png": "PAR: ALINN",
    "LSE-0IVQ.png": "LSE: 0IVR US: GAIN GAINI GLAD GOOD GOODN GOODO LAND LANDO LANDP",
    "LSE-0IW3.png": "US: GNL GNL-PA GNL-PB GNL-PD GNL-PE",
    "LSE-0IW6.png": "PAR: FMONC",
    "LSE-0IW7.png": "FRA: GLO US: GPN",
    "LSE-0IWU.png": "FRA: FAA",
    "LSE-0IX0.png": "PAR: GLO",
    "LSE-0IXL.png": "PAR: NRG",
    "LSE-0IYQ.png": "US: GOGO",
    "LSE-0IZ6.png": "US: GBDC",
    "LSE-0IZI.png": "FRA: GWW LSE: GRI",
    "LSE-0J0N.png": "US: GDOT",
    "LSE-0J0P.png": "US: GPRE",
    "LSE-0J1B.png": "US: AVAL",
    "LSE-0J1G.png": "FRA: 0GS",
    "LSE-0J1R.png": "FRA: 2BH US: HCA",
    "LSE-0J22.png": "US: HCI",
    "LSE-0J2E.png": "FRA: 7HP",
    "LSE-0J2I.png": "US: HAIN",
    "LSE-0J2O.png": "FRA: RV7",
    "LSE-0J38.png": "US: HLIT",
    "LSE-0J3H.png": "FRA: HFF US: HIG-PG",
    "LSE-0J3K.png": "US: HAS",
    "LSE-0J46.png": "FRA: HC1 US: HEI-A",
    "LSE-0J4L.png": "US: HRI",
    "LSE-0J4M.png": "US: HTGC",
    "LSE-0J4V.png": "US: HRTX",
    "LSE-0J4X.png": "FRA: HSY",
    "LSE-0J5H.png": "US: HIMX",
    "LSE-0J5I.png": "FRA: HI91",
    "LSE-0J5T.png": "US: HNDAF",
    "LSE-0J5Z.png": "FRA: HO7",
    "LSE-0J6U.png": "PAR: ALCIS",
    "LSE-0J6Z.png": "FRA: HUM",
    "LSE-0J71.png": "FRA: JB1 US: JBHT",
    "LSE-0J72.png": "FRA: HU3 US: HBANL HBANM HBANP HBANZ",
    "LSE-0J74.png": "PAR: ELEC",
    "LSE-0J75.png": "PAR: ALFLE",
    "LSE-0J77.png": "LSE: 0J78",
    "LSE-0J7D.png": "PAR: POMRY",
    "LSE-0J7G.png": "LSE: HCM US: HCM",
    "LSE-0J7X.png": "FRA: MBB",
    "LSE-0J86.png": "US: IPGP",
    "LSE-0J8P.png": "FRA: IX1",
    "LSE-0J8W.png": "FRA: ILT",
    "LSE-0J8Z.png": "FRA: ILU",
    "LSE-0J9J.png": "US: PI",
    "LSE-0J9P.png": "FRA: ICY",
    "LSE-0JAV.png": "FRA: IM8N US: INSM",
    "LSE-0JAX.png": "US: IOSP",
    "LSE-0JBD.png": "US: IIPR IIPR-PA",
    "LSE-0JBJ.png": "FRA: B7J1",
    "LSE-0JBU.png": "FRA: 38I",
    "LSE-0JC3.png": "FRA: IC2",
    "LSE-0JCT.png": "FRA: ITU",
    "LSE-0JD3.png": "LSE: 0UAN AFL BIPS IAD IGET",
    "LSE-0JDI.png": "FRA: ISI US: IONS",
    "LSE-0JDK.png": "FRA: 2LB US: IOVA",
    "LSE-0JDM.png": "FRA: QTS",
    "LSE-0JKF.png": "US: JXN JXN-PA",
    "LSE-0JMU.png": "FRA: TTR1",
    "LSE-0JOI.png": "FRA: Z0Y",
    "LSE-0JOT.png": "US: JBLU",
    "LSE-0JPB.png": "FRA: 4J2",
    "LSE-0JPN.png": "US: KBR",
    "LSE-0JPO.png": "FRA: KLA",
    "LSE-0JQ2.png": "US: KALA",
    "LSE-0JQQ.png": "FRA: ADM",
    "LSE-0JQR.png": "FRA: KEY US: KEY-PJ KEY-PK KEY-PL",
    "LSE-0JQZ.png": "US: KCDMY",
    "LSE-0JR1.png": "US: KIM KIM-PL KIM-PM KIM-PN",
    "LSE-0JR2.png": "FRA: 2KD US: KMI",
    "LSE-0JRJ.png": "US: KN",
    "LSE-0JS0.png": "FRA: WF5A",
    "LSE-0JS2.png": "FRA: KOG",
    "LSE-0JSC.png": "US: BBWI",
    "LSE-0JSI.png": "US: LGIH",
    "LSE-0JSJ.png": "FRA: LKQ1",
    "LSE-0JSP.png": "US: LTC",
    "LSE-0JSY.png": "FRA: N6B",
    "LSE-0JSZ.png": "US: LADR",
    "LSE-0JT5.png": "FRA: LAR0",
    "LSE-0JTM.png": "FRA: ELAA",
    "LSE-0JTQ.png": "US: LEA",
    "LSE-0JU0.png": "FRA: LNN US: LEN LEN-B",
    "LSE-0JV3.png": "FRA: LCO US: LNC LNC-PD",
    "LSE-0JVD.png": "FRA: 3LN",
    "LSE-0JVI.png": "FRA: LTR",
    "LSE-0JVQ.png": "FRA: LWE",
    "LSE-0JVT.png": "FRA: 33L",
    "LSE-0JVV.png": "FRA: LU2 US: LITE",
    "LSE-0JW2.png": "FRA: MTZ US: MTB MTB-PH MTB-PJ MTB-PK MTB-PL",
    "LSE-0JW9.png": "US: LITS",
    "LSE-0JWG.png": "FRA: MKT US: MKSI",
    "LSE-0JX5.png": "US: MAC",
    "LSE-0JXI.png": "FRA: YDO1 US: MDGL",
    "LSE-0JXQ.png": "US: MAIN",
    "LSE-0JYA.png": "FRA: MPN",
    "LSE-0JYM.png": "FRA: MKV",
    "LSE-0JYW.png": "FRA: MAQ",
    "LSE-0JZ0.png": "FRA: MMX",
    "LSE-0JZ1.png": "US: MAS",
    "LSE-0JZU.png": "FRA: MCK",
    "LSE-0JZZ.png": "US: MPT",
    "LSE-0K05.png": "US: MED",
    "LSE-0K0E.png": "FRA: MLB1",
    "LSE-0K0X.png": "FRA: MWZ US: MET-PA MET-PE MET-PF",
    "LSE-0K10.png": "FRA: MTO US: MTD",
    "LSE-0K17.png": "US: MVIS",
    "LSE-0K19.png": "FRA: MCP US: MCHPP",
    "LSE-0K1G.png": "FRA: MBY US: MIDD",
    "LSE-0K1R.png": "US: VRDN",
    "LSE-0K1W.png": "US: MITK",
    "LSE-0K1Y.png": "US: MBFJF MUFG",
    "LSE-0K2F.png": "FRA: MWK US: MHK",
    "LSE-0K2K.png": "US: TAP-A",
    "LSE-0K2P.png": "US: MOMO",
    "LSE-0K34.png": "FRA: MOB",
    "LSE-0K36.png": "FRA: DUT",
    "LSE-0K3B.png": "FRA: 02M US: MOS",
    "LSE-0K3H.png": "FRA: MTLA",
    "LSE-0K3S.png": "FRA: MUQ US: MUR",
    "LSE-0K3W.png": "FRA: MYD US: MYGN",
    "LSE-0K45.png": "US: VYX",
    "LSE-0K4C.png": "FRA: NRA",
    "LSE-0K4T.png": "FRA: NAQ",
    "LSE-0K50.png": "US: FIZZ",
    "LSE-0K5R.png": "US: NAVI",
    "LSE-0K6M.png": "US: NLST",
    "LSE-0K6P.png": "US: NTIP",
    "LSE-0K6R.png": "FRA: NB3",
    "LSE-0K75.png": "US: EDU",
    "LSE-0K76.png": "US: RITM RITM-PA RITM-PB RITM-PC RITM-PD RITM-PE RITM-PF",
    "LSE-0K7J.png": "US: NWL",
    "LSE-0K7U.png": "ASX: NWS NWSLV FRA: NC0 LSE: 0K7V",
    "LSE-0K7X.png": "US: NEWT NEWTG NEWTP",
    "LSE-0K80.png": "FRA: FP3 US: NEE-PW",
    "LSE-0K85.png": "US: NTDOF NTDOY",
    "LSE-0K87.png": "FRA: NOU US: NI",
    "LSE-0K8D.png": "FRA: NOA3 US: NOK NOKBF",
    "LSE-0K8M.png": "FRA: NFS",
    "LSE-0K91.png": "AMS: FLPE FRA: FLPE NT4 LSE: FLPE US: BNDC ESG ESGG FEDM FEIG FEUS GQRE GUNR HYGV IQDF IQDY LKOR MBSD NFRA NOEQ NTRS NTRSO QDEF QDF QLC QLV QLVD RAVI SKOR TAXI TAXS TAXT TDTF TDTT TILT TLTD TLTE",
    "LSE-0K92.png": "FRA: NTH",
    "LSE-0K9E.png": "FRA: NOT US: NVSEF",
    "LSE-0K9J.png": "US: DNOW",
    "LSE-0K9L.png": "FRA: NUO",
    "LSE-0K9O.png": "FRA: 0NU US: NTNX",
    "LSE-0KAB.png": "FRA: OM6 US: ORLY",
    "LSE-0KAK.png": "FRA: OPC",
    "LSE-0KAS.png": "US: ONIT",
    "LSE-0KB7.png": "FRA: 0OK",
    "LSE-0KBI.png": "FRA: KBX US: KNRRY",
    "LSE-0KBK.png": "FRA: OCN",
    "LSE-0KBU.png": "US: OMER",
    "LSE-0KC4.png": "FRA: XS4",
    "LSE-0KCC.png": "US: IMDX",
    "LSE-0KCS.png": "US: OPK",
    "LSE-0KDI.png": "US: OSK",
    "LSE-0KDU.png": "US: NXH",
    "LSE-0KE0.png": "FRA: PEN US: PBF",
    "LSE-0KEF.png": "FRA: PNP",
    "LSE-0KEH.png": "US: BEP-PA BEPC BEPH BEPI BIPF-PA BIPF-PB BPYPM BPYPN BPYPO BPYPP RA",
    "LSE-0KEI.png": "US: PPG",
    "LSE-0KEJ.png": "FRA: PP9 US: PPL",
    "LSE-0KEQ.png": "FRA: PVH",
    "LSE-0KET.png": "FRA: PAE",
    "LSE-0KEZ.png": "FRA: PKA US: PKG",
    "LSE-0KF3.png": "US: PTN",
    "LSE-0KF5.png": "FRA: 5AP",
    "LSE-0KFH.png": "FRA: R0V",
    "LSE-0KFL.png": "FRA: ULC",
    "LSE-0KFU.png": "US: PK",
    "LSE-0KFZ.png": "FRA: PAR",
    "LSE-0KG2.png": "FRA: DMRE",
    "LSE-0KGE.png": "FRA: PCX",
    "LSE-0KGS.png": "FRA: PEA US: PEGA",
    "LSE-0KH0.png": "US: PFLT PNNT",
    "LSE-0KHE.png": "FRA: PKN",
    "LSE-0KIT.png": "US: PNW",
    "LSE-0KJD.png": "FRA: 3PL US: PLNT",
    "LSE-0KJQ.png": "FRA: PL6 US: PII",
    "LSE-0KJZ.png": "US: POST",
    "LSE-0KKZ.png": "FRA: 526",
    "LSE-0KNY.png": "US: TAGG TAXE TBUX TCAF TCAL TCHP TDVG TEMR TEQI TFIX TFLR TGLB TGRT TGRW THEQ THYF THYM TIER TMED TMNS TMSF TMSL TOTR TOUS TPUT TSCZ TSPA TTEQ TURF TVAL",
    "LSE-0KO5.png": "FRA: PG4 US: BCHP BYRE EMDI IG LCAP PIEQ PQDI PREF PSC PY USMC WDE YLD",
    "LSE-0KOC.png": "FRA: PGV",
    "LSE-0KRR.png": "US: PRLB",
    "LSE-0KRX.png": "FRA: PLL US: PFH PRS PRU PUK",
    "LSE-0KS2.png": "FRA: PSE",
    "LSE-0KS3.png": "US: PSA PSA-PF PSA-PG PSA-PH PSA-PI PSA-PJ PSA-PK PSA-PL PSA-PM PSA-PN PSA-PO PSA-PP PSA-PQ PSA-PR PSA-PS PSA-PT PSA-PU",
    "LSE-0KS6.png": "FRA: PU7",
    "LSE-0KSA.png": "FRA: 6PU US: P",
    "LSE-0KSR.png": "FRA: QAA",
    "LSE-0KSX.png": "FRA: QDI US: DGX",
    "LSE-0KT6.png": "US: RICK",
    "LSE-0KTF.png": "US: RH",
    "LSE-0KTS.png": "FRA: PRL US: RL",
    "LSE-0KTW.png": "FRA: RAX",
    "LSE-0KTX.png": "US: RPD",
    "LSE-0KU1.png": "FRA: RJF US: RJCA RJDI RJF RJMI",
    "LSE-0KUT.png": "US: REG REGCO REGCP",
    "LSE-0KV3.png": "FRA: RN7 US: RF-PC RF-PE RF-PF",
    "LSE-0KW1.png": "FRA: RPU",
    "LSE-0KX0.png": "FRA: AP4N",
    "LSE-0KX9.png": "US: RHI",
    "LSE-0KXA.png": "FRA: RWL",
    "LSE-0KXM.png": "FRA: ROP",
    "LSE-0KXO.png": "FRA: RSO",
    "LSE-0KXS.png": "FRA: RG3",
    "LSE-0KYY.png": "FRA: MHL",
    "LSE-0KZ6.png": "US: SLG SLG-PI",
    "LSE-0KZA.png": "FRA: SJL",
    "LSE-0L1G.png": "FRA: WGSA LSE: 0H6M US: ACES AMLP BFOR CCNR DTEC ELFY ENFR EQL IDOG LGRO MNBD OEFA REIT RFDA RFFC RIGS SBIO SDOG SMTH",
    "LSE-0L2T.png": "LSE: BC94",
    "LSE-0L3C.png": "US: HSIC",
    "LSE-0L3H.png": "FRA: HRS US: LHX",
    "LSE-0L45.png": "US: SMG",
    "LSE-0L49.png": "US: SCYX",
    "LSE-0L5A.png": "FRA: SE4",
    "LSE-0L5N.png": "FRA: 4S0 US: NOW",
    "LSE-0L5R.png": "FRA: 9SH",
    "LSE-0L5V.png": "FRA: SJ3",
    "LSE-0L6P.png": "US: SPG-PJ",
    "LSE-0L77.png": "FRA: AWM US: SWKS",
    "LSE-0L7A.png": "FRA: 3SM US: AOS",
    "LSE-0L7F.png": "FRA: JM2",
    "LSE-0L7L.png": "LSE: 0R15 US: SFTBF SFTBY SOBKY",
    "LSE-0L7O.png": "US: SLRC",
    "LSE-0L7S.png": "FRA: 2ED US: SEDG",
    "LSE-0L83.png": "US: SNEJF SONY",
    "LSE-0L8A.png": "FRA: SOT US: SOJD SOJE",
    "LSE-0L8B.png": "FRA: PCU",
    "LSE-0L9G.png": "FRA: ZYA US: STT-PG",
    "LSE-0L9Y.png": "FRA: SGM PAR: STMPA US: STMEF",
    "LSE-0LAF.png": "US: SMFNF",
    "LSE-0LBP.png": "FRA: SYP",
    "LSE-0LC3.png": "FRA: SFE US: SYF-PA SYF-PB",
    "LSE-0LCE.png": "FRA: TJX",
    "LSE-0LCX.png": "FRA: TKE",
    "LSE-0LD4.png": "US: SKT",
    "LSE-0LD5.png": "FRA: COY",
    "LSE-0LD8.png": "FRA: DYH",
    "LSE-0LD9.png": "FRA: TAR",
    "LSE-0LDR.png": "US: TDOC",
    "LSE-0LEA.png": "US: TCTZF",
    "LSE-0LEC.png": "US: CDLX",
    "LSE-0LEE.png": "US: TDC",
    "LSE-0LEF.png": "FRA: TEY",
    "LSE-0LF0.png": "FRA: TXT US: TXT",
    "LSE-0LF5.png": "FRA: TT8",
    "LSE-0LF8.png": "US: THO",
    "LSE-0LG5.png": "LSE: TYT US: TM TOYOF",
    "LSE-0LH0.png": "US: TRUP",
    "LSE-0LH4.png": "US: TCX",
    "LSE-0LHL.png": "FRA: TWH",
    "LSE-0LHR.png": "FRA: TF7A",
    "LSE-0LHS.png": "US: UDR",
    "LSE-0LHW.png": "US: USAU",
    "LSE-0LHX.png": "US: GOAU GROW JETS WAR",
    "LSE-0LHY.png": "FRA: UB5 US: USB-PA USB-PH USB-PP USB-PQ USB-PR USB-PS",
    "LSE-0LIB.png": "FRA: 34U",
    "LSE-0LID.png": "FRA: UCE US: UCTT",
    "LSE-0LIF.png": "FRA: UP0",
    "LSE-0LIK.png": "FRA: U9R LSE: 0R2I",
    "LSE-0LIY.png": "FRA: UR3",
    "LSE-0LJB.png": "PAR: ALUNT US: UNIT",
    "LSE-0LJE.png": "FRA: UVD US: OLED",
    "LSE-0LJL.png": "FRA: UHS US: UHS",
    "LSE-0LJN.png": "FRA: UUM",
    "LSE-0LJQ.png": "FRA: U6Z",
    "LSE-0LK3.png": "FRA: VAI US: MTN",
    "LSE-0LK6.png": "FRA: V1L",
    "LSE-0LKB.png": "US: VNDA",
    "LSE-0LNT.png": "AMS: FUR",
    "LSE-0LO3.png": "FRA: VEE",
    "LSE-0LOV.png": "US: VSTM",
    "LSE-0LOZ.png": "FRA: VRS",
    "LSE-0LP3.png": "FRA: VA7A",
    "LSE-0LP5.png": "US: VERI",
    "LSE-0LPE.png": "FRA: VS1 US: VSAT",
    "LSE-0LQ0.png": "US: VIPS",
    "LSE-0LQQ.png": "FRA: VODI LSE: VOD US: VOD",
    "LSE-0LR2.png": "US: VNO VNO-PL VNO-PM VNO-PN VNO-PO",
    "LSE-0LRK.png": "FRA: VMC US: VMC",
    "LSE-0LS8.png": "US: WPC",
    "LSE-0LSL.png": "FRA: WIC",
    "LSE-0LSO.png": "US: WNC",
    "LSE-0LTG.png": "FRA: UWS",
    "LSE-0LTI.png": "FRA: WAZ US: WAT",
    "LSE-0LUG.png": "US: WB",
    "LSE-0LVJ.png": "FRA: W3U US: WU",
    "LSE-0LVK.png": "FRA: UEO US: WLK",
    "LSE-0LWH.png": "US: WHR WHR-PA",
    "LSE-0LXB.png": "FRA: WMB",
    "LSE-0LXC.png": "FRA: WM1",
    "LSE-0LY1.png": `AMS: BTCW
ETHW
LBUL LSIL
PHAG PHAU PHPD PHPM PHPT
SGBS
USE3
WSOL
XRPW
FRA: 00XL 00XM 00XR 0LJI
3BFS 3DEL 3QQQ 3QSS 3SOI 3WTI
4RT6 4RT8 4RUE 4RUP
9GA7
CRRY
DGXU DSOL
EGAS EUDF EXAG
GBSE GG9B GZUR
NGXA NGXL NGXS NRGT NTSG
OD73 OD7A OD7B OD7C OD7D OD7F OD7H OD7L OD7M OD7N OD7R OD7S OD7U OD7V OD7W OD7Y OD7Z OOEA
PAIW PCFD PCFH PCFP PCOM
QGRW QSL5
RARE
US9L
VZLA VZLB VZLC VZLD VZLE
W1TA W1TB WAXG WBIT WBKN WCO2 WDRD WDRT WEIF WEMT WENH WENU WETH WGLD WMGT WNUC WQTM WRNA WRNW WSDG WSLV WTD7 WTD8 WTD9 WTDH WTDI WTDM WTDX WTEB WTED WTEE WTEH WTEI WTEJ WTEM WTEQ WTES WTEU WTI2 WTIC WTIF WTIG WTIM WTIZ WXLM WXRP
XBJQ
LSE: 0FBL 0Y82
1OIS
2BUL
3BAL 3BLR 3BRL 3BRS 3BSR 3GOL 3LGO 3LNG 3LOI 3LSI 3LUS 3NGL 3OIL 3OIS 3SIL 3SOI 3SSI 3UKL 3USL
AGAP AGCP AGGP AIGA AIGC AIGE AIGG AIGI AIGP ALUM
BRNG BRNT BTCW BULL BULP
CCBO CHRG COCB COCO COFF COMX COPA COPB CORN COTN CRRP CRRY CRUD CRUP CYSE
DEM DEMD DEMR DEMS DFE DFEA DFEE DFEP DGRA DGRG DGRP DGRW DGSD DGSE DHS DHSA DHSD DHSP DXJ DXJA DXJG DXJP DXJZ
EEI EEIA EEIE EEIP EGAS EGRA EGRG ETHW EUDF
GBS GBSP GBSS GGRA GGRG GGRP GGRW GLDW
HEDJ HEDK HEDS
INDU INTL
KLWD
LBUL LCOC LOIL LQQ3 LQQS LSIL
NCLP NCLR NGAS NGSP NICK NRGT NRUC NTSG
OGZU OIL2 OVZA OVZB OVZC
PAGP PAIG PCOM PHAG PHAU PHGP PHPD PHPM PHPP PHPT PHSP PPDX PPTX
QGRP QGRW QQQ3 QQQS QWTM
RARE
SBRT SBUL SGBS SGBX SLVR SOIL SOYB SUGA
TFRN TFRP TTFW
USFR
VOLT
WBIO WBLD WCBR WCLD WCOA WCOB WCOG WCOM WCOP WCRV WDEF WDEP WDNA WEAP WEAT WEM WEMP WENP WENT WENU WETP WGEC WGLD WINF WINV WMGG WMGT WPAI WQTM WREE WSDG WSEQ WSIL WSLV WTAI WWH WXAG WXBT
PAR: 3BAL 3BRL 3BRS 3DEL 3EUL 3GOL 3GOS 3HCL 3ITL 3ITS 3NGL 3NGS 3OIL 3OIS 3SIL 3SIS 3USL
AIGA AIGAP AIGC AIGCP AIGE AIGG AIGI AIGP AIGPP ALUM
BRNT BULL BULLP
CARB CCBO COBO COCO COFF COPA COPAP CORN CRRY CRUD CRUDP
DEM DEMR DFE DFEA DGRA DGSE DHS DHSA DXJ DXJF DXJZ
ECRD EEI EEIA EGRA ESVR
GBS GBSE GGRA GGRW
HEDJ
ITBL
LBRT LBUL LCOC LOIL LSIL
NCLR NGAS NGASP NICK NTSG
PCOM PHAG PHAU PHPD PHPM PHPT
QGRW QQQ3 QQQS
RARE
SBRT SGBS SLVR SLVRP SOIL SOLW SUGA
TFRN TTFW
USE3 USEU
VOLT
WBLD WBLK WBTC WCBR WCLD WCOA WCOE WDEF WDNA WDRD WDRT WEAT WEATP WEM WENT WENU WETH WGLD WMGT WNAS WPAI WQTM WRNW WS5X WSDG WSLV WSPX WTAI WXLM WXRP
XUSA
US: AGGY AGZD AIVI AIVL
BTCW
CXSE
DDLS DDWM DEM DEMWF DES DEW DFE DFJ DGRE DGRS DGRW DGS DHS DIM DLN DLS DNL DOL DON DTD DTH DWM DWMF DXJ DXJJF
EES ELD EMCB EMMF EPI EPS EUDG EZM
GCC GDE GDMN GTR
HEDJ HYIN HYZD
IHDG IQDG
MTGP
NTSD NTSE NTSI NTSX
OPPE OPPG OPPJ
QGRW QHY QSIG
SHAG
TFRNF
UNIY USDU USFR USMF
WAMA WCBR WCLD WDEF WDSSF WDTRF WEEUF WIMA WQGRF WQTM WSDMF WSEMF WT WTAI WTAIF WTBN WTCCF WTIPF WTMF WTPI WTV
XC XSOE`,
    "LSE-0M09.png": "FRA: R902",
    "LSE-0M18.png": "FRA: W7D",
    "LSE-0M1O.png": "FRA: UX2A",
    "LSE-0M1R.png": "FRA: NRN US: XELLL",
    "LSE-0M2N.png": "US: ORN",
    "LSE-0M2Q.png": "US: YEXT",
    "LSE-0M2T.png": "FRA: KSC",
    "LSE-0M3L.png": "US: ZION ZIONP",
    "LSE-0M3Q.png": "FRA: ZOE",
    "LSE-0M6I.png": "AMS: HEIJM",
    "LSE-0MAU.png": "FRA: H2A",
    "LSE-0MCJ.png": "FRA: SCA",
    "LSE-0MDP.png": "US: GPRK",
    "LSE-0MDR.png": "LSE: 0MDS US: LILA LILAK LILAP",
    "LSE-0MK3.png": "FRA: SPUT U3O8 U8NJ LSE: 0VIF SPUT SRUF URJP URNJ URNM URNP PAR: U3O8 URNJ US: CEF COPJ COPP GBUG METL NIKL PHYS PSLV REXC SCOP SETM SGDJ SGDM SII SLVR SPPP SRUUF URNJ URNM",
    "LSE-0MKP.png": "FRA: XD4",
    "LSE-0ML7.png": "AMS: NEDSE",
    "LSE-0MN5.png": "PAR: SWP",
    "LSE-0MOE.png": "FRA: SCE",
    "LSE-0MOS.png": "PAR: IAM",
    "LSE-0MPW.png": "FRA: D6RA D6RD D6RE D6RH D6RI D6RP D6RQ D6RR D6RS D6RT D6RU EFQ8 EL40 EL41 EL42 EL43 EL44 EL45 EL46 EL48 EL49 EL4A EL4B EL4C EL4D EL4E EL4F EL4G EL4I EL4K EL4L EL4N EL4R EL4S EL4T EL4U EL4V EL4W EL4X EL4Y EL4Z ELF1 ELFA ELFB ELFC ELFE ELFF ELFW LSE: 0MQ3 0W7K 0W7N 0W7O 0W7P 0W7Q 0W7R 0W7X 0W84",
    "LSE-0MT8.png": "FRA: DRW3 DRW8",
    "LSE-0MUF.png": "FRA: CSH",
    "LSE-0MV6.png": "PAR: LPE",
    "LSE-0MV8.png": "PAR: ALVAN",
    "LSE-0MVY.png": "FRA: F3C",
    "LSE-0N1H.png": "FRA: KWG",
    "LSE-0N2B.png": "FRA: MSAG",
    "LSE-0N2C.png": "AMS: WHA",
    "LSE-0N2K.png": "FRA: MAK",
    "LSE-0N2Q.png": "FRA: BIJ",
    "LSE-0N5A.png": "FRA: AAQ1",
    "LSE-0N5I.png": "FRA: ADN1",
    "LSE-0N66.png": "FRA: AOF",
    "LSE-0N7N.png": "FRA: JCA PAR: CDA",
    "LSE-0N9F.png": "FRA: EIN",
    "LSE-0N9P.png": "PAR: SFPI",
    "LSE-0N9V.png": "FRA: EH8 PAR: NAE",
    "LSE-0N9W.png": "PAR: ALNTG",
    "LSE-0NA0.png": "PAR: EXE",
    "LSE-0NAS.png": "PAR: ALGIR",
    "LSE-0NB2.png": "PAR: GUI",
    "LSE-0NC5.png": "FRA: IVS IVSD US: IVSBF",
    "LSE-0NC8.png": "PAR: ALITL",
    "LSE-0NCA.png": "FRA: IVU",
    "LSE-0ND9.png": "FRA: M5S",
    "LSE-0NDG.png": "FRA: MED",
    "LSE-0NDP.png": "FRA: MLP",
    "LSE-0NEL.png": "PAR: BASS",
    "LSE-0NEN.png": "FRA: O4B",
    "LSE-0NGR.png": "FRA: YDX",
    "LSE-0NHL.png": "FRA: PWO",
    "LSE-0NHS.png": "FRA: N7T",
    "LSE-0NIB.png": "FRA: RTC",
    "LSE-0NIQ.png": "FRA: 56S1 SRT SRT3 PAR: DIM US: SDMHF SOAGY SRTOY",
    "LSE-0NJB.png": "FRA: SHF",
    "LSE-0NKH.png": "FRA: SYZ",
    "LSE-0NL1.png": "FRA: TPE",
    "LSE-0NLT.png": "FRA: UZU",
    "LSE-0NLV.png": "FRA: V3V",
    "LSE-0NLY.png": "FRA: VBK",
    "LSE-0NN5.png": "FRA: YOC",
    "LSE-0NNU.png": "AMS: NEDAP",
    "LSE-0NOF.png": "FRA: PRG US: GJR",
    "LSE-0NQ3.png": "PAR: ALMRB",
    "LSE-0NVU.png": "FRA: DTD2",
    "LSE-0NWC.png": "FRA: YSN",
    "LSE-0NWK.png": "PAR: ALVIO",
    "LSE-0NWQ.png": "FRA: O5G",
    "LSE-0NWW.png": "FRA: SKFB US: SKFRY",
    "LSE-0NXT.png": "FRA: TGTA",
    "LSE-0NY3.png": "PAR: STF",
    "LSE-0NYT.png": "PAR: MEMS",
    "LSE-0NZN.png": "PAR: CBE RBT",
    "LSE-0O0E.png": "PAR: BIG",
    "LSE-0O1O.png": "PAR: VETO",
    "LSE-0O2M.png": "LSE: 0O2N",
    "LSE-0O2Z.png": "FRA: MUB",
    "LSE-0O40.png": "PAR: CCN",
    "LSE-0O45.png": "FRA: LSX",
    "LSE-0O66.png": "PAR: ALCBX",
    "LSE-0O80.png": "PAR: BAIN",
    "LSE-0O9Y.png": "PAR: HCO",
    "LSE-0OA4.png": "FRA: S4M PAR: VU",
    "LSE-0OA7.png": "PAR: ASY",
    "LSE-0OAL.png": "FRA: AINN",
    "LSE-0OB3.png": "FRA: AYJ PAR: VLA US: VALN",
    "LSE-0OCQ.png": "PAR: TNG",
    "LSE-0OD6.png": "PAR: GDS",
    "LSE-0OG5.png": "PAR: BUR",
    "LSE-0OG6.png": "PAR: SCHP",
    "LSE-0OGG.png": "PAR: ALCAT",
    "LSE-0OHC.png": "FRA: 2G3 PAR: EXA",
    "LSE-0OI0.png": "PAR: ALJXR",
    "LSE-0OJ4.png": "PAR: ALGID",
    "LSE-0OJJ.png": "PAR: ALATI",
    "LSE-0OK9.png": "PAR: COH",
    "LSE-0OPA.png": "FRA: VIB3",
    "LSE-0OPJ.png": "PAR: ABCA US: ABCCF",
    "LSE-0OPN.png": "PAR: ODET",
    "LSE-0OPY.png": "PAR: PARRO",
    "LSE-0OPZ.png": "PAR: ALPAS",
    "LSE-0OQ0.png": "PAR: VAC",
    "LSE-0OQ2.png": "PAR: ALSOG",
    "LSE-0OQQ.png": "PAR: INF",
    "LSE-0OQX.png": "FRA: GMM",
    "LSE-0OR2.png": "PAR: LNA",
    "LSE-0P07.png": "US: FFMGF",
    "LSE-0P0O.png": "LSE: 0P0T",
    "LSE-0P30.png": "PAR: PAT",
    "LSE-0P4F.png": "FRA: FMC1",
    "LSE-0P59.png": "FRA: CPA",
    "LSE-0P5I.png": "PAR: ALMKT",
    "LSE-0P5L.png": "PAR: 74SW",
    "LSE-0P6E.png": "US: FQVLF",
    "LSE-0Q0J.png": "US: MHVIY MHVYF MIELF MIELY MITEY MSBHF MTSUY",
    "LSE-0Q15.png": "FRA: ABL",
    "LSE-0Q16.png": "FRA: NCB US: BAC-PB BAC-PE BAC-PK BAC-PL BAC-PM BAC-PN BAC-PO BAC-PP BAC-PQ BAC-PS BML-PG BML-PH BML-PJ BML-PL",
    "LSE-0Q18.png": "FRA: CAT1",
    "LSE-0Q1F.png": "FRA: CMC US: JPM-PC JPM-PD JPM-PJ JPM-PK JPM-PL JPM-PM",
    "LSE-0Q1N.png": "FRA: PFE",
    "LSE-0Q1S.png": "FRA: BAC",
    "LSE-0Q3C.png": "FRA: SMHN",
    "LSE-0Q4C.png": "FRA: GSC1",
    "LSE-0Q76.png": "PAR: CBOT",
    "LSE-0Q77.png": "PAR: AB",
    "LSE-0Q9C.png": "FRA: RSL2",
    "LSE-0QAG.png": "PAR: IDL",
    "LSE-0QAH.png": "FRA: 6MK",
    "LSE-0QAI.png": "PAR: ADOC",
    "LSE-0QAU.png": "PAR: VMX",
    "LSE-0QAV.png": "FRA: 5NR PAR: NANO US: NBTX",
    "LSE-0QB4.png": "FRA: ILM1",
    "LSE-0QGS.png": "AMS: MORE",
    "LSE-0QHC.png": "FRA: BST",
    "LSE-0QJQ.png": "FRA: TIMA",
    "LSE-0QKN.png": "FRA: LSPN US: CHLSY",
    "LSE-0QKU.png": "US: RUDQF",
    "LSE-0QM4.png": "FRA: UHR US: SWGAY",
    "LSE-0QMS.png": "FRA: KAB0 US: DRRKF",
    "LSE-0QNA.png": "FRA: PK5",
    "LSE-0QNG.png": "FRA: J4F",
    "LSE-0QNH.png": "FRA: HGUA",
    "LSE-0QNM.png": "FRA: ADI1",
    "LSE-0QNO.png": "FRA: LO3 US: LZAGF LZAGY",
    "LSE-0QOI.png": "FRA: NP5",
    "LSE-0QOQ.png": "FRA: P2H LSE: PEY PEYS",
    "LSE-0QOS.png": "FRA: PEP",
    "LSE-0QOW.png": "US: RIG",
    "LSE-0QQ4.png": "LSE: 0QV3 0RMP",
    "LSE-0QQ6.png": "FRA: RHO LSE: 0TDF US: RHHBY RHHVF",
    "LSE-0QR3.png": "FRA: PCG US: PCG-PX",
    "LSE-0QR5.png": "AMS: AMUND",
    "LSE-0QSU.png": "PAR: OREGE",
    "LSE-0QSV.png": "PAR: EKI",
    "LSE-0QTJ.png": "PAR: ALGAE",
    "LSE-0QV6.png": "FRA: HRPK",
    "LSE-0QVW.png": "PAR: ATEME",
    "LSE-0QW5.png": "FRA: HPHA",
    "LSE-0QW7.png": "PAR: VLTSA",
    "LSE-0QXX.png": "US: MOLN",
    "LSE-0QY2.png": "FRA: NC5A",
    "LSE-0QY4.png": "FRA: LCR",
    "LSE-0QYD.png": "FRA: TGR",
    "LSE-0QYE.png": "FRA: E0P",
    "LSE-0QYF.png": "FRA: CTP2",
    "LSE-0QYH.png": "US: DDD",
    "LSE-0QYI.png": "FRA: NFC",
    "LSE-0QYJ.png": "FRA: FOO",
    "LSE-0QYK.png": "FRA: WYR",
    "LSE-0QYL.png": "FRA: RMB",
    "LSE-0QYM.png": "US: FSM",
    "LSE-0QYP.png": "FRA: MSF",
    "LSE-0QYR.png": "US: PCRFF PCRHY",
    "LSE-0QYU.png": "FRA: DWD US: EDD MS-PA MS-PE MS-PF MS-PI MS-PK MS-PL MS-PO MS-PP MS-PQ MSBT MSLC MSOL MSSE MSSM PAPI PEPS PHEQ",
    "LSE-0QZ0.png": "FRA: 3V64",
    "LSE-0QZ1.png": "FRA: SOBA US: T-PA T-PC",
    "LSE-0QZ2.png": "US: SVM",
    "LSE-0QZ4.png": "FRA: OYC",
    "LSE-0QZ5.png": "FRA: COZ",
    "LSE-0QZ6.png": "FRA: NKE",
    "LSE-0QZA.png": "FRA: YCP",
    "LSE-0QZF.png": "FRA: WDC",
    "LSE-0QZI.png": "FRA: FB2A US: META METAM",
    "LSE-0QZO.png": "FRA: WDP",
    "LSE-0QZS.png": "US: TRIP",
    "LSE-0QZU.png": "FRA: VX1",
    "LSE-0QZX.png": "FRA: 30G FDX US: FDXF",
    "LSE-0QZZ.png": "FRA: UU2 LSE: BERI BRAI BRFI BRGE BRIG BRLA BRSC BRWM US: BBN BCAT BCX BDJ BGR BGT BGY BHK BIT BKT BLW BME BMEZ BMN BOE BST BSTZ BTT BTX BTZ BUI CII DSU ECAT FRA HYT MHD MPA MQY MUA MUC MUJ MYI MYN TCPC",
    "LSE-0R03.png": "FRA: PA9",
    "LSE-0R06.png": "FRA: F3A",
    "LSE-0R08.png": "FRA: UPAB",
    "LSE-0R0A.png": "FRA: HCL US: HL",
    "LSE-0R0E.png": "FRA: 8GM",
    "LSE-0R0G.png": "FRA: KTF",
    "LSE-0R0H.png": "FRA: TN8",
    "LSE-0R0K.png": "FRA: CIS",
    "LSE-0R0O.png": "FRA: UNH US: UNH",
    "LSE-0R0P.png": "US: BB",
    "LSE-0R0T.png": "FRA: AMG",
    "LSE-0R0U.png": "FRA: CDM1 US: CDE",
    "LSE-0R0X.png": "FRA: TL0",
    "LSE-0R16.png": "FRA: MDO",
    "LSE-0R18.png": "FRA: BUY",
    "LSE-0R19.png": "FRA: BOX US: BDX",
    "LSE-0R1B.png": "FRA: IDP US: BIIB",
    "LSE-0R1C.png": "FRA: 5G5 US: GPRO",
    "LSE-0R1G.png": "FRA: HDI",
    "LSE-0R1H.png": "US: GRPN",
    "LSE-0R1M.png": "FRA: 7DZ",
    "LSE-0R1O.png": "FRA: AMZ",
    "LSE-0R1T.png": "FRA: E3X1",
    "LSE-0R1W.png": "FRA: WMT US: WMMVF WMMVY",
    "LSE-0R1X.png": "FRA: GRM",
    "LSE-0R1Z.png": "FRA: ORC US: ORCL ORCL-PD",
    "LSE-0R20.png": "US: SCZM",
    "LSE-0R23.png": "FRA: HAL",
    "LSE-0R24.png": "FRA: INL",
    "LSE-0R25.png": "US: PSEC PSEC-PA",
    "LSE-0R29.png": "FRA: IUI1",
    "LSE-0R2B.png": "FRA: DAP",
    "LSE-0R2C.png": "US: EXK",
    "LSE-0R2E.png": "FRA: UNP",
    "LSE-0R2H.png": "FRA: TII",
    "LSE-0R2L.png": "FRA: TM5",
    "LSE-0R2M.png": "FRA: RGO",
    "LSE-0R2P.png": "FRA: DCO",
    "LSE-0R2Q.png": "FRA: CHV",
    "LSE-0R2S.png": "FRA: SYK US: SYK",
    "LSE-0R2X.png": "FRA: GLW",
    "LSE-0R2Y.png": "FRA: ADB",
    "LSE-0R2Z.png": "FRA: M4I US: MA",
    "LSE-0R32.png": "FRA: AFT",
    "LSE-0R33.png": "FRA: EMR US: EMR",
    "LSE-0R34.png": "FRA: JNJ",
    "LSE-0R37.png": "FRA: BRYN LSE: 0HN0",
    "LSE-0R3D.png": "FRA: EBA",
    "LSE-0R3E.png": "FRA: LOM",
    "LSE-0R3G.png": `FRA: GAC5 GACA GAEM GASF GIGE GIGU GOS GQEM GQEU GQJJ GQJY GQUS GQWD GSXG GUHY GXHY
LSE: CBGB CBND
GBPG GEMB GEMG GIGP GIGU GQEM GQEU GQJU GQJY GQME GQUS GQWD GSHG GSHY GSLC GSQU GSWD
PAR: CBND
EUHY
GIGE GQEM GQEU GQJY GQUS GQWD GSLC
US: AAAU
GBIL GBND GCAL GCOR GCPB GEM GEMD GGUS GHYB GIEQ GIGB GIGL GINC GIND GINN GJS GMNY GMUB GPIQ GPIX GPRF GS-PA GS-PC GS-PD GSBD GSC GSEE GSEU GSEW GSGO GSID GSIE GSJY GSLC GSSC GSST GSWO GTEK GTIP GTOP GTPE GUMI GUSA GUSE GVIP GVLE GVUS GXUS
JUST`,
    "LSE-0R3M.png": "AMS: VVY",
    "LSE-0R4M.png": "US: LUGDF",
    "LSE-0R4W.png": "FRA: MULT",
    "LSE-0R7S.png": "FRA: SVHH US: SVNLY",
    "LSE-0R9B.png": "FRA: ELB",
    "LSE-0R9Q.png": "PAR: JBOG",
    "LSE-0R9T.png": "PAR: EQS",
    "LSE-0R9U.png": "FRA: 2PP",
    "LSE-0RA9.png": "FRA: 2X1 PAR: ABVX US: ABVX",
    "LSE-0RAD.png": "PAR: OSE",
    "LSE-0RAE.png": "PAR: ALMIB",
    "LSE-0RAG.png": "PAR: ABNX",
    "LSE-0RAR.png": "FRA: SBS",
    "LSE-0RBL.png": "FRA: BEZ",
    "LSE-0RCQ.png": "PAR: ALCOX",
    "LSE-0RDE.png": "FRA: DKG",
    "LSE-0RDH.png": "FRA: 02H0",
    "LSE-0REK.png": "FRA: T7D US: TDG",
    "LSE-0REL.png": "FRA: TR4",
    "LSE-0RFI.png": "FRA: BNN",
    "LSE-0RFM.png": "PAR: FGA",
    "LSE-0RGI.png": "FRA: C43",
    "LSE-0RH3.png": "FRA: SNG US: SGTSF",
    "LSE-0RHB.png": "FRA: DFTK",
    "LSE-0RHR.png": "FRA: YTSN",
    "LSE-0RHT.png": "AMS: SIFG",
    "LSE-0RIL.png": "PAR: FDE",
    "LSE-0RIM.png": "PAR: SIGHT",
    "LSE-0RIX.png": "FRA: 2G2",
    "LSE-0RJ6.png": "PAR: LOUP",
    "LSE-0RJY.png": "PAR: ABEO",
    "LSE-0RK5.png": "FRA: MXHN",
    "LSE-0RL9.png": "FRA: PCZ",
    "LSE-0RNH.png": "FRA: 1SI",
    "LSE-0RNK.png": "FRA: 6IV PAR: IVA US: IVA",
    "LSE-0RNP.png": "AMS: AVTX FRA: 27V0",
    "LSE-0RNS.png": "PAR: ALRPD",
    "LSE-0RNZ.png": "FRA: SLYG",
    "LSE-0ROS.png": "PAR: ALPVL",
    "LSE-0ROZ.png": "FRA: XFB PAR: XFAB",
    "LSE-0RP0.png": "PAR: TKO",
    "LSE-0RQB.png": "PAR: ALPWG",
    "LSE-0RQC.png": "FRA: ESWB US: ETTYF",
    "LSE-0RQO.png": "FRA: 2B4",
    "LSE-0RR8.png": "FRA: 68V",
    "LSE-0RRB.png": "FRA: ZRE",
    "LSE-0RRC.png": "FRA: 2HRA",
    "LSE-0RS1.png": "FRA: LUS1",
    "LSE-0RS2.png": "FRA: MUM",
    "LSE-0RT6.png": "US: BEN",
    "LSE-0RU6.png": "LSE: 0EO8 0M9E",
    "LSE-0RUJ.png": "PAR: ALDLT",
    "LSE-0RUM.png": "FRA: AEIN",
    "LSE-0RV4.png": "FRA: VOTR",
    "LSE-0RWM.png": "FRA: ADE",
    "LSE-0S9E.png": "US: EXETF",
    "LSE-0SAN.png": "FRA: D8Y US: SDZNY SDZXF",
    "LSE-0SAY.png": "FRA: DWS",
    "LSE-0SE9.png": "US: ACDVF",
    "LSE-0SGO.png": "US: DBX",
    "LSE-0SPC.png": "FRA: SPX US: SPCX",
    "LSE-0SPT.png": "FRA: 639",
    "LSE-0SZI.png": "US: CRBP",
    "LSE-0T3W.png": "US: BILI",
    "LSE-0T6G.png": "US: QTTB",
    "LSE-0TCU.png": "FRA: 48Z",
    "LSE-0TDD.png": "FRA: NOV US: NONOF",
    "LSE-0TGA.png": "FRA: ENL US: ENIC ENLAY",
    "LSE-0TIQ.png": "FRA: FRI",
    "LSE-0TIV.png": "US: FANUF FANUY",
    "LSE-0TMV.png": "US: FIVN",
    "LSE-0TVQ.png": "US: SUPV",
    "LSE-0TXW.png": "ASX: PRU",
    "LSE-0TZZ.png": "FRA: 096",
    "LSE-0U6C.png": "US: AXTA",
    "LSE-0U8N.png": "US: BAP",
    "LSE-0U95.png": "US: ESNT",
    "LSE-0UB6.png": "US: EMKT GLIX HYB IDEQ JPY LAZ LGI SYZ TEKY THMZ",
    "LSE-0UC0.png": "US: NAT",
    "LSE-0UGP.png": "LSE: AII",
    "LSE-0UHC.png": "US: ATUSF",
    "LSE-0UIT.png": "US: GAU",
    "LSE-0UJK.png": "US: FURY",
    "LSE-0UKH.png": "US: BMDLF BMLWF BMMPF BZLUF BZSPF BZWHF ZUSFF",
    "LSE-0UNA.png": "US: GOOS",
    "LSE-0UNL.png": "FRA: ITH0 US: NKTR",
    "LSE-0UNS.png": "FRA: IBU",
    "LSE-0UP5.png": "US: CGAU",
    "LSE-0URG.png": "US: HMMCF",
    "LSE-0UU0.png": "FRA: VO51",
    "LSE-0UVO.png": "US: FINGF",
    "LSE-0UWL.png": "US: FRHLF",
    "LSE-0UYN.png": "US: GLDG USGO",
    "LSE-0V1N.png": "US: THM",
    "LSE-0V3P.png": "ASX: LAM",
    "LSE-0V46.png": "US: LGDTF",
    "LSE-0V50.png": "FRA: 3RCA",
    "LSE-0V5G.png": "US: MLFNF",
    "LSE-0V5H.png": "US: JDVI JDVL JHCB JHCP JHCR JHDG JHEM JHHY JHLN JHMB JHMD JHML JHMM JHMU JHPI JHSC JLCO",
    "LSE-0V6R.png": "US: PPTA",
    "LSE-0V9D.png": "ASX: NXG",
    "LSE-0VA3.png": "US: NAK",
    "LSE-0VAG.png": "US: NOVT",
    "LSE-0VCO.png": "US: PEYUF",
    "LSE-0VGE.png": "FRA: ZSV",
    "LSE-0VHA.png": "FRA: 307",
    "LSE-0VL5.png": "US: TXR",
    "LSE-0VNO.png": "US: VGZ",
    "LSE-0VOA.png": "US: WDOFF",
    "LSE-0VOU.png": "US: VRNS",
    "LSE-0VQA.png": "FRA: 1VT US: VKTX",
    "LSE-0VQD.png": "FRA: AEX",
    "LSE-0VRQ.png": "FRA: 1CG",
    "LSE-0VVY.png": "US: JOYY",
    "LSE-0W1Q.png": "FRA: 93M1",
    "LSE-0W1V.png": "FRA: ST5",
    "LSE-0W2J.png": "FRA: DR0",
    "LSE-0W2Y.png": "FRA: PCE1",
    "LSE-0W30.png": "FRA: VAD",
    "LSE-0W3X.png": "FRA: N4G0",
    "LSE-0W4N.png": "FRA: FYB",
    "LSE-0W8Y.png": "PAR: ALMIN",
    "LSE-0WAG.png": "PAR: WAGA",
    "LSE-0XGF.png": "US: ASM",
    "LSE-0XHL.png": "FRA: 4VK",
    "LSE-0XNH.png": "FRA: DS3",
    "LSE-0XOD.png": "US: URGN",
    "LSE-0XVU.png": "FRA: 0ZC",
    "LSE-0Y0Y.png": "FRA: CSA",
    "LSE-0Y3K.png": "FRA: 3EC",
    "LSE-0Y3M.png": "US: PRTA",
    "LSE-0Y4Q.png": "FRA: WTY",
    "LSE-0Y5C.png": "FRA: 60A",
    "LSE-0Y5E.png": "US: PRGO",
    "LSE-0Y6X.png": "FRA: 2M6",
    "LSE-0Y7S.png": "FRA: TYIA",
    "LSE-0YB1.png": "US: HUYA",
    "LSE-0YI6.png": "US: ALLT",
    "LSE-0YSU.png": "LSE: 0YSV US: EPIAF EPOAY",
    "LSE-0YTR.png": "FRA: 2WY US: WH",
    "LSE-0YXG.png": "FRA: 1YD",
    "LSE-0Z0F.png": "US: ICHR",
    "LSE-0Z1Q.png": "US: MANU",
    "LSE-0Z1W.png": "US: KKR-PD",
    "LSE-0Z62.png": "FRA: DP5",
    "LSE-0ZFN.png": "US: SONO",
    "LSE-0ZNF.png": "US: TBCH",
    "LSE-0ZQ7.png": "FRA: INS",
    "LSE-39IB.png": "US: LPL",
    "LSE-49GP.png": "LSE: 50GP CRDA US: COIHY",
    "LSE-4BB.png": "FRA: 88Q",
    "LSE-53GW.png": "LSE: FSTA",
    "LSE-72HN.png": "LSE: MRCH",
    "LSE-88E.png": "ASX: 88E",
    "LSE-AAEV.png": "LSE: AATG CRWC CRWN",
    "LSE-AAF.png": "LSE: AMC",
    "LSE-AAU.png": "ASX: AA2",
    "LSE-ABF.png": "US: ASBFY",
    "LSE-ADM.png": "FRA: FLN US: AMIGY",
    "LSE-AERI.png": "LSE: AERS",
    "LSE-AGT.png": "LSE: AJOT",
    "LSE-AGVI.png": "LSE: AGZI",
    "LSE-AIBG.png": "US: AIBGY",
    "LSE-AIPG.png": `AMS: BSWH
FRA: 8RMY
A1P0 ASWC ASWD ASWH
C47B
DRAM DRON
EMQQ EUVL
FCO2
JMLP JURU JURY
LFEP
ODUS ODUT OTUS OTUT
RM3H RM8U
T3KE
UK1T
YCHP
ZSG0
LSE: AIPO ARMY
CATB CHPP CHPY CO2 CO2P CO2U COPP CPPR
DR4M DRAM DRN DRON
EMQP EMQQ ESGO ESGP
FEP
GEP
ILS ITEK ITEP
JURP JURY
LYT3 LYTE
MEXP MEXS MMLP
NATO NATP NAVY
PMLP
RMAP RMAU
UKIG UKIT
PAR: AIPO ARMI ARMY
CATB CHPY CO2 COPR
DRAM DRON
EMQQ ESGO
ITEK
JURY
LYTE
MMLP
NATO
OBUS
RMAU RMEH
UKIT`,
    "LSE-ALL.png": "ASX: A11",
    "LSE-AML.png": "FRA: A5SA",
    "LSE-ANTO.png": "FRA: FG1 US: ANFGF",
    "LSE-AO..png": "LSE: AO",
    "LSE-ARBB.png": "LSE: ARBN",
    "LSE-ATR.png": "LSE: GRIO INOV SBO SBSI SCF SCP SDP SJG SOI SREI",
    "LSE-AURA.png": "ASX: AEE",
    "LSE-AUTO.png": "US: ATDRY",
    "LSE-AV.png": "FRA: GU81 US: AVVIY",
    "LSE-AXS.png": "AMS: AXS",
    "LSE-BA.png": "FRA: BSP US: BAESF BAESY",
    "LSE-BAB.png": "FRA: BW3 US: BCKIY",
    "LSE-BARC.png": "FRA: BCY BQGE US: ATMP BCLYF DJP VXX VXZ",
    "LSE-BASC.png": "US: BAFE BAIV BASG BASV",
    "LSE-BBY.png": "US: BLFBY",
    "LSE-BGCG.png": "LSE: BGEU BGFD BGS BGUK MNTN MNTS SAIN USA US: BGGG BGIA",
    "LSE-BHMG.png": "LSE: BHMU",
    "LSE-BKG.png": "US: BKGFY",
    "LSE-BKY.png": "ASX: BKY",
    "LSE-BMD.png": "LSE: BVT",
    "LSE-BME.png": "US: BMRRY",
    "LSE-BMT.png": "LSE: BMTO",
    "LSE-BNZL.png": "US: BZLFY",
    "LSE-BPCP.png": "LSE: BPCR",
    "LSE-BRBY.png": "US: BURBY",
    "LSE-BRIK.png": "AMS: CYBR FOOD FRA: RCRS RIZD RIZF WRLD LSE: CYBP CYBR FOGB FOOD LIFE LVNG NFRA PAR: CYBR FOOD NFRA VITA",
    "LSE-BSC.png": "LSE: BSV",
    "LSE-BT-A.png": "FRA: BTQ",
    "LSE-BUR.png": "US: BUR",
    "LSE-BUT.png": "LSE: 44GL",
    "LSE-BVS.png": "ASX: BVS",
    "LSE-CCP.png": "LSE: CCPA CCPC",
    "LSE-CGEO.png": "US: GRGCF",
    "LSE-CHAR.png": "ASX: CC9",
    "LSE-CHI.png": "LSE: CHIB CMPG CMPI CTPE CTUK",
    "LSE-CLA.png": "ASX: CLA",
    "LSE-CLIG.png": "LSE: CTY",
    "LSE-CMCL.png": "US: CMCL",
    "LSE-CNA.png": "FRA: CENB US: CPYYY",
    "LSE-CPG.png": "FRA: 91D US: CMPGF CMPGY COMP",
    "LSE-CTEC.png": "US: CNVVY",
    "LSE-CVCE.png": "LSE: CVCG",
    "LSE-CWR.png": "FRA: CFJA",
    "LSE-CYKL.png": "US: DFDV",
    "LSE-CYN.png": "LSE: NCYF",
    "LSE-DCH.png": "US: DCH",
    "LSE-DEC.png": "US: DEC",
    "LSE-DGE.png": "FRA: GUI LSE: DGED US: DEO",
    "LSE-DOM.png": "FRA: EZV LSE: DPP",
    "LSE-DPLM.png": "US: DPMAY",
    "LSE-DRX.png": "US: DRXGY",
    "LSE-EDIN.png": "LSE: EWI",
    "LSE-EDV.png": "FRA: 6E2 US: EDVMF",
    "LSE-EGL.png": "US: TBLU TCAI TMLP TNGY TPYP TPZ TYG",
    "LSE-EGY.png": "US: EGY",
    "LSE-EJFI.png": "LSE: EJFZ",
    "LSE-EMG.png": "US: MHY",
    "LSE-EMH.png": "ASX: EMH",
    "LSE-ENOG.png": "FRA: 1YE",
    "LSE-ENSI.png": "US: ENSIF",
    "LSE-ENT.png": "US: GMVHF GMVHY",
    "LSE-ESCT.png": "FRA: J5E1 JCEU JCL0 JHES TCRS THFE LSE: HHI J501 J5G1 JAAA JAAT JCLG JCLS JCLU LWI PAR: J5E1 JCEU JCL0 JHES US: JA JAAA JAADF JAAHF JABS JBBB JELM JEMB JHAI JIII JMBLF JMBS JSI JSMD JSML VNLA",
    "LSE-EXPN.png": "US: EXPGY",
    "LSE-EZJ.png": "FRA: EJT1",
    "LSE-FAIR.png": "FRA: LAAA LSE: AAAG FAAA",
    "LSE-FAS.png": `ASX: FASI FEMX
FRA: FBIE FBTC FEIA FEPX FEUI FEUQ FEUR FFGC FFGE FFLC FGEA FGEQ FGEU FGLR FJPR FRPG FSCE FSCI FSCM FUSA FUSD FUSE FUSR FUSU FYEM FYEQ FYER
LSE: FBIE FCSS FEIP FEMD FEME FEMI FEML FEMP FEMQ FEMR FEMS FEQD FEUI FEUR FEV FFLC FFLP FGGG FGLR FGLS FGQD FGQI FGQP FHYG FJPR FJPS FPXR FPXS FRP2 FRPG FSMF FSMG FSMP FSV FUIP FUQA FUSA FUSD FUSI FUSR FUSS FYEP FYUP
PAR: FBIE FEIA FEME FEMI FEMR FEQD FEUI FEUR FFGC FFGE FFLC FGEA FGEU FGLR FGQI FJPR FPXR FSME FSMF FUSA FUSD FUSE FUSR FUSU
US: FAAA FBCG FBCV FBND FBOT FBTC FBUF FCLD FCLO FCOM FCOR FCPI FDCF FDEM FDEV FDHY FDIG FDIS FDLO FDMO FDRR FDTX FDVV FELC FELG FELV FEMR FENI FENY FESM FETH FFEM FFGX FFLC FFLG FFSM FFUT FHEQ FHLC FIDI FIDU FIGB FIMU FINA FIVA FLDB FLDR FLRG FLTB FMAG FMAT FMDE FMUB FMUN FNCL FPFD FQAL FREI FREL FRNW FSEC FSMD FSOL FSTA FSTB FSYD FTBD FTEC FUTY FVAL FYEE
ONEQ`,
    "LSE-FRES.png": "US: FNLPF",
    "LSE-FRMI.png": "FRA: H3V US: FRMI",
    "LSE-FSFL.png": "LSE: FTF FTV FWT",
    "LSE-FTC.png": "US: FLTCF",
    "LSE-GAW.png": "FRA: G7W",
    "LSE-GGP.png": "ASX: GGP US: GGPSF",
    "LSE-GHV1.png": "LSE: GHV2 MMIT",
    "LSE-GMET.png": "US: GMTL",
    "LSE-GOLB.png": "FRA: M9SA M9SD M9SV LSE: M9SV RICI",
    "LSE-GRG.png": "US: GGGSF",
    "LSE-GRID.png": "LSE: GV1A GV1O GV2A GV2O SEC",
    "LSE-GROW.png": "LSE: MVCT",
    "LSE-GRX.png": "ASX: GRX",
    "LSE-GSCT.png": "US: AAAC CCRP CRUX DIAL ECON EQIN HYSD INCO INEQ MUST NJNK RECS REGS REVS SBND SEMI STK XCEM",
    "LSE-GSK.png": "FRA: GS71 US: GLAXF GSK",
    "LSE-GTE.png": "US: GTE",
    "LSE-HAN.png": "LSE: HANA",
    "LSE-HBR.png": "FRA: PQQ0 US: HBRIY",
    "LSE-HKLD.png": "US: HNGKY",
    "LSE-HLMA.png": "US: HALMY HLMAF",
    "LSE-HLN.png": "FRA: H6D0 US: HLNCF",
    "LSE-HOC.png": "FRA: H3M US: HCHDF",
    "LSE-HSBA.png": `FRA: H410 H411 H412 H414 H415 H416 H417 H41C H41D H41E H41F H41G H41H H41K H41Q H41S H41T H41V H41Y H41Z H4Z1 H4Z2 H4Z3 H4Z6 H4Z7 H4ZA H4ZE H4ZF H4ZJ H4ZK H4ZL H4ZN H4ZP H4ZT H4ZX H4ZY H4ZZ HBC1 HEUR HGGA HNSC HP8E HPAE HPAU HPAW
W450
XU8Z
LSE: H50A H50E H50G HAGG HAGS HBKS HBKU HCAD HCAN HCBG HCBU HCGB HCHA HCHS HEGB HEMA HEMC HEMV HESC HESS HEVS HGAD HGBP HGVU HIDD HIDR HIEM HIES HIEU HIJP HIJS HIPS HIUA HIUS HIWO HIWS HJGB HKOD HKOR HMAD HMAF HMCA HMCD HMCH HMCT HMCX HMEA HMEF HMEM HMES HMEU HMJD HMJP HMUD HMUS HMWA HMWD HMWO HMWS HMXA HMXD HMXJ HMXS HNCS HNCT HNSC HNSS HPAE HPAO HPAS HPAU HPAW HPEF HPEM HPNA HPNS HPRA HPRD HPRO HPRS HQED HQEM HQES HQIE HQIW HQUD HQUS HQWA HQWD HQWS HSAS HSAX HSDD HSDS HSDU HSEF HSEM HSJA HSJD HSJP HSJS HSMD HSMS HSPA HSPD HSPS HSPX HSSU HSTC HSTE HSUD HSUS HSWD HSWO HSXD HSXE HSXJ HSXU HTWD HTWN HUKX HWDA HWSC HWSS HWVL HWVS HWWA HWWD HWWS
PAR: 50E
CNY
H13E H50A H50E HAGG HBKS HCAN HCHA HECB HEGB HEMA HEU HEUR HGVU HHH HIDD HIES HIJS HIPS HIUS HIWS HKOR HMCA HMCH HMEM HMES HMEU HMJD HMWA HMWD HMXJ HNSC HPAE HPAW HPNA HPRD HQIW HQUS HQWA HSEM HSGE HSJA HSJD HSPA HSPD HSTE HSUD HSWD HSXD HTWN HWDE HWSS HWVL
MJP MUS
UKX
WRD
US: HBCYF`,
    "LSE-HVPD.png": "LSE: HVPE",
    "LSE-HVT.png": "LSE: HVTA",
    "LSE-HYG.png": "LSE: SVCT",
    "LSE-IAG.png": "FRA: INR US: ICAGY",
    "LSE-ICGT.png": "LSE: LBOW",
    "LSE-IHG.png": "FRA: IC1H US: ICHGF",
    "LSE-III.png": "US: TGOPF TGOPY",
    "LSE-IMB.png": "FRA: ITB US: IMBBF IMBBY",
    "LSE-IMI.png": "US: IMIUY",
    "LSE-INF.png": "US: IFJPY",
    "LSE-IPC.png": "FRA: INP US: IP",
    "LSE-IPO.png": "FRA: IOOA",
    "LSE-IPX.png": "US: BLDX",
    "LSE-ITH.png": "FRA: XE3",
    "LSE-ITM.png": "FRA: IJ8",
    "LSE-ITRK.png": "US: IKTSF IKTSY",
    "LSE-ITV.png": "US: ITVPY",
    "LSE-JAGI.png": `ASX: JEME JEPI JPEQ JREG JRHG JVLU
FRA: BBLL BBUS
JA13 JAGA JAGE JAUS JEBE JEEA JEEG JEEM JEEP JEGA JEGS JEIA JEIG JEIP JEQA JEQP JER5 JEST JEUG JEUR JEYH JGHY JGIE JGOV JGPD JGPI JGSC JGSD JGSV JGVE JGVL JIPD JJEH JJEJ JLOC JLOD JMBA JMBE JMES JPAE JPAS JPBM JPCT JPEC JPGL JPGR JPPA JPPS JPSC JPUA JPUY JPVA JREA JREB JRED JREE JREG JREI JREJ JREM JREU JREW JREZ JRGD JRGE JRIN JRUB JRUD JRUE JRWA JRWU JSHE JSUE JUHE JUIE JYEH
T3MP
LSE: BB3M BBCS BBDS BBIL BBLL BBM3 BBSC BBSD BBSU BBUS
J13U J15R JAAG JAAV JAGA JAGP JAGU JAM JARA JARE JARU JAVA JCGI JCH JEAG JEAI JEAQ JEBU JEDT JEEG JEEP JEGA JEGI JEGP JEHY JEIA JEIP JEMA JEMI JEPE JEPG JEPI JEPQ JEQA JEQP JERA JERD JERE JEUG JFJ JG15 JGEP JGGG JGGI JGGV JGHY JGIG JGOR JGOV JGRE JGRO JGSA JGST JGVL JGYH JHYP JIGI JLDO JLOC JLOD JMAB JMBA JMGI JMRE JPAE JPAS JPBM JPCT JPGL JPHY JPLG JPMB JPSA JPST JPTC JPTS JPUY JPYH JPYU JR15 JRAE JRAW JRBE JRBU JRDE JRDG JRDM JRDU JREA JRED JREE JREG JREI JREJ JREM JREU JREZ JRGD JRGP JRIE JRIN JRJE JRMD JRNI JRUB JRUD JRUW JRWU JRZE JSEG JSEM JSET JSEU JSGD JSGE JSME JSUE JU13 JUEG JUES JUGI JUHG JUKC JUKE JURE JUSC JUSE
T3MP T3PM
PAR: BBIL BBSC BBUS
JAGA JAGE JAVA JEEA JEGA JEHY JEIA JEME JEPE JEPG JEPI JEPQ JEQA JEST JEUG JGEV JGHY JGIE JGOV JGPD JGRO JIPD JJEH JLOC JMBA JMBE JPAE JPCT JPEC JPGL JPHY JPMB JPSA JPST JR15 JRAW JREA JREB JREE JREG JREJ JREM JREU JREZ JRGE JRIN JRUB JRUE JSEG JSEM JSEU JSHE JU13 JUHE JUIE JUSE JYEH
TEMP
US: AMJB
BBAG BBAX BBCA BBCB BBEM BBEU BBHY BBIB BBIN BBJP BBLB BBMC BBRE BBSB BBSC BBUS
HELO HEQQ HOLA
JADE JALL JAVA JBND JCAL JEIAF JEMA JEPI JEPQ JFLI JFLX JGLO JGRO JIDE JIG JIRE JIREF JIVE JLVP JMEE JMHI JMMF JMOM JMSI JMTG JOYT JPEF JPEM JPEQF JPFP JPGEF JPGLF JPHY JPIE JPIN JPMB JPME JPMIF JPQAF JPRE JPRF JPSE JPST JPSV JPUAF JPUQF JPUS JQUA JSCP JTEK JTNY JUREF JUSA JUSE JVAL
LGDS LVDS
ROCQ ROCY
VYLD`,
    "LSE-JAR.png": "US: JARLF JMHLY",
    "LSE-JDG.png": "US: JSCIF",
    "LSE-JMAT.png": "US: JMPLY",
    "LSE-KGF.png": "FRA: KFI1 US: KGFHY",
    "LSE-KOS.png": "US: KOS",
    "LSE-KYGA.png": "US: KRYAY",
    "LSE-LAND.png": "US: LDSCY",
    "LSE-LGEN.png": `AMS: AUCO
BATT
COMF
ECOM
ISPY
LGAP LGEU LGGL LGJP LGUS
ROBO RTWO
FRA: BAT3 BATE BATF BATI
DEL2 DELF DELG DRGN
EMA5 EMAB EN4C ENDH ES6Y ETL2 ETLF ETLH ETLK ETLN ETLQ ETLR ETLS ETLX ETLZ
FINZ
GERD GKMA
HTMW
IROB
K0MR
LDGL LGGA LGGE LGGM LGI LION
MANU
RENW
SNP1 SNPE
TIGR TOPB
USAB USPY
WTWE
XBHE XEXA XML4 XMLC XMLD XMLH
LSE: AIAG AIAI ASPY AUCO AUCP
BATG BATT BCOG BCOM
CMFP CMNG COMF COMN
DEL2 DL2P DOCG DOCT DRGG DRGN
ECGD ECGH ECOG ECOM EMD5 EMDG EMUG EMUS ENCG ENCO ESPY
GBP5 GBPC GEDE GERD GLGG GLUG
HTWG HTWO
ISPY
LAB2 LABL LDAG LDAP LDEG LDEM LDEU LDGG LDGL LDME LDUK LGAG LGAP LGEG LGEU LGGG LGGL LGJG LGJP LGUG LGUK LGUS LIOG LION LUK2
REAG RENG RENW RIAG RIAP RIEE RIEG RIEM RIEU RIUG RIUS ROBE ROBG ROBO RTWO RTWP
SP1 SP1E SP1G SPEG
TIGG TIGR
UKG5 USDC USDG USPY
XAGZ
PAR: AIAI AUCO
BATT
COMF COMN
DEL2 DOCT DRGN
ECOM EMD5 EMGH EMMH EMUS ENCO ESPY
GEDE GERD GLUG
HTWO
ISPY
LABL LDAP LDEU LDGL LGAP LGEU LGGL LGJP LGUS LION
RENW RIEM RIEU RIUS ROBO RTWO
SP1 SP1E
TIGR
USDC
XBHE
US: LGGNY`,
    "LSE-LLOY.png": "FRA: LLD LSE: CAGP LLPC LLPD",
    "LSE-LSE.png": "FRA: LS4C LSE: LSEG US: LDNXF LSEGY",
    "LSE-LTHM.png": "LSE: LTHP",
    "LSE-MAV4.png": "LSE: MIG1 MIG3 MIG5",
    "LSE-MCTP.png": "FRA: ASWF PAR: MCT",
    "LSE-MICC.png": "AMS: MICC US: MICC",
    "LSE-MIGO.png": "LSE: PMI",
    "LSE-MKS.png": "US: MAKSY",
    "LSE-MNG.png": "FRA: 7MP",
    "LSE-MRO.png": "FRA: 27M US: MLSPF MROSY",
    "LSE-MTE.png": "LSE: MTU",
    "LSE-MTLN.png": "FRA: X4Z",
    "LSE-MVI.png": "LSE: MVIR MVR2",
    "LSE-NBPE.png": "LSE: NBPU",
    "LSE-NCYT.png": "PAR: ALNOV",
    "LSE-NFM.png": "ASX: NFM",
    "LSE-NG.png": "FRA: NNGF US: NGG NGGTF",
    "LSE-NTN.png": "LSE: NTV NVT",
    "LSE-NWG.png": "FRA: RYSD US: NWG RBSPF",
    "LSE-OAP3.png": "LSE: OFG OOA OSEC OTV2",
    "LSE-OGN.png": "JSE: OEL",
    "LSE-ONT.png": "FRA: 4R0",
    "LSE-OT1.png": "LSE: OT3 OT4 OXH",
    "LSE-PAC.png": "LSE: PHI",
    "LSE-PAIM.png": "LSE: PU13 PUAL",
    "LSE-PCFT.png": "LSE: PCGH",
    "LSE-PCT.png": "LSE: POLR",
    "LSE-PEB.png": "LSE: PEBB",
    "LSE-PGOO.png": "LSE: PVN",
    "LSE-PLSR.png": "US: PSRHF",
    "LSE-PNN.png": "US: PEGRY",
    "LSE-PPHC.png": "US: PPHC",
    "LSE-PRU.png": "FRA: PRU",
    "LSE-PSH.png": "LSE: PSHD US: PS PSUS",
    "LSE-PSN.png": "US: PSMMY",
    "LSE-PSON.png": "FRA: PES US: PSO",
    "LSE-RE..png": "LSE: RE RE-B",
    "LSE-RKT.png": "FRA: 3RB0 US: RBGLY RBGPF",
    "LSE-RM..png": "LSE: RM",
    "LSE-RNEP.png": "LSE: RNEW",
    "LSE-RPI.png": "FRA: 0IK",
    "LSE-RR.png": "FRA: RRU US: RYCEF RYCEY",
    "LSE-RSG.png": "ASX: RSG",
    "LSE-RTO.png": "FRA: RTO1 US: RTO",
    "LSE-RVRB.png": "LSE: RVRG",
    "LSE-SBRY.png": "US: JSAIY",
    "LSE-SDLF.png": "FRA: 1BF US: PNXGF",
    "LSE-SDR.png": "ASX: CORE GROW FRA: SACE SAHE SEIU SJEA LSE: SAEG SAGE SAT1 SECA SEUS SGIB SGIG SJEA SJPP SUIG SUSE SUSI PAR: SAGE SEUS SJEA US: SALI",
    "LSE-SEPL.png": "US: SEPLF",
    "LSE-SGE.png": "US: SGPYY",
    "LSE-SHEL.png": "AMS: SHELL FRA: R6C0 US: RYDAF",
    "LSE-SHIP.png": "LSE: SHPP",
    "LSE-SMIF.png": "LSE: TFIF",
    "LSE-SMIN.png": "US: SMGZY",
    "LSE-SN.png": "FRA: NPW1",
    "LSE-SPSY.png": "LSE: SPSC",
    "LSE-SPX.png": "US: SPXSF SPXSY",
    "LSE-SQZ.png": "LSE: SER SERN",
    "LSE-SSE.png": "FRA: SCT US: SSEZF SSEZY",
    "LSE-SSIC.png": "LSE: SSIT",
    "LSE-STAN.png": "FRA: STD LSE: STAB STAC US: SCBFF SCBFY",
    "LSE-SUNB.png": "FRA: C5X US: SUNB",
    "LSE-SVML.png": "ASX: SVM",
    "LSE-SVT.png": "US: STRNY",
    "LSE-SWC.png": "US: TSWCF",
    "LSE-TFG.png": "AMS: TFG LSE: TFGS US: TGONF",
    "LSE-THR.png": "ASX: THR",
    "LSE-TORG.png": "LSE: TORO",
    "LSE-TSCO.png": "FRA: TCO0 US: TSCDY",
    "LSE-TW.png": "US: TWODY",
    "LSE-UKOG.png": "LSE: UKEN",
    "LSE-USF.png": "LSE: USFP",
    "LSE-UTL.png": "LSE: UTLH UTLI",
    "LSE-UU.png": "US: UUGRY",
    "LSE-VANQ.png": "US: PROV",
    "LSE-VEID.png": "LSE: VEIL",
    "LSE-VINO.png": "ASX: VGN",
    "LSE-VLX.png": "FRA: 64K",
    "LSE-VP..png": "LSE: VP",
    "LSE-VTA.png": "LSE: VTAS",
    "LSE-VTY.png": "FRA: 44B",
    "LSE-VUL.png": "LSE: MOL",
    "LSE-WEIR.png": "US: WEGRY",
    "LSE-WISE.png": "US: WSE",
    "LSE-WNX.png": "ASX: WNX",
    "LSE-WPM.png": "FRA: SII",
    "LSE-WPP.png": "US: WPP",
    "LSE-YNGA.png": "LSE: YNGN",
    "LSE-YU..png": "LSE: YU",
    "LSE-ZEG.png": "FRA: 1ZG",
    "PAR-AI.png": "FRA: AIL US: AIQUF AIQUY",
    "PAR-ALO.png": "FRA: AOMD US: ALSMY",
    "PAR-AMUN.png": `AMS: 500E
EPRU
GLDU GOAI
JPXY
LCJP LJPN
MIVU
NAMU
U13C U500 UCEU USRI
FRA: 10AI 10AJ 10AL 18M1 18M2 18MF 18MK 18MM 18MN
540H 540J
6AQQ 6TVM
7USH
8OUV
9E0E
A4H7 A4H8 A4HC A4HD ACM9 ACU2 ACU7 ACUG AE50 AE5A AE5B AEHY AEMB AEMD AHYD AHYH AHYI AHYQ AHYR AHYS AHYW AHYX AHYZ AK8E AME6 AMEA AMEC AMED AMEE AMEI AMEL AMEM AMEQ AMES AMEV AMEW AMEX ANI ANSQ ASBD AUM5 AWOR
B500 B8TC B8TQ BCRB BCRP
C001 C003 C005 C006 C007 C024 C025 C026 C027 C030 C051 C099 CB3G CD91 CE8G CEU2 CEUE CEUG CEUH CG1G CMMF CN1G CSP5 CSP6 CSTA CTUS CTUT
D100 DECD DECR DFOP DJAD DJAM DRUP
E6BR E903 E907 E908 E909 E960 EABE EAH EBUY ECR1 ECR3 EDFS EGV1 EGV2 EGV3 EHF1 EHLT ELCR EMXC EMXU EPAZ EQAE EQAW EQAZ EQSP EQSU EUIN
F500 F50A F50B F701 F702 FDECD FF701 FF702 FLYY7 FNADQ FRNE FRNU FSRHE
GC40 GCRE GCRU GLDA GLUX GOAI GTSB GXUS
H1D5 HNDX
INDA INDU
J1GR JARI JNHD JP40 JUPI
KLMH KLMT KX1G
L4K3 L8I3 L8I7 LASI LASP LBNK LBRA LBRE LCHI LCUA LCUJ LCUK LCVB LDAX LEAD LEER LEMA LESA LESU LFOD LGQG LGQI LGQK LGQM LGWS LGWT LGWU LHKG LHTC LIGS LIRU LKOR LMVF LOGS LSMC LTCM LTUG LTUR LTVL LUTI LVWC LWCH LWCR LWCU LYBK LYEB LYM7 LYM8 LYM9 LYMD LYMH LYMS LYMZ LYOR LYP2 LYP5 LYP6 LYPD LYPE LYPG LYPS LYPU LYQ2 LYQ3 LYQ6 LYQ7 LYS4 LYS5 LYSX LYTR LYXA LYXC LYXD LYXE LYXI LYY0 LYY4 LYY5 LYY7 LYY8 LYYA LYYB LYYC LYYE
MD4X MDUC MDUS MIVA MIVB MJMT MSET MTDD MWHE MWOB MWOC MWOD MWOE MWOF MWOH MWOJ MWOK MWOL MWON MWOP MWOQ MWOS MWOT MWOU MWOW MWOX MWRE MWSH
NADA NADQ NSDT
OIGS
PABV PABW PABX PR10 PR1C PR1E PR1G PR1H PR1J PR1P PR1R PR1T PR1Z PRAB PRAC PRAE PRAG PRAJ PRAM PRAP PRAR PRAZ
RS2K
SADA SADH SADM SADU SBIM SBIN SELD SOVE SRHE STXH
TCC4 TIUP TTPX
UCRH UCRP UFLT UINF USB7 USBD
V50A V50D VOOL VOOM VOON
WEBA WEBB WEBC WEBD WEBE WEBG WEBH WEBI WEBL WEBN WEBP WEBQ WEL0 WEL1 WEL3 WEL5 WEL7 WEL8 WEL9 WELA WELB WELD WELE WELF WELG WELH WELI WELJ WELK WELL WELN WELS WELU WELW WELX WELY WELZ WEXD WEXE WEXF WEXU WGDP WGE0 WGES WIDE WMFS WMMS WMMV WMSE WUSA
X014 X026 X1GD XAMB XMGA XMGU
ZPA5 ZPA6 ZPAB
LSE: 0ACV 0DW5 0E4Y 0E5P 0E76 0E78 0E79 0E7P 0E85 0HE5 0HH0 0MRB 0W73 0W76 0XA5 0XAA 0XCH 0XCR 0XDO
100D
500G 500U
AASG AASU ACW1 ACWL ACWU AEJ AEJL AEMD AEME AEMU AGHG ALAG ALAU ANXG ANXU APEX ASIU AUEG AUEM AUSA AUSG
BNKE
C024 C025 C027 C50U CACX CATP CB5 CBDU CE2D CEG2 CEU2 CEUR CG1 CH5 CI2U CJ1P CLMT CLMU CMU CNAA CNEG CNEU COMG COMU CP9G CP9U CRPX CS1 CSH2 CSHD CSWG CSWU CW8U
DAXX DEFE DEFS DIGE DJEU DTEC
E127 EART EAST EBUY ECRP ELCR ELLE EMXC EMXG EMXN EMXU EPAB EPRA EQSU ESDU ESGL ESRG ESRU
FEDF FEDG FINW FT1K
GAGG GAGU GCSG GGOV GHYA GHYU GIL5 GILI GILS GISG GIST GLDA GLDD GLFI GOVU GXUS
HLTW
INFG INFL INFU INRL INRU IQCT
JARI JPHU JPNU JPX4
KRW KRWL
L100 LAUU LCAL LCAS LCCG LCCN LCJD LCJG LCJP LCUK LEMA LEMB LEMD LEML LSPU LSPX LUXG LUXU
MEUD MEUH MEUS MFDD MFEX MIBX MIVO MOBI MSCU MSCW MSDU MSED MSET MSEU MSRU MTIX MTXX MWLD MWOT MWOZ MWRL MWRU
NADQ NASD NASL NRJC NRJL NRJU
PABG PACW PACX PAXG PAXJ PRAJ PRAM PRAN PRHG PRIC PRIE PRIG PRIJ PRIP PRIR PRIZ PRJU PRUC PRUK
RIOL RIOU RS2G RS2U
SADA SEMG SEMU SGQX SMTC SNP5 SNP6 SOVE SP4M SP5C SP5G SP5L
TIPA TIPG TIPH TIPU TNOW TPHU TPXU TURU
U10C U10G U127 U13G U37G U71G U71H UCRP UH10 UNIC US10 US13 US37 US71 USAD USAS USHY USIG USIX UTEC
WATC WATL WATU WEHG WESG WEXU WIDE WLDD WLDL WLDU WMAG WMMA WMSC WMVO WOR2 WRDS
XMGA
PAR: 100H
500 500H
A500 AAA13 AAA35 AASI ACWI AEEM AEJ AEMD AEME AEXX AFLE AFLT AFRN AGEB AHYE ALAT AM3A ANRJ ANX APEX APX ASI AUST AWAT
B500 BNK BNKE BRA BRES BSX BTP10 BTP13 BX4 BYBE
C1U C3M C40 C4D C50 C5E C6E CAC CACC CATH CB3 CBEF CC1 CC4 CD5 CD8 CD9 CE8 CEC CEM CEU CEU2 CG1 CG9 CHIP CI2 CINA CJ1 CL2 CLEM CLIM CLWD CM9 CMU CMUD CN1 CNAA CNB CNEG CODW COMH COMO COSE COSW CP9 CRP CRPE CS1 CS9 CSH CSH2 CSW CU2 CU2U CU9 CV9 CW8 CWE
DAX DAXLEV DAXX DCAM DEFS DISW DJE DJLEV DSP5
E127 EBBB EBUY ECR1 ECRP ECRP3 EDSRI EESG EGOV EGRI ELCR EM1015 EM13 EM15 EM35 EM57 EM710 EMAAA EMBHI EMESG EMI EMKT EMKTB EMSRI EMU EMXC EMXU ENER ENERW ENRG EPAB EPRA EPRE ERTH ESGE ESGH ESGUSA ESGWO EST ETFCOR ETFCRP ETFEU ETFEZ ETFGG ETFGLO ETFGOV ETFJAP ETFMIB ETFUSA ETFUSC EUDIV EUSC EUSRI EWLD
FEDF FINSW FMI FOO FTS100
GAGG GAGH GAHU GASR GASRI GGOV GHYE GHYEH GILI GILS GISE GIST GLDM GLFI GLHL GLIT GLUX GOAI GOLD GOVG GOVH GPEA GRC GRE GWT
HFRN HK HLT HLTW HY HYC HYCC HYS
IND INDEP INDG INDGW INDI INDO INDW INFH INFL INFU INR INS ISRA ISRC ISRG ISRM ISRU ISUH ITAMID
JPHE JPN JPNH JPNK JPNY JPX4 JPXH
KOR KRW
L100 LAFRI LCAS LCCN LCJP LEM LEMA LEONIA LEVMIB LQQ LUSA LVC LVD LVE LVO LWCE LWCR LWLD
MA13 MA35 MAA MATW MB28 MCEU MDX MEU MEUD MFDD MFE MFEC MFED MGT MIB MIBA MIVU MMS MSE MSET MTA MTB MTC MTD MTE MTF MTH MTI MTIG MWO MWOQ MWOS MWRD MWSH
NDXH NRAM NRGW NRJ NRJC NSDT
OBLI
P500H PAASI PABEZ PABH PABU PABUS PABW PABWD PABZ PAEEM PALAT PANX PASI PCEU PDJE PE500 PEMS PLEM PNAS PRAC PRAJ PSP5 PSPH PTPXE PTPXH PUST
QCEU
REWLD RIO RS2K
S500 S500H SADU SCITY SEL SGQI SHC SMART SMARTU SP5 SP5C SP5H SPHC SPX SPX2S SPXH STAW
TELE TELEW TELW TIPE TIPU TNO TNOW TPXE TPXH TPXY TRV TRVL TUR
U10H U13H U710H UBBB UCRP UESG UNIC US1 US10 US10C US13 US37 US37C US7 USA USAL USAS USFRN USHY USIG USRI USRIH UST USTH USVE USYH UTI UTIW
VAL VCEU
WAT WATC WEBH WEBN WELE WESE WIDE WLD WLDC WLDH WLDHC WLSC WOLD WSRI
X13G X1G XBRMIB XMGA
YIEL
US: AINDF AMCBF`,
    "PAR-ATO.png": "FRA: AXI1",
    "PAR-BN.png": "FRA: BSN US: DANOY GPDNF",
    "PAR-BNP.png": `FRA: 9W1
AGYT AGYU AHYT AHYU AICT AICU AIME AIPE AIPT AIPU AIUT AIUU ANAU ANAV ASHT ASHU ASR3 ASR5 ASRC ASRD ASRE ASRF ASRI ASRQ ASRR ASRT ASRW ASRX ASRY AWDE AWDT AWDU
BJL6 BJL8 BJL9 BJLB BJLE BJLF BJLG BJLI BJLJ BJLM BJLN BJLS BJLU BJLX BNP
EDE0 EDE2 EDEA EDEC EDED EDEE EDEG EDEJ EDEL EDEM EDEN EDEP EDEQ EDEU EDEW EDEX EDEY EDEZ EEA3 EEAA EEAB EEAE EEAG EEAK EEAM EEAT EEAU EEAV EEAY EEPG EESM EEUX EJAH EJAP EKLD EKUS EMEC EMEH EMKX EMUS EMUX EMWE ENOA ESA7 ESAA ESAC ESAD ESAE ESAG ESAM ESAN ESAP ESAS ESEA ESEE ESEH ETBB ETDD ETSA ETSZ EWRD
IM2A IN0A IN0B
JBEM JSRI
LCEU LM9A LM9C LM9D LM9E LM9F LOWD
PAC
VALU VLEU
WROT
XEYX XU61 XU6C
ZSRI ZSRM ZSRN
LSE: 0E5A 0E5E 0E6H 0HGS 0W9D 0XC8 0XC9 0XDX 0XE1
ACE2 ACED AEUR AJAS ALGB ALLC ANAG ANAU AUSS
BRGB BRIU
CSGB CSHE
EBGB EEGB EEMK EEMU EEUE EGBD EJAG EKGB EMBI EMWE ENAM ENGU EPEJ EPGB EUZG EUZU EXCG EXCU
GLBG GLBU GOV1 GRCT GRGB GUAR GUAU GUGB
INGB
LCEU LCGB
MUGB
PAAC PAGB
S5GB SPTD SPTG SPTR SPUS SRC7 SRUC
UAGB UCGB UEFG USCB
WETF WETG WMGB WMTE WSGB WXUG
PAR: ACE32 ACES AEMUS AEUSE AGES AHYU AICU AIME AIPE AIPU AIUU AJASE AJASR ALLCE ANAE ANAU ASRD AUSSD AUSSE AWDSE AWDSH AWDSR AWDU
BFRM BLUE BSRIC
CASHE CHINE
E40 ECN EDEU EEA EEE EEMK EEMU EENG EESM EEUE EISR EJAH EJAP EKLD EKLDC EKUS EMBH EMBI EMEH EMIS EMWD EMWE ENAM ENG ENGUS EPEJ ESD ESDD ESE ESEE ESEH ETBB ETDD ETZ ETZD EUZON EVAE EVOE EWRD
FOLOW FUJI
GEMU GEU3C GOV10 GREAL GSCU GUARD
HYSRI
JBEM
LCEU LCWLD
MUSRI
OCEAN OVNI
PRINT
REUSE
SEUCB SEUGB SPEEU SPEUH SPEUS SPTRE SPTRH SRI3C SRIC SRIC3 SRIC5 SRIC6 SRICD SRIE SRIEC SRIJ SRIUC
UEFA USCBC USSM
WEMT2 WEMTE WEMTH WETFE WEWEU
US: BNPQF BNPQY`,
    "PAR-BVI.png": "US: BVVBY",
    "PAR-CA.png": "FRA: CAR US: CRERF CRRFY",
    "PAR-CAP.png": "FRA: CGM US: CAPMF CGEMY",
    "PAR-CM5E.png": "PAR: CMSP",
    "PAR-CS.png": "FRA: AXA US: AXAHF AXAHY",
    "PAR-DG.png": "FRA: SQU US: VCISF VCISY",
    "PAR-DSY.png": "FRA: DSYA US: DASTF DASTY",
    "PAR-DXEU.png": "PAR: DXEZ DXG10 DXG3 DXG5 DXUS DXUSH DXWO",
    "PAR-EDEN.png": "FRA: QSV US: EDNMY",
    "PAR-EL.png": "FRA: ESL US: ESLOF ESLOY",
    "PAR-EN.png": "FRA: BYG US: BOUYY",
    "PAR-ENGI.png": "FRA: GZF US: ENGIY ENGQF",
    "PAR-ERF.png": "FRA: ESF0 US: ERFSF",
    "PAR-GLE.png": "FRA: SGE PAR: DAX3L GOL3L MIB3L SX5E3L US: SCGLF SCGLY",
    "PAR-HO.png": "FRA: CSF US: THLEF THLLY",
    "PAR-KER.png": "FRA: PPX US: PPRUF PPRUY",
    "PAR-LR.png": "FRA: LRC US: LGRDY LGRVF",
    "PAR-MC.png": "FRA: MOH US: LVMHF LVMUY",
    "PAR-ML.png": "FRA: MCHA US: MGDDY",
    "PAR-OFIEU.png": "PAR: OFIUS",
    "PAR-OR.png": "FRA: LOR US: LRLCF LRLCY",
    "PAR-ORA.png": "FRA: FTE US: FNCTF ORANY",
    "PAR-PUB.png": "FRA: PU4 US: PGPEF PUBGY",
    "PAR-RI.png": "FRA: PER US: PDRDF PRNDY",
    "PAR-RMS.png": "FRA: HMI US: HESAF HESAY",
    "PAR-SAF.png": "FRA: SEJ1 US: SAFRF SAFRY",
    "PAR-SGO.png": "FRA: GOB US: CODGF CODYY",
    "PAR-STLAP.png": "FRA: 8TI",
    "PAR-SU.png": "FRA: SND US: SBGSF SBGSY",
    "PAR-TEP.png": "FRA: RCF US: TLPFY",
    "PAR-URW.png": "FRA: 1BR1 US: URMCY",
    "PAR-VIE.png": "FRA: VVD US: VEOEF VEOEY",
    "PAR-VIV.png": "FRA: VVU",
    "US-AAAD.png": "US: APRP AUGP BUFP DECP FEBP JANP JULP JUNP MAYP MRCP NOVP OCTP PAAA PAB PBAP PBAU PBDE PBFB PBFR PBJA PBJL PBJN PBL PBMR PBMY PBNV PBOC PBQQ PBSE PCI PCL PCS PFRL PHYL PINC PJFG PJFV PJIO PMIO PQAP PQJA PQJL PQOC PSDM PSH PTRB PULS PUSH SDHY SEPP XCLO",
    "US-AACI.png": "US: XRPN",
    "US-AADR.png": "US: CWS DWAW DWUS GK HDGE MSOS MSOX PSIL QPX SURE VEGA",
    "US-AAEQ.png": "US: AAUA AAUB AAUD AAUS AAVM BOXX CAOS HIDE IMOM IVAL QMOM QVAL",
    "US-AAL.png": "FRA: A1G",
    "US-AAON.png": "FRA: AAO",
    "US-AAOX.png": "US: AAOZ APLX APLZ APPX ASTX AXTQ AXTX BEX BEZ CBRX CBRZ COHQ COHX CRDU CSEX CWVX GEVX IBX IREX IREZ LABX LITX LITZ MQQQ NBIZ NEBX NVDS NVTX ORCZ QBTX QNTU SARK SNDQ SNXX SPCG SPCM STXX TEMT TSLQ WDCX WULX XNDX",
    "US-AAPD.png": `LSE: 0I9L 0I9N 0I9S 0I9U 0IA2 0IAS 0IAU 0IAW 0IB6 0IB8 0IBL 0IBS
US: AAPU AMDD AMUU AMZD AMZU ANTD ANTO AVL AVS
BRKU BRZU
CHAU COM CSCL CURE CWEB
DFEN DPST DRIP DRN DRV DUSL DUST
EDC EDZ ELIL ERX ERY EURL
FAS FAZ FNGG
GGLL GGLS GUSH
HCMT HIBL HIBS
INDL
JDST JNUG
KORU
LABD LABU LINT LOFF
METD METU MIDU MRVU MSFD MSFU MUD MUU
NAIL NFXL NUGT NVDD NVDU
ORCS ORCU
PALD PALU PILL PLTD PLTU
QQQD QQQE QQQU
RETL
SHPU SKHL SOXL SOXS SPDN SPUU SPXL SPXS
TECL TECS TMF TMV TNA TSLL TSLS TSMX TSMZ TSXU TYD TZA
UGLD USLV UTSL
WEBL
YANG YINN`,
    "US-AAPL.png": "FRA: APC",
    "US-AAPR.png": `US: ACEI ACII AJAN AJUL AOCT APOC APRH APRJ
BALT BAPR BAUG BDEC BFEB BFRZ BJAN BJUL BJUN BMAR BMAY BNOV BOCT BSEP BSTP BUFB BUFF
DDFA DDFD DDFF DDFG DDFJ DDFL DDFM DDFN DDFO DDFS DDFY DDFZ DDNQ DDSQ DDTG DDTJ DDTL DDTN DDTO DDTS DDTY DDTZ
EALT EAPR EBUF EJAN EJUL EOCT EPRF
IAPR IAUG IBUF IDEC IFEB IFLR IJAN IJUL IJUN IMAR IMAY INOV IOCT ISEP
JAJL
KAPR KAUG KDEC KFEB KJAN KJUL KJUN KMAR KMAY KNOV KOCT KSEP
LOUP
NAPR NAUG NDEC NFEB NJAN NJUL NJUN NMAR NMAY NNOV NOCT NSEP
PAPR PAUG PDEC PFEB PJAN PJUL PJUN PMAR PMAY PNOV POCT PSEP PSTP
QBUF QFLR QTJA
RBUF RFLR
SFLR
TJAN TJUL
UAPR UAUG UDEC UFEB UJAN UJUL UJUN UMAR UMAY UNOV UOCT USEP
XBAP XBFR XBJA XBJL XBOC XDQQ XDSQ XTJA XUSP
ZALT ZAPR ZAUG ZDEK ZFEB ZJAN ZJUL ZJUN ZMAR ZMAY ZNOV ZOCT ZSEP`,
    "US-AAPX.png": "US: ASSX AXTU BMNU BTCL BTCZ CIFU CORD CRCD CRWU GMEU GOOX HYNX MSTU MSTZ NFLU NVDQ NVDX RAMZ RBLU ROBN SNDU SNOU SPAX TSLT TSLZ",
    "US-AB.png": "US: AFB AWF BUFC BUFI BUFM CAM CORB CPLS DIVA EMOP EYEG FWD HIDV HYFI ILOW LOWV LRGC NYM RADD SDFI SYFI TAFI TAFL TAFM XCHG YEAR",
    "US-ABBV.png": "FRA: 4AB",
    "US-ABFL.png": "US: ABX",
    "US-ABI.png": "US: CDC CDL CFA CFO CSB GFLW GLOW GRIN IFLO MODL SFLO UBND UCRD UEVM UITB UIVM ULVM USTB USVM VFLO VMHY VSDA VSMV",
    "US-ABIG.png": "US: AMID",
    "US-ABND.png": "US: ACLC ACMG ACSG AHYB CATF FDG FLV FUSI KORP QGRO QINT SDSI TAXF VALQ",
    "US-ABR.png": "US: ABR-PD ABR-PE ABR-PF",
    "US-ABUF.png": "US: ACIO ADME APRB DEFR DRSK DUBS IDUB JANB JUCY JULB OCDB OCTB UPSD",
    "US-ACCYY.png": "FRA: ACR PAR: AC ACMC",
    "US-ACGL.png": "US: ACGLN ACGLO",
    "US-ACGO.png": "US: ACIN ACIV ACVU DYNB HCOP HCRB HDUS HEMI HFGO HFSI HINC HMOP HTAB HTRB ROAM RODM ROSC ROUS TRPA",
    "US-ACHC.png": "FRA: 7RA",
    "US-ACHR.png": "FRA: A1C0",
    "US-ACKY.png": "US: DRKY POW SIOO",
    "US-ACLLY.png": "FRA: ZH2",
    "US-ACLO.png": "US: AIFD FIXT FLXR GRW HYBX IGCB MUSE PWRD SLNZ TIZE VOTE",
    "US-ACLS.png": "FRA: XXA1",
    "US-ACMR.png": "FRA: 813",
    "US-ACP.png": "FRA: ARAW ARAX R8T R8TA LSE: 0IEE AAIF AAS ABDN AEI ANII API ARAW AREG ASL ASLI AUSC CBA NAIT PPET US: ACP-PA AGD AGEM AMUN AOD ASCI ASGI AWP BCD BCI FAX GLTR HQH HQL IFN PALL PPLT SGOL SIVR THQ THW",
    "US-ACRE.png": "US: ARDC",
    "US-ACSAY.png": "FRA: OCI1",
    "US-ACTS.png": "US: BRIB BRIF PRAY",
    "US-ACVT.png": "US: AVK",
    "US-ACWI.png": `AMS: 29ID
30ID 31ID 32ID
ACSW AGAC AGED AGGD AGGE AGGH AGUG AIAA AINF ASIG AXEE
BINC BLKC BLNT BLTN BRGV BRIC BTCN BTMA
CBE7 CBU7 CEMG CEML CEMU CEUU CGBI CITY CMEX CNDX CNYA CNYB COPM CPXJ CSCA CSJP CSPEH CSPX CSUK CSUS CSX5 CT2B CTEC CUEB CYBA CYBE CYBU CYUH
DCSH DFEU DGTL DHYD DHYE DI35 DJMC DJSC DTEH
ECAR EHYA EHYD EMEE EMIM EMME EMPA EMSA EPAD ERNE ESPX ESWP EUEA EUEE EUPB EWSA EWSD EWSP EXA1 EXCD EXCH EXS1 EXXY
FACT FTAE FTAW FXAC FXC
GLUH GOVT
H2OA HCEM HEAL HIGH HYCB HYDP HYLH
I500 I50D I50E IAEA IAEX IART IASP IB7A IBCI IBCX IBGL IBGM IBGS IBGX IBTS IBZL ICEH ICHD ICHN ICOV IDCB IDJG IDSE IDVA IDVY IEAC IEAG IEAU IEGA IEGE IEGY IEGZ IEMA IEMM IESE IEUX IFFF IFFI IFLX IFRB IFRE IG31 IG32 IG33 IG34 IGAE IGBG IGBY IGLE IGLU IGSG IJPA IJPE IJPN IKRA ILOC IMAE IMBE IMEU INAA INCU INFR INRA IOGP IPRA IPRP IPRV IRCP ISAE ISDA ISED ISFA ISOE ITKY ITWN IU28 IU29 IUES IUHE IUSA IUSP IUVE IWDA IWDD IWDE IWDP IWDS IWME IWQE IWRD IWVE IX5A
JGBD
LOCK LQDA LQDH LTAM
MAXS MPAB MSUD MTAV MUSD MVEA MVEW MVRS
N1UD NAQS NASQ NDIA NUUR
OM3M
PLAY
QANT QTOP
RBOE RU2K
S2P0 SAAI SAWI SDHY SEMD SEMI SGLU SJPD SJPE SKUK SMUA SP20 SP3C SRIL SSAC STAR STOR SUAU SUJD SUJP SUOA SUOD SUSM SUSW SUWU
THRW TI5A TPSA
UMDV UPAB US03 USDB USEB USEC USEE
WCDS WCMS WENS WFNS WHCA WHCS WINA WINC WINS WITS WOEE WPAB WPAD WQDA WXTE
XUSE
YCSH
ASX: AESG AGGG ALTB AUMF
BILL
EMXC
GLDN GLIN GLPR
IAA IACT IAF IBAL IBIT ICME ICOR IEM IESG IEU IGB IGRO IHCB IHD IHEB IHHY IHOO IHVV IHWL IJH IJP IJR IKO ILB ILC IOO IOZ ISEC ISO IUSG IVE IVV IWLD IXI IXJ IYLD IZZ
MVOL
WDMF WVOL
FRA: 29GI 2B70 2B76 2B77 2B78 2B79 2B7A 2B7B 2B7C 2B7D 2B7F 2B7J 2B7K 2B7S
30IG 31IG 32XG 33GI 34GI 35AI 36B1 36B3 36B4 36B5 36B6 36B7 36BA 36BB 36BE 36BZ 3SUD 3SUE 3SUR 3SUS
4BRZ
5J50 5MVL 5MVW 5UOA
84X0
AEGE AIAA AIFS APJX AYE2 AYEE AYEM AYEU AYEV AYEW AZEH
B29D B29I
CBU1 CBU2 CBU4 CBU5 CBU8 CBUA CBUC CBUE CBUF CBUG CBUH CBUI CBUJ CBUK CBUL CBUM CBUN CBUP CBUQ CBUS CBUT CBUV CBUW CBUX CBUY CEB1 CEB2 CEB3 CEB4 CEB7 CEBD CEBE CEBG CEBK CEBL CEBP CEBR CEBS CEBT CEBU CEBW CEBY CEBZ CEMA CEMB CEMD CEMF CEMG CEMH CEMI CEMJ CEMK CEML CEMM CEMN CEMQ CEMR CEMS CEMV
D26A DBUS DFCU DFNC
E0UA EBCA EDM2 EDM4 EDM6 EDMJ EDMU EDMW EFRB EFRN EFRW EGEE EH1Y EMND EMNE EMNJ EMNU EPSW ERNX ES50 ESIC ESIE ESIF ESIH ESIN ESIS ESIT EUCL EUEB EUED EUEE EUN0 EUN1 EUN2 EUN3 EUN4 EUN5 EUN6 EUN8 EUN9 EUNA EUNH EUNI EUNJ EUNK EUNL EUNM EUNN EUNR EUNS EUNT EUNU EUNW EUNX EUNY EUNZ EXH1 EXH2 EXH3 EXH4 EXH5 EXH7 EXH9 EXHA EXHB EXHC EXHD EXHE EXHF EXI1 EXI2 EXI3 EXI5 EXIA EXIC EXID EXIE EXS1 EXS2 EXS3 EXSA EXSB EXSC EXSD EXSE EXSG EXSH EXSI EXV1 EXV2 EXV3 EXV4 EXV5 EXV6 EXV7 EXV8 EXV9 EXVM EXW1 EXW3 EXX1 EXX5 EXX6 EXX7 EXXT EXXU EXXV EXXW EXXX EXXY EYBA
F2B78 F2B79 FCRN FIBCQ FIS3C FQDVK FSXRJ FTSS
GAT1 GRON
HQ5B HX60 HYLE HYPE
I28X I500 IART IB1T IB26 IB27 IB28 IB37 IBB1 IBC0 IBC2 IBC3 IBC4 IBC5 IBC6 IBC7 IBC9 IBCA IBCC IBCD IBCF IBCG IBCH IBCI IBCJ IBCK IBCL IBCM IBCN IBCQ IBCS IBCZ ICGA ICGB IE1A IE3E IEVD IEXA IFLX IG31 IG32 IG33 IG34 IG35 IG3A IGLD INCU IPRE IQQ0 IQQ4 IQQ5 IQQ6 IQQ7 IQQ9 IQQA IQQB IQQC IQQD IQQE IQQF IQQG IQQH IQQI IQQJ IQQK IQQL IQQM IQQN IQQP IQQQ IQQS IQQT IQQU IQQW IQQX IQQY IS02 IS04 IS05 IS06 IS07 IS0D IS0E IS0L IS0M IS0P IS0Q IS0R IS0S IS0X IS0Y IS0Z IS20 IS31 IS3B IS3C IS3F IS3G IS3H IS3J IS3K IS3L IS3M IS3N IS3Q IS3R IS3S IS3T IS3U IS3V IS3Z IS4S ISPA IU0E IU5C IUS2 IUS3 IUS4 IUS5 IUS6 IUS7 IUSA IUSB IUSC IUSD IUSG IUSK IUSL IUSM IUSN IUSP IUSQ IUSS IUST IUSU IUSV IUSZ IVOA IWLE IXUA
L0CK
MAGR MAXS MODR MVEA MVEE MVEW
NQSE
O4J0 O630 OM3F OM3L OM3M OM3X OM3Y OPEN
PPFB
Q8Y0 QDV5 QDV7 QDVA QDVB QDVC QDVD QDVE QDVF QDVG QDVH QDVI QDVK QDVL QDVP QDVQ QDVR QDVS QDVW QDVX QDVY QOMP
S6DW SEC0 SECA SECD SGAJ SGAS SLMA SLMB SLMC SLMD SLMG SLUS SNA2 SNAV SNAW SNAZ SODJ SP3C ST4R SUA0 SXR0 SXR1 SXR2 SXR4 SXR5 SXR6 SXR7 SXR8 SXRD SXRF SXRG SXRH SXRJ SXRL SXRM SXRP SXRQ SXRR SXRS SXRT SXRU SXRV SXRW SXRY SXRZ
T05A
U5MD UDHY UEEA UEEF UEEG UQAB USEE
WINC WOEE WPAB WXTE
YCSH
ZA30
LSE: 020Y 0A06 0A07 0A08 0A09 0A0A 0A0B 0A13 0A24 0A3D 0A3F 0A3G 0ACO 0E3R 0FLE 0GGH 0JDT 0JE1 0JER 0JEW 0JF2 0JF4 0JFD 0JFF 0JFH 0JFI 0JFK 0JFM 0JFT 0JFU 0JG6 0JG8 0JGB 0JGH 0JGK 0JGN 0JH3 0JH7 0JHN 0JHR 0JHS 0JHW 0JJ4 0JJC 0JJE 0JJJ 0JJP 0JK5 0JKC 0JKH 0JKV 0JLA 0JLK 0JLR 0JLU 0JLW 0JNB 0MK8 0MKJ 0MKK 0MLI 0MLZ 0MM7 0MNG 0MO3 0MO6 0MOA 0MOO 0MTV 0MTW 0MUL 0TPE 0U5S 0UCF 0VPP 0VPX 0VPY 0VQ1 0VQI 0VQL 0VRG 0VRH 0Y3F 0Y3O 0Y3P 0Y8Z
AEGG AGBP AGED AGES AGGG AGGU AIAA AINF AXEE
BLKC BNKS BRIC BTEC BTEE BTEK
CBE3 CBGA CBU0 CBU3 CBU7 CBUG CCAU CE01 CE31 CE71 CEA1 CEMA CEMG CEMX CES1 CEU1 CEUG CIND CJPU CMB1 CMX1 CMXC CNDX CNKY CNX1 CNYA CNYB COMM CORP CPJ1 CPXJ CRHG CRPA CRPS CRPU CS51 CSCA CSJP CSKR CSP1 CSPX CSUK CSUS CSX5 CT2B CTCE CU1 CU31 CU71 CUKS CUKX CUS1 CUSS CYGB
D26A D28A DBRC DCSH DFEU DFND DGIT DGTL DH2O DHYA DHYG DJMC DJSC DLTM DPYA DPYE DPYG DRDR DTLA DTLE
ECAR EDG2 EDMG EEDG EEDM EEDS EEJD EEJG EEUD EEWD EEWG EEXF EGDM EGLN EGMW EH1G EHYG EIMI EIMU EMBE EMCA EMCP EMCR EMEE EMES EMGA EMGU EMHG EMIM EMME EMMV EMSA EMUD EMUM EMUU EMV EMVL EQDS ERAN ERN1 ERNA ERND ERNE ERNS ERNU ES15 ESIC ESIE ESIF ESIH ESIN ESIS ESIT ESWP EUE EUEE EUMD EUN EUXS EWSP EWSX EXCS EYED
FLO5 FLOA FLOS FLOT FSEU FSWD FTAW FXC
GAAA GCAR GEDM GHYG GHYS GILE GILG GPSA GSPX
HDIQ HEAL HIGH HLQD HYEA HYGU HYLA HYLD HYLH HYSD HYUS
I500 I50D I50G IAAA IAEX IAPD IART IASH IASP IAUP IAUS IB01 IB1T IBCI IBCX IBGL IBGM IBGS IBGT IBGX IBGY IBTA IBTE IBTG IBTL IBTM IBTS IBTU IBZL ICBU ICDU ICOM ICSU ID26 ID27 ID28 ID29 ID30 ID31 ID32 ID33 ID34 IDAP IDAR IDBT IDBZ IDEM IDFF IDFX IDGA IDIN IDJG IDJP IDKO IDNA IDP6 IDPE IDTG IDTK IDTL IDTM IDTP IDTW IDUP IDUS IDVY IDWP IDWR IE15 IEAA IEAC IEAH IEBC IEDL IEDY IEEM IEEU IEFM IEFQ IEFS IEFV IEMA IEMB IEMD IEML IEMU IESG IESU IEUX IEVL IFFF IFSD IFSU IFSW IGBG IGBS IGEA IGHY IGIL IGL5 IGLA IGLG IGLH IGLN IGLO IGLS IGLT IGNC IGSD IGSG IGSU IGTA IGTM IGUS IGWD IH2O IHCU IHHG IHYA IHYE IHYG IHYU IIND IISU IITU IJPA IJPD IJPE IJPH IJPN IJPU IKOR IKSA IMBA IMBS IMEU IMGP IMIB IMSU IMV IMVU INAA INCU INFR INGH INRA INRG INXG IOGP IPDM IPLT IPOL IPRH IPRP IPRV IPXJ IRCP IRSA IS15 ISAC ISAD ISAG ISDE ISDU ISDW ISEU ISF ISFD ISFE ISFR ISFU ISJP ISLN ISP6 ISPE ISUS ISWD ISX5 ISXF ITKY ITPA ITPG ITPS ITWN IUAA IUAE IUAG IUCD IUCM IUCS IUES IUFS IUGA IUHC IUIS IUIT IUKD IUKP IUMF IUMO IUMS IUQA IUQD IUQF IUSA IUSE IUSF IUSP IUSU IUSZ IUUS IUVD IUVF IUVL IWDA IWDD IWDE IWDG IWDP IWDS IWFM IWFQ IWFS IWFV IWMO IWQU IWRD IWSZ IWVG IWVL IWVU
JGBG JGBH JPEA JPEE
LITM LOCK LQDA LQDE LQDH LQDS LQEE LQGH LTAM
MAGG MAMG MAXS METG MIDD MINE MINV MTAV MUSD MUSG MVEA MVEU MVEW MVOL MVUS
N100 NDIA
OMXS OPEN
PLAY
QANT QDIV
R1GB R1GR R1VG R1VL RBOD RBOT RBTX RISE ROLG ROLL RU2K
S2P0 SAAA SAEM SAEU SAGG SAJP SASU SAUM SAUS SAWD SAWG SDEU SDGH SDHA SDHB SDHG SDHY SDIA SDIG SDJP SDUE SDUS SDWD SE15 SEAG SEDM SEDY SEGA SEGM SEGP SEMA SEMB SEMI SEML SGEA SGIL SGJP SGLN SGLO SGSU SGWS SHLD SHLG SHYG SHYU SJPA SLXX SMBS SMEA SMUD SNGB SP20 SPAG SPDM SPGP SPLT SPMD SPMV SPOG SPOL SPXJ SRSA SSAC SSLN SUAG SUAS SUES SUJA SUJP SUOE SUOG SUOP SUSM SUSS SUSU SUSW SUUS SUWG SUWS SWDA
THRW TI5A TI5G TIP5 TP05
U03A UESD UIFS UKRE USEB USEE
WENS WHCA WIAU WINC WING WINU WITS WLDS WMVG WOEE WOOD WQDS WQDV WSML
XUSE
PAR: 26ID 28ID 29GA 29GI 29ID
30IA 30ID 30IG
4BRZ
ACSW AEGE AGED AGGH AIAA AINF AXEE
B26A B28A BAT1 BLTH
CEB7 CEBE CEUD CITY CLOR CMSE CNYB CNYE COPM CORP CRPA CSBGE3 CSBGE7 CSBGU3 CSBGU7 CSCA CSEMAS CSEMU CSEMUS CSJP CSKR CSMIB CSNDX CSNKY CSPXJ CSSPX CSSX5E CSUS CSUSS CYEA
DFEU DFND DGGE DGTL DI27 DI35 DJSC
EBCA ECAR EDME EHYA EIMI EJPY EMBE EMCR EMEE EMEG EMGA EMSA EMUL EMV ENMU ENWD ERNE ESEG ESWP EUCL EUE EUEB EUEE EUES EUN EWSP EXCH EXS1 EXSA EXSH EXSI EXVM EXX5 EXXY EYBA
FLOE FLTR FTEW FXC
GRON
HEAL HYEP HYLD
I500 IAPD IART IB1T IB26 IB27 IB28 IB37 IBCI IBCX IBE7 IBGL IBGM IBGS IBGX IBGY IBGZ IBTM IBTS IBZL ICOM ICOV IDVY IE3E IEAA IEAC IEAG IEBB IEEM IEGE IEGS IEMB IEMO IEQU IESE IESZ IEUX IEVL IEXF IFLX IFSE IFSW IG31 IG32 IG33 IG34 IG35 IGLT IH2O IHYE IHYG IHYU IITA IITB IJPE IJPN IMEU IMIB INAA INFR INRE INRG INXG IPAB ISAC ISAG ISF ISJP ITPD ITPS ITWN IU0E IU28 IU29 IUKD IUKP IUSA IUSE IUSP IVOA IWDE IWDP IWDS IWMO IWQE IWQU IWRD IWSZ IWVL IX28 IX29
LITM LOCK LQDE LTAM
MAGR MAXS METL MODR MTPI MUSA MVEU MVOL MVUS
NDIA
QTOP
RBOT RU2E
SAUA SAUS SAWD SDHY SE15 SECA SEGA SEMA SEME SEML SGLN SJPA SMEA SP20 SPDM SPEA SPJE SPLT SPXJ SRSA SSLN ST4R STAR STOR SUA0 SUAS SUJP SUOE SUSE SUSM SUSW SWDA SXRQ
THEW
USDB USEE USEH
WENE WHCS WINA WING WITS WMTS WOEE WOEH WPEA WPEE
XUSE
YCSH
US: AAXJ ACWV ACWX AGG AGGM AGZ AIA AIBF AINVF AOA AOK AOM AOR AQLT ARTY
BAI BALI BALQ BCLO BCYIF BDVL BDYN BEMB BFLX BGRN BIDD BILT BINC BITA BKF BKISF BLCR BLCV BLKIF BLKXF BNKSF BREM BRHY BRLN BRTR BTOT BYLD
CALI CEMB CETFF CGBLF CLOA CMBS CMDY CMF CNYA COMT CORO CPLCF CRBN CSHP CSTNL
DGRO DIVB DMAX DMXF DSI DVY DVYA DVYE DYNF
EAGG ECH ECNS EDEN EEM EEMA EEMS EEMV EFA EFAV EFG EFNL EFV EGUS EIDO EIRL EIS EMB EMGF EMHY EMSQF EMXC EMXF ENHV ENOR ENZL EPHE EPOL EPP EPU ESGD ESGE ESGU ESML ETHA ETHB EUFN EUHY EUSA EUSB EVUS EWA EWC EWD EWG EWH EWI EWJ EWJV EWK EWL EWM EWN EWO EWP EWQ EWS EWT EWU EWUS EWW EWY EWZ EWZS EXI EZA EZU
FALN FLOT FXI
GARP GGOV GHYG GLOF GMIX GMMF GNMA GOVT GOVZ GSG GVI
HAWX HDIQF HDV HEEM HEFA HEWJ HEZU HIMU HSCZ HYBB HYDB HYG HYGH HYGW HYXF
IAGG IAI IAINF IAK IALT IAT IAU IAUM IAUX IBAT IBB IBCA IBCB IBDS IBDT IBDU IBDV IBDW IBDX IBDY IBDZ IBGA IBGC IBGM IBHG IBHH IBHI IBHJ IBHK IBHL IBID IBIE IBIF IBIG IBIH IBII IBIJ IBIK IBIL IBIM IBIT IBLBF IBLC IBMP IBMQ IBMR IBMS IBMT IBMU IBMV IBMW IBMX IBNTF IBRHF IBTH IBTI IBTJ IBTK IBTL IBTM IBTO IBTP IBTQ IBTR ICBIF ICF ICGAF ICLN ICOP ICPI ICSH ICVT IDBCF IDBFF IDCIF IDEF IDETF IDEV IDGT IDMBF IDNA IDOWF IDRV IDSEF IDTCF IDTEF IDTSF IDU IDV IDYN IEDGF IEF IEFA IEI IEMBF IEMG IEMMF IEMXF IEO IEQWF IERNF IETC IEUR IEUS IEV IEZ IFGL IFHDF IFRA IGBH IGBSF IGE IGEB IGF IGIB IGLB IGLIF IGLUF IGM IGOV IGRO IGSB IGV IGVTF IHAK IHCNF IHE IHF IHHFF IHHSF IHI IHPCF IHPXF IHREF IHRMF IHRPF IHSFF IHSRF IHSXF IHSZF IHVPF IHYBF IIBDF IIPUF IIQPF IIREF IISBF IISGF IIVPF IIXFF IJH IJJ IJK IJR IJS IJT ILCG ILCV ILF ILTB IMATF IMBXF IMCB IMCG IMCV IMSBF IMSCF IMSEF IMSIF IMSXF IMTB IMTM INDA INDY INITF INMU INRO INTF IOGEF IOO IPAC IPLCF IQLT IQQ IQSHF IREMF IRESF IRGRF IRRRF IRSIF IRSLF IRTR ISACF ISAPF ISBNF ISCBF ISCF ISCG ISCMF ISCRF ISCV ISCXF ISDBF ISDDF ISDJF ISDMF ISEFF ISEJF ISEVF ISFLF ISGAF ISGDF ISGPF ISHBF ISHDF ISHFF ISHG ISHOF ISHRF ISHUF ISHVF ISHWF ISHYF ISIDF ISJMF ISJPF ISMCF ISMF ISMJF ISMMF ISMVF ISMWF ISPAF ISPHF ISPTF ISQWF ISRCF ISRHF ISRNF ISRPF ISRUF ISRVF ISRWF ISRZF ISSHF ISSIF ISSXF ISSZF ISTB ISTNF ISTXF ISUDF ISUPF ISUUF ISVAF ISVBF ISVDF ISVFF ISVIF ISVL ISVPF ISVQF ISVUF ISVVF ISVXF ISVYF ISXVF ISZXF ITA ITB ITBFF ITDB ITDC ITDD ITDE ITDF ITDG ITDH ITDI ITIPF ITOT ITPUF ITRBF ITRYF IUNSF IUQFF IUSB IUSG IUSIF IUSV IUVDF IVBUF IVE IVGAF IVIDF IVIVF IVLU IVSRF IVV IVVB IVVM IVVPF IVVVF IVVW IVW IWATF IWB IWC IWD IWF IWL IWM IWMW IWN IWO IWP IWR IWS IWV IWVUF IWX IWY IXC IXG IXJ IXLDF IXN IXP IXSRF IXUAF IXUS IYC IYE IYF IYG IYH IYJ IYK IYLD IYM IYR IYT IYW IYY IYZ IZIZF
JPXN JXI
KSA KWT KXI
LCTD LCTU LDEM LDRC LDRH LDRI LDRT LEMB LMUB LQD LQDB LQDH LQDI LQDW LRGF
MADE MAXJ MBB MBBA MCHI MEAR MEIEF MLRG MLRX MMAX MSML MTUM MUB MXI
NEAR NYF
OEF
PABD PABU PFF PHYMF PICK PMMF POWR
QAT QLTA QNXT QTOP QUAL
REET REM REZ RING RXI
SCJ SCZ SDG SECU SGOV SHV SHY SHYG SHYM SIZE SLQD SLV SLVP SMAX SMIN SMLF SMMD SMMV SOXX SRXIF STEN STIP SUB SUSA SUSB SUSC SUSL SVAL SYSB
TCHI TECB TEK TEND TENJ TENM TFLO THD THRO TIP TLH TLT TLTW TOK TOPC TOPT TUR
UAE UAOLF URTH USCL USHY USIG USLN USMV USRT USXF
VEGI VLUE
WOOD WSML
XJH XJR XMTIF XT XVV`,
    "US-ADAM.png": "US: ADAMH ADAML ADAMM ADAMN ADAMZ",
    "US-ADC.png": "US: ADC-PA",
    "US-ADI.png": "FRA: ANL LSE: 0HFN",
    "US-ADT.png": "FRA: 541",
    "US-ADTN.png": "FRA: QH9",
    "US-ADTTF.png": "US: ATEYY",
    "US-ADX.png": "US: PEO",
    "US-AEHR.png": "FRA: AYB",
    "US-AEIS.png": "FRA: AVX",
    "US-AEO.png": "FRA: AFG",
    "US-AER.png": "FRA: R1D",
    "US-AESI.png": "FRA: 1AST",
    "US-AESR.png": "US: AFIF",
    "US-AFIX.png": "US: AGRW AINP APLU ASCE ASLV AUSM EAD",
    "US-AFLYY.png": "FRA: AFR0 PAR: AF",
    "US-AFOS.png": "US: CTEF CTIF",
    "US-AFRM.png": "FRA: 78P",
    "US-AG.png": "FRA: FMV",
    "US-AGCO.png": "FRA: AGJ",
    "US-AGESY.png": "FRA: FO4N",
    "US-AGGA.png": "US: GQQQ ROE",
    "US-AGGH.png": "US: BUCK CCOM CDX CTA CTAP FOXY GAEM GMAC HARD HEQT HIGH KNRG MTBA NMB PFIX PINK QIS RFIX SBAR SBIL SDMF SPD SPUC SPYC SURI SVOL TUA TYA WLDR XV XXV YGLD",
    "US-AGGS.png": "US: ANTW EFFE EFFI GDIV HAPI HAPS HGER INFO MEDI OSEA SGRW SIHY WINN YLDS",
    "US-AGM.png": "US: AGM-A AGM-PD AGM-PE AGM-PF AGM-PG AGM-PH AGM-PI",
    "US-AGOX.png": "US: AMAX RHRX",
    "US-AHLT.png": "US: MGNR SIMI TLIE",
    "US-AHRT.png": "US: AHRT-PA",
    "US-AIAGY.png": "FRA: NDA",
    "US-AIO.png": "US: ASMF BBC BBP JOET KMID NCV NCV-PA NCZ NCZ-PA NFJ NFLT NIE PFFA SEIX UTES VABS VEMY VRTS VSHY ZDIS ZINN",
    "US-AIPI.png": "FRA: ASWK ASWL ASWM LSE: CEGI CEPG FEPG FEPI PAR: CEGI FEGI FEPI US: ATCL CEPI DRNZ FEPI NVII SSK",
    "US-AIPO.png": "US: ANEL AVGX AVXX BMNZ DAMD DRAL HIMZ IONX IONZ IRE IWMY JEDI LLYX LUNL MRNX MSTX MUZ NVOX OKLL ONDL ORCX PLTZ PUR QBTZ QLDY QPUX QQQT QQQY QTUM QTUP RGTX RGTZ RIOX RKLX SMCX SMCZ SMST SOFX SPCQ SPCU SPYT STXL UFOX USOY VSTL WDTE XMAG",
    "US-AIS.png": "FRA: YYYY LSE: YMAG YMAP PAR: YMAG US: AMDY AMZY APLY BIGY CHPY CONY CVNY FBY FIAT GDXY GOOY GPTY HOOY LFGY MARO MRNY MSFO MSTY NFLY NVDY PLTY SDTY SLTY SMCY SNOY SOXY TSLY TSMY ULTY WNTR XOMO XYZY YMAG YMAX YQQQ YSPC",
    "US-AIXI.png": "US: XIACY",
    "US-AKO-A.png": "US: AKO-B",
    "US-ALAB.png": "FRA: 64B",
    "US-ALAI.png": "US: ATFV CNEQ FRTY",
    "US-ALC.png": "FRA: 2U3",
    "US-ALGM.png": "FRA: 6V5",
    "US-ALIT.png": "FRA: A9L1",
    "US-ALKEF.png": "ASX: ALK",
    "US-ALKS.png": "FRA: 8AK",
    "US-ALLZ.png": "US: GROZ QUIZ SMIZ ZCAP ZECP",
    "US-ALM.png": "FRA: ALI1",
    "US-ALSN.png": "FRA: 1A7",
    "US-AMADF.png": "FRA: AI3A US: AMADY",
    "US-AMAT.png": "FRA: AP2",
    "US-AMC.png": "FRA: AH91",
    "US-AMD.png": "FRA: AMD",
    "US-AMKBY.png": "FRA: DP4A DP4B",
    "US-AMKR.png": "FRA: AMK",
    "US-AMVIF.png": "FRA: AMV0 US: AMVOY",
    "US-AMX.png": "US: AMXOF",
    "US-AMZA.png": "US: BNDS ICAP PFFR QVOL",
    "US-AN.png": "FRA: RWI",
    "US-ANGL.png": `AMS: NTM
TAT TCBT TDIV TDT TEET TGBT TOF TRET TSWE
VBTC VETH VSOL
ASX: 5GOV
ALFA
CETF CLNE CNEW
DFND
EBND EMKT ESGI ESPO
FLOT FSUB
GCAP GDX GMVW GOAT GPEQ GRNV
HLTH HVLU
IFRA
LEND
MHOT MOAT MONY MVA MVB MVE MVR MVS MVW
NUGG
PLUS
QHAL QHSM QSML QUAL
REIT RMBS
SUBD
TBIL
VBTC VLUE
XGOV
FRA: 2TCC 2TCD
DAVV DFEN
EM1A EM1C ESP0
G2X G2XJ GFEA GMVM
HDR0 HY3M
JEDI
NUKL
P1KA
QUTM
TCBT TDVX TGBT TRET TSWE
V0IH V3ET VBTC VDIV VETH VIGB VS0L VT0P VVGM VVMX VVSM
WMIN WMOT
LSE: 0LLB 0LLE 0LLF 0LLK 0LLN 0LLQ
ANGB
DAGB DAPP DFNG DFNS
EMGB EMLC ESGB ESPO
GDGB GDIG GDX GDXJ GFA GFGB GIGB GJGB GOAT GOGB
HDGB HDRO HYEM HYGB
JEDG JEDI
MOAT MOGB MOTU MOTV
NUCG NUCL
OIGB OIHV
PIKA PIKG
QNTG QNTM
REGB REMX
SMGB SMH
TDGB TDIV TDUK TDVX TEET TEGB TREG TRET TSGB TSWE
USFA
PAR: DAPP DFNS
EMLC ESPO
GDIG GDX GDXJ GFA GOAT
HDRO HYEM
JEDI
MOAT MOTU
NUCL
OIH OIHV
PIKA
QNTM
REMX
SMH
TDIV TDVX TEET TRET TSWE
USFA
VBTC VETH VSOL
US: AFK
BBH BIZD BUZZ
CBON CLOB CLOI CNXT CRAK
DAPP DURA
EINC EMBX EMLC ESPO ETHV EVX
FLTR
GDX GDXJ GLIN GPZ GRNB
HAP HODL HYD HYEM
IBOT IDX IHY ISRA ITM
JULV
LFEQ
MLN MOAT MOO MORT MOTI
NLR NODE
OIH OIHVF OUNZ
PFXF PIT PIVT PPH
RAAX RACK REMX RTH
SHYD SLX SMB SMH SMHX SMOG SMOT
TKCPF TRUC TRUD TRUT
URNCF
VANVF VBNB VGFAF VNCUF VNKAF VNM VVSMF
WARP
XMPT`,
    "US-ANGU.png": "FRA: BRGE BRGN DIVS DNGE LOVL QLYE QLYT QSME QSMG TRND TRNE LSE: DIVS DNGE LOVL QSME QSMG TRDN US: LEND QALT SEEM SEIE SEIM SEIQ SEIS SEIV SELV SEUS",
    "US-ANSS-2.png": `AMS: 3NVD 3TSL
5QQQ
GLDY
FRA: 3TSE
5MAG
NVI3
QQQ5
SOX4
YGLD
LSE: 3NVD 3NVE 3PLT 3SND 3TSE 3TSL
5QQE 5QQQ
AMD3
CODL
DRM3
ELON
GLDE GLDI
MAG5 MAG7 MST3 MSTS
NVD3
PLT3
QQQ5
SND3 SOX4 SOXL SOXS
TSL3
PAR: 3CON 3NVD 3TSL
5QQQ
CBR3
MAG7
SOXL
US: ADBG AEHG AMDG ANDD ANSS ANUU ARMG AVGG
BEG BMNG
CBRG CIEG COHH CRCG CRMG CRWG
FUTG
GLWG GOOL
HOOG HPEL HUTG
IREG
MUG
NBIG NETG NVDG NVDHF
OKTG
PANG
SKHX SKHZ SNDG SPCH SSPC STXU
TSLG TSMG
UNHG`,
    "US-ANYYY.png": "FRA: A441",
    "US-AOHY.png": "US: CARY MBS TRBF UYLD",
    "US-APCB.png": "US: APIE APMU APUE",
    "US-APG.png": "FRA: 4XY",
    "US-APLD.png": "FRA: FLH0",
    "US-APO.png": "FRA: N7I",
    "US-APRZ.png": "US: AUGZ DECZ FEBZ IDVZ JANZ JULZ JUNZ LRNZ MARZ MAYZ NOVZ OCTZ ONEZ PAYH PAYM PVEX QBER SEPZ",
    "US-AQLG.png": "US: FIFT HAWG LGH QQH",
    "US-ARCI.png": "US: NANO",
    "US-ARES.png": "FRA: 0QN US: ARES-PB",
    "US-ARGX.png": "FRA: 1AE US: ARGNF",
    "US-ARKAY.png": "PAR: AKE",
    "US-ARKB.png": "FRA: AAKG AAKI ARXK ARXX LSE: 0CQL 0CQM 0H7G ARCG ARCI ARCK ARCX ARKG ARKI ARKK ARKX PAR: ARKG ARKI ARKK ARKX US: ARKF ARKG ARKK ARKQ ARKW ARKX ARKY IZRL PRNT",
    "US-ARZGF.png": "FRA: ASG US: ARZGY",
    "US-ASAZF.png": "US: ASAZY",
    "US-ASB.png": "US: ASB-PE ASB-PF",
    "US-ASCCF.png": "US: ASCCY",
    "US-ASG.png": "US: USA",
    "US-ASIA.png": "US: EMSF MATW MEM MEMX MINV MKOR",
    "US-ASO.png": "FRA: 801",
    "US-ASST.png": "FRA: 1OQ0 US: BUXX DRLL FTWO SATA SATS SHOC STXD STXE STXF STXG STXK STXT STXV",
    "US-ASTS.png": "FRA: 3ZU0",
    "US-ATI.png": "FRA: ATD",
    "US-ATLC.png": "US: ATLCP ATLCZ",
    "US-ATLCY.png": "FRA: ACO4 US: ATLKY ATLPF",
    "US-ATRO.png": "US: ATROB",
    "US-AUB.png": "US: AUB-PA UNB",
    "US-AUR.png": "FRA: 77F",
    "US-AVAT.png": "US: MLAA",
    "US-AVDE.png": "FRA: AVEM AVEU AVUS AVWC AVWS LSE: AVAE AVCG AVEG AVEM AVEU AVGC AVGS AVSG AVUE AVUS US: AGSCF AMCEF AVCGF AVDS AVDV AVEE AVEM AVES AVGB AVGE AVGV AVIG AVIV AVLC AVLV AVMA AVMC AVMU AVMV AVNC AVNM AVNV AVRE AVSC AVSD AVSE AVSF AVSU AVTM AVUC AVUQ AVUS AVUV AVXC",
    "US-AVR.png": "ASX: AVR",
    "US-AVT.png": "FRA: VNI",
    "US-AVTR.png": "FRA: AVG",
    "US-AWI.png": "FRA: 91A",
    "US-AXIAY.png": "US: AXICY",
    "US-AXP.png": "FRA: AEC1",
    "US-AXS.png": "US: AXS-PE",
    "US-AXTI.png": "FRA: AHV",
    "US-AZTD.png": "US: NRSH",
    "US-B.png": "FRA: ABR0",
    "US-BACC.png": "US: BLUW BWIV",
    "US-BAGX.png": "US: BBLU BRSV BSVO BUSM",
    "US-BAL.png": "US: JO NIB",
    "US-BAM.png": "US: BEP",
    "US-BAMA.png": "US: BAMB BAMD BAMG BAMO BAMU BAMV BAMY",
    "US-BANC.png": "US: BANC-PF",
    "US-BANF.png": "US: BANFP",
    "US-BAR.png": "LSE: 3LRR US: AMDL AMZZ AVGU BABX COMB CONI CONL CRWL DLLL DRUP FBL GOU HIPS INTW IONL MRAL MSFL MULL MVLL NBIL NOWL NVD NVDL PLTM PTIR QCML RDTL RVNL SEMY SKDD SKUU SMCL SNK SPAL TSDD TSL TSLR TSMU TSYY VRTL",
    "US-BATRA.png": "US: BATRK",
    "US-BAWAY.png": "FRA: 0B2",
    "US-BBAI.png": "FRA: 28K1",
    "US-BBBI.png": "US: BBBS BBLX HYSA PCMM TAXM TAXX TXXI XB XBB XCCC XEMD XFIV XHLF XONE XSVN XTEN XTRE XTWO XTWY",
    "US-BBDC.png": "US: BGH",
    "US-BBHL.png": "US: BBHM",
    "US-BBIO.png": "FRA: 2CL",
    "US-BBSEY.png": "US: BDORY",
    "US-BCFN.png": "US: BCSM BCTK BROL RONB",
    "US-BCGS.png": "US: BCIL BCUS",
    "US-BCPL.png": "US: BEDY BGFI BIEQ BKAG BKCG BKCI BKDV BKEM BKFI BKGI BKHY BKIE BKLC BKMC BKMI BKMS BKSE BKUI BMOP BSML DHF DSM LEO",
    "US-BD.png": "US: CRIB RINK",
    "US-BDBT.png": "US: BINT BLGR BLST BLTD BLUC BLUI BVAL",
    "US-BDNNY.png": "FRA: BWJ",
    "US-BDRAF.png": "US: BDRBF",
    "US-BELFA.png": "US: BELFB",
    "US-BENJ.png": "US: BNDY DIVN EXPN FLXN HBTA INFL SFTY STOX YNOT",
    "US-BERZ.png": "US: BULZ FNGD FNGO FNGS FNGU GDXD GDXU GLLD NRGU OILD OILU SMHU WTIU",
    "US-BFAM.png": "FRA: BHA",
    "US-BFLY.png": "FRA: 7JA",
    "US-BFS.png": "US: BFS-PD BFS-PE",
    "US-BGDV.png": "US: BGIG SCDV SMIG",
    "US-BH.png": "US: BH-A",
    "US-BIBL.png": "US: BLES FDLS GLRY IBD ISMD PTL RISN WWJD",
    "US-BIL.png": `AMS: 500X
600X
DIA
SPYL SWRD SXLB SXLC SXLE SXLF SXLI SXLK SXLP SXLU SXLV SXLY
WCOD WCOS WFIN WHEA WIND WMAT WNRG WTCH WTEL WUTI WVAL
ASX: BOND
DJRE
E200
GOVT
OZF OZR
QMIX
SFY SLF SPY STW SYI
WDIV WEMG WXHG WXOZ
FRA: CD1
DFSV
FSYBK
KSAB
QDEV QUS5
S9GF SAQL SCOM SPF1 SPF2 SPFA SPFB SPFC SPFD SPFE SPFF SPFH SPFS SPFT SPFU SPFV SPP1 SPP2 SPP3 SPP5 SPPC SPPD SPPE SPPQ SPPS SPPU SPPW SPPX SPPY SPSA SPY1 SPY2 SPY4 SPY5 SPYA SPYC SPYD SPYE SPYF SPYG SPYH SPYI SPYJ SPYK SPYL SPYM SPYN SPYP SPYQ SPYR SPYT SPYU SPYV SPYW SPYX SPYY SPYZ SWWD SYB3 SYB5 SYBA SYBB SYBC SYBD SYBF SYBG SYBJ SYBK SYBL SYBM SYBN SYBQ SYBR SYBS SYBT SYBU SYBV SYBW SYBY SYBZ
US4E
WDSD
ZPD3 ZPDD ZPDE ZPDF ZPDH ZPDI ZPDJ ZPDK ZPDM ZPDS ZPDT ZPDU ZPDW ZPDX ZPR1 ZPR5 ZPR6 ZPRA ZPRC ZPRD ZPRE ZPRG ZPRI ZPRL ZPRM ZPRP ZPRR ZPRS ZPRU ZPRV ZPRW ZPRX
LSE: 0ACS 0KZC 0KZF 0L0S 0L0X 0L12 0L13 0L17 0L1F 0L1P 0L4P 0L4Q 0L4R 0L4T
500X
ACWD ACWI ASDV
CDCE CDIS COMB CSPE CSTP
ECLO EDVD EMAD EMDD EMDL EMDV EMRD EMSD EMSM ENGE ENGW ENGY ERO EU13 EUCO EUDI EUDV EVAL
FNCE FNCL FNCW FTAD FTAL
GBDV GBRE GCVB GCVG GCVU GIN GLAB GLAD GLAG GLAU GLBL GLCB GLDV GLRA GLRE GLTL GLTS GLTY GXLC GXLE GXLF GXLK GXLV
HEAE HEAW HLTH
IMID ITEC IUCB
JNKE JNKS JPJP
KSAB
LOWV LUSC LUTR
MAGI MTRL
NDUS
PADV
QUS5
R2SC R2US
SAQL SCMD SCOM SEUC SJHY SJNK SPPG SPPY SPX4 SPX5 SPXL SPY4 SPY5 SPYL SUKC SUSC SUSD SWLD SWLH SWRD SWSC SWWD SXLB SXLC SXLE SXLF SXLI SXLK SXLP SXLU SXLV SXLY
TECW TELE TIPS TRS3 TRS5 TRSY TSY3
UDVD UKCO UKDV USAG USC5 USCR USDV USLV USSC USTY USVL UTIL UTIP UVAL
VALW
WCOD WCOS WDSC WFIN WHEA WMAT WNDU WNRG WOSC WSCD WTEC WTEL WUTI WVAL
PAR: 500X
600X
ACWE
CONV
EACW ECLO EMAE EMDE EMDV EMH5 EMHE EMLA EMLD EMRG ERO EROX ETIP EUCO EUDV EURO
GCVE GLAE GLAG GLDV GOVA GOVS GOVY
IMIE IUCB
JNKE JPJY
LGOV LOWV LUSC LUTR
PADV
R2US
SAUB SCOM SEMR SESR SEUC SJNE SJNK SMC SMCX SP5A SPXE SPY4 SPY5 STK STKX STN STNX STP STPX STQ STQX STR STRX STS STSX STT STTX STU STUX STW STWX STZ STZX SUSC SWRD SWRE SWSC SXLB SXLC SXLE SXLF SXLI SXLK SXLP SXLU SXLV SXLY
TIPS TRA3 TRS3 TRSY
USDE USDV
WCOD WCOS WFIN WHEA WIND WMAT WNRG WTEC WTEL WUTI
US: ACWEF ALLW
BILS BWX BWZ
CERY CNRG CWB CWI
DGT DIA DWX
EBND EDIV EEMX EFAX EFIV EMHC EWX
FEZ FISR FITE FLRN
GAL GII GLD GLDM GMF GNR GWX GXC
HECO HYBL HYMB
IBND INKM
JNK
KBE KCE KIE KOMP KRE
LGLV LVLN
MDY MDYG MDYV MMK MMTM MYCG MYCH MYCI MYCJ MYCK
NANR NZAC
OBND ONEO ONEV ONEY
PRAB PRIV PRSD PSK
QEFA QEMM QNDX QUS QWLD
RLY ROKT RWO RWR RWX
SDY SECTF SEURF SGACF SGGSF SHE SHM SJNK SLYG SLYV SMLV SMWCF SMWFF SPAB SPBO SPDW SPEM SPEU SPGM SPHY SPIB SPIN SPIP SPLB SPLG SPMB SPMD SPSB SPSM SPTB SPTI SPTL SPTM SPTS SPY SPYD SPYG SPYM SPYV SPYX SRLN SSDRF SSEEF SSEHF SSEUF SSGBF SSGFF SSGSF SSGUF SSGXF SSSPF STOT STT SUSTF SWOOF
TFI TIPX TOTL
UCBG ULST
VLU
WDIV WIP WTTHF
XAR XBI XES XHB XHE XHS XITK XLB XLC XLE XLEI XLF XLI XLK XLKI XLP XLRE XLSI XLSR XLU XLUI XLV XLVI XLY XLYI XME XNTK XOP XPH XRT XSD XSW XTL XTN
ZPRVF`,
    "US-BINV.png": "US: BSMC BUSA",
    "US-BIO.png": "US: BIO-B",
    "US-BITI.png": `LSE: 0KOI 0KOJ 0KOK 0KP1 0KPA 0KPF 0KPH 0KQ0 0KQK 0KQQ 0KQR 0KQS 0KR4 0UZS 0YEB 0YEE
US: ACQQ ACSP AGQ ANTU
BIB BITO BITU BOIL BUYB
CRCA CSM
DDM DIG DOG DUG DXD
EETH EFAD EQRR ETHD ETHT EUM EUO
GLL
HYHG
IGHG IQMM IQQQ ISPY ITWO
KOLD
MRGR MVV
NOBL NVDB
OILK ONLN
PAWZ PSQ
QID QLD QQQA
REGL ROM RWM RXL
SBIT SCO SDOW SDS SETH SH SJB SKHU SMDV SPCF SPXE SPXN SPXT SPXU SPXV SQQQ SRTY SSG SSO SVXY
TBF TBT TBX TDV TOLZ TQQQ TTT TWM
UBT UCO UDOW UGE UGL UJB UPRO URE URSP URTY USD UST UVXY UWM UYG UYM
VIXM VIXY
YCS
ZSL`,
    "US-BITQ.png": "AMS: BTC2 BTCE ZETH FRA: BTC1 BTC2 BTCE BTCF GXRP NEAR NEAS ZETH ZETI LSE: BETH BETI BTC1 BTC3 BTCE BTCF PAR: BTC1 BTCE ZETH US: BHYP BITB BITW BPRO BSOL CLNK ETHW NRR XRP",
    "US-BITX.png": "US: ETHU SOLT SOLZ SVIX UVIX XRPI XRPT",
    "US-BIV.png": `AMS: V20A V3AA V3AL V3EA V3EL V3GE V3GF V3MA V3NA V3NL V3PA V3PL V3RE V40A V40D V60A V60D V80A V80D VALL VALLD VAPX VCASH VCSHA VECP VEHI VEHY VEMT VERX VESC VETY VEUR VEVE VEZU VFEM VGGF VGWE VHYL VJPN VNRT VRGU VRVA VSCE VSCF VSGE VSGF VSML VUCP VUDS VUSA VUTY VUYA VWCE VWCG VWRL VXUS
ASX: V500 V5AH VACF VAE VAF VAP VAS VBLD VBND VCF VDAL VDBA VDCO VDGR VDHG VEFI VEQ VESG VETH VEU VFLT VGAD VGB VGE VGS VHY VIF VIHY VISM VLC VSO VTEK VTS VVLU
FRA: FVUAA
V1VA V20A V3AA V3AL V3DA V3DL V3GE V3GF V3MA V3PA V3PL V3RE V3YA V3YL V40A V40D V60A V60D V80A V80D VAGE VAGF VAGG VAGT VAGY VCAA VCAS VCDE VDCE VDTE VEAI VEAY VECA VECP VEDA VEGE VEGF VERE VERX VEXA VFEA VFEM VGCE VGCF VGEA VGEB VGEJ VGEK VGEM VGER VGEU VGGF VGLA VGLD VGOV VGSA VGTY VGUE VGVE VGVF VGWD VGWE VGWL VJPA VJPE VJPN VMID VMIG VNRA VNRT VRGU VUAA VUCE VUCF VUCP VUDS VUKE VUKG VUSA VUSC VUYA VWCE VWCG VX6F VXUS
LSE: 0ACD 0LLW 0LMD 0LME 0LMF 0LMN 0LMO 0LMP 0LMQ 0LMR 0LMT 0LMW 0LMY 0LN3 0LNF 0LO6 0LO7 0LOA 0LOD 0LOE 0LOS 0VOO
V3AA V3AB V3AL V3AM V3EA V3EL V3GD V3GP V3GS V3MA V3MB V3NA V3NB V3NL V3NM V3PA V3PB V3PL V3PM V3RE VACD VAGP VAGS VAGU VALL VALU VAPU VAPX VCPA VDCA VDCP VDEA VDEM VDET VDEV VDJP VDNR VDPA VDPG VDPX VDST VDTA VDTY VDUC VECA VECP VEMA VEMT VERE VERG VERX VETA VETY VEUA VEUD VEUR VEVE VFEA VFEG VFEM VGCA VGED VGER VGGS VGOV VGPA VGVA VHVE VHVG VHYA VHYD VHYG VHYL VJPA VJPB VJPN VJPU VMID VMIG VNRA VNRG VNRT VRVA VRVG VSCA VSML VSMU VUAA VUAG VUCP VUDS VUKE VUKG VUSA VUSC VUSD VUTA VUTY VUYA VWCG VWRA VWRD VWRL VWRP VXUA VXUS
PAR: V3AA V3AL V3EA V3EL V3GE V3GF V3MA V3NA V3NL V3PA V3PL V3RE VAGF VALL VAPX VCASH VCDE VCSHA VDCA VDCE VDEA VDST VDTA VDTD VDTE VECA VECP VEHI VEHY VEMT VERE VESC VETY VEUR VEVE VEZU VFEA VFEM VGEA VGGF VHVE VHYA VHYL VJPA VJPE VJPN VMIG VNGA20 VNGA40 VNGA60 VNGA80 VNGD40 VNGD60 VNGD80 VNRA VRGU VRVA VSCE VSCF VSGE VSGF VSML VUAA VUCE VUCP VUDS VUKE VUSA VUSC VUTY VUYA VWCE VWCG VWRL VXUS
US: BLV BND BNDP BNDW BNDX BSV
EDV ESGV
IVOG IVOO IVOV
MGC MGK MGV MUNY
VAW VB VBCA VBCB VBCC VBCD VBCE VBCF VBCG VBCJ VBIL VBK VBR VCEB VCHY VCIT VCLT VCR VCRB VCRM VCRPF VCSH VDC VDE VDG VDIG VDV VDYIF VEA VEMB VEMGF VEQTF VEU VEXC VFAWF VFDEF VFEAF VFH VFMF VFMO VFMV VFPAF VFPEF VFQY VFUCF VFUUF VFVA VFVXF VGAWF VGDDF VGDFF VGDTF VGFPF VGHY VGIT VGK VGLT VGMS VGRDF VGRRF VGRSF VGSH VGT VGUDF VGUS VGVT VGWEF VHT VIG VIGI VIOG VIOO VIOV VIS VMBS VNFGF VNFTF VNGBF VNGCF VNGDF VNGGF VNGLF VNGUF VNQ VNQI VNRDF VO VOE VONE VONG VONV VOO VOOG VOOV VOT VOX VPL VPLS VPU VRGFF VRVAF VSDB VSDM VSGX VSS VT VTC VTEB VTEC VTEI VTEL VTES VTG VTHR VTI VTIP VTP VTV VTWG VTWO VTWV VUG VUSB VUSG VUSV VV VWO VWOB VXF VXUS VYM VYMI`,
    "US-BJ.png": "FRA: 8BJ",
    "US-BKLN.png": `AMS: SBIO SGLD SPXS
FRA: 5ESE 5ESG
6PSA 6PSC 6PSE 6PSK
8PSA 8PSB 8PSE 8PSG
ATEA
BBCK BNXG BTIC
C5ME CLOA CLOD CMOC CMOE CNFY
D500 DEAM
E500 ECMD ECMS EHBA EHBD EHDL EHDV EIB3 EIB5 EIBB EMSB EMSM EQEU EQQB EQQD EQQJ EQQQ EQQX ESGE ESGM ESGP ESGU ESGW ESTA ESTD EUTA EUTD EWQA
FAHY FEMSB FTWD FWEA FWIA
G1CE
HDLV
ICFP ICNT IQGA IQHE IQSA IQSD IQSE IQSW IQUA IVAI IVDF IVNA
KFTK
LVLC LVLD LVLE
MCHN MEEQ MEWD MHQA MWDD MWEQ MXUE MXUK
N1ES N1EU NBTK
P500 PAUD PAUE PAUJ PAUM PAUS PJEU PSFE PSWD PUIG
QVMP
RSPS
S0LR S6X0 S7XE SC00 SC01 SC0C SC0D SC0E SC0H SC0J SC0K SC0U SC0Y SMLD SMLK SMLN SMLP SP2D SP2Q
T1OD T3RE T7EU TR7A TRD1 TRD3 TRD7 TRDE TRDL TRDS TRDX TRFE TRX3 TRXA
WDEE WDTE
XAAG XAT1
LSE: 0A12 0A1I 0H1C 0MIU 0MTC 0MTG 0MTH 0Y6S 0YIK 0YLL
AT1 AT1D AT1P AT1S
BCHN BCHS BTIC BTIP BUYB
C500 CHNX CLOD CLOX CM5S CMCG CMOC CMOD CMOP CN50
DEAM DFNX
EEUR EHYB EMHD EQGB EQJS EQQD EQQJ EQQQ EQQS EQQU EQSG ESEM ESES ESGE ESGG ESGS ESGU ESGW ESPJ ESPS ESUD ESUS EUHD EWQX
FAHY FASE FTEK FTWD FTWG FWRA FWRG FWSD
G500 GBEG GBHG GCLE GCLX GGGA GLT5 GLTA GLTP GT15
HDEM HDEU HDLG HDLV HYFA
IAIX ICLA IDFN IEWQ IGBE IGCB IGDA INAB INAS INSU INSX IQAW IQAX IQBA IQBX IQEA IQEX IQGA IQGX IQMA IQMX IQSA IQSS IQUA IQUX ISUN IVAI
LVLC LVLG
MCHN MCHS MCHT MCTS MEEQ MLPD MLPP MLPQ MLPS MSAP MSAU MWDD MWDP MWEP MWEQ MWIM MWIX MXEU MXFP MXFS MXUD MXUK MXUS MXWO MXWS
N400 NESG NESP
OSX5
PAEM PAEX PAJP PAJS PAUS PAUX PEAM PEMD PQVG PQVM PRAC PRFD PRFP PRUS PSRE PSRF PSRM PSRW PUIG
RAYS RSPB RTYS
S100 S250 S400 S600 S7XP SBIO SBIX SBUY SGLD SGLP SGLS SLVP SMEU SPED SPEP SPEQ SPES SPEX SPLG SPLW SPPP SPPT SPWS SPXD SPXE SPXP SPXS SSLV SX5S
T1AP T3GB TIGB TR3A TR3G TR3X TR7A TR7G TR7X TRAG TRAU TRE3 TRE7 TREI TREL TRES TREX TRGB TRIA TRIS TRLG TRLX TRSG TRXA TRXG TRXS TRXX
UCLO USML
WDTE WTEG
X7PP X7PS XLCP XLCS XLEP XLES XLFQ XLFS XLIP XLIS XLKQ XLKS XLPP XLPS XLUP XLUS XLVP XLVS XLYP XLYS XREP XRES
PAR: 5ESE 5ESG
AT1 AT1D
BCHN BUYB
C500 CLOA CLOD CMOC CMOD CMOE CN50
E500 EATA ECMD ECMS EEUR EHBA EHYB EIB3 EIB5 EIBB EMHD EQAC EQEU EQQJ EQQQ ESGU ESGW ESTA ESTD EUHD EUTA EUTD
FWEA FWRA
GCLE
HDLV HYFA
ICFP IEWQ INAS IQAW IQEA IQGA IQMA IQSA IQSD IQSE IQUA IVAI IVDF
LVLC LVLE
MCHN MCHT MDAX MEEQ MLPD MLPS MWEQ MXFS MXUD MXUE MXUS
N400 NESG
PAEM PAEU PAJP PAUS PAWD PEF PEH PEMD PEU PFT PQVM PRFD PSFE PSRW PUIG
RSPS
SBIO SDJ600 SDJE50 SDJE5D SGLD SGLE SMSEUR SMSWLD SOLR SPEQ SPLW SPXD SPXS SR2000 SSLV
TRE3 TRE7 TREI TREL TRES TREX TRUD TRXE
WDEE WDTE
X7PS XAT1 XLCS XLES XLFS XLIS XLKS XLPS XLUS XLVS XLYS XRES
US: BAB BMVP BSCA BSCP BSCQ BSCR BSCS BSCT BSCU BSCV BSCW BSCX BSCY BSCZ BSJR BSJS BSJT BSJU BSJV BSJW BSMA BSMR BSMS BSMT BSMU BSMV BSMW BSMY BSMZ BSSX BTCO
CGW CQQQ CSD CSTK CUT CVY CZA
DBA DBB DBC DBE DBO DBP DJD DWAS
EELV EFAA EQAL EQLCF EQSGF EQWL ERTH EWQQF
FDIQ FXA FXB FXC FXE FXF FXY
GGME GOVI GRPM GSY GTO GTOC GTOQ GTOS
IBBCF IBBQ ICLO IDFSF IDHQ IDLV IDMO IESGF IFLN IGPT IIM IMF IMFL IMLPF IMPPF IMSPF IMVP INTM INVMF IPHSF IPKW IQEE IQEI IQEL IQES IQI IQSZ IROC ITTSF IUS IVATF IVR IVR-PC IVTTF IVZ
KBWB KBWD KBWP KBWY KLMN KLMT KNCT
MTRA
OIA OMFL OMFS
PBD PBE PBJ PBP PBTP PBUS PBW PCEF PCY PDBA PDBC PDN PDP PEJ PEY PFI PFIG PFM PGF PGHY PGJ PGX PHDG PHO PICB PID PIE PIO PIPE PIZ PJP PKB PKW PNQI POWA PPA PRF PRFZ PRN PSCC PSCE PSCH PSCI PSCT PSI PSL PSP PSR PTF PTH PUI PVI PWB PWQQF PWV PWZ PXE PXF PXH PXI PXJ PYZ PZA PZT
QBIG QEW QQA QQCFF QQMG QQQ QQQJ QQQM QVML QVMM QVMS QVMT
RDIV RFG RFV RPG RPV RSP RSPA RSPC RSPD RSPE RSPF RSPG RSPH RSPM RSPN RSPR RSPS RSPT RSPU RWJ RWK RWL RZG RZV
SATO SOXQ SPGP SPHB SPHD SPHQ SPLV SPMO SPSLF SPVM SPWSF SRMKF
TAN TBLL
UDN UPGD UUP
VBF VCV VGM VKI VKQ VMO VRIG VRP VVR
XLG XMHQ XMLV XMMO XMVM XSHD XSHQ XSLV XSMO XSVM`,
    "US-BKNIY.png": "FRA: BAKA",
    "US-BLDG.png": "LSE: 0YDK US: CFIT ENDW EYLD FYLD GAA GEQ GEW GMOM GVAL MFUT MYLD SYLD TAIL TRTY TYLD USEW VAMO",
    "US-BLDP.png": "FRA: PO0",
    "US-BLDR.png": "FRA: B1F",
    "US-BLOK.png": "US: AIEQ AIVC BATT BDRY BWET CNBS COWS DIVO ETHO GAMR HACK HAKY IBUY IDVO IPAY ISWN ITEQ MJ NDIV QDVO SILJ SLJY SOFR SWAN TACK TLTP YYY",
    "US-BLOX.png": "US: FIAX GIAX",
    "US-BMNR.png": "FRA: Y6G0 US: BMNP",
    "US-BMPSY.png": "FRA: MPI0",
    "US-BMY.png": "FRA: BRM",
    "US-BNDI.png": "US: BTCI CSHI HYBI IAUI IWMI IYRI MLPI NEHI NIHI QQQH QQQI SPYH SPYI TLTI XBCI XQQI XSPI",
    "US-BNDSY.png": "FRA: BDSB",
    "US-BNO.png": "US: CPER SDCI UGA UMI UNG USCI USL USO",
    "US-BNTX.png": "FRA: 22UA",
    "US-BOH.png": "US: BOH-PA BOH-PB",
    "US-BOIVF.png": "FRA: BOP PAR: BOL",
    "US-BOOT.png": "FRA: OBB",
    "US-BPOP.png": "US: BPOPM",
    "US-BRCE.png": "US: BRIE BRSM MFM MFSB MFSD MFSG MFSI MFSM MFSV MFSX MMID MMT",
    "US-BRES.png": "US: BRNY",
    "US-BRKR.png": "FRA: BKD US: BRKRP",
    "US-BRRLY.png": "FRA: BCLN",
    "US-BRRR.png": "AMS: BITC CETH FRA: BITC CETH LIQD SLNC XRRL LSE: BITC BITP ETHE ETHP PAR: BITC CETH ETHE SLNC XRPL US: BTF CSHR WGMI",
    "US-BRW.png": "US: CEFS",
    "US-BSJO.png": "US: BSJP",
    "US-BSY.png": "FRA: BS81",
    "US-BTC.png": "US: ETH ETHE GBTC GDLC GLNK GSOL GSUI GXRP HYPG ZCSH",
    "US-BTO.png": "US: HPF HPI HPS HTD PDT",
    "US-BUG.png": `ASX: A300 ACDC AINF ATOM AYLD
BANK BCOM BUGG
CURE
DRGN DTEC
ESTX ETPMAG ETPMPM ETPMPT
FANG FHNG
GARP GHLD GOLD GXAI GXLD
HGEN
J100
LNAS
NDIA
PAVE
QYLD
ROBO RSSL
SEMI SLVM SNAS
TECH
U100 USTB
WIRE
ZYAU ZYUS
FRA: 4COP 4MMR
94VE
AKWA
B41J BLCH BUG
C71P C8PX
D6AT
EVSD
GN0M
LI7U
QAIU QYLE
SLVR SPQB SPQH SY7D
UDIV URNU
V9N
XB0T XY7D
LSE: 0IWO 0IX8 0IY3 0IY8 0IYF 0IYH 0IYI
AIQG AIQU ARMG ARMR
BKCG BKCH BOTZ BRIJ BRIP BUG BUGG
CHPG CHPX CLIP CLPP COPG COPX
EUSD EUSP
GNOG GNOM
LITG LITU
PAVE PAVG PAVU
QYLD QYLP QYLU
SDIP SDIV SILG SILV SPQB SPQH SQBP SQHP SXYD SYLD
URNG URNU
VPN VPNG
XYLP XYLU
PAR: AIQE AQWA ARMR
BKCH BOTZ BRIJ BUG
CHPX CLIP COPX
DMAT
EUSD
GNOM
LITU
PAVE
QYLD
SDIV SILV SPQH SYLD
URNU
VPN
XYLE
US: AGNG AIQ ALTY ARGT ASEA AUSF
BITS BKCH BOTZ
CATH CEFA CHIQ CHPX CLIP CLOU COLO COPX CPTL
DAX DIV DJIA DRIV DTCR
EART EFAS EMBD EMC EMM
FINX FLOW
GNOM GOEX GREK GURU GXIG GXPC GXPD GXPS GXPT
HEAL HERO HYDR
LIT LLDR LNGX
MILN MLDR MLPA MLPD MLPX
NDIA NORW
ONOF ORBX
PAVE PFFD PFFV
QDIV QYLD QYLG
RMHY RSSL RYLD
SDEM SDIV SHLD SIL SIX SLDR SNSR SOCL SPFF SRET
URA
VNAM
XRMI XYLD XYLG XYLUF
ZAP`,
    "US-BURL.png": "FRA: BUI",
    "US-BUSE.png": "US: BUSEP",
    "US-BUYW.png": "US: INTL SECA SECT TMAT",
    "US-BW.png": "US: BW-PA",
    "US-BWB.png": "US: BWBBP",
    "US-BWXT.png": "FRA: 4BW",
    "US-BYD.png": "FRA: BO5",
    "US-BYND.png": "FRA: 0Q30",
    "US-BZZUF.png": "FRA: UCM",
    "US-C.png": "FRA: TRVC US: C-PN C-PR",
    "US-CACI.png": "FRA: CA8A",
    "US-CAFX.png": "US: CAML CSMD",
    "US-CAGE.png": "US: CAIE CAIQ CBOX CCD CCEF CHI CHW CHY CPNJ CPNQ CPNS CPRJ CPRO CPSA CPSD CPSF CPSJ CPSL CPSM CPSN CPSO CPSP CPSR CPST CPSU CPSY CPZ CSQ CTAG CVRT",
    "US-CAI.png": "FRA: 49J",
    "US-CAIXY.png": "FRA: 48CA",
    "US-CANC.png": "US: DISK DSPY HLTH HRTS LAZR NASA TOLL VOLT WELD",
    "US-CANE.png": "US: CORN SOYB TILL WEAT XXRP",
    "US-CAPE.png": "US: DABS DBND DCMT DCRE DFVE DLUX DLY DMBS DMX DSCO DSL",
    "US-CAPR.png": "FRA: 4LN2",
    "US-CARR.png": "FRA: 4PN",
    "US-CASY.png": "FRA: CS2",
    "US-CBIL.png": "US: CQTM EUV MN SK SNDC",
    "US-CCLO.png": "US: CCSB CCSO",
    "US-CCNE.png": "US: CCNEP",
    "US-CCOR.png": "US: OEI",
    "US-CDW.png": "FRA: CDW",
    "US-CEFZ.png": "US: RFMZ RMM",
    "US-CEG.png": "FRA: E7S",
    "US-CELC.png": "FRA: 7VR",
    "US-CENT.png": "US: CENTA",
    "US-CEPF.png": "US: CEPO CEPS CEPV CFTR-PA XXI",
    "US-CEVMF.png": "FRA: EVD",
    "US-CFR.png": "US: CFR-PB",
    "US-CG.png": "FRA: 3VU",
    "US-CGBCF.png": "US: USSE",
    "US-CGBI.png": "US: CGBL CGCB CGCP CGCV CGDG CGDV CGGE CGGG CGGO CGGR CGHM CGHY CGIB CGIC CGIE CGMI CGMM CGMS CGMU CGNG CGSD CGSM CGUI CGUS CGVV CGXU",
    "US-CHD.png": "FRA: CXU LSE: 0R13",
    "US-CHDN.png": "FRA: CHR",
    "US-CHE.png": "FRA: CXM",
    "US-CHGCF.png": "US: CHGCY",
    "US-CHGX.png": "US: NIXT",
    "US-CHTR.png": "US: CHTRP",
    "US-CHWY.png": "FRA: 3HH",
    "US-CIAFF.png": "ASX: CIA",
    "US-CIBR.png": `AMS: AIRR
CBEU
FCSG FDNE FEUZ
GINC
QCLN
RDVY
SKYE
FRA: BLOK
CBRS
FCHP FTGA FTGD FTGE FTGI FTGM FTGN FTGS FTGU
GAUG GMAY GRID
IRFT
KNG
QCLN QJUN
RDVY
SKYE
LSE: 0DT2 0IJL 0IND 0INL 0INZ 0IO2
AIRR
BLOK
CESG CIBR
DINC
FCBR FCSG FDN FDNU FEUZ FEX FEXD FEXU FGBL FGRD FSKY FTEU FTMO
GINC GMAY GRDU
ICBM
JUNQ
KNG KNGU
LEGR
MAYB MISL
QJUN
RCTR RCTU
SDVY SKYU SMID
UINC UIND UNCU USMO
PAR: BLOK
CIBR
FEUZ FGBL FSKY
GMAY GNOV GRID
KNG
RCTR
SDVY
UNCA
US: ACYN ACYQ ACYS AFDM AFEM AFGR AFLG AFMC AFSM AGQI AIRR AUGM
BGLD BUFD BUFG BUFH BUFQ BUFR BUFS BUFT BUFY BUFZ
CAAA CARZ CRPT
DALI DAPR DAUG DDEC DDIV DECM DEED DFEB DHDG DJAN DJUL DJUN DMAR DMAY DNOV DOCT DOGG DSEP DVLU DVOL
EDOW EIPI EIPX EMDM EMLP EMQQ
FAAR FAB FAD FAI FAN FAPR FAUG FBDC FBT FCAL FCBRF FCEF FCG FCTR FCVT FDD FDEC FDL FDM FDN FDT FEBM FEM FEMB FEMS FEP FEUZ FEX FFEB FFLX FGD FHDG FICS FID FIIG FIW FIXD FJAN FJP FJUL FJUN FKU FLN FMAR FMAY FMB FMF FMHI FMNY FMTL FNK FNOV FNX FNY FOCT FPA FPE FPEI FPF FPWR FPX FPXI FRI FSCS FSEP FSGS FSIG FSMB FSZ FTA FTBI FTC FTCB FTCE FTCS FTDPF FTDS FTGC FTGPF FTGS FTHF FTHI FTHY FTLS FTNQF FTQI FTRAF FTRI FTSL FTSM FTSRF FTXG FTXH FTXL FTXN FTXO FTXR FUMB FV FVC FVD FXD FXG FXH FXL FXN FXO FXR FXU FXZ FYC FYT FYX
GAPR GAUG GDEC GFEB GJAN GJUL GJUN GMAR GMAY GNOV GOCT GRID GSEP
HISF HUSV HYLS HYTI
IFV IGLD ILDR
JANM JULM JUNM
KNG KNGZ
LALT LDSF LEGR LGOV LMBS LQTI
MARM MAYM MDIV MGOV MISL MMSC
NFTY NOVM NXTG
OCTM
QABA QCAP QCJA QCJL QCLN QCOC QDEC QJUN QMAG QMAR QMFE QMMY QMNV QQEW QQXT QSPT QTEC
RBLD RCTR RDVI RDVY ROBT RSDE RSJN RSSE
SAUG SCIO SDVD SDVY SEPM SFEB SKYY SMAY SNOV SQMX
TDIV TDVI
UCON
WCME WCMG WCMI
XAPR XAUG XDEC XFEB XIJN XISE XJAN XJUL XJUN XMAR XNOV XOCT XPND XSEP
YDEC YJUN YMAR YSEP`,
    "US-CICHF.png": "US: CICHY",
    "US-CIFR.png": "FRA: 3A9",
    "US-CIG.png": "US: CIG-C",
    "US-CKHUF.png": "US: CKHUY",
    "US-CLDT.png": "US: CLDT-PA",
    "US-CLLNY.png": "FRA: 472",
    "US-CLOC.png": "US: LODI PFLD SPDV TIIV TRFM UBIQ",
    "US-CLOO.png": "US: HFXI IQHI IQSI IQSM IWFG MMCA MMHI MMIN MMMA MMSD NISM QAI REIX SECR",
    "US-CLOX.png": "FRA: TAAA",
    "US-CLPBF.png": "FRA: CBHD US: CLPBY",
    "US-CLSK.png": "FRA: 3UX",
    "US-CLSM.png": "US: TDSB TDSC",
    "US-CMRE.png": "US: CMRE-PB CMRE-PC CMRE-PD",
    "US-CMTDF.png": "US: SUTNY",
    "US-CMTV.png": "US: FLG FLG-PA",
    "US-CNAV.png": "US: SNAV",
    "US-CNH.png": "FRA: 37C",
    "US-CNOB.png": "US: CNOBP",
    "US-CNR.png": "FRA: C9X0",
    "US-CNS.png": "US: CSEN CSNR FOF PSF PTA UTF",
    "US-CNSWF.png": "US: CNSWY",
    "US-CNX.png": "FRA: CGD",
    "US-COAL.png": "US: NUKZ",
    "US-COCO.png": "FRA: 85E",
    "US-CODI.png": "US: CODI-PA CODI-PB CODI-PC",
    "US-COHR.png": "FRA: H7B LSE: 0LHO",
    "US-COIN.png": "FRA: 1QZ",
    "US-COR.png": "FRA: ABG LSE: 0HF3",
    "US-CORZ.png": "FRA: 7ZD",
    "US-COWZ.png": "US: AAAP ALTL BUL CAFG CALF COWG ECOW FLRT GCOW HERD ICOW INDS LCOW PALC PAMC PATN PBSC PEXL PSCJ PSCQ PSCW PSCX PSFD PSFF PSFJ PSFM PSFO PSMD PSMJ PSMO PSMR PTBD PTEU PTIN PTLC PTMC PTNQ QDPL QQQG SRVR TRFK TRND USAI",
    "US-CPAG.png": "US: LFSC OBIL RBIL RTHY SGVA TBIL UFIV UTEN UTHY UTWO XBIL ZHOG ZMUN ZTEN ZTRE",
    "US-CPAI.png": "US: HYTR",
    "US-CPAY.png": "FRA: 07G0",
    "US-CPLB.png": "US: IQSU IWLG MMIT MNA",
    "US-CPNG.png": "FRA: 788",
    "US-CR.png": "FRA: T12 US: CXT",
    "US-CRBG.png": "FRA: AS5",
    "US-CRCL.png": "FRA: ET9",
    "US-CRD-A.png": "US: CRD-B",
    "US-CRGY.png": "FRA: A83",
    "US-CRL.png": "FRA: RV6",
    "US-CROX.png": "FRA: C7N",
    "US-CRS.png": "FRA: XTY",
    "US-CRWV.png": "FRA: I1V",
    "US-CSCCF.png": "ASX: CSC",
    "US-CSGP.png": "FRA: RLG",
    "US-CSIO.png": "US: CSPF CSRE CSSD LDP RFI RNP RQI",
    "US-CSL.png": "FRA: CLE",
    "US-CSWC.png": "FRA: SFW",
    "US-CTATF.png": "US: CYATY",
    "US-CTO.png": "US: CTO-PA",
    "US-CTXAY.png": "ASX: ALD",
    "US-CVGD.png": "US: CVSM",
    "US-CVIE.png": "US: CVLC CVMC CVSB",
    "US-CVLT.png": "FRA: D6I",
    "US-CVRD.png": "US: DIVL MAGG MSTI",
    "US-CW.png": "FRA: CWT",
    "US-CWST.png": "FRA: WA3",
    "US-CX.png": "US: CXMSF",
    "US-CYTK.png": "FRA: KK3A",
    "US-DAIUF.png": "US: DFKUY",
    "US-DANA.png": "US: DIVE DUNK",
    "US-DAR.png": "FRA: 43D",
    "US-DASH.png": "FRA: DD2",
    "US-DAVE.png": "FRA: 9U8",
    "US-DBCA.png": "US: XLAB",
    "US-DBMF.png": "FRA: DBMF LSE: DBMF DBMG PAR: DBMF DBMFE US: PCLG",
    "US-DBSDF.png": "US: DBSDY",
    "US-DBVT.png": "FRA: DBV PAR: DBV",
    "US-DCOM.png": "US: DCOM-P",
    "US-DD.png": "FRA: 6D8 LSE: 0A6B",
    "US-DDS.png": "US: DDT",
    "US-DECK.png": "FRA: DO2",
    "US-DEFI.png": "US: NCIQ",
    "US-DELHY.png": "FRA: DHER US: DLVHF",
    "US-DFAE.png": "ASX: DACE DFGH US: DCOR DEHP DEXC DFAC DFAI DFAL DFAR DFAS DFAT DFAU DFAW DFAX DFCA DFCF DFEM DFEV DFGP DFGR DFGV DFGX DFIC DFIP DFIS DFIV DFLV DFMC DFNM DFSB DFSD DFSE DFSI DFSU DFSV DFUS DFUV DFVX DGCB DIHP DISV DLCU DUHP DUSB DXIV DXUV",
    "US-DFNL.png": "US: DINT DUSA DWLD",
    "US-DGICA.png": "US: DGICB",
    "US-DGLEF.png": "AMS: RCEG FRA: 3D3D 3DGD 3DGL 3DUS RCEG REM3 REMD LSE: 3DEG 3DGD 3DGG 3DGL 3DUG 3DUS REM3 REMG PAR: 3D3D 3DGL 3DUS REM3 US: REMEF",
    "US-DHLGY.png": "FRA: DHL US: DPSTF",
    "US-DHSB.png": "US: SSFI SSUS SSXU",
    "US-DINO.png": "FRA: HL80",
    "US-DISPF.png": "US: DSCSY",
    "US-DIVY.png": "US: FXED",
    "US-DKILF.png": "US: DKILY",
    "US-DKL.png": "US: DK",
    "US-DKNG.png": "FRA: IK1",
    "US-DKS.png": "FRA: DSG",
    "US-DLAKY.png": "FRA: LHA",
    "US-DLMAF.png": "US: DLMAY",
    "US-DMAA.png": "US: DMII",
    "US-DNBBF.png": "LSE: 0EFH US: DNBBY",
    "US-DNKEY.png": "FRA: DSN",
    "US-DNNGY.png": "FRA: D2G",
    "US-DNTH.png": "FRA: 87E",
    "US-DOCN.png": "FRA: 0SU",
    "US-DPMLF.png": "ASX: DPM",
    "US-DRES.png": "US: GMIE GMOC GMOD GMOI GMOV INVG KWH QLTI QLTY",
    "US-DRS.png": "FRA: FMNB US: FINMF FINMY",
    "US-DSDVF.png": "FRA: DS81 US: DSDVY",
    "US-DSFIY.png": "AMS: DSFIR FRA: ZX6 US: DSMFF",
    "US-DSMC.png": "US: DSTL DSTX",
    "US-DSX.png": "US: DSX-PB",
    "US-DT.png": "FRA: 7DY",
    "US-DTREF.png": "ASX: DTR",
    "US-DVCMY.png": "FRA: 58H",
    "US-DVND.png": "US: LCF SIO TDI TLCI TLG TSEC TSEL TUSI",
    "US-DX.png": "US: DX-PC DX-PD",
    "US-DXCM.png": "FRA: DC4",
    "US-DY.png": "FRA: DYI",
    "US-DYLD.png": "US: LSAF LSAT",
    "US-DYTA.png": "US: GINX LDRX QXQ SGLC USDX",
    "US-E.png": "FRA: ENI US: EIPAF",
    "US-EASY.png": "US: LOTI SPCT",
    "US-EAT.png": "FRA: BKJ",
    "US-EBI.png": "US: LVIG",
    "US-EBKDY.png": "FRA: EBO US: EBKOF",
    "US-ECF-PA.png": "LSE: GMP US: GAB GAB-PG GAB-PH GAB-PK GABF GCAD GDV GDV-PH GDV-PK GGN GGN-PB GGT GGT-PE GGT-PG GLU-PA GLU-PB GNT-PA GOLS GUT GUT-PC",
    "US-ECG.png": "FRA: T54",
    "US-ECHO.png": "FRA: E20",
    "US-EDGF.png": "US: EDGH EDGI EDGU",
    "US-EFC.png": "LSE: 0A26 US: EFC-PB EFC-PC",
    "US-EFGSY.png": "FRA: EF3 PAR: FGR FGRMC",
    "US-EFR.png": "US: EFT EIM EOI EOS EOT ETB ETG ETJ ETV ETW ETX ETY EVG EVHY EVIM EVLN EVMO EVN EVPF EVSB EVSD EVSM EVT EVTR EVV EVYM EXG XAGG",
    "US-EFSC.png": "US: EFSCP",
    "US-EGGQ.png": "US: EGGS EGGY",
    "US-EGO.png": "FRA: ELO1",
    "US-EHC.png": "FRA: HSOA",
    "US-ELCV.png": "US: ESIM ESUM",
    "US-ELEZY.png": "FRA: ENA",
    "US-ELF.png": "FRA: 0EF",
    "US-ELVR.png": "ASX: ELV",
    "US-EMD.png": "US: WIW",
    "US-EME.png": "FRA: EM4",
    "US-EMO.png": "ASX: R3AL US: LRGE",
    "US-ENRG.png": "US: NNRGF",
    "US-ENSG.png": "FRA: EGB",
    "US-ENTG.png": "FRA: ENQ",
    "US-ENVX.png": "FRA: 6Q81",
    "US-EOSE.png": "FRA: F9Q",
    "US-EPAM.png": "FRA: E3M",
    "US-EPR.png": "US: EPR-PC EPR-PE EPR-PG",
    "US-EQBBF.png": "FRA: 6EQ",
    "US-EQH.png": "US: EQH-PA EQH-PC",
    "US-ESI.png": "FRA: PLQ",
    "US-ESLG.png": "US: ESSC",
    "US-ESRT.png": "US: ESBA FISK OGCP",
    "US-ESTC.png": "FRA: 3E1",
    "US-ET.png": "US: ET-PI",
    "US-EVKIY.png": "FRA: EVK",
    "US-EVO.png": "FRA: EVT",
    "US-EVR.png": "FRA: QGJ",
    "US-EVRG.png": "FRA: 3E7",
    "US-EVVTY.png": "FRA: E3G1",
    "US-EW.png": "FRA: EWL",
    "US-EXE.png": "FRA: CS1",
    "US-EXP.png": "FRA: E5M",
    "US-FANG.png": "FRA: 7DB",
    "US-FBRT.png": "US: FBRT-PE",
    "US-FCBBF.png": "FRA: ZS3 PAR: AI4U AVERE FAMEUS FAMLSS FAMMAI FAMMWS FAMSF3 FAMSFF FAMTEL FAMUSS JPMQ JPMQJ MONEJ MONEY US: FNBKY",
    "US-FCEL.png": "FRA: FEY",
    "US-FCNCA.png": "FRA: FC6A US: FCNCB FCNCN FCNCO FCNCP",
    "US-FCSH.png": "US: FDV FHI FHYS FLCC FLCG FLCV FSCC FTRB FUSD MKTN PAYR",
    "US-FCTE.png": "US: RAA",
    "US-FCX.png": "FRA: FPMB",
    "US-FDIV.png": "US: FMTM",
    "US-FDS.png": "FRA: FA1",
    "US-FEGE.png": "US: FEOE",
    "US-FER.png": "FRA: 8ZQ",
    "US-FERG.png": "FRA: UH3",
    "US-FFLS.png": "US: FFND",
    "US-FFOX.png": "US: XCOR XFLX XNAV XRLX",
    "US-FHN.png": "FRA: FT2 US: FHN-PE FHN-PF FHN-PH",
    "US-FI.png": "US: FISV",
    "US-FIG.png": "FRA: 1S2",
    "US-FIX.png": "FRA: 9CF",
    "US-FJIKY.png": "US: FKURF",
    "US-FLIN.png": `FRA: FLXI FLXK FVSJ
LSE: FLQA FLRK FLXC FLXI FLXK FLXT FRIN FRXD
PAR: FLXI FLXK
US: DIEM DIVI
EZBC EZET
FFOG FGDL FLAU FLAX FLBL FLBR FLCA FLCB FLCH FLCO FLEE FLEU FLGB FLGR FLGV FLHY FLIA FLJH FLJP FLKR FLLA FLMB FLMI FLMX FLQL FLQM FLQS FLSP FLSW FLTW FLUD FRIZ FSML FTCA FTF FTMA FTMH FTMN FTMS FTMU FTNJ FTNY FTOH FTPA FTSD
HELX
INCE INCM IQM
LVHD LVHI
MHF MMU
PMM PMO
SQLV
TEI TEMD
UDIV USPX
XIDV XRPZ XUDV
YCLO YLDE`,
    "US-FLNC.png": "FRA: 98W",
    "US-FLO.png": "FRA: FWF",
    "US-FLY.png": "FRA: 89C",
    "US-FMAO.png": "US: FMCB",
    "US-FMCE.png": "US: FMCX",
    "US-FNB.png": "FRA: FN2",
    "US-FND.png": "FRA: 1FD",
    "US-FNF.png": "FRA: F1EF",
    "US-FOJCY.png": "FRA: FOT",
    "US-FORM.png": "FRA: FMF",
    "US-FOUR.png": "US: FOUR-PA",
    "US-FPAA.png": "US: FPAG",
    "US-FPS.png": "FRA: 9FS",
    "US-FRDM.png": "US: MBOX",
    "US-FRGN.png": "US: SFTX SMOX YLDY",
    "US-FRME.png": "US: FRMEP",
    "US-FRPT.png": "FRA: 7FP",
    "US-FTAI.png": "US: FIP FTAIM",
    "US-FTI.png": "FRA: 1T1",
    "US-FULT.png": "US: FULTP",
    "US-FUPBY.png": "FRA: FPE FPE3",
    "US-FUWAF.png": "US: FUWAY",
    "US-FWONA.png": "FRA: LM0F LSE: 0JUJ US: FWONK LLYVA LLYVK",
    "US-GALDY.png": "FRA: PY3",
    "US-GASNY.png": "FRA: GAN",
    "US-GBAB.png": "US: GCLO GCSH GEEQ GISC GOF GUG",
    "US-GBERY.png": "FRA: GBRA",
    "US-GBOOF.png": "US: GBOOY",
    "US-GDDY.png": "FRA: 38D",
    "US-GE.png": "FRA: GCP",
    "US-GEF.png": "US: GEF-B",
    "US-GEND.png": "US: GENM",
    "US-GENT.png": "US: KOOL OGSP OOSP",
    "US-GEV.png": "FRA: Y5C",
    "US-GFUZ.png": "US: SVAQ SVIV",
    "US-GGG.png": "FRA: GA8",
    "US-GH.png": "FRA: 5GH",
    "US-GHY.png": "US: ISD",
    "US-GILD.png": "FRA: GIS",
    "US-GKAT.png": "US: KAT",
    "US-GKOS.png": "FRA: 6GJ",
    "US-GL.png": "FRA: TMJ",
    "US-GLXY.png": "FRA: 0P0",
    "US-GMAB.png": "FRA: GE9 US: GNMSF",
    "US-GME.png": "FRA: GS2C",
    "US-GMED.png": "FRA: GM0N",
    "US-GNRC.png": "FRA: G84",
    "US-GOLY.png": "US: HNDL",
    "US-GOP.png": "US: NANC",
    "US-GQGU.png": "ASX: GQG",
    "US-GQI.png": "US: LSCP LSGR LSTB",
    "US-GRBK.png": "US: GRBK-PA",
    "US-GRFS.png": "FRA: OZTA",
    "US-GRMN.png": "FRA: GEY",
    "US-GRNI.png": "US: GRNJ GRNY",
    "US-GSAT.png": "FRA: P8S0",
    "US-GSL.png": "US: GSL-PB",
    "US-GSPY.png": "US: GVLU",
    "US-GTLB.png": "FRA: 8K2",
    "US-GTN.png": "US: GTN-A",
    "US-GVA.png": "FRA: GRG",
    "US-GVDBF.png": "FRA: GIN US: GVDNY",
    "US-GZPZY.png": "FRA: 9TG PAR: GTT",
    "US-H.png": "FRA: 1HTA",
    "US-HACQ.png": "US: HCMA",
    "US-HBR.png": "US: TRXS",
    "US-HCC.png": "FRA: WJ4",
    "US-HCIC.png": "US: ONEN",
    "US-HCMLF.png": "FRA: HLBN US: HCMLY",
    "US-HEFT.png": "US: HGRO",
    "US-HFGM.png": "US: HFND",
    "US-HIMS.png": "FRA: 82W",
    "US-HIO.png": "ASX: FEIF US: HIX WDI",
    "US-HKXCF.png": "US: HKXCY",
    "US-HLAL.png": "US: UMMA",
    "US-HLI.png": "FRA: 2HL",
    "US-HLNE.png": "FRA: 1M0",
    "US-HNNMY.png": "FRA: HMSB",
    "US-HOCPF.png": "US: HOCPY",
    "US-HOG.png": "LSE: 0QYY",
    "US-HOMZ.png": "US: RIET",
    "US-HON.png": "FRA: ALD0 US: HONA",
    "US-HOOD.png": "FRA: 7KY US: RVI RVII",
    "US-HOV.png": "US: HOVNP",
    "US-HPE.png": "FRA: 2HP LSE: 0J51 US: HPE-PC",
    "US-HPP.png": "US: HPP-PC",
    "US-HQY.png": "FRA: 2HE",
    "US-HRSK.png": "US: MRSK THY",
    "US-HSHCY.png": "FRA: 690D",
    "US-HTEC.png": "LSE: 0IJH US: ROBO THNQ",
    "US-HTHIF.png": "US: HTHIY",
    "US-HUBB.png": "FRA: HUEC",
    "US-HUN.png": "FRA: HTR",
    "US-HUT.png": "FRA: V71",
    "US-HVT.png": "US: HVT-A",
    "US-HYLB.png": `FRA: ALLW AWEX
D5BB D5BE D5BG D5BH D5BI D5BK D5BL D5BM DBPD DBPE DBPG DBPK DBX3 DBX5 DBX7 DBX8 DBX9 DBXD DBXF DBXG DBXI DBXJ DBXP DBXQ DBXW DBZB DX2D DX2E DX2G DX2I DX2S DX2Z DXPJ DXS0 DXS1 DXS3 DXS6 DXSA DXSC DXSE DXSK DXSL DXSN DXSP
EXU1 EXUS
FD5BL
GTIS
RQFI
SC2X SCWD SCWX
USOA
WIRE
X03B X03C X03F X03G X500 X50U X57E X5UD X600 X710 XAD1 XAD2 XAD3 XAD5 XAD6 XAIN XAIX XASB XASX XAXJ XB27 XB28 XB29 XB30 XB31 XB33 XB4A XB4D XB4F XBAE XBAG XBAM XBAS XBO2 XCBE XCHA XCMC XCNA XCS2 XCS3 XCS4 XCS5 XCS6 XCS7 XCSI XCTE XD5E XD9D XD9E XD9U XDBC XDCC XDDA XDDX XDEB XDED XDEE XDEM XDEP XDEQ XDEV XDEW XDEX XDG3 XDG7 XDGE XDGM XDGU XDJE XDJP XDJU XDJX XDN0 XDND XDNE XDNY XDPD XDPE XDPU XDUK XDW0 XDWC XDWD XDWF XDWH XDWI XDWL XDWM XDWS XDWT XDWU XDWY XEAL XEAM XEC1 XEEE XEEU XEEW XEIN XEMB XEMC XEMD XEMN XEOD XEON XEQL XEQS XESC XESD XESP XESX XEWE XEZB XEZG XFFE XFLN XFVT XG01 XG7S XGB4 XGBE XGDE XGDU XGII XGIN XGIU XGLE XGLU XGSD XGUE XGVD XHY1 XHYA XHYG XIEE XIGB XISP XIUS XJSE XM1D XM27 XM29 XM31 XMA1 XMAE XMAS XMAW XMBR XMCM XMCX XMEA XMEM XMEU XMK9 XMKA XMME XMN1 XMOV XMUS XNAS XNDD XNGI XNJP XNKY XNZW XPPT XPQP XQUA XQUE XQUI XRME XRS2 XRSM XRTM XS5E XS6R XS7R XS7W XS8R XSLE XSLR XSMI XSVT XSWC XSX6 XSX7 XSXD XSXX XT01 XTMT XUCD XUCM XUCS XUEB XUEK XUEM XUEN XUFN XUHC XUHY XUIN XUKX XUSW XUTC XUTD XUTE XWD1 XWEB XWEH XWEM XWEQ XWEU XWEV XWSC XWSU XWTS XXBT XXBU XXSC XY2D XY4P XYLD XYP1 XYPD XYPL XZBE XZBU XZDE XZDW XZE5 XZEB XZEM XZEP XZEU XZEW XZEZ XZHE XZHY XZMD XZME XZMJ XZMU XZSP XZW0 XZWE
LSE: 0ABU 0DMM 0DWR 0DX8 0DXY 0DZH 0H6L 0H8Q 0H9U 0H9V 0HB9 0HBL 0HDF 0MVO 0MVW 0Y0J 0Y9D
ALLG ALLW ASHR AWEG AWEX
DXPJ
EXU1 EXUS
GTIS
OXA1
RQFI
SCDW SCWD SCWX SCXW
USOA USOG
WIRE WIRG
X71U X7GB XAID XAIX XASB XASX XAUS XAXD XAXJ XBAG XBCS XBCU XBLC XCAD XCHA XCMC XCNA XCS2 XCS3 XCS4 XCS5 XCS6 XCS7 XCSI XCTC XCTE XCX3 XCX4 XCX5 XCX6 XCX7 XD3E XD5D XD5E XD9U XDAX XDDX XDEB XDED XDEG XDEM XDEQ XDER XDEU XDEV XDEW XDEX XDGU XDJP XDN0 XDNS XDNY XDPG XDPP XDPU XDUK XDUS XDW0 XDWC XDWD XDWE XDWF XDWG XDWH XDWI XDWK XDWL XDWM XDWP XDWS XDWT XDWU XDWY XEEG XEES XEEU XEEW XEMC XEMD XEOU XEQL XESC XESE XESJ XESU XESW XESX XEUM XEWG XFFE XFVT XG7S XG7U XGB4 XGCG XGDD XGDG XGDP XGDU XGGB XGID XGIG XGIU XGLD XGLE XGLS XGLU XGSD XGSG XGSI XHT5 XHWG XHYG XIDD XIGB XISP XIUS XKS2 XKSD XLDX XLPE XM1D XMAD XMAF XMAS XMAW XMBD XMBR XMCM XMCX XMED XMEM XMES XMEU XMEX XMID XMJD XMJP XMJU XMLA XMLD XMMD XMME XMMS XMN2 XMOV XMTD XMTW XMUD XMUJ XMUS XMWD XMWX XMXD XNAQ XNAS XNGI XNGS XNID XNIF XNJG XNZS XNZW XPEJ XPHG XPHI XPPT XPXD XPXJ XQUA XRH0 XRMU XRSG XRSS XRSU XS2D XS3R XS6R XS7R XSCD XSCS XSD2 XSDR XSDX XSEN XSFD XSFN XSFR XSGI XSHC XSLR XSMW XSNR XSPD XSPR XSPS XSPU XSPX XSSW XSSX XSTC XSTR XSWC XSX6 XSXD XSXG XT01 XT0D XT2D XTMT XUCD XUCM XUCN XUCS XUEB XUEK XUEM XUEN XUFN XUHA XUHC XUHG XUHY XUIN XUKX XUS1 XUSD XUST XUSW XUT3 XUTC XUTD XUTG XVTD XWBS XWCS XWD1 XWDS XWEB XWEM XWEQ XWES XWEV XWFS XWHS XWIS XWLD XWMS XWOS XWQS XWTS XWUS XWVS XX25 XX2D XXSC XXTW XYLD XZBD XZDW XZEM XZES XZEU XZEW XZHS XZHY XZMD XZMJ XZMU XZSP XZSS XZW0
PAR: ALLW AWEX
EXUS
RQFI
SCWX
WIRE
X03G X13E X15E X25E X35E X500 X57E X710 XAD1 XAD2 XAD3 XAD5 XAD6 XAIX XAUS XAXJ XB27 XB28 XB29 XB30 XB31 XB33 XB4F XBAE XBAG XBLC XBOT XCAN XCHA XCS2 XCS5 XCS6 XCS7 XCSI XCTE XD3E XD5E XD9E XD9U XDAX XDBC XDEB XDEE XDEM XDEP XDEQ XDER XDEV XDEW XDEX XDG3 XDGE XDGU XDJE XDJP XDNE XDNY XDPE XDPU XDW0 XDWC XDWD XDWF XDWH XDWI XDWM XDWS XDWT XDWU XDWY XEEE XEEU XEEW XEIN XEMB XEMN XEON XESC XESX XEUM XEWE XEZB XEZG XFFE XFLN XFVT XG01 XG7S XGBE XGDE XGDU XGII XGIN XGIU XGLE XGSD XGSH XGVD XHY1 XHYA XHYG XIGB XIUS XJSE XLPE XM27 XM29 XM31 XMAE XMAS XMAW XMBR XMEA XMEM XMEU XMEX XMIB XMIN XMJP XMK9 XMKO XMME XMOV XMUS XMWO XNAS XNGI XNIF XPXJ XQUA XQUE XQUI XRME XRS2 XRSM XRTM XS2L XS5E XS7W XS8R XSDX XSFR XSGI XSLE XSLR XSMI XSPS XSPX XSSX XSTR XSWC XSX6 XSXD XT01 XT21 XUEB XUEM XUHY XUT3 XUTC XUTD XUTE XWEH XWEQ XWEV XWSC XWTS XX25 XXSC XY4P XYLD XYP1 XYPL XZBU XZDW XZE5 XZEM XZEU XZEW XZEZ XZHE XZHY XZME XZMJ XZMU XZSP XZW0 XZWE
US: ASHR
BHYB
CHPS CPTFF CRTC
DBAW DBEF DBEM DBEU DBEZ DBJP DEEF DEUS DMXU DXMEF
EMCR EMCS
HAUZ HDEF HYDW HYUP
KOKU
NRES
QARP
RVNU
SHYL SNPE
TRSY
USCA USNZ USSG
XAIX XAIXF XDEUF XDEVF XDWHF XNAQF XOEX XTCKF XTKEF XTKRF XTMWF XTRIF XTRKF XTRXF XTTXF`,
    "US-HYMC.png": "FRA: R5A",
    "US-IBCP.png": "US: INDB",
    "US-IBDRY.png": "FRA: IBE1 US: IBDSF",
    "US-IBKR.png": "FRA: KY6",
    "US-IBM.png": "FRA: IBM",
    "US-IBP.png": "FRA: 2IL",
    "US-IBRX.png": "FRA: 26CA",
    "US-ICLR.png": "FRA: IJF",
    "US-IDEXF.png": "FRA: IXD1 US: IDEXY",
    "US-IEX.png": "FRA: ID7",
    "US-IITSF.png": "FRA: IES US: ISNPY",
    "US-IMMR.png": "PAR: ALIMR",
    "US-IMTX.png": "FRA: 4A3",
    "US-INGR.png": "FRA: CNP",
    "US-INN.png": "US: INN-PE INN-PF",
    "US-INOD.png": "FRA: ID6",
    "US-IONQ.png": "FRA: 0YB0",
    "US-IOT.png": "FRA: YL8",
    "US-IPX.png": "ASX: IPX",
    "US-IR.png": "FRA: 5GD",
    "US-ISMAY.png": "FRA: IDA",
    "US-ITOCF.png": "US: ITOCY",
    "US-IVSS.png": "US: VSLU",
    "US-JAZZ.png": "FRA: J7Z",
    "US-JBARF.png": "US: JBAXY",
    "US-JBL.png": "FRA: JBL",
    "US-JBS.png": "FRA: Z98",
    "US-JBTM.png": "FRA: JBT",
    "US-JCDXY.png": "PAR: DEC",
    "US-JEF.png": "FRA: LN3",
    "US-JFR.png": "US: JGH JPC JQC JRI NAC NAD NAN NBB NCA NCLO NCPB NDMO NEA NHYB NHYM NKX NMAI NMCO NMZ NPCT NPFD NPFI NPV NRK NSCI NTCR NUAG NUBD NUDG NUDM NUDV NUEM NUGO NUHY NUIB NULC NULG NULV NUMG NUMI NUMV NURE NUSA NUSB NUSC NUV NUW NVG NXP NXUS NZF QQQX SPXX",
    "US-JNPKF.png": "FRA: JEN",
    "US-JOBY.png": "FRA: 8TQ",
    "US-JPPTY.png": "US: JPSTF",
    "US-KBCSY.png": "FRA: KDB",
    "US-KCOP.png": "US: KGLD KSLV KYLD",
    "US-KEEL.png": "FRA: 9MK",
    "US-KEI.png": "US: KGRD KYN",
    "US-KELYA.png": "US: KELYB",
    "US-KEX.png": "FRA: KIY",
    "US-KGS.png": "FRA: Q41",
    "US-KHC.png": "FRA: KHNZ",
    "US-KHNGY.png": "FRA: KNIA",
    "US-KIGRY.png": "FRA: KGX",
    "US-KLAR.png": "FRA: H1W",
    "US-KLPPY.png": "PAR: LI",
    "US-KMPR.png": "US: KMPB",
    "US-KMTUF.png": "US: KMTUY",
    "US-KNO.png": "US: NXTE PPI WUGI",
    "US-KNSL.png": "FRA: KCH",
    "US-KNX.png": "FRA: KSX",
    "US-KNYJF.png": "FRA: KC4 US: KNYJY",
    "US-KRMN.png": "FRA: VF4",
    "US-KRYS.png": "FRA: 4KB",
    "US-KUBTF.png": "US: KUBTY",
    "US-KWEB.png": "AMS: KWEB FRA: CHIN KBOT KSRE KWBE LSE: 0JRY CHIN CHIP KCCP KOIB KOID KSTP KSTR KWBE KWBP KWEB PAR: CHIN KOID KSTR KWBE US: AGIX BNDD KARS KBA KCCA KCSH KEMX KGRN KLIP KMLM KOID KRANF KRBN KSPY KSTR KTEC KURE KVLE KWIN",
    "US-KXHCF.png": "US: KXIAY",
    "US-KYOAY.png": "US: KYOCF",
    "US-LAC.png": "FRA: ZV5 US: LAR",
    "US-LAES.png": "PAR: LAES",
    "US-LBRT.png": "FRA: 2LO",
    "US-LBTYA.png": "US: LBTYB LBTYK",
    "US-LCID.png": "FRA: CH2",
    "US-LCR.png": "US: LST",
    "US-LDOS.png": "FRA: S6IA",
    "US-LECO.png": "FRA: LNE",
    "US-LGDX.png": "US: OMAH SMDX",
    "US-LGN.png": "FRA: OO6",
    "US-LIF.png": "ASX: 360",
    "US-LII.png": "FRA: LXI",
    "US-LLY.png": "FRA: LLY LSE: 0Q1G",
    "US-LNTH.png": "FRA: 0L8",
    "US-LNVGF.png": "US: LNVGY",
    "US-LNWO.png": "ASX: LNW",
    "US-LOB.png": "US: LOB-PA",
    "US-LOGI.png": "FRA: LTEC",
    "US-LOTMY.png": "FRA: I56",
    "US-LPLA.png": "FRA: 7LI",
    "US-LPX.png": "FRA: LP3",
    "US-LQDA.png": "FRA: LT4",
    "US-LRND.png": "PAR: IQEE IQJP",
    "US-LSCC.png": "FRA: LTT",
    "US-LSRCF.png": "US: LSRCY",
    "US-LSTR.png": "FRA: LDS",
    "US-LUNR.png": "FRA: J8W",
    "US-LW.png": "FRA: 0L5",
    "US-LYFT.png": "FRA: LY0",
    "US-MAGS.png": "US: AAPW AMDW AMZW ARMW AVGW BETZ CHAT DRAM GDXW GOOW HOOW HUMN LOHA LYTE MAGX MAGY MARS METV METW MSTW NCLD NVDW OZEM PLTW QDTE RAM RDTE TOPW TSLW WEEK XDIV XDTE XPAY YBTC YETH",
    "US-MAMB.png": "US: MBCE MDPL MPRO MSSS MVFD MVFG",
    "US-MANH.png": "FRA: MHT",
    "US-MARA.png": "FRA: M44",
    "US-MARUF.png": "US: MARUY",
    "US-MBIN.png": "US: MBINL MBINM MBINN",
    "US-MC.png": "FRA: 17M",
    "US-MDBKY.png": "ASX: MPL",
    "US-MDCKF.png": "FRA: CHG",
    "US-MDLN.png": "FRA: L10",
    "US-MEDP.png": "FRA: 01P",
    "US-MEOBF.png": "ASX: MSB US: MESO",
    "US-METC.png": "US: METCB",
    "US-MFA.png": "US: MFA-PB MFA-PC MFAO",
    "US-MFG.png": "US: MZHOF",
    "US-MINT.png": `ASX: EARN
FRA: COVR
EUHA EUHI
LDCE
PEML PJS1 PJSR
STUS
LSE: 0Y5B 0Y73
EMLB EMLI EMLP
LDCU
MINT
QUID
SSHY STEA STHE STHS STHY STYC
PAR: EMLB EMLI EUHA EUHI
LDCE LDCU
MINT
PJS1 PJSR
STHE STHY
US: BILZ BOND
CMDT CORP
EMNT
HYS
LDUR LONZ LTPZ
MFDX MFEM MFUS MINO MUNI
PAXS PCN PCPI PCQ PDI PDO PDX PFL PFN PHK PMBS PMFIF PMIFF PML PMMOF PRFD PTY PYLD
RAFE
SMMU SPLS STPZ
TIPZ
ZROZ`,
    "US-MIRM.png": "FRA: 08D",
    "US-MITSF.png": "US: MITSY",
    "US-MKC.png": "US: MKC-V",
    "US-MLI.png": "FRA: MUD",
    "US-MMKT.png": "US: TXCP TXCP-PB TXS",
    "US-MMM.png": "FRA: MMM",
    "US-MO.png": "FRA: PHM7",
    "US-MOD.png": "FRA: MMF",
    "US-MOG-A.png": "FRA: MO7A",
    "US-MOH.png": "FRA: MHG",
    "US-MONRY.png": "FRA: MOV",
    "US-MP.png": "FRA: 55H0",
    "US-MPFRY.png": "FRA: CMAB",
    "US-MRAAF.png": "US: MRAAY",
    "US-MRNA.png": "FRA: 0QF",
    "US-MRSH.png": "FRA: MSN",
    "US-MSADF.png": "US: MSADY",
    "US-MSBI.png": "US: MSBIP",
    "US-MSGE.png": "FRA: MQ2 MS8 US: MSGK SPHR",
    "US-MSTB.png": "US: MSTQ",
    "US-MTCH.png": "FRA: 4MGN",
    "US-MTDR.png": "FRA: 7MR",
    "US-MTZ.png": "FRA: MY8",
    "US-MU.png": "FRA: MTE",
    "US-MUSA.png": "FRA: 1MU",
    "US-MVPA.png": "US: MVPL",
    "US-MXL.png": "FRA: JMX",
    "US-MYRG.png": "FRA: MYP",
    "US-NACP.png": "US: WOMN",
    "US-NBCM.png": "US: NBCR NBDS NBET NBFC NBH NBIE NBJP NBOS NBSD NBSM NBTR NBXG NEMD NHS NML NQLT",
    "US-NBNKF.png": "FRA: 04Q US: NRDBY",
    "US-NDOW.png": "US: RDFI RMME RSEE RTRE",
    "US-NEMKY.png": "FRA: NEM",
    "US-NET.png": "FRA: 8CF",
    "US-NEU.png": "FRA: UG9",
    "US-NGL.png": "US: NGL-PB NGL-PC",
    "US-NHPEF.png": "ASX: NHC",
    "US-NHYDY.png": "US: NHYKF",
    "US-NLY.png": "US: NLY-PF NLY-PG NLY-PJ",
    "US-NMFC.png": "US: NMFCZ",
    "US-NMR.png": "US: EMEQ EXUS FRWD HFIX HTAX LRGG MFIX SMDC",
    "US-NNDM.png": "LSE: 0A92",
    "US-NOG.png": "FRA: 4LT1",
    "US-NOV.png": "FRA: NO8",
    "US-NPPXF.png": "US: NTTYY",
    "US-NREF.png": "US: NREF-PA NXDT NXDT-PA NXRT",
    "US-NSANF.png": "US: NSANY",
    "US-NSIG.png": "US: NSIV QTPI",
    "US-NSRGF.png": "FRA: NESR US: NSRGY",
    "US-NTAP.png": "FRA: NTA LSE: 0K6F",
    "US-NTOIY.png": "FRA: NEF",
    "US-NTRA.png": "FRA: 45E",
    "US-NVAX.png": "FRA: NVV1",
    "US-NVDA.png": "FRA: NVD",
    "US-NVMI.png": "LSE: 0YAA",
    "US-NVR.png": "FRA: NVE",
    "US-NVTS.png": "FRA: 7J70",
    "US-NVZMF.png": "FRA: NZM2 US: NVZMY",
    "US-NXST.png": "FRA: NXZ",
    "US-NYT.png": "FRA: NYT",
    "US-OACP.png": "US: OAEM OAIM OALC OASC",
    "US-OAKG.png": "US: OAKI OAKL OAKM",
    "US-OCGN.png": "FRA: 2H51",
    "US-OCIO.png": "US: OPER PIFI",
    "US-ODFL.png": "FRA: ODF",
    "US-OLLI.png": "FRA: OL6",
    "US-OMF.png": "FRA: 0S1",
    "US-OMVKY.png": "FRA: OMV",
    "US-ONB.png": "US: ONBPO ONBPP",
    "US-ONDS.png": "FRA: 1B8",
    "US-ONON.png": "FRA: 49G",
    "US-ONTO.png": "FRA: NNM",
    "US-OPEN.png": "FRA: 25M",
    "US-ORKA.png": "FRA: HQ1",
    "US-ORZCF.png": "ASX: ORE",
    "US-OSCR.png": "FRA: 9VY",
    "US-OUKPY.png": "FRA: M6Q",
    "US-OVB.png": "US: OVF OVL OVLH OVM OVQ OVS OVT",
    "US-OVV.png": "FRA: 47Q",
    "US-OWL.png": "US: OTF",
    "US-OZK.png": "US: OZKAP",
    "US-PACB.png": "FRA: P09",
    "US-PALAF.png": "ASX: PDN",
    "US-PATH.png": "FRA: 9UV",
    "US-PBCS.png": "US: PBEU PBOG PBPH",
    "US-PBDC.png": "US: PEMX PFRX PGRO PVAL",
    "US-PBI.png": "US: PBI-PB",
    "US-PCOR.png": "FRA: 5PT",
    "US-PCTY.png": "FRA: 0P7",
    "US-PCVX.png": "FRA: 5VA",
    "US-PEB.png": "US: PEB-PE PEB-PF PEB-PG PEB-PH",
    "US-PEN.png": "FRA: 0P8",
    "US-PENG.png": "FRA: 88E",
    "US-PFDE.png": "US: PFOE",
    "US-PFGC.png": "FRA: P5F",
    "US-PHAR.png": "AMS: PHARM FRA: PHGN",
    "US-PIAIF.png": "US: PNGAY",
    "US-PINE.png": "US: PINE-PA",
    "US-PINS.png": "FRA: 2U9",
    "US-PL.png": "FRA: 85H1",
    "US-PLSE.png": "FRA: 6L8",
    "US-PLUG.png": "FRA: PLUN",
    "US-PM.png": "FRA: 4I1 LSE: 0M8V",
    "US-PMT.png": "US: PMT-PA PMT-PB PMT-PC PMTU",
    "US-PNDRY.png": "FRA: 3P7",
    "US-PNFP.png": "FRA: PFZ0 US: PNFP-PA PNFP-PB PNFP-PC",
    "US-PODD.png": "FRA: GOV",
    "US-POWL.png": "FRA: PW2",
    "US-PPBCF.png": "US: PRBEF PSUCF SVRZF XETRF",
    "US-PPTY.png": "US: VBND VIDI VUSE",
    "US-PQUS.png": "FRA: PHWD PQDW PQEM PQEU PQUS PQXU LSE: PQEM PQUS PQWD PQWP PQWX PAR: PQEM PQEU PQUS PQWD PQWH PQWX",
    "US-PRCS.png": "US: PRVS",
    "US-PRIM.png": "FRA: 1PM",
    "US-PRMB.png": "FRA: V76",
    "US-PRMR.png": "US: PSTR",
    "US-PRXG.png": "US: PRXI PRXV",
    "US-PRYMF.png": "FRA: AEU US: PRYMY",
    "US-PSNY.png": "US: PSNYW",
    "US-PSQA.png": "US: PSQO",
    "US-PSX.png": "FRA: R66 LSE: 0KHZ",
    "US-PTCT.png": "FRA: BH3",
    "US-PURR.png": "FRA: 3HD",
    "US-PZIV.png": "US: PZLV",
    "US-Q.png": "FRA: Z5O",
    "US-QBTS.png": "FRA: RQ0",
    "US-QCOM.png": "FRA: QCI",
    "US-QIDX.png": "US: RILA",
    "US-QS.png": "FRA: 5QZ0",
    "US-QTAC.png": "US: QVOY",
    "US-QXO.png": "US: QXO-PB",
    "US-R.png": "FRA: RYD",
    "US-RAAA.png": "US: RCLO",
    "US-RACE.png": "FRA: 2FE",
    "US-RAIFF.png": "FRA: RAW US: RAIFY",
    "US-RANG.png": "US: RNGT",
    "US-RBC.png": "FRA: B1X",
    "US-RBLX.png": "FRA: RO7",
    "US-RBRK.png": "FRA: X68",
    "US-RCAT.png": "FRA: BQ73",
    "US-RCEL.png": "ASX: AVH",
    "US-RCRRF.png": "US: RCRUY",
    "US-RDDT.png": "FRA: 6VO",
    "US-RDEIY.png": "FRA: RE21",
    "US-RDW.png": "FRA: 2BD",
    "US-REMG.png": "US: RGLO RIFR RINT RUSC",
    "US-REPYY.png": "FRA: REP",
    "US-REXR.png": "US: REXR-PB REXR-PC",
    "US-RGEF.png": "US: RMNY RMOP RSMC",
    "US-RGEN.png": "FRA: RGN",
    "US-RGTI.png": "FRA: A00",
    "US-RIVN.png": "FRA: 99U",
    "US-RKLB.png": "FRA: 6RJ0",
    "US-RLJ.png": "US: RLJ-PA",
    "US-RMT.png": "US: RVT",
    "US-RNECF.png": "US: RNECY",
    "US-RNIN.png": "US: SMRI",
    "US-RNLSY.png": "FRA: RNL PAR: RNO",
    "US-RNMBF.png": "FRA: RHM US: RNMBY",
    "US-RNR.png": "US: RNR-PF RNR-PG",
    "US-ROL.png": "FRA: RLS",
    "US-RPM.png": "FRA: RP8",
    "US-RPRX.png": "FRA: RPD",
    "US-RRX.png": "FRA: RB8",
    "US-RS.png": "FRA: RS6",
    "US-RSBA.png": "US: RSBT RSBY RSIT RSSB RSST RSSX RSSY TFPN",
    "US-RSHGY.png": "US: RSNHF",
    "US-RTX.png": "FRA: 5UR",
    "US-RUM.png": "FRA: YO9",
    "US-RUSHA.png": "US: RUSHB",
    "US-RVMD.png": "FRA: 42Z",
    "US-RWEM.png": "US: RWLC",
    "US-RWT.png": "US: RWT-PA RWTN",
    "US-RXEEY.png": "FRA: E7V PAR: RXL US: RXLSF",
    "US-RYAAY.png": "FRA: RY4C",
    "US-RYTM.png": "FRA: 1RV",
    "US-RZLV.png": "FRA: O5F",
    "US-S.png": "FRA: 7B0",
    "US-SAABF.png": "FRA: SDV1 US: SAABY",
    "US-SAGP.png": "US: SAMM SAMT",
    "US-SAIA.png": "FRA: SQR",
    "US-SANM.png": "FRA: SAYN",
    "US-SATL.png": "FRA: K7O0",
    "US-SAUHF.png": "FRA: QS51 US: SAUHY",
    "US-SAXPY.png": "FRA: SMP0",
    "US-SB.png": "US: SB-PC SB-PD",
    "US-SBET.png": "FRA: 7710",
    "US-SBSW.png": "JSE: SSW LSE: 0A56",
    "US-SBUX.png": "FRA: SRB",
    "US-SCCTY.png": "FRA: G24",
    "US-SCEC.png": "US: SCEP SCFL SCMC SCNC SCNM SCSB SCSV SCUB",
    "US-SCHO.png": "FRA: SWG US: FNDA FNDB FNDC FNDE FNDF FNDX SCCR SCHA SCHB SCHC SCHD SCHE SCHF SCHG SCHH SCHI SCHJ SCHK SCHM SCHP SCHQ SCHR SCHV SCHW-PD SCHW-PJ SCHX SCHY SCHZ SCIN SCMB SCUS SCYB SGVT SMBS STCE",
    "US-SCI.png": "FRA: SVC",
    "US-SCMWY.png": "FRA: SWJ US: SWZCF",
    "US-SDVKF.png": "FRA: SVKB US: SDVKY",
    "US-SDXAY.png": "PAR: SW US: SDXOF",
    "US-SEI.png": "FRA: 68S",
    "US-SEIC.png": "FRA: SI3",
    "US-SENEA.png": "US: SENEB",
    "US-SEZL.png": "FRA: 0SE0",
    "US-SF.png": "FRA: 2SI US: SF-PB SF-PC SF-PD",
    "US-SFIX.png": "LSE: 0L9X",
    "US-SFM.png": "FRA: 1FA",
    "US-SGAPY.png": "US: SNGNF",
    "US-SGI.png": "FRA: TPD",
    "US-SGSOF.png": "US: SGSOY",
    "US-SHAZ.png": "FRA: 87P",
    "US-SHECF.png": "US: SHECY",
    "US-SHO.png": "US: SHO-PH SHO-PI",
    "US-SIEVF.png": "FRA: DJDA",
    "US-SIGI.png": "US: SIGIP",
    "US-SILXY.png": "ASX: SLX",
    "US-SINGF.png": "US: SINGY",
    "US-SIRI.png": "FRA: 3HY",
    "US-SITE.png": "FRA: 0S0",
    "US-SITM.png": "FRA: 3HS",
    "US-SIVEF.png": "FRA: 2DG",
    "US-SIXA.png": "US: SIXH SIXL SIXS SXQG",
    "US-SKHY.png": "US: SKM",
    "US-SLAB.png": "FRA: LA5",
    "US-SLM.png": "FRA: SM1 US: SLMBP",
    "US-SLOIF.png": "FRA: SOH1 PAR: SOI",
    "US-SLS.png": "FRA: RXK3",
    "US-SMCAY.png": "US: SMECF",
    "US-SMCI.png": "FRA: MS51 US: SMCIP",
    "US-SMTC.png": "FRA: SM2",
    "US-SMTOF.png": "US: SMTOY",
    "US-SNDK.png": "FRA: BW9",
    "US-SNMRY.png": "FRA: SNM",
    "US-SNOW.png": "FRA: 5Q5",
    "US-SNX.png": "FRA: SUX",
    "US-SOFI.png": "FRA: 6B0 US: SFY SFYF THTA",
    "US-SOLS.png": "FRA: A8E",
    "US-SONVY.png": "FRA: PHBN",
    "US-SPIIY.png": "FRA: 4SP PAR: SPIE",
    "US-SPKKY.png": "ASX: SPK",
    "US-SPRE.png": "US: SPSK SPTE SPUS SPWO",
    "US-SPWH.png": "LSE: 0A8T",
    "US-SPXC.png": "FRA: SPW0",
    "US-SPXCF.png": "US: SPXCY",
    "US-SPYA.png": "US: TOS",
    "US-SR.png": "US: SPIR",
    "US-SREMF.png": "ASX: SRL",
    "US-SRHQ.png": "US: SRHR",
    "US-SSB.png": "FRA: IV1",
    "US-SSREY.png": "FRA: SR9",
    "US-SSUMF.png": "US: SSUMY",
    "US-ST.png": "FRA: S94",
    "US-STLD.png": "FRA: SD5",
    "US-STRL.png": "FRA: UAO",
    "US-STZ.png": "FRA: CB1A",
    "US-SUPN.png": "FRA: E7P",
    "US-SW.png": "FRA: N4U",
    "US-SWBI.png": "LSE: 0HEM",
    "US-SWDBY.png": "FRA: FRYA",
    "US-SXGCF.png": "ASX: SX2",
    "US-SXYAY.png": "FRA: SIKA",
    "US-SYM.png": "FRA: R7R",
    "US-SYRE.png": "FRA: 3920",
    "US-SZLMY.png": "FRA: SLW",
    "US-TABD.png": "US: TALV",
    "US-TAK.png": "LSE: 0A87 US: TKPHF",
    "US-TBFC.png": "US: TBFG",
    "US-TBIT.png": "AMS: ABTC AETH ASOL ASUI AXRP BOLD CBTC ETHC HODL FRA: 21BC 21SI 21XH 21XP 2BTC 2BTD ASOL BOLD ETHA ETHB ETHC LSE: ABTC AETH BTCU CBTC CBTU CETU ETHC ETHU PAR: ABTC AETH ASOL ASUI AXRP BOLD CBTC ETHC HODL US: TETH THYP TOSRF TOXR",
    "US-TBLD.png": "US: THOR TMB TPLS TXUE",
    "US-TBN.png": "ASX: TBN",
    "US-TCPB.png": "US: TILC TISC TLCE TMVE TSCV TSIE TSME TUSB",
    "US-TDAQ.png": "US: TMGN TSPY",
    "US-TDS.png": "US: TDS-PU TDS-PV",
    "US-TE.png": "FRA: T2T",
    "US-TEAM.png": "FRA: 48D",
    "US-TEL.png": "FRA: BZ4",
    "US-TELWY.png": "US: TOELF",
    "US-TEM.png": "FRA: F3M",
    "US-TEN.png": "US: TEN-PE TEN-PF",
    "US-TENB.png": "FRA: TE7 LSE: 0ZC0",
    "US-TEZNY.png": "FRA: UEI",
    "US-TFC.png": "FRA: BBK US: TFC-PI TFC-PO TFC-PR",
    "US-TFIN.png": "US: TFIN-P",
    "US-TGB.png": "LSE: TKO",
    "US-THC.png": "FRA: THC1",
    "US-THIR.png": "US: THLV THMR",
    "US-THNBY.png": "FRA: K8B",
    "US-TIGO.png": "FRA: M4M1",
    "US-TIIAY.png": "FRA: TQI0",
    "US-TKAMY.png": "FRA: TKA",
    "US-TKOMF.png": "US: TKOMY",
    "US-TKR.png": "FRA: TKH",
    "US-TLRY.png": "FRA: 2HQ0",
    "US-TLX.png": "ASX: TLX",
    "US-TMDX.png": "FRA: 8T8",
    "US-TMFC.png": "US: TMFE TMFG TMFM TMFS TMFX",
    "US-TMTNF.png": "US: TMTNY",
    "US-TOAK.png": "US: TOAO TSPX",
    "US-TOST.png": "FRA: 71Y",
    "US-TPFC.png": "US: TPFG TPFI TPHD TPIF TPLC TPSC",
    "US-TPG.png": "FRA: B81 US: TPGXL TRTX TRTX-PC",
    "US-TPL.png": "FRA: 9WY",
    "US-TPLWF.png": "ASX: TPW",
    "US-TREX.png": "FRA: TRR",
    "US-TRMB.png": "FRA: TB5",
    "US-TRMD.png": "FRA: 1T4",
    "US-TS.png": "FRA: TW10 US: TNRSF",
    "US-TT.png": "FRA: 2IS",
    "US-TTDKF.png": "US: TTDKY",
    "US-TTEK.png": "FRA: TT6",
    "US-TTMI.png": "FRA: TT1",
    "US-TW.png": "FRA: 4T0",
    "US-TWST.png": "FRA: 0ME",
    "US-TXRH.png": "FRA: ROW",
    "US-TYL.png": "FRA: TYP",
    "US-TYOYF.png": "US: TYOYY",
    "US-U.png": "FRA: US3",
    "US-UA.png": "US: UAA",
    "US-UAL.png": "LSE: 0LIU",
    "US-UBSFY.png": "FRA: UEN PAR: UBI",
    "US-UCBJY.png": "FRA: UNC",
    "US-UGI.png": "FRA: 3U6",
    "US-UHAL.png": "US: UHAL-B",
    "US-UI.png": "FRA: 3UB",
    "US-UMBF.png": "FRA: UMB",
    "US-UMH.png": "US: UMH-PD",
    "US-UMICY.png": "FRA: NVJP",
    "US-UNCFF.png": "FRA: CRIN US: UNCRY",
    "US-UNF.png": "FRA: U1N",
    "US-UPMMY.png": "FRA: RPL1",
    "US-UPST.png": "FRA: 855",
    "US-USFD.png": "FRA: UFH",
    "US-USLRF.png": "ASX: USL",
    "US-UTHR.png": "FRA: UTH",
    "US-UUUU.png": "ASX: EF2",
    "US-UVV.png": "LSE: 0LJD",
    "US-VACNY.png": "FRA: 19V",
    "US-VG.png": "FRA: DW3",
    "US-VIAV.png": "FRA: UNS1",
    "US-VICR.png": "FRA: VCV",
    "US-VISN.png": "FRA: CM9",
    "US-VIV.png": "FRA: TNE5 US: TELFY",
    "US-VLOWY.png": "PAR: VK",
    "US-VLTO.png": "FRA: RZ2",
    "US-VLVLY.png": "FRA: 8JO1 VOL1",
    "US-VLY.png": "FRA: VNB US: VLYPN VLYPO VLYPP",
    "US-VNOM.png": "FRA: 1XJ",
    "US-VOYA.png": "FRA: V0Y US: VCOB VMSB VOYA-PB VUSI",
    "US-VRT.png": "FRA: 49V",
    "US-VSH.png": "FRA: VHY",
    "US-VSNT.png": "FRA: X06",
    "US-VSXY.png": "FRA: 8FR",
    "US-VTRS.png": "FRA: VIA",
    "US-VWDRY.png": "FRA: VWSB US: VWSYF",
    "US-WAFD.png": "US: WAFDP",
    "US-WAL.png": "FRA: WEA US: WAL-PA",
    "US-WBIG.png": "US: WBIY",
    "US-WCC.png": "FRA: WP7",
    "US-WCPB.png": "US: WMSB",
    "US-WEEI.png": "US: YLDW",
    "US-WEN.png": "FRA: TQK",
    "US-WEX.png": "FRA: WL9",
    "US-WFC.png": "FRA: NWT US: WFC-PA WFC-PC WFC-PD WFC-PL WFC-PY WFC-PZ",
    "US-WGXRF.png": "ASX: WGX",
    "US-WING.png": "FRA: WST",
    "US-WLY.png": "US: WLYB",
    "US-WMS.png": "FRA: 6DA",
    "US-WRTBY.png": "FRA: MTA",
    "US-WSBC.png": "US: WSBCO",
    "US-WSO.png": "US: WSO-B",
    "US-WTFC.png": "US: WTFCN",
    "US-WTRG.png": "FRA: A2A",
    "US-WULF.png": "FRA: ZT8",
    "US-WWD.png": "FRA: WW1",
    "US-XYZ.png": "ASX: XYZ FRA: SQ3",
    "US-Z.png": "FRA: 0ZG2 US: ZG",
    "US-ZBRA.png": "FRA: ZT1A",
    "US-ZETA.png": "FRA: 8EO",
    "US-ZFSVF.png": "FRA: ZFIN US: ZURVY",
    "US-ZKBGF.png": "LSE: 0GOZ 0MKF 0ML3 0VQH 0VQK 0VR3 0VR5 0VR6 0VR7 0VR8 0VR9 0VRA 0VRB US: ZKBHF",
    "US-ZM.png": "FRA: 5ZM",
  },
  chip: {
    "#065284": "US: FDMT",
    "#068464": "LSE: NSI",
    "#090d81": "LSE: 0Q42",
    "#0f687a": "JSE: AIP",
    "#10707a": "LSE: 0AC1",
    "#155175": "LSE: TMI TMIP",
    "#17735d": "US: JNPR",
    "#1c416e": "FRA: VS3 US: VSEC",
    "#1d426d": "US: NS",
    "#1f4e6a": "US: ENV",
    "#235967": "LSE: RBD",
    "#265364": "US: SEAS",
    "#265763": "US: SWAV",
    "#282c62": "US: SJW",
    "#283662": "US: PGRE",
    "#283862": "US: SRC",
    "#283e62": "US: SUM",
    "#284862": "US: PLL",
    "#285362": "US: CHX",
    "#286259": "US: GMRE LPTH",
    "#625528": "US: NGD",
    "#682230": "US: HAYN",
    "#741b16": "US: HBI",
    "#763913": "US: DFS",
    "#815208": "JSE: MCG",
    "#840606": "FRA: MRS",
  },
  houses: [
    ["US-ACWI.png","ishares|ish"],
    ["US-BIV.png","vanguard"],
    ["US-BIL.png","spdr|ssga spdr|state street"],
    ["US-BKLN.png","invesco"],
    ["US-HYLB.png","xtrackers|dws"],
    ["PAR-AMUN.png","amundi|lyxor"],
    ["LSE-0LY1.png","wisdomtree"],
    ["JSE-FNBGEG.png","ubs|etracs"],
    ["PAR-BNP.png","bnp paribas"],
    ["US-CIBR.png","first trust"],
    ["LSE-JAGI.png","jpmorgan|jpm|jp morgan|j.p. morgan"],
    ["US-ANGL.png","vaneck"],
    ["LSE-HSBA.png","hsbc"],
    ["US-BUG.png","global x"],
    ["LSE-LGEN.png","l&g|legal & general"],
    ["US-ANSS-2.png","leverage shares|incomeshares"],
    ["LSE-FAS.png","fidelity"],
    ["US-AAPR.png","innovator"],
    ["LSE-AIPG.png","hanetf"],
    ["US-AAPD.png","direxion"],
    ["US-BITI.png","proshares"],
    ["ASX-A200.png","betashares"],
    ["LSE-0R3G.png","goldman sachs"],
    ["US-FLIN.png","franklin|templeton"],
    ["US-MINT.png","pimco"],
    ["US-BAR.png","graniteshares"],
    ["FRA-ALV.png","allianz"],
    ["LSE-0MPW.png","deka"],
    ["US-JFR.png","nuveen"],
    ["US-AAAD.png","pgim"],
    ["US-AIPO.png","defiance"],
    ["US-TBIT.png","21shares"],
    ["LSE-0HFH.png","ossiam"],
    ["US-COWZ.png","pacer"],
    ["US-AVDE.png","avantis"],
    ["US-AIS.png","yieldmax"],
    ["US-KWEB.png","kraneshares"],
    ["US-AAOX.png","tradr"],
    ["US-MAGS.png","roundhill"],
    ["US-DFAE.png","dimensional|dfa"],
    ["LSE-0QZZ.png","blackrock"],
    ["LSE-0K91.png","flexshares|northern trust"],
    ["US-AGGH.png","simplify"],
    ["US-BITQ.png","bitwise"],
    ["LSE-ESCT.png","janus henderson"],
    ["LSE-0KNY.png","t. rowe price"],
    ["US-EFR.png","eaton vance"],
    ["US-AB.png","alliancebernstein"],
    ["US-CGBI.png","capital group"],
    ["US-AAPX.png","t-rex"],
    ["US-ACP.png","abrdn|aberdeen"],
    ["US-CAGE.png","calamos"],
    ["US-ABI.png","victoryshares"],
    ["US-BCPL.png","bny mellon"],
    ["US-BLOK.png","amplify"],
    ["US-ARKB.png","ark"],
    ["LSE-SDR.png","schroder|schroders"],
    ["LSE-0MK3.png","sprott"],
    ["US-ACGO.png","hartford"],
    ["US-BBBI.png","bondbloxx"],
    ["US-DGLEF.png","robeco"],
    ["US-BRRR.png","coinshares"],
    ["US-BLDG.png","cambria"],
    ["US-APRZ.png","trueshares"],
    ["LSE-GSCT.png","columbia"],
    ["US-BNDI.png","neos"],
    ["LSE-BRIK.png","rize"],
    ["US-NBCM.png","neuberger berman"],
    ["US-BTO.png","john hancock"],
    ["US-ABND.png","american century"],
    ["US-AGGS.png","harbor"],
    ["US-SCHO.png","schwab"],
    ["US-ABUF.png","aptus"],
    ["US-AAEQ.png","alpha architect"],
    ["LSE-0KO5.png","principal"],
    ["US-ZKBGF.png","swisscanto"],
    ["US-CAPE.png","doubleline"],
    ["US-ASST.png","strive"],
    ["US-FCSH.png","federated hermes"],
    ["US-CANC.png","tema"],
    ["LSE-0QYU.png","morgan stanley"],
    ["US-DVND.png","touchstone"],
    ["US-BTC.png","grayscale"],
    ["LSE-0UB6.png","lazard"],
    ["US-ECF-PA.png","gabelli"],
    ["US-AFIX.png","allspring"],
    ["US-DRES.png","gmo"],
    ["US-BITX.png","volatility shares"],
    ["US-CNS.png","cohen & steers"],
    ["US-NMR.png","nomura"],
    ["US-PBDC.png","putnam"],
    ["US-ASIA.png","matthews"],
    ["US-TMFC.png","motley fool"],
    ["US-BCFN.png","baron"],
    ["US-BRCE.png","mfs"],
    ["US-GBAB.png","guggenheim"],
    ["US-TBLD.png","thornburg"],
    ["US-OAKG.png","oakmark"],
    ["US-HRSK.png","toews"],
    ["US-PRXG.png","praxis"],
    ["US-PBCS.png","portfolio building block"],
    ["US-NSIG.png","north square"],
    ["US-KEI.png","kayne"],
    ["LSE-0KU1.png","rj"],
    ["US-CBIL.png","corgi"],
    ["US-HBR.png","canary"],
    ["US-CLOO.png","nyli|nylim"],
    ["US-TABD.png","transamerica"],
    ["US-BD.png","russell investments"],
    ["US-PQUS.png","pictet"],
    ["US-FCBBF.png","fineco am"],
    ["PAR-CM5E.png","cm-am"],
    ["PAR-OFIEU.png","ofi invest|global platform sicav - ofi invest"],
  ],
  saHouses: [
    ["JSE-STX40.png","satrix"],
    ["JSE-SYFANG.png","sygnia|itrix"],
    ["JSE-APACXJ.png","10x|coreshares"],
    ["JSE-ETF500.png","1nvest"],
    ["JSE-CML.png","coronation"],
    ["JSE-91DINC.png","ninety one"],
    ["JSE-OMU.png","old mutual"],
    ["JSE-SLM.png","sanlam|sim"],
    ["JSE-MTM.png","momentum"],
    ["JSE-DSY.png","discovery"],
    ["JSE-ABG.png","absa|newfunds|newwave"],
    ["JSE-FNBEQF.png","fnb"],
    ["JSE-BTN.png","investec"],
    ["JSE-SBCOP.png","standard bank"],
    ["JSE-ASHGEQ.png","ashburton"],
    ["JSE-AFH.png","alexander forbes|alexforbes"],
    ["JSE-AMPSTI.png","amplify"],
    ["JSE-27FLCE.png","27four"],
    ["JSE-ORBIGG.png","oribi"],
    ["JSE-AQUA.png","prescient"],
    ["JSE-AGOGE.png","allan gray"],
    ["JSE-AWWHC.png","anchor"],
    ["LSE-MNG.png","m&g"],
    ["HOUSE-psg.co.za.png","psg"],
    ["HOUSE-nedgroupinvestments.co.za.png","nedgroup"],
    ["HOUSE-36one.co.za.png","36one"],
    ["HOUSE-truffle.co.za.png","truffle"],
    ["HOUSE-fairtree.com.png","fairtree"],
    ["HOUSE-camissa-am.com.png","camissa"],
    ["HOUSE-aylett.co.za.png","aylett"],
    ["HOUSE-lauriumcapital.com.png","laurium"],
    ["HOUSE-granate.co.za.png","granate"],
    ["HOUSE-abax.co.za.png","abax"],
    ["HOUSE-perpetua.co.za.png","perpetua"],
    ["HOUSE-merchantwestinvestments.co.za.png","merchant west"],
    ["HOUSE-saffronwealth.com.png","saffron"],
    ["HOUSE-citadel.co.za.png","citadel"],
    ["HOUSE-clucasgray.co.za.png","clucasgray"],
  ],
};
// <<< LOGO_MANIFEST_END

let _logoIndex = null;
function logoIndex() {
  if (_logoIndex) return _logoIndex;
  const map = Object.create(null);
  const each = (packed, fn) => {
    let market = '';
    for (const w of packed.split(/\s+/)) {
      if (w.endsWith(':')) market = w.slice(0, -1);
      else if (w) map[market + ':' + w] = fn(market, w);
    }
  };
  each(LOGO_PACK.own, (m, t) => ({ f: m + '-' + t + '.png' }));
  for (const f of Object.keys(LOGO_PACK.shared)) { const v = { f }; each(LOGO_PACK.shared[f], () => v); }
  for (const c of Object.keys(LOGO_PACK.chip)) { const v = { c }; each(LOGO_PACK.chip[c], () => v); }
  _logoIndex = map;
  return map;
}

// A fund in no list (a unit trust, or an ETF newer than the pack) takes the mark of
// the house its name begins with. The name must also SAY it is a fund, because a
// house can share its name with a company: "Principal" is a listed insurer.
// Unit trusts are the exception; their Morningstar id is proof enough.
const FUND_WORD = /\b(etf|etn|etc|etp|etps|ametf|amc|ucits|fund|funds|index|unit trust|fof|feeder)\b/;
const UNIT_TRUST_ID = /^F[0-9A-Z]{9}$/;
let _houseRows = null;
function houseRows() {
  if (_houseRows) return _houseRows;
  // Longest name first, so "first trust" is tried before a shorter "first".
  const rows = (list) => list.flatMap(([f, names]) => names.split('|').map(n => ({ n, hit: { f } })))
    .sort((a, b) => b.n.length - a.n.length);
  return (_houseRows = { sa: rows(LOGO_PACK.saHouses), world: rows(LOGO_PACK.houses) });
}
function houseFor(ticker, market, name) {
  if (!name || market === 'CRYPTO') return null;
  const s = String(name).toLowerCase().replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  if (!FUND_WORD.test(s) && !UNIT_TRUST_ID.test(ticker)) return null;
  const sa = market === 'JSE' || market === 'TFSA';
  const row = houseRows()[sa ? 'sa' : 'world'].find(({ n }) => s.startsWith(n) && !/[a-z0-9]/.test(s[n.length] || ' '));
  return row ? row.hit : null;
}

// Market-scoped so `SOL` cannot resolve Sasol art for Solana (see the logo spec).
// { f: file } | { c: colour for the monogram } | null. `name` is optional.
function logoFor(ticker, market, name) {
  if (!ticker || !market) return null;
  const hit = logoIndex()[market + ':' + ticker] || null;
  return hit && hit.f ? hit : houseFor(String(ticker), market, name) || hit;
}

return { RIBBON_CATALOG, RIBBON_CATALOG_MAP, INDICATOR_INFO, BUILTIN_MACRO, SECTOR_ETF, SECTOR_FWD_PE, MARKETS, APP_THEMES, appTheme, DISPLAY_CURRENCIES, CURRENCY_SYMBOLS, ROTATION_COPY, ROTATION_GLOSSARY, ROTATION_SECTOR_SHORT, heatIndustry, get LOGO_MANIFEST() { return logoIndex(); }, logoFor,
  SPLIT_SECTORS, FUND_SPLITS, FUND_TICKERS, FUND_NAME_SKIP, FUND_NAME_NEAR, FUND_NAME_RULES };
});
