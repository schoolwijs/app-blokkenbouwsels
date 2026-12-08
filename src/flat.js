// 2D-versie voor een toestel zonder WebGL: het bouwsel als grondplan. In elk vakje staat
// hoeveel blokjes er op elkaar staan; de kijkpijlen staan errond. Onderaan is de voorkant,
// zoals in het bovenaanzicht. Zelfde bediening als BlokScene, maar zonder draaien.
import { N, VIEW, VIEW_KEYS, at } from './model.js';

const C = 34; // een vakje
const G = N * C; // het rooster
const P = 66; // plaats rond het rooster voor de pijlen
const MID = P + G / 2;

// Elke pijl wijst in de kijkrichting naar het rooster; het label staat aan de staart.
const ARROWS = {
  voor: { from: [MID, P + G + 38], to: [MID, P + G + 8], label: [MID, P + G + 52] },
  links: { from: [P - 38, MID], to: [P - 8, MID], label: [P - 36, MID - 20] },
  rechts: { from: [P + G + 38, MID], to: [P + G + 8, MID], label: [P + G + 36, MID - 20] },
  boven: { eye: [P + G + 30, P - 30], label: [P + G + 30, P - 50] },
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const labelWidth = (key) => VIEW[key].pijl.length * 8 + 18;

// Het kader van de tekening: het rooster en de pijlen die te zien zijn. Zo krijgt het
// rooster alle plaats als er maar één pijl staat (oefening 3).
function viewBox(keys) {
  let [x0, y0, x1, y1] = [P - 6, P - 6, P + G + 6, P + G + 6];
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const k of keys) {
    const a = ARROWS[k];
    const [lx, ly] = a.label;
    const w = labelWidth(k) / 2 + 6;
    add(lx - w, ly - 16);
    add(lx + w, ly + 16);
    for (const [x, y] of [a.from, a.to, a.eye].filter(Boolean)) { add(x - 14, y - 10); add(x + 14, y + 10); }
  }
  return `${x0 - 4} ${y0 - 4} ${x1 - x0 + 8} ${y1 - y0 + 8}`;
}

function arrowSVG(key, state) {
  const a = ARROWS[key];
  const { kleur, inkt, pijl } = VIEW[key];
  const ring = state === 'selected' ? '#28543e' : state === 'good' ? '#1f9e6e' : kleur;
  const thick = state === 'focus' || state === 'selected' || state === 'good';
  let shape;
  if (a.eye) {
    // van boven kijk je zoals naar dit blad: een oog boven het grondplan
    const [x, y] = a.eye;
    shape = `<ellipse cx="${x}" cy="${y}" rx="13" ry="8" fill="#fff" stroke="${kleur}" stroke-width="${thick ? 4 : 3}"/>
      <circle cx="${x}" cy="${y}" r="4" fill="${kleur}"/>`;
  } else {
    const [x1, y1] = a.from, [x2, y2] = a.to;
    const dx = Math.sign(x2 - x1), dy = Math.sign(y2 - y1);
    const head = `${x2},${y2} ${x2 - dx * 10 - dy * 8},${y2 - dy * 10 - dx * 8} ${x2 - dx * 10 + dy * 8},${y2 - dy * 10 + dx * 8}`;
    shape = `<line x1="${x1}" y1="${y1}" x2="${x2 - dx * 6}" y2="${y2 - dy * 6}" stroke="${kleur}" stroke-width="${thick ? 7 : 5}" stroke-linecap="round"/>
      <polygon points="${head}" fill="${kleur}"/>`;
  }
  const [lx, ly] = a.label;
  const w = labelWidth(key);
  return `<g class="flat-arrow s-${state}" data-key="${key}">
    <rect x="${lx - w / 2 - 6}" y="${ly - 16}" width="${w + 12}" height="32" fill="transparent"/>
    ${shape}
    <rect x="${lx - w / 2}" y="${ly - 10}" width="${w}" height="20" rx="10" fill="#fff" stroke="${ring}" stroke-width="${thick ? 3 : 2}"/>
    <text x="${lx}" y="${ly + 4.5}" text-anchor="middle" fill="${inkt}">${esc(pijl)}</text>
  </g>`;
}

export class FlatScene {
  constructor(host, opts = {}) {
    this.host = host;
    this.opts = opts;
    this.clickable = false;
    this.look = null; // in 2D kijk je niet mee: de pijl licht op
    this.free = false;
    this.states = {};
    this.el = document.createElement('div');
    this.el.className = 'flat';
    host.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const key = e.target.closest?.('[data-key]')?.dataset.key;
      if (key && this.clickable && this.states[key] !== 'hidden') this.opts.onArrow?.(key);
      else this.opts.onTap?.();
    });
  }

  show({ f, color, arrows }) {
    this.f = f;
    this.color = color;
    this.states = Object.fromEntries(VIEW_KEYS.map((k) => [k, arrows[k] || 'hidden']));
    this.draw();
  }

  draw() {
    const { f, color } = this;
    let cells = '';
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const h = at(f, x, z);
      const X = P + x * C, Y = P + z * C;
      cells += `<rect x="${X}" y="${Y}" width="${C}" height="${C}" fill="${h ? color.blok : '#f1e7da'}" stroke="#2f3b37" stroke-width="1.5"/>`;
      if (h) cells += `<text class="flat-h" x="${X + C / 2}" y="${Y + C / 2 + 7}" text-anchor="middle">${h}</text>`;
    }
    const shown = VIEW_KEYS.filter((k) => this.states[k] !== 'hidden');
    const arrows = shown.map((k) => arrowSVG(k, this.states[k])).join('');
    this.el.innerHTML = `<svg viewBox="${viewBox(shown)}" role="img" aria-label="Grondplan van het bouwsel: elk getal zegt hoeveel blokjes er op elkaar staan. Onderaan is de voorkant.">
      <rect x="${P - 6}" y="${P - 6}" width="${G + 12}" height="${G + 12}" rx="8" fill="#fffaf3"/>
      ${cells}
      <rect x="${P}" y="${P}" width="${G}" height="${G}" fill="none" stroke="#2f3b37" stroke-width="3"/>
      ${arrows}
    </svg>`;
    this.el.classList.toggle('clickable', this.clickable);
  }

  setArrowStates(states) {
    for (const k of VIEW_KEYS) if (this.states[k] !== 'hidden') this.states[k] = states[k] || 'dim';
    this.draw();
  }

  // Meekijken: de pijl licht op, de andere worden lichter.
  flyTo(key) {
    if (this.states[key] === 'hidden') return;
    for (const k of VIEW_KEYS) {
      if (this.states[k] !== 'hidden') this.states[k] = k === key ? 'focus' : 'dim';
    }
    this.draw();
  }

  mood(cls) {
    this.el.classList.remove('happy', 'oops');
    void this.el.offsetWidth; // de animatie opnieuw starten
    this.el.classList.add(cls);
  }

  celebrate() { this.mood('happy'); }
  oops() { this.mood('oops'); }
  setOrbit() {}
  resetView() {}
  orbitTo() {}
}
