// Notifications of OpenForeman app: the "Enable notifications" button of the Agents view.
// Loaded after the page script (served by ../push.js, which also sends the notifications from the Mac).
(() => {
  const box = document.getElementById('pushBox');
  if (!box) return;
  const say = (msg) => (typeof toast === 'function' ? toast(msg) : alert(msg));
  const post = async (p, b) => { const r = await fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status); return j; };
  const btn = (cls, text, fn) => { const b = document.createElement('button'); b.className = cls; b.textContent = text; b.onclick = fn; return b; };
  const hint = (text) => { const s = document.createElement('span'); s.style.cssText = 'color:var(--soft);font-size:13px;max-width:280px;text-align:right'; s.textContent = text; box.replaceChildren(s); };
  const bytes = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - (s.length % 4)) % 4); return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
  const secure = location.protocol === 'https:' || location.hostname === 'localhost';
  const able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  async function draw() {
    if (!secure) { // over http the browser refuses notifications: offer the https address (set up by install.sh, port 8443)
      if (!location.hostname.endsWith('.ts.net')) return hint(t('Notifications: open OpenForeman with its https address (the one of the phone app).'));
      const a = document.createElement('a'); a.className = 'pill outline sm'; a.href = `https://${location.hostname}:8443/#agents`; a.textContent = t('Notifications: switch to https');
      return box.replaceChildren(a); }
    if (!able) return hint(t('Notifications: install the app on the home screen first.'));
    box.replaceChildren(btn('pill outline sm', t('Enable notifications'), on)); // visible right away, even if the service worker is slow to answer
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub && Notification.permission === 'granted') {
      post('/api/push/subscribe', sub.toJSON()).catch(() => {}); // the Mac keeps this device's subscription up to date
      box.replaceChildren(btn('pill outline sm', t('Test the notification'), test), btn('linkbtn', t('Disable'), off));
    } else box.replaceChildren(btn('pill outline sm', t('Enable notifications'), on));
  }
  async function on() {
    try {
      if ((await Notification.requestPermission()) !== 'granted') return say(t('Notifications refused: allow them in the settings'));
      const { key } = await (await fetch('/api/push/key')).json();
      const reg = await navigator.serviceWorker.ready;
      const old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe();
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
      await post('/api/push/subscribe', sub.toJSON());
      say(t('Notifications enabled')); draw();
    } catch (e) { say(t('Could not enable: {error}', { error: e.message })); }
  }
  async function off() {
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (sub) { await post('/api/push/unsubscribe', { endpoint: sub.endpoint }); await sub.unsubscribe(); }
      say(t('Notifications disabled')); draw();
    } catch (e) { say(t('Could not disable: {error}', { error: e.message })); }
  }
  async function test() {
    try { const r = await post('/api/push/test'); say(r.sent ? t('Notification sent') : t('No device received the notification')); }
    catch (e) { say(t('Test failed: {error}', { error: e.message })); }
  }

  // Tap on a notification while the app is already open: the service worker asks to show the agents.
  if (able) navigator.serviceWorker.addEventListener('message', (e) => {
    if (!e.data || e.data.type !== 'brief-open') return;
    if (typeof setView === 'function') setView('agents');
    if (typeof load === 'function') load();
  });
  draw().catch(() => {});
})();
