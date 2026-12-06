// Contactblad: veel willekeurige vragen naast elkaar, om met het oog te controleren
// of elk bouwsel vanuit zijn vaste camerastand af te lezen is.
// Gebruik: node tools/sheet.mjs [type] [hoogte] [verstopt 0/1] [aantal]
import { chromium } from 'playwright-core';
import { join } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

const [type = '1', hoogte = '3', verstopt = '0', count = '12'] = process.argv.slice(2);
const dir = join(import.meta.dirname, '..');
const outDir = join(dir, 'shots', 'sheet');
await mkdir(outDir, { recursive: true });
const url = `file://${join(dir, 'dist/blokkenbouwsels-mockup.html')}?type=${type}&hoogte=${hoogte}&verstopt=${verstopt}`;
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1100, height: 620 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('noodstand')) errors.push(m.text()); });
await page.goto(url);
const imgs = [];
for (let i = 0; i < +count; i++) {
  await page.waitForTimeout(500);
  const file = join(outDir, `t${type}-h${hoogte}-v${verstopt}-${i}.png`);
  await page.locator('.app').screenshot({ path: file });
  imgs.push(file);
  // naar de volgende vraag: kies iets, controleer, volgende
  if (type === '3') await page.click('.pick >> nth=0'); else await page.click('.choices .tile >> nth=0');
  await page.click('#btn-check');
  await page.click('#btn-next');
}
const html = `<body style="margin:0;display:grid;grid-template-columns:repeat(3,1fr);gap:4px;background:#333">${imgs.map((f) => `<img src="file://${f}" style="width:100%">`).join('')}</body>`;
const sheet = join(outDir, `sheet-t${type}-h${hoogte}-v${verstopt}.html`);
await writeFile(sheet, html);
const p2 = await browser.newPage({ viewport: { width: 1650, height: 400 } });
await p2.goto('file://' + sheet);
await p2.waitForTimeout(300);
await p2.screenshot({ path: sheet.replace('.html', '.png'), fullPage: true });
await browser.close();
console.log(sheet.replace('.html', '.png'), errors.length ? errors : 'geen fouten');
