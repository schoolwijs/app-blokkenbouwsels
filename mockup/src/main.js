import {
  VIEW, VIEW_KEYS, NEUTRAL_FILL, view, sideHeights, hasHiddenTower, describeHeights, pick,
} from './model.js';
import { buildQ1, buildQ2, buildQ3, DEFAULT_SETTINGS } from './questions.js';
import { BlokScene } from './scene.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const els = {
  tabs: $$('.tab'),
  stage: $('.stage'),
  stageMain: $('.stage-main'),
  stageOptions: $('.stage-options'),
  sceneMain: $('#scene-main'),
  opts: $$('.opt'),
  qFigure: $('#q-figure'),
  panel: $('.panel'),
  lookSlot: $('#look-slot'),
  qText: $('#q-text'),
  qBody: $('#q-body'),
  feedback: $('#feedback'),
  btnCheck: $('#btn-check'),
  btnNext: $('#btn-next'),
  reset: $('#reset-view'),
  lookBadge: $('#look-badge'),
  teacherBtn: $('#teacher-btn'),
  teacher: $('#teacher'),
  verstopt: $('#verstopt'),
};

const PRAISE = ['Super!', 'Knap gedaan!', 'Helemaal juist!', 'Goed gezien!', 'Top!'];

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
const lookBtn = (key, text) =>
  `<button class="look-btn" type="button" data-look="${key}" style="--kw:${VIEW[key].kleur}">
     <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>
     ${text}</button>`;

function howToLook(f, key) {
  if (key === 'boven') {
    return `Kijk van bovenaf langs ${arrowName(key)}. Je ziet elk vakje waar minstens één blokje staat. De onderkant van de tekening is de voorkant.`;
  }
  let s = `Kijk langs ${arrowName(key)}. Van links naar rechts zie je: ${describeHeights(sideHeights(f, key))}.`;
  if (hasHiddenTower(f, key)) s += ' Let op: een hogere toren achteraan zie je ook!';
  return s;
}

// ---------- scènes ----------
let mainScene = null;
let optScenes = [];
let S = null;

function onLookChange(key) {
  if (key) {
    els.lookBadge.hidden = false;
    els.lookBadge.style.setProperty('--kw', VIEW[key].kleur);
    els.lookBadge.innerHTML = `Zo zie je het ${kw(key)}`;
  } else if (![mainScene, ...optScenes].some((s) => s?.look)) {
    els.lookBadge.hidden = true;
  }
}

function initScenes() {
  try {
    mainScene = new BlokScene(els.sceneMain, { onArrow: onArrowTap, onLookChange });
    optScenes = els.opts.map((opt, i) => new BlokScene($('.scene', opt), { onTap: () => selectOption(i), onLookChange }));
    return true;
  } catch (err) {
    console.error(err);
    els.stage.insertAdjacentHTML('beforeend', '<p class="no-webgl">Dit toestel kan helaas geen 3D tonen.</p>');
    return false;
  }
}

// ---------- instellingen leerkracht ----------
// In de echte app komen deze uit de Schoolwijs-instellingen van de opdracht.
const params = new URLSearchParams(location.search);
const settings = {
  hoogte: params.get('hoogte') === '2' ? 2 : DEFAULT_SETTINGS.hoogte,
  verstopt: params.get('verstopt') === '1' || DEFAULT_SETTINGS.verstopt,
};
function syncSettingsUI() {
  $$('input[name="hoogte"]').forEach((r) => { r.checked = +r.value === settings.hoogte; });
  els.verstopt.checked = settings.verstopt;
}

// ---------- vraagflow ----------
const BUILD = { 1: buildQ1, 2: buildQ2, 3: buildQ3 };

function start(type) {
  S = { type, q: BUILD[type](settings), sel: null, checked: false };
  render();
}

function render() {
  const { type, q } = S;
  els.tabs.forEach((t) => t.setAttribute('aria-pressed', String(+t.dataset.type === type)));
  els.stageMain.hidden = type === 3;
  els.stageOptions.hidden = type !== 3;
  els.stage.classList.toggle('is-options', type === 3);
  document.querySelector('.play').classList.toggle('wide-stage', type === 3);
  els.feedback.className = 'feedback';
  els.feedback.innerHTML = '';
  els.lookSlot.innerHTML = '';
  els.qFigure.innerHTML = '';
  els.panel.classList.remove('checked');
  els.btnCheck.hidden = false;
  els.btnCheck.disabled = true;
  els.btnNext.hidden = true;
  els.lookBadge.hidden = true;
  els.reset.hidden = true;
  if (type === 1) renderQ1(q);
  else if (type === 2) renderQ2(q);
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

function select1(i) {
  if (S.checked) return;
  S.sel = i;
  $$('.tile', els.qBody).forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.i === i)));
  els.btnCheck.disabled = false;
}

function renderQ2(q) {
  els.qText.innerHTML = 'Welk aanzicht van het blokkenbouwsel zie je hier?';
  els.qFigure.innerHTML = gridSVG(q.given, q.color.vlak);
  els.qBody.innerHTML = `<p class="sub">Tik op de juiste pijl, of kies hieronder.</p>
    <div class="choices words" role="group" aria-label="Kies een aanzicht">
      ${VIEW_KEYS.map((k) => `<button class="tile word" type="button" data-k="${k}" aria-pressed="false"><span><span class="chip" style="--c:${VIEW[k].kleur}"></span>${VIEW[k].naam}</span></button>`).join('')}
    </div>`;
  $$('.tile', els.qBody).forEach((b) => b.addEventListener('click', () => select2(b.dataset.k)));
  mainScene.clickable = true;
  mainScene.show({
    f: q.f, color: q.color, view: q.cam, layout: q.cam.per[0],
    arrows: { voor: 'normal', boven: 'normal', links: 'normal', rechts: 'normal' },
  });
}

function onArrowTap(key) {
  if (S?.type === 2 && !S.checked) select2(key);
}

function select2(key) {
  if (S.checked) return;
  S.sel = key;
  $$('.tile', els.qBody).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === key)));
  mainScene.setArrowStates(Object.fromEntries(VIEW_KEYS.map((k) => [k, k === key ? 'selected' : 'normal'])));
  els.btnCheck.disabled = false;
}

function renderQ3(q) {
  els.qText.innerHTML = `Dit is het ${kw(q.key)}. Welk blokkenbouwsel hoort erbij?`;
  els.qFigure.innerHTML = gridSVG(q.given, NEUTRAL_FILL);
  els.qBody.innerHTML = `<p class="sub">Kijk goed naar de drie blokkenbouwsels. Kies A, B of C.</p>`;
  els.opts.forEach((opt, i) => {
    opt.className = 'opt';
    $('.pick', opt).setAttribute('aria-pressed', 'false');
    const o = q.options[i];
    optScenes[i].clickable = false;
    optScenes[i].show({ f: o.f, color: o.color, view: q.cam, layout: o.layout, arrows: { [q.key]: 'focus' } });
  });
}

function selectOption(i) {
  if (S?.type !== 3 || S.checked) return;
  S.sel = i;
  els.opts.forEach((opt, j) => {
    opt.classList.toggle('selected', i === j);
    $('.pick', opt).setAttribute('aria-pressed', String(i === j));
  });
  els.btnCheck.disabled = false;
}

function showFeedback(good, html, look = '') {
  els.panel.classList.add('checked');
  els.feedback.className = `feedback show ${good ? 'good' : 'bad'}`;
  els.feedback.innerHTML = html;
  els.lookSlot.innerHTML = look;
  $$('[data-look]', els.lookSlot).forEach((b) =>
    b.addEventListener('click', () => {
      const scenes = S.type === 3 ? optScenes : [mainScene];
      scenes.forEach((s) => s.flyTo(b.dataset.look));
      els.reset.hidden = false;
    }),
  );
}

function check() {
  if (S.sel == null || S.checked) return;
  S.checked = true;
  const { q } = S;
  let good = false;

  if (S.type === 1) {
    const chosen = q.options[S.sel];
    good = chosen.why === 'juist';
    $$('.tile', els.qBody).forEach((b) => {
      const o = q.options[+b.dataset.i];
      b.disabled = true;
      if (o.why === 'juist') b.classList.add('good');
      else if (+b.dataset.i === S.sel) b.classList.add('bad');
    });
    if (good) {
      showFeedback(true, `<p><strong>${pick(PRAISE)}</strong> Langs ${arrowName(q.key)} zie je precies deze tekening.</p>`, lookBtn(q.key, 'Kijk mee'));
    } else {
      const why = {
        ander: () => `Dat is het ${kw(chosen.k)}: dat zie je langs ${arrowName(chosen.k)}.`,
        spiegel: () => 'Die tekening is gespiegeld: links en rechts zijn omgewisseld.',
        blokje: () => (q.key === 'boven' ? 'In die tekening is één vakje anders.' : 'Tel nog eens: in die tekening is één toren te hoog of te laag.'),
      }[chosen.why]();
      showFeedback(false, `<p><strong>Oei, bijna!</strong> ${why}</p><p>${howToLook(q.f, q.key)}</p>`, lookBtn(q.key, 'Kijk mee langs de pijl'));
    }
    good ? mainScene.celebrate() : mainScene.oops();
  }

  if (S.type === 2) {
    good = S.sel === q.key;
    $$('.tile', els.qBody).forEach((b) => {
      b.disabled = true;
      if (b.dataset.k === q.key) b.classList.add('good');
      else if (b.dataset.k === S.sel) b.classList.add('bad');
    });
    mainScene.clickable = false;
    mainScene.setArrowStates(Object.fromEntries(VIEW_KEYS.map((k) => [k, k === q.key ? 'good' : k === S.sel ? 'bad' : 'dim'])));
    if (good) {
      showFeedback(true, `<p><strong>${pick(PRAISE)}</strong> Dit is het ${kw(q.key)}: je kijkt langs ${arrowName(q.key)}.</p>`, lookBtn(q.key, 'Kijk mee'));
    } else {
      showFeedback(false, `<div class="fb-row">${gridSVG(view(q.f, S.sel), q.color.vlak, 'mini')}
          <p><strong>Oei!</strong> Langs ${arrowName(S.sel)} zie je dít. Dat is anders.</p></div>
        <p>De tekening is het ${kw(q.key)}. ${howToLook(q.f, q.key)}</p>`, lookBtn(q.key, 'Kijk mee langs de pijl'));
    }
    good ? mainScene.celebrate() : mainScene.oops();
  }

  if (S.type === 3) {
    const chosen = q.options[S.sel];
    const right = q.options.find((o) => o.correct);
    good = chosen.correct;
    els.opts.forEach((opt, i) => {
      opt.classList.remove('selected');
      if (q.options[i].correct) opt.classList.add('good');
      else if (i === S.sel) opt.classList.add('bad');
    });
    if (good) {
      showFeedback(true, `<p><strong>${pick(PRAISE)}</strong> Langs ${arrowName(q.key)} zie je bij bouwsel ${right.letter} precies deze tekening.</p>`, lookBtn(q.key, 'Kijk mee'));
    } else {
      showFeedback(false, `<div class="fb-row">${gridSVG(view(chosen.f, q.key), chosen.color.vlak, 'mini')}
          <p><strong>Oei!</strong> Het ${kw(q.key)} van bouwsel ${chosen.letter} ziet er zo uit. Dat is anders.</p></div>
        <p>Bouwsel ${right.letter} past wel. ${howToLook(right.f, q.key)}</p>`, lookBtn(q.key, 'Kijk bij alle drie mee'));
    }
    q.options.forEach((o, i) => {
      if (o.correct) optScenes[i].celebrate();
      else if (i === S.sel) optScenes[i].oops();
    });
  }

  els.btnCheck.hidden = true;
  els.btnNext.hidden = false;
  els.btnNext.focus({ preventScroll: true });
}

// ---------- start ----------
els.tabs.forEach((t) => t.addEventListener('click', () => start(+t.dataset.type)));
els.btnCheck.addEventListener('click', check);
els.btnNext.addEventListener('click', () => start(S.type));
els.reset.addEventListener('click', () => {
  (S.type === 3 ? optScenes : [mainScene]).forEach((s) => s.resetView());
  els.reset.hidden = true;
});
els.teacherBtn.addEventListener('click', () => {
  const open = els.teacher.hidden;
  els.teacher.hidden = !open;
  els.teacherBtn.setAttribute('aria-expanded', String(open));
});
$$('input[name="hoogte"]').forEach((r) => r.addEventListener('change', () => { settings.hoogte = +r.value; start(S.type); }));
els.verstopt.addEventListener('change', () => { settings.verstopt = els.verstopt.checked; start(S.type); });
syncSettingsUI();
els.opts.forEach((opt, i) => $('.pick', opt).addEventListener('click', () => selectOption(i)));

if (initScenes()) {
  const t = +(params.get('type') || 1);
  start([1, 2, 3].includes(t) ? t : 1);
}
