// End-to-end check in a real browser: every vehicle finishes a job, the sleep lock works,
// the grown-up gate opens, and nothing logs an error. Run `pnpm build` first.
//   node scripts/e2e.mjs            (uses CHROME=/path/to/chrome if set)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const PORT = 4174;
const URL = `http://localhost:${PORT}/`;
const CHROME = process.env.CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const VEHICLES = ['fire', 'tow', 'ambulance', 'recycle', 'digger', 'plow', 'heli', 'patrol'];
const failures = [];
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures.push(label);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync('shots', { recursive: true });
const server = spawn('node_modules/.bin/vite', ['preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
await sleep(1500);

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1512, height: 766 } });
  await page.addInitScript(() => { window.__TUCKAWAY_LOCK_QUALITY = true; });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const state = () => page.evaluate(() => window.__tuckaway.state());
  const advance = (s, held = {}) => page.evaluate(([sec, h]) => window.__tuckaway.advance(sec, h), [s, held]);
  const open = async () => {
    await page.goto(URL);
    await page.waitForSelector('#title:not([hidden]), #sleep:not([hidden])', { timeout: 60000 });
    await page.evaluate(() => window.__tuckaway.setRender(false));
  };
  // Rendering is switched off between screenshots so the checks run quickly on machines without a GPU.
  const snap = async (path) => {
    await page.evaluate(() => window.__tuckaway.setRender(true));
    await sleep(1600);
    await page.screenshot({ path });
    await page.evaluate(() => window.__tuckaway.setRender(false));
  };

  await open();
  await snap('shots/01-title.png');
  check((await page.locator('.vcard').count()) === 8, 'title shows eight vehicles');

  for (const id of VEHICLES) {
    await page.click(`.vcard[data-vehicle="${id}"]`);
    await page.waitForSelector('#hud:not([hidden])');
    const before = (await state()).stars;
    if (id === 'fire') {
      await advance(4, { go: true });
      await snap('shots/02-driving.png');
    }
    let done = false;
    let sim = 0;
    for (; sim < 300 && !done; sim += 5) {
      await advance(5, { go: true });
      done = (await state()).stars > before;
    }
    check(done, `${id}: one-button driving finishes a job (${sim}s of game time)`);
    check(await page.isVisible('#reward'), `${id}: finishing a job shows a sticker reward`);
    await snap(`shots/job-${id}.png`);
    await page.click('#toolHome');
    await page.waitForSelector('#title:not([hidden])');
  }

  check((await page.textContent('#bookCount')) === '8/10', 'one new sticker per vehicle lands in the sticker book');
  await page.click('#openBook');
  check((await page.locator('.slot.is-got').count()) === 8, 'sticker book shows eight collected stickers');
  await snap('shots/02-sticker-book.png');
  await page.click('#bookDone');

  // Tools: night, weather, sky camera.
  await page.click('.vcard[data-vehicle="heli"]');
  await page.click('#toolTime');
  await page.click('#toolWeather');
  await page.click('#toolWeather');
  await page.click('#toolCamera');
  await advance(8, { go: true });
  await snap('shots/03-night-snow-sky.png');
  check((await state()).night > 0.9, 'night toggle darkens the town');
  await page.click('#toolTime');
  await page.click('#toolWeather');
  await page.click('#toolCamera');
  await page.click('#toolHome');

  // Sleep lock: five-minute limit with 70 seconds left.
  await page.evaluate(() => window.__tuckaway.patchSave({ usedMs: 5 * 60000 - 70000, settings: { playMinutes: 5, napMinutes: 30 } }));
  await open();
  await page.click('.vcard[data-vehicle="tow"]');
  await advance(25, { go: true });
  check((await state()).night > 0.2, 'sky turns to sunset in the last minute');
  await snap('shots/04-drowsy.png');
  await advance(50, { go: true });
  check((await state()).mode === 'asleep', 'town falls asleep when play time runs out');
  await advance(8);
  await page.waitForSelector('#sleep:not([hidden])');
  await snap('shots/05-asleep.png');
  const posA = (await state()).pos;
  await advance(3, { go: true });
  const posB = (await state()).pos;
  check(Math.hypot(posA[0] - posB[0], posA[2] - posB[2]) < 0.01, 'controls are locked while asleep');

  await open();
  check(await page.isVisible('#sleep'), 'reloading the page does not unlock a sleeping town');
  check(!(await page.isVisible('#title')), 'no vehicle can be picked while asleep');

  // Grown-up gate: wrong answer keeps it shut, right answer opens the panel.
  await page.click('#sleepGrown');
  await page.click('#keypad button:text-is("1")');
  await page.click('#keypad button:text-is("OK")');
  check(!(await page.isVisible('#grown')), 'wrong answer does not open grown-up settings');
  const answer = String((await state()).gate);
  for (const ch of answer) await page.click(`#keypad button:text-is("${ch}")`);
  await page.click('#keypad button:text-is("OK")');
  check(await page.isVisible('#grown'), 'right answer opens grown-up settings');
  await page.fill('#setName', 'Rosie<b>');
  await page.click('#setControls button:has-text("Full Steering")');
  await page.click('#setSize button:has-text("Big")');
  await snap('shots/06-grown-ups.png');
  await page.click('#wakeBtn');
  await page.waitForSelector('#title:not([hidden])');
  check((await state()).mode === 'title', 'Wake The Town unlocks the game');
  check((await page.textContent('#greeting')).endsWith(', Rosieb'), 'name is cleaned before it is shown');
  await snap('shots/07-title-named.png');

  // Full steering with the keyboard actually moves and turns the vehicle.
  await page.click('.vcard[data-vehicle="patrol"]');
  const p0 = (await state()).pos;
  await page.keyboard.down('ArrowUp');
  await page.keyboard.down('ArrowLeft');
  await advance(1.2);
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('ArrowLeft');
  const p1 = (await state()).pos;
  check(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 2 && Math.abs(p1[2] - p0[2]) > 0.5, 'keyboard steering drives and turns');
  await snap('shots/08-full-steering-big.png');

  // Tap To Drive.
  await page.evaluate(() => window.__tuckaway.patchSave({ settings: { controls: 'tap', bigButtons: false } }));
  await open();
  await page.click('.vcard[data-vehicle="digger"]');
  const t0 = (await state()).pos;
  await page.mouse.click(900, 330);
  await advance(4);
  const t1 = (await state()).pos;
  check(Math.hypot(t1[0] - t0[0], t1[2] - t0[2]) > 3, 'tap to drive moves the vehicle');

  // Small screens.
  for (const [name, w, h] of [['phone', 844, 390], ['tablet', 1180, 820], ['portrait', 430, 860]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.click('#toolHome');
    await snap(`shots/09-${name}-title.png`);
    await page.click('.vcard[data-vehicle="fire"]');
    await advance(5, { go: true });
    await snap(`shots/09-${name}-play.png`);
  }

  check(errors.length === 0, `no console errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} finally {
  await browser.close();
  server.kill();
}
console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nAll checks passed');
process.exit(failures.length ? 1 : 0);
