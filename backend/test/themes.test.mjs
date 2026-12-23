// The colour themes (Shrine Vermilion, Kyoto Moss). A theme lives in five places: its colours in
// styles.css, its name and preview in APP_THEMES (pb-content.js), the list index.html needs before
// any script has loaded, the iOS launch images, and the deploy. Miss one and nothing goes red: the
// app opens in the wrong colour, or flashes on the way in. This holds them together, and measures
// what the eye would argue about: is it readable, and can the accent be taken for a gain or a loss?
// Run: node backend/test/themes.test.mjs
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { THEMES as SPLASH, DEVICES, fileFor } from '../../tools/build-splash.mjs';
const { APP_THEMES, appTheme } = createRequire(import.meta.url)('../../pb-content.js');
const at = f => new URL('../../' + f, import.meta.url), read = f => readFileSync(at(f), 'utf8');
const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, ''), index = read('index.html');
const views = read('pb-views.js'), modals = read('pb-modals.js'), app = read('app.js');
let bad = 0;
const ok = (name, pass, got) => { console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass ? '' : '  got ' + JSON.stringify(got))); if (!pass) bad++; };
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

const tokens = sel => {
  const out = {};
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (m[1].split(',').some(s => s.trim() === sel))
    for (const t of m[2].matchAll(/--([\w-]+):\s*([^;]+);/g)) out[t[1]] = t[2].trim();
  return out;
};
const base = tokens(':root'), light = { ...base, ...tokens(':root[data-theme="light"]') };
const under = t => t.mode === 'light' ? light : base; // the plain theme it lies on
const own = t => tokens(`:root[data-theme="${t.mode}"][data-palette="${t.palette}"]`);
const all = t => t.palette ? { ...under(t), ...own(t) } : under(t);
const mine = APP_THEMES.filter(t => t.palette);
const graph = c => c.graph === 'var(--brand)' ? c.brand : c.graph, line = t => t.graph || t.accent;

// ── The pictures the two themes came from ──
const PICTURES = { shrine: ['#1C1A1A', '#802A19', '#585556', '#D85510', '#A5AAAF'], moss: ['#05120F', '#475838', '#8F904A', '#C4C4A9', '#E7E5DE'] };
ok('four themes: the two there were, and two more', same(APP_THEMES.map(t => t.key), 'light,dark,shrine,moss'), APP_THEMES.map(t => t.key));
for (const [key, five] of Object.entries(PICTURES)) {
  const t = appTheme(key), used = Object.values(own(t)).join(' ').toLowerCase();
  ok(`${key}: all five colours of the picture are in the theme, exactly`, five.every(c => used.includes(c.toLowerCase())), five.filter(c => !used.includes(c.toLowerCase())));
  ok(`${key}: and they are the strip in Settings`, same(t.colors, five), t.colors);
}
ok('the accents are the pictures\' own', same(own(appTheme('shrine')).blue, '#D85510') && same(own(appTheme('moss')).blue, '#475838') && same(own(appTheme('moss')).brand, '#8F904A'));
ok('Moss is the light one (Jan: the dark one did not look nice), on the picture\'s cream with its near-black text', appTheme('moss').mode === 'light' && appTheme('shrine').mode === 'dark' && same(own(appTheme('moss')).bg, '#E7E5DE') && same(own(appTheme('moss')).text, '#05120F'));

// ── One theme, five places ──
const bars = Object.fromEntries([...index.match(/var THEME_BAR = \{([^}]*)\}/)[1].matchAll(/(\w+): '(#\w{6})'/g)].map(m => [m[1], m[2]]));
ok('index.html knows the same themes and page colours', APP_THEMES.every(t => same(bars[t.key], t.bar)) && Object.keys(bars).length === APP_THEMES.length, bars);
const swap = index.match(/href\.replace\(\/\\\/\(\?:([\w|]+)\)-\/, want\)/);
ok('index.html can leave every theme\'s launch image again', swap && APP_THEMES.every(t => swap[1].split('|').includes(t.key)), swap && swap[1]);
for (const t of APP_THEMES) {
  const c = all(t), rgb = '#' + (SPLASH[t.key] || []).map(v => v.toString(16).padStart(2, '0')).join('');
  ok(`${t.key}: the launch image is the colour the loader opens in`, same(rgb, c['pb-bg']), [rgb, c['pb-bg']]);
  ok(`${t.key}: every launch image is there`, DEVICES.every(d => existsSync(at('brand/splash/' + fileFor(t.key, d)))));
  ok(`${t.key}: the preview in Settings shows the real colours`, same([t.page, t.card, t.band, t.line, t.text, t.accent, t.up, line(t)], [c.bg, c['bg-raised'], c.band, c.border, c.text, c.brand, c.emerald, graph(c)]),
    [[t.page, t.card, t.band, t.line, t.text, t.accent, t.up, line(t)], [c.bg, c['bg-raised'], c.band, c.border, c.text, c.brand, c.emerald, graph(c)]]);
}
for (const t of APP_THEMES) ok(`${t.key}: the browser's own bar is the colour of the page under it`, same(t.bar, all(t).bg), [t.bar, all(t).bg]);
for (const t of mine) ok(`${t.key}: opens on its own page colour, with no step in it`, same(own(t).bg, own(t)['pb-bg']));
ok('the deploy checks for the new launch images', mine.every(t => read('.github/workflows/static.yml').includes(`brand/splash/${t.key}-393x852@3x.png`)));
ok('a theme this version does not know is Dark', appTheme('sakura').key === 'dark' && appTheme(undefined).key === 'dark' && /if \(!THEME_BAR\[uiTheme\]\) uiTheme = 'dark';/.test(index));
const lights = [...index.match(/var LIGHT_THEMES = \{([^}]*)\}/)[1].matchAll(/(\w+): true/g)].map(m => m[1]);
ok('index.html lays each colour theme on the same plain theme as the app does', same(lights, APP_THEMES.filter(t => t.mode === 'light').map(t => t.key)) && /dataset\.theme = mode;/.test(app) && /dataset\.theme = LIGHT_THEMES\[uiTheme\] \? 'light' : 'dark';/.test(index), lights);
ok('going back to Light or Dark takes the colours off again', /if \(palette\) document\.documentElement\.dataset\.palette = palette;\s+else delete document\.documentElement\.dataset\.palette;/.test(app));

// ── Nothing left behind in the old colours ──
// Shadows are black in Dark whatever the colours; on cream they are tinted, so Moss sets two more.
const [a, b] = mine.map(t => Object.keys(own(t)).filter(k => !/^(shadow-strong|backdrop)$/.test(k)).sort().join());
ok('both themes set the same colours', a === b);
const code = css + views + modals + app;
ok('and every one of them is used', Object.keys(own(mine[0])).every(k => code.includes(`var(--${k}`)), Object.keys(own(mine[0])).filter(k => !code.includes(`var(--${k}`)));
for (const t of mine) { const left = Object.keys(under(t)).filter(k => /^#/.test(under(t)[k]) && !own(t)[k]); ok(`${t.key}: no plain colour of ${t.mode} shows through`, left.length === 0, left); }
const onAccent = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => /background: (var\(--blue\)|linear-gradient\(135deg, var\(--blue\))/.test(m[2]) && /(?<![-\w])color: (#fff|white)/.test(m[2])).map(m => m[1].trim());
ok('text on the accent is --on-accent, never plain white', onAccent.length === 0, onAccent);
ok('the accent as text is --accent-ink: the fill itself is too dark to read', !/(?<![-\w])color: var\(--blue\)/.test(css));

// ── Readable (WCAG AA) ──
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = h => hex(h).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const lum = h => lin(h).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (x, y) => { const [p, q] = [lum(x), lum(y)].sort((m, n) => n - m); return (p + 0.05) / (q + 0.05); };
// How far apart two colours look (OKLab, x100). 2 is a difference you can just see.
const lab = h => { const [r, g, b] = lin(h), [l, m, s] = [[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]].map(k => Math.cbrt(k[0] * r + k[1] * g + k[2] * b));
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s]; };
const apart = (x, y) => { const p = lab(x), q = lab(y); return 100 * Math.hypot(...p.map((v, i) => v - q[i])); };
for (const t of mine) {
  const c = own(t), low = [];
  for (const fg of ['text', 'text-muted', 'text-dim', 'accent-ink', 'link', 'emerald', 'rose', 'warn', 'amber', 'purple'])
    for (const on of ['bg', 'bg-raised', 'bg-elev', 'menu']) { const r = ratio(c[fg], c[on]); if (r < 4.5) low.push(`${fg} on ${on} ${r.toFixed(2)}`); }
  ok(`${t.key}: all text is at least 4.5:1 on every surface`, low.length === 0, low);
  const hero = c.hero.match(/#\w{6}/g)[0]; // its brightest point, which sits just above the card
  ok(`${t.key}: also on the tinted total at the top`, ['text', 'text-dim', 'emerald', 'rose'].every(k => ratio(c[k], hero) >= 4.2), ['text', 'emerald', 'rose', 'text-dim'].map(k => ratio(c[k], hero).toFixed(2)));
  ok(`${t.key}: white on the day chips is at least 4.5:1`, ['fill-up', 'fill-down'].every(k => ratio('#ffffff', c[k]) >= 4.5), ['fill-up', 'fill-down'].map(k => ratio('#ffffff', c[k])));
  // White on vermilion is 4.0. The exact colour was asked for, and Dark's own blue button is 3.7.
  ok(`${t.key}: a filled button reads better than Dark's`, ratio(c['on-accent'], c.blue) >= 4, ratio(c['on-accent'], c.blue));
  ok(`${t.key}: the graph's line stands out from its card`, ratio(c.graph, c['bg-raised']) >= 3, ratio(c.graph, c['bg-raised']));
  // What can be mistaken for a gain or a loss is a line or coloured text. In the light theme the button's moss is
  // neither: it is only ever a fill. Dark enough to read on cream, colours also sit closer together than on black.
  const near = [['brand', 'rose'], ['brand', 'emerald'], ['brand', 'amber'], ['graph', 'rose'], ['graph', 'emerald'], ['graph', 'amber'], ['accent-ink', 'rose'], ['accent-ink', 'emerald'], ['rose', 'emerald'], ['rose', 'amber']].map(([x, y]) => [x + '/' + y, +apart(c[x], c[y]).toFixed(1)]);
  ok(`${t.key}: the accent is not mistaken for a gain, a loss or a warning`, near.every(([, d]) => d >= (t.mode === 'light' ? 9 : 11)), near);
}

// Jan, 23 Dec 2026: the full vermilion was too bright drawn as a line this long.
const chroma = h => 100 * Math.hypot(...lab(h).slice(1));
ok('the graph\'s line has a colour of its own, and in Shrine a calmer one than the accent', ['.growth-line', '.growth-dot', '.calc-line-value'].every(s => (css.match(new RegExp('(?:^|\\n)\\' + s + ' \\{([^}]*)\\}')) || ['', ''])[1].includes('var(--graph)')) && !/stopColor: "var\(--brand\)"/.test(views) && chroma(own(appTheme('shrine')).graph) < 0.75 * chroma(own(appTheme('shrine')).brand), [chroma(own(appTheme('shrine')).graph), chroma(own(appTheme('shrine')).brand)]);

// ── The donut and the heatmap, drawn by script ──
const donut = views.slice(views.indexOf('function _donutHexToRgb('), views.indexOf('const DONUT_OTHER_COLOR'));
const colours = new Function(donut + '\nreturn donutPaletteColors;')();
ok('Light and Dark keep the donut they had', !APP_THEMES.some(t => !t.palette && (t.donut || t.heat)) && same(colours('spectrum', 3), '#3b82f6,#10b981,#f43f5e') && same(colours('indigo', 1), '#6E6EF0'), colours('spectrum', 3));
for (const t of mine) for (const scale of ['spectrum', 'indigo']) {
  const wrong = [1, 2, 7, 12, 20].filter(n => { const got = colours(scale, n, t.donut); return got.length !== n || new Set(got).size !== n || (n === 1 && !same(got[0], t.accent)); });
  ok(`${t.key}: ${scale} gives every holding its own colour, and a lone one the accent`, wrong.length === 0, wrong);
}
for (const t of mine) ok(`${t.key}: donut neighbours differ clearly, and nothing passes for "Other"`, t.donut.hues.every((h, i, l) => i === 0 || apart(h, l[i - 1]) >= 12) && t.donut.hues.every(h => apart(h, t.donut.other) >= 8), t.donut.hues.map(h => +apart(h, t.donut.other).toFixed(1)));
const heat = new Function(views.slice(views.indexOf('function heatColor('), views.indexOf('function squarify(')) + '\nreturn heatColor;')();
const tile = s => '#' + s.match(/\d+/g).map(v => (+v).toString(16).padStart(2, '0')).join('');
ok('Dark keeps its heatmap', heat(3, false).bg === 'rgb(22, 163, 74)' && heat(-3, false).bg === 'rgb(220, 38, 38)');
for (const t of mine) {
  const isLight = t.mode === 'light', [up, down] = [3, -3].map(v => tile(heat(v, isLight, t.heat).bg));
  ok(`${t.key}: heatmap tiles are this theme's green and red, and white reads on them`, apart(up, own(t)['fill-up']) < 10 && apart(down, own(t)['fill-down']) < 4 && ratio('#ffffff', up) >= 3.5 && ratio('#ffffff', down) >= 3.5, [up, down, ratio('#ffffff', up)]);
  const faint = [0, .5, 1, 1.5, 2, 2.05, 2.2, 2.5, 3].flatMap(v => [v, -v]).map(v => { const h = heat(v, isLight, t.heat); return [v, +ratio(h.fg, tile(h.bg)).toFixed(1)]; }).filter(([, r]) => r < 3);
  ok(`${t.key}: every tile between 0% and 3% can be read too`, faint.length === 0, faint);
}
ok('Light keeps its heatmap', heat(3, true).bg === 'rgb(21, 128, 61)' && heat(-.1, true).fg === '#7f1d1d' && heat(1.6, true).fg === '#ffffff');

// ── The style: Modern or Classic, with any theme ──
// Classic is every shared rule as it always was; Modern is laid over it, and takes its colours from the theme.
const SHAPES = ['r-l', 'r-m', 'r-s', 'r-xs', 'r-pill', 'r-bar', 'caps', 'track', 'caps-up'];
const modern = tokens(':root[data-look="modern"]');
ok('only Modern sets the shapes, and it sets all of them', SHAPES.every(k => k in modern) && APP_THEMES.every(t => !SHAPES.some(k => k in all(t))), SHAPES.filter(k => !(k in modern)));
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)], inModern = rules.filter(m => m[1].includes('data-look="modern"') && !m[1].includes(':not('));
const bare = rules.filter(m => !m[1].includes('data-look="modern"')).flatMap(m => [...m[2].matchAll(/var\(--(r-l|r-m|r-s|r-xs|r-pill|r-bar|caps|track|caps-up)\)/g)].map(() => m[1].trim()));
ok('every shared rule still carries the value it always had, which is Classic', bare.length === 0, bare);
ok('spaced-out letters go with the style too', !/letter-spacing: 0\.(0[4-9]|[1-9])\d*em/.test(css), css.match(/letter-spacing: 0\.(0[4-9]|[1-9])\d*em/));
const mixed = [...inModern.map(m => m[2]).join(' ').matchAll(/#[0-9a-f]{3,8}\b|rgba?\(/gi)].map(m => m[0]);
ok('Modern names no colour of its own, so it fits every theme', inModern.length > 30 && mixed.length === 0 && inModern.every(m => !m[1].includes('data-palette')), mixed);
ok('and no theme brings shapes: the two choices are apart', !rules.some(m => /data-palette="shrine"/.test(m[1]) && !/data-theme="dark"/.test(m[1])));
ok('its typeface is asked for in the two widths it is used in, up to its heaviest weight', /family=Archivo:wdth,wght@100\.\.125,400\.\.700/.test(index) && /'Archivo'/.test(modern.sans));
ok('a colour in it says up, down or careful: no central bank has one', /\[data-look="modern"\] \.hot-tag \{ color: var\(--text-muted\)/.test(css));
for (const t of APP_THEMES) {
  const c = all(t), low = ['text', 'text-muted', 'band-up', 'band-down'].map(k => [k, +ratio(c[k], c.band).toFixed(2)]).filter(([, r]) => r < 4.5);
  ok(`${t.key}: everything on the band behind the total is at least 4.5:1`, low.length === 0, low);
  ok(`${t.key}: the band can be told from the page and the cards`, apart(c.band, c.bg) >= 3 && apart(c.band, c['bg-raised']) >= 3, [apart(c.band, c.bg), apart(c.band, c['bg-raised'])]);
}
// Set before the first paint, like the theme, or every opening starts in the wrong shapes.
ok('Modern unless Classic was picked, in the app and before the first paint', /name: 'look', +key: 'pb\.look\.v1', +default: 'modern'/.test(app) && /dataset\.look = look === 'classic' \? 'classic' : 'modern';/.test(app) && /getItem\('pb\.look\.v1'\)/.test(index) && /dataset\.look = look === 'classic' \? 'classic' : 'modern';/.test(index) && !/setItem\('pb\.look/.test(index));
ok('both are offered in Settings', /\[\['modern', 'Modern'\], \['classic', 'Classic'\]\]/.test(modals) && /setSetting\('look', key\)/.test(modals));
ok('the bar under the open tab is measured again when the words change width', /\[positionNavPill, look\]/.test(app) && /addEventListener\('loadingdone', positionNavPill\)/.test(app));

// ── What an iPhone draws outside the page, or drew wrong inside it ──
const strip = app.slice(app.indexOf('The strip behind the clock'), app.indexOf('[theme, showSettings]'));
ok('a change of theme makes iOS look again at the strip behind the clock: a new layer each time, and it goes', /createElement\('div'\)/.test(strip) && /className = 'clock-strip'/.test(strip) && /setTimeout\(\(\) => strip\.remove\(\), 400\)/.test(strip));
ok('that layer is in the page\'s colour, at the very top, over Settings, and has no blur (iOS skips a blurred one)', /\.clock-strip \{ position: fixed; top: 0; left: 0; right: 0; height: 12px; z-index: 99; background: var\(--bg\); \}/.test(css));
ok('hidden values: only the figures on the total are blurred, never the row or its line', /\.portfolio-summary-val\.val-blur/.test(css) && !/\.portfolio-summary-row\.val-blur/.test(css) && /className: "portfolio-summary-row"\s*\}/.test(views) && /className: "dash-today" \}/.test(views));
ok('and no wider than their own text', /\.total-portfolio-card \.stat-value, \.total-portfolio-card \.stat-sub \{ width: fit-content;/.test(css));
ok('the stock card\'s nine ranges stay on one row', /\.chart-block \.chart-ranges \{ flex-wrap: nowrap;/.test(css));
if (bad) { console.log(bad + ' failed'); process.exit(1); }
console.log('all theme checks passed');
