// Maakt public/cover.svg (960 x 540, geen tekst): een isometrisch kawaii-blokkenbouwsel met
// pijlen voor de aanzichten. Gebruik: node tools/cover.mjs
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const S = 62; // ribbe van een blokje
const A = S * 0.866, B = S * 0.5, H = S;
const CX = 480, CY = 345;
// x: naar rechtsonder, z: naar linksonder, y: omhoog. Kijker staat bij grote x en z.
const P = (x, y, z) => [CX + (x - z) * A, CY + (x + z) * B - y * H];
const pt = (p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
const poly = (pts, fill, extra = '') => `<polygon points="${pts.map(pt).join(' ')}" fill="${fill}"${extra}/>`;

// hoogtekaart [z][x] rond het midden (-1.5 .. 1.5)
const F = [
  [1, 3, 2],
  [2, 1, 0],
  [1, 2, 1],
];
const COLORS = [
  { top: '#ffd3df', left: '#ffb3c6', right: '#f597b0' }, // roze
  { top: '#c9f5e3', left: '#a8ebd1', right: '#86d9b9' }, // mint
  { top: '#e3d9ff', left: '#cfbcff', right: '#b7a0f5' }, // lila
  { top: '#d2ebff', left: '#acd9ff', right: '#8cc3f2' }, // blauw
  { top: '#ffe3c8', left: '#ffd0a6', right: '#f7b886' }, // perzik
];

function face(o, u, v, blink) {
  // tekent een gezichtje in een vlak met oorsprong o (linksboven), richting u (rechts) en v (omlaag)
  const m = `matrix(${(u[0] / 100).toFixed(4)} ${(u[1] / 100).toFixed(4)} ${(v[0] / 100).toFixed(4)} ${(v[1] / 100).toFixed(4)} ${o[0].toFixed(1)} ${o[1].toFixed(1)})`;
  const ink = '#3b2a36';
  const eyes = blink
    ? `<path d="M26 50 Q34 58 42 50 M58 50 Q66 58 74 50" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>`
    : `<ellipse cx="34" cy="50" rx="7" ry="9" fill="${ink}"/><ellipse cx="66" cy="50" rx="7" ry="9" fill="${ink}"/>
       <circle cx="36.5" cy="46" r="2.8" fill="#fff"/><circle cx="68.5" cy="46" r="2.8" fill="#fff"/>`;
  return `<g transform="${m}">
    <ellipse cx="20" cy="64" rx="10" ry="6" fill="#ff6e96" opacity=".45"/>
    <ellipse cx="80" cy="64" rx="10" ry="6" fill="#ff6e96" opacity=".45"/>
    ${eyes}
    <path d="M44 62 Q50 69 56 62" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/>
  </g>`;
}

const cubes = [];
F.forEach((row, z) => row.forEach((h, x) => { for (let y = 0; y < h; y++) cubes.push({ x: x - 1.5, y, z: z - 1.5, h }); }));
cubes.sort((a, b) => a.x + a.z - (b.x + b.z) || a.y - b.y);
const has = (x, y, z) => cubes.some((c) => c.x === x && c.y === y && c.z === z);

let blocks = '';
cubes.forEach((c, i) => {
  const { x, y, z } = c;
  const col = COLORS[(Math.round(x + 1.5) + Math.round(z + 1.5) * 2) % COLORS.length];
  const top = [P(x, y + 1, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)];
  const left = [P(x, y + 1, z + 1), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1), P(x, y, z + 1)];
  const right = [P(x + 1, y + 1, z + 1), P(x + 1, y + 1, z), P(x + 1, y, z), P(x + 1, y, z + 1)];
  const stroke = ' stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"';
  blocks += `<g>${poly(left, col.left, stroke)}${poly(right, col.right, stroke)}${poly(top, col.top, stroke)}`;
  // glansje op de bovenkant
  const g0 = P(x + 0.2, y + 1, z + 0.25), g1 = P(x + 0.45, y + 1, z + 0.25);
  blocks += `<line x1="${g0[0]}" y1="${g0[1]}" x2="${g1[0]}" y2="${g1[1]}" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".8"/>`;
  // gezichtje op de linker voorkant als die vrij is
  if (!has(x, y, z + 1)) {
    const o = P(x, y + 1, z + 1);
    const u = [P(x + 1, y + 1, z + 1)[0] - o[0], P(x + 1, y + 1, z + 1)[1] - o[1]];
    const v = [0, H];
    blocks += face(o, u, v, i % 4 === 2);
  }
  blocks += '</g>';
});

// grondplaat (ruit) onder het bouwsel
const plate = [P(-1.75, 0, -1.75), P(1.75, 0, -1.75), P(1.75, 0, 1.75), P(-1.75, 0, 1.75)];
const plateEdge = plate.map(([px, py]) => [px, py + 14]);

function arrow(tip, dir, color, len = 120) {
  // dikke pijl met ronde staart, punt op tip, richting dir (eenheidsvector waar hij naartoe wijst)
  const [dx, dy] = dir;
  const nx = -dy, ny = dx;
  const head = 44, hw = 30, sw = 12;
  const base = [tip[0] - dx * head, tip[1] - dy * head];
  const tail = [tip[0] - dx * len, tip[1] - dy * len];
  return `<g>
    <line x1="${tail[0].toFixed(1)}" y1="${tail[1].toFixed(1)}" x2="${base[0].toFixed(1)}" y2="${base[1].toFixed(1)}" stroke="${color}" stroke-width="${sw * 2}" stroke-linecap="round"/>
    <polygon points="${pt(tip)} ${pt([base[0] + nx * hw, base[1] + ny * hw])} ${pt([base[0] - nx * hw, base[1] - ny * hw])}" fill="${color}" stroke="${color}" stroke-width="10" stroke-linejoin="round"/>
  </g>`;
}
const norm = (v) => { const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; };
// vooraanzicht (roze) komt van linksonder, rechterzijaanzicht (groen) van rechtsonder, bovenaanzicht (blauw) van boven
const arrows = [
  arrow(P(-0.55, 0.8, 2.45), norm([A, -B]), '#ff6f91'),
  arrow(P(2.45, 0.8, -0.55), norm([-A, -B]), '#21b689'),
  arrow([CX + 10, P(0, 3.5, 0)[1] - 20], [0, 1], "#4ea6f0", 95),
];

const sparkle = (x, y, r, c) =>
  `<path d="M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r}Z" fill="${c}"/>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffeef5"/>
      <stop offset=".5" stop-color="#f1efff"/>
      <stop offset="1" stop-color="#e6f8ef"/>
    </linearGradient>
  </defs>
  <rect width="960" height="540" fill="url(#bg)"/>
  <circle cx="140" cy="110" r="70" fill="#fff" opacity=".55"/>
  <circle cx="850" cy="440" r="90" fill="#fff" opacity=".5"/>
  ${sparkle(140, 430, 18, '#ffd36e')}
  ${sparkle(770, 120, 22, '#ffd36e')}
  ${sparkle(820, 250, 12, '#cfbcff')}
  ${sparkle(150, 250, 12, '#a8ebd1')}
  ${poly(plateEdge, '#eadfd2')}
  ${poly(plate, '#fffaf3', ' stroke="#f1e7da" stroke-width="3"')}
  ${blocks}
  ${arrows.join('\n  ')}
</svg>
`;
await writeFile(join(import.meta.dirname, '../public/cover.svg'), svg);
console.log('public/cover.svg', svg.length, 'bytes');
