// Search in OpenForeman's data, without a Claude model (system 1): tasks and their notes, agent answers, meeting recaps,
// "To reply" messages, the day's brief, projects, features. Two engines, merged by rank (RRF):
//   - keywords: BM25, accents and case ignored, small stemmer (French endings and plural "s"; "borders" finds "border");
//   - meaning: sentence vectors computed on the Mac (tools/embed, Apple's NaturalLanguage framework), to find
//     "new version of the API" when asked about "API V2". Vectors are kept in data/index/vectors.json
//     and computed only once per text.
// Used by server.js for the "Request" bar: the best excerpts are given to the agent that answers.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const BIN = path.join(__dirname, 'tools', 'embed'), CACHE = path.join(require('./config').DATA, 'index', 'vectors.json');
const STOP = new Set('le la les un une des de du d l a au aux et ou en dans sur pour par avec sans ce cet cette ces se sa son ses mon ma mes ton ta tes que qui quoi quand est il elle on nous vous ils elles je tu me te lui leur y ne pas plus tres the of to and is are in on for it be at was what when how where who why do does did est-ce ca c qu s n m t j'.split(' '));
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const stem = (w) => w.length > 5 ? w.replace(/(ements|ement|ations|ation|euses|euse|eurs|eur|ees|ee|es|s|e|x)$/, '') : w.replace(/s$/, '');
const tokens = (s) => fold(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

// ---------- vectors (cache) ----------
let cache = null;
const loadCache = () => { if (!cache) { try { cache = JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch { cache = {}; } } return cache; };
const saveCache = () => { try { fs.mkdirSync(path.dirname(CACHE), { recursive: true }); const tmp = CACHE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(cache)); fs.renameSync(tmp, CACHE); } catch {} };
const hash = (t) => crypto.createHash('sha1').update(t).digest('hex').slice(0, 16);
function embed(texts) { // [{id, text}] -> Map(id -> vector)
  return new Promise((ok) => { if (!texts.length || !fs.existsSync(BIN)) return ok(new Map());
    const p = spawn(BIN, [], { stdio: ['pipe', 'pipe', 'ignore'] }), out = new Map(); let buf = '';
    const timer = setTimeout(() => p.kill('SIGTERM'), 60000);
    p.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { const o = JSON.parse(l); if (o.v) out.set(o.id, o.v); } catch {} } });
    p.on('close', () => { clearTimeout(timer); ok(out); }); p.on('error', () => { clearTimeout(timer); ok(out); });
    for (const t of texts) p.stdin.write(JSON.stringify(t) + '\n'); p.stdin.end(); });
}
async function vectorsFor(docs) { const c = loadCache(), missing = [];
  for (const d of docs) { d.h = hash(d.title + '\n' + d.text); if (!c[d.h]) missing.push({ id: d.h, text: `${d.title}. ${d.text}`.slice(0, 1500) }); }
  if (missing.length) { const got = await embed(missing); for (const [k, v] of got) c[k] = v; if (got.size) saveCache(); }
  return (d) => c[d.h] || null; }
const cos = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }; // vectors are already normalised

// ---------- search ----------
// docs: [{ id, kind, title, text, url, date }]; returns the k best with an excerpt around the words found.
async function search(query, docs, k = 8) {
  const q = tokens(query); if (!docs.length) return [];
  // BM25
  const N = docs.length, toks = docs.map((d) => tokens(d.title + ' ' + d.title + ' ' + d.text)), avg = toks.reduce((s, t) => s + t.length, 0) / N || 1, df = new Map();
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) || 0) + 1);
  const bm = toks.map((t) => { const tf = new Map(); for (const w of t) tf.set(w, (tf.get(w) || 0) + 1); let s = 0;
    for (const w of new Set(q)) { const f = tf.get(w); if (!f) continue; const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5)); s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * t.length / avg)); } return s; });
  // meaning
  const vec = await vectorsFor(docs), qv = (await embed([{ id: 'q', text: query }])).get('q');
  const sem = docs.map((d) => { const v = vec(d); return qv && v ? cos(qv, v) : 0; });
  // Rank fusion (RRF). Apple's vectors are poor tie-breakers on their own (a sentence about the fridge filters can
  // look close to a question about borders): they reinforce the documents found by keywords, and only bring a document
  // up by themselves if the keywords found nothing at all.
  const rank = (arr) => { const order = arr.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]); const r = new Array(arr.length); order.forEach(([, i], pos) => (r[i] = pos)); return r; };
  const rb = rank(bm), rs = rank(sem), anyBm = bm.some((x) => x > 0);
  const scored = docs.map((d, i) => ({ d, bm: bm[i], sem: sem[i], score: bm[i] > 0 ? 1 / (60 + rb[i]) + 0.5 / (60 + rs[i]) : !anyBm && rs[i] < 3 && sem[i] > 0.6 ? 0.5 / (60 + rs[i]) : 0 }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, k);
  return scored.map(({ d, bm: b, sem: s }) => ({ id: d.id, kind: d.kind, title: d.title, url: d.url || '', date: d.date || '', bm: +b.toFixed(2), sem: +s.toFixed(2), snippet: snippet(d.text, q) }));
}
function snippet(text, q) { const t = String(text || '').replace(/\s+/g, ' '), f = fold(t); let at = -1;
  for (const w of q) { const i = f.indexOf(w); if (i >= 0 && (at < 0 || i < at)) at = i; }
  const a = Math.max(0, (at < 0 ? 0 : at) - 160); return (a ? '…' : '') + t.slice(a, a + 480) + (a + 480 < t.length ? '…' : ''); }

// Computes the documents' vectors in advance (called at startup and from time to time), for fast questions.
const warm = (docs) => vectorsFor(docs).then(() => true, () => false);

module.exports = { search, warm, tokens };
