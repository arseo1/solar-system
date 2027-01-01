// Low-poly worlds to fly over. One tile of terrain is generated per planet and
// repeated seamlessly around the ship, so the ground never ends.
import * as THREE from 'three';

const TILE = 1400;
const N = 180; // grid cells per tile side
const CELL = TILE / N;
export const CEILING = 260; // climb above this to return to space

const c = (hex) => new THREE.Color(hex);

// `facts` is shown on arrival. `sea: true` puts water at height 0.
export const SURFACES = {
  earth: {
    seed: 5, sea: true, trees: true, clouds: true,
    zenith: '#2f6fc4', horizon: '#b9d8ee', fog: [250, 1250], sun: 2.5, ambient: 0.9,
    facts: 'Oceans cover 71% of Earth. Average temperature 15 °C.',
  },
  mars: {
    seed: 8, rocks: '#7c3a22', craters: 16,
    zenith: '#a9764f', horizon: '#dcae84', fog: [200, 1150], sun: 2.1, ambient: 0.8,
    facts: 'Dry desert and craters. Gravity is 38% of Earth’s, average temperature −63 °C.',
  },
  venus: {
    seed: 13, rocks: '#5a4630',
    zenith: '#c98f3c', horizon: '#e0b567', fog: [60, 620], sun: 1.5, ambient: 1.1,
    facts: 'Volcanic plains under crushing air, 92 times Earth’s pressure, at 465 °C.',
  },
  mercury: {
    seed: 17, rocks: '#5d5753', craters: 60,
    zenith: '#000000', horizon: '#050506', fog: [500, 1380], sun: 3, ambient: 0.25,
    facts: 'No air, so the sky is black by day. From 430 °C in sunlight to −180 °C at night.',
  },
  moon: {
    seed: 23, rocks: '#6f6f72', craters: 48,
    zenith: '#000000', horizon: '#050506', fog: [500, 1380], sun: 2.7, ambient: 0.25,
    facts: 'No air and one sixth of Earth’s gravity. It orbits Earth at 1.02 km/s.',
  },
  jupiter: {
    seed: 31, gas: true,
    zenith: '#8a5a3a', horizon: '#e2bd92', fog: [120, 1000], sun: 1.6, ambient: 1.3,
    facts: 'You are above its clouds. There is no ground below, only gas that grows thicker and hotter.',
  },
  saturn: {
    seed: 37, gas: true,
    zenith: '#a98a4e', horizon: '#ecd9a6', fog: [120, 1000], sun: 1.6, ambient: 1.3,
    facts: 'You are above its clouds, in winds of up to 1,800 km/h. There is no ground below.',
  },
  uranus: {
    seed: 41, gas: true,
    zenith: '#4fa3b0', horizon: '#bdeaec', fog: [120, 1000], sun: 1.6, ambient: 1.3,
    facts: 'You are above its clouds, in the coldest air of any planet: −224 °C. There is no ground below.',
  },
  neptune: {
    seed: 43, gas: true,
    zenith: '#142a7c', horizon: '#5f86e8', fog: [120, 1000], sun: 1.6, ambient: 1.3,
    facts: 'You are above its clouds, in the fastest winds of any planet: about 2,000 km/h. There is no ground below.',
  },
};

// Cloud colours of the giant planets, which have no ground.
const CLOUDS = {
  jupiter: ['#e8d3b0', '#b9794a', '#d9a878', '#f3e8d4'],
  saturn: ['#ead9a8', '#cdb070', '#e0c98e', '#f5ebc8'],
  uranus: ['#a8e2e6', '#8fd0d8', '#9cdade', '#c4f0f0'],
  neptune: ['#3f63d8', '#2a47b4', '#5b82ee', '#a9c0ff'],
};

function random(seed) {
  let a = seed * 7919;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fractal noise over u, v in 0..1 that repeats exactly at the edges.
function tilingNoise(seed) {
  const hash = (x, y) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x, y, period) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const i1 = (i + 1) % period;
    const j1 = (j + 1) % period;
    const top = hash(i % period, j % period) * (1 - u) + hash(i1, j % period) * u;
    const low = hash(i % period, j1) * (1 - u) + hash(i1, j1) * u;
    return top * (1 - v) + low * v;
  };
  return (u, v, freq, octaves) => {
    let sum = 0;
    let amp = 1;
    let total = 0;
    for (let o = 0; o < octaves; o++) {
      sum += amp * noise(u * freq, v * freq, freq);
      total += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / total;
  };
}

const wrapIndex = (i) => ((i % N) + N) % N;

function buildHeights(id, spec) {
  const n = tilingNoise(spec.seed);
  const r = random(spec.seed);
  const heights = new Float32Array(N * N);
  const craters = Array.from({ length: spec.craters ?? 0 }, () => ({
    x: r() * TILE, z: r() * TILE, size: 20 + r() * r() * 130,
  }));
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const u = i / N;
      const v = j / N;
      const base = n(u, v, 4, 6);
      const ridge = 1 - Math.abs(2 * n(u + 0.37, v + 0.61, 8, 4) - 1);
      let h;
      if (id === 'earth') {
        h = (base - 0.49) * 170 + Math.max(0, base - 0.52) * ridge * ridge * 560;
        h = Math.max(h, -18);
      } else if (id === 'mars') {
        h = 30 + (base - 0.5) * 110;
        h = h * 0.5 + Math.round(h / 12) * 6; // stepped mesas
      } else if (id === 'venus') {
        h = 24 + (base - 0.5) * 90 + Math.pow(ridge, 6) * 34;
      } else if (spec.gas) {
        h = 30 + (base - 0.5) * 95 + Math.pow(ridge, 3) * 16; // billowing cloud tops
      } else {
        h = 24 + (base - 0.5) * 46;
      }
      for (const k of craters) {
        let dx = Math.abs(i * CELL - k.x);
        let dz = Math.abs(j * CELL - k.z);
        dx = Math.min(dx, TILE - dx);
        dz = Math.min(dz, TILE - dz);
        const d = Math.hypot(dx, dz) / k.size;
        const depth = k.size * 0.2;
        if (d < 1) h += depth * (d * d * 1.25 - 1);
        else if (d < 1.6) h += depth * 0.25 * ((1.6 - d) / 0.6) ** 2;
      }
      heights[j * N + i] = h;
    }
  }
  return heights;
}

function groundColor(id, h, slope, tint, out) {
  if (CLOUDS[id]) {
    const [light, dark, mid, top] = CLOUDS[id];
    out.set(tint > 0.5 ? light : mid).lerp(c(dark), THREE.MathUtils.clamp((34 - h) / 34, 0, 0.85));
    return out.lerp(c(top), THREE.MathUtils.clamp((h - 44) / 30, 0, 0.8));
  }
  if (id === 'earth') {
    if (h < 2.2) out.set('#d8c48d'); // beach and sea bed
    else if (h > 78 - tint * 16) out.set('#eef3f8'); // snow
    else if (slope > 0.75 || h > 56) out.set('#7b7266'); // rock
    else if (tint > 0.56) out.set('#a8a65a'); // dry grass
    else out.set(h > 24 ? '#2f6b34' : '#4b8c3c');
  } else if (id === 'mars') out.set(slope > 0.6 ? '#7d3319' : tint > 0.52 ? '#c9683a' : '#a94f2a');
  else if (id === 'venus') out.set(slope > 0.5 ? '#6b4a24' : tint > 0.5 ? '#b98843' : '#946629');
  else if (id === 'mercury') out.set(tint > 0.5 ? '#8f8780' : '#6e6762');
  else out.set(tint > 0.5 ? '#a9a9ac' : '#838387');
  return out.multiplyScalar(0.9 + tint * 0.2);
}

const waterShader = {
  vertexShader: /* glsl */ `
    varying vec3 vWorld;
    varying float vDepth;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      vec4 mv = viewMatrix * w;
      vDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform vec3 uSky;
    uniform vec3 uHorizon;
    uniform vec3 uSun;
    uniform vec2 uFog;
    varying vec3 vWorld;
    varying float vDepth;
    void main() {
      vec2 p = vWorld.xz;
      float calm = 1.0 / (1.0 + vDepth * 0.012);
      vec2 s = vec2(0.0);
      s += vec2(0.8, 0.6) * cos(dot(p, vec2(0.8, 0.6)) * 0.35 + uTime * 1.1);
      s += vec2(-0.5, 0.86) * cos(dot(p, vec2(-0.5, 0.86)) * 0.61 + uTime * 1.5);
      s += vec2(0.95, -0.3) * cos(dot(p, vec2(0.95, -0.3)) * 1.3 + uTime * 2.1) * 0.7;
      vec3 n = normalize(vec3(-s.x * 0.09 * calm, 1.0, -s.y * 0.09 * calm));
      vec3 view = normalize(cameraPosition - vWorld);
      float fresnel = pow(1.0 - max(dot(n, view), 0.0), 4.0);
      vec3 col = mix(vec3(0.008, 0.09, 0.19), mix(uHorizon, uSky, 0.5), 0.08 + fresnel * 0.7);
      float glint = pow(max(dot(reflect(-view, n), uSun), 0.0), 180.0);
      col += vec3(1.3, 1.15, 0.85) * glint;
      col = mix(col, uHorizon, smoothstep(uFog.x, uFog.y, vDepth));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// Sky, light and fog, shared by the invented surfaces and the real cities.
export class World {
  constructor(spec) {
    this.spec = spec;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(spec.horizon, ...spec.fog);
    this.sunDir = new THREE.Vector3(0.5, 0.55, -0.65).normalize();

    this.sun = new THREE.DirectionalLight(0xfff2dd, spec.sun);
    this.sun.position.copy(this.sunDir);
    this.hemi = new THREE.HemisphereLight(c(spec.zenith).lerp(c('#ffffff'), 0.5), c('#6b5d4c'), spec.ambient);
    this.scene.add(this.sun, this.hemi);

    this.buildSky();
  }

  buildSky() {
    const { spec } = this;
    this.sky = new THREE.Group();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(3000, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: {
          uZenith: { value: c(spec.zenith) },
          uHorizon: { value: c(spec.horizon) },
          uSun: { value: this.sunDir },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uZenith;
          uniform vec3 uHorizon;
          uniform vec3 uSun;
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            vec3 col = mix(uHorizon, uZenith, pow(max(d.y, 0.0), 0.55));
            float s = max(dot(d, uSun), 0.0);
            col += vec3(1.0, 0.8, 0.5) * (pow(s, 90.0) * 0.35 + smoothstep(0.9992, 0.9996, s) * 2.5);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        side: THREE.BackSide,
        depthWrite: false,
      })
    );
    dome.renderOrder = -2;
    this.dome = dome;
    this.sky.add(dome);
    if (c(spec.zenith).getHex() === 0) {
      const v = new THREE.Vector3();
      const points = Array.from({ length: 2500 }, () => v.randomDirection().multiplyScalar(2800).clone());
      const stars = new THREE.Points(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.PointsMaterial({ size: 1.5, sizeAttenuation: false, fog: false, color: 0xdde6ff, depthWrite: false })
      );
      stars.renderOrder = -1;
      this.sky.add(stars);
    }
    this.sky.traverse((o) => (o.frustumCulled = false));
    this.scene.add(this.sky);
  }
}

export class Surface extends World {
  constructor(id) {
    const spec = SURFACES[id];
    super(spec);
    this.id = id;
    this.heights = buildHeights(id, spec);
    this.buildTiles();
    if (spec.sea) this.buildWater();
  }

  buildTiles() {
    const { heights, id, spec } = this;
    const at = (i, j) => heights[wrapIndex(j) * N + wrapIndex(i)];
    const tintNoise = tilingNoise(spec.seed + 50);
    const side = N + 1;
    const pos = new Float32Array(side * side * 3);
    const col = new Float32Array(side * side * 3);
    const index = [];
    const color = new THREE.Color();
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const k = (j * side + i) * 3;
        const h = at(i, j);
        pos.set([i * CELL, h, j * CELL], k);
        const slope = Math.hypot(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1)) / (2 * CELL);
        groundColor(id, h, slope, tintNoise((i % N) / N, (j % N) / N, 12, 4), color).toArray(col, k);
        if (i < N && j < N) {
          const a = j * side + i;
          index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const ground = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: !spec.gas, roughness: 1 });

    const layers = this.buildScatter();
    this.tiles = [];
    for (let z = -1; z <= 1; z++) {
      for (let x = -1; x <= 1; x++) {
        const group = new THREE.Group();
        group.add(new THREE.Mesh(geo, ground));
        for (const l of layers) {
          // Every tile shares the same instance data.
          const mesh = new THREE.InstancedMesh(l.geo, l.mat, l.matrices.count);
          mesh.instanceMatrix = l.matrices;
          group.add(mesh);
        }
        this.scene.add(group);
        this.tiles.push({ group, x, z });
      }
    }
  }

  buildScatter() {
    const { spec } = this;
    const r = random(spec.seed + 99);
    const o = new THREE.Object3D();
    const layers = [];
    const scatter = (geo, mat, count, place) => {
      const array = [];
      for (let tries = 0; array.length < count * 16 && tries < count * 12; tries++) {
        o.rotation.set(0, r() * 6.28, 0);
        if (!place(r() * TILE, r() * TILE)) continue;
        o.updateMatrix();
        array.push(...o.matrix.elements);
      }
      const matrices = new THREE.InstancedBufferAttribute(new Float32Array(array), 16);
      layers.push({ geo, mat, matrices });
    };
    const flat = (color) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1 });

    if (spec.trees) {
      scatter(new THREE.ConeGeometry(1, 2.6, 5).translate(0, 1.5, 0), flat('#245c2c'), 1500, (x, z) => {
        const h = this.groundAt(x, z);
        if (h < 4 || h > 48) return false;
        const s = 1.6 + r() * 1.8;
        o.position.set(x, h - 0.4, z);
        o.scale.set(s, s * (1 + r() * 0.5), s);
        return true;
      });
    }
    if (spec.rocks) {
      scatter(new THREE.IcosahedronGeometry(1, 0), flat(spec.rocks), 800, (x, z) => {
        const s = 0.5 + r() * r() * 5;
        o.position.set(x, this.groundAt(x, z), z);
        o.scale.set(s, s * (0.5 + r() * 0.5), s);
        return true;
      });
    }
    if (spec.clouds) {
      let left = 0;
      let cx = 0;
      let cz = 0;
      let cy = 0;
      scatter(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#8c9bb0', flatShading: true, roughness: 1 }), 170, (x, z) => {
        if (left-- <= 0) {
          left = 4;
          cx = x;
          cz = z;
          cy = 125 + r() * 45;
        }
        o.position.set(cx + (r() - 0.5) * 46, cy + (r() - 0.5) * 5, cz + (r() - 0.5) * 26);
        o.scale.set(13 + r() * 14, 4 + r() * 5, 10 + r() * 9);
        return true;
      });
    }
    return layers;
  }

  buildWater() {
    const { spec } = this;
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(TILE * 3, TILE * 3).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        ...waterShader,
        uniforms: {
          uTime: { value: 0 },
          uSky: { value: c(spec.zenith) },
          uHorizon: { value: c(spec.horizon) },
          uSun: { value: this.sunDir },
          uFog: { value: new THREE.Vector2(...spec.fog) },
        },
      })
    );
    this.scene.add(this.water);
  }

  // Height of the solid ground (the sea bed, where there is water).
  groundAt(x, z) {
    const fx = x / CELL;
    const fz = z / CELL;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const at = (a, b) => this.heights[wrapIndex(b) * N + wrapIndex(a)];
    return (
      (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
    );
  }

  isWater(x, z) {
    return Boolean(this.spec.sea) && this.groundAt(x, z) < 0;
  }

  // The lowest height the ship can be at: land or the water surface.
  floorAt(x, z) {
    const h = this.groundAt(x, z);
    return this.spec.sea ? Math.max(h, 0) : h;
  }

  update(time, position, camera) {
    const tx = Math.floor(position.x / TILE);
    const tz = Math.floor(position.z / TILE);
    for (const t of this.tiles) t.group.position.set((tx + t.x) * TILE, 0, (tz + t.z) * TILE);
    this.sky.position.copy(camera.position);
    if (this.water) {
      this.water.position.set(position.x, 0, position.z);
      this.water.material.uniforms.uTime.value = time;
    }
  }
}
