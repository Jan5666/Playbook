// "Hide values" (the eye on the Dashboard) must hide what you own everywhere it is
// shown, not only in the totals. Every holding row, the stock card's "Your position",
// the deposit and trade histories, the TFSA room and the allocation popup used to print
// the amounts in full. This renders the REAL HoldingRow in a vm (the day-display.test.mjs
// technique) and guards the other screens in source.
//   node backend/test/hide-values.test.mjs
import assert from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import PBCore from '../../pb-core.js';

const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const views = read('pb-views.js'), modals = read('pb-modals.js'), css = read('styles.css');

const el = (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(Infinity).filter(k => k != null && k !== false) });
const text = n => typeof n === 'object' && n ? n.kids.map(text).join('') : String(n);
const all = (n, out = []) => { if (n && typeof n === 'object') { out.push(n); n.kids.forEach(k => all(k, out)); } return out; };
const byClass = (n, c) => all(n).filter(x => String(x.props.className || '').split(/\s+/).includes(c));

function slice(src, start, end) {
  const a = src.indexOf(start); assert.ok(a >= 0, 'found: ' + start);
  const b = src.indexOf(end, a); assert.ok(b >= 0, 'end of: ' + start);
  return src.slice(a, b + end.length);
}

function row(valueHidden) {
  const ctx = {
    React: { createElement: el, Fragment: 'F', memo: f => f }, useState: v => [v, () => {}],
    window: { PBApp: { positionDisplayName: p => p.ticker, fmtCcy: v => 'R' + Number(v).toFixed(2), Icon: 'Icon' } },
    quoteSessionState: () => 'live', isUnitTrustId: () => false, LogoMark: 'LogoMark',
    valuePositionInCostCcy: PBCore.valuePositionInCostCcy, convertCcy: PBCore.convertCcy
  };
  vm.createContext(ctx);
  vm.runInContext(slice(views, 'const HoldingRow = React.memo(function HoldingRow(_refHR) {', '\n});\n') + '\nglobalThis.R = HoldingRow;', ctx);
  return ctx.R({ position: { id: 'a', ticker: 'NPN', market: 'JSE', shares: 10, costBasis: 80 }, market: 'JSE',
    quote: { price: 100, changePct: 1.5 }, valueHidden, onOpenDetail() {} });
}

test('a holding row hides its value and profit, and keeps the percentages', () => {
  const r = row(true);
  const hidden = byClass(r, 'val-blur').map(text);
  assert.equal(hidden.length, 2, hidden.join(' | '));
  assert.match(hidden[0], /1000\.00/); assert.match(hidden[1], /200\.00/);
  assert.match(text(byClass(r, 'holding-gl-pct')[0]), /25\.00%/);
  assert.match(text(byClass(r, 'holding-day')[0]), /1\.50%/);
});

test('nothing is hidden when the setting is off', () => {
  assert.equal(byClass(row(false), 'val-blur').length, 0);
});

test('every list that draws a HoldingRow passes the setting', () => {
  const uses = views.split('React.createElement(HoldingRow, {').slice(1);
  assert.ok(uses.length >= 2, 'Holdings and TFSA');
  for (const u of uses) assert.match(u.slice(0, u.indexOf('})')), /valueHidden: valueHidden/);
});

test('the other screens that show what you own read the setting', () => {
  for (const name of ['function TFSAContributions(', 'function SectorHoldingsPopup(']) {
    assert.match(slice(views, name, '\n}\n'), /PBStore\.useSetting\('valueHidden'\)/, name);
  }
  const pos = slice(modals, '"Your position")', '\n    })(),');
  for (const amount of ['PBCore.fmtQty(pos.shares)', 'fmtCcy(purchaseValue, posCcy)', 'fmtCcy(currentValue, posCcy)', 'fmtCcySigned(pl, posCcy)']) {
    assert.ok(pos.includes('hid(' + amount + ')'), amount);
  }
  // Deposit and trade history: no amount cell without the hidden variant.
  const cells = views.match(/className: `transaction-amount [^,]*?\}`[^}]*/g) || [];
  assert.equal(cells.length, 2);
  for (const c of cells) assert.match(c, /valueHidden/);
});

test('each hidden figure has a blur in the stylesheet', () => {
  for (const c of ['holding-value', 'holding-gl-amt', 'transaction-amount', 'tfsa-dep-amount', 'sh-row-val']) {
    assert.ok(css.includes('.' + c + '.val-blur'), c);
  }
});
