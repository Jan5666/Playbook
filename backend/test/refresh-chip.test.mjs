// Unit tests for the pure fmtAgo + refreshChipState helpers in pb-core.js
// (refresh-confidence UX).   cd backend/test && node refresh-chip.test.mjs
import PBCore from '../../pb-core.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const appSrc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app.js'), 'utf8');

let failures = 0;
const ok = (name, cond, extra) => { console.log(`${cond ? '  ok  ' : ' FAIL '} ${name}${extra ? ' — ' + extra : ''}`); if (!cond) failures++; };
const { fmtAgo, refreshChipState } = PBCore;

ok('exports fmtAgo', typeof fmtAgo === 'function');
ok('exports refreshChipState', typeof refreshChipState === 'function');

// fmtAgo coarsens with age.
ok('fmtAgo just now (0s)',  fmtAgo(1000, 1000) === 'just now');
ok('fmtAgo just now (<5s)', fmtAgo(0, 4000)  === 'just now');
ok('fmtAgo seconds',        fmtAgo(0, 12000) === '12s ago');
ok('fmtAgo minutes',        fmtAgo(0, 3 * 60000) === '3m ago');
ok('fmtAgo hours',          fmtAgo(0, 2 * 3600000) === '2h ago');
ok('fmtAgo days',           fmtAgo(0, 49 * 3600000) === '2d ago');
ok('fmtAgo invalid → empty', fmtAgo(null, 1000) === '');

// refreshChipState priority: updating > error > success > idle(ago) > loading.
ok('cold start → Loading…', refreshChipState({ loading: false, lastUpdateMs: null }).text === 'Loading…');
ok('loading → Updating…', refreshChipState({ loading: true, lastUpdateMs: 123 }).phase === 'updating');
ok('pendingAck → Updating… (instant ack)', refreshChipState({ loading: false, pendingAck: true, lastUpdateMs: 123 }).phase === 'updating');
ok('manual fail shows error immediately', refreshChipState({ failStreak: 1, lastManual: true, lastUpdateMs: 123 }).phase === 'error');
ok('auto fail at 1 does NOT show error', refreshChipState({ failStreak: 1, lastManual: false, lastUpdateMs: 123 }).phase === 'idle');
ok('auto fail at 2 shows error', refreshChipState({ failStreak: 2, lastManual: false, lastUpdateMs: 123 }).phase === 'error');
ok('success flash → Updated ✓', refreshChipState({ justSucceeded: true, lastUpdateMs: 123 }).text === 'Updated ✓');
ok('steady state → Updated Ns ago', refreshChipState({ lastUpdateMs: 0, nowMs: 12000 }).text === 'Updated 12s ago');
ok('error dot is stale', refreshChipState({ failStreak: 2, lastUpdateMs: 1 }).dot === 'stale');
ok('idle dot is live', refreshChipState({ lastUpdateMs: 0, nowMs: 1000 }).dot === 'live');

ok('app.js binds fmtAgo from PBCore', /const\s+fmtAgo\s*=\s*PBCore\.fmtAgo/.test(appSrc));
ok('app.js binds refreshChipState from PBCore', /const\s+refreshChipState\s*=\s*PBCore\.refreshChipState/.test(appSrc));
ok('app.js has no local function fmtAgo / refreshChipState', !/function\s+fmtAgo\s*\(/.test(appSrc) && !/function\s+refreshChipState\s*\(/.test(appSrc));

// ── The sweep must never be able to latch the chip on "Updating…" ───────────
// refreshChipState gives `loading` top priority, so a sweep that never finishes
// pins the chip there forever — and because runFetch's loadingRef gates BOTH the
// auto-poll and the manual button, the button silently stops doing anything.
// That is what "I press refresh and nothing happens" was. usePriceFeed is React
// and never loads under node, so this is a source guard; the behaviour it depends
// on (every network read settling) is covered by data-proxy.test.mjs.
const feed = appSrc.slice(appSrc.indexOf('function usePriceFeed('), appSrc.indexOf('function useAlertEngine('));
ok('a sweep watchdog constant exists', /const\s+SWEEP_WATCHDOG_MS\s*=\s*\d+/.test(appSrc));
ok('runFetch arms the watchdog', /setTimeout\(\s*\(\)\s*=>\s*\{[\s\S]{0,200}?release\(\);?\s*\}\s*,\s*SWEEP_WATCHDOG_MS\)/.test(feed));
ok('the watchdog reports a failure so the chip stops claiming progress',
  /if\s*\(seq\s*!==\s*sweepSeqRef\.current\)\s*return;\s*\n\s*setFailStreak/.test(feed));
ok('release clears BOTH the ref and the react flag', /loadingRef\.current\s*=\s*false;\s*\n\s*setLoading\(false\);/.test(feed));
ok('release is generation-guarded so a late sweep cannot clear a newer one',
  /const\s+release\s*=[\s\S]{0,300}?seq\s*!==\s*sweepSeqRef\.current/.test(feed));
ok('the watchdog is cleared on the normal path', /clearTimeout\(watchdog\);/.test(feed));
ok('a thrown sweep drops its queued force instead of leaking it',
  /catch\s*\(e\)\s*\{[\s\S]{0,300}?pendingForceRef\.current\s*=\s*false;/.test(feed));

// ── Per-symbol feed health ──────────────────────────────────────────────────
// The chip is a SWEEP-level signal and cannot be anything else: refreshChipState
// takes failStreak, and failStreak resets to 0 the moment ANY symbol lands, so a
// sweep that priced 59 of 60 is indistinguishable from a clean one. That is not a
// defect in the chip — it is why the feed has to report the misses separately.
// Without it, a holding that quietly stops updating shows the "Updated ✓" chip, a
// believable price, and a blank Today cell, with nothing anywhere naming it.
ok('the feed reports per-symbol health, not just the sweep verdict',
  /return \{ loading, lastUpdate, failStreak, refresh, refreshNow,[^}]*\bfeedHealth \};/.test(feed));
ok('feedHealth carries both the misses and the guard-held symbols',
  /feedHealth\s*=\s*useMemo\([\s\S]{0,200}?missing:\s*feedMissing[\s\S]{0,80}?held:\s*feedHeld/.test(feed));
ok('runFetch collects fetchQuoteBatch\'s miss list', /onMissing:\s*\(miss\)\s*=>/.test(feed));
ok('the miss list is compared by signature, so a clean poll causes no re-render',
  /setFeedMissing\(prev\s*=>\s*\(sig\(prev\)\s*===\s*sig\(miss\)\s*\?\s*prev\s*:\s*miss\)\)/.test(feed));
// guardBatch used to read only `.quote`, dropping the verdict entirely — a symbol
// the plausibility gate is holding back kept rendering its last good quote and was
// invisible. The `.rejected` read is the whole fix; guard against it regressing to
// the old one-liner.
ok('guardBatch keeps guardQuote\'s rejected verdict', /if\s*\(g\.rejected\)\s*heldRef\.current\[k\]\s*=/.test(feed));
ok('guardBatch clears a symbol once it recovers', /else if\s*\(heldRef\.current\[k\]\)\s*delete heldRef\.current\[k\];/.test(feed));
ok('no bare .quote-only guard call survives',
  !/PBCore\.guardQuote\([^)]*\)\.quote/.test(feed));
// The bridge to the readout: App must actually hand it to SettingsModal, or the
// whole chain is dead code.
ok('App destructures feedHealth from the feed', /mergePrices,\s*feedHealth\s*\}\s*=\s*usePriceFeed\(/.test(appSrc));
ok('SettingsModal receives feedHealth', /feedHealth:\s*feedHealth,/.test(appSrc));

// ── "Loading..." indefinitely over current prices (weekend open) ────────────
// Opened while every market is shut, holding settled quotes, the unforced sweep
// has nothing due: it hits `continue` without a network read and rightly never
// calls setLastUpdate. lastUpdate stayed null and the chip fell through to its
// last branch, "Loading...", for as long as the app stayed open. Reproduced in
// the browser on 2026-12-15 (clock frozen on a Saturday, second open: 0 quote
// requests, chip on "Loading..." throughout).
const { newestFetchedAt } = PBCore;
const NOW = Date.UTC(2026, 11, 12, 10, 0);
ok('exports newestFetchedAt', typeof newestFetchedAt === 'function');
ok('a null lastUpdate is what produced the endless "Loading..."',
  refreshChipState({ lastUpdateMs: null, nowMs: NOW }).text === 'Loading…');
ok('newestFetchedAt picks the newest quote',
  newestFetchedAt({ a: { price: 1, fetchedAt: NOW - 3 * 3600e3 }, b: { price: 2, fetchedAt: NOW - 60e3 } }, NOW) === NOW - 60e3);
ok('newestFetchedAt: empty / missing store -> null',
  newestFetchedAt({}, NOW) === null && newestFetchedAt(null, NOW) === null && newestFetchedAt(undefined, NOW) === null);
ok('newestFetchedAt skips a quote with no price or no usable fetchedAt',
  newestFetchedAt({ a: { fetchedAt: NOW - 1000 }, b: { price: 2 }, c: { price: 3, fetchedAt: NaN }, d: null, e: { price: 4, fetchedAt: NOW - 5000 } }, NOW) === NOW - 5000);
ok('newestFetchedAt distrusts a fetchedAt well in the future (clock moved back)',
  newestFetchedAt({ a: { price: 1, fetchedAt: NOW + 3600e3 }, b: { price: 2, fetchedAt: NOW - 7200e3 } }, NOW) === NOW - 7200e3);
ok('...but caps a few seconds of skew at now rather than dropping it',
  newestFetchedAt({ a: { price: 1, fetchedAt: NOW + 3000 } }, NOW) === NOW);
const fallback = refreshChipState({ lastUpdateMs: newestFetchedAt({ a: { price: 1, fetchedAt: NOW - 3 * 3600e3 } }, NOW), nowMs: NOW });
ok('fed the fallback, the chip reads "Updated 3h ago" with a live dot',
  fallback.phase === 'idle' && fallback.text === 'Updated 3h ago' && fallback.dot === 'live', JSON.stringify(fallback));

// Wiring. ONLY the chip falls back; lastUpdate keeps meaning "the network just
// delivered". Two things read it that way and would break if it were seeded from
// the cache instead (the closed PR #71 did exactly that): the success flash would
// say "Updated ✓" on every launch for a fetch that never happened, and the splash
// gate would drop the loader before a cold open's holdings were priced (measured:
// it waits 4.1 s for late holdings; a seeded lastUpdate lets it go at 2.5 s).
ok('the chip is fed the network time, else the newest quote on screen',
  /const chipUpdateMs = lastUpdateMs != null \? lastUpdateMs : PBCore\.newestFetchedAt\(PBStore\.getPrices\(\), nowTick\);/.test(appSrc)
  && /refreshChipState\(\{ loading, lastUpdateMs: chipUpdateMs,/.test(appSrc));
ok('lastUpdate itself is still network-only (starts null)', /const \[lastUpdate, setLastUpdate\] = useState\(null\);/.test(feed));
ok('the success flash still keys on the network time',
  /if \(lastUpdateMs == null\) return;\s*\n\s*setJustSucceeded\(true\);[\s\S]{0,300}?\}, \[lastUpdateMs\]\);/.test(appSrc));
ok('the splash gate still waits on the network time',
  /const ready = warmStart \|\| lastUpdate \|\|/.test(appSrc) && !/const ready = [^;]*chipUpdateMs/.test(appSrc));
ok('an empty sweep still claims nothing', /if \(!due\.length\) continue;/.test(feed));
console.log(failures ? `\n${failures} test(s) failed` : '\nAll refresh-chip tests passed');
process.exit(failures ? 1 : 0);
