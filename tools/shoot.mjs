// Test de gebouwde app in Chrome:
//  1. schermafbeeldingen op de Schoolwijs-schermgroottes (beginscherm, de drie oefeningen,
//     na controleren met automatisch meekijken, eindscherm) en controle dat niets moet scrollen;
//  2. een volledige reeks met een nagebootste Schoolwijs-opdracht: elke oproep naar de SDK wordt
//     gecontroleerd tegen schoolwijs.json;
//  3. (met SDK_DIR=map met v1.js en v1/theme.css) de echte SDK buiten Schoolwijs (standalone).
// Gebruik: npm run build && node tools/shoot.mjs [uitvoermap]
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createTracker, update } from '../src/adapt.js';
import { LEVELS, LEVEL_KEYS, SKILLS } from '../src/questions.js';

const dir = join(import.meta.dirname, '..');
const outDir = process.argv[2] || join(dir, 'shots');
await mkdir(outDir, { recursive: true });
const manifest = JSON.parse(await readFile(join(dir, 'dist/schoolwijs.json'), 'utf8'));
const SDK_DIR = process.env.SDK_DIR;

// kleine webserver: /app/* = dist, /_sdk/* = SDK (indien gegeven)
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = null;
  if (path.startsWith('/app/')) file = join(dir, 'dist', path.slice(5) || 'index.html');
  else if (path === '/_sdk/v1/theme.css' && SDK_DIR) file = join(SDK_DIR, 'theme.css');
  else if (path.startsWith('/_sdk/') && SDK_DIR) file = join(SDK_DIR, path.slice(6));
  try {
    if (!file) throw new Error('404');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}/app/index.html`;

const sizes = { chromebook: [1366, 550], digibord: [1920, 870], ipad: [768, 870], ipadliggend: [1024, 610], gsm: [390, 670] };
// SIZES=gsm,chromebook voor enkele formaten, SIZES=geen om enkel de reeksen te testen
const only = process.env.SIZES ? process.env.SIZES.split(',').filter((n) => sizes[n]) : Object.keys(sizes);
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errors = [];
// ignore: meldingen die in deze test verwacht zijn
const watch = (page, name, ignore = null) => {
  page.on('console', (m) => {
    const t = m.text();
    if (!['error', 'warning'].includes(m.type()) || t.includes('GL Driver') || t.includes('GPU stall')) return;
    if (ignore?.test(t)) return;
    if (t.includes('Failed to load resource')) return; // zie 'response' hieronder
    errors.push(`${name}: ${m.type()}: ${t}`);
  });
  page.on('pageerror', (e) => errors.push(`${name}: pageerror: ${e.message}`));
  page.on('response', (r) => {
    if (r.status() < 400) return;
    const path = new URL(r.url()).pathname;
    // buiten Schoolwijs bestaat /_sdk/ niet; de lettertypes van de SDK hebben we lokaal niet
    if ((!SDK_DIR && path.startsWith('/_sdk/')) || path.startsWith('/_sdk/v1/fonts/')) return;
    errors.push(`${name}: ${r.status()} ${path}`);
  });
};
const overflow = (page) => page.evaluate(() => {
  const out = {};
  for (const el of [document.documentElement, document.querySelector('.app'), ...document.querySelectorAll('.panel:not([hidden])')]) {
    const d = el.scrollHeight - el.clientHeight;
    if (d > 2) out[el.id || el.className || el.tagName] = d;
    const dx = el.scrollWidth - el.clientWidth;
    if (dx > 2) out[`${el.id || el.className || el.tagName} (breedte)`] = dx;
  }
  return out;
});
const noScroll = async (page, label) => {
  const o = await overflow(page);
  if (Object.keys(o).length) errors.push(`${label}: scroll nodig ${JSON.stringify(o)}`);
};
const currentType = (page) => page.evaluate(() => {
  if (!document.querySelector('.stage-options').hidden) return 3;
  return document.querySelector('.choices.three') ? 1 : 2;
});
async function answer(page, wrongFirst) {
  const type = await currentType(page);
  const sel = { 1: '.choices .tile', 2: '.choices .tile', 3: '.pick' }[type];
  const n = (await page.$$(sel)).length;
  await page.locator(sel).nth(wrongFirst ? n - 1 : 0).click();
  await page.click('#btn-check');
  return type;
}
// Uitgewerkt voorbeeld: de eerste keer dat een soort oefening komt.
const isExample = (page) => page.$eval('#counter', (el) => el.textContent.startsWith('Voorbeeld'));
async function skipExample(page) {
  if (!(await isExample(page))) return false;
  await page.click('#btn-next');
  await page.waitForTimeout(150);
  return true;
}
// Na een eerste fout: tip en tweede kans (de knop Controleer blijft staan).
const inTip = (page) => page.$eval('#btn-check', (b) => !b.hidden);
async function secondTry(page, type, last) {
  const sel = { 1: '.choices .tile:not(:disabled)', 2: '.choices .tile:not(:disabled)', 3: '.pick:not(:disabled)' }[type];
  const opts = page.locator(sel);
  await opts.nth(last ? (await opts.count()) - 1 : 0).click();
  await page.click('#btn-check');
}

// Na een fout: slepen draait het bouwsel, 'Terug' zet het terug, pijltjestoetsen draaien ook.
async function freeRotate(page, label, type, shot) {
  const sceneSel = type === 3 ? '.opt .scene' : '#scene-main';
  const state = () => page.evaluate(() => ({
    badge: !document.querySelector('#look-badge').hidden,
    reset: !document.querySelector('#reset-view').hidden,
    tip: !document.querySelector('#drag-tip').hidden,
  }));
  const before = await page.locator('.stage').screenshot();
  const box = await page.locator(`${sceneSel} canvas`).first().boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(cx + i * 10, cy - i * 4);
  await page.mouse.up();
  await page.waitForTimeout(300);
  let st = await state();
  if (st.badge || !st.reset || !st.tip) errors.push(`${label}: na slepen ${JSON.stringify(st)}`);
  const after = await page.locator('.stage').screenshot();
  if (before.equals(after)) errors.push(`${label}: beeld verandert niet bij slepen`);
  await page.screenshot({ path: shot });
  await page.click('#reset-view');
  await page.waitForTimeout(1300);
  st = await state();
  if (st.reset) errors.push(`${label}: 'Terug' blijft zichtbaar na terugzetten`);
  await page.focus(sceneSel);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(200);
  st = await state();
  if (!st.reset) errors.push(`${label}: pijltjestoetsen draaien niet`);
}

// ---------- 1. schermafbeeldingen ----------
for (const name of only) {
  const [w, h] = sizes[name];
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  watch(page, name);
  await page.goto(base);
  await page.waitForSelector('#start-panel:not([hidden])', { timeout: 5000 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(outDir, `${name}-0-start.png`) });
  await noScroll(page, `${name} beginscherm`);
  if (!(await page.$eval('#version', (el) => el.hidden))) errors.push(`${name}: versie zichtbaar zonder Schoolwijs`);
  for (const type of [1, 2, 3]) {
    await page.goto(`${base}?niveau=moeilijk&type=${type}`);
    await page.waitForSelector('#q-panel:not([hidden])');
    if (!(await isExample(page))) errors.push(`${name} type${type}: geen voorbeeld bij de eerste vraag`);
    await page.waitForTimeout(2600); // het voorbeeld kijkt mee langs de pijl
    await page.screenshot({ path: join(outDir, `${name}-type${type}-voorbeeld.png`) });
    await noScroll(page, `${name} type${type} voorbeeld`);
    if (!(await page.$('.feedback.example')) || (await currentType(page)) !== type) errors.push(`${name} type${type}: voorbeeld klopt niet`);
    await skipExample(page);
    if (await isExample(page)) errors.push(`${name} type${type}: tweede voorbeeld na elkaar`);
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(outDir, `${name}-type${type}.png`) });
    await noScroll(page, `${name} type${type}`);
    // probeer een fout antwoord: eerst een tip, dan een tweede poging
    await answer(page, true);
    await page.waitForTimeout(400);
    const hadTip = await inTip(page);
    if (hadTip) {
      await page.screenshot({ path: join(outDir, `${name}-type${type}-tip.png`) });
      await noScroll(page, `${name} type${type} tip`);
      if (!(await page.$('.feedback.bad'))) errors.push(`${name} type${type}: tip zonder rode feedback`);
      if (await page.$eval('#look-badge', (el) => !el.hidden)) errors.push(`${name} type${type}: tip verklapt het aanzicht`);
      await secondTry(page, type, true);
      await page.waitForTimeout(400);
    }
    await page.screenshot({ path: join(outDir, `${name}-type${type}-check.png`) });
    await noScroll(page, `${name} type${type} na controle`);
    const bad = await page.$('.feedback.bad');
    if (bad) {
      await page.waitForTimeout(2600); // automatisch meekijken
      const look = await page.evaluate(() => !document.querySelector('#look-badge').hidden && !document.querySelector('#reset-view').hidden);
      if (!look) errors.push(`${name} type${type}: kijkt niet automatisch mee na een fout`);
      await page.screenshot({ path: join(outDir, `${name}-type${type}-look.png`) });
      await freeRotate(page, `${name} type${type}`, type, join(outDir, `${name}-type${type}-drag.png`));
    } else if (!hadTip && !(await page.$eval('#drag-tip', (el) => el.hidden))) {
      errors.push(`${name} type${type}: draaitip zichtbaar na een meteen juist antwoord`);
    }
  }
  // eindscherm
  await page.goto(`${base}?niveau=gemakkelijk&aantal=5`);
  await page.waitForSelector('#q-panel:not([hidden])');
  for (let i = 0; i < 20 && !(await page.$('#end-panel:not([hidden])')); i++) {
    if (await skipExample(page)) continue;
    const type = await answer(page, false);
    if (await inTip(page)) await secondTry(page, type, false);
    await page.click('#btn-next');
  }
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(outDir, `${name}-9-end.png`) });
  await noScroll(page, `${name} eindscherm`);
  await page.close();
}

// ---------- 1b. leesvoorkeur 'groot' (theme.css: 125%) ----------
if (SDK_DIR) for (const name of ['chromebook', 'gsm', 'ipadliggend']) {
  const [w, h] = sizes[name];
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  watch(page, `${name}-groot`);
  for (const type of [1, 2, 3]) {
    await page.goto(`${base}?niveau=moeilijk&type=${type}`);
    await page.waitForSelector('#q-panel:not([hidden])', { timeout: 6000 });
    await page.evaluate(() => document.documentElement.setAttribute('data-sw-reading', 'large'));
    await skipExample(page);
    await answer(page, true);
    await page.waitForTimeout(400);
    if (await inTip(page)) {
      await noScroll(page, `${name} groot type${type} tip`);
      await secondTry(page, type, true);
      await page.waitForTimeout(400);
    }
    await noScroll(page, `${name} groot type${type} na controle`);
    await page.screenshot({ path: join(outDir, `groot-${name}-type${type}.png`) });
  }
  await page.close();
}

// ---------- 1c. zonder WebGL: het grondplan in 2D ----------
for (const name of only.filter((n) => ['gsm', 'chromebook', 'digibord'].includes(n))) {
  const [w, h] = sizes[name];
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  watch(page, `${name}-2d`, /WebGL|Geen 3D/);
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return /webgl/i.test(type) ? null : get.call(this, type, ...rest);
    };
  });
  for (const type of [1, 2, 3]) {
    await page.goto(`${base}?niveau=moeilijk&type=${type}`);
    await page.waitForSelector('#q-panel:not([hidden])', { timeout: 5000 });
    const st = await page.evaluate(() => ({
      canvas: document.querySelectorAll('canvas').length,
      flat: document.querySelectorAll('.scene .flat').length,
      shown: [...document.querySelectorAll('.scene .flat svg')].some((svg) => svg.getBoundingClientRect().width > 50),
      note: !!document.querySelector('.flat-note'),
    }));
    if (st.canvas || st.flat !== 4 || !st.shown || !st.note) errors.push(`${name} 2d: ${JSON.stringify(st)}`);
    if (type === 1) await page.screenshot({ path: join(outDir, `2d-${name}-voorbeeld.png`) });
    await skipExample(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(outDir, `2d-${name}-type${type}.png`) });
    await noScroll(page, `${name} 2d type${type}`);
    if (type === 2) {
      // een pijl in het grondplan aantikken kiest dat aanzicht
      await page.click('.stage-main .flat-arrow[data-key="boven"]');
      const pressed = await page.$eval('.tile[data-k="boven"]', (b) => b.getAttribute('aria-pressed'));
      if (pressed !== 'true') errors.push(`${name} 2d: pijl aantikken kiest niets`);
    }
    if (type === 3) {
      await page.click('.opt >> nth=1');
      if (!(await page.$('.opt.selected'))) errors.push(`${name} 2d: bouwsel aantikken kiest niets`);
    }
    await answer(page, true);
    await page.waitForTimeout(300);
    if (await inTip(page)) {
      if (await page.$eval('#drag-tip', (el) => !el.hidden)) errors.push(`${name} 2d: draaitip zonder 3D`);
      await secondTry(page, type, true);
      await page.waitForTimeout(1500);
    }
    await page.screenshot({ path: join(outDir, `2d-${name}-type${type}-check.png`) });
    await noScroll(page, `${name} 2d type${type} na controle`);
  }
  await page.close();
}

// ---------- 1d. voorlezen (voorkeur readAloud) ----------
for (const name of only.filter((n) => ['gsm', 'chromebook'].includes(n))) {
  const [w, h] = sizes[name];
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  watch(page, `${name}-voorlezen`);
  await page.addInitScript(() => {
    // een Vlaamse stem, want Chrome zonder venster heeft er geen
    window.__spoken = [];
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    const synth = { getVoices: () => [{ lang: 'nl-BE', name: 'Test' }], speak: (u) => window.__spoken.push(u.text), cancel() {}, addEventListener() {} };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    const handlers = {};
    window.__emit = (ev, data) => handlers[ev]?.(data);
    const sess = {
      context: { mode: 'learner', app: { id: 'blokkenbouwsels', version: '1', title: '' }, assignment: { id: 'x', goals: [], dueAt: null },
        settings: { niveau: 'gemiddeld', aantal: 10 }, preferences: { sound: true, reducedMotion: false, reading: 'default', readAloud: true } },
      ready() {}, progress() {}, on: (ev, h) => { handlers[ev] = h; return () => {}; },
      evidence: { answer: async () => ({}), milestone: async () => ({}), complete: async () => ({}) },
    };
    Object.defineProperty(window, 'Schoolwijs', { value: { connect: async () => sess }, configurable: false });
  });
  await page.goto(base);
  await page.waitForSelector('#q-panel:not([hidden])', { timeout: 5000 });
  await skipExample(page);
  const visible = () => page.$eval('#read-aloud', (b) => !b.hidden);
  if (!(await visible())) errors.push(`${name} voorlezen: geen knop`);
  await noScroll(page, `${name} voorlezen`);
  await page.screenshot({ path: join(outDir, `voorlezen-${name}.png`) });
  await page.click('#read-aloud');
  const question = await page.$eval('#q-text', (el) => el.textContent);
  let spoken = await page.evaluate(() => window.__spoken.at(-1) || '');
  if (!spoken.startsWith(question)) errors.push(`${name} voorlezen: leest ${JSON.stringify(spoken)}`);
  await answer(page, true); // daarna staat er feedback: een tip of de uitleg
  await page.waitForTimeout(300);
  await noScroll(page, `${name} voorlezen na controle`);
  await page.click('#read-aloud');
  spoken = await page.evaluate(() => window.__spoken.at(-1) || '');
  const fb = await page.$eval('#feedback', (el) => el.textContent.replace(/\s+/g, ' ').trim());
  if (!spoken.includes(fb.slice(0, 20))) errors.push(`${name} voorlezen: feedback niet voorgelezen (${JSON.stringify(spoken)})`);
  await page.evaluate(() => window.__emit('preferences', { readAloud: false }));
  if (await visible()) errors.push(`${name} voorlezen: knop blijft na het uitzetten`);
  await page.close();
}

// ---------- 2. reeks met een nagebootste Schoolwijs-opdracht ----------
// store: de bewaarde gegevens van de leerling (sw.storage), om een volgende sessie na te bootsen.
async function series(settings, label, store = {}) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 550 } });
  watch(page, label);
  await page.addInitScript(([settings, store]) => {
    window.__calls = [];
    window.__store = store;
    const copy = (v) => JSON.parse(JSON.stringify(v));
    const log = (name, arg) => { window.__calls.push({ name, arg: arg === undefined ? null : JSON.parse(JSON.stringify(arg)) }); };
    const sess = {
      context: {
        mode: 'learner', app: { id: 'blokkenbouwsels', version: '1.2.3', title: 'Blokkenbouwsels' },
        assignment: { id: 'x', goals: [], dueAt: null }, settings, preferences: {},
      },
      ready: () => log('ready'),
      progress: (done, total) => log('progress', { done, total }),
      evidence: {
        answer: async (a) => { log('answer', a); return { reward: { xp: 0 } }; },
        milestone: async (id) => { log('milestone', id); return { reward: { xp: 0 }, first: true }; },
        complete: async (c) => { log('complete', c); return { reward: { xp: 0 } }; },
      },
      storage: {
        get: async (k) => (k in window.__store ? copy(window.__store[k]) : null),
        set: async (k, v) => { window.__store[k] = copy(v); },
        remove: async (k) => { delete window.__store[k]; },
        keys: async () => Object.keys(window.__store),
      },
    };
    Object.defineProperty(window, 'Schoolwijs', { value: { connect: async () => sess }, configurable: false });
  }, [settings, store]);
  await page.goto(base);
  await page.waitForSelector('#q-panel:not([hidden])', { timeout: 5000 });
  const version = await page.$eval('#version', (el) => (el.hidden ? null : el.textContent));
  if (version !== 'Versie 1.2.3') errors.push(`${label}: versie ${JSON.stringify(version)}`);
  const types = [];
  const levels = [];
  const examples = [];
  let questions = 0;
  for (; questions < 80 && !(await page.$('#end-panel:not([hidden])')); questions++) {
    if (await isExample(page)) {
      examples.push(await currentType(page));
      await skipExample(page);
      questions--;
      continue;
    }
    levels.push((await page.$eval('#counter', (el) => el.textContent)).split(' · ')[1]);
    const type = await answer(page, questions % 3 === 0);
    types.push(type);
    await page.waitForTimeout(80);
    if (await inTip(page)) {
      await secondTry(page, type, questions % 2 === 0);
      await page.waitForTimeout(80);
    }
    await page.click('#btn-next');
  }
  await page.waitForTimeout(300);
  const calls = await page.evaluate(() => window.__calls);
  const by = (n) => calls.filter((c) => c.name === n);
  const answers = by('answer');
  const check = (cond, msg) => { if (!cond) errors.push(`${label}: ${msg}`); };
  check(by('ready').length === 1, `ready ${by('ready').length} keer`);
  const firsts = answers.filter((a) => !a.arg.hints);
  check(firsts.length === questions, `${firsts.length} eerste pogingen voor ${questions} vragen`);
  // een poging na een tip volgt altijd op een foute eerste poging voor dezelfde vraag
  answers.forEach((a, i) => {
    if (a.arg.hints === undefined) return;
    const prev = answers[i - 1]?.arg;
    check(a.arg.hints === 1 && prev && prev.item === a.arg.item && prev.correct === false && !prev.hints,
      `poging na tip zonder foute eerste poging: ${JSON.stringify(a.arg)}`);
  });
  check(by('complete').length === 1, `complete ${by('complete').length} keer`);
  check(calls[calls.length - 1].name === 'complete', 'complete is niet de laatste oproep');
  const right = firsts.filter((a) => a.arg.correct).length;
  const hinted = answers.filter((a) => a.arg.hints && a.arg.correct).length;
  const c = by('complete')[0]?.arg;
  check(c && c.score === right + hinted / 2 && c.max === questions,
    `complete ${JSON.stringify(c)} terwijl ${right} meteen juist en ${hinted} na een tip, van ${questions}`);
  check(questions >= settings.aantal, `minder vragen (${questions}) dan ingesteld (${settings.aantal})`);
  for (const { arg: a } of answers) {
    check(typeof a.correct === 'boolean' && a.score === undefined, `correct/score fout: ${JSON.stringify(a)}`);
    check(a.item && a.item.length <= 64, `item ${a.item}`);
    check(a.skills.every((s) => manifest.skills[s]), `onbekende skill ${a.skills}`);
    check(!a.errorType || manifest.errorTypes[a.errorType], `onbekend errorType ${a.errorType}`);
    check(a.correct || a.errorType, `fout antwoord zonder errorType: ${a.item}`);
    check((a.response || '').length <= 200 && (a.expected || '').length <= 200, 'tekst te lang');
    check(typeof a.ms === 'number', 'geen ms');
  }
  for (const m of by('milestone')) check(manifest.milestones[m.arg], `onbekende mijlpaal ${m.arg}`);
  const prog = by('progress');
  check(prog.length === questions && prog.every((p) => p.arg.done <= p.arg.total), `progress ${JSON.stringify(prog.map((p) => p.arg))}`);
  // types wisselen af: nooit twee keer na elkaar hetzelfde nieuwe type (herhalingen tellen niet)
  const firstRound = types.slice(0, settings.aantal);
  console.log(`${label}: ${questions} vragen, ${right} meteen juist, ${hinted} na een tip, types ${types.join('')}, ` +
    `fouttypes ${JSON.stringify(answers.filter((a) => !a.arg.correct).map((a) => a.arg.errorType))}, ` +
    `mijlpalen ${JSON.stringify(by('milestone').map((m) => m.arg))}, niveau-check ${answers.every((a) => a.arg.item)} `);
  check(new Set(firstRound).size === 3, `niet alle drie de types: ${firstRound.join('')}`);
  // Adaptief niveau: speel de antwoorden opnieuw af met adapt.js. Een nieuwe vraag staat op het
  // niveau van haar vaardigheid; een herhaalde vraag op het niveau van de eerste keer.
  const track = createTracker(SKILLS, LEVEL_KEYS.indexOf(settings.niveau), LEVEL_KEYS.length - 1);
  // ook een vraag van vorige keer komt terug op haar eigen niveau
  const first = Object.fromEntries((store.herhaal || []).map((q) => [q.item, LEVELS[q.level].naam]));
  firsts.forEach(({ arg: a }, i) => {
    const skill = a.skills[0];
    const want = LEVELS[LEVEL_KEYS[track.skills[skill].level]].naam;
    check(levels[i] === want || levels[i] === first[a.item],
      `vraag ${i + 1} (${skill}) op niveau ${levels[i]}, verwacht ${want}${first[a.item] ? ` of ${first[a.item]}` : ''}`);
    first[a.item] ??= levels[i];
    update(track, skill, a.correct);
  });
  console.log(`${label}: niveaus ${levels.map((l) => l?.slice(0, 4)).join(' ')}`);
  // Een voorbeeld bij elke soort oefening, één keer per leerling, vóór de eerste vraag van die soort.
  const seenBefore = store.voorbeelden || [];
  const wantExamples = [...new Set(types)].filter((t) => !seenBefore.includes(t)).sort().join('');
  check([...examples].sort().join('') === wantExamples, `voorbeelden ${examples.join('')}, verwacht ${wantExamples}`);
  // Bewaard voor de volgende keer: elke vraag die niet meteen juist was (hoogstens 8).
  const after = await page.evaluate(() => window.__store);
  const kept = (after.herhaal || []).map((q) => q.item);
  const missed = [...new Set(firsts.filter((a) => !a.arg.correct).map((a) => a.arg.item))];
  check(kept.length <= 8, `${kept.length} vragen bewaard`);
  check(missed.slice(-8).every((it) => kept.includes(it)) || missed.length > 8, `foute vragen niet bewaard: ${missed.filter((it) => !kept.includes(it))}`);
  const before = (store.herhaal || []).map((q) => q.item);
  check(kept.every((it) => missed.includes(it) || before.includes(it)), `onbekende vraag bewaard`);
  await page.screenshot({ path: join(outDir, `${label}-end.png`) });
  await page.close();
  return { store: after, firsts };
}
await series({ niveau: 'moeilijk', aantal: 12 }, 'opdracht-moeilijk');
await series({ niveau: 'gemakkelijk', aantal: 10 }, 'opdracht-gemakkelijk');
const s1 = await series({ niveau: 'gemiddeld', aantal: 20 }, 'opdracht-gemiddeld');
// een volgende sessie: de bewaarde vragen komen terug, en wat meteen juist is, verdwijnt uit de lijst
{
  const stored = (s1.store.herhaal || []).map((q) => q.item);
  const s2 = await series({ niveau: 'gemiddeld', aantal: 10 }, 'opdracht-volgende-keer', s1.store);
  const asked = s2.firsts.map((a) => a.arg.item);
  const back = stored.filter((it) => asked.includes(it));
  if (stored.length && back.length !== Math.min(stored.length, Math.ceil(10 / 3))) {
    errors.push(`volgende keer: ${back.length} van ${stored.length} bewaarde vragen teruggekomen`);
  }
  const kept = (s2.store.herhaal || []).map((q) => q.item);
  for (const it of back) {
    const tries = s2.firsts.filter((a) => a.arg.item === it);
    if (tries[0].arg.correct && kept.includes(it)) errors.push(`volgende keer: ${it} meteen juist maar nog bewaard`);
  }
  console.log(`volgende keer: ${stored.length} bewaard, ${back.length} teruggekomen, nu ${kept.length} bewaard`);
}

// ---------- 3. echte SDK, buiten Schoolwijs ----------
if (SDK_DIR) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 550 } });
  watch(page, 'sdk-standalone');
  const log = [];
  page.on('console', (m) => log.push(m.text()));
  await page.goto(base);
  await page.waitForSelector('#start-panel:not([hidden])', { timeout: 6000 });
  const mode = await page.evaluate(async () => (await window.Schoolwijs.connect()).context.mode);
  await page.click('.level >> nth=1');
  await skipExample(page);
  await answer(page, false);
  await page.waitForTimeout(300);
  console.log(`sdk-standalone: modus ${mode}, console: ${log.filter((l) => /answer|evidence/i.test(l)).slice(0, 2).join(' | ') || '(geen evidence-log)'}`);
  await page.screenshot({ path: join(outDir, 'sdk-standalone.png') });
  await page.close();
}

await browser.close();
server.close();
console.log(errors.length ? errors.join('\n') : 'geen fouten');
process.exit(errors.length ? 1 : 0);
