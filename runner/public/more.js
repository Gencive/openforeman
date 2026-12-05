// Rest of OpenForeman page (loaded just before the main script of index.html, whose tools it uses: h, $, api, data…).
// Contains: an agent's action log and cost, quick capture, global search, the "To reply" view, the actionable agenda,
// live metrics, the weekly review. Each function is called by index.html, which first checks that it exists.
'use strict';

// ---------- small tools ----------
const euro = (usd) => usd == null ? '' : (usd < 0.01 ? '< 0.01' : usd.toLocaleString(BRIEF_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })) + ' $';
const dur = (ms) => { if (!ms) return ''; const s = Math.round(ms / 1000); return s < 60 ? t('{s} s', { s }) : t('{m} min {s}', { m: Math.floor(s / 60), s: String(s % 60).padStart(2, '0') }); };
// Usage: agents run on the subscription, so we show tokens (sent + received, without re-read cache) and the share of the quota.
const used = (k) => k ? (k.in || 0) + (k.out || 0) + (k.cacheWrite || 0) : 0;
// fmtNum: the short number alone ("12 k", "1.2 M"); fmtTok: the same followed by "tokens".
const fmtNum = (n) => !n ? '' : n < 1000 ? String(n) : n < 1e6 ? t('{n} k', { n: Math.round(n / 1000) }) : t('{n} M', { n: (n / 1e6).toLocaleString(BRIEF_LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
const fmtTok = (n) => !n ? '' : t('{n} tokens', { n: fmtNum(n) });
const tokText = (k) => fmtTok(used(k));
const tokTitle = (k) => k ? t('Sent {sent}, received {received}, re-read from cache {cached}', { sent: k.in + k.cacheWrite, received: k.out, cached: k.cacheRead }) : '';
const costText = (r) => [r.model && (MODEL_FR[r.model] || r.model).split(' (')[0], tokText(r.tokens)].filter(Boolean).join(' · ');
const pct = (x) => t('{n}%', { n: Math.round((x || 0) * 100) });
// "resets at 14:00" / "resets Monday at 14:00": the whole phrase, so each language orders it its own way.
const resetAt = (iso) => { if (!iso) return ''; const d = new Date(iso), same = d.toDateString() === new Date().toDateString(), time = d.toLocaleTimeString(BRIEF_LOCALE, { hour: '2-digit', minute: '2-digit' });
  return same ? t('resets at {time}', { time }) : t('resets {day} at {time}', { day: d.toLocaleDateString(BRIEF_LOCALE, { weekday: 'long' }), time }); };
// Subscription quota, as Claude Code announced it at the last launch.
function renderPlan() {
  const p = data.plan || {}, box = $('#planBox'); box.hidden = !(p.fiveHour || p.week); if (box.hidden) return;
  // a window whose reset time has passed started again from zero: the old figure is worth nothing
  const bar = (label, w) => { if (!w) return null; const over = w.resetsAt && Date.parse(w.resetsAt) < Date.now(), u = over ? 0 : w.used;
    return h('div', { class: 'quota' + (u >= 0.9 ? ' bad' : u >= 0.7 ? ' warn' : '') }, h('div', { class: 'ql' }, h('span', {}, label), h('b', {}, over ? '…' : pct(u))),
      h('div', { class: 'qb' }, h('i', { style: `width:${Math.min(100, Math.round(u * 100))}%` })), h('div', { class: 'qr' }, over ? t('reset, checking…') : resetAt(w.resetsAt))); };
  box.title = t('Click to check now');
  box.onclick = async () => { try { await api('/api/plan/refresh', { method: 'POST' }); toast(t('Checking the quota')); setTimeout(load, 6000); } catch (e) { toast(t('Failed: {error}', { error: e.message })); } };
  box.replaceChildren(...[h('b', { class: 'qt' }, t('Claude subscription')), bar(t('5 hours'), p.fiveHour), bar(t('Week'), p.week), h('div', { class: 'qr' }, p.refreshing ? t('checking…') : t('checked {ago}', { ago: ago(p.at) }))].filter(Boolean));
}

const busy = async (btn, fn) => { btn.disabled = true; btn.classList.add('busy'); try { await fn(); } catch (e) { toast(t('Failed: {error}', { error: e.message })); } finally { if (btn.isConnected) { btn.disabled = false; btn.classList.remove('busy'); } } };

// ---------- an agent's action log ----------
// "What the agent did": the list comes from the server (commands, files, agenda, tickets, drafts, routines, Chrome).
function actionsEl(r, max) {
  const list = (r && r.actions) || []; if (!list.length) return null;
  const shown = max ? list.slice(0, max) : list, rest = list.length - shown.length;
  return h('div', { class: 'didlist' }, h('b', {}, t('What the agent did ({n})', { n: list.length })),
    h('ul', {}, shown.map((a) => h('li', {}, a)), rest > 0 ? h('li', { class: 'more' }, tn(rest, 'and {n} more: see the full answer', 'and {n} more: see the full answer')) : null));
}

// ---------- what is still running on the server (to come back for the result) ----------
function morePending() {
  return (data.plan || {}).refreshing || (data.github || {}).refreshing || Object.values(data.jobs || {}).some((j) => j.running) || Object.values(data.agenda || {}).some((a) => a.status === 'running')
    || ((data.inbox || {}).items || []).some((x) => x.sent && x.sent.status === 'running');
}

// ---------- quick capture ----------
function initMore() {
  const form = $('#capture'), input = $('#captureInput');
  form.addEventListener('submit', async (e) => { e.preventDefault(); const text = input.value.trim(); if (!text) return input.focus();
    await busy($('#captureBtn'), async () => { await demande(text); input.value = ''; }); });
  $('#q').addEventListener('input', renderSearch);
  $('#q').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.value.trim()) { e.preventDefault(); const v = e.target.value.trim(); e.target.value = ''; e.target.dispatchEvent(new Event('input')); demande(v); return; } if (e.key === 'Escape') { e.target.value = ''; e.target.dispatchEvent(new Event('input')); e.target.blur(); } });
  document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); $('#q').focus(); $('#q').select(); } });
  initFiles();
  // text areas that grow with their content (answer to an agent, prompt, sending, proposed reply)
  document.addEventListener('input', (e) => { const ta = e.target; if (ta.tagName === 'TEXTAREA' && ta.closest('.follow, .prompt, .sendbox, .inb, .annot-foot')) autoGrow(ta); });
  document.addEventListener('focusin', (e) => { if (e.target.tagName === 'TEXTAREA' && e.target.closest('.follow')) autoGrow(e.target); });
  loadAsks();
  $('#learnReflect').addEventListener('click', (e) => busy(e.currentTarget, async () => { await api('/api/memoire/reflect', { method: 'POST' }); toast(t('Reflection started (about a minute)')); setTimeout(loadLearn, 1500); }));
  $('#projNew').addEventListener('click', () => { projFormOpen = !projFormOpen; renderProjects(); });
  $('#weekSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; weekOff = Number(b.dataset.w); document.querySelectorAll('#weekSeg button').forEach((c) => c.classList.toggle('on', c === b)); renderWeek(); });
}
function renderMore() { renderInbox(); renderPrs(); renderLive(); renderWeek(); renderSearch(); renderPlan(); renderProjects(); loadLearn(); renderDemande(); }

// ---------- global search: tasks, agent answers, meetings, summaries, messages to reply to ----------
function renderSearch() {
  const box = $('#results'), q = $('#q').value.trim().toLowerCase(); box.hidden = q.length < 2; if (box.hidden) return;
  const snip = (text) => { const s = String(text || ''), i = s.toLowerCase().indexOf(q); if (i < 0) return null; const a = Math.max(0, i - 50); return (a ? '…' : '') + s.slice(a, i + q.length + 90).replace(/\s+/g, ' ') + (i + q.length + 90 < s.length ? '…' : ''); };
  const groups = [[t('Tasks'), []], [t('Agent answers'), []], [t('Meetings'), []], [t('Daily brief'), []], [t('To reply'), []]];
  for (const task of data.tasks || []) {
    const hit = snip(task.title) ? (task.context || '') : snip(task.context) || snip((task.notes || []).map((n) => n.text).join(' · '));
    if (snip(task.title) || hit) groups[0][1].push({ title: task.title, text: hit || '', tag: STATUS.find((x) => x[0] === task.status)[1], go: () => drawer(task) });
    for (const r of task.runs || []) { const s = snip(r.result) || snip(r.digest && r.digest.summary); if (s) groups[1][1].push({ title: task.title, text: s, tag: ago(r.ended || r.started), go: () => drawer(task) }); }
  }
  for (const m of data.meetings || []) { const s = snip(m.title) ? m.recap : snip(m.recap) || snip(m.decisions) || snip(m.actions); if (s) groups[2][1].push({ title: m.title, text: s, tag: m.date, go: () => setView('meetings') }); }
  for (const x of data.sections || []) { const s = snip(x.title) ? x.text : snip(x.text); if (s) groups[3][1].push({ title: x.title, text: s, go: () => setView('digest') }); }
  for (const x of (data.inbox || {}).items || []) { const s = snip(x.from) || snip(x.subject) ? x.excerpt : snip(x.excerpt); if (s) groups[4][1].push({ title: `${x.from} · ${x.subject || ''}`, text: s, go: () => setView('inbox') }); }
  const total = groups.reduce((n, g) => n + g[1].length, 0);
  box.replaceChildren(h('div', { class: 'cardh' }, h('h2', {}, total ? tn(total, '{n} result', '{n} results') : t('No results')), h('div', { class: 'right' }, h('button', { class: 'linkbtn', onclick: () => { $('#q').value = ''; $('#q').dispatchEvent(new Event('input')); } }, t('Close')))),
    ...groups.filter((g) => g[1].length).map(([name, list]) => h('div', { class: 'rgroup' }, h('div', { class: 'day' }, `${name} (${list.length})`),
      list.slice(0, 6).map((r) => h('button', { class: 'ritem', onclick: () => { r.go(); } }, h('b', {}, r.title), r.tag ? h('span', { class: 'src' }, ' · ' + r.tag) : null, h('p', {}, r.text))))));
}

// ---------- "To reply" view ----------
function renderInbox() {
  const inbox = data.inbox || { items: [] }, job = (data.jobs || {}).inbox || {}, items = inbox.items || [], open = items.filter((x) => !(x.sent && x.sent.status === 'done'));
  const badge = $('#navInbox'); badge.textContent = open.length; badge.hidden = !open.length; $('#inboxN').textContent = open.length; $('#inboxCard').classList.toggle('quiet', !items.length);
  $('#inboxMeta').textContent = job.running ? t('Checking…') : job.at ? t('Slack and Gmail, checked {ago}', { ago: ago(job.at) }) : t('No check yet. Runs at {hours} on weekdays, or "Refresh".', { hours: (job.hours || []).map((x) => x + ':00').join(', ') });
  const btn = $('#inboxRefresh'); btn.disabled = !!job.running; btn.classList.toggle('busy', !!job.running);
  btn.onclick = () => busy(btn, async () => { await api('/api/jobs/inbox/run', { method: 'POST' }); toast(t('Check started (one to three minutes)')); await load(); });
  const box = $('#inboxList'); box.replaceChildren();
  if (job.error) box.append(h('div', { class: 'empty' }, t('The last check failed: {error}', { error: job.error })));
  for (const x of items) box.append(inboxCard(x));
  if (!items.length && !job.error) box.append(h('div', { class: 'empty' }, job.at ? t('Nobody is waiting for a reply.') + ' ' + (inbox.notes || '') : t('Nothing for now.')));
}
function inboxCard(x) {
  const key = 'inbox:' + x.id, ta = h('textarea', { rows: '3' }); ta.value = drafts.has(key) ? drafts.get(key) : (x.sent ? x.sent.text : x.proposed) || '';
  ta.addEventListener('input', () => drafts.set(key, ta.value));
  const slack = x.source === 'slack', st = x.sent, done = st && st.status === 'done';
  const dismiss = async () => { await api('/api/inbox/dismiss', { method: 'POST', body: { id: x.id } }); drafts.delete(key); await load(); };
  return h('div', { class: 'card inb' + (x.urgent ? ' urgent' : '') },
    h('div', { class: 'agh' }, h('span', { class: 'st ' + (slack ? 'run' : 'today') }, slack ? 'Slack' : t('Mail')), h('b', {}, x.from), x.urgent ? h('span', { class: 'st urgent' }, t('Today')) : null,
      h('span', { class: 'when' }, x.when && !isNaN(Date.parse(x.when)) ? ago(x.when) : '', safeUrl(x.url) ? ' · ' : '', safeUrl(x.url) ? ext(x.url, t('Open')) : '')),
    x.subject ? h('p', { class: 'agq' }, x.subject) : null, h('p', { class: 'agsum' }, x.excerpt),
    done ? h('div', { class: 'digest' }, h('b', {}, slack ? t('Sent.') + ' ' : t('Draft created.') + ' '), st.result) : ta,
    st && st.status === 'running' ? h('p', { class: 'agnext' }, slack ? t('Sending…') : t('Creating the draft…')) : null,
    st && ['error', 'stopped'].includes(st.status) ? h('p', { class: 'agnext', style: 'color:var(--red)' }, t('Failed: {error}', { error: st.result || t('try again') })) : null,
    h('div', { class: 'agact' },
      done ? h('button', { class: 'pill outline sm', onclick: dismiss }, t('Remove from the list')) : h('button', { class: 'pill primary sm', disabled: (st && st.status === 'running') || null,
        onclick: (e) => busy(e.currentTarget, async () => { await api('/api/inbox/send', { method: 'POST', body: { id: x.id, text: ta.value } }); drafts.delete(key); toast(slack ? t('Sending') : t('Preparing the draft')); await load(); }) }, slack ? t('Send on Slack') : t('Create the Gmail draft')),
      done ? null : h('button', { class: 'linkbtn', onclick: (e) => busy(e.currentTarget, async () => { await api('/api/tasks/quick', { method: 'POST', body: { text: t('Reply to {from}: {subject}. {excerpt}', { from: x.from, subject: x.subject || '', excerpt: x.excerpt }) } }); await dismiss(); toast(t('Turned into a task')); }) }, t('Make it a task')),
      done ? null : h('button', { class: 'linkbtn', onclick: dismiss }, t('Ignore'))));
}

// ---------- "PR" view: to review, and the state of mine ----------
const DAY = 864e5;
function prChips(p, mineList) {
  const c = (cls, text, title) => h('span', { class: 'prc ' + cls, title: title || '' }, text), out = [];
  if (p.draft) out.push(c('mute', t('Draft')));
  if (p.ci === 'SUCCESS') out.push(c('ok', t('CI OK'))); else if (p.ci === 'FAILURE' || p.ci === 'ERROR') out.push(c('bad', t('CI failing'))); else if (p.ci === 'PENDING' || p.ci === 'EXPECTED') out.push(c('wait', t('CI running')));
  if (mineList) {
    const approved = p.reviews.filter((r) => r.state === 'APPROVED').map((r) => r.who), changes = p.reviews.filter((r) => r.state === 'CHANGES_REQUESTED').map((r) => r.who);
    if (changes.length) out.push(c('bad', t('Changes requested by {who}', { who: changes.join(', ') })));
    if (p.decision === 'APPROVED') out.push(c('ok', approved.length ? t('Approved by {who}', { who: approved.join(', ') }) : t('Approved')));
    else if (approved.length) out.push(c('ok', t('Approved by {who}', { who: approved.join(', ') })));
    if (p.requested.length) out.push(c('wait', t('Waiting for {who}', { who: p.requested.join(', ') })));
    else if (!p.reviews.length && !p.draft) out.push(c('bad', t('No reviewer requested')));
    const commented = p.reviews.filter((r) => r.state === 'COMMENTED').map((r) => r.who); if (commented.length && !changes.length) out.push(c('mute', t('Commented by {who}', { who: commented.join(', ') })));
    if (p.decision === 'APPROVED' && p.ci === 'SUCCESS' && !p.threads) out.push(c('ok', t('Ready to merge')));
  } else {
    if (p.again) out.push(c('wait', t('New commits since your review')));
    else if (p.myReview === 'CHANGES_REQUESTED') out.push(c('mute', t('You requested changes')));
    const others = p.reviews.filter((r) => r.who !== data.github.login && r.state === 'APPROVED').map((r) => r.who); if (others.length) out.push(c('ok', t('Already approved by {who}', { who: others.join(', ') })));
  }
  if (p.threads) out.push(c('wait', tn(p.threads, '{n} open thread', '{n} open threads')));
  return out;
}
function prRow(p, mineList) {
  const age = Math.floor((Date.now() - Date.parse(p.created)) / DAY);
  const meta = [`${p.repo} #${p.number}`, mineList ? null : p.author, t('updated {ago}', { ago: ago(p.updated) }), age >= 14 ? (age >= 60 ? tn(Math.round(age / 30), 'open for {n} month', 'open for {n} months') : tn(age, 'open for {n} day', 'open for {n} days')) : null, p.size ? tn(p.size, '{n} line', '{n} lines', { n: p.size.toLocaleString(BRIEF_LOCALE) }) : null].filter(Boolean).join(' · ');
  const review = mineList ? null : h('button', { class: 'linkbtn', title: t('Creates a task and starts an agent that reads the PR and prepares your remarks (it publishes nothing on GitHub)'), onclick: (e) => busy(e.currentTarget, async () => {
    const created = await api('/api/tasks', { method: 'POST', body: { title: t('Review {repo} #{number}: {title}', { repo: p.repo, number: p.number, title: p.title }).slice(0, 160), scope: DEF_SCOPE, urgency: 2, context: t('PR by {author}: {url}', { author: p.author, url: p.url }), label: t('Prepare the review'),
      prompt: `Prepare my review of the PR ${p.url} ("${p.title}", by ${p.author}).\nRead the description, the diff and the discussions with gh (gh pr view ${p.number} -R ${p.fullRepo} --comments, gh pr diff ${p.number} -R ${p.fullRepo}); if needed, look at the surrounding code in a worktree, never in my current checkout.\nDeliverable: in 3 sentences what the PR does, then the points to check or discuss, from most to least important, with file and line, and what can break elsewhere (other apps or modules that depend on this code).\nPublish nothing on GitHub: no comment, no approval. I review and post myself.` } });
    await load(); const made = byId(created.id); if (made) { await run(made); drawer(byId(created.id) || made); } }) }, t('Prepare the review'));
  return h('div', { class: 'pr' }, h('a', { class: 'prt', href: p.url, target: '_blank', rel: 'noopener' }, p.title), h('p', { class: 'prm' }, meta), h('div', { class: 'prs' }, ...prChips(p, mineList), review));
}
function renderPrs() {
  const g = data.github || { toReview: [], mine: [] }, badge = $('#navPrs'); if (!badge) return;
  badge.textContent = g.toReview.length; badge.hidden = !g.toReview.length;
  $('#prsMeta').textContent = g.error && !g.at ? t('GitHub does not answer: {error}', { error: g.error }) : g.at ? t('Open PRs active since {date}. Checked {ago}, every 3 minutes while the page is open.', { date: new Date(g.since + 'T12:00').toLocaleDateString(BRIEF_LOCALE, { day: 'numeric', month: 'long' }), ago: ago(g.at) }) : t('Reading GitHub…');
  const btn = $('#prsRefresh'); btn.onclick = () => busy(btn, async () => { await api('/api/github/refresh', { method: 'POST' }); await load(); });
  const fill = (box, n, list, mineList, none) => { $(n).textContent = list.length; $(box).replaceChildren(...(list.length ? list.map((p) => prRow(p, mineList)) : [h('p', { class: 'src' }, g.at ? none : '…')])); };
  fill('#prsReview', '#prsReviewN', g.toReview, false, t('Nobody is waiting for your review.'));
  fill('#prsMine', '#prsMineN', g.mine, true, t('No PR opened recently.'));
}

// ---------- actionable agenda ----------
// The agenda note says "perso"/"personal" for a private event (the regex reads both French and English notes).
const SCOPE_OF = (note) => (SCOPE.personal && /perso/i.test(note || '') ? 'personal' : DEF_SCOPE);
function eventActions(e, isToday) {
  const d = new Date(data.date + 'T12:00'); if (!isToday) d.setDate(d.getDate() + 1); const date = d.toLocaleDateString('sv-SE');
  const st = (data.agenda || {})[[date, e.time, e.title].join('|')];
  const respond = (response) => (ev) => busy(ev.currentTarget, async () => { await api('/api/agenda/respond', { method: 'POST', body: { title: e.title, time: e.time, date, note: e.note, response } }); toast(t('Answering')); await load(); });
  const prepare = (ev) => busy(ev.currentTarget, async () => {
    const created = await api('/api/tasks', { method: 'POST', body: { title: t('Prepare: {title}', { title: e.title }), scope: SCOPE_OF(e.note), due: date, urgency: isToday ? 1 : 2, context: t('Meeting on {day} at {time}.', { day: fmtDay(date), time: e.time }) + ' ' + (e.note || ''), label: t('Prepare the meeting'),
      prompt: `Prepare me for the meeting "${e.title}" on ${date} at ${e.time}.\nGather quickly: the last Granola meeting with the same people or on the same topic, my open tasks that relate to it (node ${window.BRIEF_CFG.root}/tools/tasks.js list --open), the recent Slack threads with the participants, and the description of the invitation in the calendar.\nDeliverable: 4 to 6 sentences. What it is about, where we left off, what will be expected from me, what I still have open with these people, a question to ask if useful.` } });
    await load(); const made = byId(created.id); if (made) { await run(made); drawer(byId(created.id) || made); } });
  return h('div', { class: 'evact' },
    st && st.status === 'running' ? h('span', { class: 'src' }, t('Answering…')) : st && st.status === 'done' ? h('span', { class: 'src ok' }, st.result || t('Answered')) : st ? h('span', { class: 'src', style: 'color:var(--red)' }, t('Failed: {error}', { error: st.result || t('try again') })) : null,
    e.tentative && !(st && ['running', 'done'].includes(st.status)) ? [h('button', { class: 'evbtn', onclick: respond('accepted') }, t('Accept')), h('button', { class: 'evbtn', onclick: respond('declined') }, t('Decline'))] : null,
    h('button', { class: 'evbtn ghosty', title: t('Starts an agent that prepares this meeting'), onclick: prepare }, t('Prepare')));
}

// ---------- live metrics ----------
function renderLive() {
  const box = $('#liveBox'), live = data.androidLive, job = (data.jobs || {}).android || {};
  const btn = h('button', { class: 'pill outline sm', disabled: job.running || null, onclick: (e) => busy(e.currentTarget, async () => { await api('/api/jobs/android/run', { method: 'POST' }); toast(t('Check started (two to five minutes)')); await load(); }) }, t('Refresh'));
  if (job.running) btn.classList.add('busy');
  const head = h('div', { class: 'cardh' }, h('h2', {}, t('Live')), h('span', { class: 'src' }, job.running ? t('checking…') : job.at ? t('checked {ago}', { ago: ago(job.at) }) + (tokText(job.tokens) ? ' · ' + tokText(job.tokens) : '') : t('no check yet')), h('div', { class: 'right' }, btn));
  if (!live) return box.replaceChildren(head, h('p', { class: 'src' }, job.error ? t('The last check failed: {error}', { error: job.error }) : t("Today's figures (RevenueCat, Crashlytics, Amplitude), checked at {hours} on weekdays, or on demand.", { hours: (job.hours || []).map((x) => x + ':00').join(', ') })));
  const table = (cols, rows) => h('div', { style: 'overflow-x:auto' }, h('table', { class: 'ftable' }, h('tr', {}, cols.map((c) => h('th', {}, c))), rows));
  box.replaceChildren(...[head, h('p', { style: 'margin:0 0 12px' }, h('b', {}, (live.verdict || '') + '. '), live.summary || ''),
    h('div', { class: 'metrics' }, (live.metrics || []).map((x) => h('div', { class: 'metric' }, h('span', {}, x.label), h('b', {}, x.value), x.delta ? h('span', { class: 'd' + (x.bad ? ' bad' : '') }, x.delta) : null))),
    (live.funnel || []).length ? h('div', { class: 'livesec' }, h('h3', {}, t('Trials and conversions')), h('ul', { class: 'funnel' }, live.funnel.map((x) => h('li', {}, h('b', {}, x.label + ': '), x.value, x.delta ? h('span', {}, x.delta) : null)))) : null,
    (live.crashes || []).length ? h('div', { class: 'livesec' }, h('h3', {}, t('Crashes affecting the most users (7 days)')), table([t('Issue'), t('Users'), t('Version')], live.crashes.map((c) => h('tr', {}, h('td', {}, safeUrl(c.url) ? ext(c.url, c.title) : c.title), h('td', {}, c.users || ''), h('td', {}, c.version || ''))))) : null,
    (live.versions || []).length ? h('div', { class: 'livesec' }, h('h3', {}, t('Most used versions')), table([t('Version'), t('Share of active users'), t('Crash-free'), ''], live.versions.map((v) => h('tr', {}, h('td', {}, h('b', {}, v.version)), h('td', {}, v.share || ''), h('td', {}, v.crashFree || ''), h('td', { style: 'color:var(--soft)' }, v.note || ''))))) : null,
    live.notes ? h('div', { class: 'foot' }, live.notes) : null].filter(Boolean));
}

// ---------- weekly review ----------
let weekOff = 0;
function renderWeek() {
  const now = new Date(), start = new Date(now); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + 7 * weekOff);
  const end = new Date(start); end.setDate(end.getDate() + 7); const inWeek = (iso) => { const ts = Date.parse(iso || 0); return ts >= start && ts < end; };
  const tasks = data.tasks || [], done = tasks.filter((task) => task.status === 'done' && inWeek(task.doneAt)).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const created = tasks.filter((task) => inWeek(task.created)), late = tasks.filter((task) => task.status !== 'done' && task.due && task.due < today());
  const stale = tasks.filter((task) => task.status !== 'done' && !task.kind && Date.parse(task.updated || task.created || 0) < Date.now() - 7 * 864e5 && !late.includes(task));
  const runs = tasks.flatMap((task) => (task.runs || []).filter((r) => inWeek(r.started)).map((r) => ({ ...r, task: task })));
  const tok = runs.reduce((n, r) => n + used(r.tokens), 0), reread = runs.reduce((n, r) => n + ((r.tokens || {}).cacheRead || 0), 0), time = runs.reduce((n, r) => n + (r.durationMs || 0), 0), plan = data.plan || {};
  const byModel = {}; for (const r of runs) { const k = r.model || 'fable'; (byModel[k] ||= { n: 0, cost: 0 }); byModel[k].n++; byModel[k].cost += r.cost || 0; }
  const acted = runs.reduce((n, r) => n + ((r.actions || []).length), 0);
  $('#weekMeta').textContent = t('From {start} to {end}.', { start: start.toLocaleDateString(BRIEF_LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }), end: new Date(end - 864e5).toLocaleDateString(BRIEF_LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }) });
  const tile = (label, value, sub) => h('div', { class: 'metric' }, h('span', {}, label), h('b', {}, value), sub ? h('span', { class: 'd', style: 'color:var(--soft);font-weight:500' }, sub) : null);
  const row = (task, extra) => h('div', { class: 'wrow' }, h('span', { class: 'mini s-' + task.scope }, (SCOPE[task.scope] || ['··'])[0]), h('button', { class: 'tasklink', onclick: () => drawer(task) }, task.title), extra ? h('span', { class: 'src' }, extra) : null);
  const list = (title, items, empty, extra) => h('div', { class: 'card' }, h('div', { class: 'cardh' }, h('h2', {}, title), h('span', { class: 'count' }, items.length)), items.length ? items.slice(0, 25).map((task) => row(task, extra(task))) : h('div', { class: 'empty' }, empty));
  const day = (iso) => new Date(iso).toLocaleDateString(BRIEF_LOCALE, { weekday: 'short', day: 'numeric' });
  $('#weekBody').replaceChildren(
    h('div', { class: 'metrics big' }, tile(t('Done'), done.length, Object.keys(SCOPE).map((s) => { const n = done.filter((task) => task.scope === s).length; return n ? `${n} ${SCOPE[s][1]}` : null; }).filter(Boolean).join(' · ')),
      tile(t('Created'), created.length, created.length > done.length ? t('more than done') : t('the list is not growing')), tile(t('Overdue'), late.length, late.length ? t('to reschedule or finish') : t('none')),
      tile(t('Agents started'), runs.length, Object.entries(byModel).map(([m, v]) => `${v.n} ${(MODEL_FR[m] || m).split(' (')[0]}`).join(' · ')), tile(t('Tokens used'), fmtNum(tok) || '0', [reread ? t('+ {n} re-read from cache', { n: fmtNum(reread) }) : '', dur(time) ? t('{duration} of work', { duration: dur(time) }) : ''].filter(Boolean).join(' · ')),
      plan.week ? tile(t('Weekly quota'), pct(plan.week.used), resetAt(plan.week.resetsAt)) : null, tile(t('Actions done'), acted, t('by the agents'))),
    h('div', { class: 'wgrid' }, list(t('Done this week'), done, t('Nothing done over this period.'), (task) => day(task.doneAt)),
      h('div', { class: 'col' }, list(t('Overdue'), late, t('No overdue task.'), (task) => t('due {day}', { day: fmtDay(task.due) })), list(t('No movement for 7 days'), stale, t('Nothing is lingering.'), (task) => STATUS.find((x) => x[0] === task.status)[1]))),
    // One line per task (the detail of each run is in the Agents view): where the time and the tokens went.
    (() => { const by = new Map(); for (const r of runs) { const x = by.get(r.task.id) || { task: r.task, n: 0, ms: 0, tok: 0, act: 0, models: new Set(), last: '' };
        x.n++; x.ms += r.durationMs || 0; x.tok += used(r.tokens); x.act += (r.actions || []).length; if (r.model) x.models.add((MODEL_FR[r.model] || r.model).split(' (')[0]); if (r.started > x.last) x.last = r.started; by.set(r.task.id, x); }
      const rows = [...by.values()].sort((a, b) => b.tok - a.tok);
      return h('div', { class: 'card' }, h('div', { class: 'cardh' }, h('h2', {}, t('Agents per task')), h('span', { class: 'count' }, rows.length)),
        rows.length ? h('div', { style: 'overflow-x:auto' }, h('table', { class: 'ftable' }, h('tr', {}, [t('Task'), t('Runs'), t('Models'), t('Duration'), t('Tokens'), t('Actions')].map((c) => h('th', {}, c))),
          rows.slice(0, 20).map((x) => h('tr', {}, h('td', {}, h('button', { class: 'tasklink', style: 'font-size:13px', onclick: () => drawer(x.task) }, x.task.title)), h('td', {}, x.n),
            h('td', {}, [...x.models].join(', ')), h('td', {}, dur(x.ms)), h('td', {}, fmtNum(x.tok)), h('td', {}, x.act || ''))))) : h('div', { class: 'empty' }, t('No agent started over this period.'))); })());
}

// ---------- files attached to a task ----------
// Photos, videos, PDFs… sent to the Mac and stored with the task; the agent receives their paths at each run or answer.
const sizeFr = (n) => { const dec = (x, d) => x.toLocaleString(BRIEF_LOCALE, { minimumFractionDigits: d, maximumFractionDigits: d });
  return n < 1024 ? t('{n} B', { n }) : n < 1048576 ? t('{n} KB', { n: Math.round(n / 1024) }) : n < 1073741824 ? t('{n} MB', { n: dec(n / 1048576, 1) }) : t('{n} GB', { n: dec(n / 1073741824, 2) }); };
const fileUrl = (task, name) => `/api/tasks/${encodeURIComponent(task.id)}/files/${encodeURIComponent(name)}`;
let uploading = null; // { name, done, total, index, count }
function uploadOne(task, file, onProgress) { return new Promise((ok, ko) => { const x = new XMLHttpRequest();
  x.open('POST', `/api/tasks/${encodeURIComponent(task.id)}/files`); x.setRequestHeader('X-Filename', encodeURIComponent(file.name || 'file')); x.setRequestHeader('Content-Type', 'application/octet-stream');
  x.upload.onprogress = (e) => onProgress(e.loaded, e.total || file.size);
  x.onload = () => { if (x.status === 200) return ok(); let msg = x.status; try { msg = JSON.parse(x.responseText).error || msg; } catch {} ko(new Error(msg)); };
  x.onerror = () => ko(new Error(t('connection lost'))); x.send(file); }); }
async function uploadFiles(task, list) {
  const files = [...(list || [])].filter((f) => f && f.size); if (!files.length || uploading) return;
  let ok = 0;
  for (let i = 0; i < files.length; i++) { const f = files[i]; uploading = { name: f.name, done: 0, total: f.size, index: i + 1, count: files.length }; paintUpload();
    try { await uploadOne(task, f, (done, total) => { uploading.done = done; uploading.total = total; paintUpload(); }); ok++; } catch (e) { toast(t('Failed for {name}: {error}', { name: f.name, error: e.message })); } }
  uploading = null; paintUpload(); if (ok) toast(tn(ok, 'File added', '{n} files added')); await load();
}
function paintUpload() { for (const el of document.querySelectorAll('.upbar')) { el.hidden = !uploading; if (!uploading) continue;
  const p = uploading.total ? Math.round((uploading.done / uploading.total) * 100) : 0;
  el.replaceChildren(h('span', {}, uploading.count > 1 ? t('Uploading {index}/{count} · {name} · {pct}', { index: uploading.index, count: uploading.count, name: uploading.name, pct: t('{n}%', { n: p }) }) : t('Uploading {name} · {pct}', { name: uploading.name, pct: t('{n}%', { n: p }) })), h('div', { class: 'qb' }, h('i', { style: `width:${p}%` }))); } }
function pickFiles(task) { const input = h('input', { type: 'file', multiple: true, style: 'display:none' }); document.body.append(input);
  input.addEventListener('change', () => { uploadFiles(task, input.files); input.remove(); }); input.click(); }
const CLIP = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M20 11.5l-8.2 8.2a5 5 0 01-7-7L13.5 4a3.3 3.3 0 014.7 4.7L9.8 17a1.7 1.7 0 01-2.4-2.4l7.6-7.6"/></svg>';
// Paperclip button next to an answer area.
function attachBtn(task) { return h('button', { class: 'ghost clip', type: 'button', title: t('Attach files (photo, video, PDF…)'), onclick: () => pickFiles(task) }, svgEl(CLIP)); }
// "Files" section of a task's panel.
function filesBox(task) {
  const files = task.files || [], lastRun = (task.runs || []).filter((r) => r.kind === 'agent').slice(-1)[0];
  const isNew = (f) => !lastRun || f.at > (lastRun.ended || lastRun.started);
  const box = h('div', { class: 'filesbox' }, h('div', { class: 'dlabel' }, files.length ? t('Files ({n})', { n: files.length }) : t('Files')),
    files.map((f) => h('div', { class: 'frow' }, /\.(png|jpe?g|gif|webp)$/i.test(f.name) ? h('img', { src: fileUrl(task, f.name), alt: '', loading: 'lazy' }) : h('span', { class: 'fico' }, (f.name.split('.').pop() || '?').slice(0, 4).toUpperCase()),
      h('a', { href: fileUrl(task, f.name), target: '_blank', rel: 'noopener' }, f.name), h('span', { class: 'src' }, sizeFr(f.size) + (lastRun && isNew(f) ? ' · ' + t('not sent yet') : '')),
      ANNOTABLE.test(f.name) ? h('button', { class: 'linkbtn', title: t('Circle, write with the stylus, then send back to the agent'), onclick: () => annotate(task, f) }, t('Annotate')) : null,
      h('button', { class: 'linkbtn', title: t('Remove this file'), onclick: async () => { await api(fileUrl(task, f.name), { method: 'DELETE' }); toast(t('File removed')); load(); } }, t('Remove')))),
    h('div', { class: 'upbar', hidden: true }),
    h('button', { class: 'dropzone', type: 'button', onclick: () => pickFiles(task) }, svgEl(CLIP), h('span', {}, t('Add files'), h('small', {}, t('photo, video, PDF… or drop them here; the agent receives them at the next run or at your next answer')))));
  setTimeout(paintUpload, 0); return box;
}
// Drop and paste into the open panel.
function initFiles() {
  const d = $('#drawer'), cur = () => openId && byId(openId);
  d.addEventListener('dragover', (e) => { if (cur() && [...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); d.classList.add('dropping'); } });
  d.addEventListener('dragleave', (e) => { if (!d.contains(e.relatedTarget)) d.classList.remove('dropping'); });
  d.addEventListener('drop', (e) => { d.classList.remove('dropping'); if (!cur() || !e.dataTransfer.files.length) return; e.preventDefault(); uploadFiles(cur(), e.dataTransfer.files); });
  d.addEventListener('paste', (e) => { const files = [...((e.clipboardData || {}).files || [])]; if (cur() && files.length) { e.preventDefault(); uploadFiles(cur(), files); } });
}


// ---------- stylus annotation ----------
// On a screenshot (or a frame of a paused video): circle, strike through, write by hand, then save an image
// "annot-…" stored with the task. "Save and send back" passes it to the agent with your comment (same conversation).
// Stylus (Apple Pencil): pressure sets the thickness; once a stylus has been used, finger and palm no longer draw.
const ANNOTABLE = /\.(png|jpe?g|gif|webp|mp4|mov|webm)$/i;
const INK = [[t('Red'), '#E5322D'], [t('Yellow'), '#FFC21A'], [t('Green'), '#1FA45B'], [t('White'), '#FFFFFF']];
let penSeen = false;
function annotate(task, f) {
  const isVideo = /\.(mp4|mov|webm)$/i.test(f.name), url = fileUrl(task, f.name);
  const strokes = []; let color = INK[0][1], thick = 1, W = 0, H = 0, frameAt = null, cur = null;
  const base = h('canvas', { class: 'annot-base' }), ink = h('canvas', { class: 'annot-ink' }), stage = h('div', { class: 'annot-stage' });
  const ctx = ink.getContext('2d'), bctx = base.getContext('2d');
  const note = h('textarea', { rows: '2', placeholder: t('Comment (optional): what you expect for the next iteration') });
  const lastRun = (task.runs || []).filter((r) => r.kind === 'agent').slice(-1)[0];
  const swatches = INK.map(([n, c]) => h('button', { class: 'sw' + (c === color ? ' on' : ''), title: n, style: `background:${c}`, onclick: (e) => { color = c; for (const b of bar.querySelectorAll('.sw')) b.classList.toggle('on', b === e.currentTarget); } }));
  const thickBtn = h('button', { class: 'pill outline sm', onclick: () => { thick = thick === 1 ? 2.4 : 1; thickBtn.textContent = thick === 1 ? t('Thin stroke') : t('Thick stroke'); } }, t('Thin stroke'));
  const undo = h('button', { class: 'pill outline sm', onclick: () => { strokes.pop(); redraw(); } }, t('Undo stroke'));
  const clear = h('button', { class: 'pill outline sm', onclick: () => { strokes.length = 0; redraw(); } }, t('Clear all'));
  const close = () => { ov.remove(); document.body.classList.remove('annot-open'); removeEventListener('resize', fit); };
  const bar = h('div', { class: 'annot-bar' }, h('button', { class: 'ghost', title: t('Close without saving'), onclick: () => { if (!strokes.length || confirmClose()) close(); } }, svgEl(ICON.close)),
    h('div', { class: 'annot-tools' }, swatches, thickBtn, undo, clear));
  const confirmClose = () => { const b = bar.querySelector('.ghost'); if (b.dataset.sure) return true; b.dataset.sure = '1'; toast(t('Tap the cross again to discard your annotations')); setTimeout(() => delete b.dataset.sure, 3000); return false; };
  // With an agent waiting for a follow-up: "Add to my answer" puts the annotated image and your comment in the answer
  // being prepared (several can be annotated), "Send now" sends everything that is waiting at once.
  const canFollow = !!(lastRun && lastRun.canFollow), pendingN = canFollow ? (task.files || []).filter((x) => x.at > (lastRun.ended || lastRun.started) && /^annot-/.test(x.name)).length : 0;
  const saveBtn = h('button', { class: 'pill outline', onclick: () => save(false) }, canFollow ? (pendingN ? t('Add to my answer ({n})', { n: pendingN + 1 }) : t('Add to my answer')) : t('Save'));
  const sendBtn = canFollow ? h('button', { class: 'pill primary', onclick: () => save(true) }, pendingN ? t('Send all {n} now', { n: pendingN + 1 }) : t('Send now')) : null;
  const foot = h('div', { class: 'annot-foot' }, note, h('div', { class: 'annot-btns' }, saveBtn, sendBtn));
  const ov = h('div', { class: 'annot' }, bar, stage, foot);
  document.body.append(ov); document.body.classList.add('annot-open');

  // Fits the display to the screen; both canvases keep the real size of the image (sharp export).
  function fit() { if (!W) return; const r = stage.getBoundingClientRect(), k = Math.min((r.width - 8) / W, (r.height - 8) / H, 4);
    for (const c of [base, ink]) { c.style.width = W * k + 'px'; c.style.height = H * k + 'px'; } }
  function setSize(w, h0) { const k = Math.min(1, 4096 / Math.max(w, h0)); W = Math.round(w * k); H = Math.round(h0 * k); for (const c of [base, ink]) { c.width = W; c.height = H; } fit(); }
  function startDrawing(src) { bctx.drawImage(src, 0, 0, W, H); stage.replaceChildren(h('div', { class: 'annot-sheet' }, base, ink)); fit(); }
  addEventListener('resize', fit);

  if (isVideo) { // pick the frame: play, pause at the right moment, then "Annotate this frame"
    const v = h('video', { src: url, controls: true, playsinline: true, preload: 'metadata', class: 'annot-video' });
    const pick = h('button', { class: 'pill primary', onclick: () => { if (!v.videoWidth) return toast(t('The video is not loaded yet'));
      v.pause(); frameAt = v.currentTime; setSize(v.videoWidth, v.videoHeight); startDrawing(v); pick.remove(); bar.querySelector('.annot-tools').hidden = false; } }, t('Annotate this frame'));
    bar.querySelector('.annot-tools').hidden = true; stage.append(h('div', { class: 'annot-pick' }, v, h('div', { class: 'src' }, t('Pause the video on the moment that is a problem.')), pick));
  } else { const img = new Image(); img.onload = () => { setSize(img.naturalWidth, img.naturalHeight); startDrawing(img); }; img.onerror = () => toast(t('Unreadable image')); img.src = url; }

  // ---- drawing ----
  const unit = () => Math.max(W, H) / 260;
  const P = (e) => { const r = ink.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height, p: e.pointerType === 'pen' ? Math.max(0.15, e.pressure || 0.5) : 0.5 }; };
  function seg(s, a, b) { ctx.strokeStyle = s.color; ctx.lineCap = ctx.lineJoin = 'round'; ctx.lineWidth = s.w * (0.35 + b.p * 1.3); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  function drawStroke(s) { const p = s.pts; if (p.length === 1) { ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(p[0].x, p[0].y, s.w * 0.8, 0, 7); ctx.fill(); return; } for (let i = 1; i < p.length; i++) seg(s, p[i - 1], p[i]); }
  function redraw() { ctx.clearRect(0, 0, W, H); strokes.forEach(drawStroke); }
  ink.addEventListener('pointerdown', (e) => { if (!W) return;
    if (e.pointerType === 'pen') penSeen = true; else if (e.pointerType === 'touch' && penSeen) return; // palm resting on the screen
    e.preventDefault(); try { ink.setPointerCapture(e.pointerId); } catch {} cur = { id: e.pointerId, color, w: unit() * thick, pts: [P(e)] }; strokes.push(cur); drawStroke(cur); });
  ink.addEventListener('pointermove', (e) => { if (!cur || e.pointerId !== cur.id) return; e.preventDefault();
    const co = e.getCoalescedEvents ? e.getCoalescedEvents() : []; for (const ev of co.length ? co : [e]) { const q = P(ev), last = cur.pts[cur.pts.length - 1]; if (Math.hypot(q.x - last.x, q.y - last.y) < 0.6) continue; cur.pts.push(q); seg(cur, last, q); } });
  const end = (e) => { if (cur && e.pointerId === cur.id) cur = null; };
  ink.addEventListener('pointerup', end); ink.addEventListener('pointercancel', end);

  // ---- saving ----
  async function save(send) { if (!W) return toast(t('Pick the frame to annotate first'));
    if (!strokes.length && !note.value.trim()) return toast(t('Nothing to save: circle or write something'));
    for (const b of [saveBtn, sendBtn]) if (b) { b.disabled = true; } (send ? sendBtn : saveBtn).classList.add('busy');
    try {
      const out = h('canvas'); out.width = W; out.height = H; const o = out.getContext('2d'); o.drawImage(base, 0, 0); o.drawImage(ink, 0, 0);
      const blob = await new Promise((ok) => out.toBlob(ok, 'image/png'));
      const stem = f.name.replace(/\.[^.]+$/, '').replace(/^annot-/, '');
      const hhmm = new Date().toTimeString().slice(0, 5).replace(':', 'h'), taken = new Set((task.files || []).map((x) => x.name));
      let name = `annot-${stem}${frameAt != null ? `-${frameAt.toFixed(1).replace('.', '-')}s` : ''}-${hhmm}.png`; // unique name: the message to the agent quotes this exact name
      for (let n = 2; taken.has(name); n++) name = name.replace(/(-\d+)?\.png$/, '') + `-${n}.png`;
      await uploadOne(task, new File([blob], name, { type: 'image/png' }), () => {});
      const said = note.value.trim(), where = frameAt != null ? ' ' + t('(at {s} s of {name})', { s: frameAt.toFixed(1), name: f.name }) : '';
      // A file you had just attached (not sent yet) is replaced by its annotated version: no duplicate.
      const pendingOriginal = canFollow && f.at > (lastRun.ended || lastRun.started) && !/^annot-/.test(f.name) && !/^proof-/.test(f.name);
      if (pendingOriginal) await api(fileUrl(task, f.name), { method: 'DELETE' }).catch(() => {});
      if (canFollow) {
        const HEAD = t('My annotations (circled or struck through = what is wrong, handwriting = my instructions):');
        let d = drafts.get(lastRun.id) || ''; if (!d.includes(HEAD)) d = (d.trim() ? d.trim() + '\n\n' : '') + HEAD;
        d += `\n- "${name}"${where}${said ? ': ' + said : ''}`; drafts.set(lastRun.id, d);
        if (send) { await api(`/api/runs/${lastRun.id}/followup`, { method: 'POST', body: { text: d + '\n' + t('Fix each point, then take a new screenshot of the same screens.') } }); drafts.delete(lastRun.id); toast(t('Annotations sent to the agent')); }
        else toast(t('Added to your answer: annotate other files or press "Reply"'));
      } else { if (said) await api(`/api/tasks/${encodeURIComponent(task.id)}`, { method: 'PATCH', body: { note: t('Annotation {name}: {note}', { name, note: said }) } }).catch(() => {}); toast(t('Annotation saved')); }
      close(); await load();
    } catch (e) { toast(t('Failed: {error}', { error: e.message })); for (const b of [saveBtn, sendBtn]) if (b) { b.disabled = false; b.classList.remove('busy'); } }
  }
}


// ---------- projects (data/projects.json): a code goal in one or several repositories, on its branch and in its working copy ----------
// Data: data.projects (projects.view() on the server, with the git state of each worktree). Creation and push:
// /api/projects routes (the server goes through tools/project.js). Tasks get attached by keywords, by the quick triage,
// by the agent itself, or here by hand ("Project" field of a task's panel).
let projFormOpen = false; let repoList = null;
const PSTATUS = [['active', t('Active')], ['paused', t('Paused')], ['done', t('Done')]];
function projectField(task) {
  const list = (data.projects || []).filter((p) => p.status === 'active' || p.id === task.project);
  const sel = h('select', { onchange: (e) => patch(task, { project: e.target.value || null }) }, h('option', { value: '' }, t('None')),
    list.map((p) => h('option', { value: p.id, selected: p.id === task.project || null }, p.name)));
  return h('label', { title: task.projectWhy ? t('Attached: {why}', { why: task.projectWhy }) : '' }, h('div', { class: 'dlabel' }, t('Project')), sel);
}
// New project: one or several repositories of the Mac (listed by the server), or a new repository.
function projForm() {
  const name = h('input', { placeholder: t('Project name (e.g. Upload iteration 3, Dashboard projects view)') }), desc = h('textarea', { rows: '2', placeholder: t('The goal in one or two sentences: used to attach tasks and to brief the agents') });
  const kw = h('input', { placeholder: t('Comma-separated keywords (ticket ABC-…, screen, feature)') }), branch = h('input', { placeholder: t('Branch (feature/<project> by default)') });
  const newRepo = h('input', { placeholder: t('Name of the new repository (created in ~/Documents)') }), direct = h('input', { type: 'checkbox' });
  const box = h('div', { class: 'repos' }, h('span', { class: 'src' }, t('Looking for repositories…'))), hint = h('div', { class: 'hint' });
  const mode = h('select', {}, h('option', { value: 'existing' }, t('In one or several existing repositories')), h('option', { value: 'new' }, t('In a new repository')));
  const directRow = h('label', { class: 'chk' }, direct, h('span', {}, t('Work directly in the repository, without a separate copy (for a tool that runs live, like the dashboard). Otherwise: a branch and a separate working copy.')));
  const checked = () => [...box.querySelectorAll('input[type=checkbox]:checked')].map((c) => c.value);
  const refresh = () => { const isNew = mode.value === 'new', sel = checked(), names = sel.map((p) => p.split('/').pop());
    box.hidden = isNew; newRepo.hidden = !isNew; branch.hidden = isNew || direct.checked; directRow.hidden = isNew || sel.length !== 1; if (sel.length !== 1) direct.checked = false;
    hint.className = 'hint'; hint.textContent = isNew ? t('A local git repository (README, first commit). At the first push, a private GitHub repository is created.')
      : sel.length ? (direct.checked ? t('Direct work in {repo}: no separate branch.', { repo: names[0] }) : t('One working copy per repository, on the branch {branch}.', { branch: branch.value || t('feature/<project>') })) : t('Pick at least one repository.'); };
  const paint = (list) => { box.replaceChildren(); let g = null;
    for (const r of list) { if (r.group !== g) { g = r.group; box.append(h('div', { class: 'grp' }, g)); }
      const c = h('input', { type: 'checkbox', value: r.path }); c.addEventListener('change', refresh);
      box.append(h('label', { title: r.path }, c, h('span', {}, r.name, ' ', h('small', {}, r.remote ? '' : '· ' + t('no GitHub'))))); }
    refresh(); };
  if (repoList) paint(repoList); else api('/api/repos').then((l) => { repoList = l; paint(l); }).catch((e) => box.replaceChildren(h('span', { class: 'src' }, t('Repository list unavailable: {error}', { error: e.message }))));
  mode.addEventListener('change', refresh); direct.addEventListener('change', refresh); branch.addEventListener('input', refresh);
  const go = h('button', { class: 'pill primary', onclick: () => busy(go, async () => { if (!name.value.trim()) { name.focus(); throw new Error(t('name missing')); }
    const isNew = mode.value === 'new', sel = checked();
    if (isNew && !newRepo.value.trim()) newRepo.value = name.value.trim();
    if (!isNew && !sel.length) throw new Error(t('pick at least one repository'));
    const p = await api('/api/projects', { method: 'POST', body: { name: name.value.trim(), description: desc.value.trim(), keywords: kw.value.split(',').map((x) => x.trim()).filter(Boolean),
      repos: isNew ? [] : sel, newRepo: isNew ? newRepo.value.trim() : undefined, direct: !isNew && direct.checked, branch: branch.value.trim() || undefined } });
    projFormOpen = false; repoList = null; toast(t('Project created: {repos}', { repos: p.repos.map((r) => r.repo).join(' + ') })); await load(); }) }, t('Create the project'));
  setTimeout(refresh, 0);
  return h('div', { class: 'card pform' }, name, desc, kw, mode, box, newRepo, directRow, branch, hint,
    h('div', {}, go, h('span', { class: 'src', style: 'margin-left:10px' }, t('Creating the working copies: up to a minute.'))));
}
// Reasons not worth showing next to a task. The French ones are what installs made before the move to English stored.
const OBVIOUS_WHY = /^(à la main|créée dans le (chantier|projet)|by hand|created in the project)$/;
function projCard(p) {
  const tasks = (data.tasks || []).filter((task) => task.project === p.id), open = tasks.filter((task) => task.status !== 'done');
  const st = h('select', { onchange: async (e) => { await api(`/api/projects/${p.id}`, { method: 'PATCH', body: { status: e.target.value } }); toast(t('Project updated')); load(); } }, PSTATUS.map(([v, l]) => h('option', { value: v, selected: p.status === v || null }, l)));
  const wts = (p.git || []).map((g) => [h('b', {}, g.repo),
    h('code', { title: t('Copy the path'), style: 'cursor:copy', onclick: () => { navigator.clipboard && navigator.clipboard.writeText(g.path); toast(t('Path copied')); } }, g.path.replace(/^\/Users\/[^/]+/, '~')),
    g.missing ? h('span', { class: 'warn' }, t('copy missing')) : h('span', { class: g.changed ? 'warn' : 'src' },
      g.direct ? t('direct · {branch}', { branch: g.branch || '?' }) : tn(g.commits, '{branch} · {n} commit since {base}', '{branch} · {n} commits since {base}', { branch: g.branch || '?', base: g.base }),
      g.changed ? ' · ' + tn(g.changed, '{n} uncommitted file', '{n} uncommitted files') : '', g.ahead ? ' · ' + t('{n} to push', { n: g.ahead }) : '',
      h('div', { class: 'gh' }, g.remote ? t('GitHub: {remote}', { remote: g.remote }) : t('Not on GitHub yet (private repository created at the first push)')))]);
  const noGh = (p.git || []).some((g) => !g.remote);
  const push = h('button', { class: 'pill outline sm', onclick: () => busy(push, async () => {
    if (!push.dataset.sure) { push.dataset.sure = '1'; push.textContent = noGh ? t('Confirm: create the private GitHub repository and push') : t('Confirm the push'); setTimeout(() => { if (push.isConnected) { delete push.dataset.sure; push.textContent = noGh ? t('Push (creates the private GitHub repository)') : t('Push to GitHub'); } }, 5000); return; }
    const r = await api(`/api/projects/${p.id}/push`, { method: 'POST' }); toast(r.map((x) => x.createdRemote ? t('{repo}: private repository created, {branch} pushed', { repo: x.repo, branch: x.pushed }) : t('{repo}: {branch} pushed', { repo: x.repo, branch: x.pushed })).join(' · ')); await load(); }) }, noGh ? t('Push (creates the private GitHub repository)') : t('Push to GitHub'));
  const add = h('input', { placeholder: t('New task in this project…') });
  const addGo = async () => { const title = add.value.trim(); if (!title) return add.focus(); await api('/api/tasks', { method: 'POST', body: { title, scope: DEF_SCOPE, project: p.id, projectWhy: t('created in the project') } }); add.value = ''; toast(t('Task added to the project')); load(); };
  add.addEventListener('keydown', (e) => { if (e.key === 'Enter') addGo(); });
  return h('div', { class: 'card proj' },
    h('div', { class: 'cardh' }, h('div', {}, h('h2', {}, p.name), h('div', { class: 'src' }, (p.repos || []).map((r) => r.repo).join(' + ') + ' · ' + t('created on {date}', { date: new Date(p.created).toLocaleDateString(BRIEF_LOCALE, { day: 'numeric', month: 'long' }) }))), h('div', { style: 'display:flex;gap:8px;align-items:center' }, p.status === 'active' ? push : null, st)),
    p.description ? h('p', { style: 'margin:8px 0 0' }, p.description) : null,
    (p.keywords || []).length ? h('div', { class: 'kw' }, p.keywords.map((k) => h('span', {}, k))) : null,
    h('div', { style: 'margin-top:10px' }, wts.map((row) => h('div', { class: 'wt' }, row))),
    h('div', { class: 'projtasks' }, h('div', { class: 'dlabel' }, tasks.length > open.length ? t('Tasks ({open} open, {done} done)', { open: open.length, done: tasks.length - open.length }) : t('Tasks ({open} open)', { open: open.length })),
      open.map((task) => h('button', { class: 'tasklink', onclick: () => drawer(task) }, task.title, task.projectWhy && !OBVIOUS_WHY.test(task.projectWhy) && ![t('by hand'), t('created in the project')].includes(task.projectWhy) ? h('span', { class: 'src' }, ` · ${task.projectWhy}`) : null))),
    p.status === 'active' ? h('div', { class: 'projadd' }, add, h('button', { class: 'pill outline sm', onclick: addGo }, t('Add'))) : null);
}
function renderProjects() {
  const list = $('#projList'), form = $('#projForm'); if (!list) return;
  if (projFormOpen) { if (!form.firstChild) form.append(projForm()); } else form.replaceChildren();
  const ps = [...(data.projects || [])].sort((a, b) => PSTATUS.findIndex((x) => x[0] === a.status) - PSTATUS.findIndex((x) => x[0] === b.status) || b.created.localeCompare(a.created));
  list.replaceChildren(...(ps.length ? ps.map(projCard) : [h('div', { class: 'card empty' }, t('No project. "New project" starts from one or several repositories of the Mac (a branch and a working copy each), or creates a new repository.'))]));
}


// ---------- files shown in the conversation ----------
// Thumbnails instead of names: what you sent (under your question), what the agent dropped during an exchange
// (its "proof-…" screenshots, under its answer). A tap opens full size, with "Annotate" without leaving the conversation.
const IMG = /\.(png|jpe?g|gif|webp)$/i, VID = /\.(mp4|mov|webm|m4v)$/i;
// Files that appeared in the task during an exchange (between its start and its end), except those you had sent it.
function producedBy(task, r) { if (!r || !r.started) return [];
  const a = Date.parse(r.started), b = r.ended ? Date.parse(r.ended) + 5000 : Date.now(), sent = new Set(r.attached || []);
  return (task.files || []).filter((f) => { const at = Date.parse(f.at); return at >= a && at <= b && !sent.has(f.name) && !/^annot-/.test(f.name); }).map((f) => f.name); }
function mediaStrip(task, names, cls = '', caption) {
  const files = (names || []).map((n) => (task.files || []).find((f) => f.name === n) || { name: n, gone: true }); if (!files.length) return null;
  const media = files.filter((f) => !f.gone && (IMG.test(f.name) || VID.test(f.name)));
  const cap = caption || (cls === 'mine' ? (files.length > 1 ? t('Your files') : t('Your file')) : files.length > 1 ? t("The agent's screenshots") : t("The agent's screenshot"));
  return h('div', { class: 'media ' + cls }, h('div', { class: 'cap' }, cap),
    files.map((f) => f.gone ? h('span', { class: 'doc', title: t('File removed from the task') }, f.name)
      : IMG.test(f.name) ? h('button', { class: 'th', title: f.name, onclick: () => lightbox(task, media, f) }, h('img', { src: fileUrl(task, f.name), alt: f.name, loading: 'lazy' }))
      : VID.test(f.name) ? h('button', { class: 'th', title: f.name, onclick: () => lightbox(task, media, f) }, h('video', { src: fileUrl(task, f.name) + '#t=0.1', preload: 'metadata', muted: true, playsinline: true }), h('span', { class: 'play' }, svgEl(ICON.play)), h('span', { class: 'vtag' }, t('VIDEO')))
      : h('a', { class: 'doc', href: fileUrl(task, f.name), target: '_blank', rel: 'noopener' }, f.name)));
}
function lightbox(task, list, start) {
  let i = Math.max(0, list.findIndex((f) => f.name === start.name));
  const title = h('b'), body = h('div', { class: 'lbb' });
  const close = () => { ov.remove(); document.body.classList.remove('annot-open'); removeEventListener('keydown', key, true); };
  const show = () => { const f = list[i]; title.textContent = `${f.name}${list.length > 1 ? `  ·  ${i + 1}/${list.length}` : ''}`;
    body.replaceChildren(VID.test(f.name) ? h('video', { src: fileUrl(task, f.name), controls: true, autoplay: true, playsinline: true }) : h('img', { src: fileUrl(task, f.name), alt: f.name })); };
  const go = (d) => { i = (i + d + list.length) % list.length; show(); };
  const key = (e) => { if (['Escape', 'ArrowRight', 'ArrowLeft'].includes(e.key)) e.stopImmediatePropagation(); if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
  const ov = h('div', { class: 'lightbox' },
    h('div', { class: 'lbh' }, title, h('button', { class: 'pill outline sm', onclick: () => { const f = list[i]; close(); annotate(task, f); } }, t('Annotate')),
      h('a', { class: 'pill outline sm', href: fileUrl(task, list[i].name), target: '_blank', rel: 'noopener', onclick: (e) => { e.currentTarget.href = fileUrl(task, list[i].name); } }, t('Open')),
      h('button', { class: 'ghost', title: t('Close'), onclick: close }, svgEl(ICON.close))),
    body, list.length > 1 ? h('div', { class: 'lbn' }, h('button', { class: 'pill outline sm', style: 'color:#fff;border-color:#4a504b;background:transparent', onclick: () => go(-1) }, t('‹ Previous')), h('button', { class: 'pill outline sm', style: 'color:#fff;border-color:#4a504b;background:transparent', onclick: () => go(1) }, t('Next ›'))) : null);
  ov.addEventListener('click', (e) => { if (e.target === ov || e.target === body) close(); });
  // horizontal swipe on a phone or tablet
  let x0 = null; body.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  body.addEventListener('touchend', (e) => { if (x0 == null || list.length < 2) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); });
  addEventListener('keydown', key, true); document.body.append(ov); document.body.classList.add('annot-open'); show();
}


// ---------- learnings: the memory learned from your corrections (memory.js), approved by hand ----------
let learn = null, learnPoll = null; const learnOpen = new Set();
const MEMNAME = (k) => ({ profile: t('Profile'), tone: t('Tone of messages'), triage: t('Triage rules') })[k] || t('Playbook · {name}', { name: k.replace(/^playbook:/, '') });
async function loadLearn() { try { learn = await api('/api/memoire'); } catch { return; } renderLearn(); if (typeof renderSubtabs === 'function') renderSubtabs();
  clearTimeout(learnPoll); if (learn.reflecting) learnPoll = setTimeout(loadLearn, 5000); }
// Line by line diff (short files): removed lines, added lines, and one unchanged line around.
function lineDiff(a, b) { const A = a ? a.split('\n') : [], B = b ? b.split('\n') : [], n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0; while (i < n && j < m) { if (A[i] === B[j]) { out.push(['same', A[i]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push(['del', A[i++]]); else out.push(['add', B[j++]]); }
  while (i < n) out.push(['del', A[i++]]); while (j < m) out.push(['add', B[j++]]);
  const keep = out.map((x, k) => x[0] !== 'same' || out.slice(Math.max(0, k - 1), k + 2).some((y) => y[0] !== 'same'));
  const box = h('div', { class: 'diff' }); let skipped = 0; const gap = () => { if (skipped) box.append(h('div', { class: 'gap' }, tn(skipped, '… {n} unchanged line', '… {n} unchanged lines'))); skipped = 0; };
  out.forEach((x, k) => { if (!keep[k]) { skipped++; return; } gap(); box.append(h('div', { class: x[0], title: x[0] === 'add' ? t('Added') : x[0] === 'del' ? t('Removed') : '' }, x[1] || ' ')); }); gap();
  return box; }
function propCard(p) {
  const why = h('input', { placeholder: t('Why you refuse (optional, it will take it into account)') });
  const acc = h('button', { class: 'pill primary sm', onclick: () => busy(acc, async () => { await api(`/api/memoire/proposals/${p.id}`, { method: 'POST', body: { decision: 'accept' } }); toast(t('Learned')); await loadLearn(); }) }, t('Accept'));
  const ref = h('button', { class: 'pill outline sm', onclick: () => busy(ref, async () => { await api(`/api/memoire/proposals/${p.id}`, { method: 'POST', body: { decision: 'refuse', comment: why.value.trim() } }); toast(t('Refused')); await loadLearn(); }) }, t('Refuse'));
  return h('div', { class: 'card prop' }, h('div', { class: 'cardh' }, h('div', {}, h('h2', {}, p.title), h('div', { class: 'file' }, MEMNAME(p.file) + ' · ' + tn(p.content.length, '{n} character', '{n} characters') + (p.before ? '' : ' · ' + t('new playbook')) + (p.content ? '' : ' · ' + t('playbook removed'))))),
    h('p', { style: 'margin:8px 0 0' }, p.why), lineDiff(p.before.trim(), p.content.trim()), h('div', { class: 'row' }, acc, ref, why));
}
function renderLearn() {
  const box = $('#learnBody'); if (!box || !learn) return; const L = learn, m = L.metrics;
  const rb = $('#learnReflect'); if (rb && !rb.classList.contains('busy')) { rb.disabled = L.reflecting || !L.pendingSignals || null; rb.textContent = L.reflecting ? t('Reflecting…') : L.pendingSignals ? tn(L.pendingSignals, 'Reflect now ({n} correction)', 'Reflect now ({n} corrections)') : t('Nothing new to learn'); }
  const tile = (v, label, sub) => h('div', { class: 'metric' }, h('span', {}, label), h('b', {}, v), sub ? h('span', {}, sub) : null);
  const metrics = h('div', { class: 'lmetrics' },
    tile(m.sentUnchanged == null ? '—' : t('{n}%', { n: m.sentUnchanged }), t('Messages sent without edits'), m.sentTotal ? t('out of {n} in 7 days', { n: m.sentTotal }) : t('no send measured yet')),
    tile(m.followupsPerTask == null ? '—' : Number(m.followupsPerTask).toLocaleString(BRIEF_LOCALE), t('Corrections per task'), m.agents ? tn(m.agents, '{n} run in 7 days', '{n} runs in 7 days') : ''),
    tile(String(m.manualTasks), t('Tasks typed by hand'), t('7 days')),
    tile(m.avgCost == null ? '—' : m.avgCost.toLocaleString(BRIEF_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' $', t('Average cost of an agent'), t('7 days, list price')),
    tile(t('{n} tokens', { n: Math.round(m.memory.always / 4) }), t('Memory read by each agent'), t('limit {limit} · {n}/{max} playbooks', { limit: Math.round(m.memory.alwaysLimit / 4), n: m.memory.playbooks, max: m.memory.playbooksLimit })));
  const props = L.proposals.length ? L.proposals.map(propCard) : [h('div', { class: 'card empty' }, L.reflecting ? t('Reflecting…') : L.pendingSignals ? tn(L.pendingSignals, '{n} correction noted since the last reflection. It runs tonight at 19:00, or now with the button.', '{n} corrections noted since the last reflection. It runs tonight at 19:00, or now with the button.') : t('No pending proposal. Corrections are noted on their own during the day.'))];
  const memCard = h('div', { class: 'card', style: 'margin-top:16px' }, h('div', { class: 'cardh' }, h('h2', {}, t('Current memory'))),
    L.files.map((f) => { const pct = Math.min(100, Math.round(100 * f.size / f.limit)), open = learnOpen.has(f.key);
      return h('div', { class: 'memfile' }, h('div', { class: 'mh' }, h('b', {}, MEMNAME(f.key)), h('span', { class: 'src' }, t('{size} / {limit} chars', { size: f.size, limit: f.limit })), h('div', { class: 'gauge' + (pct > 85 ? ' warn' : '') }, h('i', { style: `width:${pct}%` })),
          L.undoable[f.key] ? h('button', { class: 'linkbtn', title: t('Go back to the version before the last accepted change'), onclick: (e) => busy(e.currentTarget, async () => { await api('/api/memoire/undo', { method: 'POST', body: { file: f.key } }); toast(t('Change undone')); await loadLearn(); }) }, t('Undo the last change')) : null,
          h('button', { class: 'linkbtn', onclick: () => { open ? learnOpen.delete(f.key) : learnOpen.add(f.key); renderLearn(); } }, open ? t('Hide') : t('Show'))),
        open ? h('pre', {}, f.content.trim() || t('(empty)')) : null); }));
  const recent = L.recent.length ? h('div', { class: 'card', style: 'margin-top:16px' }, h('div', { class: 'cardh' }, h('h2', {}, t('Latest decisions'))),
    h('ul', { class: 'notes' }, L.recent.map((p) => h('li', {}, h('time', {}, new Date(p.decidedAt || p.at).toLocaleDateString(BRIEF_LOCALE, { day: 'numeric', month: 'short' })),
      `${({ accepted: t('Accepted'), refused: t('Refused'), rejected: t('Discarded (over the limit)'), superseded: t('Replaced') })[p.status] || p.status}: ${p.title}${p.reason ? ' · ' + p.reason : ''}${p.comment ? ' · "' + p.comment + '"' : ''}`)))) : '';
  const last = L.lastReflect ? h('p', { class: 'src', style: 'margin:0 0 12px' }, t('Last reflection: {date}', { date: new Date(L.lastReflect).toLocaleString(BRIEF_LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }) + (L.lastNotes ? ' · ' + L.lastNotes : '')) : '';
  box.replaceChildren(metrics, last, ...props, memCard, recent);
}


// ---------- text areas that grow ----------
function autoGrow(ta) { const max = Math.round(window.innerHeight * (ta.classList.contains('big') ? 0.75 : 0.6)); ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, max) + 'px'; }

// ---------- "Request" bar ----------
// A single, transparent bar: you type, the server routes (intent.js) and does it. The page only shows one result line
// ("Living room on", "Reminder Friday 9:00"…), with "not that?" to pick another type and "Cancel"
// when it is reversible. Immediate results clear on their own; a question stays until you close it
// (the closing is kept on the server) or 30 minutes after its answer.
let asks = [], lastDemande = null, dmTimer = null;
const MODE_FR = { ask: t('A question'), run: t('Start an agent'), task: t('A task for later'), message: t('A message to send'), remind: t('A reminder'), watch: t('A watch'), home: t('A home command'), remember: t('Something to remember') };
const INSTANT = new Set(['home', 'remind', 'watch', 'remember', 'update', 'task', 'numbers']);
async function loadAsks() { try { asks = await api('/api/asks'); } catch { return; } renderDemande(); }
// Undoes what the previous request created before running it again another way.
async function undoDemande(ld) {
  if (ld.runId && ld.mode !== 'ask') await api(`/api/runs/${ld.runId}/stop`, { method: 'POST' }).catch(() => {});
  if (ld.mode === 'ask' && ld.runId) { await api(`/api/runs/${ld.runId}/stop`, { method: 'POST' }).catch(() => {}); await api(`/api/asks/${ld.runId}/close`, { method: 'POST' }).catch(() => {}); }
  if (ld.taskId && ['task', 'run', 'message'].includes(ld.mode)) await api(`/api/tasks/${encodeURIComponent(ld.taskId)}/drop`, { method: 'POST', body: { reason: t('wrong routing from the Request bar') } }).catch(() => {});
  if (ld.reminderId || ld.watchId || ld.memoryFile || (ld.mode === 'update' && ld.before)) await api('/api/demande/undo', { method: 'POST', body: { reminderId: ld.reminderId, watchId: ld.watchId, memoryFile: ld.applied ? ld.memoryFile : undefined, taskId: ld.taskId, before: ld.before } }).catch(() => {});
}
async function demande(text, mode, replace) {
  try {
    if (replace) await undoDemande(replace);
    lastDemande = { mode: 'pending', said: t('On it…'), text, at: Date.now() }; renderDemande();
    const r = await api('/api/ask', { method: 'POST', body: { text, ...(mode ? { mode } : {}) } });
    lastDemande = { ...r, text, at: Date.now() };
    await load(); await loadAsks(); renderDemande();
    if (r.mode === 'run' && r.taskId) { const task = byId(r.taskId); if (task) drawer(task); }
    window.scrollTo(0, 0);
  } catch (e) { lastDemande = { mode: 'error', ok: false, said: t('Failed: {error}', { error: e.message }), text, at: Date.now() }; renderDemande(); }
}
function renderDemande() {
  const box = $('#demande'); if (!box) return; clearTimeout(dmTimer);
  const cur = asks[0], life = lastDemande && (INSTANT.has(lastDemande.mode) && lastDemande.ok !== false && !lastDemande.choices ? 12000 : 10 * 60000);
  const ld = lastDemande && Date.now() - lastDemande.at < life ? lastDemande : null;
  if (ld && ld.mode !== 'ask') dmTimer = setTimeout(renderDemande, life - (Date.now() - ld.at) + 50);
  if (!cur && !ld) { box.hidden = true; return; }
  box.hidden = false; const parts = [];
  if (ld && ld.mode !== 'ask') {
    const alts = h('div', { class: 'alts', hidden: true }, ...Object.keys(MODE_FR).filter((m) => m !== ld.mode).map((m) => h('button', { class: 'pill outline sm', onclick: (e) => busy(e.currentTarget, () => demande(ld.text, m, ld)) }, MODE_FR[m])));
    const task = ld.taskId && byId(ld.taskId);
    parts.push(h('div', { class: 'dmh line' + (ld.ok === false ? ' ko' : '') },
      h('span', { class: 'said' }, ld.said || ''),
      h('div', { class: 'alt' },
        task ? h('button', { class: 'pill outline sm', onclick: () => drawer(task) }, t('Show')) : null,
        (ld.reminderId || ld.watchId || (ld.mode === 'update' && ld.before) || (ld.mode === 'remember' && ld.applied)) ? h('button', { class: 'pill outline sm', onclick: (e) => busy(e.currentTarget, async () => { await undoDemande(ld); lastDemande = null; toast(t('Cancelled')); await load(); renderDemande(); }) }, t('Cancel')) : null,
        ld.mode !== 'pending' && ld.mode !== 'error' ? h('button', { class: 'ghost sm', title: ld.why ? t('Understood as: {why}', { why: ld.why }) : '', onclick: () => { alts.hidden = !alts.hidden; clearTimeout(dmTimer); } }, t('not that?')) : null,
        h('button', { class: 'ghost', title: t('Close'), onclick: () => { lastDemande = null; renderDemande(); } }, svgEl(ICON.close)))));
    // details specific to some results
    if (ld.choices) parts.push(h('div', { class: 'alt', style: 'margin:8px 0 0' }, ...ld.choices.map((c) => h('button', { class: 'pill outline sm', onclick: (e) => busy(e.currentTarget, async () => { const r = await api('/api/demande/update', { method: 'POST', body: { taskId: c.id, change: ld.change, text: ld.text } }); lastDemande = { ...ld, ...r, choices: null, at: Date.now() }; await load(); renderDemande(); }) }, c.title))));
    if (ld.others && ld.others.length) parts.push(h('div', { class: 'alt', style: 'margin:8px 0 0' }, h('span', { class: 'src' }, t('Not the right PR?')), ...ld.others.map((p) => h('button', { class: 'pill outline sm', title: p.title, onclick: (e) => busy(e.currentTarget, () => demande(t('let me know when PR {number} is merged', { number: p.number }), 'watch', ld)) }, `#${p.number} ${p.title.slice(0, 40)}`))));
    if (ld.metrics && ld.metrics.length) parts.push(h('div', { class: 'nums' }, ...ld.metrics.map((m) => h('div', { class: 'num' + (m.bad ? ' bad' : '') }, h('b', {}, m.value), h('span', {}, m.label), m.delta ? h('i', {}, m.delta) : null))));
    if (ld.files && ld.files.length) { const byTask = new Map(); for (const f of ld.files) (byTask.get(f.taskId) || byTask.set(f.taskId, []).get(f.taskId)).push(f.name);
      for (const [id, names] of byTask) { const owner = byId(id); if (owner) parts.push(mediaStrip(owner, names, '', owner.title)); } }
    alts.hidden = true; parts.push(alts);
  }
  if (cur) { const task = { id: 'ask', title: t('Question'), scope: DEF_SCOPE, runs: cur.runs, files: [] }, last = cur.last;
    const close = async () => { await api(`/api/asks/${cur.root}/close`, { method: 'POST' }).catch(() => {}); if (lastDemande && lastDemande.mode === 'ask') lastDemande = null; await loadAsks(); };
    const alts = h('div', { class: 'alts', hidden: true }, ...Object.keys(MODE_FR).filter((m) => m !== 'ask').map((m) => h('button', { class: 'pill outline sm', onclick: (e) => busy(e.currentTarget, async () => { await close(); await demande(cur.question, m, { mode: 'ask', runId: last.id }); }) }, MODE_FR[m])));
    parts.push(h('div', { class: 'dmh', style: parts.length ? 'margin-top:10px' : '' }, h('b', {}, cur.question || t('Question')),
      h('div', { class: 'alt' }, h('button', { class: 'pill outline sm', disabled: last.running || null, title: t('Create a task with this question and the answer'), onclick: (e) => busy(e.currentTarget, async () => { const nt = await api(`/api/asks/${last.id}/task`, { method: 'POST' }); await close(); toast(t('Task created')); await load(); const x = byId(nt.id); if (x) drawer(x); }) }, t('Make it a task')),
        h('button', { class: 'ghost sm', onclick: () => { alts.hidden = !alts.hidden; } }, t('not that?')),
        h('button', { class: 'ghost', title: t('Close this question'), onclick: (e) => busy(e.currentTarget, close) }, svgEl(ICON.close)))));
    parts.push(alts);
    parts.push(runEl(task, last.id));
    if (last.running) dmTimer = setTimeout(loadAsks, 4000); }
  box.replaceChildren(...parts);
}
