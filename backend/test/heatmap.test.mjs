// The heat maps: the sums and the layout (PBCore, "Heat maps"), the requests (PBData) and what the
// view does with them. Design: docs/superpowers/specs/2026-12-23-heatmap-redesign-design.md
// Run: node backend/test/heatmap.test.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
globalThis.window = globalThis;
const PBCore = require('../../pb-core.js'), PBContent = require('../../pb-content.js'), PBData = require('../../pb-data.js');
require('../../data.js');
const DATA = globalThis.PB_DATA;
const real = JSON.parse(read('backend/test/fixtures/heatmap/tradingview-2026-12-23.json'));
let bad = 0;
const ok = (name, cond, got) => { console.log(`${cond ? '  ok  ' : ' FAIL '} ${name}${cond || got === undefined ? '' : ' \u2014 ' + JSON.stringify(got)}`); if (!cond) bad++; };
const near = (a, b, by) => typeof a === 'number' && Math.abs(a - b) <= by;
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
const def = id => DATA.HEATMAPS.find(h => h.id === id);
const parse = (id, data = real[id].data) => PBCore.parseHeatScan({ data }, def(id), DATA.sectorOfTvSymbol);
const copy = x => JSON.parse(JSON.stringify(x));

// ─── A. A whole index out of one answer ───
const dow = parse('dow'), jse = parse('jse40');
ok('A1 the Dow: all 30, and their weights make 100%', dow.rows.length === 30 && near(sum(dow.rows, r => r.w), 100, 0.01), sum(dow.rows, r => r.w));
ok('A2 the Dow goes by share price, not by size of company', dow.rows.every((r, i) => !i || dow.rows[i - 1].p >= r.p) && near(dow.rows[0].w / dow.rows[29].w, dow.rows[0].p / dow.rows[29].p, 0.01));
ok('A3 the day and the session the prices are from', dow.day === '2026-12-22' && dow.session === 'pre_market' && jse.day === '2026-12-23' && jse.session === 'market', [dow.day, dow.session, jse.day, jse.session]);
// Four of the thirty had not traded yet that morning.
ok('A4 before the bell there is a move so far for each share that has traded', dow.rows.filter(r => typeof r.d.ext === 'number').length === 26 && jse.rows.every(r => r.d.ext == null));
ok('A5 every share is in a sector', [...dow.rows, ...jse.rows].every(r => r.s && r.s !== 'Other'));
const npn = jse.rows.find(r => r.t === 'NPN'), raw = real.jse40.data.find(r => r.s === 'JSE:NPN');
ok('A6 a JSE price is in rand', npn && near(npn.p, raw.d[6] / 100, 1e-9), npn && npn.p);
// BHP and Glencore are far bigger than their South African share registers.
for (const t of ['BHG', 'GLN']) {
  const r = jse.rows.find(x => x.t === t), all = sum(real.jse40.data, x => x.d[14]), whole = real.jse40.data.find(x => x.s === 'JSE:' + t).d[14] / all * 100;
  ok(`A7 ${t} counts for its part in the index, not the whole company`, r && r.w < whole / 2, r && [r.w, whole]);
}
for (const [id, got] of [['dow', dow], ['jse40', jse]]) {
  const move = PBCore.basketMove(got.rows, '1d'), index = real[id].index.d[0];
  ok(`A8 ${id}: the shares together moved as the index did (${index.toFixed(2)}%)`, near(move, index, 0.15), move);
}
ok('A9 too few answers is no answer', parse('dow', real.dow.data.slice(0, 17)) === null && parse('dow', []) === null && PBCore.parseHeatScan(null, def('dow'), () => null) === null);

// ─── B. One session for the whole map ───
{
  const data = copy(real.dow.data), one = data.find(r => r.s === 'NYSE:DIS');
  one.d[8] -= 86400;                                  // Disney did not trade that day
  const got = parse('dow', data), dis = got.rows.find(r => r.t === 'DIS');
  ok('B1 a share a day behind has no move here, and no colour', dis.d['1d'] === null && dis.d.ext === null && got.day === '2026-12-22');
  ok('B2 its week, month and year are still right', dis.d['1w'] != null && dis.d['1y'] != null);
  ok('B3 and it is not in the sum', near(PBCore.basketMove(got.rows, '1d'), PBCore.basketMove(got.rows.filter(r => r !== dis), '1d'), 1e-9));
  one.d[8] += 2 * 86400;                              // one share a day AHEAD must not blank the other 29
  ok('B4 one share ahead of the rest does not take the map with it', parse('dow', data).day === '2026-12-22' && parse('dow', data).rows.filter(r => r.d['1d'] != null).length === 29);
}
// Two classes of one company: each is given the whole company's size.
{
  const row = (s, cap, free = 100) => ({ s, d: [1, 1, 1, 1, 1, 1, 10, 'USD', 1797949800, 'market', null, null, s, 'x', cap, free] });
  const two = { constituents: ['GOOG', 'GOOGL', 'XOM', 'WMT'].map(t => ({ t, m: 1, s: 'x', i: 'x' })), market: 'US' };
  const got = PBCore.parseHeatScan({ data: [row('NASDAQ:GOOG', 400), row('NASDAQ:GOOGL', 400), row('NYSE:XOM', 401), row('NASDAQ:WMT', 402, 50)] }, two, () => 'x').rows;
  const w = t => got.find(r => r.t === t).w;
  ok('B5 two classes of one company share its size', near(w('GOOG'), w('XOM') / 2, 0.1) && near(w('GOOGL'), w('GOOG'), 1e-9), got.map(r => [r.t, r.w]));
  ok('B6 shares that are not for sale do not count', near(w('WMT'), w('XOM') / 2, 0.1));
}

// ─── C. Sums ───
{
  const rows = [{ w: 100, d: { a: 100 } }, { w: 50, d: { a: 0 } }, { w: 9, d: { a: null } }];   // 50 + 50 became 100 + 50
  ok('C1 a group counts each share by what it was worth when the period began', near(PBCore.basketMove(rows, 'a'), 50, 1e-9), PBCore.basketMove(rows, 'a'));
  ok('C2 nothing known is not zero', PBCore.basketMove([{ w: 1, d: {} }], 'a') === null && PBCore.basketMove([], 'a') === null);
  ok('C3 up, down and unchanged', JSON.stringify(PBCore.heatBreadth([1, 2, -1, 0, null].map(a => ({ d: { a } })), 'a')) === '{"up":2,"down":1,"flat":1}');
  const g = PBCore.heatGroups([['a', 50], ['b', 30], ['c', 2], ['Other', 3], ['b', 15]].map(([s, w]) => ({ s, w })), r => r.s, 0.04);
  ok('C4 groups: largest first, crumbs in "Other", which stands last', g.map(x => x.name + x.w).join() === 'a50,b45,Other5', g.map(x => x.name + x.w));
}

// ─── D. The layout ───
const labelOf = r => r.t;
const fits = b => b.h >= 17 - 1e-6 && b.w >= 10 + 6.1 * Math.min(6, String(b.kind === 'tile' ? b.row.t : '+' + b.rows.length).length) - 1e-6;
function problems(groups, W, H) {
  const all = PBCore.heatLayout(groups, W, H, { labelOf }), out = [], tiles = all.filter(b => b.kind !== 'head');
  if (all.some(b => ![b.x, b.y, b.w, b.h].every(isFinite) || b.x < -0.01 || b.y < -0.01 || b.x + b.w > W + 0.01 || b.y + b.h > H + 0.01)) out.push('off the map');
  if (!near(sum(all, b => b.w * b.h), W * H, W * H * 1e-6)) out.push('holes: ' + sum(all, b => b.w * b.h) / (W * H));
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j];
    if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.01 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.01) { out.push('overlap ' + a.key + ' ' + b.key); break; }
  }
  const unread = all.filter(b => b.kind === 'tile' && !fits(b));
  if (unread.length) out.push('unreadable: ' + unread.map(b => b.key));
  const seen = tiles.flatMap(b => b.row ? [b.row] : b.rows), want = groups.flatMap(g => g.rows);
  if (seen.length !== want.length || new Set(seen).size !== want.length) out.push(`shares: ${seen.length} of ${want.length}`);
  if (new Set(all.map(b => b.key)).size !== all.length) out.push('a key twice');
  return out;
}
{
  // Books of every size, from one share to the S&P 500, on screens from a small phone to a desktop.
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const wrong = []; let done = 0;
  for (const n of [1, 2, 3, 7, 16, 40, 100, 503]) for (const spread of [0.2, 1, 2.2]) for (const sectors of [1, 4, 11]) {
    const rows = Array.from({ length: n }, (_, i) => ({ t: 'ABCDEFGH'.slice(0, 1 + i % 6), m: i, s: 'S' + Math.floor(rnd() * rnd() * sectors), w: Math.pow(rnd() + 0.001, spread * 3) * 100 }));
    const groups = PBCore.heatGroups(rows, r => r.s);
    for (const [W, H] of [[304, 390], [386, 480], [390, 662], [850, 260], [1250, 460]]) {
      const p = problems(groups, W, H); done++;
      if (p.length) wrong.push([n, spread, sectors, W, H, p[0]]);
    }
  }
  ok(`D1 ${done} maps: no hole, no overlap, no tile too small to read, every share there once`, wrong.length === 0, wrong.slice(0, 3));
  for (const [id, got] of [['dow', dow], ['jse40', jse]]) ok(`D2 the same for the real ${id}`, problems(PBCore.heatGroups(got.rows, r => r.s), 386, 480).length === 0);
  const flat = PBCore.heatLayout([{ name: 'x', w: 100, rows: dow.rows }], 386, 480);
  ok('D3 a group on its own needs no heading', !flat.some(b => b.kind === 'head') && flat.filter(b => b.kind === 'tile').length >= 25, flat.length);
  const big = PBCore.heatLayout(PBCore.heatGroups(Array.from({ length: 500 }, (_, i) => ({ t: 'AAAA', m: i, s: 'S' + i % 11, w: 1000 / (i + 3) })), r => r.s), 386, 480);
  ok('D4 500 shares on a phone: at least 50 can be read', big.filter(b => b.kind === 'tile').length >= 50, big.filter(b => b.kind === 'tile').length);
  ok('D5 and a "+N" never takes the room of the shares it stands for', big.filter(b => b.kind === 'rest').every(b => b.w * b.h < 386 * 480 / 11 / 2));
}

// ─── E. The industries inside a sector ───
{
  ok('E1 the usual sectors come apart into groups a person would name', PBContent.heatIndustry('Technology', 'Semiconductors') === 'Chips' && PBContent.heatIndustry('Technology', 'Packaged Software') === 'Software', PBContent.heatIndustry('Technology', 'Semiconductors'));
  ok('E2 an industry nobody has heard of goes to "Other"', PBCore.heatGroups([{ s: 'Technology', i: 'Something new', w: 1 }], r => PBContent.heatIndustry(r.s, r.i))[0].name === 'Other');
}

// ─── F. The requests ───
{
  const asked = [], keep = globalThis.fetch;
  const answer = data => { globalThis.fetch = async (u, o) => { asked.push({ u: String(u), o }); return { ok: true, status: 200, json: async () => ({ data }), text: async () => JSON.stringify({ data }) }; }; };
  answer(real.dow.data);
  const got = await PBData.fetchHeatmap(def('dow'), DATA.sectorOfTvSymbol);
  ok('F1 a whole index is ONE request', asked.length === 1 && got.rows.length === 30, asked.length);
  ok('F2 sent as plain text: any other kind is refused by the browser', typeof asked[0].o.body === 'string' && !asked[0].o.headers && /scanner\.tradingview\.com/.test(asked[0].u));
  const body = JSON.parse(asked[0].o.body);
  ok('F3 for the members as they are today, and all of them', body.symbols.symbolset[0] === 'SYML:' + def('dow').tv && body.range[1] >= 600 && body.columns.join() === PBCore.HEAT_COLUMNS.join(), body.symbols);
  asked.length = 0; answer(real.jse40.data); await PBData.fetchHeatmap(def('jse40'), DATA.sectorOfTvSymbol);
  ok('F4 the JSE list has no such set, so it is asked for by name', JSON.parse(asked[0].o.body).symbols.tickers.includes('JSE:NPN'));
  globalThis.fetch = async () => { throw new Error('offline'); };
  ok('F5 no answer: null, never an empty map', await PBData.fetchHeatmap(def('dow'), DATA.sectorOfTvSymbol) === null && await PBData.fetchHeatMoves([{ key: 'a', symbol: 'DJ:DJI' }]) === null);
  // A coin's letters can be another coin's.
  const coin = (s, price) => ({ s, d: [1, 2, 3, 4, 5, 6, price, 'USD', 1797949800, null, null, null, s, null, null, null] });
  answer([coin('CRYPTO:TONUSD', 0.004), coin('COINBASE:TONUSD', 2.02), real.dow.index]);
  const moves = await PBData.fetchHeatMoves([{ key: 'ton', ticker: 'TON', market: 'CRYPTO', price: 2 }, { key: 'arb', ticker: 'ARB', market: 'CRYPTO', price: 1 }, { key: 'dow', symbol: 'DJ:DJI' }, { key: 'uk', ticker: 'GB00B41YBW71', market: 'LSE', price: 5 }]);
  ok('F6 a coin is known by its price as well as its name', moves.ton && moves.ton['1w'] === 2 && !moves.arb, moves);
  ok('F7 an index by its symbol, and what is not listed is left out', near(moves.dow['1d'], real.dow.index.d[0], 0.01) && !moves.uk);
  globalThis.fetch = keep;
}

// ─── G. The view ───
const views = read('pb-views.js'), core = read('pb-core.js'), app = read('app.js'), css = read('styles.css');
const cut = (from, to) => views.slice(views.indexOf(from), views.indexOf(to, views.indexOf(from)));
{
  const heatColor = new Function(cut('function heatColor(', 'const heatRgb =') + '\nreturn heatColor;')();
  const light = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const looks = [['light', true, null], ...PBContent.APP_THEMES.filter(t => t.mode !== 'light').map(t => [t.key, false, t.heat])];
  for (const [name, isLight, own] of looks) {
    let worst = [99];
    for (let p = -3; p <= 3; p += 0.05) { const c = heatColor(p, isLight, own), r = ratio(c.rgb, hex(c.fg)); if (r < worst[0]) worst = [r, p]; }
    ok(`G1 ${name}: the name can be read on every colour a tile can have`, worst[0] >= 2.85, worst);
  }
  ok('G2 no figure is grey, not green', heatColor(null, false).rgb.join() === heatColor(undefined, false).rgb.join() && new Set(heatColor(null, false).rgb).size <= 2);

  // Going into a group is one zoom: its box on the larger map grows to fill the screen, and its
  // own map is in that box all the way.
  const heatMoves = new Function(cut('function heatMoves(', 'const heatEase =') + '\nreturn heatMoves;')();
  const W = 386, H = 480, sectors = PBCore.heatGroups(dow.rows, r => r.s), g = sectors[1];
  const scene = groups => new Map(PBCore.heatLayout(groups, W, H).map(b => [b.key, { ...b, alpha: 1, rgb: [1, 2, 3] }]));
  const wide = scene(sectors), inner = scene([g]), box = list => [Math.min(...list.map(b => b.x)), Math.min(...list.map(b => b.y)), Math.max(...list.map(b => b.x + b.w)), Math.max(...list.map(b => b.y + b.h))];
  const home = box([...wide.values()].filter(b => b.group === g.name)), full = [0, 0, W, H], same = (a, b) => a.every((v, i) => near(v, b[i], 0.01));
  for (const way of ['in', 'out']) {
    const list = way === 'in' ? heatMoves(wide, inner, 'in', g.name, W, H) : heatMoves(inner, wide, 'out', g.name, W, H);
    const [small, large] = way === 'in' ? ['a', 'b'] : ['b', 'a'], own = list.filter(m => m.part === 'own'), ins = list.filter(m => m.part === 'inner');
    ok(`G3 ${way}: the group's box and its own map stay on top of each other`, same(box(own.map(m => m[small])), home) && same(box(ins.map(m => m[small])), home) && same(box(own.map(m => m[large])), full) && same(box(ins.map(m => m[large])), full));
    ok(`G4 ${way}: everything ends where the new map has it`, list.filter(m => (way === 'in' ? inner : wide).has(m.key)).every(m => { const t = (way === 'in' ? inner : wide).get(m.key); return near(m.b.x, t.x, 1e-9) && near(m.b.w, t.w, 1e-9); }));
  }
  const still = heatMoves(wide, wide, null, null, W, H);
  ok('G5 new prices move nothing that stays where it is', still.length === wide.size && still.every(m => m.a === m.b));
}
const map = cut('const HeatMap = React.memo(', 'function HeatLine('), tab = cut('function useHeatMaps(', 'function HeatmapView('), touch = cut('function useMapTouch(', 'const heatEase =');
ok('H1 the tab asks for the whole index first, and one share at a time only when that fails', /fetchHeatmap\(/.test(tab) && tab.indexOf('fetchHeatmap(') < tab.indexOf('fetchQuoteBatchLight(') && /if \(got\) put/.test(tab));
ok('H2 what is on the phone is shown until the new prices are in', /pb\.heatmap\.lastgood\.v1/.test(tab) && /BACKUP_SKIP = new Set\(\[[^\]]*'pb\.heatmap\.lastgood\.v1'/.test(app));
ok('H3 new prices wait until the finger is off the screen', (tab.match(/PBStore\.whenCalm\(/g) || []).length >= 2 && /PBStore\.whenCalm\(/.test(cut('function useOwnMoves(', 'const heatDay =')));
ok('H4 the touches are native ones the map may stop, on the box around the drawing', /addEventListener\('touchmove', onMove, \{ passive: false \}\)/.test(touch) && /useMapTouch\(boxRef,/.test(map) && !/onTouch|onPointer/.test(map));
ok('H5 a finger going up or down scrolls the page', /touch-action: pan-y/.test(css) && /mode = 'page'/.test(touch));
ok('H6 yesterday\'s move never colours a holding', /quoteSessionState\(q, p\.market\) !== 'stale'/.test(cut('function HeatmapView(', '// ─── Dashboard: portfolio growth chart')));
ok('H7 the old map is gone', !/HeatmapTreemap|ZoomPanHeatmap|layoutTreemap/.test(views + app) && !/\.tm-|\.zoompan/.test(css) && !/SectorDetailModal/.test(read('pb-modals.js')));
ok('H8 how it is laid out is worked out in one place', !/function squarify/.test(views) && /function squarify/.test(core));

console.log(bad ? `\n${bad} test(s) failed` : '\nAll heat map tests passed');
process.exit(bad ? 1 : 0);
