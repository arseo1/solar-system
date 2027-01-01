// Runs off the main thread: downloads one map tile and turns it into ground
// heights and 3D buildings. All lengths are in scene units (1 unit = 10 metres).
import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import earcut from 'earcut';

const METRES = 10;
const ROOF_GRID = 256;
const WATER_GRID = 256;
const TERRAIN = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

const MASK_GRID = 1024; // about 2 metres per cell: 1 = building, 2 = road

let vectorUrl = null; // usually supplied by the page, which remembers it between visits
async function vectorTileUrl() {
  // The address changes weekly as the map data is refreshed.
  vectorUrl ??= fetch('https://tiles.openfreemap.org/planet')
    .then((r) => r.json())
    .then((j) => j.tiles[0])
    .catch((e) => {
      vectorUrl = null;
      throw e;
    });
  return vectorUrl;
}

async function get(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (e) {
      if (attempt >= 1) throw e;
    }
  }
}

async function loadHeights(z, x, y, cells) {
  const blob = await (await get(`${TERRAIN}/${z}/${x}/${y}.png`)).blob();
  const image = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const ctx = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, 256, 256);
  const side = cells + 1;
  const out = new Float32Array(side * side);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const px = Math.min(255, Math.round((i / cells) * 256));
      const py = Math.min(255, Math.round((j / cells) * 256));
      const k = (py * 256 + px) * 4;
      const metres = data[k] * 256 + data[k + 1] + data[k + 2] / 256 - 32768;
      out[j * side + i] = Math.max(0, metres) / METRES; // the sea bed is hidden under the sea
    }
  }
  return out;
}

// Height at a point, on exactly the same triangles that are drawn.
function heightOn(heights, cells, size, x, z) {
  const u = Math.min(cells - 1e-4, Math.max(0, (x / size) * cells));
  const v = Math.min(cells - 1e-4, Math.max(0, (z / size) * cells));
  const i = Math.floor(u);
  const j = Math.floor(v);
  const fu = u - i;
  const fv = v - j;
  const k = j * (cells + 1) + i;
  const b = heights[k + 1];
  const c = heights[k + cells + 1];
  if (fu + fv < 1) return heights[k] + (b - heights[k]) * fu + (c - heights[k]) * fv;
  const d = heights[k + cells + 2];
  return d + (c - d) * (1 - fu) + (b - d) * (1 - fv);
}

// Full width of the driving surface, and drawing order where streets cross.
const ROADS = {
  motorway: [1.15, 6], trunk: [1.15, 5], primary: [1.2, 4], secondary: [1.1, 3], tertiary: [0.95, 2], minor: [0.75, 1], service: [0.4, 0],
};
const PAVEMENT = 0.26;

// Streets as ribbons lying on the ground, plus their centre lines for driving and the radar.
function buildRoads(layers, size, heights, cells, mask) {
  const layer = layers.transportation;
  const lines = [];
  const degree = new Map();
  for (let f = 0; f < (layer?.length ?? 0); f++) {
    const feature = layer.feature(f);
    const { class: kind, brunnel, oneway } = feature.properties;
    if (feature.type !== 2 || !ROADS[kind] || brunnel === 'tunnel') continue;
    for (let line of feature.loadGeometry()) {
      line = line.filter((p, i) => i === 0 || p.x !== line[i - 1].x || p.y !== line[i - 1].y);
      if (line.length < 2) continue;
      if (oneway === -1) line.reverse();
      lines.push({ line, kind, oneway: oneway === 1 || oneway === -1, scale: size / feature.extent });
      line.forEach((p, i) => {
        const key = p.x * 65536 + p.y;
        degree.set(key, (degree.get(key) ?? 0) + (i === 0 || i === line.length - 1 ? 1 : 2));
      });
    }
  }

  const position = [];
  const street = []; // metres-like across, along, half width, distance to the next junction
  const type = []; // 0 pavement, 1 two-way, 2 one-way, 3 no markings
  const index = [];
  const points = [];
  const roads = []; // start, count, half width, one-way, rank
  const ribbon = (path, half, lift, kind) => {
    const first = position.length / 3;
    path.forEach((p, i) => {
      for (const s of [-1, 1]) {
        const x = p.x + p.nx * half * s;
        const z = p.z + p.nz * half * s;
        position.push(x, heightOn(heights, cells, size, x, z) + lift, z);
        street.push(half * s, p.along, half, p.junction);
        type.push(kind);
      }
      if (i) {
        const a = first + i * 2 - 2;
        index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    });
  };
  const disc = (p, r, lift, kind) => {
    const first = position.length / 3;
    for (let i = 0; i < 10; i++) {
      const x = p.x + Math.cos((i / 10) * 2 * Math.PI) * r;
      const z = p.z + Math.sin((i / 10) * 2 * Math.PI) * r;
      position.push(x, heightOn(heights, cells, size, x, z) + lift, z);
      street.push(0, p.along, r, 0);
      type.push(kind);
      if (i > 1) index.push(first, first + i, first + i - 1);
    }
  };

  for (const { line, kind, oneway, scale } of lines) {
    const [width, rank] = ROADS[kind];
    const half = (width * (oneway && rank > 0 && rank < 5 ? 0.85 : 1)) / 2;
    const corners = line.map((p) => ({ x: p.x * scale, z: p.y * scale, junction: degree.get(p.x * 65536 + p.y) > 2 }));
    roads.push(points.length / 2, corners.length, half, oneway ? 1 : 0, rank);
    for (const p of corners) points.push(p.x, p.z);

    // Short pieces, so the street follows every bend of the ground.
    const path = [];
    let along = 0;
    corners.forEach((p, i) => {
      const before = corners[i - 1] ?? p;
      const after = corners[i + 1] ?? p;
      const inLength = Math.hypot(p.x - before.x, p.z - before.z) || 1;
      const outLength = Math.hypot(after.x - p.x, after.z - p.z) || 1;
      const a = [-(p.z - before.z) / inLength, (p.x - before.x) / inLength];
      const b = [-(after.z - p.z) / outLength, (after.x - p.x) / outLength];
      let nx = a[0] + b[0];
      let nz = a[1] + b[1];
      const l = Math.hypot(nx, nz) || 1;
      nx /= l;
      nz /= l;
      const one = i ? a : b;
      const stretch = 1 / Math.max(0.5, nx * one[0] + nz * one[1]);
      if (i) along += inLength;
      path.push({ x: p.x, z: p.z, nx: nx * stretch, nz: nz * stretch, along, junction: p.junction ? 0 : 99 });
      if (i < corners.length - 1) {
        const n = Math.ceil(outLength / 1.4);
        for (let k = 1; k < n; k++) {
          const t = k / n;
          path.push({ x: p.x + (after.x - p.x) * t, z: p.z + (after.z - p.z) * t, nx: b[0], nz: b[1], along: along + outLength * t, junction: 99 });
        }
      }
    });
    for (let i = 1; i < path.length; i++) path[i].junction = Math.min(path[i].junction, path[i - 1].junction + path[i].along - path[i - 1].along);
    for (let i = path.length - 2; i >= 0; i--) path[i].junction = Math.min(path[i].junction, path[i + 1].junction + path[i + 1].along - path[i].along);

    const lift = 0.024 + rank * 0.003;
    if (rank > 0 && rank < 5) ribbon(path, half + PAVEMENT, 0.012, 0);
    ribbon(path, half, lift, rank === 0 ? 3 : oneway ? 2 : 1);
    for (const end of [path[0], path[path.length - 1]]) disc(end, half, lift, 3);

    const cell = size / MASK_GRID;
    const reach = half * 0.9;
    for (const p of path) {
      for (let ring = 0; ring < 1.4; ring += cell) {
        // Steps along the gap to the next point, so the mask has no holes.
        const cx = p.x - p.nz * ring;
        const cz = p.z + p.nx * ring;
        for (let s = -reach; s <= reach; s += cell * 0.8) {
          const i = Math.floor((cx + p.nx * s) / cell);
          const j = Math.floor((cz + p.nz * s) / cell);
          if (i >= 0 && j >= 0 && i < MASK_GRID && j < MASK_GRID) mask[j * MASK_GRID + i] = 2;
        }
      }
    }
  }

  const names = [];
  const named = layers.transportation_name;
  for (let f = 0; f < (named?.length ?? 0); f++) {
    const feature = named.feature(f);
    const { name, 'name:latin': latin } = feature.properties;
    if (feature.type !== 2 || !(latin ?? name)) continue;
    for (const line of feature.loadGeometry()) {
      names.push({ name: latin ?? name, points: line.flatMap((p) => [(p.x * size) / feature.extent, (p.y * size) / feature.extent]) });
    }
  }
  return {
    position: new Float32Array(position),
    street: new Float32Array(street),
    type: new Float32Array(type),
    index: new Uint32Array(index),
    points: new Float32Array(points),
    roads: new Float32Array(roads),
    names,
  };
}

const linear = (v) => Math.pow(v / 255, 2.2);

// Made-up paint for places known for pastel buildings, used where the map gives no colour.
const PASTELS = [0xf6c9c4, 0xf9e3b4, 0xbfe3d8, 0xf3ede0, 0xc4dcf0, 0xf7d3e0, 0xffd9b8, 0xe9e6f5];

function colourOf(hex, height, seed, pastel) {
  const plain = pastel && height < 60 ? PASTELS[Math.abs(seed) % PASTELS.length] : 0xc4b9a7;
  const n = /^#[0-9a-f]{6}$/i.test(hex ?? '') ? parseInt(hex.slice(1), 16) : plain;
  let r = linear(n >> 16);
  let g = linear((n >> 8) & 255);
  let b = linear(n & 255);
  const glass = Math.min(0.55, Math.max(0, (height - 50) / 250)); // towers look more like glass
  r += (0.3 - r) * glass;
  g += (0.38 - g) * glass;
  b += (0.48 - b) * glass;
  const shade = 0.72 + (((seed * 9301 + 49297) % 233280) / 233280) * 0.32;
  return [r, g, b].map((v) => Math.round(Math.min(1, v * shade) * 255));
}

// Visits every grid cell whose centre is inside the polygon (holes excluded).
function fill(rings, scale, grid, visit) {
  let top = Infinity;
  let bottom = -Infinity;
  for (const p of rings[0]) {
    top = Math.min(top, p.y * scale);
    bottom = Math.max(bottom, p.y * scale);
  }
  for (let row = Math.max(0, Math.floor(top)); row <= Math.min(grid - 1, Math.ceil(bottom)); row++) {
    const y = row + 0.5;
    const cuts = [];
    for (const ring of rings) {
      for (let i = 0; i < ring.length - 1; i++) {
        const ay = ring[i].y * scale;
        const by = ring[i + 1].y * scale;
        if (ay > y === by > y) continue;
        cuts.push(ring[i].x * scale + ((y - ay) / (by - ay)) * (ring[i + 1].x - ring[i].x) * scale);
      }
    }
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2) {
      for (let col = Math.max(0, Math.round(cuts[k])); col < Math.min(grid, Math.round(cuts[k + 1])); col++) visit(row * grid + col);
    }
  }
}

function isInside(ring, x, y) {
  let inside = false;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i];
    const b = ring[i + 1];
    if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)) inside = !inside;
  }
  return inside;
}

function buildBuildings(layer, size, heights, cells, onlyTall, pastel, mask) {
  const position = [];
  const facade = []; // distance along the wall, height above the ground, distance below the top
  const colour = [];
  const index = [];
  const roofs = new Float32Array(ROOF_GRID * ROOF_GRID).fill(-1e6);
  const side = cells + 1;
  for (let f = 0; f < (layer?.length ?? 0); f++) {
    const feature = layer.feature(f);
    const { render_height: tall = 5, render_min_height: low = 0, colour: hex, hide_3d: hidden } = feature.properties;
    if (hidden || (onlyTall && tall < 45)) continue;
    const scale = size / feature.extent;
    for (const rings of classifyRings(feature.loadGeometry())) {
      const outer = rings[0];
      if (!outer || outer.length < 4) continue;
      let cx = 0;
      let cy = 0;
      let area = 0;
      for (let i = 0; i < outer.length - 1; i++) {
        cx += outer[i].x;
        cy += outer[i].y;
        area += outer[i].x * outer[i + 1].y - outer[i + 1].x * outer[i].y;
      }
      cx /= outer.length - 1;
      cy /= outer.length - 1;
      // Buildings on a border appear in both tiles; keep the one holding the centre.
      if (cx < 0 || cy < 0 || cx >= feature.extent || cy >= feature.extent) continue;
      const squareMetres = (Math.abs(area) / 2) * scale * scale * METRES * METRES;
      if (squareMetres < 25 && tall < 8) continue;

      const gi = Math.min(cells, Math.round((cx / feature.extent) * cells));
      const gj = Math.min(cells, Math.round((cy / feature.extent) * cells));
      const ground = heights[gj * side + gi];
      const top = ground + tall / METRES;
      const base = low > 0 ? ground + low / METRES : ground - 1.5;
      const rgb = colourOf(hex, tall, Math.round(cx * 7 + cy * 13), pastel);

      // A random number per building; towers get the highest, which means glass walls.
      const luck = Math.abs(Math.sin(cx * 12.9898 + cy * 78.233) * 43758.5453) % 1;
      const style = Math.round(tall > 55 && luck > 0.3 ? 236 + luck * 19 : 8 + luck * 205);

      const flat = [];
      const holes = [];
      const roofVertex = [];
      rings.forEach((ring, r) => {
        if (r > 0) holes.push(flat.length / 2);
        let along = 0;
        const first = position.length / 3;
        ring.forEach((p, i) => {
          const px = p.x * scale;
          const pz = p.y * scale;
          if (i > 0) along += Math.hypot(px - ring[i - 1].x * scale, pz - ring[i - 1].y * scale);
          position.push(px, top, pz, px, base, pz);
          facade.push(along, top - ground, 0, along, base - ground, top - base);
          colour.push(...rgb, style, ...rgb, style);
          if (i < ring.length - 1) {
            flat.push(px, pz);
            roofVertex.push(first + i * 2);
            const a = first + i * 2;
            index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
          }
        });
      });
      for (const i of earcut(flat, holes)) index.push(roofVertex[i]);
      // Machine rooms and air conditioners on larger roofs.
      if (!onlyTall && squareMetres > 320 && tall > 6) {
        const wide = Math.sqrt(squareMetres) / METRES;
        for (let n = 0; n < (squareMetres > 1200 ? 2 : 1); n++) {
          const turn = luck * 6.28 + n * 2.4;
          const x = cx * scale + Math.cos(turn) * wide * 0.2;
          const z = cy * scale + Math.sin(turn) * wide * 0.2;
          if (!isInside(outer, x / scale, z / scale)) continue;
          const w = Math.min(0.5, wide * (n ? 0.06 : 0.12));
          const h = n ? 0.13 : 0.28;
          const first = position.length / 3;
          for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            position.push(x + sx * w, top + h, z + sz * w, x + sx * w, top - 0.02, z + sz * w);
            facade.push(0, -1, 1, 0, -1, 1);
            for (let k = 0; k < 2; k++) colour.push(...rgb.map((v) => Math.round(v * 0.6 + 50)), 20);
          }
          for (let k = 0; k < 4; k++) {
            const a = first + k * 2;
            const b = first + ((k + 1) % 4) * 2;
            index.push(a, b, a + 1, a + 1, b, b + 1);
          }
          index.push(first, first + 4, first + 2, first, first + 6, first + 4);
        }
      }
      fill(rings, ROOF_GRID / feature.extent, ROOF_GRID, (i) => (roofs[i] = Math.max(roofs[i], top)));
      if (low < 3) fill(rings, MASK_GRID / feature.extent, MASK_GRID, (i) => (mask[i] = 1));
    }
  }
  return {
    position: new Float32Array(position),
    facade: new Float32Array(facade),
    colour: new Uint8Array(colour),
    index: new Uint32Array(index),
    roofs,
  };
}

function waterMask(layer) {
  const mask = new Uint8Array(WATER_GRID * WATER_GRID);
  for (let f = 0; f < (layer?.length ?? 0); f++) {
    const feature = layer.feature(f);
    if (feature.type !== 3) continue;
    for (const rings of classifyRings(feature.loadGeometry())) {
      fill(rings, WATER_GRID / feature.extent, WATER_GRID, (i) => (mask[i] = 1));
    }
  }
  return mask;
}

// A few tiles at a time, in the order asked for, so the nearest appear first. The ground
// of every tile comes before the slow work of buildings, except for the nearest few.
const queue = []; // tiles waiting for their ground
const later = []; // tiles waiting for their buildings
let begun = 0;
let running = 0;
self.onmessage = ({ data }) => {
  if (data.tileUrl) {
    vectorUrl = Promise.resolve(data.tileUrl);
    return;
  }
  queue.push(data);
  next();
};

function next() {
  if (running >= 5 || !(queue.length || later.length)) return;
  running++;
  const buildingsFirst = later.length && (!queue.length || begun < 2);
  if (buildingsFirst) begun++;
  const job = buildingsFirst ? later.shift() : queue.shift();
  (buildingsFirst ? build(job) : ground(job)).finally(() => {
    running--;
    next();
  });
  next();
}

async function ground(tile) {
  const { id, z, x, y, cells, detail } = tile;
  let heights;
  try {
    heights = await loadHeights(z, x, y, cells);
  } catch (e) {
    self.postMessage({ id, error: String(e) });
    return;
  }
  // Send the ground at once; the buildings take longer.
  self.postMessage({ id, heights });
  if (detail) later.push({ ...tile, heights });
}

async function build({ id, z, x, y, size, cells, detail, pastel, heights }) {
  try {
    const address = (base) => base.replace('{z}', z).replace('{x}', x).replace('{y}', y);
    let res;
    try {
      res = await get(address(await vectorTileUrl()));
    } catch {
      vectorUrl = null; // the remembered address may be out of date: ask for the new one
      res = await get(address(await vectorTileUrl()));
    }
    const buffer = await res.arrayBuffer();
    const { layers } = new VectorTile(new PbfReader(new Uint8Array(buffer)));
    const mask = detail === 'all' ? new Uint8Array(MASK_GRID * MASK_GRID) : new Uint8Array(0);
    const buildings = buildBuildings(layers.building, size, heights, cells, detail === 'tall', pastel, mask);
    const roads = detail === 'all' ? buildRoads(layers, size, heights, cells, mask) : null;
    const water = waterMask(layers.water);
    self.postMessage({ id, detail, buildings, water, roads, mask }, [
      mask.buffer,
      ...(roads ? [roads.position.buffer, roads.street.buffer, roads.type.buffer, roads.index.buffer, roads.points.buffer, roads.roads.buffer] : []),
      buildings.position.buffer, buildings.facade.buffer, buildings.colour.buffer, buildings.index.buffer,
      buildings.roofs.buffer, water.buffer,
    ]);
  } catch (e) {
    self.postMessage({ id, detail, buildingError: String(e) });
  }
}
