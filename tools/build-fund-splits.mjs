// What the big indexes are made of, by sector, worked out from their members today.
//
//   node tools/build-fund-splits.mjs            print the lines for pb-content.js
//   node tools/build-fund-splits.mjs --write    and put them between its markers
//   node tools/build-fund-splits.mjs --check    look up every fund in FUND_TICKERS and print its name
//
// The app does the same sum itself about once a month (PBData.fetchIndexSplit), so this is
// only for refreshing the numbers it ships with. The other splits in FUND_SPLITS come from
// fact sheets and are typed in by hand; their `asOf` says how old they are.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const PBCore = require(path.join(ROOT, 'pb-core.js'));
const PBContent = require(path.join(ROOT, 'pb-content.js'));
const window = { PBCore, PBContent };
vm.runInContext(fs.readFileSync(path.join(ROOT, 'data.js'), 'utf8'), vm.createContext({ window }));
const DATA = window.PB_DATA;

// id, name, TradingView symbolset, weighed by share price alone
const INDEXES = [
  ['sp500', 'S&P 500', 'SP;SPX'], ['ndx', 'Nasdaq 100', 'NASDAQ;NDX'], ['dow', 'Dow Jones Industrial Average', 'DJ;DJI', true],
  ['r1000', 'Russell 1000', 'TVC;RUI'], ['r3000', 'Russell 3000 (all US shares)', 'TVC;RUA'], ['r2000', 'Russell 2000', 'TVC;RUT'],
  ['world', 'MSCI World', 'STOXX;SXW1E'], ['worldxna', 'Developed markets outside North America', 'STOXX;SXW0E'],
  ['europe', 'STOXX Europe 600', 'TVC;SXXP'], ['euro50', 'Euro Stoxx 50', 'TVC;SX5E'], ['uk100', 'FTSE 100', 'TVC;UKX'],
  ['dax', 'DAX', 'XETR;DAX'], ['cac40', 'CAC 40', 'EURONEXT;PX1'],
];
// Not here: the S&P/ASX 200 and anything South African. Their members include Rio, Newmont, BHP
// or BAT, listed there with only part of their shares, but the list gives each its whole size.
const scan = async query => (await fetch('https://scanner.tradingview.com/global/scan', { method: 'POST', body: JSON.stringify({ options: { lang: 'en' }, ...query }) })).json();
const today = new Date().toISOString().slice(0, 10);

if (process.argv.includes('--check')) {
  const all = Object.entries(PBContent.FUND_TICKERS).flatMap(([market, ids]) => Object.entries(ids).flatMap(([id, list]) =>
    list.split(' ').map(t => ({ id, near: t[0] === '~', market, ticker: t.replace('~', ''), key: market + ':' + t.replace('~', '') }))));
  const wanted = all.map(x => ({ key: x.key, symbols: PBCore.marketCapSymbols(x.ticker, x.market) }));
  const got = PBCore.parseSectorScan(await scan({ symbols: { tickers: [...new Set(wanted.flatMap(w => w.symbols))] }, columns: PBCore.SECTOR_COLUMNS }), wanted);
  for (const x of all) {
    const byName = got[x.key] && PBCore.matchFundSplit('', x.market, got[x.key].name, PBContent);
    console.log((x.near ? '~' : ' ') + x.id.padEnd(10), x.key.padEnd(12), got[x.key] ? got[x.key].kind + ' ' + got[x.key].name : 'NOT FOUND', byName ? (byName.id === x.id ? '' : '   << name says ' + byName.id) : '');
  }
} else {
  const lines = [], w = {};
  for (const [id, name, tv, byPrice] of INDEXES) {
    const got = PBCore.indexSplit(await scan({ symbols: { symbolset: ['SYML:' + tv] }, columns: PBCore.INDEX_COLUMNS, range: [0, 4000] }), PBContent.SPLIT_SECTORS, DATA.sectorOfTvSymbol, byPrice);
    if (!got || got.placed < 0.97) throw new Error(id + ': ' + JSON.stringify(got));
    w[id] = got.w;
    const old = PBContent.FUND_SPLITS[id];
    const moved = old ? got.w.map((x, i) => [PBContent.SPLIT_SECTORS[i], Math.round((x - old.w[i]) * 10) / 10]).filter(x => Math.abs(x[1]) >= 1).map(x => x.join(' ')).join(', ') : 'new';
    console.error(id, got.rows, 'members, placed', (got.placed * 100).toFixed(1) + '%', moved ? '| moved: ' + moved : '');
    lines.push(`  ${(id + ':').padEnd(10)} { name: '${name}', asOf: '${today}', tv: '${tv}', rows: ${got.rows}, ${byPrice ? 'byPrice: true, ' : ''}w: [${got.w.join(', ')}] },`);
  }
  // The world without the US has no list of its own: about 69% developed markets, 31% emerging.
  const em = PBContent.FUND_SPLITS.em.w;
  lines.push(`  ${'worldxus:'.padEnd(10)} { name: 'World shares outside the US', asOf: '${today}', w: [${w.worldxna.map((x, i) => Math.round((x * 0.69 + em[i] * 0.31) * 10) / 10).join(', ')}] },`);
  console.log(lines.join('\n'));
  if (process.argv.includes('--write')) {
    const file = path.join(ROOT, 'pb-content.js'), src = fs.readFileSync(file, 'utf8');
    const a = src.indexOf('INDEX_SPLITS_START\n') + 'INDEX_SPLITS_START\n'.length, b = src.indexOf('  // INDEX_SPLITS_END');
    if (a < 100 || b < a) throw new Error('markers not found in pb-content.js');
    fs.writeFileSync(file, src.slice(0, a) + lines.join('\n') + '\n' + src.slice(b));
  }
}
