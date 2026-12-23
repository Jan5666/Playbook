// The packed form of the logo manifest: how build-logos.mjs WRITES it. The app
// READS it in pb-content.js (logoIndex), and logo-manifest.test.mjs proves the
// two agree by round-tripping the shipped pack.
//
// One row per instrument was fine at 5 900 rows and is not at 24 000: spelling
// `"US:IVV": {"f":"US-ACWI.png"},` for every iShares fund would have made
// pb-content.js, which the app downloads and parses on every cold start, five
// times bigger. Funds share a few hundred marks between them, so the pack lists
// each file ONCE with the instruments that use it, and a market once per run of
// its tickers: `US: IVV AGG LSE: CSPX`.

// ['US:IVV', 'LSE:CSPX', ...] -> 'LSE: CSPX US: IVV' (sorted, so a rebuild that
// changes nothing writes the same bytes). `wrap` breaks a long list into one line
// per market and first letter, which is what keeps a git diff readable.
export function packKeys(keys, wrap = false) {
  const byMarket = new Map();
  for (const k of [...keys].sort()) {
    const i = k.indexOf(':');
    const m = k.slice(0, i), t = k.slice(i + 1);
    if (!m || !t || /[\s:`$\\]/.test(t)) throw new Error(`cannot pack key ${k}`);
    (byMarket.get(m) || byMarket.set(m, []).get(m)).push(t);
  }
  const out = [];
  for (const [m, ts] of byMarket) {
    if (!wrap) { out.push(`${m}: ${ts.join(' ')}`); continue; }
    const lines = [];
    let last = null;
    for (const t of ts) {
      if (t[0] !== last) { lines.push([]); last = t[0]; }
      lines[lines.length - 1].push(t);
    }
    out.push(`${m}: ${lines.map(l => l.join(' ')).join('\n')}`);
  }
  return out.join(wrap ? '\n' : ' ');
}

// The inverse, for the tools (the app has its own copy: logoIndex in pb-content.js).
export function unpackKeys(packed) {
  const out = [];
  let m = '';
  for (const w of packed.split(/\s+/)) {
    if (w.endsWith(':')) m = w.slice(0, -1);
    else if (w) out.push(`${m}:${w}`);
  }
  return out;
}

const WRAP_OVER = 60; // keys; a short list stays on its own single line
const q = (keys) => (keys.length > WRAP_OVER
  ? '`' + packKeys(keys, true) + '`'
  : JSON.stringify(packKeys(keys)));

// manifest: { 'US:AAPL': { f } | { c } }; houses / saHouses: [[file, 'a|b'], ...]
export function packManifest(manifest, houses = [], saHouses = []) {
  const own = [], shared = new Map(), chip = new Map();
  for (const [k, v] of Object.entries(manifest)) {
    if (v.f && v.f === `${k.replace(':', '-')}.png`) own.push(k);
    else if (v.f) (shared.get(v.f) || shared.set(v.f, []).get(v.f)).push(k);
    else if (v.c) (chip.get(v.c) || chip.set(v.c, []).get(v.c)).push(k);
  }
  const block = (map) => [...map.keys()].sort()
    .map(f => `    ${JSON.stringify(f)}: ${q(map.get(f))},`).join('\n');
  const list = (rows) => rows.map(r => `    ${JSON.stringify(r)},`).join('\n');
  return 'const LOGO_PACK = {\n'
    + `  own: ${q(own)},\n`
    + `  shared: {\n${block(shared)}\n  },\n`
    + `  chip: {\n${block(chip)}\n  },\n`
    + `  houses: [\n${list(houses)}\n  ],\n`
    + `  saHouses: [\n${list(saHouses)}\n  ],\n`
    + '};\n';
}
