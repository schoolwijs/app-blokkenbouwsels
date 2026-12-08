import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { N, VIEW, VIEW_KEYS, at } from './model.js';
import {
  BASE_FOV, ARROW_LEN, LABEL_W, LABEL_H, arrowGeom, fitSphere, fitPoints, fitDistance, cameraPosition,
} from './layout.js';

// Vaste camerastand. Na een fout antwoord kijkt de camera mee langs de juiste pijl
// ("kijk mee") en mag de leerling het bouwsel vrij draaien (slepen of pijltjestoetsen).
const LOOK_FOV = 11;
const PHI_MIN = 0.05, PHI_MAX = Math.PI / 2;
const DRAG_SPEED = 0.011;
const UP = new THREE.Vector3(0, 1, 0);
const LOOK_GOAL = {
  voor: [0, Math.PI / 2],
  links: [-Math.PI / 2, Math.PI / 2],
  rechts: [Math.PI / 2, Math.PI / 2],
  boven: [0, 0.0001],
};

const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
  document.documentElement.dataset.swReducedMotion === 'true';
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// ---------- gedeelde geometrie, texturen en materialen ----------
const BLOCK_GEO = new RoundedBoxGeometry(0.94, 0.94, 0.94, 5, 0.15);
const FACE_GEO = new THREE.PlaneGeometry(0.66, 0.66);
const blockMats = new Map();
function blockMat(hex, alt) {
  const k = hex + alt;
  if (!blockMats.has(k)) {
    const color = new THREE.Color(hex);
    if (alt) color.offsetHSL(0, -0.02, 0.035);
    blockMats.set(k, new THREE.MeshPhysicalMaterial({
      color, roughness: 0.48, clearcoat: 0.35, clearcoatRoughness: 0.4, sheen: 0.3, sheenColor: new THREE.Color('#ffffff'),
    }));
  }
  return blockMats.get(k);
}

function ellipse(g, x, y, rx, ry) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}
const faceMats = {};
function faceMat(mood) {
  if (faceMats[mood]) return faceMats[mood];
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const ink = '#3b2a36';
  g.fillStyle = 'rgba(255, 110, 150, 0.42)';
  ellipse(g, 52, 160, 28, 16);
  ellipse(g, 204, 160, 28, 16);
  g.fillStyle = ink;
  g.strokeStyle = ink;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = 13;
  const arcEye = (x, up) => {
    g.beginPath();
    g.moveTo(x - 20, 128);
    g.quadraticCurveTo(x, up ? 96 : 146, x + 20, 128);
    g.stroke();
  };
  if (mood === 'normal') {
    ellipse(g, 84, 122, 18, 23);
    ellipse(g, 172, 122, 18, 23);
    g.fillStyle = '#fff';
    ellipse(g, 90, 111, 7, 8);
    ellipse(g, 178, 111, 7, 8);
    ellipse(g, 79, 133, 3.5, 3.5);
    ellipse(g, 167, 133, 3.5, 3.5);
  } else if (mood === 'blink') {
    arcEye(84, false);
    arcEye(172, false);
  } else if (mood === 'happy') {
    arcEye(84, true);
    arcEye(172, true);
  } else if (mood === 'oops') {
    g.beginPath(); g.moveTo(68, 108); g.lineTo(98, 124); g.lineTo(68, 140); g.stroke();
    g.beginPath(); g.moveTo(188, 108); g.lineTo(158, 124); g.lineTo(188, 140); g.stroke();
  }
  g.lineWidth = 9;
  if (mood === 'happy') {
    g.fillStyle = '#ff6f91';
    g.beginPath();
    g.arc(128, 150, 20, 0, Math.PI);
    g.closePath();
    g.fill();
    g.strokeStyle = ink;
    g.stroke();
  } else if (mood === 'oops') {
    g.fillStyle = ink;
    ellipse(g, 128, 160, 10, 12);
  } else {
    g.beginPath(); g.arc(117, 150, 11, 0.15, Math.PI - 0.15); g.stroke();
    g.beginPath(); g.arc(139, 150, 11, 0.15, Math.PI - 0.15); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  faceMats[mood] = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.9 });
  return faceMats[mood];
}

function labelTexture(key) {
  const c = document.createElement('canvas');
  c.width = 300;
  c.height = 116;
  const g = c.getContext('2d');
  g.beginPath();
  g.roundRect(8, 8, c.width - 16, c.height - 16, 50);
  g.fillStyle = '#ffffff';
  g.fill();
  g.lineWidth = 10;
  g.strokeStyle = VIEW[key].kleur;
  g.stroke();
  g.fillStyle = VIEW[key].inkt;
  g.font = '900 60px Nunito, ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(VIEW[key].pijl, c.width / 2, c.height / 2 + 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeArrow(key) {
  const color = new THREE.Color(VIEW[key].kleur);
  const mat = new THREE.MeshStandardMaterial({
    color, roughness: 0.38, emissive: color, emissiveIntensity: 0.12, transparent: true,
  });
  // pijl wijst langs +Y met de punt op de oorsprong; zo groeit hij vanaf de punt
  const pose = new THREE.Group();
  const shaftLen = ARROW_LEN - 0.48;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, shaftLen, 24), mat);
  shaft.position.y = -0.48 - shaftLen / 2;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 32), mat);
  head.position.y = -0.25;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 12), mat);
  cap.position.y = -ARROW_LEN;
  const hit = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.5, ARROW_LEN + 0.4, 10),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
  );
  hit.position.y = -ARROW_LEN / 2;
  hit.userData.arrowKey = key;
  pose.add(shaft, head, cap, hit);

  const labelMat = new THREE.SpriteMaterial({ map: labelTexture(key), depthTest: false, transparent: true });
  const label = new THREE.Sprite(labelMat);
  label.renderOrder = 10;
  label.userData.arrowKey = key;
  label.scale.set(LABEL_W, LABEL_H, 1);

  const group = new THREE.Group();
  group.add(pose, label);
  return { key, group, pose, hit, label, mat, labelMat, state: 'hidden', s: 1, o: 0 };
}

// ---------- de scène ----------
const SCENES = new Set();
let loopStarted = false;
function loop(now) {
  const t = now / 1000;
  for (const s of SCENES) s.tick(t);
  requestAnimationFrame(loop);
}

export class BlokScene {
  constructor(host, opts = {}) {
    this.host = host;
    this.opts = opts;
    this.clickable = false;
    this.anims = [];
    this.faces = [];
    this.blocks = [];
    this.look = null;
    this.free = false; // vrij gedraaid, weg van de vaste stand
    this.orbit = false; // vrij draaien toegelaten
    this.drag = null;
    this.hover = null;
    this.center = new THREE.Vector3(0, 1.4, 0);
    this.radius = 4;
    this.home = { theta: 0.6, phi: 1.0 };
    this.cur = { ...this.home };

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setClearColor(0x000000, 0);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 400);

    const hemi = new THREE.HemisphereLight('#ffffff', '#f3e4ff', 2.1);
    const sun = (this.sun = new THREE.DirectionalLight('#fff4ea', 2.1));
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 25 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 4;
    sun.shadow.intensity = 0.55;
    const fill = (this.fill = new THREE.DirectionalLight('#e8f0ff', 0.7));
    this.scene.add(hemi, sun, fill);

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.root.add(this.makePlate());
    this.figure = new THREE.Group();
    this.root.add(this.figure);
    this.arrows = {};
    for (const k of VIEW_KEYS) {
      this.arrows[k] = makeArrow(k);
      this.root.add(this.arrows[k].group);
    }

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    const el = r.domElement;
    el.addEventListener('click', (e) => this.onTap(e));
    el.addEventListener('pointerdown', (e) => this.onDown(e));
    el.addEventListener('pointermove', (e) => this.onMove(e));
    el.addEventListener('pointerup', (e) => this.onUp(e));
    el.addEventListener('pointercancel', (e) => this.onUp(e));
    el.addEventListener('pointerleave', () => this.setHover(null));
    host.addEventListener('keydown', (e) => this.onKey(e));

    new ResizeObserver(() => this.resize()).observe(host);
    SCENES.add(this);
    if (!loopStarted) { loopStarted = true; requestAnimationFrame(loop); }
  }

  // Ruimt de renderer op, bv. als een volgende scène geen WebGL krijgt.
  dispose() {
    SCENES.delete(this);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  makePlate() {
    const plate = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(2.45, 2.58, 0.24, 72),
      new THREE.MeshStandardMaterial({ color: '#fffaf3', roughness: 0.85 }),
    );
    disc.position.y = -0.12;
    disc.receiveShadow = true;
    plate.add(disc);
    const cellMat = new THREE.MeshStandardMaterial({ color: '#f1e7da', roughness: 0.9 });
    const cellGeo = new THREE.PlaneGeometry(0.93, 0.93);
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const cell = new THREE.Mesh(cellGeo, cellMat);
      cell.rotation.x = -Math.PI / 2;
      cell.position.set(x - 1, 0.003, z - 1);
      cell.receiveShadow = true;
      plate.add(cell);
    }
    return plate;
  }

  // f: hoogtekaart; color: kleur; arrows: {sleutel: toestand}; view: {theta, phi};
  // layout: {arrowY, center, radius} uit de zichtbaarheidscheck (null = zelf berekenen)
  show({ f, color, arrows, view, layout }) {
    this.setOrbit(false);
    this.figure.clear();
    this.blocks = [];
    this.faces = [];
    this.mood = null;
    const now = performance.now() / 1000;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const h = at(f, x, z);
      for (let y = 0; y < h; y++) {
        const b = new THREE.Mesh(BLOCK_GEO, blockMat(color.blok, (x + y + z) % 2));
        b.position.set(x - 1, y + 0.5, z - 1);
        b.castShadow = true;
        b.userData.baseY = y + 0.5;
        b.userData.order = x + z + y * 0.5;
        const frontFree = z === N - 1 || at(f, x, z + 1) <= y;
        if (frontFree) {
          const face = new THREE.Mesh(FACE_GEO, faceMat('normal'));
          face.position.z = 0.474;
          face.userData.nextBlink = now + 1.5 + Math.random() * 5;
          face.userData.blinkUntil = 0;
          b.add(face);
          this.faces.push(face);
        }
        this.blocks.push(b);
        this.figure.add(b);
      }
    }

    const shown = VIEW_KEYS.filter((k) => arrows[k] && arrows[k] !== 'hidden');
    const ys = layout?.arrowY || {};
    const geoms = shown.map((k) => arrowGeom(k, f, ys[k] ?? Math.min(Math.max(...f), 3) * 0.5 + 0.1));
    for (const k of VIEW_KEYS) {
      const a = this.arrows[k];
      a.state = arrows[k] || 'hidden';
      a.snap = true;
      const g = geoms.find((x) => x.key === k);
      if (!g) continue;
      a.pose.position.copy(v3(g.tip));
      a.pose.quaternion.setFromUnitVectors(UP, v3(g.dir));
      a.label.position.copy(v3(g.label));
    }
    const fit = layout?.center ? layout : fitSphere(f, geoms);
    this.center.copy(v3(fit.center));
    this.radius = fit.radius;
    this.framePoints = fitPoints(f, geoms).map(v3);

    // licht schuin rechtsboven de kijker: de twee zichtbare zijkanten krijgen elk een eigen tint
    const sunAz = view.theta + 0.75;
    this.sun.position.set(Math.sin(sunAz) * 6, 9, Math.cos(sunAz) * 6);
    this.fill.position.set(Math.sin(view.theta - 1.6) * 6, 3, Math.cos(view.theta - 1.6) * 6);

    // Camerapositie = exact die van de zichtbaarheidscheck (beeldhoek 30°, beeldverhouding 1).
    // Daarna enkel de kijkrichting en beeldhoek aanpassen om strak te kaderen:
    // dat verandert niets aan wat wat bedekt.
    this.homePos = v3(cameraPosition(fit.center, fit.radius, view.theta, view.phi));
    this.home = { theta: view.theta, phi: view.phi };
    this.resetView(true);
    this.dirty = true;
  }

  // Kijkdoel en beeldhoek zodat alle kaderpunten net in beeld passen (marge 6%).
  frameFrom(pos) {
    const cam = this.camera;
    let target = this.center.clone();
    let half = { x: 1, y: 1 };
    for (let iter = 0; iter < 2; iter++) {
      const fwd = target.clone().sub(pos).normalize();
      const right = new THREE.Vector3().crossVectors(fwd, UP).normalize();
      const up = new THREE.Vector3().crossVectors(right, fwd);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of this.framePoints) {
        const v = p.clone().sub(pos);
        const z = v.dot(fwd);
        const x = v.dot(right) / z, y = v.dot(up) / z;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      target = pos.clone().add(fwd).addScaledVector(right, mx).addScaledVector(up, my);
      half = { x: (x1 - x0) / 2, y: (y1 - y0) / 2 };
    }
    const t = Math.max(half.y, half.x / cam.aspect) * 1.06;
    return { target, fov: THREE.MathUtils.radToDeg(2 * Math.atan(t)) };
  }

  applyHome() {
    const { target, fov } = this.frameFrom(this.homePos);
    this.camera.position.copy(this.homePos);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(target);
    this.cur = { ...this.home };
  }

  setArrowStates(states) {
    this.dirty = true;
    for (const k of VIEW_KEYS) if (this.arrows[k].state !== 'hidden') this.arrows[k].state = states[k] || 'dim';
  }

  placeCamera(theta, phi) {
    this.cur = { theta, phi };
    const d = fitDistance(this.radius, this.camera.fov, this.camera.aspect);
    this.camera.position.setFromSphericalCoords(d, phi, theta).add(this.center);
    this.camera.lookAt(this.center);
  }

  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.dirty = true;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.look || this.free) this.placeCamera(this.cur.theta, this.cur.phi);
    else if (this.homePos && !this.anims.some((a) => a.camera)) this.applyHome();
  }

  // Vloeiende overgang naar een andere stand. goal: {theta, phi, fov, dist, target}
  tweenTo(goal, ms, done) {
    const c = this.center;
    const s0 = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(c));
    const dir0 = new THREE.Vector3();
    this.camera.getWorldDirection(dir0);
    const t0target = this.camera.position.clone().add(dir0.multiplyScalar(s0.radius));
    let dTheta = goal.theta - s0.theta;
    dTheta = ((((dTheta + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    const f0 = this.camera.fov;
    const start = performance.now();
    const dur = reducedMotion() ? 1 : ms;
    this.anims = this.anims.filter((a) => !a.camera);
    const anim = () => {
      const p = Math.min(1, (performance.now() - start) / dur);
      const e = ease(p);
      const th = s0.theta + dTheta * e, ph = s0.phi + (goal.phi - s0.phi) * e;
      const r = s0.radius + (goal.dist - s0.radius) * e;
      this.camera.position.setFromSphericalCoords(r, ph, th).add(c);
      this.camera.fov = f0 + (goal.fov - f0) * e;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(t0target.clone().lerp(goal.target, e));
      this.cur = { theta: th, phi: ph };
      if (p >= 1) { done?.(); return false; }
      return true;
    };
    anim.camera = true;
    this.anims.push(anim);
  }

  resetView(immediate = false) {
    this.look = null;
    this.free = false;
    if (immediate) {
      this.anims = this.anims.filter((a) => !a.camera);
      this.applyHome();
    } else {
      const { target, fov } = this.frameFrom(this.homePos);
      this.tweenTo({ ...this.home, fov, dist: this.homePos.distanceTo(this.center), target }, 900, () => this.applyHome());
    }
    this.opts.onLookChange?.(null);
  }

  // Kijk exact langs een pijl: de pijlen verdwijnen even en de camera wordt bijna "plat".
  flyTo(key) {
    this.look = key;
    this.free = false;
    const [theta, phi] = LOOK_GOAL[key];
    const dist = fitDistance(this.radius, LOOK_FOV, this.camera.aspect);
    this.tweenTo({ theta, phi, fov: LOOK_FOV, dist, target: this.center.clone() }, 1300, () => this.placeCamera(theta, phi));
    this.opts.onLookChange?.(key);
  }

  setMood(mood, seconds) {
    this.dirty = true;
    this.mood = mood;
    this.moodUntil = performance.now() / 1000 + seconds;
    for (const f of this.faces) f.material = faceMat(mood);
  }

  celebrate() {
    this.setMood('happy', 2.2);
    if (reducedMotion()) return;
    const t0 = performance.now() / 1000;
    for (const b of this.blocks) {
      const delay = b.userData.order * 0.07;
      this.anims.push((t) => {
        const p = (t - t0 - delay) / 0.5;
        if (p < 0) return true;
        if (p >= 2) { b.position.y = b.userData.baseY; b.scale.set(1, 1, 1); return false; }
        const q = p % 1;
        b.position.y = b.userData.baseY + Math.sin(Math.PI * q) * 0.32;
        const squash = 1 + Math.sin(Math.PI * q) * 0.06;
        b.scale.set(1 / squash, squash, 1 / squash);
        return true;
      });
    }
  }

  oops() {
    this.setMood('oops', 1.6);
    if (reducedMotion()) return;
    const t0 = performance.now() / 1000;
    this.anims.push((t) => {
      const p = (t - t0) / 0.55;
      if (p >= 1) { this.figure.position.x = 0; return false; }
      this.figure.position.x = Math.sin(p * Math.PI * 6) * 0.09 * (1 - p);
      return true;
    });
  }

  // ---------- vrij draaien ----------
  setOrbit(on) {
    this.orbit = on;
    this.drag = null;
    this.renderer.domElement.style.touchAction = on ? 'none' : '';
    if (on) {
      this.host.tabIndex = 0;
      this.host.setAttribute('aria-description', 'Sleep of gebruik de pijltjestoetsen om te draaien.');
    } else {
      this.host.removeAttribute('tabindex');
      this.host.removeAttribute('aria-description');
    }
    this.updateCursor();
  }

  // Draai naar (theta, phi) rond het bouwsel, met de gewone beeldhoek. De pijlen draaien mee.
  orbitTo(theta, phi) {
    const changed = this.look || !this.free;
    this.look = null;
    this.free = true;
    this.anims = this.anims.filter((a) => !a.camera);
    if (this.camera.fov !== BASE_FOV) {
      this.camera.fov = BASE_FOV;
      this.camera.updateProjectionMatrix();
    }
    this.placeCamera(theta, Math.min(PHI_MAX, Math.max(PHI_MIN, phi)));
    this.dirty = true;
    if (changed) this.opts.onLookChange?.(null);
  }

  rotateBy(dTheta, dPhi) {
    this.orbitTo(this.cur.theta + dTheta, this.cur.phi + dPhi);
    this.opts.onOrbit?.(this.cur.theta, this.cur.phi, this);
  }

  onDown(e) {
    this.dragged = false;
    if (!this.orbit || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.drag = { x: e.clientX, y: e.clientY, moved: false };
    this.renderer.domElement.setPointerCapture?.(e.pointerId);
  }

  onMove(e) {
    const d = this.drag;
    if (!d) return this.onHover(e);
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    if (!d.moved) { d.moved = true; this.updateCursor(); }
    d.x = e.clientX;
    d.y = e.clientY;
    this.rotateBy(-dx * DRAG_SPEED, -dy * DRAG_SPEED);
  }

  onUp() {
    if (!this.drag) return;
    this.dragged = this.drag.moved;
    this.drag = null;
    this.updateCursor();
  }

  onKey(e) {
    if (!this.orbit) return;
    const step = 0.15;
    const d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!d) return;
    e.preventDefault();
    this.rotateBy(d[0], d[1]);
  }

  updateCursor() {
    const el = this.renderer.domElement;
    if (this.drag?.moved) el.style.cursor = 'grabbing';
    else if (this.orbit) el.style.cursor = 'grab';
    else el.style.cursor = this.hover || this.opts.onTap ? 'pointer' : 'default';
  }

  hitArrow(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets = [];
    for (const k of VIEW_KEYS) {
      const a = this.arrows[k];
      if (a.state !== 'hidden' && a.o > 0.2) targets.push(a.hit, a.label);
    }
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    return hit ? hit.object.userData.arrowKey : null;
  }

  onHover(e) {
    this.setHover(this.clickable ? this.hitArrow(e) : null);
  }

  setHover(key) {
    if (key !== this.hover) this.dirty = true;
    this.hover = key;
    this.updateCursor();
  }

  onTap(e) {
    if (this.dragged) { this.dragged = false; return; } // einde van een sleepbeweging, geen klik
    if (this.clickable) {
      const key = this.hitArrow(e);
      if (key) { this.opts.onArrow?.(key); return; }
    }
    this.opts.onTap?.();
  }

  // Tekent enkel als er iets verandert (animatie, knipoog, pijl die overgaat),
  // en pulserende pijlen hoogstens 30 keer per seconde: zuinig voor Chromebooks.
  tick(t) {
    const dt = Math.min(0.1, t - (this.lastT ?? t));
    this.lastT = t;
    if (!this.host.offsetWidth) return;
    const lerpK = 1 - Math.exp(-dt * 12);
    let dirty = this.dirty;
    this.dirty = false;
    if (this.anims.length) {
      this.anims = this.anims.filter((a) => a(t) !== false);
      dirty = true;
    }

    if (this.mood && t > this.moodUntil) {
      this.mood = null;
      for (const f of this.faces) f.material = faceMat('normal');
      dirty = true;
    }
    if (!this.mood) {
      for (const f of this.faces) {
        const u = f.userData;
        if (t > u.nextBlink) {
          f.material = faceMat('blink');
          u.blinkUntil = t + 0.14;
          u.nextBlink = t + 2.5 + Math.random() * 5;
          dirty = true;
        } else if (u.blinkUntil && t > u.blinkUntil) {
          f.material = faceMat('normal');
          u.blinkUntil = 0;
          dirty = true;
        }
      }
    }

    let pulsing = false;
    for (const k of VIEW_KEYS) {
      const a = this.arrows[k];
      let st = a.state;
      if (this.clickable && this.hover === k && (st === 'normal' || st === 'dim')) st = 'hover';
      const pulse = Math.sin(t * 4.2);
      let s = 1, o = 1, glow = 0.12;
      if (st === 'dim') { s = 0.92; o = 0.45; }
      else if (st === 'focus') { s = 1.06 + pulse * 0.05; glow = 0.32; }
      else if (st === 'hover') { s = 1.1; glow = 0.4; }
      else if (st === 'selected') { s = 1.14 + pulse * 0.04; glow = 0.5; }
      else if (st === 'good') { s = 1.12 + pulse * 0.03; glow = 0.45; }
      else if (st === 'bad') { s = 0.95; o = 0.5; }
      else if (st === 'hidden') { o = 0; }
      if (this.look) o = 0;
      if (a.snap) { a.s = s; a.o = o; a.snap = false; dirty = true; }
      if (Math.abs(s - a.s) > 2e-3 || Math.abs(o - a.o) > 2e-3) dirty = true;
      if (o > 0 && (st === 'focus' || st === 'selected' || st === 'good')) pulsing = true;
      a.s += (s - a.s) * lerpK;
      a.o += (o - a.o) * lerpK;
      a.pose.scale.setScalar(a.s);
      a.mat.opacity = a.o;
      a.mat.emissiveIntensity = glow;
      a.labelMat.opacity = a.o;
      a.group.visible = a.o > 0.02;
    }

    // tijdens 'kijk mee' geen schaduwen: die lijken anders extra vakjes
    const sh = this.sun.shadow;
    const shGoal = this.look ? 0 : 0.55;
    if (Math.abs(shGoal - sh.intensity) > 2e-3) dirty = true;
    sh.intensity += (shGoal - sh.intensity) * lerpK;

    if (!dirty && pulsing && t - (this.lastRender ?? 0) > 1 / 30) dirty = true;
    if (!dirty) return;
    this.lastRender = t;
    this.renderer.render(this.scene, this.camera);
  }
}
