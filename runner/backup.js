#!/usr/bin/env node
// Nightly backup of BRIEF_HOME (what belongs to the person: config, memory, reflexes, views, tasks…) into a git
// repository of their own, separate from the runner code. No model: one `git commit` per night if there is anything new, then a
// `git push` if a remote is set. A notification goes out only when the backup starts failing.
//   node backup.js                     back up right now
//   node backup.js status              last run, remote repository
//   node backup.js setup <git url>     sets the remote repository (a PRIVATE repository, to be created beforehand)
//   node backup.js setup --github [name] creates a private GitHub repository with `gh` (default name: openforeman-data) and sets it
//   node backup.js setup --icloud       no GitHub account needed: a repository in iCloud Drive (OpenForeman/openforeman-data.git), synced by macOS
// Settings in config.json: "backup": { "enabled": true, "hour": 3 }.
// Getting your data back on another machine: `git clone <url> ~/.openforeman`, then start the runner.
// What is not backed up (BRIEF_HOME/.gitignore, editable): attached files, run transcripts,
// agents' working folders, search index, notification keys, logs.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const C = require('./config');
const { t } = require('./i18n');

const conf = { enabled: true, hour: 3, ...(C.cfg.backup || {}) };
const STATE = path.join(C.DATA, 'backup.json');
const IGNORE = `# OpenForeman backup: what does not go into the data repository (heavy, recomputable or secret).
data/files/
data/runs/
data/work/
data/index/
data/push.json
data/backup.json
data/update.json
data/server.pid.json
*.log
*.tmp
*.bak*
*.tgz
.DS_Store
`;
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(f + '.tmp', f); };
const sh = (cmd, args, opts = {}) => new Promise((ok, ko) => execFile(cmd, args, { timeout: 120000, maxBuffer: 16e6, ...opts },
  (e, so, se) => (e ? ko(new Error(String(se || e.message).trim().slice(0, 300))) : ok(String(so)))));
// Fallback identity for the commit, and never a question asked on the terminal (the service has none).
const git = (...args) => sh('git', ['-C', C.HOME, ...args], { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
const origin = () => git('remote', 'get-url', 'origin').then((s) => s.trim(), () => '');

// BRIEF_HOME becomes a git repository on its own. Refused if it sits inside another repository (the runner code,
// for instance): personal data has no business there.
async function ensureRepo() {
  if (!fs.existsSync(path.join(C.HOME, '.git'))) {
    const top = await git('rev-parse', '--show-toplevel').then((s) => s.trim(), () => '');
    if (top) throw new Error(t('{home} is inside another git repository ({top}): move BRIEF_HOME elsewhere', { home: C.HOME, top }));
    await git('init', '-q', '-b', 'main');
  }
  const ig = path.join(C.HOME, '.gitignore'); if (!fs.existsSync(ig)) fs.writeFileSync(ig, IGNORE);
}

let busy = null;
function run() { if (!busy) busy = once().finally(() => { busy = null; }); return busy; }
async function once() {
  const prev = readJSON(STATE, {}), at = new Date(), day = at.toLocaleDateString('sv-SE');
  const out = { at: at.toISOString(), day, ok: true, committed: 0, pushed: false, remote: '' };
  try {
    await ensureRepo();
    await require('./update').exportCore().catch(() => {}); // core adaptations → BRIEF_HOME/core/ (update.js)
    await git('add', '-A');
    const changed = (await git('status', '--porcelain')).split('\n').filter(Boolean).length;
    if (changed) {
      const id = await git('config', 'user.email').then(() => [], () => ['-c', 'user.name=OpenForeman', '-c', `user.email=${C.email || 'brief@localhost'}`]);
      await git(...id, 'commit', '-q', '-m', `Backup of ${day} (${changed} file${changed > 1 ? 's' : ''})`);
      out.committed = changed;
    }
    out.remote = await origin();
    if (out.remote) { await git('push', '-q', '-u', 'origin', 'HEAD'); out.pushed = true; }
    out.lastCommit = (await git('log', '-1', '--format=%h %cI').catch(() => '')).trim();
  } catch (e) { out.ok = false; out.error = e.message; }
  // Notify only when the error is new: same error as the day before = silence.
  out.alert = !out.ok && out.error !== prev.error;
  writeJSON(STATE, out); return out;
}

// One run per night, from the set hour (the Mac's time); caught up on wake if the Mac was asleep.
function start(notify = async () => {}) {
  if (!conf.enabled || process.env.BRIEF_NO_BACKUP) return;
  const tick = async () => { const now = new Date();
    const last = readJSON(STATE, {}); // already done today: nothing; failed: new attempt on the next pass, without notification
    if (now.getHours() < conf.hour || (last.ok && last.day === now.toLocaleDateString('sv-SE'))) return;
    const r = await run(); console.log(`${r.at} backup: ${r.ok ? `${r.committed} file(s)${r.pushed ? ', pushed' : ', local only'}` : 'failed, ' + r.error}`);
    if (r.alert) notify({ title: t('OpenForeman · backup failed'), body: r.error, tag: 'backup', url: '/#today' }).catch(() => {}); };
  setInterval(tick, 10 * 60000); setTimeout(tick, 30000);
}
const status = async () => ({ home: C.HOME, enabled: conf.enabled, hour: conf.hour, remote: fs.existsSync(path.join(C.HOME, '.git')) ? await origin() : '', last: readJSON(STATE, null) });

async function setup(arg, name) {
  await ensureRepo();
  let url = arg;
  if (arg === '--github') { // private repository, never public
    const repo = name || 'openforeman-data';
    url = (await sh('gh', ['repo', 'create', repo, '--private', '--description', 'Personal data of OpenForeman (nightly backup)'])).trim().split('\n').pop();
    if (!/^https:\/\//.test(url)) throw new Error(t('gh did not return the repository address'));
  }
  if (arg === '--icloud') { // a bare repository in iCloud Drive: private to the person's Apple account, nothing to sign up for
    const drive = path.join(require('os').homedir(), 'Library', 'Mobile Documents', 'com~apple~CloudDocs');
    if (!fs.existsSync(drive)) throw new Error(t('iCloud Drive is not turned on on this Mac (System Settings → Apple Account → iCloud → iCloud Drive)'));
    url = path.join(drive, 'OpenForeman', name || 'openforeman-data.git');
    if (!fs.existsSync(path.join(url, 'HEAD'))) { fs.mkdirSync(url, { recursive: true }); await sh('git', ['init', '--bare', '-q', url]); }
  }
  if (!url) throw new Error(t('Repository address missing: node backup.js setup <git url>  |  setup --github [name]  |  setup --icloud'));
  if (await origin()) await git('remote', 'set-url', 'origin', url); else await git('remote', 'add', 'origin', url);
  return run();
}

module.exports = { run, start, status, setup };

if (require.main === module) {
  const [cmd, a, b] = process.argv.slice(2);
  const p = !cmd || cmd === 'now' ? run() : cmd === 'status' ? status() : cmd === 'setup' ? setup(a, b) : Promise.reject(new Error('Commands: (none) | status | setup <git url> | setup --github [name] | setup --icloud'));
  p.then((r) => { console.log(JSON.stringify(r, null, 1)); if (r.ok === false) process.exit(1); }, (e) => { console.error(e.message); process.exit(1); });
}
