// Controleert de generator zonder browser: vindt hij altijd een leesbare camerastand,
// klopt de instelling "verstopte torens", en hoe snel gaat het?
// Gebruik: node tools/check.mjs [aantal]
import { buildQ1, buildQ2, buildQ3 } from '../src/questions.js';
import { hasHiddenTower, view, VIEW_KEYS } from '../src/model.js';
import { randomFigure } from '../src/model.js';
import { chooseView } from '../src/visibility.js';

const n = +(process.argv[2] || 150);
let problems = 0;
const fail = (msg) => { problems++; if (problems < 15) console.log('  FOUT:', msg); };

for (const hoogte of [2, 3]) for (const verstopt of [false, true]) {
  const settings = { hoogte, verstopt };
  for (const [name, build] of [['Q1', buildQ1], ['Q2', buildQ2], ['Q3', buildQ3]]) {
    let fallback = 0, hidden = 0, sideQs = 0, ms = 0, worst = 0;
    const az = {}, el = {};
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      const q = build(settings);
      const dt = performance.now() - t0;
      ms += dt; worst = Math.max(worst, dt);
      if (!q.cam.score && q.cam.score !== 0) fallback++;
      const figs = q.type === 3 ? q.options.map((o) => o.f) : [q.f];
      for (const f of figs) if (Math.max(...f) > hoogte) fail(`${name} te hoog: ${f}`);
      if (q.key !== 'boven') {
        sideQs++;
        const main = q.type === 3 ? q.options.find((o) => o.correct).f : q.f;
        if (hasHiddenTower(main, q.key)) hidden++;
        if (!verstopt) for (const f of figs) if (hasHiddenTower(f, q.key)) fail(`${name} verstopte toren terwijl uit`);
      }
      if (q.type === 1) {
        const correct = q.options.filter((o) => o.g === view(q.f, q.key));
        if (correct.length !== 1) fail(`${name} niet precies één juist antwoord`);
      }
      if (q.type === 2) {
        const same = VIEW_KEYS.filter((k) => view(q.f, k) === q.given);
        if (same.length !== 1) fail(`${name} aanzicht niet uniek`);
      }
      if (q.type === 3) {
        const ok = q.options.filter((o) => view(o.f, q.key) === q.given);
        if (ok.length !== 1) fail(`${name} niet precies één passend bouwsel`);
      }
      const a = Math.round((q.cam.theta * 180) / Math.PI), e = Math.round(90 - (q.cam.phi * 180) / Math.PI);
      az[a] = (az[a] || 0) + 1; el[e] = (el[e] || 0) + 1;
    }
    console.log(`hoogte ${hoogte}, verstopt ${verstopt ? 'aan' : 'uit'} ${name}: ` +
      `noodstand ${fallback}/${n}, verstopte toren in ${hidden}/${sideQs} zij-/voorvragen, ` +
      `gem ${(ms / n).toFixed(0)} ms, traagst ${worst.toFixed(0)} ms`);
  }
}
// Hoeveel willekeurige bouwsels hebben minstens één leesbare stand?
for (const h of [2, 3]) {
  let ok = 0;
  for (let i = 0; i < 200; i++) if (chooseView([randomFigure(h)], VIEW_KEYS)) ok++;
  console.log(`hoogte ${h}: ${ok}/200 willekeurige bouwsels hebben een leesbare stand (4 pijlen)`);
}
console.log(problems ? `${problems} problemen` : 'alle controles ok');
