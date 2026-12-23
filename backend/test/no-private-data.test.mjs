// The repo is public, and what is committed once stays in its history. Real details of a
// person or an account must never get in: this looks for the kinds that did get in once.
// Run: node backend/test/no-private-data.test.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
let failed = 0;
const ok = (name, found) => {
  if (found.length) failed++;
  console.log(`  ${found.length ? 'FAIL' : 'ok  '} ${name}${found.length ? ' - ' + found.slice(0, 5).join('; ') : ''}`);
};

const files = execFileSync('git', ['-C', ROOT, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  .split('\0').filter(f => f && !/^\.claude\/skills\/|node_modules\//.test(f));
const texts = files.filter(f => /\.(js|mjs|cjs|md|html|css|json|yml|toml|txt)$/.test(f)).map(f => {
  try { return [f, readFileSync(ROOT + f, 'utf8')]; } catch { return [f, '']; }
});
// Every match of `re` that `fine` does not clear, as "file: match".
const hits = (re, fine = () => false) => texts.flatMap(([f, t]) =>
  [...t.matchAll(re)].map(m => m[0]).filter(m => !fine(m)).map(m => `${f}: ${m}`));

const invented = hits(/\bEE\d{5,}(?:-\d+)?/g, m => /^EE100001(-2000002)?$/.test(m));
ok('no Easy Equities account number (samples use EE100001-2000002)', invented);
ok('no invoice number from a real confirmation', hits(/INVOICE NUMBER:? *#\d+/g, m => /#10000000\d$/.test(m)));
ok('no email address of a real person', hits(/[\w.+-]+@(?:gmail|googlemail|icloud|me|outlook|hotmail|live|yahoo|proton(?:mail)?|webmail|mweb)\.[a-z.]{2,}/gi));
ok('no user folder from a real computer (write Users/me)', hits(/\bUsers[\\/]+[A-Za-z][\w.-]*/g, m => /[\\/](me|you|name|username|runner|Public)$/i.test(m)));
ok('no screenshot, statement or export (only logos/ and brand/ hold pictures)',
  files.filter(f => /\.(png|jpe?g|webp|gif|heic|pdf|xlsx?|csv|zip)$/i.test(f) && !/^(logos|brand)\//.test(f)));

console.log(failed ? `\n${failed} FAILED` : '\nAll passed');
process.exit(failed ? 1 : 0);
