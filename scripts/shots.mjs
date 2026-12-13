// Quick look: a handful of screenshots without the full test run.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
const PORT = 4175;
const CHROME = process.env.CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
mkdirSync('shots', { recursive: true });
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1500));
const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1512, height: 766 } });
page.on('pageerror', (e) => console.log('ERR', String(e)));
await page.addInitScript(() => { window.__TUCKAWAY_LOCK_QUALITY = true; });
await page.goto(`http://localhost:${PORT}/`);
await page.waitForSelector('#title:not([hidden])', { timeout: 60000 });
await page.evaluate(() => window.__tuckaway.lockQuality());
const adv = (s, h = {}) => page.evaluate(([a, b]) => window.__tuckaway.advance(a, b), [s, h]);
const snap = async (n) => { await new Promise((r) => setTimeout(r, 700)); await page.screenshot({ path: `shots/look-${n}.png` }); };
await snap('title');
for (const [id, t] of [['fire', 6], ['heli', 9], ['digger', 7], ['patrol', 5]]) {
  await page.click(`.vcard[data-vehicle="${id}"]`);
  await adv(t, { go: true });
  await snap(id);
  if (id === 'fire') { await page.click('#toolTime'); await adv(6); await snap('night'); await page.click('#toolTime'); await adv(5); await page.click('#toolCamera'); await adv(1); await snap('sky'); await page.click('#toolCamera'); }
  await page.click('#toolHome');
}
await browser.close();
server.kill();
