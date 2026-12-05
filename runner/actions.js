// Personal actions: the server side of a feature the person adds to their OpenForeman, kept in
// BRIEF_HOME/actions/<name>.js (so never touched by an update). Each file exports:
//   module.exports = { label: 'Close the ticket', async run(ctx, input) { … return { … }; } };
// A view or a card calls it with ctx.act('<name>', { … }) → POST /api/act/<name>. No model is launched here.
// ctx gives: ctx.sh(cmd, args), ctx.fetch, ctx.log(text), ctx.data(reflex) (latest data of a reflex),
// ctx.addTask({ title, prompt, urgency }) (creates a task; the person launches the agent), ctx.notify({ title, body }).
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const C = require('./config');
const { t } = require('./i18n');

const DIR = path.join(C.HOME, 'actions');
const LOG = path.join(C.DATA, 'actions.log');
const safe = (n) => /^[a-z0-9][a-z0-9_-]{0,40}$/i.test(n);
const log = (name, text) => { try { fs.appendFileSync(LOG, `${new Date().toISOString()} ${name} ${text}\n`); } catch {} };
const sh = (cmd, args = [], opts = {}) => new Promise((ok, ko) => execFile(cmd, args, { timeout: 60000, maxBuffer: 8e6, ...opts }, (e, so, se) => (e ? ko(new Error((se || e.message).slice(0, 300))) : ok(so))));
function list() { let files = []; try { files = fs.readdirSync(DIR).filter((f) => f.endsWith('.js')); } catch {} return files.map((f) => f.slice(0, -3)).filter(safe); }
async function run(name, input, hooks) {
  if (!list().includes(name)) throw new Error(t('Unknown action: {name}', { name }));
  const file = path.join(DIR, name + '.js'); delete require.cache[require.resolve(file)]; // reloaded at every call: can be edited without restarting
  const m = require(file); if (!m || typeof m.run !== 'function') throw new Error('no run function');
  try { const r = await m.run({ sh, fetch, log: (text) => log(name, text), data: (n) => (require('./reflexes').data(n) || {}).data, addTask: hooks.addTask, notify: hooks.notify }, input || {});
    log(name, 'ok'); return r === undefined ? { ok: true } : r; }
  catch (e) { log(name, 'failure: ' + e.message); throw e; }
}
module.exports = { list, run, safe };
