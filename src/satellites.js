// Real satellites around Earth, positioned from public tracking data (SatNOGS and CelesTrak).
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { twoline2satrec, propagate, gstime, eciToGeodetic, degreesLat, degreesLong } from 'satellite.js';
import { classify, FEATURED, KINDS } from './satellite-info.js';

const GROUPS = ['stations', 'science', 'gps-ops', 'geo'];
// CelesTrak updates its data every two hours and asks people not to download it more often.
const KEEP_FOR = 6 * 3600e3;
const CACHE = 'solar-system-satellites-2';
export const TIME_SPEED = 60;

function parse(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i + 2 < lines.length; i += 3) {
    if (!lines[i + 1].startsWith('1 ') || !lines[i + 2].startsWith('2 ')) break;
    const rec = twoline2satrec(lines[i + 1], lines[i + 2]);
    const id = Number(lines[i + 1].slice(2, 7));
    const name = lines[i].trim();
    // Aditya-L1 left Earth orbit for a point far beyond the Moon, so its old orbit is wrong.
    if (rec.error || name === 'ADITYA-L1') continue;
    const yy = parseInt(lines[i + 1].slice(9, 11), 10); // launch year, two digits
    const year = Number.isNaN(yy) ? 0 : yy + (yy < 57 ? 2000 : 1900);
    out.push({ id, rec, name, year, label: FEATURED[id] ?? FEATURED[name], colour: KINDS[classify(name).kind].colour });
  }
  return out;
}

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE)) ?? {};
  } catch {
    return {};
  }
}

// Fetches newer positions for the next visit. A failed try also counts, because
// CelesTrak blocks visitors who ask too often.
async function refresh(cache) {
  if (Date.now() - (cache.triedAt ?? 0) < KEEP_FOR) return;
  const save = (data) => {
    try {
      localStorage.setItem(CACHE, JSON.stringify(data));
      return true;
    } catch {
      return false; // storage is blocked, so tries cannot be limited: do not ask at all
    }
  };
  if (!save({ ...cache, triedAt: Date.now() })) return;
  try {
    const texts = [];
    for (const id of GROUPS) {
      const res = await fetch(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${id}&FORMAT=tle`, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) return;
      texts.push(await res.text());
    }
    save({ triedAt: Date.now(), texts });
  } catch {
    // Offline: the saved copy is used.
  }
}

let loading = null;
// Resolves to a list of { id, rec, name, year, label, colour }, without repeats. Newer data wins over
// the copy that comes with the game.
export function loadSatellites() {
  loading ??= (async () => {
    const cache = readCache();
    const res = await fetch('/satellites.txt');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const found = new Map();
    for (const text of [...(cache.texts ?? []), await res.text()]) {
      for (const s of parse(text)) if (!found.has(s.id)) found.set(s.id, s);
    }
    refresh(cache);
    return [...found.values()];
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

// Where a satellite is right now: latitude, longitude, height in km, speed in km/s.
export function locate(rec, date = new Date()) {
  const state = propagate(rec, date);
  if (!state?.position) return null;
  const g = eciToGeodetic(state.position, gstime(date));
  const { x, y, z } = state.velocity;
  return { lat: degreesLat(g.latitude), lon: degreesLong(g.longitude), height: g.height, speed: Math.hypot(x, y, z) };
}

function stationModel(size) {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, emissive: 0x3a4150, roughness: 0.5 });
  const panel = new THREE.MeshStandardMaterial({ color: 0x3f6fd8, emissive: 0x15306e, roughness: 0.3, side: THREE.DoubleSide });
  const add = (geo, mat, x, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, 0, z);
    g.add(m);
  };
  add(new THREE.CylinderGeometry(0.16, 0.16, 1, 8).rotateX(Math.PI / 2), metal, 0);
  add(new THREE.BoxGeometry(2.4, 0.06, 0.06), metal, 0);
  for (const x of [-1.15, -0.7, 0.7, 1.15]) add(new THREE.BoxGeometry(0.34, 0.02, 1.2), panel, x);
  g.scale.setScalar(size);
  return g;
}

const PATH = 160; // points along a drawn orbit

function ringTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(32, 32, 26, 0, Math.PI * 2);
  ctx.stroke();
  return new THREE.CanvasTexture(canvas);
}

export class Satellites {
  // `earth` is the tilted group that holds Earth's globe (radius 1).
  // onSelect(satellite) runs when one is clicked.
  constructor(earth, dotTexture, onSelect) {
    this.group = new THREE.Group();
    this.group.visible = false;
    earth.add(this.group);
    this.dot = dotTexture;
    this.onSelect = onSelect;
    this.list = [];
    this.famous = [];
    this.clock = Date.now();
    this.next = 0;
    this.v = new THREE.Vector3();
    this.started = false;
    this.chosen = -1;
    this.eye = new THREE.Vector3();
    this.way = new THREE.Vector3();
  }

  get count() {
    return this.list.length;
  }

  async load() {
    this.started = true;
    try {
      this.list = await loadSatellites();
    } catch {
      setTimeout(() => (this.started = false), 60000); // offline: try again later
      return;
    }
    const position = new Float32Array(this.list.length * 3);
    const colour = new Float32Array(this.list.length * 3);
    const c = new THREE.Color();
    this.list.forEach((s, i) => c.set(s.colour).toArray(colour, i * 3));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ map: this.dot, size: 0.05, vertexColors: true, transparent: true, depthWrite: false })
    );
    this.points.frustumCulled = false;
    this.group.add(this.points);
    this.list.forEach((s, i) => {
      this.place(i);
      if (s.label) this.addFamous(s, i);
    });
    const el = document.createElement('div');
    el.className = 'label satellite selected';
    this.tag = new CSS2DObject(el);
    this.tag.center.set(0.5, 1.9);
    this.tag.visible = false;
    this.path = new THREE.LineLoop(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(PATH * 3), 3)),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 })
    );
    this.path.frustumCulled = false;
    this.path.visible = false;
    this.ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTexture(), transparent: true, depthWrite: false, color: new THREE.Color(1.5, 1.5, 1.5) }));
    this.ring.scale.setScalar(0.11);
    this.ring.visible = false;
    this.group.add(this.tag, this.path, this.ring);
    if (this.wanted) this.select(this.wanted);
  }

  addFamous(sat, index) {
    const model = stationModel(classify(sat.name).kind === 'station' ? 0.08 : 0.035);
    const el = document.createElement('div');
    el.className = 'label satellite';
    el.textContent = sat.label;
    el.addEventListener('click', () => this.onSelect(sat));
    const label = new CSS2DObject(el);
    label.center.set(0.5, 1.7);
    model.add(label);
    this.group.add(model);
    this.famous.push({ model, index, label });
  }

  // Shows one satellite's name and whole orbit; null hides them.
  select(sat) {
    this.wanted = sat;
    if (!this.points) return;
    this.chosen = sat ? this.list.findIndex((s) => s.id === sat.id) : -1;
    const on = this.chosen >= 0;
    this.tag.visible = this.path.visible = this.ring.visible = on;
    if (!on) return;
    this.tag.element.textContent = sat.label ?? sat.name;
    const lap = (2 * Math.PI) / sat.rec.no; // minutes
    const line = this.path.geometry.attributes.position;
    for (let k = 0; k < PATH; k++) {
      const at = propagate(sat.rec, new Date(this.clock + (k / PATH) * lap * 60000))?.position;
      if (at) this.toScene(at, this.v).toArray(line.array, k * 3);
    }
    line.needsUpdate = true;
  }

  // True if Earth is not in the way of a point (given in this group's space).
  inView(point, camera) {
    const from = this.group.worldToLocal(this.eye.copy(camera.position));
    const way = this.way.copy(point).sub(from);
    const length = way.length();
    way.divideScalar(length);
    const along = -from.dot(way);
    return along < 0 || along > length || from.addScaledVector(way, along).length() > 0.99;
  }

  // The satellite under a screen position, or null.
  pick(camera, x, y) {
    if (!this.points || !this.group.visible) return null;
    const position = this.points.geometry.attributes.position;
    let best = 12; // pixels
    let found = null;
    this.list.forEach((s, i) => {
      const p = this.group.localToWorld(this.v.fromBufferAttribute(position, i)).project(camera);
      if (p.z > 1) return;
      const d = Math.hypot(((p.x + 1) / 2) * window.innerWidth - x, ((1 - p.y) / 2) * window.innerHeight - y);
      if (d < best && this.inView(this.v.fromBufferAttribute(position, i), camera)) {
        best = d;
        found = s;
      }
    });
    return found;
  }

  place(i) {
    const state = propagate(this.list[i].rec, new Date(this.clock));
    if (!state?.position) return;
    this.toScene(state.position, this.v).toArray(this.points.geometry.attributes.position.array, i * 3);
  }

  // `position` is in km, with z towards the north pole.
  toScene({ x, y, z }, target) {
    const km = Math.hypot(x, y, z);
    // High orbits are drawn closer in than true scale, inside the Moon's drawn orbit.
    const r = 1.06 + 0.8 * (1 - Math.exp(-Math.max(0, km - 6371) / 14000));
    return target.set((x / km) * r, (z / km) * r, (-y / km) * r);
  }

  // `near` is true while the camera is close enough to Earth to see them.
  update(dt, near, camera) {
    this.group.visible = near;
    if (!near) return;
    if (!this.started) this.load();
    if (!this.points) return;
    this.clock += dt * 1000 * TIME_SPEED;
    // Spread the orbit calculations over several frames.
    const batch = Math.ceil(this.list.length / 6);
    for (let k = 0; k < batch; k++) this.place((this.next = (this.next + 1) % this.list.length));
    const position = this.points.geometry.attributes.position;
    for (const f of this.famous) {
      this.place(f.index);
      f.model.position.fromBufferAttribute(position, f.index);
      f.model.lookAt(this.group.getWorldPosition(this.v));
      f.label.visible = f.index !== this.chosen && this.inView(f.model.position, camera);
    }
    if (this.chosen >= 0) {
      this.place(this.chosen);
      this.tag.position.fromBufferAttribute(position, this.chosen);
      this.ring.position.copy(this.tag.position);
      this.tag.visible = this.inView(this.tag.position, camera);
    }
    position.needsUpdate = true;
  }
}
