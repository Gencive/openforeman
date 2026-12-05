// Projects of OpenForeman (a "project" here is a body of work: formerly called "chantier" in French).
// Vocabulary: a REPOSITORY is the code of an app or a tool (git repo, permanent); a PROJECT is a code goal spanning one or
// more repositories, on its own branch and in its own working copy (worktree), ending with a PR or a merge; a TASK is a
// one-off action, which sometimes belongs to a project.
// No model here: inventory of the Mac's repositories, creation of working copies, git state, attaching tasks by keywords,
// first push to a private GitHub repository.
// Used by server.js, store.js and tools/project.js (command line for agents and routines).
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const HOME = process.env.HOME;
const C = require('./config');
const { t } = require('./i18n');
const PC = C.cfg.projects || {}; // project settings in config.json : roots, worktrees, newRepos, defaultRepos
const DATA = C.DATA, FILE = path.join(DATA, 'projects.json'), LOGS = path.join(DATA, 'projects');
const exp = (p) => String(p).replace(/^~(?=$|\/)/, HOME);
const ROOT = exp(PC.worktrees || path.join(HOME, 'Documents', 'chantiers')); // working copies: ~/Documents/chantiers/<project>/<repository>
const NEW_REPOS = exp(PC.newRepos || path.join(HOME, 'Documents'));           // new repositories: ~/Documents/<name>
const SCAN = [path.join(HOME, 'Documents'), HOME];       // where to look for repositories (3 levels under Documents, 1 under ~)
const STATUSES = ['active', 'paused', 'done'];

const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return []; } };
const write = (v) => { fs.mkdirSync(DATA, { recursive: true }); const tmp = `${FILE}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(v, null, 1)); fs.renameSync(tmp, FILE); };
const now = () => new Date().toISOString();
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', timeout: 180000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (cwd, ...args) => { try { return git(cwd, ...args); } catch { return null; } };
const tilde = (p) => p.replace(HOME, '~');

const list = () => read();
const get = (id) => read().find((p) => p.id === id) || null;
const active = () => read().filter((p) => p.status === 'active');

// ---------- repositories of the Mac ----------
// "Main" git repositories (.git is a folder; not a working copy, not a submodule, not a repository stored inside another).
let repoCache = null;
function repos(fresh) {
  if (repoCache && !fresh && Date.now() - repoCache.at < 5 * 60000) return repoCache.list;
  const found = [], skip = /^(node_modules|Library|\.Trash|chantiers|projets|build|Pods|DerivedData)$/;
  const walk = (dir, depth) => { let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    if (ents.some((e) => e.name === '.git' && e.isDirectory())) { found.push(dir); return; } // we do not descend into a repository
    if (depth <= 0) return;
    for (const e of ents) if (e.isDirectory() && !e.name.startsWith('.') && !skip.test(e.name)) walk(path.join(dir, e.name), depth - 1); };
  walk(SCAN[0], 3); for (const e of fs.readdirSync(HOME, { withFileTypes: true })) if (e.isDirectory() && !e.name.startsWith('.') && !['Documents', 'Library', 'Applications', 'Desktop', 'Downloads', 'Movies', 'Music', 'Pictures', 'Public'].includes(e.name)) walk(path.join(HOME, e.name), 1);
  const list = [...new Set(found)].map((d) => { const url = tryGit(d, 'remote', 'get-url', 'origin');
    return { name: path.basename(d), path: d, remote: url ? url.replace(/^.*github\.com[:/]/, '').replace(/\.git$/, '') : null,
      base: defaultBranch(d), group: !d.startsWith(path.join(HOME, 'Documents') + path.sep) ? t('Personal') : path.relative(path.join(HOME, 'Documents'), path.dirname(d)).split(path.sep)[0] || 'Documents' }; })
    .sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
  repoCache = { at: Date.now(), list }; return list;
}
function defaultBranch(d) { const h = tryGit(d, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD'); if (h) return h.replace(/^origin\//, '');
  for (const b of ['develop', 'main', 'master']) if (tryGit(d, 'rev-parse', '--verify', '--quiet', `refs/heads/${b}`)) return b;
  return tryGit(d, 'branch', '--show-current') || 'main'; }
const hasRemote = (d) => !!tryGit(d, 'remote', 'get-url', 'origin');

// ---------- creation ----------
// opts: { name, description, keywords: [..], repos: [path of an existing repository, …], newRepo: 'name' (creates ~/Documents/<name>),
//          direct: bool (a single repository: work in the repository itself, without a separate copy), base, branch }
function create(opts) {
  const name = String(opts.name || '').trim(); if (!name) throw new Error(t('Name missing'));
  const all = read(); let id = slug(name) || 'project'; while (all.some((p) => p.id === id)) id += '-2';
  const branch = String(opts.branch || `feature/${id}`).replace(/[^\w./-]/g, '');
  let paths = (opts.repos || []).map(String);
  if (!paths.length && !opts.newRepo) paths = (PC.defaultRepos || []).map(exp);
  if (!paths.length && !opts.newRepo) throw new Error(t('No repository given (repos), and no defaultRepos in config.json'));
  const known = new Map(repos(true).map((r) => [r.path, r]));
  for (const p of paths) if (!known.has(p)) throw new Error(t('Unknown repository: {path}', { path: p }));
  if (opts.direct && (paths.length !== 1 || opts.newRepo)) throw new Error(t('Direct work only applies to a single existing repository'));
  const made = [], created = [];
  try {
    if (opts.newRepo) { // new repository: git init, a README, first commit; no remote until we have pushed
      const rname = slug(opts.newRepo) || id, dir = path.join(NEW_REPOS, rname);
      if (fs.existsSync(dir)) throw new Error(t('The folder already exists: {path}', { path: tilde(dir) }));
      fs.mkdirSync(dir, { recursive: true }); created.push(dir);
      git(dir, 'init', '-q', '-b', 'main');
      fs.writeFileSync(path.join(dir, 'README.md'), `# ${name}\n\n${opts.description || ''}\n`);
      fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n.DS_Store\n.env\n*.log\n');
      git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', `Create repository ${rname}`);
      made.push({ repo: rname, path: dir, main: dir, base: 'main', direct: true, created: true }); repoCache = null;
    }
    for (const main of paths) {
      const r = known.get(main), base = String(opts.base || r.base).replace(/[^\w./-]/g, '');
      if (opts.direct) { made.push({ repo: r.name, path: main, main, base, direct: true }); continue; }
      const dir = path.join(ROOT, id, r.name);
      if (fs.existsSync(dir)) throw new Error(t('The folder already exists: {path}', { path: tilde(dir) }));
      const remote = hasRemote(main); if (remote) git(main, 'fetch', '--quiet', 'origin', base);
      const exists = tryGit(main, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`) || (remote && tryGit(main, 'ls-remote', '--heads', 'origin', branch));
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      if (exists) { if (remote) tryGit(main, 'fetch', '--quiet', 'origin', branch); git(main, 'worktree', 'add', dir, branch); } // existing branch: we pick it up
      else git(main, 'worktree', 'add', '-b', branch, dir, remote ? `origin/${base}` : base);
      made.push({ repo: r.name, path: dir, main, base });
      // what git does not version but the build needs
      for (const f of ['local.properties', '.env', '.env.local']) if (fs.existsSync(path.join(main, f)) && !fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(main, f), path.join(dir, f));
      if (fs.existsSync(path.join(main, 'keystores'))) for (const f of fs.readdirSync(path.join(main, 'keystores')))
        if (!fs.existsSync(path.join(dir, 'keystores', f))) { fs.mkdirSync(path.join(dir, 'keystores'), { recursive: true }); fs.symlinkSync(path.join(main, 'keystores', f), path.join(dir, 'keystores', f)); }
      if (fs.existsSync(path.join(main, 'node_modules')) && !fs.existsSync(path.join(dir, 'node_modules'))) fs.symlinkSync(path.join(main, 'node_modules'), path.join(dir, 'node_modules'));
      if (fs.existsSync(path.join(dir, '.gitmodules'))) git(dir, 'submodule', 'update', '--init', '--recursive', '--quiet');
    }
  } catch (e) { // undo what was created so as not to leave a half-made project
    for (const m of made) if (!m.direct) tryGit(m.main, 'worktree', 'remove', '--force', m.path);
    for (const d of created) fs.rmSync(d, { recursive: true, force: true });
    throw new Error(t('Could not create: {why}', { why: String(e.stderr || e.message).trim().split('\n').slice(-2).join(' ') }));
  }
  const words = [...new Set([...(opts.keywords || []), name].map((k) => String(k).trim()).filter(Boolean))].slice(0, 20);
  const p = { id, name, description: String(opts.description || '').slice(0, 2000), keywords: words, status: 'active', branch: made.every((m) => m.direct) ? null : branch,
    base: made[0].base, created: now(), repos: made.map(({ repo, path: pp, main, base, direct, created: c }) => ({ repo, path: pp, main, base, ...(direct ? { direct: true } : {}), ...(c ? { created: true } : {}) })) };
  all.push(p); write(all); return p;
}

// ---------- first push: private GitHub repository ----------
// Pushes the branch of each copy of the project. A repository without a remote first gets a PRIVATE GitHub repository (never public),
// created with gh under the connected account. Returns what was done, repository by repository.
function push(id) {
  const p = get(id); if (!p) throw new Error(t('Unknown project'));
  return p.repos.map((r) => { const main = r.main || r.path, out = { repo: r.repo };
    if (!hasRemote(main)) {
      execFileSync('gh', ['repo', 'create', r.repo, '--private', '--source', main, '--remote', 'origin', '--description', String(p.description || p.name).slice(0, 300)], { encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] });
      out.createdRemote = tryGit(main, 'remote', 'get-url', 'origin'); repoCache = null;
      if (!r.direct) tryGit(main, 'push', '-u', 'origin', r.base); // the base branch also exists on GitHub, for PRs
    }
    const br = tryGit(r.path, 'branch', '--show-current'); if (!br) throw new Error(t('{repo}: no current branch', { repo: r.repo }));
    git(r.path, 'push', '-u', 'origin', br); out.pushed = br; return out; });
}

function update(id, patch) {
  const all = read(), i = all.findIndex((p) => p.id === id); if (i < 0) throw new Error(t('Unknown project: {id}', { id }));
  const p = { ...all[i] };
  if (STATUSES.includes(patch.status)) p.status = patch.status;
  if (typeof patch.description === 'string') p.description = patch.description.slice(0, 2000);
  if (Array.isArray(patch.keywords)) p.keywords = patch.keywords.map(String).map((k) => k.trim()).filter(Boolean).slice(0, 20);
  if (typeof patch.name === 'string' && patch.name.trim()) p.name = patch.name.trim();
  p.updated = now(); all[i] = p; write(all); return p;
}

// ---------- git state of each worktree (fast, no network) ----------
function gitState(p) {
  return p.repos.map((r) => { if (!fs.existsSync(r.path)) return { ...r, missing: true };
    const st = tryGit(r.path, 'status', '--porcelain=v1', '-b') || '', lines = st.split('\n'), head = lines[0] || '';
    const ahead = Number((/ahead (\d+)/.exec(head) || [])[1] || 0), behind = Number((/behind (\d+)/.exec(head) || [])[1] || 0);
    const last = tryGit(r.path, 'log', '-1', '--format=%h %ad %s', '--date=short') || '';
    const base = r.base || p.base, main = r.main || r.path, remote = hasRemote(main);
    const vs = r.direct ? null : tryGit(r.path, 'rev-list', '--count', `${remote ? 'origin/' : ''}${base}..HEAD`);
    return { ...r, base, remote: remote ? tryGit(main, 'remote', 'get-url', 'origin').replace(/^.*github\.com[:/]/, '').replace(/\.git$/, '') : null, branch: tryGit(r.path, 'branch', '--show-current'), changed: lines.slice(1).filter(Boolean).length, ahead, behind, commits: Number(vs || 0), last }; });
}

// ---------- attach a task to a project (system 1: keywords, no model) ----------
// Returns { id, score, why } if a single active project clearly stands out, otherwise null. A keyword of more than 3 letters
// found whole in the text counts 2, a word of the name 1; at least 2 is needed and a clear lead over the second.
const norm = (s) => ' ' + String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9#-]+/g, ' ') + ' ';
function match(text) {
  const t = norm(text); if (t.trim().length < 3) return null;
  const scored = active().map((p) => { let score = 0; const why = [];
    for (const k of p.keywords || []) { const n = norm(k).trim(); if (n.length > 3 && t.includes(` ${n} `)) { score += 2; why.push(k); } }
    for (const w of norm(p.name).trim().split(' ')) if (w.length > 4 && t.includes(` ${w} `) && !why.includes(w)) { score += 1; why.push(w); }
    if (p.branch && t.includes(norm(p.branch).trim())) { score += 3; why.push(p.branch); }
    return { id: p.id, score, why }; }).sort((a, b) => b.score - a.score);
  const [a, b] = scored; if (!a || a.score < 2 || (b && b.score >= a.score - 1)) return null;
  return a;
}

// ---------- what we tell an agent working in a project ----------
function brief(p) {
  const cli = `node ${path.join(__dirname, 'tools', 'project.js')}`;
  const copies = p.repos.filter((r) => !r.direct), direct = p.repos.filter((r) => r.direct);
  const lines = [`Project "${p.name}" (${p.id}): ${p.description || 'no description'}`];
  const mainOf = (r) => r.main || ((repos().find((x) => x.name === r.repo) || {}).path) || '';
  if (copies.length) lines.push(`Work only in ${copies.length > 1 ? 'its working copies' : 'its working copy'}, never in ${copies.length > 1 ? 'the main repositories' : 'the main repository'} (${copies.map((r) => tilde(mainOf(r))).filter(Boolean).join(', ')}) nor in another project's copy:`,
    ...copies.map((r) => `- ${r.repo}: ${r.path} (branch ${p.branch}, started from ${r.base || p.base})`));
  if (direct.length) lines.push(`This project works directly in the repository, without a separate copy:`, ...direct.map((r) => `- ${r.repo}: ${r.path} (branch ${r.base || 'main'})`),
    `This repository may run a live service (e.g. a dashboard): after each change, check that the service still works, and warn if a restart is needed.`);
  lines.push(`To push: \`${cli} push ${p.id}\` (on the first push of a repository that has no GitHub repository, it creates a private GitHub repository). Never create a public repository, and only push if the request calls for it.`,
    `Before modifying anything, look at \`git status\`: another agent on the same project may have left work in progress.`);
  return lines.join('\n');
}

const view = () => read().map((p) => ({ ...p, git: gitState(p) }));

module.exports = { ROOT, STATUSES, list, get, active, create, update, match, brief, gitState, view, repos, push };
