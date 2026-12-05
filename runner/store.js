// Storage of OpenForeman's tasks, meetings and features (JSON files in data/).
// Shared by the server and by tools/tasks.js (used by Claude routines).
'use strict';
const fs = require('fs');
const path = require('path');

const C = require('./config');
const { t } = require('./i18n');
const DATA = C.DATA;
const F = { tasks: path.join(DATA, 'tasks.json'), meetings: path.join(DATA, 'meetings.json'), features: path.join(DATA, 'features.json') };
// "dropped": deleted (duplicate, useless). It disappears from the views but stays in the file, with the reason in a note.
const STATUSES = ['todo', 'doing', 'waiting', 'done', 'dropped'];
const SCOPES = C.scopeIds;

const read = (f, d = []) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const write = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const tmp = `${f}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(v, null, 1)); fs.renameSync(tmp, f); };
const now = () => new Date().toISOString();
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

const tasks = () => read(F.tasks);
function clean(p, base = {}) {
  const task = { ...base };
  for (const k of ['title', 'context', 'prompt', 'label', 'due', 'origin', 'todoId']) if (typeof p[k] === 'string') task[k] = p[k].slice(0, 20000);
  if (p.source && typeof p.source === 'object') task.source = { label: String(p.source.label || ''), url: /^https:\/\//.test(p.source.url || '') ? p.source.url : '' };
  if (STATUSES.includes(p.status)) { if (p.status === 'done' && task.status !== 'done') task.doneAt = now(); if (p.status !== 'done') delete task.doneAt; task.status = p.status; }
  if (SCOPES.includes(p.scope)) task.scope = p.scope;
  if ([1, 2, 3].includes(Number(p.urgency))) task.urgency = Number(p.urgency);
  if (p.due === null) delete task.due;
  // project: an id from data/projects.json, or null to detach. `projectWhy` says where the attachment comes from.
  if (p.project === null) { delete task.project; delete task.projectWhy; }
  else if (typeof p.project === 'string' && require('./projects').get(p.project)) { task.project = p.project; task.projectWhy = typeof p.projectWhy === 'string' ? p.projectWhy.slice(0, 200) : t('by hand'); }
  return task;
}
function add(p) {
  const list = tasks(); if (!p.title) throw new Error(t('Missing title'));
  let id = p.id || `t-${slug(p.title)}`; while (list.some((x) => x.id === id)) id += '-2';
  const task = clean({ status: 'todo', scope: C.defaultScope, urgency: 2, origin: 'manuel', ...p }, { id, created: now(), notes: [] });
  // Automatic attachment to an active project (keywords, no model) when the caller said nothing.
  if (p.project === undefined) { try { const m = require('./projects').match([task.title, task.context, p.note].filter(Boolean).join(' '));
    if (m) { task.project = m.id; task.projectWhy = t('keywords: {words}', { words: m.why.join(', ') }); } } catch {} }
  if (task.prompt) task.promptOriginal = task.prompt;
  if (p.note) task.notes.push({ at: now(), text: String(p.note) });
  task.updated = now(); list.push(task); write(F.tasks, list); return task;
}
function update(id, p) {
  const list = tasks(); const i = list.findIndex((x) => x.id === id); if (i < 0) throw new Error(t('Unknown task: {id}', { id }));
  const task = clean(p, list[i]);
  if (p.resetPrompt) task.prompt = task.promptOriginal;
  if (typeof p.prompt === 'string' && !list[i].promptOriginal) task.promptOriginal = p.prompt;
  if (p.note) (task.notes ||= []).push({ at: now(), text: String(p.note).slice(0, 2000) });
  task.updated = now(); list[i] = task; write(F.tasks, list); return task;
}
const meetings = () => read(F.meetings);
function addMeeting(m) { const list = meetings(); if (m.url && list.some((x) => x.url === m.url)) return null;
  const row = { date: m.date, title: m.title, recap: m.recap || '', decisions: m.decisions || '', actions: m.actions || '', url: m.url || '' };
  list.push(row); list.sort((a, b) => a.date.localeCompare(b.date)); write(F.meetings, list); return row; }
const features = () => read(F.features);
function setFeature(f) { const list = features(); const i = list.findIndex((x) => x.feature === f.feature);
  if (i < 0) list.push(f); else list[i] = { ...list[i], ...f }; write(F.features, list); return f; }

module.exports = { DATA, STATUSES, SCOPES, read, write, tasks, add, update, meetings, addMeeting, features, setFeature };
