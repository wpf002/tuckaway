// Renders scripts/icon.svg to the PNG app icons in public/icons. Run after editing the SVG:
//   node scripts/icons.mjs            (uses CHROME=/path/to/chrome if set)
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const CHROME = process.env.CHROME || ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const SVG = readFileSync(new URL('./icon.svg', import.meta.url), 'utf8');
const SIZES = [
  ['apple-touch-icon.png', 180],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
];

const browser = await chromium.launch({ executablePath: CHROME });
try {
  const page = await browser.newPage();
  for (const [file, size] of SIZES) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>html,body{margin:0}</style>${SVG.replace('<svg ', `<svg width="${size}" height="${size}" `)}`);
    await page.locator('svg').screenshot({ path: `public/icons/${file}` });
    console.log(`public/icons/${file}`);
  }
} finally {
  await browser.close();
}
