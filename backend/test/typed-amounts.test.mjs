// Typed amounts (BUG_REPORT #1, 2026-12-22): "1,234.56" was saved as 1.23456.
//   node backend/test/typed-amounts.test.mjs
// Every field ran its text through a sanitizer that turned commas into dots on each
// keystroke, so PBCore.parseDecimal (which reads it correctly) never saw the comma.
import { readFileSync } from 'node:fs';
import PBCore from '../../pb-core.js';
const { cleanAmountInput, amountInputHint, parseDecimal, normalizeBacktestPlan } = PBCore;

let failures = 0;
const ok = (n, c, got) => { console.log(`${c ? '  ok  ' : ' FAIL '} ${n}${c ? '' : '  — got ' + JSON.stringify(got)}`); if (!c) failures++; };
// Type it a character at a time, the way a controlled input does.
const type = (s) => [...s].reduce((v, ch) => cleanAmountInput(v + ch), '');
const read = (s) => parseDecimal(type(s));

for (const [typed, want] of [['1,234.56', 1234.56], ['1,500', 1500], ['12,345,678.9', 12345678.9], ['1 500', 1500], ['12 352,80', 12352.8],
  ['1.234,56', 1234.56], ['400,50', 400.5], ['0,125', 0.125], ['1,2308', 1.2308], ['0.00008', 0.00008], [',5', 0.5], ['.5', 0.5], ['1500', 1500], ['1..5', 1.5], ['R1,234.50', 1234.5], ['-5', 5]])
  ok(`"${typed}" is ${want}`, read(typed) === want, read(typed));
ok('letters alone type nothing', type('abc') === '' && Number.isNaN(read('abc')));
ok('null/undefined -> empty', cleanAmountInput(null) === '' && cleanAmountInput(undefined) === '');

// The hint: only where a reader could take the number another way.
const h = (s) => amountInputHint(type(s));
ok('"1,500" says 1500 and offers 1.500', h('1,500').value === 1500 && h('1,500').alt === '1.500', h('1,500'));
ok('...and the offer reads as a decimal, with no further hint', parseDecimal(h('1,500').alt) === 1.5 && amountInputHint(h('1,500').alt) === null);
ok('"1,528" (three-decimal shares on a comma keypad) offers 1.528', h('1,528').alt === '1.528');
ok('"1.2.3" shows what it was read as', h('1.2.3') && h('1.2.3').value === 1.2 && h('1.2.3').alt === null, h('1.2.3'));
for (const s of ['', '1', '1,', '1,2', '400,50', '0,125', '1,234.56', '1,234,567', '1.234,56', '1500.25', '1 500'])
  ok(`no hint for "${s}"`, h(s) === null, h(s));

// The Calculator plan goes through the same parser.
ok('calculator: 1,000 a month is 1000', normalizeBacktestPlan({ amount: type('1,000'), startMonth: '2020-01' }, 'JSE').amount === 1000);

// Source guards: amounts keep their commas; only the % boxes use the old sanitizer.
const src = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const modals = src('pb-modals.js'), views = src('pb-views.js');
const uses = (s) => (s.match(/sanitizeDecimalInput\(/g) || []).length;
ok('pb-modals: only the sell % box sanitizes', uses(modals) === 1 && /applyPctInput\(sanitizeDecimalInput\(/.test(modals), uses(modals));
ok('pb-views: only the calculator % fields sanitize', uses(views) === 1, uses(views));
ok('every amount box has its hint', (modals.match(/amountHint\(/g) || []).length === (modals.match(/cleanAmountInput\(e/g) || []).length + 2 /* the two Luno review boxes */
  && (views.match(/createElement\(AmountHint/g) || []).length === (views.match(/cleanAmountInput\(e/g) || []).length,
  [(modals.match(/amountHint\(/g) || []).length, (modals.match(/cleanAmountInput\(e/g) || []).length]);
ok('landed dollars are parsed, not passed on as text', /parseDecimal\(usdLanded\)/.test(modals));

console.log(failures ? `\n${failures} test(s) failed` : '\nAll typed-amount tests passed');
process.exit(failures ? 1 : 0);
