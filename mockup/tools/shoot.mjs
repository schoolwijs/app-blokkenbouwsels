// Schermafbeeldingen van de mockup op de Schoolwijs-schermgroottes + console-fouten.
// Gebruik: node tools/shoot.mjs [uitvoermap]
import { chromium } from 'playwright-core';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';

const dir = join(import.meta.dirname, '..');
const outDir = process.argv[2] || join(dir, 'shots');
await mkdir(outDir, { recursive: true });
const url = 'file://' + join(dir, 'dist/blokkenbouwsels-mockup.html');
const sizes = { chromebook: [1366, 550], digibord: [1920, 870], ipad: [768, 870], gsm: [390, 670] };
const only = process.env.SIZES ? process.env.SIZES.split(',') : Object.keys(sizes);

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errors = [];
for (const name of only) {
  const [w, h] = sizes[name];
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('GL Driver')) errors.push(`${name}: ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: pageerror: ${e.message}`));
  for (const type of [1, 2, 3]) {
    await page.goto(`${url}?type=${type}`);
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(outDir, `${name}-type${type}.png`) });
    const overflow = await page.evaluate(() => {
      const p = document.querySelector('.panel');
      const app = document.querySelector('.app');
      return { panel: p.scrollHeight - p.clientHeight, page: app.scrollHeight - app.clientHeight };
    });
    if (overflow.panel > 2 || overflow.page > 2) errors.push(`${name} type${type}: scroll nodig ${JSON.stringify(overflow)}`);
    // antwoord kiezen + controleren
    if (type === 1) await page.click('.choices .tile >> nth=0');
    if (type === 2) await page.click('.choices .tile >> nth=2');
    if (type === 3) await page.click('.pick >> nth=1');
    await page.click('#btn-check');
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(outDir, `${name}-type${type}-check.png`) });
    const overflow2 = await page.evaluate(() => {
      const p = document.querySelector('.panel');
      const app = document.querySelector('.app');
      return { panel: p.scrollHeight - p.clientHeight, page: app.scrollHeight - app.clientHeight };
    });
    if (overflow2.panel > 2 || overflow2.page > 2) errors.push(`${name} type${type} na controle: scroll nodig ${JSON.stringify(overflow2)}`);
    const look = await page.$('[data-look]');
    if (look) {
      await look.click();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: join(outDir, `${name}-type${type}-look.png`) });
    }
  }
  await page.close();
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'geen fouten');
