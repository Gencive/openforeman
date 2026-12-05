// Example view: shows the data of the "disk" reflex. Copy it to ~/.openforeman/views/.
OpenForeman.view({
  id: 'disk',
  label: 'Disk',
  async render(el, { me, h }) {
    const r = await me('disk');
    const d = (r && r.data) || null;
    el.replaceChildren(
      h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Disk'), h('p', {}, r ? `Reading from ${new Date(r.at).toLocaleString(BRIEF_LOCALE)}` : 'No reading yet.'))),
      h('div', { class: 'card' }, d ? h('div', { class: 'metrics big' },
        h('div', { class: 'stat' }, h('h3', {}, 'Free'), h('b', {}, `${d.freeGb} GB`)),
        h('div', { class: 'stat' }, h('h3', {}, 'Used'), h('b', {}, `${d.usedPct} %`))) : h('p', {}, '—')));
  },
});

// On the home page: a number tile and a card, fed by the same reflex. `ui.stats` and `ui.today` in
// config.json choose which ones show up and in what order, among the core blocks.
OpenForeman.stat({
  id: 'disk',
  label: 'Free disk',
  go: 'disk', // a click opens the view
  async value({ me }) { const r = await me('disk'); const d = r && r.data; return d ? { n: `${d.freeGb} GB`, sub: `${d.usedPct} % used` } : { n: '—', sub: 'no reading yet' }; },
});
OpenForeman.card({
  id: 'disk-card',
  label: 'Disk',
  side: true, // narrow right-hand column; without `side`: main column
  async render(el, { me, h, act }) {
    const r = await me('disk'); const d = r && r.data;
    el.replaceChildren(h('p', {}, d ? `${d.freeGb} GB free (${d.usedPct} % used).` : 'No reading yet.'),
      // Button → server-side action (examples/actions/disk-task.js): the server creates a task, no model launched.
      h('button', { class: 'pill outline sm', onclick: async (e) => { e.target.disabled = true; const x = await act('disk-task'); e.target.textContent = x.created ? 'Task created' : 'Already in your tasks'; } }, 'Create a cleanup task'));
  },
});
