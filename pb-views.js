// pb-views.js - extracted view-component bucket (Phase 4). Browser-only classic script.
// Registers window.PBViews.<View> and reads shared app.js primitives from window.PBApp
// at render time (bridge). data.js/PBStore globals are read directly, not via the bridge.
(function () {
  const { useEffect, useRef, useState, useMemo, useCallback, useLayoutEffect } = React; // UMD global; views use these hooks unqualified
// PBCore/PBData module globals used by the extracted Heatmap view (Phase 4 inc 23).
const convertCcy = PBCore.convertCcy;
const positionCostCcy = PBCore.positionCostCcy;
const marketCurrency = PBCore.marketCurrency;
const priceKey = PBCore.priceKey;
const fetchQuoteBatchLight = PBData.fetchQuoteBatchLight;
// More PBCore/PBContent/PBData module globals for the extracted Dashboard view (Phase 4 inc 24).
const CURRENCY_SYMBOLS = PBContent.CURRENCY_SYMBOLS;
const MARKET_CURRENCY = PBCore.MARKET_CURRENCY;
const contribInDisplay = PBCore.contribInDisplay;
const quoteTradedToday = PBCore.quoteTradedToday;
const marketDayKey = PBCore.marketDayKey;
// Session phase for the day chip's "At close" note (see DayChipNote).
const marketSession = PBCore.marketSession;
// Which session a quote's day move belongs to ('live' | 'atClose' | 'stale' |
// 'none'). Every surface that renders a day % must go through this -- the rows
// used to decide from the wall clock alone and printed stale moves as live ones.
const quoteSessionState = PBCore.quoteSessionState;
// The day % a row would actually SHOW, or null. Sorts and the Gainers/Losers
// filters ranked on raw changePct, so a row withholding a 'stale' (session-
// behind) move as "\u2014" could still top "Today's move" or pass "Gainers today".
const shownDayPct = (q, market) => (q && typeof q.changePct === 'number' && isFinite(q.changePct)
  && quoteSessionState(q, market) !== 'stale') ? q.changePct : null;
const fetchHistory = PBData.fetchHistory;
// PBContent/PBCore module globals for the extracted Current (Holdings) view (Phase 4 inc 25).
const MARKETS = PBContent.MARKETS;
const valuePositionInCostCcy = PBCore.valuePositionInCostCcy;
// PBCore module global for the extracted Watchlist view (Phase 4 inc 26).
const parseDecimal = PBCore.parseDecimal;
// PBData module global for the relocated shared holding rows (Phase 4 inc 28).
const isUnitTrustId = PBData.isUnitTrustId;
// PBContent module global for the instrument logo pack.
const logoFor = PBContent.logoFor;
// ─── Hot Topics ──────────────────────────────────────────────────────────────
// Earnings countdown across mega-caps + your names + JSE, a scheduled macro
// calendar (Fed/ECB/BOJ/BoE/SARB + data/energy), and AI-surfaced market-moving
// news. Self-refreshes via the parent's 3h TTL cache; pull-to-refresh on demand.
const HOT_TAG_LABEL = {
  Fed: 'FED', ECB: 'ECB', BOJ: 'BOJ', BOE: 'BoE', SARB: 'SARB',
  Data: 'DATA', Energy: 'ENERGY', Geo: 'GEO', Event: 'EVENT'
};
function hotCountdown(diff) {
  if (isNaN(diff)) return '';
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return `in ${diff}d`;
}
function HotTopicsView(_refHT) {
  const { Icon, timeAgo, hotToDate, hotDayDiff, prettyName } = window.PBApp;
  let { hot, onLoad, onOpenDetail, perplexityKey, onOpenAlerts, toast } = _refHT;
  const prices = PBStore.usePricesMap();
  const onLoadRef = useRef(onLoad);
  useEffect(() => { onLoadRef.current = onLoad; }, [onLoad]);
  useEffect(() => { onLoadRef.current && onLoadRef.current(); }, []);
  const doRefresh = () => {
    if (hot && hot.loading) return;
    if (toast) toast('Refreshing Hot Topics…');
    onLoadRef.current && onLoadRef.current(true);
  };
  const data = hot && hot.data;
  const loading = hot && hot.loading;
  const earnings = (data && data.earnings) || [];
  const earningsFailed = !!(data && data.earningsFailed);
  const macro = (data && data.macro) || [];
  const news = (data && data.news) || [];

  const updated = data && data.generatedAt
    ? `Updated ${timeAgo(new Date(data.generatedAt).toISOString())}` : '';

  // ── header ──
  const header = React.createElement("div", { className: "hot-header" },
    React.createElement("div", null,
      React.createElement("div", { className: "hot-title" }, "Hot Topics"),
      React.createElement("div", { className: "hot-sub" },
        data && data.aiUsed ? 'Live · AI + scheduled calendar' : 'Scheduled calendar · add a Perplexity key for live coverage'
      )
    ),
    React.createElement("button", {
      className: `icon-btn ${loading ? 'spin' : ''}`,
      "aria-label": "Refresh",
      disabled: loading,
      onClick: doRefresh
    }, React.createElement(Icon, { name: "refresh" }))
  );

  // ── earnings countdown ──
  const earnSection = React.createElement("div", { className: "hot-section" },
    React.createElement("div", { className: "eyebrow", style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
      React.createElement("span", null, "Earnings countdown"),
      React.createElement("span", { className: "hot-count" }, earnings.length ? `${earnings.length} in 30d` : '')
    ),
    earnings.length > 0
      ? React.createElement("div", { className: "hot-earn-grid" }, earnings.map((e, i) => {
          const diff = hotDayDiff(hotToDate(e.date));
          const q = prices[e.market + ':' + e.ticker];
          const urgent = diff <= 3;
          return React.createElement("div", {
            key: e.ticker + e.date + i,
            className: `hot-earn-card${urgent ? ' urgent' : ''}`,
            onClick: () => onOpenDetail(e.ticker, e.market)
          },
            React.createElement("div", { className: "hot-earn-top" },
              React.createElement("div", null,
                React.createElement("div", { className: "hot-earn-tkr" },
                  React.createElement("span", { className: "tkr" }, e.ticker),
                  e.market && e.market !== 'US' && React.createElement("span", { className: "market-badge" }, e.market),
                  e.yours && React.createElement("span", { className: "hot-yours" }, "Yours")
                ),
                e.company && React.createElement("div", { className: "hot-earn-name" }, prettyName(e.company))
              ),
              React.createElement("div", { className: `hot-cd${urgent ? ' urgent' : ''}` }, hotCountdown(diff))
            ),
            React.createElement("div", { className: "hot-earn-bottom" },
              React.createElement("span", { className: "hot-earn-date" },
                hotToDate(e.date) ? hotToDate(e.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : ''
              ),
              e.when && e.when !== 'TBD' && React.createElement("span", { className: "hot-when" }, e.when),
              shownDayPct(q, e.market || 'US') != null && React.createElement("span", {
                className: `hot-chg ${q.changePct >= 0 ? 'up' : 'down'}`
              }, (q.changePct >= 0 ? '+' : '') + q.changePct.toFixed(2) + '%')
            )
          );
        }))
      : React.createElement("div", { className: "hot-empty" },
          loading ? waiting('earnings') : earningsFailed ? 'Couldn’t load earnings dates. Tap refresh to try again.' : 'No big-name earnings in the next 30 days.')
  );

  // ── macro calendar ──
  const macroSection = React.createElement("div", { className: "hot-section" },
    React.createElement("div", { className: "eyebrow" }, "Macro & events"),
    macro.length > 0
      ? React.createElement("div", { className: "hot-event-list" }, macro.map((m, i) => {
          const d = hotToDate(m.date);
          const diff = hotDayDiff(d);
          const t = (m.type || 'Event');
          const urgent = diff <= 2;
          return React.createElement("div", { key: m.date + m.title + i, className: "hot-event" },
            React.createElement("div", { className: "hot-event-when" },
              React.createElement("div", { className: "hot-event-day" }, d ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''),
              React.createElement("div", { className: `hot-event-cd${urgent ? ' urgent' : ''}` }, hotCountdown(diff))
            ),
            React.createElement("div", { className: "hot-event-body" },
              React.createElement("div", { className: "hot-event-title" }, m.title),
              m.detail && React.createElement("div", { className: "hot-event-detail" }, m.detail)
            ),
            React.createElement("span", { className: `hot-tag tag-${String(t).toLowerCase()}` }, HOT_TAG_LABEL[t] || String(t).toUpperCase())
          );
        }))
      : React.createElement("div", { className: "hot-empty" }, loading ? waiting('calendar') : 'No scheduled events.')
  );

  // ── what's moving (news) ──
  const newsSection = React.createElement("div", { className: "hot-section" },
    React.createElement("div", { className: "eyebrow" }, "What's moving"),
    news.length > 0
      ? React.createElement("div", null, news.map((n, i) => React.createElement("a", {
          key: i,
          href: /^https?:\/\//i.test(n.link || '') ? n.link : undefined, // only http(s): feed/AI-supplied text must never become a javascript: link
          target: "_blank", rel: "noopener",
          className: "news-item news-item-ai"
        },
          React.createElement("div", { className: "news-title" }, React.createElement("span", { className: "news-ai-badge" }, "AI"), n.title),
          n.summary && React.createElement("div", { className: "news-summary" }, n.summary),
          React.createElement("div", { className: "news-meta" },
            React.createElement("span", null, n.source),
            n.pubDate && React.createElement(React.Fragment, null, React.createElement("span", null, "·"), React.createElement("span", null, timeAgo(n.pubDate))),
            React.createElement(Icon, { name: "external", size: 11 })
          )
        )))
      : React.createElement("div", { className: "hot-empty" },
          perplexityKey
            ? (loading ? waiting('news') : 'No market-moving headlines right now.')
            : React.createElement("span", null,
                "Add a Perplexity key to surface live market-moving & energy news. ",
                React.createElement("button", { className: "linklike", onClick: onOpenAlerts }, "Add key")
              ))
  );

  return React.createElement("div", { className: "hot-view" },
    header,
    earnSection,
    macroSection,
    newsSection,
    updated && React.createElement("div", { className: "hot-updated" }, updated)
  );
}

// New picks / Hedges / Rules / Thesis views lived here until 2026-09-08. All
// four tabs were removed from ALL_TABS in app.js and their views deleted with
// them; ruleSection (RulesView's private helper) went too. RISKS + PILLARS
// (data.js) and PBContent.RULES were their content and had no other reader, so
// they were removed in the same change. NEW_PICKS + HEDGES stay in data.js:
// the ticker search, the add-holding 'popular' list and the stock card's thesis
// blurb still read them. content.test.mjs pins all of this staying gone.
// ─── Market rotation ─────────────────────────────────────────────────────────
// "Where did money move today?" One tab that answers three questions the heatmap
// can't: is money flowing INTO the market, OUT of it, or just ROTATING between
// sectors — and if it's rotating, from which sectors into which. It reuses the
// heatmap's constituent universe (PB_DATA.HEATMAPS) and its light batch fetcher
// for the snapshot, plus 5-minute intraday bars for the "how it moved through the
// day" chart. All the number-crunching lives in PBCore (node-tested); this file
// is fetch orchestration + SVG. Flow is a price-based proxy (index weight x day
// move), NOT observed volume — labelled as an estimate throughout.
//
// Two rules this file holds to, because breaking either produced real bugs:
//   1. COLOUR HAS ONE MEANING. Emerald/rose say "the sign of this number".
//      Series identity is a separate categorical ramp (ROT_SERIES) that contains
//      no green and no red. The old palette spent emerald on "rank 1 inflow",
//      which painted negative percentages green whenever the snapshot rank and
//      the intraday value disagreed — which is routine, they have different
//      baselines and one of them includes extended hours.
//   2. TONE COMES FROM THE ROUNDED VALUE. -0.004 must not render as a red
//      "-0.00%"; it rounds to zero, so it reads flat.
const RE = React.createElement;
// Identity ramp: six hues, no green, no red. Sectors past the sixth mover fall
// through to ROT_DIM so the eye lands on what actually moved.
const ROT_SERIES = ['var(--rot-1)', 'var(--rot-2)', 'var(--rot-3)', 'var(--rot-4)', 'var(--rot-5)', 'var(--rot-6)'];
const ROT_DIM = 'var(--text-dim)';
const ROT_BENCH_KEY = '__bench';
function rotShort(sector) { return (PBContent.ROTATION_SECTOR_SHORT && PBContent.ROTATION_SECTOR_SHORT[sector]) || sector; }

// Round first, THEN take the sign — so a value that rounds to zero is flat, not
// a signed zero wearing a colour. Every formatter and every tone below goes
// through these two.
function rotRound(v, dp) {
  const f = Math.pow(10, dp);
  const r = Math.round(v * f) / f;
  return r === 0 ? 0 : r; // collapse -0
}
function rotTone(v, dp) {
  if (v == null || !isFinite(v)) return 'flat';
  const r = rotRound(v, dp == null ? 2 : dp);
  return r > 0 ? 'up' : r < 0 ? 'down' : 'flat';
}
function rotSign(r, signed) { return r < 0 ? '\u2212' : (signed && r > 0 ? '+' : ''); }
function rotPct(v, signed) {
  if (v == null || !isFinite(v)) return '\u2013';
  const r = rotRound(v, 2);
  return rotSign(r, signed) + Math.abs(r).toFixed(2) + '%';
}
function rotBn(sym, v, signed) {
  if (v == null || !isFinite(v)) return '\u2013';
  const mag = Math.abs(v);
  const dp = mag >= 100 ? 0 : mag >= 10 ? 1 : 2;
  const r = rotRound(v, dp);
  const a = Math.abs(r);
  // Four-digit billions stop being readable; roll to trillions.
  if (a >= 1000) return rotSign(r, signed) + sym + (a / 1000).toFixed(2) + 'tn';
  return rotSign(r, signed) + sym + a.toFixed(dp) + 'bn';
}
// Basis points of the index's own quoted cap. This is the honest unit for flow:
// the absolute bn figure inherits every error in the hand-maintained static caps
// in data.js, while the bps share only depends on their RELATIVE sizes, and the
// per-sector figures sum exactly to the market move in bp.
function rotContribBps(deltaCap, quotedWeight) {
  return quotedWeight > 0 ? deltaCap / quotedWeight * 10000 : null;
}
function rotBps(v, signed) {
  if (v == null || !isFinite(v)) return '\u2013';
  const r = Math.round(v);
  // A real but sub-basis-point flow is not zero. Printing '0bp' beside a
  // non-zero currency figure reads as a contradiction.
  if (r === 0 && v !== 0) return (v < 0 ? '\u2212' : (signed ? '+' : '')) + '<1bp';
  return rotSign(r, signed) + Math.abs(r) + 'bp';
}
function rotPctOf(frac) {
  return (frac == null || !isFinite(frac)) ? '\u2013' : Math.round(frac * 100) + '%';
}
// 'YYYY-MM-DD' market-day key -> 'Thu 30-10-2026'. The tab has to say WHICH
// session it is showing: before the bell (and all through US pre-market) the
// snapshot is the previous session's, while the chip beside it reads the
// market's current phase, and a bare "Pre-market" over yesterday's numbers read
// as today's.
function rotDay(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return '';
  const d = new Date(key + 'T12:00:00Z');
  if (!isFinite(d.getTime())) return '';
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()];
  return wd + ' ' + key.slice(8, 10) + '-' + key.slice(5, 7) + '-' + key.slice(0, 4);
}
// Below this many basis points of quoted index cap a flow is noise. It used to
// be an absolute 0.05bn, which is a different bar in every currency and index
// size: ~0.01bp of the S&P universe but ~0.5bp of the AEX one.
const ROT_MIN_FLOW_BP = 0.5;
function rotTime(ms, tz) {
  try { return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(ms)); }
  catch (_e) { return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
}
// sector -> identity colour, ranked by |estimated flow|. Thin sectors (one or two
// names wearing a sector's name — PBCore flags them) are deliberately excluded:
// giving a single stock a headline colour presents it as a sector signal.
function rotColors(classified) {
  const map = {};
  if (!classified) return map;
  const ranked = (classified.inflows || []).concat(classified.outflows || [])
    .filter(s => !s.thin)
    .slice().sort((a, b) => Math.abs(b.deltaCap) - Math.abs(a.deltaCap));
  let i = 0;
  for (const s of ranked) {
    if (i >= ROT_SERIES.length) break;
    if (map[s.sector]) continue;
    map[s.sector] = ROT_SERIES[i++];
  }
  return map;
}
// Fold each side to <=6 blocks (+ an "Others" bucket) and re-key the exact
// pairFlows ribbons onto the folded blocks. Sentinels for the two "Others"
// buckets can't collide with real GICS sector names. expandOut/expandIn let the
// user open a bucket instead of it being a dead end.
const ROT_OUT_OTHER = 'out-others', ROT_IN_OTHER = 'in-others';
function rotFlowDisplay(classified, flows, expandOut, expandIn) {
  const MAXSIDE = 6;
  function fold(arr, sentinel, expanded) {
    const mk = s => ({ sector: s.sector, label: rotShort(s.sector), amt: Math.abs(s.deltaCap), wPct: s.wPct, thin: !!s.thin });
    if (expanded || arr.length <= MAXSIDE) return { blocks: arr.map(mk), folded: new Set(), hidden: 0 };
    const head = arr.slice(0, MAXSIDE).map(mk);
    const tail = arr.slice(MAXSIDE);
    head.push({ sector: sentinel, label: 'Others (' + tail.length + ')', amt: tail.reduce((t, s) => t + Math.abs(s.deltaCap), 0), wPct: null, thin: false });
    return { blocks: head, folded: new Set(tail.map(s => s.sector)), hidden: tail.length };
  }
  const outF = fold(classified.outflows, ROT_OUT_OTHER, expandOut);
  const inF = fold(classified.inflows, ROT_IN_OTHER, expandIn);
  const rem = (name, folded, sentinel) => folded.has(name) ? sentinel : name;
  const agg = new Map();
  for (const f of (flows.flows || [])) {
    const from = rem(f.from, outF.folded, ROT_OUT_OTHER), to = rem(f.to, inF.folded, ROT_IN_OTHER);
    const key = from + ' ' + to;
    agg.set(key, (agg.get(key) || 0) + f.amount);
  }
  const ribbons = [...agg.entries()].map(([k, amount]) => { const parts = k.split(' '); return { from: parts[0], to: parts[1], amount }; });
  return { outBlocks: outF.blocks, inBlocks: inF.blocks, ribbons, outHidden: outF.hidden, inHidden: inF.hidden };
}

// Measures a container element via ResizeObserver, returning [ref, width].
// Bucket-private (Phase 4 inc 33): consumed only by pb-views.js components
// (RotationFlowDiagram, RotationIntradayChart) — moved off the
// window.PBApp bridge since it has no root-App and no pb-modals caller.
function useContainerWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return;
    const el = ref.current;
    // clientWidth and contentRect.width are both the inner content box (exclude
    // the border), so the treemap layout matches where absolutely-positioned
    // cells actually live — no off-by-border clipping at the right edge.
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(entries => {
      for (const entry of entries) setWidth(entry.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

// The rotation ribbons: outflow sectors stacked left (losing cap), inflow right
// (gaining), curved bands between them sized by estimated matched flow. Every
// ribbon and block is hoverable, focusable and keyboard-operable — this is the
// feature's signature visual and it used to be pointer-events: none, i.e. a
// picture you could not interrogate.
function RotationFlowDiagram(_p) {
  const { classified, flows, sym, quotedWeight, colorMap, highlight, onHighlight } = _p;
  const [wrapRef, width] = useContainerWidth();
  const [expandOut, setExpandOut] = useState(false);
  const [expandIn, setExpandIn] = useState(false);
  const [tip, setTip] = useState(null);
  const disp = useMemo(() => rotFlowDisplay(classified, flows, expandOut, expandIn), [classified, flows, expandOut, expandIn]);
  const W = Math.max(280, width || 0);
  const colW = Math.max(88, Math.min(160, W * 0.28));
  const maxRows = Math.max(disp.outBlocks.length, disp.inBlocks.length, 1);
  const H = Math.max(240, Math.min(420, 46 * maxRows));
  const GAP = 6, MINH = 26;
  function layoutSide(blocks) {
    const n = blocks.length;
    if (n === 0) return [];
    const avail = H - (n - 1) * GAP;
    const total = blocks.reduce((t, b) => t + b.amt, 0) || 1;
    let hs = blocks.map(b => Math.max(MINH, b.amt / total * avail));
    const sumH = hs.reduce((a, b) => a + b, 0) || 1;
    hs = hs.map(h => h * (avail / sumH));
    let y = 0; const out = [];
    for (let i = 0; i < n; i++) { out.push(Object.assign({}, blocks[i], { y, h: hs[i] })); y += hs[i] + GAP; }
    return out;
  }
  const els = [];
  const defs = [];
  if (width > 20) {
    const outL = layoutSide(disp.outBlocks), inL = layoutSide(disp.inBlocks);
    const outA = {}, inA = {};
    outL.forEach(b => { outA[b.sector] = { yTop: b.y, h: b.h, used: 0, sum: 0 }; });
    inL.forEach(b => { inA[b.sector] = { yTop: b.y, h: b.h, used: 0, sum: 0 }; });
    disp.ribbons.forEach(r => { if (outA[r.from]) outA[r.from].sum += r.amount; if (inA[r.to]) inA[r.to].sum += r.amount; });
    const x1 = colW, x2 = W - colW, dx = x2 - x1;
    // One gradient per source block, so a ribbon can be traced back to where it
    // came from. Previously every band shared one rose->emerald fill, which made
    // the diagram decorative rather than readable.
    const srcColor = name => (name === ROT_OUT_OTHER ? ROT_DIM : (colorMap[name] || ROT_DIM));
    outL.forEach((b, i) => {
      defs.push(RE('linearGradient', { key: 'g' + i, id: 'rotFlowGrad' + i, x1: '0', y1: '0', x2: '1', y2: '0' },
        RE('stop', { offset: '0%', stopColor: srcColor(b.sector), stopOpacity: 0.55 }),
        RE('stop', { offset: '100%', stopColor: srcColor(b.sector), stopOpacity: 0.12 })));
    });
    const gradIdx = {};
    outL.forEach((b, i) => { gradIdx[b.sector] = i; });
    const ribbons = disp.ribbons.slice().sort((a, b) => (outA[a.from] ? outA[a.from].yTop : 0) - (outA[b.from] ? outA[b.from].yTop : 0));
    ribbons.forEach((r, idx) => {
      const o = outA[r.from], iA = inA[r.to];
      if (!o || !iA || o.sum <= 0 || iA.sum <= 0) return;
      const sh = o.h * r.amount / o.sum, dh = iA.h * r.amount / iA.sum;
      const ys0 = o.yTop + o.used, ys1 = ys0 + sh; o.used += sh;
      const yd0 = iA.yTop + iA.used, yd1 = yd0 + dh; iA.used += dh;
      const d = 'M ' + x1 + ',' + ys0.toFixed(1) + ' C ' + (x1 + dx * 0.45) + ',' + ys0.toFixed(1) + ' ' + (x2 - dx * 0.45) + ',' + yd0.toFixed(1) + ' ' + x2 + ',' + yd0.toFixed(1) +
        ' L ' + x2 + ',' + yd1.toFixed(1) + ' C ' + (x2 - dx * 0.45) + ',' + yd1.toFixed(1) + ' ' + (x1 + dx * 0.45) + ',' + ys1.toFixed(1) + ' ' + x1 + ',' + ys1.toFixed(1) + ' Z';
      const dim = highlight && highlight !== r.from && highlight !== r.to;
      const tipFor = () => setTip({
        x: (x1 + x2) / 2 / W * 100,
        y: (ys0 + sh / 2 + yd0 + dh / 2) / 2,
        text: rotShort(r.from) + ' \u2192 ' + rotShort(r.to),
        sub: '~' + rotBps(rotContribBps(r.amount, quotedWeight)) + ' \u00b7 ' + rotBn(sym, r.amount) + ' est.'
      });
      els.push(RE('path', {
        key: 'r' + idx, d, className: 'rot-flow-ribbon' + (dim ? ' dim' : ''),
        fill: 'url(#rotFlowGrad' + (gradIdx[r.from] || 0) + ')',
        onPointerEnter: tipFor, onPointerMove: tipFor, onPointerLeave: () => setTip(null)
      }));
    });
    function drawBlocks(list, side) {
      list.forEach(b => {
        const x = side === 'out' ? 0 : W - colW;
        const isOther = b.sector === ROT_OUT_OTHER || b.sector === ROT_IN_OTHER;
        const dim = highlight && highlight !== b.sector;
        const act = isOther
          ? () => (side === 'out' ? setExpandOut(true) : setExpandIn(true))
          : () => onHighlight(highlight === b.sector ? null : b.sector);
        els.push(RE('rect', {
          key: side + b.sector, x, y: b.y, width: colW, height: b.h, rx: 9,
          className: 'rot-flow-block ' + side + (dim ? ' dim' : '') + (isOther ? ' other' : ''),
          role: 'button', tabIndex: 0,
          'aria-label': (isOther ? 'Expand ' + b.label : rotShort(b.sector) + ' ' + (side === 'out' ? 'outflow' : 'inflow') + ' ' + rotBn(sym, b.amt)),
          onClick: act,
          onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } },
          style: { cursor: 'pointer' }
        }));
        const cx = x + colW / 2;
        const twoLine = b.h >= 36;
        els.push(RE('text', { key: side + b.sector + 'n', x: cx, y: b.y + (twoLine ? b.h / 2 - 4 : b.h / 2 + 4), className: 'rot-flow-name', textAnchor: 'middle' },
          b.label));
        if (twoLine) els.push(RE('text', { key: side + b.sector + 'a', x: cx, y: b.y + b.h / 2 + 12, className: 'rot-flow-amt', textAnchor: 'middle' },
          rotBps(rotContribBps(side === 'out' ? -b.amt : b.amt, quotedWeight), true) + '  ' + rotBn(sym, side === 'out' ? -b.amt : b.amt, true)));
      });
    }
    drawBlocks(outL, 'out'); drawBlocks(inL, 'in');
    // One-sided session: no ribbons exist, so the empty side gets the whole free
    // region as a contained placeholder instead of a bare label on the narrow
    // column (which used to spill past the panel edge).
    if (outL.length === 0 || inL.length === 0) {
      const emptyIn = inL.length === 0;
      const ex0 = emptyIn ? colW + 16 : 0;
      const ex1 = emptyIn ? W : W - colW - 16;
      els.push(RE('rect', { key: 'empty-box', x: ex0, y: 0, width: ex1 - ex0, height: H, rx: 8, className: 'rot-flow-empty' }));
      els.push(RE('text', { key: 'empty-note', x: (ex0 + ex1) / 2, y: H / 2 + 4, className: 'rot-flow-note', textAnchor: 'middle' },
        emptyIn ? 'No measurable inflows' : 'No measurable outflows'));
    }
  }
  return RE('div', { ref: wrapRef, className: 'rot-flow-wrap' },
    width > 20 ? RE('svg', {
      className: 'rot-flow-svg', viewBox: '0 0 ' + W + ' ' + H, width: '100%', height: H,
      role: 'img', 'aria-label': 'Sector money-flow diagram', onPointerLeave: () => setTip(null)
    },
      RE('defs', null, defs), els) : null,
    tip ? RE('div', { className: 'rot-flow-tip', style: { left: tip.x + '%', top: tip.y + 'px' } },
      RE('span', { className: 'rot-tip-main' }, tip.text),
      RE('span', { className: 'rot-tip-sub' }, tip.sub)) : null,
    (disp.outHidden || disp.inHidden) ? null : ((expandOut || expandIn) ? RE('button', {
      className: 'rot-flow-collapse', onClick: () => { setExpandOut(false); setExpandIn(false); }
    }, 'Collapse') : null));
}

// Cumulative sector performance through the trading day, as one small sparkline
// per sector on a SHARED percentage scale. The overlay this replaced put eight
// lines into a single 210px box, where at phone width they crossed into a
// coloured tangle and the right-edge labels had to be nudged apart by an 11px
// de-overlap loop. Sharing the y-range keeps the comparison the overlay was for
// — a +2% sector visibly rides above a +0.1% one — while giving each line its
// own box to be legible in. Every series gets a row, including the sectors past
// the sixth mover, which the overlay drew dim and left with no value at all.
//
// The extended-hours tail is drawn dashed and the end labels report the
// REGULAR-session close, because the sector list beside this chart is
// regular-session anchored (fetchQuoteLight has no includePrePost). Reading a
// post-market number off the chart against a regular number in the list is the
// exact trap PBCore.deriveDayMove exists to prevent.
function RotationIntradayChart(_p) {
  const { built, colorMap, market, highlight, onHighlight } = _p;
  const [wrapRef, width] = useContainerWidth();
  // Name and value are fixed side columns; the spark takes what is left. The
  // SVG's coordinate width is derived from the same measurement the CSS grid
  // uses, so the viewBox tracks real pixels. preserveAspectRatio is 'none' on
  // purpose: the viewBox height equals the CSS height, so the vertical mapping
  // (the axis that carries the meaning) stays exact no matter how far the
  // column is from the estimate, and only the time axis stretches.
  const NAME_W = width && width < 360 ? 76 : 92;
  const VAL_W = 56, GAP = 8, H = 34, padY = 4;
  const W = Math.max(60, Math.round((width || 0) - NAME_W - VAL_W - GAP * 2));
  const ts = built && built.ts ? built.ts : [];
  const ready = width > 20 && ts.length >= 2;
  const tz = PBCore.SESSIONS[market] ? PBCore.SESSIONS[market].tz : undefined;
  const gridStyle = { gridTemplateColumns: NAME_W + 'px minmax(0, 1fr) ' + VAL_W + 'px' };
  let rows = [], regularStart = null, regularEnd = null;

  if (ready) {
    const rs = built.regularStart, re = built.regularEnd, lastTs = ts[ts.length - 1];
    const sessAt = built.sessionAt || [];
    const hasPost = sessAt.some(s => s === 'post');
    regularStart = rs; regularEnd = re;
    const xmin = rs != null ? Math.max(ts[0], rs - 3600000) : ts[0];
    const xmax = re != null ? Math.max(lastTs, re + (hasPost ? 3600000 : 0)) : lastTs;
    // One sweep over the benchmark and every series fixes the scale for all of
    // them. Same floor and padding as the overlay had, so a flat day still
    // reads as flat instead of amplifying noise to full height.
    let ymin = 0, ymax = 0;
    const consider = v => { if (v == null || !isFinite(v)) return; if (v < ymin) ymin = v; if (v > ymax) ymax = v; };
    for (let g = 0; g < ts.length; g++) {
      if (ts[g] < xmin || ts[g] > xmax) continue;
      consider(built.benchmark[g]);
      built.series.forEach(s => consider(s.cum[g]));
    }
    if (ymax - ymin < 0.2) { ymax += 0.5; ymin -= 0.5; }
    const py = (ymax - ymin) * 0.08; ymax += py; ymin -= py;
    const xS = t => (t - xmin) / (xmax - xmin || 1) * W;
    const yS = v => padY + (ymax - v) / (ymax - ymin || 1) * (H - padY * 2);

    const linePath = (cum, want) => {
      let d = '', pen = false;
      for (let g = 0; g < ts.length; g++) {
        if (ts[g] < xmin || ts[g] > xmax) continue;
        const inWant = want == null ? true : (want === 'regular' ? sessAt[g] === 'regular' : sessAt[g] !== 'regular');
        const v = cum[g];
        if (!inWant || v == null || !isFinite(v)) { pen = false; continue; }
        d += (pen ? ' L ' : ' M ') + xS(ts[g]).toFixed(1) + ',' + yS(v).toFixed(1);
        pen = true;
      }
      return d.trim();
    };
    // After the bell the value must be the REGULAR close, not the post print.
    const finalOf = cum => { for (let g = ts.length - 1; g >= 0; g--) { if (ts[g] > xmax) continue; if (cum[g] != null && isFinite(cum[g])) return cum[g]; } return null; };
    const labelVal = (cum, regClose) => (hasPost && regClose != null) ? regClose : finalOf(cum);

    const sortKey = v => (v == null || !isFinite(v)) ? -Infinity : v;
    const sectors = built.series.map(s => ({
      key: s.key, label: rotShort(s.key), cum: s.cum,
      val: labelVal(s.cum, s.regularClose), color: colorMap[s.key] || ROT_DIM, bench: false
    }));
    // Best to worst down the page, matching how the "By sector" Move sort reads.
    // Compared, never subtracted: -Infinity minus -Infinity is NaN, and a NaN
    // comparator silently leaves the array in input order.
    sectors.sort((a, b) => sortKey(b.val) > sortKey(a.val) ? 1 : sortKey(b.val) < sortKey(a.val) ? -1 : 0);
    // The market is the reference every other row is read against, so it is
    // pinned first rather than ranked among them.
    rows = [{
      key: ROT_BENCH_KEY, label: 'Market', cum: built.benchmark,
      val: labelVal(built.benchmark, built.benchmarkRegularClose), color: 'var(--text)', bench: true
    }].concat(sectors);
    rows = rows.map(r => {
      const kids = [RE('line', { key: 'z', className: 'rot-zero', x1: 0, y1: yS(0), x2: W, y2: yS(0) })];
      const dReg = linePath(r.cum, 'regular');
      if (dReg) kids.push(r.bench
        ? RE('path', { key: 'r', className: 'rot-line-bench', d: dReg, fill: 'none' })
        : RE('path', { key: 'r', className: 'rot-line', d: dReg, stroke: r.color, strokeWidth: 1.8, fill: 'none' }));
      const dExt = linePath(r.cum, 'ext');
      if (dExt) kids.push(r.bench
        ? RE('path', { key: 'x', className: 'rot-line-bench rot-line-ext', d: dExt, opacity: 0.8, fill: 'none' })
        : RE('path', { key: 'x', className: 'rot-line rot-line-ext', d: dExt, stroke: r.color, strokeWidth: 1.8, opacity: 0.8, fill: 'none' }));
      return Object.assign({}, r, { kids });
    });
  }

  return RE('div', { className: 'rot-chart-outer' },
    RE('div', { ref: wrapRef, className: 'rot-spark-list' },
      rows.map(r => RE('button', {
        key: r.key,
        className: 'rot-spark-row' + (highlight === r.key ? ' hl' : '') + (highlight && highlight !== r.key ? ' faded' : ''),
        style: gridStyle,
        'aria-pressed': highlight === r.key,
        'aria-label': r.label + ' ' + rotPct(r.val, true),
        onClick: () => onHighlight(highlight === r.key ? null : r.key)
      },
        RE('span', { className: 'rot-spark-name' },
          RE('span', { className: 'rot-spark-dot', style: { background: r.color } }), r.label),
        RE('svg', {
          className: 'rot-spark-svg', viewBox: '0 0 ' + W + ' ' + H, width: '100%', height: H,
          preserveAspectRatio: 'none', 'aria-hidden': 'true'
        }, r.kids),
        // Same class the overlay used, so the regular-close contract stays
        // pinned by the same assertion. It is an HTML span now, not SVG text —
        // its tone rules are `color`, not `fill`.
        RE('span', { className: 'rot-val-lbl ' + rotTone(r.val) + (r.bench ? ' bench' : '') }, rotPct(r.val, true))))),
    (regularStart != null && regularEnd != null) ? RE('div', { className: 'rot-spark-axis', style: gridStyle },
      RE('span', null),
      RE('span', { className: 'rot-spark-axis-times' },
        RE('span', null, rotTime(regularStart, tz)),
        RE('span', null, rotTime(regularEnd, tz))),
      RE('span', null)) : null);
}

// Per-sector detail, cut to what the tab is actually read for: how the sector
// moved, and which names drove it. The row used to carry nine figures — an
// advance/decline headcount, share of cap, two different basis-point measures,
// an estimated currency flow, a chart-coverage chip and a dollar-volume bar —
// and the jargon buried the two numbers that answer the question. The figures
// that left the row are still in the verdict card above and, in full, in the
// screen-reader table below.
function RotationSectorList(_p) {
  const { sectors, colorMap, market, highlight, onHighlight, onOpenDetail, sortBy } = _p;
  const rows = sectors.filter(s => s.wPct != null).slice();
  // The sort still ranks on flow and breadth even though neither number shows
  // on the row any more: the ORDER is the signal those buttons deliver.
  rows.sort((a, b) => {
    if (sortBy === 'move') return (b.wPct - a.wPct);
    if (sortBy === 'breadth') return ((b.participation == null ? -1 : b.participation) - (a.participation == null ? -1 : a.participation));
    return b.deltaCap - a.deltaCap;
  });
  return RE('div', { className: 'rot-list' },
    rows.map(s => {
      const col = colorMap[s.sector] || ROT_DIM;
      const faded = highlight && highlight !== s.sector;
      const toggle = () => onHighlight(highlight === s.sector ? null : s.sector);
      // The two biggest gainers and the two biggest losers. The tone comes from
      // the VALUE, never from the slot: in a sector where everything fell, the
      // best name is still negative and must not be green. The caret carries
      // the rank instead. PBCore.aggregateSectorSnapshot guarantees the two
      // lists never name the same ticker, so no de-duplication is needed here.
      const chip = (rec, rank, i) => RE('button', {
        key: rank + i, className: 'rot-tkr-chip ' + rotTone(rec.changePct),
        title: (rank === 'best' ? 'Best' : 'Worst') + ' in ' + rotShort(s.sector),
        onClick: e => { e.stopPropagation(); onOpenDetail(rec.ticker, market); }
      }, RE('span', { className: 'rot-tkr-rank' }, rank === 'best' ? '\u25b2' : '\u25bc'), rec.ticker, ' ', rotPct(rec.changePct, true));
      return RE('div', {
        key: s.sector, className: 'rot-row' + (highlight === s.sector ? ' hl' : '') + (faded ? ' faded' : ''),
        role: 'button', tabIndex: 0, 'aria-pressed': highlight === s.sector,
        onClick: toggle,
        onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }
      },
        RE('div', { className: 'rot-row-main' },
          RE('span', { className: 'rot-row-dot', style: { background: col } }),
          RE('div', { className: 'rot-row-name' },
            RE('span', { className: 'rot-row-title' }, rotShort(s.sector),
              s.thin ? RE('span', { className: 'rot-thin-tag', title: 'Only ' + s.quoted + ' name' + (s.quoted === 1 ? '' : 's') + ' quoted - too thin to read as a sector' }, 'thin') : null)),
          RE('span', { className: 'rot-row-num ' + rotTone(s.wPct) }, rotPct(s.wPct, true))
        ),
        RE('div', { className: 'rot-row-chips' },
          (s.gainers || []).map((rec, i) => chip(rec, 'best', i)),
          (s.losers || []).map((rec, i) => chip(rec, 'worst', i))
        )
      );
    }));
}

// A stat tile with a tap-to-explain body. "Dispersion 0.42pp" means nothing
// without the sentence, and the sentence has no business living in the math, so
// the copy comes from PBContent.ROTATION_GLOSSARY.
function RotationStat(_p) {
  const { label, value, tone, note, glossKey, open, onToggle } = _p;
  const g = (PBContent.ROTATION_GLOSSARY || {})[glossKey];
  return RE('div', { className: 'rot-stat' + (open ? ' open' : '') },
    RE('button', {
      className: 'rot-stat-head', onClick: () => onToggle(open ? null : glossKey),
      'aria-expanded': !!open, 'aria-label': label + ' - what is this?'
    },
      RE('span', { className: 'rot-stat-label' }, label),
      g ? RE('span', { className: 'rot-stat-q' }, '?') : null),
    RE('span', { className: 'rot-stat-val ' + (tone || '') }, value),
    note ? RE('span', { className: 'rot-stat-note' }, note) : null,
    open && g ? RE('span', { className: 'rot-stat-help' }, g) : null);
}

function MarketRotationView(_refMR) {
  const { Icon, usePersistedState } = window.PBApp;
  let { onOpenDetail } = _refMR;
  const exchanges = window.PB_DATA.HEATMAPS;
  const [selectedId, setSelectedId] = usePersistedState('pb.rotation.exchange.v1', 'sp500');
  const exchange = exchanges.find(e => e.id === selectedId) || exchanges[0];
  const [persisted, setPersisted] = usePersistedState('pb.rotation.lastgood.v1', {});
  const [cache, setCache] = useState(() => Object.assign({}, persisted));
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(() => persisted[exchange.id] && persisted[exchange.id].fetchedAt ? new Date(persisted[exchange.id].fetchedAt) : null);
  const [highlight, setHighlight] = useState(null);
  const [sortBy, setSortBy] = useState('flow');
  const [openGloss, setOpenGloss] = useState(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const loadRef = useRef(false);
  const cacheKey = exchange.id;
  // The exchange on screen NOW. load() is single-flight, so switching exchange
  // mid-load used to return early and leave the new exchange unloaded for good
  // (its effect runs once per switch); the old load's "Updated" stamp and error
  // also landed on the new exchange. finally{} reloads when this moved.
  const keyRef = useRef(cacheKey);
  keyRef.current = cacheKey;
  const cached = cache[cacheKey];
  const sym = (PBCore.MARKET_CURRENCY[exchange.market] && PBCore.MARKET_CURRENCY[exchange.market].sym) || '$';

  const load = useCallback(async (force) => {
    if (loadRef.current) return;
    const existing = cache[cacheKey];
    if (!force && existing && existing.fetchedAt && Date.now() - existing.fetchedAt < 300000) return;
    loadRef.current = true;
    setLoading(true); setError(null);
    const constituents = exchange.constituents;
    setProgress({ phase: 'quotes', done: 0, total: constituents.length });
    const buildRows = quotes => constituents.map(c => {
      const q = quotes[PBCore.priceKey(exchange.market, c.t)];
      // sessionDay lets PBCore.aggregateSectorSnapshot keep the snapshot on ONE
      // session; a quote a session behind is dropped, not blended in.
      return { ticker: c.t, sector: c.s, m: c.m, changePct: q ? q.changePct : null, sessionDay: q && q.sessionDay ? q.sessionDay : null };
    });
    const aggregate = (quotes, series, activity, fetchedAt) => {
      const snapshot = PBCore.aggregateSectorSnapshot(buildRows(quotes));
      const classified = PBCore.classifyRotation(snapshot);
      const flows = PBCore.pairFlows(snapshot.sectors);
      return { snapshot, classified, flows, series: series || null, activity: activity || null, fetchedAt };
    };
    try {
      const items = constituents.map(c => ({ ticker: c.t, market: exchange.market }));
      const quotes = await PBData.fetchQuoteBatchLight(items, (done, total, partial) => {
        setProgress({ phase: 'quotes', done, total });
        // Only repaint from a partial that actually carries quotes. A sweep that
        // fails outright (offline, proxy down) reports partial = {}, and folding
        // that in used to overwrite the last-good snapshot with an empty one --
        // the tab went blank behind the error banner even though
        // pb.rotation.lastgood.v1 still held a perfectly good session.
        if (partial && Object.keys(partial).length) setCache(prev => {
          const next = aggregate(partial, prev[cacheKey] && prev[cacheKey].series, prev[cacheKey] && prev[cacheKey].activity, 0);
          if (!(next.snapshot.market.quoted > 0)) return prev;
          return Object.assign({}, prev, { [cacheKey]: next });
        });
      });
      if (buildRows(quotes).filter(r => r.changePct != null).length === 0) {
        if (keyRef.current === cacheKey) setError('No live data returned. Try again shortly.');
        return;
      }
      const snapEntry = aggregate(quotes, cached && cached.series, cached && cached.activity, 0);
      setCache(prev => Object.assign({}, prev, { [cacheKey]: snapEntry }));
      // Phase B: intraday sector lines. SECTOR_ETF is passed ONLY for the S&P
      // universe — the SPDRs track S&P sectors, so handing them to the Dow or
      // Nasdaq-100 would draw XLK against a Technology row built from that
      // index's own names. Everything else builds sector lines from real
      // constituents, deep enough to cover ~70% of each sector's cap.
      let built = null;
      try {
        const plan = PBCore.buildRotationFetchPlan(exchange, {
          sectorEtf: exchange.id === 'sp500' ? PBContent.SECTOR_ETF : null,
          coverage: 0.70, minN: 3, maxN: 6
        });
        const syms = []; const seen = new Set();
        plan.legs.forEach(leg => leg.symbols.forEach(s => { const k = PBCore.priceKey(s.market, s.ticker); if (!seen.has(k)) { seen.add(k); syms.push(s); } }));
        const bars = {}; let done = 0;
        setProgress({ phase: 'intraday', done: 0, total: syms.length });
        for (let i = 0; i < syms.length; i += 6) {
          const chunk = syms.slice(i, i + 6);
          const res = await Promise.allSettled(chunk.map(s => PBData.fetchIntradayBars(s.ticker, s.market)));
          res.forEach((r, j) => { if (r.status === 'fulfilled' && r.value) bars[PBCore.priceKey(chunk[j].market, chunk[j].ticker)] = r.value; });
          done = Math.min(done + chunk.length, syms.length);
          setProgress({ phase: 'intraday', done, total: syms.length });
        }
        built = PBCore.combineSectorSeries(plan, bars);
        if (!built.series || built.series.length === 0) built = null;
      } catch (_e) { built = null; }
      const finalEntry = { snapshot: snapEntry.snapshot, classified: snapEntry.classified, flows: snapEntry.flows, series: built, activity: built ? built.activity : null, fetchedAt: Date.now() };
      setCache(prev => Object.assign({}, prev, { [cacheKey]: finalEntry }));
      const persistFlows = Object.assign({}, snapEntry.flows, { flows: (snapEntry.flows.flows || []).filter(f => f.amount >= 0.01 * (snapEntry.flows.matched || 1)) });
      setPersisted(prev => Object.assign({}, prev, { [cacheKey]: {
        snapshot: snapEntry.snapshot, classified: snapEntry.classified, flows: persistFlows,
        series: built ? PBCore.downsampleRotationSeries(built, 48) : null,
        activity: built ? built.activity : null, fetchedAt: finalEntry.fetchedAt
      } }));
      if (keyRef.current === cacheKey) setLastUpdate(new Date());
    } catch (_e) {
      if (keyRef.current === cacheKey) setError('Failed to load rotation data. Check your connection.');
    } finally {
      loadRef.current = false; setLoading(false); setProgress(null);
      if (keyRef.current !== cacheKey) setTimeout(() => loadStable.current(false), 0);
    }
  }, [cacheKey, exchange, cache, cached, setPersisted]);

  useEffect(() => {
    const e = cache[cacheKey];
    if (e && e.fetchedAt) setLastUpdate(new Date(e.fetchedAt));
    setHighlight(null); setOpenGloss(null);
    load(false);
  }, [cacheKey]);

  // Keep a visible tab honest while the market is open. Without this the numbers
  // froze at whatever the first sweep returned while the "Market open" dot kept
  // pulsing beside them. Hidden tabs do nothing (iOS throttles them anyway), and
  // load()'s own 5-minute gate still applies.
  const loadStable = useRef(load);
  loadStable.current = load;
  const cacheRef = useRef(cached);
  cacheRef.current = cached;
  useEffect(() => {
    const tick = () => {
      setNowTick(Date.now());
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      // While the session runs, and for one more pass after it: Yahoo's JSE/LSE
      // feeds run ~15 min late and both exchanges close with an auction, so the
      // last fetch made while the market was open is a pre-auction print. It used
      // to stand as "the close" until the user happened to press Refresh. Keep
      // polling (load()'s 5-minute gate still applies) until a fetch lands at
      // least QUOTE_SETTLE_GRACE_MS after the bell — the same rule quoteSettled
      // applies to holdings.
      const phase = PBCore.marketSession(exchange.market).phase;
      const at = cacheRef.current && cacheRef.current.fetchedAt;
      const grace = PBCore.QUOTE_SETTLE_GRACE_MS || 2400000;
      const unsettled = !!at && (PBCore.marketSession(exchange.market, at).phase === 'open'
        || PBCore.marketSession(exchange.market, at - grace).phase === 'open');
      if (phase !== 'open' && !unsettled) return;
      loadStable.current(false);
    };
    const id = setInterval(tick, 60000);
    const onVis = () => { if (typeof document !== 'undefined' && document.visibilityState === 'visible') tick(); };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(id); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis); };
  }, [exchange.market]);

  const colorMap = useMemo(() => rotColors(cached && cached.classified), [cached && cached.classified]);
  const onHi = useCallback(name => setHighlight(name), []);
  const session = PBCore.marketSession(exchange.market);
  const classified = cached && cached.classified;
  const snapshot = cached && cached.snapshot;
  const flows = cached && cached.flows;
  const series = cached && cached.series;
  const copy = PBContent.ROTATION_COPY;
  const marketPct = classified ? classified.marketPct : 0;
  const quotedWeight = snapshot ? snapshot.market.quotedWeight : 0;
  const bpOf = v => rotContribBps(v, quotedWeight);
  const flowShown = classified && flows && quotedWeight > 0
    && (bpOf(flows.totalIn) >= ROT_MIN_FLOW_BP || bpOf(flows.totalOut) >= ROT_MIN_FLOW_BP);
  // The session the snapshot actually describes (null on entries persisted
  // before quotes carried one) vs the market's own today.
  const snapDay = classified && classified.sessionDay ? classified.sessionDay : null;
  const todayDay = PBCore.marketDayKey(nowTick, exchange.market);
  const priorSession = !!(snapDay && todayDay && snapDay !== todayDay);
  // The intraday lines are a separate fetch and can describe a different day
  // (US pre-market: the list is yesterday's session, the chart today's
  // pre-market). Date the chart whenever the two disagree.
  const chartDay = series && Array.isArray(series.ts) && series.ts.length
    ? PBCore.marketDayKey(series.ts[series.ts.length - 1], exchange.market) : null;
  const chartDiffers = !!(chartDay && snapDay && chartDay !== snapDay);
  const progText = progress
    ? (progress.phase === 'intraday'
      ? 'Sector lines ' + progress.done + ' / ' + progress.total
      : 'Quotes ' + progress.done + ' / ' + progress.total)
    : '';
  // A cached snapshot from a previous session must say so. The footer used to
  // print a bare "16:32", which reads as today at a glance.
  const stale = useMemo(() => {
    // Older than the most recent session that has started = genuinely out of
    // date. Being the PREVIOUS session before today's bell is not stale; it is
    // the latest complete session, and the chip names its date.
    const sd = cached && cached.classified && cached.classified.sessionDay;
    if (sd) {
      const last = PBCore.lastSessionDay(exchange.market, nowTick);
      return !!(last && sd < last);
    }
    const at = cached && cached.fetchedAt;
    if (!at) return false;
    const a = PBCore.marketDayKey(at, exchange.market);
    const b = PBCore.marketDayKey(nowTick, exchange.market);
    return !!(a && b && a !== b);
  }, [cached && cached.fetchedAt, cached && cached.classified, exchange.market, nowTick]);
  const skeleton = loading && !classified;

  return RE('div', { className: 'rot-view' },
    // Exchange chips
    RE('div', { className: 'heatmap-toggle' },
      exchanges.map(ex => RE('button', {
        key: ex.id, className: 'heatmap-toggle-btn ' + (ex.id === selectedId ? 'active' : ''),
        onClick: () => setSelectedId(ex.id)
      }, ex.label))),
    error ? RE('div', { className: 'verify-error' }, error) : null,
    loading ? RE('div', { className: 'heatmap-progress' },
      skeleton ? null : RE(LoadMark),
      RE('div', { className: 'heatmap-progress-bar' },
        RE('div', { className: 'heatmap-progress-fill', style: { width: (progress && progress.total ? Math.round(progress.done / progress.total * 100) : 5) + '%' } })),
      RE('span', { className: 'heatmap-progress-text' }, progText || ('Loading ' + exchange.label + '\u2026'))) : null,
    skeleton ? RE('div', { className: 'rot-skeleton' },
      RE('div', { className: 'rot-sk-card' }, waiting('rotation', 'lg')),
      RE('div', { className: 'rot-sk-panel' }),
      RE('div', { className: 'rot-sk-panel short' })) : null,
    // Verdict card
    classified ? RE('div', { className: 'rot-verdict-card' },
      RE('div', { className: 'rot-verdict-top' },
        RE('span', { className: 'rot-verdict-pill v-' + classified.verdict }, copy.verdicts[classified.verdict] || 'Market'),
        // The live dot means "these numbers are from the session in progress".
        // Before the bell — including all of US pre-market — the snapshot is the
        // previous session's, so the chip names that session's date instead of
        // the market's phase.
        // US overnight (21:00-04:00 ET) trades, but these are regular-session
        // figures -- it reads like 'closed', never as a live dot.
        RE('span', { className: 'rot-phase-chip' + (session.phase !== 'closed' && session.phase !== 'overnight' && !stale && !priorSession ? ' live' : ''),
                     title: snapDay ? 'Figures are for the ' + rotDay(snapDay) + ' session' : undefined },
          session.phase !== 'closed' && session.phase !== 'overnight' && !stale && !priorSession ? RE('span', { className: 'rot-phase-dot' }) : null,
          (stale || priorSession)
            ? (snapDay ? 'Session ' + rotDay(snapDay) : 'Previous session')
            : (copy.phase[session.phase] || 'Market'))),
      // Headline: the market move is the number this whole tab is about, so it
      // gets the size. It used to be a 14px cell in a four-up grid.
      RE('div', { className: 'rot-headline' },
        RE('div', { className: 'rot-head-main' },
          RE('span', { className: 'rot-head-val ' + rotTone(marketPct) }, rotPct(marketPct, true)),
          RE('span', { className: 'rot-head-lbl' }, 'Cap-weighted move')),
        flows ? RE('div', { className: 'rot-head-side' },
          RE('span', { className: 'rot-head-side-val ' + rotTone(rotContribBps(flows.net, quotedWeight), 0) }, rotBps(rotContribBps(flows.net, quotedWeight), true)),
          RE('span', { className: 'rot-head-lbl' }, 'Net flow ' + rotBn(sym, flows.net, true))) : null),
      RE('div', { className: 'rot-detail' }, PBCore.rotationSummary(classified)),
      RE('div', { className: 'rot-stats-row' },
        RE(RotationStat, {
          label: 'Participation', glossKey: 'participation', open: openGloss === 'participation', onToggle: setOpenGloss,
          value: rotPctOf(classified.participation), note: 'of cap advancing'
        }),
        RE(RotationStat, {
          label: 'Breadth', glossKey: 'breadth', open: openGloss === 'breadth', onToggle: setOpenGloss,
          value: rotPctOf(classified.breadthPct), note: snapshot ? 'of ' + snapshot.market.quoted + ' names' : null
        }),
        RE(RotationStat, {
          label: 'Dispersion', glossKey: 'dispersion', open: openGloss === 'dispersion', onToggle: setOpenGloss,
          value: classified.dispersion.toFixed(2) + 'pp',
          note: classified.dispersionRatio != null ? (classified.dispersionRatio.toFixed(1) + 'x the move') : null
        }),
        RE(RotationStat, {
          label: 'Rotating', glossKey: 'matched', open: openGloss === 'matched', onToggle: setOpenGloss,
          value: flows ? rotBps(rotContribBps(flows.matched, quotedWeight)) : '\u2013',
          note: flows ? rotBn(sym, flows.matched) + ' est.' : null
        })),
      snapshot ? RE('div', { className: 'rot-coverage' },
        RE('span', null, snapshot.market.quoted + ' of ' + snapshot.market.count + ' names quoted'
          + (snapshot.market.offSession > 0 ? ' (' + snapshot.market.offSession + ' still on an earlier session, left out)' : '')),
        exchange.coverageNote ? RE('span', { className: 'rot-cov-note' }, exchange.coverageNote) : null,
        classified.confidence === 'low' ? RE('span', { className: 'rot-conf-low' }, 'Partial data') : null) : null
    ) : (!loading && !error && !skeleton ? RE('div', { className: 'rot-empty' }, waiting('rotation')) : null),
    // Flow diagram panel
    flowShown ? RE('div', { className: 'rot-panel' },
      RE('div', { className: 'rot-panel-head' },
        RE('span', { className: 'rot-panel-title' }, 'Money flow'),
        RE('span', { className: 'rot-panel-sub' }, bpOf(flows.matched) >= ROT_MIN_FLOW_BP
          ? '~' + rotBps(rotContribBps(flows.matched, quotedWeight)) + ' rotating \u00b7 net ' + rotBps(rotContribBps(flows.net, quotedWeight), true)
          : 'One-sided \u00b7 net ' + rotBps(rotContribBps(flows.net, quotedWeight), true))),
      RE(RotationFlowDiagram, { classified, flows, sym, quotedWeight, colorMap, highlight, onHighlight: onHi })
    ) : (classified && !flowShown ? RE('div', { className: 'rot-panel rot-panel-flat' }, RE('span', { className: 'rot-flow-note-h' }, 'No meaningful sector flows this session.')) : null),
    // Intraday chart panel
    classified ? RE('div', { className: 'rot-panel' },
      RE('div', { className: 'rot-panel-head' },
        RE('span', { className: 'rot-panel-title' }, 'Through the day'),
        RE('span', { className: 'rot-panel-sub' }, (chartDiffers ? rotDay(chartDay) + ' \u00b7 ' : '') + 'Cumulative % vs prior close \u00b7 dashed = extended hours')),
      series ? RE(RotationIntradayChart, { built: series, colorMap, market: exchange.market, highlight, onHighlight: onHi })
        : RE('div', { className: 'rot-chart-missing' },
          loading ? waiting('lines') : RE('span', null, 'Intraday lines unavailable.'),
          !loading ? RE('button', { className: 'btn btn-ghost btn-xs', onClick: () => load(true) }, 'Retry') : null)
    ) : null,
    // Sector list
    classified && snapshot ? RE('div', { className: 'rot-panel' },
      RE('div', { className: 'rot-panel-head' },
        RE('span', { className: 'rot-panel-title' }, 'By sector'),
        RE('div', { className: 'rot-sort' },
          ['flow', 'move', 'breadth'].map(k => RE('button', {
            key: k, className: 'rot-sort-btn' + (sortBy === k ? ' active' : ''),
            'aria-pressed': sortBy === k, onClick: () => setSortBy(k)
          }, k === 'flow' ? 'Flow' : k === 'move' ? 'Move' : 'Breadth')))),
      RE(RotationSectorList, {
        sectors: snapshot.sectors, market: exchange.market,
        colorMap, highlight, onHighlight: onHi, onOpenDetail, sortBy
      }),
      // Screen readers get the same table as a real table; the SVGs above are
      // decorative to them. The visually-hidden class goes on a DIV wrapper and
      // must never move back onto the <table>: a table box cannot shrink below its
      // min-content width, so .rot-sr's `width: 1px` is a floor there rather than a
      // cap, and its `overflow: hidden` clips the table's children while the ~400px
      // box itself still counts toward the document's scrollable width. That is
      // what made the whole page draggable sideways on this tab alone. A block
      // container honours both declarations, so the table is clipped for real.
      RE('div', { className: 'rot-sr' },
        RE('table', null,
          RE('caption', null, exchange.label + ' sector rotation'),
          RE('thead', null, RE('tr', null,
            RE('th', null, 'Sector'), RE('th', null, 'Move'), RE('th', null, 'vs market'), RE('th', null, 'Estimated flow'))),
          RE('tbody', null, snapshot.sectors.filter(s => s.wPct != null).map(s => RE('tr', { key: s.sector },
            RE('td', null, s.sector), RE('td', null, rotPct(s.wPct, true)),
            RE('td', null, rotBps((s.wPct - marketPct) * 100, true)),
            RE('td', null, rotBps(rotContribBps(s.deltaCap, quotedWeight), true)))))))
    ) : null,
    // Footer: method note + updated + refresh
    classified ? RE('div', { className: 'rot-foot' },
      RE('span', { className: 'rot-foot-method' }, copy.method),
      RE('div', { className: 'rot-foot-right' },
        lastUpdate ? RE('span', { className: 'rot-updated' + (stale ? ' stale' : '') },
          'Updated ' + PBCore.fmtAgo(lastUpdate.getTime(), nowTick)) : null,
        RE('button', { className: 'btn btn-ghost btn-xs ' + (loading ? 'spin' : ''), onClick: () => load(true), disabled: loading, 'aria-label': 'Refresh rotation' },
          RE(Icon, { name: 'refresh', size: 13 }), ' ', loading ? 'Loading' : 'Refresh'))) : null
  );
}

// ─── Heat maps ──────────────────────────────────────────────
// docs/superpowers/specs/2026-12-23-heatmap-redesign-design.md
// The sums and the layout are in PBCore ("Heat maps"), the requests in PBData. Here: the colours,
// the map itself (HeatMap, drawn on a canvas) and the tab around it (HeatmapView).
function heatColor(pct, isLight, own) {
  if (pct == null || !isFinite(pct)) return isLight ? { rgb: own ? own.none : [228, 228, 231], fg: '#52525b' } : { rgb: [44, 44, 49], fg: '#a1a1aa' };
  const clamped = Math.max(-3, Math.min(3, pct));
  const t = Math.abs(clamped) / 3;
  let lo, hi, fg;
  if (isLight) {
    // Light mode: pale tint near 0% → deep, saturated colour at the extremes.
    // Dark text on the pale tiles, white once that is the easier one to read.
    lo = clamped >= 0 ? [220, 252, 231] : [254, 226, 226];
    hi = clamped >= 0 ? [21, 128, 61] : [185, 28, 28];
    if (own) [lo, hi] = clamped >= 0 ? own.up : own.down;
    fg = t > (own ? 0.7 : clamped >= 0 ? 0.72 : 0.55) ? '#ffffff' : (own ? own.ink : ['#14532d', '#7f1d1d'])[clamped >= 0 ? 0 : 1];
  } else {
    lo = clamped >= 0 ? [38, 73, 56] : [73, 38, 45];
    hi = clamped >= 0 ? [22, 163, 74] : [220, 38, 38];
    fg = '#ffffff';
    if (own) [lo, hi] = clamped >= 0 ? own.up : own.down;
  }
  return { rgb: lo.map((v, i) => Math.round(v + (hi[i] - v) * t)), fg };
}
const heatRgb = c => `rgb(${c.map(Math.round).join(',')})`;
const HEAT_PERIOD = Object.fromEntries(PBCore.HEAT_PERIODS.map(p => [p.key, p]));
// "+1.24%". Fewer decimals as it grows, so a year's move is no wider than a day's.
const heatPct = v => v == null || !isFinite(v) ? '\u2014' : (heatTone(v) === 'flat' ? '' : v > 0 ? '+' : '\u2212') + Math.abs(v).toFixed(Math.abs(v) >= 99.95 ? 0 : Math.abs(v) >= 9.995 ? 1 : 2) + '%';
const heatTone = v => v == null || !isFinite(v) || Math.abs(v) < 0.005 ? 'flat' : v > 0 ? 'up' : 'down';
// A sector's name where there is little room for it.
const HEAT_SHORT = { 'Consumer Cyclical': 'Cyclical', 'Consumer Defensive': 'Defensive', 'Communication Services': 'Comms', 'Financial Services': 'Financials', 'Basic Materials': 'Materials', 'Real Estate': 'Property' };
const heatShort = name => HEAT_SHORT[name] || name;
// The groups to draw at a place on the map. path: [] the whole, [sector], [sector, industry].
// A sector gets its industries once it is big enough to need them.
function heatGroupsAt(rows, path) {
  if (!path.length) return PBCore.heatGroups(rows, r => r.s);
  const mine = rows.filter(r => r.s === path[0]);
  const industries = mine.length > 10 ? PBCore.heatGroups(mine, r => PBContent.heatIndustry(r.s, r.i), 0.04) : [];
  if (path.length > 1) return industries.filter(g => g.name === path[1]);
  return industries.length > 1 ? industries : mine.length ? [{ name: path[0], w: mine.reduce((n, r) => n + r.w, 0), rows: mine.slice().sort((a, b) => b.w - a.w) }] : [];
}
const heatRowsAt = (rows, path) => path.length ? heatGroupsAt(rows, path).flatMap(g => g.rows) : rows;

// The logos on the big tiles. Kept for good: there are only a few hundred, and small.
const _heatLogos = new Map(), _heatRedraw = new Set();
function heatLogo(file) {
  let img = _heatLogos.get(file);
  if (!img) {
    img = new Image();
    img.onload = () => { img.ready = true; _heatRedraw.forEach(f => f()); };
    img.src = './logos/' + file;
    _heatLogos.set(file, img);
  }
  return img.ready ? img : null;
}
// Fingers on the map. One that moves up or down scrolls the page; one that rests, or goes
// sideways, reads off the tile under it; two zoom. (`whole`: the map fills the screen, so there
// is no page to scroll.) Native events on the box around the drawing, as for the graphs: see
// useGraphTouch.
function useMapTouch(ref, on, whole) {
  const live = useRef(on);
  live.current = on;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let mode = null, start = null, timer = 0, apart = 1;
    const at = t => { const r = el.getBoundingClientRect(); return [t.clientX - r.left, t.clientY - r.top]; };
    const gap = ts => Math.max(1, Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY));
    const keep = e => { if (e.cancelable) e.preventDefault(); };
    const read = t => { mode = 'read'; clearTimeout(timer); live.current.hold(...at(t)); };
    const onStart = e => {
      const ts = e.targetTouches;
      clearTimeout(timer);
      if (e.target.closest('button')) { mode = 'page'; return; }      // the readout, which is tapped like any button
      if (ts.length > 1) {
        if (mode === 'page') return;
        keep(e);
        mode = 'zoom'; apart = gap(ts);
        const a = at(ts[0]), b = at(ts[1]);
        live.current.zoomStart((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        return;
      }
      const t = ts[0];
      start = { clientX: t.clientX, clientY: t.clientY };
      mode = null;
      timer = setTimeout(() => read(start), 170);
    };
    const onMove = e => {
      const ts = e.targetTouches;
      if (!mode) {
        const dx = Math.abs(ts[0].clientX - start.clientX), dy = Math.abs(ts[0].clientY - start.clientY);
        if (dx < 6 && dy < 6) return;
        if (dy > dx && !whole) { clearTimeout(timer); mode = 'page'; }
      }
      if (mode === 'page') return;
      keep(e);
      if (mode === 'zoom') { if (ts.length > 1) live.current.zoom(gap(ts) / apart); }
      else read(ts[0]);
    };
    const onEnd = e => {
      clearTimeout(timer);
      if (e.targetTouches.length) return;
      if (mode !== 'page') keep(e);                // no mouse click made up from this tap
      const was = mode;
      mode = null;
      if (was === 'zoom') live.current.zoomEnd();
      else if (was === 'read') live.current.release();
      else if (!was && e.type === 'touchend') live.current.tap(...at(start));
    };
    el.addEventListener('touchstart', onStart, { passive: false });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: false });
    el.addEventListener('touchcancel', onEnd);
    return () => {
      clearTimeout(timer);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [whole]);
}
// From one drawing of the map to another: where everything on either comes from (a) and goes to
// (b). `way` null: new prices, or another period, and each tile moves to its new place.
// 'in' to a group or 'out' of it: one zoom. The larger map grows until the group's box (on it)
// fills the screen, and the map of the group alone comes up inside that box as it does.
function heatMoves(from, to, way, group, W, H) {
  const list = [], gone = d => ({ ...d, alpha: 0 });
  const wide = way === 'in' ? from : to, inner = way === 'in' ? to : from;
  const own = way ? [...wide.values()].filter(d => d.group === group) : [];
  if (!own.length) {
    to.forEach((d, key) => list.push({ key, a: from.get(key) || gone(d), b: d, d }));
    from.forEach((d, key) => { if (!to.has(key)) list.push({ key, a: d, b: gone(d), d }); });
    return list;
  }
  const x0 = Math.min(...own.map(d => d.x)), y0 = Math.min(...own.map(d => d.y));
  const kx = W / (Math.max(...own.map(d => d.x + d.w)) - x0), ky = H / (Math.max(...own.map(d => d.y + d.h)) - y0);
  const add = (level, part, other) => (d, key) => {
    const o = other(d), [a, b] = (level === inner) === (way === 'in') ? [o, d] : [d, o];
    list.push({ key: level === to ? key : '~' + key, a, b, d, part: part(d) });
  };
  wide.forEach(add(wide, d => d.group === group ? 'own' : 'rest', d => ({ ...d, x: (d.x - x0) * kx, y: (d.y - y0) * ky, w: d.w * kx, h: d.h * ky })));
  // A plain sheet under the group's map, so the larger one never shows through its gaps.
  const within = add(inner, () => 'inner', d => ({ ...d, x: x0 + d.x / kx, y: y0 + d.y / ky, w: d.w / kx, h: d.h / ky }));
  within({ kind: 'sheet', group, x: 0, y: 0, w: W, h: H, rgb: [0, 0, 0] }, 'sheet');
  inner.forEach(within);
  return list;
}
const heatEase = t => 1 - Math.pow(1 - t, 3), heatEaseBoth = t => t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
// The map. rows + path say what is on it; `height` null = as tall as the box it is in.
//   note(rows): the line under the name in the readout; onOpen(row), onEnter(group), onUp(),
//   onMore(): a "+N" that can't be opened any further was tapped.
const HeatMap = React.memo(function HeatMap({ id, rows, path, period, height, note, onOpen, onEnter, onUp, onMore }) {
  const { Icon } = window.PBApp;
  const boxRef = useRef(null), canvasRef = useRef(null);
  const [size, setSize] = useState({ W: 0, H: 0 });
  const [held, setHeld] = useState(null);            // { d, low, pinned }: the tile being read off
  const theme = PBContent.appTheme(PBStore.useSetting('theme'));
  const live = useRef({ shown: new Map(), anim: null, raf: 0, ring: null, zoom: null }).current;
  const widths = useRef(new Map()).current;
  const ask = useRef(null);
  useLayoutEffect(() => {
    const el = boxRef.current;
    const measure = () => setSize(s => s.W === el.clientWidth && s.H === el.clientHeight ? s : { W: el.clientWidth, H: el.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure); }
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const { W, H } = size;
  // Where everything goes is worked out once for a place, whatever the period.
  const layouts = useMemo(() => new Map(), [rows, W, H]);
  // Everything on the map at `at`, with its colour and words.
  const sceneAt = useCallback(at => {
    const full = HEAT_PERIOD[period].full, out = new Map();
    if (!W || !H) return out;
    const paint = pct => heatColor(pct == null || Math.abs(pct) < 0.005 ? null : pct * 3 / full, theme.mode === 'light', theme.heat);
    const where = at.join('>');
    if (!layouts.has(where)) layouts.set(where, PBCore.heatLayout(heatGroupsAt(rows, at), W, H, { keyOf: r => r.k || r.m + ':' + r.t, labelOf: r => r.l || r.t }));
    layouts.get(where).forEach(c => {
      const pct = c.row ? (c.row.d[period] == null ? null : c.row.d[period]) : PBCore.basketMove(c.rows, period);
      const art = c.row && PBContent.logoFor(c.row.t, c.row.m, c.row.n);
      const ink = paint(pct);
      // "+N" is drawn half as strong, so on a light page it needs the dark text of a pale tile.
      if (c.kind === 'rest' && pct && theme.mode === 'light') ink.fg = heatColor(pct > 0 ? 0.1 : -0.1, true, theme.heat).fg;
      out.set(c.key, { ...c, pct, alpha: 1, ...ink, label: c.row ? c.row.l || c.row.t : c.kind === 'rest' ? '+' + c.rows.length : c.group, file: art && art.f });
    });
    return out;
  }, [rows, period, W, H, theme]);
  // ── Drawing ──
  const draw = () => {
    const cv = canvasRef.current;
    if (!cv || !W || !H) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d');
    if (!live.ink) { const s = getComputedStyle(cv), v = n => s.getPropertyValue(n).trim(); live.ink = { font: s.fontFamily, text: v('--text'), dim: v('--text-dim'), up: v('--emerald'), down: v('--rose'), page: v('--bg') }; }
    const ink = live.ink;
    const wide = (text, bold) => { const k = bold + text; if (!widths.has(k)) { g.font = `${bold} 100px ${ink.font}`; widths.set(k, g.measureText(text).width / 100); } return widths.get(k); };
    const cut = (text, bold, px, room) => { if (wide(text, bold) * px <= room) return text; let s = text; while (s.length > 1 && wide(s + '\u2026', bold) * px > room) s = s.slice(0, -1).trimEnd(); return s + '\u2026'; };
    // Whole sizes while things move: letters are only drawn afresh for a size not seen yet.
    const moving = live.anim && live.anim.p < 1;
    const write = (text, x, y, size, bold, colour, align) => { const px = moving ? Math.floor(size) : size; g.font = `${bold} ${px}px ${ink.font}`; g.fillStyle = colour; g.textAlign = align || 'center'; g.fillText(text, x, y); };
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.textBaseline = 'middle';
    const name = d => {
      g.globalAlpha = d.alpha;
      const pct = heatPct(d.pct), small = heatShort(d.label), room = d.w - 4, y = d.y + d.h / 2 + 1;
      const label = [d.label, small].find(n => wide(n, 650) * 11.5 + wide(pct, 600) * 10.5 + 8 <= room), px = Math.max(9, Math.min(11.5, room / wide(label || small, 650)));
      write(label || cut(small, 650, px, room), d.x + 3, y, px, 650, ink.text, 'left');
      if (label) write(pct, d.x + 3 + wide(label, 650) * px + 5, y, 10.5, 600, ink[heatTone(d.pct)] || ink.dim, 'left');
    };
    let heads = [];
    live.shown.forEach(d => {
      if (d.alpha <= 0.01 || d.x > W || d.y > H || d.x + d.w < 0 || d.y + d.h < 0) return;
      if (d.kind === 'head') { heads.push(d); return; }
      if (d.kind === 'sheet') { heads.forEach(name); heads = []; g.globalAlpha = d.alpha; g.fillStyle = ink.page; g.fillRect(d.x, d.y, d.w, d.h); return; }
      const x = d.x + 1, y = d.y + 1, w = Math.max(0, d.w - 2), h = Math.max(0, d.h - 2), r = Math.min(5, w / 4, h / 4);
      // "+N" is not one company, and looks quieter than the ones that are.
      g.globalAlpha = d.alpha * (d.kind === 'rest' ? 0.5 : 1);
      g.fillStyle = heatRgb(d.rgb);
      g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill();
      g.globalAlpha = d.alpha;
      const cx = x + w / 2, cy = y + h / 2, pct = heatPct(d.pct);
      let label = d.label, px = Math.min(d.kind === 'tile' ? 24 : 14, h * 0.4, (w - 6) / wide(label, 700));
      if (d.kind === 'group' && px < 9) { label = heatShort(label); px = Math.min(11, h * 0.4, Math.max(8.5, (w - 6) / wide(label, 700))); label = cut(label, 700, px, w - 5); }
      px = Math.max(px, Math.min(9, h * 0.6));
      if (w < 14 || h < 10 || wide(label, 700) * px > w - 1) return;
      const sub = Math.min(14, Math.max(8.5, px * 0.72), (w - 6) / wide(pct, 500)), two = d.pct != null && sub >= 8.5 && h >= px + sub + 7;
      const img = d.kind === 'tile' && d.file && w >= 54 && h >= 74 ? heatLogo(d.file) : null, art = img ? Math.min(34, h * 0.26, w * 0.42) : 0;
      const all = px + (two ? sub + 3 : 0) + (art ? art + 6 : 0);
      let top = cy - all / 2;
      if (art) {
        g.save();
        g.beginPath(); g.roundRect ? g.roundRect(cx - art / 2, top, art, art, art * 0.28) : g.rect(cx - art / 2, top, art, art); g.clip();
        g.drawImage(img, cx - art / 2, top, art, art);
        g.restore();
        top += art + 6;
      }
      write(label, cx, top + px / 2 + 0.5, px, 700, d.fg);
      if (two) { g.globalAlpha = d.alpha * 0.9; write(pct, cx, top + px + 3 + sub / 2, sub, 500, d.fg); }
    });
    heads.forEach(name);
    g.globalAlpha = 1;
    const ring = live.ring && live.shown.get(live.ring);
    if (ring) {
      g.strokeStyle = ink.text; g.lineWidth = 2;
      g.beginPath(); g.roundRect ? g.roundRect(ring.x + 1, ring.y + 1, ring.w - 2, ring.h - 2, 5) : g.rect(ring.x + 1, ring.y + 1, ring.w - 2, ring.h - 2); g.stroke();
    }
  };
  live.draw = draw;
  // How far the move under way has got, 0 to 1.
  const show = p => {
    const mix = (a, b) => a + (b - a) * p, deep = live.anim.way === 'in' ? p : 1 - p;
    // On a zoom the group's own map comes up over the larger one, early on, while both are small.
    const over = Math.min(1, deep / (live.anim.way === 'in' ? 0.3 : 0.15));
    const seen = m => m.part === 'inner' ? over : m.part === 'own' && over === 1 ? 0 : m.part ? 1 : mix(m.a.alpha, m.b.alpha);
    live.shown = p >= 1 ? live.anim.to : new Map(live.anim.list.map(m => { const { key, a, b, d } = m; return [key, { ...d,
      x: mix(a.x, b.x), y: mix(a.y, b.y), w: mix(a.w, b.w), h: mix(a.h, b.h), alpha: seen(m), rgb: a.rgb === b.rgb ? b.rgb : [0, 1, 2].map(i => mix(a.rgb[i], b.rgb[i])) }]; }));
    live.anim.p = p;
    live.draw();
  };
  const run = (target, ms, done) => {
    cancelAnimationFrame(live.raf);
    const from = live.anim.p, t0 = performance.now(), ease = live.anim.way === 'out' ? heatEaseBoth : heatEase;
    const step = now => {
      const t = Math.max(0, Math.min(1, (now - t0) / ms));
      show(from + (target - from) * ease(t));
      if (t < 1) live.raf = requestAnimationFrame(step); else if (done) done();
    };
    live.raf = requestAnimationFrame(step);
  };
  const start = (to, way, group) => { cancelAnimationFrame(live.raf); if (way && live.anim && live.anim.p < 1) show(1); live.anim = { list: heatMoves(live.shown, to, way, group, W, H), to, way, p: 0 }; };
  const quiet = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const place = path.join('>');
  useLayoutEffect(() => {
    if (!W || !H) return;
    live.ink = null;
    const was = live.was, to = sceneAt(path);
    live.was = { id, place, path, W, H, theme };
    if (held) { const d = to.get(held.d.key); if (d) setHeld(v => v && { ...v, d }); else { live.ring = null; setHeld(null); } }
    const deeper = was && was.id === id && path.length > was.path.length, up = was && was.id === id && path.length < was.path.length;
    start(to, deeper ? 'in' : up ? 'out' : null, deeper ? path[path.length - 1] : up ? was.path[path.length] : null);
    if (!was || was.W !== W || was.H !== H || was.theme !== theme || quiet()) show(1); else run(1, deeper || up ? 420 : 320);
  }, [sceneAt, place, id]);
  useEffect(() => {
    const again = () => { widths.clear(); live.draw(); };
    _heatRedraw.add(again);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (_heatRedraw.has(again)) again(); });
    return () => { _heatRedraw.delete(again); cancelAnimationFrame(live.raf); };
  }, []);
  // ── Reading off, opening, zooming ──
  const under = (x, y) => {
    let hit = null;
    live.shown.forEach(d => { if (d.alpha > 0.5 && x >= d.x && x < d.x + d.w && y >= d.y && y < d.y + d.h) hit = d; });
    return hit;
  };
  // Is there more to see inside this group than the map already shows?
  const opens = group => path.length === 0 || (path.length === 1 && heatGroupsAt(rows, path).length > 1);
  const ringOn = key => { if (live.ring !== key) { live.ring = key; live.draw(); } };
  const hold = (x, y) => {
    const d = under(Math.max(0, Math.min(W - 1, x)), Math.max(0, Math.min(H - 1, y)));
    if (!d) return;
    ringOn(d.key);
    // The readout stands at the top, and moves down only once the finger is about to cover it.
    setHeld(v => { const low = v && v.low ? y < H - 96 : y < 96; const left = x > W / 2; return v && !v.pinned && v.d.key === d.key && v.low === low && v.left === left ? v : { d, low, left, pinned: false }; });
  };
  const drop = () => { ringOn(null); setHeld(null); };
  const open = d => {
    if (d.row) onOpen(d.row);
    else if (d.rows.length === 1) onOpen(d.rows[0]);
    else if (opens(d.group)) onEnter(d.group);
    else onMore();
  };
  const tap = (x, y) => {
    const d = under(x, y), was = held;
    drop();
    if (d && (!was || !was.pinned || was.d.key === d.key)) open(d);
  };
  ask.current = {
    hold, tap,
    release: () => setHeld(v => v && { ...v, pinned: true }),
    zoomStart: (x, y) => {
      drop();
      const d = under(x, y);
      live.zoom = { group: d && opens(d.group) ? d.group : null, way: null };
    },
    // The map follows the fingers all the way there, and back again if they change their mind.
    zoom: ratio => {
      const z = live.zoom;
      if (!z) return;
      if (!z.way) {
        if (ratio > 1.04 && z.group) z.way = 'in';
        else if (ratio < 0.96 && path.length) z.way = 'out';
        else return;
        const at = z.at = z.way === 'in' ? [...path, z.group] : path.slice(0, -1);
        z.back = live.shown;
        start(sceneAt(at), z.way, z.way === 'in' ? z.group : path[path.length - 1]);
      }
      z.p = Math.max(0, Math.min(1, z.way === 'in' ? (ratio - 1.04) / 0.9 : (0.96 - ratio) / 0.45));
      show(z.p);
    },
    zoomEnd: () => {
      const z = live.zoom;
      live.zoom = null;
      if (!z || !z.way) return;
      const go = z.p > 0.3;
      run(go ? 1 : 0, 260, () => {
        if (go) { live.was = { ...live.was, path: z.at, place: z.at.join('>') }; if (z.way === 'in') onEnter(z.group); else onUp(); }
        else { live.shown = z.back; live.draw(); }
      });
    },
  };
  useMapTouch(boxRef, { hold: (...a) => ask.current.hold(...a), tap: (...a) => ask.current.tap(...a), release: () => ask.current.release(),
    zoomStart: (...a) => ask.current.zoomStart(...a), zoom: r => ask.current.zoom(r), zoomEnd: () => ask.current.zoomEnd() }, height == null);
  const mouse = f => e => { const r = e.currentTarget.getBoundingClientRect(); f(e.clientX - r.left, e.clientY - r.top); };
  const d = held && held.d, one = d && (d.row || (d.rows.length === 1 && d.rows[0]));
  return React.createElement("div", { ref: boxRef, className: "heat-map" + (height == null ? " whole" : ""), style: height == null ? undefined : { height: height + 'px' } },
    React.createElement("canvas", { ref: canvasRef, className: "heat-canvas", role: "img",
      "aria-label": "Heat map. The same figures are in the lists below it.",
      onMouseMove: mouse(hold), onMouseLeave: drop, onClick: mouse((x, y) => { const at = under(x, y); drop(); if (at) open(at); }) }),
    d ? React.createElement(held.pinned ? "button" : "div", { className: "heat-read" + (held.low ? " low" : "") + (held.left ? " left" : "") + (held.pinned ? " pinned" : ""),
      ...(held.pinned ? { type: "button", onClick: () => { drop(); open(d); } } : {}) },
      one ? React.createElement(LogoMark, { ticker: one.t, market: one.m, name: one.n }) : null,
      React.createElement("span", { className: "heat-read-text" },
        React.createElement("span", { className: "heat-read-name" }, one ? one.n : d.kind === 'rest' ? d.rows.length + ' more in ' + d.group : d.group),
        React.createElement("span", { className: "heat-read-sub" }, note(one ? [one] : d.rows, d.kind))),
      React.createElement("span", { className: "heat-read-pct " + heatTone(d.pct) }, heatPct(d.pct)),
      held.pinned ? React.createElement(Icon, { name: "chevron", size: 16, className: "opt-chevron" }) : null) : null
  );
});

// One line of the lists under the map: a group, or a share.
function HeatLine({ row, name, sub, pct, most, onClick }) {
  const tone = heatTone(pct), len = pct == null ? 0 : Math.min(1, Math.abs(pct) / most) * 50;
  return React.createElement("button", { type: "button", className: "heat-line", onClick },
    row ? React.createElement(LogoMark, { ticker: row.t, market: row.m, name: row.n }) : null,
    React.createElement("span", { className: "heat-line-text" },
      React.createElement("span", { className: "heat-line-name" }, name),
      sub ? React.createElement("span", { className: "heat-line-sub" }, sub) : null),
    React.createElement("span", { className: "heat-bar", "aria-hidden": true },
      React.createElement("i", { className: tone, style: { width: len + '%', [pct < 0 ? 'right' : 'left']: '50%' } })),
    React.createElement("span", { className: "heat-line-pct " + tone }, heatPct(pct)));
}
const HEAT_SORTS = [['big', 'Largest'], ['up', 'Best'], ['down', 'Worst']];
const heatSorted = (list, how, pctOf) => how === 'big' ? list
  : list.filter(x => pctOf(x) != null).sort((a, b) => (pctOf(b) - pctOf(a)) * (how === 'up' ? 1 : -1));

const HEAT_FRESH = 45_000, HEAT_POLL = 60_000;
// An index whose shares are asked for one at a time: what the app has while TradingView doesn't answer.
function heatListed(def, nameOf) {
  const total = def.constituents.reduce((n, c) => n + c.m, 0);
  return def.constituents.map(c => ({ t: c.t, m: def.market, n: nameOf(c.t, def.market) || c.t, s: c.s, i: c.i, w: c.m / total * 100, p: null, d: {} })).sort((a, b) => b.w - a.w);
}
// The indexes' maps: { maps, levels, load }. The last ones are kept on the phone, so opening the
// tab always shows a map at once, and the new prices colour it in.
function useHeatMaps(def, active) {
  const { usePersistedState, resolveTickerName } = window.PBApp;
  const DATA = window.PB_DATA;
  const [maps, setMaps] = usePersistedState('pb.heatmap.lastgood.v1', {});
  const [busy, setBusy] = useState({});             // id -> { done, total } while loading one by one, or true
  const [failed, setFailed] = useState({});
  const now = useRef(null);
  now.current = maps;
  const going = useRef({});
  const load = useCallback(async (index, force) => {
    const { id } = index, have = now.current[id] && now.current[id].v === 2 ? now.current[id] : null;
    if (going.current[id] || (!force && have && Date.now() - have.at < HEAT_FRESH)) return;
    going.current[id] = true;
    if (force || !have) setBusy(b => ({ ...b, [id]: true }));      // the quiet refresh each minute shows nothing
    const put = entry => PBStore.whenCalm(() => setMaps(m => ({ ...m, [id]: { v: 2, ...entry } })));
    try {
      const quoted = DATA.HEATMAPS.filter(h => h.quote);
      PBData.fetchHeatMoves(quoted.map(h => ({ key: h.id, symbol: h.quote }))).then(got => {
        if (got && Object.keys(got).length) PBStore.whenCalm(() => setMaps(m => ({ ...m, levels: got })));
      });
      const got = await PBData.fetchHeatmap(index, DATA.sectorOfTvSymbol);
      let ok = !!got;
      if (got) put({ at: Date.now(), ...got });
      else if (!have || Date.now() - have.at > 15 * 60_000) {
        // One request a share, through the proxies: slow, and only today's move.
        const base = have ? have.rows : heatListed(index, resolveTickerName);
        const fill = (quotes, end) => base.map(r => { const q = quotes[priceKey(r.m, r.t)]; return q ? { ...r, p: q.price, d: { '1d': q.changePct } } : end ? { ...r, d: {} } : r; });
        const quotes = await fetchQuoteBatchLight(index.constituents.map(c => ({ ticker: c.t, market: index.market })), (done, total, part) => {
          setBusy(b => ({ ...b, [id]: { done, total } }));
          if (Object.keys(part).length) put({ at: 0, slow: true, day: null, rows: fill(part) });
        });
        ok = Object.keys(quotes).length > 0;
        if (ok) put({ at: Date.now(), slow: true, day: null, rows: fill(quotes, true) });
        else if (have) put(have);
      }
      setFailed(f => ({ ...f, [id]: !ok }));
    } finally {
      going.current[id] = false;
      setBusy(b => ({ ...b, [id]: false }));
    }
  }, []);
  useEffect(() => {
    if (!active) return;
    load(def);
    const tick = () => { if (!document.hidden && ['pre', 'open', 'post'].includes(marketSession(def.market).phase)) load(def); };
    const back = () => { if (!document.hidden) load(def); };
    const timer = setInterval(tick, HEAT_POLL);
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', back); };
  }, [def, active]);
  return { maps, levels: maps.levels || {}, busy: busy[def.id], failed: failed[def.id], load };
}
// The user's own shares over a week, a month, a year: from the screener, by listing.
function useOwnMoves(positions, active) {
  const [moves, setMoves] = useState({});
  const prices = useRef(null);
  prices.current = PBStore.getPrices();
  const list = [...new Set(positions.map(p => priceKey(p.market, p.ticker)))].sort().join('|');
  useEffect(() => {
    if (!active || !list) return;
    let on = true;
    const ask = () => PBData.fetchHeatMoves(list.split('|').map(key => {
      const cut = key.indexOf(':'), q = PBStore.getPrices()[key];
      return { key, market: key.slice(0, cut), ticker: key.slice(cut + 1), price: q && q.price };
    })).then(got => { if (on && got) PBStore.whenCalm(() => { if (on) setMoves(got); }); });
    ask();
    const timer = setInterval(() => { if (!document.hidden) ask(); }, 10 * 60_000);
    return () => { on = false; clearInterval(timer); };
  }, [list, active]);
  return moves;
}
const heatDay = day => { const d = new Date(day + 'T00:00:00'); return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] + ' ' + d.getDate() + ' ' + CHART_MONTHS[d.getMonth()]; };

function HeatmapView({ positions, onOpenDetail, displayCurrency, fxRates }) {
  const { Icon, positionDisplayName, usePersistedState, useBodyScrollLock, MARKET_LABELS } = window.PBApp;
  const DATA = window.PB_DATA, h = React.createElement;
  const prices = PBStore.usePricesMap();
  const sectorCache = PBStore.useCollection('sectorCache');
  const [mode, setMode] = usePersistedState('pb.heatmap.mode.v1', 'market');
  const [selected, setSelected] = usePersistedState('pb.heatmap.exchange.v1', DATA.HEATMAPS[0].id);
  const [ownMarket, setOwnMarket] = usePersistedState('pb.heatmap.pf.v1', 'all');
  const [wanted, setPeriod] = usePersistedState('pb.heatmap.period.v1', '1d');
  const [path, setPath] = useState([]);
  const [whole, setWhole] = useState(false);
  const [sort, setSort] = useState('big');
  const [all, setAll] = useState(false);
  const mine = mode === 'portfolio';
  const def = DATA.HEATMAPS.find(e => e.id === selected) || DATA.HEATMAPS[0];
  const { maps, levels, busy, failed, load } = useHeatMaps(def, !mine);
  const ownMoves = useOwnMoves(positions, mine);
  const topRef = useRef(null), listRef = useRef(null);
  useBodyScrollLock(whole);
  // ── The rows ──
  const entry = !mine && maps[def.id] && maps[def.id].v === 2 ? maps[def.id] : null;
  const listed = useMemo(() => mine || entry ? null : heatListed(def, window.PBApp.resolveTickerName), [def, mine, !entry]);
  const ownRows = useMemo(() => {
    if (!mine) return [];
    const rates = fxRates?.rates || null;
    const rows = positions.map(p => {
      const key = priceKey(p.market, p.ticker), q = prices[key];
      // Every holding by what it is worth in the display currency, so markets compare. No price
      // yet: what it cost, so it is there from the start, without a colour.
      const value = q && q.price > 0 ? convertCcy(p.shares * q.price, marketCurrency(p.market), displayCurrency, rates)
        : convertCcy(p.shares * p.costBasis, positionCostCcy(p), displayCurrency, rates);
      if (!(value > 0)) return null;
      // Same session gate as the holding row: yesterday's move must not colour today's map.
      const today = q && typeof q.changePct === 'number' && isFinite(q.changePct) && quoteSessionState(q, p.market) !== 'stale' ? q.changePct : null;
      const ext = q && q.extKind && typeof q.extChangePct === 'number' && isFinite(q.extChangePct) ? q.extChangePct : null;
      const name = positionDisplayName(p, p.market, q);
      return { k: p.id, t: p.ticker, m: p.market, n: name, l: isUnitTrustId(p.ticker) ? name.split(' ')[0].slice(0, 8) : p.ticker, w: value, p: q ? q.price : null,
        s: DATA.resolveSector(p.ticker, p.market, { cache: sectorCache, name: p.name || name }).sector,
        d: { ...ownMoves[key], '1d': today, ext, all: valuePositionInCostCcy(p, q, rates).gainPct } };
    }).filter(Boolean);
    const total = rows.reduce((n, r) => n + r.w, 0);
    return rows.map(r => ({ ...r, w: r.w / total * 100 })).sort((a, b) => b.w - a.w);
  }, [mine, positions, prices, displayCurrency, fxRates, sectorCache, ownMoves]);
  const markets = useMemo(() => [...new Set(positions.map(p => p.market))].sort(), [positions]);
  const market = markets.includes(ownMarket) ? ownMarket : 'all';
  const rows = useMemo(() => !mine ? (entry ? entry.rows : listed) : market === 'all' ? ownRows : ownRows.filter(r => r.m === market), [mine, entry, listed, ownRows, market]);
  // ── The period ──
  const has = key => rows.some(r => r.d[key] != null);
  const periods = PBCore.HEAT_PERIODS.filter(p => p.key === 'ext' ? has('ext') : p.key === 'all' ? mine : true);
  const period = periods.some(p => p.key === wanted) ? wanted : '1d';
  const extLabel = (mine ? marketSession('US').phase !== 'pre' : entry && entry.session === 'post_market') ? 'After' : 'Pre';
  // ── Where on the map ──
  const groups = useMemo(() => heatGroupsAt(rows, path), [rows, path]);
  const at = groups.length || !path.length ? path : [];
  const here = useMemo(() => heatRowsAt(rows, at), [rows, at]);
  const title = mine ? (market === 'all' ? 'My holdings' : MARKET_LABELS[market] || market) : def.label.replace(/ \(.*/, '');
  const id = mine ? 'own:' + market : def.id;
  const go = next => { setPath(next); setAll(false); };
  const pick = f => { go([]); f(); };
  const enter = useCallback(name => { setPath(p => [...p, name]); setAll(false); }, []);
  const up = useCallback(() => { setPath(p => p.slice(0, -1)); setAll(false); }, []);
  const open = useCallback(r => onOpenDetail && onOpenDetail(r.t, r.m), [onOpenDetail]);
  const more = useCallback(() => { setWhole(false); setAll(true); setTimeout(() => listRef.current && listRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }, []);
  // A group opened from the list is shown on the map, which may be off the screen by then.
  const enterFromList = name => {
    enter(name);
    const top = topRef.current && topRef.current.getBoundingClientRect().top;
    if (top < 100) window.scrollBy({ top: top - 116, behavior: 'smooth' });
  };
  useEffect(() => {
    if (!whole && !at.length) return undefined;
    const onKey = e => { if (e.key !== 'Escape' || document.querySelector('.modal')) return; if (at.length) up(); else setWhole(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [whole, at.length]);
  // What this place did over each period. An index's own level where it has one.
  const moveOf = key => !at.length && !mine && levels[def.id] && levels[def.id][key] != null && entry && !entry.slow ? levels[def.id][key] : PBCore.basketMove(here, key);
  const breadth = PBCore.heatBreadth(here, period), counted = breadth.up + breadth.down + breadth.flat;
  const whose = mine ? 'your holdings' : 'the index', count = n => n + (mine ? n === 1 ? ' holding' : ' holdings' : n === 1 ? ' company' : ' companies');
  const note = useCallback((list, kind) => {
    const w = list.reduce((n, r) => n + r.w, 0), part = (w >= 9.95 ? w.toFixed(0) : w.toFixed(1)) + '% of ' + whose;
    if (kind === 'rest') return list.slice(0, 5).map(r => r.l || r.t).join(', ') + ' and others';
    if (list.length === 1) { const r = list[0]; return [r.l || r.t, r.p > 0 ? PBCore.fmtPrice(r.p, CURRENCY_SYMBOLS[marketCurrency(r.m)] || '') : null, part].filter(Boolean).join(' \u00b7 '); }
    return count(list.length) + ' \u00b7 ' + part;
  }, [whose]);
  // ── Height: to the bottom of the screen, within reason ──
  const [H, setH] = useState(0);
  useLayoutEffect(() => {
    const fit = () => {
      const el = topRef.current;
      if (!el) return;
      const narrow = window.innerWidth <= 680, room = window.innerHeight - (el.getBoundingClientRect().top + window.scrollY) - 44;
      setH(Math.round(Math.max(narrow ? el.clientWidth * 1.22 : 440, Math.min(narrow ? 620 : 680, room))));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [mode]);
  // ── The parts ──
  const chip = (key, on, label, pct, onClick) => h("button", { key, type: "button", className: "heat-chip" + (on ? " active" : ""), "aria-pressed": on, onClick }, label,
    pct == null ? null : h("span", { className: heatTone(pct) }, heatPct(pct)));
  const crumbs = h("div", { className: "heat-crumbs" },
    h("button", { type: "button", className: "heat-back", onClick: up, "aria-label": "Back" }, h(Icon, { name: "chevron", size: 18 })),
    [title, ...at].map((name, i) => i === at.length ? h("span", { key: i, className: "heat-crumb", "aria-current": true }, name)
      : h("button", { key: i, type: "button", className: "heat-crumb", onClick: () => go(at.slice(0, i)) }, name)));
  const chips = at.length ? crumbs : h("div", { className: "heat-chips" }, mine
    ? markets.length > 1 ? ['all', ...markets].map(m => chip(m, m === market, m === 'all' ? 'All' : MARKET_LABELS[m] || m,
      PBCore.basketMove(m === 'all' ? ownRows : ownRows.filter(r => r.m === m), period), () => pick(() => setOwnMarket(m)))) : null
    : DATA.HEATMAPS.map(e => chip(e.id, e.id === def.id, e.label.replace(/ \(.*/, ''), e.id === def.id ? moveOf(period)
      : levels[e.id] ? levels[e.id][period] : maps[e.id] && maps[e.id].v === 2 ? PBCore.basketMove(maps[e.id].rows, period) : null, () => pick(() => setSelected(e.id)))));
  const cells = h("div", { className: "heat-periods", role: "group", "aria-label": "Period" }, periods.map(p => {
    const v = moveOf(p.key);
    return h("button", { key: p.key, type: "button", className: "heat-period" + (p.key === period ? " active" : ""), "aria-pressed": p.key === period, onClick: () => setPeriod(p.key) },
      h("span", null, p.key === 'ext' ? extLabel : p.label), h("b", { className: heatTone(v) }, heatPct(v)));
  }));
  const map = height => h(HeatMap, { id, rows, path: at, period, height, note, onOpen: open, onEnter: enter, onUp: up, onMore: more });
  const today = entry && entry.day === marketDayKey(Date.now(), def.market), phase = marketSession(def.market).phase;
  const status = mine ? null
    : busy && busy.total ? `Getting prices one by one: ${busy.done} of ${busy.total}`
    : !entry ? (failed ? '' : waiting('heatmap'))
    : (entry.slow ? 'Today\u2019s moves only' : period === 'ext' ? (extLabel === 'Pre' ? 'Before the bell' : 'After hours') : today && phase === 'open' ? 'Open, about 15 min behind' : '')
      || (entry.day ? 'At close, ' + heatDay(entry.day) : '');
  const theme = PBContent.appTheme(PBStore.useSetting('theme')), full = HEAT_PERIOD[period].full;
  const legend = h("div", { className: "heat-legend" },
    h("span", { className: "heat-scale", "aria-label": `Colours run from \u2212${full}% to +${full}%` }, '\u2212' + full + '%',
      h("span", { "aria-hidden": true }, [-3, -2, -1, 0, 1, 2, 3].map(v => h("i", { key: v, style: { background: heatRgb(heatColor(v || null, theme.mode === 'light', theme.heat).rgb) } }))), '+' + full + '%'),
    h("span", { className: "heat-status" }, status));
  const share = r => h(HeatLine, { key: r.k || r.m + ':' + r.t, row: r, name: r.n, sub: (r.l || r.t) + ' \u00b7 ' + (r.w >= 0.095 ? r.w.toFixed(1) : '<0.1') + '%', pct: r.d[period], most: full, onClick: () => open(r) });
  const inside = at.length ? here : null, moved = here.filter(r => r.d[period] != null).sort((a, b) => b.d[period] - a.d[period]);
  const shares = inside && heatSorted(inside, sort, r => r.d[period]);
  const rank = g => g.name === 'Other' || g.pct == null ? -1e9 : g.pct;
  const names = groups.length > 1 ? groups.map(g => ({ ...g, pct: PBCore.basketMove(g.rows, period) })).sort((a, b) => rank(b) - rank(a)) : [];
  const most = Math.max(full / 3, ...names.map(g => Math.abs(g.pct || 0)));
  const empty = mine && !rows.length;
  return h("div", { className: "heat" },
    h("div", { className: "heat-top" },
      h("div", { className: "seg-toggle quiet", role: "group", "aria-label": "Which map" }, [['market', 'Market'], ['portfolio', 'My holdings']].map(([k, label]) =>
        h("button", { key: k, type: "button", className: "seg-opt" + (mode === k ? " active" : ""), "aria-pressed": mode === k, onClick: () => pick(() => setMode(k)) }, label))),
      h("div", { className: "heat-tools" },
        mine ? null : h("button", { type: "button", className: "icon-btn", onClick: () => load(def, true), disabled: !!busy, "aria-label": "Refresh the map" }, busy ? h(LoadMark, null) : h(Icon, { name: "refresh", size: 16 })),
        empty ? null : h("button", { type: "button", className: "icon-btn", onClick: () => setWhole(true), "aria-label": "Fill the screen" }, h(Icon, { name: "maximize", size: 16 })))),
    empty ? h("div", { className: "heat-empty" }, "Your holdings show here as a map once you add some on the Holdings tab.") : h(React.Fragment, null,
      chips, cells,
      h("div", { ref: topRef, className: "heat-stage" }, whole ? h("div", { style: { height: H + 'px' } }) : H ? map(H) : null,
        !mine && !entry && failed && !busy ? h("div", { className: "heat-failed" }, "No prices right now.", h("button", { type: "button", className: "text-btn", onClick: () => load(def, true) }, "Try again")) : null),
      legend,
      counted ? h("div", { className: "heat-breadth" },
        h("span", { className: "heat-breadth-bar", "aria-hidden": true }, ['up', 'flat', 'down'].map(k => breadth[k] ? h("i", { key: k, className: k, style: { flexGrow: breadth[k] } }) : null)),
        h("span", { className: "up" }, breadth.up, ' up'), h("span", { className: "down" }, breadth.down, ' down')) : null,
      names.length ? h("section", { className: "heat-card" },
        h("h3", null, at.length ? "Groups" : "Sectors"),
        names.map(g => h(HeatLine, { key: g.name, name: g.name, sub: (g.w >= 9.95 ? g.w.toFixed(0) : g.w.toFixed(1)) + '% \u00b7 ' + count(g.rows.length), pct: g.pct, most, onClick: () => enterFromList(g.name) }))) : null,
      !inside && moved.length > 5 ? h("section", { className: "heat-card" },
        h("h3", null, "Biggest moves"),
        h("div", { className: "heat-moves" }, [['Up most', moved.filter(r => r.d[period] > 0).slice(0, 5)], ['Down most', moved.filter(r => r.d[period] < 0).slice(-5).reverse()]].map(([label, list]) =>
          h("div", { key: label }, h("h4", null, label), list.length ? list.map(r => h("button", { key: r.k || r.t, type: "button", className: "heat-move", onClick: () => open(r) },
            h(LogoMark, { ticker: r.t, market: r.m, name: r.n }), h("span", null, r.l || r.t), h("b", { className: heatTone(r.d[period]) }, heatPct(r.d[period])))) : h("p", null, "None"))))) : null,
      inside ? h("section", { className: "heat-card", ref: listRef },
        h("div", { className: "heat-card-head" }, h("h3", null, mine ? "Holdings" : "Companies"),
          h("div", { className: "seg-toggle quiet", role: "group", "aria-label": "Order" }, HEAT_SORTS.map(([k, label]) => h("button", { key: k, type: "button", className: "seg-opt" + (sort === k ? " active" : ""), "aria-pressed": sort === k, onClick: () => setSort(k) }, label)))),
        shares.slice(0, all ? undefined : 10).map(share),
        shares.length > 10 && !all ? h("button", { type: "button", className: "heat-all", onClick: () => setAll(true) }, `Show all ${shares.length}`) : null) : null,
      h("p", { className: "heat-about" }, mine
        ? "The more you own of it, the bigger the tile. " + (period === 'all' ? "Total is what each one made since you bought it, in the currency you paid in, without dividends." : "The figures are what the holdings you have now did in that time, not your own profit.")
        : (def.tv && entry && !entry.slow ? `All ${rows.length} companies in the index. ` : def.coverageNote.replace(/^\w/, c => c.toUpperCase()).replace(/ ~ /, ', about ') + '. ')
          + (def.byPrice ? "The Dow goes by share price, so the dearest share has the biggest tile." : "The bigger its share of the index, the bigger the tile.") + " Hold a tile to read it, tap or pinch a sector to go in.")),
    whole ? h("div", { className: "heatmap-fs", role: "dialog", "aria-label": title + " heat map" },
      h("div", { className: "heat-fs-top" }, at.length ? crumbs : h("div", { className: "heat-fs-title" }, title),
        h("button", { type: "button", className: "icon-btn", onClick: () => setWhole(false), "aria-label": "Close" }, h(Icon, { name: "x", size: 16 }))),
      cells, map(null), legend) : null
  );
}

// ─── Dashboard: portfolio growth chart + overview view ──────
// Moved verbatim from app.js (Phase 4 inc 24). The chart cluster (CHART_MONTHS/chartDayLabel/
// buildTimeAxisTicks/PortfolioLineChart) is bucket-private; fmtNum stays in app.js; PortfolioPieChart now lives in this bucket (inc 30)
// (bridged); the two contribution modals are read from PBModals at render time.
// SVG-based line chart for portfolio growth over time
const CHART_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "2 Apr" (optionally "2 Apr ’25") — how a person reads a date, vs raw MM-DD.
function chartDayLabel(dateStr, withYear) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.getDate() + ' ' + CHART_MONTHS[d.getMonth()] + (withYear ? ' ’' + String(d.getFullYear()).slice(2) : '');
}
// Labels for the growth chart's time axis: [{ day, label }] on calendar boundaries
// (weeks, then the 1st and 15th, then months, then years), at most `max` of them.
function buildTimeAxisTicks(from, to, max) {
  const key = d => PBCore.localDateKey(d.getTime());
  const first = new Date(from + 'T00:00:00'), last = new Date(to + 'T00:00:00');
  const span = Math.round((last - first) / 864e5);
  const dayMonth = d => d.getDate() + ' ' + CHART_MONTHS[d.getMonth()];
  const all = [];
  if (span < 14) {
    for (const d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) all.push({ day: key(d), label: dayMonth(d) });
  } else if (span <= 70) {
    const d = new Date(first);
    d.setDate(d.getDate() + ((8 - d.getDay()) % 7));   // Mondays
    for (; d <= last; d.setDate(d.getDate() + 7)) all.push({ day: key(d), label: dayMonth(d) });
  } else if (span <= 140) {
    for (const d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
      if (d.getDate() === 1 || d.getDate() === 15) all.push({ day: key(d), label: dayMonth(d) });
    }
  } else {
    // Months, spaced so they fit and lined up with the year: Jan always gets a label,
    // and carries the year.
    const step = [1, 2, 3, 6, 12].find(n => span / 30.4 / n <= max + 0.5) || 12;
    const d = new Date(first.getFullYear(), first.getMonth() + (first.getDate() > 1 ? 1 : 0), 1);
    for (; d <= last; d.setMonth(d.getMonth() + 1)) {
      if (d.getMonth() % step === 0) all.push({ day: key(d), label: d.getMonth() === 0 ? String(d.getFullYear()) : CHART_MONTHS[d.getMonth()] });
    }
  }
  const every = Math.max(1, Math.ceil(all.length / Math.max(1, max)));
  return all.filter((t, i) => i % every === 0);
}
const GROWTH_RANGES = [
  { key: '1mo', label: '1M', when: 'in the past month' }, { key: '3mo', label: '3M', when: 'in the past 3 months' },
  { key: '6mo', label: '6M', when: 'in the past 6 months' }, { key: 'ytd', label: 'YTD', when: 'this year' },
  { key: '1y', label: '1Y', when: 'in the past year' }, { key: '2y', label: '2Y', when: 'in the past 2 years' },
  { key: '5y', label: '5Y', when: 'in the past 5 years' }, { key: 'all', label: 'All', when: '' }
];
const GROWTH_CHART_H = 180;
// Every wait in the app looks the same: the logo's three bars moving about and settling back
// into the logo, with a soft shimmer over what is happening. The words live here, so a new wait
// adds a line instead of inventing its own look. The first one must say it plainly on its own:
// most waits end before the second shows, and it is the one a screen reader gets.
const LOADING_WORDS = {
  chart: ["Getting past prices", "Joining the dots", "Drawing the line"],
  growth: ["Getting past prices", "Pricing your shares, day by day", "Adding your deposits", "Drawing the line"],
  stats: ["Getting the key figures", "Reading the accounts", "Working out the ratios"],
  news: ["Fetching headlines", "Reading the business pages"],
  earnings: ["Getting earnings dates", "Checking who reports next"],
  calendar: ["Loading the calendar"],
  heatmap: ["Getting live prices", "Sorting gainers from losers", "Colouring in the map"],
  rotation: ["Getting sector prices", "Weighing up the sectors", "Following the money"],
  lines: ["Getting today\u2019s prices", "Drawing the lines"],
  search: ["Searching global exchanges", "Looking a little further"],
  calc: ["Getting prices and dividends", "Reinvesting the dividends", "Doing the sums"],
  file: ["Reading your file", "Going through the rows", "Checking the dates"]
};
const LOADING_EVERY = 2600, LOADING_SLOW = 5; // ms per line; lines before it admits to being slow
// The bars alone, for a button or beside a progress bar. `label` when there are no words next to it.
function LoadMark({ label }) {
  return React.createElement("span", { className: "load-mark", role: label ? "img" : undefined, "aria-label": label, "aria-hidden": label ? undefined : true },
    [0, 1, 2].map(i => React.createElement("span", { key: i, className: "load-track" }, React.createElement("i", null))));
}
// `say`: a key of LOADING_WORDS, or the exact words when they carry a count or a name.
// `size`: 'lg' stacks the bars over the words in the middle of an empty box.
function Loading({ say, size }) {
  const words = LOADING_WORDS[say];
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!words) return undefined;
    const t = setInterval(() => setN(v => Math.min(v + 1, LOADING_SLOW)), LOADING_EVERY);
    return () => clearInterval(t);
  }, [say]);
  const line = !words ? say : (n >= LOADING_SLOW ? "Taking longer than usual" : words[n % words.length]) + '\u2026';
  return React.createElement("span", { className: "load" + (size ? " load-" + size : ""), role: "status", "aria-label": words ? words[0] : say },
    React.createElement(LoadMark, null),
    React.createElement("span", { key: words ? n : 'fixed', className: "load-words", "aria-hidden": true }, line));
}
// A price that isn't here yet. It gives up after a while: a symbol that never answers must end
// as a dash, not look as if it is still on its way.
function PriceWait() {
  const [late, setLate] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLate(true), 15000); return () => clearTimeout(t); }, []);
  return late ? "\u2014" : React.createElement(LoadMark, { label: "Getting the price" });
}
const waiting = (say, size) => React.createElement(Loading, { say, size });
// Inside a button that is busy: the bars, then its words.
const busyLabel = text => React.createElement(React.Fragment, null, React.createElement(LoadMark, null), text);

// The two rows the Dashboard's settings and links are made of: what it is on the left (with
// one quiet line under it if it needs one), and a switch or a value on the right. The whole
// row is the button. Plain functions, not components: they hold no state.
const optText = (label, help) => React.createElement("span", { className: "opt-text" },
  React.createElement("span", { className: "opt-label" }, label),
  help ? React.createElement("span", { className: "opt-help" }, help) : null);
const switchRow = (on, label, help, onClick) => React.createElement("button", { type: "button", className: "opt-row", role: "switch", "aria-checked": on, onClick },
  optText(label, help), React.createElement("span", { className: "opt-switch" + (on ? " on" : "") }));
const linkRow = (label, help, value, onClick) => React.createElement("button", { type: "button", className: "opt-row", onClick },
  optText(label, help), value, React.createElement(window.PBApp.Icon, { name: "chevron", size: 16, className: "opt-chevron" }));

// Which part of a long list to show. `kinds`: what every entry is, a market or one of the two names
// here. Returns [the one shown, 'all' if the chosen one has gone, the row of buttons].
const LIST_KINDS = { ee: "Easy Equities", other: "Other" };
function listFilter(kinds, chosen, onPick) {
  const names = { ...window.PBApp.MARKET_LABELS, ...LIST_KINDS }, found = new Set(kinds);
  const keys = Object.keys(names).filter(k => found.has(k)), at = found.has(chosen) ? chosen : 'all';
  // Frankfurt, Paris and Amsterdam share one label.
  const label = k => keys.some(x => x !== k && names[x] === names[k]) ? k : names[k];
  return [at, keys.length < 2 ? null : React.createElement("div", { className: "tx-filter-row", role: "group", "aria-label": "Show" },
    ['all', ...keys].map(k => React.createElement("button", { key: k, type: "button", className: "tx-filter-btn" + (at === k ? " active" : ""), "aria-pressed": at === k, onClick: () => onPick(k) },
      k === 'all' ? "All" : label(k))))];
}
// A profit or loss, with its percentage after it.
const moneyRow = (key, label, up, text, pct, hidden) => React.createElement("div", { key, className: "opt-row" }, optText(label),
  React.createElement("span", { className: `opt-value ${up ? 'text-up' : 'text-down'}` + (hidden ? " hsum-blur-inline" : "") }, text),
  pct == null ? null : React.createElement("span", { className: `opt-pct ${up ? 'text-up' : 'text-down'}` }, (up ? '+' : '\u2212') + Math.abs(pct).toFixed(1) + '%'));

// Fingers on the growth graph and the stock card's chart, at most once a frame. A finger moving up or down still scrolls the
// page; once it goes sideways, rests, or is joined by a second one, the graph has it and the page
// stays still. (With pointer events the browser could start scrolling halfway through, which
// dropped both fingers.) `on`: grab(x), is there a handle here to drag; hold(xs, dragging), where
// the fingers are, in pixels from the graph's left edge; drop(mode), the last one lifted: 'one',
// 'pair', 'drag', or null for a tap.
function useGraphTouch(ref, ready, on) {
  const live = useRef(on);
  live.current = on;
  useEffect(() => {
    const el = ref.current;
    if (!ready || !el) return;
    let raf = 0, next = null, mode = null, start = null, timer = 0;
    const flush = () => { const xs = next; next = null; if (xs) live.current.hold(xs, mode === 'drag'); };
    const read = touches => {
      const left = el.getBoundingClientRect().left;
      next = [...touches].slice(0, 2).map(t => t.clientX - left);
      if (raf) return;
      flush();                                   // at once, so the marks don't trail the finger by a frame
      raf = requestAnimationFrame(() => { raf = 0; flush(); });
    };
    const begin = (m, touches) => { clearTimeout(timer); mode = m; read(touches); };
    const keep = e => { if (e.cancelable) e.preventDefault(); };
    const onStart = e => {
      const at = e.targetTouches;
      if (at.length > 1) { if (mode !== 'page') { keep(e); begin('pair', at); } return; }
      start = { clientX: at[0].clientX, clientY: at[0].clientY };
      mode = null;
      if (live.current.grab(start.clientX - el.getBoundingClientRect().left)) { keep(e); begin('drag', at); }
      else timer = setTimeout(() => begin('one', [start]), 120);
    };
    const onMove = e => {
      const at = e.targetTouches;
      if (!mode) {
        const dx = Math.abs(at[0].clientX - start.clientX), dy = Math.abs(at[0].clientY - start.clientY);
        if (dx < 5 && dy < 5) return;
        if (dy <= dx) { keep(e); begin('one', at); return; }
        clearTimeout(timer);
        mode = 'page';
      }
      if (mode === 'page') return;
      keep(e);
      if (mode !== 'pair' || at.length > 1) read(at);
    };
    // Two fingers never lift together. The comparison stays as it was when the first one did.
    const onEnd = e => {
      flush();
      if (e.targetTouches.length) return;
      clearTimeout(timer);
      if (mode !== 'page') live.current.drop(mode);
      mode = null;
    };
    el.addEventListener('touchstart', onStart, { passive: false });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [ready]);
}
// Where everything on the growth graph goes, for a width of W pixels. `lead` is the main line and
// `back` the one behind it: value over deposits, or, with "Without new deposits" on, the
// untouched portfolio over the real one.
function growthPlot(points, W, alone) {
  const H = GROWTH_CHART_H, PL = 40, PR = 6, PT = 8, PB = 22, last = points.length - 1;
  const lead = alone ? 'frozen' : 'value', back = alone ? 'value' : 'contributed';
  const span = key => points.reduce((r, p) => [Math.min(r[0], p[key]), Math.max(r[1], p[key])], [Infinity, -Infinity]);
  const [vLo, vHi] = span(lead), [cLo, cHi] = span(back);
  // Deposits far from the value (years of growth, seen over one month) would squash the
  // line flat. Then the graph zooms in on the value and the legend says where they are.
  const far = !alone && vHi > vLo && (vHi - vLo) < 0.22 * (Math.max(vHi, cHi) - Math.min(vLo, cLo));
  const lo = far ? vLo : Math.min(vLo, cLo), hi = far ? vHi : Math.max(vHi, cHi);
  // The lines fill the height; round amounts are marked where they fall. Stretching the
  // axis to the next round amount left the top third of the graph empty.
  const room = hi - lo || Math.abs(hi) * 0.1 || 1;
  const minV = lo >= 0 ? Math.max(0, lo - room * 0.08) : lo - room * 0.08, maxV = hi + room * 0.06;
  const plotW = W - PL - PR, bottom = H - PB, yStep = calcNiceStep((maxV - minV) / 5), yTicks = [];
  for (let i = Math.ceil(minV / yStep - 1e-9); i * yStep <= maxV; i++) yTicks.push(i * yStep);
  // Placed by date, not by position in the list: days without a price take up room too.
  const ms = day => Date.parse(day + 'T00:00:00Z');
  const t0 = ms(points[0].date), t1 = ms(points[last].date);
  const xDay = day => PL + (ms(day) - t0) / Math.max(1, t1 - t0) * plotW;
  const xs = points.map(p => xDay(p.date)), y = v => PT + (1 - (v - minV) / (maxV - minV)) * (bottom - PT);
  const at = (i, v) => xs[i].toFixed(1) + ',' + y(v).toFixed(1);
  const top = points.map((p, i) => at(i, p[lead]));
  // Deposits land on a day: steps, not ramps.
  const under = points.flatMap((p, i) => i && !alone ? [at(i, points[i - 1][back]), at(i, p[back])] : [at(i, p[back])]);
  const x0 = xs[0].toFixed(1), x1 = xs[last].toFixed(1), line = l => 'M' + l.join('L');
  return { W, H, PL, PR, PT, bottom, lead, back, far, hi, maxV, yTicks, xs, y,
    xTicks: buildTimeAxisTicks(points[0].date, points[last].date, Math.max(2, Math.floor(plotW / 56)))
      .map(t => ({ ...t, x: xDay(t.day) })).filter(t => t.x >= PL && t.x <= W - PR - 12),
    leadPath: line(top), backPath: line(under), areaPath: line(top) + `L${x1},${bottom}L${x0},${bottom}Z`,
    // What is between the two lines is the profit: split where they cross.
    gapPath: line(top) + 'L' + under.slice().reverse().join('L') + 'Z',
    over: line(under) + `L${x1},0L${x0},0Z`, below: line(under) + `L${x1},${H}L${x0},${H}Z` };
}
// The place on `xs` nearest to `x`, and how far that is along the line from the one before it.
function growthNear(xs, x) {
  let lo = 0, hi = xs.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
  const f = Math.max(0, Math.min(1, (x - xs[lo]) / Math.max(1e-9, xs[hi] - xs[lo])));
  return { i: f < 0.5 ? lo : hi, lo, hi, f };
}
// The lines and labels. They stay put while a finger moves over them, so they are drawn once.
const GrowthLines = React.memo(function GrowthLines({ plot, alone, label }) {
  const h = React.createElement;
  return h(React.Fragment, null,
    h("defs", null,
      h("linearGradient", { id: "areaGrad", x1: "0", y1: "0", x2: "0", y2: "1" },
        h("stop", { offset: "0%", stopColor: "var(--brand)", stopOpacity: "0.22" }),
        h("stop", { offset: "100%", stopColor: "var(--brand)", stopOpacity: "0" })),
      h("clipPath", { id: "growthOver" }, h("path", { d: plot.over })),
      h("clipPath", { id: "growthBelow" }, h("path", { d: plot.below }))),
    plot.yTicks.map(v => h("g", { key: 'y' + v },
      h("line", { className: "growth-grid", x1: plot.PL, x2: plot.W - plot.PR, y1: plot.y(v), y2: plot.y(v) }),
      h("text", { className: "growth-axis", x: plot.PL - 7, y: plot.y(v) + 3.5, textAnchor: "end" }, label(v)))),
    plot.xTicks.map(t => h("text", { key: 'x' + t.day, className: "growth-axis", x: t.x, y: plot.H - 6, textAnchor: "middle" }, t.label)),
    plot.far || alone ? h("path", { d: plot.areaPath, fill: "url(#areaGrad)" }) : h(React.Fragment, null,
      h("path", { className: "growth-gap", d: plot.gapPath, clipPath: "url(#growthOver)" }),
      h("path", { className: "growth-gap loss", d: plot.gapPath, clipPath: "url(#growthBelow)" })),
    plot.far ? null : h("path", { className: alone ? "growth-line-real" : "growth-line-in", d: plot.backPath }),
    h("path", { className: "growth-line", d: plot.leadPath }));
});
// What the portfolio was worth each day against the money put in. PBCore.growthSeries does
// the sums; this fetches the daily prices and exchange rates, and draws.
// `sharesOnly`: the deposits don't add up (PBCore.recordGap), so it leaves them out.
function PortfolioLineChart({ positions, transactions, contributions, sharesOnly, onCheckRecords, displayCurrency, fxRates }) {
  const { fmtCcy, fmtCcySigned } = window.PBApp;
  const prices = PBStore.usePricesMap();
  const valueHidden = PBStore.useSetting('valueHidden');
  const [range, setRange] = useState('1y');
  const [feed, setFeed] = useState({ history: {}, fx: {} });
  // Starts true when there is anything to load: starting false let ONE frame of the
  // placeholder line through before the skeleton, on every visit to the Dashboard.
  const [loading, setLoading] = useState(() => positions.length > 0);
  // The day under a finger, or the two being compared: { days, px, kept, peak }. Days, not
  // positions in the list: the list changes when prices land. `px`: where the fingers are, so the
  // marks slide along with them. `kept`: it stays once they are gone.
  const [held, setHeld] = useState(null);
  const [more, setMore] = useState(false);      // "Look closer"
  const [attempt, setAttempt] = useState(0);
  const [alone, setAlone] = useState(false);    // "Without new deposits"
  const [custom, setCustom] = useState(null);   // { from, to } once dates are picked
  const plotRef = useRef(null), headRef = useRef(null), grabbed = useRef(0);
  // The width observer attaches once, so this ref sits on the wrapper of every branch.
  const [wrapRef, width] = useContainerWidth();
  const rates = fxRates?.rates || null;
  // LOCAL date: toISOString() is still yesterday between 00:00 and 02:00 SAST.
  const today = PBCore.localDateKey();

  // Every listing ever held and every currency involved, each from just before it is
  // first needed (a purchase on a Sunday takes Friday's close).
  const need = useMemo(() => {
    const back = (day, n) => PBCore.localDateKey(new Date(day + 'T12:00:00').getTime() - n * 864e5);
    const listings = PBCore.growthListings(positions, transactions, today)
      .map(l => ({ key: l.key, ticker: l.ticker, market: l.market, from: back(l.from, 10) }));
    const start = listings.reduce((a, l) => l.from < a ? l.from : a, back(today, 10));
    const codes = [...new Set([displayCurrency, ...listings.map(l => marketCurrency(l.market))])].filter(c => c !== 'USD');
    return { listings, start, codes: listings.every(l => marketCurrency(l.market) === displayCurrency) ? [] : codes };
  }, [positions, transactions, displayCurrency, today]);
  const needKey = JSON.stringify(need);
  useEffect(() => {
    if (!need.listings.length) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    const got = { history: {}, fx: {} };
    const jobs = [
      ...need.codes.map(c => async () => { const bars = await PBData.fetchDailyRates(c, need.start); if (bars) got.fx[c] = bars; }),
      ...need.listings.map(l => async () => { const h = await PBData.fetchDailyCloses(l.ticker, l.market, l.from); if (h) got.history[l.key] = h; })
    ];
    // One commit for the whole load, so the line appears once instead of redrawing as each
    // holding lands. The exception: past 10 seconds show what there is, so one dead symbol
    // can't hold the graph back.
    // Not under a finger: working out years of it takes a frame or two (PBStore.whenCalm).
    const commit = () => { if (!cancelled) setFeed(prev => ({ history: { ...prev.history, ...got.history }, fx: { ...prev.fx, ...got.fx } })); };
    const slow = setTimeout(() => { if (Object.keys(got.history).length) PBStore.whenCalm(commit); }, 10000);
    // Five at a time: 20+ at once swamps the shared free proxies.
    const worker = async () => { while (jobs.length && !cancelled) await jobs.shift()().catch(() => {}); };
    Promise.all([1, 2, 3, 4, 5].map(worker)).then(() => {
      clearTimeout(slow);
      PBStore.whenCalm(() => { if (!cancelled) { commit(); setLoading(false); } });
    });
    return () => { cancelled = true; clearTimeout(slow); };
  }, [needKey, attempt]);

  const series = useMemo(() => PBCore.growthSeries({ positions, transactions, contributions, prices,
    history: feed.history, fx: feed.fx, displayCurrency, rates, today, sharesOnly }),
    [positions, transactions, contributions, prices, feed, displayCurrency, rates, today, sharesOnly]);
  const firstDay = series.points.length ? series.points[0].date : today;
  const dates = custom && custom.from >= firstDay && custom.from < custom.to && custom.to <= today ? custom : null;
  const cutoff = custom ? (dates ? dates.from : null) : PBCore.growthCutoff(range, today);
  const until = dates ? dates.to : null;
  const freeze = cutoff && cutoff > firstDay ? cutoff : firstDay;
  const shown = useMemo(() => alone ? PBCore.growthSeries({ positions, transactions, contributions, prices,
    history: feed.history, fx: feed.fx, displayCurrency, rates, today, freeze, sharesOnly }) : series,
    [alone, freeze, series]);
  const view = useMemo(() => PBCore.growthWindow(shown.points, cutoff, until, shown.basis), [shown, cutoff, until]);
  // The day the profit was highest: the widest the gap between the lines has been.
  const peak = useMemo(() => {
    const made = p => p.value - p.contributed;
    const top = series.points.reduce((a, p) => !a || made(p) > made(a) ? p : a, null);
    return top && made(top) > 0 ? { date: top.date, made: made(top), now: made(series.points[series.points.length - 1]) } : null;
  }, [series]);
  // More points than pixels only costs time. The first, the last and the highest always stay.
  const points = useMemo(() => {
    const all = view.points, step = Math.ceil(all.length / 400), top = peak && peak.date;
    return step < 2 ? all : all.filter((p, i) => i === all.length - 1 || p.date === top || (i % step === 0 && all.length - 1 - i >= step / 2));
  }, [view, peak]);
  const plot = useMemo(() => points.length < 2 ? null : growthPlot(points, Math.max(260, width || 340), alone), [points, width, alone]);
  const sym = CURRENCY_SYMBOLS[displayCurrency] || '$', maxV = plot ? plot.maxV : 1;
  // As many decimals as the step needs, so neighbouring labels never read the same.
  const short = useCallback(v => {
    if (valueHidden) return '\u2022\u2022\u2022\u2022';
    const [div, unit] = v === 0 ? [1, ''] : maxV >= 1e6 ? [1e6, 'M'] : maxV >= 1e4 ? [1e3, 'k'] : [1, ''];
    return (v < 0 ? '\u2212' : '') + sym + (div === 1 ? Math.round(Math.abs(v)).toLocaleString('en-US') : +(Math.abs(v) / div).toFixed(3) + unit);
  }, [valueHidden, sym, maxV]);

  const place = day => { const i = points.findIndex(p => p.date >= day); return i < 0 ? points.length - 1 : i; };
  const holdAt = (px, at) => {
    const days = px.map(x => points[growthNear(plot.xs, x).i].date);
    setHeld(prev => prev && prev.px && String(prev.px) === String(px) ? prev : { ...at, days, px });
  };
  const showing = !loading || Object.keys(feed.history).length > 0;
  useGraphTouch(plotRef, showing && !!plot, {
    // Within a finger's width of either end of a comparison: drag that end.
    grab: x => {
      if (!held || !held.kept || held.days.length < 2) return false;
      const off = held.days.map(d => Math.abs(plot.xs[place(d)] - x));
      grabbed.current = off[0] <= off[1] ? 0 : 1;
      return off[grabbed.current] <= 28;
    },
    hold: (xs, dragging) => holdAt(dragging ? held.days.map((d, i) => i === grabbed.current ? xs[0] : plot.xs[place(d)]) : xs, { kept: dragging }),
    drop: mode => setHeld(prev => prev && mode && mode !== 'one' && prev.days.length === 2 && prev.days[0] !== prev.days[1]
      ? { days: prev.days.slice().sort(), kept: true } : null)
  });

  const blur = valueHidden ? " val-blur" : "";
  const inLabel = series.basis === 'deposits' ? 'Deposited' : transactions.some(t => t.type === 'sell') ? 'Paid for shares, less sales' : 'Paid for shares';
  const dateBox = (key, label, min, max) => React.createElement("label", { className: "growth-date" }, label,
    React.createElement("b", null, custom[key] ? chartDayLabel(custom[key], true) : "Pick a day"),
    React.createElement("input", { type: "date", value: custom[key], min, max, onChange: e => setCustom({ ...custom, [key]: e.target.value }) }));
  // Cents say nothing on an amount this size.
  const money = (v, f) => Math.abs(v) >= 1000 ? f(Math.round(v), displayCurrency).replace(/\.00$/, '') : f(v, displayCurrency);
  const goToPeak = () => {
    setAlone(false);
    // The shortest period that has it, unless it is on screen already.
    if (custom || !(peak.date > points[0].date)) {
      setCustom(null);
      setRange((['1y', '2y'].map(k => [k, PBCore.growthCutoff(k, today)]).find(([, d]) => d < peak.date) || ['all'])[0]);
    }
    setHeld({ days: [peak.date], kept: true, peak: true });
    if (headRef.current) headRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  // Sold shares Yahoo has no prices for: trying again can't help, so they are only mentioned.
  const isHeld = key => positions.some(p => p.shares > 0 && PBCore.priceKey(p.market, p.ticker) === key);
  const gone = series.gone.filter(k => !isHeld(k)), blank = series.gone.filter(isHeld);
  const controls = React.createElement(React.Fragment, null,
    React.createElement("div", { className: "growth-ranges" },
      // 5Y shows the same as All until there are five years.
      GROWTH_RANGES.filter(r => r.key !== '5y' || range === '5y' || PBCore.growthCutoff('5y', today) > firstDay).map(r => React.createElement("button", {
        key: r.key, className: `chart-range-btn ${!custom && range === r.key ? 'active' : ''}`, "aria-pressed": !custom && range === r.key,
        onClick: () => { setHeld(null); setCustom(null); setRange(r.key); } }, r.label))),
    React.createElement("div", { className: "opt-list growth-tools" },
      React.createElement("button", { type: "button", className: "opt-row growth-more" + (more ? " open" : ""), "aria-expanded": more, onClick: () => setMore(!more) },
        optText("Look closer"),
        !more && (alone || custom) ? React.createElement("span", { className: "opt-value muted" }, alone ? "Without new deposits" : "Comparing days") : null,
        React.createElement(window.PBApp.Icon, { name: "chevron-down", size: 16, className: "opt-chevron" })),
      more && peak && series.points.length > 1 ? linkRow("Go to your highest profit", peak.date === today ? "Today" : chartDayLabel(peak.date, true),
        React.createElement("span", { className: "opt-value text-up" + blur }, money(peak.made, fmtCcySigned)), goToPeak) : null,
      more ? switchRow(alone, "Without new deposits", "What you\u2019d have now if you had left your shares alone since the first day shown", () => { setHeld(null); setAlone(!alone); }) : null,
      more ? switchRow(!!custom, "Compare two days", "Pick the dates here, or put two fingers on the graph. Drag either end to move it", () => { setHeld(null); setCustom(custom ? null : { from: freeze, to: today }); }) : null,
      more && custom ? React.createElement("div", { className: "growth-dates" },
        dateBox('from', "From", firstDay, custom.to || today), dateBox('to', "To", custom.from || firstDay, today),
        dates ? null : React.createElement("div", { className: "growth-dates-note" },
          `Pick a From date before the To date, between ${chartDayLabel(firstDay, true)} and today.`)) : null,
      more && gone.length ? React.createElement("div", { className: "growth-tools-note" },
        `${gone.length === 1 ? '1 share' : gone.length + ' shares'} you sold ${gone.length === 1 ? 'has' : 'have'} no price history any more. Between buying and selling, ${gone.length === 1 ? 'it is' : 'they are'} drawn as a straight line.`) : null));
  // Every branch lays out the same rows at the same height, so nothing below moves when
  // the skeleton gives way to the line.
  const frame = (big, sub, body, legend, notes) => React.createElement("div", { className: "chart-line-wrap", ref: wrapRef },
    React.createElement("div", { className: "growth-head" + (loading ? " busy" : ""), ref: headRef },
      React.createElement("div", { className: "growth-head-main" }, big,
        held && held.kept ? React.createElement("button", { type: "button", className: "text-btn growth-done", onClick: () => setHeld(null) }, "Done")
          : loading && Object.keys(feed.history).length ? React.createElement("span", { className: "growth-busy" }, waiting("Updating\u2026")) : null),
      React.createElement("div", { className: "growth-head-sub" }, sub)),
    body, React.createElement("div", { className: "growth-legend" }, legend), controls,
    notes && notes.some(Boolean) ? React.createElement("div", { className: "growth-notes" }, notes) : null);

  // Until the first prices land the only line to draw is a guess, so hold a skeleton.
  if (loading && Object.keys(feed.history).length === 0) {
    return frame("\u2014", "\u00a0",
      React.createElement("div", { className: "chart-skeleton growth-skeleton" },
        React.createElement("div", { className: "chart-skeleton-line" }), waiting('growth', 'lg')), null);
  }
  if (points.length < 2) {
    return frame("\u2014", "Nothing to show yet",
      React.createElement("div", { className: "chart-empty growth-empty" }, "Your graph starts the day after your first purchase."), null);
  }

  const { W, H, PT, bottom, lead, back, far, xs, y } = plot, last = points.length - 1;
  const rough = v => { const to = maxV >= 1e6 ? 1000 : maxV >= 1e4 ? 100 : 1; return Math.round(v / to) * to; };
  // Where the marks are. Under a finger they are between two days, on the lines.
  const marks = !held ? [] : held.px ? held.px.map(x => {
    const n = growthNear(xs, x), a = points[n.lo], b = points[n.hi];
    return { i: n.i, x: xs[n.lo] + (xs[n.hi] - xs[n.lo]) * n.f, top: a[lead] + (b[lead] - a[lead]) * n.f, under: alone ? a[back] + (b[back] - a[back]) * n.f : (n.f < 1 ? a : b)[back] };
  }) : held.days.map(place).map(i => ({ i, x: xs[i], top: points[i][lead], under: points[i][back] }));
  const idx = marks.map(m => m.i).sort((a, b) => a - b);
  const h = idx.length === 1 || (idx.length === 2 && idx[0] === idx[1]) ? idx[0] : null;
  const pair = idx.length === 2 && idx[0] < idx[1] ? idx : null;
  const between = pair ? PBCore.growthWindow(shown.points, points[pair[0]].date, points[pair[1]].date, shown.basis) : view;
  // One day: everything made up to then. Otherwise what was made in the period.
  const day = h != null ? points[h] : null, total = p => p.value - p.contributed;
  const made = day ? { change: alone ? day.frozen : total(day), pct: !alone && series.basis === 'deposits' && day.contributed > 0 ? total(day) / day.contributed * 100 : null }
    : alone ? between.frozen : { change: between.profit, pct: between.pct };
  const up = made.change >= 0;
  const daySpan = (a, b) => chartDayLabel(a, true) + ' \u2013 ' + chartDayLabel(b, true);
  const span = pair ? daySpan(points[pair[0]].date, points[pair[1]].date) : dates ? daySpan(dates.from, dates.to) : null;
  const amount = (v, key) => React.createElement("span", { key: key || 'm', className: "mono" + blur }, money(v, fmtCcy));
  const big = day && alone ? React.createElement("span", { className: "growth-big mono" + blur }, money(day.frozen, fmtCcy))
    : [React.createElement("span", { key: 'a', className: `growth-big mono ${up ? 'text-up' : 'text-down'}` + blur }, money(made.change, fmtCcySigned)),
      made.pct != null ? React.createElement("span", { key: 'p', className: `growth-pct ${up ? 'up' : 'down'}` }, (up ? '+' : '\u2212') + Math.abs(made.pct).toFixed(1) + '%') : null];
  const on = day ? (day.date === today ? 'today' : 'on ' + chartDayLabel(day.date, true)) : '';
  const what = up ? 'Profit' : 'Loss', less = held && held.peak && peak ? peak.made - peak.now : 0;
  const sub = day ? (alone ? 'If left alone, ' + on
      : held.peak ? ['Your highest profit, ' + on, less >= 1 ? ' \u00b7 ' : null, less >= 1 ? amount(less) : null, less >= 1 ? ' more than now' : null]
      : `Overall ${what.toLowerCase()} ${on}`)
    : alone ? (pair ? span + ', left alone' : [`Left alone ${until && until < today ? span : 'since ' + chartDayLabel(points[0].date, true)}: `, amount(points[last].frozen)])
    : span ? `${what}, ${span}` : `${what} ` + (view.whole ? 'since ' + chartDayLabel(points[0].date, true) : GROWTH_RANGES.find(r => r.key === range).when);
  const lost = series.missing.length + blank.length, noRates = need.codes.some(c => !feed.fx[c]);
  const only = lost === 1 ? [...series.missing, ...blank][0].split(':')[1] : null;

  // The box around the graph takes every touch. A finger that lands on a line or a dot would be
  // that element's, and be lost when it is redrawn.
  const chart = React.createElement("div", { className: "growth-plot", ref: plotRef,
    // A mouse reads the graph by passing over it.
    onPointerMove: e => { if (e.pointerType === 'mouse' && !(held && held.kept)) holdAt([e.clientX - e.currentTarget.getBoundingClientRect().left]); },
    onPointerLeave: e => { if (e.pointerType === 'mouse' && !(held && held.kept)) setHeld(null); }
  }, React.createElement("svg", {
    width: "100%", height: H, viewBox: `0 0 ${W} ${H}`, className: "chart-line-svg", preserveAspectRatio: "none",
    role: "img", "aria-label": (alone ? 'Portfolio without new deposits' : 'Portfolio value') + `, ${daySpan(points[0].date, points[last].date)}` + (valueHidden ? '' : `, ending at ${fmtCcy(points[last][lead], displayCurrency)}`)
  },
    React.createElement(GrowthLines, { plot, alone, label: short })),
  // The marks are a drawing of their own on top, so moving them never redraws the lines.
  React.createElement("svg", { width: "100%", height: H, viewBox: `0 0 ${W} ${H}`, className: "growth-marks", preserveAspectRatio: "none", "aria-hidden": true },
    pair ? React.createElement("rect", { className: "growth-between", x: Math.min(marks[0].x, marks[1].x), width: Math.abs(marks[1].x - marks[0].x), y: PT, height: bottom - PT }) : null,
    !marks.length ? React.createElement("circle", { className: "growth-dot", cx: xs[last], cy: y(points[last][lead]), r: 4 }) : marks.map((m, n) => React.createElement("g", { key: n },
      React.createElement("line", { className: "growth-cursor", x1: m.x, x2: m.x, y1: PT, y2: bottom }),
      pair && held.kept ? React.createElement("rect", { className: "growth-handle", x: m.x - 3, y: bottom - 9, width: 6, height: 18, rx: 3 }) : null,
      far ? null : React.createElement("circle", { className: "growth-dot in", cx: m.x, cy: y(m.under), r: 4 }),
      React.createElement("circle", { className: "growth-dot", cx: m.x, cy: y(m.top), r: 5 })))));
  // What the lines say: at the end, on the day under a finger, or how much each moved between two
  // days. Value less deposits is the profit.
  const [a, b] = pair ? [points[pair[0]], points[pair[1]]] : [null, day || points[last]];
  const cell = (cls, label, v, tone) => React.createElement("div", { key: cls, className: "growth-key " + cls },
    React.createElement("span", { className: "growth-key-name" }, label),
    React.createElement("span", { className: "growth-key-value" + (tone ? (v >= 0 ? ' text-up' : ' text-down') : '') + blur }, money(v, a || tone ? fmtCcySigned : fmtCcy)));
  const moved = k => b[k] - (a ? a[k] : 0), gain = moved('value') - moved('contributed');
  const legend = alone ? [cell('line', "Without new deposits", moved('frozen')), cell('real', "What really happened", moved('value'))]
    : [cell('line', series.cash > 0.005 ? "Value + sale cash" : sharesOnly ? "Value of shares" : "Value", moved('value')),
      cell('in', inLabel + (far ? (points[last].contributed > plot.hi ? ', above view' : ', below view') : ''), moved('contributed')),
      cell(gain >= 0 ? 'made' : 'made loss', a ? what : gain >= 0 ? "Overall profit" : "Overall loss", gain, true)];
  const since = chartDayLabel(points[0].date, true);
  const notes = [
    !alone ? null : React.createElement("div", { key: 'a' }, `The shares you had on ${since}, left alone. `, points[last].trades > 0
      ? ["Your buys and sells after that have made ",
        React.createElement("span", { key: 'm', className: `mono growth-since ${points[last].since >= 0 ? 'text-up' : 'text-down'}` + blur }, money(points[last].since, fmtCcySigned)), "."]
      : "You didn't buy or sell anything after that, so both lines are the same."),
    sharesOnly ? React.createElement("div", { key: 'r' }, "Deposits and sale cash are left out until your records add up. ",
      React.createElement("button", { className: "text-btn", onClick: onCheckRecords }, "See why")) : null,
    !loading && (lost || noRates) ? React.createElement("div", { key: 'm' },
      lost ? `No price history for ${only || lost + ' holdings'}, so ${only ? 'it is' : 'they are'} drawn as a straight line. ` : '',
      noRates ? "Past exchange rates didn't load, so today's rate is used throughout. " : '',
      series.missing.length || noRates ? React.createElement("button", { className: "text-btn growth-retry", onClick: () => setAttempt(n => n + 1) }, "Try again") : null) : null
  ];
  return frame(big, sub, chart, legend, notes);
}
// "This share split since you bought it" (App shows it above the Dashboard, Holdings
// and TFSA tabs). A split changes the share count, not what was paid, and nobody but
// the user knows whether they already typed in the new count, so it asks and never
// adjusts by itself. The answer is kept on the holding (splitsSeen): asked once.
function SplitNotice({ positions, transactions, splitEvents, onAnswer }) {
  const { Icon } = window.PBApp;
  const hidden = PBStore.useSetting('valueHidden');
  const offers = positions.map(p => {
    const rec = splitEvents[priceKey(p.market, p.ticker)];
    const pending = rec ? PBCore.pendingSplit(p, rec.splits, transactions) : null;
    return pending ? { p, rec, pending } : null;
  }).filter(Boolean);
  if (!offers.length) return null;
  const { p, rec, pending } = offers[0];
  const s = pending.split, sym = CURRENCY_SYMBOLS[PBCore.positionCostCcy(p)] || '';
  const when = new Date(s.day + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const qty = (n) => React.createElement("span", { className: "mono" + (hidden ? " hsum-blur-inline" : "") }, PBCore.fmtQty(n));
  const answer = (adjust) => onAnswer(p.id, s.day, rec.splits, adjust);
  return React.createElement("div", { className: "card mb-4 split-notice", role: "status" },
    React.createElement("div", { className: "split-notice-title" },
      React.createElement(Icon, { name: "alert", size: 15 }), p.ticker + " split " + s.num + "-for-" + s.den + " on " + when),
    React.createElement("div", { className: "text-sm" },
      "You bought before that. Adjusting changes ", qty(p.shares), " shares to ", qty(pending.shares),
      " and your average cost from ", sym + PBCore.fmtPrice(p.costBasis), " to ", sym + PBCore.fmtPrice(pending.costBasis),
      ". What you paid in total stays the same."),
    React.createElement("div", { className: "text-xs text-dim" }, "If the share count here already matches your broker, choose Already included."),
    React.createElement("div", { className: "form-actions" },
      offers.length > 1 ? React.createElement("span", { className: "text-xs text-dim split-notice-more" }, (offers.length - 1) + " more after this") : null,
      React.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: () => answer(false) }, "Already included"),
      React.createElement("button", { className: "btn btn-primary btn-sm", type: "button", onClick: () => answer(true) }, "Adjust")));
}

// The shell of every Dashboard sheet. Swipe-to-close and the page lock live here, because
// the sheets that were built by hand had neither: swiping down scrolled the page behind them.
function Sheet({ title, subtitle, bodyClass, onClose, children }) {
  const { Icon, useBodyScrollLock } = window.PBApp;
  const panelRef = useRef(null);
  window.PBModals.useSwipeDownToClose(panelRef, onClose);
  useBodyScrollLock();
  return React.createElement("div", { className: "modal" },
    React.createElement("div", { className: "modal-backdrop", onClick: onClose }),
    React.createElement("div", { className: "modal-panel", ref: panelRef, style: { maxWidth: 520 } },
      React.createElement("div", { className: "modal-handle" }),
      React.createElement("div", { className: "modal-header" },
        React.createElement("div", null,
          React.createElement("div", { className: "modal-title" }, title),
          React.createElement("div", { className: "modal-subtitle" }, subtitle)),
        React.createElement("button", { className: "modal-close", onClick: onClose, "aria-label": "Close" },
          React.createElement(Icon, { name: "x" }))),
      React.createElement("div", { className: "modal-body" + (bodyClass ? " " + bodyClass : "") }, children)));
}
// Cash from sales and what each sale made (the button under Overall Return). Two things
// here only the user knows: which buys were paid for with sale money, and what an old
// sale's shares cost when the app has no record of it.
function SalesSheet({ sales: allSales, buys: allBuys, cash, profit, unknown, displayCurrency, rates, onSetBuySource, onSetSaleCost, onUndo, onWithdraw, onClose }) {
  const { Icon, fmtCcy, fmtCcySigned } = window.PBApp;
  const hidden = PBStore.useSetting('valueHidden');
  const blur = hidden ? " hsum-blur-inline" : "";
  const [costs, setCosts] = useState({});
  const [filter, setFilter] = useState('all');
  // What still needs an answer comes first. Settled when the sheet opens, so nothing moves on the last answer.
  const [asksFirst] = useState(allBuys.some(b => !b.answered));
  // A report says itself what paid for its buys: only the others are a question.
  const asked = allBuys.filter(b => !(b.answered && b.tx.source === 'ee'));
  const [at, filterRow] = listFilter([...allSales, ...asked].map(x => x.tx.market), filter, setFilter);
  const mine = x => at === 'all' || x.tx.market === at, sales = allSales.filter(mine), buys = asked.filter(mine);
  const inShown = f => sales.reduce((n, x) => n + (convertCcy(f(x), x.ccy, displayCurrency, rates) || 0), 0);
  const setCost = (id, v) => setCosts(c => ({ ...c, [id]: v }));
  const sym = c => CURRENCY_SYMBOLS[c] || c + ' ';
  const day = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const head = (t) => React.createElement("div", { className: "sales-row-head" },
    React.createElement("b", null, t.ticker), React.createElement("span", { className: "market-badge" }, t.market),
    React.createElement("span", { className: "sales-meta" }, day(t.date)));
  const open = buys.filter(b => !b.answered);
  const choice = (ids, value) => React.createElement("div", { className: "seg-toggle quiet" },
    [[false, "New money"], [true, "Cash from a sale"]].map(([v, label]) => React.createElement("button", {
      key: label, type: "button", className: "seg-opt" + (value === v ? " active" : ""), "aria-pressed": value === v,
      onClick: () => onSetBuySource(ids, v)
    }, label)));
  const total = (label, value, cls) => React.createElement("div", { className: "opt-row" },
    optText(label), React.createElement("span", { className: "opt-value " + (cls || "") + blur }, value));
  // The cash is one pot, so it can't be split by market. What was sold and made can.
  const made = at === 'all' ? profit : inShown(x => x.profit || 0), known = at === 'all' ? unknown < sales.length : sales.some(x => x.profit != null);
  const asking = buys.length ? React.createElement(React.Fragment, { key: 'b' },
    React.createElement("div", { className: "sheet-title" }, "Buys after a sale"),
    React.createElement("p", { className: "sheet-help" }, "Where did the money for these come from? Until you answer, the sale money still counts, so your return can look too high.",
      buys.some(b => b.tx.market === 'TFSA') ? " This doesn't change your TFSA contribution log." : "",
      asked.length < allBuys.length ? " Your Easy Equities reports answer it for the buys in them, so those aren\u2019t listed." : ""),
    open.length > 1 ? React.createElement("div", { className: "sales-all" },
      React.createElement("b", null, "Answer all " + open.length + " at once"),
      choice(open.map(b => b.tx.id), null)) : null,
    buys.map(b => React.createElement("div", { key: b.tx.id, className: "sales-row" },
      React.createElement("div", { className: "sales-row-top" }, head(b.tx),
        React.createElement("span", { className: "sales-amount" + blur }, sym(b.tx.currency || marketCurrency(b.tx.market)) + PBCore.fmtPrice(b.tx.shares * b.tx.price))),
      choice([b.tx.id], b.answered ? b.tx.fromSales > 0 : null)))) : null;
  const sold = sales.length ? React.createElement(React.Fragment, { key: 's' },
    React.createElement("div", { className: "sheet-title" }, "Sales"),
    sales.map(x => {
      const id = x.tx.id, typed = parseDecimal(costs[id]);
      // A cost can be corrected too: a typo here used to be stuck for good.
      const typing = x.cost == null || costs[id] != null;
      return React.createElement("div", { key: x.tx.id, className: "sales-row" },
        React.createElement("div", { className: "sales-row-top" }, head(x.tx),
          x.profit == null ? React.createElement("span", { className: "sales-amount muted" }, "Cost unknown")
            : React.createElement("span", { className: "sales-amount " + (x.profit >= 0 ? "text-up" : "text-down") + blur },
                (x.profit >= 0 ? '+' : '\u2212') + sym(x.ccy) + PBCore.fmtPrice(Math.abs(x.profit)))),
        React.createElement("div", { className: "sales-meta" },
          React.createElement("span", { className: blur.trim() }, PBCore.fmtQty(x.tx.shares)), " sold at ", sym(x.ccy), PBCore.fmtPrice(x.tx.price),
          x.cost != null ? " \u00b7 average cost " + sym(x.ccy) + PBCore.fmtPrice(x.cost) : ""),
        typing ? React.createElement("div", { className: "sales-cost" },
          React.createElement("div", { className: "input-prefix-wrap" },
            React.createElement("span", { className: "prefix" }, sym(x.ccy)),
            React.createElement("input", { type: "text", inputMode: "decimal", autoComplete: "off", "aria-label": "Average cost for " + x.tx.ticker,
              placeholder: "What you paid each", value: costs[id] || '',
              onChange: e => setCost(id, PBCore.cleanAmountInput(e.target.value)) })),
          React.createElement("button", { className: "btn btn-secondary", disabled: !(typed > 0), onClick: () => { onSetSaleCost(id, typed); setCosts(({ [id]: _done, ...rest }) => rest); } }, "Save"),
          React.createElement(AmountHint, { value: costs[id] || '', onUse: v => setCost(id, v) })) : null,
        React.createElement("div", { className: "sales-actions" },
          typing ? null : React.createElement("button", { className: "text-btn", type: "button", "aria-label": "Change the cost for " + x.tx.ticker,
            onClick: () => setCost(id, PBCore.priceInputValue(x.cost)) }, "Change cost"),
          React.createElement("button", { className: "text-btn", type: "button", "aria-label": "Undo the sale of " + x.tx.ticker, onClick: () => onUndo(x.tx) }, "Undo sale")));
    })) : null;
  return React.createElement(Sheet, { title: "Sales and cash", subtitle: "What you sold and where the money went", bodyClass: "sales-sheet", onClose },
    filterRow,
    React.createElement("div", { className: "opt-list" },
      at === 'all' ? total("Cash from sales", fmtCcy(cash, displayCurrency)) : total("Sold for", fmtCcy(inShown(x => x.tx.shares * x.tx.price), displayCurrency)),
      known ? total("Realised profit", fmtCcySigned(made, displayCurrency), made >= 0 ? "text-up" : "text-down")
        : total("Realised profit", sales.length ? "Cost unknown" : "Nothing sold", "muted"),
      cash > 0.005 ? linkRow("Log a withdrawal", "If you took money from a sale out, such as to your bank", null, () => onWithdraw(at)) : null),
    at !== 'all' ? null : React.createElement("p", { className: "sheet-help" }, "Cash from sales counts in your overall return until you buy with it or take it out."),
    asksFirst ? [asking, sold] : [sold, asking]);
}
// ── Records no report has ──
// Easy Equities' reports prove themselves; what was typed in, scanned or came from Luno before
// them does not. PBCore.reviewRecords finds what is left over and what has no deposit behind
// it. The import review and the Dashboard ask the same questions about it, with the hook and
// the rows below. `book`: { positions, transactions, contributions, tfsaDeposits, moneyLines }.
function useRecords(book, ctx) {
  const [choice, setChoice] = useState({ kept: null, drop: [], rand: [], fund: true });
  const run = c => PBCore.reviewRecords(book, c, ctx);
  const ready = !!book && !!ctx.rates, deps = [book, ctx.rates, ctx.displayCurrency, ctx.tfsaInDeposits];
  const base = useMemo(() => ready ? run({}) : null, deps);
  const review = useMemo(() => ready ? run({ ...choice, fund: false }) : null, [...deps, choice]);
  // Leftovers are always shown. They must be answered for when the money doesn't add up, or
  // when one repeats a report's own trades; otherwise they are kept unless turned off.
  const asks = !!base && base.strays.length > 0 && (base.missing.total > 0 || base.strays.some(r => r.twin));
  return { base, review, asks, choice: asks || choice.kept != null ? choice : { ...choice, kept: true }, setChoice, ready: ready && (!asks || choice.kept != null) };
}
function RecordRows({ records, displayCurrency }) {
  const { fmtCcy } = window.PBApp;
  const { base, review, choice, setChoice, ready } = records;
  const hidden = PBStore.useSetting('valueHidden');
  const h = React.createElement;
  const blur = kid => h("span", { className: hidden ? "hsum-blur-inline" : "" }, kid);
  const M = (n, ccy) => blur(fmtCcy(n, ccy || displayCurrency));
  const day = d => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const about = r => {
    const of = k => r.trades.filter(t => t.type === k), sum = (l, f) => l.reduce((n, t) => n + f(t), 0);
    const buys = of('buy'), sells = of('sell'), ccy = t => t.currency || marketCurrency(t.market), all = l => sum(l, t => t.shares * t.price);
    const last = sells.map(t => t.date || '').sort().pop(), bits = [];
    if (r.held > 0) bits.push(h(React.Fragment, null, "You hold ", blur(PBCore.fmtQty(Number(r.held.toFixed(4))))));
    // What it really cost, not the log's own prices, which can be typed wrong.
    if ((r.held > 0 || buys.length) && (r.paid ? r.paid.amount > 0 : all(buys) > 0)) bits.push(h(React.Fragment, null, bits.length ? "bought for " : "Bought for ", r.paid ? M(r.paid.amount, r.paid.currency) : M(all(buys), ccy(buys[0]))));
    if (!(r.held > 0) && !sells.length) bits.push("not held any more");
    if (sells.length) bits.push(h(React.Fragment, null, bits.length ? "sold for " : "Sold for ", M(all(sells), ccy(sells[0])), last ? (sells.length > 1 ? ", the last on " : " on ") + day(last) : ""));
    if (sells.length && sum(sells, t => t.shares) > sum(buys, t => t.shares) * 1.0001 + 1e-6) bits.push("no buy on record");
    return h(React.Fragment, null, bits.map((b, i) => h(React.Fragment, { key: i }, i ? " \u00b7 " : null, b)),
      r.twin ? h("span", { className: "ees-warn" }, `Same ${r.twin.held ? 'shares and price' : 'trades'} as ${r.twin.ticker} in your ${r.twin.market} report`) : null);
  };
  const flip = (list, k) => list.indexOf(k) < 0 ? [...list, k] : list.filter(x => x !== k);
  const size = r => r.trades.reduce((n, t) => Math.max(n, convertCcy(t.shares * t.price, t.currency || marketCurrency(t.market), 'USD', records.rates) || 0), 0);
  const inUsd = e => convertCcy(e.amount, e.currency, 'USD', records.rates) || 0;
  const big = l => l.slice().sort((a, b) => size(b) - size(a));
  const keep = r => h(React.Fragment, { key: r.key }, switchRow(choice.drop.indexOf(r.key) < 0, r.ticker + " \u00b7 " + r.market, about(r), () => setChoice({ ...choice, drop: flip(choice.drop, r.key) })));
  const short = new Set(base.missing.entries.map(e => e.key));
  const others = base.rows.filter(r => !r.stray && short.has(r.key));
  // The buttons say what the switches say. One entry has no switch: after "No, take them out" a tap on
  // the row put it back, with the button still on No.
  const gone = base.strays.filter(r => choice.drop.indexOf(r.key) >= 0).length;
  const answer = choice.kept == null ? null : gone === base.strays.length ? false : gone === 0 ? true : null;
  const undecided = r => r.market === 'CRYPTO' && r.trades.some(t => !t.currency && t.price > 0);
  const seg = [[true, "Yes, keep them"], [false, "No, take them out"]];
  const left = ready ? review.missing : null;
  const [listed, setListed] = useState(false);
  return h(React.Fragment, null,
    base.strays.length ? h(React.Fragment, null,
      h("div", { className: "sheet-title" }, "Not in your Easy Equities reports"),
      h("div", { className: "sheet-help" }, `Playbook had ${base.strays.length === 1 ? 'this' : 'these ' + base.strays.length} before the import, and no report shows ${base.strays.length === 1 ? 'it' : 'them'}. Did you buy ${base.strays.length === 1 ? 'it' : 'them'} with another broker?${base.strays.some(r => r.twin && r.twin.held) ? ' One added under the wrong market counts twice, so take it out.' : ''}`),
      h("div", { className: "seg-toggle ees-seg" }, seg.map(([v, label]) => h("button", { key: label, type: "button", className: "seg-opt" + (answer === v ? " active" : ""), "aria-pressed": answer === v,
        onClick: () => setChoice({ ...choice, kept: v, drop: [...choice.drop.filter(k => !base.strays.some(r => r.key === k)), ...(v ? [] : base.strays.map(r => r.key))] }) }, label))),
      h("div", { className: "opt-list ees-list" }, choice.kept == null || base.strays.length === 1
        ? big(base.strays).map(r => h("div", { key: r.key, className: "opt-row" }, optText(r.ticker + " \u00b7 " + r.market, about(r)),
            choice.kept == null ? null : h("span", { className: "opt-value" + (gone ? " ees-warn" : "") }, gone ? "Taken out" : "Kept")))
        : big(base.strays).map(keep)),
      choice.kept != null && gone > 0 ? h("div", { className: "sheet-help" }, gone === 1 ? "Its buys, its sales and the deposit logged for it go too." : "Their buys, their sales and the deposits logged for them go too.") : null) : null,
    others.length ? h(React.Fragment, null,
      h("div", { className: "sheet-title" }, "Outside Easy Equities"),
      h("div", { className: "sheet-help" }, "Bought elsewhere, such as Luno, with no deposit in Playbook to pay for it. Turn off anything that isn\u2019t yours."),
      h("div", { className: "opt-list ees-list" }, big(others).map(r => h(React.Fragment, { key: r.key }, keep(r),
        undecided(r) && choice.drop.indexOf(r.key) < 0 ? switchRow(choice.rand.indexOf(r.key) >= 0, r.ticker + " prices are in rand", "They\u2019re read as dollars now", () => setChoice({ ...choice, rand: flip(choice.rand, r.key) })) : null)))) : null,
    left && left.total > 0 ? h(React.Fragment, null,
      h("div", { className: "sheet-title" }, "Money you put in"),
      h("div", { className: "opt-list ees-list" }, switchRow(choice.fund, h(React.Fragment, null, "Count ", M(left.total), " as deposits"),
        "Every buy needs money behind it. This logs a deposit on the day of each buy that has none." + (left.entries.some(e => !e.buyId) ? " Shares with no buy on record count at what they cost or sold for." : ""),
        () => setChoice({ ...choice, fund: !choice.fund })),
        linkRow(listed ? "Hide the buys" : left.entries.length === 1 ? "See the buy" : "See the " + left.entries.length + " buys", null, null, () => setListed(!listed)),
        listed ? left.entries.slice().sort((a, b) => inUsd(b) - inUsd(a)).map((e, i) => h("div", { key: i, className: "opt-row" }, optText(e.ticker, day(e.day)), h("span", { className: "opt-value" }, M(e.amount, e.currency)))) : null)) : null);
}
// "Check your records", opened from the Dashboard when the money in and the money spent differ.
function RecordsSheet({ book, ctx, onApply, onBackup, onClose }) {
  const { fmtCcy } = window.PBApp;
  const { displayCurrency, rates } = ctx, h = React.createElement;
  const hidden = PBStore.useSetting('valueHidden');
  const records = { ...useRecords(book, ctx), rates };
  const { base, review, choice, ready } = records;
  const [saved, setSaved] = useState(false);
  const M = n => h("span", { className: hidden ? "hsum-blur-inline" : "" }, fmtCcy(n, displayCurrency));
  const cash = b => PBCore.saleCashTotal(PBCore.saleCashPools(b.transactions, b.contributions, rates), displayCurrency, rates);
  // A repeat of a report's own share: kept is an answer too.
  const repeats = base.strays.filter(r => r.twin);
  const made = b => PBCore.saleProfits(b.transactions, b.positions, rates).reduce((n, x) => n + (PBCore.convertCcy(x.profit || 0, x.ccy, displayCurrency, rates) || 0), 0);
  const signed = n => h("span", { className: hidden ? "hsum-blur-inline" : "" }, window.PBApp.fmtCcySigned(n, displayCurrency));
  const wasMade = made(base.book), nowMade = made(review.book);
  const was = cash(base.book), now = cash(review.book), open = ready && !choice.fund ? review.missing.total : 0;
  const row = (label, help, value) => h("div", { className: "opt-row" }, optText(label, help), h("span", { className: "opt-value" }, value));
  return h(Sheet, { title: "Check your records", subtitle: "What you put in against what you spent", bodyClass: "ees records-sheet", onClose },
    h("div", { className: "opt-list ees-list" },
      base.reports ? row("Easy Equities reports", "Deposits and sales against buys", base.reports.level === 'ok' ? h("span", { className: "ees-ok" }, "Adds up") : h(React.Fragment, null, M(base.reports.gap), " missing")) : null,
      row("Everything else", "Older entries, Luno and what you typed in", base.missing.total > 0 ? h(React.Fragment, null, M(base.missing.total), " missing") : repeats.length ? h("span", { className: "ees-warn" }, repeats.length + " to check") : h("span", { className: "ees-ok" }, "Adds up"))),
    h(RecordRows, { records, displayCurrency }),
    ready ? h(React.Fragment, null,
      h("div", { className: "sheet-title" }, "After this"),
      h("div", { className: "opt-list ees-list" },
        Math.abs(was - now) > 0.5 ? row("Cash from sales", null, h(React.Fragment, null, M(was), " \u2192 ", M(now))) : null,
        Math.abs(wasMade - nowMade) > 0.5 ? row("Realised profit", null, h(React.Fragment, null, signed(wasMade), " \u2192 ", signed(nowMade))) : null,
        row("Your records", null, open > 0 ? h("span", { className: "ees-warn" }, M(open), " missing") : h("span", { className: "ees-ok" }, "Add up")))) : null,
    onBackup ? h("div", { className: "opt-list ees-list" }, linkRow(saved ? "Backup saved" : "Save a backup first", "If this goes wrong, restore it in Settings", null, () => { onBackup(); setSaved(true); })) : null,
    h("div", { className: "form-actions ees-actions" },
      h("button", { className: "btn btn-secondary", onClick: onClose }, "Cancel"),
      h("button", { className: "btn btn-primary", disabled: !ready || (!choice.drop.length && !choice.rand.length && !repeats.length && !(choice.fund && review.missing.total > 0)),
        onClick: () => { onApply(choice); onClose(); } }, "Fix my records")));
}
// The two sheets behind "Dividends and costs". What came in and what went out is in the overall return
// already, through the shares it bought or didn't buy, so these only show it.
const COST_LABELS = { broker: "Broker fees", vat: "VAT on those fees", levy: "Settlement and levies", tax: "Tax on buying shares", fx: "Currency exchange", deposit: "Card deposits", account: "Account fees", other: "Other fees" };
const COST_HELP = { fx: "Moving money to or from another currency, VAT included", account: "Cash management, live prices and other charges", other: "Couldn't be told apart on a screenshot" };
const reportDay = d => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
function IncomeSheet({ income, displayCurrency, onClose }) {
  const { fmtCcy, MARKET_LABELS } = window.PBApp;
  const hidden = PBStore.useSetting('valueHidden');
  const [all, setAll] = useState(false);
  const M = (n, ccy) => React.createElement("span", { className: hidden ? "hsum-blur-inline" : "" }, fmtCcy(n, ccy || displayCurrency));
  const row = (key, label, help, value, pct) => React.createElement("div", { key, className: "opt-row" }, optText(label, help),
    React.createElement("span", { className: "opt-value" }, value), pct == null ? null : React.createElement("span", { className: "opt-pct" }, Math.round(pct) + '%'));
  const share = n => income.total > 0 ? n / income.total * 100 : null;
  const shares = income.byShare.filter(x => Math.abs(x.total) >= 0.005), top = all ? shares : shares.slice(0, 10);
  return React.createElement(Sheet, { title: "Dividends", subtitle: "From your Easy Equities reports, up to " + reportDay(income.to), bodyClass: "income-sheet", onClose },
    React.createElement("div", { className: "opt-list" },
      row('cash', "Paid in cash", null, M(income.cash)),
      income.tax > 0.005 ? row('tax', "Dividend tax held back", null, React.createElement(React.Fragment, null, "\u2212", M(income.tax))) : null,
      income.shares > 0.005 || income.unpriced ? row('shares', "Paid in shares", "At the price on the day you got them" + (income.unpriced ? ". No price for " + income.unpriced + " of them, so not counted" : ""), M(income.shares)) : null,
      React.createElement("div", { className: "opt-row is-total" }, optText("Total"), React.createElement("span", { className: "opt-value" }, M(income.total)))),
    React.createElement("p", { className: "sheet-help" }, "Already part of your overall return, once you bought shares with it. A new report adds what came in since."),
    React.createElement("div", { className: "sheet-title" }, "By market"),
    React.createElement("div", { className: "opt-list" }, income.byMarket.map(m => row(m.market, MARKET_LABELS[m.market] || m.market,
      React.createElement(React.Fragment, null, M(m.cash, m.currency), " in cash", m.tax > 0.005 ? React.createElement(React.Fragment, null, ", less ", M(m.tax, m.currency), " tax") : null,
        m.shares > 0.005 ? React.createElement(React.Fragment, null, ", ", M(m.shares, m.currency), " in shares") : null), M(m.total), share(m.total)))),
    React.createElement("div", { className: "sheet-title" }, "By share"),
    React.createElement("p", { className: "sheet-help" }, "Most first, after tax."),
    React.createElement("div", { className: "opt-list" }, top.map(x => row(x.key, x.name,
        [x.ticker, x.markets.map(m => MARKET_LABELS[m] || m).join(' and '), x.payments + (x.payments === 1 ? ' payment' : ' payments')].filter(Boolean).join(' \u00b7 '), M(x.total), share(x.total))),
      shares.length > 10 ? linkRow(all ? "Show the top 10" : "Show all " + shares.length, null, null, () => setAll(!all)) : null),
    income.interest > 0.005 || income.other > 0.005 ? React.createElement(React.Fragment, null,
      React.createElement("div", { className: "sheet-title" }, "Also received"),
      React.createElement("p", { className: "sheet-help" }, "Not in the total above."),
      React.createElement("div", { className: "opt-list" },
        income.interest > 0.005 ? row('interest', "Interest on cash", null, M(income.interest)) : null,
        income.other > 0.005 ? row('other', "From another Easy Equities account", "Such as rewards", M(income.other)) : null)) : null);
}
function CostsSheet({ costs, cards, displayCurrency, fromReports, onClose }) {
  const { fmtCcy, MARKET_LABELS } = window.PBApp;
  const hidden = PBStore.useSetting('valueHidden');
  const [each, setEach] = useState(false);
  const M = (n, ccy) => React.createElement("span", { className: hidden ? "hsum-blur-inline" : "" }, fmtCcy(n, ccy || displayCurrency));
  const row = (key, label, help, value, pct) => React.createElement("div", { key, className: "opt-row" }, optText(label, help),
    React.createElement("span", { className: "opt-value" }, value), pct == null ? null : React.createElement("span", { className: "opt-pct" }, Math.round(pct) + '%'));
  const share = n => costs.total > 0 ? n / costs.total * 100 : null;
  // What it cost to trade, to pay money in, and the rest, each with its own total.
  const deposits = cards || [], apart = ['deposit', 'fx', 'account'];
  const of = f => costs.byType.filter(x => f(x.type));
  const group = (title, list, rows) => list.length ? React.createElement(React.Fragment, { key: title },
    React.createElement("div", { className: "sheet-title costs-title" }, React.createElement("span", null, title), M(list.reduce((n, x) => n + x.total, 0))),
    React.createElement("div", { className: "opt-list" }, rows || list.map(x => row(x.type, COST_LABELS[x.type] || "Other fees", COST_HELP[x.type] || null, M(x.total), share(x.total))))) : null;
  return React.createElement(Sheet, { title: "Transaction costs", subtitle: "From your imports, up to " + reportDay(costs.to), bodyClass: "costs-sheet", onClose },
    React.createElement("div", { className: "opt-list" },
      React.createElement("div", { className: "opt-row is-total" }, optText("Total"), React.createElement("span", { className: "opt-value" }, M(costs.total)))),
    group("Buying and selling", of(t => !apart.includes(t))),
    group("Paying in by card", of(t => t === 'deposit'), React.createElement(React.Fragment, null,
      costs.byMarket.filter(m => m.types.deposit > 0).map(m => row('in' + m.market, MARKET_LABELS[m.market] || m.market, null, M(m.types.deposit), share(m.types.deposit))),
      !deposits.length ? null : linkRow(each ? "Hide the deposits" : "See each deposit", each ? null : "Easy Equities calls it an instant deposit fee", null, () => setEach(!each)),
      each ? deposits.map((d, i) => row('card' + i, reportDay(d.date), React.createElement(React.Fragment, null, MARKET_LABELS[d.market] || d.market,
        d.paid ? React.createElement(React.Fragment, null, ", on ", M(d.paid, d.currency)) : null), M(d.fee, d.currency))) : null)),
    group("Other", of(t => t === 'fx' || t === 'account')),
    React.createElement("p", { className: "sheet-help" }, fromReports ? "All of it is already taken off your overall return. The profit on each holding and each sale leaves it out."
      : "Easy Equities fees show here once you import its reports, or scan a trade confirmation."),
    React.createElement("div", { className: "sheet-title" }, "By market"),
    React.createElement("div", { className: "opt-list" }, costs.byMarket.map(m => row(m.market, MARKET_LABELS[m.market] || m.market,
      m.traded > 0 ? React.createElement(React.Fragment, null, "Buying and selling cost ", (m.onTrades / m.traded * 100).toFixed(2), "% of ", M(m.traded, m.currency), " traded") : null, M(m.total), share(m.total)))));
}
// Forex gain or loss on what is held, or null until the rate of every buy day is in. Those rates
// don't change any more, so they are kept on the phone and only a new day is asked for.
function useForexGain({ positions, transactions, displayCurrency, rates }) {
  const { usePersistedState } = window.PBApp;
  const [kept, setKept] = usePersistedState('pb.fxDays.v1', {});
  const today = PBCore.localDateKey(), dayRates = kept[displayCurrency];
  const { gain, days } = useMemo(() => PBCore.forexGain({ positions, transactions, rates, displayCurrency, dayRates, today }),
    [positions, transactions, rates, displayCurrency, dayRates, today]);
  const lacking = days.join();
  useEffect(() => {
    if (!lacking) return undefined;
    let live = true;
    const from = PBCore.localDateKey(Date.parse(days[0] + 'T12:00:00') - 10 * 864e5);
    PBData.fetchDailyRates(displayCurrency, from).then(bars => {
      if (live && bars) setKept(prev => ({ ...prev, [displayCurrency]: { ...prev[displayCurrency], ...PBCore.ratesOnDays(bars, days) } }));
    }).catch(() => {});
    return () => { live = false; };
  }, [lacking, displayCurrency]);
  return gain;
}
function DashboardView(_ref6) {
  const { Icon, fmt, fmtCcy, fmtCcySigned, fmtNum } = window.PBApp;
  const ContributionModal = PBModals.ContributionModal;
  const ContributionImportModal = PBModals.ContributionImportModal;
  let {
    positions,
    onOpenDetail,
    contributions,
    tfsaDeposits,
    moneyLines,
    onAddContribution,
    onRemoveContribution,
    onImportContributions,
    transactions,
    onSetBuySource,
    onSetSaleCost,
    onUndoSale,
    onUndoBuy,
    onFixRecords,
    onBackup,
    displayCurrency,
    onSetDisplayCurrency,
    fxRates,
    sectorCache,
    fundamentals,
    sectorWeights,
    onSetSectorWeights
  } = _ref6;
  const confirmUndo = tx => {
    const fee = tx.type === 'fee', what = tx.market === 'CRYPTO' ? 'coins' : 'shares';
    if (window.confirm(`Undo this ${tx.ticker} ${fee ? 'fee' : 'sale'} of ${tx.date}? The ${what} go back into your holdings and the ${fee ? 'fee is' : 'sale and its cash are'} removed.`)) onUndoSale(tx.id);
  };
  // The transaction whose buy we can't undo without asking: { id, full }.
  const [undoAsk, setUndoAsk] = useState(null);
  const confirmUndoBuy = tx => {
    const plan = PBCore.undoBuy({ positions, transactions, tfsaDeposits, rates: fxRates?.rates || null }, tx.id);
    if (plan.reason === 'ask') { setUndoAsk({ id: tx.id, full: plan.full }); return; }
    if (!plan.ok) { onUndoBuy(tx.id); return; }   // refused: the message says why
    const what = tx.market === 'CRYPTO' ? 'coins' : 'shares';
    const left = positions.some(p => p.ticker === tx.ticker && p.market === tx.market && plan.positions.some(q => q.id === p.id));
    const effect = plan.kind === 'entry' ? (positions.some(p => p.ticker === tx.ticker && p.market === tx.market)
        ? `Your ${tx.ticker} holding doesn't include it any more` : `You don't hold ${tx.ticker} any more`) + ', so only this history entry is removed.'
      : left ? `The ${what} come off your ${tx.ticker} holding and the buy is removed.${plan.keptAverage ? ' The average cost stays as it is, because you changed it by hand.' : ''}` : `Your ${tx.ticker} holding and the buy are removed.`;
    const tfsa = tx.market !== 'TFSA' ? '' : plan.removed.length ? ' So is the TFSA deposit it logged.' : ' Your TFSA deposits are not changed.';
    if (window.confirm(`Undo this ${tx.ticker} buy of ${tx.date}? ${effect}${tfsa}`)) onUndoBuy(tx.id);
  };
  const answerUndo = choice => { onUndoBuy(undoAsk.id, choice); setUndoAsk(null); };
  const prices = PBStore.usePricesMap();
  const computeStats = list => {
    let cost = 0, value = 0, hasAllPrices = true;
    list.forEach(p => {
      const q = prices[priceKey(p.market, p.ticker)];
      const native = marketCurrency(p.market);
      const qCcy = q?.currency?.toUpperCase();
      const nativeUpper = native.toUpperCase();
      const sameCcy = !qCcy || qCcy === nativeUpper || qCcy === 'ZAC' && nativeUpper === 'ZAR' || qCcy === 'GBX' && nativeUpper === 'GBP';
      // This view groups by trading currency and sums in that currency. When a
      // holding's cost is booked in a different currency (crypto bought in ZAR),
      // convert it into the group's currency so cost and value stay comparable.
      const costCcy = positionCostCcy(p);
      const rawCost = p.shares * p.costBasis;
      // P/L pairs cost and value per holding: an unpriced holding (no quote yet,
      // a force-added symbol) used to add its cost with no value, reading as a
      // loss of its whole cost.
      if (q && sameCcy && isFinite(q.price)) {
        cost += costCcy === native ? rawCost : (convertCcy(rawCost, costCcy, native, fxRates?.rates || null) ?? rawCost);
        value += p.shares * q.price;
      } else hasAllPrices = false;
    });
    return { cost, value, pnl: value - cost, pnlPct: cost > 0 ? (value - cost) / cost * 100 : 0, hasAllPrices };
  };
  const currencyGroups = Object.values(
    positions.reduce((map, p) => {
      const mc = MARKET_CURRENCY[p.market];
      if (!mc) return map;
      if (!map[mc.code]) map[mc.code] = { ...mc, posns: [], fmtMarket: p.market };
      map[mc.code].posns.push(p);
      return map;
    }, {})
  ).map(g => ({ ...g, ...computeStats(g.posns) }));
  const rates = fxRates?.rates || null;
  const marketGroups = Object.values(
    positions.reduce((map, p) => {
      if (!map[p.market]) map[p.market] = { market: p.market, posns: [] };
      map[p.market].posns.push(p);
      return map;
    }, {})
  ).map(g => {
    let cost = 0, value = 0;
    const native = marketCurrency(g.market);
    g.posns.forEach(p => {
      const q = prices[priceKey(p.market, p.ticker)];
      // Value is in the market's native currency; cost may be booked in another
      // (crypto bought in ZAR), so convert each from its own currency to display.
      const c = convertCcy(p.shares * p.costBasis, positionCostCcy(p), displayCurrency, rates);
      const v = q && isFinite(q.price) ? convertCcy(p.shares * q.price, native, displayCurrency, rates) : null;
      // Cost only counts alongside its value, so an unpriced holding (or one
      // whose FX conversion isn't available yet) can't print as a loss.
      if (c != null && v != null) { cost += c; value += v; }
    });
    return { ...g, cost, value, pnl: value - cost, pnlPct: cost > 0 ? (value - cost) / cost * 100 : 0 };
  });
  const totalValue = marketGroups.reduce((s, g) => s + g.value, 0);
  const totalCost = marketGroups.reduce((s, g) => s + g.cost, 0);
  const totalPnl = totalValue - totalCost;
  // Not one price yet: the total is unknown, not zero, and no profit can be worked out from it.
  const unpriced = !(totalValue > 0) && positions.some(p => p.shares > 0);
  const totalPnlPct = totalCost > 0 ? totalPnl / totalCost * 100 : 0;
  // Today's movement across the whole book, in the display currency. Each
  // holding's day change (price - previous close) is valued in its market's
  // native currency, then converted.
  // Two gates gate a holding into this sum, both load-bearing:
  //   1. quoteTradedToday - the market's REGULAR session must have opened today.
  //      Before that, price is still yesterday's close and prevClose the one
  //      before it, so the difference is YESTERDAY's move.
  //   2. sessionDay - prevClose must be anchored to today's session. Just after
  //      an open, Yahoo may not have printed today's daily bar yet, which sends
  //      derivePrevClose a session too far back. null = unknown (an old cached
  //      or non-Yahoo quote) and falls through to gate 1 alone.
  let todayChange = 0, todayHasData = false;
  const todayNow = Date.now();
  positions.forEach(p => {
    const q = prices[priceKey(p.market, p.ticker)];
    if (!q || !isFinite(q.price) || typeof q.prevClose !== 'number' || !(q.prevClose > 0)) return;
    if (!quoteTradedToday(q, p.market)) return;
    if (q.sessionDay != null && q.sessionDay !== marketDayKey(todayNow, p.market)) return;
    const native = marketCurrency(p.market);
    const valNow = convertCcy(p.shares * q.price, native, displayCurrency, rates);
    const valPrev = convertCcy(p.shares * q.prevClose, native, displayCurrency, rates);
    if (valNow != null && valPrev != null) {
      todayChange += valNow - valPrev; todayHasData = true;
    }
  });
  // Percentage of the WHOLE portfolio, so each market's move adds into the same
  // denominator: +R2,500 on a R250k book reads 1%, and when the US opens later
  // and adds another R2,500 the day reads 2% in total. Dividing by only the
  // subset that happened to be trading made the pill read "+2.31%" directly
  // beneath a R251k total when it was really 2.31% of the R149k that was open.
  const todayPct = (todayHasData && totalValue > 0) ? todayChange / totalValue * 100 : null;
  const todayUp = todayChange >= 0;
  const [contribModalOpen, setContribModalOpen] = useState(false);
  const [contribImportOpen, setContribImportOpen] = useState(false);
  const [showContribHistory, setShowContribHistory] = useState(false);
  const [showTxHistory, setShowTxHistory] = useState(false);
  const [txFilter, setTxFilter] = useState('all');
  const [contribFilter, setContribFilter] = useState('all');
  // App-wide hide-value flag (also read by the donut, Holdings summaries, TFSA
  // totals and the growth chart) — the eye button here is the single toggle.
  const valueHidden = PBStore.useSetting('valueHidden');
  // "Money put in" = each deposit valued at the rate locked when it was made
  // (the real rate when USD-landed was recorded), not today's market rate — so
  // overall return compares what you contributed to what you now hold.
  // The TFSA has its own log. Its shares are in the value, so its deposits are in here too,
  // unless the user said they already are.
  const tfsaInDeposits = PBStore.useSetting('tfsaInDeposits');
  const tfsa = useMemo(() => PBCore.tfsaContributions(tfsaDeposits, contributions, transactions), [tfsaDeposits, contributions, transactions]);
  const allContribs = useMemo(() => tfsaInDeposits ? contributions : [...contributions, ...tfsa.entries], [contributions, tfsa, tfsaInDeposits]);
  const totalContribDisplay = allContribs.reduce((sum, c) => {
    return sum + contribInDisplay(c, displayCurrency, rates);
  }, 0);
  // Sale money still counts until it is spent or withdrawn; leaving it out made every
  // profitable sale read as a loss (bug report #3).
  const [showSales, setShowSales] = useState(false);
  const salesInfo = useMemo(() => {
    const sales = PBCore.saleProfits(transactions, positions, rates);
    if (!sales.length) return { sales, buys: [], cash: 0, profit: 0, unknown: 0, open: 0 };
    const buys = PBCore.buysAfterSales(transactions, contributions, rates);
    return { sales, buys,
      cash: PBCore.saleCashTotal(PBCore.saleCashPools(transactions, contributions, rates), displayCurrency, rates),
      profit: sales.reduce((n, x) => n + (x.profit == null ? 0 : convertCcy(x.profit, x.ccy, displayCurrency, rates) || 0), 0),
      unknown: sales.filter(x => x.profit == null).length,
      open: buys.filter(b => !b.answered).length };
  }, [transactions, contributions, positions, rates, displayCurrency]);
  const [moneySheet, setMoneySheet] = useState(null);   // 'income' | 'costs'
  const income = useMemo(() => PBCore.incomeSummary(moneyLines, displayCurrency, rates), [moneyLines, displayCurrency, rates]);
  const costs = useMemo(() => PBCore.costSummary(transactions, moneyLines, displayCurrency, rates), [transactions, moneyLines, displayCurrency, rates]);
  const cardFees = useMemo(() => PBCore.cardDeposits(moneyLines, tfsaDeposits, contributions), [moneyLines, tfsaDeposits, contributions]);
  const overallReturn = totalValue + salesInfo.cash - totalContribDisplay;
  const overallReturnPct = totalContribDisplay > 0 ? (overallReturn / totalContribDisplay * 100) : 0;
  // Spent more than the deposits and sales on record can explain: the profit is made up of
  // missing records, so say what is missing instead of printing it.
  const gap = useMemo(() => PBCore.recordGap({ positions, transactions, contributions: allContribs, rates, displayCurrency }),
    [positions, transactions, allContribs, rates, displayCurrency]);
  // Once reports are in, what no report has is checked on its own: an old sale with no buy
  // behind it is money made up, and `gap` gives that the benefit of the doubt.
  const tfsaIn = !!tfsaInDeposits;
  const recordBook = useMemo(() => ({ positions, transactions, contributions, tfsaDeposits: tfsaDeposits || [], moneyLines: moneyLines || [] }), [positions, transactions, contributions, tfsaDeposits, moneyLines]);
  const recordCtx = { rates, displayCurrency, tfsaInDeposits: tfsaIn };
  const outside = useMemo(() => rates && transactions.some(t => t && t.source === 'ee' && t.ref) ? PBCore.reviewRecords(recordBook, {}, recordCtx) : null, [recordBook, rates, displayCurrency, tfsaIn]);
  // Under half a percent of the money is not worth a word.
  const unexplained = outside && outside.missing.total > (totalValue + salesInfo.cash) * 0.005 ? outside.missing.total : 0;
  const broken = totalContribDisplay > 0 && ((!!gap && gap.level === 'bad') || unexplained > (totalValue + salesInfo.cash) * 0.1);
  // A share the reports have, added again under another market.
  const repeats = outside ? outside.strays.filter(r => r.twin) : [];
  const fxGain = useForexGain({ positions, transactions, displayCurrency, rates });
  const [showRecords, setShowRecords] = useState(false);
  const tracked = totalContribDisplay > 0 && (positions.length > 0 || salesInfo.cash > 0);
  const recordsRef = useRef(null);
  const checkRecords = () => recordsRef.current && recordsRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const gapAmount = v => React.createElement("span", { className: "mono" + (valueHidden ? " hsum-blur-inline" : "") }, (CURRENCY_SYMBOLS[displayCurrency] || '$') + Math.round(v).toLocaleString('en-US'));
  return React.createElement("div", { className: "dashboard-page" },
    // Empty state
    positions.length === 0 ? React.createElement("div", { className: "empty" },
      React.createElement(Icon, { name: "briefcase", size: 40 }),
      React.createElement("h3", null, "No positions yet"),
      React.createElement("p", null, "Add your holdings in the Holdings tab to see portfolio analytics."))
    : null,
    positions.length > 0 ? React.createElement(React.Fragment, null,
      // Stat cards row
      React.createElement("div", { className: "stat-card total-portfolio-card mb-4" },
        React.createElement("div", { className: "flex justify-between items-center" },
          React.createElement("div", { className: "stat-label" }, "Total Portfolio Value \xB7 " + displayCurrency),
          React.createElement("button", {
            className: "icon-btn",
            onClick: () => PBStore.setSetting('valueHidden', !valueHidden),
            'aria-label': valueHidden ? "Show value" : "Hide value",
            style: { marginTop: -4, marginBottom: -4 }
          }, React.createElement(Icon, { name: valueHidden ? 'eye-off' : 'eye', size: 14 }))),
        React.createElement("div", { className: "stat-value" + (valueHidden ? " val-blur" : "") },
          unpriced ? React.createElement(PriceWait) : fmtCcy(totalValue, displayCurrency)),
        // Today's move — a clearly-labelled pill so it reads as the day's change
        // and isn't mistaken for the all-time P/L line beneath it.
        todayPct != null ? React.createElement("div", { className: "dash-today" + (valueHidden ? " val-blur" : "") },
          React.createElement("span", { className: "dash-today-label" }, "Today"),
          React.createElement("span", { className: `dash-today-val ${todayUp ? 'up' : 'down'}` },
            React.createElement("span", { className: "dash-today-arrow" }, todayUp ? '▲' : '▼'),
            fmtCcySigned(todayChange, displayCurrency), " \xB7 ", (todayUp ? '+' : '') + todayPct.toFixed(2) + '%')) : null,
        unpriced ? React.createElement("div", { className: "stat-sub" }, "\u00a0") : React.createElement("div", { className: `stat-sub ${totalPnlPct >= 0 ? 'up' : 'down'}` + (valueHidden ? " val-blur" : "") },
          "Unrealised ", totalPnlPct >= 0 ? '+' : '', totalPnlPct.toFixed(2), "% \xB7 ",
          fmtCcySigned(totalPnl, displayCurrency)),
        (() => {
          const overallProfit = overallReturn;
          const hasFx = fxGain != null && Math.abs(fxGain) > 0.01;
          const hasContrib = totalContribDisplay > 0;
          return (hasFx || hasContrib) && !unpriced ? React.createElement("div", {
            className: "portfolio-summary-row" + (valueHidden ? " val-blur" : "")
          },
            hasFx && React.createElement("div", { className: "portfolio-summary-item" },
              React.createElement("span", { className: "portfolio-summary-label" },
                "Forex " + (fxGain >= 0 ? "gain" : "loss")),
              React.createElement("span", { className: `portfolio-summary-val ${fxGain >= 0 ? 'up' : 'down'}` },
                fmtCcySigned(fxGain, displayCurrency))),
            hasContrib && React.createElement("div", { className: "portfolio-summary-item" },
              React.createElement("span", { className: "portfolio-summary-label" }, "Overall profit"),
              broken ? React.createElement("button", { className: "summary-check", onClick: checkRecords }, "Check your records", React.createElement(Icon, { name: "chevron", size: 12 }))
                : React.createElement("span", { className: `portfolio-summary-val ${overallProfit >= 0 ? 'up' : 'down'}` },
                    fmtCcySigned(overallProfit, displayCurrency)))
          ) : null;
        })()),
      // Portfolio growth chart
      React.createElement("div", { className: "card mb-4" },
        React.createElement("div", { className: "eyebrow", style: { marginBottom: 12 } }, "Portfolio Growth"),
        React.createElement(PortfolioLineChart, { positions, transactions, contributions: allContribs, sharesOnly: broken, onCheckRecords: checkRecords, displayCurrency, fxRates })),
      // Allocation pie chart
      React.createElement("div", { className: "card mb-4" },
        React.createElement("div", { className: "eyebrow", style: { marginBottom: 12 } }, "Allocation"),
        React.createElement(PortfolioPieChart, { positions, displayCurrency, fxRates, onOpenDetail, sectorCache, fundamentals, sectorWeights, onSetSectorWeights }))) : null,
      // Growth tracker. Outside the check above: deposits and the transaction log are
      // the user's records, and selling everything used to take them off the screen.
      React.createElement("div", { className: "card mb-4 growth-tracker-card" },
        React.createElement("div", { className: "growth-tracker-header" },
          React.createElement("div", { className: "growth-tracker-title" }, "Growth Tracker"),
          React.createElement("div", { className: "growth-tracker-actions" },
            onImportContributions ? React.createElement("button", { className: "growth-deposit-btn ghost", onClick: () => setContribImportOpen(true), title: "Import deposits & withdrawals" },
              React.createElement(Icon, { name: "download", size: 14 }), "Import") : null,
            React.createElement("button", { className: "growth-deposit-btn", onClick: () => setContribModalOpen(true) },
              React.createElement(Icon, { name: "plus", size: 14 }), "Log deposit"))),
        React.createElement("div", { className: "growth-stats-grid" },
          React.createElement("div", { className: "growth-stat" },
            React.createElement("div", { className: "growth-stat-header" },
              React.createElement("div", { className: "growth-stat-label" }, "Overall Return"),
              React.createElement("div", { className: "growth-stat-sub" }, "vs. contributions")),
            broken ? React.createElement("div", { className: "records-gap", ref: recordsRef },
              React.createElement("div", { className: "records-gap-head" },
                React.createElement(Icon, { name: "alert", size: 20 }),
                React.createElement("div", null,
                  React.createElement("div", { className: "records-gap-title" }, "Your records don't add up yet"),
                  unexplained > 0
                    ? React.createElement("div", { className: "records-gap-text" }, gapAmount(unexplained), " of buys and old sales has no deposit behind it, so it would show as profit.",
                        outside.reports && outside.reports.level === 'ok' ? " Your Easy Equities reports do add up. This comes from records they don\u2019t have." : "")
                    : React.createElement("div", { className: "records-gap-text" }, gapAmount(gap.gap), " of your buys has no deposit or sale behind it, so it would show as profit."))),
              unexplained > 0 || repeats.length ? linkRow("See which ones and fix it", outside.strays.length ? (outside.strays.length === 1 ? "1 share isn\u2019t" : outside.strays.length + " shares aren\u2019t") + " in your reports" : null, null, () => setShowRecords(true)) : null,
              gap.open ? linkRow(gap.open === 1 ? "Say how you paid for 1 buy" : `Say how you paid for ${gap.open} buys`,
                "With new money, or cash from a sale?", null, () => setShowSales(true)) : null,
              !(unexplained > 0) && gap.deposits > gap.gap * 0.02 ? linkRow("Log missing deposits",
                ["About ", React.createElement(React.Fragment, { key: 'm' }, gapAmount(gap.deposits)), gap.open ? ", if sales paid for those buys" : " is missing"],
                null, () => setContribModalOpen(true)) : null)
            : tracked ? null
              : React.createElement("div", { className: "growth-stat-note" }, totalContribDisplay > 0 ? "Add a holding to track overall return." : "Log a deposit to track overall return."),
            totalContribDisplay > 0 || contributions.length > 0 || salesInfo.sales.length > 0 ? React.createElement("div", { className: "opt-list" },
              tracked && !broken ? moneyRow('r', overallReturn >= 0 ? "Profit" : "Loss", overallReturn >= 0, fmtCcySigned(overallReturn, displayCurrency), overallReturnPct, valueHidden) : null,
              totalContribDisplay > 0 || contributions.length > 0 ? linkRow("Total contributions", null,
                React.createElement("span", { className: "opt-value" + (valueHidden ? " hsum-blur-inline" : "") }, fmtCcy(totalContribDisplay, displayCurrency)),
                () => setShowContribHistory(true)) : null,
              salesInfo.sales.length > 0 ? linkRow("Cash from sales",
                salesInfo.open && !broken ? React.createElement("span", { className: "sales-check" }, salesInfo.open + (salesInfo.open === 1 ? " buy to check" : " buys to check")) : null,
                React.createElement("span", { className: "opt-value" + (valueHidden ? " hsum-blur-inline" : "") }, fmtCcy(salesInfo.cash, displayCurrency)),
                () => setShowSales(true)) : null) : null,
            !broken && (unexplained > 0 || repeats.length) ? React.createElement("div", { className: "opt-list" }, linkRow("Check your records", unexplained > 0
              ? ["About ", React.createElement(React.Fragment, { key: 'm' }, gapAmount(unexplained)), " isn\u2019t explained, so your return may be that much too high"]
              : repeats.length === 1 ? `${repeats[0].ticker} \u00b7 ${repeats[0].market} looks like ${repeats[0].twin.ticker} in your ${repeats[0].twin.market} report, so it may count twice`
              : `${repeats.length} shares look like ones in your reports, so they may count twice`, null, () => setShowRecords(true)))
            : !broken && gap && gap.level === 'note' && totalContribDisplay > 0 ? React.createElement("div", { className: "growth-stat-note" },
              "About ", gapAmount(gap.gap), " of what you bought isn't explained by deposits or sales, so your return may be that much too high. Dividends you bought shares with are fine.") : null),
          salesInfo.sales.length > 0 && React.createElement("div", { className: "growth-stat" },
            React.createElement("div", { className: "growth-stat-header" },
              React.createElement("div", { className: "growth-stat-label" }, "Realised Profit"),
              React.createElement("div", { className: "growth-stat-sub" }, "from shares you sold")),
            React.createElement("div", { className: "opt-list" },
              salesInfo.unknown < salesInfo.sales.length ? moneyRow('p', salesInfo.profit >= 0 ? "Profit" : "Loss", salesInfo.profit >= 0, fmtCcySigned(salesInfo.profit, displayCurrency), null, valueHidden) : null,
              salesInfo.unknown ? linkRow(salesInfo.unknown === 1 ? "1 sale left out" : salesInfo.unknown + " sales left out", "Their cost isn't known yet", null, () => setShowSales(true)) : null)),
          (income.count > 0 || costs.total > 0) && React.createElement("div", { className: "growth-stat" },
            React.createElement("div", { className: "growth-stat-header" },
              React.createElement("div", { className: "growth-stat-label" }, income.count > 0 ? "Dividends and costs" : "Costs"),
              React.createElement("div", { className: "growth-stat-sub" }, "already in overall return")),
            React.createElement("div", { className: "opt-list" },
              income.count > 0 ? linkRow("Dividends", "After tax", React.createElement("span", { className: "opt-value text-up" + (valueHidden ? " hsum-blur-inline" : "") }, fmtCcySigned(income.total, displayCurrency)), () => setMoneySheet('income')) : null,
              costs.total > 0 ? linkRow("Transaction costs", null, React.createElement("span", { className: "opt-value" + (valueHidden ? " hsum-blur-inline" : "") }, fmtCcySigned(-costs.total, displayCurrency)), () => setMoneySheet('costs')) : null)),
          React.createElement("div", { className: "growth-stat" },
            React.createElement("div", { className: "growth-stat-header" },
              React.createElement("div", { className: "growth-stat-label" }, "Position P/L"),
              React.createElement("div", { className: "growth-stat-sub" }, "vs. cost basis")),
            currencyGroups.length > 0 ? null : React.createElement("div", { className: "growth-stat-note" }, "Add positions to see P/L."),
            React.createElement("div", { className: "opt-list" },
              currencyGroups.map(g => moneyRow(g.code, g.label, g.pnl >= 0, (g.pnl >= 0 ? '+' : '\u2212') + fmt(Math.abs(g.pnl), g.fmtMarket), g.pnlPct, valueHidden)),
              positions.length > 0 || transactions.length > 0 ? linkRow("Transaction history", null, null, () => setShowTxHistory(true)) : null)))),
      showRecords && outside ? React.createElement(RecordsSheet, { book: recordBook, ctx: recordCtx, onApply: onFixRecords, onBackup, onClose: () => setShowRecords(false) }) : null,
      showSales ? React.createElement(SalesSheet, { ...salesInfo, displayCurrency, rates, onSetBuySource, onSetSaleCost, onUndo: confirmUndo, onWithdraw: market => { setShowSales(false); setContribModalOpen({ out: true, market }); }, onClose: () => setShowSales(false) }) : null,
      moneySheet === 'income' ? React.createElement(IncomeSheet, { income, displayCurrency, onClose: () => setMoneySheet(null) }) : null,
      moneySheet === 'costs' ? React.createElement(CostsSheet, { costs, cards: cardFees, displayCurrency, fromReports: (moneyLines || []).length > 0, onClose: () => setMoneySheet(null) }) : null,
      // Contribution history modal
      showContribHistory && (() => {
        // One logged for a coin or share bought outside the reports says which (`buyKey`).
        const kind = c => c.source === 'ee' ? 'ee' : c.buyKey ? c.buyKey.split(':')[0] : c.market || 'other';
        const [at, filterRow] = listFilter(contributions.map(kind), contribFilter, setContribFilter);
        const shown = at === 'all' ? contributions : contributions.filter(c => kind(c) === at);
        return React.createElement(Sheet, { title: "Deposits and withdrawals", subtitle: "What you put in and took out", bodyClass: "cash-sheet", onClose: () => setShowContribHistory(false) },
        filterRow,
        React.createElement("div", { className: "opt-list" }, linkRow("Log a withdrawal", "Money you took out, such as to your bank", null, () => { setShowContribHistory(false); setContribModalOpen({ out: true, market: at }); })),
        at === 'all' && tfsa.total + tfsa.twice > 0 ? React.createElement("div", { className: "opt-list" },
          React.createElement("div", { className: "opt-row" },
            optText("From your TFSA log", tfsaInDeposits ? "Not added to the total below" : React.createElement(React.Fragment, null, "Added to the total below",
              tfsa.fees > 0 ? React.createElement(React.Fragment, null, ", with ", React.createElement("span", { className: valueHidden ? "hsum-blur-inline" : "" }, fmtCcy(tfsa.fees, 'ZAR')), " in card fees") : null,
              tfsa.twice > 0 ? ". Any that match a deposit below count once." : null)),
            React.createElement("span", { className: "opt-value" + (valueHidden ? " hsum-blur-inline" : "") }, fmtCcy(tfsaInDeposits ? 0 : tfsa.total, 'ZAR'))),
          switchRow(!!tfsaInDeposits, "Already in this list", "Turn on if you logged them here too, even as one bigger deposit", () => PBStore.setSetting('tfsaInDeposits', !tfsaInDeposits))) : null,
        contributions.length === 0
          ? React.createElement("div", { className: "text-dim text-sm", style: { textAlign: 'center', padding: 20 } }, "No transactions logged yet.")
          : shown.slice().sort((a, b) => b.date.localeCompare(a.date)).map((c, i) =>
            React.createElement("div", { key: c.id || i, className: "transaction-row" },
              React.createElement("div", { className: "transaction-info" },
                React.createElement("div", { className: "transaction-date" }, new Date(c.date + 'T00:00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })),
                c.usdLanded ? React.createElement("div", { className: "transaction-note" + (valueHidden ? " val-blur" : "") },
                  "→ $" + c.usdLanded.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " landed"
                  + (c.fxRateAtContrib ? " · " + (CURRENCY_SYMBOLS[c.currency] || '') + c.fxRateAtContrib.toFixed(2) + "/$" : "")) : null,
                c.note && React.createElement("div", { className: "transaction-note" }, c.note)),
              React.createElement("div", { className: `transaction-amount ${c.amount >= 0 ? 'up' : 'down'}` + (valueHidden ? " val-blur" : "") },
                (c.amount >= 0 ? '+' : '\u2212') + (CURRENCY_SYMBOLS[c.currency] || '') + Math.abs(c.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })),
              React.createElement("button", { className: "btn btn-ghost btn-xs", "aria-label": "Remove this entry", onClick: () => {
                const what = (c.amount >= 0 ? 'deposit' : 'withdrawal') + (valueHidden ? '' : ' of ' + (CURRENCY_SYMBOLS[c.currency] || '') + Math.abs(c.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
                if (window.confirm(`Remove the ${what} on ${c.date}? This can't be undone.`)) onRemoveContribution(c.id);
              } },
                React.createElement(Icon, { name: "x", size: 10 })))),
        React.createElement("div", { className: "transaction-summary" },
          React.createElement("span", null, "Total"),
          React.createElement("span", { className: "mono" + (valueHidden ? " hsum-blur-inline" : "") },
            fmtCcy(at === 'all' ? totalContribDisplay : shown.reduce((n, c) => n + contribInDisplay(c, displayCurrency, rates), 0), displayCurrency))));
      })(),
      // Transaction history modal
      showTxHistory && (() => {
        const [at, filterRow] = listFilter(transactions.map(t => t.market), txFilter, setTxFilter);
        const filtered = at === 'all' ? transactions : transactions.filter(t => t.market === at);
        const sorted = filtered.slice().sort((a, b) => (b.date || b.createdAt).localeCompare(a.date || a.createdAt));
        return React.createElement(Sheet, { title: "Transaction History", subtitle: `${sorted.length} transaction${sorted.length === 1 ? '' : 's'}`, bodyClass: "cash-sheet", onClose: () => setShowTxHistory(false) },
          filterRow,
          sorted.length === 0
            ? React.createElement("div", { className: "text-dim text-sm", style: { textAlign: 'center', padding: 20 } }, "No transactions recorded yet.")
            : sorted.map(tx => {
              const isBuy = tx.type === 'buy';
              // 'fee' = a coin fee taken by a crypto exchange (Luno import): it
              // removes coins and costs nothing, so it is neither a buy nor a sale.
              const isFee = tx.type === 'fee';
              const total = tx.shares * tx.price;
              // A trade logged with its own currency (Luno: rand) prints in it;
              // older entries carry none and keep the market's symbol.
              const ccy = tx.currency ? (CURRENCY_SYMBOLS[tx.currency] || tx.currency + ' ') : (MARKET_CURRENCY[tx.market] || MARKET_CURRENCY.US).sym;
              const unit = tx.market === 'CRYPTO' ? ' coins @ ' : ' shares @ ';
              return React.createElement("div", { key: tx.id, className: "transaction-row" + (undoAsk && undoAsk.id === tx.id ? " asking" : "") },
                React.createElement("div", { className: "transaction-info" },
                  React.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                    React.createElement("span", { className: `tx-type-badge ${isFee ? 'fee' : isBuy ? 'buy' : 'sell'}` }, isFee ? 'FEE' : isBuy ? 'BUY' : 'SELL'),
                    React.createElement("span", { style: { fontWeight: 600, fontSize: 13 } }, tx.ticker),
                    React.createElement("span", { className: "market-badge" }, tx.market)),
                  React.createElement("div", { className: "text-xs text-dim" },
                    React.createElement("span", { className: valueHidden ? "hsum-blur-inline" : "" }, PBCore.fmtQty(tx.shares)),
                    isFee ? [' ', tx.ticker, ' taken as a fee'] : [unit, ccy, PBCore.fmtPrice(tx.price)],
                    tx.notes ? ' \xB7 ' + tx.notes : '',
                    React.createElement("button", { className: "text-btn", type: "button", "aria-label": `Undo the ${tx.ticker} ${isFee ? 'fee' : isBuy ? 'buy' : 'sale'}`, onClick: () => isBuy ? confirmUndoBuy(tx) : confirmUndo(tx) }, "Undo"))),
                React.createElement("div", { style: { textAlign: 'right' } },
                  React.createElement("div", { className: `transaction-amount ${isBuy || isFee ? '' : 'up'}` + (valueHidden ? " val-blur" : "") },
                    isFee ? '-' + PBCore.fmtQty(tx.shares) + ' ' + tx.ticker : (isBuy ? '-' : '+') + ccy + fmtNum(total)),
                  React.createElement("div", { className: "text-xs text-dim" },
                    new Date(tx.date + 'T00:00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }))),
                undoAsk && undoAsk.id === tx.id ? React.createElement("div", { className: "undo-ask", role: "group", "aria-label": `Undo the ${tx.ticker} buy` },
                  React.createElement("p", null, undoAsk.full
                    ? `Your ${tx.ticker} holding was changed by hand, so Playbook can't tell if this buy is still in it. Is it?`
                    : `Playbook can't work out your ${tx.ticker} holding without this buy. You can remove the entry here and correct the holding yourself.`),
                  React.createElement("div", { className: "undo-ask-actions" },
                    undoAsk.full ? React.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: () => answerUndo('full') }, "Yes, take it off") : null,
                    React.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: () => answerUndo('entry') }, undoAsk.full ? "No, only remove the entry" : "Only remove the entry"),
                    React.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: () => setUndoAsk(null) }, "Cancel"))) : null);
            }));
      })(),
      // Contribution modal
      contribModalOpen ? React.createElement(ContributionModal, {
        startAs: contribModalOpen.out ? 'withdraw' : 'deposit', startMarket: contribModalOpen.market, startCurrency: displayCurrency,
        cashHint: (n, ccy) => {
          const M = v => React.createElement("span", { className: valueHidden ? "hsum-blur-inline" : "" }, fmtCcy(v, displayCurrency));
          const over = (convertCcy(n || 0, ccy, displayCurrency, rates) || 0) - salesInfo.cash;
          return over > Math.max(1, salesInfo.cash * 0.01)
            ? React.createElement("div", { className: "form-hint warn" }, "That\u2019s ", M(over), " more than Playbook has from sales. Fine if you never invested that part. If you did, a sale is missing, and this would show as profit.")
            : salesInfo.cash > 0.005 ? React.createElement("div", { className: "form-hint" }, "Playbook has ", M(salesInfo.cash), " of cash from sales.") : null;
        },
        onClose: () => setContribModalOpen(false),
        onOpenImport: onImportContributions ? () => setContribImportOpen(true) : null,
        onSave: (...entry) => { onAddContribution(...entry); setContribModalOpen(false); }
      }) : null,
      // Deposit / withdrawal bulk import
      contribImportOpen ? React.createElement(ContributionImportModal, {
        onClose: () => setContribImportOpen(false),
        onImport: (entries) => { if (onImportContributions) onImportContributions(entries); setContribImportOpen(false); }
      }) : null);
}

// --- Shared holding rows (relocated from app.js, Phase 4 inc 28) ---
// row zones: Holding (stock name) · P/L · Current value. Shared by the
// Holdings (per-market) and TFSA lists so both read identically.
function HoldingsListHead(_refHLH) {
  // dayLabel names the middle column. It defaults to "Today"; the Holdings tab
  // passes "Pre-mkt" while its pre-market toggle is on, so the header always says
  // which figure the chips below it are. TFSA never passes it.
  const dayLabel = (_refHLH && _refHLH.dayLabel) || 'Today';
  return React.createElement("div", { className: "holding-list-head" },
    React.createElement("span", { className: "hlh-name" }, "Holding"),
    // Middle column is the day's move now; the total P/L rides under the value
    // and is colour-coded, so it needs no label of its own.
    React.createElement("span", { className: "hlh-day" }, dayLabel),
    React.createElement("span", { className: "hlh-val" }, "Current value"),
    // Empty cell over the row's disclosure chevron, so "Current value" stays
    // aligned with the value column.
    React.createElement("span", { className: "hlh-more" }));
}
// ─── Instrument logo ─────────────────────────────────────────────────────────
// The mark shown beside a holding/watchlist name. Pure in (ticker, market, name) —
// no state, no effects — so HoldingRow's React.memo still skips unchanged rows.
//
// PBContent.logoFor answers with one of three things: a tile from the pack, a
// brand colour for a monogram, or nothing (a monogram in a colour made from the
// ticker). Pass `name` wherever there is one: it is how a fund that is in no list
// (a unit trust, an ETF listed last week) still gets its fund house's mark.
function logoHue(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}
function LogoMark(_refLM) {
  const { ticker, market, name } = _refLM;
  const hit = logoFor(ticker, market, name);
  if (!hit || !hit.f) {
    // Longer codes — fund tickers like STX40, SYGWD, ETF500 — read better on
    // three characters than two. (The old rule required a trailing digit, so
    // the wholly-alphabetic SYG* funds it names were getting two.)
    const t = String(ticker);
    const label = t.length >= 5 ? t.slice(0, 3) : t.slice(0, 2);
    // Some strong brands publish only a wordmark, which is illegible at 34px and
    // is refused by the build's legibility gate. `c` is the brand colour the
    // build measured off that rejected art, so the chip is at least the right
    // colour rather than a hash of the ticker. It is always a deep ground (see
    // deepen() in tools/png-raster.mjs), so white letters always read on it.
    if (hit && hit.c) {
      return React.createElement("span", {
        className: "pb-logo pb-logo-brand", style: { background: hit.c },
        "aria-hidden": "true"
      }, React.createElement("span", null, label));
    }
    return React.createElement("span", {
      className: "pb-logo pb-logo-mono", style: { '--logo-h': logoHue(String(ticker)) },
      "aria-hidden": "true"
    }, React.createElement("span", null, label));
  }
  // Every mark in the pack is a full-bleed square tile, so there is one class and
  // one radius: uniformity is structural, not per-mark. The old three-way split
  // (bleed / backed / plain) existed because the pipeline emitted art in three
  // shapes and painted #fff behind two of them — which is what produced the white
  // frame around ASML and Amazon. See tools/png-raster.mjs.
  return React.createElement("span", { className: "pb-logo pb-logo-tile", "aria-hidden": "true" },
    React.createElement("img", {
      src: "./logos/" + hit.f, alt: "", width: 34, height: 34,
      loading: "lazy", decoding: "async",
      // A file that 404s must not leave a broken-image glyph, nor an empty tile.
      // Dropping the tile class leaves the row reading as blank.
      onError: e => {
        e.target.style.display = 'none';
        if (e.target.parentNode) e.target.parentNode.className = 'pb-logo';
      }
    }));
}
const HoldingRow = React.memo(function HoldingRow(_refHR) {
  const { positionDisplayName, fmtCcy, Icon } = window.PBApp;
  // viewCcy: optional currency to SHOW the row's money in (the Holdings tab's
  // spot-rate flip). The row still values itself in its cost currency below;
  // only the printed value and gain are re-expressed, at today's rate.
  let { position: p, market, quote: q, rates, showExt, viewCcy, valueHidden, onOpenDetail, onBuyPosition, onSellPosition, onEditPosition } = _refHR;
  // Buy/Sell/Edit are collapsed behind the trailing chevron. Row-local state: the
  // rows are React.memo'd on props, so this neither leaks nor defeats the memo.
  const [actionsOpen, setActionsOpen] = useState(false);
  const hasActions = !!(onBuyPosition || onSellPosition || onEditPosition);
  // Heading is the company/instrument name. Resolve it from every source — the
  // name saved on the holding, the live quote's company name, the curated lists,
  // then the learned name cache — and only fall back to the bare ticker when
  // nothing else knows it.
  const name = positionDisplayName(p, market, q);
  const hasName = name !== p.ticker;
  // A unit trust has no ticker symbol, so its name takes the primary slot (where
  // a ticker normally sits) and the sub-line is dropped — the opaque Morningstar
  // id is never shown.
  const isUT = isUnitTrustId(p.ticker);
  const mainLabel = isUT && hasName ? name : p.ticker;
  // Value the position in the currency the cost basis is in. For ordinary
  // holdings that's the market's native currency (a no-op); for crypto bought in
  // ZAR it converts the live USD price into ZAR so cost and value line up and the
  // rand they paid is preserved instead of being silently re-based to dollars.
  const val = valuePositionInCostCcy(p, q, rates);
  const rowCcy = val.ccy;
  const marketValue = val.value;
  const cost = val.cost;
  const gain = val.gain;
  const gainUp = gain != null && gain >= 0;
  const growthPct = val.gainPct;
  // Spot-rate flip. One rate for value and gain, so the % beside them is
  // unchanged. No rate -> stay in the row's own currency rather than print a
  // figure behind the wrong symbol. convertCcy is only touched when asked to flip.
  const flipK = (viewCcy && viewCcy !== rowCcy) ? convertCcy(1, rowCcy, viewCcy, rates) : null;
  const showCcy = (flipK != null && isFinite(flipK) && flipK > 0) ? viewCcy : rowCcy;
  const inShow = (v) => (v == null || showCcy === rowCcy) ? v : v * flipK;
  // Which session does this quote's day move actually describe? The row used to
  // print q.changePct unconditionally and caption itself from the WALL CLOCK,
  // while the two "Today" aggregates gated on the quote's own sessionDay. So a
  // quote a session behind vanished from the totals -- correctly -- yet still
  // rendered its percentage bare on the row, indistinguishable from a live one.
  // That is what showed yesterday's move as today's every SA morning, right after
  // the chip said "Updated": the refresh dot tracks the SWEEP, never a quote's own
  // session. 'stale' withholds the number entirely (Jan, 2026-08-06) -- an empty
  // column is honest, a wrong number is not.
  const daySession = quoteSessionState(q, market);
  const dayPct = q && typeof q.changePct === 'number' && isFinite(q.changePct)
    && daySession !== 'stale' ? q.changePct : null;
  // Pre-market mode (the Holdings toggle): the middle column reports the
  // extended-hours move instead of the day's. extKind is the gate -- it is only
  // set when Yahoo's intraday bars carried a real pre/post session (see
  // PBCore.deriveIntradayExt), and the typeof guard matters because isFinite(null)
  // is true. A symbol with no reading shows a dim dash rather than falling back to
  // its day move, so every chip on screen is genuinely an extended-hours figure.
  const extPct = q && q.extKind && typeof q.extChangePct === 'number' && isFinite(q.extChangePct) ? q.extChangePct : null;
  const chipPct = showExt ? extPct : dayPct;
  const chipUp = chipPct != null && chipPct >= 0;
  // The day move is the market's own open->close. Outside its regular session that
  // is the LAST COMPLETED session's move (what Yahoo shows too), so it gets a quiet
  // "At close" caption -- unlabelled, it reads as a live figure. The ext chip needs
  // no caption: "Pre-market"/"After-hours" already says which session it is.
  // Driven by the QUOTE's session, not by marketSession() alone: the clock knows
  // whether the market is open, but only the quote knows whether it was there.
  const dayAtClose = !showExt && chipPct != null && daySession === 'atClose';
  return React.createElement("button", {
    key: p.id, className: "row holding-row", onClick: () => onOpenDetail(p.ticker, market)
  },
    // LEFT — ticker (main), company name (sub). Avg cost lives on the position
    // detail now, not on the row (Jan, 2026-07-28).
    React.createElement("div", { className: "row-main" },
      React.createElement(LogoMark, { ticker: p.ticker, market: market, name: name }),
      React.createElement("div", { className: "hold-txt" },
        React.createElement("div", { className: "hold-id" },
          React.createElement("span", { className: "hold-tkr-main" }, mainLabel),
          // No market chip (Jan, 2026-07-28): both views that render this row are
          // already segmented by market — Holdings by its sub-tabs, TFSA by being
          // the TFSA tab — so the badge only repeated the header above it. The
          // "fund" chip stays: it marks a unit trust, whose main label is a NAME
          // rather than a ticker, which is instrument info, not market info.
          isUT ? React.createElement("span", { className: "mkt-badge" }, "fund") : null),
        React.createElement("div", { className: "row-meta" },
          (hasName && !isUT) ? React.createElement("span", { className: "hold-co-name" }, name) : null))),
    // MIDDLE — today's move, alone in its own column. The wrapper renders even
    // when there is no quote: the row is a four-column grid, so dropping the cell
    // would slide the value and the chevron a column to the left.
    React.createElement("div", { className: "holding-today" },
      chipPct != null ? React.createElement(React.Fragment, null,
        React.createElement("div", {
          className: `holding-day mono ${chipUp ? 'text-up' : 'text-down'}` + (showExt ? ' is-ext' : '')
        }, (chipUp ? '+' : '') + chipPct.toFixed(2) + '%'),
        dayAtClose ? React.createElement("div", { className: "day-chip-note" }, "At close") : null)
        // Nothing trustworthy to put in this column: no quote at all, or one
        // quoteSessionState called 'stale', whose percentage is withheld. Outside
        // pre-market mode this used to render LITERALLY NOTHING, and an empty cell
        // reads as a broken feed rather than as a known gap -- it is what "the
        // prices won't load" was actually pointing at, sitting under a summary that
        // said "17 of 18" with no way to ask which one. The dash says the same
        // thing the aggregate already says. No caption (Jan, 2026-08-11): the row
        // states the absence, Settings -> Diagnostics -> Price feed states why.
        : React.createElement("div", { className: "holding-day-empty mono" }, "—")),
    // RIGHT — current value, with the total gain/loss smaller underneath it:
    // amount on top, % below. Deliberately below the value's weight (see
    // .holding-gl-amt) so the row has one primary figure, not two competing ones —
    // the colours are what keep the P/L readable at a glance.
    React.createElement("div", { className: "row-right" },
      React.createElement("div", { className: "holding-value mono" + (valueHidden ? " val-blur" : "") }, marketValue != null ? fmtCcy(inShow(marketValue), showCcy) : q ? "—" : React.createElement(PriceWait)),
      React.createElement("div", { className: "holding-gl" },
        gain != null
          ? React.createElement(React.Fragment, null,
              React.createElement("div", { className: `holding-gl-amt mono ${gainUp ? 'text-up' : 'text-down'}` + (valueHidden ? " val-blur" : "") },
                (gainUp ? '+' : '−') + fmtCcy(inShow(gain), showCcy)),
              growthPct != null ? React.createElement("div", { className: `holding-gl-pct mono ${gainUp ? 'text-up' : 'text-down'}` },
                (gainUp ? '+' : '') + growthPct.toFixed(2) + '%') : null)
          : React.createElement("div", { className: "holding-gl-amt mono text-dim" }, "—"))),
    // ACTIONS — Buy/Sell/Edit, collapsed by default: a 20-row list should read
    // as figures, not as 60 buttons. The chevron sits in the row's trailing column and
    // rolls the drawer open; the drawer itself spans the full card width below.
    hasActions ? React.createElement("button", {
      className: "row-more" + (actionsOpen ? " open" : ""),
      "aria-expanded": actionsOpen,
      "aria-label": actionsOpen ? "Hide position actions" : "Show position actions",
      onClick: e => { e.stopPropagation(); setActionsOpen(v => !v); }
    }, React.createElement(Icon, { name: "chevron-down", size: 14 })) : null,
    hasActions ? React.createElement("div", {
      className: "row-actions" + (actionsOpen ? " open" : ""), "aria-hidden": !actionsOpen
    },
      React.createElement("div", { className: "row-actions-clip" },
        React.createElement("div", { className: "row-actions-btns" },
          onBuyPosition ? React.createElement("button", {
            className: "btn-buy-inline", tabIndex: actionsOpen ? 0 : -1,
            onClick: e => { e.stopPropagation(); onBuyPosition(p); }
          }, "Buy") : null,
          onSellPosition ? React.createElement("button", {
            className: "btn-sell-inline", tabIndex: actionsOpen ? 0 : -1,
            onClick: e => { e.stopPropagation(); onSellPosition(p); }
          }, "Sell") : null,
          onEditPosition ? React.createElement("button", {
            className: "btn-edit-inline", tabIndex: actionsOpen ? 0 : -1,
            onClick: e => { e.stopPropagation(); onEditPosition(p); }
          }, "Edit") : null))) : null);
});

function CurrentView(_ref7) {
  let {
    positions,
    marketFilter,
    setMarketFilter,
    fxRates,
    onOpenDetail,
    onAddPosition,
    onEditPosition,
    onImportPositions,
    onBuyPosition,
    onSellPosition
  } = _ref7;
  const { Icon, fmtCcy, fmtCcySigned, MARKET_LABELS, positionDisplayName } = window.PBApp;
  const prices = PBStore.usePricesMap();
  const valueHidden = PBStore.useSetting('valueHidden');
  // Always offer the three primary US/SA tabs, then surface any other market
  // the user actually holds (LSE, ASX, FRA, PAR, AMS…) so imported non-US
  // holdings don't silently disappear from the Holdings view.
  const BASE_TABS = ['US', 'JSE', 'TFSA'];
  const marketOrder = MARKETS.map(m => m.value);
  const extraMarkets = Array.from(new Set(positions.map(p => p.market)))
    .filter(m => !BASE_TABS.includes(m))
    .sort((a, b) => marketOrder.indexOf(a) - marketOrder.indexOf(b));
  const tabs = [...BASE_TABS, ...extraMarkets];
  const tabLabel = (m) => MARKET_LABELS[m] || m;
  const activeMarket = tabs.includes(marketFilter) ? marketFilter : 'US';
  const countFor = (m) => positions.filter(p => p.market === m).length;
  const rates = fxRates?.rates || null;

  // Holdings sort — collapsed icon button + popover, sharing the watchlist's
  // wl-iconbtn / wl-sortmenu styling so the two tabs read identically. Defaults to
  // value (largest holding first) so each market tab opens biggest → smallest;
  // "Default order" (manual/insertion) is still available from the menu.
  const [sortMode, setSortMode] = useState('value');
  const [sortOpen, setSortOpen] = useState(false);
  // Pre-market mode: the Today column reports the extended-hours move instead of
  // the day's, the summary adds a rough estimate of the book's ext move, and the
  // sort menu unlocks ranking by it.
  //
  // It belongs to ONE market tab and switches itself off when you move to another
  // (Jan, 2026-10-31): turning it on is a deliberate "show me this market's
  // pre-market", and carrying it onto the next tab -- a JSE tab has no pre-market
  // at all -- made the next market read in the wrong mode. So the state is the
  // market it was switched on for, cleared during render the moment the active
  // tab differs (no effect, so not even one frame paints the wrong mode). Coming
  // BACK to that market starts off too; you turn it on again if you want it.
  //
  // Session-only on purpose. It used to persist (pb.holdings.showExt.v1), which
  // would also bring it back on at launch; that key is simply no longer read.
  const [extMarket, setExtMarket] = useState(null);
  if (extMarket !== null && extMarket !== activeMarket) setExtMarket(null);
  const showExt = extMarket !== null && extMarket === activeMarket;
  // Spot-rate currency flip (Jan, 2026-12-17). A pill beside the market value
  // re-expresses the WHOLE tab -- summary card and every row -- in the other
  // currency at today's spot rate: rand for a foreign tab, dollars for a rand one
  // (SA/TFSA). Display only: nothing is recomputed or stored, every figure is the
  // native one times a single rate, so every % on the tab is unchanged. Same
  // lifetime as the pre-market toggle: it belongs to ONE tab, clears the moment
  // you switch tabs, and starts off again on every launch.
  const [flipMarket, setFlipMarket] = useState(null);
  if (flipMarket !== null && flipMarket !== activeMarket) setFlipMarket(null);
  const flipTarget = (market) => marketCurrency(market) === 'ZAR' ? 'USD' : 'ZAR';
  const flipRate = (market) => {
    const k = convertCcy(1, marketCurrency(market), flipTarget(market), rates);
    return (k != null && isFinite(k) && k > 0) ? k : null;
  };
  const isFlipped = (market) => flipMarket === market && flipRate(market) != null;
  // The currency a tab's money is SHOWN in, and the factor from its native one.
  const shownCcyFor = (market) => isFlipped(market) ? flipTarget(market) : marketCurrency(market);
  const shownK = (market) => isFlipped(market) ? flipRate(market) : 1;
  // "$1 = R18.25" -- always quoted as one unit of the non-rand side, whichever
  // way the tab is flipped, so a rand tab never reads "R1 = $0.05".
  const rateCaption = (market) => {
    const native = marketCurrency(market);
    const foreign = native === 'ZAR' ? 'USD' : native;
    const r = convertCcy(1, foreign, 'ZAR', rates);
    if (r == null || !isFinite(r) || r <= 0) return null;
    return (CURRENCY_SYMBOLS[foreign] || foreign + ' ') + '1 = R' + r.toFixed(2);
  };
  // Turning the column back off must not strand a sort the menu no longer offers.
  useEffect(() => {
    if (!showExt && sortMode === 'premarket') setSortMode('value');
  }, [showExt, sortMode]);
  const sortOptions = [
    { id: 'manual', label: 'Default order' },
    { id: 'value', label: 'Value: high → low' },
    { id: 'plPct', label: 'Gain %: high → low' },
    { id: 'plAmt', label: 'Gain amount' },
    { id: 'today', label: "Today's move" },
    { id: 'name', label: 'Name A–Z' }
  ].concat(
    // Offered only while the pre-market column is showing: ranking by a figure the
    // rows are not displaying would read as a mystery order.
    showExt ? [{ id: 'premarket', label: 'Pre/post move' }] : []);
  const sortRows = (rows, market) => {
    if (sortMode === 'manual') return rows;
    const arr = rows.slice();
    arr.sort((a, b) => {
      const qa = prices[priceKey(market, a.ticker)], qb = prices[priceKey(market, b.ticker)];
      if (sortMode === 'today') {
        const ca = shownDayPct(qa, market) ?? -Infinity;
        const cb = shownDayPct(qb, market) ?? -Infinity;
        return cb - ca;
      }
      // Pre/post move: rank by whatever extended-hours reading a symbol carries --
      // the live pre-market % before the open, the live after-hours % in the
      // evening, or the FINAL overnight "after close" move once the session ends.
      // Symbols with no ext reading sink to the bottom, so the option degrades
      // gracefully around the clock. Same comparator as the Watchlist's.
      if (sortMode === 'premarket') {
        const ea = qa && qa.extKind && typeof qa.extChangePct === 'number' && isFinite(qa.extChangePct) ? qa.extChangePct : -Infinity;
        const eb = qb && qb.extKind && typeof qb.extChangePct === 'number' && isFinite(qb.extChangePct) ? qb.extChangePct : -Infinity;
        return eb - ea;
      }
      if (sortMode === 'name') {
        const na = positionDisplayName(a, market, qa) || a.ticker;
        const nb = positionDisplayName(b, market, qb) || b.ticker;
        return na.localeCompare(nb);
      }
      const va = valuePositionInCostCcy(a, qa, rates), vb = valuePositionInCostCcy(b, qb, rates);
      if (sortMode === 'value') return (vb.value ?? -Infinity) - (va.value ?? -Infinity);
      if (sortMode === 'plPct') return (vb.gainPct ?? -Infinity) - (va.gainPct ?? -Infinity);
      if (sortMode === 'plAmt') return (vb.gain ?? -Infinity) - (va.gain ?? -Infinity);
      return 0;
    });
    return arr;
  };

  // Aggregate the active market's holdings into one summary (in the market's
  // native currency): total value, profit, and today's move. Cost booked in a
  // different currency (crypto in ZAR) is converted into native first.
  const computeMarketSummary = (rows, market) => {
    const native = marketCurrency(market);
    let value = 0, cost = 0, dayChange = 0, anyPrice = false, anyDay = false;
    // dayBase is the previous-close value of ONLY the holdings that made it into
    // dayChange, and priced/counted track how much of the market that is.
    let dayBase = 0, priced = 0, counted = 0;
    const nowMs = Date.now();
    rows.forEach(p => {
      const q = prices[priceKey(market, p.ticker)];
      const c = convertCcy(p.shares * p.costBasis, positionCostCcy(p), native, rates);
      if (q && isFinite(q.price)) {
        // Cost is summed only for priced holdings, so value - cost is a like-for-
        // like P/L (an unpriced holding's row shows "—"; it used to subtract its
        // full cost from the summary's gain).
        cost += (c != null ? c : p.shares * p.costBasis);
        value += p.shares * q.price; anyPrice = true;
        // Same two gates as the Dashboard hero: the market's regular session must
        // have opened today, and prevClose must be anchored to that session.
        const countsToday = typeof q.prevClose === 'number' && q.prevClose > 0 && quoteTradedToday(q, market)
            && (q.sessionDay == null || q.sessionDay === marketDayKey(nowMs, market));
        if (countsToday) {
          dayChange += p.shares * (q.price - q.prevClose);
          dayBase += p.shares * q.prevClose;
          anyDay = true; counted++;
        }
        // priced is the DENOMINATOR of the coverage note, so it may only count
        // holdings that could plausibly have reached the numerator. A unit trust
        // strikes one NAV per day and Morningstar publishes it in arrears, so
        // through a live session its sessionDay is necessarily an earlier one and
        // it cannot be counted however well the sweep went -- including it pinned
        // the note permanently short and dressed a structural fact up as a failed
        // sweep, which is the one thing the note exists to report. It leaves the
        // denominator only on the days it genuinely cannot be in the numerator, so
        // counted <= priced still holds, and its VALUE still counts above either way.
        // Deliberately narrow: NOT "any quote without a usable prevClose", which
        // would also swallow a holding that has quietly stopped updating -- the
        // case the note is there to catch.
        if (countsToday || !isUnitTrustId(p.ticker)) priced++;
      }
    });
    return {
      native, value, cost, anyPrice,
      gain: anyPrice ? value - cost : null,
      gainPct: (anyPrice && cost > 0) ? (value - cost) / cost * 100 : null,
      dayChange: anyDay ? dayChange : null,
      // The move of the holdings that actually contributed it, measured against
      // their OWN previous closes.
      //
      // This used to divide by `value` -- every priced holding in the market,
      // whether or not it made it into dayChange. The two gates above drop any
      // holding a session behind (a sweep that missed it, a Stooq end-of-day
      // fallback, a unit trust's T-1 NAV), so the numerator covered a subset while
      // the denominator covered everything: a market that moved +1.24% with 8 of
      // 10 quotes current reported roughly +1.0%, and the figure drifted upward as
      // the rest of the sweep landed. It was never a stable number to read.
      //
      // The Dashboard hero keeps dividing by the WHOLE book on purpose -- markets
      // legitimately open at different times, so each market's move has to land in
      // one common denominator or the pill can't be read as "the portfolio today".
      // A single market's tab is answering a narrower question, so it gets the
      // narrower, arithmetically honest anchor. `coverage` says how much of the
      // market the figure speaks for; the caller shows it when it isn't all of it.
      dayPct: (anyDay && dayBase > 0) ? dayChange / dayBase * 100 : null,
      dayCounted: counted,
      dayPriced: priced
    };
  };

  const renderSummary = (rows, market) => {
    const s = computeMarketSummary(rows, market);
    if (!s.anyPrice) return null;
    const up = (s.gain ?? 0) >= 0;
    // Shown currency + spot factor (1 when not flipped). Every money figure on
    // the card goes through m(); the bar and the percentages are ratios and
    // need nothing.
    const ccy = shownCcyFor(market);
    const flipped = isFlipped(market);
    const kk = shownK(market);
    const m = (v) => v == null ? v : v * kk;
    const canFlip = flipRate(market) != null;
    const nativeSym = CURRENCY_SYMBOLS[s.native] || s.native;
    const otherSym = CURRENCY_SYMBOLS[flipTarget(market)] || flipTarget(market);
    const caption = flipped ? rateCaption(market) : null;
    // Stacked progress bar. Profit: [invested | profit] spans the current value.
    // Loss: [value | shortfall] spans the original cost, so the red tail is the
    // slice of cost that's been given back.
    const total = up ? (s.value || 1) : (s.cost || 1);
    const investedPct = Math.max(0, Math.min(100, (up ? s.cost : s.value) / total * 100));
    const deltaPct = Math.max(0, 100 - investedPct);
    const dayUp = (s.dayChange ?? 0) >= 0;
    return React.createElement("div", { className: "holdings-summary" },
      React.createElement("div", { className: "hsum-top" },
        React.createElement("div", { className: "hsum-main" },
          React.createElement("div", { className: "hsum-label" }, "Market value · " + ccy + (caption ? " · " + caption : "")),
          React.createElement("div", { className: "hsum-value-row" },
            React.createElement("div", { className: "hsum-value mono" + (valueHidden ? " val-blur" : "") }, fmtCcy(m(s.value), ccy)),
            // The flip pill: both currencies, the one on screen highlighted. One
            // tap flips the whole tab; disabled until there is a rate to use.
            React.createElement("button", {
              type: "button", className: "hsum-ccy" + (flipped ? " flipped" : ""),
              "aria-pressed": flipped, disabled: !canFlip,
              "aria-label": flipped ? "Show in " + s.native : "Show in " + flipTarget(market) + " at today's rate",
              title: canFlip ? (flipped ? "Back to " + s.native : "Show in " + flipTarget(market) + " at today's rate") : "No exchange rate yet",
              onClick: () => setFlipMarket(v => v === market ? null : market)
            },
              React.createElement("span", { className: "hsum-ccy-opt" + (flipped ? "" : " on") }, nativeSym),
              React.createElement("span", { className: "hsum-ccy-opt" + (flipped ? " on" : "") }, otherSym)))),
        React.createElement("div", { className: `hsum-pl ${up ? 'up' : 'down'}` },
          React.createElement("div", { className: "hsum-pl-amt mono" + (valueHidden ? " val-blur" : "") }, fmtCcySigned(m(s.gain), ccy)),
          s.gainPct != null ? React.createElement("div", { className: "hsum-pl-pct mono" },
            (up ? '+' : '') + s.gainPct.toFixed(2) + '%') : null)),
      React.createElement("div", { className: "hsum-bar" },
        React.createElement("div", { className: "hsum-bar-invested", style: { width: investedPct + '%' } }),
        React.createElement("div", { className: `hsum-bar-delta ${up ? 'up' : 'down'}`, style: { width: deltaPct + '%' } })),
      React.createElement("div", { className: "hsum-foot" },
        React.createElement("div", { className: "hsum-foot-legend" },
          React.createElement("span", { className: "hsum-dot invested" }),
          React.createElement("span", null, "Invested ",
            React.createElement("span", { className: valueHidden ? "hsum-blur-inline" : "" }, fmtCcy(m(s.cost), ccy)))),
        s.dayPct != null ? React.createElement("div", { className: `hsum-today ${dayUp ? 'up' : 'down'}` },
          React.createElement("span", { className: "hsum-today-arrow" }, dayUp ? '▲' : '▼'),
          React.createElement("span", { className: "mono" }, "Today ",
            React.createElement("span", { className: valueHidden ? "hsum-blur-inline" : "" }, fmtCcySigned(m(s.dayChange), ccy)),
            " · ", (dayUp ? '+' : '') + s.dayPct.toFixed(2) + '%'),
          // Say so when the figure only speaks for part of the market. This is the
          // visible half of the denominator fix: previously a partial sweep just
          // made the percentage smaller, so an incomplete reading was
          // indistinguishable from a weak day.
          s.dayCounted < s.dayPriced ? React.createElement("span", { className: "hsum-today-partial" },
            s.dayCounted + " of " + s.dayPriced) : null) : null),
      showExt ? renderExtEstimate(rows, market) : null);
  };

  // Pre-market estimate band. Only rendered while the toggle is on, and drawn to
  // look nothing like the Today figure above it: amber dashed frame, moon, the
  // session's name, an "est." tag and a ≈ on the number, plus a caption saying
  // what it is measured against. It is the share-weighted sum of exactly the ext
  // chips on the rows below (PBCore.extMoveEstimate), so the two always agree,
  // and it is never added into Today.
  const renderExtEstimate = (rows, market) => {
    const est = PBCore.extMoveEstimate(rows.map(p => ({ shares: p.shares, quote: prices[priceKey(market, p.ticker)] })));
    const ccy = shownCcyFor(market);
    const tag = (label) => React.createElement("span", { className: "hsum-ext-tag" },
      React.createElement(Icon, { name: "moon", size: 11 }), label);
    if (est.change == null) {
      // Say why there is no number rather than showing nothing: the toggle was
      // just pressed, so silence would read as "it didn't work".
      const msg = !PBCore.hasExtendedSession(market)
        ? 'No pre-market trading on ' + tabLabel(market)
        : (PBCore.marketSession(market).phase === 'overnight'
            ? 'No overnight trades yet'
            : 'No pre-market or after-hours trades yet');
      return React.createElement("div", { className: "hsum-ext empty" },
        React.createElement("div", { className: "hsum-ext-line" }, tag('Pre-market'),
          React.createElement("span", { className: "hsum-ext-note" }, msg)));
    }
    const up = est.change >= 0;
    const label = est.kind === 'pre' ? 'Pre-market'
      : est.kind === 'post' ? (est.final ? 'After close' : 'After-hours')
      : est.kind === 'overnight' ? 'Overnight'
      : 'Extended hrs';
    // Overnight is measured, like pre-market, against the last REGULAR close
    // (deriveOvernightExt), so it reads the same way: where the open would be.
    const caption = est.kind === 'pre' ? 'Rough estimate if pre-market prices hold at the open'
      : est.kind === 'overnight' ? 'Rough estimate if overnight prices hold at the open'
      : est.kind === 'post' ? (est.final ? 'Rough estimate of the move since the last close'
                                         : "Rough estimate of the move since today's close")
      : "Rough estimate vs each holding's last close";
    return React.createElement("div", {
      className: "hsum-ext " + (up ? 'up' : 'down'),
      title: caption + '. Not included in Today.'
    },
      React.createElement("div", { className: "hsum-ext-line" },
        tag(label + ' \u00b7 est.'),
        React.createElement("span", { className: "hsum-ext-val mono" },
          '\u2248 ',
          React.createElement("span", { className: valueHidden ? "hsum-blur-inline" : "" }, fmtCcySigned(est.change * shownK(market), ccy)),
          ' \u00b7 ' + (up ? '+' : '') + est.pct.toFixed(2) + '%',
          est.counted < est.priced ? React.createElement("span", { className: "hsum-today-partial" },
            ' ' + est.counted + ' of ' + est.priced) : null)),
      React.createElement("div", { className: "hsum-ext-cap" }, caption + ' \u00b7 not in Today'));
  };

  // Sort + Import + Add cluster. Lives directly beneath the market summary (or
  // above the empty state) rather than up in the tab row, and uses the compact
  // button sizing shared with the watchlist toolbar.
  const renderActions = (market, count) => React.createElement("div", {
    className: "holdings-actions holdings-actions-bar", style: { position: 'relative' }
  },
    // Pre-market toggle. Swaps the Today column for the extended-hours move and
    // unlocks the Pre/post sort. Shown from the first position (unlike sort, which
    // needs two rows to mean anything).
    count > 0 ? React.createElement("button", {
      className: "wl-iconbtn" + (showExt ? " on" : ""),
      "aria-label": "Show pre-market moves", "aria-pressed": showExt,
      title: "Pre-market / after-hours / overnight moves",
      onClick: () => setExtMarket(m => m === market ? null : market)
    }, React.createElement(Icon, { name: "moon", size: 13 }),
       showExt ? React.createElement("span", { className: "wl-iconbtn-dot" }) : null) : null,
    count > 1 ? React.createElement("button", {
      className: "wl-iconbtn" + (sortOpen ? " active" : "") + (sortMode !== 'manual' ? " on" : ""),
      "aria-label": "Sort holdings", "aria-expanded": sortOpen,
      onClick: () => setSortOpen(o => !o)
    }, React.createElement(Icon, { name: "sort", size: 13 }),
       sortMode !== 'manual' ? React.createElement("span", { className: "wl-iconbtn-dot" }) : null) : null,
    onImportPositions ? React.createElement("button", { className: "btn btn-secondary btn-xs", onClick: onImportPositions },
      React.createElement(Icon, { name: "download", size: 11 }), " Import") : null,
    React.createElement("button", { className: "btn btn-primary btn-xs", onClick: onAddPosition },
      React.createElement(Icon, { name: "plus", size: 11 }), " Add"),
    // Sort popover anchored to the cluster's right edge so it stays on-screen.
    sortOpen ? React.createElement(React.Fragment, null,
      React.createElement("button", { className: "wl-pop-backdrop", "aria-label": "Close", onClick: () => setSortOpen(false) }),
      React.createElement("div", { className: "wl-sortmenu", style: { left: 'auto', right: 0, transformOrigin: 'top right' } },
        React.createElement("div", { className: "wl-sortmenu-head" }, "Sort by"),
        sortOptions.map(o => React.createElement("button", {
          key: o.id, className: "wl-sortmenu-row" + (sortMode === o.id ? " active" : ""),
          onClick: () => { setSortMode(o.id); setSortOpen(false); }
        }, React.createElement("span", { className: "wl-sortmenu-label" }, o.label),
           sortMode === o.id ? React.createElement(Icon, { name: "check", size: 14 }) : null)))
    ) : null);

  const renderMarket = (market) => {
    const rows = positions.filter(p => p.market === market);
    if (rows.length === 0) {
      return React.createElement("div", null,
        renderActions(market, 0),
        React.createElement("div", { className: "empty" },
          React.createElement(Icon, { name: "briefcase", size: 40 }),
          React.createElement("h3", null, "No ", tabLabel(market), " positions yet"),
          React.createElement("p", null, "Add your ", tabLabel(market), " holdings using the Add button above.")));
    }
    const sorted = sortRows(rows, market);
    return React.createElement("div", null,
      renderSummary(rows, market),
      renderActions(market, rows.length),
      React.createElement("div", {
      className: "eyebrow"
    }, "Your ", tabLabel(market), " positions"), React.createElement(HoldingsListHead, { dayLabel: showExt ? 'Pre-mkt' : 'Today' }), React.createElement("div", {
      className: "row-list"
    }, sorted.map(p => React.createElement(HoldingRow, {
      key: p.id,
      position: p,
      market: market,
      quote: prices[priceKey(market, p.ticker)],
      rates: fxRates?.rates || null,
      showExt: showExt,
      viewCcy: isFlipped(market) ? flipTarget(market) : null,
      valueHidden: valueHidden,
      onOpenDetail: onOpenDetail,
      onBuyPosition: onBuyPosition,
      onSellPosition: onSellPosition,
      onEditPosition: onEditPosition
    }))));
  };
  return React.createElement("div", null, React.createElement("div", {
    className: "flex justify-between items-center mb-3 flex-wrap",
    style: {
      gap: 10
    }
  }, React.createElement("div", {
    className: "toggle-group toggle-group-scroll"
  }, tabs.map(m => React.createElement("button", {
    key: m,
    className: `toggle-opt toggle-opt-market ${activeMarket === m ? 'active' : ''}`,
    onClick: () => setMarketFilter(m)
  },
    React.createElement("span", { className: "toggle-opt-label" }, tabLabel(m)),
    React.createElement("span", { className: "toggle-opt-count" }, countFor(m))
  )))),
    renderMarket(activeMarket));
}

// One key per share, whichever account it is listed under: a TFSA row and a
// JSE row for the same ticker are the same JSE share (PBCore's own rule).
function listingKey(market, ticker) {
  return priceKey(PBCore.sameUnderlyingExchange(market, 'JSE') ? 'JSE' : market, ticker);
}

// The watchlist search's second half: every stock that matches the query, in
// any market, below the matches already in the list. Tapping a row opens the
// stock card, which is where it gets added to a watchlist (Jan's call: one
// search that finds anything, rather than an Add form that makes you pick a
// market first). Rows carry the same LogoMark as the cards above them.
function WatchlistSearchResults(_refWS) {
  const { query, shownKeys, watchedKeys, onOpen } = _refWS;
  const { Icon, prettyName, useStockSearch } = window.PBApp;
  const { results, loading, exact, pick } = useStockSearch(query);
  const rows = results.filter(s => !shownKeys.has(listingKey(s.market, s.ticker)));
  const open = (s) => {
    // Drop the keyboard first: an iOS input left focused under a sheet keeps
    // the viewport scrolled and the sheet opens half off-screen.
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (_) {}
    pick(s);
    onOpen(s);
  };
  const row = (s, opts) => {
    const key = priceKey(s.market, s.ticker);
    const watching = watchedKeys.has(listingKey(s.market, s.ticker));
    const name = opts && opts.exact ? "Open this exact symbol" : (s.name ? prettyName(s.name) : '');
    return React.createElement("button", {
      key: (opts && opts.exact ? 'exact:' : '') + key, type: "button",
      className: "wl-result" + (opts && opts.exact ? " wl-result-exact" : ""),
      onClick: () => open(s)
    },
      React.createElement(LogoMark, { ticker: s.ticker, market: s.market, name: s.name }),
      React.createElement("span", { className: "wl-result-text" },
        React.createElement("span", { className: "wl-result-tkr" }, s.ticker),
        name ? React.createElement("span", { className: "wl-result-name" }, name) : null),
      watching ? React.createElement("span", { className: "wl-result-watching" }, "Watching") : null,
      React.createElement("span", { className: "market-badge" }, s.market),
      React.createElement(Icon, { name: "chevron", size: 14, className: "wl-result-go" }));
  };
  const nothing = !loading && rows.length === 0 && !exact;
  return React.createElement("div", { className: "wl-results mb-6" },
    React.createElement("div", { className: "eyebrow wl-results-head" },
      "All stocks", rows.length > 0 ? React.createElement("span", { className: "wl-results-count" }, rows.length) : null),
    rows.length > 0 || exact ? React.createElement("div", { className: "wl-results-list" },
      rows.map(s => row(s)),
      exact ? row(exact, { exact: true }) : null) : null,
    loading ? React.createElement("div", { className: "wl-results-note" }, waiting('search')) : null,
    nothing ? React.createElement("div", { className: "wl-results-note" },
      results.length > 0 ? "Everything that matches is already in your watchlist above." : "No stocks found. Try the company name, or the exact symbol.") : null);
}

function WatchlistView(_ref8) {
  let {
    watchlist,
    positions,
    watchlistGroups,
    alerts,
    onAdd,
    onRemove,
    onReorder,
    onMoveWatch,
    onAddWatchGroup,
    onRenameWatchGroup,
    onRemoveWatchGroup,
    onOpenDetail,
    onAddAlert,
    onRemoveAlert,
    childSwipeLockRef
  } = _ref8;
  const { SessionBadge, PriceBlock, Icon, fmt, fmtNum, usePersistedState, watchListIds, prettyName, resolveTickerName, useHotStocks, buildSuggestions } = window.PBApp;
  const prices = PBStore.usePricesMap();
  const [showSuggestions, setShowSuggestions] = usePersistedState('pb.watchlist.showSuggestions.v1', true);
  // Multiple named watchlists + per-list filtering. activeList 'all' shows every
  // tracked stock; 'default' is the built-in list; anything else is a custom list
  // id. The full-list, unsorted, unfiltered "All" view is the only one where the
  // long-press drag-reorder runs (it reorders the whole array by index, so it
  // can't operate on a filtered subset).
  const groups = watchlistGroups || [];
  const [storedList, setActiveList] = usePersistedState('pb.watchlist.activeList.v1', 'all');
  // Preview shows the demo watchlist, which has no custom lists (groups = []), so a
  // stored custom-list id is "missing" there. Render "All" for it, but never WRITE
  // the fallback while previewing: that used to reset the user's real list choice
  // the moment they opened the tab in a demo.
  const previewMode = PBStore.useSetting('previewMode');
  const storedListValid = storedList === 'all' || storedList === 'default' || groups.some(g => g.id === storedList);
  const activeList = storedListValid ? storedList : 'all';
  const [search, setSearch] = useState('');
  const [filterMarket, setFilterMarket] = useState('all');
  // Smart filter tag — an extra axis beyond market: movers, near-high, alerts.
  // Combines with the market filter (AND) so you can narrow on both at once.
  const [filterTag, setFilterTag] = useState('all');
  const [sortMode, setSortMode] = useState('manual');
  // Search/sort live as collapsed icon buttons in the action row; these drive
  // the iOS-style expand of the search field and the sort popover respectively.
  const [searchOpen, setSearchOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const searchInputRef = useRef(null);
  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [managingList, setManagingList] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  // If a stored active list was deleted elsewhere, fall back to All.
  useEffect(() => {
    if (!storedListValid && !previewMode) setActiveList('all');
  }, [storedListValid, previewMode]);
  // A stock can sit in several lists at once, so membership is a set test rather
  // than a single id compare. customListsOf drives the per-card list badges.
  const inList = (w, id) => watchListIds(w).includes(id);
  const customListsOf = (w) => watchListIds(w).filter(id => id !== 'default');
  const reorderEnabled = activeList === 'all' && !search.trim() && filterMarket === 'all' && filterTag === 'all' && sortMode === 'manual';
  const targetListId = activeList === 'all' ? 'default' : activeList;
  // Suggestion chips leave the list the instant they're added (the list is
  // derived from the watchlist), which left users unsure their tap registered.
  // We keep a short-lived "added" snapshot so the tapped chip morphs into a
  // green ✓ confirmation before fading, instead of silently vanishing.
  const [justAdded, setJustAdded] = useState([]);

  // Alert popup state
  const [alertPopup, setAlertPopup] = useState(null);
  const [alertDir, setAlertDir] = useState('above');
  const [alertTarget, setAlertTarget] = useState('');
  const [alertNote, setAlertNote] = useState('');
  const openAlertPopup = (ticker, market) => {
    const q = prices[priceKey(market, ticker)];
    setAlertPopup({ ticker, market });
    setAlertDir('above');
    setAlertTarget(q ? PBCore.priceInputValue(q.price) : '');
    setAlertNote('');
  };
  const submitAlertPopup = () => {
    if (!alertPopup) return;
    const t = parseDecimal(alertTarget);
    if (!isFinite(t) || t <= 0) return;
    onAddAlert(alertPopup.ticker, alertPopup.market, alertDir, t, alertNote);
    setAlertNote('');
  };
  const popupAlerts = alertPopup ? alerts.filter(a => a.ticker === alertPopup.ticker && a.market === alertPopup.market) : [];
  // The market's own symbol (R, \u00a3, A$, \u20ac): TFSA/LSE/ASX/EUR popups used to show "$".
  const popupSym = ((alertPopup && MARKET_CURRENCY[alertPopup.market]) || MARKET_CURRENCY.US).sym;

  // Swipe-to-delete state
  const [swipedId, setSwipedId] = useState(null);
  const swipeRefs = useRef(new Map());

  // Freeform long-press drag-to-reorder. Document-level pointer tracking keeps
  // vertical scroll native while horizontal swipe / drag stay responsive.
  const [draggingId, setDraggingId] = useState(null);
  const cardRefsRef = useRef(new Map());
  const setCardRef = useCallback((id) => (el) => {
    if (el) cardRefsRef.current.set(id, el);
    else cardRefsRef.current.delete(id);
  }, []);
  const longPressTimerRef = useRef(null);
  const pressOriginRef = useRef(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const hapticCtxRef = useRef(null);
  const activeGestureRef = useRef(null);
  const pointerTrackRef = useRef(null);
  const dragTouchBlockRef = useRef(null);

  const triggerHaptic = () => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(20); } catch (_) {}
    }
    // Audio tick for iOS (vibrate API unsupported). Barely-audible 12ms pop
    // produced through the speaker — gives tactile-ish feedback on-device.
    const ctx = hapticCtxRef.current;
    if (ctx && ctx.state === 'running') {
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        gain.gain.value = 0.08;
        osc.frequency.value = 180;
        osc.start();
        osc.stop(ctx.currentTime + 0.012);
      } catch (_) {}
    }
  };

  const blockPageScroll = () => {
    if (dragTouchBlockRef.current) return;
    const prevent = (e) => { if (e.cancelable) e.preventDefault(); };
    document.addEventListener('touchmove', prevent, { passive: false });
    dragTouchBlockRef.current = prevent;
  };

  const unblockPageScroll = () => {
    if (!dragTouchBlockRef.current) return;
    document.removeEventListener('touchmove', dragTouchBlockRef.current, { passive: false });
    dragTouchBlockRef.current = null;
  };

  const detachPointerTracking = () => {
    const track = pointerTrackRef.current;
    if (!track) return;
    document.removeEventListener('pointermove', track.onMove);
    document.removeEventListener('pointerup', track.onUp);
    document.removeEventListener('pointercancel', track.onUp);
    pointerTrackRef.current = null;
    activeGestureRef.current = null;
    if (childSwipeLockRef) childSwipeLockRef.current = false;
  };

  // Clean up haptic AudioContext on unmount
  useEffect(() => {
    return () => {
      detachPointerTracking();
      unblockPageScroll();
      if (hapticCtxRef.current) try { hapticCtxRef.current.close(); } catch (_) {}
    };
  }, []);

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const naturalRectsRef = useRef(new Map());

  const displaceNeighbours = (originIdx, targetIdx) => {
    const rects = naturalRectsRef.current;
    const originRect = rects.get(watchlist[originIdx].id);
    if (!originRect) return;
    watchlist.forEach((w, i) => {
      if (i === originIdx) return;
      const el = cardRefsRef.current.get(w.id);
      if (!el) return;
      const naturalPos = rects.get(w.id);
      if (!naturalPos) { el.style.transform = ''; return; }
      const reordered = [...watchlist];
      const [moved] = reordered.splice(originIdx, 1);
      reordered.splice(targetIdx, 0, moved);
      const newLogicalIdx = reordered.findIndex(x => x.id === w.id);
      const origLogicalIdx = watchlist.findIndex(x => x.id === w.id);
      if (newLogicalIdx === origLogicalIdx) {
        el.style.transform = '';
      } else {
        const targetRect = rects.get(reordered[origLogicalIdx]?.id);
        if (targetRect) {
          const dy = targetRect.top - naturalPos.top;
          el.style.transform = dy ? `translateY(${dy}px)` : '';
        } else {
          el.style.transform = '';
        }
      }
    });
  };

  const startDrag = (id, pointerId, startY) => {
    const card = cardRefsRef.current.get(id);
    if (!card) return;
    triggerHaptic();
    const originIdx = watchlist.findIndex(w => w.id === id);
    if (originIdx < 0) return;
    naturalRectsRef.current.clear();
    watchlist.forEach(w => {
      const el = cardRefsRef.current.get(w.id);
      if (el) {
        el.style.transition = 'none';
        el.style.transform = '';
      }
    });
    watchlist.forEach(w => {
      const el = cardRefsRef.current.get(w.id);
      if (el) naturalRectsRef.current.set(w.id, el.getBoundingClientRect());
    });
    watchlist.forEach((w, i) => {
      const el = cardRefsRef.current.get(w.id);
      if (el && i !== originIdx) {
        el.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)';
      }
    });
    dragRef.current = {
      id, pointerId,
      pointerStartY: startY,
      originIdx, targetIdx: originIdx,
      moved: false,
    };
    blockPageScroll();
    card.style.transition = 'none';
    card.style.transform = 'scale(1.04)';
    card.style.zIndex = '50';
    try { card.setPointerCapture(pointerId); } catch (_) {}
    setDraggingId(id);
  };

  const onCardPointerDown = (e, id) => {
    if (e.target.closest('button,a,input,[data-no-drag]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (dragRef.current) return;
    clearLongPress();
    if (!hapticCtxRef.current) {
      try { hapticCtxRef.current = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) {}
    }
    if (hapticCtxRef.current && hapticCtxRef.current.state === 'suspended') {
      try { hapticCtxRef.current.resume(); } catch (_) {}
    }
    if (swipedId && swipedId !== id) closeSwipe(swipedId);
    pressOriginRef.current = { id, pointerId: e.pointerId, x: e.clientX, y: e.clientY };
    // Drag-reorder only in the plain "All" view — a filtered/sorted/specific-list
    // view renders a subset, which the index-based reorder can't handle. Swipe and
    // tap stay active regardless.
    if (reorderEnabled) {
      longPressTimerRef.current = setTimeout(() => {
        longPressTimerRef.current = null;
        const po = pressOriginRef.current;
        if (!po || po.id !== id) return;
        startDrag(id, po.pointerId, po.y);
      }, 450);
    }
    attachPointerTracking(id, e.pointerId, e.clientX, e.clientY);
  };

  const handleDocumentPointerMove = (e) => {
    const drag = dragRef.current;
    if (drag) {
      if (e.pointerId !== drag.pointerId) return;
      if (e.cancelable) e.preventDefault();
      const dy = e.clientY - drag.pointerStartY;
      const card = cardRefsRef.current.get(drag.id);
      if (card) card.style.transform = `translateY(${dy}px) scale(1.04)`;
      drag.moved = true;
      const pointerY = e.clientY;
      let targetIdx = drag.originIdx;
      const rects = naturalRectsRef.current;
      for (let i = 0; i < watchlist.length; i++) {
        if (i === drag.originIdx) continue;
        const r = rects.get(watchlist[i].id);
        if (!r) continue;
        const center = r.top + r.height / 2;
        if (i < drag.originIdx && pointerY < center) { targetIdx = i; break; }
        if (i > drag.originIdx && pointerY > center) { targetIdx = i; }
      }
      if (targetIdx !== drag.targetIdx) {
        drag.targetIdx = targetIdx;
        displaceNeighbours(drag.originIdx, targetIdx);
      }
      return;
    }

    const g = activeGestureRef.current;
    if (!g || e.pointerId !== g.pointerId) return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (longPressTimerRef.current) {
      if (dx * dx + dy * dy > 100) clearLongPress();
    }

    if (!g.mode) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      g.mode = Math.abs(dx) > Math.abs(dy) ? 'swipe-h' : 'scroll-v';
    }

    if (g.mode === 'scroll-v') {
      // Stop tracking so native scroll stays on the compositor thread.
      const track = pointerTrackRef.current;
      if (track) document.removeEventListener('pointermove', track.onMove);
      return;
    }

    if (e.cancelable) e.preventDefault();
    if (childSwipeLockRef) childSwipeLockRef.current = true;
    clearLongPress();
    g.swipeLocked = true;
    g.dx = dx;
    const inner = swipeRefs.current.get(g.id);
    if (inner) {
      inner.classList.add('is-swiping');
      const clamped = Math.max(-80, Math.min(dx > 0 ? 0 : dx, 0));
      inner.style.transition = 'none';
      inner.style.transform = `translateX(${clamped}px)`;
    }
  };

  const handleDocumentPointerUp = (e) => {
    const drag = dragRef.current;
    if (drag && e.pointerId === drag.pointerId) {
      clearLongPress();
      pressOriginRef.current = null;
      finishDrag(e.type !== 'pointercancel');
      detachPointerTracking();
      return;
    }

    const g = activeGestureRef.current;
    if (g && e.pointerId === g.pointerId && g.swipeLocked) {
      const inner = swipeRefs.current.get(g.id);
      if (inner) {
        inner.classList.remove('is-swiping');
        if (g.dx < -50) {
          inner.style.transition = 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1)';
          inner.style.transform = 'translateX(-80px)';
          setSwipedId(g.id);
        } else {
          inner.style.transition = 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1)';
          inner.style.transform = '';
          setSwipedId(prev => prev === g.id ? null : prev);
        }
      }
    }
    clearLongPress();
    pressOriginRef.current = null;
    detachPointerTracking();
  };

  const attachPointerTracking = (id, pointerId, startX, startY) => {
    detachPointerTracking();
    activeGestureRef.current = { id, pointerId, startX, startY, mode: null, dx: 0, swipeLocked: false };
    const onMove = (ev) => handleDocumentPointerMove(ev);
    const onUp = (ev) => handleDocumentPointerUp(ev);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
    pointerTrackRef.current = { onMove, onUp };
  };

  const finishDrag = (commit) => {
    const drag = dragRef.current;
    if (!drag) return;
    watchlist.forEach(w => {
      const el = cardRefsRef.current.get(w.id);
      if (el) {
        el.style.transition = '';
        el.style.transform = '';
        el.style.zIndex = '';
      }
    });
    try {
      const card = cardRefsRef.current.get(drag.id);
      if (card) card.releasePointerCapture(drag.pointerId);
    } catch (_) {}
    if (commit && drag.moved && drag.targetIdx !== drag.originIdx) {
      const arr = [...watchlist];
      const [m] = arr.splice(drag.originIdx, 1);
      arr.splice(drag.targetIdx, 0, m);
      onReorder(arr);
    }
    if (drag.moved) suppressClickRef.current = true;
    dragRef.current = null;
    unblockPageScroll();
    setDraggingId(null);
  };

  const closeSwipe = useCallback((id) => {
    const inner = swipeRefs.current.get(id);
    if (inner) {
      inner.classList.remove('is-swiping');
      inner.style.transition = 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1)';
      inner.style.transform = '';
    }
    setSwipedId(prev => prev === id ? null : prev);
  }, []);

  const confirmDelete = (id) => {
    const inner = swipeRefs.current.get(id);
    if (inner) {
      inner.style.transition = 'transform 200ms ease-out';
      inner.style.transform = 'translateX(-100vw)';
    }
    setTimeout(() => onRemove(id), 220);
  };

  const searching = !!search.trim();
  const hotStocks = useHotStocks();
  const suggestions = useMemo(() => buildSuggestions(watchlist, positions, hotStocks), [watchlist, positions, hotStocks]);
  const addSuggestion = (s) => {
    const key = priceKey(s.market, s.ticker);
    if (watchlist.some(w => priceKey(w.market, w.ticker) === key)) return;
    onAdd(s.ticker, s.market, s.name, targetListId);
    triggerHaptic();
    setJustAdded(prev => prev.some(x => priceKey(x.market, x.ticker) === key) ? prev : [...prev, s]);
    setTimeout(() => setJustAdded(prev => prev.filter(x => priceKey(x.market, x.ticker) !== key)), 1700);
  };
  const tabLists = [{ id: 'all', name: 'All' }, { id: 'default', name: 'Watchlist' }, ...groups];
  const isCustomActive = activeList !== 'all' && activeList !== 'default';
  const listNameById = (id) => (id === 'default' ? 'Watchlist' : ((groups.find(g => g.id === id) || {}).name || 'Watchlist'));
  const countFor = (id) => id === 'all' ? watchlist.length : watchlist.filter(w => inList(w, id)).length;
  const activeCount = activeList === 'all' ? watchlist.length : countFor(activeList);
  const marketsPresent = useMemo(() => {
    const set = new Set();
    watchlist.forEach(w => { if (activeList === 'all' || inList(w, activeList)) set.add(w.market); });
    return Array.from(set).sort();
  }, [watchlist, activeList]);
  const visible = useMemo(() => {
    let arr = watchlist.filter(w => activeList === 'all' ? true : inList(w, activeList));
    const s = search.trim().toLowerCase();
    if (s) {
      // Smarter search: every space-separated term must hit somewhere in the
      // ticker or name, so "app tech" narrows instead of needing one substring.
      const terms = s.split(/\s+/).filter(Boolean);
      arr = arr.filter(w => {
        const hay = (w.ticker + ' ' + (w.name || '')).toLowerCase();
        return terms.every(t => hay.includes(t));
      });
    }
    if (filterMarket !== 'all') arr = arr.filter(w => w.market === filterMarket);
    if (filterTag !== 'all') arr = arr.filter(w => {
      const q = prices[priceKey(w.market, w.ticker)];
      const ch = shownDayPct(q, w.market);
      if (filterTag === 'up') return ch != null && ch > 0;
      if (filterTag === 'down') return ch != null && ch < 0;
      if (filterTag === 'nearhigh') return !!q && q.yearHigh > 0 && q.price >= q.yearHigh * 0.95;
      if (filterTag === 'alerts') return alerts.some(a => a.ticker === w.ticker && a.market === w.market);
      return true;
    });
    if (sortMode === 'name') arr = [...arr].sort((a, b) => (prettyName(a.name) || a.ticker).localeCompare(prettyName(b.name) || b.ticker));
    else if (sortMode === 'recent') arr = [...arr].sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''));
    else if (sortMode === 'today') arr = [...arr].sort((a, b) => {
      const qa = prices[priceKey(a.market, a.ticker)], qb = prices[priceKey(b.market, b.ticker)];
      const ca = shownDayPct(qa, a.market) ?? -Infinity;
      const cb = shownDayPct(qb, b.market) ?? -Infinity;
      return cb - ca;
    });
    // Pre/post move: rank by whatever extended-hours reading a symbol carries —
    // the live pre-market % before the open, the live after-hours % in the
    // evening, or the FINAL overnight "after close" move once the session ends.
    // Symbols with no ext reading (regular hours / no data / no ext trading)
    // sink to the bottom, so the option degrades gracefully around the clock.
    else if (sortMode === 'premarket') arr = [...arr].sort((a, b) => {
      const qa = prices[priceKey(a.market, a.ticker)], qb = prices[priceKey(b.market, b.ticker)];
      const pa = qa && qa.extKind && typeof qa.extChangePct === 'number' && isFinite(qa.extChangePct) ? qa.extChangePct : -Infinity;
      const pb = qb && qb.extKind && typeof qb.extChangePct === 'number' && isFinite(qb.extChangePct) ? qb.extChangePct : -Infinity;
      return pb - pa;
    });
    return arr;
  }, [watchlist, activeList, search, filterMarket, filterTag, sortMode, prices, alerts]);
  // For the search results under the list: the cards already showing are left
  // out of "All stocks", and a stock tracked in any list is badged "Watching".
  const visibleKeys = useMemo(() => new Set(visible.map(w => listingKey(w.market, w.ticker))), [visible]);
  const watchedKeys = useMemo(() => new Set(watchlist.map(w => listingKey(w.market, w.ticker))), [watchlist]);
  // Switching lists clears the in-list filters so you never land on a list that
  // looks empty because of a stale search / market filter.
  useEffect(() => { setSearch(''); setFilterMarket('all'); setFilterTag('all'); setManagingList(false); setSearchOpen(false); setSortOpen(false); setManageOpen(false); setFilterOpen(false); }, [activeList]);
  const sortOptions = [
    { id: 'manual', label: reorderEnabled ? 'Manual order' : 'Default order' },
    { id: 'today', label: "Today's move" },
    { id: 'premarket', label: 'Pre/post move' },
    { id: 'name', label: 'Name A–Z' },
    { id: 'recent', label: 'Recently added' }
  ];
  const filterTagOptions = [
    { id: 'all', label: 'All stocks' },
    { id: 'up', label: 'Gainers today' },
    { id: 'down', label: 'Losers today' },
    { id: 'nearhigh', label: 'Near 52W high' },
    { id: 'alerts', label: 'Has alerts' }
  ];
  const createList = () => {
    const _r = onAddWatchGroup && onAddWatchGroup(newListName);
    if (_r && _r.ok === false) return;   // that name exists: keep what was typed
    const id = _r && _r.id;
    if (id) setActiveList(id);
    setNewListName(''); setCreatingList(false);
  };
  const saveRename = () => {
    if (onRenameWatchGroup && renameValue.trim()) {
      const r = onRenameWatchGroup(activeList, renameValue);
      if (r && r.ok === false) return;
    }
    setManagingList(false); setManageOpen(false);
  };
  const deleteList = () => {
    if (onRemoveWatchGroup) onRemoveWatchGroup(activeList);
    setManagingList(false); setManageOpen(false); setActiveList('all');
  };
  return React.createElement("div", null,
    // Topline — the watchlists only. Search, sort and Add live on the row below.
    React.createElement("div", { className: "wl-tabbar" },
      React.createElement("div", { className: "wl-tabs" },
        tabLists.map(l => React.createElement("button", {
          key: l.id,
          className: "wl-tab" + (activeList === l.id ? " active" : ""),
          onClick: () => setActiveList(l.id)
        }, l.name, React.createElement("span", { className: "wl-tab-count" }, countFor(l.id)))),
        onAddWatchGroup ? React.createElement("button", {
          key: '__new', className: "wl-tab wl-tab-new",
          onClick: () => { setCreatingList(true); setManagingList(false); }, "aria-label": "New list", title: "New list"
        }, React.createElement(Icon, { name: "plus", size: 13 })) : null
      )
    ),
    // Action row — interactive search/sort icons (iOS-style expand). Search is
    // always here: it is how a stock gets found AND added (it searches every
    // stock, not just this list — see WatchlistSearchResults). Sort/filter only
    // appear when there's something to act on.
    React.createElement("div", { className: "wl-toolbar" + (searchOpen ? " searching" : "") },
      React.createElement("div", { className: "wl-search2" + (searchOpen ? " open" : "") },
        React.createElement("button", {
          className: "wl-iconbtn wl-search2-btn" + (searchOpen ? " active" : ""),
          "aria-label": searchOpen ? "Close search" : "Search",
          onClick: () => {
            if (searchOpen) { setSearch(''); setSearchOpen(false); }
            else { setSortOpen(false); setManageOpen(false); setFilterOpen(false); setSearchOpen(true); requestAnimationFrame(() => { try { searchInputRef.current && searchInputRef.current.focus(); } catch (_) {} }); }
          }
        }, React.createElement(Icon, { name: searchOpen ? "x" : "search", size: 14 })),
        React.createElement("input", {
          ref: searchInputRef,
          className: "wl-search2-input", type: "text", placeholder: "Search any stock",
          "aria-label": "Search any stock",
          value: search, onChange: e => setSearch(e.target.value), tabIndex: searchOpen ? 0 : -1,
          autoComplete: "off", autoCorrect: "off", autoCapitalize: "off", spellCheck: false, enterKeyHint: "search",
          onKeyDown: e => {
            if (e.key === 'Escape') { setSearch(''); setSearchOpen(false); }
            // Enter drops the keyboard so the results underneath are visible.
            else if (e.key === 'Enter') { try { e.currentTarget.blur(); } catch (_) {} }
          }
        })
      ),
      activeCount > 0 ? React.createElement("div", { className: "wl-sortwrap" },
        React.createElement("button", {
          className: "wl-iconbtn" + (sortOpen ? " active" : "") + (sortMode !== 'manual' ? " on" : ""),
          "aria-label": "Sort", "aria-expanded": sortOpen,
          onClick: () => { setSearchOpen(false); setManageOpen(false); setFilterOpen(false); setSortOpen(o => !o); }
        }, React.createElement(Icon, { name: "sort", size: 14 }),
           sortMode !== 'manual' ? React.createElement("span", { className: "wl-iconbtn-dot" }) : null),
        sortOpen ? React.createElement(React.Fragment, null,
          React.createElement("button", { className: "wl-pop-backdrop", "aria-label": "Close", onClick: () => setSortOpen(false) }),
          React.createElement("div", { className: "wl-sortmenu" },
            React.createElement("div", { className: "wl-sortmenu-head" }, "Sort by"),
            sortOptions.map(o => React.createElement("button", {
              key: o.id, className: "wl-sortmenu-row" + (sortMode === o.id ? " active" : ""),
              onClick: () => { setSortMode(o.id); setSortOpen(false); }
            }, React.createElement("span", { className: "wl-sortmenu-label" }, o.label),
               sortMode === o.id ? React.createElement(Icon, { name: "check", size: 14 }) : null)))
        ) : null
      ) : null,
      // Filter popover — a smart filter holding the market picker plus quick
      // tags (movers, near-high, alerts). Replaces the always-on market chip row.
      activeCount > 0 ? React.createElement("div", { className: "wl-sortwrap" },
        React.createElement("button", {
          className: "wl-iconbtn" + (filterOpen ? " active" : "") + ((filterMarket !== 'all' || filterTag !== 'all') ? " on" : ""),
          "aria-label": "Filter", "aria-expanded": filterOpen,
          onClick: () => { setSearchOpen(false); setSortOpen(false); setManageOpen(false); setFilterOpen(o => !o); }
        }, React.createElement(Icon, { name: "filter", size: 14 }),
           (filterMarket !== 'all' || filterTag !== 'all') ? React.createElement("span", { className: "wl-iconbtn-dot" }) : null),
        filterOpen ? React.createElement(React.Fragment, null,
          React.createElement("button", { className: "wl-pop-backdrop", "aria-label": "Close", onClick: () => setFilterOpen(false) }),
          React.createElement("div", { className: "wl-sortmenu wl-filtermenu" },
            marketsPresent.length > 1 ? React.createElement(React.Fragment, null,
              React.createElement("div", { className: "wl-sortmenu-head" }, "Market"),
              React.createElement("div", { className: "wl-fchips" },
                ['all', ...marketsPresent].map(m => React.createElement("button", {
                  key: m, className: "wl-fchip" + (filterMarket === m ? " active" : ""),
                  onClick: () => setFilterMarket(m)
                }, m === 'all' ? 'All' : m)))
            ) : null,
            React.createElement("div", { className: "wl-sortmenu-head" }, "Show"),
            filterTagOptions.map(o => React.createElement("button", {
              key: o.id, className: "wl-sortmenu-row" + (filterTag === o.id ? " active" : ""),
              onClick: () => setFilterTag(o.id)
            }, React.createElement("span", { className: "wl-sortmenu-label" }, o.label),
               filterTag === o.id ? React.createElement(Icon, { name: "check", size: 14 }) : null)),
            (filterMarket !== 'all' || filterTag !== 'all') ? React.createElement("button", {
              className: "wl-sortmenu-row wl-filter-clear",
              onClick: () => { setFilterMarket('all'); setFilterTag('all'); }
            }, React.createElement(Icon, { name: "x", size: 14 }), React.createElement("span", { className: "wl-sortmenu-label" }, "Clear filters")) : null)
        ) : null
      ) : null,
      // Manage the active custom list — an edit icon that opens the same animated
      // popover as sort, holding the rename/delete actions for this list.
      isCustomActive ? React.createElement("div", { className: "wl-sortwrap" },
        React.createElement("button", {
          className: "wl-iconbtn" + (manageOpen ? " active" : ""),
          "aria-label": "Edit list", "aria-expanded": manageOpen,
          onClick: () => { setSearchOpen(false); setSortOpen(false); setFilterOpen(false); setManagingList(false); setManageOpen(o => !o); }
        }, React.createElement(Icon, { name: "edit", size: 13 })),
        manageOpen ? React.createElement(React.Fragment, null,
          React.createElement("button", { className: "wl-pop-backdrop", "aria-label": "Close", onClick: () => { setManageOpen(false); setManagingList(false); } }),
          React.createElement("div", { className: "wl-sortmenu" },
            React.createElement("div", { className: "wl-sortmenu-head" }, listNameById(activeList), " \xB7 ", activeCount, activeCount === 1 ? " stock" : " stocks"),
            managingList
              ? React.createElement("div", { className: "wl-rename-row" },
                  React.createElement("input", {
                    className: "wl-inline-input", type: "text", value: renameValue, maxLength: 28, autoFocus: true, placeholder: "List name",
                    onChange: e => setRenameValue(e.target.value),
                    onKeyDown: e => { if (e.key === 'Enter') saveRename(); if (e.key === 'Escape') setManagingList(false); }
                  }),
                  React.createElement("div", { className: "wl-rename-actions" },
                    React.createElement("button", { className: "btn btn-ghost btn-sm", onClick: () => setManagingList(false), style: { flex: '1 1 auto' } }, "Cancel"),
                    React.createElement("button", { className: "btn btn-primary btn-sm", onClick: saveRename, disabled: !renameValue.trim(), style: { flex: '1 1 auto' } }, "Save")))
              : React.createElement(React.Fragment, null,
                  React.createElement("button", {
                    className: "wl-sortmenu-row",
                    onClick: () => { setRenameValue(listNameById(activeList)); setManagingList(true); }
                  }, React.createElement(Icon, { name: "edit", size: 14 }), React.createElement("span", { className: "wl-sortmenu-label" }, "Rename list")),
                  React.createElement("button", {
                    className: "wl-sortmenu-row wl-danger", onClick: deleteList
                  }, React.createElement(Icon, { name: "trash", size: 14 }), React.createElement("span", { className: "wl-sortmenu-label" }, "Delete list"))))
        ) : null
      ) : null
    ),
    creatingList ? React.createElement("div", { className: "wl-inline-form mb-4" },
      React.createElement("input", {
        className: "wl-inline-input", type: "text", placeholder: "New list name (e.g. Tech, To buy)",
        value: newListName, maxLength: 28, autoFocus: true,
        onChange: e => setNewListName(e.target.value),
        onKeyDown: e => { if (e.key === 'Enter') createList(); if (e.key === 'Escape') { setCreatingList(false); setNewListName(''); } }
      }),
      React.createElement("button", { className: "btn btn-primary btn-sm", onClick: createList, disabled: !newListName.trim(), style: { flex: '0 0 auto' } }, "Create"),
      React.createElement("button", { className: "btn btn-ghost btn-sm", onClick: () => { setCreatingList(false); setNewListName(''); }, style: { flex: '0 0 auto' } }, "Cancel")
    ) : null,
    // While searching, this list shows only the matches already tracked, under
    // their own heading; every other stock is listed below it by
    // WatchlistSearchResults. An empty match here is not an empty state then.
    searching && visible.length > 0 ? React.createElement("div", { className: "eyebrow wl-results-head" },
      "In your watchlist", React.createElement("span", { className: "wl-results-count" }, visible.length)) : null,
    watchlist.length === 0 && !searching ? React.createElement("div", { className: "empty" },
      React.createElement(Icon, { name: "eye", size: 40 }),
      React.createElement("h3", null, "Empty watchlist"),
      React.createElement("p", null, "Tap the search icon above to find any stock, then add it from its card."))
    : visible.length === 0 ? (searching ? null : React.createElement("div", { className: "empty wl-empty-sm" },
      React.createElement(Icon, { name: "eye", size: 32 }),
      React.createElement("p", null,
        (search.trim() || filterMarket !== 'all' || filterTag !== 'all')
          ? "No stocks match this filter."
          : (activeList === 'all' ? "Your watchlist is empty." : "This list is empty. Add a stock here, or open a stock and move it into this list."))))
    : React.createElement("div", { className: "watchlist-list mb-6" },
      visible.map((w) => {
        const q = prices[priceKey(w.market, w.ticker)];
        // No bare-ticker fallback: the ticker is already the card heading, so a
        // missing name should leave the subheading empty rather than repeat it.
        const displayName = w.name ? prettyName(w.name) : resolveTickerName(w.ticker, w.market, q);
        const isDragging = draggingId === w.id;
        let athBadge = null;
        if (q && q.yearHigh && q.yearHigh > 0) {
          const pct = (q.price - q.yearHigh) / q.yearHigh * 100;
          const atAth = q.price >= q.yearHigh * 0.995;
          athBadge = React.createElement("div", {
            className: `ath-badge ${atAth ? 'at-high' : 'below-high'}`
          }, React.createElement("span", { className: "ath-badge-label" }, "52W Hi"),
             React.createElement("span", { className: "ath-badge-val" }, atAth ? 'ATH' : pct.toFixed(1) + '%'));
        }
        const ac = alerts.filter(a => a.ticker === w.ticker && a.market === w.market).length;
        // Same session gate as the holding row: a quote from an earlier session
        // must not render as this one's move just because the market is open now.
        const hasDay = q && typeof q.changePct === 'number' && isFinite(q.changePct)
          && quoteSessionState(q, w.market) !== 'stale';
        const dayUp = hasDay && q.changePct >= 0;
        // Extended-hours chip lives in the card body (bottom-middle), lifted out
        // of the header price block so the price stays pinned to the right edge.
        const hasExt = q && q.extPrice != null && q.extChangePct != null;
        const extUp = hasExt && q.extChangePct >= 0;
        // Final (session-over) readings label as "After close" — the overnight
        // move stays on the card, but never masquerades as a live tape.
        const extFinal = hasExt && q.extLive === false;
        const extLabel = q && q.extKind === 'pre' ? 'Pre-market' : q && q.extKind === 'post' ? (extFinal ? 'After close' : 'After-hours')
          : q && q.extKind === 'overnight' ? 'Overnight' : '';
        const extSym = (MARKET_CURRENCY[w.market] || MARKET_CURRENCY.US).sym;
        return React.createElement("div", {
          key: w.id,
          ref: setCardRef(w.id),
          className: "swipe-card-outer" + (isDragging ? " dragging" : ""),
          onPointerDown: (e) => onCardPointerDown(e, w.id),
          onContextMenu: e => e.preventDefault()
        },
          React.createElement("div", { className: "swipe-delete-bg", onClick: () => confirmDelete(w.id) }, "Delete"),
          React.createElement("div", {
            className: "swipe-card-inner pos-card",
            ref: el => { if (el) swipeRefs.current.set(w.id, el); else swipeRefs.current.delete(w.id); },
            onClick: () => {
              if (suppressClickRef.current) { suppressClickRef.current = false; return; }
              if (dragRef.current) return;
              if (swipedId === w.id) { closeSwipe(w.id); return; }
              onOpenDetail(w.ticker, w.market);
            }
          },
            React.createElement("div", { className: "pos-head" },
              React.createElement("div", { className: "flex-1 wl-id" },
                React.createElement(LogoMark, { ticker: w.ticker, market: w.market, name: displayName }),
                React.createElement("div", { className: "wl-idtxt" },
                React.createElement("div", { className: "flex items-center gap-2" },
                  React.createElement("span", { className: "tkr" }, w.ticker),
                  React.createElement("span", { className: "market-badge" }, w.market),
                  activeList === 'all'
                    ? customListsOf(w).map(id => React.createElement("span", { key: id, className: "wl-card-list" }, listNameById(id))) : null),
                displayName ? React.createElement("div", { className: "tkr-name" }, displayName) : null)),
              // 52W-high badge, immediately LEFT of the money column (Jan,
              // 2026-07-28). It used to sit a row lower, in .watch-body; pulling it
              // up here — beside the price rather than under it — is what let that
              // row go away entirely, since the bell (its only other occupant) moved
              // down to the foot in the same change.
              athBadge,
              // Money column, top-right: the price with the day's move stacked
              // directly under it. The chip used to sit in the body below, with the
              // whole left half of that row left empty — moving it up costs no height
              // (the head is already two lines tall on the left) and takes a full row
              // off the card. The ext-hours chip is still lifted out (hideExt) and
              // shown at the foot.
              React.createElement("div", { className: "wl-head-money" },
                React.createElement(PriceBlock, { quote: q, size: "lg", hideChange: true, hideExt: true, market: w.market }),
                // Day's move (% only). The empty fallback still has to render: it
                // holds the column the 52W badge in the body aligns its right edge
                // against.
                hasDay
                  ? React.createElement("div", { className: `watch-today ${dayUp ? 'up' : 'down'}` },
                      React.createElement("div", { className: "watch-today-pct mono" },
                        (dayUp ? '+' : '') + q.changePct.toFixed(2) + '%'))
                  : React.createElement("div", { className: "watch-today" }))),
            // FOOT — one row, three cells: an empty spacer, the centered session /
            // extended-hours readout, and the alert bell hard against the card's
            // right edge (Jan, 2026-07-28). The bell used to own the left of its own
            // .watch-body row, with only the 52W badge for company; that badge went
            // up beside the price and the bell came down here, so the row itself is
            // gone and every card is shorter again. The spacer cell is what keeps
            // the readout centred on the CARD rather than on the room left over
            // beside the bell.
            React.createElement("div", {
              className: "watch-ext" + (hasExt ? " ext-hours" : "") + (extFinal ? " ext-closed" : "")
            },
              React.createElement("div", { className: "watch-ext-main" },
                // The pre/after-hours readout when the symbol has one, otherwise the
                // session badge (Open/Closed/Pre/After) so a quiet card reads as
                // market state rather than blank.
                hasExt
                  ? React.createElement(React.Fragment, null,
                      React.createElement("span", { className: "ext-label" }, extLabel),
                      React.createElement("span", { className: "ext-price mono" }, extSym, PBCore.fmtPrice(q.extPrice)),
                      React.createElement("span", { className: `ext-chg mono ${extUp ? 'up' : 'down'}` },
                        (extUp ? '+' : '') + q.extChangePct.toFixed(2) + '%'))
                  : React.createElement(SessionBadge, { market: w.market, quote: q })),
              React.createElement("button", {
                className: "card-alert-bell",
                "data-no-drag": true,
                onClick: e => { e.stopPropagation(); openAlertPopup(w.ticker, w.market); },
                "aria-label": "Alerts"
              }, React.createElement(Icon, { name: "bell", size: 13 }),
                ac > 0 && React.createElement("span", { className: "card-alert-count" }, ac)))));
      })),

    searching ? React.createElement(WatchlistSearchResults, {
      query: search,
      shownKeys: visibleKeys,
      watchedKeys,
      onOpen: (s) => onOpenDetail(s.ticker, s.market)
    }) : null,

    alertPopup && React.createElement("div", { className: "alert-popup-overlay" },
      React.createElement("div", { className: "alert-popup-backdrop", onClick: () => setAlertPopup(null) }),
      React.createElement("div", { className: "alert-popup-panel" },
        React.createElement("div", { className: "alert-popup-header" },
          React.createElement("div", null,
            React.createElement("div", { className: "modal-title" }, alertPopup.ticker),
            React.createElement("div", { className: "modal-subtitle" }, "Price alerts \xB7 ", React.createElement("span", { className: "market-badge" }, alertPopup.market))),
          React.createElement("button", { className: "modal-close", onClick: () => setAlertPopup(null), "aria-label": "Close" },
            React.createElement(Icon, { name: "x" }))),
        popupAlerts.length > 0 && React.createElement("div", {
          style: { display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }
        }, popupAlerts.map(a => React.createElement("div", {
          key: a.id, className: "alert-item"
        }, React.createElement("div", null,
          React.createElement("div", { className: "mono text-sm" },
            a.direction === 'above' ? '↑ above ' : '↓ below ', popupSym + PBCore.fmtPrice(a.targetPrice)),
          a.note && React.createElement("div", { className: "text-xs text-dim mt-1" }, a.note)),
          React.createElement("button", {
            className: "btn btn-ghost btn-xs",
            onClick: () => onRemoveAlert(a.id), "aria-label": "Remove"
          }, React.createElement(Icon, { name: "x", size: 12 }))))),
        React.createElement("div", { className: "alert-form" },
          React.createElement("div", { className: "alert-dir-group", role: "radiogroup", "aria-label": "Trigger direction" },
            React.createElement("button", {
              type: "button", role: "radio", "aria-checked": alertDir === 'above',
              className: `alert-dir-btn up ${alertDir === 'above' ? 'active' : ''}`,
              onClick: () => setAlertDir('above')
            }, React.createElement("span", { className: "alert-dir-arrow" }, "↑"),
              React.createElement("span", { className: "alert-dir-label" }, "Above")),
            React.createElement("button", {
              type: "button", role: "radio", "aria-checked": alertDir === 'below',
              className: `alert-dir-btn down ${alertDir === 'below' ? 'active' : ''}`,
              onClick: () => setAlertDir('below')
            }, React.createElement("span", { className: "alert-dir-arrow" }, "↓"),
              React.createElement("span", { className: "alert-dir-label" }, "Below"))
          ),
          React.createElement("div", { className: "alert-target-row" },
            React.createElement("div", { className: "input-prefix-wrap alert-target-wrap" },
              React.createElement("span", { className: "prefix" }, popupSym),
              React.createElement("input", {
                type: "text", inputMode: "decimal",
                autoComplete: "off", autoCorrect: "off", spellCheck: false,
                placeholder: "Target price", value: alertTarget,
                onChange: e => setAlertTarget(PBCore.cleanAmountInput(e.target.value)),
                className: "alert-target-input"
              }))),
          React.createElement(AmountHint, { value: alertTarget, onUse: setAlertTarget }),
          React.createElement("input", {
            type: "text", placeholder: "Note (optional)",
            value: alertNote, onChange: e => setAlertNote(e.target.value),
            maxLength: "80", className: "alert-note-input"
          }),
          React.createElement("button", {
            className: `btn btn-block mt-3 alert-submit ${alertDir === 'above' ? 'up' : 'down'}`,
            onClick: submitAlertPopup
          }, React.createElement(Icon, { name: "plus" }),
            " Alert when ", alertDir === 'above' ? 'above ' : 'below ',
            alertTarget && isFinite(parseDecimal(alertTarget)) ? popupSym + PBCore.fmtPrice(parseDecimal(alertTarget)) : 'target')))),

    searching ? null : React.createElement("div", { className: "eyebrow suggestions-head" },
      React.createElement("span", null, "Suggested for you"),
      React.createElement("button", {
        className: "btn btn-ghost btn-xs",
        onClick: () => setShowSuggestions(v => !v),
        'aria-label': showSuggestions ? "Hide suggestions" : "Show suggestions"
      }, showSuggestions ? "Hide" : "Show")),
    !searching && showSuggestions && (suggestions.hot.length === 0 && suggestions.more.length === 0 && justAdded.length === 0
      ? React.createElement("div", { className: "text-sm text-dim" }, "No more suggestions — you're tracking the popular names already.")
      : React.createElement(React.Fragment, null,
          justAdded.length > 0 && React.createElement("div", { className: "chip-row" },
            justAdded.map(s => React.createElement("div", {
              key: 'added:' + priceKey(s.market, s.ticker),
              className: "chip added"
            }, React.createElement(Icon, { name: "checkCircle", size: 13 }),
               " ", s.ticker, React.createElement("span", { className: "chip-sub" }, "Added to watchlist")))),
          // Live movers the user doesn't hold/track yet — flame header, and each
          // chip carries the day's % so "hot" is visible at a glance.
          suggestions.hot.length > 0 && React.createElement("div", { className: "sug-sub" },
            React.createElement(Icon, { name: "flame", size: 12, className: "sug-sub-flame" }), "Hot right now"),
          suggestions.hot.length > 0 && React.createElement("div", { className: "chip-row" },
            suggestions.hot.map(s => React.createElement("button", {
              key: priceKey(s.market, s.ticker),
              className: "chip chip-hot",
              onClick: () => addSuggestion(s)
            }, React.createElement(Icon, { name: "plus", size: 12, className: "chip-plus" }),
               " ", s.ticker,
               s.changePct != null && React.createElement("span", { className: "chip-pct " + (s.changePct >= 0 ? "up" : "down") },
                 (s.changePct >= 0 ? "+" : "") + s.changePct.toFixed(1) + "%"),
               React.createElement("span", { className: "chip-sub" }, s.name, " \xB7 ", s.market)))),
          suggestions.more.length > 0 && suggestions.hot.length > 0 && React.createElement("div", { className: "sug-sub" }, "For you"),
          suggestions.more.length > 0 && React.createElement("div", { className: "chip-row" },
            suggestions.more.map(s => React.createElement("button", {
              key: priceKey(s.market, s.ticker),
              className: "chip",
              onClick: () => addSuggestion(s)
            }, React.createElement(Icon, { name: "plus", size: 12, className: "chip-plus" }),
               " ", s.ticker, React.createElement("span", { className: "chip-sub" }, s.name, " \xB7 ", s.market))))))
  );
}

function fmtShares(n) {
  if (n == null || !isFinite(n)) return '';
  if (n >= 100) return n.toFixed(0);
  if (n >= 1) return n.toFixed(2);
  return n.toFixed(4);
}
// ─── TFSA limits + South-African tax-year helpers ───────────────────────────
// A TFSA's contribution room is governed by the SA tax year (1 March – end Feb),
// not the calendar year, so "this year's" R46k bar must bucket deposits by tax
// year. Dates are stored as local YYYY-MM-DD strings and parsed by splitting the
// string (never Date→toISOString, which would shift a day for SAST users).
const TFSA_ANNUAL_LIMIT = 46000;
const TFSA_LIFETIME_LIMIT = 500000;
function tfsaTaxYearStart(dateStr) {
  if (!dateStr) return null;
  const parts = String(dateStr).split('-');
  const y = parseInt(parts[0], 10), m = parseInt(parts[1], 10);
  if (!isFinite(y) || !isFinite(m)) return null;
  return m < 3 ? y - 1 : y; // Jan/Feb fall in the tax year that began the prior March
}
function currentTfsaTaxYearStart() {
  const d = new Date();
  return (d.getMonth() + 1) < 3 ? d.getFullYear() - 1 : d.getFullYear();
}
function tfsaTaxYearLabel(startYear) {
  return startYear + '/' + String(startYear + 1).slice(2); // e.g. 2026/27
}
function tfsaTodayStr() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function fmtRand(n, dec) {
  const d = dec == null ? 0 : dec;
  return 'R' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
// Generic collapsible "dropdown" card — a tap-to-expand header over hidden body.
// Used for the contribution planner and the TFSA-information panel.
function Collapsible({ title, subtitle, icon, defaultOpen, badge, children, className }) {
  const { Icon } = window.PBApp;
  const [open, setOpen] = useState(!!defaultOpen);
  return React.createElement("div", { className: "card collapse-card mb-4" + (className ? " " + className : "") },
    React.createElement("button", {
      className: "collapse-head", onClick: () => setOpen(o => !o), "aria-expanded": open, type: "button"
    },
      React.createElement("div", { className: "collapse-head-main" },
        icon ? React.createElement(Icon, { name: icon, size: 15 }) : null,
        React.createElement("div", { className: "collapse-head-text" },
          React.createElement("div", { className: "collapse-title" }, title),
          subtitle ? React.createElement("div", { className: "collapse-sub" }, subtitle) : null
        )
      ),
      React.createElement("div", { className: "collapse-head-right" },
        badge != null ? React.createElement("span", { className: "collapse-badge" }, badge) : null,
        React.createElement(Icon, { name: "chevron", size: 16, className: "collapse-chevron" + (open ? " open" : "") })
      )
    ),
    open ? React.createElement("div", { className: "collapse-body" }, children) : null
  );
}
// Annual (R46k) + lifetime (R500k) contribution bars over an editable deposit log.
// The log mixes manual deposits (cash the user reports putting in) with purchase
// entries auto-appended on every in-app TFSA buy; both count toward the limits and
// both can be edited or removed to fix mistakes/double-counts.
function TFSAContributions({ deposits, onAdd, onUpdate, onRemove, onRemoveMany }) {
  const { Icon } = window.PBApp;
  const valueHidden = PBStore.useSetting('valueHidden');
  const blur = valueHidden ? " val-blur" : "";
  const [adding, setAdding] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState(() => ({ amount: '', date: tfsaTodayStr(), note: '' }));
  const [editForm, setEditForm] = useState({ amount: '', date: '', note: '' });
  // Multi-select mode for the deposit log: lets the user tick several entries
  // (e.g. "everything from this tax year") and delete them in one go, which
  // recomputes both the annual and lifetime counters.
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  const list = deposits || [];
  const curStart = currentTfsaTaxYearStart();
  const annualUsed = list.reduce((s, d) => s + (tfsaTaxYearStart(d.date) === curStart ? (d.amount || 0) : 0), 0);
  const lifetimeUsed = list.reduce((s, d) => s + (d.amount || 0), 0);
  const annualPct = annualUsed / TFSA_ANNUAL_LIMIT * 100;
  const lifePct = lifetimeUsed / TFSA_LIFETIME_LIMIT * 100;
  const annualLeft = TFSA_ANNUAL_LIMIT - annualUsed;
  const lifeLeft = TFSA_LIFETIME_LIMIT - lifetimeUsed;
  const yearsLeft = lifeLeft > 0 ? Math.ceil(lifeLeft / TFSA_ANNUAL_LIMIT) : 0;

  const submitAdd = () => {
    const amt = parseFloat(form.amount);
    // A TFSA log entry is a contribution. A negative "withdrawal" used to
    // subtract from annual + lifetime usage, giving back room SARS never restores
    // (and rendered as "+R..."). Withdrawals are not logged here.
    if (!isFinite(amt) || amt <= 0 || !form.date) return;
    onAdd(amt, form.date, form.note);
    setForm({ amount: '', date: tfsaTodayStr(), note: '' });
    setAdding(false);
    setLogOpen(true);
  };
  const startEdit = (d) => {
    setEditId(d.id);
    setEditForm({ amount: String(d.amount), date: d.date, note: d.note || '' });
  };
  const submitEdit = () => {
    const amt = parseFloat(editForm.amount);
    if (!isFinite(amt) || amt <= 0 || !editForm.date) return;
    onUpdate(editId, { amount: amt, date: editForm.date, note: editForm.note });
    setEditId(null);
  };

  // ── Multi-select helpers ──
  const sorted = list.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const selectedSet = new Set(selectedIds);
  const selectedTotal = list.reduce((s, d) => s + (selectedSet.has(d.id) ? (d.amount || 0) : 0), 0);
  const toggleSel = (id) => setSelectedIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  const selectThisYear = () => setSelectedIds(list.filter(d => tfsaTaxYearStart(d.date) === curStart).map(d => d.id));
  const selectAll = () => setSelectedIds(list.map(d => d.id));
  const clearSel = () => setSelectedIds([]);
  const enterSelect = () => { setSelectMode(true); setLogOpen(true); setAdding(false); setEditId(null); setSelectedIds([]); };
  const exitSelect = () => { setSelectMode(false); setSelectedIds([]); };
  const deleteSelected = () => {
    if (selectedIds.length === 0) return;
    const n = selectedIds.length;
    if (window.confirm(`Remove ${n} deposit${n === 1 ? '' : 's'} (${valueHidden ? 'R••••' : fmtRand(selectedTotal, 2)}) from your tax-year and lifetime totals?`)) {
      if (onRemoveMany) onRemoveMany(selectedIds);
      else selectedIds.forEach(id => onRemove(id));
      exitSelect();
    }
  };

  const bar = (label, yr, used, limit, pct, leftEl) => React.createElement("div", { className: "tfsa-limit" },
    React.createElement("div", { className: "tfsa-limit-top" },
      React.createElement("div", { className: "tfsa-limit-label" },
        React.createElement("span", null, label),
        yr ? React.createElement("span", { className: "tfsa-limit-yr" }, yr) : null),
      React.createElement("div", { className: "tfsa-limit-fig" },
        React.createElement("span", { className: "tfsa-limit-used" + blur }, fmtRand(used)),
        React.createElement("span", { className: "tfsa-limit-of" }, " / ", fmtRand(limit)))),
    React.createElement("div", { className: "tfsa-limit-bar" },
      React.createElement("div", {
        className: "tfsa-limit-fill" + (used > limit ? " over" : (pct >= 90 ? " near" : "")),
        style: { width: Math.min(100, Math.max(used > 0 ? 1.5 : 0, pct)) + "%" }
      })),
    leftEl);

  const addForm = adding ? React.createElement("div", { className: "tfsa-dep-form" },
    React.createElement("div", { className: "tfsa-dep-fields" },
      React.createElement("div", { className: "tfsa-dep-field" },
        React.createElement("label", null, "Amount"),
        React.createElement("div", { className: "tfsa-dep-amt" },
          React.createElement("span", null, "R"),
          React.createElement("input", {
            type: "number", inputMode: "decimal", min: "0", step: "100", autoFocus: true,
            value: form.amount, placeholder: "0",
            onChange: e => setForm(f => ({ ...f, amount: e.target.value })),
            onKeyDown: e => { if (e.key === 'Enter') submitAdd(); }
          }))),
      React.createElement("div", { className: "tfsa-dep-field" },
        React.createElement("label", null, "Date"),
        React.createElement("input", { type: "date", value: form.date, onChange: e => setForm(f => ({ ...f, date: e.target.value })) }))),
    React.createElement("div", { className: "tfsa-dep-field" },
      React.createElement("label", null, "Note (optional)"),
      React.createElement("input", { type: "text", value: form.note, placeholder: "e.g. EFT from Capitec", onChange: e => setForm(f => ({ ...f, note: e.target.value })) })),
    React.createElement("div", { className: "tfsa-dep-form-actions" },
      React.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: () => { setAdding(false); setForm({ amount: '', date: tfsaTodayStr(), note: '' }); } }, "Cancel"),
      React.createElement("button", { className: "btn btn-primary btn-sm", type: "button", onClick: submitAdd }, "Save deposit"))
  ) : null;

  // Toolbar atop the open log: in normal mode a "Select" entry point; in select
  // mode the running count/total plus quick selectors for this tax year / all.
  const logToolbar = list.length === 0 ? null : React.createElement("div", { className: "tfsa-dep-log-bar" },
    selectMode
      ? React.createElement(React.Fragment, null,
          React.createElement("div", { className: "tfsa-dep-sel-info" },
            React.createElement("span", { className: "tfsa-dep-sel-count" }, selectedIds.length, " selected"),
            selectedIds.length > 0 ? React.createElement("span", { className: "tfsa-dep-sel-sum" + blur }, fmtRand(selectedTotal, 2)) : null),
          React.createElement("div", { className: "tfsa-dep-sel-quick" },
            React.createElement("button", { className: "tfsa-dep-sel-link", type: "button", onClick: selectThisYear }, "This tax year"),
            React.createElement("button", { className: "tfsa-dep-sel-link", type: "button", onClick: selectAll }, "All"),
            selectedIds.length > 0 ? React.createElement("button", { className: "tfsa-dep-sel-link", type: "button", onClick: clearSel }, "Clear") : null))
      : React.createElement(React.Fragment, null,
          React.createElement("span", { className: "tfsa-dep-log-title" }, "Logged deposits"),
          React.createElement("button", { className: "tfsa-dep-sel-link", type: "button", onClick: enterSelect },
            React.createElement(Icon, { name: "check", size: 12 }), " Select")));

  const logBody = logOpen ? React.createElement("div", { className: "tfsa-dep-log" },
    list.length === 0
      ? React.createElement("div", { className: "tfsa-dep-empty" }, "No deposits logged yet.")
      : React.createElement(React.Fragment, null,
        logToolbar,
        sorted.map(d => {
          if (!selectMode && editId === d.id) {
            return React.createElement("div", { className: "tfsa-dep-row editing", key: d.id },
              React.createElement("div", { className: "tfsa-dep-edit-fields" },
                React.createElement("div", { className: "tfsa-dep-amt" },
                  React.createElement("span", null, "R"),
                  React.createElement("input", { type: "number", inputMode: "decimal", step: "100", value: editForm.amount, onChange: e => setEditForm(f => ({ ...f, amount: e.target.value })) })),
                React.createElement("input", { type: "date", value: editForm.date, onChange: e => setEditForm(f => ({ ...f, date: e.target.value })) })),
              React.createElement("input", { className: "tfsa-dep-edit-note", type: "text", value: editForm.note, placeholder: "Note", onChange: e => setEditForm(f => ({ ...f, note: e.target.value })) }),
              React.createElement("div", { className: "tfsa-dep-form-actions" },
                React.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: () => setEditId(null) }, "Cancel"),
                React.createElement("button", { className: "btn btn-primary btn-sm", type: "button", onClick: submitEdit }, "Save")));
          }
          const inYear = tfsaTaxYearStart(d.date) === curStart;
          const checked = selectedSet.has(d.id);
          const main = React.createElement("div", { className: "tfsa-dep-main" },
            React.createElement("div", { className: "tfsa-dep-line1" },
              React.createElement("span", { className: "tfsa-dep-amount" + blur }, "+", fmtRand(d.amount, 2)),
              React.createElement("span", { className: "tfsa-dep-tag " + (d.source === 'purchase' ? "buy" : "manual") }, d.source === 'purchase' ? "Buy" : "Deposit"),
              inYear ? null : React.createElement("span", { className: "tfsa-dep-tag past" }, tfsaTaxYearLabel(tfsaTaxYearStart(d.date)))),
            React.createElement("div", { className: "tfsa-dep-line2" },
              React.createElement("span", null, d.date ? new Date(d.date + 'T00:00:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : ''),
              d.note ? React.createElement("span", { className: "tfsa-dep-note" }, " · ", d.note) : null));
          if (selectMode) {
            return React.createElement("div", {
              className: "tfsa-dep-row selectable" + (checked ? " selected" : ""), key: d.id,
              role: "button", "aria-pressed": checked, onClick: () => toggleSel(d.id)
            },
              React.createElement("span", { className: "tfsa-dep-check" + (checked ? " on" : "") },
                checked ? React.createElement(Icon, { name: "check", size: 13 }) : null),
              main);
          }
          return React.createElement("div", { className: "tfsa-dep-row", key: d.id },
            main,
            React.createElement("div", { className: "tfsa-dep-row-actions" },
              React.createElement("button", { className: "icon-btn", type: "button", "aria-label": "Edit", onClick: () => startEdit(d) }, React.createElement(Icon, { name: "edit", size: 13 })),
              React.createElement("button", { className: "icon-btn", type: "button", "aria-label": "Remove", onClick: () => { if (window.confirm('Remove this deposit from your contribution total?')) onRemove(d.id); } }, React.createElement(Icon, { name: "trash", size: 13 }))));
        }),
        selectMode ? React.createElement("div", { className: "tfsa-dep-sel-actions" },
          React.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: exitSelect }, "Cancel"),
          React.createElement("button", { className: "btn btn-danger btn-sm", type: "button", disabled: selectedIds.length === 0, onClick: deleteSelected },
            React.createElement(Icon, { name: "trash", size: 13 }), " Delete", selectedIds.length ? " (" + selectedIds.length + ")" : "")) : null)
  ) : null;

  return React.createElement("div", { className: "tfsa-room-inner" },
    bar("This tax year", tfsaTaxYearLabel(curStart), annualUsed, TFSA_ANNUAL_LIMIT, annualPct,
      React.createElement("div", { className: "tfsa-limit-sub" + (annualLeft < 0 ? " warn" : "") },
        React.createElement("span", { className: valueHidden ? "hsum-blur-inline" : "" }, fmtRand(Math.abs(annualLeft))),
        annualLeft >= 0 ? " left this tax year" : " over the annual limit (40% penalty applies)")),
    bar("Lifetime", null, lifetimeUsed, TFSA_LIFETIME_LIMIT, lifePct,
      React.createElement("div", { className: "tfsa-limit-sub" + (lifeLeft <= 0 ? " ok" : "") },
        lifeLeft > 0
          ? React.createElement(React.Fragment, null, React.createElement("span", { className: valueHidden ? "hsum-blur-inline" : "" }, fmtRand(lifeLeft)), " left · ≈ " + yearsLeft + (yearsLeft === 1 ? " year" : " years") + " at the max to fill it")
          : "Lifetime limit reached")),
    React.createElement("div", { className: "tfsa-room-actions" },
      React.createElement("button", { className: "btn btn-primary btn-sm", type: "button", onClick: () => { setAdding(a => !a); setEditId(null); } },
        React.createElement(Icon, { name: "plus", size: 13 }), " Log deposit"),
      React.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: () => setLogOpen(o => !o) },
        React.createElement(Icon, { name: "list", size: 13 }), " Deposit log (", list.length, ")")),
    addForm,
    logBody,
    React.createElement("div", { className: "tfsa-room-hint" },
      "Buys you make in the app are added here automatically. Log a deposit only for cash added before or outside the app.")
  );
}
// TFSA contribution planner / portfolio balancer.
// The user defines a target structure (a % per holding); each month they enter
// how much they'll contribute and the planner says exactly how many rand (and
// ≈shares) to put into each holding to steer the portfolio toward that structure
// — using only the new contribution, never selling. The split fills the most
// underweight holdings first; any surplus beyond what's needed to reach target
// is spread across holdings by target weight so the structure keeps holding.
function TFSABalancer({ positions, onBuyPosition }) {
  const { Icon, fmt, prettyName } = window.PBApp;
  const prices = PBStore.usePricesMap();
  // Durable user-entered planning data, so these live in PORTFOLIO_SCHEMA rather than
  // raw usePersistedState (which is for view-local UI state only). PORTFOLIO_SCHEMA and
  // not SETTINGS_SCHEMA because setTarget below passes an UPDATER FN, which
  // setCollection accepts and setSetting does not. Same keys + same stored shapes as
  // before, so cloud backup is unchanged.
  //
  // Preview swaps the demo TFSA book in, but these two are keyed by ticker and were
  // still read from and written to the REAL store: "Equal weight" / "Use current
  // weights" replace the whole map, so one tap in a demo wiped the user's real
  // targets and left the demo tickers behind, and the real monthly contribution was
  // on screen in a session meant not to reveal real data. In preview they are
  // scratch state that dies with the session.
  const previewMode = PBStore.useSetting('previewMode');
  const storedTargets = PBStore.useCollection('tfsaTargets');
  const storedContribution = PBStore.useCollection('tfsaContribution');
  const [demoTargets, setDemoTargets] = useState({});
  const [demoContribution, setDemoContribution] = useState('');
  const targets = previewMode ? demoTargets : storedTargets;
  const setTargets = v => previewMode ? setDemoTargets(v) : PBStore.setCollection('tfsaTargets', v);
  const contribution = previewMode ? demoContribution : storedContribution;
  const setContribution = v => previewMode ? setDemoContribution(v) : PBStore.setCollection('tfsaContribution', v);
  const [editing, setEditing] = useState(false);

  const rows = positions.map(p => {
    const q = prices['TFSA:' + p.ticker];
    const price = q && q.price > 0 ? q.price : p.costBasis;
    return { id: p.id, ticker: p.ticker, name: p.name, shares: p.shares, price, value: p.shares * price, pos: p };
  });
  const totalValue = rows.reduce((s, r) => s + r.value, 0);
  const targetSum = rows.reduce((s, r) => s + (parseFloat(targets[r.ticker]) || 0), 0);
  const hasTargets = targetSum > 0;
  const showEditor = editing || !hasTargets;

  // Keep the editor open through edits — once targets exist it would otherwise
  // collapse mid-typing (showEditor depends on hasTargets). It only closes on Done.
  const setTarget = (tk, v) => { setEditing(true); setTargets(prev => ({ ...prev, [tk]: v })); };
  const useCurrentWeights = () => {
    if (totalValue <= 0) return;
    const next = {}; rows.forEach(r => { next[r.ticker] = (r.value / totalValue * 100).toFixed(1); });
    setEditing(true); setTargets(next);
  };
  const useEqualWeight = () => {
    // In tenths, the leftover spread one each, so three holdings read 33.4 / 33.3 /
    // 33.3 and total 100% (33.3 x 3 showed 99.9% and a note asking to fix it).
    const n = rows.length || 1, base = Math.floor(1000 / n), extra = 1000 - base * n;
    const next = {}; rows.forEach((r, i) => { next[r.ticker] = ((base + (i < extra ? 1 : 0)) / 10).toFixed(1); });
    setEditing(true); setTargets(next);
  };

  // ── Allocate the contribution: fill underweight holdings first, spread any
  //    surplus by target weight. Pure new-cash rebalancing (no sells). ──
  const C = Math.max(0, parseFloat(contribution) || 0);
  const newTotal = totalValue + C;
  const plan = rows.map(r => {
    const w = hasTargets ? (parseFloat(targets[r.ticker]) || 0) / targetSum : 0;
    const desired = w * newTotal;
    return { ...r, w, targetPct: w * 100, curPct: totalValue > 0 ? r.value / totalValue * 100 : 0, desired, gap: Math.max(0, desired - r.value) };
  });
  const totalGap = plan.reduce((s, r) => s + r.gap, 0);
  const allocMap = {};
  if (C > 0 && hasTargets) {
    if (totalGap >= C && totalGap > 0) plan.forEach(r => { allocMap[r.ticker] = C * (r.gap / totalGap); });
    else { const leftover = C - totalGap; plan.forEach(r => { allocMap[r.ticker] = r.gap + r.w * leftover; }); }
  }
  plan.forEach(r => {
    r.alloc = allocMap[r.ticker] || 0;
    r.afterValue = r.value + r.alloc;
    r.afterPct = newTotal > 0 ? r.afterValue / newTotal * 100 : 0;
    r.sharesBuy = r.price > 0 ? r.alloc / r.price : null;
  });
  const scaleMax = Math.max(1, ...plan.map(r => Math.max(r.targetPct, r.afterPct, r.curPct)));
  const planSorted = plan.slice().sort((a, b) => b.alloc - a.alloc || b.targetPct - a.targetPct);
  const totalAlloc = plan.reduce((s, r) => s + r.alloc, 0);

  // The Collapsible wrapper supplies the "Contribution planner" title, so the
  // balancer only needs an inline Edit/Done toggle for the target weights.
  const header = hasTargets ? React.createElement("div", { className: "tfsa-bal-toolbar" },
    React.createElement("div", { className: "tfsa-bal-toolbar-label" }, "Target weights"),
    React.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: () => setEditing(e => !e) },
      React.createElement(Icon, { name: editing ? "check" : "edit", size: 13 }), " ", editing ? "Done" : "Edit")
  ) : null;

  const sumClass = Math.abs(targetSum - 100) < 0.1 ? 'ok' : 'warn';
  const editor = showEditor ? React.createElement("div", { className: "tfsa-target-editor" },
    React.createElement("div", { className: "tfsa-target-list" },
      rows.map(r => React.createElement("div", { className: "tfsa-target-row", key: r.id },
        React.createElement("div", { className: "tfsa-target-id" },
          React.createElement("span", { className: "tkr" }, r.ticker),
          r.name ? React.createElement("span", { className: "tfsa-target-name text-dim" }, prettyName(r.name)) : null
        ),
        React.createElement("div", { className: "tfsa-target-input" },
          React.createElement("input", {
            type: "number", inputMode: "decimal", min: "0", max: "100", step: "0.5",
            value: targets[r.ticker] != null ? targets[r.ticker] : '',
            placeholder: "0",
            onChange: e => setTarget(r.ticker, e.target.value)
          }),
          React.createElement("span", { className: "tfsa-target-pct" }, "%")
        )
      ))
    ),
    React.createElement("div", { className: "tfsa-bal-quick" },
      React.createElement("button", { className: "tfsa-preset-btn", type: "button", onClick: useCurrentWeights },
        React.createElement(Icon, { name: "activity", size: 13 }), " Use current %"),
      React.createElement("button", { className: "tfsa-preset-btn", type: "button", onClick: useEqualWeight },
        React.createElement(Icon, { name: "gauge", size: 13 }), " Equal weight"),
      React.createElement("span", { className: `tfsa-sum ${sumClass}` }, "Total ", targetSum.toFixed(1), "%")
    ),
    targetSum > 0 && Math.abs(targetSum - 100) >= 0.1 ? React.createElement("div", { className: "tfsa-bal-note" },
      "Targets total ", targetSum.toFixed(1), "% — used as relative weights. Set them to 100% for clarity.") : null
  ) : null;

  const contribInput = React.createElement("div", { className: "tfsa-contrib" },
    React.createElement("label", { className: "tfsa-contrib-label" }, "This month's contribution"),
    React.createElement("div", { className: "tfsa-contrib-field" },
      React.createElement("span", { className: "tfsa-contrib-sym" }, "R"),
      React.createElement("input", {
        type: "number", inputMode: "decimal", min: "0", step: "100",
        value: contribution, placeholder: "0",
        onChange: e => setContribution(e.target.value)
      })
    )
  );

  let planBody;
  if (!hasTargets) {
    planBody = React.createElement("div", { className: "tfsa-bal-empty" }, "Set a target % for your holdings above to get a monthly plan.");
  } else {
    planBody = React.createElement(React.Fragment, null,
      C > 0 ? React.createElement("div", { className: "tfsa-plan-head" },
        React.createElement("span", null, "Buy this month"),
        React.createElement("span", { className: "mono" }, fmt(totalAlloc, 'TFSA'))
      ) : React.createElement("div", { className: "tfsa-bal-empty" }, "Enter a contribution to see exactly what to buy — current vs target is shown below."),
      React.createElement("div", { className: "tfsa-plan-list" },
        planSorted.map(r => {
          const buying = r.alloc > 0.005;
          const over = !buying && r.curPct > r.targetPct + 0.1;
          const curW = Math.max(0, Math.min(100, r.curPct / scaleMax * 100));
          const addW = Math.max(0, Math.min(100 - curW, (r.afterPct - r.curPct) / scaleMax * 100));
          const tgtW = Math.max(0, Math.min(100, r.targetPct / scaleMax * 100));
          return React.createElement("div", { className: "tfsa-plan-row", key: r.id },
            React.createElement("div", { className: "tfsa-plan-top" },
              React.createElement("div", { className: "tfsa-plan-id" },
                React.createElement("span", { className: "tkr" }, r.ticker),
                r.name ? React.createElement("span", { className: "tfsa-plan-name text-dim" }, prettyName(r.name)) : null
              ),
              buying
                ? React.createElement("div", { className: "tfsa-plan-action" },
                    React.createElement("span", { className: "tfsa-buy-amt" }, fmt(r.alloc, 'TFSA')),
                    r.sharesBuy != null ? React.createElement("span", { className: "tfsa-buy-sh" }, "≈ ", fmtShares(r.sharesBuy), " sh") : null
                  )
                : React.createElement("span", { className: `tfsa-plan-tag ${over ? 'over' : 'ok'}` }, over ? "Overweight" : "On target")
            ),
            React.createElement("div", { className: "tfsa-plan-bar" },
              React.createElement("div", { className: "tfsa-plan-fill", style: { width: curW + '%' } }),
              addW > 0 ? React.createElement("div", { className: "tfsa-plan-add", style: { left: curW + '%', width: addW + '%' } }) : null,
              React.createElement("div", { className: "tfsa-plan-target", style: { left: tgtW + '%' } })
            ),
            React.createElement("div", { className: "tfsa-plan-meta" },
              React.createElement("span", null, "Target ", r.targetPct.toFixed(1), "% · now ", r.curPct.toFixed(1), "%",
                C > 0 ? React.createElement(React.Fragment, null, " → ",
                  React.createElement("span", { className: buying ? "text-up" : "" }, r.afterPct.toFixed(1), "%")) : null),
              onBuyPosition && buying ? React.createElement("button", { className: "tfsa-plan-buy", onClick: () => onBuyPosition(r.pos, r.sharesBuy) }, "Buy") : null
            )
          );
        })
      )
    );
  }

  return React.createElement("div", { className: "tfsa-bal-inner" }, header, editor, contribInput, planBody);
}
function TFSAView({ positions, onOpenDetail, onAddPosition, onEditPosition, onBuyPosition, onSellPosition,
                   tfsaDeposits, onAddTfsaDeposit, onUpdateTfsaDeposit, onRemoveTfsaDeposit, onRemoveTfsaDeposits,
                   fxRates, sectorCache, fundamentals, sectorWeights, onSetSectorWeights }) {
  const { Icon } = window.PBApp;
  const prices = PBStore.usePricesMap();
  const valueHidden = PBStore.useSetting('valueHidden');
  const totalValue = positions.reduce((s, p) => {
    const q = prices['TFSA:' + p.ticker];
    return s + (q ? p.shares * q.price : p.shares * p.costBasis);
  }, 0);
  const totalCost = positions.reduce((s, p) => s + p.shares * p.costBasis, 0);
  const pnl = totalValue - totalCost;
  const pnlPct = totalCost > 0 ? pnl / totalCost * 100 : 0;
  const hasPositions = positions.length > 0;
  const deposits = tfsaDeposits || [];
  const curStart = currentTfsaTaxYearStart();
  const annualUsed = deposits.reduce((s, d) => s + (tfsaTaxYearStart(d.date) === curStart ? (d.amount || 0) : 0), 0);
  // Holdings listed largest position first (mirrors the Holdings tab's default
  // value sort), falling back to cost when there's no live quote yet.
  const tfsaHoldingValue = (p) => {
    const q = prices['TFSA:' + p.ticker];
    return q ? p.shares * q.price : p.shares * p.costBasis;
  };
  const sortedPositions = [...positions].sort((a, b) => tfsaHoldingValue(b) - tfsaHoldingValue(a));

  // ── 1. TFSA holdings — graph + account value/cost/P/L, first in the tab ──
  const holdingsCard = hasPositions ? React.createElement("div", { className: "card mb-4" },
    React.createElement("div", { className: "eyebrow", style: { marginBottom: 12 } }, "TFSA holdings"),
    React.createElement(PortfolioPieChart, {
      positions, displayCurrency: 'ZAR', fxRates,
      onOpenDetail, sectorCache, fundamentals, sectorWeights, onSetSectorWeights, availableModes: ['ticker', 'sector']
    }),
    React.createElement("div", { className: "kv-row tfsa-holdings-stats" },
      React.createElement("div", { className: "kv" },
        React.createElement("div", { className: "kv-label" }, "Value"),
        React.createElement("div", { className: "kv-val mono" + (valueHidden ? " val-blur" : "") }, fmtRand(totalValue, 2))),
      React.createElement("div", { className: "kv" },
        React.createElement("div", { className: "kv-label" }, "Cost"),
        React.createElement("div", { className: "kv-val mono" + (valueHidden ? " val-blur" : "") }, fmtRand(totalCost, 2))),
      React.createElement("div", { className: "kv" },
        React.createElement("div", { className: "kv-label" }, "P/L"),
        // Currency amount stays the prominent figure; the % rides below it as a
        // smaller tinted pill, mirroring the dashboard's green return boxes.
        React.createElement("div", { className: "tfsa-pnl-val" },
          React.createElement("span", { className: `kv-val mono ${pnl >= 0 ? 'text-up' : 'text-down'}` + (valueHidden ? " val-blur" : "") },
            (pnl >= 0 ? '+' : '−') + fmtRand(pnl, 2)),
          React.createElement("span", { className: `tfsa-pnl-pct ${pnlPct >= 0 ? 'up' : 'down'}` },
            (pnlPct >= 0 ? '+' : '') + pnlPct.toFixed(1) + "%"))))
  ) : null;

  // ── TFSA information — collapsible, the rules only (value/cost/P/L now live in
  //    the holdings card) ──
  const infoPanel = React.createElement(Collapsible, {
    title: "TFSA information", subtitle: "How the tax-free account works", icon: "list"
  },
    React.createElement("ul", { className: "bullet-list" },
      React.createElement("li", null, React.createElement("span", null, fmtRand(TFSA_ANNUAL_LIMIT), " annual contribution limit (per tax year, 1 Mar – end Feb)")),
      React.createElement("li", null, React.createElement("span", null, fmtRand(TFSA_LIFETIME_LIMIT), " lifetime contribution limit")),
      React.createElement("li", null, React.createElement("span", null, "All gains, dividends, and interest are ", React.createElement("strong", null, "tax-free"))),
      React.createElement("li", null, React.createElement("span", null, "Only JSE-listed equities, ETFs, and unit trusts are eligible")),
      React.createElement("li", null, React.createElement("span", null, "Withdrawals reduce available contribution room permanently")),
      React.createElement("li", null, React.createElement("span", null, "40% penalty on contributions exceeding the annual limit")))
  );

  return React.createElement("div", null,
    holdingsCard,
    // ── 2. Holdings list — collapsed into a dropdown so the tab stays compact ──
    !hasPositions
      ? React.createElement(React.Fragment, null,
          React.createElement("div", { className: "flex justify-between items-center mb-3" },
            React.createElement("div", { className: "eyebrow", style: { marginBottom: 0 } }, "Your holdings"),
            React.createElement("button", { className: "btn btn-primary btn-xs", onClick: onAddPosition },
              React.createElement(Icon, { name: "plus", size: 12 }), " Add")),
          React.createElement("div", { className: "empty empty-tfsa mb-4" },
            React.createElement(Icon, { name: "briefcase", size: 40 }),
            React.createElement("h3", null, "No TFSA holdings"),
            React.createElement("p", null, "Add JSE-listed ETFs and equities for your Tax-Free Savings Account (or use Import on the Holdings tab).")))
      : React.createElement(Collapsible, {
          title: "Your holdings", icon: "briefcase", defaultOpen: true, badge: positions.length
        },
          // No "Add holding" button here (Jan, 2026-07-28). Adding a TFSA position
          // is done from the Holdings tab's TFSA sub-tab, which carries the full
          // Add + Import cluster; this list is for reading. The empty state below
          // keeps its own Add, since with no positions there is nothing to read and
          // its copy points straight at that button.
          React.createElement(HoldingsListHead, null),
          React.createElement("div", { className: "row-list" },
          sortedPositions.map(p => React.createElement(HoldingRow, {
            key: p.id,
            position: p,
            market: 'TFSA',
            quote: prices['TFSA:' + p.ticker],
            valueHidden: valueHidden,
            onOpenDetail: onOpenDetail,
            onBuyPosition: onBuyPosition,
            onSellPosition: onSellPosition,
            onEditPosition: onEditPosition
          })))),
    // ── 3. Contribution planner — collapsible dropdown ──
    hasPositions ? React.createElement("div", { style: { marginTop: 16 } },
      React.createElement(Collapsible, {
        title: "Contribution planner", subtitle: "What to buy each month to hold your structure", icon: "gauge"
      }, React.createElement(TFSABalancer, { positions: positions, onBuyPosition: onBuyPosition }))
    ) : null,
    // ── 4. Contribution room — annual + lifetime bars + deposit log, now a
    //    collapsible dropdown sitting under the planner ──
    React.createElement(Collapsible, {
      title: "Contribution room", icon: "activity",
      subtitle: (valueHidden ? "R••••" : fmtRand(annualUsed)) + " of " + fmtRand(TFSA_ANNUAL_LIMIT) + " used this tax year"
    }, React.createElement(TFSAContributions, {
      deposits: deposits,
      onAdd: onAddTfsaDeposit, onUpdate: onUpdateTfsaDeposit, onRemove: onRemoveTfsaDeposit,
      onRemoveMany: onRemoveTfsaDeposits
    })),
    // ── 5. TFSA information — collapsible at the bottom ──
    infoPanel
  );
}

// ─── Allocation donut (PortfolioPieChart) + its SectorHoldingsPopup — moved from app.js
//     (Phase 4 inc 30). The donut colour scales below are private to the chart. PPC reads
//     resolvePositionSector/positionDisplayName/MARKET_LABELS/Icon from the PBApp bridge and
//     SectorAllocationModal from PBModals at render time (pb-modals.js loads after us).
// ── Donut palettes ──────────────────────────────────────────────────────────
// The allocation donut offers two colour scales (Settings → Appearance), each
// generated to exactly N distinct stops so every holding gets its own colour at
// any portfolio size — no recycling once a list outgrows a fixed array.
function _donutHexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function _donutRgbToHex(r, g, b) {
  const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}
function _donutHslToHex(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = n => {
    const k = (n + h / 30) % 12;
    return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  };
  return _donutRgbToHex(f(0), f(8), f(4));
}
// "Indigo" — the logo's periwinkle → indigo → blue → cyan family, sampled
// smoothly across however many holdings are shown. Stays on-brand at any size.
const DONUT_INDIGO_ANCHORS = ['#8A7BF2', '#6E6EF0', '#5A6FE6', '#4F86DC', '#4F9BCF', '#5AAFC2'];
function donutIndigoPalette(n, A = DONUT_INDIGO_ANCHORS) {
  if (n <= 0) return [];
  if (n === 1) return [A[1]];
  const segs = A.length - 1, out = [];
  // With only a few wedges a smooth indigo ramp reads as nearly one colour, so
  // stretch its tonal range when the list is short: darken the low end and
  // brighten the high end (a lift that runs −1→+1 across the list), with an
  // amount that fades out by ~12 wedges. Each step then becomes a clearly bigger
  // jump while staying in the same family. Indigo scale only.
  const stretch = Math.max(0, (12 - n) / 10); // ~1 at n=2 → 0 at n>=12
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) * segs;
    const k = Math.min(segs - 1, Math.floor(t));
    const f = t - k;
    const a = _donutHexToRgb(A[k]), b = _donutHexToRgb(A[k + 1]);
    const lift = ((i / (n - 1)) * 2 - 1) * stretch * 34;
    out.push(_donutRgbToHex(
      a.r + (b.r - a.r) * f + lift,
      a.g + (b.g - a.g) * f + lift,
      a.b + (b.b - a.b) * f + lift
    ));
  }
  return out;
}
// "Spectrum" — a curated multi-hue set, extended with golden-angle hues (so
// neighbouring wedges never look alike) once a portfolio outgrows the base set.
const DONUT_SPECTRUM_BASE = ['#3b82f6', '#10b981', '#f43f5e', '#f59e0b', '#a855f7', '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#6366f1', '#14b8a6', '#e879f9'];
function donutSpectrumPalette(n, base = DONUT_SPECTRUM_BASE) {
  if (n <= base.length) return base.slice(0, n);
  const out = base.slice(), sat = base === DONUT_SPECTRUM_BASE ? 0.62 : 0.34;
  for (let i = base.length; i < n; i++) {
    out.push(_donutHslToHex((210 + i * 137.508) % 360, sat, 0.58));
  }
  return out;
}
// `own`: a colour theme's version of the two scales (APP_THEMES in pb-content.js).
function donutPaletteColors(palette, n, own) {
  return palette === 'indigo' ? donutIndigoPalette(n, own && own.ramp) : donutSpectrumPalette(n, own && own.hues);
}
const DONUT_OTHER_COLOR = '#2E2E3C';
function PortfolioPieChart({ positions, displayCurrency, fxRates, onOpenDetail, sectorCache, fundamentals, sectorWeights, onSetSectorWeights, availableModes }) {
  const { Icon, positionDisplayName, MARKET_LABELS, resolvePositionSector } = window.PBApp;
  const DATA = window.PB_DATA;
  const SectorAllocationModal = PBModals.SectorAllocationModal;
  const donutPalette = PBStore.useSetting('donutPalette');
  const ownDonut = PBContent.appTheme(PBStore.useSetting('theme')).donut;
  const donutTopN = PBStore.useSetting('donutTopN');
  const prices = PBStore.usePricesMap();
  const valueHidden = PBStore.useSetting('valueHidden');
  const fundSplits = PBStore.useCollection('fundSplits');
  const [mode, setMode] = useState('ticker');
  const [hovered, setHovered] = useState(null);
  const [openSector, setOpenSector] = useState(null);
  // When set ({ ticker, market, name }), the dedicated sector-allocation editor
  // is open for that instrument — launched from the sector-breakdown popup.
  const [editWeightsFor, setEditWeightsFor] = useState(null);
  // Optional market filter (top-right of the card): narrows the donut to one
  // market's holdings. Only offered when the book spans more than one market.
  const [marketFilter, setMarketFilter] = useState('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const filterRef = useRef(null);
  const availMarkets = useMemo(() => Array.from(new Set(positions.map(p => p.market))), [positions]);
  useEffect(() => {
    if (marketFilter !== 'all' && !availMarkets.includes(marketFilter)) setMarketFilter('all');
  }, [availMarkets, marketFilter]);
  useEffect(() => {
    if (!filterOpen) return;
    const onDown = (e) => { if (filterRef.current && !filterRef.current.contains(e.target)) setFilterOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('touchstart', onDown); };
  }, [filterOpen]);
  const allModes = [
    { key: 'ticker', label: 'Holdings' },
    { key: 'sector', label: 'Sector' },
    { key: 'market', label: 'Market' }
  ];
  // Callers can restrict the toggle set (e.g. TFSA hides "Market" — every holding
  // is the same single market, so the breakdown would be a meaningless 100%).
  const modes = availableModes ? allModes.filter(m => availableModes.includes(m.key)) : allModes;
  const rates = fxRates?.rates || null;
  // Build per-position values, honouring the market filter.
  const visiblePositions = marketFilter === 'all' ? positions : positions.filter(p => p.market === marketFilter);
  const posVals = [];
  visiblePositions.forEach(p => {
    const q = prices[priceKey(p.market, p.ticker)];
    if (!q) return;
    const native = marketCurrency(p.market);
    const val = convertCcy(p.shares * q.price, native, displayCurrency, rates);
    if (val != null && val > 0) {
      // Best available display name for ANY instrument (stock, ETF, trust): the
      // name saved at import, then the live quote's company name, then the
      // curated lists — never the bare ticker unless nothing else is known.
      const nm = positionDisplayName(p, p.market, q);
      // Pass the name so the resolver's last-resort classifier can place funds /
      // bonds / gold / foreign equities that the ticker maps don't cover.
      const sectorInfo = resolvePositionSector(p.ticker, p.market, sectorCache, fundamentals, nm) || {};
      // The sectors it is spread over: what the user chose, else what the app knows of
      // the fund. Used to split the holding across sectors below.
      const auto = DATA.fundSplit(p.ticker, p.market, { name: nm, cache: sectorCache, live: fundSplits });
      const splits = DATA.savedSplit(p.ticker, p.market, sectorWeights) || (auto ? auto.weights : []);
      posVals.push({ ticker: p.ticker, market: p.market, value: val, name: nm, sector: sectorInfo.sector || 'Other', sectorWeights: splits });
    }
  });
  // Group by mode, and (for the sector view) keep the member holdings per sector
  // so a tap can open a breakdown of exactly which stocks make up each wedge.
  const grouped = {};
  // Members per group key, so a tap on a sector OR a market wedge can open a
  // breakdown of exactly which holdings (and their values) make up that slice.
  const groupMembers = {};
  const addToGroup = (key, value, member) => {
    if (!grouped[key]) grouped[key] = { label: key, value: 0, market: member.market, ticker: member.ticker, name: member.name };
    grouped[key].value += value;
    (groupMembers[key] = groupMembers[key] || []).push(member);
  };
  posVals.forEach(pv => {
    if (mode === 'sector') {
      // ETF/fund with a defined sector mix: split its value across those sectors
      // (weights normalised) so it shows up proportionally in every wedge it spans.
      if (pv.sectorWeights && pv.sectorWeights.length) {
        const totalW = pv.sectorWeights.reduce((s, x) => s + x.weight, 0) || 1;
        pv.sectorWeights.forEach(sp => {
          const portion = pv.value * (sp.weight / totalW);
          if (portion > 0) addToGroup(sp.sector, portion, { ...pv, value: portion, sector: sp.sector, part: pv.sectorWeights.length > 1 ? sp.weight / totalW * 100 : null });
        });
      } else {
        addToGroup(pv.sector, pv.value, pv);
      }
    } else if (mode === 'market') {
      addToGroup(MARKET_LABELS[pv.market] || pv.market, pv.value, pv);
    } else {
      addToGroup(pv.ticker, pv.value, pv);
    }
  });
  Object.values(groupMembers).forEach(list => list.sort((a, b) => b.value - a.value));
  // Sort by weight, but always sink "Other" to the bottom so it reads as the
  // residual it is rather than competing with real sectors near the top.
  const slices = Object.values(grouped).sort((a, b) => {
    const ao = a.label === 'Other', bo = b.label === 'Other';
    if (ao !== bo) return ao ? 1 : -1;
    return b.value - a.value;
  });
  let total = slices.reduce((s, sl) => s + sl.value, 0);
  // Header: mode toggle (left) + optional market filter (right). Built once and
  // reused in the empty state so a filter that narrows to nothing can still be
  // cleared (otherwise the control would vanish and trap the user).
  const toolbar = React.createElement("div", { className: "pie-toolbar" },
    React.createElement("div", { className: "chart-ranges" },
      modes.map(m => React.createElement("button", {
        key: m.key, className: `chart-range-btn ${mode === m.key ? 'active' : ''}`,
        onClick: () => { setMode(m.key); setHovered(null); setOpenSector(null); }
      }, m.label))),
    availMarkets.length > 1 ? React.createElement("div", { className: "pie-filter", ref: filterRef },
      React.createElement("button", {
        type: "button",
        className: "pie-filter-btn" + (marketFilter !== 'all' ? " active" : ""),
        onClick: () => setFilterOpen(o => !o),
        "aria-haspopup": "true", "aria-expanded": filterOpen,
        title: "Filter by market"
      },
        React.createElement(Icon, { name: "filter", size: 12 }),
        React.createElement("span", { className: "pie-filter-label" },
          marketFilter === 'all' ? 'All' : (MARKET_LABELS[marketFilter] || marketFilter))),
      filterOpen ? React.createElement("div", { className: "pie-filter-menu" },
        ['all', ...availMarkets].map(mk => React.createElement("button", {
          key: mk,
          type: "button",
          className: "pie-filter-opt" + (marketFilter === mk ? " active" : ""),
          onClick: () => { setMarketFilter(mk); setFilterOpen(false); }
        },
          React.createElement("span", null, mk === 'all' ? 'All markets' : (MARKET_LABELS[mk] || mk)),
          marketFilter === mk ? React.createElement(Icon, { name: "check", size: 12 }) : null))
      ) : null
    ) : null);
  if (slices.length === 0) {
    return React.createElement("div", null,
      toolbar,
      React.createElement("div", { className: "chart-empty" },
        React.createElement("div", { className: "text-dim text-sm" },
          marketFilter !== 'all' ? "No holdings in this market yet." : "Add positions to see allocation breakdown.")));
  }
  // Grouping into "Other" applies to the holdings view only — sectors and
  // markets always show in full (never absorbed). `donutTopN` (0 = show all) is
  // the user's chosen cap from Settings → Appearance.
  const groupN = (mode === 'ticker' && typeof donutTopN === 'number' && donutTopN > 0) ? donutTopN : 0;
  let displaySlices = slices;
  if (groupN > 0 && slices.length > groupN) {
    const keep = [];
    let otherVal = 0;
    // slices is already sorted desc with any pre-existing "Other" sunk last, so
    // indexing front-to-back keeps the genuine top holdings and folds the tail
    // (plus any residual "Other") into one wedge.
    slices.forEach((sl, i) => {
      if (i < groupN && sl.label !== 'Other') keep.push(sl);
      else otherVal += sl.value;
    });
    if (otherVal > 0) keep.push({ label: 'Other', value: otherVal, __other: true });
    displaySlices = keep;
  }
  // Clicking a wedge/legend row: holdings → open the stock; sector or market →
  // open a breakdown of the holdings that make up that slice. The grouped
  // "Other" wedge isn't a real instrument or group, so it's inert.
  const clickable = mode === 'ticker' || mode === 'sector' || mode === 'market';
  const handleSlice = (a) => {
    if (a.__other) return;
    if (mode === 'ticker') onOpenDetail(a.ticker, a.market);
    else setOpenSector(a.label);
  };
  // Colour each non-"Other" wedge from the chosen scale, generated to the exact
  // number shown so every holding gets a distinct colour; the grouped residual
  // is always the neutral slate.
  const paletteName = donutPalette === 'indigo' ? 'indigo' : 'spectrum';
  const nColored = displaySlices.reduce((c, s) => c + (s.__other ? 0 : 1), 0);
  const colorList = donutPaletteColors(paletteName, nColored, ownDonut);
  const SIZE = 154, CX = SIZE / 2, CY = SIZE / 2, R = 61, INNER_R = 39;
  const RING_R = (R + INNER_R) / 2, RING_W = R - INNER_R;
  const single = displaySlices.length === 1;
  let cumAngle = -Math.PI / 2;
  let colorIdx = 0;
  const arcs = displaySlices.map((s, i) => {
    const angle = (s.value / total) * Math.PI * 2;
    const startAngle = cumAngle;
    cumAngle += angle;
    const endAngle = cumAngle;
    const largeArc = angle > Math.PI ? 1 : 0;
    const x1 = CX + R * Math.cos(startAngle), y1 = CY + R * Math.sin(startAngle);
    const x2 = CX + R * Math.cos(endAngle), y2 = CY + R * Math.sin(endAngle);
    const ix1 = CX + INNER_R * Math.cos(endAngle), iy1 = CY + INNER_R * Math.sin(endAngle);
    const ix2 = CX + INNER_R * Math.cos(startAngle), iy2 = CY + INNER_R * Math.sin(startAngle);
    // A single 100% holding can't be drawn as an arc path (start == end point
    // is degenerate and renders as a thin seam / nothing). Draw it as a stroked
    // ring circle instead so it shows a clean full donut.
    const d = single ? null
      : `M${x1},${y1}A${R},${R} 0 ${largeArc},1 ${x2},${y2}L${ix1},${iy1}A${INNER_R},${INNER_R} 0 ${largeArc},0 ${ix2},${iy2}Z`;
    const color = s.__other
      ? (ownDonut ? ownDonut.other : DONUT_OTHER_COLOR)
      : (colorList[colorIdx++] || DONUT_INDIGO_ANCHORS[1]);
    return { ...s, d, color, pct: (s.value / total * 100) };
  });
  const sym = CURRENCY_SYMBOLS[displayCurrency] || '$';
  const fmtTotal = v => sym + Math.round(v).toLocaleString('en-US');
  // Touch parity for hover: dragging a finger across the legend highlights the
  // matching wedge (and updates the centre label) just like a desktop mouseover.
  // Touch events stay captured by the first-touched node, so we hit-test the
  // point under the finger to find which legend row it's currently over.
  const legendTouch = (e) => {
    const t = e.touches && e.touches[0];
    if (!t) return;
    const el = document.elementFromPoint(t.clientX, t.clientY);
    const item = el && el.closest ? el.closest('[data-legend-idx]') : null;
    if (item) {
      const idx = parseInt(item.getAttribute('data-legend-idx'), 10);
      if (!isNaN(idx)) setHovered(idx);
    }
  };
  return React.createElement("div", null,
    toolbar,
    React.createElement("div", { className: "chart-pie-wrap" },
      React.createElement("div", { className: "chart-pie-ring" },
        React.createElement("svg", { viewBox: `0 0 ${SIZE} ${SIZE}`, className: "chart-pie-svg" },
          single
            ? React.createElement("circle", {
                cx: CX, cy: CY, r: RING_R, fill: "none",
                stroke: arcs[0].color, strokeWidth: RING_W,
                style: { cursor: clickable ? 'pointer' : 'default' },
                onClick: () => clickable ? handleSlice(arcs[0]) : null
              })
            : arcs.map((a, i) => React.createElement("path", {
                key: i, d: a.d, fill: a.color,
                stroke: "var(--bg-raised)", strokeWidth: "1.5",
                style: { cursor: clickable ? 'pointer' : 'default', opacity: hovered != null && hovered !== i ? 0.4 : 1, transition: 'opacity 0.2s' },
                onMouseEnter: () => setHovered(i),
                onMouseLeave: () => setHovered(null),
                onClick: () => clickable ? handleSlice(a) : null
              }))),
        React.createElement("div", { className: "chart-pie-center" },
          hovered != null
            ? (() => {
                // Scale the font to the label so a long name wraps to ≤3 lines
                // and stays inside the donut hole; short labels stay big. Holdings
                // mode shows the company name (the ticker is dropped per design).
                const lbl = String((mode === 'ticker' ? (arcs[hovered].name || arcs[hovered].label) : arcs[hovered].label) || '');
                const n = lbl.length;
                const fs = n <= 4 ? 15 : n <= 7 ? 13 : n <= 11 ? 11.5 : n <= 16 ? 10 : n <= 21 ? 9 : 8;
                return React.createElement(React.Fragment, null,
                  React.createElement("div", { className: "chart-pie-center-tkr", style: { fontSize: fs } }, lbl),
                  React.createElement("div", { className: "chart-pie-center-pct" }, arcs[hovered].pct.toFixed(1) + '%'));
              })()
            : React.createElement(React.Fragment, null,
                React.createElement("div", { className: "chart-pie-center-label" }, "Total"),
                React.createElement("div", { className: "chart-pie-center-val" + (valueHidden ? " val-blur" : "") }, fmtTotal(total)))
        )
      ),
      React.createElement("div", {
        className: "chart-pie-legend",
        onTouchStart: legendTouch, onTouchMove: legendTouch, onTouchEnd: () => setHovered(null), onTouchCancel: () => setHovered(null)
      },
        arcs.map((a, i) => React.createElement("button", {
          key: i, className: "chart-pie-legend-item" + (clickable ? " is-clickable" : ""),
          "data-legend-idx": i,
          onMouseEnter: () => setHovered(i),
          onMouseLeave: () => setHovered(null),
          onClick: () => clickable ? handleSlice(a) : null,
          // Holdings mode lists company names only; keep the ticker reachable via
          // the row's tooltip so it stays available as secondary information.
          title: (mode === 'sector' || mode === 'market') ? 'See holdings in ' + a.label : (mode === 'ticker' ? a.ticker : undefined)
        },
          React.createElement("span", { className: "chart-pie-legend-dot", style: { background: a.color } }),
          // Holdings view shows the company / instrument name; sector & market
          // views show their group label.
          React.createElement("span", { className: "chart-pie-legend-tkr" + (mode === 'ticker' ? " is-name" : "") },
            mode === 'ticker' ? (a.name || a.label) : a.label),
          React.createElement("span", { className: "chart-pie-legend-pct" }, a.pct.toFixed(1) + '%'),
          (mode === 'sector' || mode === 'market') ? React.createElement(Icon, { name: "chevron", size: 11, className: "chart-pie-legend-go" }) : null
        ))
      )
    ),
    // Sector / market → "which of my holdings make up this" floating breakdown.
    openSector && (mode === 'sector' || mode === 'market') ? React.createElement(SectorHoldingsPopup, {
      sectorName: openSector,
      kind: mode,
      members: groupMembers[openSector] || [],
      sectorValue: (grouped[openSector] && grouped[openSector].value) || 0,
      portfolioTotal: total,
      displayCurrency: displayCurrency,
      onOpenDetail: onOpenDetail,
      // Only the sector view offers per-holding allocation editing (a market
      // wedge isn't an instrument). Needs a setter from the parent to persist.
      onEditWeights: (onSetSectorWeights && mode === 'sector')
        ? (m => setEditWeightsFor({ ticker: m.ticker, market: m.market, name: m.name }))
        : null,
      onClose: () => setOpenSector(null)
    }) : null,
    // Dedicated allocation editor for the holding tapped in the popup. Stacks
    // above it (.modal z-index 95 > .sector-modal 90).
    editWeightsFor ? React.createElement(SectorAllocationModal, {
      ticker: editWeightsFor.ticker,
      market: editWeightsFor.market,
      name: editWeightsFor.name,
      saved: sectorWeights,
      onClose: () => setEditWeightsFor(null),
      onSave: (weights) => onSetSectorWeights(priceKey(editWeightsFor.market, editWeightsFor.ticker), weights)
    }) : null
  );
}
// Floating breakdown of exactly which holdings make up a sector wedge — opened
// by tapping a sector in the allocation chart. Lists each position with its
// value, share of the sector, and a proportional bar; tapping a row dives into
// that stock.
function SectorHoldingsPopup({ sectorName, members, sectorValue, portfolioTotal, displayCurrency, onOpenDetail, onEditWeights, onClose, kind }) {
  const { Icon, useBodyScrollLock } = window.PBApp;
  const valueHidden = PBStore.useSetting('valueHidden');
  const isMarket = kind === 'market';
  const [closing, setClosing] = useState(false);
  const close = useCallback(() => { setClosing(true); setTimeout(onClose, 200); }, [onClose]);
  useBodyScrollLock();
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close]);
  const sym = CURRENCY_SYMBOLS[displayCurrency] || '$';
  const fmtMoney = v => sym + Math.round(v).toLocaleString('en-US');
  const pctPort = portfolioTotal > 0 ? (sectorValue / portfolioTotal * 100) : 0;
  const top = members[0];
  return React.createElement("div", { className: "sector-modal" + (closing ? " closing" : "") },
    React.createElement("div", { className: "sector-modal-backdrop", onClick: close }),
    React.createElement("div", { className: "sector-modal-panel sh-panel", role: "dialog", "aria-label": sectorName + " holdings" },
      React.createElement("div", { className: "sector-modal-header" },
        React.createElement("div", { className: "sector-modal-titles" },
          React.createElement("div", { className: "sector-modal-title" }, sectorName),
          React.createElement("div", { className: "sector-modal-sub" },
            members.length, members.length === 1 ? " holding" : " holdings",
            " · ", pctPort.toFixed(1), "% of portfolio")),
        React.createElement("button", { className: "modal-close", onClick: close, "aria-label": "Close" },
          React.createElement(Icon, { name: "x" }))),
      React.createElement("div", { className: "sector-modal-body" },
        React.createElement("div", { className: "sh-summary" },
          React.createElement("div", { className: "sh-summary-cell" },
            React.createElement("div", { className: "sh-summary-label" }, isMarket ? "Market value" : "Sector value"),
            React.createElement("div", { className: "sh-summary-val" + (valueHidden ? " val-blur" : "") }, fmtMoney(sectorValue))),
          React.createElement("div", { className: "sh-summary-cell" },
            React.createElement("div", { className: "sh-summary-label" }, "Holdings"),
            React.createElement("div", { className: "sh-summary-val" }, members.length)),
          React.createElement("div", { className: "sh-summary-cell" },
            React.createElement("div", { className: "sh-summary-label" }, "Largest"),
            React.createElement("div", { className: "sh-summary-val" }, top ? top.ticker : "—"))),
        sectorName === 'ETFs & Funds' && onEditWeights ? React.createElement("div", { className: "sector-note" },
          "We don't have the sectors of ", members.length === 1 ? "this fund" : "these funds", ". Tap the pencil to add them.") : null,
        React.createElement("div", { className: "sh-list" },
          members.length === 0
            ? React.createElement("div", { className: "text-dim text-sm", style: { padding: 16, textAlign: 'center' } }, isMarket ? "No holdings in this market." : "No holdings in this sector.")
            : members.map((m, i) => {
                const wSector = sectorValue > 0 ? (m.value / sectorValue * 100) : 0;
                const hasName = m.name && m.name !== m.ticker;
                const main = React.createElement("button", {
                  className: "sh-row-main",
                  onClick: () => { if (onOpenDetail) onOpenDetail(m.ticker, m.market); close(); }
                },
                  React.createElement("div", { className: "sh-row-top" },
                    // Ticker — Company / instrument name. Ticker sits in a fixed
                    // column so every name lines up at the same x down the list.
                    React.createElement("div", { className: "sh-row-id" },
                      React.createElement("span", { className: "sh-row-tkr" }, m.ticker),
                      hasName ? React.createElement("span", { className: "sh-row-name" }, m.name) : null),
                    React.createElement("div", { className: "sh-row-figs" },
                      React.createElement("span", { className: "sh-row-val" + (valueHidden ? " val-blur" : "") }, fmtMoney(m.value)),
                      React.createElement("span", { className: "sh-row-wt" }, wSector.toFixed(1), "%"))),
                  m.part != null ? React.createElement("div", { className: "sh-row-part" }, m.part.toFixed(1) + "% of this holding") : null,
                  React.createElement("div", { className: "sh-bar" },
                    React.createElement("div", { className: "sh-bar-fill", style: { width: Math.max(2, Math.min(100, wSector)) + '%' } })));
                return React.createElement("div", {
                  key: m.market + ':' + m.ticker + ':' + i,
                  className: "sh-row" + (onEditWeights ? " has-edit" : "")
                },
                  main,
                  // Dedicated "edit this fund's sector allocation" entry point —
                  // opens the allocation editor for the instrument. Funds are the
                  // intended use, but it's offered on every holding in the sector.
                  onEditWeights ? React.createElement("button", {
                    className: "sh-row-edit", type: "button",
                    title: "Edit sector allocation", "aria-label": "Edit sector allocation",
                    onClick: (e) => { e.stopPropagation(); onEditWeights(m); close(); }
                  }, React.createElement(Icon, { name: "edit", size: 15 })) : null);
              }))
      )
    )
  );
}


// ═══ Calculator tab ══════════════════════════════════════════════════════════
// "If I had invested R1,000 a month in this share through 2023, what would it
// be worth now?" Search any share, set a monthly plan, and see the result with
// dividends reinvested (after dividends tax), taken as scrip (tax-free shares)
// or paid out, net of optional costs, beside the same money put in on day one
// and the same plan in the market's index fund. Below it, the share's own
// long-run record: returns over 1/3/5/10 years, how often a hold made money,
// the worst fall, volatility, and the dividend record.
//
// All maths lives in PBCore (parseBacktestChart / simulateBacktest /
// analyzeBacktestSeries - see the data traps in its header) and all network in
// PBData.fetchBacktestSeries; this view only formats. Money is in the share's
// OWN currency (Jan's call): a dollar share is planned in dollars.
//
// Saved calculations are durable user data, so they live in PORTFOLIO_SCHEMA
// ('backtests' -> pb.backtests.v1) and ride the cloud backup. The draft form
// and the loaded charts are session memory only (CALC_MEMORY): the tab view
// unmounts on every tab switch, and coming back should not lose the work.
const CALC_MEMORY = { stock: null, form: null, data: null, activeId: null };
const CALC_SAVED_MAX = 60;
// How far back every fetch reaches: the plan's start year, or 11 full calendar
// years back, whichever is earlier - enough for the 10-year return and 10
// years of dividend growth. Rounded to a 1 January so moving the start month
// within a year (or anywhere after it) never refetches.
function calcFetchFrom(startMonth, nowMs) {
  const floor = (new Date(nowMs).getFullYear() - 11) + '-01-01';
  const y = /^\d{4}-\d{2}$/.test(startMonth || '') ? startMonth.slice(0, 4) + '-01-01' : floor;
  return y < floor ? y : floor;
}
function calcDefaultForm(nowMs) {
  const y = new Date(nowMs).getFullYear() - 3;
  return { amount: '1000', initial: '', startMonth: y + '-01', endMonth: y + '-12', untilNow: false,
           buyDay: 1, divMode: 'reinvest', taxPct: '', feePct: '' };
}
function calcFormFromPlan(p) {
  const blank = v => (v ? String(v) : '');
  return { amount: blank(p.amount), initial: blank(p.initial), startMonth: p.startMonth || '',
           endMonth: p.endMonth || '', untilNow: !p.endMonth, buyDay: p.buyDay || 1,
           divMode: p.divMode || 'reinvest', taxPct: String(p.taxPct != null ? p.taxPct : ''), feePct: blank(p.feePct) };
}
function calcPlanFromForm(f, market) {
  return PBCore.normalizeBacktestPlan({
    amount: f.amount, initial: f.initial, startMonth: f.startMonth,
    endMonth: f.untilNow ? '' : f.endMonth, buyDay: f.buyDay, divMode: f.divMode,
    taxPct: f.taxPct === '' ? undefined : f.taxPct, feePct: f.feePct === '' ? 0 : f.feePct
  }, market);
}
// One saved calculation per (share, plan): saving the same thing again updates
// it instead of stacking a duplicate.
function calcSig(ticker, market, plan) {
  const p = plan || {};
  return [String(ticker || '').toUpperCase(), market, p.amount, p.initial, p.startMonth, p.endMonth || '',
          p.buyDay, p.divMode, p.taxPct, p.feePct].join('|');
}
function calcSummary(r) {
  const round2 = n => Math.round(n * 100) / 100;
  return { total: round2(r.total), invested: round2(r.invested), gainPct: r.gainPct, currency: r.currency, asOf: r.lastDay };
}
function calcSym(ccy) { return CURRENCY_SYMBOLS[ccy] || (ccy ? ccy + ' ' : ''); }
// Whole units from 1,000 up (R12,750) and for whole amounts (R500), cents
// otherwise (R294.46). U+2212 minus.
function calcMoney(n, ccy, dp) {
  if (n == null || !isFinite(n)) return '\u2014';
  const d = dp != null ? dp : (Math.abs(n) >= 1000 || Math.round(n * 100) % 100 === 0 ? 0 : 2);
  const r = Math.abs(n) < 0.5 * Math.pow(10, -d) ? 0 : n;
  return (r < 0 ? '\u2212' : '') + calcSym(ccy) + Math.abs(r).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
function calcSigned(n, ccy, dp) {
  if (n == null || !isFinite(n)) return '\u2014';
  const s = calcMoney(n, ccy, dp);
  return s.charAt(0) === '\u2212' || s.replace(/[^0-9]/g, '').replace(/^0+$/, '') === '' ? s : '+' + s;
}
function calcPct(x, dp, signed) {
  if (x == null || !isFinite(x)) return '\u2014';
  const d = dp != null ? dp : 1;
  const v = x * 100;
  const r = Math.abs(v) < 0.5 * Math.pow(10, -d) ? 0 : v;
  return (r < 0 ? '\u2212' : (signed && r > 0 ? '+' : '')) + Math.abs(r).toFixed(d) + '%';
}
function calcTone(x) { return x > 0 ? 'up' : x < 0 ? 'down' : ''; }
function calcMonthLabel(ym) { return ym ? CHART_MONTHS[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4) : ''; }
function calcDayLabel(day) { return day ? (+day.slice(8, 10)) + ' ' + CHART_MONTHS[+day.slice(5, 7) - 1] + ' ' + day.slice(0, 4) : ''; }
function calcShares(n) {
  if (n == null || !isFinite(n)) return '\u2014';
  return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: n >= 100 ? 2 : 4 });
}
function calcSplitLabel(s) {
  const n = s.num, d = s.den;
  if (Number.isInteger(n) && Number.isInteger(d) && n <= 100 && d <= 100) {
    return n >= d ? n + '-for-' + d + ' split' : n + '-for-' + d + ' consolidation';
  }
  return 'share adjustment (' + n + ':' + d + ')';
}
function calcModeLabel(m) { return m === 'payout' ? 'Paid out' : m === 'scrip' ? 'Scrip' : 'Reinvested'; }
// "2023" for a whole calendar year, "2021 \u2013 2023" for whole years, else months.
function calcPeriodLabel(start, end) {
  if (!start) return '';
  if (!end) return calcMonthLabel(start) + ' \u2013 now';
  if (start.slice(5) === '01' && end.slice(5) === '12') {
    return start.slice(0, 4) === end.slice(0, 4) ? start.slice(0, 4) : start.slice(0, 4) + ' \u2013 ' + end.slice(0, 4);
  }
  return calcMonthLabel(start) + ' \u2013 ' + calcMonthLabel(end);
}
const CALC_ERRORS = {
  'bad-amount': 'Enter how much to invest each month.',
  'bad-start': 'Pick a start month.',
  'end-before-start': 'The end month is before the start month.',
  'future-start': 'That start month has not happened yet.',
  'no-buys': 'There are no trading days in that range.',
  'no-data': 'There is no price history for this share.'
};
function calcErrorText(r, name) {
  if (r.reason === 'before-data') return (name || 'This share') + ' only has prices from ' + calcDayLabel(r.firstDay) + '. Pick a later start month.';
  return CALC_ERRORS[r.reason] || 'Could not run this calculation.';
}
// Round a chart axis step to 1/2/2.5/5 x 10^n.
function calcNiceStep(raw) {
  if (!(raw > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}
function calcAxisMoney(v, ccy) {
  const a = Math.abs(v);
  const s = a >= 1e9 ? +(a / 1e9).toFixed(1) + 'bn' : a >= 1e6 ? +(a / 1e6).toFixed(1) + 'm' : a >= 1e3 ? +(a / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k' : String(Math.round(a));
  return calcSym(ccy).trim() + s;
}

// Value vs money put in, month by month, with the index fund's same plan
// dashed behind it. Touch or hover to read any month.
function CalcGrowthChart({ timeline, bench, ccy, benchLabel }) {
  const [ref, width] = useContainerWidth();
  const [hover, setHover] = useState(null);
  const benchBy = useMemo(() => {
    const m = new Map();
    (bench || []).forEach(b => m.set(b.day.slice(0, 7), b.value));
    return m;
  }, [bench]);
  const rows = useMemo(() => (timeline || []).map(p => ({
    day: p.day, value: p.value, invested: p.invested,
    bench: benchBy.has(p.day.slice(0, 7)) ? benchBy.get(p.day.slice(0, 7)) : null
  })), [timeline, benchBy]);
  // The width observer attaches once, at mount, so the element carrying `ref`
  // must exist even while there is nothing to draw yet.
  if (rows.length < 2) return React.createElement("div", { ref, className: "calc-chart calc-chart-empty" });
  const W = Math.max(260, width || 320), H = 190, PL = 44, PR = 8, PT = 10, PB = 22;
  const maxV = rows.reduce((m, r) => Math.max(m, r.value, r.invested, r.bench || 0), 0) || 1;
  const step = calcNiceStep(maxV / 3);
  const top = Math.ceil(maxV / step) * step;
  const x = i => PL + i * (W - PL - PR) / (rows.length - 1);
  const y = v => PT + (1 - v / top) * (H - PT - PB);
  const line = key => rows.map((r, i) => (r[key] == null ? null : [x(i), y(r[key])]))
    .reduce((acc, p) => { if (!p) return acc; acc.push((acc.length ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)); return acc; }, []).join(' ');
  const valuePath = line('value');
  const area = valuePath + ' L' + x(rows.length - 1).toFixed(1) + ' ' + y(0).toFixed(1) + ' L' + x(0).toFixed(1) + ' ' + y(0).toFixed(1) + ' Z';
  // Money in only changes on buy days: draw it as steps, not a ramp.
  const inv = rows.map((r, i) => (i === 0 ? 'M' + x(0).toFixed(1) + ' ' + y(r.invested).toFixed(1)
    : 'L' + x(i).toFixed(1) + ' ' + y(rows[i - 1].invested).toFixed(1) + ' L' + x(i).toFixed(1) + ' ' + y(r.invested).toFixed(1))).join(' ');
  const benchPath = rows.some(r => r.bench != null) ? line('bench') : '';
  const ticks = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  // One label per January, thinned so labels never touch (~38px apart).
  const years = rows.map((r, i) => ({ i, m: r.day.slice(5, 7), yr: r.day.slice(0, 4) })).filter((r, k) => k === 0 || r.m === '01');
  const every = Math.max(1, Math.ceil(years.length / Math.max(1, Math.floor((W - PL - PR) / 38))));
  const labels = years.filter((r, k) => k % every === 0);
  const pick = (clientX) => {
    const el = ref.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const px = (clientX - box.left) * (W / Math.max(1, box.width));
    const i = Math.round((px - PL) / ((W - PL - PR) / (rows.length - 1)));
    setHover(Math.max(0, Math.min(rows.length - 1, i)));
  };
  const h = hover != null ? rows[hover] : rows[rows.length - 1];
  return React.createElement("div", { ref, className: "calc-chart" },
    React.createElement("div", { className: "calc-chart-read mono" },
      React.createElement("span", { className: "calc-chart-when" }, hover != null ? calcMonthLabel(h.day.slice(0, 7)) : 'Now'),
      React.createElement("span", { className: "calc-key calc-key-value" }, calcMoney(h.value, ccy)),
      React.createElement("span", { className: "calc-key calc-key-in" }, calcMoney(h.invested, ccy)),
      h.bench != null ? React.createElement("span", { className: "calc-key calc-key-bench" }, calcMoney(h.bench, ccy)) : null),
    React.createElement("div", { className: "calc-chart-box" },
      React.createElement("svg", {
        width: "100%", height: H, viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none",
        role: "img", "aria-label": "Value of the plan over time against the money put in",
        onPointerMove: e => pick(e.clientX), onPointerDown: e => pick(e.clientX), onPointerLeave: () => setHover(null)
      },
        ticks.map(v => React.createElement("g", { key: 'g' + v },
          React.createElement("line", { className: "calc-grid", x1: PL, x2: W - PR, y1: y(v), y2: y(v) }),
          React.createElement("text", { className: "calc-axis", x: PL - 6, y: y(v) + 3, textAnchor: "end" }, calcAxisMoney(v, ccy)))),
        labels.map(l => React.createElement("text", { key: 'x' + l.i, className: "calc-axis", x: x(l.i), y: H - 6, textAnchor: l.i === 0 ? "start" : "middle" }, l.yr)),
        React.createElement("path", { className: "calc-area", d: area }),
        benchPath ? React.createElement("path", { className: "calc-line-bench", d: benchPath }) : null,
        React.createElement("path", { className: "calc-line-in", d: inv }),
        React.createElement("path", { className: "calc-line-value", d: valuePath }),
        hover != null ? React.createElement("line", { className: "calc-cursor", x1: x(hover), x2: x(hover), y1: PT, y2: H - PB }) : null)),
    React.createElement("div", { className: "calc-legend" },
      React.createElement("span", { className: "calc-key calc-key-value" }, "Value"),
      React.createElement("span", { className: "calc-key calc-key-in" }, "Money put in"),
      benchPath ? React.createElement("span", { className: "calc-key calc-key-bench" }, benchLabel + ", same plan") : null));
}

function CalcStat({ label, value, sub, tone }) {
  return React.createElement("div", { className: "calc-stat" },
    React.createElement("div", { className: "kv-label" }, label),
    React.createElement("div", { className: "calc-stat-val mono" + (tone ? " text-" + tone : "") }, value),
    sub ? React.createElement("div", { className: "calc-stat-sub" }, sub) : null);
}

// The share's long-run record, independent of the plan.
function CalcRecord({ analysis, benchAnalysis, benchLabel, ccy }) {
  if (!analysis) return null;
  const a = analysis, dv = a.dividends, dd = a.drawdown;
  const periods = [1, 3, 5, 10].filter(y => a.trailing[y]);
  const idx = y => (benchAnalysis && benchAnalysis.trailing[y]) ? benchAnalysis.trailing[y].tr : null;
  const holds = (r, label) => r ? React.createElement("div", { className: "calc-hold" },
    React.createElement("div", { className: "calc-hold-pct mono text-" + (r.pctPositive >= 0.5 ? 'up' : 'down') }, Math.round(r.pctPositive * 100) + '%'),
    React.createElement("div", { className: "calc-hold-lbl" }, "of " + label + " holds made money"),
    React.createElement("div", { className: "calc-hold-range mono" }, "worst " + calcPct(r.worstAnnual, 0, true) + (r.months > 12 ? ' a yr' : '') + " \u00b7 best " + calcPct(r.bestAnnual, 0, true) + (r.months > 12 ? ' a yr' : ''))) : null;
  const ddText = dd.troughDay
    ? (dd.recoveredDay ? 'Back at that high ' + Math.max(1, Math.round(dd.recoveryMonths)) + ' months after the low (' + calcMonthLabel(dd.recoveredDay.slice(0, 7)) + ')'
      : 'Not back at that high yet')
    : 'Never fell below a previous high';
  const divRows = [];
  if (dv.pays) {
    divRows.push(React.createElement(CalcStat, { key: 'y', label: "Dividend yield", value: calcPct(dv.yield, 2), sub: calcMoney(dv.annual, ccy, 2) + " a share a year" }));
    const g = dv.growth10 != null ? { v: dv.growth10, n: 10 } : dv.growth5 != null ? { v: dv.growth5, n: 5 } : null;
    divRows.push(React.createElement(CalcStat, { key: 'g', label: "Dividend growth", value: g ? calcPct(g.v, 1, true) : '\u2014', tone: g ? calcTone(g.v) : '',
      sub: g ? 'a year, over ' + g.n + ' years' + (g.n === 10 && dv.growth5 != null ? ' (5 yrs: ' + calcPct(dv.growth5, 1, true) + ')' : '') : 'not enough years to tell' }));
    const span = dv.years.length > 1 ? dv.years.length - 1 : 0;
    divRows.push(React.createElement(CalcStat, { key: 'r', label: "Raised / cut", value: dv.raises + ' / ' + dv.cuts,
      tone: dv.cuts === 0 && dv.raises > 0 ? 'up' : dv.cuts > dv.raises ? 'down' : '',
      sub: span ? 'of the last ' + span + ' years' + (dv.streak > 1 ? ' \u00b7 raised ' + dv.streak + ' years running' : '') : 'not enough years to tell' }));
    divRows.push(React.createElement(CalcStat, { key: 'p', label: "Paid", value: dv.freq === 12 ? 'Monthly' : dv.freq === 4 ? 'Quarterly' : dv.freq === 2 ? 'Twice a year' : dv.freq === 1 ? 'Yearly' : dv.freq + 'x a year',
      sub: 'last went ex ' + calcDayLabel(dv.lastPaid) }));
  }
  return React.createElement("div", { className: "card mb-4 calc-record" },
    React.createElement("div", { className: "calc-card-head" },
      React.createElement("div", { className: "eyebrow" }, "Long-term check"),
      React.createElement("div", { className: "calc-card-sub" }, "Prices since " + calcDayLabel(a.from) + ", dividends reinvested before tax")),
    React.createElement("div", { className: "calc-section-title" }, "Returns a year" + (benchAnalysis ? " vs " + benchLabel : "")),
    periods.length ? React.createElement("table", { className: "calc-table mono" },
      React.createElement("thead", null, React.createElement("tr", null,
        React.createElement("th", null, ""), React.createElement("th", null, "This share"),
        benchAnalysis ? React.createElement("th", null, benchLabel) : null,
        React.createElement("th", null, "Price only"))),
      React.createElement("tbody", null, periods.map(y => {
        const t = a.trailing[y], b = idx(y);
        return React.createElement("tr", { key: y },
          React.createElement("td", null, y + (y === 1 ? ' year' : ' years')),
          React.createElement("td", { className: "text-" + calcTone(t.tr) + (b != null && t.tr > b ? " calc-win" : "") }, calcPct(t.tr, 1, true)),
          benchAnalysis ? React.createElement("td", { className: "text-" + calcTone(b) }, calcPct(b, 1, true)) : null,
          React.createElement("td", { className: "text-dim" }, calcPct(t.price, 1, true)));
      }))) : React.createElement("div", { className: "calc-note" }, "Less than a year of prices so far."),
    (a.rolling.y1 || a.rolling.y5) ? React.createElement("div", { className: "calc-holds" }, holds(a.rolling.y1, '1-year'), holds(a.rolling.y5, '5-year')) : null,
    React.createElement("div", { className: "calc-section-title" }, "Risk"),
    React.createElement("div", { className: "calc-stats" },
      React.createElement(CalcStat, { label: "Worst fall", value: dd.troughDay ? calcPct(dd.maxPct, 1) : '0%', tone: dd.troughDay ? 'down' : '',
        sub: dd.troughDay ? calcMonthLabel(dd.peakDay.slice(0, 7)) + ' \u2192 ' + calcMonthLabel(dd.troughDay.slice(0, 7)) + '. ' + ddText : ddText }),
      React.createElement(CalcStat, { label: "Below its high now", value: calcPct(dd.currentPct, 1), tone: dd.currentPct < 0 ? 'down' : '',
        sub: dd.currentPct < 0 ? 'high was ' + calcDayLabel(dd.highDay) : 'at its high' }),
      React.createElement(CalcStat, { label: "Volatility", value: a.volatility != null ? calcPct(a.volatility, 0) : '\u2014',
        sub: a.volatility == null ? 'not enough months' : a.volatility < 0.15 ? 'a year \u00b7 calm' : a.volatility < 0.3 ? 'a year \u00b7 typical for a share' : 'a year \u00b7 a bumpy ride' }),
      React.createElement(CalcStat, { label: "Best / worst year",
        value: a.bestYear ? calcPct(a.bestYear.tr, 0, true) + ' / ' + calcPct(a.worstYear.tr, 0, true) : '\u2014',
        sub: a.bestYear ? a.bestYear.year + ' / ' + a.worstYear.year : 'no complete year yet' })),
    React.createElement("div", { className: "calc-section-title" }, "Dividends"),
    dv.pays ? React.createElement("div", { className: "calc-stats" }, divRows)
      : React.createElement("div", { className: "calc-note" }, "No dividends in the price history - the whole return is price growth."));
}

function CalcLog({ log, ccy, mode }) {
  const [open, setOpen] = useState(false);
  const { Icon } = window.PBApp;
  return React.createElement("div", { className: "calc-log" },
    React.createElement("button", { type: "button", className: "calc-log-toggle", onClick: () => setOpen(o => !o), "aria-expanded": open },
      "Every buy and dividend (" + log.length + ")",
      React.createElement(Icon, { name: "chevron", size: 14, className: "collapse-chevron" + (open ? " open" : "") })),
    open ? React.createElement("div", { className: "calc-log-list mono" }, log.map((e, i) => e.type === 'buy'
      ? React.createElement("div", { key: i, className: "calc-log-row" },
          React.createElement("span", { className: "calc-log-day" }, calcDayLabel(e.day)),
          React.createElement("span", { className: "calc-log-what" }, "Buy " + calcMoney(e.amount, ccy) + " at " + calcMoney(e.price, ccy, 2)),
          React.createElement("span", { className: "calc-log-sh" }, "+" + calcShares(e.shares)))
      : React.createElement("div", { key: i, className: "calc-log-row calc-log-div" },
          React.createElement("span", { className: "calc-log-day" }, calcDayLabel(e.day)),
          React.createElement("span", { className: "calc-log-what" }, "Dividend " + calcMoney(e.perShare, ccy, 2) + " \u00d7 " + calcShares(e.shares) + " = " + calcMoney(e.gross, ccy, 2)
            + (e.tax > 0 ? ", tax " + calcMoney(e.tax, ccy, 2) : '') + (mode === 'payout' ? ' (cash)' : '')),
          React.createElement("span", { className: "calc-log-sh" }, e.added > 0 ? "+" + calcShares(e.added) : "")))) : null);
}

function CalcSaved({ saved, activeId, onLoad, onRemove }) {
  const { Icon } = window.PBApp;
  const [confirm, setConfirm] = useState(null);
  useEffect(() => {
    if (!confirm) return undefined;
    const t = setTimeout(() => setConfirm(null), 3500);
    return () => clearTimeout(t);
  }, [confirm]);
  if (!saved.length) return null;
  return React.createElement("div", { className: "card mb-4 calc-saved" },
    React.createElement("div", { className: "eyebrow" }, "Saved calculations"),
    React.createElement("div", { className: "calc-saved-list" }, saved.map(e => {
      const p = e.plan || {}, s = e.summary || {};
      const ccy = s.currency || PBCore.marketCurrency(e.market);
      return React.createElement("div", { key: e.id, className: "calc-saved-row" + (e.id === activeId ? " active" : "") },
        React.createElement("button", { type: "button", className: "calc-saved-main", onClick: () => onLoad(e) },
          React.createElement(LogoMark, { ticker: e.ticker, market: e.market, name: e.name }),
          React.createElement("span", { className: "calc-saved-text" },
            React.createElement("span", { className: "calc-saved-tkr" }, e.ticker, React.createElement("span", { className: "market-badge" }, e.market)),
            React.createElement("span", { className: "calc-saved-plan" },
              calcMoney(p.amount, ccy) + "/mo \u00b7 " + calcPeriodLabel(p.startMonth, p.endMonth)
              + (p.divMode !== 'reinvest' ? " \u00b7 " + calcModeLabel(p.divMode) : ''))),
          s.total != null ? React.createElement("span", { className: "calc-saved-fig mono" },
            React.createElement("span", null, calcMoney(s.total, ccy)),
            React.createElement("span", { className: "calc-saved-pct text-" + calcTone(s.gainPct) }, calcPct(s.gainPct, 0, true))) : null),
        confirm === e.id
          ? React.createElement("button", { type: "button", className: "btn btn-danger btn-xs calc-saved-del", onClick: () => { setConfirm(null); onRemove(e.id); } }, "Delete")
          : React.createElement("button", { type: "button", className: "calc-saved-x", "aria-label": "Delete saved calculation", onClick: () => setConfirm(e.id) },
              React.createElement(Icon, { name: "trash", size: 14 })));
    })));
}

// Under an amount box: how the typed number was understood, only when it could be
// taken another way (PBCore.amountInputHint). "1,500" is read as 1,500, and one tap
// makes it 1.500 for someone whose keypad only has a comma.
function AmountHint({ value, onUse }) {
  const h = PBCore.amountInputHint(value);
  if (!h) return null;
  return React.createElement("div", { className: "amount-hint", role: "status" },
    "Read as ", React.createElement("span", { className: "mono" }, h.value.toLocaleString('en-US', { maximumFractionDigits: 8 })),
    h.alt ? React.createElement("button", { type: "button", className: "amount-hint-use", onClick: () => onUse(h.alt) },
      "Use " + h.alt + " instead") : null);
}

function CalculatorView({ onOpenDetail }) {
  const { Icon, prettyName, useStockSearch, sanitizeDecimalInput, uid } = window.PBApp;
  const nowMs = Date.now();
  const thisYear = new Date(nowMs).getFullYear();
  const nowYm = thisYear + '-' + String(new Date(nowMs).getMonth() + 1).padStart(2, '0');
  const [stock, setStockRaw] = useState(CALC_MEMORY.stock);
  const [form, setFormRaw] = useState(CALC_MEMORY.form || calcDefaultForm(nowMs));
  const [query, setQuery] = useState('');
  const [picking, setPicking] = useState(!CALC_MEMORY.stock);
  const [data, setDataRaw] = useState(CALC_MEMORY.data);
  const [reload, setReload] = useState(0);
  const [more, setMore] = useState(false);
  const [flash, setFlash] = useState(null);
  const [activeId, setActiveIdRaw] = useState(CALC_MEMORY.activeId);
  const setStock = v => { CALC_MEMORY.stock = v; setStockRaw(v); };
  const setForm = fn => setFormRaw(prev => { const next = typeof fn === 'function' ? fn(prev) : fn; CALC_MEMORY.form = next; return next; });
  const setData = fn => setDataRaw(prev => { const next = typeof fn === 'function' ? fn(prev) : fn; CALC_MEMORY.data = next; return next; });
  const setActiveId = v => { CALC_MEMORY.activeId = v; setActiveIdRaw(v); };
  // Saved list: the durable collection, or session-only scratch in Preview mode
  // (Preview must never show or touch the real list - TFSABalancer's pattern).
  const previewMode = PBStore.useSetting('previewMode');
  const stored = PBStore.useCollection('backtests');
  const [demoSaved, setDemoSaved] = useState([]);
  const saved = previewMode ? demoSaved : (Array.isArray(stored) ? stored : []);
  const setSaved = fn => (previewMode ? setDemoSaved(fn) : PBStore.setCollection('backtests', fn));

  const search = useStockSearch(picking ? query : '');
  const fromDay = calcFetchFrom(form.startMonth, nowMs);
  const key = stock ? stock.market + ':' + stock.ticker + '|' + fromDay : null;
  useEffect(() => {
    if (!stock) return undefined;
    if (data && data.key === key && data.series && (data.bench || !data.benchInfo || data.benchDone) && !reload) return undefined;
    let live = true;
    const benchInfo = PBCore.backtestBenchmark(stock.ticker, stock.market);
    setData(prev => (prev && prev.key === key && prev.series ? Object.assign({}, prev, { loading: false })
      : { key, series: null, bench: null, benchInfo, loading: true, error: false, benchDone: !benchInfo }));
    PBData.fetchBacktestSeries(stock.ticker, stock.market, fromDay).then(series => {
      if (!live) return;
      setData(prev => (prev && prev.key === key ? Object.assign({}, prev, { series, loading: false, error: !series }) : prev));
    }, () => { if (live) setData(prev => (prev && prev.key === key ? Object.assign({}, prev, { loading: false, error: true }) : prev)); });
    if (benchInfo) {
      PBData.fetchBacktestSeries(benchInfo.ticker, benchInfo.market, fromDay).then(bench => {
        if (!live) return;
        setData(prev => (prev && prev.key === key ? Object.assign({}, prev, { bench, benchDone: true }) : prev));
      }, () => { if (live) setData(prev => (prev && prev.key === key ? Object.assign({}, prev, { benchDone: true }) : prev)); });
    }
    return () => { live = false; };
  }, [key, reload]);

  const cur = data && data.key === key ? data : null;
  const series = cur && cur.series;
  const bench = cur && cur.bench;
  const benchInfo = cur ? cur.benchInfo : null;
  const plan = useMemo(() => (stock ? calcPlanFromForm(form, stock.market) : null), [form, stock && stock.market]);
  const planKey = plan ? JSON.stringify(plan) : '';
  const result = useMemo(() => (series && plan ? PBCore.simulateBacktest(series, plan, { market: stock.market }) : null), [series, planKey]);
  // The index fund gets the same money in the same months, valued on the same
  // day. It pays cash distributions, so a scrip plan compares against reinvest.
  const benchUsable = !!(bench && series && bench.currency === series.currency);
  const benchResult = useMemo(() => {
    if (!result || !result.ok || !benchUsable) return null;
    const bp = Object.assign({}, plan, { divMode: plan.divMode === 'scrip' ? 'reinvest' : plan.divMode });
    const r = PBCore.simulateBacktest(bench, bp, { market: stock.market, onlyMonths: new Set(result.buyMonths), endDay: result.lastDay });
    return r && r.ok ? r : null;
  }, [result, bench, benchUsable]);
  const analysis = useMemo(() => (series ? PBCore.analyzeBacktestSeries(series) : null), [series]);
  const benchAnalysis = useMemo(() => (benchUsable ? PBCore.analyzeBacktestSeries(bench) : null), [bench, benchUsable]);

  // A loaded saved calculation keeps its summary current; editing the inputs
  // away from it simply detaches it.
  useEffect(() => {
    if (!activeId || !result || !result.ok || !stock) return;
    const e = saved.find(x => x.id === activeId);
    if (!e) return;
    if (calcSig(e.ticker, e.market, e.plan) !== calcSig(stock.ticker, stock.market, result.plan)) { setActiveId(null); return; }
    const s = calcSummary(result);
    if (e.summary && e.summary.asOf === s.asOf && Math.abs((e.summary.total || 0) - s.total) < 0.01) return;
    setSaved(prev => (Array.isArray(prev) ? prev : []).map(x => (x.id === e.id ? Object.assign({}, x, { summary: s }) : x)));
  }, [result, activeId]);
  useEffect(() => {
    if (!flash) return undefined;
    const t = setTimeout(() => setFlash(null), 2200);
    return () => clearTimeout(t);
  }, [flash]);

  const pickStock = s => {
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (_e) {}
    if (search.pick) search.pick(s);
    const next = { ticker: s.ticker, market: s.market, name: s.name || null };
    setStock(next);
    setPicking(false);
    setQuery('');
    setActiveId(null);
    setForm(f => Object.assign({}, f, { taxPct: String(PBCore.backtestDefaultTaxPct(s.market)) }));
  };
  const loadSaved = e => {
    setStock({ ticker: e.ticker, market: e.market, name: e.name || null });
    setForm(calcFormFromPlan(e.plan || {}));
    setPicking(false);
    setQuery('');
    setActiveId(e.id);
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_e) {}
  };
  const removeSaved = id => {
    setSaved(prev => (Array.isArray(prev) ? prev : []).filter(x => x.id !== id));
    if (id === activeId) setActiveId(null);
  };
  const save = () => {
    if (!stock || !result || !result.ok) return;
    const sig = calcSig(stock.ticker, stock.market, result.plan);
    const existing = saved.find(x => calcSig(x.ticker, x.market, x.plan) === sig);
    const entry = {
      id: existing ? existing.id : (typeof uid === 'function' ? uid() : 'bt' + Date.now().toString(36)),
      ticker: stock.ticker, market: stock.market, name: stock.name || (series && series.name) || null,
      plan: result.plan, savedAt: new Date().toISOString(), summary: calcSummary(result)
    };
    setSaved(prev => [entry].concat((Array.isArray(prev) ? prev : []).filter(x => x.id !== entry.id)).slice(0, CALC_SAVED_MAX));
    setActiveId(entry.id);
    setFlash(existing ? 'Updated' : 'Saved');
  };
  const set = (k, v) => setForm(f => Object.assign({}, f, { [k]: v }));
  const savedNow = !!(stock && result && result.ok
    && saved.some(x => calcSig(x.ticker, x.market, x.plan) === calcSig(stock.ticker, stock.market, result.plan)));
  const ccy = (series && series.currency) || (stock ? PBCore.marketCurrency(stock.market) : 'ZAR');
  const sym = calcSym(ccy);
  const name = stock ? (stock.name || (series && series.name) || '') : '';

  // ── pieces ──
  const years = [];
  for (let y = thisYear; y >= 1985; y--) years.push(y);
  const monthPicker = (label, value, onChange, disabled) => React.createElement("div", { className: "calc-field" },
    React.createElement("label", { className: "kv-label" }, label),
    React.createElement("div", { className: "calc-month" },
      React.createElement("select", { value: value ? +value.slice(5, 7) : 1, disabled, "aria-label": label + " month",
        onChange: e => onChange((value ? value.slice(0, 4) : String(thisYear)) + '-' + String(e.target.value).padStart(2, '0')) },
        CHART_MONTHS.map((m, i) => React.createElement("option", { key: m, value: i + 1 }, m))),
      React.createElement("select", { value: value ? +value.slice(0, 4) : thisYear, disabled, "aria-label": label + " year",
        onChange: e => onChange(e.target.value + '-' + (value ? value.slice(5, 7) : '01')) },
        years.map(y => React.createElement("option", { key: y, value: y }, y)))));
  const money = (label, k, placeholder) => React.createElement("div", { className: "calc-field" },
    React.createElement("label", { className: "kv-label" }, label),
    React.createElement("div", { className: "calc-input-wrap" },
      React.createElement("span", { className: "calc-input-pre mono" }, sym.trim()),
      React.createElement("input", { type: "text", inputMode: "decimal", value: form[k], placeholder: placeholder || '0',
        "aria-label": label, onChange: e => set(k, PBCore.cleanAmountInput(e.target.value)) })),
    React.createElement(AmountHint, { value: form[k], onUse: v => set(k, v) }));
  const pctField = (label, k, disabled, hint) => React.createElement("div", { className: "calc-field" },
    React.createElement("label", { className: "kv-label" }, label),
    React.createElement("div", { className: "calc-input-wrap" + (disabled ? " disabled" : "") },
      React.createElement("input", { type: "text", inputMode: "decimal", value: disabled ? '0' : form[k], disabled, placeholder: '0',
        "aria-label": label, onChange: e => set(k, sanitizeDecimalInput(e.target.value)) }),
      React.createElement("span", { className: "calc-input-post mono" }, "%")),
    hint ? React.createElement("div", { className: "calc-hint" }, hint) : null);

  const searchBlock = React.createElement("div", { className: "calc-search" },
    React.createElement("div", { className: "calc-input-wrap" },
      React.createElement("span", { className: "calc-input-pre" }, React.createElement(Icon, { name: "search", size: 15 })),
      React.createElement("input", { type: "search", value: query, placeholder: "Search any share, e.g. Naspers or AAPL", autoFocus: !!stock,
        "aria-label": "Search for a share", onChange: e => setQuery(e.target.value),
        onKeyDown: e => { if (e.key === 'Enter') { const first = search.results[0] || search.exact; if (first) pickStock(first); } } }),
      stock ? React.createElement("button", { type: "button", className: "calc-input-post calc-cancel", onClick: () => { setPicking(false); setQuery(''); } }, "Cancel") : null),
    query.trim().length > 0 ? React.createElement("div", { className: "wl-results-list calc-results" },
      search.results.map(s => React.createElement("button", { key: s.market + ':' + s.ticker, type: "button", className: "wl-result", onClick: () => pickStock(s) },
        React.createElement(LogoMark, { ticker: s.ticker, market: s.market, name: s.name }),
        React.createElement("span", { className: "wl-result-text" },
          React.createElement("span", { className: "wl-result-tkr" }, s.ticker),
          s.name ? React.createElement("span", { className: "wl-result-name" }, prettyName(s.name)) : null),
        React.createElement("span", { className: "market-badge" }, s.market),
        React.createElement(Icon, { name: "chevron", size: 14, className: "wl-result-go" }))),
      search.exact ? React.createElement("button", { key: 'exact', type: "button", className: "wl-result wl-result-exact", onClick: () => pickStock(search.exact) },
        React.createElement(LogoMark, { ticker: search.exact.ticker, market: search.exact.market, name: search.exact.name }),
        React.createElement("span", { className: "wl-result-text" },
          React.createElement("span", { className: "wl-result-tkr" }, search.exact.ticker),
          React.createElement("span", { className: "wl-result-name" }, "Use this exact symbol")),
        React.createElement("span", { className: "market-badge" }, search.exact.market)) : null,
      search.loading ? React.createElement("div", { className: "wl-results-note calc-results-note" }, waiting('search')) : null,
      !search.loading && !search.results.length && !search.exact ? React.createElement("div", { className: "wl-results-note calc-results-note" }, "No shares found. Try the company name or the exact symbol.") : null) : null);

  const stockHead = stock ? React.createElement("div", { className: "calc-stock" },
    React.createElement(LogoMark, { ticker: stock.ticker, market: stock.market, name: name }),
    React.createElement("button", { type: "button", className: "calc-stock-text", onClick: () => onOpenDetail && onOpenDetail(stock.ticker, stock.market), title: "Open the stock card" },
      React.createElement("span", { className: "calc-stock-tkr" }, stock.ticker, React.createElement("span", { className: "market-badge" }, stock.market)),
      name ? React.createElement("span", { className: "calc-stock-name" }, prettyName(name)) : null),
    React.createElement("button", { type: "button", className: "btn btn-secondary btn-sm", onClick: () => { setPicking(true); setQuery(''); } }, "Change")) : null;

  const scrip = form.divMode === 'scrip';
  const planCard = React.createElement("div", { className: "card mb-4 calc-plan" },
    React.createElement("div", { className: "eyebrow" }, "Investment calculator"),
    picking || !stock ? searchBlock : stockHead,
    stock && !picking ? React.createElement("div", { className: "calc-form" },
      money("Each month", 'amount', '1000'),
      React.createElement("div", { className: "calc-row2" },
        monthPicker("From", form.startMonth, v => set('startMonth', v)),
        monthPicker("To", form.untilNow ? nowYm : form.endMonth, v => set('endMonth', v), form.untilNow)),
      React.createElement("label", { className: "calc-check" + (form.untilNow ? " on" : "") },
        React.createElement("input", { type: "checkbox", className: "calc-check-input", checked: !!form.untilNow, onChange: e => {
          const on = e.target.checked;
          setForm(f => Object.assign({}, f, { untilNow: on, endMonth: f.endMonth || nowYm }));
        } }),
        React.createElement("span", { className: "calc-check-track", "aria-hidden": "true" }, React.createElement("span", { className: "calc-check-thumb" })),
        React.createElement("span", null, "Keep investing until now")),
      React.createElement("div", { className: "calc-field" },
        React.createElement("label", { className: "kv-label" }, "Dividends"),
        React.createElement("div", { className: "toggle-group calc-modes", role: "group", "aria-label": "Dividends" },
          [['reinvest', 'Reinvest'], ['scrip', 'Scrip'], ['payout', 'Pay out']].map(([k, l]) => React.createElement("button", {
            key: k, type: "button", className: "toggle-opt" + (form.divMode === k ? " active" : ""), "aria-pressed": form.divMode === k, onClick: () => set('divMode', k) }, l))),
        React.createElement("div", { className: "calc-hint" }, form.divMode === 'reinvest' ? 'Each dividend, after tax, buys more shares.'
          : scrip ? 'Shares instead of cash (a scrip / capitalisation issue): the full dividend, no dividends tax.'
          : 'Dividends are kept as cash, after tax.')),
      pctField("Dividend tax", 'taxPct', scrip, scrip ? 'Scrip shares carry no dividends tax.' : 'Defaults: JSE 20%, US 15% (W-8BEN), TFSA 0%.'),
      React.createElement("button", { type: "button", className: "calc-more-toggle", onClick: () => setMore(m => !m), "aria-expanded": more },
        more ? "Fewer options" : "More options",
        React.createElement(Icon, { name: "chevron", size: 14, className: "collapse-chevron" + (more ? " open" : "") })),
      more ? React.createElement("div", { className: "calc-more" },
        money("Starting amount", 'initial', '0'),
        React.createElement("div", { className: "calc-row2" },
          React.createElement("div", { className: "calc-field" },
            React.createElement("label", { className: "kv-label" }, "Buy on day"),
            React.createElement("select", { value: form.buyDay, "aria-label": "Buy on day of the month", onChange: e => set('buyDay', +e.target.value) },
              Array.from({ length: 28 }, (_, i) => React.createElement("option", { key: i + 1, value: i + 1 }, i + 1)))),
          pctField("Costs per buy", 'feePct', false, null)),
        React.createElement("div", { className: "calc-hint" }, "A buy day on a weekend or holiday buys on the next trading day. Costs come off every buy and reinvestment.")) : null) : null);

  // ── results ──
  let body = null;
  if (stock && !picking) {
    if (!cur || (cur.loading && !series)) {
      body = React.createElement("div", { className: "card mb-4 calc-loading" }, waiting('calc', 'lg'));
    } else if (cur.error || !series) {
      body = React.createElement("div", { className: "card mb-4 calc-error" },
        React.createElement("div", null, "Couldn't load " + stock.ticker + "'s price history. Check the connection, or the symbol, and try again."),
        React.createElement("button", { type: "button", className: "btn btn-secondary btn-sm", onClick: () => setReload(n => n + 1) }, "Try again"));
    } else if (result && !result.ok) {
      body = React.createElement("div", { className: "card mb-4 calc-error" }, calcErrorText(result, prettyName(name) || stock.ticker));
    } else if (result && result.ok) {
      const r = result;
      const q = series.quality || {};
      const cleaned = [];
      if (q.droppedBars) cleaned.push(q.droppedBars + ' bad price' + (q.droppedBars > 1 ? 's' : ''));
      if (q.duplicateDividends) cleaned.push(q.duplicateDividends + ' duplicate dividend' + (q.duplicateDividends > 1 ? 's' : ''));
      if (q.suspectDividends) cleaned.push(q.suspectDividends + ' impossible dividend' + (q.suspectDividends > 1 ? 's' : ''));
      if (q.repairedSplits) cleaned.push(q.repairedSplits + ' unadjusted split' + (q.repairedSplits > 1 ? 's' : ''));
      const gainTone = calcTone(r.gain);
      const yrs = r.years;
      const benchDiff = benchResult ? r.total - benchResult.total : null;
      const lumpDiff = r.lumpSum.total - r.total;
      const span = calcMonthLabel(r.buyMonths[0]) + (r.buys > 1 ? ' \u2013 ' + calcMonthLabel(r.buyMonths[r.buyMonths.length - 1]) : '');
      body = React.createElement(React.Fragment, null,
        React.createElement("div", { className: "card mb-4 calc-result" },
          React.createElement("div", { className: "calc-card-head" },
            React.createElement("div", { className: "eyebrow" }, "If you had invested"),
            React.createElement("div", { className: "calc-card-sub" }, calcMoney(r.plan.amount, ccy) + " a month, " + span + " (" + r.buys + " buy" + (r.buys > 1 ? "s" : "") + ")"
              + (r.plan.initial > 0 ? ", plus " + calcMoney(r.plan.initial, ccy) + " to start" : ""))),
          React.createElement("div", { className: "calc-headline" },
            React.createElement("div", { className: "calc-hl-col" },
              React.createElement("div", { className: "kv-label" }, "Put in"),
              React.createElement("div", { className: "calc-hl-in mono" }, calcMoney(r.invested, ccy))),
            React.createElement("div", { className: "calc-hl-arrow", "aria-hidden": "true" }, "\u2192"),
            React.createElement("div", { className: "calc-hl-col" },
              React.createElement("div", { className: "kv-label" }, "Worth on " + calcDayLabel(r.lastDay)),
              React.createElement("div", { className: "calc-hl-total mono" }, calcMoney(r.total, ccy)))),
          React.createElement("div", { className: "calc-gain" },
            React.createElement("span", { className: "calc-gain-amt mono text-" + gainTone }, calcSigned(r.gain, ccy)),
            React.createElement("span", { className: "calc-gain-pct mono " + gainTone }, calcPct(r.gainPct, 1, true)),
            r.annualReturn != null && yrs >= 1 ? React.createElement("span", { className: "calc-gain-ann" },
              React.createElement("span", { className: "mono text-" + calcTone(r.annualReturn) }, calcPct(r.annualReturn, 1, true)), " a year") : null),
          React.createElement(CalcGrowthChart, { timeline: r.timeline, bench: benchResult ? benchResult.timeline : null, ccy, benchLabel: benchInfo ? benchInfo.label : '' }),
          React.createElement("div", { className: "calc-stats" },
            React.createElement(CalcStat, { label: "Shares held", value: calcShares(r.shares), sub: "at " + calcMoney(r.lastClose, ccy, 2) + " each" }),
            React.createElement(CalcStat, { label: "Average buy price", value: calcMoney(r.avgPrice, ccy, 2),
              sub: 'across your ' + r.buys + ' buy' + (r.buys > 1 ? 's' : '') + (r.costs > 0 ? ' \u00b7 costs ' + calcMoney(r.costs, ccy, 2) : '') }),
            React.createElement(CalcStat, { label: "Dividends received", value: calcMoney(r.dividends.gross, ccy, 2),
              sub: r.dividends.count ? (r.dividends.count + ' payment' + (r.dividends.count > 1 ? 's' : '') + (r.plan.divMode === 'payout' ? ' \u00b7 ' + calcMoney(r.dividends.paidOut, ccy, 2) + ' cash after tax' : ' \u00b7 ' + calcMoney(r.dividends.reinvested, ccy, 2) + ' reinvested')) : 'none in this period' }),
            React.createElement(CalcStat, { label: "Dividend tax", value: calcMoney(r.dividends.tax, ccy, 2), sub: scrip ? 'scrip: none' : r.plan.taxPct + '% of each dividend' }),
            React.createElement(CalcStat, { label: "Dividends a year now", value: calcMoney(r.income.annual, ccy, 2), sub: r.income.yieldOnCost != null && r.income.annual > 0 ? calcPct(r.income.yieldOnCost, 1) + ' of what you put in' : 'no dividend' }),
            r.plan.divMode === 'payout' ? React.createElement(CalcStat, { label: "Cash from dividends", value: calcMoney(r.cash, ccy, 2), sub: 'included in the total' }) : null),
          React.createElement("div", { className: "calc-section-title" }, "Compared with"),
          React.createElement("div", { className: "calc-compare" },
            React.createElement("div", { className: "calc-cmp-row" },
              React.createElement("div", { className: "calc-cmp-text" },
                React.createElement("div", { className: "calc-cmp-title" }, "All " + calcMoney(r.invested, ccy) + " on day one"),
                React.createElement("div", { className: "calc-cmp-sub" }, "Lump sum on " + calcDayLabel(r.lumpSum.day))),
              React.createElement("div", { className: "calc-cmp-fig mono" },
                React.createElement("div", null, calcMoney(r.lumpSum.total, ccy)),
                React.createElement("div", { className: "calc-cmp-diff text-" + calcTone(lumpDiff) }, calcSigned(lumpDiff, ccy)))),
            benchResult ? React.createElement("div", { className: "calc-cmp-row" },
              React.createElement("div", { className: "calc-cmp-text" },
                React.createElement("div", { className: "calc-cmp-title" }, benchInfo.label + ", same plan"),
                React.createElement("div", { className: "calc-cmp-sub" }, benchDiff >= 0 ? "This share beat the index by " + calcMoney(benchDiff, ccy) : "The index beat this share by " + calcMoney(-benchDiff, ccy))),
              React.createElement("div", { className: "calc-cmp-fig mono" },
                React.createElement("div", null, calcMoney(benchResult.total, ccy)),
                React.createElement("div", { className: "calc-cmp-diff text-" + calcTone(benchResult.total - r.total) }, calcSigned(benchResult.total - r.total, ccy))))
              : React.createElement("div", { className: "calc-cmp-row calc-cmp-none" },
                  React.createElement("div", { className: "calc-cmp-sub" }, !benchInfo ? "This is the index fund itself." : (cur && !cur.benchDone) ? waiting("Getting the " + benchInfo.label + " to compare with\u2026") : "No index comparison available for this share."))),
          React.createElement("div", { className: "calc-notes" },
            r.splits.map(s => React.createElement("div", { key: s.day, className: "calc-note" }, "Includes the " + calcSplitLabel(s) + " on " + calcDayLabel(s.day) + ": share counts are in today's shares.")),
            r.skipped ? React.createElement("div", { className: "calc-note" }, r.skipped + " month" + (r.skipped > 1 ? "s" : "") + " skipped: no prices before " + calcDayLabel(series.bars[0].day) + ".") : null,
            cleaned.length ? React.createElement("div", { className: "calc-note" }, "Yahoo data cleaned: removed " + cleaned.join(', ') + ".") : null,
            React.createElement("div", { className: "calc-note" }, "Buys at the close on the first trading day on or after day " + r.plan.buyDay
              + "; dividends count only for shares held before the ex-date" + (r.plan.divMode === 'payout' ? '.' : ' and are reinvested at that day\'s close.'))),
          React.createElement("div", { className: "calc-actions" },
            React.createElement("button", { type: "button", className: "btn btn-primary btn-sm", onClick: save },
              React.createElement(Icon, { name: flash || savedNow ? "check" : "star", size: 14 }), flash || (savedNow ? "Saved" : "Save calculation"))),
          React.createElement(CalcLog, { log: r.log, ccy, mode: r.plan.divMode })),
        React.createElement(CalcRecord, { analysis, benchAnalysis, benchLabel: benchInfo ? benchInfo.label : '', ccy }),
        React.createElement("div", { className: "calc-disclaimer" }, "Past performance is history, not a forecast. Prices and dividends from Yahoo Finance."));
    }
  }
  const intro = !stock && !saved.length ? React.createElement("div", { className: "calc-intro" },
    "See what a monthly investment in any share would be worth today, with dividends reinvested, taken as scrip or paid out, and how it compares with the index.") : null;
  return React.createElement("div", { className: "calc-view" },
    React.createElement(CalcSaved, { saved, activeId, onLoad: loadSaved, onRemove: removeSaved }),
    planCard,
    intro,
    body);
}

  window.PBViews = window.PBViews || {};
  window.PBViews.HotTopicsView = HotTopicsView;
  window.PBViews.MarketRotationView = MarketRotationView;
  window.PBViews.HeatmapView = HeatmapView;
  window.PBViews.DashboardView = DashboardView;
  window.PBViews.SplitNotice = SplitNotice;
  window.PBViews.CurrentView = CurrentView;
  window.PBViews.HoldingRow = HoldingRow;
  window.PBViews.HoldingsListHead = HoldingsListHead;
  window.PBViews.WatchlistView = WatchlistView;
  window.PBViews.TFSAView = TFSAView;
  window.PBViews.PortfolioPieChart = PortfolioPieChart;
  window.PBViews.SectorHoldingsPopup = SectorHoldingsPopup;
  window.PBViews.CalculatorView = CalculatorView;
  window.PBViews.AmountHint = AmountHint;
  window.PBViews.LoadMark = LoadMark;
  window.PBViews.PriceWait = PriceWait;
  window.PBViews.waiting = waiting;
  window.PBViews.busyLabel = busyLabel;
  window.PBViews.useGraphTouch = useGraphTouch;
  window.PBViews.switchRow = switchRow;
  window.PBViews.linkRow = linkRow;
  window.PBViews.useRecords = useRecords;
  window.PBViews.RecordRows = RecordRows;
  window.PBViews.resetCalculatorMemory = () => { CALC_MEMORY.stock = null; CALC_MEMORY.form = null; CALC_MEMORY.data = null; CALC_MEMORY.activeId = null; };
})();
