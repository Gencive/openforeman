// Example action: the server side of a button. Copy it to ~/.openforeman/actions/.
// Called by the "Disk" card with ctx.act('disk-task') → POST /api/act/disk-task. No model is launched:
// the action creates a task, and the person decides whether to launch an agent on it.
module.exports = {
  label: 'Create a disk cleanup task',
  async run(ctx) {
    const d = ctx.data('disk'); // latest data of the "disk" reflex
    if (!d) return { created: false, why: 'no reading yet' };
    const t = ctx.addTask({ title: `Free up space on the disk (${d.freeGb} GB free)`, urgency: 3,
      prompt: 'List the 10 biggest folders in my home folder and suggest what to delete. Do not delete anything without my approval.' });
    ctx.log(`task ${t.id}`);
    return { created: true, task: t.id };
  },
};
