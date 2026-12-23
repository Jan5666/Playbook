// Standalone unit test for the Easy Equities screenshot parser. It imports the
// *actual* parsers from pb-import.js (dual-mode CommonJS; default export =
// module.exports) so it can't drift from the shipped code, and runs them against
// realistic, noisy OCR text for the four sample holding screenshots. parseDecimal
// (used internally by the parsers) comes from the real pb-core via pb-import.
// Run: node backend/test/ee-ocr-parse.test.mjs
import PBImport from '../../pb-import.js';

const parse = PBImport.parseEasyEquitiesScreenshot;
const dedupe = PBImport.dedupeEeHoldings;

let failures = 0;
function approx(a, b, tol = 0.001) { return a != null && Math.abs(a - b) <= tol; }
function check(label, cond, detail) {
  if (cond) { console.log(`  ok   ${label}`); }
  else { failures++; console.log(`  FAIL ${label}${detail ? ' — ' + detail : ''}`); }
}

// ── Sample OCR text (line-based, with the kind of noise Tesseract emits:
//    status bar, brand text in the logo card, the back chevron, etc.) ──────────
const SHOTS = [
  {
    name: '1NVEST MSCI EM Asia',
    text: `11:13
Biz News
74
< 1NVEST MSCI EM Asia Index STANLIB Feeder ETF
ETF
1invest
MSCI
EM Asia
Index Feeder
ETFEMA
PROFIT/LOSS
EXCHANGE
R1 072.01
JSE
21.60%
OPEN
Sell
Buy More
My Holding
Current Value R6 034.55
Purchase Value R4 962.54
Avg. Purchase Price R41.20
Previous Close Price R50.52
# Shares 120
# FSRs 0.4500
Your Dividend Rewards are set to: Re-
Invest the income.
Tap here to change
Pricing
Last Updated Price: 15-min. Delayed`,
    expect: { ticker: 'ETFEMA', shares: 120.45, cost: 41.20, nameHas: /msci em asia/i },
  },
  {
    name: 'Ivy EasyETFs AI Innovation',
    text: `11:13
74
Ivy EasyETFs AI Innovation Actively Managed ETF
AMETF
IVY
ASSET MANAGEMENT
Ivy EasyETFs AI Innovation
Actively Managed ETF
IVYAI
PROFIT/LOSS
EXCHANGE
R107.26
JSE
4.08%
OPEN
Sell
Buy More
My Holding
Current Value R2 736.39
Purchase Value R2 629.13
Avg. Purchase Price R12.50
Previous Close Price R13.01
# Shares 210
# FSRs 0.3300
Pricing
Last Updated Price: 15-min. Delayed`,
    expect: { ticker: 'IVYAI', shares: 210.33, cost: 12.50, nameHas: /ai innovation/i },
    defaultMarket: 'JSE', market: 'JSE',
  },
  {
    name: 'Satrix 40',
    text: `11:13
73
Satrix 40 ETF
ETF
SATRIX
OWN THE MARKET
Top40
STX40
PROFIT/LOSS
EXCHANGE
R69.57
JSE
2.07%
OPEN
Sell
Buy More
My Holding
Current Value R3 294.23
Purchase Value R3 363.80
Avg. Purchase Price R111.20
Previous Close Price R108.90
# Shares 30
# FSRs 0.2500
Pricing
Last Updated Price: 15-min. Delayed`,
    expect: { ticker: 'STX40', shares: 30.25, cost: 111.20, nameHas: /satrix 40/i },
    market: 'JSE',   // no defaultMarket passed — exchange detected from the screenshot
  },
  {
    name: 'Satrix GOVI',
    text: `11:13
73
Satrix GOVI ETF
ETF
SATRIX
OWN THE MARKET
GOVI
STXGVI
PROFIT/LOSS
EXCHANGE
R90.75
JSE
1.66%
OPEN
Sell
Buy More
My Holding
Current Value R5 384.50
Purchase Value R5 475.25
Avg. Purchase Price R90.50
Previous Close Price R86.70
# Shares 60
# FSRs 0.5000
Pricing
Last Updated Price: 15-min. Delayed`,
    expect: { ticker: 'STXGVI', shares: 60.5, cost: 90.50, nameHas: /satrix govi/i },
    // Screenshot says JSE even though the user started on the US tab — the
    // screenshot's own exchange wins.
    defaultMarket: 'US', market: 'JSE',
  },
  {
    // US holding: $ values, NASDAQ exchange, short two-word name. Must resolve to
    // the US market and read fine even though it isn't a JSE share.
    name: 'Apple (US / NASDAQ)',
    text: `9:41
74
Apple Inc.
AAPL
PROFIT/LOSS
EXCHANGE
$120.50
NASDAQ
2.10%
OPEN
Sell
Buy More
My Holding
Current Value $3 450.00
Purchase Value $3 000.00
Avg. Purchase Price $150.00
Previous Close Price $172.30
# Shares 20
# FSRs 0.0000
Pricing
Last Updated Price: 15-min. Delayed`,
    expect: { ticker: 'AAPL', shares: 20, cost: 150, nameHas: /apple/i },
    defaultMarket: 'US', market: 'US',
  },
  {
    // OCR ran the P/L value and % into the title line — the parsed NAME must come
    // out clean (no "R90.75", no "1.66%"), and still resolve the holding.
    name: 'Amount-merged header',
    text: `11:13
73
Satrix GOVI ETF R90.75 1.66%
GOVI
STXGVI
PROFIT/LOSS
EXCHANGE
R90.75
JSE
OPEN
Sell
Buy More
My Holding
Purchase Value R5 475.25
Avg. Purchase Price R90.50
Previous Close Price R86.70
# Shares 60
# FSRs 0.5000
Pricing`,
    expect: { ticker: 'STXGVI', shares: 60.5, cost: 90.50, nameHas: /satrix govi/i, nameExact: 'Satrix GOVI ETF' },
    defaultMarket: 'JSE', market: 'JSE',
  },
];

// The first shot exercises the TFSA context override: screenshot reads JSE, but
// the user started on the TFSA tab, so the holding should land in TFSA.
SHOTS[0].defaultMarket = 'TFSA';
SHOTS[0].market = 'TFSA';

const moneyInName = (s) => /[R$£€]\s?\d|\b\d+\.\d{2}\b|%/.test(s || '');

for (const shot of SHOTS) {
  console.log(`\n${shot.name}`);
  const out = parse(shot.text, shot.defaultMarket);
  check('one holding parsed', out.length === 1, `got ${out.length}`);
  const h = out[0] || {};
  check('ticker hint', h.tickerHint === shot.expect.ticker, `got ${h.tickerHint}`);
  check('shares = #Shares + #FSRs', approx(h.shares, shot.expect.shares), `got ${h.shares}`);
  check('cost = avg purchase price', approx(h.costBasis, shot.expect.cost, 0.005), `got ${h.costBasis}`);
  check(`market hint = ${shot.market}`, h.marketHint === shot.market, `got ${h.marketHint}`);
  check('name captured', shot.expect.nameHas.test(h.query || ''), `got "${h.query}"`);
  check('name has NO amount in it', !moneyInName(h.query), `got "${h.query}"`);
  if (shot.expect.nameExact) check('name is exactly the clean title', h.query === shot.expect.nameExact, `got "${h.query}"`);
}

// ── Title-bar OCR (headerText) supplies the full, clean name ─────────────────
console.log('\nTitle-bar name (headerText) preference');
// Full-page OCR only caught the short logo-card name; the dedicated title-bar
// read has the complete name and must win — this is the "missing name details" fix.
const partialText = `11:13
74
MSCI EM Asia Index Feeder
ETFEMA
PROFIT/LOSS
EXCHANGE
R1 072.01
JSE
21.60%
OPEN
My Holding
Avg. Purchase Price R41.20
# Shares 120
# FSRs 0.4500`;
const hdr = parse(partialText, 'JSE', { headerText: '< 1NVEST MSCI EM Asia Index STANLIB Feeder ETF' })[0];
check('uses full title-bar name', /STANLIB Feeder ETF/i.test(hdr.query || ''), `got "${hdr.query}"`);
check('title-bar name carries no amount', !moneyInName(hdr.query), `got "${hdr.query}"`);
check('still extracts shares/cost', approx(hdr.shares, 120.45) && approx(hdr.costBasis, 41.20, 0.005));
// Title bar where OCR also ran the back-chevron / a stray amount in must clean up.
const hdr2 = parse(partialText, 'JSE', { headerText: '<  Satrix GOVI ETF  R90.75' })[0];
check('header name cleaned of amount', hdr2.query === 'Satrix GOVI ETF', `got "${hdr2.query}"`);
// A blank/garbled header strip falls back to the full-page heuristic name.
const fb = parse(partialText, 'JSE', { headerText: '   ' })[0];
check('falls back when header empty', /msci em asia/i.test(fb.query || ''), `got "${fb.query}"`);
// Real-OCR artifact: the back-chevron reads as a lone digit before the name.
const cv1 = parse(partialText, 'JSE', { headerText: '4 INVEST MSCI EM Asia Index STANLIB Feeder ETF' })[0];
check('strips chevron-as-digit (4 INVEST…)', cv1.query === 'INVEST MSCI EM Asia Index STANLIB Feeder ETF', `got "${cv1.query}"`);
const cv2 = parse(partialText, 'JSE', { headerText: '4 1NVEST MSCI EM Asia Index STANLIB Feeder ETF' })[0];
check('keeps the real leading 1 (4 1NVEST…)', cv2.query === '1NVEST MSCI EM Asia Index STANLIB Feeder ETF', `got "${cv2.query}"`);
const cv3 = parse(partialText, 'JSE', { headerText: '£ Satrix 40 ETF' })[0];
check('keeps legit leading number (Satrix 40)', cv3.query === 'Satrix 40 ETF', `got "${cv3.query}"`);

// ── Portfolio-list screenshot: many name-only rows, no per-share cost ─────────
console.log('\nPortfolio list (best-effort)');
const list = parse(`11:13
74
My Investments
Satrix 40 ETF
R3 294.23
1nvest MSCI EM Asia Index STANLIB Feeder ETF
R6 034.55
Satrix GOVI ETF
R5 384.50
Total Value
R17 449.67`, 'JSE');
check('list yields ≥3 name rows', list.length >= 3, `got ${list.length}`);
check('list rows are name-only', list.every(h => h.shares == null && h.costBasis == null && h.marketHint === 'JSE'));
check('list excludes Total', !list.some(h => /total/i.test(h.query)));
check('list names carry no amounts', list.every(h => !moneyInName(h.query)), JSON.stringify(list.map(h => h.query)));

// ── Emailed broker note (trade confirmation) ─────────────────────────────────
// Realistic full-page OCR of an Easy Equities ZAR trade confirmation: the logo
// text, the split "SHARES | FSRs" cell, the brokerage's own name/address, and
// the costs table. The parser must read the company name, derive shares from
// trade value ÷ trade price, take the trade price (excl. fees) as cost basis,
// the submission date, and resolve the market to JSE off the ZAR account.
const EMAIL_AFRIMAT = `AFRIMAT
LIMITED
Afrimat Limited
TRADED 1:
SHARES FSRs TRADE PRICE:
27 .7778 R 28.8000
Sam Example
Account: EasyEquities ZAR
Acc. number: EE100001-2000002
Trader: System
First World Trader t/a EasyEquities
WeWork - Coworking Space, 173 Oxford Road,
Rosebank, Johannesburg, South Africa, 2196
Reg No. 1999/021265/07
VAT No. 445 0255 759
INVOICE NUMBER: #100000001
SUBMISSION DATE: 2026-06-22 12:11:41
SETTLEMENT DATE: 2026-07-02
DETAIL ZAR
BROKER COMMISSION 2.00
SETTLEMENT AND ADMINISTRATION 0.79
INVESTOR PROTECTION LEVY AND ADMINISTRATION (IPL) 0.01
SECURITIES TRANSFER TAX AND ADMINISTRATION 2.00
VALUE-ADDED TAX ON COSTS (VAT) 0.49
EASYMONEY CREDIT ( How do I earn credit?) (EM 0.00)
TOTAL TRANSACTION COST 5.29
TRADE VALUE 800.00
TOTAL COST 805.29`;
const EMAIL_JUBILEE = `Jubilee
Metals Group
Jubilee Metals Group PLC
TRADED 1:
SHARES FSRs TRADE PRICE:
1355 .9320 R 0.5900
Account: EasyEquities ZAR
INVOICE NUMBER: #100000002
SUBMISSION DATE: 2026-06-22 12:13:21
SETTLEMENT DATE: 2026-07-02
DETAIL ZAR
BROKER COMMISSION 2.00
SECURITIES TRANSFER TAX AND ADMINISTRATION 2.00
TOTAL TRANSACTION COST 5.29
TRADE VALUE 800.00
TOTAL COST 805.29`;
const EMAIL_HOSKEN = `HCI
Hosken Consolidated Investments Limited
TRADED 1:
SHARES FSRs TRADE PRICE:
0 .2933 R 170.5000
Account: EasyEquities ZAR
INVOICE NUMBER: #100000003
SUBMISSION DATE: 2026-06-22 12:12:39
SETTLEMENT DATE: 2026-07-02
DETAIL ZAR
BROKER COMMISSION 0.09
SECURITIES TRANSFER TAX AND ADMINISTRATION 0.09
TOTAL TRANSACTION COST 0.24
TRADE VALUE 50.01
TOTAL COST 50.25`;

console.log('\nEmail broker note (Afrimat)');
const ea = parse(EMAIL_AFRIMAT, 'JSE')[0] || {};
check('one holding parsed', !!ea.query, `got ${JSON.stringify(ea)}`);
check('name = Afrimat Limited', ea.query === 'Afrimat Limited', `got "${ea.query}"`);
check('shares = trade value ÷ price ≈ 27.7778', approx(ea.shares, 27.7778, 0.01), `got ${ea.shares}`);
check('cost = trade price 28.80 (excl. fees)', approx(ea.costBasis, 28.80, 0.005), `got ${ea.costBasis}`);
check('market resolves to JSE (ZAR account)', ea.marketHint === 'JSE', `got ${ea.marketHint}`);
check('purchase date = submission date', ea.purchaseDate === '2026-06-22', `got ${ea.purchaseDate}`);
check('no ticker hint (resolved by name)', ea.tickerHint == null, `got ${ea.tickerHint}`);
check('name carries no amount', !moneyInName(ea.query), `got "${ea.query}"`);

console.log('\nEmail broker note (Jubilee / Hosken names)');
const ej = parse(EMAIL_JUBILEE, 'JSE')[0] || {};
check('Jubilee name', ej.query === 'Jubilee Metals Group PLC', `got "${ej.query}"`);
check('Jubilee cost = R0.59', approx(ej.costBasis, 0.59, 0.005), `got ${ej.costBasis}`);
check('Jubilee shares ≈ 1355.932', approx(ej.shares, 1355.932, 0.5), `got ${ej.shares}`);
const eh = parse(EMAIL_HOSKEN, 'JSE')[0] || {};
check('Hosken name', eh.query === 'Hosken Consolidated Investments Limited', `got "${eh.query}"`);
check('Hosken cost = R170.50', approx(eh.costBasis, 170.50, 0.005), `got ${eh.costBasis}`);

// If OCR mangles the "SUBMISSION DATE" label, the trade date must still be read
// from that line — never fall through to the (10-days-later) SETTLEMENT DATE.
const mangledDate = parse(EMAIL_AFRIMAT.replace('SUBMISSION DATE:', 'SUBMISSON OATE'), 'JSE')[0] || {};
check('mangled label → trade date, not settlement', mangledDate.purchaseDate === '2026-06-22', `got ${mangledDate.purchaseDate}`);

// ── Transaction-history rows (price quoted in cents on the JSE) ───────────────
// The COMMENT wraps over several OCR lines; cost basis comes from the cash debit
// and the "@" price, with the cents convention ("@ 2,880.00" = R28.80) detected
// automatically by which reading reproduces the debit.
const HIST_AFRIMAT = `DATE 2026-06-22
COMMENT Bought Afrimat
Limited 27.7778 @
2,880.00
DEBIT/CREDIT -R800.00`;
const HIST_JUBILEE = `DATE 2026-06-22
COMMENT Bought Jubilee Metals
Group PLC 1,355.9320
@ 59.00
DEBIT/CREDIT -R800.00`;
const HIST_HOSKEN = `DATE 2026-06-22
COMMENT Bought Hosken
Consolidated
Investments Limited
0.2933 @ 17,050.00
DEBIT/CREDIT -R50.01`;

console.log('\nTransaction-history row (cents price)');
const ha = parse(HIST_AFRIMAT, 'JSE')[0] || {};
check('name = Afrimat Limited', ha.query === 'Afrimat Limited', `got "${ha.query}"`);
check('shares = 27.7778', approx(ha.shares, 27.7778), `got ${ha.shares}`);
check('@2,880.00 cents → R28.80', approx(ha.costBasis, 28.80, 0.01), `got ${ha.costBasis}`);
check('purchase date = 2026-06-22', ha.purchaseDate === '2026-06-22', `got ${ha.purchaseDate}`);
const hh = parse(HIST_HOSKEN, 'JSE')[0] || {};
check('Hosken name (wrapped comment)', hh.query === 'Hosken Consolidated Investments Limited', `got "${hh.query}"`);
check('Hosken shares = 0.2933', approx(hh.shares, 0.2933), `got ${hh.shares}`);
check('@17,050.00 cents → R170.50', approx(hh.costBasis, 170.50, 0.05), `got ${hh.costBasis}`);

// A US-dollar history row must NOT have its price divided by 100 — the cents
// convention is JSE-only, and the debit cross-check keeps dollars as dollars.
const usHist = parse(`DATE 2026-06-20
COMMENT Bought Apple Inc 2.0000 @ 150.00
DEBIT/CREDIT -$300.00`, 'US')[0] || {};
check('US row keeps $150 (no cents ÷100)', approx(usHist.costBasis, 150, 0.01), `got ${usHist.costBasis}`);
check('US row market = US', usHist.marketHint === 'US', `got ${usHist.marketHint}`);

// ── De-dup: the same trade arriving as both a note and a history row ──────────
// The user dropped 6 screenshots for 3 trades; they must collapse to 3 holdings,
// and the share counts must NOT double (the commit path sums shares per ticker).
console.log('\nDe-dup (note + history of the same trade)');
const allSix = [
  ...parse(EMAIL_AFRIMAT, 'JSE'), ...parse(EMAIL_JUBILEE, 'JSE'), ...parse(EMAIL_HOSKEN, 'JSE'),
  ...parse(HIST_AFRIMAT, 'JSE'), ...parse(HIST_JUBILEE, 'JSE'), ...parse(HIST_HOSKEN, 'JSE'),
];
check('6 rows parsed before de-dup', allSix.length === 6, `got ${allSix.length}`);
const merged = dedupe(allSix);
check('6 screenshots → 3 holdings', merged.length === 3, `got ${merged.length}`);
const mAfr = merged.find(h => /afrimat/i.test(h.query)) || {};
check('Afrimat shares NOT doubled', approx(mAfr.shares, 27.7778, 0.01), `got ${mAfr.shares}`);
check('Afrimat cost intact', approx(mAfr.costBasis, 28.80, 0.01), `got ${mAfr.costBasis}`);
check('every merged holding has shares + cost', merged.every(h => h.shares > 0 && h.costBasis > 0), JSON.stringify(merged.map(h => [h.query, h.shares, h.costBasis])));
// De-dup must not collapse two genuinely different buys of the same stock.
const twoBuys = dedupe([...parse(HIST_AFRIMAT, 'JSE'), ...parse(`DATE 2026-06-25
COMMENT Bought Afrimat Limited 10.0000 @ 2,900.00
DEBIT/CREDIT -R290.00`, 'JSE')]);
check('distinct same-stock buys kept separate', twoBuys.length === 2, `got ${twoBuys.length}`);

// ── Transaction history, 2026-11 redesign: a card per trade, NO labels ────────
// EE dropped DATE / COMMENT / DEBIT/CREDIT. Each transaction is now a card: the
// date ("24 Nov 2026"), the comment wrapping beneath it, and the cash amount
// right-aligned and vertically centred — so OCR drops the amount wherever its
// centre line falls. NEW_NASPERS is REAL Tesseract.js 5.1.1 output (the version
// the app loads) for the user's own screenshot: the amount landed between "@"
// and the price, which the old "@ <price>" match could not get past.
console.log('\nTransaction history — redesigned card (real OCR)');
const NEW_NASPERS = `24 Nov 2026
Bought Naspers Limited 1.2308 @ -R800.00
64,999.00`;
const nn = parse(NEW_NASPERS, 'JSE');
check('one holding parsed (not list-parser junk)', nn.length === 1, `got ${nn.length}: ${JSON.stringify(nn.map(h => h.query))}`);
const n0 = nn[0] || {};
check('name = Naspers Limited', n0.query === 'Naspers Limited', `got "${n0.query}"`);
check('shares = 1.2308', approx(n0.shares, 1.2308, 1e-9), `got ${n0.shares}`);
check('@ 64,999.00 cents → R649.99 (debit 800.00 ÷ 1.2308 ≈ 649.98)', approx(n0.costBasis, 649.99, 1e-9), `got ${n0.costBasis}`);
check('date "24 Nov 2026" → 2026-11-24', n0.purchaseDate === '2026-11-24', `got ${n0.purchaseDate}`);
check('market = JSE', n0.marketHint === 'JSE', `got ${n0.marketHint}`);
check('no ticker hint (resolved by name)', n0.tickerHint == null, `got ${n0.tickerHint}`);
const nUS = parse(NEW_NASPERS, 'US')[0] || {};
check('rand debit → JSE even when started from the US tab', nUS.marketHint === 'JSE' && approx(nUS.costBasis, 649.99, 1e-9), `got ${nUS.marketHint} ${nUS.costBasis}`);
const nTF = parse(NEW_NASPERS, 'TFSA')[0] || {};
check('started from the TFSA tab → TFSA', nTF.marketHint === 'TFSA' && approx(nTF.costBasis, 649.99, 1e-9), `got ${nTF.marketHint} ${nTF.costBasis}`);

// Wherever OCR puts the amount, and however it mangles it, the row reads the same.
console.log('\nTransaction history — redesigned card, amount placement / OCR noise');
const NASPERS_VARIANTS = {
  'amount beside the date': `24 Nov 2026 -R800.00\nBought Naspers Limited 1.2308 @ 64,999.00`,
  'amount between name and quantity': `24 Nov 2026\nBought Naspers Limited -R800.00\n1.2308 @ 64,999.00`,
  'amount on its own line after the price': `24 Nov 2026\nBought Naspers Limited 1.2308 @\n64,999.00\n-R800.00`,
  'minus dropped + stray glyph after "@"': `24 Nov 2026\nBought Naspers Limited R800.00\n1.2308 @ ’\n64,999.00`,
  'unicode minus sign': `24 Nov 2026\nBought Naspers Limited 1.2308 @ −R800.00\n64,999.00`,
  'stray ":" token inside the wrapped name': `24 Nov 2026\nBought Naspers :\nLimited 1.2308 @ -R800.00\n64,999.00`,
  'full month name': `24 November 2026\nBought Naspers Limited 1.2308 @ -R800.00\n64,999.00`,
  'month-first date': `Nov 24, 2026\nBought Naspers Limited 1.2308 @ -R800.00\n64,999.00`,
};
for (const [label, txt] of Object.entries(NASPERS_VARIANTS)) {
  const r = parse(txt, 'JSE');
  const h = r[0] || {};
  check(label, r.length === 1 && h.query === 'Naspers Limited' && approx(h.shares, 1.2308, 1e-9)
    && approx(h.costBasis, 649.99, 1e-9) && h.purchaseDate === '2026-11-24' && h.marketHint === 'JSE',
    JSON.stringify(r.map(x => [x.query, x.shares, x.costBasis, x.purchaseDate, x.marketHint])));
}
const badDay = parse(`31 Feb 2026\nBought Naspers Limited 1.2308 @ -R800.00\n64,999.00`, 'JSE')[0] || {};
check('an impossible date books no date ("31 Feb")', badDay.purchaseDate === '' && approx(badDay.costBasis, 649.99, 1e-9), `got ${badDay.purchaseDate}`);

// NEW_PAN is REAL Tesseract.js 5.1.1 output (eng 4.0.0_best_int, what the app
// loads) for the user's own JSE screenshot (2026-12-15). The bold minus of
// "-R200.00" came back as "_", and the amount landed between the quantity and
// "@". Lifting the amount out left the "_" behind in that gap, so the
// "<qty> @ <price>" match failed and the card imported NOTHING.
console.log('\nTransaction history — minus read as "_" (real OCR)');
const NEW_PAN = `15 Dec 2026\nBought Pan African Resource PLC 9.2166 _R200.00\n@ 2,170.00\n15 Dec 2026\n`;
const pan = parse(NEW_PAN, 'JSE');
check('one holding parsed', pan.length === 1, `got ${pan.length}: ${JSON.stringify(pan.map(h => h.query))}`);
const p0 = pan[0] || {};
check('name = Pan African Resource PLC', p0.query === 'Pan African Resource PLC', `got "${p0.query}"`);
check('shares = 9.2166', approx(p0.shares, 9.2166, 1e-9), `got ${p0.shares}`);
check('@ 2,170.00 cents → R21.70 (debit 200.00 ÷ 9.2166 ≈ 21.70)', approx(p0.costBasis, 21.70, 1e-9), `got ${p0.costBasis}`);
check('date "15 Dec 2026" → 2026-12-15', p0.purchaseDate === '2026-12-15', `got ${p0.purchaseDate}`);
check('market = JSE', p0.marketHint === 'JSE', `got ${p0.marketHint}`);
const panTF = parse(NEW_PAN, 'TFSA')[0] || {};
check('started from the TFSA tab → TFSA, still R21.70', panTF.marketHint === 'TFSA' && approx(panTF.costBasis, 21.70, 1e-9), `got ${panTF.marketHint} ${panTF.costBasis}`);
// Whatever glyph the minus turns into, wherever the amount lands.
const PAN_VARIANTS = {
  '"_" minus, amount before the quantity': `15 Dec 2026\nBought Pan African Resource PLC _R200.00\n9.2166 @ 2,170.00`,
  '"_" minus, amount beside the date': `15 Dec 2026 _R200.00\nBought Pan African Resource PLC 9.2166\n@ 2,170.00`,
  'curly quote for a minus, between quantity and "@"': `15 Dec 2026\nBought Pan African Resource PLC 9.2166 “R200.00\n@ 2,170.00`,
  'minus dropped, a stray glyph left before "@"': `15 Dec 2026\nBought Pan African Resource PLC 9.2166 R200.00 ’\n@ 2,170.00`,
  'plain hyphen minus, between quantity and "@"': `15 Dec 2026\nBought Pan African Resource PLC 9.2166 -R200.00\n@ 2,170.00`,
};
for (const [label, txt] of Object.entries(PAN_VARIANTS)) {
  const r = parse(txt, 'JSE');
  const h = r[0] || {};
  check(label, r.length === 1 && h.query === 'Pan African Resource PLC' && approx(h.shares, 9.2166, 1e-9)
    && approx(h.costBasis, 21.70, 1e-9) && h.purchaseDate === '2026-12-15' && h.marketHint === 'JSE',
    JSON.stringify(r.map(x => [x.query, x.shares, x.costBasis, x.purchaseDate, x.marketHint])));
}
// The history DETECTOR allows the same gap: a sells-only card with a stray
// glyph before "@" fell through to the list parser and offered the date
// ("15 Dec 2026") as a holding.
const panSold = parse(`15 Dec 2026\nSold Pan African Resource PLC 9.2166 R200.00 ’\n@ 2,170.00`, 'JSE');
check('a sold card with a glyph before "@" imports nothing (no "15 Dec 2026" junk row)', panSold.length === 0,
  JSON.stringify(panSold.map(h => h.query)));

// A scrolled list: many cards per screenshot. NEW_LIST is real Tesseract output
// for a rendered list in that style — noisy on purpose (dropped minus signs, a
// stray ":" and "’", a curly quote before a fee). It also carries the separate
// fee rows, two of which are broker-NOTE markers: with the note checked first
// the whole list read as one trade confirmation.
console.log('\nTransaction history — redesigned list (many cards)');
const NEW_LIST = `Transaction history

24 Nov 2026
Bought Naspers Limited -R800.00
1.2308 @ 64,999.00
24 Nov 2026
Bought Hosken R50.01
Consolidated Investments :
Limited 0.2933 @ 17,050.00
24 Nov 2026 2
Broker Commission R2.00
24 Nov 2026
Securities Transfer Tax “R2.00
21 Nov 2026
Bought Satrix 40 ETF -R1,375.13
12.5000 @ 11,001.00
20 Nov 2026
Sold Afrimat Limited R290.00
10.0000 @ 2,900.00
19 Nov 2026

. R1,000.00
Deposit
18 Nov 2026
Bought Jubilee Metals R800.00
Group PLC 1,355.9320 @ ’
59.00
`;
const nl = parse(NEW_LIST, 'JSE');
check('4 buys read (sell, deposit and fee rows skipped)', nl.length === 4, `got ${nl.length}: ${JSON.stringify(nl.map(h => h.query))}`);
const LIST_EXPECT = [
  ['Naspers Limited', 1.2308, 649.99, '2026-11-24'],
  ['Hosken Consolidated Investments Limited', 0.2933, 170.50, '2026-11-24'],
  ['Satrix 40 ETF', 12.5, 110.01, '2026-11-21'],
  ['Jubilee Metals Group PLC', 1355.932, 0.59, '2026-11-18'],
];
LIST_EXPECT.forEach(([name, sh, cost, date], i) => {
  const h = nl[i] || {};
  check(`card ${i + 1}: ${name} ${sh} @ R${cost} on ${date}`,
    h.query === name && approx(h.shares, sh, 1e-9) && approx(h.costBasis, cost, 1e-9) && h.purchaseDate === date && h.marketHint === 'JSE',
    JSON.stringify([h.query, h.shares, h.costBasis, h.purchaseDate, h.marketHint]));
});
check('no sold / deposit / fee row leaked in', !nl.some(h => /afrimat|deposit|commission|transfer/i.test(h.query)), JSON.stringify(nl.map(h => h.query)));
check('list names carry no amounts', nl.every(h => !moneyInName(h.query)), JSON.stringify(nl.map(h => h.query)));
check('a screen of only sells imports nothing (no "24 Nov 2026" junk row)',
  parse(`20 Nov 2026\nSold Afrimat Limited R290.00\n10.0000 @ 2,900.00`, 'JSE').length === 0);
const headless = parse(`Bought Naspers Limited 1.2308 @ -R800.00\n64,999.00\n21 Nov 2026\nBought Satrix 40 ETF -R1,375.13\n12.5000 @ 11,001.00`, 'JSE');
check('a card whose date scrolled off gets no date — never the next card\'s',
  headless.length === 2 && headless[0].purchaseDate === '' && headless[1].purchaseDate === '2026-11-21',
  JSON.stringify(headless.map(h => [h.query, h.purchaseDate])));

// The market comes from the cash amount, not an exchange scan: the history has
// no EXCHANGE field, and scanning the text read a fund NAME as the US exchange.
console.log('\nTransaction history — market and cents convention');
const nasdaqFund = parse(`21 Nov 2026\nBought Satrix Nasdaq 100 ETF 2.0000 @ -R500.00\n25,000.00`, 'JSE')[0] || {};
check('"Satrix Nasdaq 100" in rand stays on the JSE', nasdaqFund.marketHint === 'JSE', `got ${nasdaqFund.marketHint}`);
check('…and its cents price reads R250.00', approx(nasdaqFund.costBasis, 250, 1e-9), `got ${nasdaqFund.costBasis}`);
const usNew = parse(`24 Nov 2026\nBought Apple Inc 2.0000 @ -$300.00\n150.00`, 'US')[0] || {};
check('US-dollar card keeps $150 (no cents ÷100) on the US tab', usNew.marketHint === 'US' && approx(usNew.costBasis, 150, 1e-9), `got ${usNew.marketHint} ${usNew.costBasis}`);
const signedPrice = parse(`24 Nov 2026\nBought Naspers Limited 1.2308 @ R649.99\n-R800.00`, 'JSE')[0] || {};
check('a price printed WITH its currency sign is still the price', approx(signedPrice.costBasis, 649.99, 1e-9) && approx(signedPrice.shares, 1.2308, 1e-9), `got ${signedPrice.shares} @ ${signedPrice.costBasis}`);
const oldSigned = parse(`DATE 2026-06-20\nCOMMENT Bought Apple Inc 2.0000 @ $150.00\nDEBIT/CREDIT -$300.00`, 'US')[0] || {};
check('old table: "@ $150.00" is the price, the DEBIT/CREDIT line the cash', approx(oldSigned.costBasis, 150, 1e-9), `got ${oldSigned.costBasis}`);
const oldBare = parse(`DATE 2026-06-22\nCOMMENT Bought Afrimat Limited 27.7778 @ 2,880.00\nDEBIT/CREDIT -800.00`, 'JSE')[0] || {};
check('old table: a DEBIT/CREDIT amount with no "R" still sets the cents reading', approx(oldBare.costBasis, 28.80, 1e-9), `got ${oldBare.costBasis}`);
// No readable cash amount: the price convention falls back on the market. A
// TFSA holding is a JSE listing, priced in cents too — it used to be booked at
// 100x (only 'JSE' was divided).
const noCash = `24 Nov 2026\nBought Naspers Limited 1.2308 @\n64,999.00`;
const ncJ = parse(noCash, 'JSE')[0] || {}, ncT = parse(noCash, 'TFSA')[0] || {};
check('no debit, JSE → cents (R649.99)', approx(ncJ.costBasis, 649.99, 1e-9), `got ${ncJ.costBasis}`);
check('no debit, TFSA → cents too (R649.99, not R64,999)', ncT.marketHint === 'TFSA' && approx(ncT.costBasis, 649.99, 1e-9), `got ${ncT.marketHint} ${ncT.costBasis}`);

// De-dup across the redesign: one trade seen on two screenshots collapses; two
// trades that happen to share a card's every field, on ONE screenshot, do not.
console.log('\nTransaction history — redesigned de-dup');
check('the same list scanned twice (overlapping scrolls) → 4, not 8',
  dedupe([...parse(NEW_LIST, 'JSE'), ...parse(NEW_LIST, 'JSE')]).length === 4);
const twin = `24 Nov 2026\nBought Naspers Limited 1.2308 @ -R800.00\n64,999.00\n24 Nov 2026\nBought Naspers Limited 1.2308 @ -R800.00\n64,999.00`;
const twinRows = parse(twin, 'JSE');
check('two identical cards on one screen are two trades', twinRows.length === 2 && dedupe(twinRows).length === 2, `got ${twinRows.length} → ${dedupe(twinRows).length}`);
const newAfrimat = `22 Jun 2026\nBought Afrimat Limited 27.7778 @ -R800.00\n2,880.00`;
const noteAndCard = dedupe([...parse(EMAIL_AFRIMAT, 'JSE'), ...parse(newAfrimat, 'JSE')]);
check('broker note + its redesigned history card → 1 holding', noteAndCard.length === 1 && approx(noteAndCard[0].shares, 27.7778, 0.01), JSON.stringify(noteAndCard.map(h => [h.query, h.shares])));

// A buy must never vanish: only decimal quantities were read, so "3 @" (or a lost
// decimal point, or "@" read as a copyright sign) dropped the trade without a word.
console.log('\nTransaction history — whole numbers and unreadable buys');
const row1 = (t) => { const h = parse(t, 'JSE')[0] || {}; return JSON.stringify([h.query, h.shares, h.costBasis, h.purchaseDate]); };
const is = (label, t, want) => check(label, row1(t) === JSON.stringify(want), row1(t));
is('a whole number of shares the debit confirms (real OCR layout)', `12 Nov 2026\nBought Shoprite Holdings -R825.00\nLimited 3 @ 27,500.00`, ['Shoprite Holdings Limited', 3, 275, '2026-11-12']);
is('a number in the name is not the quantity', `12 Nov 2026\nBought Satrix 40 ETF 12 @ 11,001.00\n-R1,320.12`, ['Satrix 40 ETF', 12, 110.01, '2026-11-12']);
is('a lost decimal point (12308) is not believed: listed, figures blank', `12 Nov 2026\nBought Naspers Limited 12308 -R800.00\n@ 64,999.00`, ['Naspers Limited', null, null, '2026-11-12']);
is('no debit to confirm a whole number: figures blank', `12 Nov 2026\nBought Naspers Limited 3 @\n64,999.00`, ['Naspers Limited', null, null, '2026-11-12']);
const misread = parse(`13 Nov 2026\nBought MTN Group 2.5000 @ 15,000.00 -R375.00\n12 Nov 2026\nBought Naspers Limited 1.2308 © 64,999.00\n-R800.00`, 'JSE');
check('"@" misread on one card: that buy is still listed', misread.length === 2 && misread[0].shares === 2.5 && misread[1].query === 'Naspers Limited' && misread[1].shares === null, JSON.stringify(misread));

// ── The fees printed on a screenshot stay with the buy (`costs`), out of its price ──
console.log('\nFees');
const same = (a, b) => !!a && Object.keys({ ...a, ...b }).every(k => approx(a[k], b[k], 0.0001));
const show = h => JSON.stringify(h && h.costs);
check('a confirmation: every kind, and the price stays without them', same(ea.costs, { broker: 2.00, levy: 0.80, tax: 2.00, vat: 0.49 }) && approx(ea.costBasis, 28.80, 0.005), show(ea));
check('lines that could not be read are what is left of the total', same(ej.costs, { broker: 2.00, tax: 2.00, other: 1.29 }) && same(eh.costs, { broker: 0.09, tax: 0.09, other: 0.06 }), show(ej) + show(eh));
const note = f => (parse(f(EMAIL_AFRIMAT), 'JSE')[0] || {}).costs;
check('no readable total: the lines', same(note(t => t.replace('TOTAL TRANSACTION COST 5.29\n', '').replace('TOTAL COST 805.29', '')), ea.costs));
check('...or the total cost less the value', same(note(t => t.replace('TOTAL TRANSACTION COST 5.29', 'TOTAL TRANSACTION COST')), ea.costs));
check('a total OCR misread loses to the one the lines come to', same(note(t => t.replace('TOTAL TRANSACTION COST 5.29', 'TOTAL TRANSACTION COST 8.25')), ea.costs));
const high = (label, n) => note(t => t.replace(label + ' ' + n, label + ' ' + n.replace('.', '')));
check('a lost decimal point: the total puts the broker\'s part right', same(high('COMMISSION', '2.00'), ea.costs), JSON.stringify(high('COMMISSION', '2.00')));
check('...and on another line it is the total, not told apart', same(high('TAX AND ADMINISTRATION', '2.00'), { other: 5.29 }), JSON.stringify(high('TAX AND ADMINISTRATION', '2.00')));
check('a discount comes off the broker\'s part', same(note(t => t.replace('TOTAL TRANSACTION COST 5.29', 'TOTAL TRANSACTION COST 4.29').replace('TOTAL COST 805.29', 'TOTAL COST 804.29')), { ...ea.costs, broker: 1.00 }));
check('nothing that makes sense for the trade: none', note(t => t.replace(/^(BROKER|SETTLEMENT AND|INVESTOR|SECURITIES|VALUE-ADDED|TOTAL TRANS|TOTAL COST).*$/gm, '')) === undefined);
check('a holding page shows no fees, so it gets none', SHOTS.every(x => !(parse(x.text, 'JSE')[0] || {}).costs));
check('the list: a fee goes to the trade of that day it fits, never to another', same(nl[0].costs, { broker: 2.00, tax: 2.00 }) && nl.slice(1).every(h => !h.costs), nl.map(show).join());
const FEES = t => `24 Nov 2026\nBroker Commission R${t[0]}\n24 Nov 2026\nSettlement and administration R${t[1]}\n24 Nov 2026\nValue Added Tax R${t[2]}\n`;
const two = parse(`${FEES(['5.00', '1.60', '0.99'])}24 Nov 2026\nBought Alpha Limited -R2,000.00\n20.0000 @ 10,000.00\n${FEES(['1.00', '0.32', '0.20'])}24 Nov 2026\nBought Beta Limited -R400.00\n4.0000 @ 10,000.00`, 'JSE');
check('two buys on one day: each its own', two.length === 2 && same(two[0].costs, { broker: 5, levy: 1.6, vat: 0.99 }) && same(two[1].costs, { broker: 1, levy: 0.32, vat: 0.2 }), two.map(show).join());
const sold = parse(`24 Nov 2026\nBroker Commission R5.00\n24 Nov 2026\nSold Alpha Limited R2,000.00\n20.0000 @ 10,000.00\n24 Nov 2026\nBought Beta Limited -R400.00\n4.0000 @ 10,000.00`, 'JSE');
check('a sale\'s fee does not land on a buy', sold.length === 1 && !sold[0].costs, sold.map(show).join());
check('a confirmation that names the TFSA goes there, whichever tab it was opened on', (parse(EMAIL_AFRIMAT.replace('EasyEquities ZAR', 'EasyEquities TFSA'), 'JSE')[0] || {}).marketHint === 'TFSA' && ea.marketHint === 'JSE');
check('a note and its row in the list: the note\'s fees, once', same(dedupe([...parse(HIST_AFRIMAT, 'JSE'), ...parse(EMAIL_AFRIMAT, 'JSE')])[0].costs, ea.costs));

console.log(`\n${failures === 0 ? 'ALL PASSED' : failures + ' CHECK(S) FAILED'}`);
process.exit(failures === 0 ? 0 : 1);
