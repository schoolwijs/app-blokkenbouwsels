// Bouwt de app voor Schoolwijs:
//   dist/index.html       één zelfstandig bestand (Three.js zit erin; externe bibliotheken worden geblokkeerd)
//   dist/schoolwijs.json  manifest
//   dist/cover.svg        afbeelding voor de bibliotheekkaart
//   blokkenbouwsels.zip   deze drie bestanden in de hoofdmap van de zip, klaar voor "Mijn apps"
import { build } from 'esbuild';
import { readFile, writeFile, mkdir, copyFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const dir = import.meta.dirname;
const dist = join(dir, 'dist');
const res = await build({
  entryPoints: [join(dir, 'src/main.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  write: false,
  legalComments: 'eof',
});
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await readFile(join(dir, 'src/style.css'), 'utf8');
const tpl = await readFile(join(dir, 'src/index.html'), 'utf8');
const html = tpl.replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await writeFile(join(dist, 'index.html'), html);
for (const f of ['schoolwijs.json', 'cover.svg']) await copyFile(join(dir, 'public', f), join(dist, f));
JSON.parse(await readFile(join(dist, 'schoolwijs.json'), 'utf8')); // geldig JSON?

const zip = join(dir, 'blokkenbouwsels.zip');
await rm(zip, { force: true });
execFileSync('zip', ['-X', '-q', zip, 'index.html', 'schoolwijs.json', 'cover.svg'], { cwd: dist });
console.log(`dist/index.html (${Math.round(html.length / 1024)} KB)`);
console.log(execFileSync('unzip', ['-l', zip]).toString());
