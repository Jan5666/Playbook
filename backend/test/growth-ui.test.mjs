// The growth card, Growth Tracker and their two sheets keep to one type scale, one spacing
// scale and readable colours. Jan sent two versions back: the first had seven font sizes and
// no two gaps alike, the second used Apple's 15/17/28px beside an app of 10-13px and looked
// "comically large". Contrast is WCAG AA.
// Run: node backend/test/growth-ui.test.mjs
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, ''), views = read('pb-views.js');
let bad = 0;
const ok = (name, pass, got) => { console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass ? '' : '  got ' + JSON.stringify(got))); if (!pass) bad++; };

const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }));
const mine = rules.filter(r => /\.(opt-|text-btn|tx-filter|sheet-|sales-|cash-sheet|records-gap|summary-check|growth-(head|big|pct|range|more|tools|done|date|legend|key|notes|stat|tracker|deposit|currency))/.test(r.sel));
ok('the rules are found', mine.length > 50, mine.length);
// 16px: a date box, where iOS zooms the page for anything smaller. 12px: beside Forex gain.
const loose = mine.filter(r => (/font-size:/.test(r.body) && r.sel !== '.growth-date input') || (/font: (?!var\(--t-)/.test(r.body) && !/summary-check/.test(r.sel)));
ok('text sizes come from the --t- styles only', loose.length === 0, loose.map(r => r.sel));
const gaps = mine.flatMap(r => [...r.body.matchAll(/(?:^|[\s;])(?:gap|margin(?:-top|-bottom)?|padding(?:-top|-bottom)?): ([^;]+)/g)]
  .flatMap(m => m[1].split(/\s+/)).map(v => [r.sel, parseFloat(v)])).filter(([, n]) => n > 4 && n % 4 && n !== 6);
const size = n => +(css.match(new RegExp('--t-' + n + ': \\d+ (\\d+)px')) || [])[1];
ok('sized like the rest of the app: rows 13px, notes 12px, the figure well under the 28px total', size('row') === 13 && size('note') === 12 && size('title') <= 15 && size('figure') <= 20, ['row', 'note', 'title', 'figure'].map(size));
ok('gaps are on the 4px grid', gaps.length === 0, gaps);
ok('no underlined links', !mine.some(r => /underline/.test(r.body)), mine.filter(r => /underline/.test(r.body)).map(r => r.sel));
const px = (sel, prop) => +((rules.find(r => r.sel === sel) || { body: '' }).body.match(new RegExp('(?:^|[\\s;])' + prop + ': (\\d+)px')) || [])[1];
// Small controls carry an invisible ::after that a finger can still hit (its inset reaches out).
const reach = sel => { const m = (rules.find(r => r.sel === sel + '::after') || { body: '' }).body.match(/inset: -(\d+)px/); return px(sel, 'min-height') + 2 * (m ? +m[1] : 0); };
const taps = { filter: reach('.tx-filter-btn'), row: px('.opt-row', 'min-height'), date: px('.growth-date', 'min-height'), button: reach('.growth-deposit-btn'), closer: px('.opt-row', 'min-height'), period: reach('.growth-ranges .chart-range-btn'), choice: reach('.seg-toggle.quiet .seg-opt') };
ok('everything you tap is at least 44px tall to a finger', Object.values(taps).every(n => n >= 44), taps);
ok('the date is our own text: iOS draws its date box differently', /opacity: 0;[^}]*font-size: 16px/.test((rules.find(r => r.sel === '.growth-date input') || {}).body || '') && /React\.createElement\("b", null, custom\[key\]/.test(views));
ok('the old one-off controls are gone', !/growth-pill|growth-currency-row|growth-end|growth-contrib-total|growth-mode|sales-edit|growth-foot/.test(views + css));

const theme = t => Object.fromEntries([...rules.find(r => (r.sel.includes(`[data-theme="${t}"]`) || r.sel.includes(`[data-palette="${t}"]`)) && /--bg:/.test(r.body)).body.matchAll(/--([\w-]+): (#[0-9a-f]{6})/gi)].map(m => [m[1], m[2]]));
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lum = c => c.map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
for (const t of ['dark', 'light', 'shrine', 'moss']) {
  const c = { ...theme('dark'), ...theme(t) };
  for (const [fg, on] of [['text-muted', 'bg-raised'], ['text-muted', 'bg-elev'], ['link', 'bg-raised'], ['link', 'bg'], ['warn', 'bg-raised'], ['warn', 'bg-elev'], ['link', 'bg-elev']]) {
    const r = ratio(rgb(c[fg]), rgb(c[on]));
    ok(`${t}: --${fg} on ${on} is at least 4.5:1 (${r.toFixed(1)})`, r >= 4.5, r);
  }
}
// "Check your records" once sat right against the box above it: nothing gave the two a gap.
ok('boxes in one part of the Growth Tracker never touch', px('.growth-stat > * + *', 'margin-top') === 8 && !/margin(-top)?: 0/.test(mine.filter(r => /\.(opt-list|records-gap|growth-stat-note)$/.test(r.sel) && !/sheet/.test(r.sel)).map(r => r.body).join()));
ok('sales, deposits and trades have the same filter', views.split('= listFilter(').length === 4 && !/txMarkets/.test(views));
// Sheets built by hand here could not be swiped shut, and the page scrolled behind them.
ok('every Dashboard sheet uses Sheet (swipe down to close, page locked)', views.split('className: "modal" }').length === 2 && !/className: "modal",/.test(views)
  && /function Sheet\([\s\S]{0,400}useSwipeDownToClose\(panelRef, onClose\);\s+useBodyScrollLock\(\);/.test(views));
if (bad) { console.log(bad + ' failed'); process.exit(1); }
console.log('all growth-ui checks passed');
