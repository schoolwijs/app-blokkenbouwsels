// Schermafbeelding van het instellingenvenster voor de leerkracht (hoogte 2, verstopte torens aan).
import { chromium } from 'playwright-core';
import { join } from 'node:path';
const dir = join(import.meta.dirname, '..');
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1366, height: 550 } });
await page.goto(`file://${join(dir, 'dist/blokkenbouwsels-mockup.html')}?type=1&hoogte=2&verstopt=1`);
await page.click('#teacher-btn');
await page.waitForTimeout(800);
await page.screenshot({ path: join(dir, 'shots/teacher.png') });
await browser.close();
