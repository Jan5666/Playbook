// The strip of prices along the top, run on the REAL hook from app.js with a fake strip and clock:
// it stays under the finger, carries on at the finger's speed, and is the browser's own animation
// when left alone. (A strip moved by script froze whenever prices landed.)
//   node backend/test/ribbon-motion.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
let fails = 0;
const ok = (n, c, got) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  got ' + JSON.stringify(got))); };
const near = (a, b, by = 0.05) => Math.abs(a - b) <= by;
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const app = read('app.js'), css = read('styles.css');
const hook = app.slice(app.indexOf('const RIBBON_SPEED'), app.indexOf('function Hero('));

// `widths`: the pills of one lap. `boxW`: how much of the strip shows.
function strip(widths = [100, 100, 100, 100, 100], boxW = 400) {
  let now = 1000, id = 0, laps = 2, moved, resize, cleanup;
  const timers = new Map(), rides = [], on = {}, classes = new Set();
  const lap = () => widths.reduce((a, w) => a + w, 0);
  const x = () => rides.length ? rides[0].currentTime / 1000 * 30 : -Number((track.style.transform || 'translate3d(0px').match(/translate3d\((-?[\d.e-]+)px/)[1]);
  const box = { clientWidth: boxW, classList: { add: c => classes.add(c), remove: c => classes.delete(c) }, setPointerCapture: () => { on.captured = true; },
    addEventListener: (t, f, o) => { on[t] = f; on[t + ':o'] = o; }, removeEventListener: t => { delete on[t]; } };
  const track = { style: {}, parentElement: box, getBoundingClientRect: () => ({ left: -x() }),
    get children() { return Array.from({ length: widths.length * laps }, (_, i) => ({ getBoundingClientRect: () => ({ left: -x() + Math.floor(i / widths.length) * lap() + widths.slice(0, i % widths.length).reduce((a, w) => a + w, 0) }) })); },
    animate: (frames, o) => { const r = { frames, o, currentTime: 0, cancel: () => rides.splice(rides.indexOf(r), 1) }; rides.push(r); return r; } };
  const refs = [{ current: false }, { current: { x: 0, starts: [] } }]; let k = 0;
  const ctx = { Math, String, Array, document: { hidden: false, addEventListener: (t, f) => { on[t] = f; }, removeEventListener: t => { delete on[t]; } },
    useState: () => [laps, n => { laps = n; }], useRef: () => refs[k++], useEffect: f => { cleanup = f(); },
    ResizeObserver: class { constructor(f) { resize = f; } observe() {} disconnect() {} },
    requestAnimationFrame: f => { timers.set(++id, f); return id; }, cancelAnimationFrame: i => timers.delete(i) };
  vm.createContext(ctx);
  vm.runInContext(hook + ';globalThis.use = useRibbonMotion;', ctx);
  moved = ctx.use({ current: track }, true, widths.length)[1];
  const wait = ms => { for (const end = now + ms; now < end;) { now += 10; rides.forEach(r => { r.currentTime = (r.currentTime + 10) % r.o.duration; }); const due = [...timers]; timers.clear(); due.forEach(([, f]) => f(now)); } };
  const touch = (type, px, py = 50) => { let kept = false; const p = { identifier: 3, clientX: px, clientY: py }, up = type === 'touchend' || type === 'touchcancel';
    on[type]({ type, timeStamp: now, touches: up ? [] : [p], changedTouches: [p], cancelable: true, preventDefault: () => { kept = true; } }); return kept; };
  const mouse = (type, px) => on[type]({ type, pointerType: 'mouse', button: 0, pointerId: 1, clientX: px, clientY: 50, timeStamp: now });
  return { x, wait, touch, mouse, rides, on, classes, moved, track, widths, get laps() { return laps; }, resize: () => resize(), stop: () => cleanup() };
}
const speed = (s, ms = 100) => { const a = s.x(); s.wait(ms); return (s.x() - a) / ms * 1000; };

let s = strip();
s.wait(500);
ok('left alone it is one endless animation of the browser, a lap at 30 px/s', s.rides.length === 1 && s.rides[0].o.iterations === Infinity && near(s.rides[0].o.duration, 500 / 30 * 1000, 1) && /-500px/.test(s.rides[0].frames[1].transform), s.rides);
ok('no script runs meanwhile', !/translate3d/.test(s.track.style.transform.replace('translate3d(0px, 0, 0)', '').replace('translate3d(-0px, 0, 0)', '')), s.track.style.transform);

const from = s.x();
s.touch('touchstart', 200);
ok('a finger takes it over where it is', s.rides.length === 0 && near(s.x(), from), [from, s.x()]);
s.wait(200);
ok('and holds it still', near(s.x(), from), s.x());
const off = []; let kept = [];
for (let i = 1; i <= 30; i++) { s.wait(10); kept.push(s.touch('touchmove', 200 + i * 4, 50 + i * 3)); off.push(((s.x() - from + i * 4) % 500 + 750) % 500 - 250); }
ok('pulled right past its start, it stays under the finger from the first pixel', off.every(d => near(d, 0)), off);
ok('sideways first: the page stays still, also when the thumb drifts down', kept.slice(1).every(Boolean), kept);
ok('pulling is no tap on a pill', s.moved.current === true && s.classes.has('dragging'));
s.wait(10); s.touch('touchend', 320);
const steps = [0, 1, 2, 3].map(() => { const a = s.x(); s.wait(10); const d = s.x() - a; return d > 250 ? d - 500 : d; });
ok('let go, it carries on at the finger\'s speed: no pause, no leap', steps[0] < -5 && steps[0] > -7 && steps.slice(1).every(d => d < -3.5 && d > -4.1), steps);
s.wait(6000);
ok('and glides back to its own pace, the browser\'s again', s.rides.length === 1 && near(speed(s), 30, 0.5), speed(s));

s = strip(); s.wait(300);
s.touch('touchstart', 200); for (let i = 1; i <= 10; i++) { s.wait(10); s.touch('touchmove', 200 - i * 10); } s.wait(150); s.touch('touchend', 100);
ok('a finger that rests before lifting does not throw it', near(speed(s, 20), 0, 3), speed(s, 20));
s.touch('touchstart', 200); for (let i = 1; i <= 10; i++) { s.wait(10); s.touch('touchmove', 200 - i * 10); } s.touch('touchend', 100); s.wait(100);
s.touch('touchstart', 200); const held = s.x(); s.wait(100); s.touch('touchend', 200);
ok('a finger that stops it while it glides is no tap either', s.moved.current === true && near(s.x(), held), [held, s.x()]);
s.wait(4000); s.touch('touchstart', 200); s.wait(60); s.touch('touchend', 200);
ok('a plain tap is a tap', s.moved.current === false);
s.wait(3000); s.touch('touchstart', 200); s.wait(10);
kept = [s.touch('touchmove', 201, 56), s.touch('touchmove', 240, 90)]; const there = s.x(); s.wait(50); s.touch('touchmove', 300, 120);
ok('up and down scrolls the page, whatever the finger does after', !kept.includes(true) && s.x() - there < 3 && s.x() >= there, kept);

s = strip(); s.wait(200); s.mouse('pointerdown', 300); s.mouse('pointermove', 303); const click = s.moved.current, free = !s.on.captured; s.mouse('pointermove', 260); 
ok('a mouse pulls it too, and is only captured once it pulls', !click && free && s.moved.current && s.on.captured === true); s.mouse('pointerup', 260); s.wait(4000);
ok('and lets it go', s.rides.length === 1);

// Prices land and a pill needs more room.
s = strip([100, 100, 100, 100, 100]); s.wait(8000); const at = s.x();
s.widths[0] = 130; s.resize();
ok('a pill getting wider off screen moves nothing on it', near(s.x(), at + 30) && s.rides.length === 1 && near(s.rides[0].o.duration, 530 / 30 * 1000, 1), [at, s.x()]);
s = strip([100, 100, 100, 100], 1280); ok('laps enough to fill a wide screen', s.laps === 5, s.laps);
s = strip([100, 100, 100, 100], 402); ok('and two on a phone, or three when one is short', s.laps === 3 && strip().laps === 2, s.laps);
s.wait(100); s.on.visibilitychange(); ok('started again when the app comes back from the background', s.rides.length === 1);
s.stop(); ok('nothing left behind', s.rides.length === 0 && !Object.keys(s.on).some(k => typeof s.on[k] === 'function'), Object.keys(s.on));

ok('up-down on the strip still scrolls the page', /\.ribbon-marquee \{[^}]*touch-action: pan-y/.test(css));
ok('touchmove can stop the page from scrolling', strip().on['touchmove:o'].passive === false);
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
