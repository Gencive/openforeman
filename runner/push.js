// Notifications of OpenForeman app (Web Push, no dependency): alerts the phone or the browser when an agent
// needs your attention (it asks a question, a Slack message is waiting for approval, it failed).
// The text is encrypted for the device before it leaves: the Google or Apple relay cannot read it.
// data/push.json: the server's key pair and the subscribed devices ("Enable notifications" button).
'use strict';
const crypto = require('crypto');
const { t } = require('./i18n');
const fs = require('fs');
const path = require('path');

const FILE = path.join(require('./config').DATA, 'push.json');
const CLIENT = path.join(__dirname, 'public', 'push.js');
// Contact required by the protocol (visible to the relay). Neutral address by default, to be replaced by BRIEF_PUSH_CONTACT if a relay refuses it.
const CONTACT = process.env.BRIEF_PUSH_CONTACT || 'mailto:brief@example.com';
// Only the relays known to browsers are accepted: the server never writes to any other address.
const RELAYS = /(^|\.)(googleapis\.com|push\.apple\.com|notify\.windows\.com|mozilla\.com)$/;
const b64 = (b) => Buffer.from(b).toString('base64url');
const unb64 = (s) => Buffer.from(String(s || ''), 'base64url');
const cut = (s, n) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

let conf = null;
const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(conf, null, 1), { mode: 0o600 }); fs.renameSync(FILE + '.tmp', FILE); };
function load() {
  if (conf) return conf;
  try { conf = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { conf = null; }
  if (!conf || !conf.publicKey || !conf.privateKey) {
    const e = crypto.createECDH('prime256v1'); e.generateKeys();
    const d = e.getPrivateKey();
    conf = { publicKey: b64(e.getPublicKey()), privateKey: b64(Buffer.concat([Buffer.alloc(32 - d.length), d])), subs: [] };
    save();
  }
  if (!Array.isArray(conf.subs)) conf.subs = [];
  return conf;
}

// Header that proves to the relay that the message really comes from this server (VAPID, RFC 8292).
function vapid(endpoint) {
  const c = load(), pub = unb64(c.publicKey);
  const key = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: c.privateKey, x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33, 65)) } });
  const head = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACT }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${claims}.${b64(sig)}, k=${c.publicKey}`;
}

// Encryption of the text for the device (RFC 8291, aes128gcm, a single block).
function encrypt(sub, payload) {
  const ua = unb64(sub.keys.p256dh), auth = unb64(sub.keys.auth);
  const ecdh = crypto.createECDH('prime256v1'); const mine = ecdh.generateKeys();
  const hk = (ikm, salt, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));
  const ikm = hk(ecdh.computeSecret(ua), auth, Buffer.concat([Buffer.from('WebPush: info\0'), ua, mine]), 32);
  const salt = crypto.randomBytes(16);
  const cek = hk(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hk(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const data = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([mine.length]), mine, data]);
}

async function sendOne(sub, payload) {
  const r = await fetch(sub.endpoint, { method: 'POST', body: encrypt(sub, payload), signal: AbortSignal.timeout(15000),
    headers: { Authorization: vapid(sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '43200', Urgency: 'high' } });
  return r.status;
}

// n: { title, body, tag, url }. Returns { sent, total }. A device that no longer exists (404, 410) is removed from the list.
async function notify(n) {
  const c = load(), total = c.subs.length; if (!total) return { sent: 0, total: 0 };
  const payload = JSON.stringify({ title: cut(n.title, 80) || 'OpenForeman', body: cut(n.body, 300), tag: n.tag || 'brief', url: n.url || '/#agents' });
  let sent = 0; const dead = [];
  await Promise.all(c.subs.map(async (s) => {
    try { const st = await sendOne(s, payload);
      if (st >= 200 && st < 300) sent++; else if (st === 404 || st === 410) dead.push(s.endpoint);
      else console.error(`Notification refused by ${new URL(s.endpoint).host}: ${st}`);
    } catch (e) { console.error(`Notification not sent: ${e.message}`); }
  }));
  if (dead.length) { c.subs = c.subs.filter((s) => !dead.includes(s.endpoint)); save(); }
  return { sent, total };
}

// Notification for a finished run, only if it needs your attention. m: the run's record, title: the task's title.
function forRun(m, title) {
  const name = cut(title || t('Agent'), 70), d = m.digest || {}; let n = null;
  if (m.status === 'error') n = { title: m.kind === 'send' ? t('Slack send failed') : t('Agent failed'), body: name };
  else if (m.status === 'done' && m.kind === 'agent') {
    if (m.action && !m.approved) n = { title: t('Message to approve'), body: `${name}\n${cut(m.action.text, 200)}` };
    else if (d.state === 'waiting') n = { title: t('An agent is waiting for your answer'), body: `${name}\n${cut(d.question, 200)}` };
  }
  return n ? notify({ ...n, tag: 'run-' + (m.root || m.id) }) : Promise.resolve(null);
}

function subscribe(s, ua) {
  let u; try { u = new URL(s && s.endpoint); } catch { throw new Error('invalid subscription'); }
  if (u.protocol !== 'https:' || !RELAYS.test(u.hostname) || !s.keys || unb64(s.keys.p256dh).length !== 65 || unb64(s.keys.auth).length < 16) throw new Error('invalid subscription');
  const c = load(), old = c.subs.find((x) => x.endpoint === s.endpoint);
  if (old) { if (old.keys.p256dh === s.keys.p256dh && old.keys.auth === s.keys.auth) return; c.subs = c.subs.filter((x) => x !== old); }
  c.subs.push({ endpoint: s.endpoint, keys: { p256dh: String(s.keys.p256dh), auth: String(s.keys.auth) }, added: new Date().toISOString(), device: cut(ua, 160) });
  c.subs = c.subs.slice(-20); save();
}
function unsubscribe(endpoint) { const c = load(), n = c.subs.length; c.subs = c.subs.filter((x) => x.endpoint !== endpoint); if (c.subs.length !== n) save(); }

// Routes: /push.js (the page's script) and /api/push/*. Returns true if the request was served (called by server.js).
const reply = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => { if (b.length < 20000) b += c; }); req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch { ok({}); } }); });
async function http(req, res, url) {
  const p = url.pathname;
  if (p === '/push.js' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(fs.readFileSync(CLIENT)); return true;
  }
  if (!p.startsWith('/api/push/')) return false;
  try {
    if (p === '/api/push/key' && req.method === 'GET') reply(res, 200, { key: load().publicKey, devices: load().subs.length });
    else if (p === '/api/push/subscribe' && req.method === 'POST') { subscribe(await readBody(req), req.headers['user-agent']); reply(res, 200, { ok: true }); }
    else if (p === '/api/push/unsubscribe' && req.method === 'POST') { unsubscribe((await readBody(req)).endpoint); reply(res, 200, { ok: true }); }
    else if (p === '/api/push/test' && req.method === 'POST') reply(res, 200, await notify({ title: 'OpenForeman', body: t('Notifications are working.'), tag: 'test' }));
    else reply(res, 404, { error: t('Not found') });
  } catch (e) { reply(res, 400, { error: e.message }); }
  return true;
}

module.exports = { notify, forRun, http };
