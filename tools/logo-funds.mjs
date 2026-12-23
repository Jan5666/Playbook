// Fund houses: which mark an ETF, ETC or unit trust shows.
//
// A fund has no logo of its own. What an investor recognises is the house that
// runs it, so every iShares fund on every exchange shows one iShares mark. This
// file holds the hand-made part of that: corrections to what the screener says,
// and the names each house puts on its funds. tools/tv-harvest.mjs applies it
// and writes the result to logo-fund-ids.mjs; build-logos.mjs turns each house
// into one tile.
//
// A house is identified by an ART ID: TradingView's slug (`ishares`), or
// `@robeco.com` for the icon of the house's own website.

// ─── What the screener gets wrong ───────────────────────────────────────────
// First match wins; `slug` and `name` must both match (either may be left out).
// `to: null` means "no mark": the slug is another firm's, or the logo of a
// platform that hosts funds for many unrelated managers. Every row was found by
// comparing the fund's name with the slug, then looking at the art.
export const FUND_FIX = [
  // One brand, spelled five ways, with a generic sector pictogram for some.
  { name: /^(SPDR|SSgA SPDR|State Street)\b/i, to: 'spdr-sandp500-etf-tr' },
  { name: /^Sprott\b/, to: 'sprott' },                              // its uranium trust drew a second mark
  { slug: /^(sector|country|provider|type)\//, to: null },
  { slug: /^calamp$/, to: 'calamos-long-short-equity' },           // CalAmp makes vehicle trackers
  { slug: /^coreshares$/, to: 'leverage-shares' },                 // its Brent ETC, not the SA house
  { slug: /^banque-populaire-caisse/, name: /^Oakmark/, to: 'oakmark-international-large-cap-etf' },
  { slug: /^(putnam|western-asset)/, name: /^Franklin/, to: 'franklin-templeton' },
  { slug: /^tekla/, name: /^abrdn/i, to: 'abrdn' },                // Tekla's funds, renamed
  { slug: /^fm$/, name: /^FM /, to: 'first-manhattan' },           // not F/m Investments
  { slug: /^main-thematic/, name: /^FM /, to: 'first-manhattan' },
  { slug: /^paribas$/, name: /Fineco/, to: 'finecobank' },
  { slug: /^orix$/, to: '@robeco.com' },                           // Orix owns Robeco; the fund says Robeco
  { slug: /^alliancebernstein-holding$/, name: /^Transamerica/, to: '@transamerica.com' },
  { slug: /3edge-dynamic/, name: /^Frontier/, to: null },
  { slug: /^s-and-p-global$/, name: /^Lyrical/, to: null },
  { slug: /^shl-telemedicine-n$/, name: /^Performance Trust/, to: null },
  { slug: /^ram$/, name: /^Democratic/, to: null },
  { slug: /^tidal$/, name: /^American Customer/, to: null },
  { slug: /^sei-investment$/, name: /^LSV/, to: null },
  { slug: /^peh-wertpapier$/, to: null },
  { slug: /^ned-davis-research-360/, to: null },
];

// ─── The houses, by the names on their funds ────────────────────────────────
// `names` are how the house's fund names BEGIN. Used twice: here, to give a fund
// the screener has no logo for its house; and in the app (packed into
// pb-content.js), to recognise a fund that is in no list at all, such as one
// listed next month. So a name must be the house's alone. A plain English word
// is fine because the app also requires the name to say it is a fund, but a
// name two firms share belongs in neither row.
export const HOUSES = [
  { art: 'ishares', names: ['iShares', 'iSh'] },
  { art: 'vanguard', names: ['Vanguard'] },
  { art: 'spdr-sandp500-etf-tr', names: ['SPDR', 'SSgA SPDR', 'State Street'] },
  { art: 'invesco', names: ['Invesco'] },
  { art: 'dws', names: ['Xtrackers', 'DWS'] },
  { art: 'amundi', names: ['Amundi', 'Lyxor'] },
  { art: 'wisdomtree', names: ['WisdomTree'] },
  { art: 'ubs-group', names: ['UBS', 'ETRACS'] },
  { art: 'paribas', names: ['BNP Paribas'] },
  { art: 'first-trust', names: ['First Trust'] },
  { art: 'jpmorgan', names: ['JPMorgan', 'JPM', 'JP Morgan', 'J.P. Morgan'] },
  { art: 'vaneck', names: ['VanEck'] },
  { art: 'hsbc', names: ['HSBC'] },
  { art: 'global-x', names: ['Global X'] },
  { art: 'legal-and-general', names: ['L&G', 'Legal & General'] },
  { art: 'leverage-shares', names: ['Leverage Shares', 'IncomeShares'] },
  { art: 'fidelity-advantage', names: ['Fidelity'] },
  { art: 'innovation-shares-nextgen', names: ['Innovator'] },
  { art: 'hanetf-icav-airline-hotel-cruise', names: ['HANetf'] },
  { art: 'direxion', names: ['Direxion'] },
  { art: 'proshares', names: ['ProShares'] },
  { art: 'beta-shares', names: ['BetaShares'] },
  { art: 'golden-sachs-etf-trust-goldman', names: ['Goldman Sachs'] },
  { art: 'franklin-templeton', names: ['Franklin', 'Templeton'] },
  { art: 'pimco', names: ['PIMCO'] },
  { art: 'graniteshares', names: ['GraniteShares'] },
  { art: 'allianz', names: ['Allianz'] },
  { art: 'deka', names: ['Deka'] },
  { art: 'nuveen-dividend-growth', names: ['Nuveen'] },
  { art: 'pgim-active-aggregate-bond-etf', names: ['PGIM'] },
  { art: 'differential-series-solutions', names: ['Defiance'] },
  { art: '21shares', names: ['21Shares'] },
  { art: 'ossi-lux-omjn-1c-e', names: ['Ossiam'] },
  { art: 'pacer-american-energy', names: ['Pacer'] },
  { art: 'avantis-core-fixed-income', names: ['Avantis'] },
  { art: 'yieldmax-tsla-option-income-strategy-etf', names: ['YieldMax'] },
  { art: 'kraneshares', names: ['KraneShares'] },
  { art: 'tradr-tsla-bear-daily-etf', names: ['Tradr'] },
  { art: 'roundhmetave-aeoa', names: ['Roundhill'] },
  { art: 'dimensional-emerging-core', names: ['Dimensional', 'DFA'] },
  { art: 'blackrock', names: ['BlackRock'] },
  { art: 'northern-trust', names: ['FlexShares', 'Northern Trust'] },
  { art: 'simplify-exchange-traded-funds', names: ['Simplify'] },
  { art: 'bitwise-crypto-industry', names: ['Bitwise'] },
  { art: 'henderson-diversified-income', names: ['Janus Henderson'] },
  { art: 'rowe-price', names: ['T. Rowe Price'] },
  { art: 'eaton-vance', names: ['Eaton Vance'] },
  { art: 'alliancebernstein-holding', names: ['AllianceBernstein'] },
  { art: 'capital-core-equity-etf', names: ['Capital Group'] },
  { art: 't-rex', names: ['T-REX'] },
  { art: 'abrdn', names: ['abrdn', 'Aberdeen'] },
  { art: 'calamos-long-short-equity', names: ['Calamos'] },
  { art: 'victoryshares', names: ['VictoryShares'] },
  { art: 'bny-mellon-core-bond-etf', names: ['BNY Mellon'] },
  { art: 'amplify', names: ['Amplify'] },
  { art: 'ark-etf-tr', names: ['ARK'] },
  { art: 'schroders-plc', names: ['Schroder', 'Schroders'] },
  { art: 'sprott', names: ['Sprott'] },
  { art: 'hartford-core-bond-etf', names: ['Hartford'] },
  { art: 'bondbloxx', names: ['BondBloxx'] },
  { art: '@robeco.com', names: ['Robeco'] },
  { art: 'coinshares', names: ['CoinShares'] },
  { art: 'cambria-cannabis', names: ['Cambria'] },
  { art: 'trueshares', names: ['TrueShares'] },
  { art: 'columbia-diversified-fixed', names: ['Columbia'] },
  { art: 'neosfunds', names: ['NEOS'] },
  { art: 'rize-ucits-icav', names: ['Rize'] },
  { art: 'nb-distressed-debt', names: ['Neuberger Berman'] },
  { art: 'john-hancock-corporate', names: ['John Hancock'] },
  { art: 'american-century-diversified', names: ['American Century'] },
  { art: 'harbor-etf-trust-harbor-all-weather', names: ['Harbor'] },
  { art: 'schwab', names: ['Schwab'] },
  { art: 'aptus-enhanced-yield-etf', names: ['Aptus'] },
  { art: 'alpha-architect', names: ['Alpha Architect'] },
  { art: 'principal', names: ['Principal'] },
  { art: 'swisscanto', names: ['Swisscanto'] },
  { art: 'doubleline-etf-trust', names: ['DoubleLine'] },
  { art: 'strive', names: ['Strive'] },
  { art: 'federated-hermes', names: ['Federated Hermes'] },
  { art: 'tema-etf-trust-tema-monopolies-and-oligopolies-etf', names: ['Tema'] },
  { art: 'morgan-stanley', names: ['Morgan Stanley'] },
  { art: 'touchstone', names: ['Touchstone'] },
  { art: 'grayscale', names: ['Grayscale'] },
  { art: 'lazard', names: ['Lazard'] },
  { art: 'gabelli-etfs-trust', names: ['Gabelli'] },
  { art: 'allspring-multi-sector-income-fund', names: ['Allspring'] },
  { art: 'the-2023-etf-series-trust-ii-gmo-us-quality-etf', names: ['GMO'] },
  { art: 'volatility-shares-trust-2x-bitcoin-strategy-etf', names: ['Volatility Shares'] },
  { art: 'cohen-and-steers', names: ['Cohen & Steers'] },
  { art: 'nomura', names: ['Nomura'] },
  { art: 'putnam-focused-large-cap-growth', names: ['Putnam'] },
  { art: 'matthews', names: ['Matthews'] },
  { art: 'motley-fool-100-index', names: ['Motley Fool'] },
  { art: 'baron-first-principles-etf', names: ['Baron'] },
  { art: 'mfs-municipal-income-trust', names: ['MFS'] },
  { art: 'guggenheim-strategic-opportunities-fund', names: ['Guggenheim'] },
  { art: 'thornburg-income', names: ['Thornburg'] },
  { art: 'oakmark-international-large-cap-etf', names: ['Oakmark'] },
  { art: 'toews-agility-shares', names: ['Toews'] },
  { art: 'praxis-funds-praxis-impact-large-cap-growth-etf', names: ['Praxis'] },
  { art: 'portfolio-building-block-world-pharma-and-biotech-index-etf', names: ['Portfolio Building Block'] },
  { art: 'exchange-place-advisors-trust-north-square-rcim-tax-advantaged-preferred-and-income-securities-etf', names: ['North Square'] },
  { art: 'kayne-anderson', names: ['Kayne'] },
  { art: 'raymond-james', names: ['RJ'] },
  { art: 'corgi-funds', names: ['Corgi'] },
  { art: 'canary-hbar-etf', names: ['Canary'] },
  { art: 'new-york-life-global-funding-025-snr-sec-nts-04-10-2028-eur100000', names: ['NYLI', 'NYLIM'] },
  { art: '@transamerica.com', names: ['Transamerica'] },
  { art: '@russellinvestments.com', names: ['Russell Investments'] },
  { art: 'pictet-european-direct-lending-i', names: ['Pictet'] },
  { art: 'finecobank', names: ['Fineco AM'] },
  { art: 'bqe-federative-du-credmutuel-bfcm-3-lt2-emtn-11-09-25-eur100000-416-regs', names: ['CM-AM'] },
  { art: 'global-platform-sicav-ofi-invest-emu-equity-active-ucits-etf-capitalisation-ucits-etf', names: ['Ofi Invest', 'Global Platform SICAV - Ofi Invest'] },
];

// South African houses, for JSE ETFs and unit trusts (Morningstar ids like
// F00000JR3P, which no exchange lists). A separate table because the names
// repeat across the two worlds: Amplify is Sanlam's fund platform here and an
// unrelated US ETF house there. `like` names a listing whose tile is the house's.
// Left out, because no legible mark could be found: Foord, STANLIB, Orbis, BCI,
// Denker, Oasis, Element, Matrix.
export const SA_HOUSES = [
  { like: 'JSE:STX40', names: ['Satrix'] },
  { like: 'JSE:SYG', names: ['Sygnia', 'Itrix'] },
  { like: 'JSE:APACXJ', names: ['10X', 'CoreShares'] },
  { like: 'JSE:ETF500', names: ['1nvest'] },
  { like: 'JSE:CML', names: ['Coronation'] },
  { like: 'JSE:N91', names: ['Ninety One'] },
  { like: 'JSE:OMU', names: ['Old Mutual'] },
  { like: 'JSE:SLM', names: ['Sanlam', 'SIM'] },
  { like: 'JSE:MTM', names: ['Momentum'] },
  { like: 'JSE:DSY', names: ['Discovery'] },
  { like: 'JSE:ABG', names: ['Absa', 'NewFunds', 'NewWave'] },
  { like: 'JSE:FNB500', names: ['FNB'] },
  { like: 'JSE:INL', names: ['Investec'] },
  { like: 'JSE:SBK', names: ['Standard Bank'] },
  { like: 'JSE:ASHGEQ', names: ['Ashburton'] },
  { like: 'JSE:AFH', names: ['Alexander Forbes', 'Alexforbes'] },
  { like: 'JSE:AMPSTI', names: ['Amplify'] },
  { like: 'JSE:27FLCE', names: ['27four'] },
  { like: 'JSE:ORBIGG', names: ['Oribi'] },
  { like: 'JSE:AQUA', names: ['Prescient'] },
  { like: 'JSE:AGOGE', names: ['Allan Gray'] },
  { like: 'JSE:AWWHC', names: ['Anchor'] },
  { like: 'LSE:MNG', names: ['M&G'] },
  { art: '@psg.co.za', names: ['PSG'] },
  { art: '@nedgroupinvestments.co.za', names: ['Nedgroup'] },
  { art: '@36one.co.za', names: ['36ONE'] },
  { art: '@truffle.co.za', names: ['Truffle'] },
  { art: '@fairtree.com', names: ['Fairtree'] },
  { art: '@camissa-am.com', names: ['Camissa'] },
  { art: '@aylett.co.za', names: ['Aylett'] },
  { art: '@lauriumcapital.com', names: ['Laurium'] },
  { art: '@granate.co.za', names: ['Granate'] },
  { art: '@abax.co.za', names: ['Abax'] },
  { art: '@perpetua.co.za', names: ['Perpetua'] },
  { art: '@merchantwestinvestments.co.za', names: ['Merchant West'] },
  { art: '@saffronwealth.com', names: ['Saffron'] },
  { art: '@citadel.co.za', names: ['Citadel'] },
  { art: '@clucasgray.co.za', names: ['ClucasGray'] },
];

// Houses that already ship several tiles (Parqet draws each US ETF separately, so
// Schwab's range alone had a bar, a small box and a cropped black square). Every
// fund of the house shows the one named here, chosen by eye.
export const HOUSE_TILE = {
  ishares: 'US:ACWI', vanguard: 'US:BIV', 'spdr-sandp500-etf-tr': 'US:BIL', invesco: 'US:BKLN',
  dws: 'US:HYLB', wisdomtree: 'LSE:0LY1', 'ubs-group': 'JSE:FNBGEG', amundi: 'PAR:AMUN',
  paribas: 'PAR:BNP', 'first-trust': 'US:CIBR', jpmorgan: 'LSE:JAGI', vaneck: 'US:ANGL',
  hsbc: 'LSE:HSBA', 'global-x': 'US:BUG', 'legal-and-general': 'LSE:LGEN',
  'fidelity-advantage': 'LSE:FAS', proshares: 'US:BITI', 'golden-sachs-etf-trust-goldman': 'LSE:0R3G',
  'franklin-templeton': 'US:FLIN', pimco: 'US:MINT', graniteshares: 'US:BAR', allianz: 'FRA:ALV',
  'avantis-core-fixed-income': 'US:AVDE', kraneshares: 'US:KWEB', 'dimensional-emerging-core': 'US:DFAE',
  blackrock: 'LSE:0QZZ', 'northern-trust': 'LSE:0K91', 'bitwise-crypto-industry': 'US:BITQ',
  'henderson-diversified-income': 'LSE:ESCT', 'rowe-price': 'LSE:0KNY', amplify: 'US:BLOK',
  'schroders-plc': 'LSE:SDR', sprott: 'LSE:0MK3', coinshares: 'US:BRRR', 'ss-and-c': 'LSE:0L1G',
  'ameriprise-financial': 'LSE:0HF6', manulife: 'LSE:0V5H', principal: 'LSE:0KO5',
  'morgan-stanley': 'LSE:0QYU', grayscale: 'US:BTC', barclays: 'LSE:BARC', 'uscf-fund': 'US:BNO',
  'teucrium-agricultural': 'US:CANE', schwab: 'US:SCHO',
};

// A fund name reduced to what can be compared: no HTML entities, no case.
const plain = (s) => String(s || '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().toLowerCase();
const startsWithName = (name, n) => name === n || name.startsWith(n + ' ') || name.startsWith(n + '-');

// { slug, name } as the screener gives them -> the house's art id, or null.
export function fundArt({ slug, name }) {
  for (const f of FUND_FIX) {
    if (f.slug && !f.slug.test(slug || '')) continue;
    if (f.name && !f.name.test(name || '')) continue;
    return f.to;
  }
  if (slug) return slug;
  // "U.S. Small Cap Value Portfolio: ETF Class Shares" is Dimensional's, unsigned.
  if (/^U\.S\. .*Portfolio(: ETF Class Shares| ETF)$/.test(name || '')) return 'dimensional-emerging-core';
  const n = plain(name);
  const hit = HOUSES.find(h => h.names.some(x => startsWithName(n, plain(x))));
  return hit ? hit.art : null;
}
