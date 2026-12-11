// Luno crypto screenshot import: the reader (pb-import.js), the merge, the
// review's default ticks, and the money step that applies the trades
// (PBCore.applyCryptoTrades). Part of the MONEY GATE -- it changes holdings.
//
// The OCR fixtures below keep the exact LAYOUT and NOISE of real Tesseract output
// of Luno screens (status-bar junk, "XRP-0.168" with no space, a day read as "™",
// "@ 1,089,000" wrapped onto its own line, a price read as "geicloNele]o]", an
// amount that lost its last digit, values Luno truncates rather than rounds) --
// but every quantity and price is made up, because this repo is public.
// Run: node backend/test/luno-import.test.mjs
import PBImport from '../../pb-import.js';
import PBCore from '../../pb-core.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let failures = 0;
const near = (a, b, tol = 1e-9) => a != null && b != null && Math.abs(a - b) <= tol;
function check(label, cond, detail) {
  if (cond) console.log(`  ok   ${label}`);
  else { failures++; console.log(`  FAIL ${label}${detail !== undefined ? ' — ' + JSON.stringify(detail) : ''}`); }
}

// ── Fixtures ──────────────────────────────────────────────────────────────────
const SOL_COIN = `15:519 wl =F
&
(=) Solana
SOL 0.5862
Buy Sell Stake More
Balance SOL 0.58628607
R 590.12
OCTOBER 2026 A
® SOL -0.000996 08 Oct 26
Trading fee
~* SOL 0.249 08 Oct 26
Bought 0.2490 SOL/ZAR @ 1,750.00
JULY 2026 A
~* SOL 0.051234 25 Jul 26
Bought SOL 0.05123487 for R 60.00
FEBRUARY 2026 A
® SOL -0.00056 23 Feb 26
Trading fee
BH (i) (>) Be
Home Exchange Discover Pay
`;
// "0.148" is a real OCR slip of "0.1482": the column prints 4 decimals.
const SOL_TABLE = `15:499 ull = &
SOL/ZAR 1,009.00 v 000
Charts Order Book My Orders
My trades Market trades
OCTOBER 2026 A
| 8,19:00:13 435.75 1,750.00 0.2490
FEBRUARY 2026 A
| 23, 03:53:57 175.00 1,250.00 0.1400
| 10, 13:44:33 200.07 1,350.00 0.148
[Ty
A (c 2
Home Discover Pay
`;
const XRP_COIN = `15:5194 wll =
&
00 Ripple
XRP 30.7
Buy Sell Send More
Balance XRP 30.712345
R 420.10
JUNE 2026 A
® XRP-0.100 24 Jun 26
Trading fee
~~” XRP 25 24 Jun 26
Bought 25.00 XRP/ZAR @ 17.85
FEBRUARY 2026 A
~ XRP 0.832345 12 Feb 26
Bought XRP 0.832345 for R 19.10
® XRP-0.020 ™ Feb 26
Trading fee
: ] (2 (=) ag
Home Exchange Discover Pay
`;
const XRP_TABLE = `15:49 9 ull =
XRP/ZAR 13.6099 v oe
A faster exchange needs a new wallet to match it. To
place orders on this pair, you’ll need to fund a trading
wallet. Fund trading wallet.

Charts Order Book My Orders
My trades Market trades
JUNE 2026 A
| 24,17:26:01 446.2500 17.8500 25.00
FEBRUARY 2026 A
| 11, 08:08:01 110.0000 22.0000 5.00
[]
@ (2) B85
Home Discover Pay
`;
const BTC_COIN = `15:51 aw! 2
&
(5) Bitcoin
BTC 0.001500
Buy Sell Send More
Balance BTC 0.00150012
R 1,234.56
AUGUST 2026 A
“ BTC -0 25 Aug 26
Sold BTC 0.0000009 for R 1.00
JULY 2026 A
~ BTC 0.000002 28 Jul 26
Bought 0.000002 BTC/ZAR
@ 1,089,000
® BTC -0.000002 28 Jul 26
Trading fee
~ BTC 0.0006 28 Jul 26
Bought 0.000600 BTC/ZAR
@ 1,089,000
B (i) (>) i)
Home Exchange Discover Pay
`;
// Values are TRUNCATED by Luno: 0.0006 x 1,089,000 = 653.40 prints as "653".
const BTC_TABLE = `15:499 ull = &
BTC/ZAR 822,584 v os
Charts Order Book My Orders
My trades Market trades
JULY 2026 ZN
| 28, 00:40:21 2 1,089,000 0.000002
| 28, 00:40:11 653 1,089,000 0.000600
JUNE 2026 ZN
| 23, 08:08:30 399 1,050,000 0.000380
JANUARY 2026 ZN
| 29, 15:09:09 200 geicloNele]o] 0.000144
| 26, 07:14:02 498 1,425,000 0.000350
[Ty
A (c 2
Home Discover Pay
`;
const ETH_TABLE = `15:49 4 wl FT @
ETH/ZAR 25,484 v eee
Charts Order Book My Orders
My trades Market trades
AUGUST 2026 A
| 31, 01:41:35 1,000 39,000 0.025642
FEBRUARY 2026 A
| 11, 12:35:14 149 31,000 0.004838
AUGUST 2022 A
| 17, 07:41:58 2,000 32,000 0.062500
[]
A (c 2
Home Discover Pay
`;
// Tesseract's line boxes + the bars found in the image (pixel rows), as the app
// hands them over for the ETH table: the last row's bar is red.
const ETH_LINES = [
  { text: 'ETH/ZAR 25,484 v eee', y0: 203, y1: 257 },
  { text: '| 31, 01:41:35 1,000 39,000 0.025642', y0: 871, y1: 923 },
  { text: '| 11, 12:35:14 149 31,000 0.004838', y0: 1179, y1: 1231 },
  { text: '| 17, 07:41:58 2,000 32,000 0.062500', y0: 1795, y1: 1847 },
];
const ETH_MARKS = [
  { y0: 871, y1: 922, side: 'buy' }, { y0: 1179, y1: 1230, side: 'buy' }, { y0: 1795, y1: 1846, side: 'sell' },
];

const byKey = (list, side, date) => list.find(t => t.side === side && t.date === date);
const ids = (scan) => scan.trades.map(t => t.id);

// ── 1. Numbers ───────────────────────────────────────────────────────────────
console.log('lunoNum');
{
  const n = PBImport.lunoNum;
  check('thousands commas', n('1,089,000') === 1089000);
  check('commas + decimals', n('1,800.00') === 1800);
  check('rand prefix', n('R 50.00') === 50);
  check('plain decimal', n('0.4567') === 0.4567);
  check('OCR comma decimal', n('0,4567') === 0.4567);
  check('garbage is null', n('geicloNele]o]') === null);
  check('two dots is null', n('1.2.3') === null);
  check('mixed commas is null', n('1,2,3') === null);
}

// ── 2. Screen detection ──────────────────────────────────────────────────────
console.log('lunoScreenKind');
{
  const k = PBImport.lunoScreenKind;
  check('coin page', k(SOL_COIN) === 'coin');
  check('coin page with only a fee + balance', k('Balance SOL 0.5\nSOL -0.001 08 Oct 26\nTrading fee') === 'coin');
  check('scrolled coin page (no Balance line)', k('~ BTC 0.0006 28 Jul 26\nBought 0.000600 BTC/ZAR\n@ 1,089,000') === 'coin');
  check('trades table', k(SOL_TABLE) === 'trades');
  check('trades table under the yellow banner', k(XRP_TABLE) === 'trades');
  // Every multi-line Easy Equities fixture must NOT read as Luno -- the import
  // routes Luno first, so a false positive would swallow an EE screenshot.
  const eeSrc = readFileSync(join(ROOT, 'backend/test/ee-ocr-parse.test.mjs'), 'utf8');
  const eeTexts = [...eeSrc.matchAll(/`([^`]*)`/g)].map(m => m[1].replace(/\\n/g, '\n')).filter(s => s.includes('\n'));
  const hits = eeTexts.filter(s => k(s) !== null);
  check(`no Easy Equities fixture reads as Luno (${eeTexts.length} checked)`, eeTexts.length >= 10 && hits.length === 0, hits.map(s => s.slice(0, 60)));
  check('not Luno: plain text', k('Broadcom, 10, 800') === null);
}

// ── 3. Coin page ─────────────────────────────────────────────────────────────
console.log('coin page');
{
  const s = PBImport.parseLunoScreenshot(SOL_COIN);
  check('coin + balance', s.kind === 'coin' && s.coin === 'SOL' && s.balance === 0.58628607, s);
  check('two trades, two fees', s.trades.length === 2 && s.fees.length === 2, s);
  const ex = byKey(s.trades, 'buy', '2026-10-08');
  check('exchange buy: qty, price, value', ex && ex.kind === 'exchange' && ex.qty === 0.249 && ex.price === 1750 && near(ex.value, 435.75, 1e-6), ex);
  const inst = byKey(s.trades, 'buy', '2026-07-25');
  check('instant buy: price = value / qty', inst && inst.kind === 'instant' && inst.qty === 0.05123487 && near(inst.price, 60 / 0.05123487, 1e-6), inst);
  check('instant buy: a TRUNCATED head line is not a disagreement', inst && inst.flags.length === 0, inst && inst.flags);
  check('fees in coins, dated', s.fees.some(f => f.date === '2026-10-08' && f.qty === 0.000996) && s.fees.some(f => f.date === '2026-02-23' && f.qty === 0.00056), s.fees);
  const x = PBImport.parseLunoScreenshot(XRP_COIN);
  check('"XRP-0.168"-style head (no space) parses', x.fees.some(f => f.date === '2026-06-24' && near(f.qty, 0.1)), x.fees);
  const noDay = x.fees.find(f => !f.date);
  check('unreadable day keeps month, flagged', noDay && noDay.month === '2026-02' && noDay.flags.includes('no-day'), noDay);
  const b = PBImport.parseLunoScreenshot(BTC_COIN);
  const sell = b.trades.find(t => t.side === 'sell');
  check('instant sell', sell && sell.qty === 0.0000009 && near(sell.price, 1 / 0.0000009, 1e-3) && sell.date === '2026-08-25', sell);
  check('"@ price" wrapped onto its own line', b.trades.filter(t => t.kind === 'exchange' && t.price === 1089000).length === 2, b.trades);
}

// ── 4. Trades table ──────────────────────────────────────────────────────────
console.log('trades table');
{
  const s = PBImport.parseLunoScreenshot(SOL_TABLE);
  check('coin from the pair', s.kind === 'trades' && s.coin === 'SOL');
  check('three rows with times', s.trades.length === 3 && s.trades.every(t => /^\d\d:\d\d:\d\d$/.test(t.time)), s.trades);
  const fixed = byKey(s.trades, 'buy', '2026-02-10');
  check('dropped digit repaired from value / price (0.148 -> 0.1482)', fixed && fixed.qty === 0.1482 && fixed.flags.includes('repaired'), fixed);
  check('no bars -> side unknown, defaults to buy', s.trades.every(t => t.side === 'buy' && t.flags.includes('side-unknown')));
  const b = PBImport.parseLunoScreenshot(BTC_TABLE);
  const est = byKey(b.trades, 'buy', '2026-01-29');
  check('unreadable price estimated from value / amount', est && near(est.price, 200 / 0.000144, 0.01) && est.flags.includes('estimated'), est);
  const trunc = byKey(b.trades, 'buy', '2026-06-23');
  check('a truncated value ("399" for 399.00) is consistent', trunc && !trunc.flags.includes('check'), trunc);
  check('every truncated BTC value is consistent', b.trades.every(t => !t.flags.includes('check')), b.trades.map(t => t.flags));
  const e = PBImport.parseLunoScreenshot(ETH_TABLE, { lines: ETH_LINES, marks: ETH_MARKS });
  check('sides from the bars (buy, buy, sell)', e.trades.map(t => t.side).join() === 'buy,buy,sell', e.trades.map(t => t.side));
  check('the 2022 row is the sell', byKey(e.trades, 'sell', '2022-08-17') && byKey(e.trades, 'sell', '2022-08-17').qty === 0.0625);
  check('known sides carry no side-unknown flag', e.trades.every(t => !t.flags.includes('side-unknown')));
  const byIndex = PBImport.parseLunoScreenshot(ETH_TABLE, { marks: ETH_MARKS });
  check('no line boxes: bars map by order when counts match', byIndex.trades.map(t => t.side).join() === 'buy,buy,sell');
  const short = PBImport.parseLunoScreenshot(ETH_TABLE, { marks: ETH_MARKS.slice(0, 2) });
  check('counts differ and no boxes: side unknown, never guessed', short.trades.every(t => t.flags.includes('side-unknown')));
}

// ── 5. Bars in pixels ────────────────────────────────────────────────────────
console.log('lunoSideMarks');
{
  const fullW = 1206, stripW = 96, H = 2622;            // an iPhone screenshot's real size
  const px = new Uint8ClampedArray(stripW * H * 4);
  const paint = (x0, x1, y0, y1, rgb) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = (y * stripW + x) * 4; px[i] = rgb[0]; px[i + 1] = rgb[1]; px[i + 2] = rgb[2]; px[i + 3] = 255;
    }
  };
  paint(0, stripW - 1, 0, H - 1, [5, 16, 36]);            // Luno's dark navy
  paint(36, 44, 100, 151, [43, 191, 138]);                // green bar
  paint(36, 44, 300, 351, [232, 69, 47]);                 // red bar
  paint(20, stripW - 1, 500, 600, [43, 191, 138]);        // a wide green button
  paint(36, 44, 650, 652, [43, 191, 138]);                // a 3px speck
  paint(36, 44, 900, 1200, [43, 191, 138]);              // a tall green stripe (not a row bar)
  const m = PBImport.lunoSideMarks(px, stripW, H, fullW);
  check('finds exactly the two bars', m.length === 2, m);
  check('green = buy, red = sell, in order', m[0] && m[0].side === 'buy' && m[0].y0 === 100 && m[0].y1 === 151 && m[1] && m[1].side === 'sell' && m[1].y0 === 300, m);
}

// ── 6. Merge ─────────────────────────────────────────────────────────────────
console.log('merge');
{
  const solC = PBImport.parseLunoScreenshot(SOL_COIN), solT = PBImport.parseLunoScreenshot(SOL_TABLE);
  const m = PBImport.mergeLunoScans([solC, solT]);
  check('balance carried', m.balances.SOL === 0.58628607);
  check('4 SOL trades (Oct seen twice counts once)', m.trades.length === 4, m.trades.map(t => t.id));
  const oct = m.trades.find(t => t.date === '2026-10-08');
  check('merged from both screens', oct && oct.sources.length === 2);
  check('coin page settles the side', oct && oct.side === 'buy' && !oct.flags.includes('side-unknown'), oct && oct.flags);
  check('fee attached: coins = bought - fee, fee stays out of price', oct && near(oct.fee, 0.000996) && near(oct.coins, 0.248004) && oct.price === 1750, oct);
  check('table time kept', oct && oct.time === '19:00:13');
  const feb23 = m.trades.find(t => t.date === '2026-02-23');
  check("a coin-page fee finds the table's trade", feb23 && near(feb23.coins, 0.14 - 0.00056), feb23);
  check('instant buy has no fee', m.trades.find(t => t.kind === 'instant').fee === 0);
  check('chronological', m.trades.map(t => t.date).join() === '2026-02-10,2026-02-23,2026-07-25,2026-10-08', m.trades.map(t => t.date));
  check('stable ids', m.trades.find(t => t.date === '2026-10-08').id === 'luno:SOL:buy:2026-10-08:0.249', m.trades.map(t => t.id));

  const x = PBImport.mergeLunoScans([PBImport.parseLunoScreenshot(XRP_COIN), PBImport.parseLunoScreenshot(XRP_TABLE)]);
  const sum = x.trades.reduce((s, t) => s + (t.side === 'buy' ? t.coins : -t.coins), 0);
  check('XRP: a day-less fee attaches to the month\'s one exchange buy', near(x.trades.find(t => t.date === '2026-02-11').fee, 0.02), x.trades);
  check('XRP: scanned trades add up to the Luno balance exactly', near(sum, x.balances.XRP, 1e-9), { sum, bal: x.balances.XRP });
  check('XRP: no stray fee rows', x.trades.every(t => t.side !== 'fee'));

  const b = PBImport.mergeLunoScans([PBImport.parseLunoScreenshot(BTC_COIN), PBImport.parseLunoScreenshot(BTC_TABLE)]);
  const jul = b.trades.filter(t => t.date === '2026-07-28');
  check('BTC: two Jul 28 buys, each from both screens', jul.length === 2 && jul.every(t => t.sources.length === 2), jul);
  check('BTC: one fee shared pro rata by size', near(jul.reduce((s, t) => s + t.fee, 0), 0.000002) && near(jul.find(t => t.qty === 0.0006).fee, 0.000002 * 0.0006 / 0.000602), jul.map(t => t.fee));
  check('BTC: the sell is there', b.trades.some(t => t.side === 'sell' && t.qty === 0.0000009));
  check('BTC: estimated price still flagged (only one reading)', b.trades.find(t => t.date === '2026-01-29').flags.includes('estimated'));
  check('ids never use exponent notation', b.trades.every(t => !/e-/.test(t.id)), b.trades.map(t => t.id));

  // The same screenshot scanned twice is one set of trades, not two.
  const twice = PBImport.mergeLunoScans([PBImport.parseLunoScreenshot(SOL_TABLE), PBImport.parseLunoScreenshot(SOL_TABLE)]);
  check('same screen twice -> no duplicates', twice.trades.length === 3, ids(twice));
  // Two identical trades on ONE screen are two trades; a second screen showing
  // one of them again does not add a third.
  const dupScreen = SOL_TABLE.replace('| 23, 03:53:57 175.00 1,250.00 0.1400', '| 23, 03:53:57 175.00 1,250.00 0.1400\n| 23, 03:53:57 175.00 1,250.00 0.1400');
  const d = PBImport.mergeLunoScans([PBImport.parseLunoScreenshot(dupScreen), PBImport.parseLunoScreenshot(SOL_TABLE)]);
  const feb23s = d.trades.filter(t => t.date === '2026-02-23');
  check('two identical rows on one screen stay two', feb23s.length === 2, ids(d));
  check('...with distinct ids', feb23s.length === 2 && feb23s[0].id !== feb23s[1].id, feb23s.map(t => t.id));
  // A coin fee on a day with no scanned trade becomes its own row.
  const lone = PBImport.mergeLunoScans([PBImport.parseLunoScreenshot(SOL_COIN)]);
  const loose = lone.trades.find(t => t.side === 'fee');
  check("a fee whose trade wasn't scanned becomes a fee row", loose && loose.date === '2026-02-23' && loose.coins === 0.00056, lone.trades);
}

// ── 7. Default ticks (planCryptoImport) ──────────────────────────────────────
console.log('planCryptoImport');
{
  const solAll = PBImport.mergeLunoScans([PBImport.parseLunoScreenshot(SOL_COIN), PBImport.parseLunoScreenshot(SOL_TABLE)]).trades;
  const fresh = PBImport.planCryptoImport([], [], solAll);
  check('new coin: every trade ticked', fresh.rows.every(r => r.include), fresh.rows.map(r => r.reasons));
  check('new coin: after = sum of coins', near(fresh.coins[0].after, solAll.reduce((s, t) => s + t.coins, 0)), fresh.coins);

  // A holding entered by hand on 1 Jul: older trades are assumed to be in it.
  const addedAt = new Date(2026, 6, 1, 9, 0, 0).toISOString();
  const pos = [{ id: 'p1', ticker: 'SOL', market: 'CRYPTO', shares: 0.3, costBasis: 1300, costCurrency: 'ZAR', addedAt, purchaseDate: '2026-02-10' }];
  const manualTx = [{ id: 't1', type: 'buy', ticker: 'SOL', market: 'CRYPTO', shares: 0.3, price: 1300, date: '2026-02-10', createdAt: addedAt }];
  const p = PBImport.planCryptoImport(pos, manualTx, solAll);
  const inc = p.rows.filter(r => r.include).map(r => r.date).join();
  check('hand-entered holding: only trades after it was added are ticked', inc === '2026-07-25,2026-10-08', p.rows.map(r => [r.date, r.reasons]));
  check('...the rest say why', p.rows.filter(r => !r.include).every(r => r.reasons.includes('before-holding')));
  check('...after = held + new coins', near(p.coins[0].after, 0.3 + 0.05123487 + 0.248004));

  // Same day as the holding was added: the trade's time decides.
  const addedOct = new Date(2026, 9, 8, 15, 0, 0).toISOString();
  const pOct = PBImport.planCryptoImport([{ ...pos[0], addedAt: addedOct }], [], solAll);
  check('same day, traded after it was added (19:00 > 15:00) -> ticked', pOct.rows.find(r => r.date === '2026-10-08').include);
  const pOct2 = PBImport.planCryptoImport([{ ...pos[0], addedAt: new Date(2026, 9, 8, 21, 0, 0).toISOString() }], [], solAll);
  check('same day, traded before it was added (19:00 < 21:00) -> unticked', !pOct2.rows.find(r => r.date === '2026-10-08').include);

  // Already imported from Luno: matched exactly by ref, even years later.
  const lunoTx = [{ id: 't2', type: 'buy', ticker: 'SOL', market: 'CRYPTO', shares: 0.248004, price: 1750, date: '2026-10-08', source: 'luno', ref: 'luno:SOL:buy:2026-10-08:0.249', createdAt: '2026-10-09T08:00:00.000Z' }];
  const lunoPos = [{ ...pos[0], shares: 0.248004, addedAt: '2026-10-09T08:00:00.000Z' }];
  const p2 = PBImport.planCryptoImport(lunoPos, lunoTx, solAll);
  const oct = p2.rows.find(r => r.date === '2026-10-08');
  check('re-scan: an imported trade is recognised by its ref', !oct.include && oct.reasons.includes('recorded'), oct.reasons);
  check('re-scan: a holding the import itself created does not hide older trades', p2.rows.filter(r => r.date !== '2026-10-08').every(r => r.include), p2.rows.map(r => [r.date, r.reasons]));

  // Logged by hand with the same day and size -> recorded.
  const hand = [{ id: 't3', type: 'buy', ticker: 'SOL', market: 'CRYPTO', shares: 0.05123487, price: 1171, date: '2026-07-25', createdAt: '2026-07-25T10:00:00.000Z' }];
  const p3 = PBImport.planCryptoImport([], hand, solAll);
  check('a hand-logged trade (same day, same coins) is recorded', p3.rows.find(r => r.date === '2026-07-25').reasons.includes('recorded'));

  // ETH: the 2022 sell comes before any buy in Playbook -> unticked.
  const eth = PBImport.mergeLunoScans([PBImport.parseLunoScreenshot(ETH_TABLE, { lines: ETH_LINES, marks: ETH_MARKS })]).trades;
  const pe = PBImport.planCryptoImport([], [], eth);
  const sell = pe.rows.find(r => r.side === 'sell');
  check('a sell larger than the holding is unticked', !sell.include && sell.reasons.includes('exceeds'), sell);
  check('...the buys stay ticked', pe.rows.filter(r => r.side === 'buy').every(r => r.include));
  const forced = PBImport.checkCryptoRunning([], pe.rows.map(r => ({ ...r, include: true })));
  check('re-ticking it shows exceeds, without unticking', forced.rows.find(r => r.side === 'sell').exceeds && forced.rows.find(r => r.side === 'sell').include);
  const withEth = PBImport.planCryptoImport([{ ticker: 'ETH', market: 'CRYPTO', shares: 1, costBasis: 30000, costCurrency: 'ZAR', addedAt: '2020-01-01T00:00:00.000Z' }], [], eth);
  check('with enough ETH held, the sell is ticked', withEth.rows.find(r => r.side === 'sell').include, withEth.rows.find(r => r.side === 'sell').reasons);
}

// ── 8. Money step (PBCore.applyCryptoTrades) ─────────────────────────────────
console.log('applyCryptoTrades');
{
  let n = 0;
  const ctx = (extra) => ({ rates: { USD: 1, ZAR: 18.0 }, fxOn: { '2026-10-08': 17.5, '2026-07-25': 17.8 }, today: '2026-12-11',
    nowIso: '2026-12-11T10:00:00.000Z', uid: () => 'id' + (++n), names: { SOL: 'Solana', BTC: 'Bitcoin' }, ...extra });
  const buy = { id: 'luno:SOL:buy:2026-10-08:0.25', coin: 'SOL', side: 'buy', date: '2026-10-08', qty: 0.25, fee: 0.001, coins: 0.249, price: 2400 };

  const r1 = PBCore.applyCryptoTrades([], [buy], ctx());
  const p1 = r1.positions[0];
  check('new coin: holds the NET coins', p1 && p1.shares === 0.249, p1);
  check('new coin: cost per coin = trade price (fee not in cost)', p1.costBasis === 2400 && p1.costCurrency === 'ZAR');
  check('new coin: total cost is coins x price, not the rand spent', near(p1.shares * p1.costBasis, 597.6, 1e-6) && p1.shares * p1.costBasis < 600);
  check('new coin: FX at cost = the trade day\'s rate', p1.fxRateAtCost === 17.5 && p1.fxBase === 'USD');
  check('new coin: dated, named, on CRYPTO', p1.purchaseDate === '2026-10-08' && p1.name === 'Solana' && p1.market === 'CRYPTO' && p1.ticker === 'SOL');
  const t1 = r1.transactions[0];
  check('buy transaction: ZAR, ref, source', t1.type === 'buy' && t1.currency === 'ZAR' && t1.ref === buy.id && t1.source === 'luno' && t1.shares === 0.249 && t1.price === 2400, t1);
  check('buy transaction notes the fee', /fee 0\.001 SOL/.test(t1.notes), t1.notes);
  check('counts', r1.counts.buys === 1 && r1.counts.added === 1 && r1.counts.skipped === 0, r1.counts);

  // Top-up of a ZAR-costed holding: plain weighted average.
  const zarPos = [{ id: 'z', ticker: 'SOL', market: 'CRYPTO', shares: 0.1, costBasis: 1500, costCurrency: 'ZAR', fxRateAtCost: 18.2, fxBase: 'USD' }];
  const frozen = JSON.stringify(zarPos);
  const r2 = PBCore.applyCryptoTrades(zarPos, [{ ...buy, coins: 0.2, fee: 0, qty: 0.2 }], ctx());
  check('top-up (ZAR): weighted average', near(r2.positions[0].shares, 0.3) && near(r2.positions[0].costBasis, 2100, 1e-9), r2.positions[0]);
  check('top-up (ZAR): same-currency rate rule (newest lot wins)', r2.positions[0].fxRateAtCost === 17.5);
  check('input positions are not mutated', JSON.stringify(zarPos) === frozen);

  // Top-up of a USD-costed holding: converted at the TRADE DAY's rate, not today's.
  const usdPos = [{ id: 'u', ticker: 'BTC', market: 'CRYPTO', shares: 0.001, costBasis: 60000, fxRateAtCost: 1, fxBase: 'USD' }];
  const r3 = PBCore.applyCryptoTrades(usdPos, [{ id: 'b', coin: 'BTC', side: 'buy', date: '2026-10-08', qty: 0.001, fee: 0, coins: 0.001, price: 1100000 }], ctx());
  const usdLot = 1100000 / 17.5;
  check('top-up (USD cost): ZAR lot converted at the trade-day rate', near(r3.positions[0].costBasis, (60000 + usdLot) / 2, 1e-6), r3.positions[0]);
  check('top-up (USD cost): keeps its own FX-at-cost', r3.positions[0].fxRateAtCost === 1 && !r3.positions[0].costCurrency);

  // Sells.
  const held = [{ id: 'h', ticker: 'SOL', market: 'CRYPTO', shares: 0.5, costBasis: 1600, costCurrency: 'ZAR' }];
  const sell = { id: 's', coin: 'SOL', side: 'sell', date: '2026-10-08', qty: 0.2, fee: 0, coins: 0.2, price: 2000 };
  const r4 = PBCore.applyCryptoTrades(held, [sell], ctx());
  check('partial sell: fewer coins, same cost per coin', near(r4.positions[0].shares, 0.3) && r4.positions[0].costBasis === 1600);
  check('sell transaction in ZAR', r4.transactions[0].type === 'sell' && r4.transactions[0].price === 2000 && r4.transactions[0].currency === 'ZAR' && r4.transactions[0].shares === 0.2);
  const r5 = PBCore.applyCryptoTrades(held, [{ ...sell, qty: 0.6, coins: 0.6 }], ctx());
  check('a sell larger than the holding is skipped, not clamped', r5.positions[0].shares === 0.5 && r5.counts.skipped === 1 && r5.transactions.length === 0, r5);
  const r6 = PBCore.applyCryptoTrades(held, [{ ...sell, qty: 0.5, coins: 0.5 }], ctx());
  check('selling it all closes the position', r6.positions.length === 0 && r6.counts.sells === 1);
  const tiny = [{ id: 't', ticker: 'BTC', market: 'CRYPTO', shares: 0.00005, costBasis: 1e6, costCurrency: 'ZAR' }];
  const r7 = PBCore.applyCryptoTrades(tiny, [{ id: 'x', coin: 'BTC', side: 'sell', date: '2026-10-08', qty: 0.00002, coins: 0.00002, price: 1.2e6 }], ctx());
  check('a small BTC holding survives a partial sale (relative threshold)', r7.positions.length === 1 && near(r7.positions[0].shares, 0.00003, 1e-12), r7.positions);
  const r8 = PBCore.applyCryptoTrades(held, [{ id: 'f', coin: 'SOL', side: 'fee', date: '2026-02-23', qty: 0.00056, fee: 0, coins: 0.00056, price: null }], ctx());
  check('a stray fee trims coins and costs nothing', near(r8.positions[0].shares, 0.5 - 0.00056) && r8.positions[0].costBasis === 1600 && r8.transactions[0].type === 'fee' && r8.transactions[0].price === 0);
  check('a sell with no holding is skipped', PBCore.applyCryptoTrades([], [sell], ctx()).counts.skipped === 1);

  // Order: trades apply oldest first, whatever order they arrive in.
  const r9 = PBCore.applyCryptoTrades([], [
    { id: 's2', coin: 'SOL', side: 'sell', date: '2026-10-09', qty: 0.1, coins: 0.1, price: 1900 },
    { id: 'b2', coin: 'SOL', side: 'buy', date: '2026-10-08', qty: 0.3, fee: 0, coins: 0.3, price: 1800 },
  ], ctx());
  check('applied chronologically (buy, then sell)', r9.positions.length === 1 && near(r9.positions[0].shares, 0.2) && r9.counts.skipped === 0, r9);
  check('a buy with no price is skipped', PBCore.applyCryptoTrades([], [{ ...buy, price: null }], ctx()).counts.skipped === 1);

  // End to end on the fixtures: the XRP holding equals Luno's balance.
  const x = PBImport.mergeLunoScans([PBImport.parseLunoScreenshot(XRP_COIN), PBImport.parseLunoScreenshot(XRP_TABLE)]);
  const plan = PBImport.planCryptoImport([], [], x.trades);
  const applied = PBCore.applyCryptoTrades([], plan.rows.filter(r => r.include), ctx({ fxOn: {} }));
  check('end to end: XRP holding = Luno balance', near(applied.positions[0].shares, x.balances.XRP, 1e-9), applied.positions[0]);
  check('end to end: cost per coin is the coin-weighted trade price', near(applied.positions[0].costBasis,
    (24.9 * 17.85 + 0.832345 * (19.10 / 0.832345) + 4.98 * 22) / 30.712345, 1e-9), applied.positions[0].costBasis);
}

// ── 8b. Order details (Exchange -> tap an order) ─────────────────────────────
// Real OCR of this screen keeps ONLY the values: every grey label (ORDER TYPE,
// STATUS, LIMIT PRICE, FILLED AMOUNT, VALUE, FEE...) drops out on the navy
// background, the title wraps after "for", and the status icon reads as "@".
const ORDER_ETH = `11:52 71 THR 64
¢«
Bought ETH 0.012000 for
R 41,500 / ETH
Limit
Completed @
3 December 2026 at 09:12
R 41,500
Good till cancelled
ETH 0.012000
ETH 0.012000
3 December 2026 at 11:40
R 498
ETH 0.000048
@ (>) :)
Home Discover Pay
`;
// The same trade on the coin page: its card, and its fee as a separate card.
const ETH_COIN_DEC = `15:51 aw! 2
&
(5) Ethereum
Buy Sell Send More
Balance ETH 0.04
R 1,234.56
DECEMBER 2026 A
® ETH -0.000048 03 Dec 26
Trading fee
~ ETH 0.012 03 Dec 26
Bought 0.012000 ETH/ZAR
@ 41,500
B (i) (>) i)
Home Exchange Discover Pay
`;
// The same order, filled in two parts, as the table and coin page list it --
// plus an unrelated buy earlier that day.
const ETH_TABLE_DEC = `15:49 4 wl FT @
ETH/ZAR 41,480 v eee
Charts Order Book My Orders
My trades Market trades
DECEMBER 2026 A
| 03, 11:40:02 290 41,500 0.007000
| 03, 11:39:58 207 41,500 0.005000
| 03, 08:15:31 124 41,500 0.003000
`;
const ETH_COIN_SPLIT = `15:51 aw! 2
DECEMBER 2026 A
® ETH -0.000028 03 Dec 26
Trading fee
~ ETH 0.007 03 Dec 26
Bought 0.007000 ETH/ZAR
@ 41,500
® ETH -0.00002 03 Dec 26
Trading fee
~ ETH 0.005 03 Dec 26
Bought 0.005000 ETH/ZAR
@ 41,500
Home Exchange Discover Pay
`;
// A sell: Luno takes this fee in RAND, so it changes no coins.
const ORDER_BTC_SELL = `10:03 71 THR 80
¢«
Sold BTC 0.002000 for
R 1,250,000 / BTC
Limit
Completed @
5 December 2026 at 09:58
R 1,250,000
Good till cancelled
BTC 0.002000
BTC 0.002000
5 December 2026 at 10:02
R 2,500
R 10.00
Home Discover Pay
`;
const orderVariant = (o) => ORDER_ETH
  .replace('Completed @', o.status || 'Completed @')
  .replace('ETH 0.012000\nETH 0.012000', o.amounts || 'ETH 0.012000\nETH 0.012000')
  .replace('R 498\n', o.value != null ? o.value + '\n' : 'R 498\n')
  .replace('ETH 0.000048\n', o.fee != null ? o.fee + '\n' : 'ETH 0.000048\n');
console.log('order details');
{
  const k = PBImport.lunoScreenKind;
  check('order details read as an order, not a coin page', k(ORDER_ETH) === 'order' && k(ORDER_BTC_SELL) === 'order');
  check('the coin pages still read as coin pages', k(BTC_COIN) === 'coin' && k(ETH_COIN_DEC) === 'coin');

  const o = PBImport.parseLunoScreenshot(ORDER_ETH, { shot: 'o1' });
  const t = o.trades[0];
  check('one trade off the order screen', o.kind === 'order' && o.coin === 'ETH' && o.trades.length === 1 && o.skipped === 0, o);
  check('order: side, coin, kind, source', t.side === 'buy' && t.coin === 'ETH' && t.kind === 'exchange' && t.src === 'order');
  check('order: dated by its COMPLETION, not its creation', t.date === '2026-12-03' && t.time === '11:40', t);
  check('order: the FILLED amount', t.qty === 0.012 && t.qtyDp === 6);
  check('order: "for R 41,500 / ETH" is a price PER COIN, not a total', t.price === 41500 && near(t.value, 498), t);
  check('order: its own fee, in coins', t.orderFee === 0.000048 && t.feeCash == null);
  check('order: no flags', t.flags.length === 0, t.flags);

  const alone = PBImport.mergeLunoScans([PBImport.parseLunoScreenshot(ORDER_ETH, { shot: 'a' })]);
  const a = alone.trades[0];
  check('merged alone: wallet gets bought minus fee', alone.trades.length === 1 && near(a.coins, 0.011952, 1e-12) && a.fee === 0.000048, a);
  check('merged alone: id', a.id === 'luno:ETH:buy:2026-12-03:0.012', a.id);

  for (const order of [['coin', 'order'], ['order', 'coin']]) {
    const scans = order.map((w, i) => PBImport.parseLunoScreenshot(w === 'coin' ? ETH_COIN_DEC : ORDER_ETH, { shot: 'c' + i }));
    const m = PBImport.mergeLunoScans(scans);
    check(`order + its coin page (${order.join(' then ')}): one trade, fee counted ONCE`,
      m.trades.length === 1 && near(m.trades[0].fee, 0.000048, 1e-12) && near(m.trades[0].coins, 0.011952, 1e-12)
      && m.trades[0].sources.includes('coin') && m.trades[0].sources.includes('order'), m.trades);
  }
  const twice = PBImport.mergeLunoScans([PBImport.parseLunoScreenshot(ORDER_ETH, { shot: 'x' }), PBImport.parseLunoScreenshot(ORDER_ETH, { shot: 'y' })]);
  check('the same order on two screenshots counts once', twice.trades.length === 1, twice.trades.length);

  // Filled in two parts: the table lists two rows, the order one total.
  for (const order of [['table', 'order'], ['order', 'table']]) {
    const scans = order.map((w, i) => PBImport.parseLunoScreenshot(w === 'table' ? ETH_TABLE_DEC : ORDER_ETH, { shot: 't' + i }));
    const m = PBImport.mergeLunoScans(scans);
    const fills = m.trades.filter(x => x.sources.includes('order'));
    const other = m.trades.filter(x => !x.sources.includes('order'));
    check(`part-filled order + table (${order.join(' then ')}): the fills ARE the order`, m.trades.length === 3 && fills.length === 2 && other.length === 1, m.trades);
    check('  the fills keep their own times and become buys', fills.every(x => x.side === 'buy' && /^11:(39:58|40:02)$/.test(x.time) && !x.flags.includes('side-unknown')), fills);
    check('  the order\'s fee is shared pro rata', near(fills.reduce((s, x) => s + x.fee, 0), 0.000048, 1e-12)
      && near((fills.find(x => x.qty === 0.007) || {}).fee, 0.000028, 1e-12), fills.map(x => [x.qty, x.fee]));
    check('  the unrelated buy that day is untouched', other[0].qty === 0.003 && other[0].fee === 0 && other[0].time === '08:15:31', other[0]);
  }
  const split = PBImport.mergeLunoScans([ETH_COIN_SPLIT, ORDER_ETH].map((w, i) => PBImport.parseLunoScreenshot(w, { shot: 's' + i })));
  check('part-filled order + coin page with a card and a fee per fill: fee once, no stray fee rows',
    split.trades.length === 2 && split.trades.every(x => x.side === 'buy') && near(split.trades.reduce((s, x) => s + x.fee, 0), 0.000048, 1e-12)
    && near(split.trades.reduce((s, x) => s + x.coins, 0), 0.011952, 1e-12), split.trades);

  const sell = PBImport.parseLunoScreenshot(ORDER_BTC_SELL, { shot: 'b' }).trades[0];
  check('sell order: side, filled amount, per-coin price', sell.side === 'sell' && sell.qty === 0.002 && sell.price === 1250000 && sell.date === '2026-12-05' && sell.time === '10:02', sell);
  check('sell order: the fee is in RAND', sell.feeCash === 10 && sell.orderFee == null, sell);
  const sm = PBImport.mergeLunoScans([PBImport.parseLunoScreenshot(ORDER_BTC_SELL, { shot: 'b2' })]).trades[0];
  check('sell order merged: coins sold unchanged by a rand fee', sm.coins === 0.002 && sm.fee === 0 && sm.feeCash === 10, sm);

  const part = PBImport.parseLunoScreenshot(orderVariant({ status: 'Cancelled', amounts: 'ETH 0.012000\nETH 0.004000', value: 'R 166', fee: 'ETH 0.000016' }), { shot: 'p' }).trades[0];
  check('part-filled then cancelled: counts only the filled part', part && part.qty === 0.004 && part.price === 41500 && part.orderFee === 0.000016 && part.flags.includes('partial'), part);
  const none = PBImport.parseLunoScreenshot(orderVariant({ status: 'Cancelled', amounts: 'ETH 0.012000\nETH 0.000000', value: 'R 0', fee: 'ETH 0.00000000' }), { shot: 'n' });
  check('cancelled with nothing filled: no trade', none.trades.length === 0 && none.skipped === 1, none);
  const better = PBImport.parseLunoScreenshot(orderVariant({ value: 'R 490' }), { shot: 'v' }).trades[0];
  check('filled below the limit: price from value / filled, flagged', near(better.price, 40833.33, 1e-9) && better.flags.includes('estimated'), better);
  const misread = PBImport.parseLunoScreenshot(orderVariant({ fee: 'ETH 0.004800' }), { shot: 'f' }).trades[0];
  check('a "fee" of 40% is a misread: dropped and flagged', misread.orderFee == null && misread.flags.includes('check'), misread);

  // "for R <n> / COIN" is never an instant buy's TOTAL, whatever else is on the
  // screen (as a total, 0.0006 BTC for R1,089,000 is R1.8bn per coin). Before
  // this screen was known it would have been read exactly that way.
  const stray = PBImport.parseLunoScreenshot('Balance BTC 0.1\n~ BTC 0.0006 28 Jul 26\nBought BTC 0.000600 for R 1,089,000 / BTC\n', { shot: 'g' });
  check('a per-coin title never reads as an instant buy total', stray.trades.length === 1 && stray.trades[0].price === 1089000
    && stray.trades[0].flags.includes('no-day'), stray);

  const MARKET = `Bought ETH 0.012000 for R 498\nMarket\nCompleted\n3 December 2026 at 09:12\nETH 0.012000\nETH 0.012000\n3 December 2026 at 09:12\nR 498\nETH 0.000048\n`;
  check('market order: detected by its order type', k(MARKET) === 'order');
  const mk = PBImport.parseLunoScreenshot(MARKET, { shot: 'm' }).trades[0];
  check('market order: "for R 498" is the total, price = value / filled', mk.kind === 'exchange' && near(mk.price, 41500, 1e-9) && mk.flags.includes('estimated') && mk.orderFee === 0.000048, mk);

  // Through planning and the money step.
  let n = 0;
  const ctx = { rates: { USD: 1, ZAR: 18 }, fxOn: { '2026-12-03': 17.6, '2026-12-05': 17.7 }, today: '2026-12-11',
    nowIso: '2026-12-11T10:00:00.000Z', uid: () => 'o' + (++n), names: { ETH: 'Ethereum', BTC: 'Bitcoin' } };
  const plan = PBImport.planCryptoImport([], [], alone.trades);
  check('a new order is ticked', plan.rows.length === 1 && plan.rows[0].include, plan.rows);
  const r = PBCore.applyCryptoTrades([], plan.rows, ctx);
  check('applied: holding = filled minus fee, at the order price', near(r.positions[0].shares, 0.011952, 1e-12) && r.positions[0].costBasis === 41500, r.positions[0]);
  check('applied: the fee is noted', r.transactions[0].notes === 'Luno - fee 0.000048 ETH (not in cost)', r.transactions[0].notes);
  const btc = [{ id: 'b', ticker: 'BTC', market: 'CRYPTO', shares: 0.005, costBasis: 1100000, costCurrency: 'ZAR' }];
  const rs = PBCore.applyCryptoTrades(btc, [{ id: sm.id, coin: 'BTC', side: 'sell', date: sm.date, qty: sm.qty, fee: sm.fee, coins: sm.coins, price: sm.price, feeCash: sm.feeCash }], ctx);
  check('applied sell: rand fee leaves the coins alone', near(rs.positions[0].shares, 0.003, 1e-12) && rs.positions[0].costBasis === 1100000, rs.positions[0]);
  check('applied sell: rand fee noted', rs.transactions[0].notes === 'Luno - fee 10.00 ZAR' && rs.transactions[0].price === 1250000, rs.transactions[0]);
  const again = PBImport.planCryptoImport(r.positions, r.transactions, alone.trades);
  check('scanned again after applying: already in Playbook', !again.rows[0].include && again.rows[0].reasons.includes('recorded'), again.rows[0]);
}

// ── 9. Wiring guards ─────────────────────────────────────────────────────────
console.log('wiring');
{
  const app = readFileSync(join(ROOT, 'app.js'), 'utf8');
  const modals = readFileSync(join(ROOT, 'pb-modals.js'), 'utf8');
  check('app.js applies trades through PBCore (no copy of the money step)', app.includes('PBCore.applyCryptoTrades(') && !/function applyCryptoTrades/.test(app));
  check('app.js routes Luno screens to the side-bar scan', app.includes('PBImport.lunoScreenKind(') && app.includes('PBImport.lunoSideMarks('));
  check('the import sheet reads Luno screens through PBImport', modals.includes('PBImport.parseLunoScreenshot(') && modals.includes('PBImport.mergeLunoScans('));
  check('the review defaults through planCryptoImport', modals.includes('PBImport.planCryptoImport('));
  check('importCryptoTrades is read-only in preview', /importCryptoTrades: guardPreview\(importCryptoTrades\)/.test(app));
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
