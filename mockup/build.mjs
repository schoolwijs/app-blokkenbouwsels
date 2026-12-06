// Bouwt de mockup tot één zelfstandig HTML-bestand (Three.js zit erin; Schoolwijs blokkeert externe bibliotheken).
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const dir = import.meta.dirname;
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
await mkdir(join(dir, 'dist'), { recursive: true });
const out = join(dir, 'dist/blokkenbouwsels-mockup.html');
await writeFile(out, html);
console.log(`${out} (${Math.round(html.length / 1024)} KB)`);
