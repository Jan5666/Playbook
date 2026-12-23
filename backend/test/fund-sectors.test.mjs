// A share's sector, and what a fund is made of. Rules:
// docs/superpowers/specs/2026-12-23-fund-sector-splits-design.md
//   A the tables   B matching a fund by name   C the sums   D what the screener says
//   E which answer wins   F the corrections   G reading a fact sheet   H the requests   I wiring
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const C = require('../../pb-core.js'), T = require('../../pb-content.js');
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const window = { PBCore: C, PBContent: T };
vm.runInContext(read('data.js'), vm.createContext({ window }));
const D = window.PB_DATA;
let fails = 0;
const ok = (n, c, got) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  got ' + JSON.stringify(got))); };
const eq = (n, a, b) => ok(n, JSON.stringify(a) === JSON.stringify(b), a);
const S = T.SPLIT_SECTORS;
const sector = (t, m) => D.findSector(t, m).sector;

// ── A. The tables ──
const total = w => w.reduce((n, x) => n + x, 0);
eq('A1 every split has a number for each sector', Object.entries(T.FUND_SPLITS).filter(([, f]) => f.w.length !== S.length || f.w.some(x => !(x >= 0))).map(x => x[0]), []);
eq('A2 ...that add up to 100% (cash left out)', Object.entries(T.FUND_SPLITS).filter(([, f]) => Math.abs(total(f.w) - 100) > 1.5 && !(total(f.w) > 96 && f.asOf < '2025-12')).map(([k, f]) => [k, total(f.w)]), []);
ok('A3 ...with a date and a name of its own', Object.values(T.FUND_SPLITS).every(f => /^\d{4}-\d\d-\d\d$/.test(f.asOf) && f.name) && new Set(Object.values(T.FUND_SPLITS).map(f => f.name)).size === Object.keys(T.FUND_SPLITS).length);
eq('A4 the sectors are ones the app has', S.filter(s => !D.SECTOR_CANON.includes(s)), []);
const listed = Object.entries(T.FUND_TICKERS).flatMap(([m, ids]) => Object.entries(ids).flatMap(([id, list]) => list.split(' ').map(t => ({ m, id, t: t.replace('~', '') }))));
eq('A5 every listed fund points at a split', listed.filter(x => !T.FUND_SPLITS[x.id]), []);
eq('A6 no fund is listed twice', listed.map(x => x.m + ':' + x.t).filter((k, i, all) => all.indexOf(k) !== i), []);
eq('A7 none of them is filed under one sector, which would block its split', listed.filter(x => !D.fundSplit(x.t, x.m)), []);
eq('A8 a name rule points at a split too', T.FUND_NAME_RULES.filter(r => r[2] && !T.FUND_SPLITS[r[2].replace('~', '')]), []);

// ── B. By name ──
const by = n => { const r = C.matchFundSplit('', 'US', n, T); return r ? (r.near ? '~' : '') + r.id : null; };
const NAMES = {
  'Vanguard S&P 500 UCITS ETF': 'sp500', '1nvest S&P500 Index Feeder ETF Accum Units A ZAR': 'sp500', 'SPDR S&amp;P 500 ETF Trust': 'sp500',
  'Invesco EQQQ Nasdaq-100 UCITS ETF Dist': 'ndx', 'Satrix Nasdaq 100 ETF Accum Units ZAR': 'ndx', 'iShares Core MSCI World UCITS ETF': 'world',
  'Sygnia Itrix MSCI World': 'world', 'iShares MSCI ACWI ETF': 'acwi', 'Vanguard FTSE All-World UCITS ETF': '~acwi', '10X Total World Stock Feeder': '~acwi',
  'Vanguard FTSE All World Ex US ETF': '~worldxus', 'iShares Core MSCI Total International Stock ETF': '~worldxus', 'iShares MSCI EAFE ETF': '~worldxna',
  'Satrix MSCI Emerging Markets ETF': 'em', 'iShares MSCI EM UCITS ETF USD (Dist)': 'em', 'Vanguard FTSE Emerging Markets ETF': '~em', '1NVEST MSCI EM Asia Index Feeder': 'emasia',
  'FNB Top 40 ETF': 'jse40', 'SATRIX 40 Tracking Securities': 'jse40', 'Satrix Capped All Share ETF': 'jsecap', 'Invesco S&P 500 Equal Weight ETF': 'sp500eq',
  'Vanguard S&P 500 Growth ETF': '~usgrowth', 'iShares Russell 1000 Value Index Fund': '~usvalue', 'State Street SPDR S&P MIDCAP 400 ETF Trust': 'sp400',
  'Vanguard S&P Small-Cap 600 ETF': 'sp600', 'iShares Russell 2000 Index Fund': 'r2000', 'Vanguard Total Stock Market ETF': '~r3000', 'Amundi CAC 40 UCITS ETF': 'cac40',
  'iShares Core FTSE 100 UCITS ETF GBP (Dist)': 'uk100', 'Satrix MSCI World ESG Enhanced ETF': '~world', 'Sygnia Itrix EuroStoxx 50 ETF': 'euro50',
};
eq('B1 an index fund is known by its name', Object.entries(NAMES).filter(([n, id]) => by(n) !== id).map(([n]) => [n, by(n)]), []);
eq('B2 part of an index, a bet on it, or someone\'s own picks is not the index', ['1nvest S&P 500 Info Tech ETF', 'ProShares UltraPro Short S&P 500', 'Direxion Daily S&P 500 Bull 3X Shares',
  'Satrix MSCI World Islamic Feeder ETF ZAR', 'iShares MSCI World Small Cap UCITS ETF', '10X S&P Global Dividend Aristocrats ETF', 'Sygnia Itrix MSCI Emerging Markets 50 ETF', 'iShares MSCI Emerging Markets ex China ETF',
  'Coronation Global Emerging Markets ETF', 'iShares MSCI World Financials', 'Global X S&P 500 Covered Call ETF', 'iShares MSCI World Value Factor', 'CoreShares Wealth Next 40 Equal Weighted ETF', 'ProShares S&P 500 Ex-Technology ETF',
  'FNB World Government Bond ETF', 'iShares J.P. Morgan USD Emerging Markets Bond ETF', '', null].filter(n => by(n)).map(n => [n, by(n)]), []);
const shares = [['US', D.US_SUGGESTIONS], ['JSE', D.JSE_SUGGESTIONS], ['LSE', D.LSE_SUGGESTIONS], ['ASX', D.ASX_SUGGESTIONS]].flatMap(([m, l]) => (l || []).map(s => [m, s.ticker, s.name]))
  .filter(([m, t]) => !['ETFs & Funds', 'Other'].includes(sector(t, m)));
ok('B3 no company or one-sector fund in the app\'s lists gets a split', shares.length > 150 && !shares.some(([m, t, n]) => D.fundSplit(t, m, { name: n })), shares.filter(([m, t, n]) => D.fundSplit(t, m, { name: n })));
eq('B4 a tax-free account finds the same split', D.fundSplit('STX500', 'TFSA'), D.fundSplit('STX500', 'JSE'));

// ── C. The sums ──
for (const id of Object.keys(T.FUND_SPLITS)) { const r = C.splitRows(T.FUND_SPLITS[id].w, S), t = Math.round(total(r.map(x => x.weight)) * 10) / 10; if (t !== 100 || r.some((x, i) => i && x.weight > r[i - 1].weight && i > 1)) ok('C1 ' + id + ' adds up to exactly 100, largest first', false, r); }
eq('C2 nothing in, nothing out', [C.splitRows([], S), C.splitRows(null, S)], [[], []]);
const row = (s, industry, cap, float, close) => ({ s, d: [industry, cap, float, close] });
const index = { data: [row('NASDAQ:GOOGL', 'Internet Software/Services', 400, 50, 10), row('NASDAQ:GOOG', 'Internet Software/Services', 400, 50, 10), row('NYSE:XOM', 'Integrated Oil', 200, 100, 30), row('NYSE:ZZZZ', 'Major Banks', 100, null, 50)] };
const split = C.indexSplit(index, S, D.sectorOfTvSymbol);
eq('C3 two share classes of one company count once, by what can be traded', [split.rows, split.placed, split.w[1], split.w[7], split.w[5]], [4, 1, 44.4, 44.4, 11.1]);
eq('C4 the Dow goes by price alone', C.indexSplit(index, S, D.sectorOfTvSymbol, true).w.filter(Boolean), [20, 50, 30]);
eq('C5 our own sector beats the screener\'s industry', C.indexSplit({ data: [row('JSE:NPN', 'Internet Software/Services', 1, 100, 1)] }, S, D.sectorOfTvSymbol).w[2], 100);
eq('C6 no list, no answer', [C.indexSplit({ data: [] }, S, D.sectorOfTvSymbol), C.indexSplit(null, S, D.sectorOfTvSymbol)], [null, null]);
const sp = T.FUND_SPLITS.sp500, fresh = (o = {}) => ({ rows: 503, placed: 1, w: sp.w, ...o });
eq('C7 a short, unplaced or wildly different answer is not used', [fresh(), fresh({ rows: 300 }), fresh({ rows: 900 }), fresh({ placed: 0.8 }), fresh({ w: S.map((_, i) => i ? 0 : 100) }), null].map(x => C.indexSplitOk(x, sp)), [true, false, false, false, false, false]);
eq('C8 listings by their TradingView name', [C.listingFromTv('NYSE:BRK.B'), C.listingFromTv('LSE:BP.'), C.listingFromTv('EURONEXT:MC').map(x => x.market), C.listingFromTv('GPW:ALE'), C.listingFromTv('')],
  [[{ market: 'US', ticker: 'BRK-B' }], [{ market: 'LSE', ticker: 'BP' }], ['PAR', 'AMS'], [], []]);

// ── D. What the screener says ── (real answers, 23 Dec 2026)
const said = C.parseSectorScan({ data: [
  { s: 'AMEX:XLK', d: ['Technology Select Sector SPDR ETF', 'fund', 'Investment Trusts/Mutual Funds', 'Equity', 'Sector', 'Information technology'] },
  { s: 'AMEX:TLT', d: ['iShares 20+ Year Treasury Bond ETF', 'fund', null, 'Fixed income', 'Government, treasury', 'Investment grade'] },
  { s: 'AMEX:SLV', d: ['iShares Silver Trust', 'fund', null, 'Commodities', 'Precious metals', 'Silver'] },
  { s: 'NASDAQ:IBIT', d: ['iShares Bitcoin Trust', 'fund', null, 'Currency', 'Pair', 'Long Bitcoin, short USD'] },
  { s: 'JSE:NEWEUR', d: ['NewWave Euro ETN', 'fund', null, 'Currency', 'Pair', 'Long EUR, short ZAR'] },
  { s: 'JSE:EASYAI', d: ['EasyETFs AI World', 'fund', null, 'Equity', 'Sector', 'Theme'] },
  { s: 'JSE:AGOGE', d: ['Allan Gray-Orbis Global Equity Feeder AMETF', 'fund', null, 'Equity', 'Size and style', 'Total market'] },
  { s: 'NYSE:XYZW', d: ['A Bank', 'stock', 'Regional Banks', null, null, null] }, { s: 'NYSE:WARR', d: ['A Warrant', 'warrant', 'Regional Banks'] } ] },
  ['XLK', 'TLT', 'SLV', 'IBIT', 'XYZW', 'WARR', 'NONE'].map(t => ({ key: t, symbols: C.marketCapSymbols(t, 'US') })).concat(['NEWEUR', 'EASYAI', 'AGOGE'].map(t => ({ key: t, symbols: C.marketCapSymbols(t, 'TFSA') }))));
eq('D1 funds and shares', Object.fromEntries(Object.entries(said).map(([k, v]) => [k, v.sector])), { XLK: 'Technology', TLT: 'Bonds & Income', SLV: 'Gold & Commodities', IBIT: 'Crypto', XYZW: 'Financial Services', NEWEUR: 'Bonds & Income', EASYAI: null, AGOGE: 'ETFs & Funds' });
eq('D2 Yahoo\'s answer, for exactly this symbol', [C.parseSectorSearch({ quotes: [{ symbol: 'NPN.F', sector: 'X' }, { symbol: 'NPN.JO', sector: 'Consumer Cyclical', industry: 'Internet Retail' }] }, 'npn.jo'), C.parseSectorSearch({ quotes: [{ symbol: 'STX40.JO' }] }, 'STX40.JO'), C.parseSectorSearch(null, 'A')],
  [{ sector: 'Consumer Cyclical', industry: 'Internet Retail' }, null, null]);

// ── E. Which answer wins ──
const saved = { 'JSE:STX40': [{ sector: 'Energy', weight: '60' }, { sector: 'Utilities', weight: 40 }, { sector: '', weight: 5 }, { sector: 'Energy', weight: 'x' }], 'US:VOO': [] };
eq('E1 what the user chose, cleaned up', D.savedSplit('STX40', 'JSE', saved), [{ sector: 'Energy', weight: 60 }, { sector: 'Utilities', weight: 40 }]);
eq('E2 ...counts in the tax-free account too', D.savedSplit('STX40', 'TFSA', saved).length, 2);
eq('E3 nothing chosen', [D.savedSplit('VOO', 'US', saved), D.savedSplit('NPN', 'JSE', saved), D.savedSplit('NPN', 'JSE', null)], [null, null, null]);
const old = (s, extra) => ({ sector: s, industry: s, at: 1, ...extra });
const pick = (t, m, e, name) => D.savedSectorPick(t, m, name, { [m + ':' + t]: e });
eq('E4 a pick saved the old way still counts', [pick('AAPL', 'US', old('Healthcare')), D.savedSectorPick('NPN', 'TFSA', null, { 'JSE:NPN': old('Technology') })], ['Healthcare', 'Technology']);
eq('E5 ...but not what the app itself had detected, then or now', [pick('NPN', 'JSE', old('Communication Services')), pick('NPN', 'TFSA', old('Communication Services')), pick('AAPL', 'US', old('Technology')), pick('XYZ1', 'US', old('Healthcare'), 'Acme Pharmaceuticals')], [null, null, null, null]);
eq('E6 ...nor what was looked up', [pick('AAPL', 'US', { sector: 'Healthcare', industry: 'Drug Manufacturers' }), pick('AAPL', 'US', old('Healthcare', { kind: 'stock' })), pick('AAPL', 'US', { sector: null, industry: null })], [null, null, null]);
const res = (t, m, o) => D.resolveSector(t, m, o).sector;
eq('E7 lists, then the lookup, then the stock card, then the name', [res('AAPL', 'US', { cache: { 'US:AAPL': { sector: 'Energy', industry: 'Oil', kind: 'stock' } } }), res('ZZZZ', 'US', { cache: { 'US:ZZZZ': { sector: 'Energy', industry: 'Oil', kind: 'stock' } }, name: 'First Bank' }),
  res('ZZZZ', 'US', { fundamentals: { 'US:ZZZZ': { data: { sector: 'Healthcare' } } }, name: 'First Bank' }), res('ZZZZ', 'US', { name: 'First Bank' }), res('ZZZZ', 'US', {})], ['Technology', 'Energy', 'Healthcare', 'Financial Services', 'Other']);
eq('E8 a fund the lookup found but could not place', [res('ZZZZ', 'JSE', { cache: { 'JSE:ZZZZ': { sector: null, kind: 'fund', name: 'Acme Best Picks' } } }), res('ZZZZ', 'JSE', { cache: { 'JSE:ZZZZ': { sector: null, kind: 'fund', name: 'Ivy AI Innovation Technology' } } })], ['ETFs & Funds', 'Technology']);
eq('E9 the looked-up name finds the split when the ticker is new to us', D.fundSplit('ZZZZ', 'LSE', { cache: { 'LSE:ZZZZ': { sector: 'ETFs & Funds', kind: 'fund', name: 'Acme S&P 500 UCITS ETF' } } }).id, 'sp500');
eq('E10 never for something looked up as a share', D.fundSplit('ZZZZ', 'LSE', { name: 'MSCI World Holdings plc', cache: { 'LSE:ZZZZ': { sector: 'Financial Services', kind: 'stock' } } }), null);
const newer = { sp500: { asOf: '2027-06-01', w: [50, 50, 0, 0, 0, 0, 0, 0, 0, 0, 0] } };
eq('E11 newer numbers are used', [D.fundSplit('VOO', 'US', { live: newer }).weights.length, D.fundSplit('VOO', 'US', { live: newer }).asOf], [2, '2027-06-01']);
eq('E12 older or broken ones are not', [{ sp500: { asOf: '2020-01-01', w: newer.sp500.w } }, { sp500: { asOf: '2027-06-01', w: [1] } }, { sp500: null }].map(live => D.fundSplit('VOO', 'US', { live }).asOf), [sp.asOf, sp.asOf, sp.asOf]);
eq('E13 a coin is never a fund', D.fundSplit('SPY', 'CRYPTO', { name: 'S&P 500' }), null);

// ── F. The corrections ── (Yahoo, 23 Dec 2026)
const FIXED = { 'JSE:NPN': 'Consumer Cyclical', 'JSE:PRX': 'Consumer Cyclical', 'AMS:PRX': 'Consumer Cyclical', 'JSE:VAL': 'Basic Materials', 'JSE:SOL': 'Basic Materials', 'JSE:EXX': 'Energy', 'JSE:HMN': 'Real Estate',
  'JSE:STXIND': 'ETFs & Funds', 'US:DASH': 'Consumer Cyclical', 'US:TTD': 'Communication Services', 'US:VRT': 'Industrials', 'US:OKLO': 'Utilities', 'US:GOLD': 'Financial Services', 'US:B': 'Basic Materials', 'ASX:CPU': 'Financial Services', 'PAR:EL': 'Healthcare', 'JSE:APETNC': 'Technology' };
eq('F1 filed where they belong', Object.entries(FIXED).filter(([k, s]) => sector(k.split(':')[1], k.split(':')[0]) !== s), []);
eq('F2 unchanged: retailers and the like stay where they were', [sector('SHP', 'JSE'), sector('CLS', 'JSE'), sector('AAPL', 'US'), sector('MTN', 'JSE')], ['Consumer Defensive', 'Consumer Defensive', 'Technology', 'Communication Services']);
eq('F3 the heatmap files a share under the same sector', D.HEATMAPS.flatMap(h => h.constituents.filter(c => c.s !== sector(c.t, h.market)).map(c => h.market + ':' + c.t)), []);

// ── G. Reading a fact sheet ──
const g = t => Object.fromEntries(C.parseSectorText(t).map(r => [r.sector, r.weight]));
eq('G1 names, then numbers', g('Sector exposure as at 31 October 2026\nInformation Technology 30.92%\nFinancials 18,22%\nIndustrials 9.97%\nHealth Care 9.16%\nConsumer Discretionary 8.40%\nCash 23.3%'), { Technology: 30.92, 'Financial Services': 18.22, Industrials: 9.97, Healthcare: 9.16, 'Consumer Cyclical': 8.4 });
eq('G2 numbers, then names', g('As at 31 Oct 2026\n33.33% Basic Materials\n32.91% Financials\n9.95% Technology\n9.07% Consumer Staples\n14.7% Telecommunications'), { 'Basic Materials': 33.33, 'Financial Services': 32.91, Technology: 9.95, 'Consumer Defensive': 9.07, 'Communication Services': 14.7 });
eq('G3 the fund\'s own column, not the benchmark\'s', g('Sector | Fund | Index\nEnergy | 40.0 | 41.0\nUtilities | 60.0 | 59.0'), { Energy: 40, Utilities: 60 });
eq('G4 each name and number on a line of its own, as OCR sometimes has it', [g('Energy\n40.0\nUtilities\n60.0'), g('40.0%\nEnergy\n60.0%\nUtilities')], [{ Energy: 40, Utilities: 60 }, { Energy: 40, Utilities: 60 }]);
eq('G5 not a sector table', [g('Bought 10 shares of Bank Industrials'), g(''), g(null), g('Energy 5%\nUtilities 6%')], [{}, {}, {}, {}]);

// ── H. The requests ──
globalThis.window = globalThis;
const PBData = require('../../pb-data.js');
const calls = [];
const answer = (body, okay = true) => ({ ok: okay, status: okay ? 200 : 500, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
let screener = answer({ data: [{ s: 'JSE:FNBWDM', d: ['FNB MSCI World Feeder', 'fund', null, 'Equity', 'Size and style', 'Large cap'] }, { s: 'JSE:ZZZ', d: ['Z Bank', 'stock', 'Major Banks'] }, { s: 'JSE:QQQ1', d: ['Q Mines', 'stock', 'Steel'] }] });
globalThis.fetch = async (url, init) => {
  const u = decodeURIComponent(decodeURIComponent(String(url))); calls.push({ u, init });
  if (u.includes('scanner.tradingview.com')) return screener;
  return answer(u.includes('ZZZ.JO') ? { quotes: [{ symbol: 'ZZZ.JO', sector: 'Real Estate', industry: 'REIT' }] } : { quotes: [] });
};
const facts = await PBData.fetchSectorFacts([{ ticker: 'FNBWDM', market: 'TFSA' }, { ticker: 'ZZZ', market: 'JSE' }, { ticker: 'QQQ1', market: 'JSE' }]);
eq('H1 Yahoo\'s sector for a share, the screener\'s for the rest', [facts['TFSA:FNBWDM'].kind, facts['JSE:ZZZ'].sector, facts['JSE:ZZZ'].name, facts['JSE:QQQ1'].sector], ['fund', 'Real Estate', 'Z Bank', 'Basic Materials']);
ok('H2 one direct request for the lot, as a plain string', calls.filter(c => c.u.includes('scanner.tradingview.com')).length === 1 && typeof calls.find(c => c.u.includes('scanner')).init.body === 'string' && !calls.find(c => c.u.includes('scanner')).init.headers);
ok('H3 a fund is not looked up at Yahoo', !calls.some(c => c.u.includes('FNBWDM.JO')));
screener = answer({}, false);
eq('H4 no answer is not "not found"', await PBData.fetchSectorFacts([{ ticker: 'ZZZ', market: 'JSE' }]), null);
eq('H5 nothing to ask', await PBData.fetchSectorFacts([]), {});
const KIND = ['Packaged Software', 'Major Banks', 'Internet Software/Services', 'Motor Vehicles', 'Biotechnology', 'Industrial Machinery', 'Food Retail'];
const members = n => ({ data: Array.from({ length: n }, (_, i) => row('GPW:X' + i, KIND[i % 7], (i % 7 ? 1000 : 2500) + i, 100, 5)) });
screener = answer(members(503));
const whole = await PBData.fetchIndexSplit(sp, S, () => null);
ok('H6 a whole index comes back as a split', !!whole && whole.length === S.length && Math.abs(total(whole) - 100) < 1, whole);
screener = answer(members(200));
eq('H7 half an index does not', await PBData.fetchIndexSplit(sp, S, () => null), null);
eq('H8 a split without a member list is never asked for', await PBData.fetchIndexSplit(T.FUND_SPLITS.jse40, S, () => null), null);

// ── I. Wiring ──
const app = read('app.js'), views = read('pb-views.js'), modals = read('pb-modals.js');
ok('I1 the monthly splits are a cache, not a backup', /'pb\.fundSplits\.v1',/.test(app.split('const BACKUP_SKIP')[1].split(']);')[0]) && /name: 'fundSplits',\s+key: 'pb\.fundSplits\.v1'/.test(app));
ok('I2 every market is looked up, not only the US', /PBData\.fetchSectorFacts\(pending\)/.test(app) && !/fetchSectorStockAnalysis/.test(app));
ok('I3 the chart uses the user\'s split, then the fund\'s', /DATA\.savedSplit\(p\.ticker, p\.market, sectorWeights\) \|\| \(auto \? auto\.weights : \[\]\)/.test(views));
ok('I4 an import saves only what the user picked', /sector: sectorByRow\[r\.id\] \|\| null/.test(modals));
ok('I5 nothing the app worked out is saved as a choice', !/setSectorCache\(prev => \(\{ \.\.\.prev, \[priceKey\(data\.market/.test(app) && !/learned/.test(app.slice(app.indexOf('const importPositions'), app.indexOf('const sellPosition'))));

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
