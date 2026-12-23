// ─── Playbook shared core ────────────────────────────────────────────────────
// The ONE source of truth for the app's pure, side-effect-free logic — no React,
// no DOM, no network. It began as the home for the two pieces that used to be
// copy-pasted (and had drifted) between the client (app.js) and the push backend
// (backend/worker.js): market-hours and price-alert evaluation. An alert must
// behave identically whether it's evaluated in the foreground app or by the
// server while the app is closed — so both import this. It now also holds the
// market-symbol/price-unit helpers (shared with the worker) and pure money math
// (e.g. cost-basis averaging) that only the client uses but belongs out of the
// 14k-line app.js where it can be tested in isolation.
//
// No build step on the frontend, so this is a plain classic script with a
// dual-mode footer: CommonJS `module.exports` (so the Worker bundler and the
// Node tests can `import` it) AND `globalThis.PBCore` (so the browser can load it
// via <script src> before app.js). It uses only cross-platform globals
// (Date, Intl, isFinite), so it runs unchanged in the browser, on Cloudflare
// Workers, and in Node.
"use strict";
(function () {
  // Re-arm window after a hit clears; also the "don't re-fire" guard window.
  const TRIGGER_COOLDOWN_MS = 5 * 60 * 1000;

  // ─── Market hours (DST-correct via Intl time zones) ──────────────────────────
  const SESSIONS = {
    // open/close incl. pre/post; regOpen/regClose = regular session. `overnight`:
    // since 6 Dec 2026 NYSE Arca and Nasdaq also trade 21:00 -> 04:00 ET, Sunday to
    // Thursday evenings (the 23-hour day; 20:00-21:00 ET is the daily break). It
    // runs into the next morning's pre-market and belongs to THAT trading day.
    // Kept apart from open/close on purpose: marketOpen() feeds the push Worker's
    // alert cron and the poll cadence, and neither should change meaning here.
    // `since`: the first overnight session (Sun 6 Dec 2026, 21:00 EST = 02:00Z on the
    // 7th). Before it, 21:00-04:00 ET really was shut, so an older timestamp (a
    // quote's fetchedAt, a test fixture) still classifies as it did at the time.
    US:   { tz: 'America/New_York',    open: 4 * 60,  close: 20 * 60, regOpen: 9 * 60 + 30, regClose: 16 * 60,
            overnight: { start: 21 * 60, end: 4 * 60, since: Date.UTC(2026, 11, 7, 2, 0) } },
    JSE:  { tz: 'Africa/Johannesburg', open: 9 * 60,  close: 17 * 60 + 5 },
    TFSA: { tz: 'Africa/Johannesburg', open: 9 * 60,  close: 17 * 60 + 5 },
    LSE:  { tz: 'Europe/London',       open: 8 * 60,  close: 16 * 60 + 35 },
    ASX:  { tz: 'Australia/Sydney',    open: 10 * 60, close: 16 * 60 + 10 },
    FRA:  { tz: 'Europe/Berlin',       open: 9 * 60,  close: 17 * 60 + 35 },
    PAR:  { tz: 'Europe/Paris',        open: 9 * 60,  close: 17 * 60 + 35 },
    AMS:  { tz: 'Europe/Amsterdam',    open: 9 * 60,  close: 17 * 60 + 35 },
    CRYPTO: { tz: 'UTC',               open: 0,       close: 24 * 60, alwaysOpen: true }
  };

  // One date reader per kind and time zone, kept. Making one is what costs: a US price has up to
  // 960 one-minute bars and each was given its own, which held the page up for 30 ms per price
  // (Safari's engine), so anything under a finger stuttered whenever prices came in.
  const ZONE_READERS = {
    clock: ['en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }],
    day: ['en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }],
    name: ['en-US', { timeZoneName: 'short' }]
  };
  const _zoneReaders = {};
  function zoneReader(kind, tz) {
    const key = kind + tz, [locale, parts] = ZONE_READERS[kind];
    return _zoneReaders[key] || (_zoneReaders[key] = new Intl.DateTimeFormat(locale, { timeZone: tz, ...parts }));
  }

  function marketOpen(market, now = new Date()) {
    if (market === 'CRYPTO') return true; // 24/7, incl. weekends
    const s = SESSIONS[market] || SESSIONS.US;
    try {
      const parts = zoneReader('clock', s.tz).formatToParts(now);
      const get = t => parts.find(p => p.type === t)?.value;
      const wd = get('weekday');
      if (wd === 'Sat' || wd === 'Sun') return false;
      let hh = parseInt(get('hour'), 10);
      if (hh === 24) hh = 0; // some ICU builds emit 24 for midnight
      const mins = hh * 60 + parseInt(get('minute'), 10);
      return mins >= s.open && mins <= s.close;
    } catch (_e) { return true; } // if Intl tz fails, assume open (poll/check normally)
  }

  function anyMarketOpen(items) {
    if (!items || items.length === 0) return true; // nothing tracked yet → treat as open
    const seen = new Set();
    for (const it of items) {
      if (seen.has(it.market)) continue;
      seen.add(it.market);
      if (marketOpen(it.market)) return true;
    }
    return false;
  }

  // Market-local { weekday short, minutes-since-midnight } for an instant, via
  // Intl (DST-correct). Same parse shape marketOpen uses inline.
  function localWeekdayMins(tz, now) {
    const parts = zoneReader('clock', tz).formatToParts(now);
    const get = t => parts.find(p => p.type === t)?.value;
    let hh = parseInt(get('hour'), 10);
    if (hh === 24) hh = 0;
    return { wd: get('weekday'), mins: hh * 60 + parseInt(get('minute'), 10) };
  }

  // "09:30 EDT" — the regular-open minute formatted with the market's CURRENT tz
  // abbreviation (DST-correct at `now`). Used for the "Closed · opens …" badge.
  function fmtOpenLabel(tz, openMins, now) {
    const hh = String(Math.floor(openMins / 60)).padStart(2, '0');
    const mm = String(openMins % 60).padStart(2, '0');
    let abbr = '';
    try {
      const parts = zoneReader('name', tz).formatToParts(new Date(now));
      abbr = parts.find(p => p.type === 'timeZoneName')?.value || '';
    } catch (_e) {}
    return abbr ? `${hh}:${mm} ${abbr}` : `${hh}:${mm}`;
  }

  // Is a market with an overnight session (SESSIONS[m].overnight) inside it? The
  // evening half runs Sunday-Thursday from `start`; the early-morning half Monday-
  // Friday until `end`. So Friday night and Saturday are shut, and Sunday 21:00 ET
  // opens Monday's trading day.
  const OVERNIGHT_EVENING = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
  const OVERNIGHT_MORNING = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  function inOvernight(s, wd, mins, now) {
    const o = s && s.overnight;
    if (!o) return false;
    if (typeof o.since === 'number' && now < o.since) return false;
    if (mins >= o.start) return OVERNIGHT_EVENING.indexOf(wd) >= 0;
    if (mins < o.end) return OVERNIGHT_MORNING.indexOf(wd) >= 0;
    return false;
  }

  // Per-symbol market-session phase + the regular-open label, clock-derived (no
  // holiday calendar — same limitation as marketOpen). phase ∈
  // 'pre'|'open'|'post'|'overnight'|'closed'. Markets without regOpen/regClose have
  // no extended hours, so their whole [open,close] window is 'open'. 'overnight'
  // (US only, 21:00-04:00 ET since 6 Dec 2026) is NOT a regular session: every
  // `phase === 'open'` gate treats it exactly like 'closed', and the day move stays
  // the last completed session's. It only means a live price exists to show.
  function marketSession(market, now = Date.now()) {
    if (market === 'CRYPTO') return { phase: 'open', nextOpen: null };
    const s = SESSIONS[market] || SESSIONS.US;
    try {
      const { wd, mins } = localWeekdayMins(s.tz, now);
      const weekend = wd === 'Sat' || wd === 'Sun';
      const regOpen = typeof s.regOpen === 'number' ? s.regOpen : s.open;
      const regClose = typeof s.regClose === 'number' ? s.regClose : s.close;
      let phase;
      if (inOvernight(s, wd, mins, now)) {
        phase = 'overnight';
      } else if (weekend || mins < s.open || mins >= s.close) {
        phase = 'closed';
      } else {
        if (mins < regOpen) phase = 'pre';
        else if (mins >= regClose) phase = 'post';
        else phase = 'open';
      }
      return { phase, nextOpen: (phase === 'closed' || phase === 'overnight') ? fmtOpenLabel(s.tz, regOpen, now) : null };
    } catch (_e) {
      return { phase: 'open', nextOpen: null }; // Intl failure → assume open (don't show a false "Closed")
    }
  }

  // "Has this instrument actually traded during the user's current local
  // calendar day?" — the kernel behind the dashboard's "Today" aggregates.
  // Before a market opens for the day, its quotes still carry yesterday's
  // session (price = last close, prevClose = the close before), so summing
  // price−prevClose would report YESTERDAY's move as part of today's. Gating
  // on the last regular tick's local day keeps "Today" meaning the user's
  // today across US/JSE/LSE sessions.
  function tradedToday(tickMs, nowMs = Date.now()) {
    if (typeof tickMs !== 'number' || !isFinite(tickMs)) return false;
    const a = new Date(tickMs), b = new Date(nowMs);
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }
  // Has `market`'s REGULAR session begun on its own current local day? This is
  // deliberately NOT a marketSession() phase check: the JSE at 18:00 SAST is
  // 'closed', but it plainly traded today and must keep counting until the
  // viewer's day rolls over. Only the START of the regular session matters.
  // Pre/after-hours are excluded on purpose -- before the regular open a quote's
  // price is still yesterday's close, so its day move is yesterday's move.
  function regularSessionStartedToday(market, nowMs = Date.now()) {
    if (market === 'CRYPTO') return true; // 24/7, incl. weekends
    const s = SESSIONS[market] || SESSIONS.US;
    try {
      const { wd, mins } = localWeekdayMins(s.tz, new Date(nowMs));
      if (wd === 'Sat' || wd === 'Sun') return false;
      return mins >= (typeof s.regOpen === 'number' ? s.regOpen : s.open);
    } catch (_e) { return true; } // Intl failure: fail open, matching marketOpen
  }
  // Quote-level wrapper: the market must have opened for its regular session,
  // AND the quote's own last tick must fall on the viewer's current local day.
  // Sources with no tick timestamp (e.g. Stooq) fall back to the session clock.
  function quoteTradedToday(quote, market, nowMs = Date.now()) {
    if (!quote) return false;
    // A market contributes nothing to "Today" until its regular session opens.
    // Yahoo's regularMarketTime cannot answer this: a single pre-market print
    // stamps today's date hours before the open, which is exactly how
    // yesterday's whole US session used to land in the SA morning's "Today".
    // We derive the answer from SESSIONS instead of trusting the feed.
    if (!regularSessionStartedToday(market, nowMs)) return false;
    // A quote that KNOWS which session produced it must have come from today's.
    // Sources with no tick timestamp (Stooq's end-of-day CSV) otherwise fall through
    // to the clock check below, and yesterday's close gets counted as today's move
    // the moment the market opens. null/undefined still passes — exactly the rule
    // the two "Today" aggregates in pb-views.js already apply on their own.
    if (quote.sessionDay != null && quote.sessionDay !== marketDayKey(nowMs, market)) return false;
    if (typeof quote.regularMarketTime === 'number' && isFinite(quote.regularMarketTime)) {
      return tradedToday(quote.regularMarketTime, nowMs);
    }
    return marketSession(market, nowMs).phase === 'open';
  }

  // WHICH SESSION does this quote's day move describe? One kernel, because the
  // aggregates and the rows had drifted apart and that drift was the bug:
  // `quoteTradedToday` + `sessionDay` gated the two "Today" sums, while every
  // holding row decided its caption from the WALL CLOCK alone
  // (`marketSession(...).phase !== 'open'`). A quote that is a session behind
  // while its market is open therefore vanished from the totals — correctly — but
  // still printed its stale percentage on the row as a bare, uncaptioned figure.
  // In the SA morning that reads as "today is +2.94%" when +2.94% was yesterday.
  //
  //   'live'    market is in its regular session AND the quote came from it
  //   'atClose' the quote is the most recent COMPLETED session's, which is the
  //             honest thing to show pre-open, after the close and at weekends
  //             (Yahoo shows the same) — it just needs saying out loud
  //   'stale'   the market's regular session HAS run today but this quote is from
  //             an earlier one: the number is real, but it is not today's
  //   'none'    no quote
  //
  // CRYPTO is always 'live': it never closes, so it has no "at close" to report.
  function quoteSessionState(quote, market, nowMs = Date.now()) {
    if (!quote) return 'none';
    if (market === 'CRYPTO') return 'live';
    // Before the bell (and at weekends) every quote is necessarily the last
    // completed session's — including a perfectly fresh one — so this is 'atClose'
    // rather than 'stale'. Distinguishing the two is the whole point: only 'stale'
    // means the app is showing something it should have replaced by now.
    if (!regularSessionStartedToday(market, nowMs)) return 'atClose';
    // Today's session has run. A quote that belongs to it is 'live' while the tape
    // is still moving and 'atClose' once it stops.
    const settled = marketSession(market, nowMs).phase === 'open' ? 'live' : 'atClose';
    // From here the gates are quoteTradedToday's, in its order, so the two can
    // never disagree about which quotes are stale — a number in the totals but
    // hidden on its own row (or the reverse) would be worse than either bug.
    // The ONE deliberate difference is the ending: quoteTradedToday finishes with
    // "is the market open right now?" for tick-less sources, which after the close
    // would brand today's own closing quote as not-today. Here that tail becomes
    // `settled`, which is the same question asked for presentation instead.
    if (quote.sessionDay != null && quote.sessionDay !== marketDayKey(nowMs, market)) return 'stale';
    // A tick on an earlier local day is positive evidence of staleness — and it
    // overrides a sessionDay claiming today, because a quote whose two signals
    // contradict each other has not earned the right to render as live.
    if (typeof quote.regularMarketTime === 'number' && isFinite(quote.regularMarketTime)) {
      if (tradedToday(quote.regularMarketTime, nowMs)) return settled;
      // Not on the VIEWER's day — but a row describes the MARKET's session, so ask
      // the market's calendar too. Seen from SA, New York's session ends at 22:00
      // SAST and its day runs on until 06:00 SAST (07:00 in winter), so after SA
      // midnight a perfectly good US quote sat on the viewer's yesterday and every
      // US row was withheld as 'stale' for six or seven hours each night. On the
      // market's own day it is that session's move; `settled` captions it.
      // The aggregates (quoteTradedToday) deliberately keep the viewer's day — the
      // "Today" pill is about the user's today — so this can only turn a would-be
      // 'stale' row into a captioned one, never put an uncounted number on a row
      // as 'live' outside a session that straddles the viewer's midnight.
      return marketDayKey(quote.regularMarketTime, market) === marketDayKey(nowMs, market) ? settled : 'stale';
    }
    // No tick at all (Stooq's CSV, an old cached quote). Absence is evidence of
    // nothing, so it reads as the last completed session and gets captioned
    // rather than withheld.
    return settled;
  }

  // Is `next` a quote from EARLIER than the one already held? Then it must not
  // replace it. The merge used to accept whatever arrived last, and plenty arrives
  // late or old: an auto-poll answered from a CORS proxy's cache (the pre-open
  // response, served for hours), the Stooq end-of-day fallback (yesterday's row by
  // construction), or a superseded sweep's last batch landing after a newer one.
  // Each of those quietly put yesterday back on a row the refresh button had just
  // fixed — "I press refresh and nothing happens", and "it mixes up yesterday and
  // today". Order of evidence: the session the quote belongs to, then the tick.
  // Unknown on either side never blocks — a source that cannot say how old it is
  // gets the benefit of the doubt, exactly as before.
  function quoteOlderThan(prev, next, nowMs = Date.now()) {
    if (!prev || !next) return false;
    if (typeof prev.price !== 'number' || !isFinite(prev.price) || prev.price <= 0) return false;
    // A held quote claiming a tick from the future is not a yardstick (device clock
    // or a corrupt cache); never let it lock a symbol out of updates.
    const tPrev = prev.regularMarketTime, tNext = next.regularMarketTime;
    if (typeof tPrev === 'number' && tPrev > nowMs + 3600 * 1000) return false;
    const a = prev.sessionDay, b = next.sessionDay;
    // YYYY-MM-DD, so a string compare is a date compare.
    if (typeof a === 'string' && typeof b === 'string' && a !== b) return b < a;
    if (typeof tPrev === 'number' && isFinite(tPrev) && typeof tNext === 'number' && isFinite(tNext)) {
      return tNext < tPrev;
    }
    return false;
  }

  // The market-local day of the most recent regular session that has at least
  // STARTED (today once the bell has rung, else the previous weekday). No holiday
  // calendar, same as everything else here — a holiday just makes a quote look
  // one session short, which only ever costs an extra fetch.
  function lastSessionDay(market, nowMs = Date.now()) {
    const today = marketDayKey(nowMs, market);
    if (today == null) return null;
    if (regularSessionStartedToday(market, nowMs)) return today;
    let t = Date.parse(today + 'T12:00:00Z');
    if (!isFinite(t)) return null;
    do { t -= 86400000; } while (new Date(t).getUTCDay() === 0 || new Date(t).getUTCDay() === 6);
    return new Date(t).toISOString().slice(0, 10);
  }

  // Sweep order: what the user is waiting on goes first. The plan's order is
  // "active list, positions, watchlist, alerts, ribbon" — fine for a healthy book,
  // but in the SA morning it put every closed US name ahead of the JSE holding
  // whose price is actually moving, and a symbol that FAILED sat behind a hundred
  // that were fine. Stable three-tier partition, original order kept inside each:
  //   0  nothing usable to show: no quote, a 'stale' one, or a key the caller
  //      flags (held by the plausibility gate / missed by the last sweep)
  //   1  its market is in its regular session right now
  //   2  everything else
  function prioritizeSweep(items, prices, nowMs = Date.now(), flagged) {
    const tiers = [[], [], []];
    const p = prices || {};
    for (const it of items || []) {
      const key = priceKey(it.market, it.ticker);
      const q = p[key];
      let tier = 2;
      if (!q || typeof q.price !== 'number' || !isFinite(q.price)
          || (flagged && flagged.has(key))
          || quoteSessionState(q, it.market, nowMs) === 'stale') tier = 0;
      else if (marketSession(it.market, nowMs).phase === 'open') tier = 1;
      tiers[tier].push(it);
    }
    return tiers[0].concat(tiers[1], tiers[2]);
  }

  // Does this market have a pre/post session at all? Markets without regOpen and
  // regClose (JSE, TFSA, LSE, ASX, FRA, PAR, AMS) have exactly one window, so their
  // whole [open, close] span is the regular session — see SESSIONS. An UNKNOWN
  // market falls back to US, i.e. "assume it does", because every caller uses a
  // false here to skip work.
  function hasExtendedSession(market) {
    if (market === 'CRYPTO') return false;   // never closed; has no pre/post either
    const s = SESSIONS[market] || SESSIONS.US;
    return typeof s.regOpen === 'number' && typeof s.regClose === 'number';
  }
  // Can this quote still change before the market next opens? If not, re-fetching it
  // spends a proxy round-trip to receive bytes we already hold — and the sweep's
  // whole problem is that it makes far too many of those (the 45s poll covers the
  // user's entire universe through six shared free CORS proxies).
  //
  // "Settled" = the market is SHUT and the quote is already that last completed
  // session's close. Deliberately narrow:
  //   - 'stale' is NOT settled. A quote a session behind is exactly what we want to
  //     keep retrying, closed market or not.
  //   - the age bound matters. Before the bell quoteSessionState calls EVERY quote
  //     'atClose', including one that last landed three days ago, so without it a
  //     symbol that has quietly stopped updating would be skipped all night and only
  //     get another chance at the open.
  // Only the auto-poll consults this; a manual refresh must never skip anything.
  const QUOTE_SETTLED_MAX_AGE_MS = 24 * 3600 * 1000;
  // How long after a market shuts before a fetch can be trusted to hold its CLOSE.
  // Yahoo's JSE and LSE feeds run ~15 minutes behind, and both exchanges finish
  // with a closing auction, so a quote fetched at 17:06 SAST carries a ~16:50
  // print — before the auction set the official close. It used to be marked
  // settled on the spot and frozen until the next morning's bell, so the whole
  // "At close" morning view was built on a pre-auction price.
  const QUOTE_SETTLE_GRACE_MS = 40 * 60 * 1000;
  function quoteSettled(quote, market, nowMs = Date.now()) {
    if (!quote || market === 'CRYPTO') return false;
    if (typeof quote.price !== 'number' || !isFinite(quote.price) || quote.price <= 0) return false;
    const at = quote.fetchedAt;
    if (typeof at !== 'number' || !isFinite(at) || (nowMs - at) > QUOTE_SETTLED_MAX_AGE_MS) return false;
    if (marketSession(market, nowMs).phase !== 'closed') return false;
    // Fetched well after the market shut — not in the minutes the delayed feed is
    // still catching up with the close.
    if (marketSession(market, at).phase !== 'closed'
        || marketSession(market, at - QUOTE_SETTLE_GRACE_MS).phase !== 'closed') return false;
    // ...and it is the most recent session's quote. Before the bell
    // quoteSessionState calls EVERY quote 'atClose', so a proxy-cached answer two
    // sessions old used to be skipped all night too.
    if (quote.sessionDay != null && quote.sessionDay !== lastSessionDay(market, nowMs)) return false;
    return quoteSessionState(quote, market, nowMs) === 'atClose';
  }

  // The overnight session (US, 21:00-04:00 ET) is real trading, so a US quote is
  // no longer "settled" through the SA morning -- quoteSettled() says so, because
  // its market is not 'closed'. But an overnight tape is thin and slow, and in the
  // SA morning it shares the free proxies with the JSE open, so the AUTO-poll
  // refreshes such a quote at most every OVERNIGHT_POLL_MS (Jan's call,
  // 2026-12-11: "every 5 min, JSE first"). A 'stale' quote is never held back --
  // it is wrong, not just old -- and a manual refresh skips nothing (app.js).
  //
  // The slack matters: with nothing else open the poll itself ticks every 5 min
  // (app.js CLOSED_POLL_MS), and fetchedAt is stamped when the quote LANDS, a few
  // seconds after the tick that asked for it -- so the next tick finds it 4:5x old.
  // A bare `< 5 min` skipped it there and the refresh quietly became every 10 min.
  const OVERNIGHT_POLL_MS = 5 * 60 * 1000;
  const OVERNIGHT_POLL_SLACK_MS = 30 * 1000;
  function quoteOvernightFresh(quote, market, nowMs = Date.now()) {
    if (!quote || typeof quote.price !== 'number' || !isFinite(quote.price) || quote.price <= 0) return false;
    if (marketSession(market, nowMs).phase !== 'overnight') return false;
    const at = quote.fetchedAt;
    if (typeof at !== 'number' || !isFinite(at) || at > nowMs
        || nowMs - at >= OVERNIGHT_POLL_MS - OVERNIGHT_POLL_SLACK_MS) return false;
    return quoteSessionState(quote, market, nowMs) !== 'stale';
  }

  // Relative "time since" for the freshness chip; coarsens as it ages so the
  // user always sees movement within a few seconds of a refresh.
  function fmtAgo(fromMs, nowMs = Date.now()) {
    if (typeof fromMs !== 'number' || !isFinite(fromMs)) return '';
    const sec = Math.max(0, Math.floor((nowMs - fromMs) / 1000));
    if (sec < 5) return 'just now';
    if (sec < 60) return `${sec}s ago`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    return `${Math.floor(hr / 24)}d ago`;
  }

  // The status chip's display state, resolved from the price feed's existing
  // signals plus a small ack/flash. Priority: in-flight/just-pressed (Updating…)
  // beats a failure, which beats the brief success flash, which beats the steady
  // "Updated Ns ago", which beats the cold-start "Loading…". A MANUAL failure
  // shows immediately (the user just asked); a background-poll failure waits for
  // failStreak ≥ 2 so a single transient blip doesn't cry wolf.
  function refreshChipState({ loading = false, lastUpdateMs = null, failStreak = 0, pendingAck = false, lastManual = false, justSucceeded = false, nowMs = Date.now() } = {}) {
    if (loading || pendingAck) return { phase: 'updating', text: 'Updating…', dot: 'loading' };
    const failed = lastManual ? failStreak >= 1 : failStreak >= 2;
    if (failed) return { phase: 'error', text: "Couldn't refresh — tap to retry", dot: 'stale' };
    if (justSucceeded) return { phase: 'success', text: 'Updated ✓', dot: 'live' };
    if (typeof lastUpdateMs === 'number' && isFinite(lastUpdateMs)) {
      return { phase: 'idle', text: `Updated ${fmtAgo(lastUpdateMs, nowMs)}`, dot: 'live' };
    }
    return { phase: 'loading', text: 'Loading…', dot: 'loading' };
  }

  // The newest fetchedAt among the quotes the app is showing, or null. It is the
  // chip's fallback while no sweep has reported a network read this session. An
  // app opened while every market is shut, holding settled quotes, has nothing
  // due: the sweep never fetches, so it rightly never sets lastUpdate, and the
  // chip used to sit on "Loading..." indefinitely over perfectly current prices.
  // A quote's fetchedAt is exactly when that data WAS fetched, so "Updated 3h ago"
  // is the true statement. Every writer of the price store merges a real network
  // quote, so the value is never invented. A fetchedAt more than a minute in the
  // future (a device clock that moved back) is not trusted.
  function newestFetchedAt(prices, nowMs = Date.now()) {
    if (!prices || typeof prices !== 'object') return null;
    let newest = null;
    for (const k in prices) {
      const q = prices[k];
      if (!q || typeof q.price !== 'number') continue;
      const at = q.fetchedAt;
      if (typeof at !== 'number' || !isFinite(at) || at > nowMs + 60 * 1000) continue;
      if (newest == null || at > newest) newest = at;
    }
    return newest == null ? null : Math.min(newest, nowMs);
  }

  // market:ticker price-map key — shared so app.js and pb-data.js can't drift.
  function priceKey(market, ticker) { return market + ':' + ticker; }

  // Two-tier price-fetch planner (Phase 2 inc 3). Given the user's own tiers (in
  // priority order), the lazy per-view lists, the set of already-visited (warmed)
  // lazy views, and the active view, returns:
  //   order — the de-duped fetch list as {market,ticker}, with the ACTIVE lazy
  //           list floated to the front so what's on screen refreshes first,
  //           then the fast tiers, then any other warmed lazy lists.
  //   key   — the FAST-TIER membership signature (sorted, joined). It excludes the
  //           lazy lists on purpose, so reordering (a tab switch) or warming a new
  //           lazy list never changes it — only a change to the user's own universe
  //           does. Callers use it as the "refetch when this changes" key.
  function buildFetchPlan({ fastTiers = [], lazyLists = {}, warmed, activeView } = {}) {
    const warmedSet = warmed instanceof Set ? warmed : new Set(warmed || []);
    const seen = new Set();
    const orderedKeys = [];
    const push = (k) => { if (k && !seen.has(k)) { seen.add(k); orderedKeys.push(k); } };
    // 1. Active lazy list first (only if the active view actually is a lazy list).
    if (activeView && lazyLists[activeView]) lazyLists[activeView].forEach(push);
    // 2. Fast tiers in their given priority order.
    fastTiers.forEach(tier => (tier || []).forEach(push));
    // 3. Remaining warmed lazy lists (the active one is already in).
    warmedSet.forEach(v => { if (v !== activeView && lazyLists[v]) lazyLists[v].forEach(push); });
    // key: fast-tier price-keys only, de-duped + sorted so it is order-independent.
    const fastSeen = new Set();
    fastTiers.forEach(tier => (tier || []).forEach(k => { if (k) fastSeen.add(k); }));
    const key = Array.from(fastSeen).sort().join(',');
    const order = orderedKeys.map(k => { const i = k.indexOf(':'); return { market: k.slice(0, i), ticker: k.slice(i + 1) }; });
    return { order, key };
  }

  // ─── Price-alert evaluation ──────────────────────────────────────────────────
  // Can an alert be checked with the app closed? The Worker and the service worker
  // only know Yahoo. The MACRO indicators (Fear & Greed, CPI, payrolls, Fed rate,
  // liquidity) are computed in the app from FRED and VIX data, and their names mean
  // something else on Yahoo: FNG is a leveraged ETF at about $3, so "Fear & Greed
  // below 20" fired at once while the index stood at 59.
  function backgroundCheckable(alert) { return !!alert && alert.market !== 'MACRO'; }

  // Pure state machine, identical to what both engines already ran:
  //   waiting → (price crosses target) → fire once, record { status:'hit', at }.
  //   hit → stays hit while the condition holds; once it clears it holds the hit
  //   state through the cooldown, then re-arms to 'waiting' so it can fire again.
  //
  // `prices` maps "MARKET:TICKER" → a NUMBER (the live price). The client passes
  // its quote objects' `.price` (and drops stale quotes before calling, which the
  // server doesn't need to since it fetches fresh). Returns the next seen-map, any
  // newly-fired triggers, and whether persisted state changed (so the caller can
  // skip a write when nothing moved).
  function evaluateAlerts(alerts, prices, seen, opts) {
    opts = opts || {};
    const now = opts.now != null ? opts.now : Date.now();
    const cooldownMs = opts.cooldownMs != null ? opts.cooldownMs : TRIGGER_COOLDOWN_MS;
    seen = seen || {};
    const nextSeen = {};
    const newTriggers = [];
    let changed = false;
    for (const a of (alerts || [])) {
      // Inactive, missing-price, or malformed-target alerts: carry prior state
      // forward untouched, never fire.
      if (!a.active) { if (seen[a.id] !== undefined) nextSeen[a.id] = seen[a.id]; continue; }
      const px = prices[a.market + ':' + a.ticker];
      if (px == null || !isFinite(px)) { if (seen[a.id] !== undefined) nextSeen[a.id] = seen[a.id]; continue; }
      if (typeof a.targetPrice !== 'number' || !isFinite(a.targetPrice)) { if (seen[a.id] !== undefined) nextSeen[a.id] = seen[a.id]; continue; }
      const hit = a.direction === 'above' ? px >= a.targetPrice : px <= a.targetPrice;
      const prior = seen[a.id] !== undefined ? seen[a.id] : 'waiting';
      if (hit) {
        if (prior === 'waiting') {
          nextSeen[a.id] = { status: 'hit', at: now };
          newTriggers.push({ ...a, triggerPrice: px, triggeredAt: new Date(now).toISOString() });
          changed = true;
        } else {
          nextSeen[a.id] = prior; // already hit — no re-fire
        }
      } else {
        if (typeof prior === 'object' && prior !== null && (now - prior.at) < cooldownMs) {
          nextSeen[a.id] = prior; // still cooling down — hold the hit state
        } else {
          nextSeen[a.id] = 'waiting';
          if (prior !== 'waiting') changed = true; // re-armed
        }
      }
    }
    // Dropped keys (alerts removed) count as a change so the caller prunes them.
    if (!changed) for (const k in seen) if (!(k in nextSeen)) { changed = true; break; }
    return { nextSeen, newTriggers, changed };
  }

  // ─── Market symbols & price units ────────────────────────────────────────────
  // Lifted verbatim from app.js (the canonical, richer copies) so the client and
  // the Worker build the SAME Yahoo symbol and apply the SAME cent/pence divisor.
  // Both previously kept crude, drifted duplicates: the Worker fetched the wrong
  // instrument for ^SPX/^VIX and mis-scaled some JSE/LSE units — which can fire an
  // alert the foreground app never would. These are pure (only encodeURIComponent
  // + RegExp + String), so they run unchanged in browser, Worker, and Node.
  function centDivisor(market, currency) {
    const raw = currency || '';
    const c = raw.toUpperCase();
    // Market-independent minor units Yahoo emits regardless of which market the
    // user filed the symbol under: "GBp"/"GBX" (UK pence), "ZAc"/"ZAX" (SA cents).
    // A trailing lowercase letter on an otherwise GB*/ZA* code is the pence/cents
    // convention; catching it here means a London listing accidentally fetched
    // under "US" still shows a sane magnitude instead of a 100x-inflated price.
    if (c === 'GBX' || c === 'ZAX' || c === 'ZAC') return 100;
    if (/[a-z]$/.test(raw) && /^(GB|ZA)/.test(c)) return 100;
    const isJseCent = (market === 'JSE' || market === 'TFSA') && (c === 'ZAC' || c === 'ZAR' && /[cC]$/.test(raw));
    const isLseGBX = market === 'LSE' && c === 'GBX';
    // Yahoo sometimes returns "GBp" (mixed case) for pence-denominated LSE
    // instruments, but also plain "GBP" for pound-denominated ones. Treat any
    // lowercase-p suffix as pence, and conservatively treat bare "GBP" on LSE
    // tickers that report via the .L suffix as pence too — the chart endpoint
    // almost always returns values in pence for LSE.
    const isLseGBp = market === 'LSE' && (c === 'GBP' && /[pP]$/.test(raw));
    const isLseBareGBP = market === 'LSE' && raw === 'GBP';
    return (isJseCent || isLseGBX || isLseGBp || isLseBareGBP) ? 100 : 1;
  }
  // JSE and TFSA are the SAME underlying exchange — a TFSA is a tax wrapper around
  // JSE-listed instruments, not a separate venue — so both build the identical
  // Yahoo symbol (.JO), settle in the same currency (ZAR), and apply the same
  // cent divisor. Anything that decides "is this listing on the market the user
  // chose?" must ask this, never `a === b`: strict equality made every live JSE
  // search result look off-market to a TFSA row, so listings that exist and price
  // perfectly well reported "no match" purely because of the account label.
  function sameUnderlyingExchange(a, b) {
    if (a === b) return true;
    const norm = m => (m === 'TFSA' ? 'JSE' : m);
    return norm(a) === norm(b);
  }
  // The exchange suffix Yahoo appends to a bare local ticker.
  const MARKET_SUFFIX = { JSE: '.JO', TFSA: '.JO', LSE: '.L', ASX: '.AX', FRA: '.F', PAR: '.PA', AMS: '.AS' };
  // The Worker is deployed by hand, so the live one can lag this file. It reports this
  // number on /health and Settings -> Connections says when it is behind. Raise it with
  // any change that alters what the Worker does. 2 = background alerts skip app-only
  // indicators, and coins use their numbered Yahoo symbols (2026-12-22). 3 = Arbitrum
  // and Toncoin are priced as themselves, not as another coin (2026-12-23).
  const WORKER_VERSION = 3;

  // Coins Yahoo lists under a numbered symbol (or a new name), because the bare one
  // belongs to another coin or to nothing: "UNI-USD" and "SUI-USD" have no price at
  // all. Every entry was checked by name and price on Yahoo, 2026-12-22. MATIC and
  // RNDR are the pre-rename tickers (both migrated 1:1), kept for stored holdings.
  const CRYPTO_YAHOO = {
    UNI: 'UNI7083', POL: 'POL28321', MATIC: 'POL28321', APT: 'APT21794', SUI: 'SUI20947',
    GRT: 'GRT6719', PEPE: 'PEPE24478', RNDR: 'RENDER', STX: 'STX4847', IMX: 'IMX10603',
    // These two DO have a price under the bare symbol, but it is another coin's
    // (ARbit, "TON Token"). Checked by name and price on Yahoo, 2026-12-23.
    ARB: 'ARB11841', TON: 'TON11419'
  };
  // Yahoo's base symbol back to the coin's own ticker, so a search result books the
  // same coin the suggestion list does ("UNI7083" -> "UNI").
  function cryptoTickerFromYahoo(base) {
    const b = String(base == null ? '' : base).toUpperCase();
    for (const k of Object.keys(CRYPTO_YAHOO)) if (CRYPTO_YAHOO[k] === b && b !== 'RENDER') return k;
    return b;
  }
  function yahooSymbol(ticker, market) {
    // A stored ticker can ALREADY carry its suffix, so every branch has to be
    // idempotent the way CRYPTO's pair guard always was — these ones were not.
    // The Add-Holding modal saves the raw typed text when live verification fails
    // and the user force-adds, so "SOL.JO" on market JSE is a shape that really
    // reaches here; it asked Yahoo for "SOL.JO.JO", which resolves to nothing, and
    // then fell through to Stooq's "sol.jo.jo", which resolves to nothing either.
    // The symbol simply stops updating and keeps rendering its last stored quote —
    // priced, so it still counts in the "N of M" denominator, but a session behind
    // forever, so it never counts in the numerator. Silent by construction.
    // encodeURIComponent matches the US/CRYPTO branches (a '.' is unreserved, so
    // an already-clean symbol is unchanged) and stops a stray '^'/'&'/'#' in a
    // stored ticker from building a malformed url.
    const suffix = MARKET_SUFFIX[market];
    if (suffix) {
      const t = String(ticker == null ? '' : ticker);
      return encodeURIComponent(t.toUpperCase().endsWith(suffix) ? t : t + suffix);
    }
    // Crypto is held as a bare symbol (BTC, ETH); Yahoo prices it as a USD pair.
    // Guard against a symbol that already carries the pair so we never double it.
    if (market === 'CRYPTO') {
      const base = String(ticker == null ? '' : ticker).replace(/-USD$/i, '');
      const mapped = CRYPTO_YAHOO[base.toUpperCase()];
      if (mapped) return encodeURIComponent(mapped + '-USD');
      return /-USD$/i.test(ticker) ? encodeURIComponent(ticker) : encodeURIComponent(ticker + '-USD');
    }
    if (ticker === '^SPX') return '%5EGSPC';
    if (ticker === '^VIX') return '%5EVIX';
    if (ticker === '^GSPC') return '%5EGSPC';
    return encodeURIComponent(usClassTicker(ticker, market));
  }
  // US share classes: people (and brokers) write BRK.B, Yahoo writes BRK-B. A US
  // ticker carries no exchange suffix, so a dot plus A, B or C is a class. Other single
  // letters are left alone: "VOD.L" is London and "BMW.F" Frankfurt.
  function usClassTicker(ticker, market) {
    return (market == null || market === 'US') ? String(ticker == null ? '' : ticker).replace(/^([A-Za-z]{1,5})\.([ABCabc])$/, '$1-$2') : ticker;
  }

  // ─── Printing a PRICE (not a sum of money) ───────────────────────────────────
  // Two decimals from 1 up, as always. Below 1, enough to keep four significant
  // digits: SHIB at 0.00000313 read "$0.00" and DOGE at 0.0479 read "$0.05", which
  // was also what Buy and Sell pre-filled. `ref` lends its precision to a figure
  // measured against a price (a day move of -0.0012 beside 0.0479).
  function priceDecimals(v) {
    const a = Math.abs(v);
    if (!(a > 0) || !isFinite(a) || a >= 1) return 2;
    return Math.min(12, Math.max(2, 3 - Math.floor(Math.log10(a))));
  }
  function fmtPrice(v, ref) {
    if (v == null || !isFinite(v)) return '\u2014';
    return Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: priceDecimals(ref != null && isFinite(ref) ? ref : v) });
  }
  // The same number for an input box: no grouping, no exponent.
  function priceInputValue(v) {
    if (v == null || !isFinite(v)) return '';
    const d = priceDecimals(v), str = Number(v).toFixed(d);
    return d > 2 ? str.replace(/(\.\d\d\d*?)0+$/, '$1') : str;
  }
  // A share or coin count without float noise (0.060000000000000005 -> "0.06").
  function fmtQty(n) {
    if (n == null || !isFinite(n)) return '';
    return Number(n).toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 10 });
  }

  // ─── Concurrency limiter ─────────────────────────────────────────────────────
  // Minimal promise concurrency limiter: returns limited(fn) that runs at most
  // `concurrency` fns at once. Pure (no globals) — pb-data uses it to cap
  // simultaneous fetch() calls across all proxied requests.
  // Concurrency limiter with an optional PRIORITY lane.
  //   limited(fn)                      -> normal lane (FIFO), as it always was
  //   limited(fn, { priority: true })  -> priority lane, served first
  // `opts.reserve` keeps that many slots for the normal lane WHILE it has work
  // waiting, so a priority stream that never lets up (the price sweep runs back to
  // back while markets are open) cannot starve everything else: with
  // pLimit(8, { reserve: 2 }) the priority lane gets all 8 slots when nothing else
  // is queued and at most 6 when something is. reserve 0 (the default) is strict
  // priority; with no priority calls at all this is the plain FIFO limiter.
  function pLimit(concurrency, opts) {
    const reserve = Math.max(0, Math.min(concurrency - 1, (opts && opts.reserve) | 0));
    const hi = [], lo = [];
    let active = 0, activeHi = 0;
    const next = () => {
      while (active < concurrency && (hi.length || lo.length)) {
        const takeHi = hi.length && (!lo.length || activeHi < concurrency - reserve);
        const job = takeHi ? hi.shift() : lo.shift();
        active++;
        if (job.hi) activeHi++;
        const done = () => { active--; if (job.hi) activeHi--; };
        Promise.resolve().then(job.fn).then(
          (v) => { done(); job.resolve(v); next(); },
          (e) => { done(); job.reject(e); next(); }
        );
      }
    };
    return function limited(fn, callOpts) {
      const isHi = !!(callOpts && callOpts.priority);
      return new Promise((resolve, reject) => {
        (isHi ? hi : lo).push({ fn, resolve, reject, hi: isHi });
        next();
      });
    };
  }

  // ─── Money / FX / position valuation (pure, client-only) ─────────────────────
  // The app's money math, moved out of the 14k-line app.js so it can be tested in
  // isolation. MARKET_CURRENCY maps each market to its native currency (display
  // symbol + ISO code); the helpers reason in those codes against an fx rate map
  // ("source units per USD", with USD === 1).
  const MARKET_CURRENCY = {
    US:   { sym: '$',   code: 'USD', label: 'USD' },
    JSE:  { sym: 'R',   code: 'ZAR', label: 'ZAR' },
    TFSA: { sym: 'R',   code: 'ZAR', label: 'ZAR' },
    LSE:  { sym: '£',  code: 'GBP', label: 'GBP' },
    ASX:  { sym: 'A$',  code: 'AUD', label: 'AUD' },
    FRA:  { sym: '€',  code: 'EUR', label: 'EUR' },
    PAR:  { sym: '€',  code: 'EUR', label: 'EUR' },
    AMS:  { sym: '€',  code: 'EUR', label: 'EUR' },
    // Crypto is quoted against USD (Yahoo's BTC-USD pairs), so it shares the
    // dollar for display and FX conversion just like the US market.
    CRYPTO: { sym: '$', code: 'USD', label: 'USD' },
  };
  function convertCcy(amount, from, to, rates) {
    if (amount == null || !isFinite(amount)) return null;
    if (!from || !to || from === to) return amount;
    if (!rates) return null;
    const fr = rates[from];
    const tr = rates[to];
    if (!fr || !tr) return null;
    return amount / fr * tr;
  }
  // The capital a deposit actually committed, valued in `displayCurrency`. This is
  // the "money put in" used for overall-profit: it uses the rate locked when the
  // deposit was made — the real achieved rate when the user recorded how much USD
  // actually landed (fxRateAtContrib = source units ÷ USD landed), otherwise the
  // market rate at deposit time — rather than revaluing at today's market rate. So
  // a deposit kept in the display currency always counts at its face amount, and a
  // cross-currency deposit counts at the dollars that genuinely entered the
  // account. Falls back to today's conversion only when no rate was ever captured.
  function contribInDisplay(c, displayCurrency, rates) {
    if (!c) return 0;
    const amt = c.amount;
    if (!isFinite(amt)) return 0;
    if (c.currency === displayCurrency) return amt;
    const lockedRate = (c.fxRateAtContrib && isFinite(c.fxRateAtContrib) && c.fxRateAtContrib > 1e-6) ? c.fxRateAtContrib : null;
    const dispRate = (rates && rates[displayCurrency] && isFinite(rates[displayCurrency]) && rates[displayCurrency] > 1e-6) ? rates[displayCurrency] : null;
    if (lockedRate && dispRate) {
      const usd = amt / lockedRate; // the USD that actually landed at deposit time
      return usd * dispRate;        // revalue that committed USD into the display currency
    }
    const conv = convertCcy(amt, c.currency, displayCurrency, rates);
    return conv != null ? conv : 0;
  }
  function marketCurrency(market) {
    return (MARKET_CURRENCY[market] || MARKET_CURRENCY.US).code;
  }
  // The currency a position's cost basis is denominated in. Defaults to the
  // market's native currency, so every holding that predates the crypto-in-ZAR
  // feature (and any holding without an explicit costCurrency) behaves exactly as
  // before. Crypto bought on a ZAR exchange carries costCurrency:'ZAR' even though
  // the live price feed is in USD — letting the user keep what they actually paid.
  function positionCostCcy(p) {
    return (p && p.costCurrency) || marketCurrency(p ? p.market : 'US');
  }
  // Value a position in its own cost currency: cost is already in that currency,
  // and the live price (quoted in the market's native currency) is converted into
  // it. When the cost currency equals the native currency this is a no-op, so the
  // returned figures match the pre-existing same-currency math bit-for-bit.
  function valuePositionInCostCcy(p, quote, rates) {
    const native = marketCurrency(p.market);
    const ccy = positionCostCcy(p);
    const cost = p.shares * p.costBasis;
    let value = null;
    if (quote && isFinite(quote.price)) {
      value = ccy === native
        ? p.shares * quote.price
        : convertCcy(p.shares * quote.price, native, ccy, rates);
    }
    const gain = value != null ? value - cost : null;
    const gainPct = (value != null && cost > 0) ? (value - cost) / cost * 100 : null;
    return { ccy, native, cost, value, gain, gainPct };
  }
  // Every field of a quote that is an AMOUNT in the quote's currency (as opposed
  // to a percentage, a count, a time or a label). Keep this list in step with the
  // quote objects pb-data builds; quote-ccy.test.mjs pins it against them.
  const QUOTE_PRICE_FIELDS = ['price', 'prevClose', 'change', 'yearHigh', 'yearLow',
    'dayHigh', 'dayLow', 'extPrice', 'extChange', 'regPrice'];
  // Re-express a quote in another currency at ONE rate (the live table's), for the
  // stock card's USD/ZAR switch on crypto. Percentages are left alone on purpose:
  // at a single rate price and prevClose scale together, so the % move is the same
  // in either currency and recomputing it would only add float noise. Returns the
  // SAME object when no conversion is needed (keeps React.memo happy) and null
  // when the rate is missing, so a caller can never print a dollar figure behind
  // an "R". Non-numeric fields (null ext prices, a unit trust's null yearHigh) pass
  // through untouched.
  function convertQuoteCcy(quote, from, to, rates) {
    if (!quote) return quote;
    if (!from || !to || from === to) return quote;
    const factor = convertCcy(1, from, to, rates);
    if (factor == null || !isFinite(factor) || factor <= 0) return null;
    const out = { ...quote, currency: to };
    for (const k of QUOTE_PRICE_FIELDS) {
      const v = quote[k];
      if (typeof v === 'number' && isFinite(v)) out[k] = v * factor;
    }
    return out;
  }
  function resolvePositionUpdates(existing, updates, ctx) {
    const next = { ...updates };
    if (!existing) return next;
    const nextMarket = updates.market || existing.market;
    const nextDate = updates.purchaseDate != null ? updates.purchaseDate : existing.purchaseDate;
    const marketChanged = updates.market != null && updates.market !== existing.market;
    const dateChanged = updates.purchaseDate != null && updates.purchaseDate !== existing.purchaseDate;
    const costCcyChanged = updates.costCurrency !== undefined && (updates.costCurrency || null) !== (existing.costCurrency || null);
    // Only touch the stored cost-basis FX rate when the date, market, or cost
    // currency actually moved — a plain shares/cost edit must leave it untouched.
    if (!marketChanged && !dateChanged && !costCcyChanged) return next;
    // The rate tracks whichever currency the cost basis is denominated in.
    const fxCode = (updates.costCurrency !== undefined ? updates.costCurrency : existing.costCurrency) || marketCurrency(nextMarket);
    if (nextDate && nextDate !== ctx.today && ctx.historicalFx != null) {
      next.fxRateAtCost = ctx.historicalFx;
    } else if ((!nextDate || nextDate === ctx.today) && ctx.fxRates?.rates?.[fxCode]) {
      next.fxRateAtCost = ctx.fxRates.rates[fxCode];
    } else if (fxCode !== (existing.costCurrency || marketCurrency(existing.market))) {
      // The cost moved into a different currency and no rate for it resolved
      // (historical FX lookup failed). The stored rate belongs to the OLD
      // currency -- a US holding re-pointed to JSE kept 1.0 and read its cost at
      // purchase ~18x too high. Clear it; computeFxSnapshot falls back to today's
      // rate for a null.
      next.fxRateAtCost = null;
    }
    return next;
  }

  // ─── Cost basis (pure money math, client-only) ───────────────────────────────
  // The one true copy of the blended-average-cost formula that app.js used to
  // inline in THREE places (startup dedup, addPosition top-up, importPositions
  // bulk merge). Given an existing holding (exShares @ exCost, in its own cost
  // currency) and an incoming lot (addShares @ addCost, ALREADY converted into
  // that same currency by the caller), returns the merged { shares, costBasis }.
  // FX conversion of addCost and all non-numeric glue (notes/name/fxRateAtCost)
  // stay with the caller. The shares<=0 guard (from importPositions) avoids a
  // divide-by-zero, falling back to the existing cost.
  function mergeCostBasis(exShares, exCost, addShares, addCost) {
    const shares = exShares + addShares;
    const costBasis = shares > 0
      ? (exShares * exCost + addShares * addCost) / shares
      : exCost;
    return { shares, costBasis };
  }

  // The device's LOCAL calendar day as YYYY-MM-DD. new Date().toISOString() is
  // the UTC day, which is still YESTERDAY from 00:00 to 02:00 SAST (01:00 CET):
  // a TFSA buy at 00:30 on 1 March was dated 28 Feb and counted against the
  // previous tax year's cap, and the date pickers' max refused the real today.
  function localDateKey(ms) {
    const d = ms == null ? new Date() : new Date(ms);
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  // Top up an existing holding with a new lot. The lot is priced in `addCcy`
  // (with `rateAtCost` resolved for THAT currency); the holding's cost basis may
  // be booked in another one (crypto bought in ZAR). The lot is converted into
  // the holding's cost currency at today's rates before averaging, and the
  // FX-at-cost rate is replaced only when it is a rate for the holding's own cost
  // currency -- writing a USD rate (1.0) under a ZAR cost basis read the whole
  // position's cost-at-purchase ~18x too high (fixed 2026-10-31).
  // Same-currency behaviour is unchanged: the newest lot's rate wins when known.
  function mergeTopUp(existing, addShares, addCost, addCcy, rateAtCost, rates) {
    const exCcy = positionCostCcy(existing);
    const same = addCcy === exCcy;
    const cost = same ? addCost : (convertCcy(addCost, addCcy, exCcy, rates || null) ?? addCost);
    const { shares, costBasis } = mergeCostBasis(existing.shares, existing.costBasis, addShares, cost);
    return { shares, costBasis, fxRateAtCost: same ? (rateAtCost || existing.fxRateAtCost) : existing.fxRateAtCost };
  }

  // Fold rows for the same listing (ticker + market) into the first one: blended
  // average cost, notes joined, the first row's identity and FX-at-cost rate kept.
  // Rows whose costs are booked in different currencies are converted at today's
  // rate; with no rate they stay separate, because averaging rands with dollars
  // is worse than two rows. Returns the SAME array when there is nothing to fold.
  function mergeDuplicatePositions(positions, rates) {
    const list = positions || [];
    const merged = [];
    const at = {};
    for (const p of list) {
      const key = p.ticker + ':' + p.market;
      const e = at[key] != null ? merged[at[key]] : null;
      const cost = e ? lotCostIn(e, p, rates) : null;
      if (e && cost != null) {
        const { shares, costBasis } = mergeCostBasis(e.shares, e.costBasis, p.shares, cost);
        merged[at[key]] = { ...e, shares, costBasis, notes: joinNotes(e.notes, p.notes) };
      } else {
        if (at[key] == null) at[key] = merged.length;
        merged.push(p);
      }
    }
    return merged.length === list.length ? positions : merged;
  }
  function joinNotes(a, b) { return b ? (a ? a + '; ' + b : b) : a; }
  // `lot`'s cost per share in `into`'s cost currency, or null when it can't be converted.
  function lotCostIn(into, lot, rates) {
    const from = positionCostCcy(lot), to = positionCostCcy(into);
    return from === to ? lot.costBasis : (convertCcy(lot.costBasis, from, to, rates || null) ?? null);
  }

  // Take a sale off the holding. Works on the TOTAL held: duplicate rows are folded
  // first, and any that could not be (see above) are used up one after the other.
  // It used to subtract the whole sale from every matching row, so selling 1 share
  // out of two AAPL rows removed 2. A leftover of up to 0.0001 of a share closes the
  // holding; for a coin that could be real money (0.00008 BTC), so there only float
  // noise does: under 1e-9 coins, or a billionth of what was held.
  function applySale(positions, ticker, market, shares, rates) {
    let left = shares;
    if (!(left > 0)) return positions;
    const next = [];
    for (const p of mergeDuplicatePositions(positions, rates)) {
      if (p.ticker !== ticker || p.market !== market || !(left > 0)) { next.push(p); continue; }
      const remaining = p.shares - left;
      left = remaining < 0 ? -remaining : 0;
      const dust = market === 'CRYPTO' ? Math.max(1e-9, p.shares * 1e-9) : 0.0001;
      if (remaining > dust) next.push({ ...p, shares: remaining });
    }
    return next;
  }

  // Apply an edit to one holding. Re-pointing it (ticker or market) at a listing
  // that is already held combines the two with the averaging a top-up uses
  // (mergeTopUp); the row already there keeps its identity. It used to leave two
  // rows for one share. ctx is resolvePositionUpdates' ({ fxRates, today,
  // historicalFx }). Returns { positions, merged } -- `merged` is the combined row
  // or null.
  function applyPositionEdit(positions, id, updates, ctx) {
    const list = positions || [];
    const old = list.find(p => p.id === id);
    if (!old) return { positions: list, merged: null };
    const edited = { ...old, ...resolvePositionUpdates(old, updates, ctx) };
    // Answers about the old share's splits say nothing about the new one's.
    if (edited.splitsSeen && (edited.ticker !== old.ticker || edited.market !== old.market)) delete edited.splitsSeen;
    const rates = ctx?.fxRates?.rates || null;
    const repointed = edited.ticker !== old.ticker || edited.market !== old.market;
    const into = repointed ? list.find(p => p.id !== id && p.ticker === edited.ticker && p.market === edited.market) : null;
    if (into && lotCostIn(into, edited, rates) != null) {
      const top = mergeTopUp(into, edited.shares, edited.costBasis, positionCostCcy(edited), edited.fxRateAtCost, rates);
      const merged = { ...into, ...top, notes: joinNotes(into.notes, edited.notes) };
      return { positions: list.filter(p => p.id !== id).map(p => p.id === into.id ? merged : p), merged };
    }
    return { positions: list.map(p => p.id === id ? edited : p), merged: null };
  }

  // ─── Cash from sales, and what each sale made ────────────────────────────────
  // Overall Return used to treat sale money as gone. Rules and reasons:
  // docs/superpowers/specs/2026-12-22-sale-cash-design.md. A pool is a currency code,
  // or 'TFSA' (rand that stays inside that account).
  const txCcy = t => t.currency || marketCurrency(t.market);
  const txDay = t => t.date || String(t.createdAt || '').slice(0, 10);
  const poolCcy = k => k === 'TFSA' ? 'ZAR' : k;
  function cashKeys(pools, market, ccy) {
    if (market === 'TFSA') return ['TFSA'];
    return [ccy, ...Object.keys(pools).filter(k => k !== 'TFSA' && k !== ccy).sort()];
  }
  // Take `amount` of `ccy` out of the pools in key order, never below zero. Mutates `pools`.
  function takeCash(pools, keys, amount, ccy, rates) {
    const used = {};
    let left = amount;
    for (const k of keys) {
      if (!(left > 1e-9)) break;
      const have = pools[k];
      const need = have > 0 ? convertCcy(left, ccy, poolCcy(k), rates) : null;
      if (!(need > 0)) continue;
      const take = Math.min(have, need);
      pools[k] = have - take;
      used[k] = take;
      left = take === need ? 0 : left - convertCcy(take, poolCcy(k), ccy, rates);
    }
    return { used, taken: amount - left };
  }
  // What is left in each pool. `day` limits which SALES count (a buy cannot use a later
  // sale); everything already used counts whenever it happened, so cash is never offered twice.
  function saleCashPools(transactions, contributions, rates, day) {
    const pools = {};
    saleCashEvents(transactions, contributions, day).forEach(e => applyCashEvent(pools, e, rates));
    return pools;
  }
  // Every sale (o 0), buy paid from one (1) and withdrawal (2), in the order they happened.
  function saleCashEvents(transactions, contributions, day) {
    const events = [];
    (transactions || []).forEach(t => {
      if (!t) return;
      const d = txDay(t);
      if (t.type === 'sell' && t.shares * t.price > 0 && (!day || d <= day)) events.push({ d, o: 0, t });
      else if (t.type === 'buy' && t.fromSales > 0) events.push({ d, o: 1, t });
    });
    // Money taken out of crypto is what a coin was sold for, before any other sale money.
    const coins = [...new Set(events.filter(e => e.o === 0 && e.t.market === 'CRYPTO').map(e => txCcy(e.t)))];
    if (events.some(e => e.o === 0)) (contributions || []).forEach(c => { if (c && c.amount < 0) events.push({ d: c.date || '', o: 2, c, first: c.market === 'CRYPTO' ? coins : [] }); });
    return events.sort((a, b) => a.d.localeCompare(b.d) || a.o - b.o);
  }
  const outKeys = (pools, c, first) => [...new Set([...(first || []), ...cashKeys(pools, null, c.currency), 'TFSA'])];
  // Puts one of them through `pools`. Returns how much of a withdrawal no sale paid for, or, as a
  // minus, how much of what it says it took was not there.
  function applyCashEvent(pools, { o, t, c, first }, rates) {
    const take = used => Object.keys(used).reduce((n, k) => {
      const left = (pools[k] || 0) - used[k];
      pools[k] = Math.max(0, left);
      return n + Math.min(0, left);
    }, 0);
    if (o === 0) {
      const k = t.market === 'TFSA' ? 'TFSA' : txCcy(t);
      pools[k] = (pools[k] || 0) + t.shares * t.price;
    } else if (o === 1) {
      return t.saleCashUsed ? take(t.saleCashUsed) : takeCash(pools, cashKeys(pools, t.market, txCcy(t)), t.fromSales, txCcy(t), rates).taken - t.fromSales;
    } else if (c.saleCashUsed) {
      // From a statement: what it took is known (nothing, for money that was only passing through).
      return take(c.saleCashUsed);
    } else {
      // At the withdrawal's own locked rate, the one it counts at in contributions.
      const at = c.fxRateAtContrib > 1e-6 ? { ...(rates || { USD: 1 }), [c.currency]: c.fxRateAtContrib } : rates;
      return -c.amount - takeCash(pools, outKeys(pools, c, first), -c.amount, c.currency, at).taken;
    }
    return 0;
  }
  function saleCashTotal(pools, ccy, rates) {
    return Object.keys(pools || {}).reduce((n, k) => n + (convertCcy(pools[k], poolCcy(k), ccy, rates) || 0), 0);
  }
  // Cash a buy in `market`, priced in `ccy`, dated `day`, could be paid from.
  function saleCashFor({ transactions, contributions, rates, market, ccy, day }) {
    const pools = saleCashPools(transactions, contributions, rates, day || localDateKey());
    const n = cashKeys(pools, market, ccy).reduce((sum, k) => sum + (pools[k] > 0 ? (convertCcy(pools[k], poolCcy(k), ccy, rates) || 0) : 0), 0);
    return Math.round(n * 100) / 100;
  }
  // Is that enough to ask about? Fees leave scraps behind; those are not worth a question.
  function saleCashAsks(cash, amount) {
    return cash >= 1 && amount > 0 && cash >= amount * 0.02;
  }
  // Split one buy between that cash and new money: { fromSales, deposit }.
  // `amount` is what the buy took out of the account: buyCost.
  function splitBuy(amount, saleCash) {
    if (!(amount > 0) || !isFinite(amount)) return { fromSales: 0, deposit: 0 };
    const fromSales = Math.min(amount, saleCash > 0 ? saleCash : 0);
    const deposit = amount - fromSales;
    return { fromSales, deposit: deposit < 0.005 ? 0 : deposit };
  }
  // The fees printed on a scanned confirmation were paid on top of the price. A report has its own
  // record of the money, and a coin's fee is taken in coins.
  function feesOnTop(t) {
    return !t || !t.costs || isReport(t) || t.market === 'CRYPTO' ? 0 : Object.values(t.costs).reduce((n, v) => n + (v > 0 ? v : 0), 0);
  }
  function buyCost(t) { return t.shares * t.price + feesOnTop(t); }
  // Record the answer on new buys, oldest first so each uses what is left. `answer(tx)`:
  // true = cash from a sale, false = new money, undefined = not asked (left as it is).
  function tagBuys(buys, held, contributions, rates, answer) {
    const out = (buys || []).slice();
    out.map((t, i) => ({ t, i })).sort((a, b) => txDay(a.t).localeCompare(txDay(b.t)) || a.i - b.i).forEach(({ t, i }) => {
      const a = t.type === 'buy' ? answer(t) : undefined;
      if (a == null) return;
      out[i] = withoutSource(t);
      out[i] = a ? payFromSales(out[i], buyCost(out[i]), [...(held || []), ...out], contributions, rates)
        : { ...out[i], fromSales: 0 };
    });
    return out;
  }
  function withoutSource({ fromSales: _f, saleCashUsed: _u, ...bare }) { return bare; }
  // Record on an untagged buy that up to `amount` of it came out of the sale cash left in `txs`.
  function payFromSales(bare, amount, txs, contributions, rates) {
    const ccy = txCcy(bare), pools = saleCashPools(txs, contributions, rates, txDay(bare));
    const r = takeCash(pools, cashKeys(pools, bare.market, ccy), amount, ccy, rates);
    const own = bare.market === 'TFSA' ? 'TFSA' : ccy;
    return { ...bare, fromSales: Math.round(r.taken * 100) / 100,
      ...(Object.keys(r.used).some(k => k !== own) ? { saleCashUsed: r.used } : {}) };
  }
  // Buys made while sale cash was available, newest first: [{ tx, cash, answered }].
  function buysAfterSales(transactions, contributions, rates) {
    const list = transactions || [];
    const first = list.filter(t => t && t.type === 'sell').map(txDay).sort()[0];
    if (!first) return [];
    return list.filter(t => t && t.type === 'buy' && (t.fromSales != null || txDay(t) >= first)).map(tx => ({
      tx, answered: tx.fromSales != null,
      cash: saleCashFor({ transactions: list.filter(t => t !== tx), contributions, rates, market: tx.market, ccy: txCcy(tx), day: txDay(tx) })
    })).filter(b => b.answered || saleCashAsks(b.cash, b.tx.shares * b.tx.price))
      .sort((a, b) => txDay(b.tx).localeCompare(txDay(a.tx)));
  }
  // Average cost per share of a sale recorded before sales stored it, in the sale's
  // currency, or null. Never a guess: see rule 9 of the spec.
  function workOutSaleCost(sale, transactions, positions, rates) {
    const day = txDay(sale), ccy = txCcy(sale);
    const at = t => txDay(t) + '|' + (t.createdAt || '');
    const same = (transactions || []).filter(t => t && t !== sale && t.market === sale.market && t.ticker === sale.ticker);
    const pos = (positions || []).find(p => p.market === sale.market && p.ticker === sale.ticker);
    if (pos) {
      if ((pos.splitsSeen || []).some(d => d > day)) return null;
      if (!same.some(t => t.type === 'buy' && at(t) > at(sale))) return convertCcy(pos.costBasis, positionCostCcy(pos), ccy, rates);
    }
    let held = 0, avg = 0;
    for (const t of same.filter(t => at(t) <= at(sale)).sort((a, b) => at(a).localeCompare(at(b)))) {
      if (t.type === 'buy') {
        if ((t.market === 'CRYPTO' && !t.currency) || txCcy(t) !== ccy) return null;
        avg = (held * avg + t.shares * t.price) / (held + t.shares);
        held += t.shares;
      } else held = Math.max(0, held - t.shares);
    }
    // Over ten times what it sold for is a price typed wrong in the log, not a cost.
    return avg > 0 && avg <= sale.price * 10 && held >= sale.shares * (1 - 1e-6) ? avg : null;
  }
  // Coins bought in rand before a buy said so (22 Dec 2026): no `currency`, so R3,000 read
  // as $3,000. Fill it in where what the holding (or the row a sale came from) cost proves
  // it: the price fits that currency and is at least twice as far off in dollars. An answer
  // already given for such a buy is worked out again. Same list back if there is nothing to do.
  function fillCoinCurrency(transactions, positions, contributions, rates) {
    const list = transactions || [];
    if (!rates) return list;
    const known = t => {
      const same = x => x && x.ticker === t.ticker && x.market === t.market;
      const p = (positions || []).find(same) || (list.find(x => same(x) && x.type === 'sell' && x.soldFrom) || {}).soldFrom;
      return p && p.costBasis > 0 && positionCostCcy(p) !== 'USD' ? p : null;
    };
    const found = new Set(list.filter(t => {
      if (!t || t.type !== 'buy' || t.market !== 'CRYPTO' || t.currency || !(t.price > 0)) return false;
      const p = known(t);
      if (!p) return false;
      const own = Math.abs(Math.log(t.price / p.costBasis));
      const usd = Math.abs(Math.log(convertCcy(t.price, 'USD', positionCostCcy(p), rates) / p.costBasis));
      return own + Math.LN2 < usd;
    }));
    if (!found.size) return list;
    const next = list.map(t => found.has(t) ? { ...t, currency: positionCostCcy(known(t)) } : t);
    const again = next.filter((t, i) => found.has(list[i]) && t.fromSales > 0);
    if (!again.length) return next;
    const done = new Map(tagBuys(again, next.filter(t => !again.includes(t)), contributions, rates, () => true).map(t => [t.id, t]));
    return next.map(t => again.includes(t) ? done.get(t.id) || t : t);
  }
  // What one share of a holding cost on average, in its market's currency.
  function averageCost(positions, ticker, market, rates) {
    const p = mergeDuplicatePositions(positions || [], rates).find(x => x.ticker === ticker && x.market === market);
    return p ? convertCcy(p.costBasis, positionCostCcy(p), marketCurrency(market), rates) : null;
  }
  // Every sale, newest first: [{ tx, ccy, proceeds, cost, profit, stored }]. cost/profit
  // are null when what was paid is not known.
  function saleProfits(transactions, positions, rates) {
    return (transactions || []).filter(t => t && t.type === 'sell' && t.shares * t.price > 0).map(tx => {
      const stored = tx.costBasis > 0;
      const cost = stored ? tx.costBasis : workOutSaleCost(tx, transactions, positions, rates);
      return { tx, ccy: txCcy(tx), proceeds: tx.shares * tx.price, cost: cost > 0 ? cost : null, stored,
        profit: cost > 0 ? (tx.price - cost) * tx.shares : null };
    }).sort((a, b) => txDay(b.tx).localeCompare(txDay(a.tx)));
  }

  // ─── Dividends and costs ─────────────────────────────────────────────────────
  // `lines` (pb.moneyLines.v1): { kind: 'dividend'|'interest'|'cost'|'other', market, currency, date, amount, tax,
  // ticker, name, type, worth }. `worth` = a dividend paid in shares, at that day's price; its amount is 0. None
  // of this goes into a return: the money is in the holdings it bought, and what was paid out of it is not.
  const inCcy = (n, from, to, rates) => convertCcy(n, from, to, rates) || 0;
  const biggest = (a, b) => b.total - a.total;
  const lastDay = list => list.reduce((d, x) => x > d ? x : d, '');
  // { total, cash, tax, shares, interest, other, count, unpriced, byMarket, byShare, to }: cash is before tax, total is
  // after it and includes what came as shares. byMarket's cash/tax/shares are in the market's own currency.
  function incomeSummary(lines, ccy, rates) {
    const out = { total: 0, cash: 0, tax: 0, shares: 0, interest: 0, other: 0, count: 0, unpriced: 0 }, markets = new Map(), shares = new Map();
    const all = (lines || []).filter(m => m && m.currency);
    all.forEach(m => {
      if (m.kind === 'interest' || m.kind === 'other') { out[m.kind] += inCcy(m.amount, m.currency, ccy, rates); return; }
      if (m.kind !== 'dividend') return;
      const cash = m.amount || 0, tax = m.tax || 0, worth = m.worth || 0, net = inCcy(cash - tax + worth, m.currency, ccy, rates);
      out.count++; out.total += net;
      if (m.shares && !worth) out.unpriced++;
      out.cash += inCcy(cash, m.currency, ccy, rates); out.tax += inCcy(tax, m.currency, ccy, rates); out.shares += inCcy(worth, m.currency, ccy, rates);
      if (!markets.has(m.market)) markets.set(m.market, { market: m.market, currency: m.currency, total: 0, cash: 0, tax: 0, shares: 0 });
      const a = markets.get(m.market);
      a.total += net; a.cash += cash; a.tax += tax; a.shares += worth;
      // One share in the ZAR account and in the TFSA is one share.
      const k = (m.market === 'TFSA' ? 'JSE' : m.market) + ':' + (m.ticker || m.name);
      if (!shares.has(k)) shares.set(k, { key: k, ticker: m.ticker || '', name: m.name || m.ticker, markets: [], total: 0, shares: 0, days: new Set() });
      const b = shares.get(k);
      if (!b.markets.includes(m.market)) b.markets.push(m.market);
      b.total += net; b.shares += inCcy(worth, m.currency, ccy, rates);
      if (cash > 0 || worth > 0 || m.shares) b.days.add(m.market + m.date);
    });
    return { ...out, byMarket: [...markets.values()].sort(biggest), byShare: [...shares.values()].map(({ days, ...x }) => ({ ...x, payments: days.size })).sort(biggest), to: lastDay(all.map(m => m.date)) };
  }
  // What a trade cost on top of its price, in its own currency: { broker, tax, levy, vat }, or null when it isn't
  // known. A Luno import keeps its fee in the note: "Luno - fee 0.0001 BTC, fee 1.20 ZAR (not in cost)".
  function tradeCosts(tx, all) {
    if (tx.costs) return tx.costs;
    if (tx.source !== 'luno') return null;
    if (tx.type === 'fee') {   // coins taken for a trade that wasn't imported: at the price of the nearest one that was
      const gap = t => Math.abs(Date.parse(txDay(t)) - Date.parse(txDay(tx)));
      const near = (all || []).filter(t => t && t.ticker === tx.ticker && t.market === tx.market && t.price > 0 && txCcy(t) === txCcy(tx)).sort((a, b) => gap(a) - gap(b))[0];
      return near ? { broker: tx.shares * near.price } : null;
    }
    let n = 0;
    for (const m of String(tx.notes || '').matchAll(/\bfee (\d*\.?\d+) ([A-Z0-9]+)/g)) n += m[2] === tx.ticker ? m[1] * tx.price : m[2] === txCcy(tx) ? +m[1] : 0;
    return n > 0 ? { broker: n } : null;
  }
  // { total, byType: [{ type, total }], byMarket: [{ market, currency, total, own, traded, onTrades, types }], to }.
  // `types` = that market's total per kind.
  // `traded` = what was bought and sold in the trades whose costs are known, `onTrades` = their costs, own currency.
  function costSummary(transactions, lines, ccy, rates) {
    const types = {}, markets = new Map(), days = [];
    let total = 0;
    const add = (market, currency, type, n) => {
      const v = inCcy(n, currency, ccy, rates);
      if (!markets.has(market)) markets.set(market, { market, currency, total: 0, own: 0, traded: 0, onTrades: 0, types: {} });
      const a = markets.get(market);
      total += v; types[type] = (types[type] || 0) + v; a.types[type] = (a.types[type] || 0) + v; a.total += v; a.own += inCcy(n, currency, a.currency, rates);
      return a;
    };
    (transactions || []).forEach(t => {
      const c = t && tradeCosts(t, transactions);
      if (!c) return;
      let a, sum = 0;
      Object.keys(c).forEach(k => { sum += c[k]; a = add(t.market, txCcy(t), k, c[k]); });
      if (!a) return;
      a.onTrades += inCcy(sum, txCcy(t), a.currency, rates); a.traded += inCcy(t.shares * t.price, txCcy(t), a.currency, rates);
      days.push(txDay(t));
    });
    // VAT of no trade is VAT on moving money to another currency (imports before 23 Dec 2026 kept it apart).
    (lines || []).filter(m => m && m.kind === 'cost').forEach(m => { add(m.market, m.currency, m.type === 'vat' ? 'fx' : m.type || 'account', m.amount); days.push(m.date); });
    return { total, byType: Object.keys(types).map(type => ({ type, total: types[type] })).filter(x => Math.abs(x.total) >= 0.005).sort(biggest), byMarket: [...markets.values()].sort(biggest), to: lastDay(days) };
  }

  // The fee on every deposit made by card, newest first: [{ date, market, currency, fee, paid }]. `paid` =
  // what the card paid, or null when several deposits came in that day and it can't tell which.
  function cardDeposits(lines, tfsaDeposits, contributions) {
    return (lines || []).filter(m => m && m.kind === 'cost' && m.type === 'deposit' && m.amount > 0).map(m => {
      const own = m.market === 'TFSA' ? (tfsaDeposits || []).filter(d => d && d.date === m.date && cardFee(d) > 0).map(d => Number(d.amount) + cardFee(d))
        : (contributions || []).filter(c => c && c.source === 'ee' && c.date === m.date && c.currency === m.currency && c.amount > 0).map(c => c.amount);
      const two = own.filter(n => Math.abs(n / 51 - m.amount) < 0.02);   // 2% on top, the rate since 2025
      const paid = m.market === 'TFSA' ? own.reduce((n, x) => n + x, 0) : own.length === 1 ? own[0] : two.length === 1 ? two[0] : 0;
      return { date: m.date, market: m.market, currency: m.currency, fee: m.amount, paid: paid > 0 ? paid : null };
    }).sort((a, b) => b.date.localeCompare(a.date) || b.fee - a.fee);
  }

  // ─── Undoing a sale ──────────────────────────────────────────────────────────
  // What a sale took off the holding, stored on the sale so undoing it can put back
  // exactly that: the row as it was, and how much really went (a sell-out also drops
  // the last scrap, and Luno's coin fee leaves with the coins).
  function soldRecord(before, after, ticker, market, rates) {
    const mine = p => p.ticker === ticker && p.market === market;
    const rows = mergeDuplicatePositions(before || [], rates).filter(mine);
    if (rows.length !== 1) return {};
    const left = (after || []).find(mine);
    return { soldFrom: rows[0], removed: rows[0].shares - (left ? left.shares : 0) };
  }
  const tidyShares = n => Number(n.toFixed(12));
  // The user corrected what a sale's shares cost: undoing it must put them back at that.
  function withSaleCost(sale, cost, rates) {
    const from = sale.soldFrom;
    const back = from ? convertCcy(cost, txCcy(sale), positionCostCcy(from), rates) : null;
    return { ...sale, costBasis: cost, ...(back > 0 ? { soldFrom: { ...from, costBasis: back } } : {}) };
  }
  // Take a sale (or a coin fee) back out as if it was never recorded. Pure. Returns
  // { ok: true, positions, transactions, deposits, needsRate } -- `deposits` are TFSA
  // log entries to add, `needsRate` the restored row's id/date/currency when its
  // FX-at-cost rate is not known -- or { ok: false, reason: 'gone'|'cost'|'split'|'rate' }.
  // The returned shares are carried forward past everything recorded since: a buy leaves
  // them and what they cost as they are; a later sale would have gone out at the average
  // that includes them, so its recorded cost is corrected and the difference stays behind.
  function undoSale({ positions, transactions, contributions, tfsaDeposits, rates, uid, nowIso }, id) {
    const all = transactions || [], list = positions || [];
    const at = all.findIndex(t => t && t.id === id && (t.type === 'sell' || t.type === 'fee'));
    if (at < 0) return { ok: false, reason: 'gone' };
    const tx = all[at], from = tx.soldFrom || null, day = txDay(tx);
    const same = p => p.ticker === tx.ticker && p.market === tx.market;
    // By id first: the holding may have been pointed at another listing since.
    const row = (from && list.find(p => p.id === from.id)) || list.find(same) || null;
    const mine = t => same(t) || (!!row && t.ticker === row.ticker && t.market === row.market);
    const since = all.slice(at + 1).filter(t => t && mine(t));
    // A split answered since: these shares are in the old count, the holding in the new one.
    const answered = [row, ...since.map(t => t.soldFrom)].flatMap(p => (p && p.splitsSeen) || []);
    if (answered.some(d => d > day && !(from && (from.splitsSeen || []).includes(d)))) return { ok: false, reason: 'split' };
    const back = tx.removed > 0 ? tx.removed : tx.shares + coinFee(tx);
    const ccy = from ? positionCostCcy(from) : txCcy(tx);
    let cost = from ? from.costBasis : (tx.costBasis > 0 ? tx.costBasis : workOutSaleCost(tx, all, list, rates));
    // Nothing bought since: the average cannot have moved, so a different cost on the same
    // holding is the user's correction of it, and wins.
    let moved = false;
    const sameHolding = p => !moved && (!from || from.id === p.id);
    const later = new Map();
    for (const t of since) {
      if (t.type === 'buy') { moved = true; later.set(t, staleRecord(t)); continue; }
      const f = t.soldFrom;
      if (!f || positionCostCcy(f) !== ccy) continue;
      if (sameHolding(f)) cost = f.costBasis;
      if (cost == null) continue;
      const avg = (f.shares * f.costBasis + back * cost) / (f.shares + back);
      later.set(t, { ...t, soldFrom: { ...f, shares: tidyShares(f.shares + back), costBasis: avg,
        ...(from && from.purchaseDate < f.purchaseDate ? { purchaseDate: from.purchaseDate } : {}) },
        ...(t.costBasis > 0 && f.costBasis > 0 ? { costBasis: t.costBasis * avg / f.costBasis } : {}) });
      cost -= t.removed * (avg - f.costBasis) / back;
    }
    let next, needsRate = null;
    if (row && sameHolding(row)) {
      next = { ...row, shares: tidyShares(row.shares + back) };
    } else {
      if (cost == null || (!from && !(cost > 0))) return { ok: false, reason: 'cost' };
      const buys = all.filter(t => t && t.type === 'buy' && same(t)).map(txDay).filter(Boolean).sort();
      const lot = from ? { ...from, shares: tidyShares(back), costBasis: cost } : {
        id: uid(), ticker: tx.ticker, market: tx.market, shares: tidyShares(back), costBasis: cost,
        costCurrency: ccy !== marketCurrency(tx.market) ? ccy : undefined,
        notes: '', addedAt: nowIso, purchaseDate: buys[0] && buys[0] < day ? buys[0] : day, fxRateAtCost: null, fxBase: 'USD'
      };
      if (!row) {
        next = lot;
        if (!from) needsRate = { id: lot.id, date: lot.purchaseDate, currency: ccy };
      } else {
        // The older of the two keeps its identity, as if it had never been sold out.
        const other = !!from && from.id !== row.id;
        const lotFirst = other && String(from.purchaseDate || '') <= String(row.purchaseDate || '');
        const into = lotFirst ? lot : row, add = lotFirst ? row : lot;
        const addCost = lotCostIn(into, add, rates);
        if (addCost == null) return { ok: false, reason: 'rate' };
        const m = mergeCostBasis(into.shares, into.costBasis, add.shares, addCost);
        next = { ...into, shares: tidyShares(m.shares), costBasis: m.costBasis, notes: other ? joinNotes(into.notes, add.notes) : into.notes,
          // A top-up in the same currency brings the newest rate (mergeTopUp).
          fxRateAtCost: (lotFirst && positionCostCcy(row) === ccy && row.fxRateAtCost) || into.fxRateAtCost };
      }
    }
    const kept = all.filter(t => t !== tx).map(t => later.get(t) || t);
    const { transactions: txs, deposits } = tx.type === 'sell' ? unspendSale(tx, all, kept, contributions, tfsaDeposits, rates, uid) : { transactions: kept, deposits: [] };
    return { ok: true, positions: row ? list.map(p => p === row ? next : p) : [...list, next], transactions: txs, deposits, needsRate };
  }
  // The coin fee of an older Luno sale is only in its note ("Luno - fee 0.0001 BTC").
  function coinFee(tx) {
    const m = tx.type === 'sell' && tx.source === 'luno' && /\bfee ([\d.]+) ([A-Z0-9]+)/.exec(tx.notes || '');
    return m && m[2] === tx.ticker && Number(m[1]) > 0 ? Number(m[1]) : 0;
  }
  // Buys said to be paid for with a sale that is now gone were paid for with new money.
  // Lower each to what the other sales still cover, latest buy first, and return the TFSA
  // deposits that were left out of the log because of it. A report says itself what paid for its
  // buys, so only undoing a sale of its own changes those.
  function unspendSale(gone, before, after, contributions, tfsaDeposits, rates, uid) {
    let txs = after;
    const deposits = [];
    const cash = (l, b) => saleCashFor({ transactions: l.filter(t => t !== b), contributions, rates, market: b.market, ccy: txCcy(b), day: txDay(b) });
    const paid = after.map((t, i) => ({ t, i })).filter(x => x.t && x.t.type === 'buy' && x.t.fromSales > 0 && (isReport(gone) || !isReport(x.t)))
      .sort((a, b) => txDay(b.t).localeCompare(txDay(a.t)) || b.i - a.i);
    for (const { t } of paid) {
      const has = cash(txs, t), lost = cash(before, t) - has;
      const covered = Math.min(t.fromSales, Math.max(has, t.fromSales - lost));
      if (!(t.fromSales - covered > 0.005)) continue;
      const bare = withoutSource(t);
      const now = covered > 0.005 ? payFromSales(bare, covered, txs.filter(x => x !== t), contributions, rates) : bare;
      txs = txs.map(x => x === t ? now : x);
      if (t.market !== 'TFSA' || t.source === 'ee') continue;   // a statement logged the real deposits
      // An answer given afterwards never shortened the log, so only add what is missing.
      const day = txDay(t), here = x => x.ticker === t.ticker;
      const logged = [...(tfsaDeposits || []), ...deposits].filter(d => d && d.source === 'purchase' && here(d) && d.date === day).reduce((n, d) => n + (Number(d.amount) || 0), 0);
      const due = txs.filter(x => x && x.type === 'buy' && x.market === 'TFSA' && here(x) && txDay(x) === day).reduce((n, x) => n + splitBuy(buyCost(x), x.fromSales).deposit, 0);
      const amount = Math.round(Math.min(t.fromSales - (now.fromSales || 0), due - logged) * 100) / 100;
      if (amount > 0) deposits.push({ id: uid(), amount, date: day, note: 'Bought ' + t.ticker, source: 'purchase', ticker: t.ticker, buyId: t.id });
    }
    return { transactions: txs, deposits };
  }

  // ─── Undoing a buy ───────────────────────────────────────────────────────────
  // What the holding was before a buy (shares: 0 = the buy started it), stored on the buy.
  // `lot` = its cost per share as it was averaged in, when that took an exchange rate.
  function boughtRecord(before, after, shares, ccy) {
    if (!before) return { id: after.id, shares: 0 };
    return { id: after.id, shares: before.shares, costBasis: before.costBasis, fxRateAtCost: before.fxRateAtCost,
      ...(ccy !== positionCostCcy(after) ? { lot: (after.shares * after.costBasis - before.shares * before.costBasis) / shares } : {}) };
  }
  // An earlier trade was undone, so what this buy was added to is no longer true.
  function staleRecord(t) {
    const { id, lot } = t.boughtInto || {};
    return id ? { ...t, boughtInto: lot != null ? { id, lot } : { id } } : t;
  }
  // How many shares a sale or fee really took off the holding.
  const tookOff = t => t.removed > 0 ? t.removed : t.shares + coinFee(t);
  // The TFSA deposits this buy logged. Older ones carry no buyId: found by share, day and amount.
  function buyDeposits(tx, tfsaDeposits) {
    if (tx.market !== 'TFSA') return [];
    const all = (tfsaDeposits || []).filter(d => d && d.source === 'purchase'), mine = all.filter(d => d.buyId === tx.id);
    const paid = buyCost(tx), near = (a, b) => Math.abs(a - b) < 0.01;
    const due = splitBuy(paid, tx.fromSales).deposit - mine.reduce((n, d) => n + Number(d.amount), 0);
    const old = due > 0.005 || !mine.length ? all.find(d => !d.buyId && d.ticker === tx.ticker && d.date === txDay(tx) && (near(d.amount, due) || (!mine.length && near(d.amount, paid)))) : null;
    return old ? [...mine, old] : mine;
  }
  // Take a buy back out as if it was never recorded. Pure. People repair a wrong buy by
  // editing or deleting the holding, so the shares only come off when they are still in it.
  // Returns { ok: true, kind: 'full'|'entry', positions, transactions, tfsaDeposits, removed,
  // needsRate, keptAverage } ('entry' = only the history entry goes; `removed` = its TFSA
  // deposits; `keptAverage` = the user had corrected the average, so it was left alone), or
  // { ok: false, reason }: 'gone', 'sold' (undo that sale first), 'rate', or 'ask' when only
  // the user knows, with `full` = whether taking the shares off is possible. `choice`
  // ('full' or 'entry') answers it. `dayRates` = rates on the day of the buy.
  // The other way round from undoSale: the shares are carried forward past later sales, and
  // each of those is given the average it would have had without them.
  function undoBuy({ positions, transactions, tfsaDeposits, rates, dayRates }, id, choice) {
    const all = transactions || [], list = positions || [];
    const at = all.findIndex(t => t && t.id === id && t.type === 'buy');
    if (at < 0) return { ok: false, reason: 'gone' };
    const tx = all[at], day = txDay(tx), had = tx.boughtInto || null, qty = tx.shares;
    const removed = buyDeposits(tx, tfsaDeposits);
    const done = (kind, next, later, needsRate, keptAverage) => ({ ok: true, kind, removed, needsRate: needsRate || null, keptAverage: !!keptAverage, positions: next,
      transactions: all.filter(t => t !== tx).map(t => (later && later.get(t)) || t), tfsaDeposits: (tfsaDeposits || []).filter(d => !removed.includes(d)) });
    if (choice === 'entry') return done('entry', list);
    const ask = full => ({ ok: false, reason: 'ask', full });
    const same = p => p.ticker === tx.ticker && p.market === tx.market;
    const row = (had && list.find(p => p.id === had.id)) || list.find(same) || null;
    const mine = t => same(t) || (!!row && t.ticker === row.ticker && t.market === row.market);
    const since = all.slice(at + 1).filter(t => t && mine(t));
    const tiny = tx.market === 'CRYPTO' ? 1e-8 : 0.0002;
    const slack = n => Math.max(tiny, Math.abs(n) * 1e-6);
    if (!row) {
      // Sold out, or the holding was deleted? A sale that left shares behind means deleted.
      const last = since[since.length - 1];
      const deleted = !since.some(t => t.type !== 'buy') || last.type === 'buy' || (last.soldFrom && last.soldFrom.shares - last.removed > slack(last.removed));
      return deleted ? done('entry', list) : { ok: false, reason: 'sold' };
    }
    if (row.shares < qty - slack(qty)) {
      return since.some(t => t.type !== 'buy') ? { ok: false, reason: 'sold' } : done('entry', list);
    }
    // Fewer shares than the history adds up to: something was edited by hand, and that may
    // have been this buy. (More is normal: shares from before the app kept a history.)
    const untouched = had && !since.length && Math.abs(had.shares + qty - row.shares) <= slack(row.shares);
    const logged = all.filter(t => t && mine(t)).reduce((n, t) => n + (t.type === 'buy' ? t.shares : -tookOff(t)), 0);
    const edited = !untouched && row.shares < logged - slack(logged);
    // A split was answered since: this buy is in the old count, the holding in the new one.
    // (An imported one is in the new count already: `splitDay`.)
    if ((row.splitsSeen || []).some(d => d > (tx.splitDay || day))) return ask(false);
    if (edited && choice !== 'full') return ask(true);

    const ccy = positionCostCcy(row), empties = row.shares - qty <= tiny;
    let lot = had && had.lot != null ? had.lot : null;
    if (lot == null && (!empties || since.some(t => t.type !== 'buy'))) {
      // Rand coin buys were once saved without their currency, so those can't be trusted.
      if (tx.market === 'CRYPTO' && !tx.currency && !had && ccy !== marketCurrency('CRYPTO')) return ask(false);
      lot = convertCcy(tx.price, txCcy(tx), ccy, dayRates || rates);
      if (lot == null) return { ok: false, reason: 'rate' };
    }
    // Shares held just before each later entry, worked back from now.
    const heldAt = new Map();
    let held = row.shares;
    since.slice().reverse().forEach(t => { held += t.type === 'buy' ? -t.shares : tookOff(t); heldAt.set(t, held); });
    // `over` = what the extra shares still add to the cost. `closed` = without them nothing
    // would be held at this point, so the next buy would have started the holding.
    let over = qty * (lot || 0), closed = held - qty <= tiny, start = null, bought = false;
    const from = p => start && start > String(p.purchaseDate || '') ? { purchaseDate: start } : {};
    const later = new Map();
    for (const t of since) {
      if (t.type === 'buy') {
        bought = true;
        later.set(t, staleRecord(t));
        if (closed) { start = txDay(t); closed = false; }
        continue;
      }
      const f = t.soldFrom && positionCostCcy(t.soldFrom) === ccy ? t.soldFrom : null;
      const n = f ? f.shares : heldAt.get(t), out = tookOff(t), without = n - qty;
      if (without < out - slack(out)) return { ok: false, reason: 'sold' };
      closed = without - out <= tiny;
      // An older sale has no record; unless its cost was typed in, it went out at the average.
      const avg = f ? f.costBasis : t.costBasis > 0 ? null : convertCcy(workOutSaleCost(t, all, list, rates), txCcy(t), ccy, rates);
      if (!(avg > 0)) continue;
      const now = (n * avg - over) / without;
      if (!(now > 0)) return ask(false);
      if (f) later.set(t, { ...t, soldFrom: { ...f, shares: tidyShares(without), costBasis: now, ...from(f) },
        ...(t.costBasis > 0 ? { costBasis: t.costBasis * now / avg } : {}) });
      over -= out * (avg - now);
    }
    if (empties) return done('full', list.filter(p => p !== row), later);

    const shares = tidyShares(row.shares - qty), notes = row.notes || '', tail = '; ' + tx.notes;
    const next = { ...row, shares, ...from(row), ...(tx.notes && notes.endsWith(tail) ? { notes: notes.slice(0, -tail.length) } : {}) };
    let needsRate = null, keptAverage = false;
    // The log's prices are not proof of what was paid: older ones can be in the wrong unit, with
    // only the holding corrected. If the buys don't add up to the average, it isn't theirs.
    const book = all.filter(t => t && mine(t));
    const corrected = !untouched && Math.abs(row.shares - logged) <= slack(row.shares) && book.every(t => t.type === 'buy' && txCcy(t) === ccy)
      && Math.abs(book.reduce((n, t) => n + t.shares * t.price, 0) / (row.shares * row.costBasis) - 1) > 0.01;
    if (untouched) {
      // Straight back to what it was, unless the average was corrected by hand since.
      const blended = (had.shares * had.costBasis + qty * lot) / (had.shares + qty);
      if (Math.abs(blended - row.costBasis) <= 1e-6 * blended) next.costBasis = had.costBasis;
      else keptAverage = true;
      next.shares = had.shares;
    } else if (corrected) {
      keptAverage = true;
    } else {
      next.costBasis = (row.shares * row.costBasis - over) / (row.shares - qty);
      if (!(next.costBasis > 0)) return ask(false);
    }
    // The newest buy's rate is the one a holding keeps (mergeTopUp).
    if (!bought && txCcy(tx) === ccy) {
      if (had && had.fxRateAtCost > 0) next.fxRateAtCost = had.fxRateAtCost;
      else {
        const left = all.filter(t => t && t !== tx && t.type === 'buy' && mine(t)).map(txDay).sort();
        needsRate = { id: row.id, date: left.pop() || row.purchaseDate, currency: ccy };
      }
    }
    return done('full', list.map(p => p === row ? next : p), later, needsRate, keptAverage);
  }

  // ─── Share splits: offer, never apply silently ───────────────────────────────
  // Splits in a Yahoo chart payload (events=split), bogus ones left out: Yahoo has a
  // "5000:1" for Naspers that never happened, so only 1/50..50 counts.
  // -> [{ day, num, den, ratio }], oldest first.
  function parseSplitEvents(json, market) {
    const r = json?.chart?.result?.[0];
    if (!r || !r.meta) return null;
    const ev = r.events && r.events.splits;
    if (!ev || typeof ev !== 'object') return [];
    const out = [];
    for (const k of Object.keys(ev)) {
      const e = ev[k] || {};
      const num = Number(e.numerator), den = Number(e.denominator), at = Number(e.date || k);
      const ratio = num / den;
      if (!(num > 0) || !(den > 0) || !isFinite(at) || !(ratio >= 1 / 50 && ratio <= 50) || ratio === 1) continue;
      out.push({ day: marketDayKey(at * 1000, market), num, den, ratio });
    }
    return out.sort((a, b) => a.day.localeCompare(b.day));
  }
  // The oldest split this holding was bought before and has no answer for, with what
  // adjusting would do; or null. Shares bought AFTER the split (from the transaction
  // log) are already post-split and are left as they are. What was paid never changes.
  function pendingSplit(position, splits, transactions, today) {
    if (!position || !(position.shares > 0) || !position.purchaseDate) return null;
    const done = position.splitsSeen || [];
    const now = today || localDateKey();
    for (const s of splits || []) {
      // A week either way: a broker and Yahoo rarely put the same split on the same day.
      if (s.day <= position.purchaseDate || s.day > now || done.some(d => Math.abs(Date.parse(d) - Date.parse(s.day)) <= 7 * 864e5)) continue;
      const later = (transactions || []).filter(t => t && t.type === 'buy' && t.ticker === position.ticker
        && t.market === position.market && t.date >= s.day).reduce((n, t) => n + (Number(t.shares) || 0), 0);
      const before = Math.max(0, position.shares - later);
      if (!(before > 0)) continue;
      return { split: s, before, ...splitAdjusted(position, s, before) };
    }
    return null;
  }
  function splitAdjusted(position, split, before) {
    const shares = position.shares - before + before * split.ratio;
    return { shares: Number(shares.toFixed(8)), costBasis: position.shares * position.costBasis / Number(shares.toFixed(8)) };
  }
  // Record the answer on the holding, so it is asked once. `adjust` false = "already included".
  function answerSplit(position, pending, adjust) {
    const next = { ...position, splitsSeen: [...(position.splitsSeen || []), pending.split.day] };
    return adjust ? { ...next, shares: pending.shares, costBasis: pending.costBasis } : next;
  }

  // ─── Do the records add up? ──────────────────────────────────────────────────
  // Rules and reasons: docs/superpowers/specs/2026-12-22-records-add-up-design.md.

  // What the card fee on a TFSA deposit was. The log keeps what reached the account, because that is
  // what counts for the yearly limit. Imports before 23 Dec 2026 only wrote the fee in the note.
  function cardFee(d) {
    if (!d || d.source !== 'ee' || d.inDeposits) return 0;
    return d.fee > 0 ? d.fee : Number((/^Deposit, after a R(\d+(?:\.\d+)?) fee$/.exec(d.note || '') || [])[1]) || 0;
  }
  // The TFSA log as deposits Overall Return can take off (it counts the TFSA shares, so it
  // has to count the money too): { entries, total, fees, twice } in rand. A card fee was paid as
  // well, so it is in the total (`fees` = how much), like it is for the other accounts. `twice` =
  // left out because the same amount is in the normal deposits within three days.
  function tfsaContributions(tfsaDeposits, contributions, transactions) {
    // Moved in from the Easy Equities ZAR account: that money is in the normal deposits already.
    const list = (tfsaDeposits || []).filter(d => d && Number(d.amount) > 0 && d.date && !d.inDeposits).map(d => ({ d, amount: Number(d.amount) + cardFee(d) }));
    // A buy logged in full and later said to be paid from a sale put in only the rest.
    const groups = new Map();
    list.forEach(x => {
      if (x.d.source !== 'purchase') return;
      const k = x.d.ticker + '|' + x.d.date;
      groups.set(k, [...(groups.get(k) || []), x]);
    });
    groups.forEach(group => {
      const { ticker, date } = group[0].d;
      const buys = (transactions || []).filter(t => t && t.type === 'buy' && t.market === 'TFSA' && t.ticker === ticker && txDay(t) === date);
      if (!buys.some(t => t.fromSales > 0)) return;
      const due = buys.reduce((n, t) => n + splitBuy(buyCost(t), t.fromSales).deposit, 0);
      const logged = group.reduce((n, x) => n + x.amount, 0);
      if (due < logged) group.forEach(x => { x.amount *= due / logged; });
    });
    const day = s => Date.parse(s + 'T00:00:00Z') / 864e5;
    // One from a statement went into the ZAR account; it cannot be this deposit.
    const free = (contributions || []).filter(c => c && c.source !== 'ee' && !c.buyKey && c.market !== 'CRYPTO' && c.currency === 'ZAR' && c.amount > 0 && c.date);
    const entries = [];
    let total = 0, twice = 0, fees = 0;
    list.forEach(({ d, amount }) => {
      const i = free.findIndex(c => [Number(d.amount), Number(d.amount) + cardFee(d)].some(n => Math.abs(c.amount - n) < 0.01) && Math.abs(day(c.date) - day(d.date)) <= 3);
      if (i >= 0) { free.splice(i, 1); twice += amount; return; }
      if (!(amount > 0.005)) return;
      total += amount; fees += cardFee(d);
      entries.push({ id: 'tfsa:' + d.id, amount, currency: 'ZAR', date: d.date, note: d.note || '', fxRateAtContrib: null, tfsa: true });
    });
    return { entries, total, fees, twice };
  }

  // Overall Return cannot be more than what the shares made (unrealised + realised). When it
  // is, money was spent that no deposit or sale on record explains. Returns null without
  // rates, else in the display currency:
  //   gap      what is not explained (0 when the records add up)
  //   deposits how much of that is still missing if every unanswered buy after a sale was
  //            paid for with that sale's money
  //   open     how many such buys there are
  //   level    'bad' (over a tenth of the money: the profit means nothing), 'note' (over a
  //            fiftieth) or 'ok'
  // Added up in dollars at the rate of each purchase and deposit, so a move in the exchange
  // rate is not mistaken for missing money. The TFSA is rand in, rand out: live rate on both.
  // A sale of unknown cost counts as all profit, so the gap is never overstated by it.
  function recordGap({ positions, transactions, contributions, rates, displayCurrency }) {
    if (!rates || !(rates[displayCurrency] > 1e-6)) return null;
    const usd = (v, ccy, market, lockedRate) => {
      const locked = market !== 'TFSA' && lockedRate > 1e-6 && isFinite(lockedRate) ? lockedRate : null;
      return locked ? v / locked : (convertCcy(v, ccy, 'USD', rates) || 0);
    };
    const held = (positions || []).reduce((n, p) => p && p.shares > 0
      ? n + usd(p.shares * p.costBasis, positionCostCcy(p), p.market, p.fxRateAtCost) : n, 0);
    const paidIn = (contributions || []).reduce((n, c) => c && isFinite(c.amount) ? n + usd(c.amount, c.currency, c.tfsa ? 'TFSA' : null, c.fxRateAtContrib) : n, 0);
    const made = saleProfits(transactions, positions, rates).reduce((n, x) => {
      const from = x.tx.soldFrom, same = from && positionCostCcy(from) === x.ccy;
      return n + usd(x.proceeds, x.ccy, x.tx.market) - (x.cost > 0 ? usd(x.cost * x.tx.shares, x.ccy, x.tx.market, same ? from.fxRateAtCost : null) : 0);
    }, 0);
    const cashIn = txs => saleCashTotal(saleCashPools(txs, contributions, rates), 'USD', rates);
    const txs = transactions || [], cash = cashIn(txs);
    const open = buysAfterSales(txs, contributions, rates).filter(b => !b.answered).map(b => b.tx);
    let answered = cash;
    if (open.length) {
      const rest = txs.filter(t => !open.includes(t));
      answered = cashIn([...rest, ...tagBuys(open, rest, contributions, rates, () => true)]);
    }
    const out = n => convertCcy(Math.max(0, n), 'USD', displayCurrency, rates) || 0;
    const gap = held + cash - paidIn - made, share = held + cash > 0 ? gap / (held + cash) : 0;
    return { gap: out(gap), deposits: out(held + answered - paidIn - made), open: open.length,
      level: share > 0.1 ? 'bad' : share > 0.02 ? 'note' : 'ok' };
  }

  // ── Records from outside the reports ──
  // An Easy Equities report proves itself: deposits + sales = buys + cash. What was in the app
  // before (typed in, screenshots, Luno) does not, and one old sale can spoil the whole sum.
  // So those records are checked on their own. Rules 10-19 of the records-add-up spec.
  const recKey = x => priceKey(x.market, x.ticker);
  const isReport = t => !!t && t.source === 'ee' && !!t.ref;
  // The days the reports cover, by market: { JSE: { from, to } }.
  function reportSpans(transactions, moneyLines) {
    const spans = {};
    const see = (m, d) => {
      if (!d) return;
      const s = spans[m] = spans[m] || { from: d, to: d };
      if (d < s.from) s.from = d;
      if (d > s.to) s.to = d;
    };
    (transactions || []).forEach(t => { if (isReport(t)) see(t.market, txDay(t)); });
    (moneyLines || []).forEach(m => { if (m && m.source === 'ee' && spans[m.market]) see(m.market, m.date); });
    return spans;
  }
  // The report trades these repeat under another code or account, as { market, ticker }, or null.
  function sameTradesAs(trades, reported) {
    const mine = trades.filter(t => t.type === 'buy' || t.type === 'sell'), hits = new Map();
    const days = (a, b) => Math.abs(Date.parse(txDay(a)) - Date.parse(txDay(b))) / 864e5;
    mine.forEach(t => {
      const keys = new Set(reported.filter(r => r.type === t.type && (r.ticker === t.ticker || sameUnderlyingExchange(r.market, t.market))
        && days(r, t) <= 4 && Math.abs(r.shares - t.shares) <= Math.max(1e-3, r.shares * 0.005)).map(recKey));
      keys.forEach(k => hits.set(k, (hits.get(k) || 0) + 1));
    });
    const [k, n] = [...hits].sort((a, b) => b[1] - a[1])[0] || [];
    const r = n >= mine.length / 2 && reported.find(t => recKey(t) === k);
    return r ? { market: r.market, ticker: r.ticker } : null;
  }
  // What each report listing stood at after each of its trades: [{ market, ticker, was: [[shares, average cost]] }].
  function reportHoldings(reported) {
    const by = new Map(), order = t => t.type === 'buy' ? 0 : 1;
    reported.filter(t => (t.type === 'buy' || t.type === 'sell') && t.shares > 0).sort((a, b) => txDay(a).localeCompare(txDay(b)) || order(a) - order(b)).forEach(t => {
      const k = recKey(t), h = by.get(k) || { market: t.market, ticker: t.ticker, shares: 0, cost: 0, was: [] };
      by.set(k, h);
      const left = t.type === 'buy' ? h.shares + t.shares : Math.max(0, h.shares - tookOff(t));
      h.cost = t.type === 'buy' ? h.cost + t.shares * t.price : h.shares > 0 ? h.cost * left / h.shares : 0;
      h.shares = left;
      if (left > 1e-6) h.was.push([left, h.cost / left]);
    });
    return [...by.values()];
  }
  // The report's holding this one repeats under another market: the same ticker, count and cost, the cost as a
  // bare number. Added under the wrong exchange, a dollar cost reads as euros, and selling it again to get rid of
  // it books a profit nobody made. A coin and a share can have the same ticker, so never a coin.
  function sameHoldingAs(r, rows, holdings) {
    if (r.market === 'CRYPTO') return null;
    const mine = [...rows.map(p => [p.shares, p.costBasis]), ...r.trades.map(t => t.type === 'buy' ? [t.shares, t.price] : [tookOff(t), t.costBasis])].filter(([n, c]) => n > 0 && c > 0);
    const near = (a, b, slack) => Math.abs(a - b) <= b * slack;
    const h = holdings.find(x => x.ticker === r.ticker && x.market !== r.market && x.was.some(([n, c]) => mine.some(([m, d]) => near(m, n, 0.005) && near(d, c, 0.01))));
    return h ? { market: h.market, ticker: h.ticker, held: true } : null;
  }
  // Every listing no report has: [{ key, market, ticker, name, held, trades, first, last, stray, later, twin }].
  // `stray`: in a market the reports cover, or a repeat of what they have (`twin`), so it is another
  // broker's or an old entry. `ownShares` on it: the user said it is no repeat. `later`:
  // a stray that only starts after the reports end, so they can't be expected to have it.
  function outsideReports({ positions, transactions, moneyLines, spans }) {
    const cover = spans || reportSpans(transactions, moneyLines), reported = (transactions || []).filter(isReport);
    const has = new Set(reported.map(recKey)), rows = new Map();
    const at = x => {
      const key = recKey(x);
      if (!rows.has(key)) rows.set(key, { key, market: x.market, ticker: x.ticker, name: '', held: 0, trades: [], days: [], lots: [] });
      return rows.get(key);
    };
    (positions || []).forEach(p => {
      if (!p || !(p.shares > 0) || has.has(recKey(p))) return;
      const r = at(p);
      r.held += p.shares; r.name = r.name || p.name || ''; r.lots.push(p);
      r.days.push(p.purchaseDate || String(p.addedAt || '').slice(0, 10));
    });
    (transactions || []).forEach(t => {
      if (!t || !['buy', 'sell', 'fee'].includes(t.type) || has.has(recKey(t))) return;
      const r = at(t);
      r.trades.push(t); r.days.push(txDay(t));
    });
    const holdings = reportHoldings(reported);
    return [...rows.values()].map(({ days, lots, ...r }) => {
      const d = days.filter(Boolean).sort(), s = cover[r.market];
      const twin = [...lots, ...r.trades].some(x => x.ownShares) ? null : (s && sameTradesAs(r.trades, reported)) || sameHoldingAs(r, lots, holdings);
      return { ...r, first: d[0] || '', last: d[d.length - 1] || '', stray: !!s || !!twin, later: !!s && d.length > 0 && d[0] > s.to, twin };
    });
  }
  // What the shares outside the reports really cost, one entry per buy: [{ day, amount, currency,
  // locked, key, ticker, buyId, shares }]. By what Unrealised and Realised profit go by, the
  // holding's cost and the sales' cost, never by the log's own prices: a mistyped price stays in
  // the log after the holding was corrected, and so does a buy whose holding was deleted. Adding
  // those up logged a deposit of over a billion rand. A log that agrees is taken as it is; one
  // that doesn't is spread over its buys by their shares. The TFSA is left out: a buy there logs
  // its own deposit.
  function outsideBuys({ positions, transactions, rates, today }) {
    const out = [];
    growthListings(positions, transactions, today || localDateKey()).forEach(l => {
      if (l.market === 'TFSA') return;
      const p = l.rows[0], sells = l.trades.filter(x => x.t.type === 'sell').map(x => x.t), buys = l.trades.filter(x => x.t.type === 'buy');
      const ccy = p ? positionCostCcy(p) : txCcy(sells[0]), to = (v, from) => convertCcy(v, from, ccy, rates) || 0;
      // What a sold share cost. Not known, or over ten times what it sold for with no buy near
      // that price: what it sold for, so no wrong cost becomes a deposit.
      const costOf = t => { const c = t.costBasis > 0 ? t.costBasis : workOutSaleCost(t, transactions, positions, rates);
        return c > 0 && (c <= t.price * 10 || buys.some(x => Math.abs(Math.log(x.t.price / c)) < Math.LN2)) ? c : t.price; };
      let real = l.rows.reduce((n, r) => n + to(r.shares * r.costBasis, positionCostCcy(r)), 0) + sells.reduce((n, t) => n + to(tookOff(t) * costOf(t), txCcy(t)), 0);
      (transactions || []).forEach(t => {          // coins that went on a fee were paid for too
        const from = t && t.type === 'fee' && recKey(t) === l.key && (t.soldFrom || p);
        if (from) real += to(tookOff(t) * from.costBasis, positionCostCcy(from));
      });
      const reported = l.trades.some(x => isReport(x.t)), worth = t => to(t.shares * t.price, txCcy(t)) || 0;
      const mine = buys.filter(x => !isReport(x.t)).map(x => ({ day: x.day, shares: x.t.shares, logged: worth(x.t), t: x.t }));
      // Shares with no buy on record. After a split the log is in an older share count, so it can't tell.
      const split = l.rows.some(r => (r.splitsSeen || []).length);
      const rest = l.rows.reduce((n, r) => n + r.shares, 0) + sells.reduce((n, t) => n + tookOff(t), 0) - buys.reduce((n, x) => n + x.t.shares, 0);
      const each = p ? p.costBasis : to(costOf(sells[0]), txCcy(sells[0]));
      if (!reported && rest > 1e-6 && rest * each > 0 && !(split && buys.length)) mine.push({ day: l.from, shares: rest, logged: rest * each, t: null });
      const sum = mine.reduce((n, x) => n + x.logged, 0), shares = mine.reduce((n, x) => n + x.shares, 0);
      const due = Math.max(0, real - buys.reduce((n, x) => isReport(x.t) ? n + worth(x.t) : n, 0));
      // Beside a report's own buys the log can only be too high: what it is short of is the report's.
      const within = slack => sum <= due + real * slack && (reported || sum >= due - real * slack);
      // Two currencies at today's rate never add up exactly, so each buy gets its part of the cost.
      const mixed = buys.some(x => txCcy(x.t) !== ccy) || sells.some(t => txCcy(t) !== ccy), fits = !mixed && within(0.01), near = mixed && within(0.25);
      mine.forEach(({ day, shares: n, logged, t }) => {
        const amount = fits ? (t ? t.shares * t.price : n * each) : due * (near ? logged / sum : n / shares), currency = fits && t ? txCcy(t) : ccy;
        const fees = t ? convertCcy(feesOnTop(t), txCcy(t), currency, rates) || 0 : 0;
        out.push({ day, amount: amount + fees, currency, locked: p && positionCostCcy(p) === currency ? p.fxRateAtCost : null, key: l.key, ticker: l.ticker, buyId: t ? t.id : null, shares: n });
      });
    });
    return out;
  }
  // The buys outside the reports, each at what it really cost: what may be paid from a sale.
  function pricedBuys(transactions, needs, rates) {
    const real = new Map(needs.filter(x => x.buyId).map(x => [x.buyId, x]));
    return transactions.map(t => {
      if (!t || t.type !== 'buy' || isReport(t) || t.market === 'TFSA') return t;
      const x = real.get(t.id), amount = x ? convertCcy(x.amount, x.currency, txCcy(t), rates) || 0 : 0;
      return Math.abs(amount - buyCost(t)) <= amount * 1e-9 ? t : { ...t, price: amount / t.shares };
    });
  }
  // Money spent outside the reports that no deposit or sale on record explains, compared the
  // simple way: what was bought against what was put in. A deposit logged for a buy (`buyId`) pays
  // for that one; what is left pays for the oldest buys first.
  // { spent, total, entries: [{ day, amount, currency, key, ticker, buyId }] }, spent and total in
  // the display currency. Shares with no buy on record (held, or sold later) count at what they
  // cost, or at what they sold for when that is not known: no profit is claimed on them.
  // `scraps`: also what is too small to ask about. `last`: buys (ids) that get what is left only after the others.
  function unfunded({ positions, transactions, contributions, rates, displayCurrency, today, scraps, last }) {
    const ccyOut = displayCurrency;
    const val = (v, ccy, locked) => ccy === ccyOut ? v
      : (locked > 1e-6 ? convertCcy(v / locked, 'USD', ccyOut, rates) : convertCcy(v, ccy, ccyOut, rates)) || 0;
    const byId = new Map((transactions || []).filter(t => t && t.type === 'buy').map(t => [t.id, t]));
    const needs = outsideBuys({ positions, transactions, rates, today }).map(({ shares: _n, ...x }) => {
      const t = byId.get(x.buyId), used = t && t.fromSales > 0 ? convertCcy(t.fromSales, txCcy(t), x.currency, rates) || 0 : 0;
      return { ...x, amount: splitBuy(x.amount, used).deposit };
    }).filter(x => x.amount > 0);
    const late = x => last && last.includes(x.buyId) ? 1 : 0;
    needs.sort((a, b) => late(a) - late(b) || a.day.localeCompare(b.day));
    // Money taken out again paid for nothing, unless it came from a sale.
    const mine = c => !!c && !c.tfsa && c.source !== 'ee', pools = {};
    let have = (contributions || []).reduce((n, c) => mine(c) && isFinite(c.amount) ? n + val(c.amount, c.currency, c.fxRateAtContrib) : n, 0);
    saleCashEvents(transactions, contributions).forEach(e => {
      const own = applyCashEvent(pools, e, rates), c = e.c;
      if (e.o === 2 && mine(c)) have += val(c.saleCashUsed ? saleCashTotal(c.saleCashUsed, c.currency, rates) : -c.amount - own, c.currency, c.fxRateAtContrib);
    });
    const drawn = Math.max(0, -have);      // taken out beyond everything put in
    have = Math.max(0, have);
    let spent = 0, total = 0;
    const entries = [], own = new Map();
    // Compared in the buy's own currency: its deposit is worth what the buy cost, whatever rates did since.
    (contributions || []).forEach(c => { if (mine(c) && c.buyId && c.amount > 0) own.set(c.buyId, (own.get(c.buyId) || 0) + (convertCcy(c.amount, c.currency, 'USD', rates) || 0)); });
    const owed = needs.map(({ locked, ...x }) => {
      const v = val(x.amount, x.currency, locked), usd = convertCcy(x.amount, x.currency, 'USD', rates) || 0;
      const paid = Math.min(have, v, usd > 0 ? v * (own.get(x.buyId) || 0) / usd : 0);
      have -= paid;
      return { x, v, left: v - paid };
    });
    owed.forEach(({ x, v, left }) => {
      const short = Math.max(0, left - have);
      spent += v; have = Math.max(0, have - left);
      const amount = Math.round(x.amount * short / v * 100) / 100;
      if (!(short > v * 1e-6) || !(amount > 0)) return;
      total += short;
      entries.push({ ...x, amount });
    });
    // Fees, rounding and exchange rates leave scraps: those are not a missing deposit.
    return total > spent * 0.005 || (scraps && total > 0) ? { spent, total, entries, drawn } : { spent, total: 0, entries: [], drawn };
  }
  const isLogged = c => !!c && !!c.buyKey && c.source !== 'ee';
  const loggedFor = (e, uid) => ({ id: typeof uid === 'function' ? uid() : Math.random().toString(36).slice(2, 11), amount: e.amount, currency: e.currency, date: e.day, note: 'Paid for ' + e.ticker,
    fxRateAtContrib: null, fxBase: 'USD', buyKey: e.key, atCost: true, ...(e.buyId ? { buyId: e.buyId } : {}) });
  const byDate = (a, b) => String(a.date).localeCompare(String(b.date));
  // The part of `entries` that comes to `usd` dollars, in their order.
  function upTo(entries, usd, rates) {
    let left = usd;
    return entries.map(e => {
      const v = convertCcy(e.amount, e.currency, 'USD', rates) || 0, take = Math.min(v, Math.max(0, left));
      left -= take;
      return take >= v * 0.999 ? e : { ...e, amount: Math.round(e.amount * take / v * 100) / 100 };
    }).filter(e => e.amount > 0);
  }
  // "New money or cash from a sale?" was answered for the buys in `ids`, which made `book` out of `before`: what was
  // logged for them is redone to fit. No more and no less is left unexplained than there was. The same book back
  // when nothing was ever logged.
  function relogDeposits(before, book, ids, ctx) {
    const list = book.contributions || [];
    if (!ctx.rates || !list.some(isLogged)) return book;
    const look = (b, last) => unfunded({ ...b, ...ctx, scraps: true, last });
    let rest = list.filter(c => !(isLogged(c) && ids.includes(c.buyId)));
    const left = look({ ...book, contributions: rest }, ids), due = left.entries.filter(e => ids.includes(e.buyId)), was = look(before);
    // More taken out than ever put in, without it: then it can't be told what this buy still needs.
    if ((rest.length === list.length && !due.length) || left.drawn > was.drawn + 0.01) return book;
    const add = l => { rest = [...rest, ...l.map(e => loggedFor(e, ctx.uid))].sort(byDate); };
    add(due);
    // What was logged for these paid for another buy too.
    const now = look({ ...book, contributions: rest }), more = now.total - was.total;
    if (more > 1) add(upTo(now.entries, convertCcy(more, ctx.displayCurrency, 'USD', ctx.rates), ctx.rates));
    return { ...book, contributions: rest };
  }
  // A buy with more logged for it than it cost: until 23 Dec 2026 what was missing went to the newest
  // buys, whichever they were, so undoing one of those took off too much. The extra goes to the
  // buys that are short. The total stays the same, unless no buy needs it any more.
  function reassignDeposits(book, ctx) {
    const list = book.contributions || [], { rates } = ctx, usd = (n, ccy) => convertCcy(n, ccy, 'USD', rates) || 0;
    if (!rates || !list.some(c => isLogged(c) && c.buyId)) return book;
    const buys = new Map((book.transactions || []).filter(t => t && t.type === 'buy').map(t => [t.id, t]));
    const due = outsideBuys({ ...book, rates, today: ctx.today }).filter(x => buys.has(x.buyId)).map(x => {
      const t = buys.get(x.buyId);
      return [t.id, usd(splitBuy(x.amount, t.fromSales > 0 ? convertCcy(t.fromSales, txCcy(t), x.currency, rates) || 0 : 0).deposit, x.currency)];
    });
    const tooMuch = l => due.reduce((out, [id, v]) => {
      const own = l.filter(c => isLogged(c) && c.buyId === id);
      return own.reduce((n, c) => n + usd(c.amount, c.currency), 0) > v * 1.05 + 0.1 ? [...out, ...own] : out;
    }, []);
    // The part of a holding's cost no buy on record explains is logged with no buy to go by, so it
    // is held against what is left of that cost after the buys' own deposits.
    const loose = outsideBuys({ ...book, rates, today: ctx.today }).reduce((m, x) => m.set(x.key, (m.get(x.key) || 0) + (buys.has(x.buyId) ? 0 : usd(x.amount, x.currency))), new Map());
    const spare = l => [...loose].reduce((out, [key, v]) => {
      const own = l.filter(c => isLogged(c) && !c.buyId && c.buyKey === key);
      return v > 0 && own.length > 1 && own.reduce((n, c) => n + usd(c.amount, c.currency), 0) > v * 1.05 + 0.1 ? [...out, ...own] : out;
    }, []);
    const over = new Set([...tooMuch(list), ...spare(list)]);
    if (!over.size) return book;
    const rest = list.filter(c => !over.has(c));
    const moved = upTo(unfunded({ ...book, contributions: rest, ...ctx, scraps: true }).entries, [...over].reduce((n, c) => n + usd(c.amount, c.currency), 0), rates);
    const next = { ...book, contributions: [...rest, ...moved.map(e => loggedFor(e, ctx.uid))].sort(byDate) };
    // Money taken out again can leave a buy short that has its deposit, and then there is nowhere to move
    // it to. Never leave more unexplained than before either.
    const short = b => unfunded({ ...b, ...ctx, scraps: true }).total;
    return tooMuch(next.contributions).length || spare(next.contributions).length || short(next) > short(book) + 1 ? book : next;
  }
  // A coin trade said to be in `ccy`, that was read as dollars until now.
  function coinTradeIn(t, ccy, rates) {
    const out = { ...t, currency: ccy }, cost = t.costBasis;
    if (t.type === 'sell' && cost > 0 && ccy !== 'USD') {
      // Worked out by the app it is in dollars; typed in next to a rand price it is in rand.
      const far = v => Math.abs(Math.log(v / t.price)), other = convertCcy(cost, 'USD', ccy, rates);
      if (other > 0 && far(other) < far(cost)) out.costBasis = other;
    }
    return out;
  }
  // Which currency an old coin trade's price was typed in, told by the coin's price that day.
  // `closes`: { BTC: [{ day, close }] } in dollars; `fx`: { ZAR: [{ day, close }] }, units per dollar.
  // Rand is 16 times off in dollars, so the two can't be confused; a pound or a euro could be, so
  // only a currency at least 3 to the dollar is tried. No price that day: left as it is.
  function settleCoinCurrency(transactions, positions, contributions, rates, closes, fx) {
    const list = transactions || [], days = closes || {};
    const next = list.map(t => {
      if (!t || t.market !== 'CRYPTO' || t.currency || !(t.type === 'buy' || t.type === 'sell') || !(t.price > 0)) return t;
      const bars = days[t.ticker] || [], i = lastOnOrBefore(bars, txDay(t));
      if (i < 0 || Date.parse(txDay(t)) - Date.parse(bars[i].day) > 7 * 864e5) return t;
      const off = Object.keys(fx || {}).map(ccy => {
        const j = lastOnOrBefore(fx[ccy] || [], txDay(t)), r = j >= 0 ? fx[ccy][j].close : 0;
        return { ccy, r, off: Math.abs(Math.log(t.price / (bars[i].close * r))) };
      }).filter(x => x.r >= 3).concat({ ccy: 'USD', off: Math.abs(Math.log(t.price / bars[i].close)) }).sort((a, b) => a.off - b.off)[0];
      return off.off < Math.LN2 ? coinTradeIn(t, off.ccy, rates) : t;
    });
    // Luno pays out in rand, so that is what such a sale brought in: rand of that day, not dollars that
    // have gone up and down since.
    const inDollars = dollarSales(next, Object.keys(fx || {}));
    const out = next.map(t => {
      const ccy = inDollars.get(t), j = ccy ? lastOnOrBefore(fx[ccy], txDay(t)) : -1, r = j >= 0 ? fx[ccy][j].close : 0;
      return r > 0 ? { ...t, price: t.price * r, currency: ccy, ...(t.costBasis > 0 ? { costBasis: t.costBasis * r } : {}) } : t;
    });
    return out.some((t, i) => t !== list[i]) ? settleSaleCash(out, contributions, rates).transactions : list;
  }
  // Coin sales booked in dollars by the old form, which knew nothing else (newer ones keep `soldFrom`),
  // of a coin that was only ever bought in one other currency: Map of the sale -> that currency.
  function dollarSales(transactions, codes) {
    const paid = {}, out = new Map(), coin = t => !!t && t.market === 'CRYPTO';
    (transactions || []).forEach(t => { if (coin(t) && t.type === 'buy' && t.shares * t.price > 0) (paid[t.ticker] = paid[t.ticker] || new Set()).add(txCcy(t)); });
    (transactions || []).forEach(t => {
      if (!coin(t) || t.type !== 'sell' || t.currency !== 'USD' || t.soldFrom || !(t.price > 0) || !t.date) return;
      const [ccy, other] = [...(paid[t.ticker] || [])];
      if (ccy && !other && codes.includes(ccy)) out.set(t, ccy);
    });
    return out;
  }
  // The import says of every buy how much of it sale money paid for. Until 23 Dec 2026 undoing a sale
  // that was typed in lowered those too, so the reports' own sale money was left over and read as
  // profit. An import always writes `fromSales`; undoing took it off, and that is how such a book is
  // told. What the reports never spend goes back to the buys that were lowered, once.
  function restoreReportBuys(transactions, contributions) {
    const list = transactions || [], cost = t => t.shares * t.price;
    const lost = t => isReport(t) && t.type === 'buy' && cost(t) > 0 && t.fromSales == null;
    if (!list.some(lost)) return list;
    const own = list.filter(isReport), pools = {}, after = [], done = new Map(), pot = t => t.market === 'TFSA' ? 'TFSA' : txCcy(t);
    const pots = new Set(own.filter(lost).map(pot));
    saleCashEvents(own, (contributions || []).filter(c => c && c.source === 'ee')).forEach(e => { applyCashEvent(pools, e, null); after.push({ d: e.d, pools: { ...pools } }); });
    own.filter(t => lost(t) || (t.type === 'buy' && pots.has(pot(t)) && !t.saleCashUsed && t.fromSales > 0 && t.fromSales < cost(t) - 0.01))
      .sort((a, b) => txDay(a).localeCompare(txDay(b))).forEach(t => {
        const k = pot(t), had = t.fromSales || 0, last = after.reduce((n, e, i) => e.d <= txDay(t) ? i : n, 0);
        const rest = after.slice(last), free = rest.reduce((n, e) => Math.min(n, e.pools[k] || 0), Infinity);
        const more = isFinite(free) ? Math.min(free, cost(t) - had) : 0;
        // Many buys are part sale money, part new: one was only lowered if the whole of it is still there.
        if (!(more > 0.005) || (had > 0 && had + more < cost(t) - 0.01)) { if (lost(t)) done.set(t, { ...t, fromSales: 0 }); return; }
        const fees = had + more >= cost(t) - 0.01 ? Math.min(free - more, Object.values(t.costs || {}).reduce((n, v) => n + (v > 0 ? v : 0), 0)) : 0;
        rest.forEach(e => { e.pools[k] -= more + fees; });
        done.set(t, { ...t, fromSales: Math.round((had + more) * 100) / 100, ...(fees > 0.005 ? { saleCashUsed: { [k]: had + more + fees } } : {}) });
      });
    return list.map(t => done.get(t) || t);
  }
  // A deposit or withdrawal, now that the rate of its day is known. What a typed-in withdrawal took was
  // settled at today's rate until then, so that is worked out again.
  function withDayRate(c, rate) {
    const { saleCashUsed, ...bare } = c;
    return { ...bare, ...(saleCashUsed && c.source === 'ee' ? { saleCashUsed } : {}), fxRateAtContrib: rate, fxBase: 'USD' };
  }
  // What came out of the sale cash, checked against the sales on record: a buy or a withdrawal can
  // only have had what was left from its day on, after everything the reports show being spent. An
  // import replaces sales typed in before it; a coin bought with one of those then had money from
  // nowhere, which reads as profit. Such a buy keeps what it can have had, never more than was
  // answered. Reports and the TFSA are left alone. Returns { transactions, contributions }, the
  // same lists when everything holds.
  function settleSaleCash(transactions, contributions, rates) {
    const list = transactions || [], dep = contributions || [], same = { transactions: list, contributions: dep };
    const isOpen = e => e.o === 1 ? e.t.market !== 'TFSA' && !isReport(e.t) : e.o === 2 && e.c.source !== 'ee';
    const events = saleCashEvents(list, dep), pools = {};
    // A minus is a use the pools could not cover. No such thing: nothing to do.
    if (!events.some(isOpen) || !events.map(e => applyCashEvent(pools, e, rates)).some(n => n < -0.01)) return same;
    const now = {}, after = [{ d: '', o: 0, pools: {} }];
    events.filter(e => !isOpen(e)).forEach(e => { applyCashEvent(now, e, rates); after.push({ d: e.d, o: e.o, pools: { ...now } }); });
    const done = new Map();
    events.filter(isOpen).forEach(({ d, o, t, c, first }) => {
      const next = after.findIndex(e => e.d > d || (e.d === d && e.o > o)), rest = after.slice((next < 0 ? after.length : next) - 1);
      const x = t || c, ccy = t ? txCcy(t) : c.currency, want = t ? t.fromSales : -c.amount;
      const at = c && c.fxRateAtContrib > 1e-6 ? { ...(rates || { USD: 1 }), [ccy]: c.fxRateAtContrib } : rates;
      const free = {}, used = {};
      Object.keys(rest[0].pools).forEach(k => { free[k] = rest.reduce((n, e) => Math.min(n, e.pools[k] || 0), Infinity); });
      let got = 0;
      const add = (k, n) => { if (n > 0) used[k] = (used[k] || 0) + n; };
      Object.keys(x.saleCashUsed || {}).forEach(k => {
        const n = Math.min(free[k] || 0, x.saleCashUsed[k]);
        free[k] -= n; add(k, n); got += convertCcy(n, poolCcy(k), ccy, at) || 0;
      });
      if (want - got > 0.01 && !(c && c.saleCashUsed)) {
        const more = takeCash(free, t ? cashKeys(free, t.market, ccy) : outKeys(free, c, first), want - got, ccy, at);
        Object.keys(more.used).forEach(k => add(k, more.used[k]));
        got += more.taken;
      }
      rest.forEach(e => Object.keys(used).forEach(k => { e.pools[k] = Math.max(0, (e.pools[k] || 0) - used[k]); }));
      const was = x.saleCashUsed || (t ? { [ccy]: want } : null), keys = Object.keys({ ...was, ...used });
      if (was && keys.every(k => Math.abs((used[k] || 0) - (was[k] || 0)) <= 0.01)) return;
      done.set(x, t ? { ...withoutSource(t), fromSales: Math.round(got * 100) / 100, ...(Object.keys(used).some(k => k !== ccy) ? { saleCashUsed: used } : {}) } : { ...c, saleCashUsed: used });
    });
    const swap = l => l.some(x => done.has(x)) ? l.map(x => done.get(x) || x) : l;
    return { transactions: swap(list), contributions: swap(dep) };
  }
  // Everything about the records no report has, and the book as it would be after `choice`:
  // { drop: [keys] taken out, trades and all; kept: true for the rest, so a repeat isn't asked
  // about again; rand: [coins] whose prices were typed in rand;
  // fund: true logs a deposit for each buy that has none }. Pure. `ctx`: { rates,
  // displayCurrency, spans, tfsaInDeposits, today, uid }.
  // Returns { rows, strays, missing, reports, gap, book }: `missing` is what is still not
  // explained outside the reports, `reports` and `gap` are recordGap for the reports alone and
  // for everything, all after the choice.
  function reviewRecords(book, choice, ctx) {
    const { rates, displayCurrency, tfsaInDeposits, today, uid } = ctx, c = choice || {};
    const rows = outsideReports({ ...book, spans: ctx.spans }).filter(r => !r.later), paid = new Map();
    outsideBuys({ ...book, rates, today }).forEach(x => {
      const n = paid.get(x.key);
      paid.set(x.key, { amount: (n ? n.amount : 0) + convertCcy(x.amount, x.currency, n ? n.currency : x.currency, rates), currency: n ? n.currency : x.currency });
    });
    rows.forEach(r => { r.paid = paid.get(r.key) || null; });       // what it really cost
    const drop = new Set((c.drop || []).filter(k => rows.some(r => r.key === k))), rand = new Set(c.rand || []);
    const out = x => drop.has(recKey(x));
    let positions = drop.size ? (book.positions || []).filter(p => !p || !out(p)) : book.positions || [];
    let transactions = book.transactions || [], contributions = book.contributions || [], tfsaDeposits = book.tfsaDeposits || [];
    if (drop.size) {
      transactions = transactions.filter(t => !t || !out(t));
      contributions = contributions.filter(x => !x || !x.buyKey || !drop.has(x.buyKey));
      tfsaDeposits = tfsaDeposits.filter(d => !d || d.source !== 'purchase' || !drop.has(priceKey('TFSA', d.ticker)));
    }
    const mineToo = new Set(c.kept ? rows.filter(r => r.twin && !drop.has(r.key)).map(r => r.key) : []);
    if (mineToo.size) {
      const mark = x => x && mineToo.has(recKey(x)) ? { ...x, ownShares: true } : x;
      positions = positions.map(mark); transactions = transactions.map(mark);
    }
    if (rand.size) transactions = transactions.map(t => t && t.market === 'CRYPTO' && !t.currency && rand.has(recKey(t)) && t.price > 0 ? coinTradeIn(t, 'ZAR', rates) : t);
    ({ transactions, contributions } = settleSaleCash(transactions, contributions, rates));
    if (c.fund) {
      // A buy made while sale money was unspent, never answered: that money paid for it, as far
      // as the buy really cost it.
      const priced = pricedBuys(transactions, outsideBuys({ positions, transactions, rates, today }), rates);
      const open = buysAfterSales(priced, contributions, rates).filter(b => !b.answered && b.tx.market !== 'TFSA').map(b => b.tx);
      if (open.length) {
        const done = new Map(tagBuys(open, priced.filter(t => !open.includes(t)), contributions, rates, () => true).map(t => [t.id, t]));
        transactions = transactions.map((t, i) => { const { fromSales, saleCashUsed } = open.includes(priced[i]) ? done.get(t.id) : {};
          return fromSales == null ? t : { ...withoutSource(t), fromSales, ...(saleCashUsed ? { saleCashUsed } : {}) }; });
      }
    }
    let missing = unfunded({ positions, transactions, contributions, rates, displayCurrency, today });
    if (c.fund && missing.entries.length) {
      contributions = [...contributions, ...missing.entries.map(e => loggedFor(e, uid))].sort(byDate);
      missing = { ...missing, total: 0, entries: [], funded: missing.total };
    }
    const after = { ...book, positions, transactions, contributions, tfsaDeposits };
    const check = (pos, txs, dep, log) => recordGap({ positions: pos, transactions: txs, rates, displayCurrency,
      contributions: tfsaInDeposits ? dep : [...dep, ...tfsaContributions(log, dep, txs).entries] });
    const keys = new Set(transactions.filter(isReport).map(recKey));
    // Just the reports' own trades: what was logged by hand since is in `missing`.
    const own = transactions.filter(isReport), since = new Set(transactions.filter(t => t && !isReport(t)).map(recKey));
    const reports = !own.length ? null : check(positions.filter(p => p && keys.has(recKey(p)) && !since.has(recKey(p))), own.filter(t => !since.has(recKey(t))),
      contributions.filter(x => x && x.source === 'ee'), tfsaDeposits.filter(d => d && d.source === 'ee'));
    return { rows, strays: rows.filter(r => r.stray), missing, book: after, gap: check(positions, transactions, contributions, tfsaDeposits), reports };
  }

  // The deposits "Count as deposits" logged on 22 and 23 Dec 2026 went by the log's prices, and one
  // mistyped price made a deposit of over a billion rand. Those (they lack `atCost`) are taken
  // out and logged again at what the shares cost, once. What was typed in, or came from a report,
  // is not touched. Someone who asked for that also gets the deposit for a buy whose sale money
  // turns out to be spent already (settleSaleCash). The same book back when there is nothing to do.
  function repairLoggedDeposits(was, ctx) { return dropDeletedBuys(fixLoggedDeposits(was, ctx), ctx); }
  // A holding added wrong, deleted, and added again leaves its first buy in the log. The graph works
  // back from what is held now through every buy, so that one pushed the real one out: the holding was
  // worth nothing until the day of the wrong entry, with half its deposit on that day too.
  // Only when the share count proves it: the buys logged before the holding was added are exactly what is
  // on record too much. Not in the TFSA (its buys log their own deposits), nor beside a report, a split,
  // an older sale, or a buy that took sale money.
  function deletedBuys({ positions, transactions }) {
    const out = [], made = t => Date.parse(t.createdAt || '');
    growthListings(positions, transactions, localDateKey()).forEach(l => {
      const row = l.rows[0], added = row && Date.parse(row.addedAt || '');
      if (!added || l.rows.length > 1 || l.market === 'TFSA' || (row.splitsSeen || []).length) return;
      const log = (transactions || []).filter(t => t && recKey(t) === l.key);
      const old = log.filter(t => made(t) < added - 5000);       // its own buy is logged in the same tap
      if (!old.length || log.some(t => isReport(t) || !made(t)) || old.some(t => t.type !== 'buy' || t.fromSales > 0)) return;
      const extra = log.reduce((n, t) => n + (t.type === 'buy' ? t.shares : -tookOff(t)), 0) - row.shares, theirs = old.reduce((n, t) => n + t.shares, 0);
      if (Math.abs(extra - theirs) <= Math.max(l.market === 'CRYPTO' ? 1e-8 : 0.0002, theirs * 1e-6)) out.push(...old);
    });
    return out;
  }
  function dropDeletedBuys(book, ctx) {
    const gone = new Set(deletedBuys(book));
    if (!gone.size) return book;
    const ids = new Set([...gone].map(t => t.id)), keys = new Set([...gone].map(recKey));
    const transactions = book.transactions.filter(t => !gone.has(t));
    const next = { ...book, transactions, contributions: (book.contributions || []).filter(c => !(isLogged(c) && ids.has(c.buyId))) };
    if (next.contributions.length === (book.contributions || []).length) return next;
    // What was logged for it was a part of what the holding cost, so it goes to the buys that are left.
    return ctx.rates ? relogDeposits(book, next, transactions.filter(t => t && t.type === 'buy' && keys.has(recKey(t))).map(t => t.id), ctx) : book;
  }
  function fixLoggedDeposits(was, ctx) {
    const reports = restoreReportBuys(was.transactions, was.contributions), book = reports === (was.transactions || reports) ? was : { ...was, transactions: reports };
    const wrong = c => isLogged(c) && !c.atCost;
    if (!ctx.rates || !(book.contributions || []).some(isLogged)) return book;
    const settled = settleSaleCash(book.transactions, book.contributions, ctx.rates);
    if (!book.contributions.some(wrong) && settled.transactions === book.transactions && settled.contributions === book.contributions) return reassignDeposits(book, ctx);
    const transactions = book.transactions || [];
    const cost = pricedBuys(transactions, outsideBuys({ positions: book.positions, transactions, rates: ctx.rates, today: ctx.today }), ctx.rates);
    // A buy at a wrong price also took more sale money than it cost: that is worked out again.
    const clean = transactions.map((t, i) => t && t.type === 'buy' && t.fromSales > cost[i].shares * cost[i].price + 0.01 ? withoutSource(t) : t);
    return reassignDeposits(reviewRecords({ ...book, transactions: clean, contributions: book.contributions.filter(c => !wrong(c)) }, { fund: true }, ctx).book, ctx);
  }

  // ─── Portfolio growth chart ──────────────────────────────────────────────────
  // What the portfolio was worth on each day: the shares held THAT day x that day's
  // close x that day's exchange rate, plus cash from sales. Rules and reasons:
  // docs/superpowers/specs/2026-12-22-growth-chart-design.md.

  // One entry per listing ever held: the rows still held, its trades oldest first, and
  // the first day it is needed from (`from`).
  function growthListings(positions, transactions, today) {
    const map = new Map();
    const at = (ticker, market) => {
      const key = priceKey(market, ticker);
      if (!map.has(key)) map.set(key, { key, ticker, market, rows: [], trades: [] });
      return map.get(key);
    };
    (positions || []).forEach(p => { if (p && p.shares > 0) at(p.ticker, p.market).rows.push(p); });
    (transactions || []).forEach((t, i) => {
      if (!t || !(t.shares > 0) || (t.type !== 'buy' && t.type !== 'sell')) return;
      const day = txDay(t);
      if (day) at(t.ticker, t.market).trades.push({ t, i, day: day > today ? today : day });
    });
    // A day's buys come before its sells, whatever order they were typed in.
    const order = x => x.t.type === 'buy' ? 0 : 1;
    const out = [];
    map.forEach(l => {
      l.trades.sort((a, b) => a.day.localeCompare(b.day) || order(a) - order(b) || a.i - b.i);
      // Deleted without a sale: neither its value nor any cash is on the Dashboard.
      if (!l.rows.length && !l.trades.some(x => x.t.type === 'sell')) return;
      const entries = l.rows.map(p => p.purchaseDate || String(p.addedAt || '').slice(0, 10) || today);
      l.entry = entries.length ? entries.reduce((a, b) => a < b ? a : b) : null;
      if (l.entry > today) l.entry = today;
      const first = l.trades[0];
      // Shares held (or sold) that no buy on record accounts for.
      const unlogged = l.rows.reduce((n, p) => n + p.shares, 0) - l.trades.reduce((n, x) => n + (x.t.type === 'buy' ? x.t.shares : -x.t.shares), 0);
      // The holding's own purchase date can be corrected after its buy was logged. Not when
      // there are unlogged shares: then that date is theirs, and the buy is a later top-up.
      if (l.entry && first && first.t.type === 'buy' && unlogged < 1e-6 && (l.entry < first.day || l.trades.length === 1)) first.day = l.entry;
      l.from = first && (!l.entry || first.day < l.entry) ? first.day : l.entry;
      l.undated = !l.entry && unlogged > 1e-6;
      out.push(l);
    });
    // Sold, but bought before the app kept a log: no date is known, so count it from the
    // start. Leaving it out until the sale would show the whole amount as one day's gain.
    const start = out.reduce((a, l) => l.from < a ? l.from : a, today);
    out.forEach(l => { if (l.undated) l.from = start; });
    return out;
  }
  // What each trade really cost. A log can hold prices that are not what was paid: rand coins
  // saved without their currency (17x too much once read as dollars), prices in cents, a
  // cost the user corrected on the holding afterwards. One such buy drew a six-figure loss
  // under a card that said "in profit". Two checks, `steps` in, `steps` out:
  // 1. a price nowhere near that day's close is read in rand or in cents, if that fits;
  // 2. the buys must add up to what the holding cost plus what the sold shares cost, which is
  //    what Unrealised and Realised profit go by. If they don't, they are scaled to.
  function settleSteps(steps, listing, closeOn, native, ratesOn, transactions, positions, rates) {
    const conv = (v, from, to, day) => convertCcy(v, from, to, ratesOn(day));
    const cost = listing.rows[0] ? positionCostCcy(listing.rows[0]) : native;
    const fixed = steps.map(s => {
      const close = s.own || !(s.price > 0) || !closeOn ? 0 : closeOn(s.day);
      const off = (price, ccy) => { const v = conv(price, ccy, native, s.day); return v > 0 ? Math.abs(Math.log(v / close)) : Infinity; };
      if (!(close > 0) || off(s.price, s.ccy) <= Math.LN2) return s;
      const best = [[s.price, cost], [s.price, 'ZAR'], [s.price / 100, s.ccy]].sort((a, b) => off(...a) - off(...b))[0];
      return off(...best) <= Math.LN2 ? { ...s, price: best[0], ccy: best[1] } : s;
    });
    let sum = 0, target = 0;
    for (const p of listing.rows) target += convertCcy(p.shares * p.costBasis, positionCostCcy(p), cost, rates) || 0;
    for (const s of fixed) {
      if (s.add > 0) sum += conv(s.add * s.price, s.ccy, cost, s.day) || 0;
      if (!(s.sold > 0)) continue;
      const c = s.tx.costBasis > 0 ? s.tx.costBasis : workOutSaleCost(s.tx, transactions, positions, rates);
      if (!(c > 0)) return fixed;          // not known what these cost: nothing to add up to
      target += conv(s.sold * c / s.factor, txCcy(s.tx), cost, s.day) || 0;
    }
    const k = sum > 0 && target > 0 ? target / sum : 1;
    return Math.abs(k - 1) < 0.01 ? fixed : fixed.map(s => s.add > 0 ? { ...s, price: s.price * k } : s);
  }
  // The share count over time, worked BACKWARDS from what is held now, so the last step is
  // always today's holding: [{ day, shares, add, sold, price, ccy }]: `add`
  // shares joined, or `sold` left, at `price`.
  function growthSteps(listing, splits) {
    const held = listing.rows.reduce((n, p) => n + p.shares, 0);
    const sign = x => x.t.type === 'buy' ? 1 : -1;
    // Closes are in today's shares; a trade is in the shares of its day, unless it was
    // typed in after the split. Take whichever reading adds up to what is held now.
    const ratio = day => (splits || []).reduce((n, s) => s.status !== 'ignored' && s.day > day ? n * s.ratio : n, 1);
    const net = f => listing.trades.reduce((n, x) => n + sign(x) * x.t.shares * f(x), 0);
    // `splitDay`: put in that day's share count when it was imported. Yahoo may book the split a
    // few days later, so the week after it does not count again.
    const raw = () => 1, adjusted = x => ratio(x.t.splitDay > x.day ? localDateKey(Date.parse(x.t.splitDay + 'T12:00:00') + 7 * 864e5) : x.day);
    const eps = 1e-6 * Math.max(1, held);
    const factor = Math.abs(net(adjusted) - held) + eps < Math.abs(net(raw) - held) ? adjusted : raw;
    const steps = [];
    let shares = held;
    for (let i = listing.trades.length - 1; i >= 0; i--) {
      const x = listing.trades[i], f = factor(x), n = x.t.shares * f;
      const before = Math.max(0, shares - sign(x) * n);
      steps.push({ day: x.day, shares, add: Math.max(0, shares - before), sold: Math.max(0, before - shares), price: x.t.price / f,
        ccy: txCcy(x.t), tx: x.t, factor: f });
      shares = before;
    }
    if (shares > eps) {
      const p = listing.rows[0], sold = listing.trades.find(x => x.t.type === 'sell');
      const first = steps.length ? steps[steps.length - 1].day : null;
      const day = listing.entry || listing.from;
      steps.push({ day: first && day > first ? first : day, shares, add: shares, sold: 0, own: true,
        price: p ? p.costBasis : sold ? (sold.t.costBasis || sold.t.price) / factor(sold) : 0,
        ccy: p ? positionCostCcy(p) : sold ? txCcy(sold.t) : marketCurrency(listing.market) });
    }
    return steps.reverse();
  }
  // Forex gain or loss on what is held: what the shares cost at today's rate, less what they cost
  // at the rate on the day of each buy, in the display currency `ccy`. Only shares paid for in
  // another currency have one: a rand share gains nothing from the rand for someone who counts in
  // rand. Until 23 Dec 2026 it was measured against the dollar whatever the display currency, so
  // in rand it left out every US share and showed a loss on every South African one.
  // `dayRates`: { 'YYYY-MM-DD': units of `ccy` per dollar }. Returns { gain, days }: the days whose
  // rate is still needed; while there are any, `gain` is null rather than wrong.
  function forexGain({ positions, transactions, rates, displayCurrency, dayRates, today }) {
    const ccy = displayCurrency, now = today || localDateKey(), known = dayRates || {}, days = new Set();
    let gain = 0;
    if (!rates || !(rates[ccy] > 1e-6)) return { gain: null, days: [] };
    growthListings(positions, transactions, now).forEach(l => {
      const rows = l.rows.filter(p => positionCostCcy(p) !== ccy && p.costBasis > 0);
      if (!rows.length) return;
      const cost = positionCostCcy(rows[0]), each = rows[0].costBasis;
      // The average rate of the dollars still in these shares: a sale takes out its part.
      let held = 0, paid = 0, sum = 0;
      if (ccy !== 'USD') growthSteps(l, []).forEach(s => {
        if (s.add > 0) {
          const at = s.day >= now ? rates[ccy] : known[s.day];
          if (!(at > 0)) { days.add(s.day); return; }
          const price = convertCcy(s.price, s.ccy, cost, rates), v = s.add * (price > each / 10 && price < each * 10 ? price : each);
          held += s.add; paid += v; sum += v * at;
        } else if (s.sold > 0 && held > 0) {
          const f = Math.max(0, held - s.sold) / held;
          held *= f; paid *= f; sum *= f;
        }
      });
      const rate = ccy === 'USD' ? 1 : paid > 0 ? sum / paid : rates[ccy];
      rows.forEach(p => {
        const c = positionCostCcy(p), v = p.shares * p.costBasis;
        const then = c === 'USD' ? v : p.fxRateAtCost > 1e-6 ? v / p.fxRateAtCost : convertCcy(v, c, 'USD', rates);
        gain += (convertCcy(v, c, ccy, rates) || 0) - (then || 0) * rate;
      });
    });
    return days.size ? { gain: null, days: [...days].sort() } : { gain, days: [] };
  }
  // The rate on each of `days` out of day-sorted `bars`: that day's, or the last one before it.
  function ratesOnDays(bars, days) {
    const out = {};
    days.forEach(d => { const i = lastOnOrBefore(bars, d); if (i >= 0) out[d] = bars[i].close; });
    return out;
  }
  // Yahoo's live rates for these currencies, out of one answer: { ZAR: 17.86, ... }, units per
  // dollar, or null when it holds none. The same rate comes back as GBP=X one minute and as
  // USDGBP=X the next; GBPUSD=X would be the other way round.
  function parseLiveRates(json, codes) {
    const list = json && json.spark && json.spark.result, out = {};
    (Array.isArray(list) ? list : []).forEach(r => {
      const m = r && r.response && r.response[0] && r.response[0].meta, c = m && m.currency;
      if (codes.indexOf(c) >= 0 && (m.symbol === c + '=X' || m.symbol === 'USD' + c + '=X') && m.regularMarketPrice > 0 && isFinite(m.regularMarketPrice)) out[c] = m.regularMarketPrice;
    });
    return Object.keys(out).length ? out : null;
  }
  // Last entry of a day-sorted list on or before `day`, or -1.
  function lastOnOrBefore(list, day) {
    let lo = 0, hi = list.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].day <= day) lo = mid + 1; else hi = mid; }
    return lo - 1;
  }
  // history: { 'US:AAPL': { bars: [{ day, close }], splits } }; fx: { ZAR: [{ day, close }] },
  // units per dollar. Returns { points: [{ date, value, contributed }], basis, cash, missing, gone }.
  // basis 'deposits' = value with sale cash over the logged contributions, valued as Overall
  // Return values them. 'cost' = none are logged, or `sharesOnly` (they don't add up, see
  // recordGap): the shares alone over what was paid for them less what sales brought in. Its
  // profit needs no deposit and no answer about where a buy's money came from.
  // `freeze` (a day) adds "if you'd left it alone since": from that day on each point has
  // `frozen`, the worth of the shares and sale cash held at the end of it, and `since`, what
  // the buys and sells after it have made. `since` is counted from the trades, not from the
  // deposits: money deposited and not yet spent is not a loss on a trade.
  function growthSeries({ positions, transactions, contributions, prices, history, fx, displayCurrency, rates, today, freeze, sharesOnly }) {
    const now = today || localDateKey();
    const hist = history || {}, fxHist = fx || {}, live = prices || {};
    const deposits = (sharesOnly ? [] : contributions || []).filter(c => c && c.date && isFinite(c.amount))
      .map(c => ({ c, day: c.date > now ? now : c.date })).sort((a, b) => a.day.localeCompare(b.day));
    const listings = growthListings(positions, transactions, now);
    const none = { points: [], basis: deposits.length ? 'deposits' : 'cost', cash: 0, missing: [], gone: [] };
    if (!listings.length) return none;

    // That day's rates: the live table with the day's own close put in where there is one.
    const rateCache = new Map();
    const ratesOn = day => {
      if (day >= now || !rates) return rates || null;
      if (!rateCache.has(day)) {
        const r = { ...rates };
        Object.keys(fxHist).forEach(code => {
          const bars = fxHist[code] || [], i = lastOnOrBefore(bars, day);
          if (bars.length && i >= 0) r[code] = bars[i].close;
        });
        rateCache.set(day, r);
      }
      return rateCache.get(day);
    };
    const show = (v, ccy, day) => convertCcy(v, ccy, displayCurrency, ratesOn(day)) || 0;

    const days = new Set([now]);
    const missing = [], gone = [];      // didn't load, or Yahoo has none
    const lines = listings.map(l => {
      const h = hist[l.key], native = marketCurrency(l.market);
      let steps = growthSteps(l, h && h.splits);
      const q = live[l.key], quote = q && q.price > 0 && isFinite(q.price) ? q.price : null;
      let bars = ((h && h.bars) || []).filter(b => b.day < now);
      const back = n => localDateKey(Date.parse(now + 'T12:00:00') - n * 864e5);
      // A history that ends nowhere near the live price is not this share's (or not its unit).
      if (bars.length && quote && bars[bars.length - 1].day >= back(10) && Math.abs(Math.log(quote / bars[bars.length - 1].close)) > Math.log(3)) bars = [];
      const real = bars.length > 0;
      steps = settleSteps(steps, l, real ? day => { const i = lastOnOrBefore(bars, day); return bars[Math.max(0, i)].close; } : null,
        native, ratesOn, transactions, positions, rates);
      // One that stopped a while ago (a renamed or suspended share) runs on to the live price
      // in a straight line, instead of jumping there today.
      const stale = real && quote && bars[bars.length - 1].day < back(10);
      if (!real) {
        // No price history: a straight line through the prices that ARE known (each
        // purchase, and now). Holding it at cost made the last day jump by the whole gain.
        const known = new Map();
        steps.forEach(s => {
          const v = s.price > 0 && s.day < now ? convertCcy(s.price, s.ccy, native, ratesOn(s.day)) : null;
          if (v > 0) known.set(s.day, v);
        });
        bars = [...known].map(([day, close]) => ({ day, close })).sort((a, b) => a.day.localeCompare(b.day));
        if (steps.some(s => s.day < now)) (h && h.none ? gone : missing).push(l.key);
      }
      steps.forEach(s => days.add(s.day));
      const kept = freeze ? lastOnOrBefore(steps, freeze) : -1, frozen = kept >= 0 ? steps[kept].shares : 0;
      const from = steps.length ? steps[0].day : now;
      const end = !frozen && steps.length && steps[steps.length - 1].shares === 0 ? steps[steps.length - 1].day : now;
      if (real) bars.forEach(b => { if (b.day >= from && b.day <= end) days.add(b.day); });
      // Shares sold out have no live quote: today's own bar is the best there is.
      const lastBar = real && !stale ? h.bars[h.bars.length - 1] : bars[bars.length - 1];
      // Asked for day after day, never backwards: it walks along. Looking each day up from scratch was
      // most of the work here, and this runs again for every few prices that land.
      let bar = -1;
      const priceOn = day => {
        if (day >= now) return quote != null ? quote : lastBar ? lastBar.close : 0;
        if (!bars.length) return quote || 0;
        while (bar + 1 < bars.length && bars[bar + 1].day <= day) bar++;
        const i = bar;
        if (i < 0 || (real && !(stale && i === bars.length - 1))) return bars[Math.max(0, i)].close;
        const a = bars[i], b = bars[i + 1] || (quote != null ? { day: now, close: quote } : null);
        if (!b) return a.close;
        const t0 = Date.parse(a.day), t1 = Date.parse(b.day);
        return a.close + (b.close - a.close) * (Date.parse(day) - t0) / (t1 - t0);
      };
      return { steps, native, priceOn, frozen };
    });

    deposits.forEach(d => days.add(d.day));
    if (freeze && freeze < now) days.add(freeze);
    const start = lines.reduce((a, l) => l.steps.length && l.steps[0].day < a ? l.steps[0].day : a, now);
    const all = [...days].filter(d => d >= start).sort();

    // Sale cash only changes on a day with a trade or a withdrawal. Today's figure takes
    // everything on record, exactly as the Dashboard's Overall Return does.
    const tx = transactions || [], hasSale = deposits.length > 0 && tx.some(t => t && t.type === 'sell');
    const cashDays = new Set(!hasSale ? [] : [...tx.filter(Boolean).map(txDay), ...deposits.filter(d => d.c.amount < 0).map(d => d.day)]);
    const poolsOn = day => day >= now ? saleCashPools(tx, contributions, rates)
      : saleCashPools(tx.filter(t => t && txDay(t) <= day), (contributions || []).filter(c => c && c.date <= day), rates);

    // What was put in, by day.
    const paidIn = deposits.length ? deposits.map(d => ({ day: d.day, v: contribInDisplay(d.c, displayCurrency, rates) }))
      : lines.flatMap(l => l.steps.map(s => ({ day: s.day, v: show((s.add - s.sold) * s.price, s.ccy, s.day) })))
        .sort((a, b) => a.day.localeCompare(b.day));

    // Money into and out of shares by the trades after the freeze.
    const trades = !freeze ? [] : lines.flatMap(l => l.steps.filter(s => s.day > freeze)
      .map(s => ({ day: s.day, v: show((s.add - s.sold) * s.price, s.ccy, s.day) }))).sort((a, b) => a.day.localeCompare(b.day));
    const frozenPools = freeze && hasSale ? poolsOn(freeze) : null;

    let pools = null, paid = 0, k = 0, traded = 0, t = 0;
    const cur = lines.map(() => -1);
    const points = all.map(date => {
      if (hasSale && (!pools || cashDays.has(date) || date === now)) pools = poolsOn(date);
      const cash = pools ? saleCashTotal(pools, displayCurrency, ratesOn(date)) : 0;
      let value = 0, left = 0;
      const then = freeze && date >= freeze, r = ratesOn(date);
      lines.forEach((l, i) => {
        while (cur[i] + 1 < l.steps.length && l.steps[cur[i] + 1].day <= date) cur[i]++;
        const n = cur[i] >= 0 ? l.steps[cur[i]].shares : 0;
        if (n > 0) value += convertCcy(n * l.priceOn(date), l.native, displayCurrency, r) || 0;
        if (then && l.frozen > 0) left += convertCcy(l.frozen * l.priceOn(date), l.native, displayCurrency, r) || 0;
      });
      while (k < paidIn.length && paidIn[k].day <= date) paid += paidIn[k++].v;
      const point = { date, value: value + cash, contributed: paid };
      if (!then) return point;
      while (t < trades.length && trades[t].day <= date) traded += trades[t++].v;
      return { ...point, frozen: left + (frozenPools ? saleCashTotal(frozenPools, displayCurrency, ratesOn(date)) : 0),
        since: value - left - traded, trades: t };
    });
    return { ...none, points, missing, gone, cash: pools ? saleCashTotal(pools, displayCurrency, rates) : 0 };
  }
  // First day of a chart period ('1mo', 'ytd', ...) ending `today`; null = everything.
  function growthCutoff(range, today) {
    // From last year's closing value, so what happened on 1 January counts too.
    if (range === 'ytd') return today.slice(0, 4) - 1 + '-12-31';
    const m = { '1mo': 1, '3mo': 3, '6mo': 6, '1y': 12, '2y': 24, '5y': 60 }[range];
    if (!m) return null;
    const [y, mo, d] = today.split('-').map(Number);
    // Clamped to the month's last day: a month before 31 March is 28 February.
    const last = new Date(y, mo - m, 0).getDate();
    return localDateKey(new Date(y, mo - 1 - m, Math.min(d, last)).getTime());
  }
  // The part of the series from `cutoff` to `until` (null = its own first and last day), and
  // what was made in it: the change in value less the change in money put in. Over
  // everything that is Overall Return itself. `frozen` = the change had nothing been
  // bought or sold (growthSeries' `freeze`), or null. On basis 'cost' the percentage is of the
  // most money that was in shares at once: selling and buying again is not new money.
  function growthWindow(points, cutoff, until, basis) {
    const days = (points || []).map(p => ({ day: p.date }));
    let all = points || [];
    if (until) {
      const n = lastOnOrBefore(days, until);
      // Prices don't come every day: the last day takes the value known by then.
      all = n < 0 ? [] : all[n].date === until || n === all.length - 1 ? all.slice(0, n + 1) : [...all.slice(0, n + 1), { ...all[n], date: until }];
    }
    if (!all.length) return { points: [], profit: 0, pct: null, whole: true, frozen: null };
    const i = cutoff ? lastOnOrBefore(days.slice(0, all.length), cutoff) : -1;
    const whole = i < 0, end = all[all.length - 1];
    // Start on the cutoff itself, at the last value known by then.
    const pts = whole ? all : [{ ...all[i], date: cutoff }, ...all.slice(i + 1)];
    if (!whole && pts.length === 1 && end.date > cutoff) pts.push({ ...end });
    const a = pts[0];
    const profit = end.value - end.contributed - (whole ? 0 : a.value - a.contributed);
    const added = pts.reduce((n, p, j) => j && p.contributed > pts[j - 1].contributed ? n + p.contributed - pts[j - 1].contributed : n, 0);
    const most = basis === 'cost' ? pts.reduce((n, p) => Math.max(n, p.contributed), -Infinity) : 0;
    const base = basis === 'cost' ? (whole ? most : a.value + most - a.contributed) : whole ? end.contributed : a.value + added;
    const frozen = a.frozen == null || end.frozen == null ? null
      : { value: end.frozen, change: end.frozen - a.frozen, pct: a.frozen > 0 ? (end.frozen / a.frozen - 1) * 100 : null };
    return { points: pts, profit, pct: base > 0 ? profit / base * 100 : null, whole, frozen };
  }

  // Units of `code` per dollar on `day`, from a Yahoo daily chart of "ZAR=X": the last
  // close on or before that day (a Sunday takes Friday's). Null unless it is that pair.
  function fxRateOnDay(json, day, code) {
    const r = json?.chart?.result?.[0];
    const ts = r?.timestamp, close = r?.indicators?.quote?.[0]?.close;
    if (!Array.isArray(ts) || !Array.isArray(close) || (r.meta && r.meta.currency && r.meta.currency !== code)) return null;
    let rate = null;
    for (let i = 0; i < ts.length; i++) {
      // FX days start at midnight London time, 23:00 UTC in summer: shift before naming one.
      const d = new Date((ts[i] + 3 * 3600) * 1000).toISOString().slice(0, 10);
      if (d <= day && close[i] > 0) rate = close[i];
    }
    return rate;
  }

  // Deposits still waiting for the rate of the day they were made: a foreign amount,
  // no landed-dollar figure, no rate stored, dated before today.
  function contributionsNeedingRate(contributions, today) {
    const now = today || localDateKey();
    return (contributions || []).filter(c => c && c.currency && c.currency !== 'USD'
      && !(c.usdLanded > 0) && !(c.fxRateAtContrib > 0) && c.date && c.date < now);
  }

  // Apply reviewed crypto trades (the Luno screenshot import) to the positions
  // list. Pure: returns { positions, transactions, counts } for the caller to
  // store. Each trade: { id, coin, side: 'buy'|'sell'|'fee', date, qty, fee, coins,
  // price, feeCash? } -- `coins` is the net wallet change (bought minus the coin
  // fee, sold plus it), `price` is per coin in ctx.currency (default ZAR), and
  // `feeCash` is a fee taken in that currency instead (noted, changes no coins).
  //   * buy: adds `coins` at `price`. The coin fee is OUT of the cost basis, the
  //     way broker fees already are everywhere else (rule #3): the holding ends up
  //     with what the wallet holds, each coin costed at the trade price. A new coin
  //     books costCurrency ZAR exactly as addPosition does; an existing one goes
  //     through mergeTopUp, converting at the TRADE DAY's rate (ctx.fxOn) when the
  //     holding's cost is in another currency.
  //   * sell: removes `coins`; the average cost per coin is unchanged. A sell
  //     larger than the holding is skipped, never clamped -- the review stops that.
  //   * fee: a coin fee whose trade wasn't imported; removes `coins`, costs nothing.
  // Closing threshold is RELATIVE (a millionth of the holding): sellPosition's
  // absolute 0.0001 would delete a whole 0.00005 BTC position on a partial sale.
  // ctx: { rates, fxOn: { 'YYYY-MM-DD': units of currency per USD }, today,
  //        nowIso, uid, names: { BTC: 'Bitcoin' }, currency, source }
  function applyCryptoTrades(positions, trades, ctx) {
    const c = ctx || {};
    const ccy = c.currency || 'ZAR';
    const rates = c.rates || null;
    const fxOn = c.fxOn || {};
    const today = c.today || localDateKey();
    const nowIso = c.nowIso || new Date().toISOString();
    const mkId = typeof c.uid === 'function' ? c.uid : (() => Math.random().toString(36).slice(2, 11));
    const names = c.names || {};
    const source = c.source || 'luno';
    const label = source === 'luno' ? 'Luno' : source;
    const next = (positions || []).slice();
    const transactions = [];
    const counts = { buys: 0, sells: 0, fees: 0, added: 0, skipped: 0 };
    const qtyStr = n => (+n).toFixed(8).replace(/\.?0+$/, '');
    const sorted = (trades || []).map((t, i) => ({ t, i }))
      .sort((a, b) => String(a.t.date || '').localeCompare(String(b.t.date || '')) || a.i - b.i)
      .map(x => x.t);
    for (const t of sorted) {
      const coin = String((t && t.coin) || '').toUpperCase();
      const coins = Number(t && t.coins);
      const price = Number(t && t.price);
      const fee = Number(t && t.fee) > 0 ? Number(t.fee) : 0;
      // A fee taken in rand (a sell order's) changes no coins; it is only noted.
      const feeCash = Number(t && t.feeCash) > 0 ? Number(t.feeCash) : 0;
      const feeNote = [fee ? 'fee ' + qtyStr(fee) + ' ' + coin : '', feeCash ? 'fee ' + feeCash.toFixed(2) + ' ' + ccy : '']
        .filter(Boolean).join(', ');
      const date = (t && t.date) || today;
      if (!coin || !(coins > 0) || !isFinite(coins)) { counts.skipped++; continue; }
      const idx = next.findIndex(p => p && p.market === 'CRYPTO' && String(p.ticker).toUpperCase() === coin);
      const rateOn = fxOn[date] != null ? fxOn[date] : (rates && rates[ccy]) || null;
      const tx = { id: mkId(), ticker: coin, market: 'CRYPTO', currency: ccy, date, createdAt: nowIso, source };
      if (t.id) tx.ref = t.id;
      if (t.side === 'buy') {
        if (!(price > 0)) { counts.skipped++; continue; }
        if (idx >= 0) {
          const ex = next[idx];
          const dayRates = rateOn ? Object.assign({ USD: 1 }, rates || {}, { [ccy]: rateOn }) : rates;
          const m = mergeTopUp(ex, coins, price, ccy, rateOn, dayRates);
          next[idx] = { ...ex, shares: m.shares, costBasis: m.costBasis, fxRateAtCost: m.fxRateAtCost };
          tx.boughtInto = boughtRecord(ex, next[idx], coins, ccy);
        } else {
          next.push({
            id: mkId(), ticker: coin, market: 'CRYPTO', name: names[coin] || null,
            shares: coins, costBasis: price,
            costCurrency: ccy !== marketCurrency('CRYPTO') ? ccy : undefined,
            notes: '', addedAt: nowIso, purchaseDate: date,
            fxRateAtCost: rateOn, fxBase: 'USD'
          });
          tx.boughtInto = boughtRecord(null, next[next.length - 1]);
          counts.added++;
        }
        transactions.push(Object.assign(tx, { type: 'buy', shares: coins, price,
          notes: feeNote ? label + ' - ' + feeNote + ' (not in cost)' : label }));
        counts.buys++;
        continue;
      }
      if (t.side !== 'sell' && t.side !== 'fee') { counts.skipped++; continue; }
      if (idx < 0) { counts.skipped++; continue; }
      const ex = next[idx];
      if (coins > ex.shares * (1 + 1e-6) + 1e-12) { counts.skipped++; continue; }
      const remaining = ex.shares - coins;
      const soldOut = remaining <= Math.max(1e-12, ex.shares * 1e-6);
      if (soldOut) next.splice(idx, 1);
      else next[idx] = { ...ex, shares: remaining };
      Object.assign(tx, { soldFrom: ex, removed: soldOut ? ex.shares : coins });   // see undoSale
      if (t.side === 'sell') {
        const sold = Number(t.qty) > 0 ? Number(t.qty) : coins;
        const saleRates = rateOn ? Object.assign({ USD: 1 }, rates || {}, { [ccy]: rateOn }) : rates;
        const cost = convertCcy(ex.costBasis, positionCostCcy(ex), ccy, saleRates);
        if (cost > 0) tx.costBasis = cost;
        transactions.push(Object.assign(tx, { type: 'sell', shares: sold, price: price > 0 ? price : 0,
          notes: feeNote ? label + ' - ' + feeNote : label }));
        counts.sells++;
      } else {
        transactions.push(Object.assign(tx, { type: 'fee', shares: coins, price: 0, notes: label + ' trading fee' }));
        counts.fees++;
      }
    }
    return { positions: next, transactions, counts };
  }

  // ─── Yahoo chart parsers (pure, client-only) ─────────────────────────────────
  // Normalize Yahoo's v8 chart payloads into the app's quote shape. Pure given the
  // core helpers above (MARKET_CURRENCY, centDivisor, SESSIONS); the worker keeps
  // its own tiny inline parse, so these are client-only. deriveIntradayExt takes an
  // optional `now` (ms) so its pre/post-session classification is testable.
  function buildDailyBars(result, divisor) {
    const ts = Array.isArray(result?.timestamp) ? result.timestamp : [];
    const closes = result?.indicators?.quote?.[0]?.close || [];
    const bars = [];
    for (let i = 0; i < closes.length; i++) {
      const c = closes[i];
      if (typeof c !== 'number' || !isFinite(c) || c <= 0) continue;
      const tsec = ts[i];
      bars.push({ t: typeof tsec === 'number' ? tsec * 1000 : null, p: c / divisor });
    }
    return bars;
  }
  // The market-local calendar day (YYYY-MM-DD) a timestamp falls on. This is what
  // makes "today" mean each market's OWN trading day — a US bar is dated in New
  // York, a JSE bar in Johannesburg — instead of the viewer's wall clock. Without
  // this, a South-African user (UTC+2) judging a US stock's "yesterday" by their
  // local midnight gets the day boundary wrong and the previous close drifts a
  // session, which is exactly the "USA/SA days confused" symptom.
  function marketDayKey(ms, market) {
    const tz = (SESSIONS[market] || SESSIONS.US).tz;
    try {
      return zoneReader('day', tz).format(new Date(ms));
    } catch (_e) { return null; }
  }
  // How many WEEKDAYS lie strictly between two market-local day keys (YYYY-MM-DD)?
  // 0 means the two days are adjacent trading days as far as the clock can tell —
  // Fri -> Mon is 0, because a weekend is not a missing session. Mon -> Wed is 1.
  //
  // This is how deriveDayMove notices that the bar it chose as the previous close
  // is not the session immediately before the one being priced. There is no holiday
  // calendar here (the same acknowledged limitation as marketOpen), so a public
  // holiday also reads as a gap — which is fine, because the caller only uses a
  // non-zero result to go and ASK Yahoo, and on a holiday Yahoo's answer agrees with
  // the bar. Both keys are already market-local calendar days, so they are parsed at
  // UTC noon: no DST shift can move a date across midnight from there.
  function weekdaysBetween(fromDay, toDay) {
    if (typeof fromDay !== 'string' || typeof toDay !== 'string') return 0;
    const a = Date.parse(fromDay + 'T12:00:00Z');
    const b = Date.parse(toDay + 'T12:00:00Z');
    if (!isFinite(a) || !isFinite(b) || !(b > a)) return 0;
    const DAY = 86400000;
    // A span this wide is a degenerate input (a quote months behind), not a gap to
    // measure. Answer "definitely not adjacent" without walking thousands of days.
    if (b - a > 40 * DAY) return 99;
    let n = 0;
    for (let t = a + DAY; t < b; t += DAY) {
      const wd = new Date(t).getUTCDay();
      if (wd !== 0 && wd !== 6) n++;
    }
    return n;
  }
  // Is the feed's own last REGULAR-hours print NEWER than the newest daily bar?
  // Yahoo's daily series can lag its own tape: the bar for a completed session
  // arrives late, or arrives with a null close (which buildDailyBars drops). The
  // last daily bar is then NOT "the last completed regular close" — it is the one
  // BEFORE it — while meta.regularMarketPrice already carries the right number.
  // Returns the market-local day that tick belongs to, or null when the series is
  // level with the tape (the normal case, and a no-op for every caller).
  //
  // The regular-HOURS test is load-bearing, not decoration. meta.regularMarketTime
  // is the last TRADED print, so during US pre/post it is an EXTENDED-hours tick on
  // a day the daily series legitimately has no bar for yet. Believing it there is
  // precisely the defect deriveDayMove exists to prevent (Oracle read +11.18%
  // against Yahoo's +9.00%), so a tick outside the regular hours never qualifies.
  // Markets with no extended session (JSE/TFSA/LSE/ASX/EU) have regOpen/regClose
  // spanning their whole window — see SESSIONS — so their close print qualifies.
  // New York closes with an auction too: the NYSE's lands at 16:02-16:03 (measured 2026-12-23),
  // so ten minutes past the bell still counts as that session's close.
  const CLOSING_PRINT_MINS = 10;
  function regularTickAfterBars(bars, lastTickMs, market) {
    if (!Array.isArray(bars) || !bars.length) return null;
    if (typeof lastTickMs !== 'number' || !isFinite(lastTickMs)) return null;
    const lastBar = bars[bars.length - 1];
    if (!lastBar || lastBar.t == null) return null;
    const barDay = marketDayKey(lastBar.t, market);
    const tickDay = marketDayKey(lastTickMs, market);
    // Both are YYYY-MM-DD, so a string compare IS a date compare.
    if (barDay == null || tickDay == null || !(tickDay > barDay)) return null;
    const s = SESSIONS[market] || SESSIONS.US;
    try {
      const { mins } = localWeekdayMins(s.tz, lastTickMs);
      const regOpen = typeof s.regOpen === 'number' ? s.regOpen : s.open;
      const regClose = typeof s.regClose === 'number' ? s.regClose : s.close;
      // No pre/post tier -> a print AFTER the nominal close is that session's closing
      // auction, never extended hours, so there is no upper bound to apply. SESSIONS'
      // close is a few minutes short of the real last print: measured 2026-12-21, the
      // LSE's landed 16:36-16:50 (close 16:35) and Xetra/Paris/Amsterdam's 17:37-17:39
      // (close 17:35). Every one was refused as "extended hours", so with that day's
      // bar still null the whole session was dropped until the next open.
      if (!hasExtendedSession(market)) return mins >= regOpen ? tickDay : null;
      return (mins >= regOpen && mins <= regClose + CLOSING_PRINT_MINS) ? tickDay : null;
    } catch (_e) { return null; } // Intl failure → keep the bar, the cautious side
  }
  // Yahoo's OWN previous close for the session meta.regularMarketPrice belongs to, in
  // the bars' units, or null. The evidence deriveDayMove uses to repair a hole in the
  // daily series, so it must be read from fields Yahoo really sends: measured
  // 2026-12-22, NO daily (range=5d) chart response in any market carries
  // regularMarketPreviousClose or previousClose any more. Reading only those two left
  // the repair permanently disarmed, and the whole SA/TFSA book printed Monday's and
  // Tuesday's moves added together (Naspers +4.84% for a true -0.77%).
  //
  // What every response does carry is the day's change:
  //   regularMarketChangePercent - about regularMarketPrice's own session, but rounded
  //                                to 3 decimals, so its close is a cent or so off;
  //   fulldayPrice - fulldayChange - the same close EXACTLY (70744 + 550 = 71294), but
  //                                it follows the extended/overnight price in the US,
  //                                so it may roll to another session first.
  // So the percentage decides WHICH close and fullday supplies the exact figure when
  // the two agree. chartPreviousClose is deliberately absent: on range=5d it is the
  // close before the chart's FIRST bar, five sessions back. CRYPTO never uses the
  // change: Yahoo's is a rolling 24h one there, not a session's.
  function yahooPreviousClose(meta, market, divisor = 1) {
    if (!meta) return null;
    const num = v => typeof v === 'number' && isFinite(v);
    const out = v => (num(v) && v > 0 ? v / divisor : null);
    const explicit = meta.regularMarketPreviousClose != null ? meta.regularMarketPreviousClose : meta.previousClose;
    if (explicit != null) return out(explicit);
    if (market === 'CRYPTO') return null;
    const price = meta.regularMarketPrice, pct = meta.regularMarketChangePercent;
    if (!num(price) || !(price > 0)) return null;
    const full = num(meta.fulldayPrice) && num(meta.fulldayChange) ? meta.fulldayPrice - meta.fulldayChange : null;
    if (num(pct) && pct > -100) {
      const implied = price / (1 + pct / 100);
      return out(full != null && Math.abs(full - implied) <= implied * 5e-4 ? full : implied);
    }
    return meta.fulldayPrice === price ? out(full) : null;
  }
  // Yahoo's regularMarketPreviousClose is often stale, in the wrong unit, or
  // missing — which produces an inflated %-change. Derive it from the daily bars
  // instead, anchored to the market's OWN trading day: the last bar is the current
  // session (today's partial/closed bar, or the last completed session when the
  // market is shut), so the previous close is the most recent bar that lands on an
  // EARLIER market-local day. We deliberately key off the day, not price-equality
  // to the live tick — a <1% "flat" day (routine for ETFs/large caps) used to make
  // the old equals-live guard skip the real previous close and reach a session too
  // far back, doubling the reported "today" move.
  // The ratio guard (0.01x–100x) only rejects unit mismatches (cents vs dollars),
  // never real moves, so genuine flash crashes/halts still pass through.
  function derivePrevClose(bars, livePrice, fallback, market) {
    if (!Array.isArray(bars) || bars.length < 2 || !(livePrice > 0)) return fallback;
    const lastBar = bars[bars.length - 1];
    const curDay = lastBar.t != null ? marketDayKey(lastBar.t, market) : null;
    let candidate = null;
    for (let i = bars.length - 2; i >= 0; i--) {
      const b = bars[i];
      // Skip any bar sharing the current session's market-local day; the first
      // earlier-day bar carries the genuine previous close.
      if (curDay != null && b.t != null && marketDayKey(b.t, market) === curDay) continue;
      candidate = b.p;
      break;
    }
    if (candidate == null) candidate = bars[bars.length - 2].p;
    if (!(candidate > 0) || !isFinite(candidate)) return fallback;
    const ratio = candidate / livePrice;
    if (ratio > 0.01 && ratio < 100) return candidate;
    return fallback;
  }
  // The day move, with `price` and `prevClose` guaranteed to bracket ONE regular
  // session — the market's own open→close (or open→live while it trades). This is
  // the whole fix for "Oracle reads +11% when Yahoo says +9%".
  //
  // derivePrevClose above assumes the LAST bar is the session `price` belongs to.
  // That assumption breaks in one direction each way, and both were shipping:
  //   - Before a market's open, Yahoo's daily chart has no bar for today, so the
  //     last bar is YESTERDAY's and the loop skips to the close from TWO sessions
  //     back. Pair that with a price spliced from the pre-market and the chip
  //     reported yesterday's whole move PLUS today's pre-market move.
  //   - Just after an open, Yahoo may not have printed today's bar yet, so a live
  //     price gets measured against the wrong session's close.
  // Resolving the session FIRST and picking the previous close relative to it
  // closes both. Returns { price, prevClose, sessionDay }; sessionDay is the
  // market-local day `price` belongs to, which is what the Dashboard's "Today"
  // gate already keys on.
  function deriveDayMove(bars, livePrice, fallback, market, opts = {}) {
    const now = opts.now != null ? opts.now : Date.now();
    const lastTick = opts.lastTick;
    // prevCloseSource is diagnostic only — 'bars' | 'meta' | 'fallback' — so the
    // tests can tell a repaired anchor from an unrepaired one that happens to agree.
    // Deliberately NOT copied onto the quote: nothing renders it, and the stored
    // quote shape is load-bearing for the price cache.
    const out = { price: livePrice, prevClose: fallback, sessionDay: null, prevCloseSource: 'fallback' };
    if (!Array.isArray(bars) || !bars.length || !(livePrice > 0)) return out;
    const todayKey = marketDayKey(now, market);
    const lastBar = bars[bars.length - 1];
    const lastDay = lastBar.t != null ? marketDayKey(lastBar.t, market) : null;
    // "Did the feed print a tick on `day`?" Unknown answers NO on purpose: the
    // branch it guards claims `price` is TODAY's live price, and asserting that
    // without evidence is the risky direction — it would measure a stale price
    // against the wrong session. Real Yahoo quotes always carry
    // regularMarketTime, so only degenerate responses take the cautious path.
    const tickedOn = (tickMs, day) => {
      if (typeof tickMs !== 'number' || !isFinite(tickMs) || day == null) return false;
      return marketDayKey(tickMs, market) === day;
    };
    // Is the last bar recent enough to BE the previous session? A 5d chart's last
    // bar is at most a long weekend old; anything older means the series itself is
    // stale (illiquid or delisted symbol, a cached proxy response), and treating
    // an ancient close as "yesterday" would silently report a 0% day.
    // 6 days, not 5: bars are stamped at the session OPEN, so after a 4-day
    // closure (JSE/LSE Easter Thu -> Tue, UK Christmas 2027 Fri -> Wed) the last
    // bar is already 5 days + minutes old at the bell. At 5 the Easter Tuesday
    // move was measured against Wednesday's close (+3.92% for a true +1.92%).
    const LAST_BAR_MAX_AGE_MS = 6 * 86400 * 1000;
    const lastBarRecent = lastBar.t != null && (now - lastBar.t) < LAST_BAR_MAX_AGE_MS;
    // Most recent bar landing on a market-local day EARLIER than `day`. Returns
    // the bar's own day alongside its close: which SESSION the previous close came
    // from is what the adjacency check below needs, and it is not recoverable from
    // the number afterwards.
    const closeBefore = (day, stopIdx) => {
      for (let i = stopIdx; i >= 0; i--) {
        const b = bars[i];
        if (day != null && b.t != null && marketDayKey(b.t, market) === day) continue;
        return { p: b.p, day: b.t != null ? marketDayKey(b.t, market) : null };
      }
      return null;
    };
    let picked = null;
    // Has the feed printed a regular close for a session the daily series hasn't
    // caught up with? (null in the normal case — see regularTickAfterBars.)
    const aheadDay = regularTickAfterBars(bars, lastTick, market);
    if (lastDay != null && todayKey != null && lastDay === todayKey) {
      // Today's session is on the chart — `price` belongs to it.
      out.sessionDay = todayKey;
      picked = closeBefore(lastDay, bars.length - 2);
    } else if (lastBarRecent && aheadDay != null) {
      // The daily series lags its own tape, so `price` is the close of `aheadDay`
      // and the last bar IS that session's previous close. BEFORE A MARKET'S OPEN
      // this is the only branch that can fire — the one below is gated on
      // regularSessionStartedToday, which is false until the bell — and without it
      // both `price` and `prevClose` slid back a session together, which is what
      // left the whole SA book short yesterday's move at 07:53 SAST. No holiday
      // guard is needed here: a holiday produces no regular-hours tick at all.
      out.sessionDay = aheadDay;
      picked = { p: lastBar.p, day: lastDay };
    } else if (lastBarRecent && regularSessionStartedToday(market, now) && tickedOn(lastTick, todayKey)) {
      // The regular session has opened today but Yahoo hasn't printed its daily
      // bar yet: `price` is today's live price, so the last bar IS the previous
      // close. (Without this the previous close lands a session too far back.)
      // `tickedOn` is what keeps market HOLIDAYS out of this branch — the clock
      // says the session opened, but nothing traded, so there is no "today" to
      // measure and the last completed session's move is the honest reading.
      out.sessionDay = todayKey;
      picked = { p: lastBar.p, day: lastDay };
    } else {
      // Market shut / not yet open: `price` is the last completed session's close,
      // and the move to show is that session's own — Yahoo shows the same.
      out.sessionDay = lastDay;
      picked = closeBefore(lastDay, bars.length - 2);
    }
    let candidate = picked ? picked.p : null;
    // ─── Is that bar the session immediately BEFORE out.sessionDay? ──────────
    // Every branch above picks the most recent bar on an EARLIER day and trusts it
    // to be the previous session. A hole in the series breaks that silently: Yahoo's
    // daily feed lags its own tape, so the bar for a finished session can arrive
    // late or arrive with a null close that buildDailyBars drops (the same defect
    // regularTickAfterBars was added for — but that only catches a hole at the TAIL,
    // where the newest bar is behind the tape). A hole one session BACK reaches past
    // it and the reported day move becomes yesterday's move compounded with today's.
    //
    // Measured on the real kernel (Naspers, 10:07 SAST, JSE open): the true +1.19%
    // printed as +4.17%, i.e. Tuesday's +2.94% folded into Wednesday's figure. It is
    // invisible downstream by construction — out.sessionDay is still today, so
    // quoteSessionState reads 'live', the row prints the number with no caption and
    // it counts in "N of M". Every gate in the app validates which session the PRICE
    // came from; none validated which session the PREV CLOSE came from.
    //
    // weekdaysBetween is the detector, and Yahoo's own previous close — sitting
    // unused in the same payload — is the repair. Both halves are needed, and the
    // ORDER matters: meta is consulted ONLY when the calendar says a trading day is
    // missing, so a stale meta (the documented reason derivePrevClose distrusts it)
    // can never hijack a healthy series. On a genuine market holiday the gap is also
    // non-zero, but meta then EQUALS the candidate — the last real session — so
    // nothing changes and no holiday calendar is needed.
    // Meta's previous close describes the session of meta's own TICK. When that is not
    // the session being priced it is the wrong close, so it may not repair anything.
    const metaPrev = opts.metaPrevClose;
    const tickKnown = typeof lastTick === 'number' && isFinite(lastTick);
    if (candidate != null && picked.day != null && out.sessionDay != null
        && typeof metaPrev === 'number' && isFinite(metaPrev) && metaPrev > 0
        && weekdaysBetween(picked.day, out.sessionDay) > 0
        && (!tickKnown || tickedOn(lastTick, out.sessionDay))
        // Unit-mismatch guard, and it must be TIGHTER than the 0.01x-100x band the
        // candidate is held to: a ZAc/ZAR divisor flip lands meta at ~98.8x the live
        // price, which slips under 100x and would print a -98.99% day. The bars are
        // in the right unit by construction (they share the divisor with `price`),
        // so they are the reference a meta value has to agree with. plausiblePriceMove
        // is the same 20x kernel guardQuote uses for exactly this failure.
        && plausiblePriceMove(candidate, metaPrev) && plausiblePriceMove(livePrice, metaPrev)
        // Agreement means the series has no hole after all — a holiday, or a bar
        // whose day key we could not read. Leave the bars in charge. (The tolerance
        // covers a close recovered from Yahoo's 3-decimal percentage.)
        && Math.abs(metaPrev - candidate) > Math.abs(candidate) * 2e-5) {
      candidate = metaPrev;
      out.prevCloseSource = 'meta';
    }
    // No earlier-day bar anywhere → the caller's fallback (Yahoo's own
    // chartPreviousClose) wins. Deliberately NOT the adjacent bar: on an intraday
    // chart every bar shares one day, so "the bar before" is the previous MINUTE
    // and the day move would collapse to ~0.00%.
    if (candidate == null || !(candidate > 0) || !isFinite(candidate)) return out;
    // Same unit-mismatch guard as derivePrevClose (cents vs dollars); real moves,
    // including flash crashes and halts, pass through untouched.
    const ratio = candidate / livePrice;
    if (ratio > 0.01 && ratio < 100) {
      out.prevClose = candidate;
      if (out.prevCloseSource !== 'meta') out.prevCloseSource = 'bars';
    } else {
      out.prevCloseSource = 'fallback';   // guard rejected it; `fallback` still stands
    }
    return out;
  }
  // ─── Live-quote plausibility guard (merge path) ─────────────────────────────
  // Yahoo intermittently reports an unexpected meta.currency for a pence/cents
  // listing; centDivisor then returns 1 and the whole quote arrives ~100x off
  // (price AND prevClose share the divisor, so the quote is internally
  // consistent — only comparison against the last accepted quote can catch it).
  // guardQuote gates such a jump at the store-merge seam: the bogus quote is
  // held back (the last good one keeps rendering, with the contested level
  // recorded as `suspect`) until a later fetch confirms the new level for at
  // least QUOTE_CONFIRM_MS — a real split/consolidation persists and is
  // accepted within minutes, a one-poll glitch never renders at all. The value
  // math (valuePositionInCostCcy) stays clamp-free by design; see
  // backend/test/quote-guard.test.mjs.
  const QUOTE_JUMP_MAX_RATIO = 20;        // > this vs last accepted price = implausible
  const QUOTE_CONFIRM_RATIO = 2;          // a repeat within this of the suspect level confirms it
  const QUOTE_CONFIRM_MS = 5 * 60 * 1000; // suspect must persist this long to be believed
  const QUOTE_GUARD_STALE_MS = 3 * 24 * 3600 * 1000; // don't second-guess moves across a long gap
  function plausiblePriceMove(prevPrice, nextPrice) {
    if (!(prevPrice > 0) || !(nextPrice > 0) || !isFinite(prevPrice) || !isFinite(nextPrice)) return true;
    const r = nextPrice / prevPrice;
    return r < QUOTE_JUMP_MAX_RATIO && r > 1 / QUOTE_JUMP_MAX_RATIO;
  }
  function guardQuote(prev, next, nowMs) {
    if (!next || typeof next.price !== 'number' || !isFinite(next.price) || next.price <= 0) return { quote: next, rejected: false };
    if (!prev || typeof prev.price !== 'number' || !isFinite(prev.price) || prev.price <= 0) return { quote: next, rejected: false };
    const now = nowMs != null ? nowMs : Date.now();
    if (!prev.fetchedAt || now - prev.fetchedAt > QUOTE_GUARD_STALE_MS) return { quote: next, rejected: false };
    if (plausiblePriceMove(prev.price, next.price)) return { quote: next, rejected: false };
    const s = prev.suspect;
    const matchesSuspect = !!(s && isFinite(s.price) && s.price > 0 &&
      next.price / s.price < QUOTE_CONFIRM_RATIO && next.price / s.price > 1 / QUOTE_CONFIRM_RATIO);
    if (matchesSuspect && now - s.at >= QUOTE_CONFIRM_MS) return { quote: next, rejected: false };
    // Keep the original sighting time while the same level keeps arriving so
    // the confirmation clock runs from first sight, not the latest poll.
    const suspect = matchesSuspect ? s : { price: next.price, at: now };
    return { quote: Object.assign({}, prev, { suspect }), rejected: true };
  }
  // Resolve an intraday chart result's own pre/regular/post windows.
  //
  // Anchored to meta.tradingPeriods — it describes the returned bars' OWN day — in
  // preference to currentTradingPeriod, which rolls to the NEXT session at exchange
  // midnight (a Saturday fetch would look for Friday's post bars inside Monday's
  // windows and find nothing). When only ctp exists, its windows are walked back a
  // day at a time until they cover the last bar (day-length shifts; a DST boundary
  // can skew that fallback by an hour, which only matters the two weekends a year
  // tradingPeriods is also absent).
  //
  // Returns null when the result carries no usable regular window.
  function resolveTradingWindows(result) {
    const meta = result?.meta;
    const ts = result?.timestamp;
    if (!meta || !Array.isArray(ts) || !ts.length) return null;
    const validPeriod = (p) => p && typeof p.start === 'number' && typeof p.end === 'number' ? p : null;
    // tradingPeriods object form: { pre: [[p]], regular: [[p]], post: [[p]] } with
    // one inner array per returned day — take the most recent day's windows.
    let pre = null, regular = null, post = null;
    const tp = meta.tradingPeriods;
    if (tp && !Array.isArray(tp) && Array.isArray(tp.regular) && tp.regular.length) {
      const lastDay = (arr) => (Array.isArray(arr) && arr.length && Array.isArray(arr[arr.length - 1]))
        ? validPeriod(arr[arr.length - 1][0]) : null;
      regular = lastDay(tp.regular);
      pre = lastDay(tp.pre);
      post = lastDay(tp.post);
    }
    if (!regular) {
      const ctp = meta.currentTradingPeriod;
      if (!ctp || !validPeriod(ctp.regular)) return null;
      pre = validPeriod(ctp.pre); regular = validPeriod(ctp.regular); post = validPeriod(ctp.post);
      const lastBar = ts[ts.length - 1];
      const DAY = 86400;
      const shift = (p) => p ? { start: p.start - DAY, end: p.end - DAY } : null;
      let guard = 0;
      while (guard++ < 5 && typeof lastBar === 'number' && lastBar < (pre ? pre.start : regular.start)) {
        pre = shift(pre); regular = shift(regular); post = shift(post);
      }
    }
    return { pre, regular, post };
  }
  // Latest non-null close inside [win.start, win.end) → { close, at } (`at` in
  // seconds, matching Yahoo's timestamps). null when the window holds no bar.
  function lastCloseInWindow(ts, closes, win) {
    if (!win || !Array.isArray(ts) || !Array.isArray(closes)) return null;
    for (let i = ts.length - 1; i >= 0; i--) {
      const c = closes[i];
      if (c == null || !isFinite(c)) continue;
      if (ts[i] < win.start || ts[i] >= win.end) continue;
      return { close: c, at: ts[i] };
    }
    return null;
  }
  // Derive the extended-hours (pre/post) quote from an intraday chart result.
  // Yahoo's chart `meta` no longer carries preMarketPrice/postMarketPrice and the
  // v7 quote endpoint that did is now blocked — so the only reliable source is the
  // intraday bars themselves (fetched with includePrePost). Two modes come out of
  // one classification:
  //  - LIVE (extLive: true): "now" is inside the pre or post window. Latest traded
  //    close in that session vs the regular close — exactly the figure Google
  //    shows as "Pre-market" / "After hours".
  //  - FINAL (extLive: false): the market is fully closed after a post session
  //    (overnight, weekend, pre-dawn before the next pre-market prints). The post
  //    session's LAST trade vs that day's close — this keeps "what happened after
  //    the close" readable the next morning instead of vanishing at the post bell.
  // Regular hours still return null (the daily change is the live figure), as do
  // symbols with no genuine ext activity (bars forward-filled at the close).
  //
  // Session windows come from resolveTradingWindows (see there for the
  // tradingPeriods-over-currentTradingPeriod anchoring rule).
  //
  // The baseline the ext move is measured against is the last close INSIDE the
  // regular window — deliberately not meta.regularMarketPrice. Yahoo's
  // `regularMarketPrice` is the last TRADED price, so during a live pre/post
  // session it is the extended-hours price itself; measuring against it compared
  // the session to itself and collapsed every ext readout to ~0.00%. The bar-
  // derived close is the real regular close, so the figure now matches what
  // Google/Yahoo label "After hours" / "Pre-market".
  //
  // A PRE session is the case the chart alone cannot answer: a range=1d intraday
  // result covers only today, whose regular window is still empty at 06:00, so the
  // baseline has to be YESTERDAY's close. Callers pass it as `opts.regularClose`
  // (in display units, i.e. divisor already applied) — that is exactly the daily
  // quote's price. meta.regularMarketPrice is the last resort, and during a live
  // ext session it is the wrong number, which is why it ranks last.
  function deriveIntradayExt(result, market, now = Date.now(), opts = {}) {
    const meta = result?.meta;
    const ts = result?.timestamp;
    const closes = result?.indicators?.quote?.[0]?.close;
    if (!meta || !Array.isArray(ts) || !Array.isArray(closes) || !ts.length) return null;
    if (typeof meta.regularMarketPrice !== 'number') return null;
    const wins = resolveTradingWindows(result);
    if (!wins || !wins.regular) return null;
    const { pre, regular, post } = wins;
    const currency = meta.currency || (MARKET_CURRENCY[market]?.code || 'USD');
    const divisor = centDivisor(market, currency);
    const regBar = lastCloseInWindow(ts, closes, regular);
    // Raw (pre-divisor) regular close, so the forward-fill comparison below stays
    // in the bars' own units. opts.regularClose arrives already divided, hence the
    // multiply back.
    const suppliedRaw = (opts.regularClose > 0 && isFinite(opts.regularClose))
      ? opts.regularClose * divisor : null;
    const nowSec = now / 1000;
    let kind = null, sess = null, live = false;
    if (post && nowSec >= post.start && nowSec < post.end) { kind = 'post'; sess = post; live = true; }
    else if (pre && nowSec >= pre.start && nowSec < pre.end) { kind = 'pre'; sess = pre; live = true; }
    else if (post && nowSec >= post.end) { kind = 'post'; sess = post; live = false; }
    else return null;
    // ─── The baseline, resolved AFTER the session is known ──────────────────
    // Which regular close an ext move is measured from depends on WHICH ext
    // session it is, so this cannot be decided before the classification above:
    //   POST → TODAY's regular close (the bars hold it: regBar).
    //   PRE  → the PREVIOUS session's close; today's regular window is still
    //          empty, so the chart's own bars cannot supply it.
    //
    // meta.regularMarketPrice used to be the last-resort fallback and it is never
    // a valid answer for either: it is the last TRADED price, so inside a live ext
    // session it IS the ext price. That measured the session against itself and
    // collapsed the chip to ~0.00% — the same family as the Oracle +11.18% trap.
    // It was not a rare path either: in PRE regBar is always null, and
    // opts.regularClose is absent whenever the daily fetch failed, which is
    // exactly when the pre-market readout was missing.
    //
    // chartPreviousClose replaces it for PRE only, where "the previous close" is
    // precisely the right number and comes from this same response in the bars'
    // own raw units. For POST there is no honest substitute for today's close, so
    // a response without it yields no reading at all.
    const prevCloseRaw = (typeof meta.chartPreviousClose === 'number' && meta.chartPreviousClose > 0)
      ? meta.chartPreviousClose : null;
    const regRaw = regBar ? regBar.close
      : (suppliedRaw != null ? suppliedRaw
      : (kind === 'pre' ? prevCloseRaw : null));
    if (!(regRaw > 0) || !isFinite(regRaw)) return null;
    // Latest non-null close inside the active extended session = the live ext
    // price. Yahoo's chart API leaves `volume` null on pre/post minute bars
    // (only the closing-auction bar carries volume), so "did it really trade
    // after hours" can't be read from volume. We infer a genuine ext session
    // from price ACTIVITY instead: a live session moves the close off the
    // regular close, whereas a symbol with no after-hours market is forward-
    // filled flat at that close.
    let raw = null;      // latest in-window close → the live ext price
    let moved = false;   // any in-window close that differs from the reg close
    let asOfSec = null;  // timestamp of that latest in-window close
    for (let i = ts.length - 1; i >= 0; i--) {
      const c = closes[i];
      if (c == null || !isFinite(c)) continue;
      if (ts[i] < sess.start || ts[i] >= sess.end) continue;
      if (raw == null) { raw = c; asOfSec = ts[i]; }
      // Relative epsilon rather than !==: when the baseline came from
      // opts.regularClose it made a divisor round-trip, so a genuinely flat
      // forward-filled bar can miss exact equality by a float ulp.
      if (Math.abs(c - regRaw) > Math.abs(regRaw) * 1e-9) moved = true;
      if (raw != null && moved) break;
    }
    if (raw == null) return null;
    // No genuine after-hours activity (every bar forward-filled at the close) →
    // nothing meaningful to show. We deliberately do NOT gate on the *size* of
    // the move: a stock trading flat (±0.01%) after hours is still real, live
    // information, and hiding small moves is exactly what made the readout appear
    // for some holdings (movers) but not others (steady names).
    if (!moved) return null;
    const extPrice = raw / divisor;
    const regularPrice = regRaw / divisor;
    if (!(regularPrice > 0) || !(extPrice > 0)) return null;
    const out = {
      extPrice,
      extChange: extPrice - regularPrice,
      extChangePct: (extPrice - regularPrice) / regularPrice * 100,
      extKind: kind,
      extLive: live,
      extAsOf: asOfSec != null ? asOfSec * 1000 : null,
      // The regular session's own close, carried out so callers get a trustworthy
      // regular price from the SAME response — this is what the day move is
      // anchored to while the market sits in pre/post (meta.regularMarketPrice
      // would be the ext price there). null when the window held no bar.
      regPrice: regBar ? regBar.close / divisor : null,
      regAsOf: regBar ? regBar.at * 1000 : null
    };
    // Only a LIVE session may assert PRE/POST; the final (session-over) reading
    // deliberately omits marketState so callers spreading this object never
    // overwrite the real market state (CLOSED) with a stale session flag.
    if (live) out.marketState = kind === 'post' ? 'POST' : 'PRE';
    return out;
  }
  // The OVERNIGHT reading (US, 21:00-04:00 ET, since 6 Dec 2026). Yahoo's chart
  // API carries no overnight bars -- measured 2026-12-11 at 03:23 ET: the 1m
  // chart with includePrePost stops at 19:59 ET, and range=5d/2d hold none either
  // -- but every chart response's meta now has `fulldayPrice`, the latest price
  // across ALL sessions, and it moved minute to minute through the night (AAPL
  // 340.40 -> 340.22 -> 340.77, NVDA -1.5% below its close) while
  // regularMarketPrice/regularMarketTime stayed on the 16:00 close.
  //
  // So: while the clock says 'overnight', fulldayPrice vs the LAST REGULAR CLOSE
  // (the caller's anchored quote.price, display units) is the overnight move, in
  // the same ext fields pre/post use, so every chip, sort and the Holdings
  // estimate pick it up unchanged. Measured from the close, like Yahoo's own
  // "Overnight" figure, so it includes any after-hours move before it.
  //   - not 'overnight' -> null (pre/post keep deriveIntradayExt; regular hours
  //     have a live day move; the 20:00-21:00 break and weekends are 'closed')
  //   - no fulldayPrice, or one that equals the close -> null (no trade to show;
  //     the after-close reading from the intraday bars stays in charge)
  //   - an implausible jump vs the close (a unit glitch) -> null
  // There is no trade timestamp, so extAsOf is the fetch time.
  function deriveOvernightExt(meta, market, regularClose, now = Date.now()) {
    if (!meta || !(regularClose > 0) || !isFinite(regularClose)) return null;
    if (marketSession(market, now).phase !== 'overnight') return null;
    const raw = meta.fulldayPrice;
    if (typeof raw !== 'number' || !isFinite(raw) || raw <= 0) return null;
    const currency = meta.currency || (MARKET_CURRENCY[market]?.code || 'USD');
    const px = raw / centDivisor(market, currency);
    if (!plausiblePriceMove(regularClose, px)) return null;
    if (Math.abs(px - regularClose) <= Math.abs(regularClose) * 1e-9) return null;
    return {
      extPrice: px,
      extChange: px - regularClose,
      extChangePct: (px - regularClose) / regularClose * 100,
      extKind: 'overnight',
      extLive: true,
      extAsOf: now
    };
  }
  // Rough portfolio effect of the extended-hours (pre/post) moves: what the
  // Holdings summary shows while the pre-market toggle is on. It is NOT a day
  // move and never feeds one -- it is the sum of exactly the per-row ext chips
  // the user is looking at, weighted by shares, so the summary and the rows
  // can never disagree.
  //
  // items: [{ shares, quote }], all in ONE market (the caller is a market tab),
  // so every amount is already in that market's quote currency (pence/cents
  // divided by deriveIntradayExt, same as q.price).
  //
  // Each reading is measured against the baseline deriveIntradayExt chose for
  // its session: PRE -> the previous close (so the estimate reads "where the book
  // would open if pre-market prices held"); POST -> TODAY's close (so it is the
  // after-hours effect ON TOP of today's move, not including it). `kind` says
  // which, and 'mixed' if the holdings disagree, so the label never claims a
  // session that only part of the figure describes.
  //
  // `priced` counts holdings with a usable price, `counted` the ones that carried
  // an ext reading: a holding with no pre-market trade contributes nothing rather
  // than a guess, and the caller shows "N of M" when that leaves some out.
  // Returns change/pct null when nothing carried a reading.
  function extMoveEstimate(items) {
    let change = 0, base = 0, counted = 0, priced = 0, anyLive = false;
    const kinds = new Set();
    for (const it of (Array.isArray(items) ? items : [])) {
      const q = it && it.quote;
      const sh = it && it.shares;
      if (!(typeof sh === 'number' && isFinite(sh) && sh > 0)) continue;
      if (!q || !(typeof q.price === 'number' && isFinite(q.price) && q.price > 0)) continue;
      priced++;
      // Same gate as the row's ext chip (extKind set, finite extChangePct).
      if (!q.extKind || typeof q.extChangePct !== 'number' || !isFinite(q.extChangePct)) continue;
      if (!(typeof q.extPrice === 'number' && isFinite(q.extPrice) && q.extPrice > 0)) continue;
      // The session's own baseline. extChange is extPrice - baseline; an older
      // stored quote without it falls back to the percentage, which is exact too.
      const ref = (typeof q.extChange === 'number' && isFinite(q.extChange))
        ? q.extPrice - q.extChange
        : q.extPrice / (1 + q.extChangePct / 100);
      if (!(ref > 0) || !isFinite(ref)) continue;
      change += sh * (q.extPrice - ref);
      base += sh * ref;
      counted++;
      kinds.add(q.extKind);
      if (q.extLive !== false) anyLive = true;
    }
    if (!counted || !(base > 0)) return { change: null, pct: null, base: 0, counted: 0, priced, kind: null, final: false };
    return {
      change, base, pct: change / base * 100, counted, priced,
      kind: kinds.size === 1 ? [...kinds][0] : 'mixed',
      // Every reading is a finished session (the overnight "after close" figure).
      final: !anyLive
    };
  }
  // Convert one Yahoo chart result into the app's normalized quote shape.
  // Returns null if the response shape is unusable so the caller can fall
  // through to the next proxy or data source.
  // `opts.now` makes the session classification testable; `opts.regularPrice`
  // lets a caller that already has a bar-derived regular price (the intraday
  // path, via deriveIntradayExt's regPrice) override meta.regularMarketPrice.
  function parseYahooQuote(result, market, opts = {}) {
    const meta = result?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') return null;
    const now = opts.now != null ? opts.now : Date.now();
    let currency = meta.currency || (MARKET_CURRENCY[market]?.code || 'USD');
    const divisor = centDivisor(market, currency);
    let price = meta.regularMarketPrice;
    // chartPreviousClose is a last resort: on range=5d it is five sessions back.
    const metaPrevRaw = yahooPreviousClose(meta, market);
    let prevClose = metaPrevRaw != null ? metaPrevRaw
      : (meta.chartPreviousClose != null ? meta.chartPreviousClose : price);
    let yearHigh = meta.fiftyTwoWeekHigh || null;
    let yearLow = meta.fiftyTwoWeekLow || null;
    let dayHigh = meta.regularMarketDayHigh || null;
    let dayLow = meta.regularMarketDayLow || null;
    const volume = meta.regularMarketVolume || null;
    if (divisor !== 1) {
      price = price / divisor;
      prevClose = prevClose / divisor;
      if (yearHigh) yearHigh = yearHigh / divisor;
      if (yearLow) yearLow = yearLow / divisor;
      if (dayHigh) dayHigh = dayHigh / divisor;
      if (dayLow) dayLow = dayLow / divisor;
    }
    // The market the user filed this symbol under is authoritative for the display
    // currency. Normalise to it so every surface (price, fundamentals, P/L, chart)
    // shows one consistent symbol instead of trusting whatever listing Yahoo
    // resolved a bare ticker to — that mismatch is what made US holdings
    // occasionally render in £/€. Falls back to Yahoo's value for unknown markets.
    currency = (MARKET_CURRENCY[market] && MARKET_CURRENCY[market].code) || currency;
    const bars = buildDailyBars(result, divisor);
    // `price` must be a REGULAR-session price before the day move is built from
    // it. meta.regularMarketPrice is the last TRADED price, so in pre/post it is
    // the extended-hours price — using it there folded after-hours movement into
    // "Today" (Oracle: +11.18% against Yahoo's +9.00%). While the market is in
    // its regular session that field is both live and genuinely regular, so it
    // stays; otherwise the last daily bar (a completed regular close) wins.
    // Callers holding a bar-derived regular price pass it in as opts.regularPrice.
    const lastTick = typeof meta.regularMarketTime === 'number' ? meta.regularMarketTime * 1000 : null;
    const lastBar = bars.length ? bars[bars.length - 1] : null;
    // The >=2-bars condition keeps one invariant: price and prevClose come from
    // the SAME source. A single-bar result (range=1d, or a sparse listing) has no
    // series to derive a previous close from, so prevClose falls back to meta —
    // and the price must then come from meta too, or the pair straddles sources.
    // ONE exception to "the last daily bar wins", and it is the whole of "the SA
    // book was a session behind before the open": when the feed's own last REGULAR
    // print is NEWER than the newest daily bar, that bar is not the last completed
    // close — meta's price is. Taking the bar there drops a whole session out of
    // every holding's value, and does it invisibly, because deriveDayMove then
    // anchors prevClose one session further back and the "At close" chip stays
    // internally consistent. plausiblePriceMove keeps a cents/rand divisor glitch
    // from riding in on this path; if it trips, the bar (same units as prevClose)
    // still wins.
    const seriesLagsTape = regularTickAfterBars(bars, lastTick, market) != null;
    const metaLeadsSeries = seriesLagsTape && lastBar != null && plausiblePriceMove(lastBar.p, price);
    if (opts.regularPrice > 0 && isFinite(opts.regularPrice)) {
      price = opts.regularPrice;
    } else if (market !== 'CRYPTO' && bars.length >= 2 && marketSession(market, now).phase !== 'open'
               && !metaLeadsSeries) {
      price = lastBar.p;
    }
    // Yahoo's OWN previous close, kept separate from the `prevClose` fallback above
    // so deriveDayMove can use it to repair a hole in the daily series (see there).
    // Two deliberate differences from that chain:
    //   - chartPreviousClose is EXCLUDED. On interval=1d&range=5d it is the close
    //     preceding the chart's FIRST bar — five sessions back — which is the wrong
    //     anchor for "the session before this one" and would repair a gap by making
    //     it worse.
    //   - it stays null when meta carries nothing, whereas the chain above ends in
    //     `price` (a 0.00% day). A repair must never be built on that.
    const metaPrevClose = metaPrevRaw != null ? metaPrevRaw / divisor : null;
    // `price` and `prevClose` are resolved together so they always bracket the
    // SAME regular session; sessionDay records which one, for the "Today" gates.
    let sessionDay = lastBar && lastBar.t != null ? marketDayKey(lastBar.t, market) : null;
    try {
      const move = deriveDayMove(bars, price, prevClose, market, { now, lastTick, metaPrevClose });
      prevClose = move.prevClose;
      if (move.sessionDay != null) sessionDay = move.sessionDay;
    } catch (_e) {}
    return {
      price,
      prevClose,
      change: price - prevClose,
      changePct: prevClose > 0 ? (price - prevClose) / prevClose * 100 : 0,
      yearHigh,
      yearLow,
      dayHigh,
      dayLow,
      volume,
      // Extended-hours (pre/post) is derived from intraday bars by the caller via
      // deriveIntradayExt — the daily chart meta carries no pre/post fields.
      extPrice: null,
      extChange: null,
      extChangePct: null,
      extKind: null,
      extLive: null,
      extAsOf: null,
      currency,
      marketState: meta.marketState || 'UNKNOWN',
      shortName: meta.shortName || meta.longName || null,
      longName: meta.longName || meta.shortName || null,
      // Upstream timestamp (in ms) of the most recent price tick. Callers use
      // this to detect stale data — fetchedAt only tracks when WE saw it, which
      // can drift far from the actual market clock when an upstream feed lags.
      regularMarketTime: typeof meta.regularMarketTime === 'number' ? meta.regularMarketTime * 1000 : null,
      sessionDay,
      fetchedAt: Date.now(),
      source: 'yahoo'
    };
  }

// Parse a possibly comma-decimalled / thousands-separated string to a number.
// Returns NaN when there's no usable numeric content.
function parseDecimal(raw) {
  if (raw == null) return NaN;
  let s = String(raw).trim();
  if (!s) return NaN;
  // Strip currency symbols / spaces / letters but keep separators and sign.
  s = s.replace(/[^0-9.,\-]/g, '');
  if (!s) return NaN;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal separator.
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    // A lone comma: decimal if it looks like one (e.g. 12,50), else thousands.
    // A zero integer part can't carry a thousands group, so "0,125" is the SA
    // decimal comma (0.125), not 125.
    const parts = s.split(',');
    if (parts.length === 2 && (parts[1].length !== 3 || /^-?0*$/.test(parts[0]))) s = parts[0] + '.' + parts[1];
    else s = s.replace(/,/g, '');
  } else if (hasDot && /^-?\d{1,3}(\.\d{3}){2,}$/.test(s)) {
    // "1.234.567": two or more dots can't be a decimal point, so they're
    // thousands groups (parseFloat stopped at the second dot and read 1.234).
    s = s.replace(/\./g, '');
  }
  const n = parseFloat(s);
  return isFinite(n) ? n : NaN;
}

// Typed amounts keep what was typed; parseDecimal reads them, once. The fields used
// to turn every comma into a dot on each keystroke, so "1,234.56" was saved as
// 1.23456. Only characters that can't be part of a number are dropped.
// (Percent boxes still use app.js's sanitizeDecimalInput: a comma there is always a
// decimal, never thousands.)
function cleanAmountInput(raw) {
  if (raw == null) return '';
  return String(raw).replace(/[^0-9.,\s]/g, '').replace(/\s+/g, ' ').replace(/^ /, '').replace(/([.,])\1+/g, '$1');
}
// What a typed amount was understood as, for the cases a reader could take another
// way; null when it is plain. "1,500" reads as 1500, but on a keypad with only a
// comma it can mean 1.500 shares, so that case also carries `alt`, the text that
// means the decimal. Anything not shaped like a number ("1.2.3") just shows its reading.
function amountInputHint(raw) {
  const s = cleanAmountInput(raw).replace(/ /g, '');
  const value = parseDecimal(s);
  if (!isFinite(value)) return null;
  if (/^\d+,\d{3}$/.test(s) && !/^0+,/.test(s)) return { value, alt: s.replace(',', '.') };
  const plain = /^\d*[.,]?\d*$/.test(s) || /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s) || /^\d{1,3}(\.\d{3})+(,\d*)?$/.test(s);
  return plain ? null : { value, alt: null };
}

// ─── Yahoo fundamentals-timeseries parser ─────────────────────────────────
// Parses query1.finance.yahoo.com/ws/fundamentals-timeseries/v1 payloads into
// the app's fundamentals shape. This endpoint (the one Yahoo's own statistics
// page uses) is NOT crumb-gated like v10 quoteSummary, so it still works
// through the CORS-proxy chain — it's the keyless fallback when
// stockanalysis.com is unreachable. Pure: safe to unit-test in Node.
//
// Payload shape (one result entry per requested type; arrays are chronological
// and may contain nulls for padded periods):
//   { timeseries: { result: [ { meta: { type: ["annualTotalRevenue"] },
//       annualTotalRevenue: [ { asOfDate: "2025-09-30", currencyCode: "USD",
//         reportedValue: { raw: 4.16e11, fmt: "416.16B" } }, ... ] } ] } }
function parseFundamentalsTimeseries(json, market) {
  const results = json?.timeseries?.result;
  if (!Array.isArray(results)) return null;
  // latest[type] = { v, asOfDate, ccy }; prevAnnual[type] = value before latest
  // (for YoY growth on annual statement items).
  const latest = {};
  const prevAnnual = {};
  for (const entry of results) {
    const type = entry?.meta?.type?.[0];
    if (!type || !Array.isArray(entry[type])) continue;
    const rows = entry[type].filter(r => r && r.reportedValue && typeof r.reportedValue.raw === 'number' && isFinite(r.reportedValue.raw));
    if (rows.length === 0) continue;
    const last = rows[rows.length - 1];
    latest[type] = { v: last.reportedValue.raw, asOfDate: last.asOfDate || null, ccy: last.currencyCode || null };
    if (rows.length > 1 && type.startsWith('annual')) prevAnnual[type] = rows[rows.length - 2].reportedValue.raw;
  }
  // The payload carries ONE currency tag per row, but the object it feeds needs
  // TWO: statements are reported in the company's reporting currency, market cap
  // is priced in the LISTING currency, and for plenty of listings those differ
  // (Naspers and Datatec trade in rand and report in dollars). Reading a single
  // "first currencyCode we met" - which is what this did - handed the statement
  // currency to the market cap, so a R570bn cap rendered as $600bn with no
  // conversion at all. Pick the reporting currency from a fixed, deterministic
  // list of STATEMENT types (never from a valuation row, and never from payload
  // order); the listing currency comes from the market, below.
  const STATEMENT_TYPES = [
    'trailingTotalRevenue', 'annualTotalRevenue',
    'trailingNetIncome', 'annualNetIncome',
    'trailingOperatingIncome', 'annualOperatingIncome',
    'trailingFreeCashFlow', 'annualFreeCashFlow',
    'trailingOperatingCashFlow', 'annualOperatingCashFlow',
    'trailingEBITDA', 'annualEBITDA',
    'trailingNormalizedEBITDA', 'annualNormalizedEBITDA',
    'annualStockholdersEquity', 'annualTotalDebt',
    'annualCurrentAssets', 'annualCurrentLiabilities',
    'trailingDilutedEPS', 'annualDilutedEPS'
  ];
  let currency = null;
  for (const t of STATEMENT_TYPES) {
    if (latest[t] && latest[t].ccy) { currency = latest[t].ccy; break; }
  }
  const L = (...types) => {
    for (const t of types) if (latest[t]) return latest[t].v;
    return null;
  };
  const growth = (type) => {
    const cur = latest[type] ? latest[type].v : null;
    const prev = prevAnnual[type];
    // Growth is meaningless off a non-positive base (sign flips) — skip it.
    if (cur == null || prev == null || !(prev > 0)) return null;
    return (cur / prev - 1) * 100;
  };
  const revenue = L('trailingTotalRevenue', 'annualTotalRevenue');
  const netIncome = L('trailingNetIncome', 'annualNetIncome');
  const equity = L('annualStockholdersEquity');
  const totalDebt = L('annualTotalDebt');
  const curAssets = L('annualCurrentAssets');
  const curLiabs = L('annualCurrentLiabilities');
  const asOfMs = (type) => {
    const d = latest[type] && latest[type].asOfDate ? Date.parse(latest[type].asOfDate) : NaN;
    return isFinite(d) ? d : null;
  };
  // A margin must divide like by like. Yahoo often answers with a TTM numerator
  // but no TTM revenue, and the old code then divided trailing net income by the
  // latest FISCAL-YEAR revenue - a silently wrong ratio (a growing company reads
  // too profitable, a shrinking one too thin). Take the basis where BOTH sides
  // exist: trailing first, then annual, else nothing.
  const margin = (trailingType, annualType) => {
    const tn = L(trailingType), tr = L('trailingTotalRevenue');
    if (tn != null && tr > 0) return tn / tr * 100;
    const an = L(annualType), ar = L('annualTotalRevenue');
    if (an != null && ar > 0) return an / ar * 100;
    return null;
  };
  const mc = (MARKET_CURRENCY[market] || MARKET_CURRENCY.US);
  const result = {
    marketCap: L('trailingMarketCap', 'quarterlyMarketCap'),
    sharesOut: L('quarterlyOrdinarySharesNumber', 'annualOrdinarySharesNumber'),
    peTrailing: L('trailingPeRatio', 'quarterlyPeRatio'),
    peForward: L('trailingForwardPeRatio', 'quarterlyForwardPeRatio'),
    pegRatio: L('trailingPegRatio', 'quarterlyPegRatio'),
    priceToBook: L('trailingPbRatio', 'quarterlyPbRatio'),
    bookValue: null,
    priceToSales: L('trailingPsRatio', 'quarterlyPsRatio'),
    eps: L('trailingDilutedEPS', 'annualDilutedEPS'),
    epsForward: null,
    beta: null,
    dividendYield: null,
    payoutRatio: null,
    profitMargin: margin('trailingNetIncome', 'annualNetIncome'),
    operatingMargin: margin('trailingOperatingIncome', 'annualOperatingIncome'),
    revenueGrowth: growth('annualTotalRevenue'),
    earningsGrowth: growth('annualNetIncome'),
    roe: (netIncome != null && equity > 0) ? netIncome / equity * 100 : null,
    roa: null,
    // Match Yahoo quoteSummary's convention: D/E reported as a percent.
    debtToEquity: (totalDebt != null && equity > 0) ? totalDebt / equity * 100 : null,
    currentRatio: (curAssets != null && curLiabs > 0) ? curAssets / curLiabs : null,
    totalCash: null,
    totalDebt: totalDebt,
    freeCashflow: L('trailingFreeCashFlow', 'annualFreeCashFlow'),
    operatingCashflow: L('trailingOperatingCashFlow', 'annualOperatingCashFlow'),
    revenue: revenue,
    ebitda: L('trailingEBITDA', 'trailingNormalizedEBITDA', 'annualEBITDA', 'annualNormalizedEBITDA'),
    // The period the TTM figures close on - a REPORTED period end, taken from a
    // statement row. quarterlyMarketCap's asOfDate (what this used to read) is a
    // valuation snapshot date, so the card captioned its P/E "Q ended <date>"
    // with a date the company never reported on.
    mostRecentQuarter: asOfMs('trailingNetIncome') || asOfMs('trailingTotalRevenue') || asOfMs('trailingDilutedEPS'),
    lastFiscalYearEnd: asOfMs('annualTotalRevenue') || asOfMs('annualNetIncome'),
    targetMean: null, targetHigh: null, targetLow: null,
    recommendation: null, analystCount: null,
    volume: null, avgVolume: null,
    yearHigh: null, yearLow: null,
    fiftyDayAvg: null, twoHundredDayAvg: null,
    earningsDate: null, earningsDateEnd: null,
    epsEst: null, revEst: null, dividendDate: null,
    sector: null, industry: null, employees: null,
    // Statement/valuation figures arrive in natural units (never pence/cents),
    // so the divisor is always 1. `currency` denominates the STATEMENT figures
    // (revenue, EBITDA, cash flow, EPS, debt) and comes from the payload's
    // statement rows; `marketCapCurrency` denominates the market cap and comes
    // from the MARKET, because a market cap is price x shares and is therefore
    // always quoted in the currency the share trades in - in major units, never
    // pence/cents (a R570bn cap is 570e9, not 57e12). The payload's own tag is
    // deliberately not trusted here: Yahoo returns rand-denominated caps on
    // USD-tagged payloads for JSE names that report in dollars.
    currency: currency || mc.code,
    marketCapCurrency: mc.code,
    divisor: 1,
    fetchedAt: Date.now(),
    source: 'yahoo-ts'
  };
  // Require a few real metrics to count as a hit — bookkeeping fields
  // (divisor, fetchedAt) and the period timestamps don't count.
  const skip = new Set(['divisor', 'fetchedAt', 'sharesOut', 'mostRecentQuarter', 'lastFiscalYearEnd']);
  const filled = Object.keys(result).filter(k => !skip.has(k) && typeof result[k] === 'number' && isFinite(result[k])).length;
  return filled >= 3 ? result : null;
}

// Fields carrying an ABSOLUTE money amount, split by which of a fundamentals
// object's two currencies denominates them. Everything not listed is a ratio, a
// percentage, a count, a date or a label - unitless, so it merges freely.
const FUND_STATEMENT_MONEY = new Set([
  'revenue', 'ebitda', 'freeCashflow', 'operatingCashflow', 'totalCash',
  'totalDebt', 'eps', 'epsForward', 'epsEst', 'revEst', 'bookValue', 'dividendRate'
]);
const FUND_CAP_MONEY = new Set(['marketCap']);
// Merge partial fundamentals from several sources (priority order: earlier
// wins per field, later sources only fill gaps). Sources cover different
// fields — stockanalysis has analyst/earnings data, the Yahoo timeseries has
// statement-derived ratios — so a merge beats first-hit-wins. Money fields are
// the exception: each source states its own reporting currency, so filling a
// gap across a currency boundary would pair (say) dollar revenue with a
// rand-tagged object and no downstream reader could tell. Those fields only
// cross when the currencies agree; an absent tag on either side counts as
// agreement (analyst-only parts carry no currency and no money).
// Returns null when nothing usable was fetched.
function mergeFundamentals(parts) {
  const real = (parts || []).filter(p => p && typeof p === 'object');
  if (real.length === 0) return null;
  if (real.length === 1) return real[0];
  // Resolve both currencies FIRST (earliest non-empty wins, the same priority
  // rule as every other field) so the compatibility test never depends on the
  // order keys happen to sit in inside a part.
  const firstCcy = (key) => { for (const p of real) { if (p[key]) return p[key]; } return null; };
  const statementCcy = firstCcy('currency');
  const capCcy = firstCcy('marketCapCurrency');
  const out = Object.assign({}, real[0]);
  for (let i = 1; i < real.length; i++) {
    const part = real[i];
    for (const k of Object.keys(part)) {
      const v = part[k];
      if (v == null) continue;
      if (!(out[k] == null || out[k] === '')) continue;
      if (FUND_STATEMENT_MONEY.has(k) && part.currency && statementCcy && part.currency !== statementCcy) continue;
      if (FUND_CAP_MONEY.has(k) && part.marketCapCurrency && capCcy && part.marketCapCurrency !== capCcy) continue;
      out[k] = v;
    }
  }
  if (statementCcy) out.currency = statementCcy;
  if (capCcy) out.marketCapCurrency = capCcy;
  out.source = real.map(p => p.source).filter(Boolean).join('+');
  return out;
}

// Yahoo currency code -> its 3-letter major-unit base ("ZAc"/"ZAX" -> ZAR,
// "GBp"/"GBX" -> GBP), falling back to the market's own currency. This is the
// unit a figure is DISPLAYED in; centDivisor owns the numeric scaling.
function baseCurrencyCode(code, market) {
  const c = (code || '').toUpperCase();
  if (c.startsWith('ZA')) return 'ZAR';
  if (c.startsWith('GB')) return 'GBP';
  if (c.startsWith('AU')) return 'AUD';
  if (c.startsWith('EU') || c === 'EUR') return 'EUR';
  if (c === 'USD' || c === 'USC') return 'USD';
  if (c.length === 3) return c;
  return (MARKET_CURRENCY[market] && MARKET_CURRENCY[market].code) || 'USD';
}
// Resolve the two currencies a fundamentals object mixes, and value its market
// cap. Pure, so no view has to do FX arithmetic inline:
//   statementCcy - what revenue / EBITDA / cash flow / EPS are denominated in
//   capCcy       - what the market cap is denominated in (the LISTING currency)
//   capNative    - the market cap as reported, in capCcy
//   capUsd       - that cap in USD, or null when no rate is available
// `rates` is the app's FX map (source units per 1 USD, USD === 1). An object
// cached before `marketCapCurrency` existed falls back to the market's own
// currency, which is exactly what that field always holds - so entries already
// sitting in the in-memory TTL cache render correctly too.
//
// `quote` (optional) lets a missing cap be worked out as shares x price: Yahoo
// stopped sending one (measured 2026-12-22) but still sends the share count.
function fundamentalsMoney(f, market, rates, quote) {
  const statementCcy = baseCurrencyCode(f && f.currency, market);
  const capCcy = baseCurrencyCode((f && f.marketCapCurrency) || null, market);
  const raw = f && f.marketCap;
  const reported = (typeof raw === 'number' && isFinite(raw) && raw > 0) ? raw : null;
  // A cap already in dollars wins, unless its share price says it is another company's.
  const px = quote && quote.price, seen = f && f.marketCapPrice;
  if (f && f.marketCapUsd > 0 && (!(px > 0) || !(seen > 0) || (px / seen > 0.7 && px / seen < 1.4))) {
    const rate = capCcy === 'USD' ? 1 : rates && rates[capCcy];
    return { statementCcy, capCcy, capNative: rate > 0 ? f.marketCapUsd * rate : null, capUsd: f.marketCapUsd, capDerived: false };
  }
  const derived = reported == null && capCcy === marketCurrency(market) ? sharesTimesPrice(f, market, statementCcy, quote) : null;
  const capNative = reported != null ? reported : derived;
  let capUsd = null;
  if (capNative != null) {
    if (capCcy === 'USD') capUsd = capNative;
    else {
      const rate = rates && rates[capCcy];
      if (typeof rate === 'number' && isFinite(rate) && rate > 0) capUsd = capNative / rate;
    }
  }
  return { statementCcy, capCcy, capNative, capUsd, capDerived: derived != null };
}
// TradingView's screener: the whole company's market cap in dollars for every listing we
// support, ADRs and second share classes included (measured 2026-12-22). It lets any site
// read it, so it needs no proxy and no Worker. Order = preference.
const CAP_EXCHANGES = { US: ['NASDAQ', 'NYSE', 'AMEX', 'CBOE', 'OTC'], JSE: ['JSE'], TFSA: ['JSE'], LSE: ['LSE'],
  ASX: ['ASX'], FRA: ['XETR', 'FWB'], PAR: ['EURONEXT'], AMS: ['EURONEXT'] };
function marketCapSymbols(ticker, market) {
  const t = String(ticker || '').trim().toUpperCase().replace(/-/g, '.');
  if (!t || !CAP_EXCHANGES[market]) return [];
  // London pads two-letter tickers with a dot: BP is "LSE:BP.".
  const names = market === 'LSE' && t.length <= 2 ? [t + '.', t] : [t];
  return CAP_EXCHANGES[market].flatMap(x => names.map(n => x + ':' + n));
}
const CAP_COLUMNS = ['market_cap_basic', 'fundamental_currency_code', 'currency', 'close'];
// -> { marketCapUsd, marketCapPrice } (price in rand/pounds, not cents/pence), or null.
function parseMarketCap(json, symbols) {
  const rows = json && Array.isArray(json.data) ? json.data : [];
  for (const sym of symbols) {
    const d = (rows.find(r => r && r.s === sym) || {}).d;
    if (!Array.isArray(d) || !(d[0] > 0) || d[1] !== 'USD') continue;
    const minor = d[2] === 'ZAC' || d[2] === 'GBX';
    return { marketCapUsd: d[0], marketCapPrice: d[3] > 0 ? (minor ? d[3] / 100 : d[3]) : null };
  }
  return null;
}
// ─── Sectors: looked up for a share, looked through for a fund ───────────────
// docs/superpowers/specs/2026-12-23-fund-sector-splits-design.md. All pure: the tables
// live in PBContent (FUND_*), the ticker lists in data.js, the requests in pb-data.
//
// TradingView's screener says what an instrument is. Its industries are finer than the
// app's sectors, so each maps to one; measured against Yahoo on 1,373 shares, 89% agree
// (95% by company size), so Yahoo's own answer is still asked for first.
const TV_INDUSTRY = (() => {
  const out = {};
  const add = (sector, list) => list.split('|').forEach(i => { out[i] = sector; });
  add('Technology', 'Computer Communications|Computer Peripherals|Computer Processing Hardware|Data Processing Services|Electronic Components|Electronic Equipment/Instruments|Electronics Distributors|Information Technology Services|Office Equipment/Supplies|Packaged Software|Semiconductors|Specialty Telecommunications|Telecommunications Equipment');
  add('Communication Services', 'Advertising/Marketing Services|Broadcasting|Cable/Satellite TV|Internet Software/Services|Major Telecommunications|Media Conglomerates|Movies/Entertainment|Publishing: Books/Magazines|Publishing: Newspapers|Wireless Telecommunications');
  add('Consumer Cyclical', 'Apparel/Footwear|Apparel/Footwear Retail|Auto Parts: OEM|Automotive Aftermarket|Casinos/Gaming|Catalog/Specialty Distribution|Department Stores|Electronics/Appliance Stores|Electronics/Appliances|Home Furnishings|Home Improvement Chains|Homebuilding|Hotels/Resorts/Cruise lines|Internet Retail|Motor Vehicles|Other Consumer Services|Other Consumer Specialties|Recreational Products|Restaurants|Specialty Stores|Textiles');
  add('Consumer Defensive', 'Agricultural Commodities/Milling|Beverages: Alcoholic|Beverages: Non-Alcoholic|Consumer Sundries|Discount Stores|Food Distributors|Food Retail|Food: Major Diversified|Food: Meat/Fish/Dairy|Food: Specialty/Candy|Household/Personal Care|Tobacco');
  add('Healthcare', 'Biotechnology|Drugstore Chains|Hospital/Nursing Management|Managed Health Care|Medical Distributors|Medical Specialties|Medical/Nursing Services|Pharmaceuticals: Generic|Pharmaceuticals: Major|Pharmaceuticals: Other|Services to the Health Industry');
  add('Financial Services', 'Finance/Rental/Leasing|Financial Conglomerates|Financial Publishing/Services|Insurance Brokers/Services|Investment Banks/Brokers|Investment Managers|Life/Health Insurance|Major Banks|Multi-Line Insurance|Property/Casualty Insurance|Regional Banks|Savings Banks|Specialty Insurance');
  add('Industrials', 'Aerospace & Defense|Air Freight/Couriers|Airlines|Building Products|Commercial Printing/Forms|Electrical Products|Electronic Production Equipment|Engineering & Construction|Environmental Services|Industrial Conglomerates|Industrial Machinery|Marine Shipping|Metal Fabrication|Miscellaneous Commercial Services|Miscellaneous Manufacturing|Other Transportation|Personnel Services|Railroads|Tools & Hardware|Trucking|Trucks/Construction/Farm Machinery|Wholesale Distributors');
  add('Energy', 'Coal|Contract Drilling|Integrated Oil|Oil & Gas Pipelines|Oil & Gas Production|Oil Refining/Marketing|Oilfield Services/Equipment');
  add('Basic Materials', 'Aluminum|Chemicals: Agricultural|Chemicals: Major Diversified|Chemicals: Specialty|Construction Materials|Containers/Packaging|Forest Products|Industrial Specialties|Other Metals/Minerals|Precious Metals|Pulp & Paper|Steel');
  add('Real Estate', 'Real Estate Development|Real Estate Investment Trusts');
  add('Utilities', 'Alternative Power Generation|Electric Utilities|Gas Distributors|Water Utilities');
  return out;
})();
// A fund that says which sector it tracks (its "focus").
const TV_FUND_FOCUS = { 'information technology': 'Technology', 'communication services': 'Communication Services', 'consumer discretionary': 'Consumer Cyclical',
  'consumer staples': 'Consumer Defensive', 'health care': 'Healthcare', 'financials': 'Financial Services', 'industrials': 'Industrials', 'energy': 'Energy',
  'materials': 'Basic Materials', 'real estate': 'Real Estate', 'utilities': 'Utilities' };
const SECTOR_COLUMNS = ['description', 'type', 'industry', 'asset_class.tr', 'category.tr', 'focus.tr'];
// -> { sector, industry, name, kind: 'stock' | 'fund' }, or null. `sector` null: found, but
// it doesn't say (a themed fund, say), so the name has to decide.
function parseSectorRow(d) {
  if (!Array.isArray(d) || !d[0]) return null;
  const [name, type, industry, asset, category, focus] = d;
  if (type !== 'fund') return type === 'stock' || type === 'dr' ? { sector: TV_INDUSTRY[industry] || null, industry: industry || null, name, kind: 'stock' } : null;
  const sector = asset === 'Fixed income' ? 'Bonds & Income' : asset === 'Commodities' ? 'Gold & Commodities'
    : asset === 'Currency' ? (/bitcoin|ether|crypto|solana|xrp/i.test(focus || '') ? 'Crypto' : 'Bonds & Income')
    : category === 'Sector' ? TV_FUND_FOCUS[String(focus || '').toLowerCase()] || null : 'ETFs & Funds';
  return { sector, industry: focus || category || null, name, kind: 'fund' };
}
// wanted: [{ key, symbols }]. -> { key: row } for every one the answer holds.
function parseSectorScan(json, wanted) {
  const rows = json && Array.isArray(json.data) ? json.data : [];
  const bySymbol = new Map(rows.map(r => [r && r.s, r && r.d]));
  const out = {};
  for (const w of wanted) {
    const hit = w.symbols.map(s => parseSectorRow(bySymbol.get(s))).find(Boolean);
    if (hit) out[w.key] = hit;
  }
  return out;
}
// The sector on Yahoo's own search result for exactly this symbol, or null.
function parseSectorSearch(json, symbol) {
  const q = ((json && json.quotes) || []).find(x => x && String(x.symbol).toUpperCase() === String(symbol).toUpperCase());
  return q && q.sector ? { sector: q.sector, industry: q.industry || null } : null;
}

// Which split a fund follows: by ticker first, then by its name. -> { id, near } or null.
// near = it follows something close to that index, not that index itself.
const _fundIndex = new WeakMap();
function matchFundSplit(ticker, market, name, tables) {
  const mk = market === 'TFSA' ? 'JSE' : market;
  let index = _fundIndex.get(tables.FUND_TICKERS);
  if (!index) {
    index = {};
    for (const m of Object.keys(tables.FUND_TICKERS)) for (const id of Object.keys(tables.FUND_TICKERS[m]))
      tables.FUND_TICKERS[m][id].split(' ').forEach(t => { if (t) index[m + ':' + t.replace('~', '')] = { id, near: t[0] === '~' }; });
    _fundIndex.set(tables.FUND_TICKERS, index);
  }
  const t = String(ticker || '').trim().toUpperCase();
  if (index[mk + ':' + t]) return index[mk + ':' + t];
  const n = String(name || '').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  if (!n || n.toUpperCase() === t || tables.FUND_NAME_SKIP.test(n)) return null;
  const rule = tables.FUND_NAME_RULES.find(r => r[0].test(n) && (!r[1] || r[1].test(n)));
  if (!rule || !rule[2]) return null;
  return { id: rule[2].replace('~', ''), near: rule[2][0] === '~' || tables.FUND_NAME_NEAR.test(n) };
}
// Percentages in the order of `sectors` -> [{ sector, weight }], largest first, one
// decimal, adding up to exactly 100.
function splitRows(w, sectors) {
  const total = (w || []).reduce((n, x) => n + (x > 0 ? x : 0), 0);
  if (!(total > 0)) return [];
  const rows = sectors.map((sector, i) => ({ sector, weight: Math.round((w[i] > 0 ? w[i] : 0) / total * 1000) / 10 }))
    .filter(r => r.weight > 0).sort((a, b) => b.weight - a.weight);
  if (rows.length) rows[0].weight = Math.round((rows[0].weight + 100 - rows.reduce((n, r) => n + r.weight, 0)) * 10) / 10;
  return rows;
}
// An index's members -> percentages in the order of `sectors`. An index weighs a company by
// the value of the shares anyone can buy, so size x free float. Two share classes of one
// company (Alphabet's GOOGL and GOOG) each carry the WHOLE company's size, so they share it.
// byPrice: the Dow weighs by share price alone. Checked against the published tables on
// 2026-12-23: S&P 500 and MSCI World within about 1 point per sector.
const INDEX_COLUMNS = ['industry', 'market_cap_basic', 'float_shares_percent_current', 'close'];
function indexSplit(json, sectors, sectorOf, byPrice) {
  const rows = ((json && json.data) || []).filter(r => r && Array.isArray(r.d) && (byPrice ? r.d[3] > 0 : r.d[1] > 0));
  if (!rows.length) return null;
  const classes = {};
  rows.forEach(r => { const k = Math.round(r.d[1]); classes[k] = (classes[k] || 0) + 1; });
  const floats = rows.map(r => r.d[2]).filter(x => x > 0).sort((a, b) => a - b);
  const typical = floats.length ? floats[floats.length >> 1] : 100;
  const sums = sectors.map(() => 0);
  let total = 0, placed = 0;
  for (const r of rows) {
    const v = byPrice ? r.d[3] : r.d[1] * (r.d[2] > 0 ? r.d[2] : typical) / 100 / classes[Math.round(r.d[1])];
    total += v;
    const i = sectors.indexOf(sectorOf(r.s) || TV_INDUSTRY[r.d[0]]);
    if (i >= 0) { sums[i] += v; placed += v; }
  }
  return { rows: rows.length, placed: placed / total, w: sums.map(x => Math.round(x / placed * 1000) / 10) };
}
// Good enough to use in place of what the app has? Nearly all members there, nearly all of
// them in a sector, and no wild jump: an index does not move a quarter of itself in a year.
function indexSplitOk(got, shipped) {
  if (!got || !shipped || got.rows < shipped.rows * 0.9 || got.rows > shipped.rows * 1.25 || got.placed < 0.97) return false;
  return got.w.reduce((n, x, i) => n + Math.abs(x - shipped.w[i]), 0) / 2 <= 25;
}
// The index lists' symbols -> the app's own listings ("NYSE:BRK.B" -> US BRK-B).
function listingFromTv(symbol) {
  const m = String(symbol || '').match(/^([A-Z]+):(.+)$/);
  if (!m) return [];
  const markets = Object.keys(CAP_EXCHANGES).filter(k => k !== 'TFSA' && CAP_EXCHANGES[k].includes(m[1]));
  const t = m[2].replace(/\.$/, '').replace(/[._\/]/g, '-');
  return markets.map(market => ({ market, ticker: t }));
}

// ─── Heat maps ───────────────────────────────────────────────────────────────
// docs/superpowers/specs/2026-12-23-heatmap-redesign-design.md. All pure: pb-data fetches,
// pb-views draws. A row is one share on the map:
//   { t, m, n, s, i, w, p, d: { '1d', '1w', ... } }
//   ticker, market, name, sector, industry, weight, price, and its % move over each period.
//
// `full`: the move at which a tile has its strongest colour. A year moves further than a day,
// so one scale for all of them would paint a year solid green and red.
const HEAT_PERIODS = [
  { key: 'ext', label: 'Pre', full: 2 },
  { key: '1d', label: '1D', full: 3 },
  { key: '1w', label: '1W', full: 6 },
  { key: '1m', label: '1M', full: 12 },
  { key: '3m', label: '3M', full: 20 },
  { key: 'ytd', label: 'YTD', full: 30 },
  { key: '1y', label: '1Y', full: 40 },
  { key: 'all', label: 'Total', full: 50 },
];
const HEAT_COLUMNS = ['change', 'Perf.W', 'Perf.1M', 'Perf.3M', 'Perf.YTD', 'Perf.Y', 'close', 'currency', 'time', 'current_session',
  'premarket_change', 'postmarket_change', 'description', 'industry', 'market_cap_basic', 'float_shares_percent_current'];
const HEAT_MOVES = ['1d', '1w', '1m', '3m', 'ytd', '1y'];
const _r2 = v => typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null;
const _minor = ccy => ccy === 'ZAC' || ccy === 'GBX' ? 100 : 1;
const heatMoves = d => HEAT_MOVES.reduce((o, k, i) => { o[k] = _r2(d[i]); return o; }, {});
// The screener's answer for one index -> { rows, day, session }, or null when it isn't good
// enough to draw. def: one of data.js's HEATMAPS. sectorOf: "NYSE:JPM" -> the app's sector.
// Weight = the share's part of the index: company size x the part that trades freely, a
// company with two share classes split over both (see indexSplit). The Dow goes by price.
// A member marked `part` in data.js lists only part of its shares there (BHP in Johannesburg),
// so its own `m` counts, scaled like the rest of the list.
function parseHeatScan(json, def, sectorOf) {
  const listed = new Map(def.constituents.map(c => [c.t, c]));
  const raw = ((json && json.data) || []).filter(r => r && Array.isArray(r.d)).map(r => {
    const at = listingFromTv(r.s).find(l => l.market === def.market);
    return at ? { s: r.s, t: at.ticker, d: r.d, cap: r.d[14] > 0 ? r.d[14] : 0, price: r.d[6] / _minor(r.d[7]) } : null;
  }).filter(r => r && r.price > 0);
  if (raw.length < def.constituents.length * 0.6) return null;
  const classes = {};
  raw.forEach(r => { const k = Math.round(r.cap); classes[k] = (classes[k] || 0) + 1; });
  const mid = list => { const l = list.filter(x => x > 0 && isFinite(x)).sort((a, b) => a - b); return l.length ? l[l.length >> 1] : 0; };
  const typical = mid(raw.map(r => r.d[15])) || 100;
  const size = r => r.cap * (r.d[15] > 0 ? r.d[15] : typical) / 100 / classes[Math.round(r.cap)];
  const own = r => listed.get(r.t) || {};
  const scale = mid(raw.filter(r => !own(r).part && own(r).m > 0).map(r => size(r) / own(r).m));
  const weight = r => def.byPrice ? r.price : own(r).part && scale ? own(r).m * scale : size(r) || (own(r).m || 0) * scale;
  // One session for the whole map: a share that didn't trade in it has no day move here.
  const day = _heaviest(raw, r => r.d[8] ? marketDayKey(r.d[8] * 1000, def.market) : null, weight);
  const session = _heaviest(raw, r => r.d[9] || null, weight);
  const rows = raw.map(r => {
    const d = heatMoves(r.d), now = r.d[8] ? marketDayKey(r.d[8] * 1000, def.market) === day : true;
    if (!now) d['1d'] = null;
    d.ext = !now ? null : session === 'pre_market' ? _r2(r.d[10]) : session === 'post_market' ? _r2(r.d[11]) : null;
    return { t: r.t, m: def.market, n: r.d[12] || r.t, s: sectorOf(r.s) || TV_INDUSTRY[r.d[13]] || 'Other', i: r.d[13] || 'Other', w: weight(r), p: r.price, d };
  }).filter(r => r.w > 0);
  const total = rows.reduce((n, r) => n + r.w, 0);
  rows.forEach(r => { r.w = Math.round(r.w / total * 1e6) / 1e4; });   // % of the index
  return { rows: rows.filter(r => r.w > 0).sort((a, b) => b.w - a.w), day, session };
}
// The value of keyOf that carries the most weight, or null.
function _heaviest(list, keyOf, weightOf) {
  const sums = {};
  list.forEach(x => { const k = keyOf(x); if (k) sums[k] = (sums[k] || 0) + (weightOf(x) || 0); });
  return Object.keys(sums).sort((a, b) => sums[b] - sums[a])[0] || null;
}
// What a group did as a whole. Each share counts by what it was worth when the period BEGAN:
// going by today's size counts a share that doubled twice, and overstates every group with one.
function basketMove(rows, key) {
  let now = 0, before = 0;
  for (const r of rows) {
    const c = r.d[key];
    if (typeof c !== 'number' || !isFinite(c) || c <= -100 || !(r.w > 0)) continue;
    now += r.w; before += r.w / (1 + c / 100);
  }
  return before > 0 ? (now / before - 1) * 100 : null;
}
function heatBreadth(rows, key) {
  const out = { up: 0, down: 0, flat: 0 };
  rows.forEach(r => { const c = r.d[key]; if (c != null) out[c > 0 ? 'up' : c < 0 ? 'down' : 'flat']++; });
  return out;
}
// Rows -> [{ name, w, rows }], largest first. nameOf(row): which group. Groups smaller than
// `least` (a part of the whole) go into "Other" together, which stands last.
function heatGroups(rows, nameOf, least) {
  const by = new Map();
  let total = 0;
  for (const r of rows) {
    const k = nameOf(r) || 'Other';
    if (!by.has(k)) by.set(k, { name: k, w: 0, rows: [] });
    const g = by.get(k);
    g.w += r.w; g.rows.push(r); total += r.w;
  }
  const all = [...by.values()], other = all.filter(g => g.name === 'Other' || g.w < total * (least || 0));
  const kept = all.filter(g => !other.includes(g)).sort((a, b) => b.w - a.w);
  if (other.length === 1 && other[0].name !== 'Other') kept.push(other[0]);
  else if (other.length) kept.push({ name: 'Other', w: other.reduce((n, g) => n + g.w, 0), rows: other.flatMap(g => g.rows) });
  kept.forEach(g => g.rows.sort((a, b) => b.w - a.w));
  return kept;
}
// Squarified treemap (Bruls, Huizing, van Wijk): sizes in the order given -> rectangles that
// fill `rect` exactly, each as near as it goes to `wide` times as wide as it is tall. A ticker
// is wider than it is tall, so a tile that is too holds a bigger one.
function squarify(sizes, rect, wide = 1) {
  if (wide !== 1) return squarify(sizes, { x: 0, y: rect.y, w: rect.w / wide, h: rect.h }).map(r => ({ x: rect.x + r.x * wide, y: r.y, w: r.w * wide, h: r.h }));
  const out = [];
  let { x, y, w, h } = rect, left = sizes.reduce((n, v) => n + v, 0), i = 0;
  while (i < sizes.length && left > 0 && w > 0 && h > 0) {
    const side = Math.min(w, h), perPx = left / (w * h);
    const worst = (sum, lo, hi) => { const len = sum / perPx / side; return Math.max(len * len / (lo / perPx), (hi / perPx) / (len * len)); };
    let n = i + 1, sum = sizes[i], lo = sizes[i], hi = sizes[i], score = worst(sum, lo, hi);
    for (; n < sizes.length; n++) {
      const v = sizes[n], next = worst(sum + v, Math.min(lo, v), Math.max(hi, v));
      if (next > score) break;
      sum += v; lo = Math.min(lo, v); hi = Math.max(hi, v); score = next;
    }
    const last = n === sizes.length, deep = last ? Math.max(w, h) : sum / perPx / side;
    let at = 0;
    for (let k = i; k < n; k++) {
      const len = k === n - 1 ? side - at : sizes[k] / sum * side;
      out.push(w >= h ? { x, y: y + at, w: deep, h: len } : { x: x + at, y, w: len, h: deep });
      at += len;
    }
    if (w >= h) { x += deep; w -= deep; } else { y += deep; h -= deep; }
    left -= sum; i = n;
  }
  return out;
}
// Where everything goes on a map of W x H pixels. No tile is ever too small to read: the
// smallest shares of a group stand together in one "+N" tile, and a group without room for
// even that is a single tile itself. (Laid out in full, a phone showed the S&P 500 as about a
// hundred bare specks of colour.) A lone group needs no heading: the page already names it.
// -> [{ kind, key, group, x, y, w, h }], kind:
//   'head'   a group's heading, `rows` = the group's
//   'tile'   one share, `row`
//   'rest'   the ones too small to read, `rows`
//   'group'  a whole group in one tile, `rows`
// A "+N" tile takes no more than HEAT_REST pixels of area. At its true size, the 60 smallest
// industrials filled more of the screen than the 10 largest, and said nothing. So the groups'
// sizes are true to each other, and so are the named shares within one.
const HEAT_HEAD = 20, HEAT_WIDE = 1.35, HEAT_REST = 1300;
// Room for a ticker in the smallest letters the map uses (9px), with a little air around it.
const _heatWide = label => 10 + 6.1 * Math.min(6, String(label).length);
const heatFits = (box, label) => box.h >= 17 && box.w >= _heatWide(label);
// The k largest of `rows` and one tile for the others, in `room`: the first arrangement in which
// every tile can be read, or null. Several shapes are tried, since an area big enough for a
// label can still come out as a sliver.
function _heatFit(rows, k, room, labelOf) {
  const rest = rows.slice(k), sizes = rows.slice(0, k).map(r => r.w), all = room.w * room.h;
  const shown = sizes.reduce((s, v) => s + v, 0);
  if (sizes[k - 1] / shown * all < 17 * _heatWide(labelOf(rows[k - 1]))) return null;    // too small in any shape
  const tail = rest.reduce((s, r) => s + r.w, 0);
  for (const px of rest.length ? [HEAT_REST, HEAT_REST * 2, all / 2] : [0]) {
    const w = Math.min(tail, shown * Math.min(px, all / 2) / (all - Math.min(px, all / 2)));
    // "+N" stands last; where that makes a sliver of it, in its place by size.
    for (const pos of rest.length ? [k, sizes.filter(v => v >= w).length] : [k]) {
      const list = rest.length ? [...sizes.slice(0, pos), w, ...sizes.slice(pos)] : sizes;
      for (const wide of [HEAT_WIDE, 1, 1.9, 0.75]) {
        const at = squarify(list, room, wide);
        if (at.length !== list.length || !at.every((r, i) => heatFits(r, rest.length && i === pos ? '+99' : labelOf(rows[i > pos ? i - 1 : i])))) continue;
        const more = rest.length ? at.splice(pos, 1)[0] : null;
        return { at, k, rest, more };
      }
    }
  }
  return null;
}
function heatLayout(groups, W, H, opts) {
  const { head = HEAT_HEAD, keyOf = r => r.m + ':' + r.t, labelOf = r => r.t } = opts || {};
  const out = [], alone = groups.length === 1;
  squarify(groups.map(g => g.w), { x: 0, y: 0, w: W, h: H }, 1.1).forEach((box, n) => {
    const g = groups[n], top = alone ? 0 : head, room = { x: box.x, y: box.y + top, w: box.w, h: box.h - top };
    let placed = null;
    for (let k = g.rows.length; k > 0 && !placed && room.h > 0; k--) placed = _heatFit(g.rows, k, room, labelOf);
    if (!placed) { out.push({ kind: 'group', key: 'g:' + g.name, group: g.name, rows: g.rows, ...box }); return; }
    if (!alone) out.push({ kind: 'head', key: 'h:' + g.name, group: g.name, rows: g.rows, x: box.x, y: box.y, w: box.w, h: top });
    placed.at.forEach((r, i) => out.push({ kind: 'tile', key: 't:' + keyOf(g.rows[i]), group: g.name, row: g.rows[i], ...r }));
    if (placed.more) out.push({ kind: 'rest', key: 'r:' + g.name, group: g.name, rows: placed.rest, ...placed.more });
  });
  return out;
}
// The moves over each period of a list: shares the user owns { key, ticker, market, price },
// or an index by its `symbol`.
// A coin's name can be another coin's, so its price has to agree too.
const HEAT_COIN_VENUES = ['CRYPTO:*USD', 'COINBASE:*USD', 'KRAKEN:*USD', 'BINANCE:*USDT'];
const heatSymbols = (ticker, market) => market === 'CRYPTO' ? HEAT_COIN_VENUES.map(v => v.replace('*', String(ticker).toUpperCase())) : marketCapSymbols(ticker, market);
function parseHeatMoves(json, items) {
  const by = new Map(((json && json.data) || []).map(r => [r && r.s, r && r.d])), out = {};
  for (const it of items) {
    const d = (it.symbol ? [it.symbol] : heatSymbols(it.ticker, it.market)).map(s => by.get(s)).find(x => Array.isArray(x)
      && (it.market !== 'CRYPTO' || (it.price > 0 && Math.abs(x[6] / it.price - 1) < 0.1)));
    if (d) out[it.key] = heatMoves(d);
  }
  return out;
}

// Sector lines out of a fact sheet: pasted, or read off a screenshot. Takes the first
// number after each sector's name, or the one before it where the sheet puts it there.
// -> [{ sector, weight }] in the order found; [] when it isn't a sector table.
const SECTOR_LABELS = [
  ['Technology', 'information technology|info(?:rmation)? tech|technology|i\\.?t\\.?(?= +\\d)'],
  ['Communication Services', 'communication services|communications?|telecommunications?(?: services)?|telecoms?'],
  ['Consumer Cyclical', 'consumer discretionary|consumer cyclicals?|consumer services|cyclical consumer goods'],
  ['Consumer Defensive', 'consumer staples|consumer defensive|consumer goods|consumer non-cyclicals?|non-cyclical consumer goods'],
  ['Healthcare', 'health ?care'],
  ['Financial Services', 'financial services|financials?|banks'],
  ['Industrials', 'industrials?'],
  ['Energy', 'energy|oil (?:&|and) gas'],
  ['Basic Materials', 'basic materials|materials|resources|metals (?:&|and) mining'],
  ['Real Estate', 'real estate|property'],
  ['Utilities', 'utilities'],
  ['Bonds & Income', 'bonds?|fixed income'],
  ['Gold & Commodities', 'commodities|gold'],
  ['', 'cash(?: (?:&|and|\\/)[a-z\\/ ]+)?|other|money market'],
];
function parseSectorText(text) {
  const src = String(text || '').replace(/(\d),(\d)/g, '$1.$2').replace(/[|\u2502\t]/g, ' ')
    .replace(/\b\d{1,2}(?:st|nd|rd|th)?(?= +(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/gi, ' ');   // "31 October" is no 31%
  const re = new RegExp('\\b(?:' + SECTOR_LABELS.map(x => '(' + x[1] + ')').join('|') + ')(?![a-z])', 'gi');
  const hits = [];
  for (let m; (m = re.exec(src));) {
    const which = SECTOR_LABELS[m.slice(1).findIndex(Boolean)];
    hits.push({ sector: which[0], from: m.index, to: m.index + m[0].length });
  }
  const numbers = [...src.matchAll(/\d[\d.]*/g)].filter(m => /^\d{1,3}(\.\d+)?\.?$/.test(m[0]))
    .map(m => ({ v: parseFloat(m[0]), at: m.index })).filter(n => n.v <= 100);
  const pick = after => {
    const out = {}; let sameLine = 0;
    hits.forEach((h, i) => {
      const lo = after ? h.to : (i ? hits[i - 1].to : 0), hi = after ? (i + 1 < hits.length ? hits[i + 1].from : src.length) : h.from;
      const near = numbers.filter(n => n.at >= lo && n.at < hi && (after ? n.at - h.to : h.from - n.at) < 60);
      const n = after ? near[0] : near[near.length - 1];
      if (!n) return;
      if (!src.slice(Math.min(h.from, n.at), Math.max(h.to, n.at)).includes('\n')) sameLine++;
      if (h.sector && !(h.sector in out)) out[h.sector] = n.v;
    });
    return { sameLine, rows: Object.keys(out).filter(k => out[k] > 0).map(sector => ({ sector, weight: out[sector] })) };
  };
  const score = rows => { const t = rows.reduce((n, r) => n + r.weight, 0); return rows.length < 2 || t > 104 ? 0 : t; };
  // The number is either after its name or before it, the same way for the whole table:
  // whichever puts more pairs on one line, or else the one that adds up to more.
  const a = pick(true), b = pick(false);
  const best = (b.sameLine - a.sameLine || score(b.rows) - score(a.rows)) > 0 ? [b, a] : [a, b];
  return (best.find(x => score(x.rows) >= 50) || { rows: [] }).rows;
}

// Shares x price, or null where that would be wrong rather than missing. The share
// count is ORDINARY shares, and one US-listed ADR can be 2 (Shell), 5 (TSMC) or 10
// (Vodafone) of them: TSMC came out at $9.3tn. Nothing in the payload gives the ratio,
// so a US listing qualifies only when it reports in dollars and its name does not say
// it was incorporated abroad. Berkshire's count is in A shares, which the revenue
// check catches: no real company is worth 2% of one year's sales.
const FOREIGN_FORM_RE = /\b(p\.?l\.?c|limited|ltd|n\.?v|s\.?a(?:\.?b)?|s\.?p\.?a|a\.?g|s\.?e|a\/s|a\.?s\.?a|a\.?b|oyj|sociedad|adr|ads|depositary)\b/i;
function sharesTimesPrice(f, market, statementCcy, quote) {
  const shares = f && f.sharesOut, price = quote && quote.price;
  if (!(shares > 0) || !(price > 0) || !isFinite(shares * price)) return null;
  if (market === 'CRYPTO') return null;
  if (market === 'US') {
    const name = (quote.longName || quote.shortName || (f && f.name) || '').trim();
    if (statementCcy !== 'USD' || !name || FOREIGN_FORM_RE.test(name)) return null;
  }
  const cap = shares * price;
  if (f.revenue > 0 && statementCcy === marketCurrency(market) && cap < f.revenue * 0.02) return null;
  return cap;
}
// Trailing-twelve-month dividends out of a Yahoo chart payload fetched with
// `events=div` - the keyless way to get a dividend yield now that the
// timeseries carries none and stockanalysis's API is dead (GAPS #18).
//
// The yield is TTM dividends / price taken straight off the payload's own
// numbers, so both sides are in the listing's quoted units and the pence/cents
// divisor CANCELS - the one figure here that cannot be broken by the unit trap.
// The per-share rate is money on the card, so that one does get the divisor.
// `meta.regularMarketPrice` is the last traded price (see the day-move trap),
// which for a yield denominator is immaterial - a few basis points at most.
// `now` is injectable so the TTM window is testable.
function parseDividendEvents(json, market, now) {
  const r = json?.chart?.result?.[0];
  const meta = r?.meta;
  const divs = r?.events?.dividends;
  if (!meta || !divs || typeof divs !== 'object') return null;
  const nowMs = (typeof now === 'number' && isFinite(now)) ? now : Date.now();
  const fromSec = (nowMs - 365 * 24 * 3600 * 1000) / 1000;
  const toSec = nowMs / 1000;
  let sum = 0, count = 0, lastSec = null;
  for (const k of Object.keys(divs)) {
    const d = divs[k];
    if (!d) continue;
    const amt = (typeof d.amount === 'number' && isFinite(d.amount)) ? d.amount : null;
    const at = (typeof d.date === 'number' && isFinite(d.date)) ? d.date : Number(k);
    if (amt == null || amt <= 0 || !isFinite(at)) continue;
    if (at < fromSec || at > toSec) continue;
    sum += amt;
    count++;
    if (lastSec == null || at > lastSec) lastSec = at;
  }
  if (count === 0 || !(sum > 0)) return null;
  const px = meta.regularMarketPrice;
  const price = (typeof px === 'number' && isFinite(px) && px > 0) ? px : null;
  const divisor = centDivisor(market, meta.currency || '');
  return {
    dividendYield: price != null ? sum / price * 100 : null,
    dividendRate: sum / divisor,
    lastDividendDate: lastSec != null ? lastSec * 1000 : null,
    dividendCount: count,
    fetchedAt: Date.now(),
    source: 'yahoo-div'
  };
}

// ─── stockanalysis.com forecast page-data parser ────────────────────────────
// Parses the SvelteKit __data.json behind stockanalysis.com's public
// /forecast/ pages into a PARTIAL fundamentals object carrying only the
// analyst-consensus fields (the /api/symbol tree that used to supply them went
// 404-dead on 2026-07-12). Payload nodes use SvelteKit's "devalue" flat-array
// encoding: a node's `data` is a flat array where objects are key→index maps
// into that same array, arrays are lists of indices, and -1 means undefined.
// Targets arrive in the listing's minor units (ZAc rand-cents, GBX pence) and
// are scaled to natural units here — centDivisor owns that mapping — so they
// match quote prices and the card's upside math. Pure: unit-tested in
// backend/test/sa-forecast-parse.test.mjs.
function devalueNode(data, i, seen) {
  if (i == null || i === -1 || typeof i !== 'number') return undefined;
  const v = data[i];
  if (v === null || typeof v !== 'object') return v;
  if (!seen) seen = new Set();
  if (seen.has(i)) return undefined; // cycle guard — malformed payload
  seen.add(i);
  let out;
  if (Array.isArray(v)) out = v.map(x => devalueNode(data, x, seen));
  else {
    out = {};
    for (const k of Object.keys(v)) out[k] = devalueNode(data, v[k], seen);
  }
  seen.delete(i);
  return out;
}
function parseSAForecast(json, market) {
  const nodes = json && Array.isArray(json.nodes) ? json.nodes : null;
  if (!nodes) return null;
  let root = null;
  for (const n of nodes) {
    if (!n || n.type !== 'data' || !Array.isArray(n.data) || n.data.length === 0) continue;
    let r;
    try { r = devalueNode(n.data, 0); } catch (_e) { continue; }
    if (r && typeof r === 'object' && (r.targets || r.priceTargets)) { root = r; break; }
  }
  if (!root) return null;
  const num = (x) => (typeof x === 'number' && isFinite(x) && x > 0) ? x : null;
  // Prefer the curated target set (`targets`) — it's what the public forecast
  // page headlines and the only one with an `updated` date — falling back to
  // the S&P Global pool (`priceTargets`, source "spg"), which covers listings
  // the curated set skips (e.g. JSE names).
  const cur = root.targets && typeof root.targets === 'object' ? root.targets : null;
  const spg = root.priceTargets && typeof root.priceTargets === 'object' ? root.priceTargets : null;
  let set = null;
  if (cur && num(cur.count) && num(cur.average)) {
    set = { mean: num(cur.average), high: num(cur.high), low: num(cur.low), count: num(cur.count), currency: cur.currency, updated: cur.updated };
  } else if (spg && num(spg.numPriceTargets) && num(spg.avg)) {
    set = { mean: num(spg.avg), high: num(spg.high), low: num(spg.low), count: num(spg.numPriceTargets), currency: spg.currency, updated: null };
  }
  if (!set) return null;
  const div = centDivisor(market, set.currency || '') || 1;
  const scale = (n) => (n != null ? n / div : null);
  // Ratings consensus ("Buy", "Strong Buy", …) → the recommendationKey
  // vocabulary the card already styles (rec-buy, rec-strong_buy, …). A pool of
  // zero analysts is noise, not a consensus.
  let recommendation = null;
  const cr = root.currentRatings;
  if (cr && typeof cr === 'object' && num(cr.count) && typeof cr.consensus === 'string') {
    const key = cr.consensus.trim().toLowerCase().replace(/\s+/g, '_');
    if (['strong_buy', 'buy', 'hold', 'sell', 'strong_sell'].indexOf(key) >= 0) recommendation = key;
  }
  const updatedMs = set.updated ? Date.parse(set.updated) : NaN;
  return {
    targetMean: scale(set.mean),
    targetHigh: scale(set.high),
    targetLow: scale(set.low),
    // What those targets are denominated in, once scaled to major units. The
    // S&P Global pool (`priceTargets`) quotes some non-US listings in dollars,
    // and a USD target measured against a rand price reads as a ~-95% "upside",
    // so the card has to know rather than assume the listing's currency.
    targetCurrency: baseCurrencyCode(set.currency || '', market),
    analystCount: set.count,
    recommendation,
    targetUpdated: isFinite(updatedMs) ? updatedMs : null,
    targetSource: 'stockanalysis.com',
    fetchedAt: Date.now(),
    source: 'sa-forecast'
  };
}

// Next-earnings date from stockanalysis.com's OVERVIEW page-data (same
// SvelteKit __data.json transport as the forecast parser above; the dead
// /api/symbol tree used to serve this as `data.earningsDate`). The payload
// shape isn't pinned by a contract, so this walks every data node and
// deep-searches for the site's own key vocabulary rather than assuming a
// path; anything unrecognised degrades to null, never a throw. Accepts a
// parseable date string or an epoch in seconds/ms; returns epoch ms or null.
function saEpochMs(v) {
  if (typeof v === 'number' && isFinite(v)) {
    if (v > 1e12) return v;                    // already ms
    if (v > 1e9) return v * 1000;              // seconds
    return null;
  }
  if (typeof v === 'string' && v) {
    const ms = Date.parse(v);
    return isNaN(ms) ? null : ms;
  }
  return null;
}
function findEarningsDateDeep(node, depth) {
  if (node == null || typeof node !== 'object' || depth > 6) return null;
  if (!Array.isArray(node)) {
    for (const k of Object.keys(node)) {
      if (/^(next)?[_ ]?earnings[_ ]?date$/i.test(k)) {
        const ms = saEpochMs(node[k]);
        if (ms != null) return ms;
      }
    }
  }
  const vals = Array.isArray(node) ? node : Object.values(node);
  for (const v of vals) {
    const ms = findEarningsDateDeep(v, depth + 1);
    if (ms != null) return ms;
  }
  return null;
}
function parseSAOverviewEarnings(json) {
  const nodes = json && Array.isArray(json.nodes) ? json.nodes : null;
  if (!nodes) return null;
  for (const n of nodes) {
    if (!n || n.type !== 'data' || !Array.isArray(n.data) || n.data.length === 0) continue;
    let r;
    try { r = devalueNode(n.data, 0); } catch (_e) { continue; }
    const ms = findEarningsDateDeep(r, 0);
    if (ms != null) return ms;
  }
  return null;
}

// ─── Market rotation math (Rotation tab) ────────────────────────────────────
// Pure aggregation/classification for the sector-rotation view: given the same
// constituent rows the heatmap paints ({ticker, sector, m: static cap in
// local-currency billions, changePct}), estimate where money moved today and
// whether the day is a net inflow/outflow or an internal rotation. "Flow" here
// is a price-based proxy (index weight x day move = market-cap delta), NOT
// observed traded volume - the UI labels it as an estimate. Everything below is
// deterministic given its inputs (no Date.now(), no globals) so the whole
// pipeline is node-testable (backend/test/rotation-core.test.mjs).

// Classification thresholds, in percentage points of day change. Exported so
// the tests pin the boundaries and tuning stays a one-line change.
const ROTATION_THRESHOLDS = {
  NET: 0.25,        // |cap-weighted market move| >= NET -> net money in/out
  FLAT: 0.15,       // |market move| < FLAT counts toward a "quiet" session
  DISP: 0.50,       // cap-weighted sector dispersion >= DISP -> rotation candidate
  SIDE: 0.30,       // a sector must move +/-SIDE (with matching deltaCap sign) to anchor a rotation
  BREADTH_HI: 0.60, // net-down day with breadth above this reads "mixed", not outflow
  BREADTH_LO: 0.40, // net-up day with breadth below this reads "mixed" (narrow rally)
  QUIET_DISP: 0.35  // dispersion below this (with a flat market) -> "quiet"
};

// A sector this thin is one or two stocks wearing a sector's name: it gets a
// full row, a full flow block and a full chart line, but it carries no more
// information than the single quote behind it. The universes are hand-curated
// subsets (FTSE Real Estate and JSE Healthcare are literally one name each), so
// the aggregator flags them and the view presents them as coverage, not signal.
const THIN_SECTOR_MIN_NAMES = 2;   // fewer quoted names than this -> thin
const THIN_SECTOR_MIN_SHARE = 0.01; // ...or under this share of quoted index cap

// rows: [{ticker, sector, m, changePct|null}] -> per-sector + whole-market
// aggregates. Rows without a finite changePct count toward count/weight (the
// universe size) but are excluded from every price-derived stat (wPct, deltaCap,
// breadth, top/bottom): a missing quote is "unknown", not "unchanged".
// deltaCap = sum(m_i * changePct_i / 100) = estimated market-cap delta in the
// index's local-currency billions; market.deltaCap === sum(sector.deltaCap).
//
// Two breadth measures come out of here and they are NOT interchangeable:
//   adv/dec       - a headcount, one vote per name.
//   participation - the share of QUOTED CAP that advanced.
// The universes are top-N-by-cap subsets, and a headcount is the statistic most
// distorted by that truncation (mega-caps advance more often than the median
// index member), while the cap-weighted figure is the one the flow story
// actually rests on. Both are reported so the view can show them side by side.
// The two ends of a sector, ranked. `dir` picks which end: 'up' takes the best
// names, 'down' the worst. The split is deliberately asymmetric for small
// sectors so a ticker can NEVER appear on both lists: ceil + floor sum to n
// below four names (1 -> 1+0, 2 -> 1+1, 3 -> 2+1), and 2+2 fits from four up.
//
// That guarantee also needs the two ends to be the SAME total order read from
// opposite ends, ties included. They used to both tie-break first-seen, which is
// two different orders: two names tied at +1.00% put the first one on BOTH
// lists (seen live on the DAX: "best SAP +1.00%, worst SAP +1.00%"). Now 'up'
// is (value desc, index asc) and 'down' is its exact reverse (value asc, index
// desc), so the first k of one and the first j of the other are disjoint
// whenever k + j <= n. `top` (strict >, first-seen) and `bottom` (<=, last-seen)
// follow the same order, so gainers[0] is always `top` and losers[0] always
// `bottom`, ties included.
function rankMovers(movers, dir) {
  const n = movers.length;
  const want = dir === 'up' ? Math.min(2, Math.ceil(n / 2)) : Math.min(2, Math.floor(n / 2));
  if (want <= 0) return [];
  return movers.map((m, i) => ({ m, i }))
    .sort((a, b) => dir === 'up'
      ? (b.m.changePct - a.m.changePct) || (a.i - b.i)
      : (a.m.changePct - b.m.changePct) || (b.i - a.i))
    .slice(0, want)
    .map(x => x.m);
}

// WHICH SESSION is this snapshot? Every row's changePct is a claim about one
// session's move, and the rows arrive from ~30-150 independent fetches through
// shared CORS proxies: a proxy replaying a cached pre-open response, a daily
// series that lags its own tape, or a halted name all hand back a perfectly
// plausible quote from an EARLIER session. Summing those into today's figures
// was the bug — at 10:00 SAST a JSE snapshot could be 70% today's moves and 30%
// yesterday's, and every number on the tab (market move, flows, verdict) quietly
// blended two different days. The session is chosen by QUOTED CAP (plurality),
// not "newest wins": one rogue quote stamped with a different day can't drag the
// whole snapshot onto a session nothing else is on, and in the minutes after an
// open — when only part of the index has printed — the tab keeps reading one
// complete-ish day instead of a blend. Ties go to the newer session. A row with
// no sessionDay (a source that can't say) gets the benefit of the doubt and
// always counts, exactly as quoteTradedToday treats it. Rows from any other
// session are demoted to "unquoted" (unknown, not unchanged) and counted in
// `offSession` so the view can say how many were left out.
function rotationSessionDay(rows) {
  const capByDay = new Map();
  for (const r of rows || []) {
    if (!r || r.changePct == null || !isFinite(r.changePct)) continue;
    if (typeof r.sessionDay !== 'string' || !r.sessionDay) continue;
    const m = isFinite(r.m) && r.m > 0 ? Number(r.m) : 0;
    // A tiny epsilon per name so a session whose names all lack a cap still
    // outvotes nothing, and cap ties are broken by name count before recency.
    capByDay.set(r.sessionDay, (capByDay.get(r.sessionDay) || 0) + m + 1e-9);
  }
  let best = null, bestCap = -1;
  for (const [day, cap] of capByDay) {
    if (cap > bestCap + 1e-12 || (Math.abs(cap - bestCap) <= 1e-12 && day > best)) { best = day; bestCap = cap; }
  }
  return best;
}

function aggregateSectorSnapshot(rows) {
  const sessionDay = rotationSessionDay(rows);
  let offSession = 0;
  const bySector = new Map();
  for (const r of rows || []) {
    if (!r || !r.sector) continue;
    let s = bySector.get(r.sector);
    if (!s) {
      s = { sector: r.sector, count: 0, quoted: 0, weight: 0, quotedWeight: 0, wSum: 0, deltaCap: 0, adv: 0, dec: 0, flat: 0, advWeight: 0, decWeight: 0, top: null, bottom: null, movers: [] };
      bySector.set(r.sector, s);
    }
    // Number(): `isFinite` coerces, so a string cap ("120") would pass the test
    // and then string-concatenate into the weight sums below.
    const m = isFinite(r.m) && r.m > 0 ? Number(r.m) : 0;
    s.count++; s.weight += m;
    const pct = r.changePct;
    if (pct == null || !isFinite(pct)) continue;
    if (sessionDay != null && typeof r.sessionDay === 'string' && r.sessionDay && r.sessionDay !== sessionDay) {
      offSession++;
      continue;
    }
    s.quoted++; s.quotedWeight += m;
    s.wSum += m * pct;
    s.deltaCap += m * pct / 100;
    if (pct > 0) { s.adv++; s.advWeight += m; } else if (pct < 0) { s.dec++; s.decWeight += m; } else s.flat++;
    if (!s.top || pct > s.top.changePct) s.top = { ticker: r.ticker, changePct: pct };
    if (!s.bottom || pct <= s.bottom.changePct) s.bottom = { ticker: r.ticker, changePct: pct };
    s.movers.push({ ticker: r.ticker, changePct: pct });
  }
  const sectors = [...bySector.values()].map(s => ({
    sector: s.sector, count: s.count, quoted: s.quoted, weight: s.weight, quotedWeight: s.quotedWeight,
    wPct: s.quotedWeight > 0 ? s.wSum / s.quotedWeight : null,
    deltaCap: s.deltaCap, adv: s.adv, dec: s.dec, flat: s.flat,
    advWeight: s.advWeight, decWeight: s.decWeight,
    // Cap-weighted advancers as a share of the sector's own directional cap.
    // Null when nothing directional quoted, so "no data" never reads as 0%.
    participation: (s.advWeight + s.decWeight) > 0 ? s.advWeight / (s.advWeight + s.decWeight) : null,
    top: s.top, bottom: s.bottom, gainers: rankMovers(s.movers, 'up'), losers: rankMovers(s.movers, 'down'), thin: false
  }));
  sectors.sort((a, b) => (b.deltaCap - a.deltaCap) || a.sector.localeCompare(b.sector));
  const market = { count: 0, quoted: 0, totalWeight: 0, quotedWeight: 0, deltaCap: 0, adv: 0, dec: 0, flat: 0, advWeight: 0, decWeight: 0,
                   sessionDay, offSession };
  let mWSum = 0;
  for (const s of sectors) {
    market.count += s.count; market.quoted += s.quoted;
    market.totalWeight += s.weight; market.quotedWeight += s.quotedWeight;
    market.deltaCap += s.deltaCap; market.adv += s.adv; market.dec += s.dec; market.flat += s.flat;
    market.advWeight += s.advWeight; market.decWeight += s.decWeight;
    if (s.wPct != null) mWSum += s.wPct * s.quotedWeight;
  }
  market.wPct = market.quotedWeight > 0 ? mWSum / market.quotedWeight : null;
  market.participation = (market.advWeight + market.decWeight) > 0
    ? market.advWeight / (market.advWeight + market.decWeight) : null;
  // Thinness needs the index total, so it is a second pass. A sector with no
  // quotes at all is not "thin" — it is absent, and wPct === null already says so.
  for (const s of sectors) {
    if (s.quoted === 0) continue;
    s.thin = s.quoted < THIN_SECTOR_MIN_NAMES
      || (market.quotedWeight > 0 && s.quotedWeight / market.quotedWeight < THIN_SECTOR_MIN_SHARE);
  }
  return { sectors, market };
}

// snapshot -> plain-language classification of the session. Deterministic;
// thresholds injectable for tests. "Rotating" requires BOTH real cross-sector
// dispersion AND a two-sided move (some sector up >= SIDE gaining cap while
// another is down >= SIDE losing cap) - dispersion alone can just be one
// runaway sector, which is a narrow move, not a rotation.
function classifyRotation(snapshot, thresholds) {
  const T = thresholds || ROTATION_THRESHOLDS;
  const sectors = (snapshot && snapshot.sectors) || [];
  const market = (snapshot && snapshot.market) || {};
  const marketPct = market.wPct != null ? market.wPct : 0;
  const dirTotal = (market.adv || 0) + (market.dec || 0);
  // null when no name moved either way: "no data" must never print as a 50%
  // (or 0%) breadth. The verdict ladder below reads the neutral 0.5 instead —
  // with nothing directional the market move is ~0, so it can't decide anything.
  const breadthPct = dirTotal === 0 ? null : market.adv / dirTotal;
  const breadthForVerdict = breadthPct == null ? 0.5 : breadthPct;
  let varSum = 0, wTot = 0;
  for (const s of sectors) {
    if (s.wPct == null || !(s.quotedWeight > 0)) continue;
    varSum += s.quotedWeight * Math.pow(s.wPct - marketPct, 2);
    wTot += s.quotedWeight;
  }
  const dispersion = wTot > 0 ? Math.sqrt(varSum / wTot) : 0;
  // The thresholds below are absolute percentage points and identical for every
  // index, so a structurally more volatile market (JSE Top 40) trips 'rotation'
  // more readily than a calmer one (S&P 500) — the verdict is partly measuring
  // index volatility. Rather than hand-tune per-exchange multipliers with no
  // ground truth to fit them to, report a scale-free companion: how much sector
  // disagreement there is per unit of market move. FLAT floors the denominator
  // so a dead-flat market can't divide by ~0. Reported, never branched on — the
  // verdict ladder is deliberately unchanged.
  const dispersionRatio = dispersion / Math.max(Math.abs(marketPct), T.FLAT);
  const net = marketPct >= T.NET ? 'in' : marketPct <= -T.NET ? 'out' : 'flat';
  // A THIN sector (one or two names, or under 1% of quoted cap — see
  // THIN_SECTOR_MIN_*) cannot anchor a side. It is one stock wearing a sector's
  // name, and "money rotated out of Healthcare" on the strength of a single JSE
  // name's -2% is the narrow, single-name move this two-sided test exists to
  // reject. Thin sectors still count toward dispersion and flows at their real
  // (cap) weight; they just can't be the evidence that a rotation happened.
  const anchor = s => s.wPct != null && !s.thin;
  const hasUpSide = sectors.some(s => anchor(s) && s.wPct >= T.SIDE && s.deltaCap > 0);
  const hasDownSide = sectors.some(s => anchor(s) && s.wPct <= -T.SIDE && s.deltaCap < 0);
  const rotating = dispersion >= T.DISP && hasUpSide && hasDownSide;
  let verdict;
  if (net === 'flat' && !rotating && Math.abs(marketPct) < T.FLAT && dispersion < T.QUIET_DISP) verdict = 'quiet';
  else if (net === 'in' && rotating) verdict = 'inflow-rotation';
  else if (net === 'out' && rotating) verdict = 'outflow-rotation';
  else if (rotating) verdict = 'rotation';
  else if (net === 'in') verdict = breadthForVerdict >= T.BREADTH_LO ? 'inflow' : 'mixed';
  else if (net === 'out') verdict = breadthForVerdict <= T.BREADTH_HI ? 'outflow' : 'mixed';
  else verdict = 'mixed';
  const confidence = (market.quoted >= 0.6 * market.count && market.quotedWeight >= 0.6 * market.totalWeight) ? 'high' : 'low';
  const inflows = sectors.filter(s => s.deltaCap > 0).slice().sort((a, b) => b.deltaCap - a.deltaCap);
  const outflows = sectors.filter(s => s.deltaCap < 0).slice().sort((a, b) => Math.abs(b.deltaCap) - Math.abs(a.deltaCap));
  // Sectors that actually priced. rotationSummary needs this as its denominator:
  // inflows+outflows omits any sector sitting at exactly zero deltaCap, which
  // made "7 of 10 sectors gaining" quietly undercount the field.
  const quotedSectors = sectors.filter(s => s.wPct != null).length;
  const participation = market.participation != null ? market.participation : null;
  return { verdict, net, rotating, confidence, marketPct, breadthPct, participation,
           dispersion, dispersionRatio, quotedSectors, inflows, outflows,
           sessionDay: market.sessionDay != null ? market.sessionDay : null,
           offSession: market.offSession || 0 };
}

// Proportionally allocate today's sector outflow pool onto the inflow pool for
// the rotation ribbons: flow(out i -> in j) = matched * share_i * share_j. This
// is a display allocation (who lost cap vs who gained it), not observed order
// flow. Conservation is exact by construction - sum(flows.amount) === matched
// (= min(totalIn, totalOut)) - and the view, not this function, drops sub-2%
// ribbons so persisted/derived totals never drift from the math.
function pairFlows(sectors) {
  const ins = (sectors || []).filter(s => s.deltaCap > 0).slice().sort((a, b) => b.deltaCap - a.deltaCap);
  const outs = (sectors || []).filter(s => s.deltaCap < 0).slice().sort((a, b) => Math.abs(b.deltaCap) - Math.abs(a.deltaCap));
  const totalIn = ins.reduce((t, s) => t + s.deltaCap, 0);
  const totalOut = outs.reduce((t, s) => t + Math.abs(s.deltaCap), 0);
  const matched = Math.min(totalIn, totalOut);
  const flows = [];
  if (matched > 0) {
    for (const o of outs) {
      for (const i of ins) {
        flows.push({ from: o.sector, to: i.sector, amount: matched * (Math.abs(o.deltaCap) / totalOut) * (i.deltaCap / totalIn) });
      }
    }
  }
  return { totalIn, totalOut, matched, net: totalIn - totalOut, flows };
}

// One intraday fetch leg per sector. Indices whose caller supplies a sector->ETF
// map get 'etf' mode - one SPDR per sector actually present in THIS index,
// deduped across alias keys (Financials/Financial Services -> XLF). Everything
// else gets 'stocks' mode: enough top constituents by static cap to represent
// the sector, cap-weighted into a sector line later. Leg weight is the FULL
// sector cap sum (not just the chosen names) so the benchmark combine matches
// index composition. sectorEtf is passed in (PBContent.SECTOR_ETF in the app) so
// pb-core stays dependency-free.
//
// The SPDRs track the S&P 500's sectors, so 'etf' mode is only honest for an
// S&P universe. The caller controls that by withholding sectorEtf for other
// indices - passing it for the Dow would draw XLK against a Technology row made
// of the Dow's own five tech names, and the two would visibly disagree.
//
// Name selection: with opts.coverage set, take names by cap descending until
// they cover that share of the sector's cap, clamped to [minN, maxN]. Without
// it, the legacy fixed topN. Representing an 11-name sector by 3 stocks and then
// applying that return at the sector's FULL weight is the single biggest source
// of drift between the chart and the sector list. Each leg reports the coverage
// it actually achieved so the view can show it rather than implying certainty.
function buildRotationFetchPlan(def, opts) {
  const o = opts || {};
  const topN = o.topN || 3;
  const coverage = isFinite(o.coverage) && o.coverage > 0 ? Math.min(1, o.coverage) : null;
  const minN = o.minN || topN;
  const maxN = Math.max(minN, o.maxN || topN);
  const sectorEtf = o.sectorEtf || null;
  const useEtf = !!(def && def.market === 'US' && sectorEtf);
  const bySector = new Map();
  for (const c of (def && def.constituents) || []) {
    if (!c || !c.s) continue;
    if (!bySector.has(c.s)) bySector.set(c.s, []);
    bySector.get(c.s).push(c);
  }
  const legs = [];
  const seenEtf = new Set();
  for (const [sector, cons] of bySector) {
    const weight = cons.reduce((t, c) => t + (isFinite(c.m) ? c.m : 0), 0);
    if (useEtf) {
      const meta = sectorEtf[sector];
      if (!meta || !meta.etf) continue;    // unmapped sector: no timeline leg (snapshot still covers it)
      if (seenEtf.has(meta.etf)) continue; // alias keys collapse to one ETF leg
      seenEtf.add(meta.etf);
      // covered is null, not 1: the ETF tracks its own basket, so "share of THIS
      // index's sector cap represented" is not a question it answers.
      legs.push({ key: sector, weight, names: cons.length, covered: null, proxy: meta.etf,
                  symbols: [{ ticker: meta.etf, market: 'US', w: 1 }] });
    } else {
      const sorted = cons.slice().sort((a, b) => (b.m || 0) - (a.m || 0));
      let chosen;
      if (coverage) {
        let acc = 0, n = 0;
        for (const c of sorted) {
          n++; acc += isFinite(c.m) ? c.m : 0;
          if (n >= maxN) break;
          if (n >= minN && weight > 0 && acc / weight >= coverage) break;
        }
        chosen = sorted.slice(0, n);
      } else {
        chosen = sorted.slice(0, topN);
      }
      const capSum = chosen.reduce((t, c) => t + (isFinite(c.m) ? c.m : 0), 0);
      legs.push({ key: sector, weight, names: cons.length,
                  covered: weight > 0 ? capSum / weight : null, proxy: null,
                  symbols: chosen.map(c => ({ ticker: c.t, market: def.market, w: isFinite(c.m) ? c.m : 0 })) });
    }
  }
  legs.sort((a, b) => b.weight - a.weight);
  return { mode: useEtf ? 'etf' : 'stocks', legs };
}

// The cum value as of the regular session's last print: walk back to the newest
// grid slot tagged 'regular' that the series actually has a value for.
//
// This exists because the two halves of the Rotation tab measure different days.
// The snapshot's changePct is regular-session-anchored (fetchQuoteLight has no
// includePrePost, and deriveDayMove pins the close), while the intraday bars are
// fetched WITH pre/post, so a series' final value silently becomes an
// extended-hours number after the bell. Reporting both lets the view label a
// sector with the same day the sector list is showing and draw the after-hours
// tail as the separate thing it is.
function lastRegularValue(cum, sessionAt) {
  if (!Array.isArray(cum)) return null;
  for (let g = cum.length - 1; g >= 0; g--) {
    if (Array.isArray(sessionAt) && sessionAt[g] !== 'regular') continue;
    const v = cum[g];
    if (v != null && isFinite(v)) return v;
  }
  return null;
}

// Align several intraday bar series onto one timestamp grid and express each as
// cumulative % from its base: prevClose when known (so the line's last value
// matches the quote's day-% semantics), else the first regular-session bar,
// else the first bar. Bars a series is missing forward-fill from its last
// print; a series is null before its first bar (late open / halt) rather than
// pretending it traded. benchmark = weight-renormalized mean of whichever
// series are non-null at each point, so names dropping in and out never step
// the market line. Each series also carries regularClose (see lastRegularValue).
function buildIntradaySeries(inputs, opts) {
  const o = opts || {};
  let ts;
  if (Array.isArray(o.grid)) {
    ts = o.grid;
  } else {
    const tsSet = new Set();
    for (const inp of inputs || []) for (const p of (inp && inp.points) || []) if (p && isFinite(p.t)) tsSet.add(p.t);
    ts = [...tsSet].sort((a, b) => a - b);
  }
  const regularStart = isFinite(o.regularStart) ? o.regularStart : null;
  const regularEnd = isFinite(o.regularEnd) ? o.regularEnd : null;
  const sessionAt = ts.map(t => (regularStart != null && t < regularStart) ? 'pre' : (regularEnd != null && t > regularEnd) ? 'post' : 'regular');
  const series = [];
  for (const inp of inputs || []) {
    const pts = ((inp && inp.points) || []).filter(p => p && isFinite(p.t) && isFinite(p.p));
    let base = (inp && isFinite(inp.prevClose) && inp.prevClose > 0) ? inp.prevClose : null;
    if (base == null && regularStart != null) { const fr = pts.find(p => p.t >= regularStart); if (fr) base = fr.p; }
    if (base == null && pts.length) base = pts[0].p;
    const cum = new Array(ts.length).fill(null);
    let i = 0, last = null;
    for (let g = 0; g < ts.length; g++) {
      while (i < pts.length && pts[i].t <= ts[g]) { last = pts[i].p; i++; }
      cum[g] = (last != null && base != null && base > 0) ? (last / base - 1) * 100 : null;
    }
    series.push({ key: inp.key, weight: isFinite(inp && inp.weight) ? inp.weight : 0, cum,
                  regularClose: lastRegularValue(cum, sessionAt) });
  }
  const benchmark = ts.map((_, g) => {
    let ws = 0, vs = 0;
    for (const s of series) {
      const v = s.cum[g];
      if (v == null || !(s.weight > 0)) continue;
      ws += s.weight; vs += s.weight * v;
    }
    return ws > 0 ? vs / ws : null;
  });
  return { ts, sessionAt, series, benchmark, regularStart, regularEnd,
           benchmarkRegularClose: lastRegularValue(benchmark, sessionAt) };
}

// plan (buildRotationFetchPlan) + fetched bars (keyed by priceKey) -> one
// sector line per leg plus the market benchmark, all on one shared grid.
// 'etf' legs have a single symbol so the sector line IS the ETF's cum series;
// 'stocks' legs cap-weight their constituents. Legs whose symbols all failed
// are omitted (the benchmark renormalizes over what's left). activity = rough
// regular-session dollar-volume share per sector, null-safe because many non-US
// 5m feeds omit volume - the view hides the bar when null.
const MARKET_LINE_MIN_COVER = 0.5;
function combineSectorSeries(plan, barsBySymbol) {
  const legs = (plan && plan.legs) || [];
  const bars = barsBySymbol || {};
  let regularStart = null, regularEnd = null;
  const tsSet = new Set();
  for (const leg of legs) {
    for (const sym of leg.symbols) {
      const b = bars[priceKey(sym.market, sym.ticker)];
      if (!b || !Array.isArray(b.points)) continue;
      if (regularStart == null && isFinite(b.regularStart)) regularStart = b.regularStart;
      if (regularEnd == null && isFinite(b.regularEnd)) regularEnd = b.regularEnd;
      for (const p of b.points) if (p && isFinite(p.t)) tsSet.add(p.t);
    }
  }
  const ts = [...tsSet].sort((a, b) => a - b);
  // Hoisted above the leg loop: each sector line needs it to resolve its own
  // regular-session close (see lastRegularValue).
  const sessionAt = ts.map(t => (regularStart != null && t < regularStart) ? 'pre' : (regularEnd != null && t > regularEnd) ? 'post' : 'regular');
  const sectorLines = [];
  const activity = [];
  for (const leg of legs) {
    const inputs = [];
    let dollarVol = 0, sawVol = false;
    for (const sym of leg.symbols) {
      const b = bars[priceKey(sym.market, sym.ticker)];
      if (!b || !Array.isArray(b.points) || b.points.length === 0) continue;
      inputs.push({ key: sym.ticker, weight: sym.w, prevClose: b.prevClose, points: b.points });
      for (const p of b.points) {
        if (!p || p.v == null || !isFinite(p.v) || !isFinite(p.p)) continue;
        if (regularStart != null && p.t < regularStart) continue;
        if (regularEnd != null && p.t > regularEnd) continue;
        dollarVol += p.v * p.p; sawVol = true;
      }
    }
    if (inputs.length === 0) { activity.push({ key: leg.key, dollarVol: null, share: null }); continue; }
    const built = buildIntradaySeries(inputs, { grid: ts, regularStart, regularEnd });
    // names/covered/proxy ride along from the plan so the view can say how much
    // of the sector this line actually represents instead of implying all of it.
    sectorLines.push({ key: leg.key, weight: leg.weight, cum: built.benchmark,
                       regularClose: lastRegularValue(built.benchmark, sessionAt),
                       names: leg.names != null ? leg.names : null,
                       covered: leg.covered != null ? leg.covered : null,
                       proxy: leg.proxy || null,
                       fetched: inputs.length });
    activity.push({ key: leg.key, dollarVol: sawVol ? dollarVol : null, share: null });
  }
  const totalVol = activity.reduce((t, a) => t + (a.dollarVol != null ? a.dollarVol : 0), 0);
  for (const a of activity) a.share = (a.dollarVol != null && totalVol > 0) ? a.dollarVol / totalVol : null;
  const planWeight = legs.reduce((t, l) => t + (l && l.weight > 0 ? l.weight : 0), 0);
  const benchmark = ts.map((_, g) => {
    let ws = 0, vs = 0;
    for (const s of sectorLines) {
      const v = s.cum[g];
      if (v == null || !(s.weight > 0)) continue;
      ws += s.weight; vs += s.weight * v;
    }
    // The market is not "whatever has traded so far": before the US open only the Tech
    // fund had printed, and this drew Tech's move as Market's. Below half of the
    // index's weight there is no market line to draw.
    return ws > 0 && ws >= planWeight * MARKET_LINE_MIN_COVER ? vs / ws : null;
  });
  return { ts, sessionAt, series: sectorLines, benchmark, regularStart, regularEnd, activity,
           benchmarkRegularClose: lastRegularValue(benchmark, sessionAt) };
}

// Thin a combined-series object for localStorage persistence (the display path
// keeps the full-resolution object in memory): keep at most maxPoints grid
// points, ALWAYS including the last one (walk back from the end so the newest
// print survives), and round values to 2dp. ~48 points x 11 sectors x 9
// exchanges stays well under 100KB total.
function downsampleRotationSeries(built, maxPoints) {
  if (!built || !Array.isArray(built.ts)) return built;
  const cap = maxPoints || 48;
  const n = built.ts.length;
  const step = Math.max(1, Math.ceil(n / cap));
  const idx = [];
  for (let i = n - 1; i >= 0; i -= step) idx.push(i);
  idx.reverse();
  const r2 = v => v == null ? null : Math.round(v * 100) / 100;
  // regularClose is carried from the FULL-resolution series rather than
  // recomputed off the thinned grid: downsampling can drop the session's last
  // regular bar, and this value is what the labels and the sector list agree on.
  return {
    ts: idx.map(i => built.ts[i]),
    sessionAt: Array.isArray(built.sessionAt) ? idx.map(i => built.sessionAt[i]) : built.sessionAt,
    series: (built.series || []).map(s => ({
      key: s.key, weight: s.weight, cum: idx.map(i => r2(s.cum[i])),
      regularClose: r2(s.regularClose), names: s.names, covered: s.covered,
      proxy: s.proxy || null, fetched: s.fetched
    })),
    benchmark: Array.isArray(built.benchmark) ? idx.map(i => r2(built.benchmark[i])) : built.benchmark,
    benchmarkRegularClose: r2(built.benchmarkRegularClose),
    regularStart: built.regularStart, regularEnd: built.regularEnd,
    activity: built.activity
  };
}

// The data-driven sentence under the verdict title (the static titles live in
// PBContent.ROTATION_COPY so copy edits never touch math). ASCII only.
function rotationSummary(classified) {
  if (!classified) return '';
  const c = classified;
  const pct = v => (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  const names = arr => arr.slice(0, 2).map(s => s.sector).join(' and ');
  const secUp = c.inflows.length, secDown = c.outflows.length;
  // Denominator is every sector that priced, not just the ones that moved:
  // inflows+outflows silently drops any sector sitting at exactly zero.
  const secAll = c.quotedSectors != null ? c.quotedSectors : (secUp + secDown);
  const br = (c.breadthPct == null || !isFinite(c.breadthPct)) ? 'n/a' : Math.round(c.breadthPct * 100) + '%';
  if (c.rotating) {
    const outN = names(c.outflows), inN = names(c.inflows);
    const lead = outN && inN ? 'Out of ' + outN + ', into ' + inN + '.' : (outN ? 'Out of ' + outN + '.' : (inN ? 'Into ' + inN + '.' : ''));
    return (lead + ' Market net ' + pct(c.marketPct) + '.').trim();
  }
  if (c.verdict === 'inflow') return secUp + ' of ' + secAll + ' sectors gaining; breadth ' + br + '. Market ' + pct(c.marketPct) + '.';
  if (c.verdict === 'outflow') return secDown + ' of ' + secAll + ' sectors losing; breadth ' + br + '. Market ' + pct(c.marketPct) + '.';
  if (c.verdict === 'quiet') return 'Little net movement or sector dispersion. Market ' + pct(c.marketPct) + '.';
  // 'mixed' covers three different sessions and the old single sentence ("No
  // clear direction") was false for two of them: a market up 0.6% has a clear
  // direction — what it lacks is breadth. Say which kind of mixed it is.
  if (c.net === 'in') return 'Narrow advance: market ' + pct(c.marketPct) + ' but only ' + br + ' of names rose - a few large caps carried it.';
  if (c.net === 'out') return 'Narrow decline: market ' + pct(c.marketPct) + ' but ' + br + ' of names rose - the losses sat in a few large caps.';
  return 'No clear direction; breadth ' + br + ', dispersion ' + c.dispersion.toFixed(2) + 'pp. Market ' + pct(c.marketPct) + '.';
}

// --- Holdings export table (Settings -> Export holdings) ----------------------
// A plain table of the user's positions for one or more markets (or all of
// them), built here so the money math is testable away from the view.
//
// Columns, and what each one means (pinned in holdings-export.test.mjs):
//   purchasePrice  = p.costBasis, per share, in the position's COST currency
//                    (positionCostCcy: native for normal holdings, the booked
//                    fiat for crypto bought in ZAR). Broker fees are excluded,
//                    exactly as everywhere else in the app.
//   shares         = p.shares
//   purchaseValue  = shares x costBasis, same cost currency. Never FX-converted:
//                    a table that mixes rand and dollar rows says so per row
//                    (the `currency` column) instead of guessing a rate.
//   pctOfPortfolio = this holding's CURRENT market value as a share of the
//                    WHOLE portfolio's market value, both in displayCurrency at
//                    today's rates. Same basis as the allocation chart, so the
//                    two never disagree. It is measured against the whole book
//                    even when only some markets are exported - "x% of my
//                    portfolio" - and `selectionPct` reports what the exported
//                    rows add up to.
// A position with no live price, or one whose currency cannot be converted
// (FX rates not loaded yet), has pctOfPortfolio = null and is left out of the
// denominator rather than valued at a guess; `unpriced` counts them so the
// view can say so.
function buildHoldingsTable(positions, prices, opts) {
  const o = opts || {};
  const list = Array.isArray(positions) ? positions : [];
  const px = prices || {};
  const rates = o.rates || null;
  const displayCurrency = o.displayCurrency || 'USD';
  const sel = Array.isArray(o.markets) && o.markets.length ? new Set(o.markets) : null; // null = all
  const order = Array.isArray(o.marketOrder) ? o.marketOrder : [];
  const nameOf = typeof o.nameOf === 'function' ? o.nameOf : null;
  const num = v => (typeof v === 'number' && isFinite(v)) ? v : null;
  const valueInDisplay = p => {
    const q = px[priceKey(p.market, p.ticker)];
    const price = q ? num(q.price) : null;
    const shares = num(p.shares);
    if (price == null || shares == null) return null;
    return convertCcy(shares * price, marketCurrency(p.market), displayCurrency, rates);
  };
  let portfolioValue = 0;
  const all = list.filter(p => p && p.ticker && p.market).map(p => {
    const v = valueInDisplay(p);
    if (v != null && v > 0) portfolioValue += v;
    return { p, v: v != null && v > 0 ? v : null };
  });
  const rank = m => { const i = order.indexOf(m); return i < 0 ? order.length : i; };
  let unpriced = 0;
  let selectionPct = 0;
  const rows = all.filter(x => !sel || sel.has(x.p.market)).map(({ p, v }) => {
    const shares = num(p.shares);
    const cost = num(p.costBasis);
    const pct = v != null && portfolioValue > 0 ? v / portfolioValue * 100 : null;
    if (pct == null) unpriced++;
    else selectionPct += pct;
    let name = null;
    if (nameOf) { try { name = nameOf(p); } catch (_e) { name = null; } }
    return {
      id: p.id,
      name: (name || p.name || p.ticker) + '',
      ticker: p.ticker,
      market: p.market,
      currency: positionCostCcy(p),
      purchasePrice: cost,
      shares,
      purchaseValue: cost != null && shares != null ? cost * shares : null,
      marketValue: v,
      pctOfPortfolio: pct,
    };
  }).sort((a, b) => (rank(a.market) - rank(b.market))
    || ((b.pctOfPortfolio == null ? -1 : b.pctOfPortfolio) - (a.pctOfPortfolio == null ? -1 : a.pctOfPortfolio))
    || (a.ticker < b.ticker ? -1 : a.ticker > b.ticker ? 1 : 0));
  const currencies = Array.from(new Set(rows.map(r => r.currency)));
  // A purchase-value total only means something in one currency.
  const totalPurchaseValue = currencies.length === 1
    ? rows.reduce((s, r) => s + (r.purchaseValue || 0), 0)
    : null;
  const markets = Array.from(new Set(rows.map(r => r.market))).sort((a, b) => rank(a) - rank(b));
  return {
    rows, markets, currencies, displayCurrency,
    portfolioValue: portfolioValue > 0 ? portfolioValue : null,
    selectionPct: rows.length && rows.length > unpriced ? selectionPct : null,
    totalPurchaseValue,
    unpriced,
  };
}

// Serialise a buildHoldingsTable() result. `delim` ',' -> CSV for a file, '\t'
// -> TSV for the clipboard (pastes into Excel / Numbers / Sheets as cells).
// Numbers are written raw with a '.' decimal and no thousands separator, so a
// spreadsheet reads them as numbers rather than text. Text cells are quoted
// when needed, and a leading = + - @ is neutralised so a name can never run
// as a spreadsheet formula (CSV injection).
const HOLDINGS_TABLE_HEADERS = ['Name', 'Ticker', 'Market', 'Currency', 'Purchase price', 'Holding (shares)', 'Purchase value', '% of portfolio'];
function holdingsTableText(table, delim) {
  const d = delim || ',';
  const text = v => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (s.indexOf(d) >= 0 || /["\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  const round = (v, dp) => {
    if (v == null || !isFinite(v)) return '';
    const f = Math.pow(10, dp);
    return String(Math.round(v * f) / f);
  };
  const lines = [HOLDINGS_TABLE_HEADERS.map(text).join(d)];
  const t = table || { rows: [] };
  (t.rows || []).forEach(r => {
    lines.push([
      text(r.name), text(r.ticker), text(r.market), text(r.currency),
      round(r.purchasePrice, 6), round(r.shares, 8), round(r.purchaseValue, 2), round(r.pctOfPortfolio, 2)
    ].join(d));
  });
  if ((t.rows || []).length) {
    lines.push([
      text('Total'), '', '', text(t.currencies && t.currencies.length === 1 ? t.currencies[0] : ''),
      '', '', round(t.totalPurchaseValue, 2), round(t.selectionPct, 2)
    ].join(d));
  }
  return lines.join('\r\n') + '\r\n';
}

// ─── Investment calculator (the Calculator tab's engine) ─────────────────────
// "If I had put R1,000 a month into this share through 2023, what would it be
// worth today?" Everything here is pure: parse + clean one Yahoo daily chart
// (fetched with events=div,split by PBData.fetchBacktestSeries), replay a monthly
// plan against it, and summarise the share's long-run record. Money is always in
// the share's OWN currency (Jan's call, 2026-12-18): a dollar share is planned in
// dollars, so no FX enters the maths.
//
// The data traps below were each measured on a real payload (2026-12-18), and
// backtest.test.mjs pins every one of them:
//  * Prices AND dividends arrive split-adjusted (AAPL's 2019 dividend reads
//    0.1925 = 0.77/4; NVDA's pre-2024 ones read 0.004). Working in adjusted units
//    makes every share count come out in TODAY's shares, so a split needs no
//    special casing. The exception is a split Yahoo failed to adjust: that shows
//    as a price jump matching the split ratio at the split date, and
//    btRepairSplits fixes exactly that case and nothing else.
//  * Bogus split records exist. NPN.JO carries a "5000:1" on 2023-09-13 that its
//    prices never reflected. A ratio outside 1/50..50 is ignored outright.
//  * One-bar unit glitches: SBK.JO and STX40.JO each have a single bar on
//    2025-04-25 in RAND instead of cents (x0.01, back to cents the next day). A
//    run of up to 5 bars that leaves the price level by >3x and comes straight
//    back is dropped (btDropGlitches).
//  * Duplicate dividends: STX40.JO lists most 2014-2024 distributions two or
//    three times, 2-30 days apart, with identical amounts. An ISOLATED cluster of
//    equal amounts spanning <= 35 days collapses to its earliest date. Monthly
//    payers (O pays the same amount for months at a time) form long clusters
//    with ~30-day neighbours, so they are never touched.
//  * JSE dividends are in CENTS, like JSE prices, so one divisor covers both.
//    Yahoo's own adjclose is WRONG for JSE listings: it barely includes the
//    dividends (SBK 2023-2026: adjclose 1.675x vs a true total return of 2.20x),
//    while it agrees with close+dividends to 0.001% on NVDA. So total return is
//    rebuilt here from close + dividends, and adjclose is never read.

const BT_DAY_MS = 86400000;
const BT_YEAR_DAYS = 365.25;
const BACKTEST_DIV_MODES = ['reinvest', 'payout', 'scrip'];
// Default dividend tax per market, in percent. JSE: SA dividends tax. US: the
// withholding actually deducted before a reinvest (15% with a W-8BEN). TFSA:
// tax-free. Crypto pays nothing. Everything else: the usual 15% treaty rate.
// Always editable on the form; scrip mode ignores it (scrip shares carry no
// dividends tax).
function backtestDefaultTaxPct(market) {
  if (market === 'TFSA' || market === 'CRYPTO') return 0;
  if (market === 'JSE') return 20;
  return 15;
}
// The "beat the index?" fund for each market: a plain index tracker IN THE SAME
// CURRENCY, so the same monthly amount buys it with no FX. Each was checked on
// Yahoo for 15 years of daily data (2026-12-18). TFSA uses the JSE listing (same
// share, same symbol). Bitcoin is crypto's yardstick; Bitcoin's own is the S&P.
const BACKTEST_BENCHMARKS = {
  US:     { ticker: 'SPY',   market: 'US',     label: 'S&P 500' },
  JSE:    { ticker: 'STX40', market: 'JSE',    label: 'Satrix 40' },
  TFSA:   { ticker: 'STX40', market: 'JSE',    label: 'Satrix 40' },
  LSE:    { ticker: 'ISF',   market: 'LSE',    label: 'FTSE 100' },
  ASX:    { ticker: 'STW',   market: 'ASX',    label: 'ASX 200' },
  FRA:    { ticker: 'EXS1',  market: 'FRA',    label: 'DAX' },
  PAR:    { ticker: 'CAC',   market: 'PAR',    label: 'CAC 40' },
  AMS:    { ticker: 'IAEX',  market: 'AMS',    label: 'AEX' },
  CRYPTO: { ticker: 'BTC',   market: 'CRYPTO', label: 'Bitcoin' },
};
function backtestBenchmark(ticker, market) {
  const b = BACKTEST_BENCHMARKS[market] || BACKTEST_BENCHMARKS.US;
  if (yahooSymbol(ticker, market) !== yahooSymbol(b.ticker, b.market)) return b;
  // The share IS its market's index fund: nothing to beat, except for Bitcoin,
  // which is measured against the S&P 500 (both in dollars).
  return market === 'CRYPTO' ? BACKTEST_BENCHMARKS.US : null;
}

// Calendar helpers on 'YYYY-MM-DD' / 'YYYY-MM' strings. Days are parsed at UTC
// noon (as weekdaysBetween does) so no DST shift can move one across midnight.
function btDayMs(day) { return Date.parse(day + 'T12:00:00Z'); }
function btAddDays(day, n) { return new Date(btDayMs(day) + n * BT_DAY_MS).toISOString().slice(0, 10); }
function btDaysBetween(a, b) { return Math.round((btDayMs(b) - btDayMs(a)) / BT_DAY_MS); }
function btPad2(n) { return (n < 10 ? '0' : '') + n; }
function btNextMonth(ym) {
  let y = +ym.slice(0, 4), m = +ym.slice(5, 7) + 1;
  if (m > 12) { m = 1; y++; }
  return y + '-' + btPad2(m);
}
function btDaysInMonth(ym) { return new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate(); }
// One cached formatter per zone: Intl construction is the expensive part, and a
// 20-year daily chart is ~5,000 bars.
const _btDayFmt = {};
function btDayKey(ms, tz) {
  let f = _btDayFmt[tz];
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    } catch (_e) { f = null; }
    _btDayFmt[tz] = f;
  }
  if (f) { try { return f.format(new Date(ms)); } catch (_e) {} }
  return new Date(ms).toISOString().slice(0, 10);
}
// The currency the share's money is in once the minor-unit divisor is applied
// (ZAc -> ZAR, GBp/GBX -> GBP). A three-letter code is taken as given, so a
// dollar-quoted London ETF stays in dollars.
function btNaturalCcy(raw, market, divisor) {
  const c = String(raw || '').toUpperCase();
  if (divisor === 100) {
    if (/^ZA/.test(c)) return 'ZAR';
    if (/^GB/.test(c)) return 'GBP';
  }
  if (/^[A-Z]{3}$/.test(c) && c !== 'ZAC' && c !== 'ZAX' && c !== 'GBX') return c;
  return marketCurrency(market);
}
function btSameAmount(a, b) { return Math.abs(a - b) <= 0.005 * Math.max(Math.abs(a), Math.abs(b)); }
// First index whose day is >= `day` (bars sorted by day); -1 when none.
function btFirstOnOrAfter(bars, day) {
  let lo = 0, hi = bars.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (bars[mid].day < day) lo = mid + 1; else hi = mid; }
  return lo < bars.length ? lo : -1;
}
// Last index whose day is <= `day`; -1 when none.
function btLastOnOrBefore(bars, day) {
  let lo = 0, hi = bars.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (bars[mid].day <= day) lo = mid + 1; else hi = mid; }
  return lo - 1;
}

// Unit glitches: a short run of bars that leaves the surrounding level by >3x
// and comes straight back (the 2025-04-25 rand-for-cents bar). A level shift
// that does NOT come back is a split (adjusted or not) or a real crash, and is
// kept for btRepairSplits to judge. Two edge rules: an off-level FIRST bar whose
// successors agree with each other, and an off-level LAST bar with no split
// recorded near it, are glitches too - the headline value is computed from the
// last bar, so a 100x print there would be the whole answer.
function btDropGlitches(bars, splitDays) {
  const off = (a, b) => { const r = a / b; return r > 3 || r < 1 / 3; };
  const near = (day) => splitDays.some(sd => Math.abs(btDaysBetween(sd, day)) <= 5);
  const out = [];
  let dropped = 0, i = 0;
  while (i < bars.length) {
    const b = bars[i];
    if (!out.length) {
      if (i + 2 < bars.length && off(b.close, bars[i + 1].close) && !off(bars[i + 1].close, bars[i + 2].close)
          && !near(bars[i + 1].day)) { dropped++; i++; continue; }
      out.push(b); i++; continue;
    }
    const prev = out[out.length - 1];
    if (off(b.close, prev.close)) {
      let back = -1;
      for (let j = i + 1; j < bars.length && j <= i + 5; j++) {
        const r = bars[j].close / prev.close;
        if (r <= 2 && r >= 0.5) { back = j; break; }
      }
      if (back > 0) { dropped += back - i; i = back; continue; }
      if (i === bars.length - 1 && !near(b.day)) { dropped++; i++; continue; }
    }
    out.push(b); i++;
  }
  return { bars: out, dropped };
}

// Long stretches in the wrong unit. Yahoo sends some JSE listings' closes in rand up to a
// day (2026-05-18 for EASYBF, a month later for FNBWDM, on and off for years for others) and in
// cents after it, all under one "ZAc" tag. Walk back from the newest bar, whose unit the live price vouches
// for, and scale every bar across a jump of about 100x. No share does that in a day, and a
// split that size is one of the bogus records (over 50x) already ignored.
function btRepairUnits(bars, live) {
  const jump = r => r > 60 && r < 160 ? 100 : r > 1 / 160 && r < 1 / 60 ? 0.01 : 1;
  let scale = live > 0 && bars.length ? jump(live / bars[bars.length - 1].close) : 1;
  let next = null, repaired = 0;
  for (let i = bars.length - 1; i >= 0; i--) {
    const raw = bars[i].close;
    if (next != null) scale *= jump(next / raw);
    next = raw;
    if (Math.abs(scale - 1) > 1e-9) { bars[i] = { ...bars[i], close: raw * scale }; repaired++; }
  }
  return repaired;
}

// A split Yahoo did NOT adjust for leaves the raw price jump in the series: the
// biggest day-over-day move within 5 days of the split date matches the ratio.
// Then everything before the jump is brought into today's share units (and the
// dividends before it too - dividing an already-adjusted dividend again would
// understate it, which is the safe direction; NOT dividing an unadjusted one
// would overstate every reinvest by the ratio). A ratio under 1.5x in either
// direction is indistinguishable from an ordinary day, so it is never repaired.
function btRepairSplits(bars, dividends, splits) {
  let repaired = 0;
  for (const s of splits) {
    if (s.status !== 'reflected') continue;
    const lnR = Math.log(s.ratio);
    if (Math.abs(lnR) < Math.log(1.5)) continue;
    let best = -1, bestLn = 0;
    for (let j = 1; j < bars.length; j++) {
      const d = btDaysBetween(s.day, bars[j].day);
      if (d < -5) continue;
      if (d > 5) break;
      const ln = Math.log(bars[j - 1].close / bars[j].close);
      if (Math.abs(ln) > Math.abs(bestLn)) { bestLn = ln; best = j; }
    }
    if (best < 0 || Math.sign(bestLn) !== Math.sign(lnR) || Math.abs(bestLn - lnR) >= Math.abs(lnR) / 2) continue;
    const cut = bars[best].day;
    for (let j = 0; j < best; j++) bars[j] = { t: bars[j].t, day: bars[j].day, close: bars[j].close / s.ratio };
    for (let k = 0; k < dividends.length; k++) {
      if (dividends[k].day < cut) dividends[k] = { t: dividends[k].t, day: dividends[k].day, amount: dividends[k].amount / s.ratio };
    }
    s.status = 'repaired';
    repaired++;
  }
  return repaired;
}

// Collapse ISOLATED clusters of identical dividends: consecutive gaps <= 35
// days, the whole cluster spanning <= 35 days, and >= 45 days of silence on
// both sides. Keeps the EARLIEST date: an earlier ex-date can only make fewer
// shares entitled, so the dividends are never overstated.
function btDedupeDividends(list) {
  const out = [];
  let removed = 0, i = 0;
  while (i < list.length) {
    let j = i;
    while (j + 1 < list.length && btSameAmount(list[j + 1].amount, list[i].amount)
           && btDaysBetween(list[j].day, list[j + 1].day) <= 35) j++;
    if (j > i) {
      const span = btDaysBetween(list[i].day, list[j].day);
      const gapBefore = i > 0 ? btDaysBetween(list[i - 1].day, list[i].day) : Infinity;
      const gapAfter = j + 1 < list.length ? btDaysBetween(list[j].day, list[j + 1].day) : Infinity;
      if (span <= 35 && gapBefore >= 45 && gapAfter >= 45) {
        out.push(list[i]);
        removed += j - i;
        i = j + 1;
        continue;
      }
    }
    out.push(list[i]);
    i++;
  }
  return { list: out, removed };
}

// Parse + clean a Yahoo v8 chart (interval=1d, events=div,split) into the
// series every other function here reads. Money is in natural units (rand, not
// cents). Returns null when there is no usable price history.
function parseBacktestChart(json, market) {
  const r = json && json.chart && json.chart.result && json.chart.result[0];
  if (!r || !r.meta) return null;
  const meta = r.meta;
  const ts = Array.isArray(r.timestamp) ? r.timestamp : [];
  const q = r.indicators && r.indicators.quote && r.indicators.quote[0];
  const closes = q && Array.isArray(q.close) ? q.close : [];
  const rawCcy = typeof meta.currency === 'string' ? meta.currency : '';
  const divisor = centDivisor(market, rawCcy);
  const currency = btNaturalCcy(rawCcy, market, divisor);
  const tz = (typeof meta.exchangeTimezoneName === 'string' && meta.exchangeTimezoneName)
    || (SESSIONS[market] && SESSIONS[market].tz) || 'UTC';
  // Bars: valid closes only, one per market-local day (the later print wins -
  // Yahoo can append a live bar for a day that already has one).
  let bars = [];
  for (let i = 0; i < ts.length && i < closes.length; i++) {
    const c = closes[i], t = ts[i];
    if (typeof c !== 'number' || !isFinite(c) || c <= 0 || typeof t !== 'number' || !isFinite(t)) continue;
    const ms = t * 1000;
    const bar = { t: ms, day: btDayKey(ms, tz), close: c / divisor };
    const last = bars[bars.length - 1];
    if (last && last.day === bar.day) bars[bars.length - 1] = bar;
    else if (last && last.t > ms) continue;
    else bars.push(bar);
  }
  // Splits (informational unless one turns out to be unadjusted).
  const ev = r.events || {};
  const splits = [];
  if (ev.splits && typeof ev.splits === 'object') {
    for (const k of Object.keys(ev.splits)) {
      const s = ev.splits[k];
      if (!s) continue;
      const num = Number(s.numerator), den = Number(s.denominator);
      const at = (typeof s.date === 'number' && isFinite(s.date)) ? s.date : Number(k);
      if (!(num > 0) || !(den > 0) || !isFinite(at)) continue;
      const ratio = num / den;
      if (!isFinite(ratio) || ratio === 1) continue;
      splits.push({ t: at * 1000, day: btDayKey(at * 1000, tz), num, den, ratio,
        status: (ratio > 50 || ratio < 1 / 50) ? 'ignored' : 'reflected' });
    }
    splits.sort((a, b) => a.t - b.t);
  }
  const g = btDropGlitches(bars, splits.filter(s => s.status === 'reflected').map(s => s.day));
  bars = g.bars;
  if (bars.length < 2) return null;
  const unitBars = divisor === 100 ? btRepairUnits(bars, meta.regularMarketPrice / divisor) : 0;
  const lastDay = bars[bars.length - 1].day;
  // Dividends, in the same units as the prices (JSE: cents -> rand).
  let dividends = [];
  if (ev.dividends && typeof ev.dividends === 'object') {
    for (const k of Object.keys(ev.dividends)) {
      const d = ev.dividends[k];
      if (!d) continue;
      const amt = Number(d.amount);
      const at = (typeof d.date === 'number' && isFinite(d.date)) ? d.date : Number(k);
      if (!(amt > 0) || !isFinite(amt) || !isFinite(at)) continue;
      const day = btDayKey(at * 1000, tz);
      if (day > lastDay) continue;            // declared, not yet ex
      dividends.push({ t: at * 1000, day, amount: amt / divisor });
    }
    dividends.sort((a, b) => a.t - b.t);
  }
  const dd = btDedupeDividends(dividends);
  dividends = dd.list;
  const repairedSplits = btRepairSplits(bars, dividends, splits);
  // A single payment over 60% of the share price is a units error, not income:
  // reinvesting it would invent shares.
  let suspectDividends = 0;
  dividends = dividends.filter(d => {
    let idx = btLastOnOrBefore(bars, d.day);
    if (idx < 0) idx = 0;
    const ok = d.amount <= 0.6 * bars[idx].close;
    if (!ok) suspectDividends++;
    return ok;
  });
  return {
    symbol: typeof meta.symbol === 'string' ? meta.symbol : null,
    name: meta.longName || meta.shortName || null,
    currency, rawCurrency: rawCcy, divisor, tz,
    firstTradeDate: (typeof meta.firstTradeDate === 'number' && isFinite(meta.firstTradeDate)) ? meta.firstTradeDate * 1000 : null,
    bars, dividends, splits,
    quality: {
      droppedBars: g.dropped,
      unitBars,
      duplicateDividends: dd.removed,
      suspectDividends,
      repairedSplits,
      ignoredSplits: splits.filter(s => s.status === 'ignored').length
    }
  };
}

// A plan as the form and the saved list store it, with every field clamped to
// something the engine can run. Unknown keys are dropped.
function normalizeBacktestPlan(p, market) {
  const src = p || {};
  const num = (v, lo, hi, dflt) => {
    const n = typeof v === 'string' ? parseDecimal(v) : Number(v);
    if (!isFinite(n)) return dflt;
    return Math.min(hi, Math.max(lo, n));
  };
  const ym = v => (typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v)) ? v : '';
  const mode = BACKTEST_DIV_MODES.indexOf(src.divMode) >= 0 ? src.divMode : 'reinvest';
  return {
    amount: num(src.amount, 0, 1e12, 0),
    initial: num(src.initial, 0, 1e12, 0),
    startMonth: ym(src.startMonth),
    endMonth: ym(src.endMonth),
    buyDay: Math.round(num(src.buyDay, 1, 28, 1)),
    divMode: mode,
    taxPct: num(src.taxPct, 0, 100, backtestDefaultTaxPct(market)),
    feePct: num(src.feePct, 0, 20, 0)
  };
}

// The monthly buy dates: for each month from startMonth to endMonth (blank =
// up to the latest bar), the first trading day on/after the buy day, each for
// plan.amount (the starting lump sum is added by simulateBacktest). A month
// that ends before the price history begins is skipped (the share did not
// trade yet); a buy day after the latest bar is the future, which ends the plan.
function backtestSchedule(series, plan) {
  const bars = series.bars;
  const firstDay = bars[0].day, lastDay = bars[bars.length - 1].day;
  const lastMonth = lastDay.slice(0, 7);
  const end = plan.endMonth && plan.endMonth < lastMonth ? plan.endMonth : lastMonth;
  const buys = [];
  let skipped = 0;
  if (!plan.startMonth) return { buys, skipped };
  for (let ym = plan.startMonth; ym <= end; ym = btNextMonth(ym)) {
    const dim = btDaysInMonth(ym);
    if (ym + '-' + btPad2(dim) < firstDay) { skipped++; continue; }
    const idx = btFirstOnOrAfter(bars, ym + '-' + btPad2(Math.min(plan.buyDay, dim)));
    if (idx < 0) break;
    buys.push({ idx, amount: plan.amount, month: ym });
  }
  return { buys, skipped };
}

// Money-weighted annual return of dated cash flows (negative = paid in). Plain
// bisection on NPV: robust for any flow pattern this engine produces, and a few
// hundred flows x 200 steps costs nothing. null when it cannot be defined.
function backtestXirr(flows) {
  const pts = [];
  let t0 = null;
  for (const f of flows || []) {
    if (!f || !isFinite(f.amount) || f.amount === 0 || typeof f.day !== 'string') continue;
    const ms = btDayMs(f.day);
    if (!isFinite(ms)) continue;
    if (t0 == null || ms < t0) t0 = ms;
    pts.push({ ms, a: f.amount });
  }
  if (!pts.some(p => p.a < 0) || !pts.some(p => p.a > 0)) return null;
  const yrs = pts.map(p => ({ y: (p.ms - t0) / (BT_YEAR_DAYS * BT_DAY_MS), a: p.a }));
  const npv = r => yrs.reduce((s, p) => s + p.a / Math.pow(1 + r, p.y), 0);
  let lo = -0.9999, hi = 10, fLo = npv(lo), fHi = npv(hi);
  for (let k = 0; k < 6 && fLo * fHi > 0; k++) { hi *= 4; fHi = npv(hi); }
  if (!isFinite(fLo) || !isFinite(fHi) || fLo * fHi > 0) return null;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2, fm = npv(mid);
    if (fm === 0 || hi - lo < 1e-10) return mid;
    if ((fLo < 0) === (fm < 0)) { lo = mid; fLo = fm; } else { hi = mid; fHi = fm; }
  }
  return (lo + hi) / 2;
}

// Replay buys + dividends bar by bar up to endIdx. On a bar, dividends going ex
// that day (or on a non-trading day since the last bar) are settled BEFORE the
// day's buy: shares bought on the ex-date are not entitled.
//   reinvest: the after-tax dividend buys shares at that bar's close (less costs)
//   scrip:    the GROSS dividend becomes shares, no tax and no costs
//   payout:   the after-tax dividend is kept as cash beside the shares
function btRun(series, buys, o) {
  const bars = series.bars, divs = series.dividends || [];
  const mode = o.divMode;
  const tax = mode === 'scrip' ? 0 : o.taxPct;
  const fee = o.feePct;
  const endIdx = o.endIdx;
  let shares = 0, cash = 0, invested = 0, costs = 0, boughtShares = 0, boughtNet = 0;
  let dGross = 0, dTax = 0, dNet = 0, dReinvested = 0, dCash = 0, dCount = 0;
  const log = [], flows = [], timeline = [];
  const startIdx = buys.length ? buys[0].idx : endIdx + 1;
  let di = 0;
  const before = startIdx > 0 ? bars[startIdx - 1].day : '';
  while (di < divs.length && divs[di].day <= before) di++;
  let bi = 0;
  for (let i = startIdx; i <= endIdx; i++) {
    const b = bars[i];
    while (di < divs.length && divs[di].day <= b.day) {
      const d = divs[di++];
      if (!(shares > 0)) continue;
      const gross = shares * d.amount, t = gross * tax / 100, net = gross - t;
      dGross += gross; dTax += t; dNet += net; dCount++;
      const entry = { type: 'div', day: d.day, perShare: d.amount, shares, gross, tax: t, net, price: b.close, added: 0, fee: 0 };
      if (mode === 'payout') {
        cash += net; dCash += net;
        flows.push({ day: b.day, amount: net });
      } else {
        const put = mode === 'scrip' ? gross : net;
        const f = mode === 'scrip' ? 0 : put * fee / 100;
        const add = (put - f) / b.close;
        shares += add; dReinvested += put; costs += f;
        entry.added = add; entry.fee = f;
      }
      log.push(entry);
    }
    while (bi < buys.length && buys[bi].idx === i) {
      const amt = buys[bi++].amount, f = amt * fee / 100, add = (amt - f) / b.close;
      shares += add; invested += amt; costs += f; boughtShares += add; boughtNet += amt - f;
      flows.push({ day: b.day, amount: -amt });
      log.push({ type: 'buy', day: b.day, price: b.close, amount: amt, fee: f, shares: add });
    }
    const next = bars[i + 1];
    if (i === endIdx || !next || next.day.slice(0, 7) !== b.day.slice(0, 7)) {
      timeline.push({ day: b.day, value: shares * b.close + cash, invested, cash });
    }
  }
  const last = bars[endIdx];
  const value = shares * last.close;
  const total = value + cash;
  if (value > 0) flows.push({ day: last.day, amount: value });
  const firstDay = buys.length ? bars[buys[0].idx].day : last.day;
  return {
    shares, value, cash, total, invested, costs,
    gain: total - invested,
    gainPct: invested > 0 ? (total - invested) / invested : null,
    avgPrice: boughtShares > 0 ? boughtNet / boughtShares : null,
    dividends: { gross: dGross, tax: dTax, net: dNet, reinvested: dReinvested, paidOut: dCash, count: dCount },
    annualReturn: backtestXirr(flows),
    years: btDaysBetween(firstDay, last.day) / BT_YEAR_DAYS,
    firstDay, lastDay: last.day, lastClose: last.close,
    log, timeline
  };
}

// The whole calculation. A plan that cannot run returns { ok: false, reason }:
// a REASON the view words inline, deliberately not the `code` of a mutator
// outcome (those are toasts, and describe-outcome.test.mjs holds every `code:`
// in a runtime file to having toast copy). `opts.onlyMonths` (a Set of 'YYYY-MM') limits the buys
// to the months the share itself was bought in, and `opts.endDay` values on or
// before that day - together they keep a benchmark run on exactly the same
// footing as the share it is compared with.
function simulateBacktest(series, rawPlan, opts) {
  const o = opts || {};
  if (!series || !Array.isArray(series.bars) || series.bars.length < 2) return { ok: false, reason: 'no-data' };
  const plan = normalizeBacktestPlan(rawPlan, o.market);
  if (!(plan.amount > 0) && !(plan.initial > 0)) return { ok: false, reason: 'bad-amount' };
  if (!plan.startMonth) return { ok: false, reason: 'bad-start' };
  if (plan.endMonth && plan.endMonth < plan.startMonth) return { ok: false, reason: 'end-before-start' };
  const bars = series.bars;
  let endIdx = bars.length - 1;
  if (o.endDay) {
    const k = btLastOnOrBefore(bars, o.endDay);
    if (k >= 0) endIdx = k;
  }
  const sched = backtestSchedule(series, plan);
  let buys = sched.buys.filter(b => b.idx <= endIdx);
  if (o.onlyMonths) buys = buys.filter(b => o.onlyMonths.has(b.month));
  // The starting lump sum rides the first month actually bought (after the
  // filters, so an aligned benchmark run can never lose it).
  if (buys.length && plan.initial > 0) buys[0] = Object.assign({}, buys[0], { amount: buys[0].amount + plan.initial });
  buys = buys.filter(b => b.amount > 0);
  if (!buys.length) {
    const reason = sched.skipped > 0 ? 'before-data' : (plan.startMonth > bars[endIdx].day.slice(0, 7) ? 'future-start' : 'no-buys');
    return { ok: false, reason, skipped: sched.skipped, firstDay: bars[0].day, lastDay: bars[endIdx].day };
  }
  const runOpts = { divMode: plan.divMode, taxPct: plan.taxPct, feePct: plan.feePct, endIdx };
  const main = btRun(series, buys, runOpts);
  // Same money, all of it on the first buy date.
  const lump = btRun(series, [{ idx: buys[0].idx, amount: main.invested, month: buys[0].month }], runOpts);
  // Dividend income at today's rate: the yearly run rate per share (see
  // btRunRate), on the shares this plan holds now.
  const lastDay = bars[endIdx].day;
  const divs = series.dividends || [];
  const perShare = divs.length ? (btRunRate(divs, lastDay, btPayFrequency(divs), bars[0].day) || 0) : 0;
  const annualIncome = perShare * main.shares;
  return Object.assign({ ok: true }, main, {
    plan,
    currency: series.currency,
    buys: buys.length,
    skipped: sched.skipped,
    buyMonths: buys.map(b => b.month),
    lastBuyDay: bars[buys[buys.length - 1].idx].day,
    lumpSum: {
      invested: lump.invested, value: lump.value, cash: lump.cash, total: lump.total, gain: lump.gain,
      gainPct: lump.gainPct, annualReturn: lump.annualReturn, shares: lump.shares, day: lump.firstDay
    },
    income: {
      perShare,
      annual: annualIncome,
      annualAfterTax: annualIncome * (1 - (plan.divMode === 'scrip' ? 0 : plan.taxPct) / 100),
      yieldOnCost: main.invested > 0 ? annualIncome / main.invested : null
    },
    splits: (series.splits || []).filter(s => s.status !== 'ignored' && s.day > main.firstDay && s.day <= lastDay)
  });
}

// Total-return index: gross dividends reinvested at the ex-date close. Every
// long-run statistic below reads this, never Yahoo's adjclose (see the header).
function backtestTotalReturn(series) {
  const bars = series.bars, divs = series.dividends || [];
  const out = [];
  let tr = 1, di = 0;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    let paid = 0;
    while (di < divs.length && divs[di].day <= b.day) { if (i > 0) paid += divs[di].amount; di++; }
    if (i > 0) tr *= (b.close + paid) / bars[i - 1].close;
    out.push({ day: b.day, close: b.close, tr });
  }
  return out;
}
function btStd(xs) {
  if (xs.length < 2) return null;
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) * (x - m), 0) / (xs.length - 1));
}
// How many payments a year: 365 over the median gap between payments, so a
// stray special dividend cannot move it. 1 when there is too little to tell.
function btPayFrequency(divs) {
  if (!divs || divs.length < 2) return 1;
  const gaps = [];
  for (let i = 1; i < divs.length; i++) {
    const g = btDaysBetween(divs[i - 1].day, divs[i].day);
    if (g > 0) gaps.push(g);
  }
  if (!gaps.length) return 1;
  gaps.sort((a, b) => a - b);
  const mid = gaps.length >> 1;
  const median = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
  return Math.min(12, Math.max(1, Math.round(BT_YEAR_DAYS / median)));
}
// The yearly dividend per share as of `endDay`: the last `freq` payments in the
// 400 days before it. Counting PAYMENTS, not calendar days, is the point: a
// monthly payer whose ex-dates drift from the 30th to the 1st (O, mid-2024) has
// 11 payments in one calendar year and 13 in the next, and a calendar sum reads
// that as a cut followed by a raise. Fewer than `freq` payments in the window
// means some were skipped, which IS a cut. null when the history does not reach
// back far enough to say.
function btRunRate(divs, endDay, freq, firstDay) {
  const start = btAddDays(endDay, -400);
  if (firstDay > btAddDays(start, 45)) return null;
  const inWin = (divs || []).filter(d => d.day > start && d.day <= endDay);
  return inWin.slice(-freq).reduce((sum, d) => sum + d.amount, 0);
}
// The dividend record: the yearly run rate at each COMPLETE year's end (a year
// counts once the history covers its last week), its growth, and how often it
// rose or fell. Raises/cuts tolerate 0.5% so float noise is not a "raise".
function btDividendStats(series) {
  const bars = series.bars, divs = series.dividends || [];
  const first = bars[0].day, last = bars[bars.length - 1].day, lastClose = bars[bars.length - 1].close;
  const freq = btPayFrequency(divs);
  const annualNow = divs.length ? (btRunRate(divs, last, freq, first) || 0) : 0;
  const lastYear = +last.slice(0, 4) - (last.slice(5) >= '12-24' ? 0 : 1);
  const years = [];
  for (let y = +first.slice(0, 4); y <= lastYear; y++) {
    const rr = btRunRate(divs, y + '-12-31', freq, first);
    if (rr != null) years.push({ year: y, dps: rr });
  }
  const growth = n => {
    if (years.length < n + 1) return null;
    const a = years[years.length - 1 - n].dps, b = years[years.length - 1].dps;
    return a > 0 && b > 0 ? Math.pow(b / a, 1 / n) - 1 : null;
  };
  let raises = 0, cuts = 0, flat = 0, streak = 0;
  for (let i = 1; i < years.length; i++) {
    const a = years[i - 1].dps, b = years[i].dps;
    if (!(a > 0) && !(b > 0)) continue;
    if (b > a * 1.005) raises++;
    else if (b < a * 0.995) cuts++;
    else flat++;
  }
  for (let i = years.length - 1; i >= 1; i--) {
    if (years[i - 1].dps > 0 && years[i].dps > years[i - 1].dps * 1.005) streak++;
    else break;
  }
  return {
    pays: divs.length > 0,
    freq,
    annual: annualNow,
    yield: lastClose > 0 ? annualNow / lastClose : null,
    years, growth5: growth(5), growth10: growth(10),
    raises, cuts, flat, streak,
    paidYears: years.filter(y => y.dps > 0).length,
    lastPaid: divs.length ? divs[divs.length - 1].day : null
  };
}
// The share's long-run record over the whole fetched history: annualised total
// return over 1/3/5/10 years, how often a 1- and 5-year hold made money, the
// worst fall and its recovery, volatility, calendar-year returns, and the
// dividend record. Pure and independent of any plan.
function analyzeBacktestSeries(series) {
  if (!series || !Array.isArray(series.bars) || series.bars.length < 2) return null;
  const pts = backtestTotalReturn(series);
  const first = pts[0], last = pts[pts.length - 1];
  const months = pts.filter((p, i) => i === pts.length - 1 || pts[i + 1].day.slice(0, 7) !== p.day.slice(0, 7));
  const trailing = {};
  [1, 3, 5, 10].forEach(y => {
    const target = btAddDays(last.day, -Math.round(y * BT_YEAR_DAYS));
    if (first.day > btAddDays(target, 10)) { trailing[y] = null; return; }
    const k = btLastOnOrBefore(pts, target);
    const p = pts[k >= 0 ? k : 0];
    const yrs = btDaysBetween(p.day, last.day) / BT_YEAR_DAYS;
    trailing[y] = yrs > 0 ? {
      tr: Math.pow(last.tr / p.tr, 1 / yrs) - 1,
      price: Math.pow(last.close / p.close, 1 / yrs) - 1,
      from: p.day
    } : null;
  });
  const rolling = w => {
    if (months.length <= w) return null;
    let pos = 0, n = 0, best = -Infinity, worst = Infinity;
    for (let i = w; i < months.length; i++) {
      const r = months[i].tr / months[i - w].tr - 1;
      n++;
      if (r > 0) pos++;
      if (r > best) best = r;
      if (r < worst) worst = r;
    }
    const ann = r => Math.pow(1 + r, 12 / w) - 1;
    return { months: w, windows: n, positive: pos, pctPositive: pos / n, best, worst, bestAnnual: ann(best), worstAnnual: ann(worst) };
  };
  // The index is a running product, so a price that returns EXACTLY to its old
  // high lands a hair under it in floating point; every comparison against a
  // high carries a relative tolerance, or "recovered" slides to the next rally.
  const EPS = 1e-9;
  let peak = pts[0], maxDd = 0, ddPeak = null, ddTrough = null;
  for (const p of pts) {
    if (p.tr > peak.tr * (1 + EPS)) peak = p;
    const dd = p.tr / peak.tr - 1;
    if (dd < maxDd - EPS) { maxDd = dd; ddPeak = peak; ddTrough = p; }
  }
  let recovered = null;
  if (ddTrough) {
    for (let i = pts.indexOf(ddTrough) + 1; i < pts.length; i++) {
      if (pts[i].tr >= ddPeak.tr * (1 - EPS)) { recovered = pts[i]; break; }
    }
  }
  let high = pts[0];
  for (const p of pts) if (p.tr > high.tr * (1 + EPS)) high = p;
  const offHigh = last.tr / high.tr - 1;
  const monthly = [];
  for (let i = 1; i < months.length; i++) monthly.push(months[i].tr / months[i - 1].tr - 1);
  const sd = monthly.length >= 6 ? btStd(monthly) : null;
  const yearEnd = {};
  for (const p of pts) yearEnd[p.day.slice(0, 4)] = p;
  const calendar = [];
  const firstY = +first.day.slice(0, 4), lastY = +last.day.slice(0, 4);
  for (let y = firstY; y <= lastY; y++) {
    const end = yearEnd[String(y)];
    if (!end) continue;
    let base = yearEnd[String(y - 1)];
    if (!base) {
      if (first.day.slice(0, 4) !== String(y) || first.day.slice(5) > '01-07') continue;
      base = first;
    }
    calendar.push({ year: y, tr: end.tr / base.tr - 1, partial: y === lastY && last.day.slice(5) < '12-24' });
  }
  const full = calendar.filter(c => !c.partial);
  const pick = cmp => full.reduce((a, c) => (a == null || cmp(c.tr, a.tr) ? c : a), null);
  return {
    from: first.day, to: last.day,
    years: btDaysBetween(first.day, last.day) / BT_YEAR_DAYS,
    trailing,
    rolling: { y1: rolling(12), y5: rolling(60) },
    drawdown: ddTrough ? {
      maxPct: maxDd, peakDay: ddPeak.day, troughDay: ddTrough.day,
      recoveredDay: recovered ? recovered.day : null,
      recoveryMonths: recovered ? btDaysBetween(ddTrough.day, recovered.day) / 30.44 : null,
      currentPct: offHigh > -EPS ? 0 : offHigh, highDay: high.day
    } : { maxPct: 0, peakDay: null, troughDay: null, recoveredDay: null, recoveryMonths: null, currentPct: 0, highDay: high.day },
    volatility: sd == null ? null : sd * Math.sqrt(12),
    calendar,
    bestYear: pick((a, b) => a > b),
    worstYear: pick((a, b) => a < b),
    dividends: btDividendStats(series)
  };
}

  const PBCore = {
    QUOTE_PRICE_FIELDS,
    convertQuoteCcy,
    TRIGGER_COOLDOWN_MS,
    SESSIONS,
    marketOpen,
    anyMarketOpen,
    marketSession,
    tradedToday,
    quoteTradedToday,
    quoteSessionState,
    quoteSettled,
    quoteOvernightFresh,
    OVERNIGHT_POLL_MS,
    quoteOlderThan,
    lastSessionDay,
    prioritizeSweep,
    hasExtendedSession,
    extMoveEstimate,
    regularSessionStartedToday,
    fmtAgo,
    refreshChipState,
    newestFetchedAt,
    priceKey,
    buildFetchPlan,
    backgroundCheckable,
    evaluateAlerts,
    centDivisor,
    yahooSymbol,
    usClassTicker,
    WORKER_VERSION,
    cryptoTickerFromYahoo,
    CRYPTO_YAHOO,
    priceDecimals,
    fmtPrice,
    priceInputValue,
    fmtQty,
    saleCashPools, saleCashTotal, saleCashFor, saleCashAsks, tagBuys, buysAfterSales, fillCoinCurrency, saleProfits, incomeSummary, costSummary, cardDeposits, averageCost, tfsaContributions, buyCost, recordGap, dollarSales, restoreReportBuys, settleSaleCash, withDayRate, reportSpans, outsideReports, unfunded, settleCoinCurrency, reviewRecords, repairLoggedDeposits, relogDeposits, forexGain, ratesOnDays, parseLiveRates, soldRecord, withSaleCost, undoSale, boughtRecord, undoBuy,
    splitBuy,
    parseSplitEvents,
    pendingSplit,
    answerSplit,
    contributionsNeedingRate,
    fxRateOnDay,
    sameUnderlyingExchange,
    pLimit,
    MARKET_CURRENCY,
    convertCcy,
    contribInDisplay,
    marketCurrency,
    positionCostCcy,
    valuePositionInCostCcy,
    growthListings, growthSeries, growthCutoff, growthWindow,
    resolvePositionUpdates,
    mergeCostBasis,
    mergeTopUp,
    mergeDuplicatePositions,
    applySale,
    applyPositionEdit,
    applyCryptoTrades,
    localDateKey,
    buildDailyBars,
    marketDayKey,
    weekdaysBetween,
    regularTickAfterBars,
    yahooPreviousClose,
    derivePrevClose,
    deriveDayMove,
    plausiblePriceMove,
    guardQuote,
    resolveTradingWindows,
    lastCloseInWindow,
    deriveIntradayExt,
    deriveOvernightExt,
    parseYahooQuote,
    parseDecimal,
    cleanAmountInput,
    amountInputHint,
    parseFundamentalsTimeseries,
    mergeFundamentals,
    baseCurrencyCode,
    fundamentalsMoney, marketCapSymbols, parseMarketCap, CAP_COLUMNS,
    SECTOR_COLUMNS, parseSectorScan, parseSectorSearch, matchFundSplit, splitRows,
    INDEX_COLUMNS, indexSplit, indexSplitOk, listingFromTv, parseSectorText,
    HEAT_PERIODS, HEAT_COLUMNS, parseHeatScan, basketMove, heatBreadth, heatGroups, squarify, heatLayout, heatSymbols, parseHeatMoves,
    parseDividendEvents,
    parseSAForecast,
    parseSAOverviewEarnings,
    ROTATION_THRESHOLDS,
    THIN_SECTOR_MIN_NAMES,
    THIN_SECTOR_MIN_SHARE,
    QUOTE_SETTLE_GRACE_MS,
    rotationSessionDay,
    aggregateSectorSnapshot,
    classifyRotation,
    pairFlows,
    buildRotationFetchPlan,
    buildIntradaySeries,
    combineSectorSeries,
    downsampleRotationSeries,
    rotationSummary,
    buildHoldingsTable,
    holdingsTableText,
    HOLDINGS_TABLE_HEADERS,
    BACKTEST_DIV_MODES,
    BACKTEST_BENCHMARKS,
    backtestDefaultTaxPct,
    backtestBenchmark,
    parseBacktestChart,
    normalizeBacktestPlan,
    backtestSchedule,
    backtestXirr,
    simulateBacktest,
    backtestTotalReturn,
    analyzeBacktestSeries
  };

  // Dual export: CommonJS for the Worker bundler + Node tests; global for the
  // browser (loaded via <script src="./pb-core.js"> before app.js).
  if (typeof module !== 'undefined' && module.exports) module.exports = PBCore;
  if (typeof globalThis !== 'undefined') globalThis.PBCore = PBCore;
})();
