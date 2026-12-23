import assert from 'node:assert';
import { test } from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PBStore = require('../../pb-store.js');

test('createStore: getState returns initial, setState shallow-merges', () => {
  const s = createStoreOf({ a: 1, b: 2 });
  assert.deepStrictEqual(s.getState(), { a: 1, b: 2 });
  s.setState({ b: 9 });
  assert.deepStrictEqual(s.getState(), { a: 1, b: 9 });
});

test('createStore: setState accepts an updater fn', () => {
  const s = createStoreOf({ n: 1 });
  s.setState(prev => ({ n: prev.n + 1 }));
  assert.strictEqual(s.getState().n, 2);
});

test('createStore: setState replaces the top-level reference', () => {
  const s = createStoreOf({ a: 1 });
  const before = s.getState();
  s.setState({ a: 2 });
  assert.notStrictEqual(s.getState(), before);
});

test('createStore: subscribe fires on change; unsubscribe stops it', () => {
  const s = createStoreOf({ a: 1 });
  let hits = 0;
  const unsub = s.subscribe(() => { hits++; });
  s.setState({ a: 2 });
  s.setState({ a: 3 });
  assert.strictEqual(hits, 2);
  unsub();
  s.setState({ a: 4 });
  assert.strictEqual(hits, 2);
});

test('mergePrices: merges and preserves unchanged quote references', () => {
  PBStore.setPricesMap({});
  const aQuote = { price: 10 };
  const bQuote = { price: 20 };
  PBStore.mergePrices({ 'US:A': aQuote, 'US:B': bQuote });
  // a tick on B only
  const bQuote2 = { price: 21 };
  PBStore.mergePrices({ 'US:B': bQuote2 });
  const prices = PBStore.getPrices();
  assert.strictEqual(prices['US:A'], aQuote, 'unchanged symbol keeps its ref');
  assert.strictEqual(prices['US:B'], bQuote2, 'changed symbol updated');
});

test('setPricesMap: replaces the whole prices slice', () => {
  PBStore.setPricesMap({ 'US:X': { price: 1 } });
  assert.deepStrictEqual(Object.keys(PBStore.getPrices()), ['US:X']);
});

// helper: expose createStore via the public API
function createStoreOf(init) { return PBStore.createStore(init); }

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const __dir = dirname(fileURLToPath(import.meta.url));
const appSrc = readFileSync(join(__dir, '..', '..', 'app.js'), 'utf8');

test('anti-drift: usePriceFeed no longer owns prices in React state', () => {
  // The prices map must live in PBStore, not a useState inside usePriceFeed.
  assert.ok(!/const \[prices, setPrices\] = useState/.test(appSrc),
    'usePriceFeed should not hold prices in useState anymore');
});

test('anti-drift: usePriceFeed does not return a prices field', () => {
  // Matched on the CONTENTS of the bundle, not on the exact literal: the point of
  // this guard is that the prices map is never handed back through React (it lives
  // in PBStore, which is what makes mergePrices' reference-preserving shallow merge
  // work for React.memo). Pinning the whole line instead made the guard fail the
  // first time an unrelated member was added, which says nothing about prices.
  const m = appSrc.match(/return \{ loading, lastUpdate, failStreak, refresh, refreshNow,[^}]*\};/);
  assert.ok(m, 'usePriceFeed should still return its loading/lastUpdate/refresh bundle');
  assert.ok(!/\bprices\b/.test(m[0]), 'usePriceFeed return bundle should omit prices');
});

test('anti-drift: useAlertEngine no longer takes a prices param', () => {
  assert.ok(/function useAlertEngine\(alerts, fireNotification\)/.test(appSrc),
    'useAlertEngine signature should be (alerts, fireNotification)');
});

// ─── settings slice (Increment 2) ────────────────────────────────────────────
function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  const writes = [];
  return {
    get: (k, d) => (map.has(k) ? map.get(k) : d),
    set: (k, v) => { map.set(k, v); writes.push([k, v]); },
    _map: map, _writes: writes,
  };
}

test('configureSettings: seeds from storage, falling back to default', () => {
  const storage = fakeStorage({ 'pb.theme.v2': 'light' });
  PBStore.configureSettings({ storage, schema: [
    { name: 'theme', key: 'pb.theme.v2', default: 'dark' },
    { name: 'displayCurrency', key: 'pb.displayCurrency.v1', default: 'USD' },
  ]});
  assert.strictEqual(PBStore.getSetting('theme'), 'light');          // stored value wins
  assert.strictEqual(PBStore.getSetting('displayCurrency'), 'USD');  // default when absent
});

test('getSettings: returns the whole settings object', () => {
  const storage = fakeStorage();
  PBStore.configureSettings({ storage, schema: [
    { name: 'theme', key: 'pb.theme.v2', default: 'dark' },
    { name: 'donutTopN', key: 'pb.donutTopN.v1', default: 10 },
  ]});
  assert.deepStrictEqual(PBStore.getSettings(), { theme: 'dark', donutTopN: 10 });
});

test('setSetting: write-through to storage + updates slice + notifies subscribers', () => {
  const storage = fakeStorage();
  PBStore.configureSettings({ storage, schema: [
    { name: 'theme', key: 'pb.theme.v2', default: 'dark' },
  ]});
  let hits = 0;
  const unsub = PBStore.subscribe(() => { hits++; });
  PBStore.setSetting('theme', 'light');
  assert.strictEqual(PBStore.getSetting('theme'), 'light');
  assert.deepStrictEqual(storage._writes, [['pb.theme.v2', 'light']]);
  assert.strictEqual(hits, 1);
  unsub();
});

test('setSetting: unchanged settings keep their reference (selector stability)', () => {
  const storage = fakeStorage();
  PBStore.configureSettings({ storage, schema: [
    { name: 'ribbonItems', key: 'pb.ribbonItems.v1', default: ['US:^SPX'] },
    { name: 'theme', key: 'pb.theme.v2', default: 'dark' },
  ]});
  const ribbonBefore = PBStore.getSetting('ribbonItems');
  PBStore.setSetting('theme', 'light');
  assert.strictEqual(PBStore.getSetting('ribbonItems'), ribbonBefore,
    'untouched setting keeps its reference after a sibling changes');
});

test('setSetting: unknown name is a safe no-op', () => {
  const storage = fakeStorage();
  PBStore.configureSettings({ storage, schema: [
    { name: 'theme', key: 'pb.theme.v2', default: 'dark' },
  ]});
  assert.doesNotThrow(() => PBStore.setSetting('nope', 1));
  assert.strictEqual(PBStore.getSetting('nope'), undefined);
  assert.strictEqual(storage._writes.length, 0, 'no write for unknown setting');
});

test('anti-drift: migrated settings no longer use usePersistedState', () => {
  for (const k of ['pb.theme.v2','pb.iconTheme.v1','pb.perplexityKey.v1','pb.pushBackend.v1',
    'pb.displayCurrency.v1','pb.donutPalette.v1','pb.donutTopN.v1','pb.ribbonItems.v1',
    'pb.ribbonMode.v1','pb.tabOrder.v2','pb.hiddenTabs.v1']) {
    const re = new RegExp("usePersistedState\\('" + k.replace(/\./g, '\\.') + "'");
    assert.ok(!re.test(appSrc), `${k} should be migrated off usePersistedState into PBStore`);
  }
});

test('anti-drift: app.js configures PBStore settings with the LS adapter', () => {
  assert.ok(/PBStore\.configureSettings\(\{\s*schema:\s*SETTINGS_SCHEMA,\s*storage:\s*LS\s*\}\)/.test(appSrc),
    'app.js should call PBStore.configureSettings({ schema: SETTINGS_SCHEMA, storage: LS })');
});

test('anti-drift: fxRates stays usePersistedState (out of scope)', () => {
  assert.ok(/usePersistedState\('pb\.fxRates\.v1'/.test(appSrc),
    'fxRates must remain usePersistedState this increment');
});

// ─── portfolio collections slice (Increment 3a) ──────────────────────────────
test('configureCollections: seeds from storage, falling back to default', () => {
  const storage = fakeStorage({ 'pb.watchlist.v2': [{ ticker: 'AAPL' }] });
  PBStore.configureCollections({ storage, schema: [
    { name: 'watchlist', key: 'pb.watchlist.v2', default: [] },
    { name: 'sectorWeights', key: 'pb.sectorWeights.v1', default: {} },
  ]});
  assert.deepStrictEqual(PBStore.getCollection('watchlist'), [{ ticker: 'AAPL' }]); // stored wins
  assert.deepStrictEqual(PBStore.getCollection('sectorWeights'), {});               // default when absent
});

test('setCollection: value form writes through + updates slice + notifies', () => {
  const storage = fakeStorage();
  PBStore.configureCollections({ storage, schema: [
    { name: 'alerts', key: 'pb.alerts.v2', default: [] },
  ]});
  let hits = 0;
  const unsub = PBStore.subscribe(() => { hits++; });
  PBStore.setCollection('alerts', [{ id: 1 }]);
  assert.deepStrictEqual(PBStore.getCollection('alerts'), [{ id: 1 }]);
  assert.deepStrictEqual(storage._writes, [['pb.alerts.v2', [{ id: 1 }]]]);
  assert.strictEqual(hits, 1);
  unsub();
});

test('setCollection: function form applies fn(prev) and persists the result', () => {
  const storage = fakeStorage({ 'pb.watchlist.v2': [{ ticker: 'AAPL' }] });
  PBStore.configureCollections({ storage, schema: [
    { name: 'watchlist', key: 'pb.watchlist.v2', default: [] },
  ]});
  PBStore.setCollection('watchlist', prev => [...prev, { ticker: 'MSFT' }]);
  assert.deepStrictEqual(PBStore.getCollection('watchlist'),
    [{ ticker: 'AAPL' }, { ticker: 'MSFT' }]);
  assert.deepStrictEqual(storage._writes[0],
    ['pb.watchlist.v2', [{ ticker: 'AAPL' }, { ticker: 'MSFT' }]]);
});

test('setCollection: unchanged collections keep their reference (selector stability)', () => {
  const storage = fakeStorage();
  PBStore.configureCollections({ storage, schema: [
    { name: 'watchlist', key: 'pb.watchlist.v2', default: [] },
    { name: 'alerts', key: 'pb.alerts.v2', default: [] },
  ]});
  const watchBefore = PBStore.getCollection('watchlist');
  PBStore.setCollection('alerts', [{ id: 1 }]);
  assert.strictEqual(PBStore.getCollection('watchlist'), watchBefore,
    'untouched collection keeps its reference after a sibling changes');
});

test('setCollection: unknown name is a safe no-op', () => {
  const storage = fakeStorage();
  PBStore.configureCollections({ storage, schema: [
    { name: 'alerts', key: 'pb.alerts.v2', default: [] },
  ]});
  assert.doesNotThrow(() => PBStore.setCollection('nope', 1));
  assert.strictEqual(PBStore.getCollection('nope'), undefined);
  assert.strictEqual(storage._writes.length, 0, 'no write for unknown collection');
});

test('namespace isolation: collections and settings do not clobber each other', () => {
  const cStore = fakeStorage();
  const sStore = fakeStorage();
  PBStore.configureSettings({ storage: sStore, schema: [
    { name: 'theme', key: 'pb.theme.v2', default: 'dark' },
  ]});
  PBStore.configureCollections({ storage: cStore, schema: [
    { name: 'alerts', key: 'pb.alerts.v2', default: [] },
  ]});
  PBStore.setCollection('alerts', [{ id: 1 }]);
  assert.strictEqual(PBStore.getSetting('theme'), 'dark', 'collection write left settings intact');
  PBStore.setSetting('theme', 'light');
  assert.deepStrictEqual(PBStore.getCollection('alerts'), [{ id: 1 }], 'setting write left collections intact');
});

// Prices land every 300 ms while the app opens. Drawing them took the frames from whatever was being pulled.
const clock = () => { let now = 0, id = 0; const due = new Map(); return { opts: { setTimeout: (f, ms) => { due.set(++id, [now + ms, f]); return id; }, clearTimeout: i => due.delete(i) },
  wait(ms) { now += ms; for (const [i, [at, f]] of [...due]) if (at <= now && due.has(i)) { due.delete(i); f(); } } }; };
test('calm: jobs wait for the finger, run once, and at once when there is none', () => {
  const c = clock(), calm = PBStore.createCalm(c.opts); let a = 0, b = 0; const A = () => a++, B = () => b++;
  calm.whenCalm(A); assert.strictEqual(a, 1, 'no finger: at once');
  calm.pause(); calm.whenCalm(A); calm.whenCalm(A); calm.whenCalm(B); c.wait(3000);
  assert.deepStrictEqual([a, b], [1, 0], 'finger down: they wait');
  calm.resume(); c.wait(30); assert.strictEqual(a, 1, 'let go: what was thrown starts moving first');
  calm.pause(); c.wait(500); assert.strictEqual(a, 1, 'taken hold of again: still waiting');
  calm.resume(); c.wait(60); assert.deepStrictEqual([a, b], [2, 1], 'each once');
  calm.whenCalm(A); assert.strictEqual(a, 3, 'and at once again');
});
test('calm: a finger that stays, or whose lifting was never reported, does not hold prices up for good', () => {
  const c = clock(), calm = PBStore.createCalm(c.opts); let a = 0; const A = () => a++;
  calm.pause(); calm.whenCalm(A); c.wait(7900); assert.strictEqual(a, 0); c.wait(200); assert.strictEqual(a, 1);
  calm.whenCalm(A); assert.strictEqual(a, 2, 'at once from then on'); calm.resume(); c.wait(100); assert.strictEqual(a, 2);
});
test('prices that land under a finger are in the store at once and drawn after it, other changes are not held up', () => {
  let drawn = 0; const off = PBStore.subscribe(() => drawn++);
  PBStore.pause(); PBStore.mergePrices({ 'US:CALM': { price: 1 } });
  assert.strictEqual(PBStore.getPrices()['US:CALM'].price, 1, 'the next quote is compared with it'); assert.strictEqual(drawn, 0);
  PBStore.setPricesMap(PBStore.getPrices()); assert.strictEqual(drawn, 1);
  PBStore.resume(); off();
  assert.ok(/addEventListener\('touchstart', PBStore\.pause/.test(appSrc) && /!e\.touches\.length\) PBStore\.resume\(\)/.test(appSrc), 'app.js tells it about the fingers');
});

test('anti-drift: migrated portfolio slices no longer use usePersistedState', () => {
  for (const k of ['pb.watchlist.v2','pb.watchlistGroups.v1','pb.alerts.v2',
    'pb.sectorCache.v1','pb.sectorWeights.v1',
    'pb.positions.v2','pb.transactions.v1','pb.contributions.v1','pb.tfsa.deposits.v1']) {
    const re = new RegExp("usePersistedState\\('" + k.replace(/\./g, '\\.') + "'");
    assert.ok(!re.test(appSrc), `${k} should be migrated off usePersistedState into PBStore`);
  }
});

test('anti-drift: app.js configures PBStore collections with the LS adapter', () => {
  assert.ok(/PBStore\.configureCollections\(\{\s*schema:\s*PORTFOLIO_SCHEMA,\s*storage:\s*LS\s*\}\)/.test(appSrc),
    'app.js should call PBStore.configureCollections({ schema: PORTFOLIO_SCHEMA, storage: LS })');
});

test('anti-drift: money slices are registered in PORTFOLIO_SCHEMA', () => {
  for (const k of ['pb.positions.v2','pb.transactions.v1','pb.contributions.v1','pb.tfsa.deposits.v1']) {
    const re = new RegExp("key:\\s*'" + k.replace(/\./g, '\\.') + "'");
    assert.ok(re.test(appSrc), `${k} must be a PORTFOLIO_SCHEMA entry after 3b`);
  }
});
