// Funds and their houses.
//
// Nobody draws a logo for one ETF: every iShares fund shows the iShares mark. So a
// fund takes the mark of the HOUSE that runs it, and that has three ways to go wrong
// which nothing else here would notice:
//   - one house shown as several different marks (State Street once had five);
//   - a fund filed under the wrong house, because the board's own slug is wrong;
//   - a house tile that is really a company's. US:ANSS was Ansys until the ticker
//     went to a Leverage Shares fund, and for one build all 82 of that house's funds
//     carried the Ansys logo. Every automated check passed; a person saw it.
import assert from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { FUND_SLUG, CANONICAL_ART, effectiveSlugFor, issuerArtFor } from '../../tools/logo-sources.mjs';
import { fundArt, HOUSES, SA_HOUSES, HOUSE_TILE } from '../../tools/logo-funds.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { LOGO_MANIFEST, logoFor } = createRequire(import.meta.url)(join(ROOT, 'pb-content.js'));
const at = (key) => { const i = key.indexOf(':'); return logoFor(key.slice(i + 1), key.slice(0, i)); };
const file = (...a) => { const v = logoFor(...a); return v && v.f; };

test('every fund of one house shows one mark', () => {
  const files = new Map();
  let funds = 0;
  for (const key of Object.keys(FUND_SLUG)) {
    const i = key.indexOf(':');
    const art = effectiveSlugFor(key.slice(0, i), key.slice(i + 1));
    const v = LOGO_MANIFEST[key];
    if (!art || !v || !v.f) continue;
    funds++;
    (files.get(art) || files.set(art, new Set()).get(art)).add(v.f);
  }
  assert.ok(funds > 12000, `only ${funds} funds carry a mark`);
  const split = [...files].filter(([, f]) => f.size > 1).map(([a, f]) => `${a}: ${[...f].join(', ')}`);
  assert.deepStrictEqual(split, []);
});

test('the big houses, by eye: each has the tile a person picked for it', () => {
  for (const [art, key] of Object.entries(HOUSE_TILE)) {
    assert.ok(at(key) && at(key).f, `${art} is meant to use ${key}'s tile, which does not exist`);
  }
  // One well-known fund of each, on three exchanges.
  for (const [a, b] of [['US:IVV', 'LSE:CSPX'], ['US:VOO', 'LSE:VUSA'], ['US:SPY', 'US:XLE'], ['US:QQQ', 'LSE:SPXP']]) {
    assert.ok(at(a) && at(a).f, `${a} has no logo`);
    assert.strictEqual(at(a).f, at(b) && at(b).f, `${a} and ${b} are one house`);
  }
  assert.notStrictEqual(at('US:VOO').f, at('US:IVV').f);
});

test('nothing borrows another company\'s tile', () => {
  // A tile is named after the instrument it was built for. When that one has other
  // art than the instrument showing it, somebody has to look: these were, and are right. A new name
  // here means a stale tile (redo it: build-logos.mjs --add --redo KEY) or one more
  // to add after seeing it.
  const SEEN = new Set(('US-ARKB LSE-EGL FRA-CN2B US-CSIO US-GHY '   // ARK, Tortoise Ecofin, YourIndex, C&S, PGIM
    + 'LSE-0IVQ LSE-BGCG US-BAM US-BIL US-ESRT LSE-0ENN JSE-CLS '      // Gladstone, Baillie Gifford, Brookfield...
    + 'AMS-GLPG JSE-EOH LSE-LSE US-FI JSE-CSGOVI CRYPTO-MATIC '        // named after a ticker since given up
    + 'LSE-AO. LSE-RE. LSE-RM. LSE-VP. LSE-YU.').split(' '));
  const wrong = new Set();
  for (const key of Object.keys(LOGO_MANIFEST)) {
    const v = LOGO_MANIFEST[key];
    if (!v.f || v.f.startsWith('HOUSE-') || CANONICAL_ART[key]) continue;
    const i = key.indexOf(':'), want = effectiveSlugFor(key.slice(0, i), key.slice(i + 1));
    if (!want || issuerArtFor(key.slice(0, i), key.slice(i + 1))) continue; // shared on purpose
    const m = v.f.match(/^([A-Z]+)-(.+?)(?:-\d+)?\.png$/);
    const art = effectiveSlugFor(m[1], m[2]);
    if (art !== want && !SEEN.has(`${m[1]}-${m[2]}`)) wrong.add(`${key} (${want}): ${v.f} was built for ${art}`);
  }
  assert.deepStrictEqual([...wrong], []);
  assert.notStrictEqual(at('US:ANSS').f, 'US-ANSS.png', 'US-ANSS.png was the Ansys logo');
});

test('fundArt: the name decides when the board has the wrong house, or none', () => {
  assert.strictEqual(fundArt({ slug: 'coreshares', name: 'Leverage Shares Brent Oil ETC' }), 'leverage-shares');
  for (const h of HOUSES) {
    assert.strictEqual(fundArt({ slug: '', name: `${h.names[0]} Something UCITS ETF` }), h.art, h.names[0]);
  }
  // A house name has to be the whole word.
  assert.strictEqual(fundArt({ slug: '', name: 'Arkose Growth ETF' }), null);
  assert.strictEqual(fundArt({ slug: '', name: '' }), null);
});

test('a fund in no list gets its house from its name', () => {
  assert.strictEqual(file('ZZZZ', 'US', 'iShares Something New ETF'), at('US:IVV').f);
  assert.strictEqual(file('ZZZZ', 'LSE', 'Vanguard Something New UCITS ETF'), at('US:VOO').f);
  assert.strictEqual(file('ZZZZ', 'JSE', 'Satrix Something New ETF'), at('JSE:STX40').f);
  // A unit trust: its id is proof enough, whatever the name says.
  assert.strictEqual(file('F00000ABCD', 'JSE', 'Coronation Balanced Plus A'), at('JSE:CML').f);
  // The longest name wins: "First Trust" is not some shorter "First".
  assert.strictEqual(file('ZZZZ', 'US', 'First Trust Something ETF'), at('US:CIBR').f);
});

test('the same house name in South Africa and abroad is two houses', () => {
  const sa = file('ZZZZ', 'JSE', 'Amplify SCI Something Fund'), us = file('ZZZZ', 'US', 'Amplify Something ETF');
  assert.ok(sa && us);
  assert.notStrictEqual(sa, us);
});

test('the name rule declines when it is not sure', () => {
  assert.strictEqual(file('ZZZZ', 'US', 'Principal Something Inc'), null, 'a company, not a fund');
  assert.strictEqual(file('ZZZZ', 'US', 'Invesco Ltd'), null);
  assert.strictEqual(file('ZZZZ', 'US', 'Arkose Growth ETF'), null, 'only the start of a longer word');
  assert.strictEqual(file('ZZZZ', 'CRYPTO', 'Vanguard Coin Index'), null);
  assert.strictEqual(file('ZZZZ', 'US', 'My iShares Fund'), null, 'the house comes first in a fund name');
  assert.strictEqual(file('ZZZZ', 'US'), null);
  // A listed instrument keeps its own mark, whatever name comes with it.
  assert.strictEqual(file('AAPL', 'US', 'iShares Apple ETF'), at('US:AAPL').f);
});

test('South African repairs', () => {
  // 10X's funds drew 10x Genomics, a US biotech; FNB's Netflix notes drew NewGold.
  const same = (a, b) => assert.strictEqual(at(a).f, at(b).f, `${a} and ${b}`);
  same('JSE:ORBT30', 'JSE:ORBIGG');
  same('JSE:NEWUSD', 'JSE:NEWEUR');
  same('JSE:NFETNC', 'JSE:ADETNC');
  same('JSE:NFEMOM', 'JSE:ABG'); // NewFunds is Absa's, and is not NewGold
  assert.notStrictEqual(at('JSE:NFETNC').f, at('JSE:GLD').f);
  for (const h of SA_HOUSES) if (h.like) assert.ok(at(h.like) && at(h.like).f, `${h.names[0]} -> ${h.like} has no tile`);
  for (const h of SA_HOUSES) assert.ok(file('F00000ABCD', 'JSE', `${h.names[0]} Balanced Fund`), h.names[0]);
});

test('every row that knows the name passes it to the logo', () => {
  // The rule is worth nothing if a screen forgets the name. pb-views.js holds NUL
  // bytes, so it is read here rather than grepped.
  const src = readFileSync(join(ROOT, 'pb-views.js'), 'utf8');
  const calls = src.match(/createElement\(LogoMark, \{[^}]*\}/g) || [];
  assert.ok(calls.length >= 7, `found ${calls.length} LogoMark calls`);
  for (const c of calls) assert.match(c, /name: /, c);
  assert.match(src, /logoFor\(ticker, market, name\)/);
});
