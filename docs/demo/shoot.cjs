#!/usr/bin/env node
// Screenshots of the demo OpenForeman (see seed.js) for the README, with the local Chrome.
//   NODE_PATH=<puppeteer-core>/node_modules node docs/demo/shoot.cjs [http://127.0.0.1:8799]
'use strict';
const path = require('path');
const puppeteer = require('puppeteer-core');
const URL = process.argv[2] || 'http://127.0.0.1:8799';
const OUT = path.join(__dirname, '..', 'media');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
  const shot = async (name) => { await wait(600); await page.screenshot({ path: path.join(OUT, name + '.png') }); console.log(name); };
  const go = async (hash) => { await page.goto(URL + '/' + hash, { waitUntil: 'networkidle0' }); await page.evaluate(() => { try { localStorage.setItem('briefDigestRead', '{}'); } catch {} }); await page.reload({ waitUntil: 'networkidle0' }); };

  await go('#today'); await shot('screen-home');
  // The task panel of the export crash: model chosen, sub-agents, result.
  await page.evaluate(() => { const b = [...document.querySelectorAll('.tasklink')].find((x) => /CSV/.test(x.textContent)); b && b.click(); });
  await wait(800);
  await page.evaluate(() => { const m = document.querySelector('#drawer .stepsmore'); m && m.click(); });
  await page.evaluate(() => { const st = document.querySelector('#drawer .run .steps'); if (st) { st.style.maxHeight = 'none'; st.scrollTop = 0; } });
  await page.evaluate(() => { const r = document.querySelector('#drawer .run'); const body = document.querySelector('#drawer .dbody'); if (r && body) body.scrollTop += r.getBoundingClientRect().top - body.getBoundingClientRect().top - 12; });
  await wait(500);
  const box = await page.evaluate(() => { const r = document.querySelector('#drawer').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 734) }; });
  await page.screenshot({ path: path.join(OUT, 'screen-agent.png'), clip: box }); console.log('screen-agent');
  await go('#board'); await shot('screen-board');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
