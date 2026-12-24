// Erzeugt die PNG-Symbole aus public/icon.svg:  node tools/icons.mjs
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const svg = readFileSync('public/icon.svg', 'utf8');
const browser = await chromium.launch();
for (const size of [192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw}</style>${svg}`);
  await page.screenshot({ path: `public/icon-${size}.png` });
}
await browser.close();
