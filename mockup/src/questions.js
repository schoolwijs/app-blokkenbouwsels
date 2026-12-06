// Vragen maken volgens de instellingen van de leerkracht:
//   hoogte: 2 of 3 (hoogste toren)
//   verstopt: true/false. "Verstopte toren" = in de gevraagde kijkrichting staat een hogere
//             toren achter een lagere. In het aanzicht zie je die achterste toren dan
//             boven de voorste uitsteken. Uit: komt nooit voor. Aan: komt geregeld voor.
// Elke vraag krijgt een vaste camerastand waarin het bouwsel volledig af te lezen is.
import {
  N, VIEW_KEYS, FIGURE_COLORS, pick, shuffle, rand, view, mirror, randomFigure, perturbView,
  hasHiddenTower, connected, sameShape,
} from './model.js';
import { chooseView } from './visibility.js';

export const DEFAULT_SETTINGS = { hoogte: 3, verstopt: false };
const ATTEMPTS = 150;

// wantHidden: deze vraag moet een verstopte toren hebben (enkel als de instelling aan staat)
function hiddenOk(f, key, settings, wantHidden) {
  if (key === 'boven') return !wantHidden;
  const h = hasHiddenTower(f, key);
  if (!settings.verstopt) return !h;
  return wantHidden ? h : true;
}

function wantsHidden(settings, key) {
  return settings.verstopt && key !== 'boven' && Math.random() < 0.6;
}

const fallbackView = (n) => ({ theta: 0.6, phi: 1.0, per: Array.from({ length: n }, () => null) });

// ---------- Oefening 1: bouwsel + gevraagd aanzicht -> kies het juiste rooster
function pickFigure(settings) {
  let last = null;
  for (let i = 0; i < ATTEMPTS; i++) {
    const key = pick(VIEW_KEYS);
    const f = randomFigure(settings.hoogte);
    if (!hiddenOk(f, key, settings, wantsHidden(settings, key))) continue;
    last = { f, key };
    const cam = chooseView([f], VIEW_KEYS);
    if (cam) return { f, key, cam };
  }
  console.warn('Geen leesbare camerastand gevonden; noodstand gebruikt.');
  return { ...(last || { f: randomFigure(settings.hoogte), key: 'boven' }), cam: null };
}

export function buildQ1(settings = DEFAULT_SETTINGS) {
  const { f, key, cam } = pickFigure(settings);
  const answer = view(f, key);
  const picks = [];
  const push = (c) => {
    if (c && c.g && c.g !== answer && !picks.some((p) => p.g === c.g)) picks.push(c);
  };
  const others = shuffle(VIEW_KEYS.filter((k) => k !== key));
  push(others.map((k) => ({ g: view(f, k), why: 'ander', k })).find((c) => c.g !== answer));
  const m = mirror(answer);
  const mk = VIEW_KEYS.find((k) => view(f, k) === m);
  push(mk ? { g: m, why: 'ander', k: mk } : { g: m, why: 'spiegel' });
  for (let guard = 0; picks.length < 2 && guard < 50; guard++) {
    push({ g: perturbView(answer, key, settings.hoogte), why: 'blokje' });
  }
  const options = shuffle([{ g: answer, why: 'juist' }, ...picks.slice(0, 2)]);
  return { type: 1, f, key, answer, options, color: pick(FIGURE_COLORS), cam: cam || fallbackView(1) };
}

// ---------- Oefening 2: bouwsel + één rooster -> welk aanzicht is het?
export function buildQ2(settings = DEFAULT_SETTINGS) {
  const { f, key, cam } = pickFigure(settings);
  return { type: 2, f, key, given: view(f, key), color: pick(FIGURE_COLORS), cam: cam || fallbackView(1) };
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
  if (v.filter((x) => x > 0).length < 3 || !connected(v) || Math.max(...v) < 2) return null;
  return v;
}

export function buildQ3(settings = DEFAULT_SETTINGS) {
  let figs, key, given, cam, last = null;
  for (let i = 0; i < ATTEMPTS && !cam; i++) {
    const k = pick(VIEW_KEYS);
    const f = randomFigure(settings.hoogte);
    if (!hiddenOk(f, k, settings, wantsHidden(settings, k))) continue;
    if (!chooseView([f], [k])) continue; // het juiste bouwsel moet zelf leesbaar zijn
    const g = view(f, k);
    const set = [f];
    for (let guard = 0; set.length < 3 && guard < 800; guard++) {
      const v = variant(f, settings.hoogte);
      if (!v || view(v, k) === g) continue;
      if (!settings.verstopt && hasHiddenTower(v, k)) continue;
      if (set.some((o) => sameShape(o, v))) continue;
      if (!chooseView([v], [k])) continue; // ook elke afleider apart leesbaar
      set.push(v);
    }
    if (set.length < 3) continue;
    last = { figs: set, key: k, given: g };
    cam = chooseView(set, [k]);
    if (cam) ({ figs, key, given } = last);
  }
  if (!cam) {
    console.warn('Geen gemeenschappelijke camerastand gevonden; noodstand gebruikt.');
    ({ figs, key, given } = last);
  }
  const colors = shuffle(FIGURE_COLORS.filter((c) => c.naam !== 'perzik' && c.naam !== 'citroen'));
  const camera = cam || fallbackView(3);
  const order = shuffle([0, 1, 2]);
  const options = order.map((idx, i) => ({
    f: figs[idx],
    correct: idx === 0,
    color: colors[i],
    letter: 'ABC'[i],
    layout: camera.per[idx],
  }));
  return { type: 3, key, given, options, cam: camera };
}
