#!/usr/bin/env node
// Update of OpenForeman code from the main repository, without breaking what the person has adapted.
// Three layers (see CLAUDE.md at the root):
//   1. the core (this repository): shared, updated from the main repository;
//   2. BRIEF_HOME (~/.openforeman): everything that belongs to the person, never touched by an update;
//   3. their adaptations of the core: allowed, kept as local commits, and copied every night as a patch into
//      BRIEF_HOME/core/ (so into their backup repository) to be able to rebuild everything on another machine.
// No model first: `check` compares with the main repository; `apply` backs up, merges, then tries the server on a copy
// of the data. An agent is called (by server.js) only if the merge fails or the trial fails.
//   node update.js check     is there anything new?
//   node update.js apply     backup, merge, trial; rolls back if it breaks
//   node update.js smoke     trial only: does the server start with the person's data?
//   node update.js export    writes BRIEF_HOME/core/ (upstream.json, local.patch)
//   node update.js restore   new machine: puts the core adaptations back from BRIEF_HOME/core/
//   node update.js restart   restarts the service (launchd if it points at this repository; in a container, stop then restart by Docker)
// Settings in config.json: "update": { "enabled": true, "branch": "main", "checkMinutes": 60 }.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const C = require('./config');
const { t, tn, replyRule } = require('./i18n');

const ROOT = path.join(__dirname, '..');
const conf = { enabled: true, branch: 'main', checkMinutes: 60, ...(C.cfg.update || {}) };
const UP = `origin/${conf.branch}`;
const STATE = path.join(C.DATA, 'update.json');
const CORE = path.join(C.HOME, 'core');
// The launchd service: local.openforeman, or local.brief for an install made before the rename.
const LABEL = process.env.BRIEF_LABEL || (['local.openforeman', 'local.brief'].find((l) => { try { return fs.readFileSync(path.join(os.homedir(), 'Library', 'LaunchAgents', l + '.plist'), 'utf8').includes(path.join(__dirname, 'server.js')); } catch { return false; } }) || 'local.openforeman');
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(f + '.tmp', f); };
const sh = (cmd, args, opts = {}) => new Promise((ok, ko) => execFile(cmd, args, { timeout: 120000, maxBuffer: 64e6, ...opts, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...(opts.env || {}) } },
  (e, so, se) => (e ? ko(new Error(String(se || so || e.message).trim().slice(0, 600))) : ok(String(so)))));
const git = (...a) => sh('git', ['-C', ROOT, ...a]);
const lines = (s) => s.split('\n').filter(Boolean);
const origin = () => git('remote', 'get-url', 'origin').then((s) => s.trim(), () => '');
const ident = () => git('config', 'user.email').then(() => [], () => ['-c', 'user.name=OpenForeman', '-c', `user.email=${C.email || 'brief@localhost'}`]);

// ---------- is there anything new? (no model) ----------
async function check({ fetch = true } = {}) {
  const prev = readJSON(STATE, {}), out = { at: new Date().toISOString(), ok: true, behind: 0, ahead: 0, dirty: 0, incoming: [], last: prev.last || null };
  try {
    out.remote = await origin();
    if (!out.remote) { out.reason = t('No main repository set (git remote origin)'); writeJSON(STATE, out); return out; }
    if (fetch) await git('fetch', '-q', 'origin', conf.branch);
    out.head = (await git('rev-parse', '--short', 'HEAD')).trim();
    out.target = (await git('rev-parse', '--short', UP)).trim();
    out.behind = Number(await git('rev-list', '--count', `HEAD..${UP}`));
    out.ahead = Number(await git('rev-list', '--count', `${UP}..HEAD`));
    out.dirty = lines(await git('status', '--porcelain')).length;
    out.incoming = lines(await git('log', '--format=%s', '-n', '8', `HEAD..${UP}`));
  } catch (e) { out.ok = false; out.error = e.message; }
  out.isNew = !!out.behind && out.target !== prev.target; // notification only for a version not yet announced
  writeJSON(STATE, out); return out;
}

// ---------- the core adaptations, copied into BRIEF_HOME/core/ ----------
// local.patch = everything that differs from the main repository (local commits, modified or added files), relative to the
// `base` commit noted in upstream.json. Nothing is rewritten if nothing changed (no backup commit for nothing).
async function exportCore() {
  const remote = await origin(); if (!remote) return { ok: true, skipped: t('No main repository') };
  const base = (await git('merge-base', 'HEAD', UP).catch(() => '')).trim(); if (!base) return { ok: true, skipped: t('{ref} unknown (run check)', { ref: UP }) };
  const idx = path.join(os.tmpdir(), `brief-idx-${process.pid}`); // separate index: the person's own is not touched
  let patch = '';
  try { const env = { GIT_INDEX_FILE: idx }; await sh('git', ['-C', ROOT, 'read-tree', 'HEAD'], { env }); await sh('git', ['-C', ROOT, 'add', '-A'], { env });
    patch = await sh('git', ['-C', ROOT, 'diff', '--binary', '--cached', base], { env }); } finally { fs.rmSync(idx, { force: true }); }
  fs.mkdirSync(CORE, { recursive: true });
  const put = (f, text) => { const p = path.join(CORE, f); let old = null; try { old = fs.readFileSync(p, 'utf8'); } catch {} if (old !== text) fs.writeFileSync(p, text); };
  put('upstream.json', JSON.stringify({ remote, branch: conf.branch, base }, null, 1) + '\n');
  if (patch.trim()) put('local.patch', patch); else fs.rmSync(path.join(CORE, 'local.patch'), { force: true });
  const notes = path.join(CORE, 'ADAPTATIONS.md');
  if (!fs.existsSync(notes)) fs.writeFileSync(notes, '# My adaptations of OpenForeman core\n\nOne line per adaptation: the date, what changed, and above all why. The update agent uses it to\nkeep the intent when the main repository changes the same files.\n');
  return { ok: true, base: base.slice(0, 8), patch: patch.trim() ? lines(patch).length : 0 };
}
// New machine: the main repository has just been cloned, BRIEF_HOME comes from the backup repository.
async function restoreCore() {
  const up = readJSON(path.join(CORE, 'upstream.json'), null), file = path.join(CORE, 'local.patch');
  if (!up || !fs.existsSync(file)) return { ok: true, restored: false, why: t('No core adaptation to restore') };
  if (lines(await git('status', '--porcelain')).length || Number(await git('rev-list', '--count', `${UP}..HEAD`).catch(() => '0'))) throw new Error(t('This repository already has local changes: restore only applies to a fresh clone'));
  await git('cat-file', '-e', up.base + '^{commit}').catch(() => { throw new Error(t('Base commit {commit} not found in this clone', { commit: up.base.slice(0, 8) })); });
  const before = (await git('rev-parse', 'HEAD')).trim();
  await git('reset', '-q', '--hard', up.base);
  try { await git('apply', '--index', '--binary', file); await git(...(await ident()), 'commit', '-q', '-m', 'Local adaptations (restored from backup)'); }
  catch (e) { await git('reset', '-q', '--hard', before); throw new Error(t('Patch cannot be applied: {error}', { error: e.message })); }
  return { ok: true, restored: true, next: 'node update.js apply to catch up with the main repository' };
}

// ---------- trial: does the server start with the person's data? ----------
// On a COPY of BRIEF_HOME (without the big folders), another port, no model, no collector.
async function smoke() {
  const errs = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brief-smoke-'));
  try {
    for (const f of fs.readdirSync(__dirname).filter((x) => x.endsWith('.js'))) await sh(process.execPath, ['--check', path.join(__dirname, f)]).catch((e) => errs.push(`${f}: ${e.message}`));
    for (const d of ['reflexes', 'views', 'actions']) { let fl = []; try { fl = fs.readdirSync(path.join(C.HOME, d)).filter((x) => x.endsWith('.js')); } catch {}
      for (const f of fl) await sh(process.execPath, ['--check', path.join(C.HOME, d, f)]).catch((e) => errs.push(t('{file} (yours): {error}', { file: `${d}/${f}`, error: e.message }))); }
    if (errs.length) return { ok: false, errors: errs };
    const skip = new Set(['files', 'runs', 'work', 'index', '.git']);
    fs.cpSync(C.HOME, tmp, { recursive: true, filter: (src) => !skip.has(path.basename(src)) && !/\.(log|tmp)$/.test(src) });
    const port = 20000 + Math.floor(Math.random() * 20000);
    const p = spawn(process.execPath, [path.join(__dirname, 'server.js')], { cwd: __dirname, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, BRIEF_HOME: tmp, BRIEF_PORT: String(port), BRIEF_HOST: '127.0.0.1', BRIEF_NO_JOBS: '1', BRIEF_NO_REFLEXES: '1', BRIEF_NO_BACKUP: '1', BRIEF_NO_UPDATE: '1', CLAUDE_BIN: '/usr/bin/false' } });
    let log = '', dead = false; p.stdout.on('data', (c) => (log += c)); p.stderr.on('data', (c) => (log += c)); p.on('exit', () => { dead = true; });
    try {
      let up = false;
      for (let i = 0; i < 40 && !dead && !up; i++) { await new Promise((r) => setTimeout(r, 500)); up = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false); }
      if (!up) errs.push(t('The server does not start: {log}', { log: log.trim().split('\n').slice(-6).join(' | ').slice(0, 600) }));
      else for (const u of ['/api/brief', '/api/me']) { const r = await fetch(`http://127.0.0.1:${port}${u}`).catch((e) => ({ ok: false, status: e.message })); if (!r.ok) errs.push(t('{url} answers {status}', { url: u, status: r.status })); }
    } finally { p.kill('SIGKILL'); }
    return { ok: !errs.length, errors: errs };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---------- apply ----------
let busy = null;
function apply() { if (!busy) busy = doApply().finally(() => { busy = null; }); return busy; }
async function doApply() {
  const out = { at: new Date().toISOString(), ok: false, step: 'check' };
  const done = (o) => { Object.assign(out, o); const st = readJSON(STATE, {}); writeJSON(STATE, { ...st, last: out, ...(out.ok ? { behind: 0, incoming: [] } : {}) }); return out; };
  try {
    const c = await check(); if (!c.ok) return done({ error: c.error }); if (!c.remote) return done({ error: c.reason });
    if (!c.behind) return done({ ok: true, step: 'rien', upToDate: true });
    out.step = 'sauvegarde'; // the data and the adaptations patch go first into the backup repository
    const b = await require('./backup').run(); out.backup = b.ok ? (b.pushed ? t('pushed') : t('local')) : t('failed: {error}', { error: b.error });
    out.step = 'fusion';
    if (c.dirty) { await git('add', '-A'); await git(...(await ident()), 'commit', '-q', '-m', `Local adaptations (${out.at.slice(0, 10)})`); }
    out.before = (await git('rev-parse', 'HEAD')).trim(); out.local = c.ahead + (c.dirty ? 1 : 0);
    try { await git(...(await ident()), 'merge', '-q', '--no-edit', UP); }
    catch (e) { const files = lines(await git('diff', '--name-only', '--diff-filter=U').catch(() => '')); await git('merge', '--abort').catch(() => {});
      return done({ needsAgent: true, why: 'conflit', conflicts: files, error: files.length ? t('The main repository and your adaptations change the same lines: {files}', { files: files.join(', ') }) : e.message }); }
    out.step = 'essai';
    const s = await smoke();
    if (!s.ok) { await git('reset', '-q', '--hard', out.before); return done({ needsAgent: true, why: 'essai', errors: s.errors, error: t('The new version does not start with your data: {errors}', { errors: s.errors.join(' ; ').slice(0, 400) }) }); }
    await exportCore().catch(() => {});
    return done({ ok: true, step: 'fait', head: (await git('rev-parse', '--short', 'HEAD')).trim(), applied: c.incoming, restart: true });
  } catch (e) { return done({ error: e.message }); }
}
// Instructions for the agent called as a fallback: it knows the person (memory) and their adaptations (ADAPTATIONS.md).
function agentPrompt(r) {
  return [`The automatic update of OpenForeman could not complete on its own (${r.why === 'conflit' ? 'merge conflict' : 'the new version does not start'}). Do it by hand, without breaking anything ${C.name} has adapted.`,
    `Code repository: ${ROOT} (read its CLAUDE.md first). Data and settings of ${C.name}: ${C.HOME} (do not modify, except a view or a reflex to adapt to the new version).`,
    r.conflicts && r.conflicts.length ? `Conflicting files: ${r.conflicts.join(', ')}.` : '', r.errors ? `Trial errors: ${r.errors.join(' ; ')}` : '',
    `Context to read: ${path.join(C.MEMORY, 'profile.md')} (who the person is), ${path.join(CORE, 'ADAPTATIONS.md')} (why each core adaptation exists), ${path.join(CORE, 'local.patch')} (those adaptations).`,
    `Steps: 1) \`git -C ${ROOT} merge ${UP}\`; 2) resolve each conflict keeping the novelty of the main repository AND the intent of the local adaptation; if the two are incompatible, keep the main repository for everything touching security (agent rules, validation before sending, backup, update) and move the adaptation to ${C.HOME} (config.json, views/, reflexes/) when possible; 3) \`node ${path.join(__dirname, 'update.js')} smoke\` must answer ok; 4) local commit, never push; 5) add a dated line in ADAPTATIONS.md if an adaptation changed; 6) \`node ${path.join(__dirname, 'update.js')} restart\`.`,
    `If you cannot get a green trial, go back to the previous state (\`git merge --abort\` or \`git reset --hard ${r.before || 'ORIG_HEAD'}\`) and explain what blocks. Final answer: what changed for ${C.name}, in three lines.`,
    replyRule].filter(Boolean).join('\n');
}

// Restarts the service, only if the launchd service of that name really runs THIS repository.
async function restart() {
  if (process.env.BRIEF_RESTART === 'exit') { // container: no launchd, Docker's restart policy does the rest
    const pid = Number(readJSON(path.join(C.DATA, 'server.pid.json'), {}).pid); if (!pid) return { ok: false, manual: true, why: t('Server not found: restart the container') };
    setTimeout(() => { try { process.kill(pid, 'SIGTERM'); } catch {} }, 300); return { ok: true };
  }
  const plist = path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
  let txt = ''; try { txt = fs.readFileSync(plist, 'utf8'); } catch {}
  if (!txt.includes(path.join(__dirname, 'server.js'))) return { ok: false, manual: true, why: t('The service {label} does not point at this repository: restart the server by hand', { label: LABEL }) };
  spawn('launchctl', ['kickstart', '-k', `gui/${process.getuid()}/${LABEL}`], { detached: true, stdio: 'ignore' }).unref();
  return { ok: true };
}

function start(notify = async () => {}) {
  if (!conf.enabled || process.env.BRIEF_NO_UPDATE) return;
  const tick = async () => { const r = await check().catch(() => null);
    if (r && r.isNew) notify({ title: t('OpenForeman · update available'), body: r.incoming.slice(0, 3).join(' · ') || tn(r.behind, '{n} new change', '{n} new changes'), tag: 'update', url: '/#today' }).catch(() => {}); };
  setInterval(tick, Math.max(10, conf.checkMinutes) * 60000); setTimeout(tick, 45000);
}
// What the page shows: nothing as long as there is nothing new.
const view = () => { const s = readJSON(STATE, {}); return { behind: s.behind || 0, incoming: s.incoming || [], local: (s.ahead || 0) + (s.dirty ? 1 : 0), busy: !!busy, last: s.last || null }; };

module.exports = { check, apply, smoke, exportCore, restoreCore, restart, start, view, agentPrompt, ROOT };

if (require.main === module) {
  const cmd = process.argv[2];
  const f = { check, apply, smoke, export: exportCore, restore: restoreCore, restart }[cmd];
  (f ? f() : Promise.reject(new Error('Commands: check | apply | smoke | export | restore | restart')))
    .then((r) => { console.log(JSON.stringify(r, null, 1)); if (r.ok === false) process.exit(1); }, (e) => { console.error(e.message); process.exit(1); });
}
