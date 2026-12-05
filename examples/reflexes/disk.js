// Example reflex: watches the free disk space, without a model.
// Copy it to ~/.openforeman/reflexes/. Alerts only when it drops below the threshold (and not at every run).
module.exports = {
  label: 'Disk',
  every: 30,
  async run(ctx) {
    const out = await ctx.sh('df', ['-k', '/']);
    const cols = out.trim().split('\n').pop().split(/\s+/);
    const freeGb = Math.round(Number(cols[3]) / 1024 / 1024), usedPct = parseInt(cols[4], 10);
    const data = { freeGb, usedPct, history: [...((ctx.prev && ctx.prev.history) || []), { at: new Date().toISOString(), freeGb }].slice(-48) };
    if (freeGb >= 20) return { data };
    return { data, alert: { key: 'low', title: 'Disk almost full', body: `${freeGb} GB free` },
      task: { title: 'Free up space on the disk', prompt: 'Find what takes the most space on this Mac (caches, builds, simulators) and suggest what to delete. Do not delete anything without my approval.' } };
  },
};
