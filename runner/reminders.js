// Reminders and watches from the "Request" bar, without a model (system 1).
//   Reminder: "remind me Friday to follow up with Hugo", "tomorrow 2pm", "in 2 hours", "every Monday at 9am"
//     What the person types is parsed in French ("rappelle-moi vendredi de relancer Hugo", "demain 14h", "dans 2 heures",
//     "tous les lundis a 9h"), English, and the most common German and Portuguese words.
//     At the due time: a notification on the phone + an urgent task in OpenForeman; a recurring reminder reschedules itself.
//   PR watch: "tell me when Camille's PR is merged" -> the PR is handed to code.js (CI, review, merge: card and
//     notification), found with `gh` (author, number or words of the title), without a model.
//   Reply watch: "let me know when Inès replies" -> checked by the "To reply" collector at every sweep.
// Data: data/reminders.json, data/watches.json.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const C = require('./config');
const { t, base, locale } = require('./i18n');
const DATA = C.DATA, RFILE = path.join(DATA, 'reminders.json'), WFILE = path.join(DATA, 'watches.json');
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; } };
const write = (f, v) => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(f + '.tmp', f); };
const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
// Lowercase without accents, SAME LENGTH as the original text (to cut the date pieces out of the text).
const foldKeep = (s) => [...String(s)].map((c) => c.normalize('NFD')[0].toLowerCase()).join('').replace(/[’]/g, "'");

// ---------- dates typed by the person: French, English, German, Portuguese (folded: lowercase, no accents) ----------
const DAYMAP = { // weekday name -> Date#getDay()
  dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6,
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
  sonntag: 0, montag: 1, dienstag: 2, mittwoch: 3, donnerstag: 4, freitag: 5, samstag: 6,
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
const MONTHMAP = {
  janvier: 0, fevrier: 1, mars: 2, avril: 3, mai: 4, juin: 5, juillet: 6, aout: 7, septembre: 8, octobre: 9, novembre: 10, decembre: 11,
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
  januar: 0, februar: 1, marz: 2, juni: 5, juli: 6, oktober: 9, dezember: 11,
  janeiro: 0, fevereiro: 1, marco: 2, abril: 3, maio: 4, junho: 5, julho: 6, agosto: 7, setembro: 8, outubro: 9, novembro: 10, dezembro: 11 };
const alt = (o) => Object.keys(o).sort((x, y) => y.length - x.length).join('|');
const DAYRE = `(?:${alt(DAYMAP)})(?:-feira)?`, MONTHRE = alt(MONTHMAP);
const NUMWORDS = { un: 1, une: 1, deux: 2, trois: 3, a: 1, an: 1, one: 1, two: 2, three: 3, ein: 1, eine: 1, zwei: 2, drei: 3, um: 1, uma: 1, dois: 2, duas: 2, tres: 3 };
// unit of a duration -> 'm' minutes, 'h' hours, 'd' days, 'w' weeks (fr, en, de, pt)
const unitKind = (u) => /^(sem|we|woc)/.test(u) ? 'w' : /^(h|st)/.test(u) ? 'h' : /^(j|d|t)/.test(u) ? 'd' : 'm';
const pad2 = (n) => String(n).padStart(2, '0');
const timeStr = (h, m) => base === 'fr' ? `${pad2(h)} h${m ? pad2(m) : ''}` : new Date(2000, 0, 1, h, m).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
const dayName = (dow) => new Date(2023, 0, 1 + dow).toLocaleDateString(locale, { weekday: 'long' }); // 2023-01-01 is a Sunday
const fmt = (d) => { const s = d.toLocaleString(locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); return base === 'fr' ? s.replace(':', ' h ').replace(/ h 00$/, ' h') : s; };
// Returns { at: Date, repeat, rest }; rest = the text without the date words (what to remind about).
function parseWhen(text, now = new Date()) {
  const src = String(text), cut = []; let f = foldKeep(src); // pieces to cut
  // a recognised piece is erased (replaced by spaces): the next rule cannot read it again
  const take = (re) => { const m = re.exec(f); if (m) { cut.push([m.index, m.index + m[0].length]); f = f.slice(0, m.index) + ' '.repeat(m[0].length) + f.slice(m.index + m[0].length); } return m; };
  let h = null, mi = 0, day = null, repeat = null, exact = null;
  // "dans 2 heures" / "in 2 hours" / "in 2 Stunden" / "em 2 horas"
  const dans = take(/\b(?:dans|in|em|daqui a) (\d+|une?|deux|trois|an?|one|two|three|eine?|zwei|drei|uma?|dois|duas|tres) ?(minutes?|min|heures?|h|jours?|semaines?|hours?|hrs?|days?|weeks?|minuten?|stunden?|tagen?|wochen?|minutos?|horas?|dias?|semanas?)\b/);
  if (dans) { const n = /^\d+$/.test(dans[1]) ? +dans[1] : NUMWORDS[dans[1]] || 1, k = unitKind(dans[2]);
    exact = new Date(now.getTime() + n * (k === 'm' ? 60e3 : k === 'h' ? 3600e3 : k === 'd' ? 864e5 : 7 * 864e5));
    exact.kind = k; }
  // "3pm", "at 3:30 pm"
  const ap = take(/\b(?:at |around |by )?(\d{1,2})(?::(\d{2}))? ?(am|pm)\b/);
  if (ap) { h = +ap[1] % 12 + (ap[3] === 'pm' ? 12 : 0); mi = ap[2] ? +ap[2] : 0; }
  // "14h", "14:30", "at 14:30", "um 14 Uhr", "as 14 horas"
  const tm = !ap && take(/\b(?:a|vers|pour|des|at|around|um|as)?\s*(\d{1,2})\s*(?:h|heures?|horas?|uhr|:)\s*(\d{2})?(?: ?uhr)?\b/);
  if (tm) { h = +tm[1]; mi = tm[2] ? +tm[2] : 0; }
  if (take(/\b(?:a |at )?(?:midi|noon|mittag|meio[- ]dia)\b/)) { h = 12; mi = 0; }
  if (take(/\b(?:ce soir|tonight|this evening|heute abend|hoje a noite|esta noite)\b/)) { day = 0; h ??= 19; }
  if (take(/\b(?:ce matin|this morning|heute morgen|hoje de manha|esta manha)\b/)) { day = 0; h ??= 9; }
  if (take(/\b(?:cet? ?(?:apres[- ]?midi|aprem)|this afternoon|heute nachmittag|esta tarde)\b/)) { day = 0; h ??= 14; }
  // "tous les lundis" / "every Monday" / "every day" / "jeden Montag" / "toda segunda"
  const every = take(new RegExp(`\\b(?:tous les|toutes les|chaque|every|each|jeden|jede|todos os|todas as|todo|toda) (jours?|matins?|soirs?|semaines?|day|morning|evening|week|tag|morgen|abend|woche|dias?|manha|noite|semana|${DAYRE}s?)\\b`))
    || take(/\b(everyday)\b/);
  if (every) { const w = every[1] === 'everyday' ? 'day' : every[1].replace(/s$/, '').replace(/-feira$/, '');
    if (/^(jour|day|tag|dia)$/.test(w)) repeat = { every: 'day' };
    else if (/^(matin|morning|morgen|manha|soir|evening|abend|noite)$/.test(w)) { repeat = { every: 'day' }; h ??= /^(soir|evening|abend|noite)$/.test(w) ? 19 : 9; }
    else if (/^(semaine|week|woche|semana)$/.test(w)) repeat = { every: 'week', dow: now.getDay() };
    else repeat = { every: 'week', dow: DAYMAP[w] };
    if (repeat.every === 'day') h ??= 9; }
  if (take(/\b(?:apres[- ]demain|day after tomorrow|ubermorgen|depois de amanha)\b/)) day = 2;
  else if (take(/\b(?:demain|tomorrow|morgen|amanha)\b/)) day = 1;
  else if (take(/\b(?:aujourd'hui|today|heute|hoje)\b/)) day = 0;
  if (take(/\b(?:la semaine prochaine|next week|nachste woche|proxima semana|semana que vem)\b/)) { day = ((8 - now.getDay()) % 7) || 7; h ??= 9; } // next Monday
  const wd = !repeat && take(new RegExp(`\\b(?:on |am )?(next |nachsten |proximo )?(${DAYRE})( prochain| next)?\\b`));
  if (wd) { const target = DAYMAP[wd[2].replace(/-feira$/, '')]; let diff = (target - now.getDay() + 7) % 7; if (diff === 0 || wd[1] || wd[3]) diff = diff || 7; day = diff; }
  // dates: "le 25 decembre", "on December 25th", "on the 25th of December", "am 25. Dezember", "dia 25 de dezembro", "le 25/12" (day/month)
  let dm = null, m;
  if ((m = take(new RegExp(`\\b(?:le|on|am|em|dia|the) ?(?:the )?(\\d{1,2})(?:er|st|nd|rd|th|\\.)?(?: of| de)? (${MONTHRE})\\b`)))) dm = [+m[1], MONTHMAP[m[2]]];
  else if ((m = take(new RegExp(`\\b(?:on )?(${MONTHRE}) (\\d{1,2})(?:st|nd|rd|th)?\\b`)))) dm = [+m[2], MONTHMAP[m[1]]];
  else if ((m = take(/\b(?:le|on|am|dia) (\d{1,2})\/(\d{1,2})\b/))) dm = [+m[1], +m[2] - 1];
  let at;
  if (exact) { at = exact; if (exact.kind === 'd' || exact.kind === 'w') at.setHours(h ?? 9, h != null ? mi : 0, 0, 0); }
  else if (repeat) { at = new Date(now); at.setHours(h ?? 9, h != null ? mi : 0, 0, 0);
    if (repeat.every === 'week') { let diff = (repeat.dow - now.getDay() + 7) % 7; at.setDate(at.getDate() + diff); }
    if (at <= now) at.setDate(at.getDate() + (repeat.every === 'day' ? 1 : 7)); }
  else if (dm) { at = new Date(now.getFullYear(), dm[1], dm[0], h ?? 9, h != null ? mi : 0);
    if (at < now) at.setFullYear(at.getFullYear() + 1); }
  else if (day != null || h != null) { at = new Date(now); at.setDate(at.getDate() + (day || 0)); at.setHours(h ?? 9, h != null ? mi : 0, 0, 0);
    if (at <= now && day == null) at.setDate(at.getDate() + 1); } // "at 2pm" already past: tomorrow
  else return null;
  if (repeat && h != null) repeat.h = h, repeat.m = mi; else if (repeat) repeat.h = at.getHours(), repeat.m = at.getMinutes();
  // the rest: without the date words nor the opening phrase
  let rest = src; for (const [a, b] of cut.sort((x, y) => y[0] - x[0])) rest = rest.slice(0, a) + ' ' + rest.slice(b);
  rest = rest.replace(/^\s*(rappelle[- ]moi|rappelle moi|fais[- ]moi penser|pense à me rappeler|rappel|remind me|set a reminder|reminder|erinnere mich|erinner mich|erinnerung|lembra-me|lembre-me|me lembre|lembrete)\s*/i, '').replace(/^\s*(de |d'|d’|à |qu'|qu’|que |pour |to |that |about |zu |dass |an |para )/i, '')
    .replace(/\s+([,.;!?])/g, '$1').replace(/\s{2,}/g, ' ').replace(/^[\s,:;-]+|[\s,:;-]+$/g, '');
  return { at, repeat, rest: rest.charAt(0).toUpperCase() + rest.slice(1) };
}

// ---------- reminders ----------
const reminders = () => read(RFILE);
function addReminder(text, now = new Date()) {
  const w = parseWhen(text, now); if (!w) return null;
  const r = { id: id(), text: w.rest || text, at: w.at.toISOString(), repeat: w.repeat, created: now.toISOString(), active: true };
  const all = reminders(); all.push(r); write(RFILE, all);
  return { ...r, when: w.repeat ? (w.repeat.every === 'day' ? t('every day at {time}', { time: timeStr(w.repeat.h, w.repeat.m) }) : t('every {day} at {time}', { day: dayName(w.repeat.dow), time: timeStr(w.repeat.h, w.repeat.m) })) : fmt(w.at) };
}
function cancelReminder(rid) { const all = reminders(), r = all.find((x) => x.id === rid); if (r) { r.active = false; write(RFILE, all); } return { ok: !!r }; }
// Call every minute: returns the reminders that came due (and reschedules the recurring ones).
function due(now = new Date()) {
  const all = reminders(), out = [];
  for (const r of all) { if (!r.active || new Date(r.at) > now) continue; out.push({ ...r });
    if (r.repeat) { const n = new Date(r.at); do n.setDate(n.getDate() + (r.repeat.every === 'day' ? 1 : 7)); while (n <= now); r.at = n.toISOString(); } else { r.active = false; r.firedAt = now.toISOString(); } }
  if (out.length) write(RFILE, all); return out;
}

// ---------- watches ----------
const watches = () => read(WFILE);
const gh = (args) => new Promise((ok, ko) => execFile('gh', args, { timeout: 30000 }, (e, so) => (e ? ko(e) : ok(so))));
const MY_LOGINS = ((C.cfg.github && C.cfg.github.logins) || []).map((l) => String(l).toLowerCase()).filter(Boolean); // their GitHub logins, for "my PR"
const REPOS = (C.cfg.github && C.cfg.github.repos) || []; // GitHub repositories "owner/name" where to look for a PR to watch
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Finds the targeted PR: "PR 4331", "Camille's PR", "my transcript PR" (or French "la PR de Camille"). Returns { pr, others } or null.
async function findPr(text) {
  const f = fold(text), n = /\b(?:pr|pull request|#)\s*#?(\d{3,6})\b/.exec(f);
  const prs = [];
  for (const repo of REPOS) { try { for (const p of JSON.parse(await gh(['pr', 'list', '-R', repo, '--state', 'open', '--limit', '60', '--json', 'number,title,author,url,updatedAt']))) prs.push({ ...p, repo }); } catch {} }
  if (n) { const p = prs.find((x) => String(x.number) === n[1]); if (p) return { pr: p, others: [] }; }
  const mine = /\b(ma|mes|mon|my|mein|meine|minha|meu) (pr|pull)/.test(f);
  const words = f.split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !['quand', 'mergee', 'merge', 'fusionnee', 'relue', 'review', 'previens', 'moi', 'dis', 'est', 'sera', 'when', 'merged', 'tell', 'notify', 'know', 'once', 'gets', 'done', 'finished', 'ready', 'pull', 'request', 'reviewed', 'that'].includes(w));
  const scored = prs.map((p) => { const who = fold(`${p.author.login} ${p.author.name || ''}`), title = fold(p.title); let s = 0;
    if (mine && MY_LOGINS.some((l) => who.includes(l))) s += 3;
    for (const w of words) { if (who.split(/\s+/).some((x) => x.startsWith(w))) s += 4; if (title.includes(w)) s += 1; }
    return { p, s }; }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || b.p.updatedAt.localeCompare(a.p.updatedAt));
  if (!scored.length) return null;
  return { pr: scored[0].p, others: scored.slice(1, 4).filter((x) => x.s === scored[0].s).map((x) => x.p) };
}
async function addWatch(text, work) {
  const f = fold(text);
  if (/\b(pr|pull request|merge|mergee|fusionn|relue|review|approv|ci\b|checks?\b)/.test(f)) {
    const r = await findPr(text); if (!r) return { ok: false, said: t('I could not find the PR. Give its number ("PR 4331").') };
    await work.watch(r.pr.url, { from: 'demande', wish: text });
    const w = { id: id(), kind: 'pr', text, url: r.pr.url, title: r.pr.title, created: new Date().toISOString(), active: true }; const all = watches(); all.push(w); write(WFILE, all);
    return { ok: true, watchId: w.id, said: t('I am watching PR #{number} "{title}" ({author}): CI, review and merge', { number: r.pr.number, title: r.pr.title, author: r.pr.author.name || r.pr.author.login }), others: r.others.map((p) => ({ number: p.number, title: p.title, url: p.url })) };
  }
  const who = [/\bquand ([a-z-]+) (?:me )?(?:repond|ecrit|a repondu|reviendra|revient|valide|confirme)/, /\bwhen ([a-z-]+) (?:replies|reply|replied|answers|answered|responds|responded|writes|wrote|gets back|confirms|confirmed|approves|approved)/,
    /\bwenn ([a-z-]+) (?:antwortet|schreibt|zuruckschreibt|bestatigt)/, /\bquando (?:o |a )?([a-z-]+) (?:responder|responde|escrever|escreve|confirmar|confirma)/].map((re) => re.exec(f)).find(Boolean);
  if (who) { const name = who[1].charAt(0).toUpperCase() + who[1].slice(1);
    const w = { id: id(), kind: 'reply', person: name, text, created: new Date().toISOString(), active: true }; const all = watches(); all.push(w); write(WFILE, all);
    return { ok: true, watchId: w.id, said: t('I will let you know when {name} replies (checked at every message sweep: 9, 11, 14, 16 and 18h)', { name }) }; }
  return { ok: false, said: t('I do not know how to watch that yet (a PR, a PR\'s CI, or someone\'s reply).') };
}
const replyWatches = () => watches().filter((w) => w.active && w.kind === 'reply');
function closeWatch(wid, hit) { const all = watches(), w = all.find((x) => x.id === wid); if (w) { w.active = false; w.hit = hit || null; w.closedAt = new Date().toISOString(); write(WFILE, all); } return w; }

module.exports = { parseWhen, addReminder, cancelReminder, due, reminders, addWatch, findPr, replyWatches, closeWatch, watches, fmt };
