// Any real place on Earth in 3D: true terrain heights, satellite imagery and
// OpenStreetMap buildings, streamed in around the ship. 1 unit = 10 metres.
import * as THREE from 'three';
import { World } from './surface.js';
import { makeLook, lightAt, skyMaterial, buildingMaterial, roadMaterial, groundMaterial } from './look.js';

const Z = 14; // detailed tiles, a couple of kilometres wide
const FAR_Z = 11; // wide tiles for the distant landscape
const FAR = 2 ** (Z - FAR_Z);
const TILES = 2 ** Z;
const METRES = 10;
const CELLS = 64;
const ROOF_GRID = 256;
const WATER_GRID = 256;
const MASK_GRID = 1024;
const CLOSE_Z = 18; // the sharp picture around a player on the ground
const CLOSE_TILES = 4;
const FAR_SINK = 8; // distant ground sits lower, so it never pokes through the detailed tiles
const IMAGERY = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile';

export const CITY_CEILING = 400; // 4,000 m above the ground

// Name, latitude, longitude, and how far back to start (in units)
// `left`: traffic drives on the left. `palms`, `pastel`: local trees and paint.
export const PLACES = [
  ['Miami Beach', 25.7792, -80.1325, 90, { palms: true, pastel: true }],
  ['New York', 40.7549, -73.984], ['London', 51.5045, -0.0865, 130, { left: true }], ['Paris', 48.8584, 2.2945],
  ['Dubai', 25.1972, 55.2744, 130, { palms: true }], ['Lahore', 31.588, 74.3107, 130, { left: true }],
  ['Karachi', 24.83, 67.03, 130, { left: true, palms: true }],
  ['Tokyo', 35.6595, 139.7005, 130, { left: true }], ['Hong Kong', 22.283, 114.158, 130, { left: true }],
  ['Singapore', 1.2834, 103.8515, 130, { left: true, palms: true }],
  ['Sydney', -33.86, 151.2094, 130, { left: true }], ['San Francisco', 37.7935, -122.398], ['Toronto', 43.645, -79.382],
  ['São Paulo', -23.561, -46.656], ['Cape Town', -33.925, 18.424, 130, { left: true }], ['Cairo and the Pyramids', 29.9773, 31.1325, 130, { palms: true }],
  ['Mount Everest', 27.9881, 86.925, 520], ['Grand Canyon', 36.1, -112.1, 250],
].map(([name, lat, lon, back, style]) => ({ name, lat, lon, back, style }));

export function nearestPlace(lat, lon) {
  const at = (a, b) => new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - a), THREE.MathUtils.degToRad(b));
  const here = at(lat, lon);
  return PLACES.reduce((best, p) => (at(p.lat, p.lon).distanceTo(here) < at(best.lat, best.lon).distanceTo(here) ? p : best));
}

const SPEC = {
  zenith: '#3f7fd0', horizon: '#c4dbea', fog: [500, 2500], sun: 2.3, ambient: 1,
};

// The address of the street data changes about once a week. Remembering it saves
// a slow request every time a place is opened.
const ADDRESS = 'street-data-address';
export async function streetDataAddress() {
  try {
    const saved = JSON.parse(localStorage.getItem(ADDRESS));
    if (saved && Date.now() - saved.at < 24 * 3600 * 1000) return saved.url;
  } catch {
    // Nothing usable is saved.
  }
  const res = await fetch('https://tiles.openfreemap.org/planet');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const url = (await res.json()).tiles[0];
  try {
    localStorage.setItem(ADDRESS, JSON.stringify({ url, at: Date.now() }));
  } catch {
    // Storage is blocked; it is asked for again next time.
  }
  return url;
}

const nodeKey = (x, z) => `${Math.round(x * 8)},${Math.round(z * 8)}`;

export class CityWorld extends World {
  constructor(place) {
    super(SPEC);
    this.real = true;
    this.place = place;
    const lat = THREE.MathUtils.degToRad(place.lat);
    this.originX = ((place.lon + 180) / 360) * TILES;
    this.originY = ((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * TILES;
    this.size = (40075016.7 * Math.cos(lat)) / TILES / METRES;
    this.tiles = new Map();
    this.lastGround = 0;
    // Places picked on the map borrow the driving side of the nearest known city.
    this.style = place.style ?? nearestPlace(place.lat, place.lon).style ?? {};
    this.style = { ...this.style, pastel: Boolean(place.style?.pastel) };
    this.look = makeLook();
    this.dome.material.dispose();
    this.dome.material = skyMaterial(this.look);
    this.scene.add(this.sun.target);
    this.dry = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat);
    this.dry.needsUpdate = true;
    this.buildingMaterial = buildingMaterial(this.look);
    this.roadMaterial = roadMaterial(this.look);
    this.streetLevel = false;
    this.setHour(10);
    this.maxAnisotropy = 8;

    // Two helpers share the work, so buildings appear sooner.
    this.workers = [0, 1].map(() => {
      const worker = new Worker(new URL('./city-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => this.receive(e.data);
      worker.onerror = (e) => this.fail?.(new Error(e.message));
      return worker;
    });
    this.turn = 0;

    // Begin south of the place, looking north at it.
    this.startAt = new THREE.Vector3(0, 0, place.back ?? 130);
    this.ready = new Promise((resolve, reject) => {
      this.fail = reject;
      this.resolve = resolve;
      this.timer = setTimeout(() => reject(new Error('timeout')), 25000);
    });
    // The street address arrives first when it is remembered; otherwise the helpers look it up.
    streetDataAddress().then((tileUrl) => this.workers.forEach((w) => w.postMessage({ tileUrl })), () => {});
    this.stream(this.startAt);
  }

  // Sun, sky and lamps for an hour of the day, 0 to 24.
  setHour(hour, cloud = 0.35) {
    const l = lightAt(hour);
    const { look } = this;
    const turn = ((hour - 6) / 12) * Math.PI;
    // It rises in the east (+x) and crosses the side of the sky facing the equator.
    look.uSun.value.set(Math.cos(turn), Math.sin(turn) * 1.05, this.place.lat < 0 ? -0.45 : 0.45).normalize();
    this.sunDir.copy(look.uSun.value.y > 0.03 ? look.uSun.value : look.uMoon.value);
    this.sunDir.y = Math.max(this.sunDir.y, 0.16); // keeps shadows from stretching for ever
    this.sunDir.normalize();
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 120);
    const clear = 1 - Math.max(0, cloud - 0.45) * 1.3; // heavy cloud hides the Sun
    const grey = (colour) => {
      const v = (colour.r + colour.g + colour.b) / 3;
      return colour.lerp(new THREE.Color(v * 0.8, v * 0.84, v * 0.9), 1 - clear);
    };
    this.sun.color.copy(l.light);
    this.sun.intensity = l.sun * clear;
    this.hemi.intensity = l.ambient;
    this.hemi.color.copy(l.horizon).lerp(new THREE.Color(1, 1, 1), 0.4);
    look.uZenith.value.copy(grey(l.zenith));
    look.uSkyTint.value.copy(grey(l.horizon));
    this.scene.fog.color.copy(look.uSkyTint.value);
    look.uSunTint.value.copy(l.light).multiplyScalar(clear);
    look.uGroundTint.value.copy(l.ground).multiplyScalar(0.72 + 0.28 * clear);
    look.uShade.value.copy(l.shade).lerp(new THREE.Color(1, 1, 1), 1 - clear);
    look.uDark.value = l.dark;
    look.uCloud.value = cloud;
  }

  // Photographs the sky so that windows and cars can reflect it.
  reflectSky(renderer) {
    this.mirrors ??= new THREE.PMREMGenerator(renderer);
    this.mirrorScene ??= new THREE.Scene().add(new THREE.Mesh(this.dome.geometry, this.dome.material));
    const old = this.reflection;
    this.reflection = this.mirrors.fromScene(this.mirrorScene, 0.01, 1, 5000);
    this.buildingMaterial.envMap = this.reflection.texture;
    if (!old) this.buildingMaterial.needsUpdate = true;
    old?.dispose();
  }

  // Streets are drawn only for a player on the ground; from the air the satellite picture shows them.
  setStreetLevel(on) {
    this.streetLevel = on;
    for (const t of this.tiles.values()) if (t.roadMesh) t.roadMesh.visible = on;
    if (!on) this.look.uCloseBox.value.z = 0;
  }

  // Keeps a sharp picture of the ground centred on the player.
  async closeUp(x, z) {
    const scale = 2 ** (CLOSE_Z - Z);
    const sx = Math.round((x / this.size + this.originX) * scale) - CLOSE_TILES / 2;
    const sy = Math.round((z / this.size + this.originY) * scale) - CLOSE_TILES / 2;
    const id = `${sx}/${sy}`;
    if (this.closeId === id || this.closeBusy) return;
    this.closeBusy = true;
    const { canvas, arrived } = await this.collect({}, CLOSE_Z, sx, sy, CLOSE_TILES);
    this.closeBusy = false;
    this.closeId = id;
    if (!arrived || this.disposed) return;
    const old = this.look.uClose.value;
    this.look.uClose.value = this.toTexture(canvas);
    this.look.uCloseBox.value.set((sx / scale - this.originX) * this.size, (sy / scale - this.originY) * this.size, (CLOSE_TILES / scale) * this.size);
    old?.dispose();
  }

  start() {
    const position = this.startAt.clone();
    position.y = Math.max(this.groundAt(0, 0), this.groundAt(position.x, position.z)) + 55;
    // Beside a tall mountain the ship already starts high above the valley.
    this.ceiling = CITY_CEILING + position.y - 55 - this.groundAt(position.x, position.z);
    return { position, quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.14, 0, 0)) };
  }

  // Requests what is needed around a position and drops what is far behind.
  stream(position) {
    const cx = Math.floor(position.x / this.size + this.originX);
    const cy = Math.floor(position.z / this.size + this.originY);
    if (cx === this.cx && cy === this.cy) return;
    this.cx = cx;
    this.cy = cy;
    const fx = Math.floor(cx / FAR);
    const fy = Math.floor(cy / FAR);
    for (const [id, t] of this.tiles) {
      const gone = t.far ? Math.max(Math.abs(t.x - fx), Math.abs(t.y - fy)) > 2 : Math.max(Math.abs(t.x - cx), Math.abs(t.y - cy)) > 3;
      if (gone) {
        this.free(t);
        this.tiles.delete(id);
      }
    }
    const wanted = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) wanted.push({ dx, dy, ring: Math.max(Math.abs(dx), Math.abs(dy)) });
    }
    wanted.sort((a, b) => a.ring - b.ring);
    for (const { dx, dy, ring } of wanted) this.want(cx + dx, cy + dy, ring);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) this.wantFar(fx + dx, fy + dy);
    }
  }

  want(x, y, ring) {
    if (y < 0 || y >= TILES) return;
    const split = ring === 0 ? 4 : 2; // the sharpest pictures only right below the ship
    const id = `${x}/${y}`;
    let t = this.tiles.get(id);
    const detail = ring < 2 ? 'all' : 'tall';
    if (t && split > t.split) this.paint(t, split);
    if (t && (t.detail === 'all' || t.detail === detail)) return;
    if (!t) {
      t = { id, x, y, size: this.size, z: Z, far: false, group: new THREE.Group() };
      t.group.position.set((x - this.originX) * this.size, 0, (y - this.originY) * this.size);
      this.scene.add(t.group);
      this.tiles.set(id, t);
    }
    t.detail = detail;
    this.request(t);
    if (!t.split) this.paint(t, split);
  }

  wantFar(x, y) {
    const id = `far/${x}/${y}`;
    if (y < 0 || y >= TILES / FAR || this.tiles.has(id)) return;
    const t = { id, x, y, size: this.size * FAR, z: FAR_Z, far: true, group: new THREE.Group() };
    t.group.position.set((x * FAR - this.originX) * this.size, -FAR_SINK, (y * FAR - this.originY) * this.size);
    this.scene.add(t.group);
    this.tiles.set(id, t);
    this.request(t);
    this.paint(t, 2);
  }

  request(t) {
    const wrap = 2 ** t.z;
    this.workers[this.turn++ % this.workers.length].postMessage({
      pastel: this.style.pastel,
      id: t.id, z: t.z, x: ((t.x % wrap) + wrap) % wrap, y: t.y, size: t.size, cells: CELLS, detail: t.detail,
    });
  }

  receive(m) {
    const t = this.tiles.get(m.id);
    if (!t) return; // flew away before it arrived
    if (m.error) {
      // Without the tiles at the start there is nothing to show.
      if (this.neededAtStart(t)) this.fail(new Error(m.error));
      return;
    }
    if (m.heights && !t.heights) {
      t.heights = m.heights;
      this.addGround(t);
    }
    if (m.buildings && m.detail === t.detail) this.addBuildings(t, m);
    if (m.roads && m.detail === t.detail) this.addRoads(t, m);
    if (this.hasGround(0, 0) && this.hasGround(this.startAt.x, this.startAt.z)) {
      clearTimeout(this.timer);
      this.resolve();
    }
  }

  neededAtStart(t) {
    return t === this.tileAt(0, 0) || t === this.tileAt(this.startAt.x, this.startAt.z);
  }

  addGround(t) {
    // One extra ring of points hangs down as a skirt, hiding gaps between tiles.
    const side = CELLS + 3;
    const position = new Float32Array(side * side * 3);
    const uv = new Float32Array(side * side * 2);
    const index = [];
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const gi = THREE.MathUtils.clamp(i - 1, 0, CELLS);
        const gj = THREE.MathUtils.clamp(j - 1, 0, CELLS);
        const skirt = gi !== i - 1 || gj !== j - 1 ? 14 : 0;
        const k = j * side + i;
        position.set([(gi / CELLS) * t.size, t.heights[gj * (CELLS + 1) + gi] - skirt, (gj / CELLS) * t.size], k * 3);
        uv.set([gi / CELLS, 1 - gj / CELLS], k * 2);
        if (i < side - 1 && j < side - 1) index.push(k, k + side, k + 1, k + 1, k + side, k + side + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    // Satellite pictures already contain light and shadow, so no lighting is added.
    t.ground = new THREE.Mesh(geo, groundMaterial(this.look, t.texture, (t.sea ??= { value: this.dry })));
    t.ground.receiveShadow = true;
    t.group.add(t.ground);
  }

  addBuildings(t, { buildings: b, water }) {
    t.water = water;
    if (water.some((v) => v)) {
      const sea = new THREE.DataTexture(water.map((v) => v * 255), WATER_GRID, WATER_GRID, THREE.RedFormat);
      sea.minFilter = sea.magFilter = THREE.LinearFilter;
      sea.needsUpdate = true;
      (t.sea ??= { value: this.dry }).value = sea;
    }
    t.roofs = b.roofs;
    if (t.buildings) {
      t.buildings.geometry.dispose();
      t.buildings.removeFromParent();
      t.buildings = null;
    }
    if (!b.index.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(b.position, 3));
    geo.setAttribute('facade', new THREE.BufferAttribute(b.facade, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(b.colour, 4, true));
    geo.setIndex(new THREE.BufferAttribute(b.index, 1));
    t.buildings = new THREE.Mesh(geo, this.buildingMaterial);
    t.buildings.castShadow = t.buildings.receiveShadow = true;
    t.group.add(t.buildings);
  }

  addRoads(t, { roads: r, mask }) {
    t.mask = mask;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(r.position, 3));
    geo.setAttribute('street', new THREE.BufferAttribute(r.street, 4));
    geo.setAttribute('type', new THREE.BufferAttribute(r.type, 1));
    geo.setIndex(new THREE.BufferAttribute(r.index, 1));
    t.roadMesh = new THREE.Mesh(geo, this.roadMaterial);
    t.roadMesh.visible = this.streetLevel;
    t.roadMesh.receiveShadow = true;
    t.group.add(t.roadMesh);

    // Centre lines in world positions, and which streets meet at each point.
    const { x: ox, z: oz } = t.group.position;
    t.roads = [];
    t.nodes = new Map();
    for (let k = 0; k < r.roads.length; k += 5) {
      const [start, count, half, oneway, rank] = r.roads.subarray(k, k + 5);
      const p = r.points.slice(start * 2, (start + count) * 2);
      const road = { p, count, half, oneway: oneway === 1, rank, x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
      for (let i = 0; i < count; i++) {
        const key = nodeKey(p[i * 2], p[i * 2 + 1]);
        p[i * 2] += ox;
        p[i * 2 + 1] += oz;
        road.x0 = Math.min(road.x0, p[i * 2]);
        road.x1 = Math.max(road.x1, p[i * 2]);
        road.z0 = Math.min(road.z0, p[i * 2 + 1]);
        road.z1 = Math.max(road.z1, p[i * 2 + 1]);
        if (!t.nodes.has(key)) t.nodes.set(key, []);
        t.nodes.get(key).push([road, i]);
      }
      road.tile = t;
      t.roads.push(road);
    }
    t.names = r.names.map((n) => ({ name: n.name, p: n.points.map((v, i) => v + (i % 2 ? oz : ox)) }));
  }

  // Streets with any part inside a square around a point.
  *roadsNear(x, z, reach) {
    for (const t of this.tiles.values()) {
      if (!t.roads) continue;
      for (const r of t.roads) if (r.x1 > x - reach && r.x0 < x + reach && r.z1 > z - reach && r.z0 < z + reach) yield r;
    }
  }

  // Everything meeting at one corner of a street: [road, corner number].
  meeting(road, i) {
    const { x, z } = road.tile.group.position;
    return road.tile.nodes.get(nodeKey(road.p[i * 2] - x, road.p[i * 2 + 1] - z)) ?? [];
  }

  // The closest corner of a street: { road, i, distance }, or null.
  nearestRoad(x, z, reach, accept = () => true) {
    let best = null;
    for (const road of this.roadsNear(x, z, reach)) {
      if (!accept(road)) continue;
      for (let i = 0; i < road.count; i++) {
        const distance = Math.hypot(road.p[i * 2] - x, road.p[i * 2 + 1] - z);
        if (distance < reach && (!best || distance < best.distance)) best = { road, i, distance };
      }
    }
    return best;
  }

  streetName(x, z) {
    let best = 2.5;
    let name = '';
    for (const n of this.tileAt(x, z)?.names ?? []) {
      for (let i = 0; i + 3 < n.p.length; i += 2) {
        const dx = n.p[i + 2] - n.p[i];
        const dz = n.p[i + 3] - n.p[i + 1];
        const k = THREE.MathUtils.clamp(((x - n.p[i]) * dx + (z - n.p[i + 1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const d = Math.hypot(n.p[i] + dx * k - x, n.p[i + 1] + dz * k - z);
        if (d < best) {
          best = d;
          name = n.name;
        }
      }
    }
    return name;
  }

  // 0 = open ground, 1 = building, 2 = road
  maskAt(x, z) {
    const t = this.tileAt(x, z);
    return t?.mask ? this.lookUp(t.mask, MASK_GRID, x, z, t) : 0;
  }

  // Joins `split` x `split` satellite pictures into one texture for the tile. A single
  // blurry picture goes up first, so the ground never stays plain for long.
  async paint(t, split) {
    const first = !t.split;
    t.split = split;
    const quick = first ? this.paintWith(t, split, 1) : null;
    await quick;
    if (!t.freed && t.split === split) await this.paintWith(t, split, split);
  }

  async paintWith(t, split, parts) {
    const { canvas, arrived } = await this.collect(t, t.z + Math.log2(parts), t.x * parts, t.y * parts, parts);
    if (!arrived || t.freed || t.split !== split) return; // failed, gone, or replaced by a sharper one
    const texture = this.toTexture(canvas);
    t.texture?.dispose();
    t.texture = texture;
    if (t.ground) {
      t.ground.material.map = texture;
      t.ground.material.color.set(0xe6e6e6);
      t.ground.material.needsUpdate = true;
    }
  }

  // Downloads a square of pictures onto one canvas. `t.images` lists those still loading.
  async collect(t, z, left, top, split) {
    const wrap = 2 ** z;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = split * 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#67755f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    let arrived = 0;
    const jobs = [];
    for (let j = 0; j < split; j++) {
      for (let i = 0; i < split; i++) {
        const image = new Image();
        (t.images ??= new Set()).add(image);
        image.crossOrigin = 'anonymous';
        image.src = `${IMAGERY}/${z}/${top + j}/${(((left + i) % wrap) + wrap) % wrap}`;
        jobs.push(
          new Promise((done) => {
            image.onload = () => {
              t.images.delete(image);
              ctx.drawImage(image, i * 256, j * 256);
              arrived++;
              done();
            };
            image.onerror = done;
          })
        );
      }
    }
    await Promise.all(jobs);
    return { canvas, arrived };
  }

  toTexture(canvas) {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.maxAnisotropy;
    // Once it is on the graphics chip the canvas is not needed; free its memory.
    texture.onUpdate = () => {
      texture.onUpdate = null;
      canvas.width = canvas.height = 1;
    };
    return texture;
  }

  free(t) {
    t.freed = true;
    // Cancel unfinished downloads, so they do not hold up the next place.
    t.images?.forEach((image) => (image.src = ''));
    t.group.removeFromParent();
    t.ground?.geometry.dispose();
    t.ground?.material.dispose();
    t.buildings?.geometry.dispose();
    t.roadMesh?.geometry.dispose();
    if (t.sea && t.sea.value !== this.dry) t.sea.value.dispose();
    t.texture?.dispose();
  }

  dispose() {
    clearTimeout(this.timer);
    this.disposed = true;
    this.workers.forEach((w) => w.terminate());
    for (const t of this.tiles.values()) this.free(t);
    this.tiles.clear();
    this.buildingMaterial.dispose();
    this.roadMaterial.dispose();
    this.dome.material.dispose();
    this.dry.dispose();
    this.reflection?.dispose();
    this.mirrors?.dispose();
    this.look.uClose.value?.dispose();
  }

  tileAt(x, z) {
    return this.tiles.get(`${Math.floor(x / this.size + this.originX)}/${Math.floor(z / this.size + this.originY)}`);
  }

  farTileAt(x, z) {
    return this.tiles.get(`far/${Math.floor((x / this.size + this.originX) / FAR)}/${Math.floor((z / this.size + this.originY) / FAR)}`);
  }

  hasGround(x, z) {
    return Boolean(this.tileAt(x, z)?.heights);
  }

  groundAt(x, z) {
    let t = this.tileAt(x, z);
    if (!t?.heights) t = this.farTileAt(x, z);
    if (!t?.heights) return this.lastGround; // still loading
    const u = THREE.MathUtils.clamp(((x - t.group.position.x) / t.size) * CELLS, 0, CELLS - 1e-4);
    const v = THREE.MathUtils.clamp(((z - t.group.position.z) / t.size) * CELLS, 0, CELLS - 1e-4);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const at = (a, b) => t.heights[b * (CELLS + 1) + a];
    // The same two triangles that are drawn, so nothing floats or sinks.
    const fu = u - i;
    const fv = v - j;
    const b = at(i + 1, j);
    const c = at(i, j + 1);
    if (fu + fv < 1) {
      const a = at(i, j);
      this.lastGround = a + (b - a) * fu + (c - a) * fv;
    } else {
      const d = at(i + 1, j + 1);
      this.lastGround = d + (c - d) * (1 - fu) + (b - d) * (1 - fv);
    }
    return this.lastGround;
  }

  lookUp(grid, cells, x, z, t) {
    const i = Math.min(cells - 1, Math.floor(((x - t.group.position.x) / t.size) * cells));
    const j = Math.min(cells - 1, Math.floor(((z - t.group.position.z) / t.size) * cells));
    return grid[j * cells + i];
  }

  roofAt(x, z) {
    const t = this.tileAt(x, z);
    return t?.roofs ? this.lookUp(t.roofs, ROOF_GRID, x, z, t) : -1e6;
  }

  isWater(x, z) {
    const t = this.tileAt(x, z);
    return Boolean(t?.water && this.lookUp(t.water, WATER_GRID, x, z, t));
  }

  // From above a roof is a floor to land on; from the side it is a wall.
  floorAt(x, z, y = Infinity) {
    const ground = this.groundAt(x, z);
    const roof = this.roofAt(x, z);
    return roof > ground && y > roof - 1 ? roof : ground;
  }

  onRoof(x, z, y) {
    return this.floorAt(x, z, y) > this.groundAt(x, z) + 0.1;
  }

  // True if moving between two points would pass through a building.
  blocked(from, to) {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.8));
    for (let s = 1; s <= steps; s++) {
      const k = s / steps;
      const y = from.y + (to.y - from.y) * k;
      if (y < this.roofAt(from.x + (to.x - from.x) * k, from.z + (to.z - from.z) * k) - 1) return true;
    }
    return false;
  }

  update(time, position, camera) {
    this.look.uTime.value = time;
    this.stream(position);
    this.sky.position.copy(camera.position);
  }
}
