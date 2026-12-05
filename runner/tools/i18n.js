#!/usr/bin/env node
// Translation helper (see ../i18n.js).
//   node runner/tools/i18n.js keys            every English string the code shows, as a JSON array
//   node runner/tools/i18n.js missing <lang>  strings with no translation yet in <lang> (core + ~/.openforeman/locales)
//   node runner/tools/i18n.js check           fails if a shipped language (fr, de, pt) misses a string, drops a {placeholder},
//                                             or if a t() call cannot be read (template literal with ${…})
//   node runner/tools/i18n.js ensure          translate now what is missing for the person's language (same as at startup)
'use strict';
const fs = require('fs');
const path = require('path');
const I = require('../i18n');
const [cmd, arg] = process.argv.slice(2);
const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join();

(async () => {
  if (cmd === 'keys') return console.log(JSON.stringify(I.keys().keys, null, 1));
  if (cmd === 'missing') return console.log(JSON.stringify(I.missing(arg || I.base), null, 1));
  if (cmd === 'ensure') return console.log(JSON.stringify(await I.ensure()));
  if (cmd === 'check') {
    const { keys, bad } = I.keys(); let errs = bad.map((b) => `unreadable t() call: ${b}`);
    for (const l of I.BUILTIN.filter((x) => x !== 'en')) {
      const f = path.join(__dirname, '..', 'locales', l + '.json'); let d = {};
      try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { errs.push(`${l}.json: ${e.message}`); continue; }
      const miss = keys.filter((k) => !d[k]); if (miss.length) errs.push(`${l}: ${miss.length} missing, e.g. ${JSON.stringify(miss.slice(0, 5))}`);
      for (const k of keys) if (d[k] && vars(k) !== vars(d[k])) errs.push(`${l}: placeholders differ for ${JSON.stringify(k)}`);
      const extra = Object.keys(d).filter((k) => !keys.includes(k)); if (extra.length) console.log(`${l}: ${extra.length} unused (kept), e.g. ${JSON.stringify(extra.slice(0, 3))}`);
    }
    console.log(`${keys.length} strings`); if (errs.length) { console.error(errs.join('\n')); process.exit(1); } return console.log('ok');
  }
  console.error('Commands: keys | missing <lang> | check | ensure'); process.exit(1);
})();
