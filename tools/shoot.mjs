// shoot.mjs — verifies Sunset Coast GP in headless Chromium and captures
// the four maker screenshots from the game's own deterministic shot scenes.
// Usage: node shoot.mjs [play|shots|all]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, join } from 'node:path';
import { statSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/workspace/makefun/flight-game/tools/node_modules/playwright-core');

const gameDir = fileURLToPath(new URL('../game/', import.meta.url));
const shotsDir = fileURLToPath(new URL('../screenshots/', import.meta.url));
const mode = process.argv[2] || 'all';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    const data = await readFile(join(gameDir, path));
    res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}/index.html`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push('pageerror: ' + err.message));

async function playthrough() {
  // 1) Full autopilot race at 4x: must reach the results screen.
  await page.goto(base + '?auto=full&fast=4');
  await page.waitForFunction(() => window.__gameState === 'results', null, { timeout: 240000 });
  const stats = await page.evaluate(() => window.__race);
  console.log('PLAYTHROUGH finished:', JSON.stringify(stats));
  if (!stats || !stats.finished) throw new Error('autopilot race did not finish');

  // 2) Keyboard control: Enter starts, ArrowUp accelerates, steering turns.
  await page.goto(base);
  await page.waitForTimeout(600);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__gameState === 'racing', null, { timeout: 15000 });
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(2000);
  const before = await page.evaluate(() => ({ speed: window.__race.speedKmh, lap: window.__race.lap, angle: window.__race.angle }));
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(900);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.up('ArrowUp');
  const after = await page.evaluate(() => ({ speed: window.__race.speedKmh, lap: window.__race.lap, angle: window.__race.angle }));
  console.log('KEYBOARD before:', JSON.stringify(before), 'after:', JSON.stringify(after));
  if (before.speed < 20) throw new Error('car did not accelerate with ArrowUp (speed ' + before.speed + ')');
  let turn = after.angle - before.angle;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn < -Math.PI) turn += 2 * Math.PI;
  if (turn > -0.1) throw new Error('car did not turn left with ArrowLeft (turn ' + turn.toFixed(2) + ')');
  console.log('KEYBOARD control: OK (turned left ' + (-turn).toFixed(2) + ' rad)');
}

async function shots() {
  const scenes = [
    ['race', '1-race.jpg'],
    ['title', '2-title.jpg'],
    ['drift', '3-drift.jpg'],
    ['results', '4-results.jpg'],
  ];
  for (const [scene, file] of scenes) {
    await page.goto(`${base}?shot=${scene}`);
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 60000 });
    await page.waitForTimeout(150);
    const canvas = page.locator('#game');
    const path = join(shotsDir, file);
    let quality = 84;
    await canvas.screenshot({ path, type: 'jpeg', quality });
    let size = statSync(path).size;
    while (size > 262144 && quality > 55) {
      quality -= 8;
      await canvas.screenshot({ path, type: 'jpeg', quality });
      size = statSync(path).size;
    }
    console.log(`SHOT ${scene} -> ${file}  ${size} bytes (jpeg q${quality})`);
    if (size > 262144) throw new Error(file + ' still over 256 KiB');
  }
}

try {
  if (mode === 'play' || mode === 'all') await playthrough();
  if (mode === 'shots' || mode === 'all') await shots();
} finally {
  await browser.close();
  server.close();
}
console.log('CONSOLE ERRORS:', errors.length ? errors.join(' | ') : 'none');
if (errors.length) process.exit(2);
console.log('DONE');
