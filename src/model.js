// Blokkenbouwsels: een bouwsel is een hoogtekaart op een grondvlak van 3 x 3.
// f[z * N + x] = aantal blokjes op dat vakje. x: links -> rechts (gezien van voor),
// z: achter (0) -> voor (2). Blokjes staan altijd op elkaar, nooit zwevend.

export const N = 3;
export const VIEW_KEYS = ['voor', 'boven', 'links', 'rechts'];

export const VIEW = {
  voor: { naam: 'vooraanzicht', pijl: 'voor', kleur: '#ff6f91', inkt: '#b02d57' },
  boven: { naam: 'bovenaanzicht', pijl: 'boven', kleur: '#4ea6f0', inkt: '#1d67a8' },
  links: { naam: 'linkerzijaanzicht', pijl: 'links', kleur: '#9c7cff', inkt: '#5a3cc2' },
  rechts: { naam: 'rechterzijaanzicht', pijl: 'rechts', kleur: '#21b689', inkt: '#0f7456' },
};

export const FIGURE_COLORS = [
  { naam: 'roze', blok: '#ffb3c6', vlak: '#ffa3bd' },
  { naam: 'mint', blok: '#a8ebd1', vlak: '#86dfbc' },
  { naam: 'lila', blok: '#cfbcff', vlak: '#bba3ff' },
  { naam: 'perzik', blok: '#ffd0a6', vlak: '#ffbd85' },
  { naam: 'blauw', blok: '#acd9ff', vlak: '#90c9f8' },
  { naam: 'citroen', blok: '#ffe995', vlak: '#ffdc66' },
];
export const NEUTRAL_FILL = '#ffd98e';

export const rand = (n) => Math.floor(Math.random() * n);
export const pick = (a) => a[rand(a.length)];
export function shuffle(a) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export const at = (f, x, z) => f[z * N + x];

// Voor een zij- of vooraanzicht: welk vakje (x, z) zit in kolom c, op diepte d
// (d = 0 is het dichtst bij de kijker).
function cellFor(key, c, d) {
  if (key === 'voor') return [c, N - 1 - d];        // kijker staat voor (z groot)
  if (key === 'links') return [d, c];               // kijker staat links; zijn links = achteraan
  return [N - 1 - d, N - 1 - c];                    // rechts; zijn links = vooraan
}

export function sideHeights(f, key) {
  const hs = [];
  for (let c = 0; c < N; c++) {
    let m = 0;
    for (let d = 0; d < N; d++) {
      const [x, z] = cellFor(key, c, d);
      m = Math.max(m, at(f, x, z));
    }
    hs.push(m);
  }
  return hs;
}

// Staat er in deze kolom een hogere toren achter een lagere (dus "verstopt")?
export function hasHiddenTower(f, key) {
  if (key === 'boven') return false;
  for (let c = 0; c < N; c++) {
    let firstH = null;
    for (let d = 0; d < N; d++) {
      const [x, z] = cellFor(key, c, d);
      const h = at(f, x, z);
      if (h === 0) continue;
      if (firstH === null) firstH = h;
      else if (h > firstH) return true;
    }
  }
  return false;
}

// Het aanzicht als je enkel naar de voorste toren van elke kolom kijkt en de hogere
// torens erachter vergeet: de typische fout bij een verstopte toren.
export function frontOnlyView(f, key) {
  if (key === 'boven') return view(f, key);
  const hs = [];
  for (let c = 0; c < N; c++) {
    let h = 0;
    for (let d = 0; d < N; d++) {
      const [x, z] = cellFor(key, c, d);
      if (at(f, x, z) > 0) { h = at(f, x, z); break; }
    }
    hs.push(h);
  }
  return gridFromHeights(hs);
}

const gridFromHeights = (hs) => {
  let s = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) s += N - 1 - r < hs[c] ? '1' : '0';
  return s;
};
const heightsFromGrid = (g) => {
  const hs = [];
  for (let c = 0; c < N; c++) {
    let h = 0;
    for (let r = 0; r < N; r++) if (g[r * N + c] === '1') h++;
    hs.push(h);
  }
  return hs;
};

// Een aanzicht als rooster-string van 9 tekens, rij per rij van boven naar onder.
// Bovenaanzicht: bovenste rij = achterkant, onderste rij = voorkant.
export function view(f, key) {
  if (key === 'boven') return f.map((v) => (v > 0 ? '1' : '0')).join('');
  return gridFromHeights(sideHeights(f, key));
}

export const mirror = (g) => {
  let s = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) s += g[r * N + (N - 1 - c)];
  return s;
};
export const count = (g) => [...g].filter((ch) => ch === '1').length;

export function connected(f) {
  const cells = [];
  f.forEach((v, i) => { if (v > 0) cells.push(i); });
  if (!cells.length) return false;
  const seen = new Set([cells[0]]);
  const stack = [cells[0]];
  while (stack.length) {
    const i = stack.pop();
    const x = i % N, z = (i / N) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const j = nz * N + nx;
      if (f[j] > 0 && !seen.has(j)) { seen.add(j); stack.push(j); }
    }
  }
  return seen.size === cells.length;
}

export const rotate = (f) => {
  const r = Array(N * N);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) r[x * N + (N - 1 - z)] = f[z * N + x];
  return r;
};
export function sameShape(a, b) {
  let r = a;
  for (let k = 0; k < 4; k++) {
    if (r.join('') === b.join('')) return true;
    r = rotate(r);
  }
  return false;
}

export function randomFigure(maxH = 3) {
  for (let t = 0; t < 4000; t++) {
    const f = Array.from({ length: N * N }, () => {
      const r = Math.random();
      if (maxH === 2) return r < 0.25 ? 0 : r < 0.6 ? 1 : 2;
      return r < 0.26 ? 0 : r < 0.56 ? 1 : r < 0.8 ? 2 : 3;
    });
    const cells = f.filter((v) => v > 0).length;
    const total = f.reduce((a, b) => a + b, 0);
    const [lo, hi] = maxH === 2 ? [6, 12] : [7, 15];
    if (cells < 4 || cells > 8 || total < lo || total > hi || Math.max(...f) < 2) continue;
    if (!connected(f)) continue;
    const vs = VIEW_KEYS.map((k) => view(f, k));
    if (new Set(vs).size < 4) continue;                    // elk aanzicht is uniek
    if (vs.some((g) => count(g) === 9)) continue;          // geen volle rasters
    if (mirror(vs[0]) === vs[0] || mirror(vs[1]) === vs[1]) continue; // niet symmetrisch
    return f;
  }
  return maxH === 2 ? [0, 1, 2, 1, 0, 2, 2, 1, 1] : [0, 1, 3, 1, 0, 2, 2, 1, 1];
}

export function perturbView(g, key, maxH = N) {
  for (let t = 0; t < 60; t++) {
    let s;
    if (key === 'boven') {
      const arr = [...g];
      const i = rand(N * N);
      arr[i] = arr[i] === '1' ? '0' : '1';
      s = arr.join('');
      if (count(s) === 0) continue;
    } else {
      const hs = heightsFromGrid(g);
      const c = rand(N);
      const nh = hs[c] + pick([-1, 1]);
      if (nh < 0 || nh > maxH) continue;
      hs[c] = nh;
      if (hs.every((h) => h === 0)) continue;
      s = gridFromHeights(hs);
    }
    if (s !== g) return s;
  }
  return null;
}

export function describeHeights(hs) {
  const parts = hs.map((h) => (h === 0 ? 'niets' : `${h} hoog`));
  return `${parts.slice(0, -1).join(', ')} en ${parts[parts.length - 1]}`;
}
