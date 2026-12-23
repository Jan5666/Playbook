// The hand-written override lists in tools/logo-sources.mjs, pinned against
// what actually SHIPPED in pb-content.js.
//
// Every list here exists because a person looked at a mark and overruled the
// pipeline (2026-12-11 large-cap sweep): DENY ("a monogram beats this"),
// CANONICAL_ART ("use that listing's tile"), PARQET_WRONG ("Parqet's ticker
// tile belongs to the previous holder of the ticker") and LOCKUP_OK ("the
// legibility gate is wrong about this symbol"). Each one can rot without any
// other test noticing:
//   - a DENY entry whose key still ships a tile means the ruling never took
//     effect (an add-only build carries shipped entries over verbatim);
//   - a CANONICAL_ART source with no tile makes the alias silently resolve to
//     nothing;
//   - PARQET_WRONG is about Parqet's bare-ticker lookup, and rule #1 of the pack
//     is that a bare ticker never keys a lookup outside the US.
import assert from 'node:assert';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { TV_SLUG } from '../../tools/logo-tv-ids.mjs';
import {
  DENY, CANONICAL_ART, PARQET_WRONG, LOCKUP_OK, SLUG_NOW, ISSUERS, chainFor, issuerArtFor,
  effectiveSlugFor, isDenied,
} from '../../tools/logo-sources.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { LOGO_MANIFEST, logoFor } = createRequire(import.meta.url)(join(ROOT, 'pb-content.js'));
const resolve = (key) => {
  const i = key.indexOf(':');
  return logoFor(key.slice(i + 1), key.slice(0, i));
};

test('a denied key never ships a tile', () => {
  for (const key of DENY) {
    const v = resolve(key);
    assert.ok(!(v && v.f), `${key} is in DENY but ships ${v && v.f} — the ruling never took effect`);
  }
});

test('every CANONICAL_ART source ships a tile, and every shipped alias uses it', () => {
  for (const [alias, src] of Object.entries(CANONICAL_ART)) {
    const s = resolve(src);
    assert.ok(s && s.f, `${alias} -> ${src}, but ${src} has no tile to share`);
    assert.ok(existsSync(join(ROOT, 'logos', s.f)), `${src} -> ${s.f} is missing on disk`);
    if (!(alias in LOGO_MANIFEST)) continue; // not in the universe yet
    const a = resolve(alias);
    assert.strictEqual(a && a.f, s.f, `${alias} should carry ${src}'s tile (${s.f}), ships ${a && (a.f || a.c)}`);
  }
});

test('a fund house with an `art` key ships that key\'s tile on every fund', () => {
  const sources = new Set(Object.values(ISSUERS).map(i => i.art).filter(Boolean));
  for (const src of sources) assert.ok(resolve(src) && resolve(src).f, `issuer art ${src} has no tile`);
  for (const key of Object.keys(LOGO_MANIFEST)) {
    const i = key.indexOf(':');
    const src = issuerArtFor(key.slice(0, i), key.slice(i + 1));
    if (!src || src === key) continue;
    assert.strictEqual(resolve(key).f, resolve(src).f, `${key} should share ${src}'s tile`);
  }
});

test('nothing outside the US leans on Parqet, whose lookup is a bare ticker', () => {
  for (const key of [...PARQET_WRONG, ...Object.keys(LOCKUP_OK).filter(k => LOCKUP_OK[k] === 'parqet')]) {
    assert.ok(key.startsWith('US:'), `${key}: ticker-keyed overrides are only legal in the US market`);
  }
});

test('a renamed company never shows its former logo again', () => {
  // SLUG_NOW is by slug, so it has to reach every listing of the company: the share,
  // its preference shares and its Frankfurt or London line.
  let seen = 0;
  for (const [key, slug] of Object.entries(TV_SLUG)) {
    if (!(slug in SLUG_NOW)) continue;
    seen++;
    const i = key.indexOf(':'), art = effectiveSlugFor(key.slice(0, i), key.slice(i + 1));
    assert.notStrictEqual(art, slug, `${key} still asks for the retired logo "${slug}"`);
    if (SLUG_NOW[slug] === null && art === null) {
      assert.ok(isDenied(key), `${key} has no usable logo and must be denied`);
      const v = resolve(key);
      assert.ok(CANONICAL_ART[key] || !(v && v.f), `${key} should show letters, ships ${v && v.f}`);
    }
  }
  assert.ok(seen >= Object.keys(SLUG_NOW).length * 0.9, `only ${seen} listings match SLUG_NOW — stale slugs`);
});

test('a PARQET_WRONG key never asks Parqet', () => {
  for (const key of PARQET_WRONG) {
    const chain = chainFor('US', key.slice(3));
    assert.ok(!chain.some(c => c.source === 'parqet'), `${key} still offers a parqet candidate`);
  }
});

test('every LOCKUP_OK exemption names a source that key actually uses', () => {
  for (const [key, source] of Object.entries(LOCKUP_OK)) {
    const i = key.indexOf(':');
    const chain = chainFor(key.slice(0, i), key.slice(i + 1));
    assert.ok(chain.some(c => c.source === source),
      `${key}: LOCKUP_OK names '${source}', which is not in its chain — the exemption can never apply`);
  }
});
