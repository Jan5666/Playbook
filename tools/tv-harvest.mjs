// Harvest the ticker -> logo-slug map from TradingView's public screener and
// emit tools/logo-tv-ids.mjs (companies and coins, one slug per listing) and
// tools/logo-fund-ids.mjs (ETFs and closed-end funds, listed by fund house).
//
//   node tools/tv-harvest.mjs [--no-cache]
//
// WHY A HARVESTER AND NOT A LIVE LOOKUP
// The logo CDN is keyed by a curated slug ("capitec-bank-holdings"), not by a
// ticker, so nothing here can repeat the bare-ticker mistake that made MTN
// resolve to Vail Resorts: the slug is chosen by asking the screener for ONE
// EXCHANGE at a time, so JSE:SOL can only ever come back as Sasol's slug and
// never as ReneSola's. The generated file pins the answer, and every row
// carries the exchange's own description as a comment, which is what makes the
// map checkable by eye — the acceptance gate for this pack is a human, and a
// bare slug list would not be reviewable.
//
// Re-run this only to pick up newly listed instruments. The emitted file is
// committed; build-logos.mjs reads it and never calls the screener itself.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { collectUniverse } from './logo-universe.mjs';
import { fundArt } from './logo-funds.mjs';
import { isGenericSlug } from './logo-sources.mjs';
import { packKeys, unpackKeys } from './logo-pack.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, '.logo-cache');
const NO_CACHE = process.argv.includes('--no-cache');

// A plain request. The screener answers one with no browser user-agent and no
// tradingview.com origin/referer (measured 2026-12-11), so the harvester does
// not dress itself up as a browser.
const HEADERS = { 'content-type': 'application/json' };

// What an instrument IS, as the screener describes it: `type` plus the first
// entry of `typespecs`. Scottish Mortgage is `fund/closedend`, Vodacom is
// `stock/common`, a Satrix tracker is `fund/etf`.
const kindOf = (row) => `${row.d[3]}/${(row.d[4] || [])[0] || ''}`;

// market -> the screener region + exchange that lists it. TFSA is not an
// exchange: a tax-free account holds JSE-listed instruments, so it reuses JSE.
//
// `cover` is the LISTING policy: which rows get a slug even though no data.js
// section mentions them. Rows named by data.js are always covered — this is
// purely about breadth beyond the suggestions catalogue.
//
// Why breadth is needed at all: data.js is a suggestions catalogue, not an
// inventory of what can be held. Bittensor and Scottish Mortgage were both
// reported as "missing a logo" for the same reason — nothing was wrong with the
// pipeline, the instruments were simply never in the universe it built.
const EQUITY = new Set(['stock/common', 'stock/preferred', 'dr/']);
const COMPANY = new Set(['stock/common', 'dr/']);
const FUND = new Set(['fund/etf', 'fund/closedend']);
// Screener columns, by position in the `columns` list scanPage asks for. Market
// cap and AUM arrive in US dollars; a price is in the listing's own currency, and
// London's is in pence.
const capOf = (row) => +row.d[5] || 0;
const aumOf = (row) => +row.d[6] || 0;
const tradedOf = (row) => (+row.d[7] || 0) * (+row.d[8] || 0) / (row.d[9] === 'GBX' ? 100 : 1);
// "Big enough that somebody holds it." Two tests, because neither covers the
// other: a new listing has no market cap on record, and a family-held company
// can be worth billions and barely trade.
//
// The line was $10B until 2026-12-23, which left out 1 000 of the 1 066 US
// companies worth $2-10B that data.js does not name. Preferred lines are left out
// on purpose: the screener reports the ISSUER's cap against each of them. They
// come in as a second line of a company already covered (see "second lines").
const listedCompany = (row) => COMPANY.has(kindOf(row)) && (capOf(row) >= 300e6 || tradedOf(row) >= 5e6);
// Over the counter there is no size to go by (the cap is the foreign parent's),
// so only what actually changes hands.
const otcCompany = (row) => COMPANY.has(kindOf(row)) && tradedOf(row) >= 1e6;
const fundWorthListing = (row) => aumOf(row) >= 25e6 || tradedOf(row) >= 1e6;
// How the app (and Yahoo) write a code the venue spells its own way.
const spellUS = (t) => t.replace(/\/(?=P)/, '-').replace(/\./g, '-');   // BRK.B, BAC/PL
// London pads a two-letter code with a dot: VP. is held as VP.
const spellLSE = (t) => t.replace(/\.$/, '').replace(/\./g, '-');
// Euronext marks the ETF segment, or the currency of the line, in the code.
const spellEuronext = (t) => t.replace(/[-_](ETFP|EUR|USD|XPAR|XAMS)$/, '');
const VENUES = [
  {
    market: 'US',
    region: 'america',
    exchanges: ['NASDAQ', 'NYSE', 'AMEX', 'CBOE'],
    cover: listedCompany,
    spell: spellUS,
  },
  { market: 'US', region: 'america', exchanges: ['OTC'], cover: otcCompany, secondLine: r => tradedOf(r) >= 1e5, spell: spellUS },
  // The whole JSE board: 244 shares, 216 SA ETFs, 3 prefs. It is small enough
  // that covering it completely is cheaper than fielding one gap at a time.
  { market: 'JSE', region: 'rsa', exchanges: ['JSE'], cover: () => true },
  // A South African TFSA may hold collective schemes, not single shares, so the
  // tax-free mirror of the JSE board is its ETFs.
  { market: 'TFSA', region: 'rsa', exchanges: ['JSE'], cover: r => kindOf(r) === 'fund/etf', secondLine: () => false },
  // Every UK share, depositary receipt and investment trust. The trusts are the
  // point: `fund/closedend` is what SMT, FCIT and RIT are, UK retail portfolios
  // are full of them, and each has a mark of its own rather than its manager's.
  {
    market: 'LSE',
    region: 'uk',
    exchanges: ['LSE'],
    cover: r => EQUITY.has(kindOf(r)) || kindOf(r) === 'fund/closedend',
    ownMark: r => kindOf(r) === 'fund/closedend',
    spell: spellLSE,
  },
  { market: 'ASX', region: 'australia', exchanges: ['ASX'], cover: listedCompany },
  { market: 'FRA', region: 'germany', exchanges: ['XETR'], cover: listedCompany },
  { market: 'PAR', region: 'france', exchanges: ['EURONEXT'], cover: listedCompany, spell: spellEuronext },
  { market: 'AMS', region: 'netherlands', exchanges: ['EURONEXT'], cover: listedCompany, spell: spellEuronext },
];

const PAGE = 2000;

async function scanPage(region, exchange, from, to) {
  const body = JSON.stringify({
    filter: [{ left: 'exchange', operation: 'equal', right: exchange }],
    columns: ['name', 'description', 'logoid', 'type', 'typespecs', 'market_cap_basic',
      'aum', 'average_volume_30d_calc', 'close', 'currency'],
    // A sort is NOT cosmetic here. Without one the screener's row order is not
    // stable between calls, so paging through it returns some rows twice and
    // others never — the first harvest silently missed QQQ, ARKK and GLEN while
    // reporting 14000 rows scanned against a true total of 10690. Sorting on a
    // unique-ish column makes the window deterministic.
    sort: { sortBy: 'name', sortOrder: 'asc' },
    range: [from, to],
  });
  return post(region, body, body);
}

async function post(region, body, cacheKey) {
  const cp = join(CACHE, 'tv-' + createHash('sha1').update(region + '|' + cacheKey).digest('hex') + '.json');
  if (!NO_CACHE && existsSync(cp)) return JSON.parse(readFileSync(cp, 'utf8'));
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 30000);
  const r = await fetch(`https://scanner.tradingview.com/${region}/scan`, {
    method: 'POST', body, headers: HEADERS, signal: ctl.signal,
  });
  clearTimeout(t);
  if (!r.ok) throw new Error(`${region} HTTP ${r.status}`);
  const j = await r.json();
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(cp, JSON.stringify(j));
  return j;
}

async function scanAll(region, exchange) {
  const rows = [];
  const first = await scanPage(region, exchange, 0, PAGE);
  const total = first.totalCount || 0;
  rows.push(...(first.data || []));
  for (let from = PAGE; from < total; from += PAGE) {
    const j = await scanPage(region, exchange, from, from + PAGE);
    rows.push(...(j.data || []));
  }
  return rows;
}

// The app and the exchange do not always spell a ticker the same way: the LSE
// writes BT.A and Aviva as AV., the app stores BT-A and AV. Compare on a
// stripped form so those still match, and keep the app's spelling as the key.
const norm = (t) => String(t).toUpperCase().replace(/[.\-_ ]/g, '');

// Where punctuation-stripping is not enough because the instrument was RENAMED.
// Our key stays the ticker the owner holds it under; the value is what the venue
// calls it today. Kept explicit rather than fuzzy-matched on the description: a
// fuzzy match here would silently pair two different coins.
const VENUE_SYMBOL = {
  'CRYPTO:RNDR': 'RENDER', // Render rebranded from RNDR to RENDER in 2024
};

const universe = collectUniverse();
const wanted = new Map(); // market -> Map(normTicker -> key)
for (const u of universe) {
  if (!wanted.has(u.market)) wanted.set(u.market, new Map());
  wanted.get(u.market).set(norm(VENUE_SYMBOL[u.key] || u.ticker), u.key);
}

const out = new Map(); // key -> { slug, desc }
const funds = new Map(); // key -> { art, desc }
const lines = []; // equity rows this policy passed over: candidates for a second line
const SA = new Set(['JSE', 'TFSA']);
const venueStats = [];
// A venue that could not be scanned must stop the run. This file is regenerated
// WHOLE, so a network failure used to write an empty map over a good one: with
// no proxy configured every scan failed and it wrote "0 slugs" without a
// non-zero exit. Partial is worse than stale here.
const failures = [];

for (const v of VENUES) {
  const want = wanted.get(v.market);
  if (!want) continue;
  let seen = 0, hit = 0;
  for (const ex of v.exchanges) {
    let rows;
    try { rows = await scanAll(v.region, ex); } catch (e) { console.error(`  ${v.market} ${ex}: ${e.message}`); failures.push(`${v.market} ${ex}`); continue; }
    seen += rows.length;
    for (const row of rows) {
      const [name, rawDesc, logoid] = row.d || [];
      if (!name) continue;
      const desc = String(rawDesc || '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
      const listed = v.spell ? v.spell(String(name).toUpperCase()) : String(name).toUpperCase();
      // The app never stores London's padding dot, so a key must not carry it either.
      const named = (want.get(norm(name)) || want.get(norm(listed)) || '').replace(/\.$/, '') || null;
      const key = named || (/^[A-Z0-9][A-Z0-9.\-]*$/.test(listed) ? `${v.market}:${listed}` : null);
      // First exchange to answer wins: the venue list is ordered by how likely
      // the primary listing is to sit there, and a dual-listed line would
      // otherwise flip depending on scan order.
      if (!key || out.has(key) || funds.has(key)) continue;
      // A fund shows its house's mark, so it is filed under the house. South
      // African funds keep their own map (ISSUERS in logo-sources.mjs).
      if (FUND.has(kindOf(row)) && !SA.has(v.market) && !(v.ownMark && v.ownMark(row))) {
        const art = (named || fundWorthListing(row)) && fundArt({ slug: logoid, name: desc });
        if (art) { funds.set(key, { art, desc }); hit++; }
        continue;
      }
      if (!logoid) continue;
      // A row earns a slug either because data.js names it, or because this
      // venue's listing policy covers it.
      if (named || (v.cover && v.cover(row))) {
        out.set(key, { slug: logoid, desc });
        hit++;
      } else if (EQUITY.has(kindOf(row)) && !isGenericSlug(logoid) && (!v.secondLine || v.secondLine(row))) {
        lines.push({ key, slug: logoid, desc });
      }
    }
  }
  venueStats.push({ market: v.market, scanned: seen, matched: hit, universe: want.size });
}

// ─── Second lines ───────────────────────────────────────────────────────────
// A company already covered, listed again: its preference shares, its other share
// class, its Frankfurt or over-the-counter line. The mark is the same file, so
// each costs one word in the manifest and nothing to fetch.
{
  const covered = new Set([...out.values()].map(v => v.slug));
  let n = 0;
  for (const l of lines) {
    if (!covered.has(l.slug) || out.has(l.key) || funds.has(l.key)) continue;
    out.set(l.key, { slug: l.slug, desc: l.desc });
    n++;
  }
  console.log(`second lines of covered companies: ${n}`);
}

// ─── Crypto ─────────────────────────────────────────────────────────────────
// A different endpoint and a different column: a coin is not listed on an
// exchange, so `logoid` is empty and the slug lives in `base_currency_logoid`.
// Sorted by market cap DESCENDING and first-match-wins, because ticker symbols
// collide across coins far more than equity tickers do — several dead tokens
// carry the symbol of a live one, and the owner always means the big one.
{
  const want = wanted.get('CRYPTO');
  if (want) {
    const body = JSON.stringify({
      columns: ['base_currency', 'base_currency_desc', 'base_currency_logoid', 'market_cap_calc'],
      sort: { sortBy: 'market_cap_calc', sortOrder: 'desc' },
      range: [0, 5000],
    });
    let rows = [];
    try { rows = (await post('coin', body, 'coin-mcap-5000')).data || []; } catch (e) { console.error('  crypto:', e.message); failures.push('CRYPTO'); }
    let hit = 0;
    for (const row of rows) {
      const [sym, desc, slug] = row.d || [];
      if (!sym || !slug) continue;
      const key = want.get(norm(sym));
      if (!key || out.has(key)) continue;
      out.set(key, { slug, desc: String(desc || '').replace(/\s+/g, ' ').trim() });
      hit++;
    }
    venueStats.push({ market: 'CRYPTO', scanned: rows.length, matched: hit, universe: want.size });
  }
}

console.table(venueStats);
if (failures.length) {
  console.error(`\nNOT WRITTEN: ${failures.length} venue(s) failed (${failures.join(', ')}). ` +
    'the generated maps are unchanged. (Node\'s fetch ignores HTTPS_PROXY unless ' +
    'NODE_USE_ENV_PROXY=1 is set.)');
  process.exit(1);
}

// ─── Carry forward what the screener stopped listing ────────────────────────
// A row that drops off the screener has been delisted, suspended or taken over —
// but the owner may still HOLD it, and its slug did not stop being right. This
// file is regenerated whole, so without this every re-harvest silently shrank
// the universe (14 JSE codes, 18 US names and 146 LSE lines on 2026-12-11), and
// the next full build would have turned their marks back into monograms.
//
// Only an ABSENT key is carried. A key the screener still lists always takes the
// fresh answer, so a ticker re-used by a new company gets the new company.
// TV_SLUG_EXTRA remains the place for rows that were never harvested at all.
{
  const prevText = readFileSync(join(ROOT, 'tools', 'logo-tv-ids.mjs'), 'utf8');
  let carried = 0;
  for (const line of prevText.split('\n')) {
    const m = line.match(/^  ("[^"]+"): ("[^"]+"),(?: \/\/ (.*))?$/);
    if (!m) continue;
    const key = JSON.parse(m[1]);
    // A key ending in a dot is London's padding, which the app never stores.
    if (out.has(key) || funds.has(key) || key.endsWith('.')) continue;
    const desc = String(m[3] || '').replace(/ \[no longer listed\]$/, '');
    out.set(key, { slug: JSON.parse(m[2]), desc, carried: true });
    carried++;
  }
  // The same for funds: one that shrank under the line, or closed, can still be held.
  const fundPath = join(ROOT, 'tools', 'logo-fund-ids.mjs');
  const prevFunds = existsSync(fundPath) ? (await import(pathToFileURL(fundPath).href)).FUND_ART : {};
  for (const [art, packed] of Object.entries(prevFunds)) {
    for (const key of unpackKeys(packed)) {
      if (out.has(key) || funds.has(key)) continue;
      funds.set(key, { art, desc: '' });
      carried++;
    }
  }
  console.log(`carried forward ${carried} rows the screener no longer lists`);
}

const rowsOut = [...out.entries()].sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([k, v]) => {
    const desc = v.desc.replace(/\*\//g, '').slice(0, 46) + (v.carried ? ' [no longer listed]' : '');
    return `  ${JSON.stringify(k)}: ${JSON.stringify(v.slug)},${desc ? ` // ${desc}` : ''}`;
  });

const header = `// GENERATED by tools/tv-harvest.mjs — do not hand-edit; re-run the harvester.
//
// MARKET:TICKER -> TradingView's curated logo slug, plus the listing's own
// description so a human can check the row without leaving the file. The slug
// is fetched from the CDN as \`<slug>--big.svg\` (a vector, so it rasterises
// crisp at any size — that is what this source is FOR: the SA and UK corporate
// sites that fed the old pipeline publish nothing larger than a 32x32 favicon).
//
// Every row was resolved by asking the screener for ONE exchange, so a ticker
// can only ever carry its own venue's company. That is the same guarantee the
// domain rule gives, which is why this is allowed to key non-US markets.
export const TV_SLUG = {
`;

writeFileSync(join(ROOT, 'tools', 'logo-tv-ids.mjs'), header + rowsOut.join('\n') + '\n};\n');
console.log(`\nwrote tools/logo-tv-ids.mjs — ${out.size} slugs`);

// ─── Funds, by house ────────────────────────────────────────────────────────
{
  const byArt = new Map();
  for (const [key, f] of funds) (byArt.get(f.art) || byArt.set(f.art, []).get(f.art)).push({ key, desc: f.desc });
  const body = [...byArt.keys()].sort().map((art) => {
    const rows = byArt.get(art);
    // How the funds of this house introduce themselves, most common first: enough
    // to see at a glance that the house is the right one.
    const lead = new Map();
    for (const r of rows) {
      const w = r.desc.split(' ').slice(0, 2).join(' ');
      if (w) lead.set(w, (lead.get(w) || 0) + 1);
    }
    const says = [...lead].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 4).map(([w]) => w).join(' | ');
    return `  // ${says}\n  ${JSON.stringify(art)}: \`${packKeys(rows.map(r => r.key), rows.length > 60)}\`,`;
  }).join('\n');
  writeFileSync(join(ROOT, 'tools', 'logo-fund-ids.mjs'), `// GENERATED by tools/tv-harvest.mjs — do not hand-edit; re-run the harvester.
// Corrections belong in logo-funds.mjs (FUND_FIX).
//
// Fund house -> every ETF and closed-end fund that shows its mark, packed the way
// logo-pack.mjs writes it: a word ending in ":" sets the market of what follows.
// The house is a TradingView logo slug, or \`@domain\` for a site's own icon. The
// comment above each is how its funds' names begin.
export const FUND_ART = {
${body}
};
`);
  console.log(`wrote tools/logo-fund-ids.mjs — ${funds.size} funds of ${byArt.size} houses`);
}
