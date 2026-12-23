// Playbook import helpers — pure symbol/name matching + CSV/market-inference
// parsers for holdings import. No React/DOM/network. Dual-mode like pb-data.js:
// CommonJS module.exports (Node tests) + globalThis.PBImport (browser <script>
// after pb-core.js, before app.js). Depends only on pb-core (priceKey,
// MARKET_CURRENCY); the DATA-derived ticker universe is injected via
// PBImport.configure({ allTickers }). app.js binds each value via `const X = PBImport.X`.
(function () {
  const PBCore = (typeof module !== 'undefined' && module.exports && typeof require !== 'undefined')
    ? require('./pb-core.js')
    : globalThis.PBCore;
  const { priceKey, MARKET_CURRENCY, marketCurrency, convertCcy, boughtRecord, parseDecimal, sameUnderlyingExchange } = PBCore;

  // App-injected config (set once from app.js via PBImport.configure). Kept here
  // so the module never reaches into app.js/data.js globals.
  const cfg = { allTickers: [] };
  function configure(opts) { if (opts && typeof opts === 'object') Object.assign(cfg, opts); }

// Yahoo exchange-suffix → one of the app's 8 supported markets. Only suffixes the
// app can actually price (build a correct symbol for, in `yahooSymbol`) belong
// here. Anything Yahoo emits for a *secondary* foreign listing the app can't
// price — Vienna (.VI), Milan (.MI), Swiss (.SW), Mexico (.MX), Singapore (.SG),
// and the many German regional venues (.MU/.BE/.DU/.HM/.HA/.ST/.SG…) — is
// deliberately absent so those listings get dropped, not mis-booked as US.
const YAHOO_EXCHANGE_MAP = {
  'JO': 'JSE', 'JNB': 'JSE',
  'L': 'LSE', 'IL': 'LSE', 'LSE': 'LSE',
  'AX': 'ASX', 'ASX': 'ASX',
  'F': 'FRA', 'DE': 'FRA', 'GER': 'FRA', 'FRA': 'FRA',
  'PA': 'PAR', 'PAR': 'PAR',
  'AS': 'AMS', 'AMS': 'AMS'
};
function parseYahooSymbol(sym) {
  if (!sym) return null;
  const dot = sym.lastIndexOf('.');
  if (dot > 0) {
    const suffix = sym.slice(dot + 1).toUpperCase();
    const market = YAHOO_EXCHANGE_MAP[suffix];
    // A dot suffix always denotes an exchange (Yahoo uses '-' for US share
    // classes, e.g. BRK-B). If it isn't one of our supported markets the listing
    // can't be priced correctly, so drop it rather than tagging it as US — that
    // mislabelling is exactly what booked Google/ASML/Berkshire onto obscure
    // foreign venues at the wrong-currency "live rate".
    return market ? { ticker: sym.slice(0, dot), market } : null;
  }
  return { ticker: sym, market: 'US' };
}

// ── Fuzzy company-name matching for import ────────────────────────────────
// Strip legal suffixes / punctuation so "Broadcom Inc." ≈ "broadcom".
function normaliseCompanyName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[.,'’`()\/\-]/g, ' ')
    .replace(/\b(inc|incorporated|corp|corporation|co|company|ltd|limited|plc|llc|holdings?|group|grp|ag|sa|nv|se|asa|spa|the|class|cls|adr|ads|ordinary|ord|shares?|reit|trust|fund|enterprises?)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
// Sørensen–Dice bigram similarity (0..1) — robust to typos/misspellings
// ("brodcom" ≈ "broadcom") which exact/substring checks miss.
function diceSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const grams = new Map();
  for (let i = 0; i < a.length - 1; i++) { const g = a.slice(i, i + 2); grams.set(g, (grams.get(g) || 0) + 1); }
  let inter = 0, bn = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const g = b.slice(i, i + 2); bn++;
    const c = grams.get(g);
    if (c > 0) { inter++; grams.set(g, c - 1); }
  }
  return (2 * inter) / ((a.length - 1) + bn);
}
// 0..1 similarity between a query and a candidate company name. Blends exact /
// prefix / substring / token-overlap / bigram / acronym signals so fuzzy and
// abbreviated inputs still land on the right company.
function companyNameScore(query, candidate) {
  const a = normaliseCompanyName(query);
  const b = normaliseCompanyName(candidate);
  if (!a || !b) return 0;
  if (a === b) return 1;
  let score = 0;
  if (b.startsWith(a) || a.startsWith(b)) score = Math.max(score, 0.92);
  else if (b.includes(a) || a.includes(b)) score = Math.max(score, 0.8);
  const at = a.split(' '), bt = b.split(' ');
  const aset = new Set(at), bset = new Set(bt);
  let inter = 0; aset.forEach(t => { if (bset.has(t)) inter++; });
  const uni = new Set([...at, ...bt]).size;
  let j = uni ? inter / uni : 0;
  if (at[0] && at[0] === bt[0]) j += 0.18; // first-word match (e.g. "Anglo …")
  score = Math.max(score, Math.min(0.9, j));
  // Typo tolerance on the despaced strings.
  score = Math.max(score, diceSimilarity(a.replace(/ /g, ''), b.replace(/ /g, '')) * 0.85);
  // Acronym: short query matches the candidate's word initials (IBM → I.B.M.).
  const aFlat = a.replace(/ /g, '');
  if (aFlat.length >= 2 && aFlat.length <= 5 && bt.length >= 2) {
    const initials = bt.map(w => w[0]).join('');
    if (initials === aFlat || initials.startsWith(aFlat)) score = Math.max(score, 0.72);
  }
  return Math.min(1, score);
}
// Strongest name signal for a candidate: its display name, plus any known aliases
// (shorthand / index names). This is what lets an issuer's bond/inflation ETFs
// resolve to their own listing instead of all collapsing onto its flagship fund.
function bestNameScore(query, name, aliases) {
  let best = companyNameScore(query, name);
  if (aliases) {
    for (const a of aliases) {
      const s = companyNameScore(query, a);
      if (s > best) best = s;
    }
  }
  return best;
}
// Decide whether a token looks like a stock symbol rather than a company name.
function looksLikeTickerToken(s) {
  const t = String(s || '').trim().toUpperCase();
  if (!t || /\s/.test(t)) return false;
  return /^[A-Z0-9]{1,5}([.\-:][A-Z]{1,4})?$/.test(t);
}
// Rank live-search + local candidates for a query, biased by the chosen market.
function rankImportCandidates(query, tickerHint, chosenMarket, remote) {
  const pool = [];
  const seen = new Set();
  // Alias lookup by listing key, so a Yahoo result for a known ticker is scored
  // against the same shorthand names the curated entry carries.
  const aliasByKey = {};
  cfg.allTickers.forEach(t => { if (t.aliases) aliasByKey[priceKey(t.market, t.ticker)] = t.aliases; });
  const add = (c) => {
    if (!c || !c.ticker) return;
    const key = priceKey(c.market, c.ticker);
    if (seen.has(key)) return;
    seen.add(key);
    pool.push(c);
  };
  (remote || []).forEach(add);
  // Seed from the app's own known tickers so offline / proxy-down still matches
  // the curated universe (JSE, LSE, US holdings, etc.). Alias-aware so abbreviated
  // ETF names enter the pool instead of being missed (threshold also slightly
  // relaxed for better recall on shortened names).
  const qUpper = String(query || '').toUpperCase();
  cfg.allTickers.forEach(t => {
    if (t.ticker === qUpper || (tickerHint && t.ticker === String(tickerHint).toUpperCase()) ||
        bestNameScore(query, t.name, t.aliases) >= 0.55) {
      add({ ticker: t.ticker, market: t.market, name: t.name, exchange: '', aliases: t.aliases });
    }
  });
  const chosenCcy = (MARKET_CURRENCY[chosenMarket] || {}).code;
  return pool.map(c => {
    const ns = bestNameScore(query, c.name, c.aliases || aliasByKey[priceKey(c.market, c.ticker)]);
    let score = ns * 100;
    // Same *underlying exchange*, not the same label: a live JSE result is the
    // listing a TFSA row is looking for (a TFSA holds JSE instruments), so it must
    // earn the on-market bonus instead of being ranked as a foreign cross-listing.
    if (sameUnderlyingExchange(c.market, chosenMarket)) score += 45; // market guides the pick
    // Prefer the listing in the account's own currency, then break ties toward the
    // primary listing: a candidate still carrying an exchange suffix in its ticker
    // (e.g. a foreign cross-listing) is the less-likely retail pick.
    const candCcy = (MARKET_CURRENCY[c.market] || {}).code;
    if (chosenCcy && candCcy === chosenCcy) score += 8;
    if (/[.:]/.test(c.ticker)) score -= 6;
    if (tickerHint && c.ticker.toUpperCase() === String(tickerHint).toUpperCase()) score += 35;
    if (c.ticker.toUpperCase() === qUpper) score += 25;          // query itself was a symbol
    return { ...c, score, nameScore: ns };
  }).sort((a, b) => b.score - a.score);
}

// Given ranked candidates for one import row, decide which listings to actually
// try quoting, in order. Pure — the caller does the awaiting — so the rules that
// decide whether a row can be matched at all are unit-testable instead of living
// only inside the browser-only import modal.
//   market         the account/exchange the row is being imported into
//   marketExplicit the row named its own exchange (ticker suffix, exchange column,
//                  or a scanned screenshot's EXCHANGE field)
//   symHint        a symbol-shaped query/ticker hint, tried as a bare symbol
function buildImportAttempts(ranked, opts) {
  const { market, marketExplicit, symHint } = opts || {};
  // A candidate whose ticker still carries an exchange suffix (".VI", ":MI") is a
  // foreign listing that slipped through — never let it pass as an on-market pick,
  // even if its market field happens to equal the chosen one.
  // "On market" is the same *underlying exchange*: a JSE result is the listing a
  // TFSA row wants (a TFSA holds JSE instruments — same .JO symbol, same ZAR
  // price), so it is re-tagged to the row's own market and the holding lands in
  // the account the user chose. Strict equality here is what made TFSA imports
  // report "no match" for listings that resolve fine one chip over on JSE.
  const onMarket = (ranked || [])
    .filter(c => sameUnderlyingExchange(c.market, market) && !/[.:]/.test(c.ticker))
    .map(c => (c.market === market ? c : { ...c, market }));
  let offMarket = (ranked || []).filter(c => !sameUnderlyingExchange(c.market, market));
  // Never auto-book a holding onto a different-currency cross-listing — European
  // brokers quote US shares in EUR, and dual-listed names (iShares ETFs, etc.)
  // surface London/pence listings, which used to silently land under the user's
  // import at the wrong-currency "live rate". Restrict the off-market fallback to
  // markets that settle in the same currency as the chosen one; everything else
  // stays in `candidates` so it can still be chosen by hand if genuinely meant.
  const chosenCcy = (MARKET_CURRENCY[market] || {}).code;
  if (chosenCcy) offMarket = offMarket.filter(c => (MARKET_CURRENCY[c.market] || {}).code === chosenCcy);
  // When the row explicitly named its market, don't drift off it at all — a miss
  // becomes "not matched" (overridable by hand) rather than a wrong foreign listing.
  if (marketExplicit) offMarket = [];
  const attempts = [];
  const pushAttempt = (c) => {
    if (c && c.ticker && !attempts.some(a => a.ticker === c.ticker && a.market === c.market)) attempts.push(c);
  };
  if (onMarket[0]) pushAttempt(onMarket[0]);                                        // best name match on the chosen market
  if (symHint) pushAttempt({ ticker: symHint, market, name: null, nameScore: null }); // the bare symbol on the chosen market
  onMarket.slice(1).forEach(pushAttempt);                                           // other chosen-market candidates
  offMarket.forEach(pushAttempt);                                                   // finally, anything elsewhere
  return attempts;
}

// Header-name synonyms, checked in order. First matching column wins per field.
const IMPORT_SYNONYMS = {
  ticker: ['ticker', 'symbol', 'symb', 'code', 'instrument', 'security', 'scrip', 'share code', 'stock code', 'isin'],
  shares: ['shares', 'quantity', 'qty', 'units', 'no. of shares', 'number of shares', 'share qty', 'units held', 'quantity held', 'holding', 'holdings', 'nominal', 'volume', 'position'],
  cost:   ['average cost basis', 'avg cost basis', 'cost basis', 'avg cost', 'average cost', 'avg. cost', 'cost price', 'unit cost', 'avg price', 'average price', 'avg. price', 'price paid', 'purchase price', 'buy price', 'avg buy price', 'book cost per share', 'entry price', 'vwap', 'cost'],
  total:  ['total cost', 'book cost', 'book value', 'amount invested', 'invested', 'total invested', 'cost value', 'total cost basis', 'cost basis total'],
  price:  ['last price', 'current price', 'market price', 'last', 'price', 'close'],
  market: ['market', 'exchange', 'mkt', 'listing'],
  currency: ['currency', 'ccy', 'curr'],
  name:   ['name', 'company', 'description', 'security name', 'stock', 'company name', 'instrument name'],
  date:   ['date', 'purchase date', 'buy date', 'trade date', 'acquired', 'date acquired', 'opened'],
};
const CURRENCY_TO_MARKET = { USD: 'US', ZAR: 'JSE', GBP: 'LSE', GBX: 'LSE', GBP_PENCE: 'LSE', AUD: 'ASX', EUR: 'FRA' };
const SUFFIX_TO_MARKET = { JO: 'JSE', JNB: 'JSE', L: 'LSE', LON: 'LSE', AX: 'ASX', ASX: 'ASX', DE: 'FRA', F: 'FRA', FRA: 'FRA', PA: 'PAR', AS: 'AMS' };

// Split a raw ticker like "AGL.JO" or "BHP:AX" into its market + bare symbol.
function splitTickerMarket(raw) {
  if (!raw) return { ticker: '', market: null };
  let s = String(raw).trim().toUpperCase().replace(/\s+/g, '');
  const m = s.match(/[.:]([A-Z]{1,4})$/);
  if (m && SUFFIX_TO_MARKET[m[1]]) {
    return { ticker: s.slice(0, m.index), market: SUFFIX_TO_MARKET[m[1]] };
  }
  return { ticker: PBCore.usClassTicker(s, 'US'), market: null };
}
function inferMarket(currencyRaw, marketRaw, suffixMarket) {
  if (suffixMarket) return suffixMarket;
  const mr = (marketRaw || '').trim().toUpperCase();
  if (mr) {
    if (MARKET_CURRENCY[mr]) return mr;
    if (/(NYSE|NASDAQ|NMS|NYQ|US|AMEX)/.test(mr)) return 'US';
    if (/(JSE|JOHANNESBURG|JNB)/.test(mr)) return 'JSE';
    if (/(LSE|LONDON)/.test(mr)) return 'LSE';
    if (/(ASX|AUSTRAL)/.test(mr)) return 'ASX';
    if (/(XETRA|FRANKFURT|FRA|DAX)/.test(mr)) return 'FRA';
    if (/(PARIS|EURONEXT PAR)/.test(mr)) return 'PAR';
    if (/(AMSTERDAM)/.test(mr)) return 'AMS';
  }
  const cr = (currencyRaw || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (cr && CURRENCY_TO_MARKET[cr]) return CURRENCY_TO_MARKET[cr];
  return 'US';
}

// Pick ONE delimiter for a whole pasted block. Choosing it per line (what
// splitLine alone does) broke every input whose cells legitimately contain the
// other delimiters: PDF text joins cells with two spaces, so "1,250" split at
// its thousands comma; a semicolon CSV with decimal commas ("10,5") read as
// comma-separated. The real delimiter is the one that cuts most lines into the
// SAME number of cells (>1). Ties keep the old per-line preference order.
// Returns null when no delimiter is consistent on at least two lines, and the
// caller falls back to per-line detection (single-line pastes, ragged text).
const WS_DELIM = '  ';
function cellCount(line, delim) {
  if (delim === WS_DELIM) return line.trim().split(/\s{2,}/).length;
  if (delim === '\t') return line.split('\t').length;
  return splitCsvLine(line, delim).length;
}
function detectDelimiter(lines) {
  if (lines.length < 2 || lines.some(l => /^\s*\|/.test(l))) return null;
  let best = null, bestSupport = 1;
  for (const d of ['\t', ';', ',', WS_DELIM]) {
    const byCount = {};
    for (const l of lines) { const n = cellCount(l, d); if (n > 1) byCount[n] = (byCount[n] || 0) + 1; }
    const support = Math.max(0, ...Object.values(byCount));
    if (support > bestSupport) { best = d; bestSupport = support; }
  }
  return best;
}
// Split a single text line into cells, auto-detecting the delimiter. Falls back
// to runs of 2+ spaces (fixed-width / PDF text) when no real delimiter exists.
// `delim` (from detectDelimiter) overrides the per-line guess.
function splitLine(line, delim) {
  if (delim === WS_DELIM) return line.trim().split(/\s{2,}/).map(c => c.trim());
  if (delim === '\t') return line.split('\t').map(c => c.trim());
  // A line with its own semicolons in a block of comma lines: "Vodacom; 200; 110,50"
  // was cut at the decimal comma and read as 50 shares.
  if (delim === ',' && (line.match(/;/g) || []).length >= 2) return splitCsvLine(line, ';');
  if (delim === ',') return splitCommaLine(line);
  if (delim === ';') return splitCsvLine(line, delim);
  if (line.includes('\t')) return line.split('\t').map(c => c.trim());
  // Markdown table row
  if (/^\s*\|/.test(line)) return line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map(c => c.trim());
  const commaCount = (line.match(/,/g) || []).length;
  const semiCount = (line.match(/;/g) || []).length;
  if (semiCount > commaCount && semiCount >= 1) return splitCsvLine(line, ';');
  if (commaCount >= 1) return splitCommaLine(line);
  // Whitespace-separated (2+ spaces) — common in copied PDF tables
  const ws = line.trim().split(/\s{2,}/).map(c => c.trim());
  if (ws.length > 1) return ws;
  // Single-space separated: only treat as columns when it actually looks tabular
  // (has a numeric token like "AAPL 10 150"). A line of only words is a single
  // free-text company name ("Anglo American") and must stay intact.
  const tokens = line.trim().split(/\s+/).map(c => c.trim());
  const hasNumberToken = tokens.some(t => /\d/.test(t) && /^[\d.,$£R€%+\-]+$/.test(t));
  return (tokens.length > 1 && hasNumberToken) ? tokens : [line.trim()];
}
// "Coca-Cola, 1,234, 60.5": where commas between cells are followed by a space, one
// without a space inside a number is a thousands comma (it read as 1 share at 234).
// Kept only if the line still has two figures, so "Apple, 10,150" stays 10 and 150.
function splitCommaLine(line) {
  const plain = splitCsvLine(line, ',');
  if (!/,\s/.test(line) || line.includes('"')) return plain;
  const joined = line.replace(/(^|[\s,$\u00a3\u20acR])(\d{1,3}(?:,\d{3})+)(?=\.\d|\s*,\s|\s*$)/g, (m, pre, num) => pre + num.replace(/,/g, '\u0001'));
  if (joined.indexOf('\u0001') < 0) return plain;
  const cells = splitCsvLine(joined, ',').map(c => c.replace(/\u0001/g, ','));
  const figures = cells.filter(c => /^[$\u00a3\u20acR]?\s*[\d.,]+$/.test(c)).length;
  return figures >= 2 ? cells : plain;
}
// A broker's own summary line, not a holding ("Total" was offered as VTI).
const TOTAL_ROW_RE = /^(?:grand|sub|portfolio)?[\s-]*totals?(?:\s+(?:value|cost|portfolio|holdings|invested))?\s*:?$/i;
// CSV splitter that respects double-quoted fields.
function splitCsvLine(line, delim) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === delim && !inQ) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function looksLikeHeader(cells) {
  // A header row labels columns; it never carries a figure. Without this a data
  // row like "Texas Instruments, 8, 180" (contains "instrument") was taken as
  // the header and every row above it thrown away.
  if (cells.some(c => /^[-+(]?\s*[R$£€]?\s*\d[\d\s.,]*\)?%?$/.test(String(c || '').trim()))) return false;
  const joined = cells.join(' ').toLowerCase();
  const all = [].concat(...Object.values(IMPORT_SYNONYMS));
  return all.some(syn => joined.includes(syn));
}
function matchColumn(headers, synonyms, used) {
  const norm = headers.map(h => (h || '').toLowerCase().trim());
  const free = (i) => i >= 0 && !(used && used.has(i));
  // Exact match first, then "contains" — skipping columns already claimed by a
  // more specific field (so "Book Cost" is taken as a total, not a per-share).
  for (const syn of synonyms) {
    const i = norm.findIndex((h, idx) => h === syn && free(idx));
    if (i >= 0) return i;
  }
  for (const syn of synonyms) {
    const i = norm.findIndex((h, idx) => h && h.includes(syn) && free(idx));
    if (i >= 0) return i;
  }
  return -1;
}

// Turn an array-of-rows (each an array of cells) into holding objects.
function rowsToHoldings(rows) {
  const cleaned = rows.filter(r => r && r.some(c => c && String(c).trim() !== '') && !/^[-\s|:]+$/.test(r.join('')));
  if (cleaned.length === 0) return [];
  // Order matters: claim the more specific fields first so generic ones
  // (e.g. "cost" containing "book cost") don't steal a total/value column.
  const mapHeader = (headers) => {
    const used = new Set();
    const claim = (syns) => { const i = matchColumn(headers, syns, used); if (i >= 0) used.add(i); return i; };
    return {
      ticker:   claim(IMPORT_SYNONYMS.ticker),
      total:    claim(IMPORT_SYNONYMS.total),
      cost:     claim(IMPORT_SYNONYMS.cost),
      shares:   claim(IMPORT_SYNONYMS.shares),
      price:    claim(IMPORT_SYNONYMS.price),
      currency: claim(IMPORT_SYNONYMS.currency),
      market:   claim(IMPORT_SYNONYMS.market),
      date:     claim(IMPORT_SYNONYMS.date),
      name:     claim(IMPORT_SYNONYMS.name),
    };
  };
  // Scan the first five rows and keep the candidate that maps the most columns.
  // The scan used to stop at the FIRST row containing any synonym, so a title row
  // ("Portfolio holdings") above the real header ended it: the title mapped no
  // ticker/name column, the whole block fell back to header-less inference, and
  // the real header was read as data ("Total Cost" never divided by shares).
  let headerIdx = -1, cols, dataRows, bestMapped = 0;
  for (let i = 0; i < Math.min(cleaned.length, 5); i++) {
    if (!looksLikeHeader(cleaned[i])) continue;
    const c = mapHeader(cleaned[i]);
    if (c.ticker < 0 && c.name < 0) continue;
    const mapped = Object.values(c).filter(v => v >= 0).length;
    if (mapped > bestMapped) { headerIdx = i; cols = c; bestMapped = mapped; }
  }
  if (headerIdx >= 0) dataRows = cleaned.slice(headerIdx + 1);
  if (headerIdx < 0) {
    // No header row: infer each column's role from the data itself rather than
    // assuming a fixed order. We classify every column across all rows as a
    // date, a number, or text, so the four key fields — date, company/ticker,
    // shares and cost/share — resolve regardless of the order they're pasted in
    // ("2024-10-01, Apple, 10, 150.25" and "AAPL, 10, 150" both work).
    const colCount = Math.max(...cleaned.map(r => r.length));
    const isDateCell = (s) => /\d/.test(s) && (
      /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(s) ||
      /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(s) ||
      /^\d{1,2}\s+[A-Za-z]{3,}\.?,?\s+\d{2,4}$/.test(s) ||
      /^[A-Za-z]{3,}\.?\s+\d{1,2},?\s+\d{2,4}$/.test(s));
    const isNumCell = (s) => s !== '' && isFinite(parseDecimal(s)) && /^[\d.,\s$£R€%+\-]+$/.test(s);
    const tally = Array.from({ length: colCount }, () => ({ date: 0, num: 0, text: 0, filled: 0 }));
    for (const row of cleaned) {
      for (let i = 0; i < colCount; i++) {
        const s = String(row[i] != null ? row[i] : '').trim();
        if (!s) continue;
        tally[i].filled++;
        if (isDateCell(s)) tally[i].date++;
        else if (isNumCell(s)) tally[i].num++;
        else tally[i].text++;
      }
    }
    const roles = tally.map(t => t.filled === 0 ? 'empty'
      : (t.date >= t.num && t.date >= t.text ? 'date' : (t.num >= t.text ? 'num' : 'text')));
    const numCols = roles.map((r, i) => r === 'num' ? i : -1).filter(i => i >= 0);
    cols = {
      ticker: roles.indexOf('text'),
      shares: numCols[0] != null ? numCols[0] : -1,
      cost:   numCols[1] != null ? numCols[1] : -1,
      total: -1, price: -1, market: -1, currency: -1, name: -1,
      date: roles.indexOf('date'),
    };
    dataRows = cleaned;
  }
  const get = (row, i) => (i >= 0 && i < row.length) ? String(row[i] != null ? row[i] : '').trim() : '';
  const isNumericCell = (c) => { const s = String(c || '').trim(); return s !== '' && isFinite(parseDecimal(s)) && /^[\d.,\s$£R€%+\-]+$/.test(s); };
  const holdings = [];
  for (const row of dataRows) {
    const nameCell = cols.name >= 0 ? get(row, cols.name) : '';
    const tickerCell = cols.ticker >= 0 ? get(row, cols.ticker) : '';
    const shares = parseDecimal(get(row, cols.shares));
    let cost = parseDecimal(get(row, cols.cost));
    if ((!isFinite(cost) || cost <= 0) && cols.total >= 0 && isFinite(shares) && shares > 0) {
      const tot = parseDecimal(get(row, cols.total));
      if (isFinite(tot) && tot > 0) cost = tot / shares;
    }
    if ((!isFinite(cost) || cost <= 0) && cols.price >= 0) {
      const pr = parseDecimal(get(row, cols.price));
      if (isFinite(pr) && pr > 0) cost = pr;
    }
    // Name-first: the markdown almost always lists company names, so the human
    // identifier (name column, else the ticker column) becomes the search query
    // that gets fuzzy-matched to a live listing. A bare symbol token is kept as
    // a hint, but we never coerce a company name into a fake ticker.
    let query = nameCell;
    let tickerHint = null;
    let suffixMarket = null;
    if (tickerCell) {
      const sp = splitTickerMarket(tickerCell);
      suffixMarket = sp.market;
      if (looksLikeTickerToken(tickerCell)) tickerHint = sp.ticker;
      if (!query) query = tickerCell;
    }
    if (!query) {
      const textCells = row.map(c => String(c || '').trim()).filter(c => c && !isNumericCell(c));
      textCells.sort((a, b) => b.length - a.length);
      query = textCells[0] || '';
      if (query && !tickerHint && looksLikeTickerToken(query)) {
        const sp = splitTickerMarket(query);
        tickerHint = sp.ticker; suffixMarket = suffixMarket || sp.market;
      }
    }
    if (!query || TOTAL_ROW_RE.test(query.trim())) continue;
    const marketCol = cols.market >= 0 ? get(row, cols.market) : '';
    // Only a deliberate per-row signal — a ticker exchange suffix (".L"/".DE") or
    // an explicit exchange/market column — may override the market the user chose
    // for the whole import. A currency column alone is intentionally ignored:
    // European brokers quote US shares in EUR, which used to mis-book them onto
    // Frankfurt even when the user explicitly selected US.
    let marketHint = null;
    if (suffixMarket) marketHint = suffixMarket;
    else if (marketCol) {
      const m = inferMarket(null, marketCol, null);
      // inferMarket falls back to 'US' for unrecognised text, so only trust a 'US'
      // result when the column actually names a US venue; otherwise leave it to the
      // chosen market.
      if (m && (m !== 'US' || /\b(US|USA|NYSE|NASDAQ|NMS|NYQ|AMEX|ARCA|BATS)\b/i.test(marketCol))) marketHint = m;
    }
    let purchaseDate = '';
    if (cols.date >= 0) {
      const d = parseImportDate(get(row, cols.date));
      if (d) purchaseDate = d;
    }
    holdings.push({
      query: query.trim(),
      nameHint: nameCell,
      tickerHint,
      marketHint,
      shares: isFinite(shares) ? shares : null,
      costBasis: isFinite(cost) && cost > 0 ? cost : null,
      purchaseDate,
    });
  }
  return holdings;
}
function parseImportDate(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  const ymd = (y, mo, d) => {
    // Reject impossible days ("31/02") instead of storing a string V8 later rolls
    // into March.
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})$/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  // DD/MM/YYYY, DD-MM-YY, DD.MM.YYYY (assume day-first; swap only when the
  // second number can't be a month). Two-digit years used to fall through to
  // V8's month-first Date.parse.
  m = s.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{2}|\d{4})$/);
  if (m) {
    let d = +m[1], mo = +m[3];
    const y = m[4].length === 2 ? 2000 + +m[4] : +m[4];
    if (d > 12 && mo <= 12) { /* clearly DD/MM */ }
    else if (mo > 12) { [d, mo] = [mo, d]; } // was MM/DD
    return ymd(y, mo, d);
  }
  const t = Date.parse(s);
  if (!isNaN(t)) {
    // Date.parse reads "15 Mar 2024" as LOCAL midnight; toISOString() would turn
    // that into the previous UTC day for every user east of Greenwich.
    const dt = new Date(t);
    return ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
  }
  return '';
}
// Strip leading markdown list markers ("- ", "* ", "+ ", "•", "1. ", "1) ")
// and trailing markdown emphasis so a plain "- **Broadcom**" line becomes
// "Broadcom" before we split it into cells.
function stripListMarker(line) {
  return String(line)
    .replace(/^\s{0,4}([-*+•·–—]\s+|\d{1,3}[.)]\s+)/, '')
    .replace(/\*\*/g, '')
    .replace(/^#+\s+/, '')
    .trim();
}
function parseHoldingsFromText(text) {
  if (!text) return [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
    .map(stripListMarker)
    .filter(l => l.trim() !== '');
  const delim = detectDelimiter(lines);
  const rows = lines.map(l => splitLine(l, delim));
  return rowsToHoldings(rows);
}

// Numbers in the Easy Equities UI use a space as the thousands separator and a
// dot as the decimal ("R6 034.55", "0.4500", "120"). Pull the value off a line,
// preferring the right-most number (values are right-aligned beside their label).
const EE_MONEY_RE = /(\d{1,3}(?:[  ,]\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)/g;
function eeNumFromLine(line) {
  const s = String(line || '');
  EE_MONEY_RE.lastIndex = 0;
  let m, last = null;
  while ((m = EE_MONEY_RE.exec(s))) last = m[1];
  if (last == null) return null;
  const v = parseDecimal(last);
  return isFinite(v) ? v : null;
}
// Find the value for a labelled row. The label and its value usually share one
// OCR line ("Avg. Purchase Price R41.20"); occasionally the value wraps to the
// next line, so we look a couple of lines ahead as a fallback.
function eeFieldValue(lines, labelRe) {
  for (let i = 0; i < lines.length; i++) {
    if (!labelRe.test(lines[i])) continue;
    const onLine = eeNumFromLine(lines[i].replace(labelRe, ' '));
    if (onLine != null) return onLine;
    for (let j = i + 1; j < Math.min(i + 3, lines.length); j++) {
      const n = eeNumFromLine(lines[j]);
      if (n != null) return n;
    }
    return null;
  }
  return null;
}
function isEEDetailScreenshot(text) {
  const t = String(text || '').toLowerCase();
  return /my holding/.test(t)
    || /avg\.?,?\s*purchase\s*price/.test(t)
    || (/#?\s*shares\b/.test(t) && /f\s?s\s?r/.test(t))
    || (/profit\s*\/?\s*loss/.test(t) && /previous\s*close/.test(t));
}
// The Easy Equities broker note (emailed trade confirmation) carries a costs
// table — broker commission / STT / VAT — plus the trade value and total cost,
// none of which a holding page shows. Two of these markers is a confident match.
// NB: this must be tested *before* isEEDetailScreenshot, because the note's own
// "SHARES … FSRs" line would otherwise misread it as a holding page.
function isEEEmailScreenshot(text) {
  const t = String(text || '').toLowerCase();
  const hits = [
    /trade\s*value/, /broker\s*commission/, /trade\s*price/,
    /invoice\s*number/, /securities\s*transfer\s*tax/, /investor\s*protection\s*levy/,
    /total\s*transaction\s*cost/, /settlement\s*date/,
  ].reduce((n, re) => n + (re.test(t) ? 1 : 0), 0);
  return hits >= 2;
}
// A transaction-history screen: "Bought|Sold <name> <qty> @ <price>" rows.
// Detected by that shape alone (a quantity right before "@") — the 2026-11
// redesign dropped the DATE / COMMENT / DEBIT/CREDIT labels the original table
// carried, so no label can be required. A screen of only sells is still history
// (it imports nothing, rather than falling through to the list parser and
// offering "24 Nov 2026" as a holding). A stray OCR glyph or two may sit
// between the quantity and "@" -- the same gap EE_BOUGHT_RE allows.
// See parseEEHistoryScreenshot.
function isEEHistoryScreenshot(text) {
  return /\b(?:bought|sold)\b[\s\S]{1,240}?\d\s*(?:[^\sA-Za-z0-9@]{1,3}\s*){0,2}@/i.test(String(text || ''));
}
// Chrome / label text that must never be mistaken for an instrument name.
const EE_CHROME_RE = /(profit\s*\/?\s*loss|exchange|^open$|^closed$|^sell$|buy more|my holding|current value|purchase value|purchase price|previous close|dividend rewards|tap here|^pricing$|last updated|selling at|buying at|last price|delayed|biz news|own the market|asset management|portfolio|watchlist|notify|my funds|\btotal\b|my investments|available|net value|account value|view all|all holdings|^(?:jse|jnb|nasdaq|nsdq|nyse|nyq|nms|arca|amex|bats|lse|lon|asx|fra|fwb|etr|par|epa|ams|xetra)$)/i;
// Words that mark a line as a fund / instrument name even when it's short.
const EE_NAME_KW_RE = /(\betf\b|fund|index|feeder|satrix|1nvest|invest|\bivy\b|easyetf|msci|govi|top\s?40|s&p|innovation|managed|equity|bond|property|global|emerging|reit|dividend plus|world|nasdaq|s&p ?500|all ?share)/i;
function eeLooksLikeName(line) {
  const l = String(line || '').trim();
  if (l.length < 3) return false;
  if (/^[0-9R$£€%.,\s:+\-↑↓v^]+$/i.test(l)) return false;   // status bar, P/L, %s
  if (EE_CHROME_RE.test(l)) return false;
  const letters = (l.match(/[A-Za-z]/g) || []).length;
  if (letters < 3) return false;
  const words = l.split(/\s+/).filter(Boolean);
  if (words.length >= 2 || EE_NAME_KW_RE.test(l)) return true;
  // A single-word name ("Naspers", "Visa", "Prosus") is fine too — as long as it
  // isn't an all-caps ticker-shaped token (those are the JSE/US code, not a name).
  return /[a-z]/.test(l) && !/^[A-Z][A-Z0-9]{1,6}$/.test(l);
}
// Strip money / price / percentage tokens (and arrows) out of an OCR'd name, so a
// header that ran into an adjacent value ("Satrix GOVI ETF R90.75") never books
// the amount as part of the holding's name. Bare integers that are genuinely part
// of a name ("Satrix 40", "1nvest S&P 500") are deliberately preserved.
function eeCleanName(s) {
  return String(s || '')
    .replace(/[↑↓▲▼]/g, ' ')
    .replace(/\d+(?:\.\d+)?\s?%/g, ' ')                      // 21.60%  (before the decimal rule eats the number)
    .replace(/[R$£€]\s?\d[\d  .,]*/g, ' ')                 // R6 034.55, $1,234.56
    .replace(/\b\d{1,3}(?:[  ,]\d{3})+(?:\.\d+)?\b/g, ' ') // 6 034.55, 1,234
    .replace(/\b\d+\.\d+\b/g, ' ')                           // 41.20, 4.08, 12.50
    .replace(/[%↑↓]/g, ' ')                                  // any orphaned symbols
    .replace(/\s{2,}/g, ' ')
    .replace(/^[^A-Za-z0-9(]+/, '')                           // leading symbol glyphs (chevron read as <, £, €…)
    // The EE back-chevron at the start of the title bar can OCR as a lone digit
    // ("4 INVEST…", "4 1NVEST…"); drop a single leading digit + space. A real
    // leading number in a name has no following space ("1nvest", "40 ETF", "3M").
    .replace(/^[0-9]\s+(?=[A-Za-z0-9])/, '')
    .replace(/[\s.,:;|%]+$/, '')
    .trim();
}
// Map an Easy Equities EXCHANGE value to the app's market code. EE shows the
// listing exchange (JSE / NYSE / NASDAQ / LSE …) beside the flag — that's where
// the share actually trades, so this works for any market, not just the JSE.
const EE_EXCHANGE_MAP = [
  [/johannesburg|\bjse\b|\bjnb\b/i, 'JSE'],
  [/nasdaq|nsdq|\bnyse\b|\bnms\b|\bnyq\b|\barca\b|\bamex\b|\bbats\b|new york/i, 'US'],
  [/london|\blse\b|\blon\b/i, 'LSE'],
  [/australian|\basx\b/i, 'ASX'],
  [/frankfurt|xetra|\bfra\b|\bfwb\b|\betr\b|\bger\b/i, 'FRA'],
  [/euronext\s*paris|\bpar\b|\bepa\b/i, 'PAR'],
  [/amsterdam|\bams\b/i, 'AMS'],
];
function eeDetectMarket(lines, fallback) {
  const zones = [];
  const idx = lines.findIndex(l => /exchange/i.test(l));
  if (idx >= 0) zones.push(lines.slice(idx, idx + 3).join(' '));  // the value next to EXCHANGE
  zones.push(lines.slice(0, 22).join(' '));                       // else anywhere in the header
  for (const zone of zones) {
    for (const [re, mk] of EE_EXCHANGE_MAP) if (re.test(zone)) return mk;
  }
  // Broker notes / history rows carry no exchange label, but an EasyEquities ZAR
  // account trades the JSE — so a ZAR-denominated note resolves to JSE (still
  // subject to the TFSA override in eeResolveMarket). Lowest-priority signal, so
  // any explicit exchange above always wins.
  if (/\bzar\b/i.test(String(lines.join(' '))) && !/\b(usd|gbp|eur|aud)\b/i.test(String(lines.join(' ')))) return 'JSE';
  return fallback || null;
}
// Resolve a holding's final market: trust the exchange detected on the screenshot,
// falling back to the market the user started from. TFSA holdings list on the JSE,
// so a JSE detection while the user is on the TFSA tab stays TFSA.
function eeResolveMarket(detected, fallback) {
  let m = detected || fallback || 'US';
  if (fallback === 'TFSA' && (m === 'JSE' || m === 'TFSA')) m = 'TFSA';
  return m;
}
// From the header region of a holding page, pick the descriptive instrument name
// and the standalone listing code (e.g. "Satrix 40 ETF" + "STX40", "Apple Inc" + "AAPL").
function eeExtractNameTicker(lines) {
  let cut = lines.findIndex(l => /my holding/i.test(l));
  if (cut < 0) cut = Math.min(lines.length, 18);
  const top = lines.slice(0, cut);
  const TICKER_STOP = /^(JSE|JNB|OPEN|CLOSED|ETF|ETN|ETP|SELL|BUY|USD|ZAR|GBP|EUR|AUD|PROFIT|LOSS|EXCHANGE|NYSE|NASDAQ|NSDQ|NMS|NYQ|ARCA|AMEX|BATS|LSE|LON|ASX|FRA|FWB|ETR|PAR|EPA|AMS|XETRA|MY|FSR|FSRS|R|AMETF|MSCI|STANLIB)$/i;
  // The JSE code sits in its own cell right beside the PROFIT/LOSS · EXCHANGE
  // block, so proximity to those labels — not length — is the reliable signal.
  // (EE codes range from 3-letter share codes like NPN to 6-char ETF codes.)
  const near = (i) => top.slice(Math.max(0, i - 2), i + 3).some(x => /profit|loss|exchange/i.test(x));
  const codeShape = (s) => /^[A-Z][A-Z0-9]{2,6}$/.test(s) && !TICKER_STOP.test(s);
  const tickerCands = [];
  top.forEach((raw, i) => {
    const l = raw.trim();
    if (codeShape(l)) {
      let score = i;                     // later (closer to the holding block) wins ties
      if (near(i)) score += 100;
      if (/\d/.test(l)) score += 5;
      if (l.length >= 5) score += 3;
      tickerCands.push({ l, score });
    }
    // OCR sometimes merges the code with the adjacent PROFIT/LOSS · EXCHANGE
    // labels onto one row ("STX40 PROFIT/LOSS EXCHANGE") — recover the code token.
    if (/profit|loss|exchange/i.test(l) || near(i)) {
      for (const tok of l.split(/\s+/)) {
        if (codeShape(tok) && !/profit|loss|exchange/i.test(tok)) {
          let score = i + 90;
          if (/\d/.test(tok)) score += 5;
          if (tok.length >= 5) score += 3;
          tickerCands.push({ l: tok, score });
        }
      }
    }
  });
  tickerCands.sort((a, b) => b.score - a.score);
  const ticker = tickerCands.length ? tickerCands[0].l : null;
  let best = '', bestScore = -1;
  for (const raw of top) {
    const l = raw.trim().replace(/\s{2,}/g, ' ').replace(/^[^A-Za-z0-9(]+/, '');
    if (!eeLooksLikeName(l)) continue;
    if (ticker && l.toUpperCase() === ticker) continue;
    const cleaned = eeCleanName(l);
    const letters = (cleaned.match(/[A-Za-z]/g) || []).length;
    if (letters < 3) continue;
    const words = cleaned.split(/\s+/).filter(Boolean);
    // eeCleanName already strips any amount, so this is only a mild tiebreak that
    // prefers a pristine header line over one OCR ran a value into.
    const hadMoney = /[R$£€]\s?\d|\b\d+\.\d{2}\b|%|↑|↓/.test(l);
    const score = letters + (EE_NAME_KW_RE.test(cleaned) ? 1000 : 0)
                + (words.length >= 3 ? 50 : 0) - (hadMoney ? 12 : 0);
    if (score > bestScore) { bestScore = score; best = cleaned; }
  }
  return { name: best, ticker };
}
// Pick the fullest clean name out of the dedicated title-bar OCR. The strip holds
// only the title (the back-chevron and any stray status glyphs clean away), so we
// take the line with the most letters after stripping amounts.
function eeBestHeaderName(headerText) {
  if (!headerText) return '';
  const lines = String(headerText).split('\n').map(s => s.replace(/ /g, ' ').trim()).filter(Boolean);
  let best = '', bestLetters = 2;
  for (const raw of lines) {
    const l = raw.replace(/^[^A-Za-z0-9(]+/, '');
    if (!eeLooksLikeName(l)) continue;
    const cleaned = eeCleanName(l);
    const letters = (cleaned.match(/[A-Za-z]/g) || []).length;
    if (letters > bestLetters) { bestLetters = letters; best = cleaned; }
  }
  return best;
}
function parseEEDetailScreenshot(lines, market, headerText) {
  const heur = eeExtractNameTicker(lines);
  const ticker = heur.ticker;
  // The dedicated title-bar read is the authoritative full name (read at full
  // width, so it isn't truncated, and isolated, so no amount bleeds in). Trust it
  // whenever it produced a real name; fall back to the full-page heuristic only
  // when the title strip was missed or came back too short to be a name.
  const headerName = eeBestHeaderName(headerText);
  const name = (headerName.match(/[A-Za-z]/g) || []).length >= 4 ? headerName : heur.name;
  // Anchored: the label starts the line or follows '#'. Unanchored, a fund
  // NAMED "...Shares" (CoreShares Top 50, iShares Core S&P 500) matched on its
  // title line and its right-most number (50, 500) became the share count.
  const sharesWhole = eeFieldValue(lines, /(?:^|#)\s*shares\b/i);
  const fsrs = eeFieldValue(lines, /(?:^|#)\s*f\s?s\s?rs?\b/i);
  const avgPrice = eeFieldValue(lines, /avg\b[.,]?\s*purchase\s*price/i);
  const purchaseValue = eeFieldValue(lines, /purchase\s*value/i);
  // Easy Equities splits a position into whole "Shares" plus fractional-share
  // rights ("FSRs"); the real quantity — and therefore the value that matches
  // what EE shows — is the sum of the two.
  let shares = sharesWhole != null ? sharesWhole + (fsrs != null ? fsrs : 0) : null;
  let cost = (avgPrice != null && avgPrice > 0) ? avgPrice : null;
  // Cross-fill from Purchase Value (= shares × avg price) when one side is missing.
  if ((shares == null || shares <= 0) && purchaseValue != null && cost != null && cost > 0) shares = purchaseValue / cost;
  if (cost == null && purchaseValue != null && shares != null && shares > 0) cost = purchaseValue / shares;
  const query = name || ticker || '';
  if (!query && shares == null && cost == null) return null;
  return {
    query,
    nameHint: name || '',
    tickerHint: ticker || null,
    marketHint: market,
    shares: (shares != null && isFinite(shares) && shares > 0) ? shares : null,
    costBasis: (cost != null && isFinite(cost) && cost > 0) ? cost : null,
    purchaseDate: '',
  };
}
// Best-effort parse of the Easy Equities portfolio list, where many holdings
// share one screenshot. The list view rarely shows per-share cost, so these
// rows arrive as name-only and the user fills in shares / cost in review.
function parseEEListScreenshot(lines, market) {
  const out = [];
  const seen = new Set();
  for (const raw of lines) {
    const l0 = raw.trim().replace(/\s{2,}/g, ' ');
    if (!eeLooksLikeName(l0)) continue;
    const l = eeCleanName(l0);
    if ((l.match(/[A-Za-z]/g) || []).length < 3) continue;
    const key = l.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ query: l, nameHint: l, tickerHint: null, marketHint: market, shares: null, costBasis: null, purchaseDate: '' });
  }
  return out;
}
// Words that mark a top-of-note line as the instrument's company name, and the
// brokerage chrome (its own name, the account holder, the address, the costs
// table labels) that must never be mistaken for it.
const EE_COMPANY_SUFFIX_RE = /\b(limited|ltd|plc|inc|incorporated|corp|corporation|group|holdings?|company|reit|properties|investments?|capital|resources|industries|international|bank|n\.?v|s\.?a|s\.?e|a\.?g)\b/i;
const EE_EMAIL_CHROME_RE = /(easyequities|first world trader|wework|coworking|oxford|rosebank|johannesburg|south africa|reg\.?\s*no|vat\s*no|account|acc\.?\s*num|trader\s*:|invoice|submission|settlement|broker\s*commission|securities\s*transfer|investor\s*protection|value-?added|easymoney|trade\s*value|trade\s*price|total\s*cost|total\s*transaction|transaction\s*cost|^detail\b|^zar\b|^shares\b|^fsrs?\b|^traded\b|biz news)/i;
// Every date in a string, as { at, end, ymd }. Three spellings: the broker note's
// and the old history table's "2026-06-22" (-, / or . separators, any trailing
// time), the redesigned history's "24 Nov 2026", and "Nov 24, 2026". ymd is ''
// for a date-shaped token that names no real day ("31 Feb 2026"), so it still
// marks a history card boundary but never books an impossible date.
const _EE_MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const _EE_MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const EE_DATE_RE = new RegExp(
  '\\b(20\\d{2})[-/.](\\d{1,2})[-/.](\\d{1,2})\\b'
  + '|\\b(\\d{1,2})\\s+' + _EE_MON + ',?\\s+(20\\d{2})\\b'
  + '|\\b' + _EE_MON + '\\s+(\\d{1,2}),?\\s+(20\\d{2})\\b', 'gi');
function _eeYmd(y, mo, d) {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function _eeDatesIn(s) {
  const out = [];
  const re = new RegExp(EE_DATE_RE.source, 'gi');
  let m;
  while ((m = re.exec(String(s || '')))) {
    const mon = (w) => _EE_MONTHS[String(w).slice(0, 3).toLowerCase()];
    const ymd = m[1] ? _eeYmd(+m[1], +m[2], +m[3])
              : m[4] ? _eeYmd(+m[6], mon(m[5]), +m[4])
              : _eeYmd(+m[9], mon(m[7]), +m[8]);
    out.push({ at: m.index, end: m.index + m[0].length, ymd });
  }
  return out;
}
// The first real date in a line, as yyyy-mm-dd; '' when none is found.
const _eeDateInLine = (l) => {
  const d = _eeDatesIn(l).find(x => x.ymd);
  return d ? d.ymd : '';
};
function eeFindDate(lines, labelRe) {
  for (let i = 0; i < lines.length; i++) {
    if (!labelRe.test(lines[i])) continue;
    for (let j = i; j < Math.min(i + 3, lines.length); j++) {
      const d = _eeDateInLine(lines[j]);
      if (d) return d;
    }
  }
  return '';
}
// First yyyy-mm-dd anywhere, skipping lines that match excludeRe. Used as the
// trade-date fallback on a broker note so a missed "SUBMISSION DATE" label never
// falls through to the (later) SETTLEMENT DATE — which would mis-date the buy and
// break de-dup against the matching history row.
function eeFirstDate(lines, excludeRe) {
  for (const l of lines) {
    if (excludeRe && excludeRe.test(l)) continue;
    const d = _eeDateInLine(l);
    if (d) return d;
  }
  return '';
}
// The instrument name on a broker note is the prominent line above the "TRADED"
// block. Company-suffix lines (Limited / PLC / Group) win; the brokerage's own
// name, the account holder and the address are filtered out as chrome.
function eeEmailName(lines) {
  let cut = lines.findIndex(l => /\btraded\b|invoice\s*number|submission\s*date/i.test(l));
  if (cut < 0) cut = Math.min(lines.length, 12);
  const top = lines.slice(0, cut);
  let best = '', bestScore = -1;
  for (const raw of top) {
    const l = eeCleanName(raw.replace(/\s{2,}/g, ' '));
    if (l.length < 3 || EE_EMAIL_CHROME_RE.test(l) || !eeLooksLikeName(l)) continue;
    const letters = (l.match(/[A-Za-z]/g) || []).length;
    if (letters < 3) continue;
    const score = letters + (EE_COMPANY_SUFFIX_RE.test(l) ? 1000 : 0)
                + (l.split(/\s+/).filter(Boolean).length >= 2 ? 30 : 0);
    if (score > bestScore) { bestScore = score; best = l; }
  }
  return best;
}
const _eeCents = n => Math.round(n * 100) / 100;
const _eeCostSum = c => Object.values(c || {}).reduce((n, v) => n + v, 0);
// The fees printed on a confirmation, by kind like a report's (`costs` on a trade), or null. The lines have to
// come to the printed total: what a misread or unknown line leaves open is `other`. A discount comes off the
// broker's part. Nothing is made up: no total that makes sense for the trade means no fees.
function _eeNoteCosts(lines, value) {
  if (!(value > 0)) return null;
  // Only a number on the line itself: the next line's belongs to another fee.
  const at = re => { const l = lines.find(x => re.test(x)), n = l ? eeNumFromLine(l.replace(re, ' ')) : null; return n > 0 ? n : 0; };
  const costs = { broker: at(/broker\s*commission/i), levy: _eeCents(at(/settlement\s*(?:and|&)\s*admin\w*/i) + at(/investor\s*protection\s*levy/i)),
    tax: at(/securities\s*transfer\s*tax/i), vat: at(/value[\s-]*added\s*tax/i) };
  const all = at(/^(?!.*transaction).*total\s*cost/i), fine = n => n > 0 && n <= Math.max(1, value * 0.1);
  const sum = _eeCents(_eeCostSum(costs)), totals = [at(/total\s*transaction\s*cost/i), _eeCents(all - value)].filter(fine);
  if (!totals.length) totals.push(fine(sum) && sum <= value * 0.03 ? sum : 0);
  const total = totals.find(n => Math.abs(n - sum) <= 0.02) || totals[0], open = _eeCents(total - sum);
  if (!(total > 0)) return null;
  if (open > 0.02) costs.other = open;
  else if (open < -0.02) { if (costs.broker < -open) return { other: total }; costs.broker = _eeCents(costs.broker + open); }
  Object.keys(costs).forEach(k => { if (!(costs[k] > 0)) delete costs[k]; });
  return costs;
}
// Parse one emailed broker note into a holding. The split "SHARES | FSRs" cell
// reads poorly, so the share count comes from trade value ÷ trade price (e.g.
// 800.00 / 28.80 = 27.7778). Cost basis is the trade price — the per-share price
// excluding fees, matching the "Avg Purchase Price" the app imports elsewhere; the
// fees are kept beside it, for "Transaction costs".
function parseEEEmailScreenshot(lines, market) {
  const tradePrice = eeFieldValue(lines, /trade\s*price/i);
  let value = eeFieldValue(lines, /trade\s*value/i);
  if (value == null) {
    const total = eeFieldValue(lines, /total\s*cost/i);
    const costs = eeFieldValue(lines, /total\s*transaction\s*cost/i);
    if (total != null && costs != null) value = total - costs;
  }
  const shares = (value != null && tradePrice != null && tradePrice > 0) ? value / tradePrice : null;
  const cost = (tradePrice != null && tradePrice > 0) ? tradePrice : null;
  const name = eeEmailName(lines);
  const date = eeFindDate(lines, /submission\s*date/i) || eeFirstDate(lines, /settlement/i);
  if (!name && shares == null && cost == null) return null;
  const costs = _eeNoteCosts(lines, value);
  return {
    query: name || '', nameHint: name || '', tickerHint: null, marketHint: market,
    shares: (shares != null && isFinite(shares) && shares > 0) ? shares : null,
    costBasis: (cost != null && isFinite(cost) && cost > 0) ? cost : null,
    purchaseDate: date || '', ...(costs ? { costs } : {}),
  };
}
// Transaction history — one row per buy. Two layouts share the "Bought <name>
// <qty> @ <price>" comment:
//  • the original table row, every field labelled:
//        DATE 2026-06-22 / COMMENT Bought Afrimat Limited 27.7778 @ 2,880.00
//        DEBIT/CREDIT -R800.00
//  • the 2026-11 redesign, a card per transaction with no labels at all — date
//    on top, the comment wrapping beneath it, the cash amount right-aligned and
//    vertically centred. Real Tesseract output for one card:
//        24 Nov 2026
//        Bought Naspers Limited 1.2308 @ -R800.00
//        64,999.00
//    i.e. the amount lands wherever its centre line falls — here between "@"
//    and the price; on a one-line comment, beside the date or before the
//    quantity. So the amount is found by its currency sign and lifted out of
//    the text BEFORE the comment is matched, wherever it sits.
// A screenshot of the redesigned list holds many cards. It is cut into cards at
// each date, and each card at each Bought/Sold, so every buy gets its own date
// and its own cash amount. Only buys are imported (a "Sold" row would reduce a
// holding, which the add-to-position flow doesn't model); sells and deposits have
// no "Bought" and are skipped. A trade's fees are separate rows: see _eeFeeRows.

// A cash amount always carries its currency sign ("-R800.00", "R1,375.13",
// "-$300.00"); the "@" price never does. OCR drops or mangles the minus
// ("R50.01", "“R2.00"), so the sign is optional and only used to prefer a debit.
// Thousands groups may not cross a line break, or an amount would swallow the
// start of the next line. "_" is a minus too: real OCR of a card read
// "-R200.00" as "_R200.00" (2026-12-15). The sign is lifted out WITH the amount,
// or it is left behind as a glyph between the quantity and "@".
const EE_CASH_RE = /(^|[^A-Za-z0-9])([-−–—~_]?)[  ]?([R$£€])[  ]?(\d{1,3}(?:[,  ]\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?![\d.,]?\d)/g;
// Thousands groups must be exactly 3 digits: with a free-form [\d,\s]* a name
// ending in a number ("Satrix 40 12.5000") had that number glued onto the
// quantity (4012.5). Quantity always carries a decimal, which separates it from
// any number inside the name. Up to 8 stray glyphs may sit between "@" and the
// price ("@ ’\n59.00" is real OCR), and up to two short clusters of them
// between the quantity and "@": the amount is often OCR'd right there, and a
// mangled minus it leaves behind ("9.2166 _R200.00\n@ 2,170.00" is real OCR)
// used to break the whole row, so the card imported nothing.
const EE_BOUGHT_RE = /\bbought\s+([\s\S]+?)\s+(\d{1,3}(?:[,  ]\d{3})+\.\d+|\d+\.\d+)\s*(?:[^\sA-Za-z0-9@]{1,3}\s*){0,2}@[^A-Za-z0-9]{0,8}?[R$£€]?[  ]?(\d{1,3}(?:[,  ]\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?![\d.,]?\d)/i;
// The same comment with a whole-number quantity ("Limited 3 @ 27,500.00"). It can
// also be a decimal point OCR lost ("12308 @"), or a number that belongs to the
// name, so _eeHistoryRow only believes it when the cash amount agrees.
const EE_WHOLE_RE = /\bbought\s+([\s\S]+?)\s+(\d{1,3}(?:[,  ]\d{3})+|\d+)\s*(?:[^\sA-Za-z0-9@]{1,3}\s*){0,2}@[^A-Za-z0-9]{0,8}?[R$£€]?[  ]?(\d{1,3}(?:[,  ]\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?![\d.,]?\d)/i;
// Just the name, for a buy whose figures cannot be read.
const EE_NAME_ONLY_RE = /\bbought\s+([\s\S]+?)(?=\s+\d[\d,]*\.\d|\s+\d[\d,]*\s*\S{0,3}\s*[@©®]|\s*[@©®]|\s*$)/i;
function _eeHistoryRow(seg, ymd, resolveMarket) {
  const cash = [];
  EE_CASH_RE.lastIndex = 0;
  let c;
  while ((c = EE_CASH_RE.exec(seg))) {
    const at = c.index + c[1].length;
    cash.push({ at, end: c.index + c[0].length, signed: !!c[2], ccy: c[3], value: parseDecimal(c[4]) });
  }
  const blank = (keep) => {
    let s = '', from = 0;
    for (const x of cash) { if (x === keep) continue; s += seg.slice(from, x.at) + ' '; from = x.end; }
    return s + seg.slice(from);
  };
  let used = null;
  let m = EE_BOUGHT_RE.exec(blank(null));
  if (!m) {
    // A layout that prints the price WITH its currency sign ("@ R28.80") had it
    // lifted out as cash above: retry with the amount right after "@" kept.
    const afterAt = cash.find(x => /@[^A-Za-z0-9]{0,8}$/.test(seg.slice(0, x.at)));
    if (afterAt) { m = EE_BOUGHT_RE.exec(blank(afterAt)); if (m) used = afterAt; }
  }
  if (!m) {
    const w = EE_WHOLE_RE.exec(blank(null));
    const paid = w ? parseDecimal(w[2]) * parseDecimal(w[3]) : 0;
    if (paid > 0 && cash.some(x => [paid, paid / 100].some(p => Math.abs(x.value - p) <= p * 0.01))) m = w;
  }
  // Still nothing: list the buy with its figures blank, so the review asks for
  // them. Dropping it here made a trade vanish from the import without a word.
  if (!m) { const n = EE_NAME_ONLY_RE.exec(blank(null)); m = n && [n[0], n[1].slice(0, 80), null, null]; }
  if (!m) return null;
  const name = eeCleanName(m[1].replace(/\s+/g, ' '))
    .split(' ').filter(t => /[A-Za-z0-9&]/.test(t)).join(' ');   // stray OCR glyphs (" : ", " ’ ")
  const shares = parseDecimal(m[2]);
  const atPrice = parseDecimal(m[3]);
  const rest = cash.filter(x => x !== used && isFinite(x.value) && x.value > 0);
  const pick = rest.find(x => x.signed) || rest[0] || null;
  let debit = pick ? pick.value : null;
  // The old table could print the amount without its currency sign.
  if (debit == null && /debit\s*\/?\s*credit/i.test(seg)) {
    const v = eeFieldValue(seg.split('\n'), /debit\s*\/?\s*credit/i);
    if (v != null && v !== 0) debit = Math.abs(v);
  }
  const market = resolveMarket(pick ? pick.ccy : null);
  if (m[2] == null) return name ? { query: name, nameHint: name, tickerHint: null, marketHint: market, shares: null, costBasis: null, purchaseDate: ymd || '' } : null;
  const derived = (debit != null && shares > 0) ? debit / shares : null;
  // The JSE quotes share prices in cents in the history ("@ 2,880.00" = R28.80,
  // "@ 64,999.00" = R649.99), but US prices appear in dollars. Rather than
  // hard-code that, pick whichever reading of the "@" price reproduces the cash
  // debit (= shares × price) — which self-corrects the cents convention for any
  // market. The "@" price is exact (the cash debit is only 2-dp), so it's
  // preferred over debit ÷ shares.
  let cost = null;
  if (atPrice != null && atPrice > 0 && derived != null) {
    const asIs = Math.abs(atPrice - derived) / derived;
    const asCents = Math.abs(atPrice / 100 - derived) / derived;
    cost = asCents < asIs ? atPrice / 100 : atPrice;
  } else if (atPrice != null && atPrice > 0) {
    // No readable debit. TFSA holdings are JSE listings, quoted in cents too.
    cost = (market === 'JSE' || market === 'TFSA') ? atPrice / 100 : atPrice;
  } else {
    cost = derived;
  }
  if (!name && !(isFinite(shares) && shares > 0)) return null;
  return {
    query: name || '', nameHint: name || '', tickerHint: null, marketHint: market,
    shares: (isFinite(shares) && shares > 0) ? shares : null,
    costBasis: (cost != null && isFinite(cost) && cost > 0) ? cost : null,
    purchaseDate: ymd || '',
  };
}
// The list shows a trade's fees as cards of their own, without saying whose they are. Each is a fixed part
// of the trade, so it goes to the one of that day it fits. One that fits none (its trade is off the screen, or
// was a sale) is left out: nothing is guessed, and a report has them all.
const EE_FEE_CARDS = [[/broker\s*commission/i, 'broker', [0.0025]], [/securities\s*transfer\s*tax/i, 'tax', [0.0025]],
  [/settlement\s*(?:and|&)\s*admin/i, 'levy', [0.0008, 0.0031]], [/value[\s-]*added\s*tax/i, 'vat', [0.0005, 0.00085]]];
function _eeFeeRows(fees, trades) {
  fees.forEach(f => {
    const off = t => Math.min(...f.rates.map(r => Math.abs(f.amount - t.value * r) - 0.006)) / f.amount;
    const own = trades.filter(t => t.ymd === f.ymd && t.value > 0 && !(t.row.costs || {})[f.type] && off(t) <= 0.15).sort((a, b) => off(a) - off(b))[0];
    if (own) own.row.costs = { ...own.row.costs, [f.type]: f.amount };
  });
}
// resolveMarket(currencySign) -> market code: a rand amount means the ZAR
// account, which trades the JSE.
function parseEEHistoryScreenshot(lines, resolveMarket) {
  const text = lines.join('\n');
  const dates = _eeDatesIn(text);
  // Cards run from one date to the next; the date itself is cut out so it can
  // never run into a name. Text above the first date (the page title, or a card
  // whose date scrolled off the top) is a card with no date.
  const cards = [{ ymd: '', s: text.slice(0, dates.length ? dates[0].at : text.length) }];
  dates.forEach((d, i) => cards.push({ ymd: d.ymd, s: text.slice(d.end, i + 1 < dates.length ? dates[i + 1].at : text.length) }));
  const out = [], trades = [], fees = [];
  const cashIn = s => { EE_CASH_RE.lastIndex = 0; const m = EE_CASH_RE.exec(s); return m ? parseDecimal(m[4]) : 0; };
  for (const card of cards) {
    const verbs = [...card.s.matchAll(/\b(bought|sold)\b/gi)];
    const fee = !verbs.length && EE_FEE_CARDS.find(([re]) => re.test(card.s)), paid = fee ? cashIn(card.s) : 0;
    if (paid > 0) fees.push({ ymd: card.ymd, type: fee[1], rates: fee[2], amount: paid });
    verbs.forEach((v, k) => {
      if (v[1].toLowerCase() !== 'bought') {
        trades.push({ ymd: card.ymd, row: {}, value: cashIn(card.s.slice(v.index, k + 1 < verbs.length ? verbs[k + 1].index : card.s.length)) });
        return;
      }
      // The first transaction also owns the card's text above it — the amount
      // can sit on the date line when the comment is a single line.
      const seg = card.s.slice(k === 0 ? 0 : v.index, k + 1 < verbs.length ? verbs[k + 1].index : card.s.length);
      const row = _eeHistoryRow(seg, card.ymd, resolveMarket);
      if (!row) return;
      out.push(row);
      trades.push({ ymd: card.ymd, row, value: row.shares * row.costBasis });
    });
  }
  _eeFeeRows(fees, trades);
  return out;
}
// Two views of the *same* trade — an emailed broker note and its transaction-
// history row — read as two holdings. Left alone they'd double the position when
// imported (the commit path sums shares per ticker). Collapse rows that share a
// market, date and (to tolerance) share count into one, since EE never books two
// distinct fills at the identical fractional quantity on the same day. Distinct
// buys of the same stock have different quantities, so they survive and merge
// correctly downstream.
const _eeNorm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
function _eeFirstWord(s) { const m = String(s || '').toLowerCase().match(/[a-z]{3,}/); return m ? m[0] : ''; }
function _eeSameTrade(a, b) {
  // Two rows read off ONE history screenshot are two cards, so two trades — even
  // at an identical quantity on the same day. Only rows from different
  // screenshots (a note and its history row, or two overlapping scrolls of the
  // list) can be the same trade.
  if (a.eeShot != null && a.eeShot === b.eeShot) return false;
  if (a.marketHint !== b.marketHint) return false;
  if (a.purchaseDate && b.purchaseDate && a.purchaseDate !== b.purchaseDate) return false;
  const sa = a.shares, sb = b.shares;
  if (sa == null || sb == null) return false;
  if (Math.abs(sa - sb) > Math.max(0.001, 0.005 * Math.max(sa, sb))) return false;
  const na = _eeNorm(a.query), nb = _eeNorm(b.query);
  // Same market + same fractional quantity + same day is already conclusive; the
  // name only has to not flatly contradict (OCR may spell it differently across
  // the two views), so a shared leading word is enough.
  if (na && nb && na !== nb && _eeFirstWord(a.query) !== _eeFirstWord(b.query)) return false;
  return true;
}
function dedupeEeHoldings(list) {
  const out = [];
  for (const row of list || []) {
    const hit = out.find(r => _eeSameTrade(r, row));
    if (!hit) { out.push({ ...row }); continue; }
    // Fill any field the kept row is missing, and keep the longer/cleaner name.
    if (hit.costBasis == null && row.costBasis != null) hit.costBasis = row.costBasis;
    if (hit.shares == null && row.shares != null) hit.shares = row.shares;
    if (!hit.purchaseDate && row.purchaseDate) hit.purchaseDate = row.purchaseDate;
    if (!hit.tickerHint && row.tickerHint) hit.tickerHint = row.tickerHint;
    if (_eeCostSum(row.costs) > _eeCostSum(hit.costs)) hit.costs = row.costs;   // the note has them all, a list only what is in view
    if ((row.query || '').length > (hit.query || '').length) { hit.query = row.query; hit.nameHint = row.nameHint || row.query; }
  }
  return out;
}
// Each history screenshot's rows carry the same eeShot, so dedupe can tell two
// cards on one screen (two trades) from one trade seen twice (two screens).
let _eeShotSeq = 0;
// defaultMarket = the market the user started from (the Holdings tab they were on
// when they tapped Import). It's the fallback when a screenshot's own exchange
// can't be read, and it disambiguates JSE vs TFSA (which share listings).
function parseEasyEquitiesScreenshot(text, defaultMarket, opts) {
  const lines = String(text || '').replace(/\r/g, '').split('\n')
    .map(s => s.replace(/ /g, ' ').trim()).filter(Boolean);
  if (lines.length === 0) return [];
  // Transaction history first: a scrolled history list also shows the separate
  // fee rows ("Broker Commission", "Securities Transfer Tax"), which are broker-
  // note markers — so a list of buys would otherwise be read as ONE note. Its
  // market comes from the cash amount, not eeDetectMarket: a history page has no
  // EXCHANGE field, and that scan would read a fund NAME ("Satrix Nasdaq 100")
  // as the US exchange.
  const isHistory = isEEHistoryScreenshot(text);
  let history = [];
  if (isHistory) {
    const all = lines.join(' ');
    const zar = /\bzar\b/i.test(all) && !/\b(usd|gbp|eur|aud)\b/i.test(all);
    const resolve = (ccy) => eeResolveMarket(ccy === 'R' || (!ccy && zar) ? 'JSE' : null, defaultMarket);
    const shot = ++_eeShotSeq;
    history = parseEEHistoryScreenshot(lines, resolve).map(h => ({ ...h, eeShot: shot }));
    if (history.some(h => h.shares != null)) return history;
  }
  const market = lines.some(l => /^acc(?:ount|\b).*\b(?:tfsa|tax[\s-]*free)\b/i.test(l)) ? 'TFSA' : eeResolveMarket(eeDetectMarket(lines, defaultMarket), defaultMarket);
  // The broker note is checked before the holding page: the note's own
  // "SHARES … FSRs" line would otherwise be mistaken for one.
  if (isEEEmailScreenshot(text)) {
    const h = parseEEEmailScreenshot(lines, market);
    return h ? [h] : [];
  }
  if (isHistory) return history;
  if (isEEDetailScreenshot(text)) {
    const h = parseEEDetailScreenshot(lines, market, opts && opts.headerText);
    return h ? [h] : [];
  }
  return parseEEListScreenshot(lines, market);
}

// ── Luno crypto screenshots ─────────────────────────────────────────────────
// Three Luno screens carry trades, and the import reads all of them:
//   * a COIN page (Home -> a coin): "Balance SOL 0.41250000", then one card per
//     event under month headers. Each card is a head line ("SOL 0.2500  08 Oct 26")
//     over a description: "Bought 0.2500 SOL/ZAR @ 2,400.00" (an exchange order),
//     "Bought SOL 0.02083333 for R 50.00" (an instant buy), "Sold BTC 0.0000009 for
//     R 1.00" (an instant sell) or "Trading fee" -- the exchange's fee, which Luno
//     takes IN COINS, so the wallet holds less than was bought.
//   * the EXCHANGE "My trades" table: "BTC/ZAR" at the top, month headers, then
//     "28, 09:15:02  653  1,250,000  0.000523" = day + time, value (R), price (R),
//     amount (coins). Its buy/sell is a green/red BAR at the row's left edge and
//     nothing else -- OCR reads both colours as "|" -- so the side comes from the
//     image's pixels (lunoSideMarks), matched onto each row through Tesseract's
//     line boxes.
//   * an ORDER's details (Exchange -> tap an order): "Bought ETH 0.012000 for
//     R 41,500 / ETH", then its fields. OCR keeps only their VALUES -- the grey
//     labels (ORDER TYPE, FILLED AMOUNT, FEE...) on that navy background drop out
//     altogether -- so the fields are told apart by shape and by order:
//       Limit                          order type
//       Completed                      status
//       3 December 2026 at 09:12       date created
//       R 41,500                       limit price (limit orders only)
//       Good till cancelled            time in force
//       ETH 0.012000                   buy (or sell) amount
//       ETH 0.012000                   FILLED amount -- what actually traded
//       3 December 2026 at 11:40       date completed -- the trade's date
//       R 498                          value
//       ETH 0.000048                   fee (in coins on a buy)
//     Note the title's "for R 41,500 / ETH" is a price PER COIN, where the coin
//     page's "for R 50.00" is a total: the "/ ETH" is the only difference.
// Everything here is Luno's ZAR pairs: quantities are coins, prices rand per coin.
// Real OCR of these screens drops or mangles one figure now and then ("1,390,000"
// came back as "geicloNele]o]", "0.1111" as "0.111", the day "11" as a trademark
// sign), so every row keeps its flags and the review shows them.
const LUNO_MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const LUNO_MONTH_HEAD = /^\W*(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})\b/i;
// A coin-page card's head line: coin, signed amount, then its date. The day can be
// unreadable ("XRP-0.031 ™ Feb 26") -- the month and year still are.
const LUNO_CARD_HEAD = /(?:^|[^A-Za-z])([A-Z]{2,6})\s*(-?)\s*(\d[\d,]*(?:\.\d+)?)\s+(\S{0,4}?)\s*\b([A-Za-z]{3})[a-z]*\.?\s+'?(\d{4}|\d{2})\b(.*)$/;
const LUNO_TABLE_ROW = /(?:^|\D)(\d{1,2})\s*[,.]\s*(\d{1,2}):(\d{2}):(\d{2})\s+(.+)$/;
const LUNO_EXCHANGE_DESC = /\b(Bought|Sold)\s+(\d[\d.,]*)\s*([A-Z]{2,6})\s*\/\s*ZAR\b\s*[@©®]?\s*(\d[\d.,]*)?/i;
const LUNO_INSTANT_DESC = /\b(Bought|Sold)\s+([A-Z]{2,6})\s*(\d[\d.,]*)\s+for\s+R\s*(\d[\d.,]*)(?!\s*[\d.,]*\s*\/\s*[A-Z])/i;
// An order's title, flattened onto one line: side, coin, amount, "for R <n>", and
// "/ COIN" when <n> is a price per coin rather than a total.
const LUNO_ORDER_TITLE = /\b([Bb]ought|[Ss]old)\s+([A-Z]{2,6})\s*(\d[\d.,]*)\s+for\s+R\s*(\d[\d.,]*)(?:\s*\/\s*([A-Z]{2,6})\b)?/;
const LUNO_ORDER_DATE = /\b(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b(?:\s*(?:at|,)?\s*(\d{1,2})[:.](\d{2})\b)?/;
const LUNO_ORDER_STATUS = /^\W*(completed?|filled|partially\s+filled|cancell?ed|pending|open|expired|rejected|failed)\b/i;
const LUNO_ORDER_TIF = /\b(good\s+till|fill\s+or\s+kill|immediate\s+or\s+cancel|post[\s-]*only)\b/i;
let _lunoShotSeq = 0;

function _lunoPad(n) { return String(n).padStart(2, '0'); }
function _lunoYmd(y, m, d) {
  if (!(y >= 2009 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  if (d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
  return y + '-' + _lunoPad(m) + '-' + _lunoPad(d);
}
function _lunoMonthOf(word) {
  const m = LUNO_MON[String(word || '').slice(0, 3).toLowerCase()];
  return m || null;
}
// Luno prints "1,250,000" and "2,400.00": comma thousands, dot decimals. A lone
// comma with no dot is OCR misreading the decimal point.
function lunoNum(raw) {
  if (raw == null) return null;
  let s = String(raw).replace(/\s+/g, '').replace(/^R/i, '');
  if (!/^-?\d[\d.,]*$/.test(s)) return null;
  if (s.indexOf('.') >= 0) s = s.replace(/,/g, '');
  else if (/^-?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
  else if ((s.match(/,/g) || []).length === 1) s = s.replace(',', '.');
  else if (s.indexOf(',') >= 0) return null;
  if ((s.match(/\./g) || []).length > 1) return null;
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}
// Decimals as printed ("0.1200" -> 4). Luno pads each coin's amounts to a fixed
// number of decimals, which is what exposes a dropped digit.
function _lunoDp(raw) {
  const s = String(raw == null ? '' : raw).replace(/[^\d.]/g, '');
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
}
function _lunoRound(x, dp) {
  const f = Math.pow(10, Math.max(0, Math.min(10, dp)));
  return Math.round(x * f) / f;
}

// Which Luno screen is this, if any? 'trades' (Exchange -> My trades), 'order'
// (an order's details), 'coin' (Home -> a coin) or null. Deliberately strict: the
// "/ZAR" pair and Luno's own wording, so an Easy Equities page ("Bought Naspers
// Limited 1.2308 @ 64,999.00") can never be read as one. 'order' is checked BEFORE
// 'coin': its title "Bought BTC 0.012 for R 41,500 / BTC" would otherwise read as an
// instant buy of 0.012 BTC for R41,500 in total.
function lunoScreenKind(text) {
  const t = String(text || '');
  if (/\b[A-Z]{2,6}\s*\/\s*ZAR\b/.test(t) && /\b(my\s*trades|market\s*trades|order\s*book)\b/i.test(t)) return 'trades';
  const flat = t.replace(/\s+/g, ' ');
  const title = flat.match(LUNO_ORDER_TITLE);
  if (title && title[5]) return 'order';
  const longDate = /\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}\s+at\s+\d{1,2}:\d{2}\b/i.test(t);
  const orderish = /^\W*(limit|market|stop[\s-]*limit)\W*$/im.test(t) || LUNO_ORDER_TIF.test(t);
  if (title && longDate && (orderish || t.split('\n').some(l => LUNO_ORDER_STATUS.test(l.trim())))) return 'order';
  const exch = /\b(Bought|Sold)\s+\d[\d.,]*\s*[A-Z]{2,6}\s*\/\s*ZAR\b/.test(t);
  const inst = /\b(Bought|Sold)\s+[A-Z]{2,6}\s*\d[\d.,]*\s+for\s+R\b/.test(t);
  const fee = /\btrading\s*fee\b/i.test(t) && /\b[Bb]alance\s+[A-Z]{2,6}\s*-?\d/.test(t);
  return (exch || inst || fee) ? 'coin' : null;
}

// Find the green (buy) / red (sell) bars at the left edge of a "My trades" table.
// `data` is RGBA for a strip `stripW` px wide starting at x=0 of an image
// `fullW` px wide. The bar sits at ~3% of the width and is ~0.75% wide; the scan
// window stops at 6%, so the green BUY button (from ~7.8%) is never in it, and a
// colour run wider than 2.5% is rejected anyway in case another layout puts one
// there. Returns [{ y0, y1, side }] in image pixels, top to bottom.
function lunoSideMarks(data, stripW, height, fullW) {
  const W = fullW || stripW;
  if (!data || !(stripW > 0) || !(height > 0)) return [];
  const xa = Math.max(0, Math.round(W * 0.015));
  const xb = Math.min(stripW, Math.round(W * 0.06));
  const maxRun = Math.max(3, Math.round(W * 0.025));
  const minH = Math.max(6, Math.round(height * 0.006));
  const maxH = Math.round(height * 0.06);
  const rowSide = (y) => {
    let g = 0, r = 0, first = -1, last = -1;
    for (let x = xa; x < xb; x++) {
      const i = (y * stripW + x) * 4;
      const R = data[i], G = data[i + 1], B = data[i + 2];
      let hit = 0;
      if (G > R + 50 && G > B + 15) { g++; hit = 1; }
      else if (R > G + 80 && R > B + 80) { r++; hit = 1; }
      if (hit) { if (first < 0) first = x; last = x; }
    }
    if (g + r < 2 || last - first + 1 > maxRun) return null;
    return g >= r ? 'buy' : 'sell';
  };
  const out = [];
  let cur = null, gap = 0;
  const close = () => {
    if (cur && cur.y1 - cur.y0 + 1 >= minH && cur.y1 - cur.y0 + 1 <= maxH) out.push(cur);
    cur = null; gap = 0;
  };
  for (let y = 0; y < height; y++) {
    const s = rowSide(y);
    if (s && cur && s === cur.side) { cur.y1 = y; gap = 0; continue; }
    if (s) { close(); cur = { y0: y, y1: y, side: s }; continue; }
    if (cur && ++gap > 2) close();
  }
  close();
  return out;
}

function _lunoCoinCard(card, out) {
  const h = card.head;
  const desc = (h.rest + ' ' + card.text.join(' ')).replace(/\s+/g, ' ').trim();
  const day = /^\d{1,2}$/.test(h.day) ? +h.day : null;
  const date = day ? _lunoYmd(h.year, h.mon, day) : null;
  const month = h.year + '-' + _lunoPad(h.mon);
  const headQty = Math.abs(lunoNum(h.amount) || 0);
  const headDp = _lunoDp(h.amount);
  const flags = date ? [] : ['no-day'];
  if (/\btrading\s*fee\b/i.test(desc)) {
    if (headQty > 0) out.fees.push({ coin: h.coin, date, month, qty: headQty, qtyDp: headDp, shot: out.shot, flags });
    else out.skipped++;
    return;
  }
  let m, kind, qtyRaw, price = null, value = null, valueDp = 2, side, coin;
  if ((m = desc.match(LUNO_EXCHANGE_DESC))) {
    kind = 'exchange'; side = /^b/i.test(m[1]) ? 'buy' : 'sell'; qtyRaw = m[2]; coin = m[3].toUpperCase();
    price = lunoNum(m[4]);
  } else if ((m = desc.match(LUNO_INSTANT_DESC))) {
    kind = 'instant'; side = /^b/i.test(m[1]) ? 'buy' : 'sell'; coin = m[2].toUpperCase(); qtyRaw = m[3];
    value = lunoNum(m[4]); valueDp = _lunoDp(m[4]);
  } else { out.skipped++; return; }   // Sent / Received / staking: not a trade
  let qty = lunoNum(qtyRaw), qtyDp = _lunoDp(qtyRaw);
  if (!(qty > 0)) { qty = headQty; qtyDp = headDp; }
  // The head line TRUNCATES ("0.02083333" heads as "0.020833"), so allow a whole
  // unit in its last place, not half of one.
  else if (headQty > 0 && Math.abs(qty - headQty) > Math.pow(10, -headDp) + 1e-6 * qty + 1e-12) flags.push('check');
  if (!(qty > 0)) { out.skipped++; return; }
  if (kind === 'instant' && value > 0) price = value / qty;
  if (kind === 'exchange' && price > 0) { value = qty * price; valueDp = 2; }
  if (!(price > 0)) flags.push('no-price');
  out.trades.push({ coin: coin || h.coin, side, kind, date, month, time: null, qty, qtyDp,
    price: price > 0 ? price : null, value: value > 0 ? value : null, valueDp, flags, src: 'coin', shot: out.shot });
}

function _lunoParseCoinPage(lines, shot) {
  const out = { kind: 'coin', coin: null, balance: null, trades: [], fees: [], skipped: 0, shot };
  for (const l of lines) {
    const m = l.match(/\b[Bb]alance\s+([A-Z]{2,6})\s*(-?\d[\d.,]*)/);
    if (m) { out.coin = m[1]; out.balance = lunoNum(m[2]); break; }
  }
  let card = null;
  const flush = () => { if (card) _lunoCoinCard(card, out); card = null; };
  for (const l of lines) {
    if (LUNO_MONTH_HEAD.test(l)) { flush(); continue; }
    // The nav bar and the Buy/Sell/Stake buttons end any card above them.
    if (/\bhome\b.*\b(exchange|discover|pay)\b/i.test(l) || /^\W*buy\s+sell\b/i.test(l) || /\bbalance\b/i.test(l)) { flush(); continue; }
    const h = l.match(LUNO_CARD_HEAD);
    const mon = h ? _lunoMonthOf(h[5]) : null;
    if (h && mon) {
      flush();
      const yy = +h[6];
      card = { head: { coin: h[1], amount: (h[2] ? '-' : '') + h[3], day: h[4], mon, year: yy < 100 ? 2000 + yy : yy, rest: h[7] || '' }, text: [] };
      continue;
    }
    if (card) card.text.push(l);
  }
  flush();
  if (!out.coin) out.coin = (out.trades[0] && out.trades[0].coin) || (out.fees[0] && out.fees[0].coin) || null;
  return out;
}

// value ~= price x amount, allowing for how each figure is printed. Luno CUTS
// figures off rather than rounding them (0.000476 x 1,050,000 = 499.80 prints as
// "499"), so each one may be short by a whole unit in its last place.
function _lunoConsistent(value, price, amount, valueDp, amountDp) {
  return Math.abs(price * amount - value) <=
    Math.pow(10, -valueDp) + price * Math.pow(10, -amountDp) + value * 0.001 + 1e-9;
}

function _lunoParseTradesPage(lines, shot, o) {
  const out = { kind: 'trades', coin: null, balance: null, trades: [], fees: [], skipped: 0, shot };
  for (const l of lines) { const m = l.match(/\b([A-Z]{2,6})\s*\/\s*ZAR\b/); if (m) { out.coin = m[1]; break; } }
  let sec = null;
  const rows = [];
  for (const l of lines) {
    const mh = l.match(LUNO_MONTH_HEAD);
    if (mh) { sec = { y: +mh[2], m: _lunoMonthOf(mh[1]) }; continue; }
    const mr = l.match(LUNO_TABLE_ROW);
    if (!mr) continue;
    const toks = mr[5].trim().split(/\s+/);
    const first = toks[0], last = toks.length > 1 ? toks[toks.length - 1] : null;
    const mid = toks.slice(1, -1);
    const value = lunoNum(first), amount = last != null ? lunoNum(last) : null;
    const price = mid.length === 1 ? lunoNum(mid[0]) : null;
    rows.push({
      line: l.replace(/\s+/g, ' ').trim(), day: +mr[1], sec,
      time: _lunoPad(+mr[2]) + ':' + mr[3] + ':' + mr[4],
      value, valueDp: _lunoDp(first), price, amount, amountDp: last != null ? _lunoDp(last) : 0,
    });
  }
  // The column's usual decimals: a row printed with fewer has lost a digit.
  const dpCount = {};
  rows.forEach(r => { if (r.amount > 0) dpCount[r.amountDp] = (dpCount[r.amountDp] || 0) + 1; });
  const modeDp = Object.keys(dpCount).length
    ? +Object.keys(dpCount).sort((a, b) => dpCount[b] - dpCount[a] || b - a)[0] : null;
  // Side per row: the bar overlapping the row's own OCR line box; failing that,
  // the bars in order when there is exactly one per row.
  const marks = Array.isArray(o.marks) ? o.marks : [];
  const boxes = (Array.isArray(o.lines) ? o.lines : [])
    .map(b => ({ text: String((b && b.text) || '').replace(/\s+/g, ' ').trim(), y0: b && b.y0, y1: b && b.y1 }));
  const used = new Set();
  const sideOf = (r, i) => {
    if (!marks.length) return null;
    const bi = boxes.findIndex((b, k) => !used.has(k) && b.text === r.line);
    if (bi >= 0) {
      used.add(bi);
      const b = boxes[bi];
      let best = null, bestOv = 0;
      for (const mk of marks) {
        const ov = Math.min(b.y1, mk.y1) - Math.max(b.y0, mk.y0);
        if (ov > bestOv) { best = mk; bestOv = ov; }
      }
      if (best && bestOv >= 0.3 * Math.min(b.y1 - b.y0, best.y1 - best.y0)) return best.side;
    }
    return marks.length === rows.length ? marks[i].side : null;
  };
  rows.forEach((r, i) => {
    const flags = [];
    const date = r.sec ? _lunoYmd(r.sec.y, r.sec.m, r.day) : null;
    if (!date) flags.push('no-day');
    let { value, price, amount } = r;
    let amountDp = r.amountDp;
    const missing = [value, price, amount].filter(x => !(x > 0)).length;
    if (missing >= 2) { out.skipped++; return; }
    if (!(amount > 0)) { amountDp = modeDp != null ? modeDp : 8; amount = _lunoRound(value / price, amountDp); flags.push('estimated'); }
    else if (!(price > 0)) { price = _lunoRound(value / amount, 2); flags.push('estimated'); }
    else if (!(value > 0)) { value = price * amount; }
    else if (modeDp != null && amountDp < modeDp) {
      const fixed = _lunoRound(value / price, modeDp);
      if (_lunoConsistent(value, price, fixed, r.valueDp, modeDp)) { amount = fixed; amountDp = modeDp; flags.push('repaired'); }
      else flags.push('check');
    } else if (!_lunoConsistent(value, price, amount, r.valueDp, amountDp)) flags.push('check');
    const side = sideOf(r, i);
    if (!side) flags.push('side-unknown');
    out.trades.push({ coin: out.coin, side: side || 'buy', kind: 'exchange', date, month: r.sec ? r.sec.y + '-' + _lunoPad(r.sec.m) : null,
      time: r.time, qty: amount, qtyDp: amountDp, price, value, valueDp: r.valueDp, flags, src: 'trades', shot });
  });
  if (!out.coin) out.trades = [];
  return out;
}

// An order's details -> one trade (see the layout at the top of this section).
// The FILLED amount is what traded, the completion date is the trade's date, and
// the fee is the order's own -- in coins on a buy (the wallet gets less), in rand
// on a sell (the proceeds are less; the coins sold are unchanged). The price is the
// title's per-coin figure or the limit price, whichever agrees with the value; if
// neither does (a limit order that filled at better prices), value / filled.
function _lunoParseOrderPage(lines, shot) {
  const out = { kind: 'order', coin: null, balance: null, trades: [], fees: [], skipped: 0, shot };
  const ti = lines.findIndex(l => /\b(?:[Bb]ought|[Ss]old)\b/.test(l));
  let m = null, te = ti;
  // The title wraps ("Bought BTC 0.012000 for" / "R 41,500 / BTC").
  for (let k = ti; ti >= 0 && k < Math.min(lines.length, ti + 3) && !m; k++) {
    m = lines.slice(ti, k + 1).join(' ').match(LUNO_ORDER_TITLE);
    te = k;
  }
  if (!m) { out.skipped++; return out; }
  const side = /^b/i.test(m[1]) ? 'buy' : 'sell';
  const coin = m[2];
  out.coin = coin;
  let perCoin = !!m[5];
  if (!perCoin && te + 1 < lines.length && /^\W{0,2}\/\s*[A-Z]{2,6}\b/.test(lines[te + 1])) { perCoin = true; te++; }
  const titleR = lunoNum(m[4]);
  // The fields below the title, in screen order.
  const coinRe = new RegExp('^\\W{0,3}' + coin + '\\s*(\\d[\\d.,]*)\\W{0,3}$');
  const fields = [];
  let status = null, orderType = null, tif = false, x;
  for (let k = te + 1; k < lines.length; k++) {
    const l = lines[k];
    if ((x = l.match(LUNO_ORDER_DATE)) && _lunoMonthOf(x[2])) {
      fields.push({ t: 'date', date: _lunoYmd(+x[3], _lunoMonthOf(x[2]), +x[1]),
        time: x[4] != null ? _lunoPad(+x[4]) + ':' + x[5] : null });
      continue;
    }
    if ((x = l.match(coinRe))) { fields.push({ t: 'coin', n: lunoNum(x[1]), dp: _lunoDp(x[1]) }); continue; }
    if ((x = l.match(/^\W{0,3}R\s*(\d[\d.,]*)\W{0,3}$/))) { fields.push({ t: 'rand', n: lunoNum(x[1]), dp: _lunoDp(x[1]) }); continue; }
    if (!orderType && (x = l.match(/^\W*(limit|market|stop[\s-]*limit|stop)\b/i))) { orderType = x[1].toLowerCase(); continue; }
    if (LUNO_ORDER_TIF.test(l)) { tif = true; continue; }
    if (!status && (x = l.match(LUNO_ORDER_STATUS))) status = x[1].toLowerCase();
  }
  const dates = fields.filter(f => f.t === 'date');
  const doneAt = dates.length >= 2 ? fields.lastIndexOf(dates[dates.length - 1]) : -1;
  const firstCoin = fields.findIndex(f => f.t === 'coin');
  const head = fields.slice(0, firstCoin < 0 ? (doneAt < 0 ? fields.length : doneAt) : firstCoin);
  let amounts, tail;
  if (doneAt >= 0) {
    amounts = fields.slice(0, doneAt).filter(f => f.t === 'coin');
    tail = fields.slice(doneAt + 1);
  } else {
    const coins = fields.filter(f => f.t === 'coin');
    amounts = coins.slice(0, 2);
    tail = coins.slice(2).concat(firstCoin < 0 ? [] : fields.slice(firstCoin).filter(f => f.t === 'rand'));
  }
  const limitF = head.find(f => f.t === 'rand');
  const valueF = tail.filter(f => f.t === 'rand')[0] || null;
  const feeRandF = tail.filter(f => f.t === 'rand')[1] || null;
  const feeCoinF = tail.find(f => f.t === 'coin') || null;
  const flags = [];
  const done = !!status && /^(complete|filled)/.test(status);
  const ordered = amounts[0] || null, filled = amounts[1] || null;
  let qtyF;
  if (filled && filled.n > 0) qtyF = filled;
  else if (filled && filled.n === 0) { out.skipped++; return out; }   // nothing traded
  else if (!done && status && /^(cancel|pending|open|expired|rejected|failed)/.test(status)) { out.skipped++; return out; }
  else {
    qtyF = ordered && ordered.n > 0 ? ordered : { n: lunoNum(m[3]), dp: _lunoDp(m[3]) };
    if (!done) flags.push('check');
  }
  const qty = qtyF.n, qtyDp = qtyF.dp;
  if (!(qty > 0)) { out.skipped++; return out; }
  if (ordered && filled && filled.n > 0 && filled.n < ordered.n * (1 - 1e-9)) flags.push('partial');
  const cands = [];
  if (perCoin && titleR > 0) cands.push(titleR);
  if (limitF && limitF.n > 0 && cands.indexOf(limitF.n) < 0) cands.push(limitF.n);
  const v = valueF && valueF.n > 0 ? valueF : (!perCoin && titleR > 0 ? { n: titleR, dp: _lunoDp(m[4]) } : null);
  let price = null, value = null, valueDp = 2;
  if (v) {
    price = cands.find(p => _lunoConsistent(v.n, p, qty, v.dp, qtyDp)) || null;
    if (price) value = qty * price;
    else { price = _lunoRound(v.n / qty, 2); value = v.n; valueDp = v.dp; flags.push('estimated'); }
  } else if (cands.length) { price = cands[0]; value = qty * price; }
  else flags.push('no-price');
  let orderFee = null, orderFeeDp = null, feeCash = null;
  if (feeCoinF && feeCoinF.n >= 0) {
    // Luno's fee is a fraction of a percent; a "fee" of 5% or more is a misread.
    if (feeCoinF.n <= qty * 0.05) { orderFee = feeCoinF.n; orderFeeDp = feeCoinF.dp; }
    else flags.push('check');
  }
  if (feeRandF && feeRandF.n > 0 && (!(value > 0) || feeRandF.n <= value * 0.05)) feeCash = feeRandF.n;
  const when = dates.length ? dates[dates.length - 1] : null;
  const date = when ? when.date : null;
  if (!date) flags.push('no-day');
  out.trades.push({ coin, side, kind: (perCoin || orderType || tif) ? 'exchange' : 'instant', date,
    month: date ? date.slice(0, 7) : null, time: when ? when.time : null, qty, qtyDp,
    price: price > 0 ? price : null, value: value > 0 ? value : null, valueDp, flags, src: 'order', shot,
    orderFee, orderFeeDp, feeCash });
  return out;
}

// One Luno screenshot -> { kind, coin, balance, trades, fees, skipped, shot }, or
// null when the text isn't a Luno screen at all. opts.lines = Tesseract's line
// boxes [{ text, y0, y1 }] and opts.marks = lunoSideMarks(...) for the same image
// (both only matter on the trades table). Each call gets its own `shot` so the
// merge can tell two identical trades on ONE screen (two trades) from one trade
// seen on two screens (one trade).
function parseLunoScreenshot(text, opts) {
  const kind = lunoScreenKind(text);
  if (!kind) return null;
  const o = opts || {};
  const lines = String(text || '').replace(/\r/g, '').split('\n').map(s => s.trim()).filter(Boolean);
  const shot = o.shot != null ? o.shot : ++_lunoShotSeq;
  if (kind === 'trades') return _lunoParseTradesPage(lines, shot, o);
  if (kind === 'order') return _lunoParseOrderPage(lines, shot);
  return _lunoParseCoinPage(lines, shot);
}

function _lunoMonthKey(t) { return t.date ? t.date.slice(0, 7) : t.month; }
function _lunoSameDay(a, b) {
  if (a.date && b.date) return a.date === b.date;
  return !!_lunoMonthKey(a) && _lunoMonthKey(a) === _lunoMonthKey(b);
}
function _lunoSameQty(a, b, adp, bdp) {
  return Math.abs(a - b) <= Math.pow(10, -Math.min(adp || 0, bdp || 0)) * 1.0001 + 1e-6 * Math.max(a, b) + 1e-12;
}
const LUNO_SOFT_FLAGS = ['estimated', 'repaired', 'check', 'no-price'];
function _lunoClean(t) { return !t.flags.some(f => LUNO_SOFT_FLAGS.indexOf(f) >= 0); }
function _lunoAddTrade(list, t) {
  const hit = list.find(x => x.coin === t.coin && x.kind === t.kind && !x.shots.has(t.shot)
    && (x.side === t.side || x.flags.indexOf('side-unknown') >= 0 || t.flags.indexOf('side-unknown') >= 0)
    && _lunoSameDay(x, t) && _lunoSameQty(x.qty, t.qty, x.qtyDp, t.qtyDp));
  if (!hit) { list.push({ ...t, flags: t.flags.slice(), shots: new Set([t.shot]), srcs: new Set([t.src]) }); return; }
  hit.shots.add(t.shot); hit.srcs.add(t.src);
  if (!hit.date && t.date) hit.date = t.date;
  if (!hit.month) hit.month = t.month;
  if (t.time && (!hit.time || t.time.length > hit.time.length)) hit.time = t.time;   // the table has seconds
  if (t.orderFee != null && hit.orderFee == null) { hit.orderFee = t.orderFee; hit.orderFeeDp = t.orderFeeDp; }
  if (t.feeCash != null && hit.feeCash == null) hit.feeCash = t.feeCash;
  if (hit.flags.indexOf('side-unknown') >= 0 && t.flags.indexOf('side-unknown') < 0) hit.side = t.side;
  // Take each figure from the cleaner reading; the coin page prints the order
  // price verbatim, the table prints the actual rand value.
  const tClean = _lunoClean(t), hClean = _lunoClean(hit);
  if (t.price > 0 && (!(hit.price > 0) || (tClean && !hClean) || (tClean && t.src === 'coin'))) hit.price = t.price;
  if (t.qty > 0 && ((tClean && !hClean) || (tClean === hClean && t.qtyDp > hit.qtyDp))) { hit.qty = t.qty; hit.qtyDp = t.qtyDp; }
  if (t.src === 'trades' && t.value > 0) { hit.value = t.value; hit.valueDp = t.valueDp; }
  // A flag survives only when BOTH readings carry it.
  hit.flags = hit.flags.filter(f => t.flags.indexOf(f) >= 0);
}
function _lunoAddFee(list, f) {
  const hit = list.find(x => x.coin === f.coin && !x.shots.has(f.shot) && _lunoSameDay(x, f) && _lunoSameQty(x.qty, f.qty, x.qtyDp, f.qtyDp));
  if (!hit) { list.push({ ...f, flags: f.flags.slice(), shots: new Set([f.shot]) }); return; }
  hit.shots.add(f.shot);
  if (!hit.date && f.date) { hit.date = f.date; hit.flags = hit.flags.filter(x => x !== 'no-day'); }
}
function _lunoChrono(a, b) {
  const ka = (a.date || (_lunoMonthKey(a) || '') + '-00') + ' ' + (a.time || '');
  const kb = (b.date || (_lunoMonthKey(b) || '') + '-00') + ' ' + (b.time || '');
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}
function _lunoQtyStr(n) { return (+n).toFixed(8).replace(/\.?0+$/, ''); }   // never "8e-7"

// An order that filled in parts is ONE screen of details but several rows in the
// table (and several cards on the coin page). Each order that matched no single
// row is checked against the same-day, same-side fills from OTHER screenshots: if
// some of them add up to its filled amount, those fills are that order -- they keep
// their own times and prices, take the order's fee pro rata, and the order row goes.
// Small subset search: a day rarely holds more than a handful of fills.
function _lunoAbsorbOrders(trades) {
  for (let i = trades.length - 1; i >= 0; i--) {
    const o = trades[i];
    if (!(o.srcs.size === 1 && o.srcs.has('order')) || !o.date) continue;
    const pool = trades.filter(x => x !== o && !x.srcs.has('order') && x.coin === o.coin && x.kind === o.kind
      && x.date === o.date && (x.side === o.side || x.flags.indexOf('side-unknown') >= 0)
      && !Array.from(x.shots).some(sh => o.shots.has(sh))).slice(0, 14);
    if (pool.length < 2) continue;
    let pick = null;
    for (let mask = 1; mask < (1 << pool.length) && !pick; mask++) {
      const set = pool.filter((_, k) => mask & (1 << k));
      if (set.length < 2) continue;
      const sum = set.reduce((a, x) => a + x.qty, 0);
      const dp = Math.min(o.qtyDp, ...set.map(x => x.qtyDp));
      if (Math.abs(sum - o.qty) <= set.length * Math.pow(10, -dp) * 1.0001 + 1e-6 * o.qty + 1e-12) pick = set;
    }
    if (!pick) continue;
    const sum = pick.reduce((a, x) => a + x.qty, 0);
    pick.forEach(x => {
      x.side = o.side;
      x.flags = x.flags.filter(f => f !== 'side-unknown');
      if (o.orderFee != null && x.orderFee == null) { x.orderFee = o.orderFee * x.qty / sum; x.orderFeeDp = o.orderFeeDp; }
      if (o.feeCash != null && x.feeCash == null) x.feeCash = o.feeCash * x.qty / sum;
      x.srcs.add('order');
      o.shots.forEach(sh => x.shots.add(sh));
    });
    trades.splice(i, 1);
  }
}

// Merge the parsed screenshots into one list of trades:
//   * a trade seen on more than one screenshot (its coin page AND the table, or
//     two overlapping scrolls) is counted once; two identical trades on the same
//     screenshot stay two;
//   * an order's details give its TOTAL fill, where the table and the coin page
//     list each fill; when same-day fills from other screenshots add up to an
//     order that matched no single row, they ARE that order (see _lunoAbsorbOrders);
//   * an order's details also carry its own fee, which the coin page shows again
//     as "Trading fee" cards -- those cards are used up against it, not added;
//   * each other coin-page "Trading fee" is attached to that day's exchange
//     trade(s) (pro rata by size if there are several) -- instant buys carry no
//     separate fee. A fee whose trade wasn't scanned becomes its own 'fee' row;
//   * `coins` is the net change in the wallet: bought minus fee, or sold plus fee.
// Returns { trades, balances: { SOL: 0.41250000 }, skipped }.
function mergeLunoScans(scans) {
  const list = (scans || []).filter(Boolean);
  const balances = {};
  const trades = [], fees = [];
  let skipped = 0;
  for (const s of list) {
    if (s.coin && s.balance != null && balances[s.coin] == null) balances[s.coin] = s.balance;
    skipped += s.skipped || 0;
    (s.trades || []).forEach(t => _lunoAddTrade(trades, t));
    (s.fees || []).forEach(f => _lunoAddFee(fees, f));
  }
  _lunoAbsorbOrders(trades);
  trades.forEach(t => { t.fee = t.orderFee != null ? t.orderFee : 0; t.feeLeft = t.fee; });
  const loose = [];
  for (const f of fees) {
    // The fee card of a trade whose own fee is already known: used up, not added.
    const tol = 2 * Math.pow(10, -(f.qtyDp || 8)) + 0.01 * f.qty;
    const own = trades.filter(t => t.coin === f.coin && t.orderFee != null && t.date && t.date === f.date && f.qty <= t.feeLeft + tol)
      .sort((a, b) => Math.abs(a.feeLeft - f.qty) - Math.abs(b.feeLeft - f.qty))[0];
    if (own) { own.feeLeft = Math.max(0, own.feeLeft - f.qty); continue; }
    const day = trades.filter(t => t.coin === f.coin && t.kind === 'exchange' && t.orderFee == null && (f.date ? t.date === f.date : _lunoMonthKey(t) === f.month));
    let pool = day.filter(t => t.side === 'buy');
    if (!pool.length) pool = day.filter(t => t.side === 'sell');
    if (!f.date && pool.length !== 1) pool = [];
    if (!pool.length) { loose.push(f); continue; }
    const total = pool.reduce((s, t) => s + t.qty, 0);
    pool.forEach(t => { t.fee += f.qty * (t.qty / total); });
  }
  const rows = trades.map(t => ({
    coin: t.coin, side: t.side, kind: t.kind, date: t.date || null, month: _lunoMonthKey(t) || null, time: t.time || null,
    qty: t.qty, fee: t.fee, coins: t.side === 'buy' ? t.qty - t.fee : t.qty + t.fee,
    feeCash: t.feeCash > 0 ? t.feeCash : null,
    price: t.price > 0 ? t.price : null,
    value: t.value > 0 ? t.value : (t.price > 0 ? t.qty * t.price : null),
    flags: t.flags.slice(), sources: Array.from(t.srcs),
  })).concat(loose.map(f => ({
    coin: f.coin, side: 'fee', kind: 'fee', date: f.date || null, month: f.month || null, time: null,
    qty: f.qty, fee: 0, coins: f.qty, feeCash: null, price: null, value: null, flags: f.flags.slice(), sources: ['coin'],
  })));
  rows.sort(_lunoChrono);
  const seen = {};
  rows.forEach(r => {
    const base = 'luno:' + r.coin + ':' + r.side + ':' + (r.date || r.month) + ':' + _lunoQtyStr(r.qty);
    seen[base] = (seen[base] || 0) + 1;
    r.id = seen[base] > 1 ? base + '#' + seen[base] : base;
  });
  return { trades: rows, balances, skipped };
}

function _lunoNear(a, b) { return a > 0 && b > 0 && Math.abs(a - b) <= 1e-6 * Math.max(a, b) + 1e-10; }
// The newest point Playbook already accounts for a coin by hand: the latest
// transaction the Luno import did NOT write, or the moment the holding was added
// -- unless the Luno import created that holding itself (it is then fully
// explained by its own Luno trades, which say nothing about older ones).
function _lunoCutoff(pos, coinTx) {
  let cut = null;
  coinTx.forEach(x => {
    if (x.source === 'luno' || !x.date) return;
    if (!cut || x.date > cut.date) cut = { date: x.date, ms: null };
  });
  if (pos && pos.addedAt) {
    const ms = Date.parse(pos.addedAt);
    const firstLuno = coinTx.reduce((m, x) => x.source === 'luno' ? Math.min(m, Date.parse(x.createdAt) || Infinity) : m, Infinity);
    if (isFinite(ms) && !(ms >= firstLuno - 60000)) {
      const day = PBCore.localDateKey(ms);
      if (!cut || day >= cut.date) cut = { date: day, ms };
    }
  }
  return cut;
}
function _lunoOnOrBefore(t, cut) {
  if (!t.date) return !!t.month && t.month <= cut.date.slice(0, 7);
  if (t.date !== cut.date) return t.date < cut.date;
  if (cut.ms == null || !t.time) return true;
  const ms = new Date(t.date + 'T' + t.time).getTime();
  return !isFinite(ms) || ms <= cut.ms;
}

// Running check over the ticked rows, oldest first, starting from what Playbook
// holds now: a sell (or stray fee) that takes more coins than are held at that
// point is marked `exceeds` (and unticked with opts.autoUntick). Returns
// { rows, coins: [{ coin, held, after }] }.
function checkCryptoRunning(positions, rows, opts) {
  const autoUntick = !!(opts && opts.autoUntick);
  const held = {};
  (positions || []).forEach(p => {
    if (p && p.market === 'CRYPTO') { const k = String(p.ticker).toUpperCase(); held[k] = (held[k] || 0) + (+p.shares || 0); }
  });
  const run = { ...held };
  const next = (rows || []).map(r => ({ ...r, exceeds: false }));
  const order = next.map((r, i) => i).sort((a, b) => _lunoChrono(next[a], next[b]) || a - b);
  for (const i of order) {
    const r = next[i];
    if (!r.include || !(r.coins > 0)) continue;
    const bal = run[r.coin] || 0;
    if (r.side === 'buy') { run[r.coin] = bal + r.coins; continue; }
    if (r.coins > bal * (1 + 1e-6) + 1e-12) {
      r.exceeds = true;
      if (autoUntick) { r.include = false; r.reasons = (r.reasons || []).concat('exceeds'); }
      continue;
    }
    run[r.coin] = Math.max(0, bal - r.coins);
  }
  const coins = [];
  next.forEach(r => { if (coins.indexOf(r.coin) < 0) coins.push(r.coin); });
  return { rows: next, coins: coins.map(c => ({ coin: c, held: held[c] || 0, after: run[c] || 0 })) };
}

// Default selection for the review ("tick only new trades"). A row starts
// unticked when it is already in Playbook -- a transaction the Luno import wrote
// for this exact trade (ref), or a hand-logged one with the same side, day and
// coin count -- or when it is dated on/before the point Playbook already accounts
// for that coin by hand (see _lunoCutoff). Then sells that would take more than
// is held are unticked too. Rows carry include + reasons.
function planCryptoImport(positions, transactions, trades) {
  const pos = (positions || []).filter(p => p && p.market === 'CRYPTO');
  const txs = (transactions || []).filter(t => t && t.market === 'CRYPTO');
  const rows = (trades || []).map(t => {
    const reasons = [];
    const p = pos.find(x => String(x.ticker).toUpperCase() === t.coin);
    const coinTx = txs.filter(x => String(x.ticker).toUpperCase() === t.coin);
    if (coinTx.some(x => x.ref && x.ref === t.id)) reasons.push('recorded');
    else if (coinTx.some(x => x.type === t.side && t.date && x.date === t.date && (_lunoNear(+x.shares, t.coins) || _lunoNear(+x.shares, t.qty)))) reasons.push('recorded');
    else {
      const cut = _lunoCutoff(p, coinTx);
      if (cut && _lunoOnOrBefore(t, cut)) reasons.push('before-holding');
    }
    return { ...t, include: reasons.length === 0, reasons };
  });
  return checkCryptoRunning(positions, rows, { autoUntick: true });
}

// ── Easy Equities trading statement (.xlsx) ───────────────────────────────────
// Two reports, one file per account. The "Trading Statement" has open positions, the cash ledger and
// every trade. The "Transaction History" is a bare list of money lines (_eesHistory). Rules and reasons:
// docs/superpowers/specs/2026-12-22-ee-statement-import-design.md.
const EE_ACCOUNTS = { TFSA: 'TFSA', ZAR: 'JSE', USD: 'US', GBP: 'LSE', AUD: 'ASX' };
const _eesText = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const _eesNum = v => { const n = typeof v === 'number' ? v : parseDecimal(_eesText(v)); return isFinite(n) ? n : 0; };
// A date cell is a spreadsheet serial, a Date, or text ("29/04/2026").
function _eesDay(v) {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10) : '';
  if (v instanceof Date) return isNaN(v) ? '' : new Date(v.getTime() + 12 * 36e5).toISOString().slice(0, 10);
  const iso = /^(\d{4}-\d{2}-\d{2})T/.exec(_eesText(v));
  return iso ? iso[1] : parseImportDate(_eesText(v));
}
const _eesDays = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const _eesTitle = row => { const c = (row || []).map(_eesText).filter(Boolean); return c.length === 1 && c[0].length > 8 && c[0] === c[0].toUpperCase() && /[A-Z]/.test(c[0]) ? c[0] : null; };
// The rows under a section title, as objects keyed by the section's own headings.
function _eesTable(rows, title, heads) {
  let i = rows.findIndex(r => _eesTitle(r) === title);
  if (i < 0) return [];
  const at = r => heads.map(h => (r || []).findIndex(c => _eesText(c).toLowerCase() === h.toLowerCase()));
  while (++i < rows.length && at(rows[i]).some(n => n < 0)) if (_eesTitle(rows[i])) return [];
  const cols = at(rows[i]), out = [];
  while (++i < rows.length && !_eesTitle(rows[i])) {
    const r = rows[i] || [];
    if (_eesText(r[cols[0]]) && _eesText(r[cols[0]]) !== heads[0]) out.push(cols.map(c => r[c]));
  }
  return out;
}
// `rows`: the sheet as arrays of raw cell values. null when it is not a trading statement, else
// { account, market, ccy, from, to, closing, trades, ledger, open, codes, problems }, or
// { unsupported: 'EUR' } for an account the app has no market for. Prices in rand / dollars / pounds.
// A transaction history comes back in the same shape, with `history: true` and no `open`.
function parseEeStatement(rows) {
  const list = rows || [];
  const history = _eesHistory(list);
  if (history) return history;
  if (!list.some(r => _eesTitle(r) === 'FINANCIAL SUMMARY') || !list.some(r => _eesTitle(r) === 'TRADE SUMMARY')) return null;
  const field = label => {
    for (const r of list) {
      const i = (r || []).findIndex(c => _eesText(c) === label);
      if (i >= 0) return _eesText(r.slice(i + 1).find(c => _eesText(c)));
    }
    return '';
  };
  const named = field('Trading Currency:'), account = named.replace(/^EasyEquities\s+/i, '').toUpperCase();
  const market = EE_ACCOUNTS[account];
  if (!market) return { unsupported: named || 'unknown' };
  const period = field('Trading Period:').split(/\s+to\s+/i);
  const ledger = _eesTable(list, 'FINANCIAL SUMMARY', ['Date', 'Description', 'Trust Account Action', 'Debit', 'Credit', 'Balance'])
    .map(([day, text, kind, debit, credit, balance]) => ({ day: _eesDay(day), text: _eesText(text), kind: _eesText(kind), amount: _eesNum(debit) + _eesNum(credit), balance: _eesNum(balance) }));
  const trades = _eesTable(list, 'TRADE SUMMARY', ['Trade ID', 'Trade Date', 'Action', 'Product', 'Buy/Sell', 'Shares', 'Price'])
    .map(([ref, day, action, name, side, shares, price]) => ({ ref: _eesText(ref), day: _eesDay(day), name: _eesText(name), side: /^s/i.test(_eesText(side)) ? 'sell' : 'buy',
      shares: _eesNum(shares), price: _eesNum(price) / 100, corporate: _eesText(action) === 'NO_PREVIOUS_ACTION' }));
  const open = _eesTable(list, 'OPEN POSITIONS', ['Product', 'Shares']).map(([name, shares]) => ({ name: _eesText(name), shares: _eesNum(shares) }));
  const st = { account, market, ccy: marketCurrency(market), from: _eesDay(period[0]), to: _eesDay(period[1]),
    opening: 0, closing: 0, trades, ledger, open, codes: {}, problems: [] };
  const edge = re => ledger.find(l => re.test(l.kind));
  const first = edge(/^Account Balance Brought/i), last = edge(/^Account Balance Carried/i);
  st.opening = first ? first.balance : 0;
  st.closing = last ? last.balance : ledger.length ? ledger[ledger.length - 1].balance : 0;
  st.ledger = ledger.filter(l => !/^Account Balance/i.test(l.kind));
  const moved = st.ledger.reduce((n, l) => n + l.amount, st.opening);
  if (Math.abs(moved - st.closing) > Math.max(0.05, st.ledger.length * 0.0005)) st.problems.push({ kind: 'cash', diff: moved - st.closing });
  return st;
}
// ── The "Transaction History" report ──
// Date and time, comment, amount, newest first. It does not say which account it is, what is held, or any
// trade number; share counts are rounded to four decimals; and somebody's find-and-replace turned
// every "Sell" into "Sold" and "Buy" into "Bought", inside names too ("Bestsell" reads "BestSold").
const EE_HISTORY_KINDS = [
  [/^Reserve funds/i, 'Value Order Reservation'], [/^RELEASE/i, 'Value Order Release'], [/^Apply /i, 'Subscription Application Reservation'],
  [/^(?:Bought|Buy) [\d,]+ EasyCredits/i, 'Price Requests Purchase'], [/^Corporate Action/i, 'Corporate Action'],
  [/^Broker Commission/i, 'Market Makers Profit Margin'], [/Thrive\b.*Discount|Discount with Thrive/i, 'Thrive Discount'],
  [/^Settlement and admin/i, 'Settlement and administration'], [/^Investor Protection Levy/i, 'Investor Protection Levy'], [/^Securities Transfer Tax/i, 'Securities Transfer Tax'],
  [/^Clearing Services/i, 'Clearing Services'], [/^SEC Fees/i, 'SEC Fees'], [/^FINRA/i, 'FINRA Trading Activity Fee'], [/^Stamp Duty/i, 'Stamp Duty'],
  [/^Order Admin Fee/i, 'Order Admin Fee'], [/^Recurring Investment Fee/i, 'Recurring Investment Fee'], [/^Early Settlement Fee/i, 'Early Settlement Fee'],
  [/^VAT on .*Deposit Fee/i, 'VAT on Gateway Transaction Fee'], [/Deposit Fee/i, 'Gateway Transaction Fee'], [/^Forex Transfer Fee/i, 'Currency Transfer Fee'],
  [/^(?:VAT|Value Added Tax)\b.*\bon fee/i, 'VAT'], [/^VAT on /i, 'VAT on Platform Fee'], [/^(?:VAT|Value Added Tax)\b/i, 'Value Added Tax'],
  [/-\s*(?:Foreign )?(?:Dividend )?(?:Withh?olding Tax|DWT)/i, 'Dividends Witholding Tax'], [/-\s*Capital Distribution/i, 'Capital Distribution'], [/-\s*Securities Interest/i, 'Securities Interest'],
  [/-\s*Other Income/i, 'Other Income'], [/-\s*(?:(?:Foreign|Special|REIT|Local) )*(?:Dividends?|Distribution)\b/i, 'Dividends'], [/^Interest\b/i, 'Interest on Cash'],
  [/^Inter-account transfer/i, a => 'Inter Trust Account Transfer ' + (a < 0 ? 'Out' : 'In')], [/^(?:Forex Transfer|Transfer into)\b/i, a => 'Forex Transfer ' + (a < 0 ? 'Out' : 'In')],
  [/\bWithdrawal\b/i, 'Withdrawal'], [/\bDeposit\b/i, 'Deposit'], [/^EE-?\d+$/i, a => a < 0 ? 'Withdrawal' : 'Deposit'], [/\bfees?\b/i, 'Platform Fee'],
];
const EE_TRADE_LINE = /^(Bought|Sold|Buy|Sell) (.+?) ([\d,]+(?:\.\d+)?) @ ([\d,]+(?:\.\d+)?)(?: With Price Limit.*)?$/i;
const EE_BUNDLE_LINE = /^(Bought|Sold|Buy|Sell) (?:([\d.]+)% )?(\D.*)$/i;
// "2026-01-31T14:05:09" from a spreadsheet serial, a Date or text.
function _eesTime(v) {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date(Math.round((v - 25569) * 86400) * 1000).toISOString().slice(0, 19) : '';
  if (v instanceof Date) return isNaN(v) ? '' : new Date(v.getTime() - v.getTimezoneOffset() * 6e4 + 500).toISOString().slice(0, 19);
  const s = _eesText(v), t = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s), day = parseImportDate(s.split(/[T ]\d{1,2}:/)[0]);
  return day ? day + 'T' + (t ? t[1].padStart(2, '0') + ':' + t[2] + ':' + (t[3] || '00') : '00:00:00') : '';
}
const _eesName = s => s.replace(/(^|.)(Sold|Bought)/g, (m, before, w) => before + (/[a-z]/i.test(before) ? (w === 'Sold' ? 'sell' : 'buy') : w === 'Sold' ? 'Sell' : 'Buy'));
function _eesHistory(rows) {
  const heads = ['date', 'comment', 'debit/credit'];
  const top = rows.findIndex(r => heads.every(h => (r || []).some(c => _eesText(c).toLowerCase() === h)));
  if (top < 0) return null;
  const cols = heads.map(h => rows[top].findIndex(c => _eesText(c).toLowerCase() === h));
  const lines = rows.slice(top + 1).map((r, i) => ({ i, time: _eesTime((r || [])[cols[0]]), text: _eesText((r || [])[cols[1]]), amount: _eesNum((r || [])[cols[2]]) })).filter(l => l.time && l.text);
  if (!lines.length) return null;
  const edge = w => lines.find(l => new RegExp('^Account Balance ' + w, 'i').test(l.text));
  const first = edge('Brought'), last = edge('Carried');
  if (!first && !last && !lines.some(l => EE_TRADE_LINE.test(l.text))) return null;
  const st = { history: true, account: null, market: null, ccy: null, trades: [], open: null, codes: {}, problems: [] };
  // Oldest first. Lines of one moment keep their order, with what it was for ahead of its costs.
  const moments = new Map();
  lines.filter(l => !/^Account Balance/i.test(l.text)).sort((a, b) => a.time.localeCompare(b.time) || a.i - b.i).forEach(l => {
    const known = EE_HISTORY_KINDS.find(([re]) => re.test(l.text));
    const kind = known ? (typeof known[1] === 'function' ? known[1](l.amount) : known[1]) : /^(Bought|Sold|Buy|Sell) /i.test(l.text) ? 'Margin Movement' : 'Other';
    if (kind === 'Other' && l.amount) st.problems.push({ kind: 'unread', text: l.text });
    if (!moments.has(l.time)) moments.set(l.time, []);
    moments.get(l.time).push({ day: l.time.slice(0, 10), time: l.time, text: l.text, kind, amount: l.amount, balance: null });
  });
  const cost = l => EE_FEE_RE.test(l.kind) || /Fees?$|^VAT/.test(l.kind);
  st.ledger = [...moments.values()].flatMap(m => m.some(l => l.kind === 'Margin Movement') ? m : [...m.filter(l => !cost(l)), ...m.filter(cost)]);
  // "Dividend Example Limited-Dividends @65", "Dividend Withholding Tax EXL-Dividend Withholding Tax @20%"
  st.ledger.forEach(l => { if (/^Dividend|Income|Interest$|Distribution/.test(l.kind)) l.text = l.text.replace(/^(?:Foreign )?Dividend (?:Withholding Tax )?(?=.+-)/i, ''); });
  _eesCodes(st);
  const count = {};
  const add = (l, t) => { const n = count[l.time] = (count[l.time] || 0) + 1; st.trades.push({ ref: l.time + '#' + n, day: l.day, line: l, kind: l.kind, corporate: false, ...t }); };
  st.ledger.forEach(l => {
    if (l.kind === 'Margin Movement') {
      const t = EE_TRADE_LINE.exec(l.text), side = w => /^s/i.test(w) ? 'sell' : 'buy';
      if (t) {
        // Four decimals, and an amount to the cent: together they pin the count down further.
        const q = _eesNum(t[3]), price = _eesNum(t[4]) / 100, paid = Math.abs(l.amount);
        const lo = Math.max(q - 5e-5, price > 0 ? (paid - 0.005) / price : 0), hi = Math.min(q + 5e-5, price > 0 ? (paid + 0.005) / price : Infinity);
        add(l, { name: _eesName(t[2]), side: side(t[1]), shares: lo <= hi ? (lo + hi) / 2 : q, price, about: lo <= hi ? (hi - lo) / 2 : 5e-5 });
        return;
      }
      // A managed bundle has no share count. One unit is one rand (dollar) put in: tidyEeTrades.
      const b = EE_BUNDLE_LINE.exec(l.text);
      add(l, { name: _eesName(b ? b[3] : l.text), side: side(l.text), shares: Math.abs(l.amount), price: 1, bundle: true, part: b && b[2] ? _eesNum(b[2]) / 100 : null });
    } else if (l.kind === 'Corporate Action') {
      const c = /^Corporate Action (?:(.+) )?(\S+) (-?[\d.,]+) @ (-?[\d.,]+)$/i.exec(l.text);
      if (!c) { st.problems.push({ kind: 'unread', text: l.text }); return; }
      const n = _eesNum(c[3]), at = _eesNum(c[4]), split = /split|consolidation/i.test(c[1] || '');
      if (split) l.kind = 'Stock Split';
      add(l, { name: Object.keys(st.codes).find(k => st.codes[k] === c[2]) || c[2], code: c[2], side: n < 0 ? 'sell' : 'buy', shares: Math.abs(n), price: split ? 0 : at / 100, corporate: true, kind: l.kind,
        about: 0.5 * 10 ** (Math.ceil(Math.log10(Math.abs(n) || 1)) - 6), ...(split ? { factor: at } : {}) });   // printed to six figures
    }
  });
  _eesCosts(st);
  st.from = (first || lines[lines.length - 1]).time.slice(0, 10);
  st.to = (last || lines[0]).time.slice(0, 10);
  if (st.from > st.to) [st.from, st.to] = [st.to, st.from];
  const moved = st.ledger.reduce((n, l) => n + l.amount, 0);
  st.closing = last ? last.amount : null;
  st.opening = first ? first.amount : null;
  // Some files say 0 at both ends, whatever the lines come to. That is no balance at all.
  if (!first || !last || (!first.amount && !last.amount && Math.abs(moved) > 1)) st.opening = st.closing = null;
  else if (Math.abs(st.opening + moved - st.closing) > Math.max(0.05, st.ledger.length * 0.0005)) st.problems.push({ kind: 'cash', diff: st.opening + moved - st.closing });
  // Which account? Only what no other account can have counts; otherwise the user is asked.
  const has = re => st.ledger.some(l => re.test(l.kind)), moves = st.ledger.filter(l => /^Inter Trust Account Transfer/.test(l.kind));
  const rand = has(/^(Settlement and administration|Investor Protection Levy)$/);
  const sure = has(/^Securities Transfer Tax$/) || moves.some(l => l.amount < 0) ? 'ZAR' : moves.length ? 'TFSA' : rand ? null : has(/^(SEC Fees|FINRA)/) ? 'USD' : has(/^Stamp Duty$/) ? 'GBP' : null;
  if (sure) return eeForAccount(st, sure);
  st.ask = rand ? ['ZAR', 'TFSA'] : has(/^Clearing Services$/) ? ['USD', 'GBP', 'AUD'] : ['ZAR', 'TFSA', 'USD', 'GBP', 'AUD'];
  return st;
}
// The same report, told which account it is of.
function eeForAccount(st, account) {
  const { ask, ...rest } = st, market = EE_ACCOUNTS[account];
  return { ...rest, account, market, ccy: marketCurrency(market) };
}
// Reports for the same account as one. Each day is taken from one report only, so nothing counts
// twice: a trading statement before a history (its share counts are exact), then the one that ends
// later. A report made in the middle of its last day misses the rest of that day; a history that goes
// on past it fills that in.
function _eesJoin(statements, pools) {
  const by = {};
  (statements || []).filter(s => s && s.market).forEach(s => (by[s.account] = by[s.account] || []).push(s));
  return Object.values(by).map(all => {
    const end = s => s.ledger.length ? s.ledger[s.ledger.length - 1].time || '' : '';
    const list = all.map(s => _eesLinkTrades({ ...s, codes: { ...s.codes }, problems: s.problems.slice(), trades: s.trades.map(t => ({ ...t })) }))
      .sort((a, b) => !!a.history - !!b.history || b.to.localeCompare(a.to) || end(b).localeCompare(end(a)) || a.from.localeCompare(b.from));
    const owner = day => list.find(s => day >= s.from && day <= s.to);
    const lines = [], trades = [], used = new Set();
    list.forEach(s => {
      const mine = d => owner(d) === s;
      if (mine(s.from) || mine(s.to) || s.ledger.some(l => mine(l.day))) used.add(s);
      lines.push(...s.ledger.filter(l => mine(l.day)).map(l => ({ l, day: l.day, late: 0 })));
      trades.push(...s.trades.filter(t => mine(t.day)));
      if (s.history || !mine(s.to)) return;
      const more = list.find(h => h.history && h.from <= s.to && h.to >= s.to);
      if (!more) return;
      // Its last day, moment by moment: what the statement has not got yet.
      const left = s.ledger.filter(l => l.day === s.to), moments = new Map();
      const find = l => left.findIndex(x => Math.abs(x.amount - l.amount) < 0.0051 && (l.amount !== 0 || x.text.replace(/[^\d.]/g, '') === l.text.replace(/[^\d.]/g, '')));
      more.ledger.filter(l => l.day === s.to).forEach(l => moments.set(l.time, [...(moments.get(l.time) || []), l]));
      moments.forEach(m => {
        const known = find(m.reduce((a, l) => Math.abs(l.amount) > Math.abs(a.amount) ? l : a)) >= 0;
        m.forEach(l => { const i = find(l); if (i >= 0) left.splice(i, 1); });
        if (known) return;
        lines.push(...m.map(l => ({ l, day: l.day, late: 1 })));
        trades.push(...more.trades.filter(t => m.includes(t.line)).map(t => ({ ...t, after: true })));
        used.add(more);
      });
    });
    // The same trade in both reports gives away a share's other name.
    const alias = {};
    list.filter(h => h.history).forEach(h => h.trades.forEach(t => {
      const s = owner(t.day), was = s && !s.history && !t.bundle && s.trades.find(x => x.day === t.day && x.side === t.side && x.corporate === t.corporate && Math.abs(x.shares - t.shares) < 1e-4 * (t.corporate ? 10 : 1) && Math.abs(x.price - t.price) < 1e-6);
      if (was && was.name !== t.name) alias[t.name] = was.name;
    }));
    const exact = list.filter(s => !s.history && used.has(s)).sort((a, b) => b.to.localeCompare(a.to))[0] || null;
    const parts = list.filter(s => used.has(s)).sort((a, b) => a.from.localeCompare(b.from));
    const st = { account: list[0].account, market: list[0].market, ccy: list[0].ccy, from: parts[0].from, to: parts.reduce((d, s) => s.to > d ? s.to : d, ''),
      history: !exact, open: exact ? exact.open : null, checked: exact ? exact.to : null, codes: Object.assign({}, ...parts.map(s => s.codes)), problems: parts.flatMap(s => s.problems) };
    parts.reduce((to, s) => { if (_eesDays(to, s.from) > 1) st.problems.push({ kind: 'hole', from: to, to: s.from }); return s.to > to ? s.to : to; }, parts[0].to);
    lines.sort((a, b) => a.day.localeCompare(b.day) || a.late - b.late);
    // A history has no running balance, and may not say where it starts: at least the sale cash the app has.
    let bal = st.opening = parts[0].opening != null ? parts[0].opening : (pools && pools[st.market === 'TFSA' ? 'TFSA' : st.ccy]) || 0;
    st.ledger = lines.map(({ l }) => { bal = l.balance != null ? l.balance : bal + l.amount; return { ...l, balance: bal }; });
    st.closing = bal;
    const at = new Map(lines.map(({ l }, i) => [l, i]));
    st.trades = trades.map((t, i) => {
      const { line, last, ...x } = t;
      return { t: { ...x, name: alias[t.name] || t.name, ...(line ? { at: at.get(line), end: at.get(last || line) } : {}), ...(t.after || (exact && t.day > exact.to) ? { after: true } : {}) }, i };
    }).sort((a, b) => a.t.day.localeCompare(b.t.day) || (a.t.at ?? 1e9) - (b.t.at ?? 1e9) || a.i - b.i).map(x => x.t);
    return st;
  });
}
// Tie each trade of a trading statement to its line in the ledger, which has the true order of the day.
const EE_FEE_RE = /^(Market Makers Profit Margin|Settlement and administration|Investor Protection Levy.*|Securities Transfer Tax|Value Added Tax|VAT|Clearing Services|Stamp Duty|SEC Fees|FINRA.*|Order Admin Fee|Thrive Discount|Recurring Investment Fee|Early Settlement Fee)$/i;
function _eesLinkTrades(st) {
  if (st.history) return st;
  const used = new Set(), L = st.ledger;
  let missed = 0;
  st.trades.forEach(t => {
    const signed = (t.side === 'buy' ? -1 : 1) * t.shares * t.price;
    const i = L.findIndex((l, n) => {
      if (used.has(n) || l.day !== t.day) return false;
      const corp = /^Corporate Action (\S+) (-?[\d.]+) @/.exec(l.text);
      if (t.corporate) return !!corp && Math.abs((t.side === 'buy' ? 1 : -1) * t.shares - Number(corp[2])) <= 1e-3 * Math.max(1, t.shares / 1000);
      return !corp && /^Margin Movement$/i.test(l.kind) && Math.abs(l.amount - signed) < 0.02 && new RegExp('^' + t.side, 'i').test(l.text);
    });
    if (i < 0) { missed++; return; }
    t.line = L[i]; t.kind = L[i].kind; used.add(i);
    const corp = /^Corporate Action (\S+) /.exec(L[i].text);
    if (corp) t.code = corp[1];
  });
  const loose = L.filter((l, i) => /^Margin Movement$/i.test(l.kind) && !used.has(i)).length;
  if (missed || loose) st.problems.push({ kind: 'trades', count: missed + loose });
  _eesCosts(st);
  _eesCodes(st);
  return st;
}
// Each trade's own costs are the lines that follow it.
function _eesCosts(st) {
  const L = st.ledger, at = new Map(L.map((l, i) => [l, i]));
  st.trades.forEach(t => {
    if (!t.line) return;
    let i = at.get(t.line);
    t.fees = 0;
    while (!t.corporate && i + 1 < L.length && EE_FEE_RE.test(L[i + 1].kind)) t.fees -= L[++i].amount;
    t.last = L[i];
  });
}
// The ticker codes the ledger gives away: "Example Limited-Dividends @100", then "EXL-Dividend Withholding Tax @20%".
function _eesCodes(st) {
  st.ledger.forEach((l, i) => {
    const name = /^(?:ID\d+\.)?(.+?)-\s*(?:Foreign )?(?:Special )?Dividends? ?(?:Not SA Listed )?@/i.exec(l.text);
    const next = st.ledger[i + 1], tax = name && next && next.day === l.day && /^(?:ID\d+\.)?([A-Z0-9]{1,8})-.*Withholding Tax/i.exec(next.text);
    if (tax && l.amount > 0 && next.amount < 0 && -next.amount < l.amount * 0.45) st.codes[name[1]] = tax[1];
  });
}
// What a cost line is for. VAT goes with what it is charged on, unless that is a trade: there it is its own.
const _eesCostType = kind => /Transfer Tax|Stamp Duty/i.test(kind) ? 'tax' : /Settlement and|Investor Protection|Clearing|^SEC|^FINRA/i.test(kind) ? 'levy'
  : /Currency Transfer/i.test(kind) ? 'fx' : /Gateway/i.test(kind) ? 'deposit' : /^(VAT|Value Added Tax)$/i.test(kind) ? 'vat'
  : /Market Makers|Order Admin|Early Settlement|Thrive Discount/i.test(kind) ? 'broker' : 'account';
const _eesIsCost = kind => EE_FEE_RE.test(kind) || /fee|^VAT/i.test(kind) || /^Price Requests/i.test(kind);
// Turn the statement's bookings into the trades a person would recognise (rules 2 to 5), replay
// them, and check the result against "Open positions". `begins` = shares held before the first day:
// worked out from the open positions, or `had` (what the app holds) when no report lists any.
function tidyEeTrades(st, had) {
  const rename = {}, drop = new Set(), splits = {};
  const corp = st.trades.filter(t => t.corporate);
  const same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  corp.filter(t => t.side === 'sell').forEach(s => {
    const b = corp.find(x => x.side === 'buy' && !drop.has(x) && same(x.shares, s.shares) && same(x.price, s.price) && Math.abs(_eesDays(x.day, s.day)) <= 60);
    if (!b) return;
    if (b.name !== s.name) rename[s.name] = b.name;
    drop.add(s).add(b);
  });
  const trades = st.trades.filter(t => !drop.has(t)).map(t => ({ ...t, name: rename[t.name] || t.name }));
  // Swapped for another share: both legs on one day, for the same money.
  trades.filter(t => t.corporate && t.side === 'sell').forEach(s => {
    const b = trades.find(x => x.corporate && x.side === 'buy' && !x.swap && x.day === s.day && x.name !== s.name && s.price > 0 && Math.abs(x.shares * x.price - s.shares * s.price) < 0.05);
    if (b) { s.swap = b.name; b.swap = s.name; }
  });
  // Shares already there on the first day: what is left at the end, less what the trades explain.
  const begins = {}, net = {}, says = {};
  if (!st.open) Object.keys(had || {}).forEach(n => { if (had[n] > 1e-6) begins[n] = had[n]; });
  (st.open || []).forEach(o => { const n = rename[o.name] || o.name; says[n] = (says[n] || 0) + o.shares; });
  if (st.open) trades.forEach(t => { if (!t.after) net[t.name] = (net[t.name] || 0) + (t.side === 'buy' ? t.shares : -t.shares); });
  new Set([...Object.keys(says), ...Object.keys(net)]).forEach(n => {
    const start = (says[n] || 0) - (net[n] || 0);
    if (Math.abs(start) <= Math.max(1e-4, (says[n] || 0) * 1e-6)) return;
    if (start < 0) st.problems.push({ kind: 'shares', name: n }); else begins[n] = start;
  });
  const held = {}, out = [];
  const holding = n => held[n] || (held[n] = { shares: begins[n] || 0, about: 0 });
  for (const t of trades) {
    if (t.bundle && t.side === 'sell') {
      // "Sold 100.00% Example Bund": names are cut at 50 characters, and the money can come in parts.
      const full = Object.keys(held).find(n => n === t.name) || Object.keys(held).find(n => n.length > 20 && t.name.length > 20 && n.startsWith(t.name));
      if (full) t.name = full;
      const h = holding(t.name), prev = out.filter(x => x.name === t.name && x.side === 'sell').pop();
      if (prev && (prev.ref.split('#')[0] === t.ref.split('#')[0] || !(h.shares > 0))) { prev.price += t.shares / prev.shares; continue; }
      const units = h.shares * (t.part || 1);
      if (!(units > 0)) { st.problems.push({ kind: st.open ? 'oversold' : 'early', name: t.name }); continue; }
      t.price = t.shares / units; t.shares = units;
    }
    const h = holding(t.name);
    const given = t.factor > 0 && t.factor !== 1;   // a history gives the ratio itself: "-1900 @ 0.05"
    if (t.corporate && /split|consolidation/i.test(t.kind || '') && (h.shares > 0 || given)) {
      const ratio = given ? t.factor : (h.shares + (t.side === 'buy' ? t.shares : -t.shares)) / h.shares;
      // ...and the count says how many it was put through.
      if (!(h.shares > 0)) st.problems.push({ kind: st.open ? 'shares' : 'early', name: t.name });
      else if (given && Math.abs(h.shares * Math.abs(ratio - 1) - t.shares) > 0.06 + t.shares * 1e-5 + h.about) st.problems.push({ kind: 'shares', name: t.name });
      out.forEach(x => { if (x.name === t.name) { x.shares *= ratio; x.price /= ratio; x.splitDay = t.day; x.ratio = (x.ratio || 1) * ratio; } });
      (splits[t.name] = splits[t.name] || []).push({ day: t.day, ratio });
      h.shares *= ratio; h.about *= ratio;
      continue;
    }
    // Rounding: a trading statement can be a share or two in a hundred thousand out in a buy-out, and a
    // history gives four decimals only. What is left inside that is nothing left.
    h.about += t.about || 0;
    if (t.side === 'sell') {
      if (Math.abs(t.shares - h.shares) <= Math.max(t.shares > h.shares ? 1e-4 : 1e-6, h.about + (t.about != null ? 5e-5 : 0))) t.shares = h.shares;
      h.shares -= t.shares;
      if (Math.abs(h.shares) < 1e-6) { h.shares = h.about = 0; t.all = true; }
      if (h.shares < 0) { st.problems.push({ kind: st.open ? 'oversold' : 'early', name: t.name }); h.shares = 0; }
    } else h.shares += t.shares;
    out.push(t);
  }
  return { trades: out.filter(t => t.shares > 0), splits, begins, holds: Object.keys(held).filter(n => held[n].shares > 1e-6).length + Object.keys(begins).filter(n => !held[n]).length };
}
// All the statements together: { accounts, deposits, tfsa, money, totals, problems }. Works out what
// each buy was paid with (rule 6) by following the cash through every account at once.
// `money`: dividends with their tax, interest, and the costs that belong to no trade, one entry per day
// and share (rule 25). A trade's own costs are on the trade: { broker, tax, levy, vat }.
// `pools`: sale cash already in the app when a report starts part-way (PBCore.saleCashPools).
// Once the shares are matched it is worked out again with `same` and `had` (eeAfterMatch): two names
// for one share become one holding, and a history alone goes on from what the app holds.
function buildEeBook(statements, pools, { same, had } = {}) {
  const accounts = _eesJoin(statements, pools).map(st => {
    const one = n => (same && same[st.market + '|' + n]) || n;
    st.trades.forEach(t => { t.name = one(t.name); });
    if (st.open) st.open = st.open.map(o => ({ ...o, name: one(o.name) }));
    Object.keys(st.codes).forEach(n => { st.codes[one(n)] = st.codes[n]; });
    return { st, ...tidyEeTrades(st, had && had[st.market]) };
  });
  // Money goes out of the ZAR account before it arrives in another one on the same day.
  accounts.sort((a, b) => (a.st.account === 'ZAR' ? 0 : 1) - (b.st.account === 'ZAR' ? 0 : 1));
  const deposits = [], tfsa = [], moves = [], events = [], lines = new Map();
  const totals = {};
  const note = (a, l, kind, x, add) => {
    const k = [a.st.account, l.day, kind, x.type || '', x.name || x.code || ''].join('|');
    if (!lines.has(k)) lines.set(k, { day: l.day, account: a.st.account, market: a.st.market, currency: a.st.ccy, kind, ...x, amount: 0, tax: 0 });
    const e = lines.get(k);
    Object.keys(add).forEach(f => { e[f] += add[f]; });
  };
  accounts.forEach((a, n) => {
    const key = a.st.market === 'TFSA' ? 'TFSA' : a.st.ccy;
    a.pool = { key, own: Math.min((pools && pools[key]) || 0, Math.max(0, a.st.opening)), lots: [], held: 0, applied: 0 };
    const byLine = new Map();
    a.trades.forEach(t => { if (t.at != null) byLine.set(t.at, t); });
    a.part = new Map();   // ledger line -> the trade whose cost it is
    a.trades.forEach(t => { for (let i = t.at + 1; i <= t.end; i++) a.part.set(i, t); });
    a.byCode = {};
    Object.keys(a.st.codes).forEach(n => { a.byCode[a.st.codes[n]] = n; });
    a.st.ledger.forEach((l, i) => events.push({ day: l.day, n, i, a, l, t: byLine.get(i) }));
  });
  events.sort((x, y) => x.day.localeCompare(y.day) || x.n - y.n || x.i - y.i);
  const out = e => /Transfer Out/i.test(e.l.kind), into = e => /Transfer In/i.test(e.l.kind) && e.l.amount > 0;
  const rateOf = l => Number((/@ ?([\d.]+)/.exec(l.text) || [])[1]) || 1;
  const pairs = (m, day, l) => Math.abs(_eesDays(m.day, day)) <= 7 && Math.abs(m.amount / (l.amount * rateOf(l)) - 1) < 0.02;
  // The next thing that happened. Money cannot arrive before it left the other account that day.
  const next = () => {
    const day = events[0].day, tried = new Set();
    for (let k = 0; k < events.length && events[k].day === day; k++) {
      const e = events[k];
      if (tried.has(e.n)) continue;
      tried.add(e.n);
      const early = into(e) && !moves.some(m => pairs(m, day, e.l)) && events.some(x => x.day === day && x.n !== e.n && out(x) && pairs({ day, amount: -x.l.amount }, day, e.l));
      if (!early) return events.splice(k, 1)[0];
    }
    return events.shift();
  };
  const saleCash = p => p.own + p.lots.reduce((s, l) => s + l.left, 0);
  // Take sale money out of a pool, what was moved in first. Returns what it used, by pool.
  const take = (p, amount) => {
    const used = {}, add = (k, v) => { if (v > 1e-9) used[k] = (used[k] || 0) + v; };
    let left = amount;
    for (const lot of p.lots) {
      if (!(left > 1e-9)) break;
      const n = Math.min(lot.left, left), f = n / lot.total;
      Object.keys(lot.used).forEach(k => add(k, lot.used[k] * f));
      lot.left -= n; left -= n;
    }
    p.lots = p.lots.filter(l => l.left > 1e-9);
    const n = Math.min(p.own, left);
    p.own -= n; add(p.key, n);
    return used;
  };
  const spend = (p, amount, cashLeft) => Math.max(0, Math.min(amount, saleCash(p) - Math.max(0, cashLeft)));
  // Take `from` out, and what sale money is gone beyond that: it went on fees.
  const drain = (p, from, cashLeft) => {
    const used = take(p, from), fees = take(p, Math.max(0, saleCash(p) - Math.max(0, cashLeft)));
    Object.keys(fees).forEach(k => { used[k] = (used[k] || 0) + fees[k]; });
    return { used, fees: Object.keys(fees).length > 0 };
  };
  while (events.length) {
    const { a, l, i, t } = next();
    const p = a.pool, st = a.st, tot = totals[st.account] = totals[st.account] || { income: 0, tax: 0, fees: 0, interest: 0 };
    // Cash set aside for an order is still in the account.
    if (/^Value Order (Reservation|Release)$/i.test(l.kind)) { p.held -= l.amount; continue; }
    if (/^Subscription Application/i.test(l.kind)) { p.applied -= l.amount; continue; }
    if (t) {
      const amount = t.shares * t.price;
      if (t.side === 'sell') { p.own += amount; continue; }
      if (!(amount > 0)) continue;
      if (t.corporate && !t.swap) p.applied = p.applied - amount > 1 ? p.applied - amount : 0;   // shares allotted
      const cashLeft = st.ledger[t.end == null ? i : t.end].balance + p.held + p.applied;
      const from = t.swap ? Math.min(amount, p.own) : spend(p, amount, cashLeft);
      const { used, fees } = t.swap ? (p.own -= from, { used: { [p.key]: from } }) : drain(p, from, cashLeft);
      t.fromSales = Math.round(from * 100) / 100;
      if (fees || Object.keys(used).some(k => k !== p.key)) t.saleCashUsed = used;
      continue;
    }
    if (l.amount === 0) continue;
    const cash = l.balance + p.held + p.applied;
    if (/Transfer Out/i.test(l.kind)) {
      const from = spend(p, -l.amount, cash);
      moves.push({ day: l.day, amount: -l.amount, ccy: st.ccy, used: drain(p, from, cash).used, share: from / -l.amount });
    } else if (/Transfer In/i.test(l.kind)) {
      const k = moves.findIndex(m => pairs(m, l.day, l));
      const m = k >= 0 ? moves.splice(k, 1)[0] : null;
      if (m && m.share > 0) p.lots.push({ used: m.used, total: l.amount * m.share, left: l.amount * m.share });
      if (st.market === 'TFSA') tfsa.push({ day: l.day, amount: l.amount, moved: !!m });
      else if (!m) {
        // Not money of the user's own if the account it would have come from is here and didn't send it (rewards).
        const hub = accounts.some(x => x.st.account === (st.account === 'ZAR' ? 'USD' : 'ZAR') && x.st.from <= l.day && x.st.to >= l.day);
        st.problems.push({ kind: 'transfer', day: l.day, amount: l.amount });
        if (hub) note(a, l, 'other', {}, { amount: l.amount });
      }
    } else if (/Deposit$/i.test(l.kind) && l.amount > 0) {
      // Its fee follows it, before the next deposit.
      let fee = 0;
      for (let j = i + 1; j < st.ledger.length && st.ledger[j].day === l.day && !/Deposit$/i.test(st.ledger[j].kind); j++) if (/Gateway Transaction Fee/i.test(st.ledger[j].kind)) fee -= st.ledger[j].amount;
      fee = Math.round(fee * 100) / 100;
      if (st.market === 'TFSA') tfsa.push({ day: l.day, amount: Math.round((l.amount - fee) * 100) / 100, fee, moved: false });
      else deposits.push({ day: l.day, amount: l.amount, currency: st.ccy, account: st.account, kind: l.kind });
    } else if (/Withdrawal$/i.test(l.kind) && l.amount < 0) {
      deposits.push({ day: l.day, amount: l.amount, currency: st.ccy, account: st.account, kind: l.kind, saleCashUsed: drain(p, spend(p, -l.amount, cash), cash).used });
    }
    if (/Witholding|Withholding|\bDWT\b/i.test(l.kind)) {
      tot.tax -= l.amount;
      const code = (/^(?:ID\d+\.)?(.+?)-\s*(?:Foreign )?Dividend/i.exec(l.text) || [])[1] || l.text, name = a.byCode[code];
      note(a, l, 'dividend', name ? { name } : { code }, { tax: -l.amount });
    } else if (/Dividend|Other Income|Capital Distribution|Securities Interest/i.test(l.kind)) {
      tot.income += l.amount;
      const name = (/^(?:ID\d+\.)?(.+?)-\s*(?:Special |Foreign |REIT |Dividend|Other Income|Capital Distribution|Securities Interest)/i.exec(l.text) || [])[1] || l.text;
      note(a, l, 'dividend', { name: (same && same[st.market + '|' + name]) || name }, { amount: l.amount });
    } else if (/^Interest/i.test(l.kind)) { tot.interest += l.amount; note(a, l, 'interest', {}, { amount: l.amount }); }
    else if (_eesIsCost(l.kind)) {
      tot.fees -= l.amount;
      const own = a.part.get(i);
      let type = _eesCostType(l.kind);
      if (own) { own.costs = own.costs || {}; own.costs[type] = (own.costs[type] || 0) - l.amount; continue; }
      // VAT goes with what it was on. For a currency transfer it is listed before or after the fee.
      if (/^VAT$/i.test(l.kind) && st.ledger.some((x, j) => Math.abs(j - i) <= 3 && x.day === l.day && _eesCostType(x.kind) === 'fx')) type = 'fx';
      if (type === 'vat') for (let j = i - 1; j >= 0 && type === 'vat' && st.ledger[j].day === l.day; j--) if (_eesIsCost(st.ledger[j].kind)) type = _eesCostType(st.ledger[j].kind);
      note(a, l, 'cost', { type }, { amount: -l.amount });
    }
  }
  accounts.forEach(a => { a.saleCash = saleCash(a.pool); });
  // Whole cents: a dividend of nothing (0.0001 of a unit left) is not worth a line.
  const cents = n => Math.round(n * 100) / 100;
  const money = [...lines.values()].map(e => ({ ...e, amount: cents(e.amount), tax: cents(e.tax) })).filter(e => e.amount || e.tax);
  accounts.forEach(a => a.trades.forEach(t => { Object.keys(t.costs || {}).forEach(k => { t.costs[k] = cents(t.costs[k]); if (!t.costs[k]) delete t.costs[k]; }); }));
  return { accounts, deposits, tfsa, money, totals, problems: accounts.flatMap(a => a.st.problems.map(p => ({ ...p, account: a.st.account }))) };
}
// One entry per share to match: { key, name, market, code, trades: [{ day, price }] }, prices
// in the share count Yahoo's history uses.
function eeListings(book) {
  const map = new Map();
  const listing = (a, name, day) => {
    const key = a.st.market + '|' + name;
    if (!map.has(key)) map.set(key, { key, name, market: a.st.market, code: a.st.codes[name] || null, held: a.begins[name] || 0, from: day, trades: [] });
    return map.get(key);
  };
  // A split is all a report may have on a share: held the whole time, never traded.
  book.accounts.forEach(a => Object.keys(a.splits).forEach(n => { if (!a.trades.some(t => t.name === n)) listing(a, n, a.splits[n][0].day).split = true; }));
  book.accounts.forEach(a => a.trades.forEach(t => {
    const l = listing(a, t.name, t.day);
    l.code = l.code || a.st.codes[t.name] || t.code || null;
    if (t.bundle) l.bundle = true;
    l.held += t.side === 'buy' ? t.shares : -t.shares;
    if (t.side === 'buy' && t.price === 0) (l.free = l.free || []).push(t.day);
    if (t.price > 0 && !t.swap && !t.bundle) l.trades.push({ day: t.day, side: t.side, shares: t.shares, price: t.price, ...(t.splitDay ? { splitDay: t.splitDay } : {}) });
  }));
  return [...map.values()];
}
// What the matches say about the reports: { same: { 'JSE|New Name Limited': 'Old Name Limited' }, had:
// { JSE: { 'Old Name Limited': shares } } }. `had` is what the app held of each share before the reports.
function eeAfterMatch(book, listings, match, transactions) {
  const same = {}, had = {}, groups = new Map(), from = {}, splits = {};
  book.accounts.forEach(a => { from[a.st.market] = a.st.from; Object.keys(a.splits).forEach(n => { splits[a.st.market + '|' + n] = a.splits[n]; }); });
  listings.forEach(l => {
    const m = match[l.key];
    if (!m || !m.ticker || m.skip) return;
    const k = l.market + ':' + m.ticker;
    groups.set(k, [...(groups.get(k) || []), l]);
  });
  groups.forEach((g, k) => {
    // The name that was checked on price, and the one traded most.
    const main = g.slice().sort((a, b) => (match[b.key].how === 'price') - (match[a.key].how === 'price') || b.trades.length - a.trades.length)[0];
    g.forEach(l => { if (l !== main) same[l.key] = main.name; });
    // In the share count of that day: a split in the reports may be in the app's numbers already.
    const later = g.flatMap(l => splits[l.key] || []);
    const n = (transactions || []).filter(t => t.market + ':' + t.ticker === k && (t.type === 'buy' || t.type === 'sell') && (t.date || String(t.createdAt || '').slice(0, 10)) < from[main.market])
      .reduce((n, t) => n + (t.type === 'buy' ? t.shares : -t.shares) / later.reduce((r, x) => t.splitDay && _eesDays(x.day, t.splitDay) >= -7 ? r * x.ratio : r, 1), 0);
    if (n > 1e-6) (had[main.market] = had[main.market] || {})[main.name] = n;
  });
  return { same, had };
}
// The name as a search box wants it: "Asml Holding Nv-Ny Reg Shs" -> "Asml Holding".
function eeSearchName(name) {
  return _eesText(name).replace(/-(?:Cl|Class|Ny)\b.*$/i, '').replace(/\bClass [A-C]\b.*$/i, '').replace(/ Corp [A-C]$/i, ' Corp')
    .replace(/\.com\b/i, '').replace(/\b(?:actively managed|exchange traded fund|N\.?V\.?|A\/S|Hlgs|Grp)(?=\s|$)/gi, ' ').replace(/^(\w+) \1\b/i, '$1').replace(/\s+/g, ' ').trim();
}
// How many of today's shares one share of that trade is, by Yahoo's list of splits. A trade the
// report's own split was already put through (`splitDay`) is past that one, give or take a week.
const _eesSplitFactor = (splits, t) => (splits || []).reduce((n, s) =>
  s.status !== 'ignored' && s.day > (t.day || t.date) && !(t.splitDay && _eesDays(t.splitDay, s.day) <= 7) ? n * s.ratio : n, 1);
const _eesInTodays = (t, list) => {
  const f = _eesSplitFactor(list, t);
  return f === 1 ? t : { ...t, shares: t.shares * f, price: t.price / f, splitDay: list.reduce((d, s) => s.day > d ? s.day : d, '') };
};
// Do a share's closing prices fit what was paid? { n, fit }: trades with a close that day (or the
// one before it), and how many of them are within an eighth of it. Closes are in today's shares, so
// a split the report doesn't have is taken out of what was paid first.
// The usual miss has to be small too: on the 86 real names this was tuned on, the right share was
// at most 6.4% out and the one wrong share that got through was 12% out.
function eePriceFit(trades, bars, splits) {
  let n = 0, fit = 0;
  const off = [];
  (trades || []).forEach(t => {
    let lo = 0, hi = (bars || []).length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (bars[mid].day <= t.day) lo = mid + 1; else hi = mid; }
    const b = bars && bars[lo - 1];
    if (!b || _eesDays(b.day, t.day) > 5) return;
    n++;
    const f = _eesSplitFactor(splits, t);
    off.push(Math.min(Math.abs(b.close / t.price - 1), Math.abs(b.close * f / t.price - 1)));
    if (off[n - 1] < 0.125) fit++;
  });
  const mid = n ? off.sort((a, b) => a - b)[n >> 1] : null;
  return { n, fit, off: mid, ok: n > 0 && fit / n >= 0.75 && mid < 0.08 };
}
// The closes on the days a share came instead of a dividend: { day: close }.
const eeFreeCloses = (l, bars) => Object.fromEntries((l.free || []).map(day => [day, (bars || []).filter(b => b.day <= day && _eesDays(b.day, day) <= 5).pop()]).filter(([, b]) => b).map(([day, b]) => [day, b.close]));
// A code for something with no price anywhere: "Example House Global Balanced Fund" -> "EXAMPLHGBF". Cut to
// its first letters only, two funds of one house would come out the same.
const _eesCode = name => {
  const w = _eesText(name).replace(/[^A-Za-z0-9 ]/g, '').toUpperCase().split(' ').filter(Boolean);
  return w.length > 2 ? (w[0].slice(0, 6) + w.slice(1).map(x => x[0]).join('')).slice(0, 12) : w.join('').slice(0, 12);
};
// Find the share behind a name on a statement. The name alone is wrong too often (ten funds of one house
// share most of a name), so what was paid decides: a listing counts once its closes fit. `io`:
//   known   [{ ticker, market, name }] already in the app
//   closes  async (ticker, market) -> { bars, splits } | null
//   search  async (name, code, market) -> candidates from the live search
//   past    the app's transactions: a trade imported before says which share it was
// Returns { ticker, name, splits, fit, how } where `how` is 'price' (checked), 'before' (as last time), 'code' (the
// statement gives the code, but there is no history to check), 'sold' (nothing found, none held:
// kept under a made-up code) or null (nothing found, and it is still held: the user has to say).
async function matchEeListing(l, io) {
  const name = eeSearchName(l.name), seen = new Map();
  if (l.bundle) return { ticker: l.held > 1e-6 ? '' : _eesCode(l.name), name: l.name, splits: [], fit: { n: 0, fit: 0, off: null, ok: false }, how: l.held > 1e-6 ? null : 'sold' };
  const same = c => c && c.ticker && sameUnderlyingExchange(c.market, l.market);
  const check = async list => {
    await Promise.all(list.filter(c => same(c) && !seen.has(c.ticker)).map(async c => {
      seen.set(c.ticker, null);
      const h = await Promise.resolve(io.closes(c.ticker, l.market)).catch(() => null);
      seen.set(c.ticker, { ticker: c.ticker, name: c.name || name, score: c.nameScore != null ? c.nameScore : 1, splits: (h && h.splits) || [], ...(l.free ? { worth: eeFreeCloses(l, h && h.bars) } : {}),
        fit: h && h.bars ? eePriceFit(l.trades, h.bars, h.splits) : { n: 0, fit: 0, off: null, ok: false } });
    }));
    // A close miss on price counts against a listing as a poor name does.
    const ok = [...seen.values()].filter(r => r && r.fit.ok).sort((a, b) => (b.score - b.fit.off * 4) - (a.score - a.fit.off * 4));
    return ok.length ? { ...ok[0], how: 'price' } : null;
  };
  const votes = {};
  l.trades.forEach(t => {
    const x = (io.past || []).find(p => p.source === 'ee' && p.market === l.market && p.type === t.side && p.date === t.day && Math.abs(p.shares - t.shares) <= 1.5e-4 && Math.abs(p.price - t.price) <= 1e-4 * t.price);
    if (x) votes[x.ticker] = (votes[x.ticker] || 0) + 1;
  });
  const was = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0];
  if (was) {
    const kept = (io.known || []).find(k => same(k) && k.ticker === was);
    await check([{ ticker: was, market: l.market, name: kept && kept.name }]);
    const { score, ...r } = seen.get(was);
    return { ...r, how: r.fit.ok ? 'price' : r.fit.n || l.held > 1e-6 ? 'before' : 'sold' };
  }
  const listed = l.code && cfg.allTickers.find(t => t.ticker === l.code && sameUnderlyingExchange(t.market, l.market));
  const code = l.code ? [{ ticker: l.code, market: l.market, name: (listed && listed.name) || name }] : [];
  const mine = (io.known || []).filter(k => same(k) && (k.ticker === l.code || companyNameScore(name, k.name || '') >= 0.9));
  let hit = await check([...code, ...mine]);
  if (!hit) hit = await check(rankImportCandidates(name, l.code, l.market, []).slice(0, 3));
  if (!hit || hit.score < 0.7) {
    const look = async q => check(rankImportCandidates(name, l.code, l.market, await Promise.resolve(io.search(q, l.code, l.market)).catch(() => []) || []).filter(same).slice(0, 6));
    hit = await look(name);
    // A look-alike in the app's own list can end the search too soon. The first two words find most.
    const short = name.split(' ').slice(0, 2).join(' ');
    if (!hit && short !== name) hit = await look(short);
  }
  if (hit) return hit;
  const none = { n: 0, fit: 0, off: null, ok: false };
  if (l.code && !(seen.get(l.code) && seen.get(l.code).fit.n)) return { ticker: l.code, name: code[0].name, splits: [], fit: none, how: 'code', ...(l.free ? { worth: (seen.get(l.code) || {}).worth } : {}) };
  if (!(l.held > 1e-6)) return { ticker: _eesCode(l.name), name, splits: [], fit: none, how: 'sold' };
  return { ticker: '', name: l.name, splits: [], fit: none, how: null };
}
// Work out what the import would do. Pure. `listings`: { 'JSE|Example Limited': { ticker, name, worth } }.
// `daily`: { ZAR: [{ day, close }] }, units per dollar by day. `holdings`: 'app' or 'reports'.
// `remove`: ids of deposits already in the app that the user said to take out.
// `splits`: { 'JSE:EXL': [{ day, ratio, status }] } from the price history.
// Returns the five new collections, the days each market is covered (`spans`), and what to show: { compare, replaced, extra, trimmed, split }.
function planEeImport({ book, listings, current, daily, rates, splits, holdings, remove, today, nowIso, uid }) {
  const cur = { positions: [], transactions: [], contributions: [], tfsaDeposits: [], moneyLines: [], ...(current || {}) };
  const now = today || PBCore.localDateKey(), stamp = nowIso || new Date().toISOString();
  const rateOn = (ccy, day) => {
    if (ccy === 'USD') return 1;
    const list = (daily && daily[ccy]) || [];
    let lo = 0, hi = list.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].day <= day) lo = mid + 1; else hi = mid; }
    return lo > 0 ? list[lo - 1].close : null;
  };
  const day = t => t.date || String(t.createdAt || '').slice(0, 10);
  const key = (market, ticker) => market + ':' + ticker;
  const span = {}, mine = new Map(), made = [];
  book.accounts.forEach(a => {
    span[a.st.market] = a.st;
    // Splits the report can't show: after its last day, or on a day none were held. One it should
    // show and doesn't is not believed. Everything is saved in today's share count, like the prices.
    const missed = {};
    a.trades.forEach(t => {
      const to = listings[a.st.market + '|' + t.name], k = to && to.ticker && key(a.st.market, to.ticker);
      if (!k || missed[t.name] || !(splits && splits[k])) return;
      const heldOn = d => a.trades.reduce((n, x) => x.name === t.name && x.day < d ? n + (x.side === 'buy' ? x.shares : -x.shares) : n, a.begins[t.name] || 0);
      missed[t.name] = splits[k].filter(s => s.status !== 'ignored' && s.ratio > 0 && s.day <= now
        && !(a.splits[t.name] || []).some(x => Math.abs(_eesDays(x.day, s.day)) <= 7)
        && (_eesDays(s.day, a.st.to) < 7 || heldOn(s.day) < 1e-6));
    });
    a.trades.forEach(orig => {
      const t = _eesInTodays(orig, missed[orig.name] || []);
      const to = listings[a.st.market + '|' + t.name];
      if (!to || !to.ticker) return;
      const k = key(a.st.market, to.ticker), native = a.st.ccy;
      if (!mine.has(k)) mine.set(k, { market: a.st.market, ticker: to.ticker, name: to.name || t.name, splits: a.splits[t.name] || [],
        late: (missed[t.name] || []).filter(s => _eesDays(s.day, a.st.to) < 7) });
      const f = (t.ratio || 1) * t.shares / orig.shares;
      const was = f !== 1 ? `Before the split: ${PBCore.fmtQty(t.shares / f)} at ${PBCore.fmtPrice(t.price * f)}` : '';
      const note = t.swap ? (t.side === 'sell' ? 'Swapped for ' : 'In exchange for ') + t.swap : t.side === 'buy' && t.price === 0 ? 'Shares instead of a dividend' : was;
      made.push({ id: uid(), type: t.side, ticker: to.ticker, market: a.st.market, shares: t.shares, price: t.price, notes: note,
        date: t.day, createdAt: stamp, source: 'ee', ref: t.ref, ...(t.splitDay ? { splitDay: t.splitDay } : {}),
        ...(t.costs && Object.keys(t.costs).length ? { costs: t.costs } : {}),
        ...(t.side === 'buy' && t.price > 0 ? { fromSales: t.fromSales || 0, ...(t.saleCashUsed ? { saleCashUsed: t.saleCashUsed } : {}) } : {}), _ccy: native, _all: !!t.all });
    });
  });
  book.accounts.forEach(a => Object.keys(a.splits).forEach(n => {
    const to = listings[a.st.market + '|' + n], k = to && to.ticker && key(a.st.market, to.ticker);
    if (k && !mine.has(k)) mine.set(k, { market: a.st.market, ticker: to.ticker, name: to.name || n, splits: a.splits[n], late: [] });
  }));
  made.sort((a, b) => a.date.localeCompare(b.date));   // stable: the ledger's order within a day
  // An older report again, after a newer one put a split through: the app has these trades in the new count.
  mine.forEach((l, k) => {
    const list = made.filter(t => key(t.market, t.ticker) === k);
    const pair = list.map(t => [t, cur.transactions.find(x => x.source === 'ee' && x.market === t.market && x.ticker === t.ticker && x.ref === t.ref)]).find(([t, x]) => x && x.splitDay > span[l.market].to);
    const f = pair ? pair[1].shares / pair[0].shares : 1;
    if (l.late.length || Math.abs(f - 1) < 1e-6) return;
    list.forEach(t => {
      if (!(t.splitDay >= pair[1].splitDay)) Object.assign(t, { notes: t.notes || `Before the split: ${PBCore.fmtQty(t.shares)} at ${PBCore.fmtPrice(t.price)}`, shares: t.shares * f, price: t.price / f, splitDay: pair[1].splitDay });
    });
  });
  // A history is rounded (its refs are times, "...#1"). Where the app has the same trade from a trading
  // statement, its exact numbers stay.
  const exact = cur.transactions.filter(t => t && t.source === 'ee' && t.ref && !/#/.test(t.ref));
  made.forEach(t => {
    const i = /#/.test(t.ref) ? exact.findIndex(x => x.market === t.market && x.ticker === t.ticker && x.type === t.type && day(x) === t.date && Math.abs(x.shares - t.shares) <= 1.5e-4 && Math.abs(x.price - t.price) <= 1e-4 * t.price) : -1;
    if (i < 0) return;
    const [x] = exact.splice(i, 1);
    Object.assign(t, { shares: x.shares, price: x.price, ref: x.ref });
  });
  // ── What is in the app now ──
  // A share can get another code than last time (a renamed listing, a search that answered differently).
  // Its trades from that import are the same trades, so they are replaced, not kept beside the new ones.
  const moved = new Set(), movedTo = new Set();
  cur.transactions.forEach(t => {
    if (!t || t.source !== 'ee' || !t.ref || !span[t.market] || mine.has(key(t.market, t.ticker))) return;
    const same = made.filter(m => m.market === t.market && m.type === t.type && m.date === day(t) && Math.abs(m.shares - t.shares) <= 1.5e-4 && Math.abs(m.price - t.price) <= 5e-3 * t.price);
    const m = made.find(x => x.market === t.market && x.type === t.type && x.ref === t.ref) || same[0];
    if (m) { moved.add(t); movedTo.add(key(m.market, m.ticker)); }
  });
  const left = new Set(cur.transactions.filter(t => t && !moved.has(t)).map(t => key(t.market, t.ticker)));
  const renamed = new Set([...moved].map(t => key(t.market, t.ticker)).filter(k => !left.has(k)));
  const covers = t => t && (t.type === 'buy' || t.type === 'sell') && mine.has(key(t.market, t.ticker));
  const refs = new Set(made.map(t => t.market + t.ref));
  // A report can be made in the middle of its last day. What a later one added to that day stays.
  const more = t => t.source === 'ee' && day(t) === span[t.market].to && !made.some(m => m.market === t.market && m.ticker === t.ticker && m.type === t.type && m.date === day(t) && Math.abs(m.shares - t.shares) <= 1.5e-4);
  const old = cur.transactions.filter(t => moved.has(t) || covers(t) && ((day(t) >= span[t.market].from && day(t) <= span[t.market].to && !more(t)) || refs.has(t.market + t.ref)));
  const others = cur.transactions.filter(t => covers(t) && !old.includes(t));
  let later = others.filter(t => day(t) >= span[t.market].to);
  // From before a report that starts part-way. A split in the report changes their share count.
  const earlier = others.filter(t => !later.includes(t)).map(t => {
    const l = mine.get(key(t.market, t.ticker));
    return _eesInTodays(t, [...l.splits, ...l.late]);
  });
  const appRows = new Map();
  const appRow = (m, t) => appRows.has(key(m, t)) ? appRows.get(key(m, t)) : cur.positions.find(p => p.market === m && p.ticker === t) || null;
  const inOrder = list => list.slice().sort((a, b) => day(a).localeCompare(day(b)) || (a.type === b.type ? 0 : a.type === 'buy' ? -1 : 1));
  const sum = list => list.reduce((n, t) => n + (t.type === 'buy' ? t.shares : -t.shares), 0);
  // An entry from after the report's last day can hold shares the report has too (a holding first
  // added to the app in June). Take out the overlap, oldest entry first. Not for a holding an earlier import made:
  // a shortfall there is shares from before that report, which this one brings, not something entered twice.
  const trimmed = [], split = [];
  // A split since the report: the app's own holding and later buys may still be in the old count.
  mine.forEach((l, k) => {
    if (!l.late.length) return;
    const row = appRow(l.market, l.ticker), f = l.late.reduce((n, s) => n * s.ratio, 1), days = l.late.map(s => s.day);
    const base = sum([...earlier, ...made].filter(t => key(t.market, t.ticker) === k));
    split.push({ ticker: l.ticker, market: l.market, name: l.name, day: days[days.length - 1], ratio: f, before: base / f, after: base });
    later = later.map(t => key(t.market, t.ticker) === k ? _eesInTodays(t, l.late) : t);
    if (!row) return;
    const total = base + sum(later.filter(t => key(t.market, t.ticker) === k));
    const old = !days.every(d => (row.splitsSeen || []).some(x => Math.abs(_eesDays(x, d)) <= 7)) && Math.abs(row.shares * f - total) < Math.abs(row.shares - total);
    appRows.set(k, { ...row, ...(old ? { shares: row.shares * f, costBasis: row.costBasis / f } : {}), splitsSeen: [...new Set([...(row.splitsSeen || []), ...days])] });
  });
  let tfsaLog = cur.tfsaDeposits.slice();
  mine.forEach((l, k) => {
    const row = appRow(l.market, l.ticker), after = later.filter(t => key(t.market, t.ticker) === k);
    let extra = sum([...earlier, ...made].filter(t => key(t.market, t.ticker) === k)) + sum(after) - (row ? row.shares : 0);
    if (!row || !(extra > 1e-6) || cur.transactions.some(t => t && t.source === 'ee' && key(t.market, t.ticker) === k)) return;
    after.filter(t => t.type === 'buy').sort((a, b) => day(a).localeCompare(day(b))).forEach(t => {
      if (!(extra > 1e-6)) return;
      const n = Math.min(extra, t.shares), left = t.shares - n;
      extra -= n;
      trimmed.push({ ticker: l.ticker, market: l.market, date: day(t), shares: n });
      later = later.flatMap(x => x !== t ? [x] : left > 1e-6 ? [{ ...x, shares: left, ...(x.fromSales > 0 ? { fromSales: Math.min(x.fromSales, left * x.price) } : {}) }] : []);
      if (l.market !== 'TFSA') return;
      const d = tfsaLog.find(x => x.source === 'purchase' && x.ticker === l.ticker && x.date === day(t));
      if (d) tfsaLog = tfsaLog.flatMap(x => x !== d ? [x] : left * t.price > 0.01 ? [{ ...x, amount: Math.min(x.amount, left * t.price) }] : []);
    });
  });
  // ── Replay: average cost, rate at cost, first purchase, and what each sale took ──
  const useApp = holdings === 'app', compare = [], rows = new Map(), built = new Map();
  // `old`: the report ended a while ago and no newer one is in the app, so what is held now may be right
  // where the report isn't. With a newer one in, the two together say what is held.
  const newer = new Set([...cur.transactions, ...cur.moneyLines].filter(x => x && x.source === 'ee' && span[x.market] && day(x) > span[x.market].to).map(x => x.market));
  const oldReport = market => _eesDays(span[market].to, now) > 7 && !newer.has(market);
  mine.forEach((l, k) => {
    const row = appRow(l.market, l.ticker), native = marketCurrency(l.market);
    const base = { id: row ? row.id : uid(), ticker: l.ticker, market: l.market, name: (row && row.name) || l.name, notes: (row && row.notes) || '',
      addedAt: (row && row.addedAt) || stamp, fxBase: 'USD' };
    const seen = [...new Set([...((row && row.splitsSeen) || []), ...l.splits.map(s => s.day), ...l.late.map(s => s.day)])].sort();
    if (seen.length) base.splitsSeen = seen;
    let held = null;
    const step = t => {
      if (t.type === 'buy') {
        const ccy = t.currency || native, price = ccy === native ? t.price : convertCcy(t.price, ccy, native, rates);
        const rate = rateOn(native, day(t));
        const h = held || { ...base, shares: 0, costBasis: 0, purchaseDate: day(t), usd: 0 };
        const cost = h.shares * h.costBasis + t.shares * price;
        // Cost in dollars at each day's own rate; null once one of them is not known.
        const usd = h.usd == null || (!rate && t.shares * price > 0) ? null : h.usd + (rate ? t.shares * price / rate : 0);
        const next = { ...h, shares: h.shares + t.shares, costBasis: cost / (h.shares + t.shares), usd };
        const buy = { ...t, boughtInto: boughtRecord(held && tidy(held), tidy(next), t.shares, ccy) };
        held = next;
        return buy;
      }
      if (!held) return t;
      const last = t._all || (t.source === 'ee' && t.soldFrom && Math.abs(t.removed - t.soldFrom.shares) < 1e-9);
      const all = last && Math.abs(t.shares - held.shares) < 1e-3;   // the last of them, give or take a history's rounding
      const n = all ? held.shares : Math.min(t.shares, held.shares), left = held.shares - n, gone = left <= 1e-4 ? held.shares : n;
      const sold = { ...t, ...(all ? { shares: n } : {}), costBasis: held.costBasis, soldFrom: tidy(held), removed: gone };
      held = left <= 1e-4 ? null : { ...held, shares: left, usd: held.usd == null ? null : held.usd * left / held.shares };
      return sold;
    };
    const tidy = h => { const { usd, ...p } = h; return { ...p, shares: Number(p.shares.toFixed(12)), fxRateAtCost: usd > 0 ? p.shares * p.costBasis / usd : row && row.fxRateAtCost || null }; };
    inOrder(earlier.filter(t => key(t.market, t.ticker) === k)).forEach(step);
    built.set(k, made.filter(t => key(t.market, t.ticker) === k).map(step));
    const reported = held ? held.shares : 0;
    const since = new Map(inOrder(later.filter(t => key(t.market, t.ticker) === k)).map(t => [t, step(t)]));
    const app = row ? row.shares : 0, after = held ? held.shares : 0;
    const agrees = Math.abs(app - after) <= Math.max(1e-4, after * 1e-4);
    rows.set(k, { row, next: held ? tidy(held) : null, agrees });
    // What later trades were added to or taken from is the reports' holding now.
    if (agrees || !useApp) later = later.map(t => since.get(t) || t);
    if (app > 0 || after > 0) compare.push({ market: l.market, ticker: l.ticker, name: base.name, app, report: reported, after, agrees, old: !agrees && oldReport(l.market) });
  });
  // What no report has stays here; PBCore.reviewRecords asks about it.
  const positions = [], gone = new Set(remove || []);
  cur.positions.forEach(p => {
    const r = rows.get(key(p.market, p.ticker));
    if (!r) { if (!renamed.has(key(p.market, p.ticker))) positions.push(p); return; }
    if (r.done) return;                 // a second row for the same listing: already folded in
    r.done = true;
    if (useApp && !r.agrees) positions.push(r.row || p);
    else if (r.next) { const { costCurrency, ...kept } = p; positions.push({ ...kept, ...r.next }); }   // the cost is in the market's own currency now
  });
  rows.forEach((r, k) => { if ((!useApp || movedTo.has(k)) && !r.row && r.next) positions.push(r.next); });
  const ledger = [];
  const walk = new Map([...built].map(([k, l]) => [k, l.slice()]));
  made.forEach(t => { const { _ccy, _all, ...tx } = walk.get(key(t.market, t.ticker)).shift(); ledger.push(tx); });
  const transactions = [...cur.transactions.filter(t => !covers(t) && !moved.has(t)), ...earlier, ...ledger, ...later];
  // ── Dividends, interest and costs (rule 25) ──
  const find = (market, name, code) => {
    const at = listings[market + '|' + name], coded = code && Object.values(listings).find(l => l && l.ticker === code);
    return at && at.ticker ? at : coded || (code ? { ticker: code, name: name || code } : null);
  };
  const paid = book.money.map(m => {
    const { day: date, name, code, account, tax, ...x } = m, st = span[m.market];
    const to = m.kind === 'dividend' && find(m.market, name, code || (st.codes || {})[name]);
    return { id: uid(), ...x, date, source: 'ee', ...(tax ? { tax } : {}), ...(m.kind === 'dividend' ? { ...(to ? { ticker: to.ticker } : {}), name: (to && to.name) || name || code } : {}) };
  });
  // Shares instead of a dividend, at the price of the day they came.
  book.accounts.forEach(a => a.trades.filter(t => t.side === 'buy' && t.price === 0 && !t.swap).forEach(t => {
    const to = listings[a.st.market + '|' + t.name], tx = made.find(x => x.market === a.st.market && x.ref === t.ref);
    if (!to || !to.ticker || !tx) return;
    // A share under two names has two listings, and each knows the days it was asked about.
    const close = Object.keys(listings).filter(k => k.startsWith(a.st.market + '|') && listings[k].ticker === to.ticker).map(k => (listings[k].worth || {})[t.day]).find(c => c > 0);
    paid.push({ id: uid(), market: a.st.market, currency: a.st.ccy, kind: 'dividend', amount: 0, date: t.day, source: 'ee', ticker: to.ticker, name: to.name || t.name,
      shares: tx.shares, ...(close > 0 ? { worth: Math.round(tx.shares * close * 100) / 100 } : {}) });
  }));
  const lineKey = m => [m.market, m.date, m.kind, m.type || '', m.ticker || m.name || '', m.shares ? 's' : ''].join('|');
  const had = new Map(cur.moneyLines.filter(m => m && m.source === 'ee').map(m => [lineKey(m), m]));
  // On the last day the app may have more than this report: it can have been made at noon.
  const best = m => { const h = had.get(lineKey(m)), much = x => Math.abs(x.amount || 0) + Math.abs(x.tax || 0);
    return !h ? m : m.shares ? { ...m, id: h.id, ...(m.worth ? {} : { worth: h.worth }) } : m.date === span[m.market].to && much(h) > much(m) ? h : { ...m, id: h.id }; };
  const isNew = new Set(paid.map(lineKey));
  const covered = m => m.source === 'ee' && span[m.market] && (isNew.has(lineKey(m)) || (m.date >= span[m.market].from && m.date < span[m.market].to
    // Known to be a reward from an import that had the other accounts too.
    && !(m.kind === 'other' && book.problems.some(p => p.kind === 'transfer' && p.day === m.date && p.account === span[m.market].account))));
  const moneyLines = [...cur.moneyLines.filter(m => m && !covered(m)), ...paid.map(best)]
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  // ── Deposits ──
  const extra = [];
  const last = book.accounts.reduce((d, a) => a.st.to > d ? a.st.to : d, '');
  const start = book.accounts.reduce((d, a) => a.st.from < d ? a.st.from : d, '9999');
  const accounts = new Set(book.accounts.map(a => a.st.account)), ends = {};
  book.accounts.forEach(a => { ends[a.st.account] = a.st.to; });
  const near = (c, d, amount) => Math.abs(_eesDays(c.date, d.day)) <= 3 && Math.abs(c.amount - amount) <= Math.max(1, Math.abs(amount) * 0.01);
  const fresh = book.deposits.map(d => ({ d, rate: rateOn(d.currency, d.day), was: null }));
  const direct = book.tfsa.filter(x => !x.moved);
  let same = 0;
  const kept = cur.contributions.filter(c => {
    // buyKey: logged for a buy no report had (PBCore.reviewRecords). Once a report has that buy, it has the money too.
    if (c && c.buyKey) return !(mine.has(c.buyKey) && (!c.buyId || old.some(t => t.id === c.buyId)));
    if (!c || !book.deposits.length || c.market === 'CRYPTO') return true;   // logged as crypto money, so never this broker's
    if (!(c.date >= start && c.date <= last)) return true;
    if (c.source === 'ee' && accounts.has(c.account)) return c.date === ends[c.account] && !book.deposits.some(d => d.account === c.account && d.day === c.date && Math.abs(d.amount - c.amount) < 0.01);
    const hit = fresh.find(f => !f.was && f.d.currency === c.currency && near(c, f.d, f.d.amount));
    if (hit) { hit.was = c; same++; return false; }
    // A deposit straight into the TFSA, kept in the wrong list until now.
    const own = c.currency === 'ZAR' && direct.findIndex(x => near(c, x, x.amount) || near(c, x, x.amount + x.fee));
    if (own !== false && own >= 0) { direct.splice(own, 1); same++; return false; }
    extra.push({ id: c.id, list: 'deposits', date: c.date, amount: c.amount, currency: c.currency, note: c.note || '' });
    return !gone.has(c.id);
  });
  const contributions = [...kept, ...fresh.map(({ d, rate, was }) => ({
    id: was ? was.id : uid(), amount: d.amount, currency: d.currency, date: d.day, note: (was && was.note) || (d.amount < 0 ? 'Withdrawal' : 'Deposit') + ' (Easy Equities)',
    fxRateAtContrib: was && was.usdLanded > 0 ? was.fxRateAtContrib : rate, fxBase: 'USD', ...(was && was.usdLanded > 0 ? { usdLanded: was.usdLanded } : {}),
    source: 'ee', account: d.account, ...(d.saleCashUsed ? { saleCashUsed: d.saleCashUsed } : {})
  }))].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  let tfsaDeposits = tfsaLog, sameTfsa = 0;
  if (span.TFSA) {
    const open = book.tfsa.slice();
    const keep = tfsaLog.filter(d => {
      if (!d || !d.date) return true;
      if (d.date < span.TFSA.from || d.date > span.TFSA.to) return true;
      if (d.source === 'ee') return d.date === span.TFSA.to && !book.tfsa.some(x => x.day === d.date && Math.abs(x.amount - d.amount) < 0.01);
      if (d.source === 'purchase') { sameTfsa++; return false; }   // a buy is not a deposit; the real ones are here now
      const i = open.findIndex(x => near(d, x, x.amount) || near(d, x, x.amount + (x.fee || 0)));
      if (i >= 0) { open.splice(i, 1); sameTfsa++; return false; }
      extra.push({ id: d.id, list: 'tfsa', date: d.date, amount: d.amount, currency: 'ZAR', note: d.note || '' });
      return !gone.has(d.id);
    });
    tfsaDeposits = [...keep, ...book.tfsa.map(x => ({ id: uid(), amount: x.amount, date: x.day, source: 'ee',
      note: x.moved ? 'From your ZAR account' : x.fee > 0 ? 'Deposit, after a R' + x.fee.toFixed(2) + ' fee' : 'Deposit', ...(x.moved ? { inDeposits: true } : x.fee > 0 ? { fee: x.fee } : {}) }))]
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }
  const spans = Object.fromEntries(Object.keys(span).map(m => [m, { from: span[m].from, to: span[m].to }]));
  return { positions, transactions, contributions, tfsaDeposits, moneyLines, spans, split, compare: compare.sort((a, b) => a.agrees - b.agrees || a.market.localeCompare(b.market) || a.ticker.localeCompare(b.ticker)),
    replaced: { trades: old.length, deposits: same, tfsa: sameTfsa }, extra, trimmed, added: { trades: ledger.length, deposits: fresh.length, tfsa: span.TFSA ? book.tfsa.length : 0, lines: paid.length }, to: last, stale: compare.some(c => c.old) };
}

  const api = { configure, YAHOO_EXCHANGE_MAP, parseYahooSymbol, normaliseCompanyName,
    diceSimilarity, companyNameScore, bestNameScore, looksLikeTickerToken,
    rankImportCandidates, buildImportAttempts, IMPORT_SYNONYMS, CURRENCY_TO_MARKET, SUFFIX_TO_MARKET,
    splitTickerMarket, inferMarket, splitLine, splitCsvLine,
    looksLikeHeader, matchColumn, rowsToHoldings, parseImportDate, stripListMarker,
    parseHoldingsFromText, parseEasyEquitiesScreenshot, dedupeEeHoldings,
    lunoNum, lunoScreenKind, lunoSideMarks, parseLunoScreenshot, mergeLunoScans,
    checkCryptoRunning, planCryptoImport,
    parseEeStatement, eeForAccount, buildEeBook, eeListings, eeAfterMatch, eeSearchName, eePriceFit, eeFreeCloses, matchEeListing, planEeImport };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof globalThis !== 'undefined') globalThis.PBImport = api;
})();
