// Kies een vaste camerastand waarin je het bouwsel volledig kan "lezen".
//
// Voor elke kandidaat-stand wordt nagerekend wat je echt ziet (stralen van punten op
// de blokjes naar de camera, geblokkeerd door andere blokjes, pijlen of labels):
//   R1  van elke toren zie je de bovenkant (minstens 3 van 9 meetpunten)
//   R2  van het bovenste blokje van elke toren zie je ook een zijkant (als die bloot ligt)
//   R3  van elk leeg vakje zie je de grond (minstens 4 van 9 punten: je weet dat er niets staat)
//   R4  elk blokje zie je (minstens 3 van 9 punten van één zijde) of het zit volledig
//       ingesloten door buren (zoals het achterste blokje onderaan in een kubus van 2x2x2)
//   R5  de nodige pijlen zijn zichtbaar, labels overlappen elkaar en de blokjes niet
// Lukt dat voor geen enkele stand, dan geeft chooseView null terug en maakt de
// generator een ander bouwsel.
import { N, at } from './model.js';
import {
  BASE_FOV, ARROW_LEN, LABEL_W, LABEL_H, DIRS, arrowGeom, arrowHeights, fitSphere, cameraPosition,
  add, sub, mul, dot, cross, norm,
} from './layout.js';

const rad = (d) => (d * Math.PI) / 180;
const AZIMUTHS = [20, 28, 36, 44, 52].flatMap((d) => [d, -d]);
const ELEVATIONS = [26, 33, 40, 47, 54, 61];
const UV = [-0.3, 0, 0.3];
const SIDE_FACES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

function makeCam(pos, target) {
  const fwd = norm(sub(target, pos));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const t = Math.tan(rad(BASE_FOV) / 2);
  return {
    pos,
    project(p) {
      const v = sub(p, pos);
      const z = dot(v, fwd);
      return [dot(v, right) / (z * t), dot(v, up) / (z * t), z * t];
    },
  };
}

function segHitsBox(p, q, lo, hi) {
  let t0 = 1e-4, t1 = 1;
  for (let i = 0; i < 3; i++) {
    const d = q[i] - p[i];
    if (Math.abs(d) < 1e-12) {
      if (p[i] < lo[i] || p[i] > hi[i]) return false;
    } else {
      let a = (lo[i] - p[i]) / d, b = (hi[i] - p[i]) / d;
      if (a > b) [a, b] = [b, a];
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return false;
    }
  }
  return true;
}

// kortste afstand tussen twee lijnstukken (Ericson, Real-Time Collision Detection)
function segSegDist(p1, q1, p2, q2) {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2);
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  const c = dot(d1, r), b = dot(d1, d2), den = a * e - b * b;
  let s = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
  let t = (b * s + f) / e;
  if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
  else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
  return Math.hypot(...sub(add(p1, mul(d1, s)), add(p2, mul(d2, t))));
}

function blocksOf(f) {
  const out = [];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const h = at(f, x, z);
    for (let y = 0; y < h; y++) out.push({ x, y, z, c: [x - 1, y + 0.5, z - 1], top: y === h - 1 });
  }
  return out;
}

const occupied = (f, x, y, z) => x >= 0 && z >= 0 && x < N && z < N && at(f, x, z) > y;

function faceSamples(c, n) {
  // twee assen loodrecht op de normaal
  const u = n[1] !== 0 ? [1, 0, 0] : [0, 1, 0];
  const v = cross(n, u);
  const base = add(c, mul(n, 0.501));
  const pts = [];
  for (const a of UV) for (const b of UV) pts.push(add(base, add(mul(u, a), mul(v, b))));
  return pts;
}

function labelRect(cam, p) {
  const [x, y, z] = cam.project(p);
  return { x, y, hw: LABEL_W / 2 / z, hh: LABEL_H / 2 / z };
}
const inRect = (s, r) => Math.abs(s[0] - r.x) < r.hw && Math.abs(s[1] - r.y) < r.hh;
const rectsOverlap = (a, b) => Math.abs(a.x - b.x) < a.hw + b.hw + 0.01 && Math.abs(a.y - b.y) < a.hh + b.hh + 0.01;

export function evaluate(f, theta, phi, arrowKeys, arrowY) {
  const arrows = arrowKeys.map((k) => arrowGeom(k, f, arrowY[k] ?? 0));
  const { center, radius } = fitSphere(f, arrows);
  const camPos = cameraPosition(center, radius, theta, phi);
  const cam = makeCam(camPos, center);
  const blocks = blocksOf(f);
  const boxes = blocks.map((b) => ({ lo: sub(b.c, [0.5, 0.5, 0.5]), hi: add(b.c, [0.5, 0.5, 0.5]) }));
  const capsules = arrows.flatMap((a) => [
    { a: a.tail, b: add(a.tip, mul(a.dir, -0.5)), r: 0.13 },
    { a: add(a.tip, mul(a.dir, -0.5)), b: a.tip, r: 0.29 },
  ]);
  const labels = arrows.map((a) => labelRect(cam, a.label));
  for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
    if (rectsOverlap(labels[i], labels[j])) return { ok: false, why: 'labels overlappen' };
  }

  const blockedByBlocks = (p) => boxes.some((b) => segHitsBox(p, camPos, b.lo, b.hi));
  let figureSamples = 0, coveredByArrows = 0, coveredByLabels = 0;
  const visible = (p) => {
    if (blockedByBlocks(p)) return false;
    figureSamples++;
    const s = cam.project(p);
    if (labels.some((r) => inRect(s, r))) { coveredByLabels++; return false; }
    if (capsules.some((c) => segSegDist(p, camPos, c.a, c.b) < c.r)) { coveredByArrows++; return false; }
    return true;
  };
  const faceVis = (c, n) => faceSamples(c, n).filter(visible).length / 9;
  const facing = (c, n) => dot(n, sub(camPos, add(c, mul(n, 0.5)))) > 0;

  let topMin = 1, seenMin = 1, emptyMin = 1;
  for (const b of blocks) {
    let best = 0, exposedFacing = 0, sideBest = 0;
    if (b.top) {
      const v = faceVis(b.c, [0, 1, 0]);
      if (v < 3 / 9) return { ok: false, why: 'bovenkant toren niet zichtbaar' };   // R1
      topMin = Math.min(topMin, v);
      best = v;
    }
    for (const n of SIDE_FACES) {
      if (!facing(b.c, n)) continue;
      if (occupied(f, b.x + n[0], b.y, b.z + n[2])) continue; // binnenvlak
      exposedFacing++;
      const v = faceVis(b.c, n);
      sideBest = Math.max(sideBest, v);
      best = Math.max(best, v);
    }
    if (b.top && exposedFacing && sideBest < 3 / 9) return { ok: false, why: 'zijkant bovenste blokje niet zichtbaar' }; // R2
    if (exposedFacing && best < 3 / 9) return { ok: false, why: 'blokje niet zichtbaar' };                         // R4
    if (exposedFacing) seenMin = Math.min(seenMin, best);
  }
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    if (at(f, x, z)) continue;
    const pts = [];
    for (const a of UV) for (const b of UV) pts.push([x - 1 + a, 0.02, z - 1 + b]);
    const v = pts.filter(visible).length / 9;
    if (v < 4 / 9) return { ok: false, why: 'leeg vakje niet zichtbaar' };              // R3
    emptyMin = Math.min(emptyMin, v);
  }
  if (coveredByLabels > 1) return { ok: false, why: 'label bedekt blokjes' };          // R5
  for (const a of arrows) {                                                              // R5
    const pts = [add(a.tip, mul(a.dir, -0.12)), add(a.tip, mul(a.dir, -0.6)), add(a.tip, mul(a.dir, -ARROW_LEN + 0.1))];
    const ok = pts.filter((p) => !blockedByBlocks(p)).length;
    if (blockedByBlocks(pts[0]) || ok < 2) return { ok: false, why: `pijl ${a.key} verstopt` };
  }

  const elev = 90 - (phi * 180) / Math.PI;
  const az = Math.abs((theta * 180) / Math.PI);
  const nearIso = Math.abs(az - 45) < 6 && Math.abs(elev - 35.3) < 5 ? 0.3 : 0;
  const prefer = Math.abs(elev - 36) / 30 + Math.abs(az - 34) / 40 + nearIso;
  const cover = figureSamples ? (coveredByArrows + coveredByLabels) / figureSamples : 0;
  const score = topMin + seenMin + 0.5 * emptyMin - 3 * cover - prefer;
  return { ok: true, score, center, radius, arrows };
}

// Kies voor de horizontale pijlen de hoogte die het minst in de weg zit.
function pickArrowY(f, theta, phi, keys) {
  const arrowY = {};
  for (const k of keys) {
    if (k === 'boven') { arrowY[k] = 0; continue; }
    let best = null;
    for (const y of arrowHeights(f)) {
      const r = evaluate(f, theta, phi, [k], { [k]: y });
      const s = r.ok ? r.score : -99;
      if (!best || s > best.s) best = { y, s };
    }
    arrowY[k] = best.y;
  }
  return arrowY;
}

// figs: één of meer bouwsels die met dezelfde camerastand getoond worden.
export function chooseView(figs, arrowKeys) {
  const found = [];
  for (const el of ELEVATIONS) for (const az of AZIMUTHS) {
    const theta = rad(az), phi = rad(90 - el);
    let min = Infinity;
    const per = [];
    for (const f of figs) {
      if (!evaluate(f, theta, phi, [], {}).ok) { min = -Infinity; break; } // snelle voorselectie
      const arrowY = pickArrowY(f, theta, phi, arrowKeys);
      const r = evaluate(f, theta, phi, arrowKeys, arrowY);
      if (!r.ok) { min = -Infinity; break; }
      min = Math.min(min, r.score);
      per.push({ arrowY, center: r.center, radius: r.radius });
    }
    if (min > -Infinity) found.push({ theta, phi, score: min, per });
  }
  if (!found.length) return null;
  found.sort((a, b) => b.score - a.score);
  // wat variatie: willekeurig uit de beste standen
  const good = found.filter((c) => c.score >= found[0].score - 0.12);
  const c = good[Math.floor(Math.random() * good.length)];
  return { theta: c.theta, phi: c.phi, score: c.score, per: c.per };
}

export { DIRS };
