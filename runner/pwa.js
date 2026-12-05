// Installable app (phone home screen): manifest, service worker and icons of OpenForeman.
// server.js calls pwa(req, res, url) before its own routes; returns true when the request was served.
'use strict';
const fs = require('fs');
const path = require('path');
const { t, lang } = require('./i18n');
const PUBLIC = path.join(__dirname, 'public');

const MANIFEST = {
  name: 'OpenForeman', short_name: 'OpenForeman', description: t('The morning tasks, with one Claude agent per task'), lang,
  id: '/', start_url: '/', scope: '/', display: 'standalone', orientation: 'any', background_color: '#F9FAF9', theme_color: '#F9FAF9',
  icons: [192, 512].flatMap((n) => ['any', 'maskable'].map((purpose) => ({ src: `/icons/brief-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose }))),
};

module.exports = function pwa(req, res, url) {
  if (req.method !== 'GET') return false;
  const p = url.pathname;
  if (p === '/manifest.webmanifest') {
    res.writeHead(200, { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache' });
    res.end(JSON.stringify(MANIFEST)); return true;
  }
  if (p === '/more.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(fs.readFileSync(path.join(PUBLIC, 'more.js'))); return true;
  }
  if (p === '/sw.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(fs.readFileSync(path.join(PUBLIC, 'sw.js'))); return true;
  }
  if (/^\/icons\/[\w-]+\.png$/.test(p)) {
    const f = path.join(PUBLIC, p);
    if (!fs.existsSync(f)) return false;
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=86400' });
    res.end(fs.readFileSync(f)); return true;
  }
  return false;
};
