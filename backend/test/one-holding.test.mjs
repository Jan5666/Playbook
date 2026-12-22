// One listing is one holding (BUG_REPORT #2, 2026-12-22).
//   node backend/test/one-holding.test.mjs
// Editing NVDA's ticker to AAPL while AAPL was held left two AAPL rows, and a sale
// of 1 share then took 1 off EACH of them. The kernels behind the edit, the sale and
// the startup fold live in pb-core; the "unchanged" checks pin what app.js did inline.
import { readFileSync } from 'node:fs';
import PBCore from '../../pb-core.js';
const { applyPositionEdit, applySale, mergeDuplicatePositions, mergeTopUp } = PBCore;

let failures = 0;
const ok = (n, c, got) => { console.log(`${c ? '  ok  ' : ' FAIL '} ${n}${c ? '' : '  — got ' + JSON.stringify(got)}`); if (!c) failures++; };
const near = (a, b) => Math.abs(a - b) < 1e-9;
const pos = (id, ticker, shares, costBasis, o = {}) => ({ id, ticker, market: 'US', shares, costBasis, notes: '', purchaseDate: '2026-01-02', fxRateAtCost: 1, ...o });
const rates = { USD: 1, ZAR: 18 };
const ctx = { fxRates: { rates }, today: '2026-12-22', historicalFx: null };

// ── the reported steps ──
const aapl = pos('a', 'AAPL', 6, 195, { name: 'Apple', notes: 'core' }), nvda = pos('n', 'NVDA', 6, 128, { name: 'NVIDIA', notes: 'ai' });
let r = applyPositionEdit([aapl, nvda], 'n', { ticker: 'AAPL', market: 'US', shares: 6, costBasis: 128, notes: 'ai', name: null }, ctx);
ok('edit to a held ticker leaves ONE row', r.positions.length === 1, r.positions);
ok('12 shares at the average Add gives', r.positions[0].shares === 12 && near(r.positions[0].costBasis, 161.5)
  && near(r.positions[0].costBasis, mergeTopUp(aapl, 6, 128, 'USD', 1, rates).costBasis), r.positions[0]);
ok('the row already there keeps its identity, notes joined', r.positions[0].id === 'a' && r.positions[0].name === 'Apple' && r.positions[0].notes === 'core; ai', r.positions[0]);
ok('merged row is reported back', r.merged === r.positions[0]);
let after = applySale(r.positions, 'AAPL', 'US', 1, rates);
ok('selling 1 takes exactly 1 off', after.length === 1 && after[0].shares === 11, after);

// ── legacy duplicates (e.g. a restored backup) before the startup fold runs ──
const dup = [pos('a', 'AAPL', 6, 195), pos('b', 'AAPL', 6, 128)];
after = applySale(dup, 'AAPL', 'US', 1, rates);
ok('sale over two rows removes 1 in total (was 2)', after.reduce((s, p) => s + p.shares, 0) === 11 && after.length === 1, after);
ok('...at the blended average', near(after[0].costBasis, 161.5), after);

// ── unchanged behaviour ──
r = applyPositionEdit([aapl, nvda], 'n', { shares: 7 }, ctx);
ok('a plain edit touches only its row', r.merged === null && r.positions[0] === aapl && r.positions[1].shares === 7 && r.positions[1].costBasis === 128, r);
r = applyPositionEdit([aapl, nvda], 'n', { ticker: 'AMD' }, ctx);
ok('re-pointing to a ticker not held keeps the row', r.merged === null && r.positions[1].id === 'n' && r.positions[1].ticker === 'AMD', r);
const jse = pos('j', 'STX40', 10, 90, { market: 'JSE', fxRateAtCost: 18 }), tfsa = pos('t', 'STX40', 5, 80, { market: 'TFSA', fxRateAtCost: 18 });
r = applyPositionEdit([jse, tfsa], 't', { shares: 6 }, ctx);
ok('JSE and TFSA rows of one share stay separate accounts', r.positions.length === 2 && r.merged === null, r);
ok('moving the JSE row into TFSA combines', applyPositionEdit([jse, tfsa], 'j', { market: 'TFSA' }, ctx).positions.length === 1);
ok('unknown id is a no-op', applyPositionEdit([aapl], 'zz', { shares: 1 }, ctx).positions[0] === aapl);
ok('sale of the whole holding closes it', applySale([aapl, nvda], 'AAPL', 'US', 6, rates).map(p => p.id).join() === 'n');
ok('remainder up to 0.0001 closes it', applySale([pos('x', 'X', 1, 5)], 'X', 'US', 0.99995, rates).length === 0);
ok('sale leaves the average cost and other rows alone', (() => { const n = applySale([aapl, nvda], 'AAPL', 'US', 2, rates); return n[0].costBasis === 195 && n[0].shares === 4 && n[1] === nvda; })());
const clean = [aapl, nvda];
ok('startup fold returns the SAME array when there is nothing to do', mergeDuplicatePositions(clean, rates) === clean);
const f = mergeDuplicatePositions([pos('a', 'X', 1, 10, { fxRateAtCost: 15, notes: 'p' }), nvda, pos('b', 'X', 3, 20, { fxRateAtCost: 18, notes: 'q' })], null);
ok('startup fold: first row wins id + FX rate, notes join, order kept', f.length === 2 && f[0].id === 'a' && f[0].fxRateAtCost === 15 && f[0].notes === 'p; q' && f[0].shares === 4 && f[0].costBasis === 17.5 && f[1] === nvda, f);

// ── costs booked in different currencies ──
const usd = pos('u', 'BTC', 1, 60000, { market: 'CRYPTO' }), zar = pos('z', 'BTC', 1, 1800000, { market: 'CRYPTO', costCurrency: 'ZAR', fxRateAtCost: 18 });
ok('rand cost is converted before averaging into a dollar row', near(mergeDuplicatePositions([usd, zar], rates)[0].costBasis, 80000));
ok('no rate: rows stay apart rather than averaging rands with dollars', mergeDuplicatePositions([usd, zar], null).length === 2);
after = applySale([usd, zar], 'BTC', 'CRYPTO', 1.5, null);
ok('...and a sale still removes only what was sold', after.length === 1 && after[0].id === 'z' && near(after[0].shares, 0.5), after);

// ── the modal says so before saving ──
const modals = readFileSync(new URL('../../pb-modals.js', import.meta.url), 'utf8');
ok('edit confirmation previews with the same kernel', /PBCore\.applyPositionEdit\(positions/.test(modals) && /Combine holdings/.test(modals));

console.log(failures ? `\n${failures} test(s) failed` : '\nAll one-holding tests passed');
process.exit(failures ? 1 : 0);
