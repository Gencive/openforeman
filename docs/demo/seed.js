#!/usr/bin/env node
// Fills a throwaway BRIEF_HOME with a fictional person ("Sam") so screenshots never show real data.
//   node docs/demo/seed.js /tmp/brief-demo
//   BRIEF_HOME=/tmp/brief-demo BRIEF_NO_JOBS=1 BRIEF_NO_REFLEXES=1 BRIEF_NO_BACKUP=1 BRIEF_NO_UPDATE=1 \
//     CLAUDE_BIN=/usr/bin/false BRIEF_HOST=127.0.0.1 BRIEF_PORT=8799 node runner/server.js
// Then: node docs/demo/shoot.cjs (screenshots into docs/media/).
'use strict';
const fs = require('fs'), path = require('path');
const HOME = path.resolve(process.argv[2] || '/tmp/brief-demo');
fs.rmSync(HOME, { recursive: true, force: true });
const D = path.join(HOME, 'data'), RUNS = path.join(D, 'runs');
for (const d of [D, RUNS, path.join(HOME, 'memory', 'playbooks')]) fs.mkdirSync(d, { recursive: true });
const w = (f, v) => fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v, null, 1));
const now = new Date(), day = now.toISOString().slice(0, 10);
const ago = (min) => new Date(now.getTime() - min * 60000).toISOString();
const hm = (min) => new Date(now.getTime() + min * 60000).toTimeString().slice(0, 5);
const at = (h, m = 0, dd = 0) => { const x = new Date(now); x.setDate(x.getDate() + dd); x.setHours(h, m, 0, 0); return x.toISOString(); };

w(path.join(HOME, 'config.json'), {
  user: { name: 'Sam', email: '', role: 'Product engineer', company: 'Northwind' }, lang: 'en',
  scopes: [{ id: 'work', label: 'Work', hint: 'work: product, team, releases' }, { id: 'personal', label: 'Personal', hint: 'personal: home, family, purchases' }],
  jobs: { inbox: { hours: [9, 11, 14, 16, 18] } }, backup: { enabled: false }, update: { enabled: false },
  ui: { menu: ['today', 'board', 'agents', 'journal'], home: 'today', stats: ['board', 'agents'], today: ['inbox', 'focus', 'digest', 'agenda'] },
});
w(path.join(HOME, 'memory', 'profile.md'), '# Sam\nProduct engineer at Northwind (fictional). Web app and data exports.\n');
w(path.join(HOME, 'memory', 'tone.md'), '- Team: short, informal, no greeting formula.\n- Clients: friendly, precise, one clear next step.\n');
w(path.join(HOME, 'memory', 'playbooks', 'bug-fix.md'), '# Bug fix\nReproduce, fix, test, screenshot as proof, draft PR. Never merge.\n');

w(path.join(D, 'brief.json'), {
  date: day, generatedAt: ago(35), headline: '3 things need you today: the export crash, Camille\'s pricing question and Thursday\'s review.',
  sections: [
    { title: 'Export crash is back', text: 'Six support tickets since yesterday on large CSV exports. An agent found the cause (a date column with empty values) and opened a draft PR.', links: [] },
    { title: 'Pricing review moved to Thursday', text: 'Camille wants your numbers on the annual plan before Wednesday evening.', links: [] },
    { title: 'Release 4.2', text: 'QA signed off on Android; iOS build waiting for review.', links: [] }],
  events: [[-90, 30, 'Daily stand-up', 'Product team'], [-20, 45, '1:1 with Camille'], [60, 60, 'Design review: onboarding', '', true], [180, 30, 'Customer call: Contoso']]
    .map(([start, len, title, note, tentative]) => ({ time: hm(start), end: ago(-(start + len)), title, ...(note ? { note } : {}), ...(tentative ? { tentative } : {}) })),
  tomorrow: [{ time: '10:00', end: at(11, 0, 1), title: 'Roadmap review' }],
});

const tasks = [
  { id: 't-export-crash', title: 'Fix the crash on large CSV exports', scope: 'work', urgency: 1, status: 'doing', origin: 'inbox',
    context: '6 support tickets since yesterday. Exports over 50k rows fail with an empty error.', source: { label: 'Zendesk · 6 tickets', url: '' },
    prompt: 'Find why large CSV exports crash, fix it, add a test, prove it with a screenshot and open a draft PR.' },
  { id: 't-pricing', title: 'Send Camille the annual plan numbers', scope: 'work', urgency: 1, status: 'todo', due: day, origin: 'inbox',
    context: 'She needs conversion and churn on the annual plan before the pricing review.', source: { label: 'Slack · #pricing', url: '' },
    prompt: 'Pull conversion and churn of the annual plan for the last 90 days and draft a short Slack reply to Camille with the numbers.' },
  { id: 't-roadmap', title: 'Prepare Thursday\'s roadmap review', scope: 'work', urgency: 2, status: 'todo', origin: 'meeting',
    context: 'Summarize what shipped this quarter and the 3 open bets, from Jira and last meetings.', source: { label: 'Calendar · Thu 10:00', url: '' },
    prompt: 'Prepare a one-page roadmap review: what shipped this quarter (Jira), open bets, risks. Draft it in Notion.' },
  { id: 't-invite', title: 'Decline the vendor demo on Friday', scope: 'work', urgency: 3, status: 'done', origin: 'inbox', doneAt: ago(68),
    context: 'Overlaps with the release.', source: { label: 'Gmail', url: '' }, prompt: 'Decline politely, propose next week.' },
  { id: 't-flights', title: 'Compare flights for the Lisbon offsite', scope: 'personal', urgency: 3, status: 'todo', origin: 'manuel',
    context: 'Dates: 12 to 15 of next month, morning flights.', source: { label: 'Added from the request bar', url: '' }, prompt: 'Compare morning flights to Lisbon for those dates.' },
  { id: 't-docs', title: 'Update the API docs for the export endpoint', scope: 'work', urgency: 2, status: 'waiting', origin: 'manuel',
    context: 'Waiting for the fix to be merged.', source: { label: 'Jira · WEB-412', url: '' }, prompt: 'Update the docs once the fix is merged.' },
].map((t) => ({ created: at(8), notes: [], ...t }));
w(path.join(D, 'tasks.json'), tasks);

// Agent runs: a heavy agent (Fable) that delegates the legwork to light sub-agents, and a light one (Haiku).
const runs = {
  'r_export': { taskId: 't-export-crash', model: 'fable', modelWhy: 'unknown cause, code across several files', started: ago(52), ended: ago(31), playbook: 'bug-fix',
    steps: [
      ['tool', 'Agent', { subagent_type: 'collector', description: 'Read the 6 support tickets and list the failing exports' }],
      ['tool', 'Agent', { subagent_type: 'collector', description: 'Search the server logs for export errors since Monday' }],
      ['text', 'The tickets and logs agree: every failing export has an empty "closed_at" date.'],
      ['tool', 'Read', { file_path: 'src/export/csv.ts' }],
      ['tool', 'Edit', { file_path: 'src/export/csv.ts' }],
      ['tool', 'Agent', { subagent_type: 'executor', description: 'Run the export tests and record a 120k-row export as proof' }],
        ['text', 'Tests pass, and the recording shows the 120k-row export finishing. Checked it myself.']],
    result: 'Fixed. Exports crashed when a date column had empty values (6 tickets, all the same cause).\n\n- Fix in `src/export/csv.ts`, regression test added, all export tests pass.\n- Proof: a 120,000-row export completes in 4 s.\n- Draft PR opened: **Handle empty dates in CSV exports**. Not merged: your call.',
    digest: { summary: 'Fixed: empty dates crashed big exports. Test added, draft PR ready for your review.', state: 'done' } },
  'r_invite': { taskId: 't-invite', model: 'haiku', modelWhy: 'simple, one step', started: ago(70), ended: ago(69),
    steps: [['tool', 'mcp__claude_ai_Google_Calendar__respond_to_event', {}]],
    result: 'Declined, with a note proposing Tuesday or Wednesday next week.', digest: { summary: 'Declined, proposed next week.', state: 'done' } },
};
const state = { runs: {}, todoPrompts: {}, agenda: {}, inbox: {}, inboxDismissed: {} };
for (const [id, r] of Object.entries(runs)) {
  const lines = [{ type: 'route', model: r.model, reason: r.modelWhy }, { type: 'system', subtype: 'init', model: r.model }];
  for (const [k, a, b] of r.steps) lines.push({ type: 'assistant', message: { content: [k === 'tool' ? { type: 'tool_use', name: a, input: b } : { type: 'text', text: a }] } });
  const meta = { id, taskId: r.taskId, kind: 'agent', status: 'done', started: r.started, ended: r.ended, model: r.model, modelWhy: r.modelWhy, prompt: tasks.find((t) => t.id === r.taskId).prompt,
    result: r.result, digest: r.digest, ...(r.playbook ? { playbook: r.playbook } : {}), approved: false };
  w(path.join(RUNS, id + '.json'), meta); w(path.join(RUNS, id + '.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  (state.runs[r.taskId] ||= []).push(id);
}
w(path.join(D, 'state.json'), state);

w(path.join(D, 'inbox.json'), { ok: true, at: ago(12), data: { notes: '', items: [
  { id: 'slack:C1:1', source: 'slack', from: 'Camille Rivera', when: ago(40), subject: 'Annual plan numbers', urgent: true, task: true, taskTitle: 'Send Camille the annual plan numbers',
    excerpt: 'Asks for conversion and churn on the annual plan before Thursday\'s pricing review.', url: '', channel_id: 'C1', thread_ts: '',
    proposed: 'on it, you\'ll have conversion + churn on the annual plan by tomorrow noon 👍' },
  { id: 'slack:C2:2', source: 'slack', from: 'Jordan Lee', when: ago(95), subject: 'Export crash?', urgent: false,
    excerpt: 'Support asks if the export crash is known and when it will be fixed.', url: '', channel_id: 'C2', thread_ts: '',
    proposed: 'yes, found it: empty dates in big exports. fix is in review, should ship today' },
  { id: 'gmail:3', source: 'gmail', from: 'Priya Shah (Contoso)', when: ago(180), subject: 'Agenda for our call', urgent: false,
    excerpt: 'Wants to add the SSO question to this afternoon\'s agenda.', url: '', thread_id: '3',
    proposed: 'Hi Priya,\n\nSure, let\'s add SSO. I\'ll bring the timeline.\n\nSee you at 4:30,\nSam' }] } });
console.log('Demo OpenForeman ready in ' + HOME);
