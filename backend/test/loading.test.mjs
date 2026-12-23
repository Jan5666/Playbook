// Every wait in the app looks the same (Loading / LoadMark / PriceWait in pb-views.js): the
// logo's bars, and words with a light passing over them. Before this there were bare
// "Loading..." strings, two sweeping boxes, a ring, and icons that were meant to spin and didn't.
// Runs the REAL components in a vm, then checks no screen went back to its own.
// Run: node backend/test/loading.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const views = read('pb-views.js'), modals = read('pb-modals.js'), app = read('app.js');
const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
let bad = 0;
const ok = (name, pass, got) => { console.log((pass ? 'ok   ' : 'FAIL ') + name + (pass ? '' : '  got ' + JSON.stringify(got))); if (!pass) bad++; };

const a = views.indexOf('const LOADING_WORDS'), b = views.indexOf("// The two rows the Dashboard's settings", a);
ok('the loader is found', a > 0 && b > a);
const ctx = { out: null, state: undefined, timers: [], React: { Fragment: 'F', createElement: (t, p, ...k) => ({ t, p: p || {}, k: k.flat() }) },
  useEffect: f => f(), setInterval: (f, ms) => { ctx.timers.push([f, ms]); return 1; }, setTimeout: (f, ms) => { ctx.timers.push([f, ms]); return 1; }, clearInterval() {}, clearTimeout() {} };
ctx.useState = v => [ctx.state === undefined ? v : ctx.state, f => { ctx.state = typeof f === 'function' ? f(ctx.state === undefined ? v : ctx.state) : f; }];
vm.createContext(ctx);
vm.runInContext(views.slice(a, b) + '\nout = { Loading, LoadMark, PriceWait, LOADING_WORDS };', ctx);
const { Loading, LoadMark, PriceWait, LOADING_WORDS } = ctx.out;
const draw = (f, props, state) => { ctx.state = state; ctx.timers = []; return f(props); };
const words = n => n.k[1].k[0];

const first = draw(Loading, { say: 'chart' });
ok('it opens on the plain line, and says so to a screen reader', words(first) === 'Getting past prices\u2026' && first.p.role === 'status' && first.p['aria-label'] === 'Getting past prices', [words(first), first.p]);
ok('then moves on to the next', words(draw(Loading, { say: 'chart' }, 1)) === 'Joining the dots\u2026');
{
  draw(Loading, { say: 'chart' }); const tick = ctx.timers[0][0];
  for (let i = 0; i < 40; i++) tick();
  ok('a long wait owns up to it, and stays there', words(Loading({ say: 'chart' })) === 'Taking longer than usual\u2026' && ctx.state === 5, ctx.state);
}
const exact = draw(Loading, { say: 'Reading screenshot 2 of 5\u2026' });
ok('words that carry a count are shown as they are, and never change', words(exact) === 'Reading screenshot 2 of 5\u2026' && ctx.timers.length === 0);
ok('three bars, hidden from a screen reader unless they stand alone', LoadMark({}).k.length === 3 && LoadMark({})['p']['aria-hidden'] === true && LoadMark({ label: 'Checking' }).p['aria-label'] === 'Checking' && !LoadMark({ label: 'Checking' }).p['aria-hidden']);
ok('a price that never comes ends as a dash, not as a wait', draw(PriceWait, {}).t === LoadMark && ctx.timers[0][1] === 15000 && draw(PriceWait, {}, true) === '\u2014');

const code = [views, modals, app].map(s => s.replace(/^\s*\/\/.*$/gm, '')).join('\n');
const said = [...code.matchAll(/waiting\('([^']+)'/g)].map(m => m[1]), keys = Object.keys(LOADING_WORDS);
ok('every wait has its words, and all the words are used', keys.every(k => said.includes(k)) && said.every(k => keys.includes(k) || /\u2026$/.test(k)), { unused: keys.filter(k => !said.includes(k)), unknown: said.filter(k => !keys.includes(k) && !/\u2026$/.test(k)) });
ok('no line is long enough to wrap on a phone', Object.values(LOADING_WORDS).flat().every(w => w.length <= 32), Object.values(LOADING_WORDS).flat().filter(w => w.length > 32));
// The header's refresh pill ("Updating...") comes from PBCore and keeps its own dot, and the
// opening screen has its own line under the name (splash-boot.test.mjs).
const bare = [...code.matchAll(/["'`](?:Loading|Fetching|Searching|Reading|Getting)[^"'`]*(?:\u2026|\\u2026)["'`]/g)]
  .filter(m => !/(?:waiting|busyLabel|setOcrStep)\([^\n]{0,60}$/.test(code.slice(Math.max(0, m.index - 80), m.index))).map(m => m[0]);
ok('no bare "Loading..." left on a screen', bare.filter(t => !/Searching live listings|Reading screenshot|Reading\u2026|Getting your prices/.test(t)).length === 0, bare);
ok('no lonely "..." as a busy button', !/\? ["'](?:\u2026|\\u2026)["'] :/.test(code));
ok('the old ones are gone', !/calc-spinner|chart-skeleton-shimmer|className: parsing \? "spin"|size: 22, className: "spin"/.test(code + css));
ok('both graphs wait with it', (code.match(/"chart-skeleton-line" \}\), waiting\('(?:growth|chart)', 'lg'\)/g) || []).length === 2);
ok('a total with no prices behind it is not shown as zero', /const unpriced = !\(totalValue > 0\) && positions\.some/.test(views) && /unpriced \? React\.createElement\(PriceWait\) : fmtCcy\(totalValue/.test(views));

const frames = n => (css.match(new RegExp('@keyframes load-bar-' + n + ' \\{(.*)\\}')) || [])[1] || '';
ok('the bars only slide, and rest as the logo at both ends', [['1', '63%'], ['2', '30%'], ['3', '0']].every(([n, y]) => frames(n).includes(`0%, 10%, 90%, 100% { transform: translateY(${y}); }`) && !/scale|height|opacity/.test(frames(n))));
const calm = css.slice(css.indexOf('@media', css.indexOf('.price-wait.xl')), css.indexOf('@media', css.indexOf('.price-wait.xl')) + 420);
ok('with "Reduce Motion" on nothing slides or sweeps', /prefers-reduced-motion: reduce/.test(calm) && /\.load, \.load-track:nth-child\(n\) > i \{ animation: none; \}/.test(calm) && /\.load-words \{ animation: none;/.test(calm));
if (bad) { console.log(bad + ' failed'); process.exit(1); }
console.log('all loading checks passed');
