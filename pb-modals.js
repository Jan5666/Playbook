// pb-modals.js - extracted modal-component bucket (Phase 4). Browser-only classic script.
// Registers window.PBModals.<Modal> and reads shared app.js primitives from window.PBApp
// at render time (bridge). data.js/PBStore globals are read directly, not via the bridge.
(function () {
  const { useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo } = React; // UMD global
  const parseDecimal = PBCore.parseDecimal; // PBCore global (loaded before this script)
  const cleanAmountInput = PBCore.cleanAmountInput; // PBCore global (typed amounts keep their commas)
  // "Read as 1,500 / Use 1.500 instead" under an amount box. Lives in pb-views (loaded first).
  const amountHint = (value, onUse) => React.createElement(window.PBViews.AmountHint, { value, onUse });
  // What a wait looks like (pb-views.js): waiting(say, 'lg'?) in a page, busyLabel(text) in a button,
  // busyMark(label) in a button too narrow for words.
  const waiting = (say, size) => window.PBViews.waiting(say, size);
  const busyLabel = text => window.PBViews.busyLabel(text);
  const busyMark = label => React.createElement(window.PBViews.LoadMark, { label });
  const CURRENCY_SYMBOLS = PBContent.CURRENCY_SYMBOLS; // PBContent global (loaded before this script)
  const priceKey = PBCore.priceKey; // PBCore global
  const marketCurrency = PBCore.marketCurrency; // PBCore global
  const convertCcy = PBCore.convertCcy; // PBCore global
  const valuePositionInCostCcy = PBCore.valuePositionInCostCcy; // PBCore global (money helper - stays in PBCore)
  const positionCostCcy = PBCore.positionCostCcy; // PBCore global (money helper)
  const INDICATOR_INFO = PBContent.INDICATOR_INFO; // PBContent global
  const fetchQuote = PBData.fetchQuote; // PBData global (browser-only; loaded before this script)
  const isUnitTrustId = PBData.isUnitTrustId; // PBData global
  const fetchViaProxies = PBData.fetchViaProxies; // PBData global (CORS proxy fetch — used by fetchSectorTrend)
  const MARKET_CURRENCY = PBCore.MARKET_CURRENCY; // PBCore global
  const sameUnderlyingExchange = PBCore.sameUnderlyingExchange; // PBCore global (JSE === TFSA venue)
  const quoteSessionState = PBCore.quoteSessionState; // PBCore global (price-feed diagnostics)
  const quoteTradedToday = PBCore.quoteTradedToday; // PBCore global (price-feed diagnostics)
  const regularSessionStartedToday = PBCore.regularSessionStartedToday; // PBCore global (price-feed diagnostics)
  const marketDayKey = PBCore.marketDayKey; // PBCore global (price-feed diagnostics)
  const yahooSymbol = PBCore.yahooSymbol; // PBCore global (price-feed diagnostics)
  const fmtAgo = PBCore.fmtAgo; // PBCore global (price-feed diagnostics)
  const DISPLAY_CURRENCIES = PBContent.DISPLAY_CURRENCIES; // PBContent global
  const APP_THEMES = PBContent.APP_THEMES, appTheme = PBContent.appTheme; // PBContent global
  const MARKETS = PBContent.MARKETS; // PBContent global
  const RIBBON_CATALOG = PBContent.RIBBON_CATALOG; // PBContent global
  const SECTOR_ETF = PBContent.SECTOR_ETF; // PBContent global (sector -> SPDR ETF map)
  const SECTOR_TREND_WINDOWS = PBContent.SECTOR_TREND_WINDOWS; // PBContent global
  const parseHoldingsFromText = PBImport.parseHoldingsFromText; // PBImport global (loaded before this script)
  const rankImportCandidates = PBImport.rankImportCandidates; // PBImport global
  const buildImportAttempts = PBImport.buildImportAttempts; // PBImport global
  const companyNameScore = PBImport.companyNameScore; // PBImport global
  const looksLikeTickerToken = PBImport.looksLikeTickerToken; // PBImport global
  const normaliseCompanyName = PBImport.normaliseCompanyName; // PBImport global
  const parseEasyEquitiesScreenshot = PBImport.parseEasyEquitiesScreenshot; // PBImport global
  const dedupeEeHoldings = PBImport.dedupeEeHoldings; // PBImport global
// fetchSectorTrend + SECTOR_TREND_CACHE - sector-ETF trend reader. Moved verbatim
// from app.js (Phase 4 inc 35); its only consumer is SectorDetailModal (this bucket,
// zero pb-views / zero root-App callers). Impure (Yahoo via fetchViaProxies) but
// app-state-uncoupled — reads PBContent/PBData globals (IIFE-read above) + its own
// module-private cache, so no lead read is needed.
// Each GICS-style sector maps to the SPDR sector ETF that tracks it. We treat
// the ETF's own price history as a proxy for "the size / health of the sector"
// over time — it's a clean, liquid, well-known instrument per sector and lets us
// show multi-horizon trend without needing a sector-market-cap time series.
const SECTOR_TREND_CACHE = {};
async function fetchSectorTrend(sectorName) {
  const map = SECTOR_ETF[sectorName];
  if (!map) return { unsupported: true };
  const cached = SECTOR_TREND_CACHE[map.etf];
  if (cached && Date.now() - cached.fetchedAt < 6 * 3600 * 1000) return cached;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${map.etf}?interval=1d&range=5y`;
  const text = await fetchViaProxies(url, { timeoutMs: 9000 });
  if (!text) return null;
  let result;
  try { result = JSON.parse(text)?.chart?.result?.[0]; } catch (_e) { return null; }
  const ts = result?.timestamp;
  const closes = result?.indicators?.quote?.[0]?.close;
  if (!Array.isArray(ts) || !Array.isArray(closes)) return null;
  const bars = [];
  for (let i = 0; i < ts.length; i++) {
    const c = closes[i];
    if (typeof c === 'number' && isFinite(c) && c > 0) bars.push({ t: ts[i] * 1000, p: c });
  }
  if (bars.length < 2) return null;
  const latest = bars[bars.length - 1].p;
  const now = bars[bars.length - 1].t;
  const closeAtOrBefore = (targetMs) => {
    for (let i = bars.length - 1; i >= 0; i--) { if (bars[i].t <= targetMs) return bars[i].p; }
    return null;
  };
  const trends = SECTOR_TREND_WINDOWS.map(w => {
    const past = closeAtOrBefore(now - w.days * 86400000);
    const pct = past && past > 0 ? (latest - past) / past * 100 : null;
    return { key: w.key, pct };
  });
  const entry = { etf: map.etf, name: map.name, trends, fetchedAt: Date.now() };
  SECTOR_TREND_CACHE[map.etf] = entry;
  return entry;
}
// useSwipeDownToClose - iOS-sheet swipe-to-dismiss hook. Moved verbatim from app.js
// (Phase 4 inc 34); used here and, through window.PBModals, by pb-views' Sheet. Native useRef/useEffect already IIFE-read above; no lead read.
function useSwipeDownToClose(panelRef, onClose, enabled = true) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    // When disabled (e.g. the import review stage), attach nothing at all so a
    // normal content scroll can never be mistaken for a swipe-to-dismiss.
    if (enabled === false) return undefined;
    const panel = panelRef.current;
    if (!panel) return;
    const isMobileLayout = () => window.matchMedia('(max-width: 639px)').matches;
    const getBackdrop = () => panel.parentElement && panel.parentElement.querySelector('.modal-backdrop');
    // iOS-sheet easing — quick, decelerating, no overshoot.
    const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
    let startY = 0;       // y where the actual drag began (transform anchor)
    let originY = 0;      // y where the finger first touched
    let prevY = 0;
    let dragging = false;
    let velocity = 0;
    let lastT = 0;
    let panelH = 0;
    // A close-drag may only begin from the fixed top chrome — the grab handle or
    // the header. The scrolling body never dismisses the sheet, so scrolling its
    // content up/down can no longer close the card (the previous guard checked
    // `panel.scrollTop`, but the panel itself is `overflow:hidden` and never
    // scrolls — the `.modal-body` does — so that guard was always 0 and ANY
    // downward finger anywhere started a close: the "scrolling closes it" bug).
    let grabZone = false;
    const DRAG_THRESHOLD = 6;
    const onTouchStart = (e) => {
      if (!isMobileLayout() || e.touches.length !== 1) return;
      const t = e.target;
      grabZone = !!(t && t.closest && t.closest('.modal-handle, .modal-header'));
      originY = prevY = e.touches[0].clientY;
      dragging = false;
      velocity = 0;
      lastT = Date.now();
      panelH = panel.offsetHeight || window.innerHeight;
    };
    const onTouchMove = (e) => {
      if (!isMobileLayout()) return;
      const y = e.touches[0].clientY;
      if (!dragging) {
        // Only the handle/header grab zone can start a close-drag, pulling down.
        if (!grabZone || y - originY <= 0) { originY = y; prevY = y; return; }
        if (y - originY < DRAG_THRESHOLD) return;
        dragging = true;
        // Anchor the drag here so the panel tracks the finger 1:1 with no jump.
        startY = y;
        // Kill the entrance animation permanently. Otherwise, when we later
        // remove `.swiping` (which set `animation:none`), the base panel's
        // `slide-up` keyframes re-run and the sheet jumps back up before
        // closing — the glitch the user reported.
        panel.style.animation = 'none';
        panel.classList.add('swiping');
      }
      const now = Date.now();
      const dt = now - lastT;
      if (dt > 0) velocity = (y - prevY) / dt;
      prevY = y;
      lastT = now;
      const drag = Math.max(0, y - startY);
      panel.style.transform = `translateY(${drag}px)`;
      const bd = getBackdrop();
      if (bd) bd.style.opacity = String(1 - Math.min(1, drag / panelH) * 0.7);
      if (e.cancelable) e.preventDefault();
    };
    const finish = () => {
      if (!dragging) return;
      dragging = false;
      const drag = Math.max(0, prevY - startY);
      panel.classList.remove('swiping');
      const bd = getBackdrop();
      const shouldClose = drag > panelH * 0.28 || (drag > 48 && velocity > 0.45);
      if (shouldClose) {
        panel.style.transition = `transform 0.26s ${EASE}`;
        panel.style.transform = 'translateY(100%)';
        if (bd) { bd.style.transition = 'opacity 0.26s ease'; bd.style.opacity = '0'; }
        let done = false;
        const cb = () => {
          if (done) return;
          done = true;
          // Trigger the close (which unmounts the modal) while the panel is
          // still translated off-screen. We must NOT reset the transform until
          // we KNOW the close failed to unmount the panel. The old code did this
          // on a fixed 80ms timer, which races React's commit: when the stock
          // card is heavy (charts/fundamentals) or the scroll-restore stalls the
          // frame, the unmount lands later than 80ms, so the panel first slides
          // back into view and only then disappears — the "closes, flickers on,
          // closes again" glitch. Instead, watch the DOM: the instant React
          // removes the panel we stand down and leave it off-screen (no flicker).
          // Only a genuinely guarded onClose (e.g. import review ignores swipe)
          // leaves the node attached, and a long fallback glides it home.
          closeRef.current();
          let settled = false;
          let guard = 0;
          const standDown = () => {
            if (settled) return; settled = true;
            try { obs.disconnect(); } catch (_e) {}
            clearTimeout(guard);
          };
          const obs = typeof MutationObserver !== 'undefined'
            ? new MutationObserver(() => { if (!panel.isConnected) standDown(); })
            : null;
          if (obs) { try { obs.observe(document.documentElement, { childList: true, subtree: true }); } catch (_e) {} }
          // Fallback: if the panel is still mounted well after the close (guarded
          // onClose, or no MutationObserver support), glide it back into place.
          guard = setTimeout(() => {
            if (settled) return; settled = true;
            try { obs && obs.disconnect(); } catch (_e) {}
            if (!panel.isConnected) return;
            panel.style.transition = `transform 0.3s ${EASE}`;
            panel.style.transform = '';
            if (bd && bd.isConnected) { bd.style.transition = 'opacity 0.3s ease'; bd.style.opacity = ''; }
          }, 600);
        };
        panel.addEventListener('transitionend', cb, { once: true });
        setTimeout(cb, 320);
      } else {
        panel.style.transition = `transform 0.4s ${EASE}`;
        panel.style.transform = '';
        if (bd) { bd.style.transition = 'opacity 0.3s ease'; bd.style.opacity = ''; }
        const clear = () => { panel.style.transition = ''; if (bd) bd.style.transition = ''; };
        panel.addEventListener('transitionend', clear, { once: true });
        setTimeout(clear, 440);
      }
    };
    panel.addEventListener('touchstart', onTouchStart, { passive: true });
    panel.addEventListener('touchmove', onTouchMove, { passive: false });
    panel.addEventListener('touchend', finish);
    panel.addEventListener('touchcancel', finish);
    return () => {
      panel.removeEventListener('touchstart', onTouchStart);
      panel.removeEventListener('touchmove', onTouchMove);
      panel.removeEventListener('touchend', finish);
      panel.removeEventListener('touchcancel', finish);
    };
  }, [panelRef, enabled]);
}
// The rows of a sector split: a sector and a percentage each. Used by SectorField below.
function SectorWeightRows({ rows, setRows }) {
  const { Icon } = window.PBApp;
  const DATA = window.PB_DATA; // data.js loads after this bucket - read at render time
  const addRow = () => setRows(rs => [...rs, { sector: '', weight: '' }]);
  const updateRow = (i, patch) => setRows(rs => rs.map((r, idx) => idx === i ? { ...r, ...patch } : r));
  const removeRow = (i) => setRows(rs => rs.filter((_, idx) => idx !== i));
  const clean = cleanSectorSplit(rows) || [];
  const sum = clean.reduce((s, r) => s + r.weight, 0);
  return React.createElement(React.Fragment, null,
    React.createElement("div", { className: "sector-split-list" },
      rows.map((r, i) => React.createElement("div", { className: "sector-split-row", key: i },
        React.createElement("select", {
          className: "import-field-select sector-split-sector", "aria-label": "Sector",
          value: r.sector,
          onChange: e => updateRow(i, { sector: e.target.value })
        }, React.createElement("option", { value: "" }, "Select sector\u2026"),
           (DATA.SECTOR_CANON || []).map(s => React.createElement("option", { key: s, value: s }, s))),
        React.createElement("div", { className: "input-suffix-wrap sector-split-weight" },
          React.createElement("input", {
            type: "number", inputMode: "decimal", min: "0", max: "100", step: "any", "aria-label": "Percentage",
            placeholder: "0", value: r.weight,
            onChange: e => updateRow(i, { weight: e.target.value })
          }),
          React.createElement("span", { className: "suffix" }, "%")),
        React.createElement("button", {
          className: "icon-btn sector-split-del", type: "button", "aria-label": "Remove sector",
          onClick: () => removeRow(i)
        }, React.createElement(Icon, { name: "x", size: 14 }))))),
    React.createElement("div", { className: "sector-split-foot" },
      React.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: addRow },
        React.createElement(Icon, { name: "plus", size: 13 }), " Add sector"),
      clean.length ? React.createElement("span", {
        className: "sector-split-sum" + (Math.abs(sum - 100) < 0.1 ? " ok" : "")
      }, "Total ", sum.toFixed(sum % 1 === 0 ? 0 : 1), "%") : null),
    clean.length && Math.abs(sum - 100) >= 0.1 ? React.createElement("div", { className: "sector-note" },
      "It doesn't have to add up to 100%: each sector counts by its share of the total.") : null
  );
}
// Rows as typed -> the rows worth saving, or null when there are none.
const cleanSectorSplit = rows => {
  const out = (rows || []).map(r => ({ sector: r.sector, weight: parseFloat(r.weight) })).filter(r => r.sector && isFinite(r.weight) && r.weight > 0);
  return out.length ? out : null;
};
const typedSectorSplit = rows => (rows || []).map(r => ({ sector: r.sector || '', weight: r.weight != null ? String(r.weight) : '' }));
// What the sector form opens with: the user's own choice, or null for "worked out by the app".
// A choice saved the old way counts, unless the app now has the fund's real split.
function savedSectors(ticker, market, name, sectorWeights) {
  const DATA = window.PB_DATA, cache = PBStore.getCollection('sectorCache');
  const saved = DATA.savedSplit(ticker, market, sectorWeights);
  if (saved) return typedSectorSplit(saved);
  if (DATA.fundSplit(ticker, market, { name, cache })) return null;
  const pick = DATA.savedSectorPick(ticker, market, name, cache);
  return pick ? [{ sector: pick, weight: '100' }] : null;
}
// What to store: null when it is still what the app says, so it keeps following the fund.
function sectorsToSave(ticker, market, name, value) {
  const rows = cleanSectorSplit(value);
  const auto = rows && window.PB_DATA.fundSplit(ticker, market, { name, cache: PBStore.getCollection('sectorCache'), live: PBStore.getCollection('fundSplits') });
  return auto && JSON.stringify(auto.weights) === JSON.stringify(rows) ? null : rows;
}
const sectorDay = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// A holding's sectors, in the position form and in the sheet behind the allocation chart.
// value: null = the app works it out (and shows what it found); one row = one sector the
// user chose; more rows = a split the user made.
function SectorField({ ticker, market, name, value, onChange, brief }) {   // brief: the largest three first, for a form with more below it
  const { Icon, ocrImageFile } = window.PBApp;
  const DATA = window.PB_DATA;
  const cache = PBStore.useCollection('sectorCache'), live = PBStore.useCollection('fundSplits');
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(!brief);
  const [reading, setReading] = useState(false);
  const [readNote, setReadNote] = useState('');
  const fileRef = useRef(null);
  const auto = ticker ? DATA.fundSplit(ticker, market, { name, cache, live }) : null;
  const found = ticker ? DATA.resolveSector(ticker, market, { name, cache, auto: true }).sector : 'Other';
  const edit = rows => { setEditing(true); onChange(rows); };
  const useAuto = () => { setEditing(false); setReadNote(''); onChange(null); };
  const button = (label, onClick, extra) => React.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick, ...extra }, label);
  const note = text => React.createElement("div", { className: "sector-note" }, text);

  const readScreenshot = async files => {
    const file = files && files[0];
    if (!file) return;
    setReading(true); setReadNote('');
    try {
      const { text } = await ocrImageFile(file, () => {});
      const rows = PBCore.parseSectorText(text);
      if (rows.length) { onChange(typedSectorSplit(rows)); setReadNote('Read from your screenshot. Check the numbers before you save.'); }
      else setReadNote("We couldn't find a sector table on that picture. Crop it to the table and try again.");
    } catch (_e) {
      setReadNote("We couldn't read that picture. Check your connection and try again.");
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  // The user's own split, or the start of one.
  if (value && (editing || value.length > 1)) return React.createElement(React.Fragment, null,
    React.createElement(SectorWeightRows, { rows: value, setRows: fn => onChange(typeof fn === 'function' ? fn(value) : fn) }),
    React.createElement("div", { className: "sector-tools" },
      React.createElement("select", {
        className: "import-field-select", "aria-label": "Copy the sectors of an index", value: "",
        onChange: e => { if (e.target.value) { onChange(typedSectorSplit(DATA.splitOf(e.target.value, live).weights)); setReadNote(''); } }
      }, React.createElement("option", { value: "" }, "Copy from an index\u2026"),
         Object.keys(PBContent.FUND_SPLITS).map(id => React.createElement("option", { key: id, value: id }, PBContent.FUND_SPLITS[id].name))),
      React.createElement("input", { ref: fileRef, type: "file", accept: "image/*", style: { display: 'none' }, onChange: e => readScreenshot(e.target.files) }),
      button(reading ? busyLabel("Reading\u2026") : "Read a screenshot", () => fileRef.current && fileRef.current.click(), { disabled: reading }),
      auto || found !== 'Other' ? button("Use automatic", useAuto) : null),
    note(readNote || "Have the fund's fact sheet? Take a screenshot of its sector table and we'll fill this in."));

  // A fund the app knows the split of.
  const rest = auto && !all && auto.weights.length > 4 ? auto.weights.slice(3) : [];
  const shown = !auto ? [] : !rest.length ? auto.weights
    : [...auto.weights.slice(0, 3), { sector: rest.length + " more sectors", weight: rest.reduce((n, w) => n + w.weight, 0) }];
  if (!value && auto) return React.createElement("div", { className: "sector-auto" },
    React.createElement("div", { className: "sector-auto-list" },
      shown.map(w => React.createElement("div", { className: "sector-auto-row", key: w.sector },
        React.createElement("span", null, w.sector),
        React.createElement("span", { className: "mono" }, w.weight.toFixed(1) + '%')))),
    note((auto.near ? "Filled in for you from a close match: " : "Filled in for you. Source: ") + auto.name + ", " + sectorDay(auto.asOf) + "."),
    React.createElement("div", { className: "sector-tools" },
      rest.length ? button("Show all", () => setAll(true)) : null,
      button("Change", () => edit(typedSectorSplit(auto.weights)))));

  // One sector.
  const chosen = value ? value[0].sector : (found !== 'Other' ? found : '');
  const fund = chosen === 'ETFs & Funds';
  return React.createElement(React.Fragment, null,
    React.createElement("select", {
      className: "import-field-select" + (ticker && !chosen ? " bad" : ""), "aria-label": "Sector",
      value: chosen,
      onChange: e => onChange(e.target.value && e.target.value !== found ? [{ sector: e.target.value, weight: '100' }] : null)
    }, React.createElement("option", { value: "" }, "Other (uncategorised)"),
       (DATA.SECTOR_CANON || []).map(s => React.createElement("option", { key: s, value: s }, s))),
    note(!ticker ? "Pick a ticker first and this fills itself in."
      : value ? "Your choice."
      : !chosen ? "We don't know this one. Choose where it belongs."
      : fund ? "We don't have this fund's sectors. Add them and the chart will look through it."
      : "Filled in for you. Change it if you see it differently."),
    ticker && market !== 'CRYPTO' ? React.createElement("div", { className: "sector-tools" },
      button(fund ? "Add its sectors" : "Split across sectors", () => edit([{ sector: fund ? '' : chosen, weight: '' }])),
      value && found !== chosen ? button("Use automatic", useAuto) : null) : null);
}

// The sectors of one holding, opened from the allocation chart. `saved` is the whole map of
// the user's choices; onSave gets the rows, or null for automatic.
function SectorAllocationModal({ ticker, market, name, saved, onClose, onSave }) {
  const { Icon, useBodyScrollLock } = window.PBApp;
  const [value, setValue] = useState(() => savedSectors(ticker, market, name, saved));
  const panelRef = useRef(null);
  useSwipeDownToClose(panelRef, onClose);
  useBodyScrollLock();
  const save = () => { onSave(sectorsToSave(ticker, market, name, value)); onClose(); };
  return React.createElement("div", { className: "modal" },
    React.createElement("div", { className: "modal-backdrop", onClick: onClose }),
    React.createElement("div", { className: "modal-panel", ref: panelRef, style: { maxWidth: 480 } },
      React.createElement("div", { className: "modal-handle" }),
      React.createElement("div", { className: "modal-header" },
        React.createElement("div", null,
          React.createElement("div", { className: "modal-title" }, "Sector allocation"),
          React.createElement("div", { className: "modal-subtitle" }, isUnitTrustId(ticker) ? name : ticker + (name && name !== ticker ? " \u00b7 " + name : ""))),
        React.createElement("button", { className: "modal-close", onClick: onClose, "aria-label": "Close" },
          React.createElement(Icon, { name: "x" }))),
      React.createElement("div", { className: "modal-body" },
        React.createElement("div", { className: "form-group" },
          React.createElement(SectorField, { ticker, market, name, value, onChange: setValue })),
        React.createElement("div", { className: "form-actions" },
          React.createElement("button", { className: "btn btn-secondary", onClick: onClose }, "Cancel"),
          React.createElement("button", { className: "btn btn-primary", onClick: save }, "Save allocation")))));
}
// Sector detail popup (moved from app.js, Phase 4 inc 12) — heatmap sector card:
// stats strip, relative-size bar, multi-window trend, contained zoom heatmap.
function SectorDetailModal({ sectorName, rows, exchangeLabel, onClose, onOpenDetail }) {
  const { Icon, useBodyScrollLock } = window.PBApp;
  const { ZoomPanHeatmap } = window.PBViews;
  const [trend, setTrend] = useState(null);
  const [trendLoading, setTrendLoading] = useState(true);
  const [closing, setClosing] = useState(false);

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(onClose, 240);
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    setTrendLoading(true);
    setTrend(null);
    fetchSectorTrend(sectorName).then(t => { if (alive) { setTrend(t); setTrendLoading(false); } });
    return () => { alive = false; };
  }, [sectorName]);

  useBodyScrollLock();
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, [close]);

  // Relative size: this sector's market-cap weight vs every other sector on the
  // same heatmap, plus its rank, so the user can gauge how big it is.
  const sizeCtx = useMemo(() => {
    const agg = {};
    let total = 0;
    rows.forEach(r => {
      const v = r.value || 0;
      agg[r.sector] = (agg[r.sector] || 0) + v;
      total += v;
    });
    const list = Object.entries(agg).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
    const rank = list.findIndex(s => s.name === sectorName) + 1;
    const me = list.find(s => s.name === sectorName);
    const largest = list.length ? list[0].value : 0;
    return {
      total, count: list.length, rank,
      value: me ? me.value : 0,
      share: total > 0 && me ? me.value / total * 100 : 0,
      relToLargest: largest > 0 && me ? me.value / largest * 100 : 0,
      top: list.slice(0, 6),
    };
  }, [rows, sectorName]);

  const sectorRows = useMemo(() => rows.filter(r => r.sector === sectorName), [rows, sectorName]);
  const dataRows = sectorRows.filter(r => r.changePct != null && isFinite(r.changePct));
  const up = dataRows.filter(r => r.changePct > 0).length;
  const down = dataRows.filter(r => r.changePct < 0).length;
  const totalVal = dataRows.reduce((s, r) => s + r.value, 0);
  const dayAvg = totalVal > 0 ? dataRows.reduce((s, r) => s + r.changePct * r.value, 0) / totalVal : 0;

  const trendRow = trend && trend.trends
    ? React.createElement("div", { className: "sector-trend-grid" },
        trend.trends.map(t => React.createElement("div", { key: t.key, className: "sector-trend-cell" },
          React.createElement("div", { className: "sector-trend-key" }, t.key),
          React.createElement("div", {
            className: "sector-trend-val " + (t.pct == null ? 'flat' : t.pct >= 0 ? 'up' : 'down')
          }, t.pct == null ? '—' : (t.pct >= 0 ? '+' : '') + t.pct.toFixed(1) + '%')
        )))
    : (trendLoading
        ? React.createElement("div", { className: "sector-trend-loading" }, waiting('trend'))
        : React.createElement("div", { className: "sector-trend-loading" },
            trend && trend.unsupported ? "No trend proxy for this sector." : "Sector trend unavailable right now."));

  return React.createElement("div", { className: "sector-modal" + (closing ? " closing" : "") },
    React.createElement("div", { className: "sector-modal-backdrop", onClick: close }),
    React.createElement("div", { className: "sector-modal-panel", role: "dialog", "aria-label": sectorName + " sector" },
      React.createElement("div", { className: "sector-modal-header" },
        React.createElement("div", { className: "sector-modal-titles" },
          React.createElement("div", { className: "sector-modal-title" }, sectorName),
          React.createElement("div", { className: "sector-modal-sub" },
            exchangeLabel ? exchangeLabel + " · " : "",
            sectorRows.length, " companies",
            trend && trend.etf ? React.createElement("span", { className: "sector-proxy-tag" }, " proxy ", trend.etf) : null)),
        React.createElement("button", { className: "modal-close", onClick: close, "aria-label": "Close" },
          React.createElement(Icon, { name: "x" }))),

      React.createElement("div", { className: "sector-modal-body" },
        // Snapshot stat strip
        React.createElement("div", { className: "sector-stat-strip" },
          React.createElement("div", { className: "sector-stat" },
            React.createElement("div", { className: "sector-stat-label" }, "Today"),
            React.createElement("div", { className: "sector-stat-val " + (dayAvg >= 0 ? 'up' : 'down') },
              (dayAvg >= 0 ? '+' : '') + dayAvg.toFixed(2) + '%')),
          React.createElement("div", { className: "sector-stat" },
            React.createElement("div", { className: "sector-stat-label" }, "Breadth"),
            React.createElement("div", { className: "sector-stat-val" },
              React.createElement("span", { className: "stat-up" }, "▲", up),
              " ",
              React.createElement("span", { className: "stat-down" }, "▼", down))),
          React.createElement("div", { className: "sector-stat" },
            React.createElement("div", { className: "sector-stat-label" }, "Weight"),
            React.createElement("div", { className: "sector-stat-val" }, sizeCtx.share.toFixed(1) + '%')),
          React.createElement("div", { className: "sector-stat" },
            React.createElement("div", { className: "sector-stat-label" }, "Size rank"),
            React.createElement("div", { className: "sector-stat-val" }, sizeCtx.rank > 0 ? '#' + sizeCtx.rank + ' / ' + sizeCtx.count : '—'))),

        // Relative-size bar vs the biggest sector
        React.createElement("div", { className: "sector-size-block" },
          React.createElement("div", { className: "sector-size-head" },
            React.createElement("span", null, "Size vs largest sector"),
            React.createElement("span", { className: "text-dim" }, sizeCtx.relToLargest.toFixed(0) + '%')),
          React.createElement("div", { className: "sector-size-track" },
            React.createElement("div", { className: "sector-size-fill", style: { width: Math.max(2, Math.min(100, sizeCtx.relToLargest)) + '%' } }))),

        // Multi-horizon trend
        React.createElement("div", { className: "sector-trend-block" },
          React.createElement("div", { className: "sector-section-label" }, "Sector trend",
            trend && trend.name ? React.createElement("span", { className: "text-dim" }, " · ", trend.name) : null),
          trendRow,
          React.createElement("div", { className: "sector-trend-note" }, "Total return of the sector's proxy ETF over each window.")),

        // Focused heatmap of just this sector — pinch / scroll / double-tap to
        // zoom and drag to pan, exactly like the big heatmap, but contained.
        React.createElement("div", { className: "sector-heat-block" },
          React.createElement("div", { className: "sector-section-label" }, "Companies",
            React.createElement("span", { className: "text-dim" }, " · pinch / scroll to zoom, drag to pan")),
          sectorRows.length > 0
            ? React.createElement("div", { className: "sector-zoom-wrap" },
                React.createElement(ZoomPanHeatmap, {
                  rows: sectorRows,
                  loading: false,
                  lockScroll: false,
                  stageClass: "sector-zoom-stage",
                  contentClass: "heatmap-fs-content",
                  // Keep the sector popup mounted underneath so closing the
                  // stock card returns the user to the sector exactly where they
                  // left off. The stock card (z-index 95) layers above it.
                  onOpenDetail: (tk, mk) => { onOpenDetail && onOpenDetail(tk, mk); }
                }))
            : React.createElement("div", { className: "text-dim text-sm" }, "No live data for this sector yet.")))));
}
// Log a single deposit / withdrawal (moved from app.js, Phase 4 inc 13). Display-only:
// deposit/withdraw toggle, currency, amount, optional locked USD-landed rate; delegates
// the money math to the parent via onSave.
function ContributionModal({ onClose, onSave, onOpenImport, startAs, startMarket, startCurrency, cashHint }) {
  const { Icon, useBodyScrollLock } = window.PBApp;
  const [flow, setFlow] = useState(startAs || 'deposit'); // 'deposit' | 'withdraw'
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(CURRENCY_SYMBOLS[startCurrency] ? startCurrency : 'USD');
  const [crypto, setCrypto] = useState(startMarket === 'CRYPTO');
  const [usdLanded, setUsdLanded] = useState('');
  const [date, setDate] = useState(PBCore.localDateKey());
  const [note, setNote] = useState('');
  const panelRef = useRef(null);
  useSwipeDownToClose(panelRef, onClose);
  useBodyScrollLock();
  const isWithdraw = flow === 'withdraw';
  // The "USD landed" field only makes sense for a non-USD deposit funding a USD
  // account (e.g. ZAR → USD). Hidden otherwise.
  const showLanded = !isWithdraw && !crypto && currency !== 'USD';
  const submit = () => {
    const a = parseDecimal(amount);
    if (!isFinite(a) || a <= 0) return;
    // Withdrawals are stored as negative cash flows so the contribution history
    // and overall-return maths net them out automatically.
    onSave(isWithdraw ? -a : a, currency, date, note, showLanded && usdLanded ? parseDecimal(usdLanded) : '', crypto ? 'CRYPTO' : null);
  };
  const ccy = CURRENCY_SYMBOLS[currency] || '$';   // GBP/EUR/AUD deposits used to show "$"
  return React.createElement("div", { className: "modal" },
    React.createElement("div", { className: "modal-backdrop", onClick: onClose }),
    React.createElement("div", { className: "modal-panel", style: { maxWidth: 520 }, ref: panelRef },
      React.createElement("div", { className: "modal-handle" }),
      React.createElement("div", { className: "modal-header" },
        React.createElement("div", null,
          React.createElement("div", { className: "modal-title" }, isWithdraw ? "Log withdrawal" : "Log deposit"),
          React.createElement("div", { className: "modal-subtitle" }, isWithdraw ? "Record cash taken out of your portfolio" : "Record cash deposited from outside your portfolio")
        ),
        React.createElement("button", { className: "modal-close", onClick: onClose, "aria-label": "Close" },
          React.createElement(Icon, { name: "x" })
        )
      ),
      React.createElement("div", { className: "modal-body" },
        React.createElement("div", { className: "flow-toggle" },
          React.createElement("button", {
            type: "button", className: "flow-toggle-btn" + (!isWithdraw ? " active deposit" : ""),
            onClick: () => setFlow('deposit')
          }, React.createElement(Icon, { name: "plus", size: 12 }), "Deposit"),
          React.createElement("button", {
            type: "button", className: "flow-toggle-btn" + (isWithdraw ? " active withdraw" : ""),
            onClick: () => setFlow('withdraw')
          }, React.createElement(Icon, { name: "minus", size: 12 }), "Withdrawal")
        ),
        onOpenImport ? React.createElement("button", {
          className: "contrib-import-link", type: "button",
          onClick: () => { onClose(); onOpenImport(); }
        }, React.createElement(Icon, { name: "download", size: 12 }), "Import deposits & withdrawals from a file or list") : null,
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, isWithdraw ? "Taken out of" : "Put into"),
          React.createElement("select", { value: crypto ? 'CRYPTO' : '', onChange: e => setCrypto(e.target.value === 'CRYPTO') },
            React.createElement("option", { value: "" }, "Shares"),
            React.createElement("option", { value: "CRYPTO" }, "Crypto, such as Luno"))
        ),
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, "Currency"),
          React.createElement("select", { value: currency, onChange: e => setCurrency(e.target.value) },
            React.createElement("option", { value: "USD" }, "USD ($)"),
            React.createElement("option", { value: "ZAR" }, "ZAR (R)"),
            React.createElement("option", { value: "GBP" }, "GBP (\u00a3)"),
            React.createElement("option", { value: "AUD" }, "AUD (A$)"),
            React.createElement("option", { value: "EUR" }, "EUR (\u20ac)")
          )
        ),
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, isWithdraw ? "Amount" : "Amount transferred"),
          React.createElement("div", { className: "input-prefix-wrap" },
            React.createElement("span", { className: "prefix" }, ccy),
            React.createElement("input", {
              type: "text", inputMode: "decimal",
              autoComplete: "off", autoCorrect: "off", spellCheck: false,
              placeholder: "0.00", value: amount,
              onChange: e => setAmount(cleanAmountInput(e.target.value)),
              autoFocus: true,
              onKeyDown: e => { if (e.key === 'Enter') submit(); }
            })
          ),
          amountHint(amount, setAmount),
          isWithdraw && cashHint ? cashHint(parseDecimal(amount), currency) : null
        ),
        showLanded ? React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, "USD landed in account"),
          React.createElement("div", { className: "input-prefix-wrap" },
            React.createElement("span", { className: "prefix" }, "$"),
            React.createElement("input", {
              type: "text", inputMode: "decimal",
              autoComplete: "off", autoCorrect: "off", spellCheck: false,
              placeholder: "0.00", value: usdLanded,
              onChange: e => setUsdLanded(cleanAmountInput(e.target.value)),
              onKeyDown: e => { if (e.key === 'Enter') submit(); }
            })
          ),
          amountHint(usdLanded, setUsdLanded),
          React.createElement("div", { className: "text-dim", style: { fontSize: 12, marginTop: 6, lineHeight: 1.4 } },
            "Optional — the dollars that actually arrived after conversion & fees. Locks in the real rate so overall profit compares what you put in to what you hold now.")
        ) : null,
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, "Date"),
          React.createElement("input", { type: "date", value: date, onChange: e => setDate(e.target.value) })
        ),
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, "Note (optional)"),
          React.createElement("input", {
            type: "text", placeholder: isWithdraw ? "e.g. Luno to my bank" : "e.g. Monthly DCA, bonus deposit",
            value: note, onChange: e => setNote(e.target.value), maxLength: 100
          })
        ),
        React.createElement("div", { className: "form-actions" },
          React.createElement("button", { className: "btn btn-ghost", onClick: onClose }, "Cancel"),
          React.createElement("button", { className: "btn btn-primary", onClick: submit }, isWithdraw ? "Add withdrawal" : "Add deposit")
        )
      )
    )
  );
}
// Import a batch of deposits / withdrawals from pasted text or a CSV/XLSX file.
// Two stages: paste/drop → an editable review table where each dated amount can
// be flipped between deposit and withdrawal and re-currencied before committing.
function ContributionImportModal({ onClose, onImport }) {
  const { Icon, useBodyScrollLock, uid, parseCashFlowsFromText, parseCashFlowFile } = window.PBApp;
  const [stage, setStage] = useState('input'); // 'input' | 'review'
  const [rows, setRows] = useState([]);
  const [pasteText, setPasteText] = useState('');
  const [parseError, setParseError] = useState('');
  const [parsing, setParsing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [skipped, setSkipped] = useState([]); // pasted lines that could not be read
  const [defaultCurrency, setDefaultCurrency] = useState('USD');
  const fileRef = useRef(null);
  const panelRef = useRef(null);
  useSwipeDownToClose(panelRef, () => { if (stage === 'input') onClose(); });
  useBodyScrollLock();

  const toRows = (flows) => flows.map(f => ({
    id: uid(),
    date: f.date || '',
    amount: f.amount != null ? String(Math.abs(f.amount)) : '',
    type: ((f.amount != null && f.amount < 0) || f.type === 'withdrawal') ? 'withdrawal' : 'deposit',
    currency: f.currency || defaultCurrency,
    note: f.note || '',
    include: true
  }));
  const handleParsed = (flows) => {
    const missed = (flows && flows.skipped) || [];
    setSkipped(missed);
    if (!flows || flows.length === 0) {
      setParseError("Couldn't find any dated amounts. Paste rows like “2026-01-15, 1000” or “15 Jan 2026, 500, withdrawal”.");
      return;
    }
    setRows(toRows(flows));
    setStage('review');
    setParseError('');
  };
  const handlePaste = () => {
    if (!pasteText.trim()) return;
    setParsing(true); setParseError('');
    try { handleParsed(parseCashFlowsFromText(pasteText)); }
    catch (e) { setParseError('Could not parse that text.'); }
    finally { setParsing(false); }
  };
  const handleFiles = async (files) => {
    const file = files && files[0];
    if (!file) return;
    setParsing(true); setParseError('');
    try { handleParsed(await parseCashFlowFile(file)); }
    catch (e) { setParseError(e?.message || 'Could not read that file. Try CSV, XLSX, or paste the rows instead.'); }
    finally { setParsing(false); }
  };

  const updateRow = (id, patch) => setRows(prev => prev.map(r => r.id === id ? { ...r, ...patch } : r));
  const removeRow = (id) => setRows(prev => prev.filter(r => r.id !== id));
  const rowValid = (r) => r.include && r.date && isFinite(parseDecimal(r.amount)) && parseDecimal(r.amount) > 0;
  const validRows = rows.filter(rowValid);
  const sym = (c) => CURRENCY_SYMBOLS[c] || '';
  const deposits = validRows.filter(r => r.type === 'deposit');
  const withdrawals = validRows.filter(r => r.type === 'withdrawal');

  const doImport = () => {
    const entries = validRows.map(r => ({
      amount: (r.type === 'withdrawal' ? -1 : 1) * Math.abs(parseDecimal(r.amount)),
      currency: r.currency, date: r.date, note: r.note
    }));
    if (entries.length === 0) return;
    onImport(entries);
    onClose();
  };

  const CCYS = ['USD', 'ZAR', 'GBP', 'AUD', 'EUR'];
  const inputStage = React.createElement(React.Fragment, null,
    React.createElement("div", { className: "import-market-pick" },
      React.createElement("div", { className: "form-label" }, "Default currency"),
      React.createElement("div", { className: "import-bulk-chips" },
        CCYS.map(c => React.createElement("button", {
          key: c, type: "button",
          className: "import-bulk-chip" + (defaultCurrency === c ? " active" : ""),
          onClick: () => setDefaultCurrency(c)
        }, c, React.createElement("span", { className: "import-chip-sym" }, CURRENCY_SYMBOLS[c] || '')))),
      React.createElement("div", { className: "form-help" }, "Applied to any pasted row that doesn't name its own currency — you can change any row in the next step.")),
    React.createElement("div", {
      className: "import-drop" + (dragOver ? " over" : ""),
      onClick: () => fileRef.current && fileRef.current.click(),
      onDragOver: e => { e.preventDefault(); setDragOver(true); },
      onDragLeave: () => setDragOver(false),
      onDrop: e => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }
    },
      parsing ? waiting('file', 'lg') : React.createElement(Icon, { name: "download", size: 24 }),
      parsing ? null : React.createElement("div", { className: "import-drop-title" }, "Drop a CSV or Excel file, or tap to browse"),
      React.createElement("div", { className: "import-drop-sub" }, "Columns in any order: date · amount · type · currency · note"),
      React.createElement("input", {
        ref: fileRef, type: "file", accept: ".csv,.tsv,.txt,.xlsx,.xls", style: { display: 'none' },
        onChange: e => { handleFiles(e.target.files); e.target.value = ''; }
      })),
    React.createElement("div", { className: "import-or" }, React.createElement("span", null, "or paste rows")),
    React.createElement("textarea", {
      className: "import-paste", value: pasteText, placeholder: "2026-01-15, 1000, deposit, Monthly DCA\n2026-02-20, 500, withdrawal\n15 Mar 2026, R2 500, deposit",
      onChange: e => setPasteText(e.target.value), rows: 5
    }),
    parseError ? React.createElement("div", { className: "verify-error", style: { marginTop: 10 } }, parseError) : null,
    React.createElement("div", { className: "form-actions", style: { marginTop: 4 } },
      React.createElement("button", { className: "btn btn-secondary", onClick: onClose }, "Cancel"),
      React.createElement("button", { className: "btn btn-primary", onClick: handlePaste, disabled: parsing || !pasteText.trim() }, parsing ? busyLabel("Reading…") : "Review")));

  const reviewStage = React.createElement(React.Fragment, null,
    React.createElement("div", { className: "cfi-summary" },
      React.createElement("span", null, validRows.length, " of ", rows.length, " ready"),
      React.createElement("span", { className: "cfi-summary-sep" }, "·"),
      React.createElement("span", { className: "up" }, deposits.length, " deposit", deposits.length === 1 ? "" : "s"),
      React.createElement("span", { className: "cfi-summary-sep" }, "·"),
      React.createElement("span", { className: "down" }, withdrawals.length, " withdrawal", withdrawals.length === 1 ? "" : "s")),
    skipped.length ? React.createElement("div", { className: "import-gate-note cfi-skipped" },
      React.createElement(Icon, { name: "alert", size: 13 }),
      React.createElement("span", null,
        skipped.length === 1 ? "1 line could not be read and is not in this list: " : skipped.length + " lines could not be read and are not in this list: ",
        skipped.slice(0, 5).map((l, i) => React.createElement("div", { key: i, className: "mono text-xs" }, l)),
        skipped.length > 5 ? "and " + (skipped.length - 5) + " more. " : null,
        "Each line needs a date and an amount.")) : null,
    React.createElement("div", { className: "cfi-list" },
      rows.map(r => React.createElement("div", { className: "cfi-row" + (r.include ? "" : " excluded") + (r.include && !rowValid(r) ? " invalid" : ""), key: r.id },
        React.createElement("div", { className: "cfi-row-head" },
          React.createElement("button", {
            className: "cfi-type-toggle " + r.type, type: "button",
            onClick: () => updateRow(r.id, { type: r.type === 'withdrawal' ? 'deposit' : 'withdrawal' }),
            title: "Toggle deposit / withdrawal"
          }, React.createElement(Icon, { name: r.type === 'withdrawal' ? 'minus' : 'plus', size: 11 }), r.type === 'withdrawal' ? 'Out' : 'In'),
          React.createElement("input", { className: "cfi-date", type: "date", value: r.date, onChange: e => updateRow(r.id, { date: e.target.value }) }),
          React.createElement("button", { className: "cfi-remove", onClick: () => removeRow(r.id), "aria-label": "Remove" }, React.createElement(Icon, { name: "x", size: 12 }))),
        React.createElement("div", { className: "cfi-row-body" },
          React.createElement("div", { className: "cfi-amount-wrap" },
            React.createElement("span", { className: "cfi-amount-sym" }, sym(r.currency)),
            React.createElement("input", {
              className: "cfi-amount", type: "text", inputMode: "decimal", value: r.amount, placeholder: "0.00",
              onChange: e => updateRow(r.id, { amount: cleanAmountInput(e.target.value) })
            })),
          React.createElement("select", { className: "cfi-ccy", value: r.currency, onChange: e => updateRow(r.id, { currency: e.target.value }) },
            CCYS.map(c => React.createElement("option", { key: c, value: c }, c))),
          React.createElement("input", { className: "cfi-note", type: "text", value: r.note, placeholder: "Note", maxLength: 100, onChange: e => updateRow(r.id, { note: e.target.value }) })),
        amountHint(r.amount, v => updateRow(r.id, { amount: v })))),
    ),
    React.createElement("div", { className: "form-actions" },
      React.createElement("button", { className: "btn btn-secondary", onClick: () => setStage('input') }, "Back"),
      React.createElement("button", { className: "btn btn-primary", onClick: doImport, disabled: validRows.length === 0 },
        "Import ", validRows.length, " ", validRows.length === 1 ? "entry" : "entries")));

  return React.createElement("div", { className: "modal" },
    React.createElement("div", { className: "modal-backdrop", onClick: () => { if (stage === 'input') onClose(); } }),
    React.createElement("div", { className: "modal-panel", style: { maxWidth: 520 }, ref: panelRef },
      React.createElement("div", { className: "modal-handle" }),
      React.createElement("div", { className: "modal-header" },
        React.createElement("div", null,
          React.createElement("div", { className: "modal-title" }, "Import deposits & withdrawals"),
          React.createElement("div", { className: "modal-subtitle" }, stage === 'input' ? "Paste a list or drop a file — amounts and dates" : "Check each row, flip deposits/withdrawals, then import")),
        React.createElement("button", { className: "modal-close", onClick: onClose, "aria-label": "Close" }, React.createElement(Icon, { name: "x" }))),
      React.createElement("div", { className: "modal-body" }, stage === 'input' ? inputStage : reviewStage)));
}
// --- Settings dialog + its tab-reorder sub-component (Phase 4 inc-17, moved from app.js) ---
// SettingsModal + TabReorderList (single-caller). Display + delegate only; mutations are props.
function TabReorderList({ tabOrder, hiddenTabs, onToggleHidden }) {
  const { Icon, TAB_ALWAYS_VISIBLE, TAB_LABELS } = window.PBApp;
  const [order, setOrder] = useState(tabOrder);
  const [dragKey, setDragKey] = useState(null);
  const orderRef = useRef(order);
  orderRef.current = order;
  const draggingRef = useRef(false);
  const dragRef = useRef(null);
  const rowEls = useRef(new Map());
  const prevTops = useRef(new Map());

  // Re-sync when the parent order changes and we're not mid-drag.
  useEffect(() => { if (!draggingRef.current) setOrder(tabOrder); }, [tabOrder]);

  // The lifted row's transform: stay glued to the finger and keep a subtle lift
  // scale (matching the .is-dragging CSS, which the inline transform overrides).
  const liftTransform = (y) => `translateY(${y}px) scale(1.02)`;

  // FLIP after each reorder commit. Non-dragged rows animate from their captured
  // positions to the new layout; the dragged row is silently re-glued to the
  // finger from its NEW slot (pre-paint, so there's no one-frame back-jump).
  useLayoutEffect(() => {
    const prev = prevTops.current;
    if (!prev.size) return;
    const d = dragRef.current;
    rowEls.current.forEach((el, key) => {
      if (!el) return;
      if (key === dragKey) {
        if (!d) return;
        el.style.transition = 'none';
        el.style.transform = '';
        const top = el.getBoundingClientRect().top;
        d.naturalTop = top;
        el.style.transform = liftTransform(d.pointerY - d.grabOffset - top);
        return;
      }
      const before = prev.get(key);
      if (before == null) return;
      const after = el.getBoundingClientRect().top;
      const dy = before - after;
      if (!dy) return;
      el.style.transition = 'none';
      el.style.transform = `translateY(${dy}px)`;
      void el.offsetHeight; // force reflow so the next change animates
      el.style.transition = 'transform 0.24s cubic-bezier(0.22,1,0.36,1)';
      el.style.transform = '';
    });
    prev.clear();
  }, [order, dragKey]);

  const captureTops = () => {
    const m = prevTops.current; m.clear();
    rowEls.current.forEach((el, key) => { if (el) m.set(key, el.getBoundingClientRect().top); });
  };

  const onHandleDown = (e, key) => {
    if (e.button != null && e.button !== 0) return;
    const el = rowEls.current.get(key);
    if (!el) return;
    e.preventDefault();
    draggingRef.current = true;
    const rect = el.getBoundingClientRect();
    const stride = el.offsetHeight + 8; // row height + list gap
    // Track a synchronous working copy + index so the gesture stays correct even
    // before React commits the reorder (setState is batched/async). grabOffset is
    // where the finger sits within the row; naturalTop is the top of its current
    // slot — together they keep the lifted row pinned to the finger.
    const work = orderRef.current.slice();
    dragRef.current = {
      key, stride, idx: work.indexOf(key), work,
      grabOffset: e.clientY - rect.top, naturalTop: rect.top, pointerY: e.clientY
    };
    el.style.transition = 'none';
    setDragKey(key);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_e) {}
  };
  const onHandleMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    d.pointerY = e.clientY;
    const el = rowEls.current.get(d.key);
    // Glue the lifted row to the finger relative to its current slot.
    if (el) el.style.transform = liftTransform(d.pointerY - d.grabOffset - d.naturalTop);
    // Slots crossed from the current natural slot. The layout effect re-measures
    // naturalTop after the commit, so multi-slot fast drags settle correctly.
    const displacement = (d.pointerY - d.grabOffset) - d.naturalTop;
    const steps = Math.round(displacement / d.stride);
    if (steps !== 0) {
      const target = Math.max(0, Math.min(d.work.length - 1, d.idx + steps));
      if (target !== d.idx) {
        captureTops();
        d.work.splice(target, 0, d.work.splice(d.idx, 1)[0]);
        d.idx = target;
        setOrder(d.work.slice());
      }
    }
  };
  const endDrag = () => {
    const d = dragRef.current;
    if (!d) { draggingRef.current = false; setDragKey(null); return; }
    const el = rowEls.current.get(d.key);
    if (el) {
      el.style.transition = 'transform 0.26s cubic-bezier(0.22,1,0.36,1)';
      el.style.transform = '';
      const clear = () => { el.style.transition = ''; };
      el.addEventListener('transitionend', clear, { once: true });
      setTimeout(clear, 340);
    }
    const finalOrder = d.work;
    dragRef.current = null;
    draggingRef.current = false;
    setDragKey(null);
    PBStore.setSetting('tabOrder', finalOrder);
  };

  return React.createElement("div", { className: "tab-config-list" + (dragKey ? " dragging" : "") },
    order.map((key) => {
      const hidden = (hiddenTabs || []).includes(key) && key !== TAB_ALWAYS_VISIBLE;
      const pinned = key === TAB_ALWAYS_VISIBLE;
      return React.createElement("div", {
        key: key,
        ref: el => { if (el) rowEls.current.set(key, el); else rowEls.current.delete(key); },
        className: "tab-config-row" + (hidden ? " is-hidden" : "") + (dragKey === key ? " is-dragging" : "")
      },
        React.createElement("button", {
          className: "tab-config-grip", type: "button", "aria-label": "Drag to reorder",
          onPointerDown: e => onHandleDown(e, key),
          onPointerMove: onHandleMove,
          onPointerUp: endDrag,
          onPointerCancel: endDrag
        }, React.createElement(Icon, { name: "grip", size: 18 })),
        React.createElement("span", { className: "tab-config-name" }, TAB_LABELS[key] || key),
        pinned
          ? React.createElement("span", { className: "tab-config-pin" }, "Always on")
          : React.createElement("button", {
              className: "tab-config-toggle" + (hidden ? "" : " on"), type: "button",
              "aria-label": hidden ? "Show tab" : "Hide tab", onClick: () => onToggleHidden(key)
            }, React.createElement(Icon, { name: hidden ? "eye-off" : "eye", size: 15 })));
    })
  );
}

// ─── Viewport diagnostics ────────────────────────────────────────────────────
// Reads what the DEVICE actually thinks the viewport is, because Chrome cannot
// tell us. The stock card stops ~0.5cm short of the bottom of the glass on Jan's
// installed iOS PWA; two structurally different CSS approaches to the sheet's
// bottom edge (PR #64: `.modal { inset: 0 }` vs an explicit
// `height: max(100vh, 100dvh, 100lvh)`) both move the box measurably in a real
// browser and produced the SAME result on the phone. Headless Chrome reports
// every env(safe-area-inset-*) as 0, so the gap has never once reproduced here.
// Rather than guess a third time, measure.
//
// Everything below is read-only and stateless: no pb.* key, no LS access, no
// network. Probes are appended, measured in the same frame and removed.
function collectViewportDiagnostics() {
  const out = { at: new Date().toISOString() };
  const round = (n) => (typeof n === 'number' && isFinite(n) ? Math.round(n * 100) / 100 : null);
  const probes = [];
  const mk = (css) => {
    const el = document.createElement('div');
    // visibility:hidden, NOT display:none — a display-none box has no geometry
    // at all, so it would measure 0 and tell us nothing.
    el.style.cssText = 'visibility:hidden;pointer-events:none;position:absolute;top:0;left:0;width:1px;' + css;
    document.body.appendChild(el);
    probes.push(el);
    return el;
  };
  try {
    const de = document.documentElement;
    const cs = getComputedStyle(de);
    const scr = window.screen || {};
    out.screen = { w: round(scr.width), h: round(scr.height), avail: round(scr.availHeight), dpr: window.devicePixelRatio };
    out.layout = { innerW: round(window.innerWidth), innerH: round(window.innerHeight), clientH: round(de.clientHeight), clientW: round(de.clientWidth) };
    // Where the web view sits ON the screen. Load-bearing: a view that is 62px
    // short and anchored at the top is broken, while the same 62px-short view
    // offset 62px DOWN reaches the glass and is correct. `screen.height - innerH`
    // cannot tell those apart — it reads 62 for both — so the offset is the only
    // thing that distinguishes a fix from a failure.
    const sy = (typeof window.screenY === 'number') ? window.screenY
             : (typeof window.screenTop === 'number') ? window.screenTop : null;
    out.viewOffset = {
      screenY: sy == null ? null : round(sy),
      outerW: round(window.outerWidth), outerH: round(window.outerHeight)
    };
    const vv = window.visualViewport;
    out.visual = vv
      ? { w: round(vv.width), h: round(vv.height), offsetTop: round(vv.offsetTop), pageTop: round(vv.pageTop), scale: round(vv.scale) }
      : null;
    out.safeArea = {
      top: cs.getPropertyValue('--safe-top').trim() || '(unset)',
      bottom: cs.getPropertyValue('--safe-bottom').trim() || '(unset)',
      left: cs.getPropertyValue('--safe-left').trim() || '(unset)',
      right: cs.getPropertyValue('--safe-right').trim() || '(unset)'
    };
    // What does the device resolve each viewport unit to? This is the reading no
    // amount of reasoning from a desktop browser can substitute for.
    out.units = {};
    ['100vh', '100dvh', '100svh', '100lvh'].forEach(u => {
      const el = mk('height:' + u + ';');
      out.units[u] = round(el.getBoundingClientRect().height);
    });
    // A bare fixed overlay: does `position: fixed; inset: 0` reach the bottom?
    const fx = mk('position:fixed;inset:0;width:auto;height:auto;');
    const fr = fx.getBoundingClientRect();
    out.fixedProbe = { top: round(fr.top), bottom: round(fr.bottom), height: round(fr.height) };
    // The decisive ones: REAL sheets, run through the REAL cascade — the
    // standalone media query, the .pb-standalone class, .modal-panel's height,
    // all of it — measured where they actually land. Animation is disabled or we
    // would catch them mid slide-up transform.
    //
    // TWO probes, because they exercise different declarations. The plain panel
    // takes `height: calc(100% - 48px)`; the stock card takes `height: auto` +
    // `max-height`, and with an EMPTY body it just hugs 33px and would sit at the
    // bottom no matter how badly the height maths were broken. The tall filler is
    // what forces it against its ceiling, which is the state Jan is looking at.
    const mkSheet = (cls, fillerPx) => {
      const shell = document.createElement('div');
      shell.className = 'modal';
      shell.setAttribute('aria-hidden', 'true');
      shell.style.cssText = 'visibility:hidden;pointer-events:none;animation:none;';
      const panel = document.createElement('div');
      panel.className = cls;
      panel.style.animation = 'none';
      const body = document.createElement('div');
      body.className = 'modal-body';
      if (fillerPx) {
        const filler = document.createElement('div');
        filler.style.height = fillerPx + 'px';
        body.appendChild(filler);
      }
      panel.appendChild(body);
      shell.appendChild(panel);
      document.body.appendChild(shell);
      probes.push(shell);
      const mr = shell.getBoundingClientRect(), pr = panel.getBoundingClientRect();
      return {
        modalTop: round(mr.top), modalBottom: round(mr.bottom), modalHeight: round(mr.height),
        panelTop: round(pr.top), panelBottom: round(pr.bottom), panelHeight: round(pr.height),
        bodyPadBottom: getComputedStyle(body).paddingBottom
      };
    };
    out.sheetProbe = mkSheet('modal-panel', 0);
    out.cardProbe = mkSheet('modal-panel stock-detail-panel', 4000);
    out.mode = {
      standaloneQuery: !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches),
      navigatorStandalone: !!window.navigator.standalone,
      rootHasClass: de.classList.contains('pb-standalone'),
      ua: (navigator.userAgent || '').slice(0, 160)
    };
    // BUILD STAMP — what this page is ACTUALLY running, read live from the DOM.
    // Without it, "the meta did not take effect" and "the app is still booting an
    // old index.html" look identical from the outside, and they need completely
    // different fixes. iOS also captures the status-bar style when the icon is
    // added to the home screen and does not re-read it on launch, so the shipped
    // value and the applied value can legitimately disagree.
    const metaOf = (name) => {
      const el = document.querySelector('meta[name="' + name + '"]');
      return el ? (el.getAttribute('content') || '(empty)') : '(absent)';
    };
    out.build = {
      statusBar: metaOf('apple-mobile-web-app-status-bar-style'),
      viewport: metaOf('viewport'),
      swController: (navigator.serviceWorker && navigator.serviceWorker.controller) ? 'active' : 'none'
    };
    // Verdicts. NOT simply "every row should be 0" — read them in this order:
    //   glassBelowView  the one that matters: physical screen left uncovered BELOW
    //                   the web view. Needs screenY, which iOS may report as 0, so
    //                   it is null rather than wrong when unavailable.
    //   viewportVsScreen  view height vs screen. Non-zero is only a BUG when the
    //                   view is also anchored at the top; a view that is short but
    //                   offset down by the same amount reaches the glass and is fine.
    //   sheet/cardVsScreen  same caveat — they inherit the view's offset.
    //   sheetVsFixed    purely internal, and must always be 0: it says the sheet
    //                   agrees with the overlay box, which is the app's own job.
    const screenH = out.screen.h;
    const offY = out.viewOffset.screenY;
    out.verdict = {
      glassBelowView: (screenH != null && offY != null) ? round(screenH - (offY + out.layout.innerH)) : null,
      viewportVsScreen: screenH != null ? round(screenH - out.layout.innerH) : null,
      fixedVsScreen: screenH != null ? round(screenH - out.fixedProbe.bottom) : null,
      sheetVsScreen: screenH != null ? round(screenH - out.sheetProbe.panelBottom) : null,
      cardVsScreen: screenH != null ? round(screenH - out.cardProbe.panelBottom) : null,
      sheetVsFixed: round(out.fixedProbe.bottom - out.sheetProbe.panelBottom)
    };
  } catch (e) {
    out.error = String(e && e.message || e);
  } finally {
    probes.forEach(el => { try { el.remove(); } catch (_e) {} });
  }
  return out;
}
// Flattens the object into the label/value rows the card renders and the text
// the Copy button puts on the clipboard — one shape, so what Jan pastes is
// exactly what he sees.
// Which holdings are NOT contributing a "Today" figure, and why.
//
// This exists because every cause of "one stock's price will not load" renders
// identically, and none of them says anything. fetchQuoteBatch keeps failures out
// of its results and a fetchQuote that resolves null logs nothing; mergePrices is
// a shallow merge, so a missed symbol keeps rendering its last stored quote at a
// believable price; the row withholds the stale percentage; and the summary reads
// "N-1 of N" with nothing to tap. A symbol Yahoo cannot resolve, a Stooq
// end-of-day fallback carrying the previous session, and a quote the plausibility
// gate is holding back are three different bugs wearing the same face — these
// rows are what tell them apart. Read them in this order: src first (stooq or
// morningstar means the day figure is end-of-day by construction, not broken),
// then day (the quote's own session against the market's today), then the
// MISSED / HELD flags, which name a fetch failure and a guard rejection.
//
// Pure, and takes its clock, so it is unit-testable without a DOM.
function priceFeedRows(positions, prices, feedHealth, nowMs) {
  const health = feedHealth || {};
  const missed = new Set((health.missing || []).map(it => priceKey(it.market, it.ticker)));
  const held = health.held || {};
  const px = prices || {};
  const rows = [];
  const seen = new Set();
  const add = (market, ticker) => {
    const key = priceKey(market, ticker);
    if (seen.has(key)) return;                 // two lots of the same holding
    const q = px[key];
    // The same predicate the coverage note counts with (pb-views computeMarketSummary).
    const counted = !!q && isFinite(q.price)
      && typeof q.prevClose === 'number' && q.prevClose > 0
      && quoteTradedToday(q, market, nowMs)
      && (q.sessionDay == null || q.sessionDay === marketDayKey(nowMs, market));
    if (counted && !missed.has(key) && !held[key]) return;   // healthy, nothing to report
    // A market that has not traded today fails the today-gate for EVERY holding in
    // it, by construction — so before the bell a row here would carry no
    // information, and listing the whole book every morning is how a diagnostic
    // stops being read. computeMarketSummary suppresses its Today block for the
    // same reason. A quote that is missing outright, or one an explicit flag names,
    // is still a fault at any hour and stays.
    if (!regularSessionStartedToday(market, nowMs) && q && isFinite(q.price)
        && !missed.has(key) && !held[key]) return;
    seen.add(key);
    const bits = [];
    // Shown ENCODED, exactly as the url carries it: a doubled suffix or a stray
    // character is the whole point of printing it.
    bits.push('as ' + yahooSymbol(ticker, market));
    bits.push('src ' + ((q && q.source) || (q ? 'yahoo' : 'none')));
    bits.push('age ' + (q && q.fetchedAt ? fmtAgo(q.fetchedAt, nowMs) : 'never'));
    bits.push('day ' + ((q && q.sessionDay) || 'n/a') + ' vs ' + (marketDayKey(nowMs, market) || '?'));
    bits.push(quoteSessionState(q, market, nowMs));
    // What the LAST fetch attempt for this symbol actually got. This is the line
    // that separates "the feed is failing" from "the feed answers, but with an
    // older session than we hold" -- the dump cannot tell those apart otherwise.
    const att = health.attempts && health.attempts[key];
    const hhmm = (t) => (typeof t === 'number' && isFinite(t)) ? new Date(t).toISOString().slice(11, 16) + 'Z' : '?';
    if (!att) bits.push('try: none yet');
    else if (att.outcome === 'none') bits.push('try ' + fmtAgo(att.at, nowMs) + ': NO ANSWER');
    else if (att.outcome === 'older') bits.push('try ' + fmtAgo(att.at, nowMs) + ': DROPPED older reply (' + (att.src || '?')
      + ' day ' + (att.day || 'n/a') + ' tick ' + hhmm(att.tick) + ' vs held ' + hhmm(att.heldTick) + ')');
    else bits.push('try ' + fmtAgo(att.at, nowMs) + ': ' + att.outcome + ' (' + (att.src || '?') + ' day ' + (att.day || 'n/a')
      + ' tick ' + hhmm(att.tick) + ')');
    if (missed.has(key)) bits.push('MISSED SWEEP');
    if (held[key]) bits.push('HELD at ' + held[key].price);
    rows.push({ label: key, value: bits.join(' | ') });
  };
  (positions || []).forEach(p => add(p.market, p.ticker));
  // Anything the sweep missed that is not a holding (watchlist, alert, ribbon)
  // still belongs here — it is the same feed, and a proxy that is rate-limiting
  // one list is rate-limiting all of them.
  (health.missing || []).forEach(it => add(it.market, it.ticker));
  return rows;
}
function diagnosticsRows(d, cacheName) {
  if (!d) return [];
  const rows = [];
  const push = (label, value) => rows.push({ label, value: String(value) });
  const px = (n) => (n == null ? '-' : n + 'px');
  if (d.error) push('ERROR', d.error);
  // Build stamp first: if this does not match what was shipped, every geometry
  // number below describes an old build and should not be reasoned about.
  if (d.build) {
    push('status-bar meta', d.build.statusBar);
    push('viewport meta', d.build.viewport);
    push('sw / cache', d.build.swController + ' / ' + (cacheName || '(reading)'));
  }
  if (d.verdict) {
    push('Glass below view', d.verdict.glassBelowView == null ? '(no screenY)' : px(d.verdict.glassBelowView));
    push('Viewport vs screen', px(d.verdict.viewportVsScreen));
    push('Fixed vs screen', px(d.verdict.fixedVsScreen));
    push('Sheet vs screen', px(d.verdict.sheetVsScreen));
    push('Stock card vs screen', px(d.verdict.cardVsScreen));
    push('Sheet vs fixed', px(d.verdict.sheetVsFixed));
  }
  if (d.screen) push('screen', d.screen.w + ' x ' + d.screen.h + ' @' + d.screen.dpr + 'x (avail ' + d.screen.avail + ')');
  if (d.layout) push('inner / client', d.layout.innerW + ' x ' + d.layout.innerH + ' / ' + d.layout.clientH);
  if (d.viewOffset) push('view offset / outer', (d.viewOffset.screenY == null ? 'screenY n/a' : 'screenY ' + d.viewOffset.screenY)
    + ' / ' + d.viewOffset.outerW + ' x ' + d.viewOffset.outerH);
  push('visualViewport', d.visual ? (d.visual.w + ' x ' + d.visual.h + ' top ' + d.visual.offsetTop + ' scale ' + d.visual.scale) : '(none)');
  if (d.safeArea) push('safe t/b/l/r', [d.safeArea.top, d.safeArea.bottom, d.safeArea.left, d.safeArea.right].join(' / '));
  if (d.units) Object.keys(d.units).forEach(u => push(u, px(d.units[u])));
  if (d.fixedProbe) push('fixed inset:0', 'top ' + d.fixedProbe.top + ' bottom ' + d.fixedProbe.bottom);
  if (d.sheetProbe) {
    push('.modal', 'top ' + d.sheetProbe.modalTop + ' bottom ' + d.sheetProbe.modalBottom + ' h ' + d.sheetProbe.modalHeight);
    push('.modal-panel', 'top ' + d.sheetProbe.panelTop + ' bottom ' + d.sheetProbe.panelBottom + ' h ' + d.sheetProbe.panelHeight);
    push('sheet pad-bottom', d.sheetProbe.bodyPadBottom);
  }
  if (d.cardProbe) {
    push('.stock-detail-panel', 'top ' + d.cardProbe.panelTop + ' bottom ' + d.cardProbe.panelBottom + ' h ' + d.cardProbe.panelHeight);
    push('card pad-bottom', d.cardProbe.bodyPadBottom);
  }
  if (d.mode) {
    push('standalone', 'query ' + d.mode.standaloneQuery + ' / nav ' + d.mode.navigatorStandalone + ' / class ' + d.mode.rootHasClass);
    push('UA', d.mode.ua);
  }
  push('measured at', d.at);
  return rows;
}

// One theme, drawn small: a card with a total and its graph, over the theme's five colours.
function ThemePreview({ t }) {
  const h = React.createElement;
  const line = "M14 54 C22 52 26 46 34 47 S48 55 58 49 S74 35 84 38 S102 41 112 31 S130 25 138 22";
  return h("svg", { className: "theme-choice-preview", viewBox: "0 0 152 96", "aria-hidden": "true" },
    h("rect", { width: 152, height: 96, fill: t.page }),
    h("rect", { x: 8.5, y: 8.5, width: 135, height: 55, rx: 7, fill: t.card, stroke: t.line }),
    h("rect", { x: 16, y: 16, width: 26, height: 3, rx: 1.5, fill: t.dim }),
    h("rect", { x: 16, y: 23, width: 44, height: 7, rx: 2, fill: t.text }),
    h("rect", { x: 16, y: 34, width: 22, height: 4, rx: 2, fill: t.up }),
    h("path", { d: line + " V63 H14 Z", fill: t.graph || t.accent, opacity: 0.16 }),
    h("path", { d: line, fill: "none", stroke: t.graph || t.accent, strokeWidth: 2.2, strokeLinecap: "round" }),
    h("svg", { x: 8, y: 71, width: 136, height: 17, viewBox: "0 0 136 17" },
      t.colors.map((c, i) => h("rect", { key: c, x: i * 27.2, width: 27.3, height: 17, fill: c })),
      h("rect", { x: 0.5, y: 0.5, width: 135, height: 16, fill: "none", stroke: t.line })));
}
// One style, drawn small in the theme in use: the total over a list.
function LookPreview({ t, look }) {
  const h = React.createElement, modern = look === 'modern';
  const row = y => h("g", { key: y },
    modern ? (y > 50 && h("rect", { x: 8, y: y - 0.5, width: 136, height: 1, fill: t.line }))
           : h("rect", { x: 8.5, y: y + 0.5, width: 135, height: 15, rx: 5, fill: t.card, stroke: t.line }),
    h("rect", { x: 14, y: y + 4, width: 8, height: 8, rx: modern ? 1.5 : 3, fill: t.accent }),
    h("rect", { x: 27, y: y + 6.5, width: 30, height: 3, rx: modern ? 0.5 : 1.5, fill: t.text }),
    h("rect", { x: 112, y: y + 6.5, width: 26, height: 3, rx: modern ? 0.5 : 1.5, fill: t.up }));
  return h("svg", { className: "theme-choice-preview", viewBox: "0 0 152 96", "aria-hidden": "true" },
    h("rect", { width: 152, height: 96, fill: t.page }),
    modern ? h(React.Fragment, null,
      h("rect", { width: 152, height: 38, fill: t.band }),
      h("rect", { x: 9, y: 8, width: 34, height: 3, fill: t.dim }),
      h("rect", { x: 9, y: 15, width: 58, height: 8, rx: 1, fill: t.text }),
      h("rect", { x: 9, y: 28, width: 26, height: 3, fill: t.up }),
      h("rect", { x: 8, y: 46, width: 136, height: 60, rx: 3, fill: t.card, stroke: t.mode === 'light' ? t.line : 'none' }))
    : h(React.Fragment, null,
      h("rect", { x: 8.5, y: 6.5, width: 135, height: 35, rx: 7, fill: t.card, stroke: t.line }),
      h("rect", { x: 59, y: 11, width: 34, height: 3, rx: 1.5, fill: t.dim }),
      h("rect", { x: 50, y: 18, width: 52, height: 8, rx: 2, fill: t.text }),
      h("rect", { x: 59, y: 30.5, width: 34, height: 7, rx: 3.5, fill: t.line }),
      h("rect", { x: 64, y: 32.5, width: 24, height: 3, rx: 1.5, fill: t.up })),
    (modern ? [46, 62, 78, 94] : [46, 65, 84]).map(row));
}
function SettingsModal({ fxRates, onRefreshFx, feedHealth,
                        positions, contributions, onExport, onExportHoldings, onImport, cloudBackup, onDeleteHoldings,
                        tabOrder, hiddenTabs,
                        pushStatus, onConnectPush, onTestPush, onDisconnectPush,
                        onConnectPriceServer, onDisconnectPriceServer, onClose }) {
  const { Icon, fmt, fmtCcy, useBodyScrollLock, formatCode, normalizeCode, positionDisplayName, DEFAULT_TAB_ORDER, MARKET_LABELS, TAB_ALWAYS_VISIBLE } = window.PBApp;
  const prices = PBStore.usePricesMap();
  // Settings edited here are read/written directly on the store (no prop-drilling).
  const displayCurrency = PBStore.useSetting('displayCurrency');
  const ribbonItems = PBStore.useSetting('ribbonItems');
  const ribbonMode = PBStore.useSetting('ribbonMode');
  const perplexityKey = PBStore.useSetting('perplexityKey');
  const pushBackend = PBStore.useSetting('pushBackend');
  const priceServer = PBStore.useSetting('priceServer');
  const iconTheme = PBStore.useSetting('iconTheme');
  const theme = appTheme(PBStore.useSetting('theme'));
  const look = PBStore.useSetting('look') === 'classic' ? 'classic' : 'modern';
  const ownDonut = theme.donut && theme.donut.name;
  const donutPalette = PBStore.useSetting('donutPalette');
  const donutTopN = PBStore.useSetting('donutTopN');
  const previewMode = PBStore.useSetting('previewMode');
  const [refreshing, setRefreshing] = useState(false);
  const [activeSection, setActiveSection] = useState('display');
  const [selectedDel, setSelectedDel] = useState(() => new Set());
  const [confirmDel, setConfirmDel] = useState(false);
  const [pkDraft, setPkDraft] = useState(perplexityKey || '');
  const [pkReveal, setPkReveal] = useState(false);
  const [pushDraft, setPushDraft] = useState(pushBackend || '');
  const [psDraft, setPsDraft] = useState(priceServer || '');
  const [workerState, setWorkerState] = useState(null); // PBData.workerStatus of the Worker in use
  const [psCheck, setPsCheck] = useState(null); // null | { pending: true } | the probe's outcome
  const [restoreCode, setRestoreCode] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreErr, setRestoreErr] = useState('');
  const [codeCopied, setCodeCopied] = useState(false);
  const [codeReveal, setCodeReveal] = useState(false);
  const [diag, setDiag] = useState(null);
  const [diagCache, setDiagCache] = useState(null);
  const [diagCopied, setDiagCopied] = useState(false);
  const [exportMarkets, setExportMarkets] = useState([]);
  const [exportCopied, setExportCopied] = useState(false);
  const fileInputRef = useRef(null);
  const panelRef = useRef(null);
  // Settings is a centered dialog (premium app feel), not a swipe-down sheet,
  // so it doesn't use useSwipeDownToClose — close via the X or backdrop.
  useBodyScrollLock();
  useEffect(() => { setPkDraft(perplexityKey || ''); }, [perplexityKey]);
  useEffect(() => { setPushDraft(pushBackend || ''); }, [pushBackend]);
  useEffect(() => { setPsDraft(priceServer || ''); }, [priceServer]);
  // Measured on entry to the section, not on mount: the probes touch the DOM, so
  // they should only run when someone is actually looking at the readout.
  useEffect(() => {
    if (activeSection !== 'diagnostics') return;
    setDiagCopied(false);
    setDiag(collectViewportDiagnostics());
    // The cache name is the only async part of the build stamp, so it is read
    // separately rather than making the measurement itself async (the probes must
    // be appended, measured and removed inside one frame). `caches` is absent on
    // insecure origins and in some harness contexts — degrade, never throw.
    let alive = true;
    (async () => {
      let name = '(unavailable)';
      try {
        if (window.caches && caches.keys) {
          const keys = await caches.keys();
          name = keys.filter(k => k.startsWith('playbook-shell-')).join(', ') || '(none)';
        }
      } catch (_e) { name = '(error)'; }
      if (alive) setDiagCache(name);
    })();
    return () => { alive = false; };
  }, [activeSection]);
  const diagRows = useMemo(() => diagnosticsRows(diag, diagCache), [diag, diagCache]);
  // Only while the section is open: `diag` is null until the measuring effect
  // above runs, and it changes again on Re-measure, so the scan refreshes with
  // the rest of the readout instead of running behind a screen nobody is on.
  const feedRows = useMemo(
    () => (activeSection === 'diagnostics' ? priceFeedRows(positions, prices, feedHealth, Date.now()) : []),
    [activeSection, diag, positions, prices, feedHealth]
  );
  const diagText = useMemo(
    () => diagRows.map(r => r.label + ': ' + r.value)
      .concat(feedRows.length ? ['', 'PRICE FEED'] : ['', 'PRICE FEED: all holdings current'])
      .concat(feedRows.map(r => r.label + ': ' + r.value))
      .join('\n'),
    [diagRows, feedRows]
  );
  const copyDiag = async () => {
    try {
      await navigator.clipboard.writeText(diagText);
      setDiagCopied(true);
      setTimeout(() => setDiagCopied(false), 2000);
    } catch (_e) { setDiagCopied(false); }
  };
  const refresh = async () => {
    setRefreshing(true);
    try { await onRefreshFx(); } finally { setRefreshing(false); }
  };
  const rates = fxRates?.rates || {};
  // Connections (AI news + push) handlers
  const pkConfigured = !!perplexityKey;
  const savePk = () => PBStore.setSetting('perplexityKey', pkDraft.trim());
  const clearPk = () => { setPkDraft(''); PBStore.setSetting('perplexityKey', ''); };
  // Price server: App probes the URL and saves it only if a real quote came back
  // (a typo would otherwise route every price at a dead host); the toast saying
  // why it failed is App's too (useToastEvents). This keeps only the card's state.
  const workerBase = priceServer || pushBackend || '';
  useEffect(() => {
    if (activeSection !== 'connections' || !workerBase) { setWorkerState(null); return; }
    let live = true;
    PBData.workerStatus(workerBase).then(r => { if (live) setWorkerState(r); });
    return () => { live = false; };
  }, [activeSection, workerBase]);
  const connectPriceServer = async () => {
    if (!onConnectPriceServer) return;
    setPsCheck({ pending: true });
    let out = null;
    try { out = await onConnectPriceServer(psDraft); } catch (_e) { out = null; }
    setPsCheck(out || { ok: false });
  };
  const clearPriceServer = () => {
    setPsDraft(''); setPsCheck(null);
    if (onDisconnectPriceServer) onDisconnectPriceServer();
  };
  // Cloud backup handlers
  const cb = cloudBackup || {};
  const cbStatusLabel = {
    syncing: 'Syncing…', synced: 'Backed up', idle: 'Connected', error: 'Backend URL needed', off: 'Off'
  }[cb.status] || 'Off';
  const copyCode = async () => {
    try { await navigator.clipboard.writeText(formatCode(cb.code || '')); setCodeCopied(true); setTimeout(() => setCodeCopied(false), 1500); }
    catch (_e) { setCodeReveal(true); } // clipboard blocked — at least reveal it to copy by hand
  };
  const doRestore = async () => {
    setRestoreErr(''); setRestoreBusy(true);
    try { await cb.restore(restoreCode); /* reloads on success */ }
    catch (e) { setRestoreErr(e.message || 'Restore failed'); setRestoreBusy(false); }
  };
  // iOS-Settings-style sidebar: each section carries a colored icon tile and
  // lives in a labelled cluster. Tints stay inside the app palette so the rail
  // reads branded, not candy.
  const sections = [
    { key: 'display', label: 'Currency', icon: 'globe', tint: 'var(--blue)', group: 'General' },
    { key: 'appearance', label: 'Appearance', icon: 'image', tint: 'var(--purple)', group: 'General' },
    { key: 'tabs', label: 'Tabs', icon: 'list', tint: '#64748b', group: 'General' },
    { key: 'ribbon', label: 'Ribbon', icon: 'activity', tint: 'var(--amber)', group: 'General' },
    { key: 'fx', label: 'FX Rates', icon: 'refresh', tint: 'var(--emerald)', group: 'Portfolio' },
    { key: 'holdings', label: 'Holdings', icon: 'briefcase', tint: 'var(--brand)', group: 'Portfolio' },
    { key: 'export', label: 'Export holdings', icon: 'share', tint: '#0d9488', group: 'Portfolio' },
    { key: 'preview', label: 'Preview', icon: 'eye', tint: '#0ea5e9', group: 'Portfolio' },
    { key: 'connections', label: 'Connections', icon: 'link', tint: 'var(--rose)', group: 'Data & sync' },
    { key: 'data', label: 'Data', icon: 'download', tint: '#71717a', group: 'Data & sync' },
    { key: 'diagnostics', label: 'Diagnostics', icon: 'gauge', tint: '#94a3b8', group: 'Data & sync' },
  ];
  const navGroups = [];
  sections.forEach(s => {
    const last = navGroups[navGroups.length - 1];
    if (!last || last.title !== s.group) navGroups.push({ title: s.group, items: [s] });
    else last.items.push(s);
  });
  const toggleTabHidden = (key) => {
    if (key === TAB_ALWAYS_VISIBLE) return;
    const hidden = (hiddenTabs || []);
    PBStore.setSetting('hiddenTabs', hidden.includes(key) ? hidden.filter(k => k !== key) : [...hidden, key]);
  };
  // Group positions by market for the delete tool, ordered like the Holdings tabs.
  const marketOrder = MARKETS.map(m => m.value);
  const delGroups = Array.from(new Set(positions.map(p => p.market)))
    .sort((a, b) => marketOrder.indexOf(a) - marketOrder.indexOf(b))
    .map(mkt => ({
      market: mkt,
      label: MARKET_LABELS[mkt] || mkt,
      rows: positions.filter(p => p.market === mkt),
    }));
  const toggleDel = (id) => setSelectedDel(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const toggleDelMarket = (rows) => setSelectedDel(prev => {
    const next = new Set(prev);
    const allSel = rows.every(r => next.has(r.id));
    rows.forEach(r => allSel ? next.delete(r.id) : next.add(r.id));
    return next;
  });
  const selectedRows = positions.filter(p => selectedDel.has(p.id));
  // Delete is a two-step in-dialog confirm (premium feel — no jarring browser
  // confirm()). The trash button arms `confirmDel`, which swaps the list for a
  // confirmation panel; only its red "Delete" commits.
  const doDeleteHoldings = () => {
    const ids = Array.from(selectedDel);
    if (ids.length === 0 || !onDeleteHoldings) { setConfirmDel(false); return; }
    onDeleteHoldings(ids);
    setSelectedDel(new Set());
    setConfirmDel(false);
  };
  const holdingValue = (p) => {
    const q = prices[priceKey(p.market, p.ticker)];
    const px = q && isFinite(q.price) ? q.price : (isFinite(p.costBasis) ? p.costBasis : null);
    return px == null ? null : px * p.shares;
  };
  // Settings -> Export holdings. [] = all markets; otherwise the chosen ones.
  const exportTable = useMemo(() => activeSection !== 'export' ? null : PBCore.buildHoldingsTable(positions, prices, {
    rates: fxRates?.rates || null,
    displayCurrency,
    markets: exportMarkets,
    marketOrder: MARKETS.map(m => m.value),
    nameOf: p => positionDisplayName(p, p.market, prices[priceKey(p.market, p.ticker)]),
  }), [activeSection, positions, prices, fxRates, displayCurrency, exportMarkets]);
  const toggleExportMarket = (mkt) => setExportMarkets(prev => {
    const next = prev.includes(mkt) ? prev.filter(m => m !== mkt) : [...prev, mkt];
    // Every market ticked is the same table as "All holdings" - say so in the UI.
    const present = new Set(positions.map(p => p.market));
    return next.length >= present.size && Array.from(present).every(m => next.includes(m)) ? [] : next;
  });
  const fmtShares = n => (n == null || !isFinite(n)) ? "\u2014" : n.toLocaleString('en-US', { maximumFractionDigits: 8 });
  const copyExport = async () => {
    if (!exportTable) return;
    try {
      await navigator.clipboard.writeText(PBCore.holdingsTableText(exportTable, '\t'));
      setExportCopied(true);
      setTimeout(() => setExportCopied(false), 1800);
    } catch (_e) { setExportCopied(false); }
  };
  const downloadExport = () => {
    if (!exportTable || !onExportHoldings) return;
    const scope = exportMarkets.length ? exportTable.markets.join('-') : 'all';
    onExportHoldings(PBCore.holdingsTableText(exportTable, ','), `playbook-holdings-${scope}-${PBCore.localDateKey()}.csv`);
  };
  const activeLabel = (sections.find(s => s.key === activeSection) || {}).label || '';
  return React.createElement("div", { className: "settings-overlay" },
    React.createElement("div", { className: "settings-backdrop", onClick: onClose }),
    React.createElement("div", { className: "settings-dialog", ref: panelRef },
      React.createElement("div", { className: "settings-dialog-header" },
        React.createElement("div", { className: "settings-logo" }, React.createElement(Icon, { name: "settings", size: 18 })),
        React.createElement("div", { className: "settings-dialog-titles" },
          React.createElement("div", { className: "settings-dialog-title" }, "Settings"),
          React.createElement("div", { className: "settings-dialog-sub" }, "Preferences \xB7 portfolio \xB7 data")),
        React.createElement("button", { className: "modal-close", onClick: onClose, 'aria-label': "Close" },
          React.createElement(Icon, { name: "x" })
        )
      ),
      React.createElement("div", { className: "settings-dialog-body" },
        React.createElement("nav", { className: "settings-nav", "aria-label": "Settings sections" },
          navGroups.map(g => React.createElement("div", { className: "settings-nav-group", key: g.title },
            React.createElement("div", { className: "settings-nav-group-title" }, g.title),
            g.items.map(s => React.createElement("button", {
              key: s.key,
              className: `settings-nav-item ${activeSection === s.key ? 'active' : ''}`,
              "aria-current": activeSection === s.key ? 'page' : undefined,
              onClick: () => setActiveSection(s.key)
            },
              React.createElement("span", { className: "settings-nav-ico", style: { background: s.tint } },
                React.createElement(Icon, { name: s.icon, size: 13 })),
              React.createElement("span", { className: "settings-nav-label" }, s.label)))))
        ),
        React.createElement("div", { className: "settings-content" + (activeSection === 'holdings' && positions.length > 0 && !confirmDel ? " has-sticky-bar" : "") },
        React.createElement("div", { className: "settings-content-title" }, activeLabel),
        activeSection === 'display' && React.createElement("div", { className: "settings-section" },
          React.createElement("div", { className: "settings-row" },
            React.createElement("div", { className: "settings-row-label" },
              React.createElement("div", { className: "settings-row-title" }, "Display currency"),
              React.createElement("div", { className: "settings-row-desc" }, "Portfolio totals and FX shown in this currency")
            ),
            React.createElement("select", {
              value: displayCurrency,
              onChange: e => PBStore.setSetting('displayCurrency', e.target.value),
              style: { width: 'auto', minWidth: 110 }
            }, DISPLAY_CURRENCIES.map(c => React.createElement("option", {
              key: c.code, value: c.code
            }, c.sym + " " + c.code)))
          ),
          React.createElement("div", { className: "settings-info-box" },
            React.createElement("div", { className: "settings-info-title" },
              React.createElement(Icon, { name: "globe", size: 12 }), " How forex gain and loss is worked out"),
            React.createElement("div", { className: "settings-info-body" },
              "What you paid for shares in another currency, at today\u2019s rate, less the same at the rate on the days you bought them. Shares you paid for in ", displayCurrency, " have none. The rate updates every few minutes.")
          )
        ),
        activeSection === 'preview' && React.createElement("div", { className: "settings-section" },
          React.createElement("div", { className: "settings-row mb-3" },
            React.createElement("div", { className: "settings-row-label" },
              React.createElement("div", { className: "settings-row-title" }, "Preview mode"),
              React.createElement("div", { className: "settings-row-desc" },
                "Show the app with a realistic demo portfolio — trendy stocks across every market and sector, live prices, invented sizes. Your real holdings stay untouched and hidden while it's on; editing is disabled.")
            ),
            React.createElement("div", { className: "seg-toggle", style: { flex: '0 0 auto', minWidth: 168 } },
              React.createElement("button", {
                type: "button",
                className: "seg-opt" + (!previewMode ? " active" : ""),
                onClick: () => PBStore.setSetting('previewMode', false),
                "aria-pressed": !previewMode
              }, "Off"),
              React.createElement("button", {
                type: "button",
                className: "seg-opt" + (previewMode ? " active" : ""),
                onClick: () => PBStore.setSetting('previewMode', true),
                "aria-pressed": previewMode
              }, "On")
            )
          ),
          previewMode && React.createElement("div", { className: "settings-row-desc" },
            "Preview is on — a \"Preview\" pill shows in the header. Alerts pause while it's on.")
        ),
        activeSection === 'appearance' && React.createElement("div", { className: "settings-section" },
          React.createElement("div", { className: "settings-section-title" }, "Theme"),
          React.createElement("div", { className: "icon-choice-grid mb-3" },
            APP_THEMES.map(t => React.createElement("button", {
                key: t.key,
                type: "button",
                className: "icon-choice theme-choice" + (t === theme ? " active" : ""),
                onClick: () => PBStore.setSetting('theme', t.key),
                "aria-pressed": t === theme
              },
              React.createElement(ThemePreview, { t }),
              React.createElement("span", { className: "icon-choice-label" }, t.label),
              t === theme && React.createElement("span", { className: "icon-choice-check" },
                React.createElement(Icon, { name: "check", size: 13 }))))
          ),
          React.createElement("div", { className: "settings-section-title mb-1" }, "Style"),
          React.createElement("div", { className: "settings-row-desc mb-3" }, "The shapes and the lettering. Goes with any theme."),
          React.createElement("div", { className: "icon-choice-grid mb-3" },
            [['modern', 'Modern'], ['classic', 'Classic']].map(([key, label]) => React.createElement("button", {
                key,
                type: "button",
                className: "icon-choice theme-choice" + (key === look ? " active" : ""),
                onClick: () => PBStore.setSetting('look', key),
                "aria-pressed": key === look
              },
              React.createElement(LookPreview, { t: theme, look: key }),
              React.createElement("span", { className: "icon-choice-label" }, label),
              key === look && React.createElement("span", { className: "icon-choice-check" },
                React.createElement(Icon, { name: "check", size: 13 }))))
          ),
          React.createElement("div", { className: "settings-section-title mb-1" }, "Home-screen icon"),
          React.createElement("div", { className: "settings-row-desc mb-3" },
            "Pick the app icon for your phone's home screen, the browser tab, and PWA install. On iPhone, remove and re-add Playbook to the Home Screen after switching to refresh the icon."),
          React.createElement("div", { className: "icon-choice-grid" },
            [
              { key: 'dark',  label: 'Dark',  tile: '#0B0B10', muted: '#3A3A52' },
              { key: 'light', label: 'Light', tile: '#FFFFFF', muted: '#C9CBDB' }
            ].map(opt => {
              const active = (iconTheme || 'dark') === opt.key;
              return React.createElement("button", {
                key: opt.key,
                type: "button",
                className: `icon-choice ${active ? 'active' : ''}`,
                onClick: () => PBStore.setSetting('iconTheme', opt.key),
                "aria-pressed": active
              },
                React.createElement("svg", { className: "icon-choice-tile", viewBox: "0 0 512 512", width: 76, height: 76, "aria-hidden": "true" },
                  React.createElement("rect", { width: 512, height: 512, rx: 114, fill: opt.tile }),
                  React.createElement("rect", { x: 142, y: 260, width: 56, height: 120, rx: 18, fill: opt.muted }),
                  React.createElement("rect", { x: 228, y: 180, width: 56, height: 200, rx: 18, fill: "#5A5AD0" }),
                  React.createElement("rect", { x: 314, y: 90, width: 56, height: 290, rx: 18, fill: "#6E6EF0" })
                ),
                React.createElement("span", { className: "icon-choice-label" }, opt.label),
                active && React.createElement("span", { className: "icon-choice-check" },
                  React.createElement(Icon, { name: "check", size: 13 }))
              );
            })
          ),
          React.createElement("div", { className: "settings-section-title mb-1", style: { marginTop: 20 } }, "Allocation chart"),
          React.createElement("div", { className: "settings-row" },
            React.createElement("div", { className: "settings-row-label" },
              React.createElement("div", { className: "settings-row-title" }, "Colour scale"),
              React.createElement("div", { className: "settings-row-desc" },
                (donutPalette === 'indigo')
                  ? (ownDonut ? ownDonut + " — this theme's own colours, a distinct shade per holding."
                    : "Indigo — the brand's periwinkle→blue gradient, a distinct shade per holding.")
                  : "Spectrum — a distinct colour per holding across the full palette.")
            ),
            React.createElement("div", { className: "seg-toggle", style: { flex: '0 0 auto', minWidth: 168 } },
              React.createElement("button", {
                type: "button",
                className: "seg-opt" + (donutPalette !== 'indigo' ? " active" : ""),
                onClick: () => PBStore.setSetting('donutPalette', 'spectrum'),
                "aria-pressed": donutPalette !== 'indigo'
              }, "Spectrum"),
              React.createElement("button", {
                type: "button",
                className: "seg-opt" + (donutPalette === 'indigo' ? " active" : ""),
                onClick: () => PBStore.setSetting('donutPalette', 'indigo'),
                "aria-pressed": donutPalette === 'indigo'
              }, ownDonut || "Indigo")
            )
          ),
          React.createElement("div", { className: "settings-row", style: { marginTop: 14 } },
            React.createElement("div", { className: "settings-row-label" },
              React.createElement("div", { className: "settings-row-title" }, "Holdings shown"),
              React.createElement("div", { className: "settings-row-desc" },
                "Show your largest holdings individually; the rest combine into “Other”. Sectors and markets are never grouped.")
            ),
            React.createElement("select", {
              value: String(donutTopN),
              onChange: e => PBStore.setSetting('donutTopN', parseInt(e.target.value, 10)),
              style: { width: 'auto', minWidth: 110 }
            },
              React.createElement("option", { value: "0" }, "All"),
              [5, 8, 10, 12, 15, 20, 30].map(nn => React.createElement("option", { key: nn, value: String(nn) }, "Top " + nn)))
          )
        ),
        activeSection === 'tabs' && React.createElement("div", { className: "settings-section" },
          React.createElement("div", { className: "settings-section-title mb-1" }, "Navigation tabs"),
          React.createElement("div", { className: "settings-row-desc mb-3" },
            "Drag the handle to reorder, and tap the eye to hide tabs you don't use. Dashboard is always shown."),
          React.createElement(TabReorderList, {
            tabOrder: (tabOrder || DEFAULT_TAB_ORDER),
            hiddenTabs: hiddenTabs,
            onToggleHidden: toggleTabHidden
          })
        ),
        activeSection === 'ribbon' && React.createElement("div", { className: "settings-section" },
          React.createElement("div", { className: "settings-row mb-3" },
            React.createElement("div", { className: "settings-row-label" },
              React.createElement("div", { className: "settings-row-title" }, "Display mode"),
              React.createElement("div", { className: "settings-row-desc" },
                ribbonItems.length <= 3
                  ? "With 3 or fewer items, pills display in a row."
                  : "Choose how extra pills are laid out.")
            ),
            ribbonItems.length > 3 && React.createElement("select", {
              value: ribbonMode,
              onChange: e => PBStore.setSetting('ribbonMode', e.target.value),
              style: { width: 'auto', minWidth: 110 }
            },
              React.createElement("option", { value: "rows" }, "Rows of 3"),
              React.createElement("option", { value: "marquee" }, "Scrolling ticker"))
          ),
          React.createElement("div", { className: "settings-section-title mb-2" }, "Select items"),
          React.createElement("div", { className: "settings-row-desc mb-3" }, "Tap to toggle. Open any item from the ribbon for its chart, a plain-English explanation, and price alerts."),
          [
            { id: 'markets', label: 'Indices, commodities & crypto' },
            { id: 'macro',   label: 'Macro & rates' }
          ].map(grp => {
            const items = RIBBON_CATALOG.filter(i => (i.group || 'markets') === grp.id);
            if (!items.length) return null;
            return React.createElement(React.Fragment, { key: grp.id },
              React.createElement("div", { className: "ribbon-catalog-subhead" }, grp.label),
              React.createElement("div", { className: "ribbon-catalog-grid" },
                items.map(item => {
                  const active = ribbonItems.includes(item.key);
                  return React.createElement("button", {
                    key: item.key,
                    className: `ribbon-catalog-item ${active ? 'active' : ''}`,
                    onClick: () => {
                      if (active) PBStore.setSetting('ribbonItems', ribbonItems.filter(k => k !== item.key));
                      else PBStore.setSetting('ribbonItems', [...ribbonItems, item.key]);
                    }
                  },
                    React.createElement("span", { className: "ribbon-catalog-short" }, item.short),
                    React.createElement("span", { className: "ribbon-catalog-name" }, item.label)
                  );
                })
              )
            );
          })
        ),
        activeSection === 'fx' && React.createElement("div", { className: "settings-section" },
          React.createElement("div", { className: "flex justify-between items-center mb-3" },
            React.createElement("div", { className: "settings-section-title" }, "Live exchange rates"),
            React.createElement("button", {
              className: `btn btn-secondary btn-sm ${refreshing ? 'spin' : ''}`,
              onClick: refresh, disabled: refreshing
            }, React.createElement(Icon, { name: "refresh", size: 12 }),
               refreshing ? " Refreshing..." : " Refresh now")
          ),
          fxRates ? React.createElement(React.Fragment, null,
            React.createElement("div", { className: "card", style: { padding: 0, overflow: 'hidden' } },
              DISPLAY_CURRENCIES.filter(c => c.code !== displayCurrency).map((c, i, arr) => {
                const one = convertCcy(1, c.code, displayCurrency, rates);
                return React.createElement("div", { key: c.code, className: "fx-rate-row",
                  style: i < arr.length - 1 ? { borderBottom: '1px solid var(--border)' } : {} },
                  React.createElement("span", { className: "from" },
                    React.createElement("span", { className: "mono", style: { fontWeight: 600 } }, c.code),
                    React.createElement("span", { className: "text-dim text-xs" }, " · " + c.label)
                  ),
                  React.createElement("span", { className: "arrow" }, "→"),
                  React.createElement("span", { className: "rate mono" },
                    one != null ? (CURRENCY_SYMBOLS[displayCurrency] + one.toLocaleString('en-US', { maximumFractionDigits: 4 })) : '—'
                  )
                );
              })
            ),
            React.createElement("div", { className: "text-xs text-dim mt-2" },
              "Source: ", fxRates.source, " · fetched ",
              new Date(fxRates.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            )
          ) : React.createElement("div", { className: "settings-empty" },
            React.createElement(Icon, { name: "refresh", size: 24 }),
            React.createElement("p", null, "Rates not loaded — tap Refresh now.")
          )
        ),
        activeSection === 'holdings' && React.createElement("div", { className: "settings-section" },
          positions.length === 0
            ? React.createElement("div", { className: "settings-empty" },
                React.createElement(Icon, { name: "briefcase", size: 24 }),
                React.createElement("p", null, "No holdings to manage yet."))
          : confirmDel
            // ── Step 2: confirmation panel (replaces the list while armed) ──
            ? React.createElement("div", { className: "hm-confirm" },
                React.createElement("div", { className: "hm-confirm-icon" },
                  React.createElement(Icon, { name: "trash", size: 22 })),
                React.createElement("div", { className: "hm-confirm-title" },
                  "Delete ", selectedRows.length, " holding", selectedRows.length === 1 ? "" : "s", "?"),
                React.createElement("div", { className: "hm-confirm-body" },
                  "This permanently removes the position", selectedRows.length === 1 ? "" : "s",
                  " without recording a sale and can't be undone."),
                React.createElement("div", { className: "hm-confirm-list" },
                  selectedRows.map(p => {
                    const nm = positionDisplayName(p, p.market);
                    return React.createElement("div", { key: p.id, className: "hm-confirm-chip" },
                      React.createElement("span", { className: "hm-chip-tkr" }, p.ticker),
                      nm && nm !== p.ticker ? React.createElement("span", { className: "hm-chip-name" }, nm) : null,
                      React.createElement("span", { className: "hm-chip-mkt" }, MARKET_LABELS[p.market] || p.market));
                  })),
                React.createElement("div", { className: "hm-confirm-actions" },
                  React.createElement("button", { className: "btn btn-ghost", onClick: () => setConfirmDel(false) }, "Cancel"),
                  React.createElement("button", { className: "btn btn-danger", onClick: doDeleteHoldings },
                    React.createElement(Icon, { name: "trash", size: 14 }),
                    " Delete ", selectedRows.length, " holding", selectedRows.length === 1 ? "" : "s"))
              )
            // ── Step 1: premium selectable list ──
            : React.createElement(React.Fragment, null,
                React.createElement("div", { className: "settings-row-desc mb-3" },
                  "Select holdings to permanently delete. This removes positions without recording a sale — use ", React.createElement("b", null, "Sell"), " on the Holdings screen if you actually sold one."),
                React.createElement("div", { className: "hm-list" },
                  delGroups.map(g => {
                    const allSel = g.rows.every(r => selectedDel.has(r.id));
                    return React.createElement("div", { key: g.market, className: "hm-group" },
                      React.createElement("div", { className: "hm-group-head" },
                        React.createElement("span", { className: "hm-group-title" }, g.label),
                        React.createElement("span", { className: "hm-group-count" }, g.rows.length),
                        React.createElement("button", {
                          className: "hm-selectall", type: "button",
                          onClick: () => toggleDelMarket(g.rows)
                        }, allSel ? "Deselect all" : "Select all")),
                      React.createElement("div", { className: "hm-rows" },
                        g.rows.map(p => {
                          const nm = positionDisplayName(p, p.market);
                          const sel = selectedDel.has(p.id);
                          const val = holdingValue(p);
                          return React.createElement("button", {
                            key: p.id, type: "button",
                            className: "hm-row" + (sel ? " sel" : ""),
                            "aria-pressed": sel,
                            onClick: () => toggleDel(p.id)
                          },
                            React.createElement("span", { className: "hm-check" + (sel ? " on" : "") },
                              sel ? React.createElement(Icon, { name: "check", size: 13 }) : null),
                            React.createElement("span", { className: "hm-row-main" },
                              React.createElement("span", { className: "hm-row-tkr" }, p.ticker),
                              nm && nm !== p.ticker ? React.createElement("span", { className: "hm-row-name" }, nm) : null),
                            React.createElement("span", { className: "hm-row-meta" },
                              React.createElement("span", { className: "hm-row-val" }, val == null ? "—" : fmt(val, p.market)),
                              React.createElement("span", { className: "hm-row-qty" }, p.shares, " sh")));
                        })));
                  })),
                React.createElement("div", { className: "hm-bar" },
                  React.createElement("span", { className: "hm-bar-count" },
                    selectedDel.size > 0 ? selectedDel.size + " selected" : "None selected"),
                  React.createElement("div", { className: "hm-bar-actions" },
                    React.createElement("button", {
                      className: "btn btn-ghost btn-sm",
                      disabled: selectedDel.size === 0,
                      onClick: () => setSelectedDel(new Set())
                    }, "Clear"),
                    React.createElement("button", {
                      className: "btn btn-danger btn-sm",
                      disabled: selectedDel.size === 0,
                      onClick: () => setConfirmDel(true)
                    }, React.createElement(Icon, { name: "trash", size: 13 }),
                       selectedDel.size > 0 ? " Delete (" + selectedDel.size + ")" : " Delete")))
              )
        ),
        // --- Export holdings ----------------------------------------------
        // A plain table of the holdings for the chosen markets (or all). The
        // numbers come from PBCore.buildHoldingsTable so they match the money
        // math used everywhere else; this view only lays them out. Read-only.
        activeSection === 'export' && React.createElement("div", { className: "settings-section" },
          positions.length === 0
            ? React.createElement("div", { className: "settings-empty" },
                React.createElement(Icon, { name: "briefcase", size: 24 }),
                React.createElement("p", null, "No holdings to export yet."))
            : React.createElement(React.Fragment, null,
                React.createElement("div", { className: "settings-row-desc mb-3" },
                  "Choose which markets to include, then download the table as a CSV file (opens in Excel, Numbers or Google Sheets) or copy it to paste straight into a spreadsheet."),
                React.createElement("div", { className: "hx-chips", role: "group", "aria-label": "Markets to export" },
                  React.createElement("button", {
                    type: "button", className: "hx-chip" + (exportMarkets.length === 0 ? " on" : ""),
                    "aria-pressed": exportMarkets.length === 0,
                    onClick: () => setExportMarkets([])
                  }, "All holdings", React.createElement("span", { className: "hx-chip-n" }, positions.length)),
                  delGroups.map(g => {
                    const on = exportMarkets.includes(g.market);
                    return React.createElement("button", {
                      key: g.market, type: "button", className: "hx-chip" + (on ? " on" : ""),
                      "aria-pressed": on,
                      onClick: () => toggleExportMarket(g.market)
                    }, g.label, React.createElement("span", { className: "hx-chip-n" }, g.rows.length));
                  })),
                React.createElement("div", { className: "hx-scroll" },
                  React.createElement("table", { className: "hx-table" },
                    React.createElement("thead", null,
                      React.createElement("tr", null,
                        React.createElement("th", { scope: "col" }, "Stock"),
                        React.createElement("th", { scope: "col", className: "num" }, "Purchase price"),
                        React.createElement("th", { scope: "col", className: "num" }, "Shares"),
                        React.createElement("th", { scope: "col", className: "num" }, "Purchase value"),
                        React.createElement("th", { scope: "col", className: "num" }, "% of portfolio"))),
                    React.createElement("tbody", null,
                      exportTable.rows.map(r => React.createElement("tr", { key: r.id != null ? r.id : r.market + ':' + r.ticker },
                        React.createElement("td", null,
                          React.createElement("span", { className: "hx-name" }, r.name),
                          React.createElement("span", { className: "hx-tkr" }, r.ticker, " \xB7 ", MARKET_LABELS[r.market] || r.market)),
                        React.createElement("td", { className: "num" }, fmtCcy(r.purchasePrice, r.currency)),
                        React.createElement("td", { className: "num" }, fmtShares(r.shares)),
                        React.createElement("td", { className: "num" }, fmtCcy(r.purchaseValue, r.currency)),
                        React.createElement("td", { className: "num" }, r.pctOfPortfolio == null ? "\u2014" : r.pctOfPortfolio.toFixed(2) + "%")))),
                    React.createElement("tfoot", null,
                      React.createElement("tr", null,
                        React.createElement("td", null, "Total \xB7 ", exportTable.rows.length, exportTable.rows.length === 1 ? " holding" : " holdings"),
                        React.createElement("td", null),
                        React.createElement("td", null),
                        React.createElement("td", { className: "num" },
                          exportTable.totalPurchaseValue == null ? "Mixed currencies" : fmtCcy(exportTable.totalPurchaseValue, exportTable.currencies[0])),
                        React.createElement("td", { className: "num" },
                          exportTable.selectionPct == null ? "\u2014" : exportTable.selectionPct.toFixed(2) + "%"))))),
                React.createElement("div", { className: "settings-row-desc hx-note" },
                  "Purchase price and value are in each holding's own purchase currency and exclude broker fees. % of portfolio is today's market value as a share of your whole portfolio (in ", displayCurrency, "), the same basis as the allocation chart",
                  exportTable.unpriced > 0
                    ? ". " + exportTable.unpriced + (exportTable.unpriced === 1 ? " holding has" : " holdings have") + " no live price or exchange rate yet, so " + (exportTable.unpriced === 1 ? "its" : "their") + " % is left blank and not counted."
                    : "."),
                React.createElement("div", { className: "hx-actions" },
                  React.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: copyExport },
                    React.createElement(Icon, { name: exportCopied ? "check" : "list", size: 13 }), exportCopied ? " Copied" : " Copy table"),
                  React.createElement("button", { className: "btn btn-primary btn-sm", type: "button", onClick: downloadExport, disabled: !onExportHoldings },
                    React.createElement(Icon, { name: "download", size: 13 }), " Download CSV")))
        ),
        activeSection === 'connections' && React.createElement("div", { className: "settings-section" },
          React.createElement("div", { className: "settings-row-desc mb-3" },
            "Optional integrations that power faster prices, AI news and always-on alerts. Keys and URLs are stored locally in this browser only."),
          // ── Price server (the user's own Worker, GET /proxy) ──
          (() => {
            const checking = !!(psCheck && psCheck.pending);
            const failed = psCheck && !psCheck.ok && !checking;
            const viaPush = !priceServer && !!pushBackend;
            const on = !!priceServer;
            const meta = checking ? { cls: '', label: 'Checking…' }
              : failed ? { cls: 'err', label: 'Not connected' }
              : on ? { cls: 'ok', label: 'Connected' }
              : viaPush ? { cls: 'ok', label: 'Via push server' }
              : { cls: 'warn', label: 'Public proxies' };
            const body = checking ? waiting('Checking the Worker and fetching a test quote…')
              : failed ? 'Not saved. Check the URL, and that the Worker is deployed and up to date (backend/README.md: cd backend && npx wrangler deploy).'
              : on ? 'Prices load through your own Worker, straight from Yahoo. The free public proxies are only a fallback.'
              : viaPush ? 'Prices load through your push server (the same Worker). Paste a URL here only to use a different one.'
              : 'Prices currently come through free public proxies, and most of those have stopped working, which is why loading is slow. Deploy the free Worker in the backend/ folder (backend/README.md), then paste its URL here to fetch prices straight from Yahoo.';
            return React.createElement("div", { className: "conn-card " + meta.cls },
              React.createElement("div", { className: "conn-card-head" },
                React.createElement("div", { className: "conn-card-icon" }, React.createElement(Icon, { name: "refresh", size: 16 })),
                React.createElement("div", { className: "conn-card-titles" },
                  React.createElement("div", { className: "conn-card-title" }, "Price server"),
                  React.createElement("div", { className: "conn-card-sub" }, "Your Cloudflare Worker")),
                React.createElement("span", { className: "conn-status" + ((on || viaPush) && !failed ? " on" : "") }, meta.label)),
              React.createElement("div", { className: "conn-card-body" }, body),
              (on || viaPush) && !failed && workerState ? React.createElement("div", { className: "conn-card-body worker-state " + workerState },
                workerState === 'current' ? "Your Worker is up to date."
                  : "Your Worker is out of date, so background alerts still use the old code. On your computer, run: cd backend && npx wrangler deploy") : null,
              React.createElement("div", { className: "pk-row" },
                React.createElement("input", {
                  type: "url", inputMode: "url", autoComplete: "off",
                  autoCapitalize: "none", spellCheck: false,
                  placeholder: "https://playbook-push.<you>.workers.dev",
                  value: psDraft,
                  onChange: e => setPsDraft(e.target.value),
                  className: "pk-input", "aria-label": "Price server URL"
                }),
                React.createElement("button", {
                  className: "btn btn-primary btn-xs", type: "button",
                  disabled: checking || (on && psDraft.trim().replace(/\/+$/, '') === priceServer && !failed),
                  onClick: connectPriceServer
                }, checking ? busyMark("Checking") : "Connect")),
              on && React.createElement("div", { className: "pk-actions" },
                React.createElement("button", {
                  className: "btn btn-ghost btn-xs", type: "button", onClick: clearPriceServer
                }, "Remove")));
          })(),
          // ── AI news (Perplexity) ──
          React.createElement("div", { className: "conn-card" + (pkConfigured ? " ok" : "") },
            React.createElement("div", { className: "conn-card-head" },
              React.createElement("div", { className: "conn-card-icon" }, React.createElement(Icon, { name: "activity", size: 16 })),
              React.createElement("div", { className: "conn-card-titles" },
                React.createElement("div", { className: "conn-card-title" }, "AI news"),
                React.createElement("div", { className: "conn-card-sub" }, "Perplexity")),
              React.createElement("span", { className: "conn-status" + (pkConfigured ? " on" : "") },
                pkConfigured ? "Configured" : "Off")),
            React.createElement("div", { className: "conn-card-body" },
              pkConfigured
                ? "Perplexity is pulling AI-curated headlines alongside Yahoo Finance RSS. Paste a new key to replace it, or remove to disable."
                : "Paste a Perplexity API key to pull AI-curated headlines alongside Yahoo Finance RSS."),
            React.createElement("div", { className: "pk-row" },
              React.createElement("input", {
                type: pkReveal ? "text" : "password",
                autoComplete: "off", spellCheck: false,
                placeholder: "pplx-…", value: pkDraft,
                onChange: e => setPkDraft(e.target.value),
                className: "pk-input"
              }),
              React.createElement("button", {
                className: "btn btn-ghost btn-xs", type: "button",
                onClick: () => setPkReveal(v => !v),
                "aria-label": pkReveal ? "Hide key" : "Reveal key"
              }, pkReveal ? "Hide" : "Show")),
            React.createElement("div", { className: "pk-actions" },
              React.createElement("button", {
                className: "btn btn-primary btn-xs", type: "button",
                disabled: pkDraft.trim() === (perplexityKey || ''),
                onClick: savePk
              }, pkConfigured ? "Update key" : "Save key"),
              pkConfigured && React.createElement("button", {
                className: "btn btn-ghost btn-xs", type: "button", onClick: clearPk
              }, "Remove"))
          ),
          // ── Background push server ──
          (() => {
            const meta = ({
              connected:   { cls: 'ok',   label: 'Connected' },
              connecting:  { cls: '',     label: 'Connecting…' },
              error:       { cls: 'err',  label: 'Not connected' },
              unsupported: { cls: 'warn', label: 'Unavailable' }
            })[pushStatus] || { cls: '', label: 'Off' };
            const body = pushStatus === 'connected'
              ? 'Connected. Your alerts are checked on the server every minute during market hours and pushed instantly — even with Playbook fully closed, on iPhone and Android.'
              : pushStatus === 'connecting'
              ? waiting('Connecting to your push server…')
              : pushStatus === 'unsupported'
              ? "Push isn't available in this browser. On iPhone, install to the Home Screen and reopen from the icon (iOS 16.4+)."
              : pushStatus === 'error'
              ? "Couldn't reach the server. Check the URL, make sure notifications are enabled, and that the worker is deployed."
              : 'The path to always-on, app-closed alerts. Deploy the free worker in the backend/ folder, then paste its URL here.';
            return React.createElement("div", { className: "conn-card " + meta.cls },
              React.createElement("div", { className: "conn-card-head" },
                React.createElement("div", { className: "conn-card-icon" }, React.createElement(Icon, { name: "bell", size: 16 })),
                React.createElement("div", { className: "conn-card-titles" },
                  React.createElement("div", { className: "conn-card-title" }, "Background push server"),
                  React.createElement("div", { className: "conn-card-sub" }, "Always-on alerts")),
                React.createElement("span", { className: "conn-status" + (pushStatus === 'connected' ? " on" : "") }, meta.label)),
              React.createElement("div", { className: "conn-card-body" }, body),
              React.createElement("div", { className: "pk-row" },
                React.createElement("input", {
                  type: "url", inputMode: "url", autoComplete: "off",
                  autoCapitalize: "none", spellCheck: false,
                  placeholder: "https://playbook-push.<you>.workers.dev",
                  value: pushDraft,
                  onChange: e => setPushDraft(e.target.value),
                  className: "pk-input"
                }),
                pushStatus === 'connected'
                  ? React.createElement("button", { className: "btn btn-ghost btn-xs", type: "button", onClick: onDisconnectPush }, "Disconnect")
                  : React.createElement("button", {
                      className: "btn btn-primary btn-xs", type: "button",
                      disabled: pushStatus === 'connecting',
                      onClick: () => onConnectPush(pushDraft)
                    }, pushStatus === 'connecting' ? busyMark("Connecting") : "Connect")),
              pushStatus === 'connected' && React.createElement("div", { className: "pk-actions" },
                React.createElement("button", {
                  className: "btn btn-ghost btn-xs", type: "button", onClick: onTestPush
                }, React.createElement(Icon, { name: "bell", size: 13 }), " Send test push")));
          })()
        ),
        activeSection === 'data' && React.createElement("div", { className: "settings-section" },
          React.createElement("div", { className: "settings-data-row" },
            React.createElement("div", { className: "settings-row-label" },
              React.createElement("div", { className: "settings-row-title" }, "Save backup file"),
              React.createElement("div", { className: "settings-row-desc" }, "All data + settings as JSON. On iPhone, save it to Files / iCloud.")
            ),
            React.createElement("button", { className: "btn btn-secondary btn-sm", onClick: onExport },
              React.createElement(Icon, { name: "download", size: 13 }), " Export")
          ),
          React.createElement("div", { className: "settings-data-row" },
            React.createElement("div", { className: "settings-row-label" },
              React.createElement("div", { className: "settings-row-title" }, "Restore from file"),
              React.createElement("div", { className: "settings-row-desc" }, "Import a previously exported JSON backup (replaces your holdings, deposits and settings; asks first)")
            ),
            React.createElement("button", { className: "btn btn-secondary btn-sm", onClick: () => fileInputRef.current?.click() },
              React.createElement(Icon, { name: "share", size: 13 }), " Import")
          ),
          React.createElement("input", {
            ref: fileInputRef, type: "file", accept: "application/json",
            style: { display: 'none' },
            onChange: e => { if (e.target.files[0]) onImport(e.target.files[0]); e.target.value = ''; }
          }),

          // ─── Cloud backup ─────────────────────────────────────────────────
          React.createElement("div", { className: "settings-content-title mt-4" }, "Cloud backup"),
          React.createElement("div", { className: "settings-data-row" },
            React.createElement("div", { className: "settings-row-label" },
              React.createElement("div", { className: "settings-row-title" }, cb.enabled ? "Auto-backup is on" : "Encrypted auto-backup"),
              React.createElement("div", { className: "settings-row-desc" },
                cb.enabled
                  ? ("Saved to your backend on every change. Status: " + cbStatusLabel + (cb.lastSync ? " \xB7 " + new Date(cb.lastSync).toLocaleString() : ""))
                  : "Keep an encrypted copy on your backend so data survives deleting + re-adding the app icon.")
            ),
            cb.enabled
              ? React.createElement("button", { className: "btn btn-ghost btn-sm", onClick: cb.disable }, "Turn off")
              : React.createElement("button", { className: "btn btn-primary btn-sm", onClick: cb.enable, disabled: !cb.base },
                  React.createElement(Icon, { name: "refresh", size: 13 }), " Turn on")
          ),
          !cb.base && React.createElement("div", { className: "settings-info-box mt-2" },
            React.createElement("div", { className: "settings-info-body" },
              "Set your backend URL under Connections first — cloud backup uses the same server (redeploy the Worker so it has the /backup route).")
          ),
          cb.enabled && cb.code && React.createElement("div", { className: "settings-info-box mt-2" },
            React.createElement("div", { className: "settings-row-title" }, "Recovery code"),
            React.createElement("div", { className: "settings-row-desc" },
              "Write this down. You enter it to restore after re-adding the icon — it's the only key and can't be recovered for you."),
            React.createElement("div", { className: "pk-row mt-2" },
              React.createElement("code", { className: "pk-input", style: { letterSpacing: '0.12em', fontFamily: 'ui-monospace, monospace' } },
                codeReveal ? formatCode(cb.code) : "••••-••••-••••"),
              React.createElement("button", { className: "btn btn-ghost btn-xs", onClick: () => setCodeReveal(v => !v) }, codeReveal ? "Hide" : "Show"),
              React.createElement("button", { className: "btn btn-primary btn-xs", onClick: copyCode }, codeCopied ? "Copied!" : "Copy")
            ),
            React.createElement("div", { className: "pk-actions mt-2" },
              React.createElement("button", { className: "btn btn-ghost btn-xs", onClick: cb.pushNow, disabled: cb.status === 'syncing' },
                cb.status === 'syncing' ? busyLabel("Syncing…") : React.createElement(React.Fragment, null, React.createElement(Icon, { name: "refresh", size: 13 }), " Sync now")))
          ),

          // Restore-from-cloud — works on a fresh device too (enter the code).
          React.createElement("div", { className: "settings-data-row mt-3" },
            React.createElement("div", { className: "settings-row-label" },
              React.createElement("div", { className: "settings-row-title" }, "Restore from cloud"),
              React.createElement("div", { className: "settings-row-desc" }, "Re-added the icon? Enter your recovery code to pull your data back.")
            )
          ),
          React.createElement("div", { className: "pk-row" },
            React.createElement("input", {
              type: "text", inputMode: "text", autoComplete: "off", autoCapitalize: "characters", spellCheck: false,
              placeholder: "XXXX-XXXX-XXXX", value: restoreCode, className: "pk-input",
              onChange: e => setRestoreCode(e.target.value)
            }),
            React.createElement("button", {
              className: "btn btn-primary btn-xs", disabled: restoreBusy || !cb.base || normalizeCode(restoreCode).length < 8,
              onClick: doRestore
            }, restoreBusy ? busyMark("Restoring") : "Restore")
          ),
          restoreErr && React.createElement("div", { className: "settings-row-desc", style: { color: 'var(--negative, #f87171)', marginTop: 6 } }, restoreErr),

          React.createElement("div", { className: "settings-info-box mt-3" },
            React.createElement("div", { className: "settings-info-body" },
              "Backups cover everything: holdings, watchlists & groups, alerts, contributions, transactions, sector weights, TFSA targets and all settings. Cloud copies are end-to-end encrypted — the server only stores unreadable ciphertext."
            )
          )
        ),

        // ─── Diagnostics ───────────────────────────────────────────────────
        // What this device reports for the viewport and the safe-area insets.
        // Exists because the stock card's bottom-edge bug does not reproduce in
        // any browser available here: headless Chrome reports every
        // env(safe-area-inset-*) as 0, and two opposite CSS fixes both changed
        // the layout in Chrome while changing nothing on the phone. Read-only,
        // stateless, no network, no pb.* key.
        activeSection === 'diagnostics' && React.createElement("div", { className: "settings-section" },
          React.createElement("div", { className: "settings-info-box" },
            React.createElement("div", { className: "settings-info-body" },
              "Measurements taken on this device. Nothing is stored or sent anywhere. Read 'safe t/b/l/r' first: a non-zero FIRST value means the app is drawing under the status bar. 'Glass below view' is the screen left uncovered under the web view and should be 0px; 'Sheet vs fixed' is the app's own job and must always be 0px. The other rows compare against the physical screen, so they read non-zero whenever the web view is merely offset - that is not automatically a fault. Tap Copy and paste the text back so the numbers can be read exactly rather than off a screenshot."
            )
          ),
          React.createElement("div", { className: "pos-list diag-list mt-3" },
            diagRows.map((r, i) => React.createElement("div", {
              key: r.label + i, className: "pos-line", "data-k": r.label
            },
              React.createElement("span", { className: "pos-line-label" }, r.label),
              React.createElement("span", { className: "pos-line-val mono" }, r.value)))
          ),
          React.createElement("div", { className: "settings-section-title mt-3" }, "Price feed"),
          React.createElement("div", { className: "settings-row-desc mb-3" },
            "Holdings that are not contributing a Today figure, and why. This is the same set the Holdings summary counts when it says N of M -- an empty list means every holding is anchored to today's session."),
          feedRows.length
            ? React.createElement("div", { className: "pos-list diag-list" },
                feedRows.map((r, i) => React.createElement("div", {
                  key: r.label + i, className: "pos-line", "data-k": r.label
                },
                  React.createElement("span", { className: "pos-line-label" }, r.label),
                  React.createElement("span", { className: "pos-line-val mono" }, r.value))))
            : React.createElement("div", { className: "settings-empty" }, "Every holding is anchored to today's session."),
          React.createElement("div", { className: "pk-actions mt-3" },
            React.createElement("button", {
              className: "btn btn-secondary btn-sm", type: "button", onClick: copyDiag
            }, React.createElement(Icon, { name: "share", size: 13 }), diagCopied ? " Copied" : " Copy"),
            React.createElement("button", {
              className: "btn btn-ghost btn-sm", type: "button",
              onClick: () => { setDiagCopied(false); setDiag(collectViewportDiagnostics()); }
            }, React.createElement(Icon, { name: "refresh", size: 13 }), " Re-measure")
          )
        )
        )
      )
    )
  );
}
// --- Detail-card sub-component subtree (Phase 4 inc-16, moved from app.js) ---
// PriceChart / EarningsBadge / FundamentalsBlock / WatchlistControl / HoldingNotesControl /
// IndicatorValueBlock / IndicatorAbout + private helpers. Consumed by DetailModal below.
// The price chart is drawn 600 wide and stretched to fit; its height is in real pixels.
const CHART_BOX = { W: 600, H: 180, PL: 2, PR: 2, PT: 6, PB: 6 };
// Where everything on the price chart goes.
function priceChartPlot(rawPoints, quote, range) {
  const is1d = range === '1d';
  // For the intraday view, the daily % must agree with the header (which is
  // measured from the previous close, not the first intraday bar). We draw a
  // dashed prev-close baseline and report the live quote's change verbatim, and
  // append the live price so the line ends exactly where the header sits.
  const baseline = is1d && quote && typeof quote.prevClose === 'number' && quote.prevClose > 0 ? quote.prevClose : null;
  let points = rawPoints;
  if (is1d && quote && typeof quote.price === 'number' && quote.price > 0) {
    // During extended hours the live tick is the pre/post price, not the regular
    // close — append THAT (tagged with its session) so the line ends where the
    // after-hours / pre-market readout sits instead of snapping back down to the
    // regular close and drawing a phantom drop at the end.
    const liveP = (quote.extPrice != null && quote.extKind) ? quote.extPrice : quote.price;
    // An overnight print (US, 21:00-04:00 ET) carries on from the evening's
    // after-hours tape -- Yahoo's 1m chart has no overnight bars -- so it is drawn
    // in the post-session style, never as a regular-hours point.
    const liveSession = (quote.extKind === 'post' || quote.extKind === 'overnight') ? 'post'
      : quote.extKind === 'pre' ? 'pre'
      : (rawPoints[rawPoints.length - 1].session || 'regular');
    const lastP = rawPoints[rawPoints.length - 1].p;
    if (Math.abs(lastP - liveP) / liveP > 0.0005) {
      points = [...rawPoints, { t: Date.now(), p: liveP, session: liveSession }];
    }
  }
  const { W, H, PL, PR, PT, PB } = CHART_BOX;
  const prs = points.map(p => p.p);
  let min = Math.min(...prs);
  let max = Math.max(...prs);
  // What traded, for the High / Low readout. min/max also stretch to fit the
  // previous-close line, and yesterday's close is not one of today's prices.
  const low = min, high = max;
  if (baseline != null) { min = Math.min(min, baseline); max = Math.max(max, baseline); }
  const span = max - min || 1;
  const chartW = W - PL - PR;
  const chartH = H - PT - PB;
  const xFor = i => PL + (i / (points.length - 1)) * chartW;
  const yFor = p => PT + (1 - (p - min) / span) * chartH;
  const d = points.map((pt, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(2)},${yFor(pt.p).toFixed(2)}`).join(' ');
  const areaD = d + ` L${xFor(points.length - 1).toFixed(2)},${H - PB} L${PL},${H - PB} Z`;
  // Extended-hours segmentation — 1d only. We split the line so the pre-market
  // and after-hours portions read as dashed/translucent with shaded bands and a
  // labelled market-open divider, while the regular session stays solid.
  const hasExtHours = is1d && points.some(p => p.session && p.session !== 'regular');
  const hasRegular = hasExtHours && points.some(p => p.session === 'regular');
  const openIdx = hasRegular ? points.findIndex(p => p.session === 'regular') : -1;
  const postIdx = hasExtHours ? points.findIndex(p => p.session === 'post') : -1;
  const segPath = (i0, i1) => {
    if (i0 < 0 || i1 < i0) return '';
    let s = '';
    for (let i = i0; i <= i1; i++) s += (i === i0 ? 'M' : 'L') + xFor(i).toFixed(2) + ',' + yFor(points[i].p).toFixed(2) + ' ';
    return s.trim();
  };
  // allExt = the whole intraday line is extended-hours (e.g. viewing during the
  // pre-market session before the open) → draw the entire line dashed.
  const allExt = hasExtHours && !hasRegular;
  const hasPre = hasRegular && openIdx > 0;
  const hasPost = hasRegular && postIdx >= 0;
  const regStart = openIdx >= 0 ? openIdx : 0;
  const regEnd = postIdx >= 0 ? postIdx : points.length - 1;
  const preSegD = hasPre ? segPath(0, openIdx) : '';
  const regSegD = hasRegular ? segPath(regStart, regEnd) : '';
  const postSegD = hasPost ? segPath(postIdx, points.length - 1) : '';
  const openX = hasPre ? xFor(openIdx) : null;
  const postX = hasPost ? xFor(postIdx) : null;
  const hasPreBars = hasExtHours && points.some(p => p.session === 'pre');
  const hasPostBars = hasExtHours && points.some(p => p.session === 'post');
  const first = points[0].p;
  const last = points[points.length - 1].p;
  // Daily move is anchored to prev close / live quote so it matches the header.
  const retPct = (is1d && quote && typeof quote.changePct === 'number') ? quote.changePct
    : (baseline != null ? (last - baseline) / baseline * 100
    : (first > 0 ? (last - first) / first * 100 : 0));
  const up = retPct >= 0;
  const color = up ? 'var(--chart-up, #10b981)' : 'var(--chart-down, #f43f5e)';
  // The spot on the line at `x`, between two prices if need be, and the price nearest to it.
  const at = x => {
    const f = Math.max(0, Math.min(1, (x - PL) / chartW)) * (points.length - 1), lo = Math.min(points.length - 2, Math.floor(f));
    return { i: Math.round(f), x: xFor(f), y: yFor(points[lo].p + (points[lo + 1].p - points[lo].p) * (f - lo)) };
  };
  return { points, baseline, is1d, low, high, yFor, at, d, areaD, chartH, hasExtHours, hasRegular, allExt, hasPre, hasPost,
    preSegD, regSegD, postSegD, openX, postX, hasPreBars, hasPostBars, first, retPct, up, color };
}
// The line and what is behind it. It stays put while a finger moves over it, so it is drawn once.
const PriceLines = React.memo(function PriceLines({ plot }) {
  const { W, H, PL, PR, PT, PB } = CHART_BOX;
  const { baseline, yFor, d, areaD, chartH, hasExtHours, allExt, hasPre, hasPost, preSegD, regSegD, postSegD, openX, postX, up, color } = plot;
  const extColor = '#94a3b8';
  const gradId = `grad-${up ? 'up' : 'down'}`;
  return React.createElement("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", className: "chart-svg" },
      React.createElement("defs", null,
        React.createElement("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" },
          React.createElement("stop", { offset: "0%", stopColor: color, stopOpacity: 0.3 }),
          React.createElement("stop", { offset: "100%", stopColor: color, stopOpacity: 0 })
        )
      ),
      React.createElement("path", { d: areaD, fill: `url(#${gradId})` }),
      hasPre && React.createElement("rect", {
        x: PL, y: PT, width: Math.max(0, openX - PL), height: chartH,
        fill: extColor, fillOpacity: 0.09
      }),
      hasPost && React.createElement("rect", {
        x: postX, y: PT, width: Math.max(0, (W - PR) - postX), height: chartH,
        fill: extColor, fillOpacity: 0.07
      }),
      baseline != null && React.createElement("line", {
        x1: PL, y1: yFor(baseline), x2: W - PR, y2: yFor(baseline),
        stroke: "var(--chart-rule, #a1a1aa)", strokeWidth: 0.5, strokeDasharray: "3,3", strokeOpacity: 0.6,
        vectorEffect: "non-scaling-stroke"
      }),
      hasPre && React.createElement("line", {
        x1: openX, y1: PT, x2: openX, y2: H - PB,
        stroke: extColor, strokeWidth: 1, strokeDasharray: "2,2", strokeOpacity: 0.9,
        vectorEffect: "non-scaling-stroke"
      }),
      // Extended-hours portions: dashed + translucent. Regular session: solid.
      hasExtHours
        ? React.createElement(React.Fragment, null,
            allExt && React.createElement("path", { d, fill: "none", stroke: extColor, strokeWidth: 1.5, strokeDasharray: "3,2.5", strokeOpacity: 0.9, vectorEffect: "non-scaling-stroke" }),
            preSegD && React.createElement("path", { d: preSegD, fill: "none", stroke: extColor, strokeWidth: 1.4, strokeDasharray: "3,2.5", strokeOpacity: 0.85, vectorEffect: "non-scaling-stroke" }),
            postSegD && React.createElement("path", { d: postSegD, fill: "none", stroke: extColor, strokeWidth: 1.4, strokeDasharray: "3,2.5", strokeOpacity: 0.85, vectorEffect: "non-scaling-stroke" }),
            regSegD && React.createElement("path", { d: regSegD, fill: "none", stroke: color, strokeWidth: 1.6, vectorEffect: "non-scaling-stroke" })
          )
        : React.createElement("path", { d, fill: "none", stroke: color, strokeWidth: 1.5, vectorEffect: "non-scaling-stroke" })
  );
});
function PriceChart(_refChart) {
  const { fmtIndicator } = window.PBApp;
  const { useGraphTouch } = window.PBViews;
  let { history, loading, range, onRangeChange, currency, quote, indicator, rangeKeys, onRetry } = _refChart;
  // Under a finger, or a mouse: { xs, low }. xs: where on the chart, one place or the two being
  // compared. low: the readout sits at the bottom.
  const [held, setHeld] = useState(null);
  const plotRef = useRef(null);
  const sym = ({ ZAR: 'R', GBP: '\u00a3', AUD: 'A$', EUR: '\u20ac' })[currency] || '$';
  // Axis/scrub value formatter: indicators print in their own unit (e.g.
  // "4.45%", "$18.05T", "20"); ordinary prices keep the currency symbol.
  const vfmt = indicator ? (v => fmtIndicator(indicator, v)) : (v => sym + PBCore.fmtPrice(v));
  const allRanges = [
    { key: '1d', label: '1D' },
    { key: '5d', label: '1W' },
    { key: '1mo', label: '1M' },
    { key: '3mo', label: '3M' },
    { key: '6mo', label: '6M' },
    { key: 'ytd', label: 'YTD' },
    { key: '1y', label: '1Y' },
    { key: '5y', label: '5Y' },
    { key: 'max', label: 'Max' }
  ];
  // Indicators with sparse (monthly/weekly) data restrict the range bar to the
  // windows that actually have enough points to chart.
  const ranges = (rangeKeys && rangeKeys.length)
    ? allRanges.filter(r => rangeKeys.includes(r.key))
    : allRanges;
  const rangeBar = React.createElement("div", { className: "chart-ranges" },
    ranges.map(r => React.createElement("button", {
      key: r.key,
      className: `chart-range-btn ${range === r.key ? 'active' : ''}`,
      onClick: () => onRangeChange(r.key)
    }, r.label))
  );
  const rawPoints = history && history.data && history.data.points ? history.data.points : null;
  const ready = !!(rawPoints && rawPoints.length >= 2);
  const plot = useMemo(() => ready ? priceChartPlot(rawPoints, quote, range) : null, [ready, rawPoints, quote, range]);
  // px: how far the fingers are from the chart's left edge.
  const holdAt = px => {
    const wide = plotRef.current.getBoundingClientRect().width || 1;
    const xs = px.map(x => x / wide * CHART_BOX.W).sort((a, b) => a - b), top = Math.min(...xs.map(x => plot.at(x).y));
    // The readout moves to the other end only once the line gets to it. Going by the middle of the
    // chart, it flipped up and down all the way along a line that runs there.
    setHeld(prev => ({ xs, low: top < 66 || (top <= 114 && (prev ? prev.low : top < 90)) }));
  };
  // The same touch as the growth graph: one finger reads a price, two compare, up and down scrolls the card.
  useGraphTouch(plotRef, ready, { grab: () => false, hold: holdAt, drop: () => setHeld(null) });
  // Nothing stays marked when the period changes.
  useEffect(() => { setHeld(null); }, [range]);
  if (!ready) {
    const dataMissing = history && history.data === null && !loading;
    if (dataMissing) {
      // Both fetch sweeps came back empty (a flaky-proxy moment). Offer a one-tap
      // retry so the user isn't stuck toggling ranges to force a refetch.
      return React.createElement("div", { className: "chart-block" }, rangeBar,
        React.createElement("div", { className: "chart-empty chart-empty-fail" },
          React.createElement("span", null, 'Chart data unavailable'),
          onRetry ? React.createElement("button", {
            className: "chart-retry-btn", onClick: onRetry
          }, "Retry") : null));
    }
    return React.createElement("div", { className: "chart-block" }, rangeBar,
      React.createElement("div", { className: "chart-skeleton" },
        React.createElement("div", { className: "chart-skeleton-line" }), waiting('chart', 'lg')
      )
    );
  }
  const { W, H, PT, PB } = CHART_BOX;
  const { points, baseline, is1d, low, high, hasExtHours, hasRegular, hasPre, openX, hasPreBars, hasPostBars, first, retPct, up, color } = plot;
  // What a single-point scrub measures its % move "from": the prev-close baseline
  // on the intraday chart (so it matches the header), else the first point shown.
  const refP = (is1d && baseline != null) ? baseline : first;
  const refLabel = (is1d && baseline != null) ? 'from prev close' : 'from start';
  const label = ranges.find(r => r.key === range)?.label || range;
  // The marks slide along the line with the fingers; the figures are of the prices nearest to them.
  const marks = held ? held.xs.map(plot.at) : [], pc = x => x / W * 100 + '%';
  const [lo, hi] = [marks[0], marks[marks.length - 1]].map(m => m && m.i);
  // Two fingers: the % move and the time between them, once they are on two different prices.
  const selData = marks.length === 2 && hi > lo ? { pct: points[lo].p > 0 ? (points[hi].p - points[lo].p) / points[lo].p * 100 : 0,
    up: points[hi].p >= points[lo].p, tLo: points[lo].t, tHi: points[hi].t } : null;
  if (marks.length === 2 && !selData) marks.pop();
  const hoverIdx = held && !selData ? lo : null;
  const hoverP = hoverIdx != null ? points[hoverIdx].p : 0;
  const hoverChg = (hoverIdx != null && refP > 0) ? (hoverP - refP) / refP * 100 : 0;
  // The readout slides along with the marks without going past the chart's edges: its own left edge
  // is on them at the far left, its right edge at the far right.
  const fx = marks.length ? marks.reduce((n, m) => n + m.x, 0) / marks.length / W : 0;
  const readoutAt = { left: `${fx * 100}%`, transform: `translateX(${-fx * 100}%)`, ...(held && held.low ? { top: 'auto', bottom: 0 } : { top: 0, bottom: 'auto' }) };
  const selColor = selData && selData.up ? 'var(--chart-up, #10b981)' : 'var(--chart-down, #f43f5e)';
  const fmtSpan = (t0, t1) => {
    const d0 = new Date(t0), d1 = new Date(t1);
    const ms = Math.max(0, t1 - t0);
    let dur;
    if (is1d) {
      const mins = Math.max(1, Math.round(ms / 60000));
      const h = Math.floor(mins / 60);
      dur = h > 0 ? `${h}h ${mins % 60}m` : `${mins}m`;
      const opt = { hour: 'numeric', minute: '2-digit', hour12: true };
      return d0.toLocaleTimeString(undefined, opt) + ' – ' + d1.toLocaleTimeString(undefined, opt) + ' · ' + dur;
    }
    const days = Math.round(ms / 86400000);
    if (days <= 1) dur = '1 day';
    else if (days < 45) dur = days + ' days';
    else { const months = Math.round(days / 30.44); dur = months < 24 ? months + ' mo' : (days / 365).toFixed(1) + ' yr'; }
    const opt = { month: 'short', day: 'numeric' };
    return d0.toLocaleDateString(undefined, opt) + ' – ' + d1.toLocaleDateString(undefined, opt) + ' · ' + dur;
  };
  return React.createElement("div", { className: "chart-block" },
    rangeBar,
    // The box takes the touches, never the drawing in it (see the growth graph).
    React.createElement("div", { className: "chart-wrap", ref: plotRef,
      onPointerMove: e => { if (e.pointerType === 'mouse') holdAt([e.clientX - e.currentTarget.getBoundingClientRect().left]); },
      onPointerLeave: e => { if (e.pointerType === 'mouse') setHeld(null); }
    },
      React.createElement(PriceLines, { plot }),
      // The marks are a drawing of their own on top, so moving them never redraws the line. Across in
      // percent, down in pixels: that keeps the dots round.
      React.createElement("svg", { className: "chart-marks", width: "100%", height: H, "aria-hidden": true },
        selData && React.createElement("rect", { x: pc(marks[0].x), y: PT, width: pc(marks[1].x - marks[0].x), height: plot.chartH, fill: selColor, fillOpacity: 0.12 }),
        marks.map((m, n) => React.createElement("g", { key: n },
          React.createElement("line", { x1: pc(m.x), y1: PT, x2: pc(m.x), y2: H - PB, stroke: "var(--chart-rule, #a1a1aa)", strokeWidth: 1, strokeDasharray: "3,2", strokeOpacity: 0.9 }),
          React.createElement("circle", { cx: pc(m.x), cy: m.y, r: 5, fill: selData ? selColor : color, style: { stroke: 'var(--bg-raised)' }, strokeWidth: 2 })))
      ),
      hoverIdx != null && React.createElement("div", { className: "chart-tooltip", style: readoutAt },
        React.createElement("div", { className: "mono" }, vfmt(hoverP)),
        React.createElement("div", { className: "chart-tooltip-date" }, (() => {
          const d = new Date(points[hoverIdx].t);
          if (range === '1d') {
            return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: true });
          }
          if (range === '5d') {
            return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' · ' +
              d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: true });
          }
          return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        })()),
        React.createElement("div", { className: `chart-tooltip-chg mono ${hoverChg >= 0 ? 'text-up' : 'text-down'}` },
          (hoverChg >= 0 ? '+' : '') + hoverChg.toFixed(2) + '% ',
          React.createElement("span", { className: "chart-tooltip-ref" }, refLabel))
      ),
      selData && React.createElement("div", { className: "chart-tooltip chart-sel-readout", style: readoutAt },
        React.createElement("div", { className: `chart-sel-pct mono ${selData.up ? 'text-up' : 'text-down'}` },
          (selData.up ? '+' : '') + selData.pct.toFixed(2) + '%'),
        React.createElement("div", { className: "chart-tooltip-date" }, fmtSpan(selData.tLo, selData.tHi))
      ),
      // The market-open divider tag yields to the scrub/compare readout: while a
      // finger is down (single-point hover or two-finger selection) the price/date
      // popup is what the user is reading, so the "OPEN" label is suppressed rather
      // than left to paint over the top of it.
      hasPre && !held && React.createElement("div", {
        className: "chart-open-tag",
        style: { left: `${(openX / W) * 100}%` }
      }, "OPEN")
    ),
    hasExtHours && React.createElement("div", { className: "chart-session-legend" },
      hasPreBars && React.createElement("span", { className: "chart-session-item" },
        React.createElement("span", { className: "chart-session-swatch pre" }), "Pre-market"),
      hasPostBars && React.createElement("span", { className: "chart-session-item" },
        React.createElement("span", { className: "chart-session-swatch pre" }), "After-hours"),
      hasRegular && React.createElement("span", { className: "chart-session-item" },
        React.createElement("span", { className: "chart-session-swatch reg", style: { borderTopColor: color } }), "Regular session")
    ),
    React.createElement("div", { className: "chart-hint" },
      "Drag to scrub · hold two fingers to compare two points"),
    React.createElement("div", { className: "chart-summary" },
      React.createElement("div", null,
        React.createElement("span", { className: "chart-sum-label" }, label + ' return'),
        React.createElement("span", { className: `chart-sum-val mono ${up ? 'text-up' : 'text-down'}` },
          (up ? '+' : '') + retPct.toFixed(2) + '%'
        )
      ),
      React.createElement("div", { className: "chart-range-stats" },
        baseline != null ? React.createElement(React.Fragment, null,
          React.createElement("span", { className: "chart-sum-label" }, 'Prev close'),
          React.createElement("span", { className: "mono" }, vfmt(baseline)),
          React.createElement("span", { className: "chart-sum-label", style: { marginLeft: 10 } }, 'High')
        ) : React.createElement("span", { className: "chart-sum-label" }, 'High'),
        React.createElement("span", { className: "mono" }, vfmt(high)),
        React.createElement("span", { className: "chart-sum-label", style: { marginLeft: 10 } }, 'Low'),
        React.createElement("span", { className: "mono" }, vfmt(low))
      )
    )
  );
}
function fmtLarge(n) {
  if (n == null || !isFinite(n)) return null;
  const abs = Math.abs(n);
  if (abs >= 1e12) return (n / 1e12).toFixed(2) + 'T';
  if (abs >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (abs >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return n.toFixed(0);
}
function fmtPct(n, digits = 2) {
  if (n == null || !isFinite(n)) return null;
  return (n >= 0 ? '' : '') + n.toFixed(digits) + '%';
}
function EarningsBadge(_refEB) {
  const { Icon } = window.PBApp;
  let { fundamentals } = _refEB;
  const f = fundamentals?.data;
  if (!f || !f.earningsDate) return null;
  const now = Date.now();
  const d = new Date(f.earningsDate);
  const end = f.earningsDateEnd ? new Date(f.earningsDateEnd) : null;
  const endMs = end ? end.getTime() : f.earningsDate;
  if (endMs < now - 24 * 3600 * 1000) return null;
  // Whole CALENDAR days, not elapsed ms: at 15:00 a report tomorrow is <1 day of
  // ms away and Math.round called it "Today" (and flagged it urgent).
  const dayStart = (ms) => { const x = new Date(ms); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const days = Math.round((dayStart(f.earningsDate) - dayStart(now)) / (24 * 3600 * 1000));
  const isPast = f.earningsDate < now && endMs >= now;
  const dateLabel = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const rangeLabel = end && end.toDateString() !== d.toDateString()
    ? dateLabel + ' – ' + end.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : dateLabel;
  let when;
  if (isPast) when = 'Reporting window';
  else if (days <= 0) when = 'Today';
  else if (days === 1) when = 'Tomorrow';
  else if (days <= 7) when = 'In ' + days + ' days';
  else when = 'In ' + days + ' days';
  const urgent = days <= 7 && !isPast;
  return React.createElement("div", { className: `earnings-badge${urgent ? ' urgent' : ''}` },
    React.createElement("div", { className: "earnings-icon" },
      React.createElement(Icon, { name: "alert", size: 14 })
    ),
    React.createElement("div", { className: "earnings-body" },
      React.createElement("div", { className: "earnings-title" }, "Upcoming earnings"),
      React.createElement("div", { className: "earnings-date" }, rangeLabel, " · ", when)
    ),
    f.epsEst != null && React.createElement("div", { className: "earnings-est" },
      React.createElement("div", { className: "earnings-est-label" }, "EPS est."),
      React.createElement("div", { className: "mono earnings-est-val" }, f.epsEst.toFixed(2))
    )
  );
}
// Representative sector forward P/E benchmarks (broad-market estimates, early
// 2026). Used as the "Industry fwd P/E" comparator when a live per-industry
// figure isn't available (no free CORS source provides one without a key).
const SECTOR_FWD_PE = PBContent.SECTOR_FWD_PE;
function sectorForwardPE(sector) {
  if (!sector) return null;
  const v = SECTOR_FWD_PE[String(sector).trim().toLowerCase()];
  return (typeof v === 'number') ? v : null;
}
// Convert a Yahoo currency code (e.g. ZAc, GBp, USD) to its 3-letter base.
// Lives in pb-core now (money math has one home); this is the bind.
const baseCurrency = PBCore.baseCurrencyCode;
function FundamentalsBlock(_refFB) {
  const { fmt } = window.PBApp;
  // priceView: optional currency code the card is being VIEWED in (the crypto
  // card's USD/ZAR switch). It re-expresses the PRICED figures -- day range,
  // 52-week range, dividend per share, market cap -- at the live rate. Reported
  // figures keep their statement currency, and `cur` stays in the listing
  // currency because it is compared against listing-currency values below.
  let { fundamentals, quote, market, fxRates, onRetry, priceView } = _refFB;
  const loading = fundamentals && fundamentals.loading && !fundamentals.data;
  const f = fundamentals?.data || {};
  const cur = quote?.price && quote.price > 0 ? quote.price : null;
  // A fundamentals object mixes TWO currencies and the card has to keep them
  // apart: anything PRICED (day range, 52-week range, analyst targets, dividends
  // per share) is in the listing currency, anything REPORTED (revenue, EBITDA,
  // cash flow, EPS, NAV) is in the currency the company files its statements in.
  // Naspers and Datatec trade in rand and report in dollars; printing a dollar
  // revenue behind an "R" is how a card lies without a single wrong number.
  const listingCode = (MARKET_CURRENCY[market] || MARKET_CURRENCY.US).code;
  const pxFactor = (priceView && priceView !== listingCode && CURRENCY_SYMBOLS[priceView])
    ? PBCore.convertCcy(1, listingCode, priceView, fxRates?.rates || null) : null;
  const inView = pxFactor != null && isFinite(pxFactor) && pxFactor > 0;
  const px = (n) => inView ? n * pxFactor : n;
  const ccySym = inView ? CURRENCY_SYMBOLS[priceView] : (MARKET_CURRENCY[market] || MARKET_CURRENCY.US).sym;
  const money = PBCore.fundamentalsMoney(f, market, fxRates?.rates, quote);
  const stCode = money.statementCcy;
  // Say the code whenever the statements are filed elsewhere - or whenever there
  // is no symbol to say it with, so a figure is never left currency-less.
  const stSym = CURRENCY_SYMBOLS[stCode] || '';
  const stTag = (stCode !== listingCode || !stSym) ? stCode : null;
  const capMoney = (n) => (CURRENCY_SYMBOLS[money.capCcy] || (money.capCcy + ' ')) + n;
  const periodLabel = (() => {
    const q = f.mostRecentQuarter, y = f.lastFiscalYearEnd;
    const ms = q || y;
    if (!ms) return null;
    const when = new Date(ms).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
    // Say which period it actually is. This used to caption every date "Q ended",
    // including fiscal-year ends and (before the parser fix) a valuation date.
    return (q ? 'Q ended ' : 'FY ended ') + when;
  })();
  const signed = (n, d = 1) => (n >= 0 ? '+' : '') + n.toFixed(d) + '%';
  const tone = (n) => n >= 0 ? 'text-up' : 'text-down';
  // \u2500\u2500 Headline analytics (the metrics the user explicitly tracks) \u2500\u2500
  const headline = [];
  const hpush = (label, value, opts) => { if (value != null) headline.push({ label, value, ...(opts || {}) }); };
  if (f.peTrailing != null) hpush('P/E (TTM)', f.peTrailing.toFixed(2), { sub: periodLabel });
  if (f.peForward != null) hpush('Forward P/E', f.peForward.toFixed(2));
  // Market cap in dollars so it reads against every other holding, with the
  // figure as quoted underneath. The old code assumed the object's single
  // currency field belonged to the cap, so a rand cap on a dollar-reporting
  // JSE listing was printed unconverted: Naspers as "$600B" rather than ~$32B.
  // A missing FX rate now shows the native figure instead of hiding the row.
  const capInView = (inView && money.capUsd != null)
    ? PBCore.convertCcy(money.capUsd, 'USD', priceView, fxRates?.rates || null) : null;
  if (capInView != null && fmtLarge(capInView)) {
    hpush('Market cap', ccySym + fmtLarge(capInView), { sub: '$' + fmtLarge(money.capUsd) });
  } else if (money.capUsd != null) {
    const m = fmtLarge(money.capUsd);
    const native = money.capCcy !== 'USD' ? fmtLarge(money.capNative) : null;
    if (m) hpush('Market cap', '$' + m, { sub: native ? capMoney(native) : null });
  } else if (money.capNative != null) {
    const m = fmtLarge(money.capNative);
    if (m) hpush('Market cap', capMoney(m), { sub: money.capCcy });
  }
  if (f.debtToEquity != null) hpush('Debt / equity', (f.debtToEquity / 100).toFixed(2));
  if (f.freeCashflow != null) { const v = fmtLarge(f.freeCashflow); if (v) hpush('Free cash flow', stSym + v, { cls: f.freeCashflow >= 0 ? 'text-up' : 'text-down', sub: stTag }); }
  if (f.profitMargin != null) hpush('Profit margin', f.profitMargin.toFixed(1) + '%', { cls: tone(f.profitMargin) });
  if (f.earningsGrowth != null) hpush('Profit growth', signed(f.earningsGrowth), { cls: tone(f.earningsGrowth), sub: 'YoY net income' });
  if (f.revenue != null) { const r = fmtLarge(f.revenue); if (r) hpush('Revenue', stSym + r, { sub: stTag ? 'TTM ' + stTag : 'TTM' }); }
  if (f.revenueGrowth != null) hpush('Revenue growth', signed(f.revenueGrowth), { cls: tone(f.revenueGrowth), sub: 'YoY' });
  const headlineKeys = new Set(['P/E (TTM)', 'Forward P/E', 'Market cap', 'Debt / equity', 'Free cash flow', 'Profit margin', 'Profit growth', 'Revenue', 'Revenue growth']);
  const stats = [];
  const push = (label, value, sub) => {
    if (value == null || value === '' || (typeof value === 'number' && !isFinite(value))) return;
    if (headlineKeys.has(label)) return;
    stats.push({ label, value, sub });
  };
  const yearHigh = f.yearHigh || quote?.yearHigh;
  const yearLow = f.yearLow || quote?.yearLow;
  if (f.eps != null) push('EPS (TTM)', stSym + f.eps.toFixed(2), stTag);
  if (f.dividendYield != null) {
    // Dividends are paid per share in the LISTING currency, not the reporting one.
    push('Dividend yield', f.dividendYield.toFixed(2) + '%',
      f.dividendRate != null ? ccySym + px(f.dividendRate).toFixed(2) + ' / share (TTM)' : null);
  }
  if (f.bookValue != null) push('NAV / share', stSym + f.bookValue.toFixed(2), stTag);
  // Comparing price to book value only means anything when both are in the same
  // currency; when the statements are filed in another one, the unitless P/B
  // below is the honest answer instead of a premium computed across currencies.
  if (f.bookValue != null && cur != null && f.bookValue > 0 && stCode === listingCode) {
    const diff = (cur - f.bookValue) / f.bookValue * 100;
    const prem = diff >= 0;
    push(prem ? 'NAV premium' : 'NAV discount', (prem ? '+' : '') + diff.toFixed(1) + '%');
  } else if (f.priceToBook != null) {
    const diff = (f.priceToBook - 1) * 100;
    const prem = diff >= 0;
    push(prem ? 'NAV premium' : 'NAV discount', (prem ? '+' : '') + diff.toFixed(1) + '%');
  }
  if (f.pegRatio != null) push('PEG', f.pegRatio.toFixed(2));
  if (f.priceToBook != null) push('P/B', f.priceToBook.toFixed(2));
  if (f.priceToSales != null) push('P/S', f.priceToSales.toFixed(2));
  if (f.beta != null) push('Beta', f.beta.toFixed(2));
  if (f.operatingMargin != null) push('Op margin', f.operatingMargin.toFixed(1) + '%');
  if (f.roe != null) push('ROE', f.roe.toFixed(1) + '%');
  if (f.currentRatio != null) push('Current ratio', f.currentRatio.toFixed(2));
  if (f.ebitda != null) { const e = fmtLarge(f.ebitda); if (e) push('EBITDA', stSym + e, stTag); }
  if (quote?.dayHigh != null && quote?.dayLow != null) {
    push("Day range", ccySym + PBCore.fmtPrice(px(quote.dayLow)) + ' – ' + ccySym + PBCore.fmtPrice(px(quote.dayHigh)));
  }
  if (yearHigh != null && yearLow != null) {
    push("52W range", ccySym + PBCore.fmtPrice(px(yearLow)) + ' – ' + ccySym + PBCore.fmtPrice(px(yearHigh)));
  }
  if (quote?.volume != null) { const v = fmtLarge(quote.volume); if (v) push('Volume', v); }
  if (f.avgVolume != null) { const v = fmtLarge(f.avgVolume); if (v) push('Avg volume', v); }
  // Analyst targets belong to the LISTING currency, but the S&P Global pool
  // behind stockanalysis quotes some non-US listings in dollars - and a dollar
  // target measured against a rand price renders as a ~-95% "upside". Convert
  // when a rate exists; without one, drop the section rather than print a
  // cross-currency comparison that looks like a collapse.
  const tgtCode = baseCurrency(f.targetCurrency || listingCode, market);
  const toListing = (n) => {
    if (n == null || !isFinite(n)) return null;
    if (tgtCode === listingCode) return n;
    return PBCore.convertCcy(n, tgtCode, listingCode, fxRates?.rates || null);
  };
  const targetMean = toListing(f.targetMean);
  const targetHigh = toListing(f.targetHigh);
  const targetLow = toListing(f.targetLow);
  const targetSection = targetMean ? React.createElement("div", { className: "analyst-card" },
    React.createElement("div", { className: "eyebrow" }, "Analyst targets", f.analystCount ? ' · ' + f.analystCount + ' analysts' : ''),
    React.createElement("div", { className: "analyst-row" },
      React.createElement("div", null,
        React.createElement("div", { className: "analyst-label" }, "Mean target"),
        React.createElement("div", { className: "mono analyst-val" }, fmt(targetMean, market))
      ),
      cur && React.createElement("div", null,
        React.createElement("div", { className: "analyst-label" }, "Upside"),
        React.createElement("div", { className: `mono analyst-val ${targetMean > cur ? 'text-up' : 'text-down'}` },
          ((targetMean - cur) / cur * 100).toFixed(1) + '%'
        )
      ),
      f.recommendation && React.createElement("div", null,
        React.createElement("div", { className: "analyst-label" }, "Consensus"),
        React.createElement("div", { className: `mono analyst-val rec-${f.recommendation}` }, f.recommendation.replace('_', ' '))
      )
    ),
    (targetLow != null && targetHigh != null) && React.createElement("div", { className: "analyst-range" },
      React.createElement("span", { className: "analyst-range-label" }, "Range"),
      React.createElement("span", { className: "mono" }, fmt(targetLow, market), " – ", fmt(targetHigh, market))
    ),
    f.targetSource && React.createElement("div", { className: "analyst-attrib" },
      (f.targetUpdated
        ? 'Updated ' + new Date(f.targetUpdated).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' via '
        : 'via ') + f.targetSource
        + (tgtCode !== listingCode ? ' (converted from ' + tgtCode + ')' : '')
    )
  ) : null;
  const sectorRow = (f.sector || f.industry) ? React.createElement("div", { className: "sector-row" },
    f.sector && React.createElement("span", { className: "sector-chip" }, f.sector),
    f.industry && React.createElement("span", { className: "sector-chip muted" }, f.industry)
  ) : null;
  const ai = f.source === 'perplexity';
  const empty = !loading && headline.length === 0 && stats.length === 0 && !targetSection && !sectorRow;
  return React.createElement("div", { className: "fundamentals-block" },
    React.createElement("div", { className: "eyebrow", style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
      React.createElement("span", null, "Key stats & ratios"),
      ai && React.createElement("span", { className: "news-ai-badge" }, "AI")
    ),
    loading && waiting('stats'),
    sectorRow,
    headline.length > 0 && React.createElement("div", { className: "fundamentals-grid headline" },
      headline.map((s, i) => React.createElement("div", { key: 'h' + i, className: "fund-cell" },
        React.createElement("div", { className: "fund-label" }, s.label),
        React.createElement("div", { className: "fund-val mono" + (s.cls ? ' ' + s.cls : '') }, s.value),
        s.sub ? React.createElement("div", { className: "fund-sub" }, s.sub) : null
      ))
    ),
    stats.length > 0 && React.createElement("div", { className: "fundamentals-grid" },
      stats.map((s, i) => React.createElement("div", { key: i, className: "fund-cell" },
        React.createElement("div", { className: "fund-label" }, s.label),
        React.createElement("div", { className: "fund-val mono" }, s.value),
        // `push()` has always taken a sub-line; only the headline grid rendered
        // one, so every sub passed here was silently dropped. It carries the
        // reporting currency and the dividend rate now, which is exactly the
        // context a bare number is ambiguous without.
        s.sub ? React.createElement("div", { className: "fund-sub" }, s.sub) : null
      ))
    ),
    targetSection,
    empty && React.createElement("div", { className: "fundamentals-empty" },
      React.createElement("div", null,
        "Couldn't load fundamentals right now. The free data sources sometimes rate-limit or block the shared proxies; a Perplexity API key (Alerts panel) adds an AI-sourced fallback."
      ),
      onRetry && React.createElement("button", {
        className: "btn btn-ghost btn-xs",
        style: { marginTop: 8 },
        onClick: onRetry
      }, "Retry")
    )
  );
}
// Inline "add to watchlist(s)" control shown inside the stock card. A stock can
// live in several lists at once, so the panel is multi-select: each list row is a
// toggle (checkbox) the user can tick on/off independently. The common case stays
// one tap — no custom lists and not yet tracked → tapping just adds to the
// built-in list — while power users file a stock into any combination of lists
// from the card they already have open.
function WatchlistControl(_refWL) {
  const { Icon, watchListIds } = window.PBApp;
  let { ticker, market, name, watchlist, watchlistGroups, onAddWatch, onRemoveWatch, onMoveWatch, onToggleWatchList, onAddWatchGroup } = _refWL;
  const item = (watchlist || []).find(w => w.ticker === ticker && w.market === market) || null;
  const watching = !!item;
  const memberIds = item ? watchListIds(item) : [];
  const groups = watchlistGroups || [];
  const lists = [{ id: 'default', name: 'Watchlist' }, ...groups];
  const hasCustom = groups.length > 0;
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  // Custom lists this stock sits in — drives the subtitle on the toggle so the
  // user can see at a glance where it's filed without opening the panel.
  const customMemberNames = memberIds
    .filter(id => id !== 'default')
    .map(id => (lists.find(l => l.id === id) || {}).name)
    .filter(Boolean);
  const closePanel = () => { setOpen(false); setCreating(false); setNewName(''); };
  // Toggle membership in one list. onToggleWatchList handles create-on-first-add
  // and drop-when-last-removed; the panel stays open so several can be ticked.
  const toggle = (listId) => {
    if (onToggleWatchList) onToggleWatchList(ticker, market, name || null, listId);
    else if (!memberIds.includes(listId)) onAddWatch(ticker, market, name || null, listId);
  };
  const handleMainClick = () => {
    // Nothing to choose between (no custom lists, not yet tracked) → one-tap add.
    if (!watching && !hasCustom) { toggle('default'); return; }
    setOpen(o => !o); setCreating(false);
  };
  const submitNew = () => {
    const nm = newName.trim();
    if (!nm) return;
    const _r = onAddWatchGroup(nm);
    if (_r && _r.ok === false) return;   // that name exists: keep what was typed
    const id = _r && _r.id;
    if (id) toggle(id);
    setCreating(false); setNewName('');
  };
  const removeAll = () => { if (item) onRemoveWatch(item.id); closePanel(); };
  return React.createElement("div", { className: "wl-control" },
    React.createElement("button", {
      className: "wl-toggle" + (watching ? " watching" : ""),
      onClick: handleMainClick, "aria-expanded": open
    },
      React.createElement(Icon, { name: watching ? "checkCircle" : "plus", size: 15 }),
      React.createElement("span", { className: "wl-toggle-label" },
        watching ? "On watchlist" : "Add to watchlist",
        watching && customMemberNames.length ? React.createElement("span", { className: "wl-toggle-list" }, " \xB7 " + customMemberNames.join(', ')) : null),
      (hasCustom || watching) ? React.createElement(Icon, { name: "chevron", size: 14, className: "wl-toggle-caret" + (open ? " open" : "") }) : null),
    open ? React.createElement("div", { className: "wl-panel" },
      React.createElement("div", { className: "wl-panel-head" }, "In which lists"),
      lists.map(l => {
        const inList = memberIds.includes(l.id);
        return React.createElement("button", {
          key: l.id, className: "wl-list-row" + (inList ? " current" : ""),
          onClick: () => toggle(l.id)
        },
          React.createElement("span", { className: "wl-check" + (inList ? " on" : "") },
            inList ? React.createElement(Icon, { name: "check", size: 12 }) : null),
          React.createElement("span", { className: "wl-list-name" }, l.name),
          inList ? React.createElement("span", { className: "wl-list-tag" }, "Added") : null);
      }),
      creating
        ? React.createElement("div", { className: "wl-new-row" },
            React.createElement("input", {
              className: "wl-new-input", type: "text", placeholder: "New list name", value: newName, maxLength: 28,
              autoFocus: true, onChange: e => setNewName(e.target.value),
              onKeyDown: e => { if (e.key === 'Enter') submitNew(); }
            }),
            React.createElement("button", { className: "btn btn-primary btn-sm", onClick: submitNew, disabled: !newName.trim(), style: { flex: '0 0 auto' } }, "Create"))
        : React.createElement("button", { className: "wl-list-row wl-new-trigger", onClick: () => setCreating(true) },
            React.createElement(Icon, { name: "plus", size: 14 }),
            React.createElement("span", { className: "wl-list-name" }, "New list…")),
      watching ? React.createElement("button", { className: "wl-list-row wl-remove", onClick: removeAll },
        React.createElement(Icon, { name: "trash", size: 14 }),
        React.createElement("span", { className: "wl-list-name" }, "Remove from all")) : null) : null
  );
}
// The notes you saved on a holding, shown in the stock card as a collapsible
// dropdown directly beneath the watchlist control — so the context you wrote
// when you bought (thesis, account, "held since…") is one tap away on the card,
// not buried in the edit form.
function HoldingNotesControl(_refHN) {
  const { Icon } = window.PBApp;
  let { notes } = _refHN;
  const [open, setOpen] = useState(false);
  const text = (notes || '').trim();
  if (!text) return null;
  return React.createElement("div", { className: "hn-control" },
    React.createElement("button", {
      className: "wl-toggle hn-toggle", onClick: () => setOpen(o => !o), "aria-expanded": open
    },
      React.createElement(Icon, { name: "edit", size: 15 }),
      React.createElement("span", { className: "wl-toggle-label" }, "Your notes"),
      React.createElement(Icon, { name: "chevron", size: 14, className: "wl-toggle-caret" + (open ? " open" : "") })),
    open ? React.createElement("div", { className: "wl-panel hn-panel" },
      React.createElement("div", { className: "hn-note-text" }, text)) : null
  );
}
// Friendly "as of" date for an indicator reading. FRED monthly series anchor to
// the 1st of the month, so those read as "May 2026"; daily/weekly read in full.
function fmtIndicatorAsOf(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00Z');
  if (isNaN(d.getTime())) return dateStr;
  return d.getUTCDate() === 1
    ? d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
// The big value + change readout for an indicator card (unit-aware; no currency
// symbol). Shows the previous reading and, for released data (FRED/liquidity),
// the "as of" date so it's clear how fresh the number is.
function IndicatorValueBlock(_refIVB) {
  const { fmtIndicator } = window.PBApp;
  let { indicator, quote } = _refIVB;
  if (!quote) return React.createElement("div", { className: "price-block-wrap" },
    React.createElement("span", { className: "mono text-dim price-wait xl" }, React.createElement(window.PBViews.PriceWait)));
  const up = quote.change >= 0;
  const flat = !quote.change;
  const hasAsOf = !!quote.asOf;
  const hasPrev = typeof quote.prevClose === 'number' && isFinite(quote.prevClose);
  return React.createElement("div", { className: "price-block-wrap" },
    React.createElement("div", { className: "flex items-baseline gap-2" },
      React.createElement("span", { className: "price price-xl" }, fmtIndicator(indicator, quote.price)),
      !flat && React.createElement("span", { className: `chg ${up ? 'up' : 'down'}` },
        up ? "▲" : "▼", " ", fmtIndicator(indicator, quote.change, { signed: true }))
    ),
    (hasPrev || hasAsOf) && React.createElement("div", { className: "daily-block" },
      React.createElement("div", { className: "daily-col" },
        hasPrev && React.createElement("div", { className: "daily-row prevclose-row" },
          React.createElement("span", { className: "daily-label" }, hasAsOf ? "Previous" : "Prev close"),
          React.createElement("span", { className: "daily-val mono prevclose-val" }, fmtIndicator(indicator, quote.prevClose))),
        hasAsOf && React.createElement("div", { className: "daily-row prevclose-row" },
          React.createElement("span", { className: "daily-label" }, "As of"),
          React.createElement("span", { className: "daily-val mono prevclose-val" }, fmtIndicatorAsOf(quote.asOf)))
      ))
  );
}
// The plain-English "deep dive" for an indicator: what it is, how to read it,
// and a small quick-reference of typical levels.
function IndicatorAbout(_refIA) {
  const { Icon } = window.PBApp;
  let { indicator, info } = _refIA;
  if (!info) return null;
  return React.createElement("div", { className: "indicator-about" },
    React.createElement("div", { className: "indicator-about-head" },
      React.createElement(Icon, { name: "gauge", size: 14 }),
      React.createElement("span", null, "What is ", indicator.label, "?")),
    React.createElement("p", { className: "indicator-about-what" }, info.what),
    React.createElement("div", { className: "indicator-about-sub" }, "How to read it"),
    React.createElement("p", { className: "indicator-about-interpret" }, info.interpret),
    info.levels && info.levels.length > 0 && React.createElement("div", { className: "indicator-levels" },
      info.levels.map((lv, i) => React.createElement("div", { key: i, className: "indicator-level" },
        React.createElement("span", { className: "indicator-level-label" }, lv.label),
        React.createElement("span", { className: "indicator-level-range" }, lv.range)))),
    React.createElement("div", { className: "indicator-about-note" },
      "Educational only — not investment advice."));
}
// Stock / indicator detail card - the app's richest read-only surface (quote,
// position P&L, chart, fundamentals, watchlist, notes, news + a price-alert
// popup via ReactDOM.createPortal). Display + delegate only; mutations are props.
function DetailModal(_ref10) {
  const { Icon, useBodyScrollLock, prettyName, resolveTickerName, fmt, fmtCcy, fmtCcySigned, fmtIndicator, indicatorFor, timeAgo, PriceBlock } = window.PBApp;
  const valueHidden = PBStore.useSetting('valueHidden');
  let {
    selected,
    positions,
    watchlist,
    watchlistGroups,
    alerts,
    news,
    historyByTicker,
    fundamentals,
    fxRates,
    onClose,
    onAddWatch,
    onRemoveWatch,
    onMoveWatch,
    onToggleWatchList,
    onAddWatchGroup,
    onAddAlert,
    onRemoveAlert,
    onLoadNews,
    onLoadHistory,
    onRetryFundamentals
  } = _ref10;
  const prices = PBStore.usePricesMap();
  const {
    ticker,
    market
  } = selected;
  const liveQuote = prices[priceKey(market, ticker)];
  // Stocks opened from the heatmap / picks aren't in the main price feed, so
  // fetch their quote on demand — this gives the detail its price, change and
  // company name instead of just a bare ticker.
  const [fetchedQuote, setFetchedQuote] = useState(null);
  useEffect(() => {
    setFetchedQuote(null);
    if (!liveQuote) {
      let alive = true;
      fetchQuote(ticker, market).then(q => { if (alive && q) setFetchedQuote(q); });
      return () => { alive = false; };
    }
  }, [ticker, market]);
  const quote = liveQuote || fetchedQuote;
  const pos = positions ? positions.find(p => p.ticker === ticker && p.market === market) : null;
  // Macro/market indicators (10Y yield, DXY, CPI, Fear & Greed, …) reuse this
  // card but in "indicator mode": unit-aware value, a plain-English explanation,
  // and price triggers — no position, watchlist, fundamentals or news.
  const indicator = indicatorFor(market, ticker);
  const isIndicator = !!indicator;
  const info = isIndicator ? INDICATOR_INFO[indicator.key] : null;
  // The number a fresh price-trigger pre-fills to (indicator unit precision for
  // indicators; for a price 2dp, or enough to say something below 1).
  const defaultTarget = (q) => !q ? '' : isIndicator ? q.price.toFixed(indicator.decimals) : PBCore.priceInputValue(q.price);
  // Name resolution prefers the name saved on the holding, then the live quote /
  // curated lists. Null (never the bare ticker) so the subtitle doesn't echo the
  // ticker that's already the card's heading.
  const displayName = isIndicator ? indicator.label
    : ((pos && pos.name) ? prettyName(pos.name) : (resolveTickerName(ticker, market, quote) || null));
  // A unit trust has no ticker symbol — its "ticker" is an opaque Morningstar id,
  // so the fund name (not the id) is the card's heading and the subtitle drops
  // the duplicate name, leaving just the market badge.
  const isUnitTrust = !isIndicator && isUnitTrustId(ticker);
  const headTitle = isIndicator ? indicator.short : (isUnitTrust && displayName ? displayName : ticker);
  const subName = isUnitTrust ? null : displayName;
  const ccy = marketCurrency(market);
  // Crypto cards get a USD/ZAR switch (Jan, 2026-12-17) that re-prices the whole
  // card -- headline price, day move, prev close, 52W high, chart, key stats and
  // price-alert targets -- at the LIVE USD/ZAR rate (the same table "Your
  // position" already converts rand-bought coins with). It opens in dollars every
  // time: plain component state, deliberately never persisted. "Your position" is
  // not switched -- it is already in the currency the coins were paid for, the
  // only one whose cost and P/L are real figures rather than today's re-statement.
  const isCryptoCard = !isIndicator && market === 'CRYPTO';
  const fxTable = fxRates?.rates || null;
  const zarRate = isCryptoCard ? convertCcy(1, ccy, 'ZAR', fxTable) : null;
  const canZar = zarRate != null && isFinite(zarRate) && zarRate > 0;
  const [viewCcy, setViewCcy] = useState(ccy);
  useEffect(() => { setViewCcy(ccy); }, [ticker, market]);
  // convertQuoteCcy returns null without a rate, so a dollar figure can never be
  // printed behind an "R": no converted quote means the card stays in dollars.
  const zarQuote = useMemo(
    () => (canZar && viewCcy === 'ZAR' && quote) ? PBCore.convertQuoteCcy(quote, ccy, 'ZAR', fxTable) : null,
    [quote, canZar, viewCcy, zarRate]);
  const showZar = !!zarQuote;
  const shownQuote = zarQuote || quote;
  const shownCcy = showZar ? 'ZAR' : ccy;
  const fmtPx = (v) => fmtUnitPrice(v, showZar ? 'ZAR' : marketCurrency(market));
  // Price-trigger formatting: indicators show their own unit (e.g. "4.45%",
  // "F&G 20", "$18.05T") instead of a currency symbol. Alerts are STORED and
  // evaluated in the native currency (the Worker cron watches the dollar price);
  // in rand view a target is typed in rand and converted once, on save.
  const alertPrefix = isIndicator ? (indicator.unit === 'usd_t' ? '$' : '') : (CURRENCY_SYMBOLS[shownCcy] || '$');
  const fmtAlertTarget = (v) => isIndicator ? fmtIndicator(indicator, v) : fmtUnitPrice(v, shownCcy);
  const fmtStoredTarget = (v) => showZar ? fmtUnitPrice(convertCcy(v, ccy, 'ZAR', fxTable), 'ZAR') : fmtUnitPrice(v, ccy);
  const targetToNative = (t) => showZar ? convertCcy(t, 'ZAR', ccy, fxTable) : t;
  const [dir, setDir] = useState('above');
  const [target, setTarget] = useState(defaultTarget(quote));
  const [note, setNote] = useState('');
  const [range, setRange] = useState(isIndicator ? (indicator.defaultRange || '1y') : '1y');
  const [showAlertForm, setShowAlertForm] = useState(!!selected.openAlerts);
  const panelRef = useRef(null);
  useSwipeDownToClose(panelRef, onClose);
  useBodyScrollLock();
  const history = historyByTicker ? historyByTicker[priceKey(market, ticker) + ':' + range] : null;
  // The chart in rand: every bar at the same live rate as the headline price, so
  // the line's shape and % moves are the dollar chart's, only the levels change.
  const shownHistory = useMemo(() => {
    if (!showZar || !history || !history.data || !Array.isArray(history.data.points)) return history;
    const sc = (v) => (typeof v === 'number' && isFinite(v)) ? v * zarRate : v;
    return { ...history, data: { ...history.data,
      prevClose: sc(history.data.prevClose),
      points: history.data.points.map(pt => ({ ...pt, p: sc(pt.p) })) } };
  }, [history, showZar, zarRate]);
  // A target typed in one currency is meaningless in the other: re-prefill on a flip.
  useEffect(() => { if (shownQuote) setTarget(defaultTarget(shownQuote)); }, [shownCcy]);
  useEffect(() => {
    if (quote && !target) setTarget(defaultTarget(quote));
  }, [quote]);
  useEffect(() => {
    if (onLoadHistory) onLoadHistory(range);
  }, [range]);
  const submitAlert = () => {
    const t = parseDecimal(target);
    if (!isFinite(t)) return;
    if (!isIndicator && t <= 0) return; // prices are positive; indicator targets can be 0+
    const tn = targetToNative(t);
    if (tn == null || !isFinite(tn) || (!isIndicator && tn <= 0)) return;
    onAddAlert(ticker, market, dir, tn, note);
    setNote('');
  };
  return React.createElement("div", {
    className: "modal",
    onClick: e => {
      if (e.target.classList.contains('modal')) onClose();
    }
  }, React.createElement("div", {
    className: "modal-backdrop",
    onClick: onClose
  }), React.createElement("div", {
    className: "modal-panel stock-detail-panel",
    ref: panelRef
  }, React.createElement("div", {
    className: "modal-handle"
  }), React.createElement("div", {
    className: "modal-header"
  }, React.createElement("div", { style: { minWidth: 0 } }, React.createElement("div", {
    className: "modal-title"
  }, headTitle), React.createElement("div", {
    className: "modal-subtitle"
  }, subName ? React.createElement(React.Fragment, null, subName, " \xB7 ") : null, React.createElement("span", {
    className: "market-badge"
  }, isIndicator ? "Indicator" : (isUnitTrust ? "Unit trust" : market)))), React.createElement("button", {
    className: "modal-close",
    onClick: onClose,
    "aria-label": "Close"
  }, React.createElement(Icon, {
    name: "x"
  }))), React.createElement("div", {
    className: "modal-body"
  }, 
    React.createElement("div", { style: { position: 'relative' } },
      isIndicator
        ? React.createElement(IndicatorValueBlock, { indicator: indicator, quote: quote })
        : React.createElement(PriceBlock, { quote: shownQuote, size: "xl", showDailyRow: true, market: market, currency: showZar ? 'ZAR' : undefined }),
      React.createElement("button", {
        className: "detail-alert-bell",
        onClick: () => {
          // Open the alert popup fresh each time — same behaviour as the
          // watchlist bell (openAlertPopup): default to "above" and pre-fill
          // the current price so it's consistent across the app.
          setDir('above');
          setTarget(defaultTarget(shownQuote));
          setNote('');
          setShowAlertForm(true);
        },
        "aria-label": "Price alerts"
      }, React.createElement(Icon, { name: "bell", size: 16 }),
        alerts.length > 0 && React.createElement("span", { className: "detail-alert-count" }, alerts.length))
    ),

    // USD/ZAR switch (crypto cards only) -- directly under the price it flips.
    isCryptoCard ? React.createElement("div", { className: "detail-ccy-row" },
      React.createElement("button", {
        type: "button", className: "ccy-toggle detail-ccy-toggle", role: "switch",
        "aria-checked": showZar, "aria-label": "Show prices in rand",
        disabled: !canZar,
        onClick: () => setViewCcy(v => v === 'ZAR' ? ccy : 'ZAR')
      },
        React.createElement("span", { className: "ccy-toggle-label" + (showZar ? "" : " active") }, "USD"),
        React.createElement("span", { className: "ccy-toggle-track" + (showZar ? " on" : "") },
          React.createElement("span", { className: "ccy-toggle-thumb" })),
        React.createElement("span", { className: "ccy-toggle-label" + (showZar ? " active" : "") }, "ZAR")),
      React.createElement("span", { className: "detail-ccy-rate mono" },
        canZar ? "$1 = R" + zarRate.toFixed(2) : "No USD/ZAR rate yet")) : null,

    // Plain-English explanation — the "deep dive" that helps a retail investor
    // understand what this indicator means and how to read it.
    info && React.createElement(IndicatorAbout, { indicator: indicator, info: info }),

    !isIndicator && onAddWatch ? React.createElement(WatchlistControl, {
      ticker: ticker, market: market, name: displayName,
      watchlist: watchlist, watchlistGroups: watchlistGroups,
      onAddWatch: onAddWatch, onRemoveWatch: onRemoveWatch,
      onMoveWatch: onMoveWatch, onToggleWatchList: onToggleWatchList, onAddWatchGroup: onAddWatchGroup
    }) : null,

    // Notes you left on this holding — collapsible, just below the watchlist box.
    !isIndicator && pos && pos.notes ? React.createElement(HoldingNotesControl, { notes: pos.notes }) : null,

    !isIndicator && pos && quote && (() => {
      // A plain top-to-bottom list reads far more clearly than a 3×2 grid:
      // label on the left, value on the right, one fact per line. The two
      // figures users care about most — what they paid vs. what it's worth now —
      // sit together under a divider with the clearer "Purchase value" /
      // "Current value" wording, with Profit / Loss as the bottom line.
      // Value the position in its cost currency (native for normal holdings, the
      // fiat the user paid for crypto bought in ZAR), so every line reads in one
      // coherent currency and the price-vs-cost % is meaningful.
      const rates = fxRates?.rates || null;
      const val = valuePositionInCostCcy(pos, quote, rates);
      const posCcy = val.ccy;
      const curPriceInCcy = posCcy === val.native
        ? quote.price
        : convertCcy(quote.price, val.native, posCcy, rates);
      const purchaseValue = val.cost;
      const currentValue = val.value;
      const pl = val.gain;
      const plPct = val.gainPct != null ? val.gainPct : 0;
      const isCryptoPos = pos.market === 'CRYPTO';
      const hid = (v) => React.createElement("span", { className: valueHidden ? "hsum-blur-inline" : "" }, v);
      const posLine = (label, value, opts) => React.createElement("div", {
        className: "pos-line" + ((opts && opts.sep) ? " pos-line-sep" : "") + ((opts && opts.strong) ? " pos-line-strong" : "")
      },
        React.createElement("span", { className: "pos-line-label" }, label),
        React.createElement("span", { className: "pos-line-val mono" + ((opts && opts.cls) ? " " + opts.cls : "") }, value));
      return React.createElement("div", { className: "holding-card" },
        React.createElement("div", { className: "eyebrow" }, "Your position"),
        React.createElement("div", { className: "pos-list" },
          posLine(isCryptoPos ? "Amount" : "Shares", hid(PBCore.fmtQty(pos.shares))),
          posLine(isCryptoPos ? "Avg cost" : "Avg price", fmtUnitPrice(pos.costBasis, posCcy)),
          posLine("Current price", curPriceInCcy != null ? fmtUnitPrice(curPriceInCcy, posCcy) : fmtUnitPrice(quote.price, ccy)),
          posLine("Purchase value", currentValue != null ? hid(fmtCcy(purchaseValue, posCcy)) : "—", { sep: true }),
          posLine("Current value", currentValue != null ? hid(fmtCcy(currentValue, posCcy)) : "—"),
          posLine("Profit / Loss",
            React.createElement(React.Fragment, null,
              hid(fmtCcySigned(pl, posCcy)), " (", plPct >= 0 ? '+' : '', plPct.toFixed(1), "%)"),
            { strong: true, cls: (pl != null && pl >= 0) ? 'text-up' : 'text-down' })
        )
      );
    })(),

    !isIndicator && quote && quote.yearHigh ? React.createElement("div", {
      className: "ath-strip"
    }, React.createElement("span", { className: "eyebrow" }, "52W High"),
      React.createElement("span", { className: "mono" }, fmtPx(shownQuote.yearHigh)),
      React.createElement("span", {
        className: `mono ${quote.price >= quote.yearHigh * 0.995 ? 'text-up' : 'text-muted'}`
      }, quote.price >= quote.yearHigh * 0.995 ? 'At high' : ((quote.price - quote.yearHigh) / quote.yearHigh * 100).toFixed(2) + '%')) : null,
    !isIndicator && React.createElement(EarningsBadge, { fundamentals: fundamentals }),
    React.createElement(PriceChart, {
      history: shownHistory, loading: history?.loading,
      range: range, onRangeChange: setRange,
      currency: showZar ? 'ZAR' : (quote?.currency || ccy),
      quote: shownQuote,
      indicator: indicator,
      rangeKeys: isIndicator ? indicator.chartRanges : null,
      onRetry: () => { if (onLoadHistory) onLoadHistory(range); }
    }),
    !isIndicator && React.createElement(FundamentalsBlock, { fundamentals: fundamentals, quote: quote, market: market, fxRates: fxRates, onRetry: onRetryFundamentals, priceView: showZar ? 'ZAR' : null }),

    // Price alerts open as a centered popup — the same dialog the watchlist
    // bell shows — for a consistent experience across the app. Rendered through
    // a portal to document.body so it isn't trapped inside the detail panel's
    // transformed (will-change) scroll container, and elevated above the modal.
    showAlertForm && ReactDOM.createPortal(
      React.createElement("div", { className: "alert-popup-overlay alert-popup-elevated" },
        React.createElement("div", { className: "alert-popup-backdrop", onClick: () => setShowAlertForm(false) }),
        React.createElement("div", { className: "alert-popup-panel" },
          React.createElement("div", { className: "alert-popup-header" },
            React.createElement("div", null,
              React.createElement("div", { className: "modal-title" }, headTitle),
              React.createElement("div", { className: "modal-subtitle" }, "Price alerts \xB7 ", React.createElement("span", { className: "market-badge" }, isIndicator ? "Indicator" : market))),
            React.createElement("button", { className: "modal-close", onClick: () => setShowAlertForm(false), "aria-label": "Close" },
              React.createElement(Icon, { name: "x" }))),
          alerts.length > 0 && React.createElement("div", {
            style: { display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }
          }, alerts.map(a => React.createElement("div", {
            key: a.id, className: "alert-item"
          }, React.createElement("div", null,
            React.createElement("div", { className: "mono text-sm" },
              a.direction === 'above' ? '↑ above ' : '↓ below ', isIndicator ? fmtAlertTarget(a.targetPrice) : fmtStoredTarget(a.targetPrice)),
            a.note && React.createElement("div", { className: "text-xs text-dim mt-1" }, a.note)),
            React.createElement("button", {
              className: "btn btn-ghost btn-xs",
              onClick: () => onRemoveAlert(a.id), "aria-label": "Remove"
            }, React.createElement(Icon, { name: "x", size: 12 }))))),
          showZar && React.createElement("div", { className: "text-xs text-dim alert-ccy-note" }, (() => {
            const t = parseDecimal(target);
            const tn = isFinite(t) && t > 0 ? targetToNative(t) : null;
            return (tn != null ? "Saved as " + fmt(tn, market) + ". " : "")
              + "Alerts watch the dollar price; a rand target is converted at $1 = R" + zarRate.toFixed(2) + ".";
          })()),
          React.createElement("div", { className: "alert-form" },
            React.createElement("div", { className: "alert-dir-group", role: "radiogroup", "aria-label": "Trigger direction" },
              React.createElement("button", {
                type: "button", role: "radio", "aria-checked": dir === 'above',
                className: `alert-dir-btn up ${dir === 'above' ? 'active' : ''}`,
                onClick: () => setDir('above')
              }, React.createElement("span", { className: "alert-dir-arrow" }, "↑"),
                React.createElement("span", { className: "alert-dir-label" }, "Above")),
              React.createElement("button", {
                type: "button", role: "radio", "aria-checked": dir === 'below',
                className: `alert-dir-btn down ${dir === 'below' ? 'active' : ''}`,
                onClick: () => setDir('below')
              }, React.createElement("span", { className: "alert-dir-arrow" }, "↓"),
                React.createElement("span", { className: "alert-dir-label" }, "Below"))
            ),
            React.createElement("div", { className: "alert-target-row" },
              React.createElement("div", { className: "input-prefix-wrap alert-target-wrap" },
                React.createElement("span", { className: "prefix" }, alertPrefix),
                React.createElement("input", {
                  type: "text", inputMode: "decimal",
                  autoComplete: "off", autoCorrect: "off", spellCheck: false,
                  placeholder: isIndicator ? "Target value" : "Target price", value: target,
                  onChange: e => setTarget(cleanAmountInput(e.target.value)),
                  className: "alert-target-input"
                }))),
            amountHint(target, setTarget),
            market === 'MACRO' ? React.createElement("div", { className: "text-xs text-dim alert-open-only" },
              "Checked only while the app is open.") : null,
            React.createElement("input", {
              type: "text", placeholder: "Note (optional)",
              value: note, onChange: e => setNote(e.target.value),
              maxLength: "80", className: "alert-note-input"
            }),
            React.createElement("button", {
              className: `btn btn-block mt-3 alert-submit ${dir === 'above' ? 'up' : 'down'}`,
              onClick: submitAlert
            }, React.createElement(Icon, { name: "plus" }),
              " Alert when ", dir === 'above' ? 'above ' : 'below ',
              target && isFinite(parseDecimal(target)) ? fmtAlertTarget(parseDecimal(target)) : 'target')))),
      document.body
    ),

    !isIndicator && React.createElement("div", null, React.createElement("div", {
      className: "eyebrow",
      style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }
    }, React.createElement("span", null, "News"), news?.loading && news.data ? busyMark("Fetching headlines") : null), news && news.data && news.data.length > 0 ? React.createElement("div", null, news.data.map((n, i) => React.createElement("a", {
      key: i,
      href: /^https?:\/\//i.test(n.link || '') ? n.link : undefined, // only http(s): feed/AI-supplied text must never become a javascript: link
      target: "_blank", rel: "noopener",
      className: `news-item${n.ai ? ' news-item-ai' : ''}`
    }, React.createElement("div", { className: "news-title" },
      n.ai && React.createElement("span", { className: "news-ai-badge" }, "AI"), n.title),
      n.summary && React.createElement("div", { className: "news-summary" }, n.summary),
      React.createElement("div", { className: "news-meta" },
        React.createElement("span", null, n.source),
        n.pubDate && React.createElement(React.Fragment, null,
          React.createElement("span", null, "·"),
          React.createElement("span", null, timeAgo(n.pubDate))),
        React.createElement(Icon, { name: "external", size: 11 }))))) : React.createElement("div", {
      className: "text-sm text-dim"
    }, news?.loading ? waiting('news') : 'No recent headlines found. Yahoo Finance RSS may be rate-limited — try again later.')))));
}
// AlertsModal (moved from app.js, Phase 4 inc 18) — price-trigger + triggered-history sheet.
// Pure display/delegate: removes/clears alerts and requests notification permission through
// props; alert evaluation + money math stay in pb-core. Deps reached via the PBApp bridge.
function AlertsModal(_ref11) {
  const { Icon, fmt, timeAgo, useBodyScrollLock, indicatorFor, fmtIndicator } = window.PBApp;
  // Indicator alerts (US10Y, Fear & Greed, payrolls) carry their own unit;
  // fmt() priced them as dollars ("$4.50") and dropped a negative's sign.
  const fmtTarget = (a) => {
    const ind = indicatorFor(a.market, a.ticker);
    return ind ? fmtIndicator(ind, a.targetPrice) : fmtUnitPrice(a.targetPrice, marketCurrency(a.market));
  };
  const alertName = (a) => { const ind = indicatorFor(a.market, a.ticker); return ind ? ind.label : a.ticker; };
  let {
    alerts,
    triggered,
    notifPerm,
    onClose,
    onRemoveAlert,
    onClearTriggered,
    onRequestPerm,
    onOpenDetail
  } = _ref11;
  const panelRef = useRef(null);
  useSwipeDownToClose(panelRef, onClose);
  useBodyScrollLock();
  // Tapping a trigger or alert jumps straight to that company's chart. Close the
  // sheet first so the detail card opens cleanly on top of the dashboard.
  const openChart = (ticker, market) => {
    if (!onOpenDetail) return;
    onClose();
    onOpenDetail(ticker, market);
  };
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  const iOSNeedsInstall = isIOS && !standalone;
  const recentTriggered = triggered.slice(0, 30);
  return React.createElement("div", {
    className: "modal"
  }, React.createElement("div", {
    className: "modal-backdrop",
    onClick: onClose
  }), React.createElement("div", {
    className: "modal-panel",
    ref: panelRef
  }, React.createElement("div", {
    className: "modal-handle"
  }), React.createElement("div", {
    className: "modal-header"
  }, React.createElement("div", null, React.createElement("div", {
    className: "modal-title"
  }, "Alerts"), React.createElement("div", {
    className: "modal-subtitle"
  }, "Price triggers \xB7 triggered history")), React.createElement("button", {
    className: "modal-close",
    onClick: onClose,
    "aria-label": "Close"
  }, React.createElement(Icon, {
    name: "x"
  }))), React.createElement("div", {
    className: "modal-body"
  }, iOSNeedsInstall ? React.createElement("div", {
    className: "perm-box warn"
  }, React.createElement("div", {
    className: "perm-title"
  }, React.createElement(Icon, {
    name: "alert",
    size: 14
  }), " iOS: install to Home Screen first"), React.createElement("div", {
    className: "perm-body"
  }, "iPhone notifications only work from a home-screen-installed PWA (iOS 16.4+). Tap the Share button in Safari, then \"Add to Home Screen\", then reopen from the home screen and enable notifications.")) : notifPerm === 'default' ? React.createElement("div", {
    className: "perm-box"
  }, React.createElement("div", {
    className: "perm-title"
  }, React.createElement(Icon, {
    name: "bell",
    size: 14
  }), " Enable notifications"), React.createElement("div", {
    className: "perm-body"
  }, "Get a push when a price crosses your target. In-app alerts also fire as toasts while the app is open."), React.createElement("button", {
    className: "btn btn-primary",
    onClick: onRequestPerm
  }, React.createElement(Icon, {
    name: "bell"
  }), " Enable notifications")) : notifPerm === 'granted' ? React.createElement("div", {
    className: "perm-box ok"
  }, React.createElement("div", {
    className: "perm-title"
  }, React.createElement(Icon, {
    name: "checkCircle",
    size: 14
  }), " Notifications enabled"), React.createElement("div", {
    className: "perm-body"
  }, "Alerts fire while the app is open, and in the background when it's installed to your home screen — Android/Chrome checks your alerts periodically even when the app is closed. On iPhone, background checks aren't supported, so keep the app recently used for lock-screen delivery.")) : notifPerm === 'denied' ? React.createElement("div", {
    className: "perm-box err"
  }, React.createElement("div", {
    className: "perm-title"
  }, React.createElement(Icon, {
    name: "x",
    size: 14
  }), " Notifications blocked"), React.createElement("div", {
    className: "perm-body"
  }, "You previously blocked notifications. Re-enable in Settings \u2192 Notifications \u2192 Playbook (or Safari).")) : React.createElement("div", {
    className: "perm-box warn"
  }, React.createElement("div", {
    className: "perm-title"
  }, "Notifications not supported"), React.createElement("div", {
    className: "perm-body"
  }, "This browser doesn't support web notifications. Alerts will still show as in-app toasts.")),
    React.createElement("div", null, React.createElement("div", {
    className: "eyebrow",
    style: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center'
    }
  }, React.createElement("span", null, "Triggered (", triggered.length, ")"), triggered.length > 0 && React.createElement("button", {
    className: "btn btn-ghost btn-xs",
    onClick: () => {
      if (confirm('Clear all triggered history?')) onClearTriggered();
    }
  }, "Clear all")), triggered.length === 0 ? React.createElement("div", {
    className: "text-sm text-dim"
  }, "No alerts have triggered yet.") : React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: 6
    }
  }, recentTriggered.map(t => React.createElement("div", {
    key: t.id,
    className: "alert-item alert-item-tap",
    role: "button",
    tabIndex: 0,
    "aria-label": `Open ${t.ticker} chart`,
    onClick: () => openChart(t.ticker, t.market),
    onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openChart(t.ticker, t.market); } }
  }, React.createElement("div", null, React.createElement("div", null, React.createElement("span", {
    className: "tkr-sm"
  }, alertName(t)), " ", React.createElement("span", {
    className: "market-badge"
  }, t.market), " ", React.createElement("span", {
    className: "mono text-sm"
  }, t.direction === 'above' ? '↑ ' : '↓ ', fmtTarget(t))), React.createElement("div", {
    className: "text-xs text-dim mt-1"
  }, timeAgo(t.triggeredAt), " \xB7 hit at ", fmtTarget({ ...t, targetPrice: t.triggerPrice }))), React.createElement(Icon, {
    name: "chevron", size: 15, className: "alert-item-go"
  }))))), React.createElement("div", null, React.createElement("div", {
    className: "eyebrow"
  }, "Active (", alerts.length, ")"), alerts.length === 0 ? React.createElement("div", {
    className: "text-sm text-dim"
  }, "No active alerts. Tap any ticker to set one.") : React.createElement("div", {
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: 6
    }
  }, alerts.map(a => React.createElement("div", {
    key: a.id,
    className: "alert-item alert-item-tap",
    role: "button",
    tabIndex: 0,
    "aria-label": `Open ${a.ticker} chart`,
    onClick: () => openChart(a.ticker, a.market),
    onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openChart(a.ticker, a.market); } }
  }, React.createElement("div", null, React.createElement("div", null, React.createElement("span", {
    className: "tkr-sm"
  }, alertName(a)), " ", React.createElement("span", {
    className: "market-badge"
  }, a.market)), React.createElement("div", {
    className: "mono text-sm"
  }, a.direction === 'above' ? '↑ above ' : '↓ below ', fmtTarget(a)), !PBCore.backgroundCheckable(a) && React.createElement("div", {
    className: "text-xs text-dim mt-1"
  }, "Checked only while the app is open"), a.note && React.createElement("div", {
    className: "text-xs text-dim mt-1"
  }, a.note)), React.createElement("button", {
    className: "btn btn-ghost btn-xs",
    onClick: e => { e.stopPropagation(); onRemoveAlert(a.id); },
    "aria-label": "Remove"
  }, React.createElement(Icon, {
    name: "x",
    size: 12
  })))))))));
}
function ImportModal({ onClose, onImport, onImportCrypto, onImportStatements, onBackup, defaultMarket, positions, transactions, contributions, tfsaDeposits, fxRates }) {
  const { Icon, fmt, uid, resolveTickerName, useBodyScrollLock, TickerSearch, parseImportFile, ocrImageFile, searchListingsMulti } = window.PBApp;
  const DATA = window.PB_DATA; // data.js loads after this bucket - read at render time
  const todayISO = PBCore.localDateKey();
  const [stage, setStage] = useState('input'); // 'input' | 'review'
  const [rows, setRows] = useState([]);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [importing, setImporting] = useState(false);
  // The market the user expects these holdings to live on. It biases every
  // name→listing match (e.g. "Anglo American" → AGL.JO on JSE vs AAL.L on LSE).
  const [chosenMarket, setChosenMarket] = useState(defaultMarket || 'US');
  // Sector the user picks for a row the classifier can't place ("Other"). Saved
  // to the persistent sector cache on import so it's remembered next time.
  const [sectorByRow, setSectorByRow] = useState({});
  // On-device OCR of Easy Equities screenshots: progress + status while reading.
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStep, setOcrStep] = useState('');
  const [ocrError, setOcrError] = useState('');
  // Confirm before discarding a review in progress (only the X button can close
  // the review stage — swipe and backdrop are disabled there).
  const [confirmClose, setConfirmClose] = useState(false);
  const [fromSales, setFromSales] = useState(null); // paid for from an earlier sale?
  const [tfsaFromSales, setTfsaFromSales] = useState(null); // ... and the same for the TFSA rows
  // Luno screenshots skip the listing matcher entirely: their trades go to the
  // 'crypto' stage (CryptoTradesReview) as one merged scan.
  const [cryptoScan, setCryptoScan] = useState(null);
  // Easy Equities trading statements get a stage of their own too (StatementReview).
  const [statements, setStatements] = useState(null);
  const isCryptoTab = defaultMarket === 'CRYPTO';
  const fileRef = useRef(null);
  const imgRef = useRef(null);
  const panelRef = useRef(null);
  // Swipe-to-dismiss only on the input stage; the review stage is locked so
  // scrolling the matches can never flick the sheet closed.
  useSwipeDownToClose(panelRef, onClose, stage === 'input');
  useBodyScrollLock();
  // The X (and any close intent) prompts when there's a review in flight.
  const requestClose = () => {
    if ((stage === 'review' && rows.length > 0 && !importing) || stage === 'crypto' || stage === 'statement') setConfirmClose(true);
    else onClose();
  };

  const toRows = (holdings, market) => holdings.map(h => ({
    id: uid(),
    query: h.query || '',
    tickerHint: h.tickerHint || null,
    market: h.marketHint || market,
    // The import row explicitly named its market (a ticker exchange suffix or an
    // exchange/market column) — so the matcher must stay on it and never drift to
    // a foreign cross-listing.
    marketExplicit: !!h.marketHint,
    ticker: '',                 // resolved live symbol
    resolvedName: h.nameHint || h.query || '',
    candidates: [],
    shares: h.shares != null ? String(h.shares) : '',
    costBasis: h.costBasis != null ? String(h.costBasis) : '',
    purchaseDate: h.purchaseDate || '',
    costs: h.costs || null,     // fees read off the screenshot, by kind
    status: null,               // null | 'resolving' | 'ok' | 'notfound'
    currentPrice: null,
    include: true,
    showAlts: false,
  }));

  const handleParsed = (holdings) => {
    if (!holdings || holdings.length === 0) {
      setParseError("Couldn't find anything to import. Paste a list of company names (one per line) — e.g. \"Broadcom\", \"Naspers\" — or broker rows like \"Broadcom, 10, 800\".");
      return;
    }
    const r = toRows(holdings, chosenMarket);
    setRows(r);
    setStage('review');
    setParseError('');
    resolveRows(r);
  };

  const isImageFile = (f) => !!f && (/^image\//.test(f.type) || /\.(png|jpe?g|webp|heic|heif|bmp|gif)$/i.test(f.name || ''));

  const handleFiles = async (files) => {
    const file = files && files[0];
    if (!file) return;
    // Screenshots (Easy Equities holdings) route to the on-device OCR path; every
    // other file type (CSV / XLSX / PDF / text) goes through the native parsers.
    if (isImageFile(file)) return handleScreenshots(files);
    setParsing(true); setParseError('');
    try {
      const found = [], holdings = [];
      for (const f of Array.from(files)) {
        const got = await parseImportFile(f);
        if (got.statement) found.push(got.statement); else holdings.push(...got);
      }
      if (!found.length) { handleParsed(holdings); return; }
      const odd = found.find(s => s.unsupported);
      if (odd) { setParseError(`Playbook can't read the ${odd.unsupported} account yet, only ZAR, TFSA, USD, GBP and AUD.`); return; }
      if (holdings.length) { setParseError("Some of those files aren't Easy Equities reports. Import those on their own."); return; }
      if (!found.some(s => s.trades.length)) { setParseError("There are no buys or sells in that report."); return; }
      if (!onImportStatements) { setParseError("Easy Equities reports can't be imported from here."); return; }
      setStatements(found);
      setStage('statement');
    } catch (e) {
      setParseError(e?.message || 'Could not read that file. Try CSV, XLSX, or paste the rows instead.');
    } finally {
      setParsing(false);
    }
  };

  // OCR one or more Easy Equities screenshots in-browser, then hand the extracted
  // holdings to the same review flow as a pasted list. Each detail screenshot
  // yields one holding; a portfolio-list screenshot can yield several.
  const handleScreenshots = async (files) => {
    const imgs = Array.from(files || []).filter(isImageFile);
    if (!imgs.length) return;
    setOcrBusy(true); setOcrError(''); setParseError(''); setOcrProgress(0);
    try {
      const all = [];
      const lunoScans = [];
      for (let k = 0; k < imgs.length; k++) {
        setOcrStep(imgs.length > 1 ? `Reading screenshot ${k + 1} of ${imgs.length}…` : 'Reading screenshot…');
        setOcrProgress(0);
        const { text, headerText, lines, marks } = await ocrImageFile(imgs[k], p => setOcrProgress(p));
        // A Luno screen (a coin's page, Exchange → My trades, or an order's details) is read as trades,
        // not holdings. lines + marks carry each table row's buy/sell bar colour.
        const luno = PBImport.parseLunoScreenshot(text, { lines, marks });
        if (luno) { lunoScans.push(luno); continue; }
        // Each holding's market comes from the screenshot's own EXCHANGE field,
        // falling back to the market picked above (it starts as the tab the import was opened
        // on). A TFSA buy reads as a JSE one, so that pick is what puts it in the TFSA. The
        // dedicated title-bar read (headerText) gives the cleanest full name.
        all.push(...parseEasyEquitiesScreenshot(text, chosenMarket, { headerText }));
      }
      if (lunoScans.length) {
        if (all.length) {
          setOcrError("Those look like a mix of Luno and Easy Equities screenshots. Scan each app’s screenshots on their own.");
          return;
        }
        const merged = PBImport.mergeLunoScans(lunoScans);
        if (!merged.trades.length) {
          setOcrError("Couldn’t read any trades on those Luno screenshots. Use a coin’s page (Home → the coin), Exchange → Trades → My trades with the trade rows in view, or a completed order’s details.");
          return;
        }
        if (!onImportCrypto) { setOcrError("Luno trades can't be imported from here."); return; }
        setCryptoScan(merged);
        setStage('crypto');
        return;
      }
      if (!all.length) {
        setOcrError("Couldn't read any holdings from those images. Use an Easy Equities holding page (“# Shares” + “Avg. Purchase Price”), a trade confirmation, a transaction-history row, or your portfolio list — and crop out anything else.");
        return;
      }
      // The same trade can arrive twice — its emailed broker note and its
      // transaction-history row — so collapse duplicates before review, otherwise
      // the per-ticker merge on commit would double the position.
      const deduped = dedupeEeHoldings(all);
      // Highlight the market most rows landed on (their detected exchange, else
      // the tab the user started from) so the review chips match.
      const mk = deduped.find(h => h.marketHint)?.marketHint;
      if (mk) setChosenMarket(mk);
      handleParsed(deduped);
    } catch (e) {
      setOcrError(e?.message || 'Could not read those screenshots. Try again, or paste your holdings instead.');
    } finally {
      setOcrBusy(false); setOcrStep(''); setOcrProgress(0);
    }
  };

  const handlePaste = () => {
    if (!pasteText.trim()) return;
    setParsing(true); setParseError('');
    try {
      handleParsed(parseHoldingsFromText(pasteText));
    } catch (e) {
      setParseError('Could not parse that text.');
    } finally {
      setParsing(false);
    }
  };

  // Resolve one row: search live listings by the company name, rank with the
  // chosen market biasing the pick, then confirm with a real quote. Falls back
  // to the bare ticker hint and to other-market candidates so a name still
  // resolves even when its primary listing isn't on the chosen exchange.
  const resolveRow = async (r) => {
    const market = r.market;
    const remote = await searchListingsMulti(r.query, r.tickerHint, market).catch(() => []);
    const ranked = rankImportCandidates(r.query, r.tickerHint, market, remote);
    // A symbol-like query / hint is the user's intended ticker on the chosen
    // market. Try the chosen market first and only drift off-market as a last
    // resort, so a US ticker is never booked as its European cross-listing (EUR).
    const symHint = (r.tickerHint && looksLikeTickerToken(r.tickerHint)) ? String(r.tickerHint).toUpperCase()
                  : (looksLikeTickerToken(r.query) ? String(r.query).toUpperCase() : null);
    // Which listings to try, in order (pure — pb-import.js, unit-tested there).
    // A live JSE result counts as on-market for a TFSA row and is re-tagged to
    // TFSA, so the holding lands in the account the user chose.
    const attempts = buildImportAttempts(ranked, { market, marketExplicit: r.marketExplicit, symHint });
    let pick = null, q = null;
    for (const c of attempts.slice(0, 6)) {
      const cq = await fetchQuote(c.ticker, c.market).catch(() => null);
      if (cq) { pick = c; q = cq; break; }
    }
    // Confidence = how well the matched listing's name fits the query. Low
    // confidence (or a pick that landed off the chosen market) is surfaced so
    // the user can sanity-check or pick an alternative.
    // Name priority: the candidate's own name → the search result for that exact
    // listing (clean "Vanguard S&P 500 ETF"-style names) → the live quote's name →
    // the query. The middle step matters for ticker/symbol imports where `pick` is
    // a bare-symbol attempt with no name, so ETFs don't show a cryptic quote name.
    // Same-venue match (JSE result on a TFSA row), so the ranked entry is found by
    // underlying exchange — `pick.market` may have been re-tagged to the row's own.
    const matchedCand = pick ? ranked.find(c => c.ticker === pick.ticker && sameUnderlyingExchange(c.market, pick.market)) : null;
    const resolvedName = q && pick
      ? (pick.name || (matchedCand && matchedCand.name) || resolveTickerName(pick.ticker, pick.market, q) || r.query)
      : r.resolvedName;
    const conf = q && pick ? (pick.nameScore != null ? pick.nameScore : companyNameScore(r.query, resolvedName)) : 0;
    const offMarket = !!(q && pick && !sameUnderlyingExchange(pick.market, market));
    return {
      ticker: q && pick ? pick.ticker : (r.tickerHint || ''),
      market: q && pick ? pick.market : market,
      resolvedName,
      currentPrice: q ? q.price : null,
      status: q ? 'ok' : 'notfound',
      confidence: conf,
      lowConfidence: !!(q && (conf < 0.5 || offMarket)),
      candidates: ranked.slice(0, 7),
      // A fresh auto-match supersedes any earlier hand-forced listing on this row.
      manual: false,
    };
  };

  // Per-row request tokens. Every action that (re)starts or overrides a row's
  // match bumps its token, and a lookup only lands if its token is still current.
  // Without this a bulk worker still running could overwrite a listing the user
  // had just picked by hand (manual: true is meant to be never overruled), and a
  // re-match of an edited row could be clobbered by the old query's result.
  const seqRef = useRef({});
  const bumpSeq = (id) => (seqRef.current[id] = (seqRef.current[id] || 0) + 1);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const resolveRows = async (list) => {
    setResolving(true);
    const tok = {};
    list.forEach(l => { tok[l.id] = bumpSeq(l.id); });
    setRows(prev => prev.map(x => list.some(l => l.id === x.id) ? { ...x, status: 'resolving' } : x));
    let i = 0;
    const worker = async () => {
      while (i < list.length) {
        const r = list[i++];
        if (seqRef.current[r.id] !== tok[r.id]) continue;
        if (!r.query.trim()) { setRows(prev => prev.map(x => x.id === r.id ? { ...x, status: 'notfound' } : x)); continue; }
        const res = await resolveRow(r);
        if (seqRef.current[r.id] !== tok[r.id]) continue;
        setRows(prev => prev.map(x => x.id === r.id ? { ...x, ...res } : x));
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
    setResolving(false);
  };

  const updateRow = (id, patch) => setRows(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)));
  const removeRow = (id) => setRows(prev => prev.filter(r => r.id !== id));

  // Re-resolve a single row (after the user edits its search text or market).
  // `patch` is applied first and used for the lookup. The row used to be captured
  // inside a setRows updater, which React runs LATER when another update is
  // already queued (the Exchange select's updateRow): target stayed null, the
  // lookup never started, and the row sat on "Searching..." for good.
  const reResolveRow = async (id, patch) => {
    const cur = rowsRef.current.find(r => r.id === id);
    if (!cur) return;
    const target = { ...cur, ...(patch || {}), status: 'resolving' };
    const tok = bumpSeq(id);
    setRows(prev => prev.map(r => r.id === id ? { ...r, ...(patch || {}), status: 'resolving' } : r));
    const res = await resolveRow(target);
    if (seqRef.current[id] !== tok) return;
    setRows(prev => prev.map(r => r.id === id ? { ...r, ...res } : r));
  };

  // User explicitly picks one of the alternative listings (or forces a symbol via
  // the manual search). This is the user asserting knowledge the matcher lacks, so
  // it is never overruled: the listing they picked stays on the row even when the
  // live feed can't confirm it — that lands as 'unverified' (importable, flagged)
  // rather than 'notfound' (blocked). Picking a same-venue listing (a JSE result on
  // a TFSA row) keeps the account the row is already on.
  const chooseCandidate = async (id, cand) => {
    const row = rows.find(r => r.id === id);
    const market = (row && sameUnderlyingExchange(cand.market, row.market)) ? row.market : cand.market;
    const tok = bumpSeq(id);
    setRows(prev => prev.map(r => r.id === id ? { ...r, ticker: cand.ticker, market, resolvedName: cand.name, status: 'resolving', showAlts: false, lowConfidence: false } : r));
    const q = await fetchQuote(cand.ticker, market).catch(() => null);
    if (seqRef.current[id] !== tok) return;
    setRows(prev => prev.map(r => r.id === id ? {
      ...r,
      status: q ? 'ok' : 'unverified',
      manual: true,
      currentPrice: q ? q.price : null,
      lowConfidence: false,
      resolvedName: q ? (resolveTickerName(cand.ticker, market, q) || cand.name) : (cand.name || r.resolvedName),
    } : r));
  };

  // "Add anyway" on a row the live search couldn't match: the user knows the
  // listing exists (a brand-new ETF, a feed outage, a symbol Yahoo doesn't carry),
  // so let them commit it. Uses whatever symbol the row already carries — a hand-
  // picked one, the broker's ticker hint, or a symbol-shaped query — and only falls
  // back to opening the manual search when there's genuinely no symbol to force.
  const forceRow = (id) => {
    const r = rows.find(x => x.id === id);
    if (!r) return;
    const sym = (r.ticker || '').trim() || (looksLikeTickerToken(r.query) ? String(r.query).trim().toUpperCase() : '');
    if (!sym) { updateRow(id, { manualSearch: true, showAlts: false }); return; }
    bumpSeq(id);
    updateRow(id, {
      ticker: sym.toUpperCase(),
      status: 'unverified',
      manual: true,
      lowConfidence: false,
      currentPrice: null,
      resolvedName: r.resolvedName || r.query || sym.toUpperCase(),
    });
  };

  // One-tap "these are all JSE / US / …": set the bias market, apply it to every
  // included row, and re-run name matching so each maps to that exchange.
  const setAllMarket = (market) => {
    setChosenMarket(market);
    const next = rows.map(r => r.include ? { ...r, market, status: null, currentPrice: null, ticker: '' } : r);
    setRows(next);
    resolveRows(next.filter(r => r.include));
  };

  const hasShares = (r) => isFinite(parseDecimal(r.shares)) && parseDecimal(r.shares) > 0;
  const hasCost = (r) => isFinite(parseDecimal(r.costBasis)) && parseDecimal(r.costBasis) > 0;
  // A row is "settled on a listing" when the feed confirmed it ('ok') OR the user
  // forced one the feed couldn't confirm ('unverified'). Both import; only the
  // second is flagged as unconfirmed, because the user vouched for it.
  const isSettled = (r) => r.status === 'ok' || r.status === 'unverified';
  // Where this row will land in the allocation chart, worked out the way the chart does it.
  // `split` = a fund the app looks through.
  const sectorForRow = (r) => {
    if (!(isSettled(r) && r.ticker)) return { sector: 'Other', split: null };
    const opts = { name: r.resolvedName, cache: PBStore.getCollection('sectorCache'), auto: true };
    return { sector: DATA.resolveSector(r.ticker, r.market, opts).sector, split: DATA.fundSplit(r.ticker, r.market, opts) };
  };
  // Importable once the row sits on a listing (feed-confirmed, or hand-forced by
  // the user) with valid qty/cost.
  const validRows = rows.filter(r => r.include && r.ticker.trim() && isSettled(r) && hasShares(r) && hasCost(r));
  const notFoundCount = rows.filter(r => r.include && r.status === 'notfound').length;
  const unverifiedCount = rows.filter(r => r.include && r.status === 'unverified').length;
  const needQtyCount = rows.filter(r => r.include && isSettled(r) && (!hasShares(r) || !hasCost(r))).length;
  // Guard against silent collapse: when two *differently-named* included rows
  // resolve to the same live listing, importing merges them (sums the shares) —
  // the exact failure where several distinct ETFs land on one ticker and the
  // committed value is the sum of unrelated holdings. Flag those rows so the user
  // re-checks the match before committing. (Same name twice is a real averaged
  // buy and is left alone.)
  const collisionKeys = (() => {
    const byKey = {};
    rows.forEach(r => {
      if (!r.include || !isSettled(r) || !r.ticker.trim()) return;
      const k = priceKey(r.market, r.ticker.trim().toUpperCase());
      (byKey[k] = byKey[k] || []).push(r);
    });
    const out = new Set();
    Object.keys(byKey).forEach(k => {
      const list = byKey[k];
      if (list.length > 1 && new Set(list.map(r => normaliseCompanyName(r.query || ''))).size > 1) out.add(k);
    });
    return out;
  })();
  const isCollisionRow = (r) => r.include && isSettled(r) && !!r.ticker.trim() &&
    collisionKeys.has(priceKey(r.market, r.ticker.trim().toUpperCase()));
  const collisionCount = rows.filter(isCollisionRow).length;

  // Both kinds of account can be in one import, and their sale money does not mix.
  const rates = fxRates?.rates || null;
  const cashQuestion = (list, market) => {
    if (!list.length) return { asks: false };
    const ccy = marketCurrency(list[0].market);
    const amount = list.reduce((n, r) => n + (convertCcy(PBCore.buyCost({ shares: parseDecimal(r.shares), price: parseDecimal(r.costBasis), market: r.market, costs: r.costs }), marketCurrency(r.market), ccy, rates) || 0), 0);
    const cash = PBCore.saleCashFor({ transactions, contributions, rates, market, ccy, day: list.map(r => r.purchaseDate || todayISO).sort().pop() });
    return { ccy, amount, cash, asks: PBCore.saleCashAsks(cash, amount) };
  };
  const tfsaAsk = cashQuestion(validRows.filter(r => r.market === 'TFSA'), 'TFSA');
  const otherAsk = cashQuestion(validRows.filter(r => r.market !== 'TFSA'), null);
  const needsCashAnswer = (tfsaAsk.asks && tfsaFromSales == null) || (otherAsk.asks && fromSales == null);

  const doImport = async () => {
    if (validRows.length === 0 || needsCashAnswer) return;
    setImporting(true);
    try {
      await onImport(validRows.map(r => ({
        ticker: r.ticker.trim().toUpperCase(),
        market: r.market,
        name: r.resolvedName || null,
        shares: parseDecimal(r.shares),
        costBasis: parseDecimal(r.costBasis),
        purchaseDate: r.purchaseDate || null,
        costs: r.costs && r.market !== 'CRYPTO' ? r.costs : undefined,
        notes: '',
        sector: sectorByRow[r.id] || null,   // only what the user picked
      })), { fromSales: otherAsk.asks ? fromSales : undefined, tfsaFromSales: tfsaAsk.asks ? tfsaFromSales : undefined });
      onClose();
    } finally {
      setImporting(false);
    }
  };

  const renderInput = () => React.createElement("div", { className: "modal-body" },
    React.createElement("div", { className: "import-market-pick" },
      React.createElement("div", { className: "form-label" }, "Which market are these holdings on?"),
      React.createElement("div", { className: "import-bulk-chips" },
        MARKETS.map(m => React.createElement("button", {
          key: m.value, type: "button",
          className: "import-bulk-chip" + (chosenMarket === m.value ? " active" : ""),
          onClick: () => setChosenMarket(m.value),
          title: m.country + " · " + m.exchange
        }, m.label))),
      React.createElement("div", { className: "form-help" }, "Guides name matching — e.g. “Naspers” → NPN on JSE. You can change any row afterwards.")
    ),
    React.createElement("div", { className: "ee-scan" },
      React.createElement("div", { className: "ee-scan-head" },
        React.createElement("div", { className: "ee-scan-badge" }, React.createElement(Icon, { name: "image", size: 18 })),
        React.createElement("div", null,
          React.createElement("div", { className: "ee-scan-title" }, isCryptoTab ? "Scan Luno screenshots" : "Scan Easy Equities screenshots"),
          React.createElement("div", { className: "ee-scan-sub" }, isCryptoTab
            ? "Add buys and sells from your trade history — read on your device, nothing uploaded."
            : "Add holdings from screenshots — read on your device, nothing uploaded."))),
      React.createElement("div", {
        className: "ee-scan-drop" + (ocrBusy ? " busy" : ""),
        onDragOver: e => { e.preventDefault(); },
        onDrop: e => { e.preventDefault(); if (!ocrBusy) handleScreenshots(e.dataTransfer.files); },
        onClick: () => { if (!ocrBusy) imgRef.current?.click(); }
      },
        ocrBusy
          ? React.createElement(React.Fragment, null,
              waiting(ocrStep || "Reading…", 'lg'),
              React.createElement("div", { className: "ee-scan-bar" },
                React.createElement("div", { className: "ee-scan-bar-fill", style: { width: Math.round(ocrProgress * 100) + "%" } })),
              React.createElement("div", { className: "ee-scan-hint" }, "First scan downloads the on-device reader — a few seconds."))
          : React.createElement(React.Fragment, null,
              React.createElement(Icon, { name: "image", size: 24 }),
              React.createElement("div", { className: "ee-scan-cta" }, "Tap to choose screenshots"),
              React.createElement("div", { className: "ee-scan-hint" }, isCryptoTab
                ? "A coin’s page (Home → the coin), Exchange → Trades → My trades, or an order’s details (tap the order) — add several at once; a trade on two screenshots counts once."
                : "Holding pages, trade confirmations, transaction-history rows, or your portfolio list — add several at once.")),
        React.createElement("input", {
          ref: imgRef, type: "file", accept: "image/*", multiple: true,
          style: { display: 'none' },
          onChange: e => { handleScreenshots(e.target.files); e.target.value = ''; }
        })
      ),
      ocrError ? React.createElement("div", { className: "verify-error", style: { marginTop: 8 } }, ocrError) : null
    ),
    React.createElement("div", { className: "import-or" }, React.createElement("span", null, "or import a file")),
    React.createElement("div", {
      className: "import-drop" + (dragOver ? " over" : ""),
      onDragOver: e => { e.preventDefault(); setDragOver(true); },
      onDragLeave: () => setDragOver(false),
      onDrop: e => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); },
      onClick: () => fileRef.current?.click()
    },
      parsing ? waiting('file', 'lg') : React.createElement(Icon, { name: "download", size: 26 }),
      parsing ? null : React.createElement("div", { className: "import-drop-title" }, "Drop a file or tap to browse"),
      React.createElement("div", { className: "import-drop-sub" }, "CSV · Excel (.xlsx) · PDF · Markdown · plain text"),
      React.createElement("div", { className: "import-drop-sub" }, "Easy Equities reports bring in your full history. Choose all your files together, trading statements and transaction histories. Where they overlap, nothing counts twice."),
      React.createElement("input", {
        ref: fileRef, type: "file", multiple: true, accept: ".csv,.tsv,.txt,.md,.xls,.xlsx,.pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/pdf",
        style: { display: 'none' },
        // The list is copied first: clearing the box (so the same file can be chosen again) empties it.
        onChange: e => { const picked = Array.from(e.target.files || []); e.target.value = ''; handleFiles(picked); }
      })
    ),
    React.createElement("div", { className: "import-or" }, React.createElement("span", null, "or paste your holdings")),
    React.createElement("div", { className: "form-help", style: { marginBottom: 8 } },
      "One holding per line: ", React.createElement("strong", null, "date, company or ticker, shares, cost per share"),
      ". Order is flexible, and a name on its own works too — you can fill in the rest in the next step."),
    React.createElement("textarea", {
      className: "import-paste",
      placeholder: "2024-10-01, Apple, 10, 150.25\n2025-02-14, Naspers, 5, 3200\nAnglo American, 100, 480\nBroadcom",
      value: pasteText,
      onChange: e => setPasteText(e.target.value),
      rows: 6
    }),
    parseError ? React.createElement("div", { className: "verify-error", style: { marginTop: 10 } }, parseError) : null,
    React.createElement("div", { className: "form-actions", style: { marginTop: 14 } },
      React.createElement("button", { className: "btn btn-secondary", onClick: onClose }, "Cancel"),
      React.createElement("button", {
        className: "btn btn-primary",
        onClick: handlePaste,
        disabled: !pasteText.trim() || parsing
      }, "Match holdings")
    )
  );

  const statusDot = (r) => {
    if (r.status === 'resolving') return React.createElement("span", { className: "import-status checking", title: "Matching…" });
    if (r.status === 'ok') return React.createElement("span", { className: "import-status ok", title: r.currentPrice != null ? ("Matched · now " + fmtUnitPrice(r.currentPrice, marketCurrency(r.market))) : "Matched" });
    if (r.status === 'unverified') return React.createElement("span", { className: "import-status warn", title: "Your listing — no live price yet" });
    if (r.status === 'notfound') return React.createElement("span", { className: "import-status bad", title: "No live match on this market" });
    return React.createElement("span", { className: "import-status", title: "Not matched" });
  };

  const renderCard = (r) => {
    const sharesBad = !(isFinite(parseDecimal(r.shares)) && parseDecimal(r.shares) > 0);
    const costBad = !(isFinite(parseDecimal(r.costBasis)) && parseDecimal(r.costBasis) > 0);
    // Holding amount = shares × cost/share — shown so the user can confirm the
    // app derived the position size correctly from the four imported fields.
    const amt = (!sharesBad && !costBad) ? parseDecimal(r.shares) * parseDecimal(r.costBasis) : null;
    // The row's own listing never shows up as an "alternative" — matched by
    // underlying exchange so a TFSA row doesn't offer its own JSE twin.
    const alts = (r.candidates || []).filter(c => !(c.ticker === r.ticker && sameUnderlyingExchange(c.market, r.market))).slice(0, 6);
    const lowConf = r.status === 'ok' && r.lowConfidence;
    const unverified = r.status === 'unverified';
    const collide = isCollisionRow(r);
    // The sector this holding will land in (same resolution as the chart). Shown
    // for every matched row; when it can't be classified we flag it and the user's
    // pick is learned (persisted) so the allocation chart stops saying "Other".
    const matched = isSettled(r) && !!r.ticker;
    const detected = sectorForRow(r);
    const sectorValue = sectorByRow[r.id] || (!detected.split && detected.sector !== 'Other' ? detected.sector : '');
    const sectorUnknown = matched && !detected.split && detected.sector === 'Other' && !sectorByRow[r.id];
    return React.createElement("div", { key: r.id, className: "import-card" + (r.include ? "" : " excluded") + (r.status === 'notfound' ? " is-bad" : "") + (lowConf ? " is-low" : "") + (unverified ? " is-unverified" : "") + (collide ? " is-dup" : "") },
      React.createElement("div", { className: "import-card-top" },
        React.createElement("label", {
          className: "import-include" + (r.include ? " on" : ""),
          title: r.include ? "This holding will be imported — toggle off to skip it" : "Skipped — toggle on to import this holding"
        },
          React.createElement("input", { type: "checkbox", className: "import-include-input", checked: r.include, onChange: e => updateRow(r.id, { include: e.target.checked }) }),
          React.createElement("span", { className: "import-include-track" }, React.createElement("span", { className: "import-include-thumb" })),
          React.createElement("span", { className: "import-include-label" }, r.include ? "Include" : "Skipped")),
        React.createElement("button", { className: "import-del", onClick: () => removeRow(r.id), "aria-label": "Remove row" },
          React.createElement(Icon, { name: "x", size: 13 }))
      ),
      React.createElement("input", {
        className: "import-query-input",
        value: r.query, placeholder: "Company name",
        autoComplete: "off", spellCheck: false,
        onChange: e => updateRow(r.id, { query: e.target.value }),
        onKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); reResolveRow(r.id); } },
        // A hand-forced row is never silently re-matched away by a stray tap: only
        // an explicit re-match (Enter, the refresh button, a market change, or
        // "Re-match all") reopens a listing the user chose themselves.
        onBlur: () => { if (r.query.trim() && r.status !== 'resolving' && !r.manual) reResolveRow(r.id); }
      }),
      React.createElement("div", { className: "import-card-match" },
        statusDot(r),
        r.ticker
          ? React.createElement(React.Fragment, null,
              isUnitTrustId(r.ticker)
                ? React.createElement("span", { className: "market-badge" }, "Unit trust")
                : React.createElement("span", { className: "import-match-tkr" }, r.ticker),
              React.createElement("span", { className: "import-match-name" }, r.resolvedName || ''),
              lowConf ? React.createElement("span", { className: "import-conf-low", title: "Loose match — please confirm or pick an alternative" }, "check?") : null,
              unverified ? React.createElement("span", { className: "import-conf-manual", title: "Your listing — no live price yet. It will import and price on the next refresh." }, "unverified") : null)
          : React.createElement("span", { className: "import-match-name text-dim" },
              r.status === 'resolving' ? "Searching live listings…" : (r.status === 'notfound' ? "No match — try the exact name or another market" : "Not matched yet")),
        alts.length > 0 ? React.createElement("button", {
          className: "btn btn-ghost btn-xs import-alts-toggle",
          onClick: () => updateRow(r.id, { showAlts: !r.showAlts, manualSearch: false })
        }, r.showAlts ? "Hide" : "Change") : null,
        React.createElement("button", {
          className: "btn btn-ghost btn-xs import-alts-toggle" + (r.manualSearch ? " active" : ""),
          onClick: () => updateRow(r.id, { manualSearch: !r.manualSearch, showAlts: false }),
          title: "Search live listings and pick the exact one"
        }, r.manualSearch ? "Close" : (r.status === 'notfound' ? "Find" : "Search")),
        // The user's override. The matcher can be wrong — a listing may be too new
        // for Yahoo, or the feed may be down — and the holder often knows better,
        // so nothing here is a dead end: force the symbol in and import it.
        r.status === 'notfound' ? React.createElement("button", {
          className: "btn btn-ghost btn-xs import-alts-toggle import-force",
          onClick: () => forceRow(r.id),
          title: "Import this holding on the symbol as typed, without a live match"
        }, "Add anyway") : null,
        React.createElement("button", {
          className: "btn btn-ghost btn-xs import-alts-toggle",
          onClick: () => reResolveRow(r.id), title: "Re-match"
        }, React.createElement(Icon, { name: "refresh", size: 12 }))
      ),
      unverified ? React.createElement("div", { className: "import-manual-note" },
        React.createElement(Icon, { name: "alert", size: 12 }),
        React.createElement("span", null, "Importing ", React.createElement("b", null, r.ticker), " on ", (MARKETS.find(m => m.value === r.market) || {}).label || r.market,
          " as you set it — we couldn't confirm a live price. It'll price on the next refresh if the symbol is right.")) : null,
      collide ? React.createElement("div", { className: "import-dup-warn" },
        React.createElement(Icon, { name: "alert", size: 12 }),
        React.createElement("span", null, "Same listing as another row — importing will merge them into one position. Use ", React.createElement("b", null, "Search"), " to pick the correct listing for this holding.")) : null,
      r.showAlts && alts.length > 0 ? React.createElement("div", { className: "import-alts" },
        alts.map(c => React.createElement("button", {
          key: priceKey(c.market, c.ticker), className: "import-alt",
          onClick: () => chooseCandidate(r.id, c)
        },
          isUnitTrustId(c.ticker) ? null : React.createElement("span", { className: "import-alt-tkr" }, c.ticker),
          // Badge the account it would actually land in: picking a JSE listing on a
          // TFSA row keeps it in the TFSA, so don't label it "JSE" here.
          React.createElement("span", { className: "market-badge" },
            isUnitTrustId(c.ticker) ? "Unit trust" : (sameUnderlyingExchange(c.market, r.market) ? r.market : c.market)),
          React.createElement("span", { className: "import-alt-name" }, c.name)))
      ) : null,
      // Manual matcher: search every live exchange by name or symbol and pick the
      // exact listing when auto-matching missed or the user wants a different one.
      r.manualSearch ? React.createElement("div", { className: "import-manual-search" },
        React.createElement("div", { className: "import-manual-hint" },
          "Search by company name, or type the exact symbol (e.g. ", React.createElement("code", null, "AAPL"),
          " or ", React.createElement("code", null, "AGL.JO"), ") and pick “Use this exact symbol” to force the match. Set the market with the dropdown above first if needed."),
        React.createElement(TickerSearch, {
          value: r.query,
          market: r.market,
          onChange: () => {},
          onMarketChange: () => {},
          onSelect: (sel) => { updateRow(r.id, { manualSearch: false }); chooseCandidate(r.id, { ticker: sel.ticker, market: sel.market, name: sel.name }); }
        })
      ) : null,
      React.createElement("div", { className: "import-card-meta" },
        React.createElement("div", { className: "import-qty-field import-exch-field" },
          React.createElement("span", { className: "import-qty-label" }, "Exchange"),
          React.createElement("select", {
            className: "import-input import-field-select", value: r.market,
            onChange: e => reResolveRow(r.id, { market: e.target.value, ticker: '' })
          }, MARKETS.map(m => React.createElement("option", { key: m.value, value: m.value },
              m.label + " — " + m.country)))),
        React.createElement("div", { className: "import-qty-field import-date-field" },
          React.createElement("span", { className: "import-qty-label" }, "Date"),
          React.createElement("input", {
            className: "import-input", type: "date", max: todayISO,
            value: r.purchaseDate || '',
            onChange: e => updateRow(r.id, { purchaseDate: e.target.value })
          }))),
      React.createElement("div", { className: "import-card-qty" },
        React.createElement("div", { className: "import-qty-field" },
          React.createElement("span", { className: "import-qty-label" }, "Shares"),
          React.createElement("input", {
            className: "import-input" + (sharesBad ? " bad" : ""),
            inputMode: "decimal", value: r.shares, placeholder: "0",
            onChange: e => updateRow(r.id, { shares: cleanAmountInput(e.target.value) })
          }),
          amountHint(r.shares, v => updateRow(r.id, { shares: v }))),
        React.createElement("div", { className: "import-qty-field" },
          React.createElement("span", { className: "import-qty-label" }, "Cost/share (", (MARKET_CURRENCY[r.market] || MARKET_CURRENCY.US).code, ")"),
          React.createElement("input", {
            className: "import-input" + (costBad ? " bad" : ""),
            inputMode: "decimal", value: r.costBasis, placeholder: "0.00",
            onChange: e => updateRow(r.id, { costBasis: cleanAmountInput(e.target.value) })
          }),
          amountHint(r.costBasis, v => updateRow(r.id, { costBasis: v })))),
      amt != null ? React.createElement("div", { className: "import-amount-line" },
        React.createElement("span", null, "Holding amount"),
        React.createElement("span", { className: "mono" }, fmt(amt, r.market))) : null,
      amt != null && r.costs && r.market !== 'CRYPTO' ? React.createElement("div", { className: "import-amount-line" },
        React.createElement("span", null, "Fees on the screenshot"),
        React.createElement("span", { className: "mono" }, fmt(Object.values(r.costs).reduce((n, v) => n + v, 0), r.market))) : null,
      matched ? React.createElement("div", { className: "import-qty-field import-sector-field" + (sectorUnknown ? " is-unknown" : "") },
        React.createElement("span", { className: "import-qty-label" },
          "Sector",
          React.createElement("span", { className: "import-sector-hint" },
            sectorUnknown
              ? React.createElement(React.Fragment, null, React.createElement(Icon, { name: "alert", size: 11 }), " pick one — we'll remember it")
              : " · where it lands in your allocation")),
        React.createElement("select", {
          className: "import-input import-field-select" + (sectorUnknown ? " bad" : ""),
          value: sectorValue,
          onChange: e => setSectorByRow(prev => ({ ...prev, [r.id]: e.target.value }))
        },
          React.createElement("option", { value: "" }, detected.split ? "Automatic: split like the " + detected.split.name : sectorUnknown ? "Choose sector\u2026" : "Other (uncategorised)"),
          (DATA.SECTOR_CANON || []).map(s => React.createElement("option", { key: s, value: s }, s)))
      ) : null
    );
  };

  const renderReview = () => React.createElement("div", { className: "modal-body" },
    React.createElement("div", { className: "import-review-head" },
      React.createElement("span", null, validRows.length, " of ", rows.length, " ready"),
      notFoundCount > 0 ? React.createElement("span", { className: "text-down text-xs" }, notFoundCount, " unmatched") : null,
      unverifiedCount > 0 ? React.createElement("span", { className: "text-warn text-xs" }, unverifiedCount, " unverified") : null,
      resolving ? waiting("Matching…") : React.createElement("button", {
        className: "btn btn-ghost btn-xs", onClick: () => resolveRows(rows.filter(r => r.include))
      }, React.createElement(Icon, { name: "refresh", size: 12 }), " Re-match all")
    ),
    React.createElement("div", { className: "import-bulk-market" },
      React.createElement("span", { className: "import-bulk-label" }, "Match all rows against exchange"),
      React.createElement("div", { className: "import-bulk-chips" },
        MARKETS.map(m => React.createElement("button", {
          key: m.value,
          type: "button",
          className: "import-bulk-chip" + (chosenMarket === m.value ? " active" : ""),
          onClick: () => setAllMarket(m.value),
          title: m.country + " · " + m.exchange + " · " + (MARKET_CURRENCY[m.value] || MARKET_CURRENCY.US).code
        }, m.label)))
    ),
    React.createElement("div", { className: "import-cards" }, rows.map(renderCard)),
    collisionCount > 0 && !resolving ? React.createElement("div", { className: "import-gate-note import-dup-note" },
      React.createElement(Icon, { name: "alert", size: 13 }),
      React.createElement("span", null, `${collisionCount} rows matched a listing that another row also uses — importing as-is will combine them into a single position with summed shares. Re-check the flagged rows so each holding lands on its own listing.`)
    ) : null,
    (notFoundCount > 0 || needQtyCount > 0) && !resolving ? React.createElement("div", { className: "import-gate-note" },
      notFoundCount > 0
        ? `${notFoundCount} row${notFoundCount !== 1 ? 's' : ''} couldn't be matched to a live listing — refine the name, switch the market, or tap Change to pick from alternatives. If you know the listing is right, tap Add anyway and it imports on the symbol you set.`
        : `${needQtyCount} matched row${needQtyCount !== 1 ? 's' : ''} still need shares and cost before importing.`
    ) : null,
    otherAsk.asks ? React.createElement(SaleCashChoice, { cash: otherAsk.cash, amount: otherAsk.amount, ccy: otherAsk.ccy, value: fromSales, onChange: setFromSales }) : null,
    tfsaAsk.asks ? React.createElement(SaleCashChoice, { cash: tfsaAsk.cash, amount: tfsaAsk.amount, ccy: 'ZAR', tfsa: otherAsk.asks ? 'both' : true, value: tfsaFromSales, onChange: setTfsaFromSales }) : null,
    React.createElement("div", { className: "form-actions", style: { marginTop: 14 } },
      React.createElement("button", { className: "btn btn-secondary", onClick: () => { setStage('input'); setRows([]); } }, "Back"),
      React.createElement("button", {
        className: "btn btn-primary", onClick: doImport,
        disabled: validRows.length === 0 || importing || resolving || needsCashAnswer
      }, importing ? busyLabel("Importing…") : resolving ? busyLabel("Matching…") : "Import " + validRows.length + " holding" + (validRows.length !== 1 ? "s" : ""))
    )
  );

  return React.createElement("div", { className: "modal" },
    React.createElement("div", { className: "modal-backdrop", onClick: stage === 'input' ? onClose : undefined }),
    React.createElement("div", { className: "modal-panel", ref: panelRef, style: { maxWidth: 520 } },
      stage === 'input' ? React.createElement("div", { className: "modal-handle" }) : null,
      React.createElement("div", { className: "modal-header" },
        React.createElement("div", null,
          React.createElement("div", { className: "modal-title" }, stage === 'crypto' ? "Luno trades" : stage === 'statement' ? "Easy Equities reports" : defaultMarket === 'TFSA' ? "Import TFSA holdings" : isCryptoTab ? "Import crypto" : "Import holdings"),
          React.createElement("div", { className: "modal-subtitle" }, stage === 'input' ? (isCryptoTab ? "Scan Luno screenshots, or match names to live listings" : "Match company names to live listings")
            : stage === 'crypto' ? "Review the trades before applying them" : stage === 'statement' ? "Nothing is saved until you tap Import" : "Review matches before importing")
        ),
        React.createElement("button", { className: "modal-close", onClick: requestClose, "aria-label": "Close" }, React.createElement(Icon, { name: "x" }))
      ),
      stage === 'input' ? renderInput()
        : stage === 'crypto' ? React.createElement(CryptoTradesReview, {
            scan: cryptoScan, positions: positions || [], transactions: transactions || [],
            onBack: () => { setStage('input'); setCryptoScan(null); },
            contributions, fxRates,
            onApply: async (list, opts) => { await onImportCrypto(list, opts); onClose(); }
          })
        : stage === 'statement' && statements.some(s => !s.market) ? React.createElement(StatementAccounts, { statements, onBack: () => { setStage('input'); setStatements(null); }, onDone: setStatements })
        : stage === 'statement' ? React.createElement(StatementReview, {
            statements, positions: positions || [], transactions: transactions || [], contributions: contributions || [], tfsaDeposits: tfsaDeposits || [],
            fxRates, onBackup,
            onBack: () => { setStage('input'); setStatements(null); },
            onApply: async (args) => { await onImportStatements(args); onClose(); }
          })
        : renderReview()
    ),
    confirmClose ? React.createElement("div", { className: "import-confirm" },
      React.createElement("div", { className: "import-confirm-card" },
        React.createElement("div", { className: "import-confirm-title" }, "Discard this import?"),
        React.createElement("div", { className: "import-confirm-body" },
          stage === 'statement' ? "Closing now leaves Playbook as it is. You can choose the files again later."
            : stage === 'crypto'
            ? React.createElement(React.Fragment, null, "You're reviewing ", React.createElement("strong", null, (cryptoScan ? cryptoScan.trades.length : 0), " Luno trade", (cryptoScan && cryptoScan.trades.length === 1) ? "" : "s"),
                ". Closing now discards them — none will be applied to your holdings.")
            : React.createElement(React.Fragment, null, "You're reviewing ", React.createElement("strong", null, rows.length, " holding", rows.length !== 1 ? "s" : ""),
                ". Closing now discards these matches — nothing will be added to your portfolio.")),
        React.createElement("div", { className: "import-confirm-actions" },
          React.createElement("button", { className: "btn btn-secondary", onClick: () => setConfirmClose(false) }, "Keep editing"),
          React.createElement("button", { className: "btn btn-danger", onClick: () => { setConfirmClose(false); onClose(); } }, "Discard import"))
      )
    ) : null
  );
}
// ── Luno crypto trades review (Import → screenshots) ────────────────────────
// The stage the Import sheet switches to when the screenshots were Luno screens.
// One card per trade, grouped by coin. Defaults come from
// PBImport.planCryptoImport ("tick only new trades": already in Playbook, or from
// before the holding was added → unticked); every toggle or edit re-runs
// PBImport.checkCryptoRunning so a sell taking more coins than would be held is
// called out and blocks Apply. Each coin shows Playbook's quantity before and
// after next to Luno's own Balance line — the check that catches a missed or
// double-counted trade. The money step itself is PBCore.applyCryptoTrades.
const LUNO_FLAG_TEXT = {
  estimated: 'Price worked out from value ÷ amount — check it',
  repaired: 'Amount corrected from value ÷ price — check it',
  check: 'The figures on this row disagree — check them',
  'no-price': 'No price read — enter it',
  'side-unknown': 'Couldn’t tell buy from sell — check it',
  'no-day': 'Day unreadable — month only',
  partial: 'Only part of this order filled — this is the filled part',
};
function lunoCoinStr(n) { return n == null || !isFinite(n) ? '—' : (+n).toFixed(8).replace(/\.?0+$/, ''); }
function lunoDateStr(r) {
  if (r.date) return new Date(r.date + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  if (r.month) return new Date(r.month + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
  return 'Date unreadable';
}
function lunoRecount(r) {
  const q = r.qty;
  const coins = !(q > 0) ? 0 : r.side === 'buy' ? q - (r.fee || 0) : r.side === 'sell' ? q + (r.fee || 0) : q;
  return { ...r, coins };
}
function CryptoTradesReview({ scan, positions, transactions, contributions, fxRates, onBack, onApply }) {
  const { fmtCcy } = window.PBApp;
  const DATA = window.PB_DATA;
  const [rows, setRows] = useState(() => PBImport.planCryptoImport(positions, transactions, scan.trades).rows
    .map(r => ({ ...r, qtyStr: lunoCoinStr(r.qty), priceStr: r.price != null ? String(Math.round(r.price * 100) / 100) : '' })));
  const [applying, setApplying] = useState(false);
  const checked = useMemo(() => PBImport.checkCryptoRunning(positions, rows), [positions, rows]);
  const edit = (id, patch) => setRows(prev => prev.map(r => {
    if (r.id !== id) return r;
    const n = { ...r, ...patch };
    if ('qtyStr' in patch) { const q = parseDecimal(patch.qtyStr); n.qty = isFinite(q) && q > 0 ? q : null; }
    if ('priceStr' in patch) { const p = parseDecimal(patch.priceStr); n.price = isFinite(p) && p > 0 ? p : null; }
    return lunoRecount(n);
  }));
  const needsPrice = r => r.side !== 'fee' && !(r.price > 0);
  const ticked = checked.rows.filter(r => r.include);
  const exceeding = ticked.filter(r => r.exceeds);
  const unpriced = ticked.filter(r => needsPrice(r) || !(r.coins > 0));
  const ready = ticked.filter(r => !r.exceeds && !needsPrice(r) && r.coins > 0);
  // Money from sales these buys could use, sells in this same batch included.
  const [fromSales, setFromSales] = useState(null);
  const today = PBCore.localDateKey();
  const batch = ready.filter(r => r.side !== 'fee').map(r => ({ type: r.side, market: 'CRYPTO', currency: 'ZAR', ticker: r.coin,
    date: r.date || (r.month ? r.month + '-01' : today), shares: r.side === 'sell' ? r.qty : r.coins, price: r.price }));
  const buyTotal = batch.reduce((n, t) => n + (t.type === 'buy' ? t.shares * t.price : 0), 0);
  const saleCash = buyTotal > 0 ? PBCore.tagBuys(batch, transactions, contributions, fxRates?.rates || null, () => true).reduce((n, t) => n + (t.fromSales || 0), 0) : 0;
  const asksCash = PBCore.saleCashAsks(saleCash, buyTotal);
  const blocked = exceeding.length > 0 || unpriced.length > 0 || (asksCash && fromSales == null);
  const coinOrder = [];
  checked.rows.forEach(r => { if (coinOrder.indexOf(r.coin) < 0) coinOrder.push(r.coin); });
  const nameOf = c => ((DATA && DATA.CRYPTO_SUGGESTIONS) || []).find(s => s.ticker === c)?.name || c;
  const apply = async () => {
    if (blocked || !ready.length) return;
    setApplying(true);
    try {
      await onApply(ready.map(r => ({ id: r.id, coin: r.coin, side: r.side, date: r.date || (r.month ? r.month + '-01' : null),
        qty: r.qty, fee: r.fee || 0, coins: r.coins, price: r.price, feeCash: r.feeCash || 0 })), { fromSales: asksCash ? fromSales : undefined });
    } finally { setApplying(false); }
  };
  const tag = (text, tone, key) => React.createElement("span", { key, className: "luno-tag" + (tone ? " " + tone : "") }, text);
  const renderRow = (r) => {
    const reasons = (r.reasons || []).filter(x => x !== 'exceeds').map(x =>
      x === 'recorded' ? tag('Already in Playbook', '', x) : tag('Before you added ' + r.coin, '', x));
    const flags = (r.flags || []).map(f => LUNO_FLAG_TEXT[f] ? tag(LUNO_FLAG_TEXT[f], 'warn', f) : null);
    const kind = r.side === 'fee' ? 'Trading fee' : r.kind === 'instant' ? (r.side === 'buy' ? 'Instant buy' : 'Instant sell') : 'Exchange order';
    const total = r.price > 0 && r.qty > 0 ? r.qty * r.price : null;
    return React.createElement("div", {
      key: r.id, "data-luno-id": r.id,
      className: "import-card luno-trade" + (r.include ? "" : " excluded") + (r.include && r.exceeds ? " is-bad" : "") + (r.include && flags.some(Boolean) ? " is-low" : "")
    },
      React.createElement("div", { className: "import-card-top" },
        React.createElement("label", { className: "import-include" + (r.include ? " on" : "") },
          React.createElement("input", { type: "checkbox", className: "import-include-input", checked: !!r.include, onChange: e => edit(r.id, { include: e.target.checked }) }),
          React.createElement("span", { className: "import-include-track" }, React.createElement("span", { className: "import-include-thumb" })),
          React.createElement("span", { className: "import-include-label" }, r.include ? "Include" : "Skipped")),
        r.side === 'fee'
          ? React.createElement("span", { className: "tx-type-badge fee" }, "FEE")
          : React.createElement("div", { className: "luno-side", role: "group", "aria-label": "Buy or sell" },
              ['buy', 'sell'].map(s => React.createElement("button", {
                key: s, type: "button", className: "luno-side-btn " + s + (r.side === s ? " active" : ""),
                "aria-pressed": r.side === s,
                onClick: () => edit(r.id, { side: s, flags: (r.flags || []).filter(f => f !== 'side-unknown') })
              }, s === 'buy' ? 'Buy' : 'Sell')))),
      React.createElement("div", { className: "luno-trade-line" },
        React.createElement("span", { className: "luno-trade-date" }, lunoDateStr(r), r.time ? ' · ' + r.time.slice(0, 5) : ''),
        React.createElement("span", { className: "text-dim" }, kind)),
      React.createElement("div", { className: "import-card-qty" + (r.side === 'fee' ? " luno-one" : "") },
        React.createElement("div", { className: "import-qty-field" },
          React.createElement("span", { className: "import-qty-label" }, r.side === 'fee' ? "Fee (" + r.coin + ")" : r.coin + " " + (r.side === 'sell' ? "sold" : "bought")),
          React.createElement("input", {
            className: "import-input" + (r.qty > 0 ? "" : " bad"), inputMode: "decimal", value: r.qtyStr,
            onChange: e => edit(r.id, { qtyStr: e.target.value })
          }),
          amountHint(r.qtyStr, v => edit(r.id, { qtyStr: v }))),
        r.side === 'fee' ? null : React.createElement("div", { className: "import-qty-field" },
          React.createElement("span", { className: "import-qty-label" }, "Price per coin (R)"),
          React.createElement("input", {
            className: "import-input" + (needsPrice(r) ? " bad" : ""), inputMode: "decimal", value: r.priceStr,
            onChange: e => edit(r.id, { priceStr: e.target.value })
          }),
          amountHint(r.priceStr, v => edit(r.id, { priceStr: v })))),
      React.createElement("div", { className: "import-amount-line" },
        r.side === 'fee'
          ? React.createElement("span", null, "Takes ", lunoCoinStr(r.coins), " ", r.coin, " off the holding")
          : React.createElement(React.Fragment, null,
              React.createElement("span", null, r.side === 'buy' ? "Adds " : "Removes ", lunoCoinStr(r.coins), " ", r.coin,
                r.fee > 0 ? " (fee " + lunoCoinStr(r.fee) + " " + r.coin + " — not in cost)" : "",
                r.feeCash > 0 ? " (fee " + fmtCcy(r.feeCash, 'ZAR') + " — not in the price)" : ""),
              React.createElement("span", { className: "mono" }, total != null ? fmtCcy(total, 'ZAR') : 'R—'))),
      (reasons.length || flags.some(Boolean) || (r.include && r.exceeds))
        ? React.createElement("div", { className: "luno-tags" }, reasons, flags,
            r.include && r.exceeds ? tag('Sells more ' + r.coin + ' than you’d hold', 'bad', 'exceeds') : null)
        : null);
  };
  return React.createElement("div", { className: "modal-body" },
    React.createElement("div", { className: "import-review-head" },
      React.createElement("span", null, checked.rows.length, " trade", checked.rows.length !== 1 ? "s" : "", " · ", coinOrder.length, " coin", coinOrder.length !== 1 ? "s" : ""),
      React.createElement("span", { className: "text-dim text-xs" }, ticked.length, " ticked")),
    React.createElement("div", { className: "form-help luno-help" },
      "Ticked trades update your holdings. Trades already in Playbook, or from before you added a coin, start unticked — tick any that aren’t counted yet. Luno’s coin fees reduce your coins, not your cost."),
    React.createElement("div", { className: "import-cards luno-cards" },
      coinOrder.map(coin => {
        const sum = checked.coins.find(c => c.coin === coin) || { held: 0, after: 0 };
        const bal = scan.balances ? scan.balances[coin] : null;
        const diff = bal != null ? sum.after - bal : null;
        const matches = diff != null && Math.abs(diff) <= 1e-8 + 1e-6 * bal;
        return React.createElement("div", { key: coin, className: "luno-coin", "data-luno-coin": coin },
          React.createElement("div", { className: "luno-coin-head" },
            React.createElement("span", { className: "import-match-tkr" }, coin),
            React.createElement("span", { className: "import-match-name" }, nameOf(coin))),
          React.createElement("div", { className: "luno-coin-sum" },
            "In Playbook ", React.createElement("b", null, lunoCoinStr(sum.held)),
            " → after ", React.createElement("b", { "data-luno-after": coin }, lunoCoinStr(sum.after))),
          bal != null ? React.createElement("div", { className: "luno-coin-sum" + (matches ? " ok" : " off") },
            "Luno balance ", React.createElement("b", null, lunoCoinStr(bal)), matches ? " · matches ✓"
              : " · " + (diff > 0 ? "after is " : "after is short by ") + (diff > 0 ? lunoCoinStr(diff) + " more" : lunoCoinStr(-diff))
                + (Math.abs(diff) <= 0.01 * bal ? " — likely fees on trades you didn’t scan" : "")) : null,
          checked.rows.filter(r => r.coin === coin).map(renderRow));
      })),
    exceeding.length ? React.createElement("div", { className: "import-gate-note import-dup-note" },
      "A ticked sell takes more coins than you’d hold at that point. Untick it, or tick the buys before it.") : null,
    unpriced.length ? React.createElement("div", { className: "import-gate-note" },
      unpriced.length === 1 ? "One ticked trade still needs its coins and price." : unpriced.length + " ticked trades still need their coins and price.") : null,
    asksCash ? React.createElement(SaleCashChoice, { cash: saleCash, amount: buyTotal, ccy: 'ZAR', value: fromSales, onChange: setFromSales }) : null,
    React.createElement("div", { className: "form-actions", style: { marginTop: 14 } },
      React.createElement("button", { className: "btn btn-secondary", onClick: onBack, disabled: applying }, "Back"),
      React.createElement("button", {
        className: "btn btn-primary", onClick: apply, disabled: blocked || !ready.length || applying
      }, applying ? busyLabel("Applying…") : "Apply " + ready.length + " trade" + (ready.length !== 1 ? "s" : ""))));
}
// A transaction history doesn't say which account it is. Where its lines don't give it away, ask.
function StatementAccounts({ statements, onBack, onDone }) {
  const [picked, setPicked] = useState({});
  const h = React.createElement;
  const day = d => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const unknown = statements.map((s, i) => ({ s, i })).filter(x => !x.s.market);
  return h("div", { className: "modal-body ees" },
    h("div", { className: "sheet-title" }, "Which account is it?"),
    h("div", { className: "sheet-help" }, unknown.length === 1 ? "The report doesn’t say, and its lines don’t give it away." : "These reports don’t say, and their lines don’t give it away."),
    unknown.map(({ s, i }) => {
      const names = [...new Set(s.trades.filter(t => !t.corporate).map(t => t.name))];
      return h("div", { key: i, className: "import-card ees-share" },
        h("span", { className: "opt-text" },
          h("span", { className: "opt-label" }, day(s.from) + " to " + day(s.to)),
          h("span", { className: "opt-help" }, names.length ? "Has " + names.slice(0, 3).join(", ") + (names.length > 3 ? " and " + (names.length - 3) + " more" : "") : "No buys or sells in it")),
        h("div", { className: "seg-toggle ees-seg" }, s.ask.map(a => h("button", { key: a, type: "button", className: "seg-opt" + (picked[i] === a ? " active" : ""), "aria-pressed": picked[i] === a, onClick: () => setPicked({ ...picked, [i]: a }) }, a))));
    }),
    h("div", { className: "form-actions ees-actions" },
      h("button", { className: "btn btn-secondary", onClick: onBack }, "Back"),
      h("button", { className: "btn btn-primary", disabled: unknown.some(x => !picked[x.i]), onClick: () => onDone(statements.map((s, i) => picked[i] ? PBImport.eeForAccount(s, picked[i]) : s)) }, "Continue")));
}
// ── Easy Equities statement review (Import → file) ──────────────────────────
// The stage the Import sheet switches to when the files are Easy Equities reports.
// Finds the share behind every name (PBImport.matchEeListing: what was paid has to fit that
// share's closes), then shows what the import would do before anything is saved. The money step
// is PBImport.planEeImport, which App runs again on the live data when Import is tapped.
// Rules: docs/superpowers/specs/2026-12-22-ee-statement-import-design.md.
function StatementReview({ statements, positions, transactions, contributions, tfsaDeposits, fxRates, onBack, onApply, onBackup }) {
  const { Icon, fmtCcy, searchListingsMulti, TickerSearch } = window.PBApp;
  const { switchRow, linkRow, useRecords, RecordRows } = window.PBViews;
  const hidden = PBStore.useSetting('valueHidden');
  const displayCurrency = PBStore.useSetting('displayCurrency'), tfsaInDeposits = PBStore.useSetting('tfsaInDeposits');
  const moneyLines = PBStore.useCollection('moneyLines');
  const rates = fxRates?.rates || null;
  const today = PBCore.localDateKey();
  const h = React.createElement;
  const from = useMemo(() => statements.reduce((d, s) => s.from < d ? s.from : d, '9999'), [statements]);
  // Sale cash already in the app counts only when the reports start part-way.
  const pools = useMemo(() => statements.some(s => s.history || s.opening > 0)
    ? PBCore.saleCashPools(transactions.filter(t => (t.date || String(t.createdAt || '').slice(0, 10)) < from), contributions.filter(c => c.date < from), rates) : null, [statements]);
  const first = useMemo(() => PBImport.buildEeBook(statements, pools), [statements]);
  const listings = useMemo(() => PBImport.eeListings(first), [first]);
  const [match, setMatch] = useState({});        // listing key -> matchEeListing's answer, + { skip, manual }
  const [daily, setDaily] = useState(null);      // null = loading, false = failed
  const [open, setOpen] = useState(null);        // listing key being changed by hand
  const [wrong, setWrong] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [showDiffs, setShowDiffs] = useState(false);
  const [choice, setChoice] = useState(null);    // 'app' | 'reports'
  const [remove, setRemove] = useState([]);
  const [saved, setSaved] = useState(false);
  const [applying, setApplying] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const back = (day, n) => PBCore.localDateKey(Date.parse(day + 'T12:00:00') - n * 864e5);
  const closes = (l) => (ticker, market) => PBData.fetchDailyCloses(ticker, market, back(l.from, 10));   // the graph asks for the same days

  const loadRates = async () => {
    setDaily(null);
    const codes = [...new Set(statements.map(s => s.ccy).filter(c => c !== 'USD'))], got = {};
    await Promise.all(codes.map(async c => { got[c] = await PBData.fetchDailyRates(c, back(from, 10)).catch(() => null); }));
    if (alive.current) setDaily(codes.every(c => got[c] && got[c].length) ? got : false);
  };
  useEffect(() => {
    loadRates();
    const searches = {};
    const search = (name, code, market) => {
      const k = name + '|' + (code || '') + '|' + (market === 'TFSA' ? 'JSE' : market);
      return searches[k] = searches[k] || searchListingsMulti(name, code, market);
    };
    const known = positions.map(p => ({ ticker: p.ticker, market: p.market, name: p.name }));
    const list = listings.slice().sort((a, b) => (b.held > 1e-6) - (a.held > 1e-6));
    const worker = async () => {
      while (list.length && alive.current) {
        const l = list.shift();
        const r = await PBImport.matchEeListing(l, { known, search, closes: closes(l), past: transactions }).catch(() => ({ ticker: '', name: l.name, splits: [], fit: { n: 0, fit: 0 }, how: null }));
        if (alive.current) setMatch(prev => prev[l.key] ? prev : { ...prev, [l.key]: r });
      }
    };
    [1, 2, 3, 4, 5].forEach(worker);
  }, []);
  const pick = async (l, sel) => {
    // The account decides the market: a share from another exchange can't be what was bought.
    if (!sameUnderlyingExchange(sel.market, l.market)) { setWrong(`${sel.ticker} is on ${sel.market}, and this account holds ${l.market} shares.`); return; }
    setOpen(null);
    setMatch(prev => ({ ...prev, [l.key]: { ticker: sel.ticker, name: sel.name || l.name, splits: [], fit: null, how: 'manual' } }));
    const got = await closes(l)(sel.ticker, l.market).catch(() => null);
    if (!alive.current) return;
    setMatch(prev => prev[l.key].ticker !== sel.ticker ? prev : { ...prev, [l.key]: { ...prev[l.key], splits: (got && got.splits) || [], worth: PBImport.eeFreeCloses(l, got && got.bars), fit: got ? PBImport.eePriceFit(l.trades, got.bars, got.splits) : { n: 0, fit: 0 } } });
  };

  const done = listings.filter(l => match[l.key]).length, matching = done < listings.length;
  // Worked out again once every name has its share: a share under two names is one holding.
  const found = useMemo(() => matching ? {} : PBImport.eeAfterMatch(first, listings, match, transactions), [match, matching, transactions]);
  const book = useMemo(() => matching ? first : PBImport.buildEeBook(statements, pools, found), [found]);
  const shares = found.same ? listings.filter(l => !found.same[l.key]) : listings;
  const stuck = shares.filter(l => match[l.key] && !match[l.key].ticker && !match[l.key].skip);
  const skipped = shares.filter(l => match[l.key] && match[l.key].skip);
  const input = useMemo(() => {
    if (matching || !daily) return null;
    const to = {}, splits = {};
    listings.forEach(l => {
      const m = match[l.key];
      if (!m.ticker || m.skip) return;
      to[l.key] = { ticker: m.ticker, name: m.name, worth: m.worth };
      if (m.splits.length) splits[l.market + ':' + m.ticker] = m.splits;
    });
    return { book, listings: to, splits, daily, rates, today };
  }, [book, daily, matching]);
  const planned = how => {
    if (!input) return null;
    let n = 0;
    return PBImport.planEeImport({ ...input, remove, holdings: how, uid: () => 'x' + n++, current: { positions, transactions, contributions, tfsaDeposits, moneyLines } });
  };
  const plan = useMemo(() => planned('reports'), [input, remove, positions, transactions, contributions, tfsaDeposits, moneyLines]);
  const inApp = plan ? plan.compare.filter(c => c.app > 0).length : 0;
  // An old report must not overwrite what is held now unless the user says so.
  const holdings = choice || (inApp && plan && plan.stale ? 'app' : 'reports');
  const chosen = useMemo(() => holdings === 'app' ? planned('app') : plan, [plan, holdings]);
  // The import as it would be saved, checked before it is: what no report has, and money in against money spent.
  const records = useRecords(chosen, { rates, displayCurrency, tfsaInDeposits: !!tfsaInDeposits, spans: plan ? plan.spans : null });
  const spentElsewhere = records.review ? PBCore.convertCcy(records.review.missing.spent, displayCurrency, 'ZAR', rates) || 0 : 0;
  const flip = id => setRemove(remove.indexOf(id) < 0 ? [...remove, id] : remove.filter(i => i !== id));
  // Kept deposits should come to about what was spent elsewhere. Much more, and one of them is counted twice.
  const keeping = plan ? plan.extra.filter(x => remove.indexOf(x.id) < 0).reduce((n, x) => n + (PBCore.convertCcy(x.amount, x.currency, 'ZAR', rates) || 0), 0) : 0;
  const diffs = plan ? plan.compare.filter(c => !c.agrees).sort((a, b) => (b.app > 0) - (a.app > 0)) : [];
  const changed = diffs.filter(c => c.app > 0).length, absent = diffs.length - changed;
  const apply = async () => {
    setApplying(true);
    try { await onApply({ ...input, remove, holdings, records: records.choice }); } finally { if (alive.current) setApplying(false); }
  };

  const day = d => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const some = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
  const M = (n, ccy) => h("span", { className: hidden ? "hsum-blur-inline" : "" }, fmtCcy(n, ccy));
  const Q = n => h("span", { className: hidden ? "hsum-blur-inline" : "" }, PBCore.fmtQty(Number(n.toFixed(4))));
  const row = (key, label, help, value) => h("div", { key, className: "opt-row" },
    h("span", { className: "opt-text" }, h("span", { className: "opt-label" }, label), help ? h("span", { className: "opt-help" }, help) : null),
    value != null ? h("span", { className: "opt-value" }, value) : null);
  const head = (title, help) => h(React.Fragment, null, h("div", { className: "sheet-title" }, title), help ? h("div", { className: "sheet-help" }, help) : null);
  const list = (...kids) => h("div", { className: "opt-list ees-list" }, ...kids);
  const PROBLEMS = {
    cash: 'The cash lines don’t add up to the closing balance', shares: 'The buys and sells don’t add up to the closing holdings',
    oversold: 'More was sold than bought', hole: 'There is a gap between two of the reports', trades: 'Some buys or sells have no matching cash line',
  };
  const faults = a => {
    const mine = book.problems.filter(p => p.account === a.st.account), of = k => mine.filter(p => p.kind === k);
    const early = [...new Set(of('early').map(p => p.name))], unread = of('unread');
    return [...new Set(mine.map(p => p.kind))].filter(k => PROBLEMS[k]).map(k => PROBLEMS[k]).concat(
      early.length && !matching ? [`It sells ${early[0]}${early.length > 1 ? ` and ${some(early.length - 1, "other")}` : ''}, bought before it starts, so what you paid is missing. Choose the older report too`] : [],
      unread.length ? [`${some(unread.length, "line")} Playbook doesn’t know, such as “${unread[0].text}”`] : []);
  };
  const cameIn = a => book.problems.filter(p => p.account === a.st.account && p.kind === 'transfer').reduce((n, p) => n + p.amount, 0);
  // A history does not list what you hold, so the counts are checked up to the last statement only.
  const until = book.accounts.filter(a => a.st.checked && a.st.to > a.st.checked).map(a => a.st.checked).sort()[0], bare = book.accounts.filter(a => !a.st.checked);
  const how = m => m.skip ? 'Left out' : m.how === 'sold' ? 'No price history. You’ve sold it, so its buys and sells are kept as they are'
    : m.how === 'before' ? 'The same share as when you imported it before'
    : m.how === 'code' ? 'The code is from the report. No price history to check it with'
    : !m.fit ? 'Checking the price…' : m.fit.ok ? (m.fit.n === 1 ? 'What you paid fits its price that day' : `What you paid fits its price on ${m.fit.fit} of ${m.fit.n} trades`)
    : m.fit.n ? `What you paid does not fit its price (${m.fit.fit} of ${m.fit.n} trades)` : 'No price history to check it with';
  const card = l => {
    const m = match[l.key], bad = !m.ticker && !m.skip;
    return h("div", { key: l.key, className: "import-card ees-share" + (bad ? " is-bad" : "") + (m.how === 'manual' && m.fit && !m.fit.ok ? " is-low" : ""), "data-ees": l.key },
      h("div", { className: "ees-share-top" },
        h("div", { className: "opt-text" },
          h("span", { className: "opt-label" }, l.name),
          h("span", { className: "opt-help" }, m.ticker && !m.skip ? h(React.Fragment, null, h("b", null, m.how === 'sold' ? "No code" : m.ticker), " \u00B7 ", l.market, m.name === l.name || m.how === 'sold' ? null : " \u00B7 " + m.name) : null, m.ticker && !m.skip ? h("br") : null,
            bad ? h(React.Fragment, null, "Not found. You still hold ", Q(l.held), " of it, so pick the share or leave it out.") : how(m))),
        h("button", { type: "button", className: "text-btn", onClick: () => { setWrong(''); setOpen(open === l.key ? null : l.key); } }, open === l.key ? "Close" : bad ? "Find it" : "Change")),
      open === l.key ? h("div", { className: "ees-pick" },
        h(TickerSearch, { value: '', market: l.market, onChange: () => {}, onMarketChange: () => {}, onSelect: sel => pick(l, sel) }),
        wrong ? h("div", { className: "opt-help ees-warn" }, wrong) : null,
        switchRow(!!m.skip, "Leave this one out", "Its buys and sells won’t be imported", () => setMatch(prev => ({ ...prev, [l.key]: { ...m, skip: !m.skip } })))) : null);
  };
  // Worth a look: still held, or picked by hand, and the price could not confirm it.
  const unsure = m => m.how === 'code' || m.how === 'sold' || (m.how === 'manual' && !(m.fit && m.fit.ok));
  const doubtful = shares.filter(l => { const m = match[l.key]; return m && m.ticker && !m.skip && unsure(m) && (l.held > 1e-6 || m.how === 'manual'); });
  const sure = shares.filter(l => match[l.key] && !stuck.includes(l) && !doubtful.includes(l) && !skipped.includes(l));
  const gone = sure.filter(l => unsure(match[l.key]));
  const byName = arr => arr.slice().sort((a, b) => a.name.localeCompare(b.name));
  const totals = book.accounts.map(a => ({ a, t: book.totals[a.st.account] })).filter(x => x.t);

  return h("div", { className: "modal-body ees" },
    head("Your reports", [until ? `Your share counts are checked up to ${day(until)}, the last day your trading statements cover. After that they come from the buys and sells.` : '',
      bare.length ? `${until ? 'The' : 'A'} transaction history doesn’t say what you hold. Anything bought before it starts has to be in Playbook already.` : ''].filter(Boolean).join(' ')),
    list(book.accounts.map(a => {
      const bad = faults(a);
      return row(a.st.account, "Easy Equities " + a.st.account,
        h(React.Fragment, null, day(a.st.from), " to ", day(a.st.to), h("br"), some(a.trades.length, "buy or sell", "buys and sells"), ", ", a.holds ? some(a.holds, "holding") : "no holdings", " at the end",
          cameIn(a) ? h(React.Fragment, null, h("br"), M(cameIn(a), a.st.ccy), " came from an Easy Equities account that isn’t in these reports", book.money.some(m => m.kind === 'other' && m.account === a.st.account) ? ", such as rewards. It counts as profit, not as a deposit" : "") : null,
          bad.map((b, i) => h("span", { key: i, className: "ees-warn" }, b))),
        bad.length || matching ? null : h("span", { className: "ees-ok" }, "Adds up"));
    })),
    head("Your shares", matching ? `Finding each share by its name and the price you paid. ${done} of ${listings.length} done.`
      : stuck.length ? `${some(stuck.length, "share")} still ${stuck.length === 1 ? 'needs' : 'need'} your help.` : "Every share is matched."),
    matching ? h("div", { className: "ee-scan-bar ees-bar" }, h("div", { className: "ee-scan-bar-fill", style: { width: Math.round(done / listings.length * 100) + '%' } })) : null,
    [...byName(stuck), ...(matching ? [] : byName(doubtful)), ...byName(skipped)].map(card),
    sure.length && !matching ? list(linkRow(showAll ? "Hide the other shares" : `See ${stuck.length + doubtful.length + skipped.length ? 'the other' : 'all'} ${sure.length} shares`,
      gone.length ? `${gone.length} ${gone.length === 1 ? 'has' : 'have'} no price history to check. You’ve sold ${gone.length === 1 ? 'it' : 'them all'}` : null, null, () => setShowAll(!showAll))) : null,
    showAll && !matching ? byName(sure).map(card) : null,

    daily === false ? h("div", { className: "import-gate-note" }, "Couldn’t load past exchange rates, and what you paid in dollars depends on them. ",
      h("button", { type: "button", className: "text-btn", onClick: loadRates }, "Try again")) : null,

    plan && inApp && diffs.length ? h(React.Fragment, null,
      head("What you hold", [changed ? `${changed} of your holdings ${changed === 1 ? 'has' : 'have'} a different number of shares in the reports.` : '',
        absent ? `${absent} in the reports ${absent === 1 ? 'isn’t' : 'aren’t'} in Playbook.` : '', plan.stale ? `The reports end on ${day(plan.to)}.` : ''].filter(Boolean).join(' ')),
      h("div", { className: "seg-toggle ees-seg" },
        [['app', "Keep Playbook’s"], ['reports', "Use the reports"]].map(([v, label]) => h("button", { key: v, type: "button", className: "seg-opt" + (holdings === v ? " active" : ""), "aria-pressed": holdings === v, onClick: () => setChoice(v) }, label))),
      h("div", { className: "sheet-help" }, holdings === 'app' ? "Your holdings stay as they are now and none are added. The history still goes in."
        : "Your holdings change to what the reports show, plus anything you logged after them."),
      list((showDiffs ? diffs : diffs.slice(0, 4)).map(c => row(c.market + c.ticker, c.ticker, c.name, c.app > 0 ? h(React.Fragment, null, Q(c.app), " \u2192 ", Q(c.after)) : h(React.Fragment, null, "None \u2192 ", Q(c.after)))),
        diffs.length > 4 ? linkRow(showDiffs ? "Show fewer" : "Show all " + diffs.length, null, null, () => setShowDiffs(!showDiffs)) : null)) : null,

    plan && plan.extra.length ? h(React.Fragment, null,
      head("Deposits the reports don’t have", "Keep the ones that went somewhere else, such as Luno. Turn off any that went to Easy Equities: the reports have the real ones."),
      h("div", { className: "sheet-help" + (keeping > spentElsewhere * 1.1 + 100 ? " ees-warn" : "") }, "You’re keeping ", M(keeping, 'ZAR'), ". What you bought outside Easy Equities came to ", M(spentElsewhere, 'ZAR'), "."),
      list(plan.extra.concat().map(x => h(React.Fragment, { key: x.id }, switchRow(remove.indexOf(x.id) < 0, M(x.amount, x.currency),
        day(x.date) + (x.list === 'tfsa' ? ' \u00B7 TFSA' : '') + (x.note ? ' \u00B7 ' + x.note : ''), () => flip(x.id)))))) : null,

    plan && records.review ? h(RecordRows, { records: { ...records, rates }, displayCurrency }) : null,

    plan ? h(React.Fragment, null,
      head("What will change"),
      list(row('trades', "Buys and sells added", plan.replaced.trades ? `${some(plan.replaced.trades, "entry", "entries")} for the same period will be replaced` : null, plan.added.trades),
        plan.added.deposits ? row('deposits', "Deposits and withdrawals added", plan.replaced.deposits ? `${plan.replaced.deposits} of them ${plan.replaced.deposits === 1 ? "replaces one" : "replace ones"} you logged` : null, plan.added.deposits) : null,
        plan.added.tfsa ? row('tfsa', "TFSA deposits added", "The real ones, after fees. Buys no longer count as deposits for this period", plan.added.tfsa) : null,
        plan.split.map(s => row('split' + s.market + s.ticker, `${s.name} ${s.ratio < 1 ? 'combined' : 'split'} its shares`,
          h(React.Fragment, null, "On ", day(s.day), ", after the report. Saved as today’s count: ", Q(s.before), " \u2192 ", Q(s.after)))),
        plan.trimmed.map(t => row('trim' + t.market + t.ticker + t.date, `${t.ticker} buy on ${day(t.date)}`, h(React.Fragment, null, Q(t.shares), " of its shares are in the reports already, so they come off"))))) : null,

    totals.length ? h(React.Fragment, null,
      head("Dividends and costs", "These go on your Dashboard, under Growth Tracker."),
      list(totals.map(({ a, t }) => row('t' + a.st.account, "Easy Equities " + a.st.account,
        h(React.Fragment, null, t.income > 0.005 ? h(React.Fragment, null, "Dividends ", M(t.income, a.st.ccy), ", less ", M(t.tax, a.st.ccy), " tax", h("br")) : null, "Fees ", M(t.fees, a.st.ccy), t.interest > 0.005 ? h(React.Fragment, null, " \u00B7 Interest ", M(t.interest, a.st.ccy)) : null))))) : null,

    // The last word before saving: does the whole book add up, not just the reports?
    plan && records.review ? h(React.Fragment, null,
      head("Does it all add up?"),
      list(row('adds', "Deposits and sales against buys", records.asks && !records.ready ? "Answer the question about what isn’t in your reports first" : null,
        !records.ready ? null : !records.choice.fund && records.review.missing.total > 0 ? h("span", { className: "ees-warn" }, M(records.review.missing.total, displayCurrency), " missing")
          : records.review.reports && records.review.reports.level === 'bad' ? h("span", { className: "ees-warn" }, M(records.review.reports.gap, displayCurrency), " missing") : h("span", { className: "ees-ok" }, "Adds up")))) : null,
    onBackup ? list(linkRow(saved ? "Backup saved" : "Save a backup first", "If this goes wrong, restore it in Settings", null, () => { onBackup(); setSaved(true); })) : null,
    stuck.length && !matching ? h("div", { className: "import-gate-note" }, `${some(stuck.length, "share")} above still ${stuck.length === 1 ? 'needs' : 'need'} your help before you can import.`) : null,
    h("div", { className: "form-actions ees-actions" },
      h("button", { className: "btn btn-secondary", onClick: onBack, disabled: applying }, "Back"),
      h("button", { className: "btn btn-primary", onClick: apply, disabled: !plan || stuck.length > 0 || applying || !plan.added.trades || !records.ready },
        applying ? busyLabel("Importing\u2026") : matching || daily == null ? busyLabel("Checking\u2026") : "Import")));
}
// A price of one unit, in a currency code (PBCore.fmtPrice keeps small coins legible;
// fmt/fmtCcy stay for sums of money).
function fmtUnitPrice(v, code) { return (CURRENCY_SYMBOLS[code] || '$') + PBCore.fmtPrice(v); }
// "New money, or cash from a sale?" for a buy made while sale money is unspent. It
// decides Overall Return, and in a TFSA the yearly room. Only the user knows, so there
// is no default: the save button waits for an answer. Amounts are in `ccy`.
function SaleCashChoice({ cash, amount, ccy, tfsa, value, onChange }) {
  const { fmtCcy } = window.PBApp;
  const hidden = PBStore.useSetting('valueHidden');
  const M = (n) => React.createElement("span", { className: hidden ? "hsum-blur-inline" : "" }, fmtCcy(n, ccy));
  const split = PBCore.splitBuy(amount, cash);
  const opt = (v, label) => React.createElement("button", {
    type: "button", className: "seg-opt" + (value === v ? " active" : ""),
    "aria-pressed": value === v, onClick: () => onChange(v)
  }, label);
  const F = (...kids) => React.createElement(React.Fragment, null, ...kids);
  const asNew = tfsa ? "logged as a TFSA contribution." : "counted as new money.";
  return React.createElement("div", { className: "form-group sale-cash" },
    React.createElement("label", { className: "form-label" }, tfsa === 'both' ? "Where does the TFSA money come from?" : "Where does the money come from?"),
    React.createElement("div", { className: "seg-toggle", style: { display: 'flex' } }, opt(false, "New money"), opt(true, "Cash from a sale")),
    React.createElement("div", { className: "form-help" },
      value == null ? (tfsa ? F("You have ", M(cash), " from TFSA sales. Buying with it doesn't use up your yearly limit.")
          : F("You have ", M(cash), " from earlier sales that you haven't used yet."))
        : value === false ? (tfsa ? "Logged as a TFSA contribution." : "If you haven't logged this money as a deposit yet, do that too.")
        : split.deposit > 0 ? F(M(split.fromSales), " comes from your sales. The other ", M(split.deposit), " is ", asNew)
        : tfsa ? "Not logged as a contribution." : "Taken off your cash from sales."));
}
// Buy more of an existing holding. Adds shares at a new cost/share and lets the
// shared addPosition merge + re-average the position. Previews the resulting
// share count and blended average cost before committing.
function BuyModal({ position, fxRates, transactions, contributions, initialShares, onClose, onBuy }) {
  const { Icon, useBodyScrollLock } = window.PBApp;
  const prices = PBStore.usePricesMap();
  const [shares, setShares] = useState(initialShares > 0 ? PBCore.fmtQty(Number(initialShares.toFixed(4))) : '');
  const [fromSales, setFromSales] = useState(null);
  const [buyPrice, setBuyPrice] = useState('');
  const todayISO = PBCore.localDateKey();
  const [buyDate, setBuyDate] = useState(todayISO);
  const [notes, setNotes] = useState('');
  const panelRef = useRef(null);
  useSwipeDownToClose(panelRef, onClose);
  useBodyScrollLock();
  const q = prices[priceKey(position.market, position.ticker)];
  // Top up in the same currency the holding's cost is booked in: native for a
  // normal holding, the chosen fiat for crypto bought in ZAR. The live quote is
  // in the market's native currency, so seed it converted into the cost currency.
  const isCryptoPos = position.market === 'CRYPTO';
  const nativeCode = marketCurrency(position.market);
  const costCcy = positionCostCcy(position);
  const rates = fxRates?.rates || null;
  const seededPrice = q ? (costCcy === nativeCode ? q.price : convertCcy(q.price, nativeCode, costCcy, rates)) : null;
  useEffect(() => {
    if (seededPrice != null && isFinite(seededPrice) && !buyPrice) setBuyPrice(PBCore.priceInputValue(seededPrice));
  }, [seededPrice]);
  const ccy = isCryptoPos ? (CURRENCY_SYMBOLS[costCcy] || '$') : (MARKET_CURRENCY[position.market] || MARKET_CURRENCY.US).sym;
  const numShares = parseDecimal(shares);
  const numPrice = parseDecimal(buyPrice);
  const dateOk = !buyDate || buyDate <= todayISO;
  const valid = isFinite(numShares) && numShares > 0 && isFinite(numPrice) && numPrice > 0 && dateOk;
  const addAmount = valid ? numShares * numPrice : null;
  const saleCash = PBCore.saleCashFor({ transactions, contributions, rates, market: position.market, ccy: costCcy, day: buyDate || todayISO });
  const asksCash = PBCore.saleCashAsks(saleCash, addAmount);
  const ready = valid && !(asksCash && fromSales == null);
  const newTotalShares = valid ? position.shares + numShares : position.shares;
  const newAvg = valid ? (position.shares * position.costBasis + numShares * numPrice) / newTotalShares : null;
  const submit = () => {
    if (!ready) return;
    onBuy(position.ticker, position.market, numShares, numPrice, buyDate, notes, costCcy, { fromSales: asksCash ? fromSales : undefined });
    onClose();
  };
  return React.createElement("div", { className: "modal" },
    React.createElement("div", { className: "modal-backdrop", onClick: onClose }),
    React.createElement("div", { className: "modal-panel", ref: panelRef, style: { maxWidth: 520 } },
      React.createElement("div", { className: "modal-handle" }),
      React.createElement("div", { className: "modal-header" },
        React.createElement("div", null,
          React.createElement("div", { className: "modal-title" }, "Buy more ", position.ticker),
          React.createElement("div", { className: "modal-subtitle" },
            PBCore.fmtQty(position.shares), isCryptoPos ? " held \xB7 avg " : (position.shares === 1 ? " share held \xB7 avg " : " shares held \xB7 avg "), ccy, PBCore.fmtPrice(position.costBasis))),
        React.createElement("button", { className: "modal-close", onClick: onClose, "aria-label": "Close" },
          React.createElement(Icon, { name: "x" }))),
      React.createElement("div", { className: "modal-body" },
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, isCryptoPos ? "Amount to buy" : "Shares to buy"),
          React.createElement("input", {
            type: "text", inputMode: "decimal",
            autoComplete: "off", autoCorrect: "off", spellCheck: false,
            placeholder: isCryptoPos ? "0.5" : "10",
            value: shares, onChange: e => setShares(cleanAmountInput(e.target.value))
          }),
          amountHint(shares, setShares)),
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, isCryptoPos ? ("Cost per coin (" + costCcy + ")") : "Cost per share"),
          React.createElement("div", { className: "input-prefix-wrap" },
            React.createElement("span", { className: "prefix" }, ccy),
            React.createElement("input", {
              type: "text", inputMode: "decimal",
              autoComplete: "off", autoCorrect: "off", spellCheck: false,
              placeholder: seededPrice != null && isFinite(seededPrice) ? PBCore.priceInputValue(seededPrice) : '0.00',
              value: buyPrice, onChange: e => setBuyPrice(cleanAmountInput(e.target.value))
            })),
          amountHint(buyPrice, setBuyPrice)),
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, "Purchase date"),
          React.createElement("input", {
            type: "date", value: buyDate, max: todayISO,
            onChange: e => setBuyDate(e.target.value)
          }),
          dateOk ? null : React.createElement("div", { className: "form-help text-down" }, "The purchase date can't be in the future.")),
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, "Notes (optional)"),
          React.createElement("input", {
            type: "text", maxLength: "200", placeholder: "e.g. Added on the dip",
            value: notes, onChange: e => setNotes(e.target.value)
          })),
        addAmount != null && React.createElement("div", {
          className: "card buy-preview", style: { padding: '10px 14px' }
        },
          React.createElement("div", { className: "buy-preview-row" },
            React.createElement("span", { className: "text-xs text-dim" }, "Amount"),
            React.createElement("span", { className: "mono font-semibold" }, fmtUnitPrice(addAmount, costCcy))),
          React.createElement("div", { className: "buy-preview-row" },
            React.createElement("span", { className: "text-xs text-dim" }, "New position"),
            React.createElement("span", { className: "mono font-semibold" },
              PBCore.fmtQty(newTotalShares), isCryptoPos ? " " + position.ticker : " sh", " \xB7 avg ", ccy, PBCore.fmtPrice(newAvg)))),
        asksCash ? React.createElement(SaleCashChoice, { cash: saleCash, amount: addAmount, ccy: costCcy, tfsa: position.market === 'TFSA', value: fromSales, onChange: setFromSales }) : null,
        React.createElement("div", { className: "form-actions" },
          React.createElement("button", { className: "btn btn-secondary", onClick: onClose }, "Cancel"),
          React.createElement("button", {
            className: "btn btn-primary", onClick: submit, disabled: !ready
          }, isCryptoPos ? "Add coins" : "Add shares")))));
}
function SellModal({ position, fxRates, onClose, onSell }) {
  const { Icon, useBodyScrollLock, sanitizeDecimalInput } = window.PBApp;
  const prices = PBStore.usePricesMap();
  const [shares, setShares] = useState('');
  const [pctStr, setPctStr] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const todayISO = PBCore.localDateKey();
  const [sellDate, setSellDate] = useState(todayISO);
  const [notes, setNotes] = useState('');
  const panelRef = useRef(null);
  useSwipeDownToClose(panelRef, onClose);
  useBodyScrollLock();
  const q = prices[priceKey(position.market, position.ticker)];
  const costCcy = positionCostCcy(position), nativeCode = marketCurrency(position.market);
  const seeded = !q ? null : costCcy === nativeCode ? q.price : convertCcy(q.price, nativeCode, costCcy, fxRates?.rates || null);
  useEffect(() => {
    if (seeded != null && isFinite(seeded) && !sellPrice) setSellPrice(PBCore.priceInputValue(seeded));
  }, [seeded]);
  // The price is typed, and recorded, in the currency the holding's cost is in, like "Buy
  // more". It used to be the market's: a coin bought in rand on Luno asked for dollars, and a
  // rand price typed there counted 17 times over in Overall Return.
  const ccy = costCcy === nativeCode ? (MARKET_CURRENCY[position.market] || MARKET_CURRENCY.US).sym : (CURRENCY_SYMBOLS[costCcy] || (costCcy + ' '));
  const costNative = position.costBasis;
  const numShares = parseDecimal(shares);
  const numPrice = parseDecimal(sellPrice);
  // Sell by % of holding: typing a % (or clicking a chip) fills the share count,
  // and the app works out the rest. 100% sells the whole position cleanly. The %
  // box and the shares box stay in sync — editing either updates the other.
  const isCryptoPos = position.market === 'CRYPTO';
  const plainNumber = (n) => String(Number(n)).indexOf('e') < 0 ? String(Number(n)) : Number(n).toFixed(12).replace(/\.?0+$/, '');
  const sharesFromPct = (pct) => {
    if (!isFinite(pct)) return;
    const c = Math.max(0, Math.min(100, pct));
    if (c >= 100) { setShares(plainNumber(position.shares)); return; }
    const raw = position.shares * c / 100;
    // 4 dp for shares; a coin needs 8 (half of 0.00015 BTC rounded to 0.0001).
    setShares(plainNumber(raw.toFixed(isCryptoPos ? 8 : 4)));
  };
  // Drive everything from the % box: set the displayed % and the matching shares.
  const applyPctInput = (v) => {
    setPctStr(v);
    sharesFromPct(parseDecimal(v));
  };
  // Quick chip: fill both boxes from a round percentage.
  const applyPctChip = (pct) => {
    setPctStr(String(pct));
    sharesFromPct(pct);
  };
  // Editing the shares box directly keeps the % box in step.
  const applySharesInput = (v) => {
    setShares(v);
    const n = parseDecimal(v);
    setPctStr(isFinite(n) && position.shares > 0
      ? String(parseFloat((n / position.shares * 100).toFixed(2)))
      : '');
  };
  const dateOk = !sellDate || sellDate <= todayISO;
  const pctOfHolding = isFinite(numShares) && position.shares > 0 ? numShares / position.shares * 100 : null;
  const valid = isFinite(numShares) && numShares > 0 && numShares <= position.shares && isFinite(numPrice) && numPrice > 0 && dateOk;
  const pnl = valid && costNative != null && isFinite(costNative) ? (numPrice - costNative) * numShares : null;
  const submit = () => {
    if (!valid) return;
    onSell(position.ticker, position.market, numShares, numPrice, sellDate, notes, costCcy);
    onClose();
  };
  return React.createElement("div", { className: "modal" },
    React.createElement("div", { className: "modal-backdrop", onClick: onClose }),
    React.createElement("div", { className: "modal-panel", ref: panelRef, style: { maxWidth: 520 } },
      React.createElement("div", { className: "modal-handle" }),
      React.createElement("div", { className: "modal-header" },
        React.createElement("div", null,
          React.createElement("div", { className: "modal-title" }, "Sell ", position.ticker),
          React.createElement("div", { className: "modal-subtitle" },
            PBCore.fmtQty(position.shares), isCryptoPos ? " held \xB7 avg " : position.shares === 1 ? " share held \xB7 avg " : " shares held \xB7 avg ", ccy, PBCore.fmtPrice(position.costBasis))),
        React.createElement("button", { className: "modal-close", onClick: onClose, "aria-label": "Close" },
          React.createElement(Icon, { name: "x" }))),
      React.createElement("div", { className: "modal-body" },
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, "Portion to sell"),
          React.createElement("div", { className: "sell-pct-row" },
            React.createElement("div", { className: "sell-pct-chips" },
              [25, 50, 75, 100].map(pct => {
                const active = pctOfHolding != null && Math.abs(pctOfHolding - pct) < 0.05;
                return React.createElement("button", {
                  key: pct, type: "button",
                  className: `sell-pct-chip ${active ? 'active' : ''}`,
                  onClick: () => applyPctChip(pct)
                }, pct === 100 ? "All" : pct + "%");
              })),
            React.createElement("div", { className: "input-suffix-wrap sell-pct-input" },
              React.createElement("input", {
                type: "text", inputMode: "decimal",
                autoComplete: "off", autoCorrect: "off", spellCheck: false,
                "aria-label": "Percent to sell",
                placeholder: "0",
                value: pctStr, onChange: e => applyPctInput(sanitizeDecimalInput(e.target.value))
              }),
              React.createElement("span", { className: "suffix" }, "%"))),
          React.createElement("div", { className: "form-help" }, "Type a percentage (or tap a chip) and we'll work out the " + (isCryptoPos ? "coins" : "shares") + ", or enter an exact amount below.")),
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, isCryptoPos ? "Amount to sell" : "Shares to sell"),
          React.createElement("input", {
            type: "text", inputMode: "decimal",
            autoComplete: "off", autoCorrect: "off", spellCheck: false,
            placeholder: PBCore.fmtQty(position.shares),
            value: shares, onChange: e => applySharesInput(cleanAmountInput(e.target.value))
          }),
          amountHint(shares, applySharesInput),
          React.createElement("div", { className: "form-help" },
            "Max: ", PBCore.fmtQty(position.shares),
            pctOfHolding != null && numShares > 0 && numShares <= position.shares
              ? React.createElement("span", { className: "text-dim" }, " · ", pctOfHolding.toFixed(pctOfHolding % 1 === 0 ? 0 : 1), "% of holding")
              : null,
            numShares > position.shares && React.createElement("span", { className: "text-down" }, " — exceeds your holding"))),
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, isCryptoPos ? "Sell price per coin (" + costCcy + ")" : "Sell price per share"),
          React.createElement("div", { className: "input-prefix-wrap" },
            React.createElement("span", { className: "prefix" }, ccy),
            React.createElement("input", {
              type: "text", inputMode: "decimal",
              autoComplete: "off", autoCorrect: "off", spellCheck: false,
              placeholder: seeded != null && isFinite(seeded) ? PBCore.priceInputValue(seeded) : '0.00',
              value: sellPrice, onChange: e => setSellPrice(cleanAmountInput(e.target.value))
            })),
          amountHint(sellPrice, setSellPrice)),
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, "Sale date"),
          React.createElement("input", {
            type: "date", value: sellDate, max: todayISO,
            onChange: e => setSellDate(e.target.value)
          }),
          dateOk ? null : React.createElement("div", { className: "form-help text-down" }, "The sale date can't be in the future.")),
        React.createElement("div", { className: "form-group" },
          React.createElement("label", { className: "form-label" }, "Notes (optional)"),
          React.createElement("input", {
            type: "text", maxLength: "200", placeholder: "e.g. Trimmed after earnings",
            value: notes, onChange: e => setNotes(e.target.value)
          })),
        pnl != null && React.createElement("div", {
          className: `card ${pnl >= 0 ? 'sell-pnl-up' : 'sell-pnl-down'}`,
          style: { padding: '10px 14px', textAlign: 'center' }
        },
          React.createElement("div", { className: "text-xs text-dim" }, "Estimated P/L"),
          React.createElement("div", { className: `mono font-semibold ${pnl >= 0 ? 'text-up' : 'text-down'}`, style: { fontSize: 18 } },
            (pnl >= 0 ? '+' : '\u2212') + fmtUnitPrice(Math.abs(pnl), costCcy))),
        React.createElement("div", { className: "form-actions" },
          React.createElement("button", { className: "btn btn-secondary", onClick: onClose }, "Cancel"),
          React.createElement("button", {
            className: "btn btn-danger", onClick: submit, disabled: !valid
          }, "Record sale")))));
}
function PositionModal(_ref12) {
  const { Icon, useBodyScrollLock, TickerSearch, MarketPicker } = window.PBApp;
  const DATA = window.PB_DATA; // data.js loads after this bucket - read at render time
  let {
    editId,
    existing,
    positions,
    fxRates,
    defaultMarket,
    displayCurrency,
    sectorWeights,
    transactions,
    contributions,
    onClose,
    onSave
  } = _ref12;
  const isEdit = !!editId;
  const [ticker, setTicker] = useState(existing?.ticker || '');
  const [market, setMarket] = useState(existing?.market || defaultMarket || 'US');
  const [shares, setShares] = useState(existing?.shares ? PBCore.fmtQty(existing.shares) : '');
  const [costBasis, setCostBasis] = useState(existing?.costBasis?.toString() || '');
  const isCrypto = market === 'CRYPTO';
  // Crypto trades globally in USD but people buy it in fiat (often ZAR here). Let
  // the holder record what they actually paid: choose the cost currency and enter
  // either a price per coin or the total they spent. costCurrency defaults to the
  // user's display currency so a ZAR user gets ZAR without extra taps; absent /
  // USD it behaves exactly like a normal USD-priced holding.
  // EDIT starts from the holding's ACTUAL cost currency. A USD-bought coin stores
  // no costCurrency, so falling through to displayCurrency opened the form on ZAR
  // and a notes-only save relabelled a $60,000 cost as R60,000.
  const [costCurrency, setCostCurrency] = useState(existing ? positionCostCcy(existing) : (displayCurrency || 'USD'));
  const [costMode, setCostMode] = useState(isEdit ? 'perUnit' : 'total'); // crypto only
  const [totalSpent, setTotalSpent] = useState(
    existing && existing.costCurrency && existing.shares
      ? String(parseFloat((existing.shares * existing.costBasis).toFixed(2)))
      : '');
  const [notes, setNotes] = useState(existing?.notes || '');
  const todayISO = PBCore.localDateKey();
  const [purchaseDate, setPurchaseDate] = useState(existing?.purchaseDate || todayISO);
  const [verifying, setVerifying] = useState(false);
  const [tickerError, setTickerError] = useState('');
  // Set when the live feed couldn't confirm the symbol. The failed verify used to
  // be a dead end — the holder can know a listing is real and correct (a new ETF,
  // a market the feed lags on, a proxy outage) and had no way past it — so it now
  // offers to save the position exactly as entered instead of refusing it.
  const [canForce, setCanForce] = useState(false);
  const [formError, setFormError] = useState('');       // why Save did nothing, beside the button
  const [fromSales, setFromSales] = useState(null);     // paid for from an earlier sale?
  // Where it lands in the allocation chart: null = worked out by the app, else the user's rows.
  const nameOf = (t, m) => (existing && existing.ticker === t && existing.name) || resolveTickerName(t, m, PBStore.getPrices()[priceKey(m, t)]);
  const savedChoice = () => existing ? savedSectors(existing.ticker, existing.market, nameOf(existing.ticker, existing.market), sectorWeights) : null;
  const [sectors, setSectors] = useState(savedChoice);
  // Holds the pending edit while the user confirms it: { changes, payload,
  // verifiedQuote }. null when no confirmation is in flight.
  const [confirmEdit, setConfirmEdit] = useState(null);
  const panelRef = useRef(null);
  useSwipeDownToClose(panelRef, onClose);
  useBodyScrollLock();
  // Trim float noise off a share count so "10" doesn't read back as "10.0000".
  const fmtShares = v => String(parseFloat(Number(v || 0).toFixed(6)));
  // For an edit, list exactly which fields changed (old → new) so the user can
  // see and confirm what they're about to save.
  const diffChanges = (payload) => {
    if (!existing) return [];
    const ex = existing;
    const out = [];
    const exTicker = String(ex.ticker || '').toUpperCase();
    if (payload.ticker !== exTicker) out.push({ label: 'Ticker', from: exTicker || '—', to: payload.ticker });
    if (payload.market !== ex.market) out.push({ label: 'Market', from: ex.market || '—', to: payload.market });
    if (Math.abs(Number(payload.shares) - Number(ex.shares)) > 1e-10) out.push({ label: 'Shares', from: fmtShares(ex.shares), to: fmtShares(payload.shares) });
    const exCcySym = CURRENCY_SYMBOLS[positionCostCcy(ex)] || ccy;
    if (Number(payload.costBasis) !== Number(ex.costBasis)) out.push({ label: 'Avg price', from: exCcySym + PBCore.fmtPrice(Number(ex.costBasis || 0)), to: ccy + PBCore.fmtPrice(Number(payload.costBasis)) });
    if ((payload.costCurrency || null) !== (ex.costCurrency || null)) out.push({ label: 'Cost currency', from: positionCostCcy(ex), to: payload.costCurrency || marketCurrency(payload.market) });
    if ((payload.purchaseDate || '') !== (ex.purchaseDate || '')) out.push({ label: 'Purchase date', from: ex.purchaseDate || '—', to: payload.purchaseDate || '—' });
    const say = ws => !ws ? 'Automatic' : ws.length === 1 ? ws[0].sector : ws.map(w => `${w.sector} ${w.weight}%`).join(', ');
    const was = say(cleanSectorSplit(savedChoice()));
    if (was !== say(payload.sectorWeights)) out.push({ label: 'Sector', from: was, to: say(payload.sectorWeights) });
    if ((payload.notes || '') !== (ex.notes || '')) out.push({ label: 'Notes', from: ex.notes || '—', to: payload.notes || '—' });
    return out;
  };
  // The currency the cost basis is entered/stored in: the chosen fiat for crypto,
  // otherwise the market's native currency. Drives the input prefix and storage.
  const costCcyCode = isCrypto ? costCurrency : marketCurrency(market);
  // Per-unit cost: crypto in "total" mode derives it from total ÷ amount, so the
  // user can just type what they spent. Everything else is a direct per-share price.
  const perUnitCost = (isCrypto && costMode === 'total')
    ? ((parseDecimal(shares) > 0) ? parseDecimal(totalSpent) / parseDecimal(shares) : NaN)
    : parseDecimal(costBasis);
  const buyTotal = parseDecimal(shares) * perUnitCost || 0;
  const saleCash = isEdit ? 0 : PBCore.saleCashFor({ transactions, contributions, rates: fxRates?.rates || null, market, ccy: costCcyCode, day: purchaseDate || todayISO });
  const asksCash = PBCore.saleCashAsks(saleCash, buyTotal);
  const needsCashAnswer = asksCash && fromSales == null;
  const submit = async (opts) => {
    const force = !!(opts && opts.force);
    if (!ticker.trim()) { setFormError('Choose a stock, fund or coin first.'); return; }
    const s = parseDecimal(shares);
    const c = perUnitCost;
    if (!isFinite(s) || s <= 0) { setFormError(isCrypto ? 'Enter how many coins you hold.' : 'Enter how many shares you hold.'); return; }
    if (!isFinite(c) || c <= 0) {
      setFormError(!isCrypto ? 'Enter what you paid per share. It has to be more than 0.'
        : costMode === 'total' ? 'Enter the total you paid. It has to be more than 0.' : 'Enter what you paid per coin. It has to be more than 0.');
      return;
    }
    if (needsCashAnswer) { setFormError('Choose where the money for this buy came from.'); return; }
    setFormError('');
    if (purchaseDate && purchaseDate > todayISO) {
      setFormError('The purchase date can\'t be in the future.');
      return;
    }
    // Verify against the live feed for a new position, and for an edit whenever
    // the ticker or market changed — so re-pointing a holding to a corrected
    // listing is validated, while a pure shares/cost/date edit stays offline.
    const listingChanged = isEdit && existing &&
      (ticker.trim().toUpperCase() !== String(existing.ticker || '').toUpperCase() || market !== existing.market);
    let verifiedQuote = null;
    if ((!isEdit || listingChanged) && !force) {
      setVerifying(true);
      setTickerError('');
      verifiedQuote = await fetchQuote(ticker.trim(), market);
      setVerifying(false);
      if (!verifiedQuote) {
        // Not a refusal — a warning with a way through. The user decides.
        setTickerError(`We couldn't find a live price for "${ticker.trim().toUpperCase()}" on ${market}. Check the symbol — or add it anyway if you know it's right.`);
        setCanForce(true);
        return;
      }
    }
    // Pass the quote we just fetched up so the feed can seed it instantly — the
    // dashboard pie/line then update the moment the position is added.
    const payload = {
      ticker: (!isEdit || listingChanged) ? PBCore.usClassTicker(ticker.trim().toUpperCase(), market) : ticker.trim().toUpperCase(),
      market, shares: s, costBasis: c, notes,
      purchaseDate: purchaseDate || null,
      sectorWeights: sectorsToSave(ticker.trim().toUpperCase(), market, nameOf(ticker.trim().toUpperCase(), market), sectors),
      // Only persist a cost currency when it genuinely differs from the market's
      // native one (crypto bought in ZAR) — keeps every normal holding untouched.
      costCurrency: (isCrypto && costCcyCode !== marketCurrency(market)) ? costCcyCode : undefined,
      // Re-pointed to a different listing: drop the old company name (it was
      // spread forward and kept labelling the new ticker with the wrong company).
      ...(listingChanged ? { name: null } : {}),
      ...(asksCash ? { fromSales } : {})
    };
    // Editing an existing holding: confirm the change first and show exactly
    // what's changing (field: old → new) so an accidental edit can't slip
    // through. A brand-new position saves straight away.
    if (isEdit) {
      const changes = diffChanges(payload);
      if (changes.length === 0) { onClose(); return; }
      // Re-pointed at a listing already held: say that the two become one, and show
      // the result, worked out by the same function that saves it.
      const combined = listingChanged
        ? PBCore.applyPositionEdit(positions || [], editId, payload, { fxRates, today: todayISO, historicalFx: null }).merged : null;
      // The holding already there keeps its own sectors and purchase date.
      const kept = ['Sector', 'Purchase date'];
      setConfirmEdit({ changes: combined ? changes.filter(c => kept.indexOf(c.label) < 0) : changes, payload, verifiedQuote, combined });
      return;
    }
    onSave(payload, verifiedQuote);
  };
  const ccy = isCrypto ? (CURRENCY_SYMBOLS[costCurrency] || '$') : (MARKET_CURRENCY[market] || MARKET_CURRENCY.US).sym;
  return React.createElement(React.Fragment, null, React.createElement("div", {
    className: "modal"
  }, React.createElement("div", {
    className: "modal-backdrop",
    onClick: onClose
  }), React.createElement("div", {
    className: "modal-panel",
    ref: panelRef,
    style: {
      maxWidth: 520
    }
  }, React.createElement("div", {
    className: "modal-handle"
  }), React.createElement("div", {
    className: "modal-header"
  }, React.createElement("div", null, React.createElement("div", {
    className: "modal-title"
  }, isEdit ? 'Edit position' : 'Add position'), React.createElement("div", {
    className: "modal-subtitle"
  }, "Stored locally on this device")), React.createElement("button", {
    className: "modal-close",
    onClick: onClose,
    "aria-label": "Close"
  }, React.createElement(Icon, {
    name: "x"
  }))), React.createElement("div", {
    className: "modal-body"
  }, React.createElement("div", {
    className: "form-group"
  }, React.createElement("label", {
    className: "form-label"
  }, "Market"), React.createElement(MarketPicker, {
    value: market,
    onChange: v => { setMarket(v); setTickerError(''); setCanForce(false); }
  })), React.createElement("div", {
    className: "form-group"
  }, React.createElement("label", {
    className: "form-label"
  }, "Ticker"), React.createElement(TickerSearch, {
    value: ticker,
    onChange: v => { setTicker(v); setTickerError(''); setCanForce(false); },
    market: market,
    onMarketChange: m2 => { setMarket(m2); setTickerError(''); setCanForce(false); }
  }), tickerError ? React.createElement("div", { className: "verify-error" }, tickerError) : null,
    canForce ? React.createElement("div", { className: "verify-force" },
      React.createElement("button", {
        className: "btn btn-ghost btn-xs import-force",
        onClick: () => submit({ force: true }),
        disabled: verifying
      }, "Add anyway"),
      React.createElement("span", { className: "form-help" },
        "Saves ", ticker.trim().toUpperCase() || 'this holding', " on ", market,
        " exactly as entered. It'll price on the next refresh if the symbol is right.")) : null,
    isEdit ? React.createElement("div", { className: "form-help" },
      "Change the ticker or market to re-point this holding to the correct live listing (e.g. if it was imported or added incorrectly). Your shares, cost and date stay as below.") : null), React.createElement("div", {
    className: "form-group"
  }, React.createElement("label", {
    className: "form-label"
  }, "Sector"), React.createElement(SectorField, {
    ticker: ticker.trim().toUpperCase(), market, value: sectors, onChange: setSectors, brief: true,
    name: nameOf(ticker.trim().toUpperCase(), market)
  })), React.createElement("div", {
    className: "form-group"
  }, React.createElement("label", {
    className: "form-label"
  }, isCrypto ? "Amount" : "Shares"), React.createElement("input", {
    type: "text",
    inputMode: "decimal",
    autoComplete: "off",
    autoCorrect: "off",
    spellCheck: false,
    placeholder: isCrypto ? "0.5" : "10",
    value: shares,
    onChange: e => setShares(cleanAmountInput(e.target.value))
  }), amountHint(shares, setShares), isCrypto ? React.createElement("div", { className: "form-help" },
      "Number of coins or tokens you hold — fractional amounts are fine.") : null),
  isCrypto ? React.createElement("div", {
    className: "form-group"
  }, React.createElement("label", { className: "form-label" }, "Cost"),
    React.createElement("div", { className: "crypto-cost-controls" },
      React.createElement("select", {
        className: "import-field-select crypto-cost-ccy",
        value: costCurrency,
        onChange: e => setCostCurrency(e.target.value),
        "aria-label": "Cost currency"
      }, DISPLAY_CURRENCIES.map(d => React.createElement("option", { key: d.code, value: d.code }, d.code + " (" + d.sym + ")"))),
      React.createElement("div", { className: "seg-toggle crypto-cost-mode" },
        React.createElement("button", {
          type: "button", className: "seg-opt" + (costMode === 'total' ? " active" : ""),
          onClick: () => setCostMode('total')
        }, "Total spent"),
        React.createElement("button", {
          type: "button", className: "seg-opt" + (costMode === 'perUnit' ? " active" : ""),
          onClick: () => setCostMode('perUnit')
        }, "Price per coin"))),
    React.createElement("div", { className: "input-prefix-wrap" },
      React.createElement("span", { className: "prefix" }, ccy),
      React.createElement("input", {
        type: "text", inputMode: "decimal", autoComplete: "off", autoCorrect: "off", spellCheck: false,
        placeholder: "0.00",
        value: costMode === 'total' ? totalSpent : costBasis,
        onChange: e => (costMode === 'total' ? setTotalSpent : setCostBasis)(cleanAmountInput(e.target.value))
      })),
    amountHint(costMode === 'total' ? totalSpent : costBasis, costMode === 'total' ? setTotalSpent : setCostBasis),
    React.createElement("div", { className: "form-help" },
      costMode === 'total'
        ? (isFinite(perUnitCost) && perUnitCost > 0
            ? "≈ " + ccy + perUnitCost.toLocaleString('en-US', { maximumFractionDigits: 8 }) + " per coin"
            : "Total you paid in " + costCurrency + " — we'll work out the per-coin cost.")
        : (parseDecimal(shares) > 0 && isFinite(perUnitCost) && perUnitCost > 0
            ? "Total ≈ " + ccy + (perUnitCost * parseDecimal(shares)).toLocaleString('en-US', { maximumFractionDigits: 2 })
            : "Price per coin you paid, in " + costCurrency + ".")),
    costCurrency !== 'USD' ? React.createElement("div", { className: "form-help" },
      "Priced live in USD and converted to " + costCurrency + " — your " + costCurrency + " cost is kept as-is.") : null)
  : React.createElement("div", {
    className: "form-group"
  }, React.createElement("label", {
    className: "form-label"
  }, "Purchase price per share"), React.createElement("div", {
    className: "input-prefix-wrap"
  }, React.createElement("span", {
    className: "prefix"
  }, ccy), React.createElement("input", {
    type: "text",
    inputMode: "decimal",
    autoComplete: "off",
    autoCorrect: "off",
    spellCheck: false,
    placeholder: "0.00",
    value: costBasis,
    onChange: e => setCostBasis(cleanAmountInput(e.target.value))
  })), amountHint(costBasis, setCostBasis), React.createElement("div", {
    className: "form-help"
  }, "What you paid per share (your average if you bought in tranches).")), React.createElement("div", {
    className: "form-group"
  }, React.createElement("label", {
    className: "form-label"
  }, "Purchase date"), React.createElement("input", {
    type: "date",
    value: purchaseDate,
    max: todayISO,
    onChange: e => setPurchaseDate(e.target.value)
  }), React.createElement("div", {
    className: "form-help"
  }, "Used to price FX gain/loss against the rate on the day you bought.")), React.createElement("div", {
    className: "form-group"
  }, React.createElement("label", {
    className: "form-label"
  }, "Notes (optional)"), React.createElement("textarea", {
    maxLength: "200",
    placeholder: "e.g. TFSA, held since Oct 2024",
    value: notes,
    onChange: e => setNotes(e.target.value)
  })), asksCash ? React.createElement(SaleCashChoice, {
    cash: saleCash, amount: buyTotal, ccy: costCcyCode, tfsa: market === 'TFSA', value: fromSales, onChange: setFromSales
  }) : null, formError ? React.createElement("div", { className: "verify-error", role: "alert" }, formError) : null, React.createElement("div", {
    className: "form-actions"
  }, React.createElement("button", {
    className: "btn btn-secondary",
    onClick: onClose
  }, "Cancel"), React.createElement("button", {
    className: "btn btn-primary",
    onClick: () => submit(),
    disabled: verifying
  }, verifying ? busyLabel('Verifying…') : isEdit ? 'Save changes' : 'Add position'))))),
    confirmEdit ? ReactDOM.createPortal(
      React.createElement("div", { className: "import-confirm import-confirm-elevated" },
        React.createElement("div", { className: "import-confirm-card", style: { maxWidth: 400 } },
          React.createElement("div", { className: "import-confirm-title" }, "Save these changes?"),
          React.createElement("div", { className: "import-confirm-body" },
            "You're editing ",
            React.createElement("strong", null, existing && existing.ticker ? String(existing.ticker).toUpperCase() : "this holding"),
            ". Confirm what's changing:"),
          React.createElement("div", { className: "edit-confirm-diff" },
            confirmEdit.changes.map((ch, i) => React.createElement("div", { key: i, className: "edit-diff-row" },
              React.createElement("div", { className: "edit-diff-label" }, ch.label),
              React.createElement("div", { className: "edit-diff-vals" },
                React.createElement("span", { className: "edit-diff-from" }, ch.from),
                React.createElement(Icon, { name: "chevron", size: 13, className: "edit-diff-arrow" }),
                React.createElement("span", { className: "edit-diff-to" }, ch.to))))),
          confirmEdit.combined ? React.createElement("div", { className: "import-confirm-body edit-combine-note" },
            "You already hold ", React.createElement("strong", null, confirmEdit.combined.ticker), ". Saving combines both into one holding: ",
            React.createElement("strong", null, fmtShares(confirmEdit.combined.shares)), " at an average of ",
            React.createElement("strong", null, (CURRENCY_SYMBOLS[positionCostCcy(confirmEdit.combined)] || ccy) + PBCore.fmtPrice(confirmEdit.combined.costBasis)), ".") : null,
          React.createElement("div", { className: "import-confirm-actions" },
            React.createElement("button", { className: "btn btn-secondary", onClick: () => setConfirmEdit(null) }, "Keep editing"),
            React.createElement("button", {
              className: "btn btn-primary",
              onClick: () => { const ce = confirmEdit; setConfirmEdit(null); onSave(ce.payload, ce.verifiedQuote); }
            }, confirmEdit.combined ? "Combine holdings" : "Save changes")))),
      document.body) : null);
}

  window.PBModals = window.PBModals || {};
  window.PBModals.SectorAllocationModal = SectorAllocationModal;
  window.PBModals.SectorDetailModal = SectorDetailModal;
  window.PBModals.ContributionModal = ContributionModal;
  window.PBModals.ContributionImportModal = ContributionImportModal;
  window.PBModals.DetailModal = DetailModal;
  window.PBModals.SettingsModal = SettingsModal;
  window.PBModals.AlertsModal = AlertsModal;
  window.PBModals.ImportModal = ImportModal;
  window.PBModals.BuyModal = BuyModal;
  window.PBModals.useSwipeDownToClose = useSwipeDownToClose; // pb-views' Sheet
  window.PBModals.SellModal = SellModal;
  window.PBModals.PositionModal = PositionModal;
})();
