// Controleert de generator zonder browser: vindt hij altijd een leesbare camerastand,
// klopt het niveau (hoogte, verstopte torens), is er precies één juist antwoord,
// en hoe snel gaat het? Gebruik: node tools/check.mjs [aantal per combinatie]
import { LEVELS, LEVEL_KEYS, BUILD, SKILLS, SKILL_KEYS, errorType, answerText, expectedText } from '../src/questions.js';
import { hasHiddenTower, view, VIEW_KEYS } from '../src/model.js';
import { createTracker, update, nextSkill, allMastered } from '../src/adapt.js';

const n = +(process.argv[2] || 100);
let problems = 0;
const fail = (msg) => { problems++; if (problems < 20) console.log('  FOUT:', msg); };
const ERRORS = ['links-rechts', 'ander-aanzicht', 'verstopte-toren', 'telfout'];

for (const lk of LEVEL_KEYS) {
  const lv = LEVELS[lk];
  for (const type of [1, 2, 3]) {
    let fallback = 0, hidden = 0, sideQs = 0, ms = 0, worst = 0;
    const errs = {};
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      const q = BUILD[type](lv);
      const dt = performance.now() - t0;
      ms += dt; worst = Math.max(worst, dt);
      if (typeof q.cam.score !== 'number') fallback++;
      const figs = q.type === 3 ? q.options.map((o) => o.f) : [q.f];
      for (const f of figs) if (Math.max(...f) > lv.hoogte) fail(`${lk} Q${type} te hoog: ${f}`);
      const main = q.type === 3 ? q.options.find((o) => o.correct).f : q.f;
      if (q.key !== 'boven') {
        sideQs++;
        const h = hasHiddenTower(main, q.key);
        if (h) hidden++;
        if (lv.verstopt && !h) fail(`${lk} Q${type}: verstopte toren ontbreekt`);
        if (!lv.verstopt) for (const f of figs) if (hasHiddenTower(f, q.key)) fail(`${lk} Q${type}: verstopte toren terwijl niet toegelaten`);
      }
      if (q.item.length > 64) fail(`item-id te lang: ${q.item}`);
      if (q.type === 1) {
        if (q.options.length !== 3) fail('Q1 niet 3 opties');
        if (q.options.filter((o) => o.g === view(q.f, q.key)).length !== 1) fail('Q1 niet precies één juist antwoord');
        q.options.forEach((o, i) => { if (o.why !== 'juist') { const e = errorType(q, i); errs[e] = (errs[e] || 0) + 1; } });
      }
      if (q.type === 2) {
        if (VIEW_KEYS.filter((k) => view(q.f, k) === q.given).length !== 1) fail('Q2 aanzicht niet uniek');
        VIEW_KEYS.forEach((k) => { if (k !== q.key) { const e = errorType(q, k); errs[e] = (errs[e] || 0) + 1; } });
      }
      if (q.type === 3) {
        if (q.options.filter((o) => view(o.f, q.key) === q.given).length !== 1) fail('Q3 niet precies één passend bouwsel');
        q.options.forEach((o, i) => { if (!o.correct) { const e = errorType(q, i); errs[e] = (errs[e] || 0) + 1; } });
      }
      for (const e of Object.keys(errs)) if (!ERRORS.includes(e)) fail(`onbekend fouttype ${e}`);
      const sel = q.type === 2 ? q.key : 0;
      if (answerText(q, sel).length > 200 || expectedText(q).length > 200) fail('tekst te lang');
      JSON.parse(JSON.stringify(q)); // moet bewaard kunnen worden
    }
    console.log(`${lk.padEnd(11)} Q${type}: noodstand ${fallback}/${n}, verstopte toren ${hidden}/${sideQs}, ` +
      `gem ${(ms / n).toFixed(0)} ms, traagst ${worst.toFixed(0)} ms, afleiders ${JSON.stringify(errs)}`);
  }
}
// Per vaardigheid: de vraag gaat enkel over haar eigen aanzichten.
for (const skill of SKILLS) {
  const fallbacks = [];
  for (const lk of LEVEL_KEYS) for (const type of [1, 2, 3]) {
    let fallback = 0, worst = 0;
    for (let i = 0; i < Math.ceil(n / 4); i++) {
      const t0 = performance.now();
      const q = BUILD[type](LEVELS[lk], SKILL_KEYS[skill]);
      worst = Math.max(worst, performance.now() - t0);
      if (!SKILL_KEYS[skill].includes(q.key)) fail(`${skill} ${lk} Q${type}: aanzicht ${q.key}`);
      if (typeof q.cam.score !== 'number') fallback++;
    }
    fallbacks.push(`${lk.slice(0, 3)} Q${type} ${fallback} (${worst.toFixed(0)} ms)`);
  }
  console.log(`${skill.padEnd(13)} noodstand/traagst: ${fallbacks.join(', ')}`);
}

// Adaptief niveau
const run = (start, answers) => {
  const t = createTracker(['s'], start, 2);
  const out = answers.map((a) => update(t, 's', a));
  return { ...t.skills.s, out };
};
const expect = (label, got, want) => {
  for (const [k, v] of Object.entries(want)) if (got[k] !== v) fail(`adapt ${label}: ${k} = ${got[k]}, verwacht ${v}`);
};
expect('sterk begin: elk juist antwoord stijgt', run(0, [true, true]), { level: 2, mastered: false });
expect('beheerst na 3 juist op moeilijk', run(0, [true, true, true, true, true]), { level: 2, mastered: true });
expect('na een fout: 2 juist nodig', run(0, [false, true]), { level: 0 });
expect('na een fout: 2 juist = hoger', run(0, [false, true, true]), { level: 1 });
expect('2 fout na elkaar = lager', run(2, [false, false]), { level: 1 });
expect('1 fout = niet lager', run(2, [false, true]), { level: 2 });
expect('niet lager dan gemakkelijk', run(0, [false, false, false, false]), { level: 0 });
expect('lager = niet meer beheerst', run(2, [true, true, true, false, false]), { level: 1, mastered: false });
{
  const t = createTracker(SKILLS, 0, 2);
  const seen = new Set();
  let last = null;
  for (let i = 0; i < 60; i++) {
    const s = nextSkill(t, last);
    if (s === last) fail('adapt: twee keer na elkaar dezelfde vaardigheid');
    seen.add(s);
    last = s;
  }
  if (seen.size !== SKILLS.length) fail('adapt: niet alle vaardigheden komen aan bod');
  t.skills.vooraanzicht.mastered = true;
  for (let i = 0; i < 30; i++) if (nextSkill(t, null) === 'vooraanzicht') { fail('adapt: beheerste vaardigheid gekozen'); break; }
  for (const s of SKILLS) t.skills[s].mastered = true;
  if (!allMastered(t) || !SKILLS.includes(nextSkill(t, 'zijaanzicht'))) fail('adapt: alles beheerst');
}

console.log(problems ? `${problems} problemen` : 'alle controles ok');
process.exit(problems ? 1 : 0);
