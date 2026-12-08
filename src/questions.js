// Vragen maken volgens het niveau:
//   gemakkelijk  torens tot 2 hoog, geen verstopte torens
//   gemiddeld    torens tot 3 hoog, geen verstopte torens
//   moeilijk     torens tot 3 hoog, en bij elk voor- of zijaanzicht een verstopte toren
// "Verstopte toren" = in de gevraagde kijkrichting staat een hogere toren achter een lagere.
// In het aanzicht zie je die achterste toren boven de voorste uitsteken.
// Elke vraag krijgt een vaste camerastand waarin het bouwsel volledig af te lezen is.
import {
  N, VIEW, VIEW_KEYS, FIGURE_COLORS, pick, shuffle, rand, view, mirror, randomFigure, perturbView,
  hasHiddenTower, frontOnlyView, connected, sameShape, at,
} from './model.js';
import { chooseView } from './visibility.js';

export const LEVELS = {
  gemakkelijk: { hoogte: 2, verstopt: false, naam: 'Gemakkelijk', uitleg: 'Torens tot 2 blokjes hoog' },
  gemiddeld: { hoogte: 3, verstopt: false, naam: 'Gemiddeld', uitleg: 'Torens tot 3 blokjes hoog' },
  moeilijk: { hoogte: 3, verstopt: true, naam: 'Moeilijk', uitleg: 'Tot 3 hoog, met verstopte torens' },
};
export const LEVEL_KEYS = Object.keys(LEVELS);
export const SKILL = { voor: 'vooraanzicht', boven: 'bovenaanzicht', links: 'zijaanzicht', rechts: 'zijaanzicht' };
export const SKILL_KEYS = { vooraanzicht: ['voor'], bovenaanzicht: ['boven'], zijaanzicht: ['links', 'rechts'] };
export const SKILLS = Object.keys(SKILL_KEYS);

const ATTEMPTS = 200;

// Moeilijk: elk voor- of zijaanzicht heeft een verstopte toren. Anders: nooit.
function hiddenOk(f, key, lv) {
  if (key === 'boven') return true;
  return hasHiddenTower(f, key) === lv.verstopt;
}

const fallbackView = (n) => ({ theta: 0.6, phi: 1.0, per: Array.from({ length: n }, () => null) });

// keys: de aanzichten die de vraag mag vragen (die van één vaardigheid)
function pickFigure(lv, keys) {
  let last = null;
  for (let i = 0; i < ATTEMPTS; i++) {
    const key = pick(keys);
    const f = randomFigure(lv.hoogte);
    if (!hiddenOk(f, key, lv)) continue;
    last = { f, key };
    const cam = chooseView([f], VIEW_KEYS);
    if (cam) return { f, key, cam };
  }
  console.warn('Geen leesbare camerastand gevonden; noodstand gebruikt.');
  return { ...(last || { f: randomFigure(lv.hoogte), key: keys[0] }), cam: null };
}

const itemId = (type, key, f) => `a${type}-${key}-${f.join('')}`;

// ---------- Oefening 1: bouwsel + gevraagd aanzicht -> kies het juiste rooster
export function buildQ1(lv, keys = VIEW_KEYS) {
  const { f, key, cam } = pickFigure(lv, keys);
  const answer = view(f, key);
  const picks = [];
  const push = (c) => {
    if (c && c.g && c.g !== answer && !picks.some((p) => p.g === c.g)) picks.push(c);
  };
  // bij een verstopte toren: de tekening zonder die toren is de beste afleider
  if (key !== 'boven' && hasHiddenTower(f, key)) push({ g: frontOnlyView(f, key), why: 'verstopt' });
  const others = shuffle(VIEW_KEYS.filter((k) => k !== key));
  push(others.map((k) => ({ g: view(f, k), why: 'ander', k })).find((c) => c.g !== answer));
  const m = mirror(answer);
  const mk = VIEW_KEYS.find((k) => view(f, k) === m);
  push(mk ? { g: m, why: 'ander', k: mk } : { g: m, why: 'spiegel' });
  for (let guard = 0; picks.length < 2 && guard < 50; guard++) {
    push({ g: perturbView(answer, key, lv.hoogte), why: 'blokje' });
  }
  const options = shuffle([{ g: answer, why: 'juist' }, ...picks.slice(0, 2)]);
  return {
    type: 1, f, key, answer, options, color: pick(FIGURE_COLORS), cam: cam || fallbackView(1),
    item: itemId(1, key, f), hidden: hasHiddenTower(f, key),
  };
}

// ---------- Oefening 2: bouwsel + één rooster -> welk aanzicht is het?
export function buildQ2(lv, keys = VIEW_KEYS) {
  const { f, key, cam } = pickFigure(lv, keys);
  return {
    type: 2, f, key, given: view(f, key), color: pick(FIGURE_COLORS), cam: cam || fallbackView(1),
    item: itemId(2, key, f), hidden: hasHiddenTower(f, key),
  };
}

// ---------- Oefening 3: rooster + naam aanzicht -> kies het juiste bouwsel
function variant(f, maxH) {
  const v = f.slice();
  const ops = 1 + rand(2);
  for (let i = 0; i < ops; i++) {
    if (Math.random() < 0.55) {
      const j = rand(N * N);
      v[j] = Math.max(0, Math.min(maxH, v[j] + pick([-2, -1, 1, 2])));
    } else {
      const a = rand(N * N), b = rand(N * N);
      [v[a], v[b]] = [v[b], v[a]];
    }
  }
  return valid(v) ? v : null;
}
const valid = (v) => v.filter((x) => x > 0).length >= 3 && connected(v) && Math.max(...v) >= 2;

// Zelfde bouwsel, maar de verstopte torens zijn afgetopt tot de hoogte van de toren ervoor.
function withoutHidden(f, key) {
  const v = f.slice();
  for (let c = 0; c < N; c++) {
    let front = null;
    for (let d = 0; d < N; d++) {
      const [x, z] = key === 'voor' ? [c, N - 1 - d] : key === 'links' ? [d, c] : [N - 1 - d, N - 1 - c];
      const h = at(v, x, z);
      if (!h) continue;
      if (front === null) front = h;
      else if (h > front) v[z * N + x] = front;
    }
  }
  return v;
}

export function buildQ3(lv, keys = VIEW_KEYS) {
  let figs, why, key, given, cam, last = null;
  for (let i = 0; i < ATTEMPTS && !cam; i++) {
    const k = pick(keys);
    const f = randomFigure(lv.hoogte);
    if (!hiddenOk(f, k, lv)) continue;
    if (!chooseView([f], [k])) continue; // het juiste bouwsel moet zelf leesbaar zijn
    const g = view(f, k);
    const set = [f];
    const reasons = ['juist'];
    const tryAdd = (v, reden) => {
      if (!v || !valid(v) || view(v, k) === g) return;
      if (!lv.verstopt && hasHiddenTower(v, k)) return;
      if (set.some((o) => sameShape(o, v))) return;
      if (!chooseView([v], [k])) return; // ook elke afleider apart leesbaar
      set.push(v);
      reasons.push(reden);
    };
    if (k !== 'boven' && hasHiddenTower(f, k)) tryAdd(withoutHidden(f, k), 'verstopt');
    for (let guard = 0; set.length < 3 && guard < 800; guard++) tryAdd(variant(f, lv.hoogte), 'ander');
    if (set.length < 3) continue;
    last = { figs: set, why: reasons, key: k, given: g };
    cam = chooseView(set, [k]);
    if (cam) ({ figs, why, key, given } = last);
  }
  if (!cam) {
    console.warn('Geen gemeenschappelijke camerastand gevonden; noodstand gebruikt.');
    ({ figs, why, key, given } = last);
  }
  const colors = shuffle(FIGURE_COLORS.filter((c) => c.naam !== 'perzik' && c.naam !== 'citroen'));
  const camera = cam || fallbackView(3);
  const order = shuffle([0, 1, 2]);
  const options = order.map((idx, i) => ({
    f: figs[idx],
    correct: idx === 0,
    why: why[idx],
    color: colors[i],
    letter: 'ABC'[i],
    layout: camera.per[idx],
  }));
  return {
    type: 3, key, given, options, cam: camera,
    item: itemId(3, key, figs[0]), hidden: key !== 'boven' && hasHiddenTower(figs[0], key),
  };
}

export const BUILD = { 1: buildQ1, 2: buildQ2, 3: buildQ3 };

// ---------- fouttypes voor de leerkracht
const isLR = (a, b) => (a === 'links' && b === 'rechts') || (a === 'rechts' && b === 'links');
export function errorType(q, sel) {
  if (q.type === 1) {
    const o = q.options[sel];
    if (o.why === 'verstopt') return 'verstopte-toren';
    if (o.why === 'spiegel') return 'links-rechts';
    if (o.why === 'ander') return isLR(q.key, o.k) ? 'links-rechts' : 'ander-aanzicht';
    return 'telfout';
  }
  if (q.type === 2) return isLR(q.key, sel) ? 'links-rechts' : 'ander-aanzicht';
  const o = q.options[sel];
  const g = view(o.f, q.key);
  if (o.why === 'verstopt') return 'verstopte-toren';
  if (g === mirror(q.given)) return 'links-rechts';
  if (frontOnlyView(o.f, q.key) === q.given) return 'verstopte-toren';
  if (VIEW_KEYS.some((k) => k !== q.key && view(o.f, k) === q.given)) return 'ander-aanzicht';
  return 'telfout';
}

// Rooster als korte tekst voor het event-log, bv. "010/110/111".
export const gridText = (g) => `${g.slice(0, 3)}/${g.slice(3, 6)}/${g.slice(6, 9)}`;
export const answerText = (q, sel) => {
  if (q.type === 1) return gridText(q.options[sel].g);
  if (q.type === 2) return VIEW[sel].naam;
  return `bouwsel ${q.options[sel].letter}`;
};
export const expectedText = (q) => {
  if (q.type === 1) return gridText(q.answer);
  if (q.type === 2) return VIEW[q.key].naam;
  return `bouwsel ${q.options.find((o) => o.correct).letter}`;
};
