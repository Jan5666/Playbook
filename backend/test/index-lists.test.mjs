// The heatmap index lists are hand-written, and a ticker that is renamed or delisted
// leaves a blank tile and drops out of Rotation without a word. Eleven had
// (2026-12-22). A node test cannot ask Yahoo, so this pins the ones known to be dead.
//   node backend/test/index-lists.test.mjs
import assert from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../../data.js', import.meta.url), 'utf8'), ctx);
const D = ctx.window.PB_DATA;

// old listing -> what happened to it
const DEAD = {
  'US:MMC': 'renamed MRSH', 'US:WBA': 'taken private', 'LSE:LSE': 'the ticker is LSEG',
  'LSE:AHT': 'moved to New York (SUNB)', 'LSE:CRH': 'left London, now New York only', 'LSE:PHNX': 'renamed SDLF',
  'JSE:AMS': 'renamed VAL', 'JSE:RMI': 'renamed OUT', 'FRA:PORS': 'the ticker is P911', 'FRA:1COV': 'bought out',
  'PAR:STM': 'the Paris ticker is STMPA', 'AMS:GLPG': 'renamed LKFT, no longer in the AEX', 'ASX:MFG': 'renamed BJY'
};

test('no index list holds a ticker that no longer trades', () => {
  for (const h of D.HEATMAPS) for (const c of h.constituents) {
    assert.ok(!DEAD[h.market + ':' + c.t], `${h.id} ${c.t}: ${DEAD[h.market + ':' + c.t]}`);
  }
});

test('no index lists a company twice, and each has a sector', () => {
  for (const h of D.HEATMAPS) {
    const t = h.constituents.map(c => c.t);
    assert.equal(new Set(t).size, t.length, h.id);
    for (const c of h.constituents) assert.ok(c.s && c.i && c.m > 0, `${h.id} ${c.t}`);
  }
});

test('the Dow has its 30 members and every "N of" label counts its own list', () => {
  const dow = D.HEATMAPS.find(h => h.id === 'dow').constituents.map(c => c.t);
  assert.equal(dow.length, 30);
  for (const t of ['GOOGL', 'SHW', 'CRM', 'NVDA', 'AMZN']) assert.ok(dow.includes(t), t);
  for (const t of ['VZ', 'DOW', 'WBA', 'INTC']) assert.ok(!dow.includes(t), t);
  for (const h of D.HEATMAPS) {
    const n = /^(\d+) /.exec(h.coverageNote);
    if (n) assert.equal(h.constituents.length, +n[1], `${h.id}: "${h.coverageNote}"`);
  }
});

test('the add-ticker suggestions offer LSEG, not the dead LSE', () => {
  const t = D.LSE_SUGGESTIONS.map(s => s.ticker);
  assert.ok(t.includes('LSEG') && !t.includes('LSE'));
});
