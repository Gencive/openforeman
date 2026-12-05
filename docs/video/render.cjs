#!/usr/bin/env node
// Renders openforeman.html frame by frame with the local Chrome, then encodes it with ffmpeg.
//   npm i puppeteer-core   (anywhere; NODE_PATH=<that>/node_modules node render.cjs)
//   node render.cjs [fps=30] [scale=1.5]   -> openforeman.mp4 (1920x1080)
// Needs ffmpeg and Google Chrome. Frames go to a temporary folder.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const puppeteer = require('puppeteer-core');
const FPS = Number(process.argv[2] || 30), SCALE = Number(process.argv[3] || 1.5);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = __dirname, TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'brief-frames-'));

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: SCALE });
  await page.goto('file://' + path.join(__dirname, 'openforeman.html') + '?render', { waitUntil: 'networkidle0' });
  await page.waitForFunction('window.READY === true');
  const total = await page.evaluate('window.DURATION');
  const n = Math.ceil(total * FPS);
  for (let i = 0; i < n; i++) {
    await page.evaluate((s) => window.seek(s), i / FPS);
    await page.screenshot({ path: path.join(TMP, `f${String(i).padStart(5, '0')}.png`) });
    if (i % FPS === 0) process.stdout.write(`\r${Math.round(i / FPS)}/${total} s`);
  }
  await browser.close();
  console.log(`\n${n} frames in ${TMP}`);
  const ff = (...a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: 'inherit' });
  const src = ['-framerate', String(FPS), '-i', path.join(TMP, 'f%05d.png')];
  ff(...src, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'slow', '-movflags', '+faststart', path.join(OUT, 'openforeman.mp4'));
  fs.rmSync(TMP, { recursive: true, force: true });
  for (const f of ['openforeman.mp4']) console.log(f, (fs.statSync(path.join(OUT, f)).size / 1e6).toFixed(1) + ' MB');
})().catch((e) => { console.error(e); process.exit(1); });
