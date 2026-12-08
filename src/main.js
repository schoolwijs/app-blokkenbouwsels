import {
  VIEW, VIEW_KEYS, NEUTRAL_FILL, view, sideHeights, hasHiddenTower, describeHeights, pick, shuffle,
} from './model.js';
import {
  LEVELS, LEVEL_KEYS, BUILD, SKILL, SKILLS, SKILL_KEYS, errorType, answerText, expectedText, buildQ2,
} from './questions.js';
import { createTracker, update, nextSkill, allMastered } from './adapt.js';
import { BlokScene } from './scene.js';
import { FlatScene } from './flat.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const els = {
  play: $('.play'),
  stage: $('.stage'),
  stageMain: $('.stage-main'),
  stageOptions: $('.stage-options'),
  sceneMain: $('#scene-main'),
  opts: $$('.opt'),
  startPanel: $('#start-panel'),
  qPanel: $('#q-panel'),
  endPanel: $('#end-panel'),
  levels: $$('.level'),
  counter: $('#counter'),
  qText: $('#q-text'),
  qFigure: $('#q-figure'),
  qBody: $('#q-body'),
  feedback: $('#feedback'),
  btnCheck: $('#btn-check'),
  btnNext: $('#btn-next'),
  reset: $('#reset-view'),
  dragTip: $('#drag-tip'),
  lookBadge: $('#look-badge'),
  endTitle: $('#end-title'),
  endScore: $('#end-score'),
  endExtra: $('#end-extra'),
  version: $('#version'),
  readAloud: $('#read-aloud'),
};

// Mogelijke afbreekpunten (zacht afbreekstreepje) voor smalle knoppen met grote letters.
const SPLIT = {
  voor: 'voor\u00ADaanzicht', boven: 'boven\u00ADaanzicht',
  links: 'linker\u00ADzij\u00ADaanzicht', rechts: 'rechter\u00ADzij\u00ADaanzicht',
};
const PRAISE = ['Super!', 'Knap gedaan!', 'Helemaal juist!', 'Goed gezien!', 'Top!'];
const MILESTONES = {
  'vier-aanzichten': 'Alle vier de aanzichten juist',
  'verstopte-toren': 'Een verstopte toren gevonden',
  foutloos: 'Een hele reeks zonder fouten',
  'alles-beheerst': 'Alle aanzichten beheerst',
};
const SKILL_NAME = { vooraanzicht: 'vooraanzicht', bovenaanzicht: 'bovenaanzicht', zijaanzicht: 'zijaanzichten' };
const AUTO_LOOK_MS = 900;

// ---------- Schoolwijs ----------
let sw = null;
const sent = [];
// Een fout in de SDK mag de oefening niet stoppen.
const send = (call) => { if (call) sent.push(call.catch((e) => console.warn(e?.message || e))); };

// ---------- onthouden tot de volgende keer (sw.storage) ----------
// Vragen die de leerling niet meteen juist had, komen in een volgende sessie terug.
// Zo'n vraag verdwijnt uit de lijst zodra de leerling ze in een latere sessie meteen juist heeft.
const REVIEW_KEY = 'herhaal';
const REVIEW_MAX = 8;
const EXAMPLES_KEY = 'voorbeelden'; // de soorten oefeningen waarvan de leerling het voorbeeld al zag
let review = [];

const validQuestion = (q) => !!q && [1, 2, 3].includes(q.type) && VIEW_KEYS.includes(q.key) &&
  typeof q.item === 'string' && !!LEVELS[q.level] && Array.isArray(q.cam?.per) &&
  (q.type === 2 ? Array.isArray(q.f) && typeof q.given === 'string' : Array.isArray(q.options) && q.options.length === 3);

async function loadStored() {
  if (!sw?.storage) return;
  try {
    const [list, seen] = await Promise.all([sw.storage.get(REVIEW_KEY), sw.storage.get(EXAMPLES_KEY)]);
    review = Array.isArray(list) ? list.filter(validQuestion).slice(-REVIEW_MAX) : [];
    if (Array.isArray(seen)) seenExamples = new Set(seen.filter((t) => [1, 2, 3].includes(t)));
  } catch (e) {
    console.warn(e?.message || e);
  }
}

function saveReview() {
  if (sw?.storage) send(sw.storage.set(REVIEW_KEY, review));
}

function remember(q) {
  review = [...review.filter((r) => r.item !== q.item), q].slice(-REVIEW_MAX);
  saveReview();
}

function forget(q) {
  const before = review.length;
  review = review.filter((r) => r.item !== q.item);
  if (review.length !== before) saveReview();
}

// ---------- voorlezen (voorkeur readAloud) ----------
// Een knop "Lees voor" als de leerling dat wil en de browser een Vlaamse of Nederlandse stem heeft.
const speech = window.speechSynthesis;
let voice = null;
let wantsReadAloud = false;

function pickVoice() {
  const voices = speech?.getVoices?.() ?? [];
  const lang = (v) => v.lang.replace('_', '-').toLowerCase();
  voice = voices.find((v) => lang(v) === 'nl-be') ?? voices.find((v) => lang(v) === 'nl-nl') ?? null;
  updateReadAloud();
}

function updateReadAloud() {
  els.readAloud.hidden = !(wantsReadAloud && voice);
}

function readAloud() {
  if (!voice) return;
  speech.cancel();
  const parts = [els.qText.textContent];
  if (!els.qPanel.classList.contains('checked')) parts.push($('.sub', els.qBody)?.textContent);
  if (els.feedback.classList.contains('show')) parts.push(els.feedback.textContent);
  const u = new SpeechSynthesisUtterance(parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim());
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.95;
  speech.speak(u);
}

if (speech) {
  pickVoice();
  speech.addEventListener?.('voiceschanged', pickVoice);
}

// ---------- tekenhulpjes ----------
function gridSVG(g, fill, cls = '') {
  const s = 30, pad = 5, W = s * 3 + pad * 2;
  let cells = '';
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const on = g[r * 3 + c] === '1';
    const x = pad + c * s, y = pad + r * s;
    cells += `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="${on ? fill : '#fff'}" stroke="#2f3b37" stroke-width="1.3"/>`;
    if (on) cells += `<rect x="${x + 4}" y="${y + 4}" width="${s - 14}" height="5" rx="2.5" fill="#fff" opacity=".45"/>`;
  }
  const rows = [0, 1, 2].map((r) => [0, 1, 2].map((c) => (g[r * 3 + c] === '1' ? 'vol' : 'leeg')).join(' ')).join(', ');
  return `<svg class="grid ${cls}" viewBox="0 0 ${W} ${W + 7}" role="img" aria-label="Rooster, rij per rij van boven: ${rows}">
    ${cells}
    <rect x="${pad}" y="${pad}" width="${s * 3}" height="${s * 3}" rx="2" fill="none" stroke="#2f3b37" stroke-width="3.4"/>
    <rect x="${pad - 1.5}" y="${pad + s * 3 + 1}" width="${s * 3 + 3}" height="5" rx="2.5" fill="#2f3b37"/>
  </svg>`;
}

const kw = (key, text = VIEW[key].naam) =>
  `<mark class="kw" style="--kw:${VIEW[key].kleur};--kw-ink:${VIEW[key].inkt}">${text}</mark>`;
const arrowName = (key) => `de pijl ${kw(key, `‘${VIEW[key].pijl}’`)}`;

function howToLook(f, key) {
  if (key === 'boven') {
    return `Kijk langs ${arrowName(key)}: je ziet elk vakje met een blokje. Onderaan de tekening is de voorkant.`;
  }
  let s = `Kijk langs ${arrowName(key)}: van links naar rechts ${describeHeights(sideHeights(f, key))}.`;
  if (hasHiddenTower(f, key)) s += ' Een hogere toren achteraan zie je ook!';
  return s;
}

// ---------- scènes ----------
let mainScene = null;
let optScenes = [];

// Label 'Zo zie je het ...' tijdens het meekijken; knop 'Terug' zodra de camera niet in de vaste stand staat.
function onLookChange() {
  const scenes = [mainScene, ...optScenes].filter(Boolean);
  const key = scenes.find((s) => s.look)?.look;
  els.lookBadge.hidden = !key;
  if (key) {
    els.lookBadge.style.setProperty('--kw', VIEW[key].kleur);
    els.lookBadge.innerHTML = `Zo zie je het ${kw(key)}`;
  }
  els.reset.hidden = !scenes.some((s) => s.look || s.free);
}

// Vrij draaien: het automatische meekijken wacht niet meer, en bij oefening 3
// draaien de drie bouwsels samen, zodat je ze vanuit dezelfde hoek vergelijkt.
function onOrbit(theta, phi, source) {
  clearTimeout(lookTimer);
  if (Q?.q.type === 3) optScenes.forEach((s) => { if (s !== source) s.orbitTo(theta, phi); });
}

// Zonder WebGL: het grondplan in 2D (flat.js), met dezelfde vragen en bediening, maar zonder draaien.
let flat = false;
function initScenes() {
  const made = [];
  const make = (Scene, host, opts) => { const s = new Scene(host, opts); made.push(s); return s; };
  const build = (Scene) => {
    mainScene = make(Scene, els.sceneMain, { onArrow: onArrowTap, onLookChange, onOrbit });
    optScenes = els.opts.map((opt, i) => make(Scene, $('.scene', opt), { onTap: () => selectOption(i), onLookChange, onOrbit }));
  };
  try {
    build(BlokScene);
  } catch (err) {
    console.warn(`Geen 3D, dus het grondplan in 2D: ${err?.message || err}`);
    made.forEach((s) => s.dispose());
    made.length = 0;
    flat = true;
    els.stage.classList.add('flat-stage');
    els.stage.insertAdjacentHTML('beforeend', '<p class="flat-note">Elk getal zegt hoeveel blokjes er op elkaar staan.</p>');
    build(FlatScene);
  }
  return true;
}

function showStage(options) {
  els.stageMain.hidden = options;
  els.stageOptions.hidden = !options;
  els.play.classList.toggle('wide-stage', options);
}

function showPanel(which) {
  els.startPanel.hidden = which !== 'start';
  els.qPanel.hidden = which !== 'question';
  els.endPanel.hidden = which !== 'end';
}

// Een vraag die terugkomt: zelfde bouwsel, maar de antwoorden in een andere volgorde.
function reshuffle(q) {
  if (q.type === 1) return { ...q, options: shuffle(q.options) };
  if (q.type === 3) {
    const options = shuffle(q.options).map((o, i) => ({ ...o, letter: 'ABC'[i] }));
    return { ...q, options };
  }
  return q;
}

// ---------- reeks ----------
let S = null; // reeks
let Q = null; // huidige vraag
let lookTimer = null;
const params = new URLSearchParams(location.search);
// Testparameters (?niveau=, ?aantal=, ?type=) werken enkel buiten Schoolwijs.
const testing = () => !sw || sw.context?.mode === 'standalone';

// level: het beginniveau, gekozen door de leerkracht of de leerling. Daarna past
// elke vaardigheid haar niveau aan (zie adapt.js).
function startSeries(level, total) {
  S = {
    total, done: 0, right: 0, hinted: 0, again: [], bag: [], lastType: null, lastSkill: null,
    track: createTracker(SKILLS, LEVEL_KEYS.indexOf(level), LEVEL_KEYS.length - 1),
    keysRight: new Set(), reached: new Set(), allRight: true,
  };
  // Vragen van vorige keer: na de eerste nieuwe vraag, en dan telkens na twee nieuwe.
  review.slice(-Math.ceil(total / 3)).forEach((q, i) => S.again.push({ q, turn: 1 + 3 * i, retries: 0, stored: true }));
  ask();
}

// Een nieuwe vraag voor de volgende vaardigheid, op haar huidige niveau.
function newQuestion(type) {
  const skill = nextSkill(S.track, S.lastSkill);
  const level = LEVEL_KEYS[S.track.skills[skill].level];
  return { ...BUILD[type](LEVELS[level], SKILL_KEYS[skill]), level };
}

function nextType() {
  const forced = +params.get('type');
  if (testing() && [1, 2, 3].includes(forced)) return forced;
  // Willekeurige volgorde per drietal, maar nooit twee keer na elkaar hetzelfde type.
  if (!S.bag.some((t) => t !== S.lastType)) S.bag.push(...shuffle([1, 2, 3]));
  return S.bag.splice(S.bag.findIndex((t) => t !== S.lastType), 1)[0];
}

// Een foute vraag komt terug na een drietal andere (na de laatste vraag meteen),
// maar niet vlak na een vraag van hetzelfde type, tenzij er niets anders meer is.
function takeAgain() {
  const end = S.done >= S.total;
  const ready = S.again.filter((a) => end || a.turn <= S.done);
  const a = ready.find((r) => r.q.type !== S.lastType) || (end ? ready[0] : null);
  if (a) S.again.splice(S.again.indexOf(a), 1);
  return a || null;
}

function ask() {
  clearTimeout(lookTimer);
  const due = takeAgain();
  let q;
  if (due) {
    q = reshuffle(due.q);
  } else {
    // Een nieuwe soort oefening: eerst een uitgewerkt voorbeeld.
    const type = S.pendingType ?? nextType();
    S.pendingType = null;
    if (needsExample(type)) {
      S.pendingType = type;
      showExample(type);
      return;
    }
    q = newQuestion(type);
  }
  S.lastType = q.type;
  S.lastSkill = SKILL[q.key];
  Q = {
    q, sel: null, checked: false, hints: 0, tried: new Set(),
    shownAt: Date.now(), retries: due ? due.retries + 1 : 0, stored: !!due?.stored,
  };
  render();
}

function render() {
  const { q } = Q;
  speech?.cancel();
  showPanel('question');
  showStage(q.type === 3);
  const naam = LEVELS[q.level]?.naam ?? '';
  els.counter.textContent = S.done < S.total
    ? `Vraag ${S.done + 1} van ${S.total} · ${naam}`
    : `Nog eens: een vraag die je fout had · ${naam}`;
  els.feedback.className = 'feedback';
  els.feedback.innerHTML = '';
  els.qFigure.innerHTML = '';
  els.qPanel.classList.remove('checked');
  els.btnCheck.hidden = false;
  els.btnCheck.disabled = true;
  els.btnNext.hidden = true;
  els.dragTip.hidden = true;
  els.lookBadge.hidden = true;
  els.reset.hidden = true;
  if (q.type === 1) renderQ1(q);
  else if (q.type === 2) renderQ2(q);
  else renderQ3(q);
}

function renderQ1(q) {
  els.qText.innerHTML = `Wat is het ${kw(q.key)} van dit blokkenbouwsel? Duid aan.`;
  els.qBody.innerHTML = `<div class="choices three" role="group" aria-label="Kies een tekening">
    ${q.options.map((o, i) => `<button class="tile" type="button" data-i="${i}" aria-pressed="false" aria-label="Tekening ${'ABC'[i]}">${gridSVG(o.g, q.color.vlak)}</button>`).join('')}
  </div>`;
  $$('.tile', els.qBody).forEach((b) => b.addEventListener('click', () => select1(+b.dataset.i)));
  mainScene.clickable = false;
  mainScene.show({
    f: q.f, color: q.color, view: q.cam, layout: q.cam.per[0],
    arrows: Object.fromEntries(VIEW_KEYS.map((k) => [k, k === q.key ? 'focus' : 'dim'])),
  });
}

// Een keuze die al fout bleek, kan je niet opnieuw kiezen.
function select1(i) {
  if (Q.checked || Q.tried.has(i)) return;
  Q.sel = i;
  $$('.tile', els.qBody).forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.i === i)));
  els.btnCheck.disabled = false;
}

function renderQ2(q) {
  els.qText.innerHTML = 'Welk aanzicht van het blokkenbouwsel zie je hier?';
  els.qFigure.innerHTML = gridSVG(q.given, q.color.vlak);
  els.qBody.innerHTML = `<p class="sub">Tik op de juiste pijl, of kies hieronder.</p>
    <div class="choices words" role="group" aria-label="Kies een aanzicht">
      ${VIEW_KEYS.map((k) => `<button class="tile word" type="button" data-k="${k}" aria-pressed="false"><span><span class="chip" style="--c:${VIEW[k].kleur}"></span>${SPLIT[k]}</span></button>`).join('')}
    </div>`;
  $$('.tile', els.qBody).forEach((b) => b.addEventListener('click', () => select2(b.dataset.k)));
  mainScene.clickable = true;
  mainScene.show({
    f: q.f, color: q.color, view: q.cam, layout: q.cam.per[0],
    arrows: { voor: 'normal', boven: 'normal', links: 'normal', rechts: 'normal' },
  });
}

function onArrowTap(key) {
  if (Q?.q.type === 2 && !Q.checked) select2(key);
}

const arrowStates2 = (key) =>
  Object.fromEntries(VIEW_KEYS.map((k) => [k, k === key ? 'selected' : Q.tried.has(k) ? 'bad' : 'normal']));

function select2(key) {
  if (Q.checked || Q.tried.has(key)) return;
  Q.sel = key;
  $$('.tile', els.qBody).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === key)));
  mainScene.setArrowStates(arrowStates2(key));
  els.btnCheck.disabled = false;
}

function renderQ3(q) {
  els.qText.innerHTML = `Dit is het ${kw(q.key)}. Welk blokkenbouwsel hoort erbij?`;
  els.qFigure.innerHTML = gridSVG(q.given, NEUTRAL_FILL);
  els.qBody.innerHTML = '<p class="sub">Kijk goed naar de drie blokkenbouwsels. Kies A, B of C.</p>';
  els.opts.forEach((opt, i) => {
    const o = q.options[i];
    opt.className = 'opt';
    const pickBtn = $('.pick', opt);
    pickBtn.setAttribute('aria-pressed', 'false');
    pickBtn.disabled = false;
    pickBtn.textContent = o.letter;
    $('.scene', opt).setAttribute('aria-label', `Blokkenbouwsel ${o.letter}`);
    optScenes[i].clickable = false;
    optScenes[i].show({ f: o.f, color: o.color, view: q.cam, layout: o.layout, arrows: { [q.key]: 'focus' } });
  });
}

function selectOption(i) {
  if (Q?.q.type !== 3 || Q.checked || Q.tried.has(i)) return;
  Q.sel = i;
  els.opts.forEach((opt, j) => {
    opt.classList.toggle('selected', i === j);
    $('.pick', opt).setAttribute('aria-pressed', String(i === j));
  });
  els.btnCheck.disabled = false;
}

// kind: true (juist), false (niet juist) of 'example' (uitgewerkt voorbeeld)
function showFeedback(kind, html) {
  els.qPanel.classList.add('checked');
  els.feedback.className = `feedback show ${kind === true ? 'good' : kind === false ? 'bad' : kind}`;
  els.feedback.innerHTML = html;
}

// ---------- uitgewerkt voorbeeld ----------
// De eerste keer dat een soort oefening komt, lost de app er één voor: het juiste antwoord
// staat aangeduid, de camera kijkt mee langs de pijl, en de tekst zegt waar je op tikt.
let seenExamples = new Set();
const needsExample = (type) => !seenExamples.has(type) && !(testing() && params.get('voorbeeld') === '0');

function showExample(type) {
  const q = { ...BUILD[type](LEVELS.gemakkelijk, ['voor']), level: 'gemakkelijk' };
  Q = { q, example: true, sel: null, checked: true, hints: 0, tried: new Set(), shownAt: Date.now(), retries: 0 };
  render();
  els.counter.textContent = 'Voorbeeld: zo werkt het';
  let html;
  if (type === 1) {
    $$('.tile', els.qBody).forEach((b) => {
      b.disabled = true;
      if (q.options[+b.dataset.i].why === 'juist') b.classList.add('good');
    });
    html = `<p><strong>Voorbeeld.</strong> ${howToLook(q.f, q.key)}</p>
      <p>Daarom tik je op deze tekening, en daarna op <b>Controleer</b>.</p>`;
  } else if (type === 2) {
    $$('.tile', els.qBody).forEach((b) => {
      b.disabled = true;
      if (b.dataset.k === q.key) b.classList.add('good');
    });
    mainScene.clickable = false;
    mainScene.setArrowStates(Object.fromEntries(VIEW_KEYS.map((k) => [k, k === q.key ? 'good' : 'dim'])));
    html = `<p><strong>Voorbeeld.</strong> Kijk langs elke pijl tot je deze tekening ziet. ${howToLook(q.f, q.key)}</p>
      <p>Daarom tik je op ${arrowName(q.key)} of op <b>${VIEW[q.key].naam}</b>, en daarna op <b>Controleer</b>.</p>`;
  } else {
    const right = q.options.find((o) => o.correct);
    els.opts.forEach((opt, i) => {
      if (q.options[i].correct) opt.classList.add('good');
      $('.pick', opt).disabled = true;
    });
    html = `<p><strong>Voorbeeld.</strong> Kijk bij elk bouwsel langs ${arrowName(q.key)}.
      Enkel bij bouwsel ${right.letter} zie je deze tekening.</p>
      <p>Daarom tik je op <b>${right.letter}</b>, en daarna op <b>Controleer</b>.</p>`;
  }
  showFeedback('example', html);
  els.btnCheck.hidden = true;
  els.btnNext.hidden = false;
  els.btnNext.textContent = 'Nu jij ›';
  lookTimer = setTimeout(() => lookAlong(q.key), AUTO_LOOK_MS);
}

function exampleSeen(type) {
  seenExamples.add(type);
  if (sw?.storage) send(sw.storage.set(EXAMPLES_KEY, [...seenExamples]));
}

function lookAlong(key) {
  const scenes = Q.q.type === 3 ? optScenes : [mainScene];
  scenes.forEach((s) => s.flyTo(key));
}

const isRight = (q, sel) =>
  (q.type === 1 ? q.options[sel].why === 'juist' : q.type === 2 ? sel === q.key : q.options[sel].correct);

// Na een fout mag de leerling het bouwsel draaien.
function enableOrbit(q) {
  (q.type === 3 ? optScenes : [mainScene]).forEach((s) => s.setOrbit(true));
  els.dragTip.hidden = flat;
}

function check() {
  if (Q.sel == null || Q.checked) return;
  const { q, sel } = Q;
  const good = isRight(q, sel);
  report(good);
  if (!good && !Q.hints) { giveTip(); return; }
  Q.checked = true;
  const praise = Q.hints ? 'Nu is het juist!' : pick(PRAISE);

  if (q.type === 1) {
    const chosen = q.options[sel];
    $$('.tile', els.qBody).forEach((b) => {
      const o = q.options[+b.dataset.i];
      b.disabled = true;
      if (o.why === 'juist') b.classList.add('good');
      else if (+b.dataset.i === sel) b.classList.add('bad');
    });
    if (good) {
      showFeedback(true, `<p><strong>${praise}</strong> Langs ${arrowName(q.key)} zie je precies deze tekening.</p>`);
    } else {
      const why = {
        ander: () => `Dat is het ${kw(chosen.k)}: dat zie je langs ${arrowName(chosen.k)}.`,
        spiegel: () => 'Die tekening is gespiegeld: links en rechts zijn omgewisseld.',
        verstopt: () => 'In die tekening ontbreekt de hogere toren die achteraan staat.',
        blokje: () => (q.key === 'boven' ? 'In die tekening is één vakje anders.' : 'Tel nog eens: in die tekening is één toren te hoog of te laag.'),
      }[chosen.why]();
      showFeedback(false, `<p><strong>Niet juist.</strong> ${why}</p><p>${howToLook(q.f, q.key)}</p>`);
    }
    good ? mainScene.celebrate() : mainScene.oops();
  }

  if (q.type === 2) {
    $$('.tile', els.qBody).forEach((b) => {
      b.disabled = true;
      if (b.dataset.k === q.key) b.classList.add('good');
      else if (b.dataset.k === sel) b.classList.add('bad');
    });
    mainScene.clickable = false;
    mainScene.setArrowStates(Object.fromEntries(VIEW_KEYS.map((k) => [k, k === q.key ? 'good' : k === sel ? 'bad' : 'dim'])));
    if (good) {
      showFeedback(true, `<p><strong>${praise}</strong> Dit is het ${kw(q.key)}: je kijkt langs ${arrowName(q.key)}.</p>`);
    } else {
      showFeedback(false, `<div class="fb-row">${gridSVG(view(q.f, sel), q.color.vlak, 'mini')}
          <p><strong>Niet juist.</strong> Langs ${arrowName(sel)} zie je dít.</p></div>
        <p>Het is het ${kw(q.key)}. ${howToLook(q.f, q.key)}</p>`);
    }
    good ? mainScene.celebrate() : mainScene.oops();
  }

  if (q.type === 3) {
    const chosen = q.options[sel];
    const right = q.options.find((o) => o.correct);
    els.opts.forEach((opt, i) => {
      opt.classList.remove('selected');
      if (q.options[i].correct) opt.classList.add('good');
      else if (i === sel) opt.classList.add('bad');
    });
    if (good) {
      showFeedback(true, `<p><strong>${praise}</strong> Langs ${arrowName(q.key)} zie je bij bouwsel ${right.letter} precies deze tekening.</p>`);
    } else {
      showFeedback(false, `<div class="fb-row">${gridSVG(view(chosen.f, q.key), chosen.color.vlak, 'mini')}
          <p><strong>Niet juist.</strong> Het ${kw(q.key)} van bouwsel ${chosen.letter} ziet er zo uit.</p></div>
        <p>Bouwsel ${right.letter} past wel. ${howToLook(right.f, q.key)}</p>`);
    }
    q.options.forEach((o, i) => {
      if (o.correct) optScenes[i].celebrate();
      else if (i === sel) optScenes[i].oops();
    });
  }

  finish(good);
  // Ook na de tip fout: kijk automatisch mee langs de juiste pijl, en daarna mag de leerling vrij draaien.
  if (!good) {
    lookTimer = setTimeout(() => lookAlong(q.key), AUTO_LOOK_MS);
    enableOrbit(q);
  }

  els.btnCheck.hidden = true;
  els.btnNext.hidden = false;
  els.btnNext.textContent = moreToCome() ? 'Volgende ›' : 'Bekijk je resultaat';
  els.btnNext.focus({ preventScroll: true });
}

function milestone(id) {
  if (S.reached.has(id)) return;
  S.reached.add(id);
  send(sw?.evidence.milestone(id));
  els.feedback.insertAdjacentHTML('beforeend', `<p class="ms"><span aria-hidden="true">★</span> Mijlpaal: ${MILESTONES[id]}!</p>`);
}

// Eerste fout: een tip die het antwoord niet verklapt, en een tweede kans.
// De foute keuze blijft rood en kan je niet opnieuw kiezen.
function giveTip() {
  const { q, sel } = Q;
  Q.hints = 1;
  Q.tried.add(sel);
  Q.sel = null;
  Q.shownAt = Date.now();
  if (q.type === 3) {
    els.opts.forEach((opt, i) => {
      opt.classList.remove('selected');
      const pickBtn = $('.pick', opt);
      pickBtn.setAttribute('aria-pressed', 'false');
      if (i === sel) { opt.classList.add('bad'); pickBtn.disabled = true; }
    });
    optScenes[sel].oops();
  } else {
    $$('.tile', els.qBody).forEach((b) => {
      b.setAttribute('aria-pressed', 'false');
      if ((q.type === 1 ? +b.dataset.i : b.dataset.k) === sel) { b.classList.add('bad'); b.disabled = true; }
    });
    if (q.type === 2) mainScene.setArrowStates(arrowStates2(null));
    mainScene.oops();
  }
  showFeedback(false, tipHtml(q, sel));
  enableOrbit(q);
  els.btnCheck.disabled = true;
}

function tipHtml(q, sel) {
  const head = '<strong>Niet juist.</strong>';
  const again = 'Probeer nog eens.';
  if (q.type === 1) {
    const tip = {
      'verstopte-toren': 'Kijk ook naar de torens achteraan: een hogere toren achteraan steekt boven de voorste uit.',
      'links-rechts': `Let op links en rechts. Stel je voor dat je zelf langs ${arrowName(q.key)} kijkt.`,
      'ander-aanzicht': `Die tekening zie je langs een andere pijl. Kijk enkel langs ${arrowName(q.key)}.`,
      telfout: q.key === 'boven'
        ? 'Kijk van boven en tel per rij op welke vakjes een blokje staat.'
        : 'Tel bij elke toren hoeveel blokjes hij hoog is, van links naar rechts.',
    }[errorType(q, sel)];
    return `<p>${head} ${tip}</p><p>${again}</p>`;
  }
  if (q.type === 2) {
    return `<div class="fb-row">${gridSVG(view(q.f, sel), q.color.vlak, 'mini')}
      <p>${head} Langs ${arrowName(sel)} zie je dit. ${again}</p></div>`;
  }
  const o = q.options[sel];
  const extra = errorType(q, sel) === 'verstopte-toren' ? ' Vergeet de torens achteraan niet.' : '';
  return `<div class="fb-row">${gridSVG(view(o.f, q.key), o.color.vlak, 'mini')}
    <p>${head} Zo ziet het ${kw(q.key)} van bouwsel ${o.letter} eruit.${extra} ${again}</p></div>`;
}

// Elke poging gaat apart naar Schoolwijs. Na een tip staat er hints: 1 bij,
// en Schoolwijs telt dat antwoord voor de helft.
function report(good) {
  const { q, sel } = Q;
  const input = {
    item: q.item,
    skills: [SKILL[q.key]],
    correct: good,
    response: answerText(q, sel),
    expected: expectedText(q),
    ms: Date.now() - Q.shownAt,
  };
  if (Q.hints) input.hints = Q.hints;
  if (!good) input.errorType = errorType(q, sel);
  send(sw?.evidence.answer(input));
}

// De vraag is af: meteen juist, juist na de tip, of ook na de tip fout.
function finish(good) {
  const { q } = Q;
  const firstTry = good && !Q.hints;
  S.done += 1;
  if (firstTry) S.right += 1;
  else if (good) S.hinted += 1;
  if (!firstTry) S.allRight = false;

  // Niet meteen juist: komt één keer terug, na een drietal andere vragen, en ook de volgende keer.
  if (!firstTry && Q.retries === 0) {
    S.again.push({ q, turn: S.done + 3, retries: Q.retries });
    S.again.sort((a, b) => a.turn - b.turn);
  }
  if (!firstTry) remember(q);
  else if (Q.stored) forget(q);
  sw?.progress(S.done, S.done < S.total ? S.total : S.done + S.again.length);

  if (firstTry) {
    S.keysRight.add(q.key);
    if (S.keysRight.size === VIEW_KEYS.length) milestone('vier-aanzichten');
    if (q.hidden) milestone('verstopte-toren');
  }

  // Het niveau van deze vaardigheid gaat omhoog of omlaag. De teller toont het bij de volgende vraag.
  const skill = SKILL[q.key];
  if (update(S.track, skill, firstTry) === 'mastered') {
    els.feedback.insertAdjacentHTML('beforeend',
      `<p class="ms"><span aria-hidden="true">✓</span> Je beheerst nu het ${SKILL_NAME[skill]}!</p>`);
    if (allMastered(S.track)) milestone('alles-beheerst');
  }
}

const moreToCome = () => S.done < S.total || S.again.length > 0;

async function next() {
  clearTimeout(lookTimer);
  if (Q?.example) {
    exampleSeen(Q.q.type);
    return ask();
  }
  if (moreToCome()) return ask();
  // einde van de reeks
  if (S.allRight) milestone('foutloos');
  showEnd();
  await Promise.all(sent);
  // Juist na een tip telt voor de helft, net zoals Schoolwijs het telt.
  send(sw?.evidence.complete({ score: S.right + S.hinted / 2, max: S.done }));
}

// ---------- begin- en eindscherm ----------
function showHero() {
  showStage(false);
  const q = buildQ2(LEVELS.gemakkelijk);
  mainScene.clickable = false;
  mainScene.show({
    f: q.f, color: pick([{ blok: '#ffb3c6' }, { blok: '#a8ebd1' }, { blok: '#cfbcff' }]), view: q.cam, layout: q.cam.per[0],
    arrows: { voor: 'normal', boven: 'normal', links: 'normal', rechts: 'normal' },
  });
  setTimeout(() => mainScene.celebrate(), 500);
}

function showStart() {
  showPanel('start');
  showHero();
  els.lookBadge.hidden = true;
  els.reset.hidden = true;
}

function showEnd() {
  showPanel('end');
  showHero();
  els.lookBadge.hidden = true;
  els.reset.hidden = true;
  const part = (S.right + S.hinted / 2) / Math.max(1, S.done);
  els.endTitle.textContent = part >= 0.8 ? 'Super gedaan!' : part >= 0.5 ? 'Goed gewerkt!' : 'Goed geoefend!';
  els.endScore.textContent = `Je had ${S.right} van de ${S.done} vragen meteen juist.` +
    (S.hinted ? ` Na een tip had je er nog ${S.hinted} juist.` : '');
  const skills = SKILLS.map((s) => {
    const st = S.track.skills[s];
    const naam = SKILL_NAME[s][0].toUpperCase() + SKILL_NAME[s].slice(1);
    return `<li><b>${naam}:</b> ${LEVELS[LEVEL_KEYS[st.level]].naam.toLowerCase()}${st.mastered ? ' <span class="ok">✓ beheerst</span>' : ''}</li>`;
  }).join('');
  const ms = [...S.reached].map((id) => `<li><span aria-hidden="true">★</span> ${MILESTONES[id]}</li>`).join('');
  els.endExtra.innerHTML = `<p>Je niveau nu:</p><ul class="skill-list">${skills}</ul>` +
    (ms ? `<p>Mijlpalen in deze reeks:</p><ul class="ms-list">${ms}</ul>` : '');
}

// ---------- start ----------
els.btnCheck.addEventListener('click', check);
els.readAloud.addEventListener('click', readAloud);
els.btnNext.addEventListener('click', next);
els.reset.addEventListener('click', () => {
  clearTimeout(lookTimer);
  (Q?.q.type === 3 ? optScenes : [mainScene]).forEach((s) => s.resetView());
});
els.opts.forEach((opt, i) => $('.pick', opt).addEventListener('click', () => selectOption(i)));
els.levels.forEach((b) => b.addEventListener('click', () => startSeries(b.dataset.level, total)));

let total = 10;
async function boot() {
  try {
    sw = window.Schoolwijs ? await window.Schoolwijs.connect() : null;
  } catch (e) {
    console.warn(e?.message || e);
    sw = null;
  }
  const ctx = sw?.context;
  const settings = ctx?.settings ?? {};
  // Voorlezen als de leerling dat wil; de voorkeur kan veranderen tijdens het oefenen.
  wantsReadAloud = !!ctx?.preferences?.readAloud || (testing() && params.get('voorlezen') === '1');
  updateReadAloud();
  sw?.on?.('preferences', (p) => {
    wantsReadAloud = !!p?.readAloud;
    updateReadAloud();
  });
  // De versie staat klein in een hoek, enkel binnen Schoolwijs.
  const version = ctx?.mode !== 'standalone' && ctx?.app?.version;
  if (version) {
    els.version.textContent = `Versie ${version}`;
    els.version.hidden = false;
  }
  total = Math.max(5, Math.min(30, Math.round(+settings.aantal || 10)));
  if (testing()) total = Math.max(5, Math.min(30, +params.get('aantal') || total));
  if (!initScenes()) { sw?.ready(); return; }
  await loadStored();

  const forcedLevel = testing() && LEVELS[params.get('niveau')] ? params.get('niveau') : null;
  if (ctx?.assignment) {
    // De leerkracht koos het niveau en het aantal: meteen beginnen.
    startSeries(LEVELS[settings.niveau] ? settings.niveau : 'gemakkelijk', total);
  } else if (forcedLevel) {
    startSeries(forcedLevel, total);
  } else {
    showStart();
  }
  sw?.ready();
}
boot();
