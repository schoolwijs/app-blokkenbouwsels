// Gedeelde geometrie (zonder Three.js), zodat de 3D-weergave en de zichtbaarheidscheck
// exact dezelfde pijlposities en camerastand gebruiken.
import { N, at } from './model.js';

export const BASE_FOV = 30;
export const ARROW_LEN = 1.3;
export const ARROW_GAP = 0.5;
export const LABEL_W = 1.4;
export const LABEL_H = 0.541;
export const PLATE_R = 2.58;
export const DIRS = { voor: [0, 0, -1], links: [1, 0, 0], rechts: [-1, 0, 0], boven: [0, -1, 0] };

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => mul(a, 1 / len(a));

export const maxHeight = (f) => Math.max(...f);

// Mogelijke hoogtes voor de horizontale pijlen: laag bij de grond of halfweg.
export const arrowHeights = (f) => [0.45, Math.min(maxHeight(f), 3) * 0.5 + 0.1];

export function arrowGeom(key, f, y) {
  const e = N / 2 + ARROW_GAP;
  const tip =
    key === 'voor' ? [0, y, e] :
    key === 'links' ? [-e, y, 0] :
    key === 'rechts' ? [e, y, 0] :
    [0, maxHeight(f) + ARROW_GAP + 0.35, 0];
  const d = DIRS[key];
  const tail = add(tip, mul(d, -ARROW_LEN));
  const label = key === 'boven' ? add(tail, [0, 0.42, 0]) : add(add(tail, [0, 0.5, 0]), mul(d, 0.15));
  return { key, tip, tail, dir: d, label };
}

// Punten die in beeld moeten: plaat, bouwsel, pijlen en labels.
export function fitPoints(f, arrows) {
  const pts = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    pts.push([Math.cos(a) * PLATE_R, -0.24, Math.sin(a) * PLATE_R]);
  }
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const h = at(f, x, z);
    if (!h) continue;
    for (const dx of [-0.47, 0.47]) for (const dz of [-0.47, 0.47]) for (const y of [0, h]) pts.push([x - 1 + dx, y, z - 1 + dz]);
  }
  for (const a of arrows) {
    pts.push(a.tip, add(a.tip, mul(a.dir, -ARROW_LEN * 1.2)));
    const w = LABEL_W * 0.62, h = LABEL_H * 0.62, p = a.label;
    for (const dx of [-w, w]) for (const dy of [-h, h]) pts.push([p[0] + dx, p[1] + dy, p[2]], [p[0], p[1] + dy, p[2] + dx]);
  }
  return pts;
}

// Omhullende bol rond die punten.
export function fitSphere(f, arrows) {
  const pts = fitPoints(f, arrows);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
  const center = mul(add(lo, hi), 0.5);
  let r = 0;
  for (const p of pts) r = Math.max(r, len(sub(p, center)));
  return { center, radius: r * 0.93 };
}

export function fitDistance(radius, fov = BASE_FOV, aspect = 1) {
  const v = (fov * Math.PI) / 180;
  const h = 2 * Math.atan(Math.tan(v / 2) * aspect);
  return radius / Math.sin(Math.min(v, h) / 2);
}

// theta: draaiing rond de verticale as vanaf "voor" naar rechts; phi: hoek vanaf recht boven.
export function cameraPosition(center, radius, theta, phi, fov = BASE_FOV, aspect = 1) {
  const d = fitDistance(radius, fov, aspect);
  return [
    center[0] + d * Math.sin(phi) * Math.sin(theta),
    center[1] + d * Math.cos(phi),
    center[2] + d * Math.sin(phi) * Math.cos(theta),
  ];
}
