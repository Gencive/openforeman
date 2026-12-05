// One person's configuration. Everything that belongs to them lives in BRIEF_HOME (~/.openforeman by default):
//   config.json        who they are, their language, scopes, collectors, integrations
//   memory/            profile.md, tone.md, triage.md, playbooks/: what OpenForeman learns about them
//   reflexes/*.js      their system-1 reflexes (monitoring without a model), see reflexes.js
//   views/*.js         their own views, loaded by the page
//   locales/<lang>.json  interface translations added for them (a language the core does not ship, or their own wording)
//   data/              tasks, runs, signals… (never in the code repository; backed up every night, see backup.js)
// The runner code (this folder) is shared by everyone and holds nothing personal.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

// ~/.openforeman, or ~/.brief for an install made before the rename (the product was called Brief).
const legacyHome = path.join(os.homedir(), '.brief'), newHome = path.join(os.homedir(), '.openforeman');
const HOME = path.resolve(process.env.BRIEF_HOME || (!fs.existsSync(newHome) && fs.existsSync(legacyHome) ? legacyHome : newHome));
const DATA = path.join(HOME, 'data');
const MEMORY = path.join(HOME, 'memory');
const TEMPLATE = path.join(__dirname, 'template');

const DEFAULTS = {
  user: { name: '', email: '', role: '', company: '', about: '' },
  // Language of the interface and of everything agents write for the person: 'en' (default), 'fr', 'de', 'pt' ship with
  // the core; any other code (e.g. 'es', 'it', 'ja') is translated on the fly into ~/.openforeman/locales/<lang>.json (i18n.js).
  lang: 'en',
  port: 8790,
  // Scopes of a task: the first one is the default.
  scopes: [
    { id: 'work', label: 'Work', hint: 'work: product, team, releases' },
    { id: 'personal', label: 'Personal', hint: 'personal: home, family, purchases, health, this OpenForeman itself' },
  ],
  slackWorkspace: '',
  // Connected Chrome profiles: [{ label, id, use }]. Empty: the agent asks which one to use.
  chrome: [],
  // Extra rules for every agent (one per line).
  agentRules: [],
  // Read-only collectors: { name: { hours: [9, 14], prompt: "…" } }. See jobs.js.
  jobs: {},
  // Calendar whose invitations are handled by an agent limited to the calendar (Google Calendar connector).
  calendarLabel: 'Google',
  integrations: { maison: null }, // { api: 'http://127.0.0.1:8787', todos: '/path/todos.json' } for a home dashboard
  backup: { enabled: true, hour: 3 }, // nightly backup of BRIEF_HOME to a separate git repository (backup.js)
  update: { enabled: true, branch: 'main', checkMinutes: 60 }, // news from the main repository (update.js)
  // The person's menu: `menu` = entries shown, in order (core ids: today, board, agents, code, android, journal; or the
  // id of one of their views); null = everything. `home` = view opened on arrival.
  // Home: `stats` = number tiles, in order (core: board, agents, prs, android; or the id of one of their OpenForeman.stat);
  // `today` = blocks, in order (core: inbox, focus, digest, agenda; or the id of one of their OpenForeman.card).
  // null = the core ones that match their menu, then their own.
  ui: { menu: null, home: 'today', stats: null, today: null },
};

function merge(a, b) {
  if (Array.isArray(a) || Array.isArray(b) || typeof a !== 'object' || typeof b !== 'object' || !a || !b) return b === undefined ? a : b;
  const o = { ...a }; for (const k of Object.keys(b)) o[k] = merge(a[k], b[k]); return o;
}
function load() {
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(path.join(HOME, 'config.json'), 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw new Error(`config.json unreadable (${path.join(HOME, 'config.json')}): ${e.message}`); }
  return merge(DEFAULTS, raw);
}

// First launch: creates BRIEF_HOME and copies the template into it (empty memory, example config).
// Installs made before the move to English kept French names: they are renamed once, in place.
function migrate() {
  const mv = (a, b) => { try { if (fs.existsSync(a) && !fs.existsSync(b)) fs.renameSync(a, b); } catch {} };
  mv(path.join(HOME, 'memoire'), MEMORY);
  for (const [a, b] of [['profil.md', 'profile.md'], ['ton.md', 'tone.md'], ['tri.md', 'triage.md']]) mv(path.join(MEMORY, a), path.join(MEMORY, b));
  mv(path.join(DATA, 'memoire'), path.join(DATA, 'memory'));
}
function init() {
  migrate();
  for (const d of [HOME, DATA, MEMORY, path.join(MEMORY, 'playbooks'), path.join(HOME, 'reflexes'), path.join(HOME, 'views'), path.join(HOME, 'actions'), path.join(HOME, 'locales')]) fs.mkdirSync(d, { recursive: true });
  const copy = (src, dst) => { if (!fs.existsSync(dst) && fs.existsSync(src)) fs.copyFileSync(src, dst); };
  for (const f of ['profile.md', 'tone.md', 'triage.md']) copy(path.join(TEMPLATE, 'memory', f), path.join(MEMORY, f));
  copy(path.join(TEMPLATE, 'config.example.json'), path.join(HOME, 'config.json'));
}
init();
const cfg = load();

const name = cfg.user.name || 'the user';
const desc = [cfg.user.role, cfg.user.company].filter(Boolean).join(' at ');
const who = desc ? `${name} (${desc})` : name;
const scopeIds = cfg.scopes.map((s) => s.id);

function chromeRule() {
  if (!cfg.chrome.length) return '- Chrome: if several profiles are connected and the right one is not obvious, ask which one to use.';
  return `- Chrome: ${cfg.chrome.length} connected profile(s). Pick one yourself with select_browser, by id, without asking: ${cfg.chrome.map((c) => `${c.label}${c.use ? ` (${c.use})` : ''} ${c.id}`).join('; ')}.`;
}
const extraRules = () => (cfg.agentRules || []).map((r) => `- ${r}`).join('\n');

module.exports = {
  HOME, DATA, MEMORY, TEMPLATE, cfg, lang: String(cfg.lang || 'en').toLowerCase(), name, who, email: cfg.user.email,
  scopes: cfg.scopes, scopeIds, defaultScope: scopeIds[0] || 'work',
  scopeHints: () => cfg.scopes.map((s) => `"${s.id}" (${s.hint || s.label})`).join(', '),
  chromeRule, extraRules, maison: cfg.integrations && cfg.integrations.maison,
  // What the page is allowed to know (nothing secret).
  public: () => ({ lang: String(cfg.lang || 'en').toLowerCase(), user: { name: cfg.user.name, role: cfg.user.role, company: cfg.user.company }, scopes: cfg.scopes, ui: cfg.ui, maison: !!(cfg.integrations && cfg.integrations.maison) }),
};
