// Real satellites around Earth, positioned from public tracking data (SatNOGS and CelesTrak).
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { twoline2satrec, propagate, gstime, eciToGeodetic, degreesLat, degreesLong } from 'satellite.js';

const GROUPS = ['stations', 'science', 'gps-ops', 'geo'];
// CelesTrak updates its data every two hours and asks people not to download it more often.
const KEEP_FOR = 6 * 3600e3;
const CACHE = 'solar-system-satellites-2';
export const TIME_SPEED = 60;

export const FAMOUS = {
  25544: { name: 'ISS', about: 'The International Space Station, a home and laboratory for astronauts.' },
  20580: { name: 'Hubble', about: 'The Hubble Space Telescope, photographing the universe since 1990.' },
  48274: { name: 'Tiangong', about: 'China’s space station.' },
};

// Colour by height: low orbits, navigation satellites, and the ring fixed above the equator.
function colourFor(orbitsPerDay) {
  if (orbitsPerDay > 8) return '#7fe0ff';
  return orbitsPerDay > 1.5 ? '#ffd34d' : '#ff9a5c';
}

function parse(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i + 2 < lines.length; i += 3) {
    if (!lines[i + 1].startsWith('1 ') || !lines[i + 2].startsWith('2 ')) break;
    const rec = twoline2satrec(lines[i + 1], lines[i + 2]);
    if (!rec.error) out.push({ id: Number(lines[i + 1].slice(2, 7)), rec, colour: colourFor(Number(lines[i + 2].slice(52, 63))) });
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
// Resolves to a list of { id, rec, colour }, without repeats. Newer data wins over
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

function stationModel() {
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
  g.scale.setScalar(0.08);
  return g;
}

export class Satellites {
  // `earth` is the tilted group that holds Earth's globe (radius 1).
  // onSelect(text) receives a description when a famous satellite is clicked.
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
      new THREE.PointsMaterial({ map: this.dot, size: 0.06, vertexColors: true, transparent: true, depthWrite: false })
    );
    this.points.frustumCulled = false;
    this.group.add(this.points);
    this.list.forEach((s, i) => {
      this.place(i);
      if (FAMOUS[s.id]) this.addFamous(s, i);
    });
  }

  addFamous(sat, index) {
    const info = FAMOUS[sat.id];
    const model = stationModel();
    const el = document.createElement('div');
    el.className = 'label satellite';
    el.textContent = info.name;
    el.addEventListener('click', () => {
      const at = locate(sat.rec);
      if (!at) return;
      this.onSelect(
        `${info.about} Right now it is ${Math.round(at.height)} km up, moving at ${at.speed.toFixed(1)} km/s ` +
          `(${Math.round(at.speed * 3600).toLocaleString('en')} km/h).`
      );
    });
    const label = new CSS2DObject(el);
    label.center.set(0.5, 1.7);
    model.add(label);
    this.group.add(model);
    this.famous.push({ model, index });
  }

  place(i) {
    const state = propagate(this.list[i].rec, new Date(this.clock));
    if (!state?.position) return;
    const { x, y, z } = state.position; // km, with z towards the north pole
    const km = Math.hypot(x, y, z);
    // High orbits are drawn closer in than true scale, inside the Moon's drawn orbit.
    const r = 1.06 + 0.8 * (1 - Math.exp(-Math.max(0, km - 6371) / 14000));
    this.points.geometry.attributes.position.setXYZ(i, (x / km) * r, (z / km) * r, (-y / km) * r);
  }

  // `near` is true while the camera is close enough to Earth to see them.
  update(dt, near) {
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
    }
    position.needsUpdate = true;
  }
}
