// The growth card, Growth Tracker and their two sheets keep to one type scale, one spacing
// scale and readable colours. Jan called the first version out: seven font sizes between 9
// and 15px and no two gaps alike. Sizes are Apple's iOS text styles, contrast is WCAG AA.
// Run: node backend/test/growth-ui.test.mjs
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, ''), views = read('pb-views.js');
let bad = 0;
const ok = (name, pass, got) => { console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass ? '' : '  got ' + JSON.stringify(got))); if (!pass) bad++; };

const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }));
const mine = rules.filter(r => /\.(opt-|text-btn|sheet-|sales-|cash-sheet|records-gap|summary-check|growth-(head|big|range|date|legend|notes|stat|tracker|deposit|currency))/.test(r.sel));
ok('the rules are found', mine.length > 50, mine.length);
// 16px: a date box, where iOS zooms the page for anything smaller. 12px: beside Forex gain.
const loose = mine.filter(r => /font-size:/.test(r.body) || (/font: (?!var\(--t-)/.test(r.body) && !/growth-date input|summary-check/.test(r.sel)));
ok('text sizes come from the --t- styles only', loose.length === 0, loose.map(r => r.sel));
const gaps = mine.flatMap(r => [...r.body.matchAll(/(?:^|[\s;])(?:gap|margin(?:-top|-bottom)?|padding(?:-top|-bottom)?): ([^;]+)/g)]
  .flatMap(m => m[1].split(/\s+/)).map(v => [r.sel, parseFloat(v)])).filter(([, n]) => n > 4 && n % 4 && n !== 6);
ok('gaps are on the 4px grid', gaps.length === 0, gaps);
ok('no underlined links', !mine.some(r => /underline/.test(r.body)), mine.filter(r => /underline/.test(r.body)).map(r => r.sel));
const px = (sel, prop) => +((mine.find(r => r.sel === sel) || { body: '' }).body.match(new RegExp('(?:^|[\\s;])' + prop + ': (\\d+)px')) || [])[1];
ok('rows, buttons and date boxes are at least 44px tall', px('.opt-row', 'min-height') >= 44 && px('.growth-deposit-btn', 'min-height') >= 44 && px('.growth-date input', 'height') >= 44);
ok('the old one-off controls are gone', !/growth-pill|growth-contrib-total|sales-edit|growth-foot/.test(views + css));

const theme = t => Object.fromEntries([...rules.find(r => r.sel.includes(`[data-theme="${t}"]`) && /--bg:/.test(r.body)).body.matchAll(/--([\w-]+): (#[0-9a-f]{6})/gi)].map(m => [m[1], m[2]]));
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lum = c => c.map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
for (const t of ['dark', 'light']) {
  const c = { ...theme('dark'), ...theme(t) };
  const notice = rgb(c['bg-raised']).map((v, i) => v * 0.94 + rgb(c.amber)[i] * 0.06);
  for (const [fg, on] of [['text-muted', 'bg-raised'], ['text-muted', 'bg-elev'], ['link', 'bg-raised'], ['link', 'bg'], ['warn', 'bg-raised'], ['warn', 'bg-elev'], ['text-muted', 'notice']]) {
    const r = ratio(rgb(c[fg]), on === 'notice' ? notice : rgb(c[on]));
    ok(`${t}: --${fg} on ${on} is at least 4.5:1 (${r.toFixed(1)})`, r >= 4.5, r);
  }
}
if (bad) { console.log(bad + ' failed'); process.exit(1); }
console.log('all growth-ui checks passed');
