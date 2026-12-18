#!/usr/bin/env node
// Development tool, not run on the robot: renders the store and menu icon, icon.png (330x330),
// from an SVG glyph in a 200x200 box. Style of Jibo's own menu icons: a glyph with a soft long
// shadow towards the lower right, on a transparent background; BEacon draws the coloured button
// (manifest buttonColor) behind it. The glyph is the skill's own earth (navy, cyan grid and rim) with a
// white magnifying glass, so the icon looks like the screen. The glyph is drawn on a 330x300 tile, centred on
// (165, 165), then placed 15 px down on the 330x330 canvas the 5x1 docs ask for: Jibo's menu centres
// the icon on its button, so the glyph lands where a stock 330x300 icon's does.
// The PNG is saved with the strongest lossless compression (slim-png.mjs).
// Needs Playwright with Chromium:  node tools/make-icon.mjs [path/to/node_modules/playwright]
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { slim } from './slim-png.mjs';

// The earth with its grid (navy, cyan) and a white magnifying glass with a sparkle; the glass's ring
// is cut out of the earth.
const GLYPH = `<defs><clipPath id="c"><circle cx="88" cy="96" r="63"/></clipPath>
<mask id="cut"><rect width="200" height="200" fill="#fff"/><circle cx="132" cy="128" r="46" fill="#000"/></mask></defs>
<g mask="url(#cut)">
<circle cx="88" cy="96" r="66" fill="#1A2563"/>
<g clip-path="url(#c)" fill="none" stroke="#25F2FB" stroke-width="6">
<ellipse cx="88" cy="96" rx="31.5" ry="63"/><path d="M88 33V159M25 64.5H151M25 96H151M25 127.5H151"/>
</g>
<circle cx="88" cy="96" r="63" fill="none" stroke="#25F2FB" stroke-width="7"/>
</g>
<circle cx="132" cy="128" r="36" fill="none" stroke="#fff" stroke-width="13"/>
<path d="M120 102Q121.56 113.44 133 115Q121.56 116.56 120 128Q118.44 116.56 107 115Q118.44 113.44 120 102Z" fill="#fff"/>
<path d="M160 156L184 180" stroke="#fff" stroke-width="20" stroke-linecap="round"/>`;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(process.argv[2] || 'playwright');
// All shapes in black for the shadow; a mask's own colours say what shows, so they stay.
const BLACK = GLYPH.split(/(<mask[\s\S]*?<\/mask>)/).map((part, i) => (i % 2 ? part : part.replace(/#[0-9a-fA-F]{3,6}/g, '#000'))).join('');
const svg = (black) => 'data:image/svg+xml;base64,' + Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">${black ? BLACK : GLYPH}</svg>`).toString('base64');

const browser = await chromium.launch();
const page = await browser.newPage();
const data = await page.evaluate(async ({ white, black }) => {
  const W = 330, H = 300, BOX = 190, X = 165 - BOX / 2, Y = 165 - BOX / 2, LONG = 140;
  const load = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
  const [g, s] = await Promise.all([load(white), load(black)]);
  const canvas = () => Object.assign(document.createElement('canvas'), { width: W, height: H });
  const shadow = canvas(), sx = shadow.getContext('2d');
  for (let d = 0; d <= LONG; d++) sx.drawImage(s, X + d, Y + d, BOX, BOX);
  sx.globalCompositeOperation = 'destination-in';
  const fade = sx.createLinearGradient(165, 165, 165 + LONG, 165 + LONG);
  fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
  sx.fillStyle = fade; sx.fillRect(0, 0, W, H);
  const out = canvas(), ctx = out.getContext('2d');
  ctx.globalAlpha = 0.2; ctx.drawImage(shadow, 0, 0); ctx.globalAlpha = 1;
  ctx.drawImage(g, X, Y, BOX, BOX);
  const square = Object.assign(document.createElement('canvas'), { width: W, height: W });
  square.getContext('2d').drawImage(out, 0, (W - H) / 2);
  return square.toDataURL('image/png');
}, { white: svg(false), black: svg(true) });
writeFileSync(join(ROOT, 'icon.png'), slim(Buffer.from(data.split(',')[1], 'base64')));
await browser.close();
console.log('wrote icon.png (330x330)');
