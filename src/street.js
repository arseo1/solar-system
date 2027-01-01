// Life at street level in a real city: a car to drive, walking, traffic, people,
// trees, street lamps and a radar. 1 unit = 10 metres. Models face -Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Law } from './law.js';
import { softDot } from './textures.js';

const CARS = 26;
const PEOPLE = 40;
const TREES = 420;
const LAMPS = 260;
const PARKED = 70;
const SHADOW_REACH = 34;
const SIGHT = 62; // traffic and people live within this distance
const PLANT_REACH = 75;
const TOP_SPEED = 6.4; // 230 km/h
const ROAD_LIFT = 0.036;
const NEAR = 0.04; // the camera comes much closer here than in space
const PAINTS = ['#ff4f9a', '#19c5d8', '#ffd23f', '#f4f4f0', '#e2362e', '#2d3a8c', '#8a5bd6', '#20242c', '#ff8a3c', '#9fb7bd'];
const SHIRTS = ['#ff6f91', '#ffd166', '#06b6a4', '#f7f7f2', '#4361ee', '#ef476f', '#8ac926', '#2b2d42', '#ffa94d'];
const UP = new THREE.Vector3(0, 1, 0);

const clamp = THREE.MathUtils.clamp;
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const turnTo = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
const yawOf = (x, z) => Math.atan2(-x, -z);

// Gives a shape one flat colour, ready for merging with others.
function paint(geometry, colour, extra = {}) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const c = new THREE.Color(colour);
  const colours = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colours, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  for (const [name, value] of Object.entries(extra)) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n).fill(value), 1));
  return g;
}

// Cross-sections from nose to tail: [z, half width, floor, waist, roof, half width of roof].
// Where the roof is no higher than the waist there is no cabin.
const SECTIONS = [
  [-0.228, 0.066, 0.04, 0.056, 0.058, 0.05], [-0.22, 0.079, 0.03, 0.064, 0.068, 0.06], [-0.19, 0.087, 0.026, 0.071, 0.077, 0.066],
  [-0.14, 0.09, 0.025, 0.077, 0.084, 0.068], [-0.085, 0.09, 0.024, 0.081, 0.089, 0.068], [-0.06, 0.09, 0.024, 0.083, 0.098, 0.067],
  [-0.01, 0.09, 0.024, 0.085, 0.127, 0.061], [0.02, 0.09, 0.024, 0.086, 0.133, 0.06], [0.07, 0.09, 0.024, 0.087, 0.133, 0.06],
  [0.105, 0.09, 0.024, 0.088, 0.126, 0.06], [0.16, 0.09, 0.025, 0.089, 0.096, 0.065], [0.2, 0.088, 0.028, 0.088, 0.093, 0.066],
  [0.222, 0.082, 0.033, 0.083, 0.088, 0.063], [0.229, 0.073, 0.044, 0.076, 0.079, 0.056],
];

// White parts take the paint colour of each car.
function carGeometry() {
  const ring = ([z, w, floor, waist, roof, rw]) => {
    const cabin = roof - waist > 0.012;
    const half = [
      [0, floor], [w * 0.86, floor], [w * 0.985, floor + 0.012], [w, waist * 0.68], [w * 0.97, waist],
      [cabin ? Math.max(rw + 0.012, w * 0.86) : w * 0.88, waist + 0.005], [rw, roof - 0.005], [rw * 0.8, roof], [0, roof + 0.002],
    ];
    return [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]);
  };
  const rings = SECTIONS.map(ring);
  const n = rings[0].length;
  const index = [];
  const shades = [];
  const white = [1, 1, 1];
  const glass = [0.008, 0.011, 0.015];
  const trim = [0.02, 0.02, 0.023];
  for (let s = 0; s + 1 < rings.length; s++) {
    const [a, b] = [SECTIONS[s], SECTIONS[s + 1]];
    const cabin = Math.min(a[4] - a[3], b[4] - b[3]) > 0.014;
    const steep = Math.abs(b[4] - a[4]) / (b[0] - a[0]) > 0.3 && Math.max(a[4] - a[3], b[4] - b[3]) > 0.014;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const k = Math.min(i, n - 1 - i); // the same number on both sides
      index.push(s * n + i, s * n + j, (s + 1) * n + i, s * n + j, (s + 1) * n + j, (s + 1) * n + i);
      const shade = (k === 5 && cabin) || (k >= 6 && steep) ? glass : k <= 1 ? trim : white;
      shades.push(shade, shade);
    }
  }
  for (const [s, flip] of [[0, false], [rings.length - 1, true]]) {
    for (let i = 1; i + 1 < n; i++) {
      index.push(s * n, s * n + (flip ? i : i + 1), s * n + (flip ? i + 1 : i));
      shades.push(white);
    }
  }
  const smooth = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(rings.flat(2), 3));
  smooth.setIndex(index);
  smooth.computeVertexNormals();
  const body = smooth.toNonIndexed();
  body.setAttribute('color', new THREE.Float32BufferAttribute(shades.flatMap((c) => [...c, ...c, ...c]), 3));

  const wheel = (x, z) => {
    const out = Math.sign(x);
    return [
      paint(new THREE.CylinderGeometry(0.041, 0.041, 0.004, 18).rotateZ(Math.PI / 2).translate(x + out * 0.0055, 0.036, z), '#050506'),
      paint(new THREE.CylinderGeometry(0.034, 0.034, 0.026, 18).rotateZ(Math.PI / 2).translate(x, 0.034, z), '#101012'),
      paint(new THREE.CylinderGeometry(0.022, 0.022, 0.0285, 5).rotateZ(Math.PI / 2).translate(x, 0.034, z), '#a4a8b0'),
    ];
  };
  const block = (w, h, l, x, y, z, colour) => paint(new THREE.BoxGeometry(w, h, l).translate(x, y, z), colour);
  return mergeGeometries([
    body,
    block(0.12, 0.014, 0.006, 0, 0.045, -0.226, '#08080a'),
    block(0.05, 0.013, 0.003, 0, 0.052, 0.2295, '#d8d8d2'), // number plate
    block(0.14, 0.01, 0.008, 0, 0.033, 0.222, '#0b0b0d'),
    block(0.024, 0.013, 0.014, -0.099, 0.094, -0.045, '#ffffff'),
    block(0.024, 0.013, 0.014, 0.099, 0.094, -0.045, '#ffffff'),
    block(0.0012, 0.04, 0.0015, 0.0905, 0.062, 0.045, '#151517'), // door lines
    block(0.0012, 0.04, 0.0015, -0.0905, 0.062, 0.045, '#151517'),
    ...wheel(-0.08, -0.14), ...wheel(0.08, -0.14), ...wheel(-0.08, 0.14), ...wheel(0.08, 0.14),
  ]);
}

function lightGeometry() {
  const lamp = (x, z, colour) => paint(new THREE.BoxGeometry(0.036, 0.011, 0.008).translate(x, z < 0 ? 0.059 : 0.07, z), colour);
  return mergeGeometries([lamp(-0.05, -0.225, '#fff4d6'), lamp(0.05, -0.225, '#fff4d6'), lamp(-0.052, 0.227, '#ff1a24'), lamp(0.052, 0.227, '#ff1a24')]);
}

// `limb` says how a part swings; `cloth` is 1 for the shirt, 0.5 for skin, 0 for the rest.
function personGeometry() {
  const part = (g, colour, limb, cloth) => paint(g, colour, { limb, cloth });
  return mergeGeometries([
    part(new THREE.CapsuleGeometry(0.019, 0.034, 3, 8).scale(1.15, 1, 0.75).translate(0, 0.118, 0), '#ffffff', 0, 1),
    part(new THREE.SphereGeometry(0.0125, 10, 8).scale(1, 1.15, 1).translate(0, 0.165, 0), '#ffffff', 0, 0.5),
    part(new THREE.SphereGeometry(0.0134, 10, 6, 0, Math.PI * 2, 0, 1.5).translate(0, 0.168, 0.0015), '#1c130d', 0, 0),
    part(new THREE.CapsuleGeometry(0.0085, 0.066, 2, 6).translate(-0.01, 0.046, 0), '#25324a', 1, 0),
    part(new THREE.CapsuleGeometry(0.0085, 0.066, 2, 6).translate(0.01, 0.046, 0), '#25324a', -1, 0),
    part(new THREE.BoxGeometry(0.013, 0.008, 0.027).translate(-0.01, 0.004, -0.005), '#f2f2f2', 1, 0),
    part(new THREE.BoxGeometry(0.013, 0.008, 0.027).translate(0.01, 0.004, -0.005), '#f2f2f2', -1, 0),
    part(new THREE.CapsuleGeometry(0.0062, 0.046, 2, 6).translate(-0.0275, 0.112, 0), '#ffffff', -2, 0.5),
    part(new THREE.CapsuleGeometry(0.0062, 0.046, 2, 6).translate(0.0275, 0.112, 0), '#ffffff', 2, 0.5),
  ]);
}

// Arms and legs swing in the vertex shader; `gait` is (phase, how far they swing).
function personMaterial() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float limb;\nattribute float cloth;\nattribute vec2 gait;')
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vec3 skin = mix(vec3(0.72, 0.42, 0.27), vec3(0.16, 0.075, 0.04), fract(gait.y * 1000.0));
        vColor.xyz = cloth > 0.75 ? instanceColor.xyz : cloth > 0.25 ? skin : color.xyz;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (limb != 0.0) {
          float pivot = abs(limb) > 1.5 ? 0.137 : 0.088;
          float swing = sin(gait.x) * sign(limb) * gait.y;
          float s = sin(swing);
          float c = cos(swing);
          vec2 q = vec2(transformed.y - pivot, transformed.z);
          transformed.y = pivot + q.x * c - q.y * s;
          transformed.z = q.x * s + q.y * c;
        }`
      );
  };
  return material;
}

function palmGeometry() {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const bend = (k) => 0.012 * k * k;
    parts.push(
      paint(new THREE.CylinderGeometry(0.02 - i * 0.002, 0.023 - i * 0.002, 0.21, 6).rotateZ(-0.03 * (i + 0.5)).translate(bend(i + 0.5), 0.1 + i * 0.2, 0), i % 2 ? '#8a7355' : '#7a6549')
    );
  }
  for (let f = 0; f < 11; f++) {
    const a = (f / 11) * Math.PI * 2;
    const droop = f % 2 ? 0.16 : 0.03;
    const at = (t, side) => {
      const r = t * 0.42;
      const y = 1.03 + Math.sin(t * 2.1) * (0.13 - droop * 0.4) - t * t * (0.16 + droop);
      const w = Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) * 0.05 * side;
      return [0.3 + Math.cos(a) * r - Math.sin(a) * w, y - Math.abs(w) * 0.5, Math.sin(a) * r + Math.cos(a) * w];
    };
    const points = [];
    for (let s = 0; s < 4; s++) {
      const [t0, t1] = [s / 4, (s + 1) / 4];
      for (const side of [-1, 1]) points.push(...at(t0, 0), ...at(t0, side), ...at(t1, side), ...at(t0, 0), ...at(t1, side), ...at(t1, 0));
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    g.computeVertexNormals();
    parts.push(paint(g, f % 2 ? '#3f7d3a' : '#56994a'));
  }
  return mergeGeometries(parts);
}

function treeGeometry() {
  const ball = (r, x, y, z, colour) => paint(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.85, 1).translate(x, y, z), colour);
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(0.016, 0.026, 0.4, 6).translate(0, 0.2, 0), '#5b4634'),
    ball(0.23, 0, 0.6, 0, '#4b7a3b'), ball(0.17, 0.15, 0.5, 0.06, '#3f6b33'), ball(0.16, -0.13, 0.52, -0.08, '#578a44'),
  ]);
}

// Faces -X, towards the street on its left.
function lampGeometry() {
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(0.006, 0.009, 0.8, 6).translate(0, 0.4, 0), '#4a4e57'),
    paint(new THREE.BoxGeometry(0.17, 0.008, 0.01).translate(-0.08, 0.8, 0), '#4a4e57'),
  ]);
}

function blobTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 6, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.9)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function beamTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  for (const x of [44, 84]) {
    const g = ctx.createRadialGradient(x, 104, 2, x + (x < 64 ? -8 : 8), 62, 62);
    g.addColorStop(0, 'rgba(255,240,205,0.75)');
    g.addColorStop(1, 'rgba(255,240,205,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

export class Street {
  // `ship` supplies the pressed keys and the zoom wheel.
  constructor(ship, sound, radar, canvas) {
    Object.assign(this, { ship, sound, radar });
    this.on = false;
    this.camPosition = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.v = new THREE.Vector3();
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.normal = new THREE.Vector3();
    this.orbit = { yaw: 0, pitch: 0, idle: 9 };
    this.aiming = false; // right button held
    this.trigger = false; // left button held with a weapon out
    this.aimed = 0; // 0 to 1: how far the camera has moved into the aiming position
    this.cursor = { x: 0, y: 0 }; // -1 to 1 across the screen
    this.canvas = canvas;
    let drag = false;
    let moved = 0;
    // Mouse events, because pointer events do not report a second button pressed during the first.
    canvas.addEventListener('mousedown', (e) => {
      if (!this.on) return;
      if (e.button === 2) this.aim();
      if (e.button !== 0) return;
      if (this.law.weapon) this.trigger = this.law.click = true;
      else drag = true;
      moved = 0;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.lower();
      if (e.button !== 0) return;
      if (drag && moved < 6 && this.on) this.law.click = true; // a click punches, a drag looks around
      drag = this.trigger = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.on) return;
      this.cursor.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.cursor.y = 1 - (e.clientY / window.innerHeight) * 2;
      if (!this.aiming && !drag) return;
      moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      const turn = this.aiming ? 0.0024 : 0.006;
      this.orbit.yaw -= e.movementX * turn;
      this.orbit.pitch = clamp(this.orbit.pitch + e.movementY * turn * 0.7, this.aiming ? -0.95 : -0.25, 1);
      this.orbit.idle = 0;
    });
    window.addEventListener('contextmenu', (e) => this.on && e.preventDefault());
    window.addEventListener('blur', () => {
      drag = this.trigger = false;
      this.lower();
    });
  }

  // Aims with the mouse. The pointer is locked, so it cannot run into the edge of the screen.
  aim() {
    if (!this.law.weapon) {
      this.law.message = 'You have no weapon out. Press 2, 3 or 4 to take one.';
      return;
    }
    this.aiming = true;
    this.orbit.pitch = this.driving ? -0.22 : -0.13; // about level
    this.canvas.requestPointerLock?.()?.catch?.(() => {}); // without the lock it still works
  }

  lower() {
    if (!this.aiming) return;
    this.aiming = false;
    this.orbit.pitch = Math.max(-0.1, this.orbit.pitch);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // Models are made on the first visit and reused in every city.
  build() {
    this.group = new THREE.Group();
    const instanced = (geometry, material, count) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };
    const plain = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true });
    const shiny = (this.shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.25, envMapIntensity: 1.1 }));
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.bulb = new THREE.MeshBasicMaterial();

    // Car 0 is the player's; person 0 is the player.
    this.carMesh = instanced(carGeometry(), shiny, CARS + 1);
    this.lightMesh = instanced(lightGeometry(), this.glow, CARS + 1);
    this.parkedMesh = instanced(this.carMesh.geometry, shiny, PARKED);
    this.blobMesh = instanced(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -10 }),
      CARS + PARKED + PEOPLE + 20
    );
    const person = personGeometry();
    this.gait = new THREE.InstancedBufferAttribute(new Float32Array((PEOPLE + 1) * 2), 2);
    person.setAttribute('gait', this.gait);
    this.peopleMesh = instanced(person, personMaterial(), PEOPLE + 1);
    this.palmMesh = instanced(palmGeometry(), plain, TREES);
    this.treeMesh = instanced(treeGeometry(), plain, TREES);
    this.lampMesh = instanced(lampGeometry(), plain, LAMPS);
    this.bulbMesh = instanced(new THREE.BoxGeometry(0.06, 0.006, 0.018).translate(-0.14, 0.794, 0), this.bulb, LAMPS);

    for (const mesh of [this.parkedMesh, this.palmMesh, this.treeMesh, this.lampMesh]) mesh.castShadow = true;
    for (const mesh of [this.carMesh, this.parkedMesh, this.peopleMesh, this.palmMesh, this.treeMesh, this.lampMesh]) mesh.receiveShadow = true;

    this.beam = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 2.2).rotateX(-Math.PI / 2).translate(0, 0.012, -1.25),
      new THREE.MeshBasicMaterial({ map: beamTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 })
    );
    this.group.add(this.beam);
    this.dot = softDot();
    this.law = new Law(this, { carGeometry, paint, personGeometry, personMaterial, shiny, glow: this.glow, lightGeometry });
  }

  // Long shadows of buildings and trees around the player. They are redrawn only when the
  // player or the Sun has moved enough, because drawing them is slow.
  shadows(renderer) {
    const { sun } = this.city;
    if (!this.shadowsOn) {
      if (sun.castShadow) sun.castShadow = false;
      return;
    }
    const { x, z } = this.player;
    const now = [x, z, this.city.sunDir.x, this.city.sunDir.y, this.planted?.loaded];
    const old = this.shadowAt;
    if (old && sun.castShadow && Math.hypot(x - old[0], z - old[1]) < 6 && Math.hypot(now[2] - old[2], now[3] - old[3]) < 0.012 && old[4] === now[4]) return;
    this.shadowAt = now;
    if (!sun.castShadow) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 1, far: 260 });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.bias = -0.0012;
      sun.shadow.radius = 2;
    }
    sun.target.position.set(x, this.city.groundAt(x, z), z);
    sun.position.copy(sun.target.position).addScaledVector(this.city.sunDir, 120);
    sun.target.updateMatrixWorld();
    renderer.shadowMap.needsUpdate = true;
  }

  // Puts the player in a car on the street closest to a point. False if none has loaded yet.
  start(city, x, z, camera) {
    const near = city.nearestRoad(x, z, 90, (r) => r.rank > 0 && r.rank < 5) ?? city.nearestRoad(x, z, 90);
    if (!near) return false;
    if (!this.group) this.build();
    this.city = city;
    this.camera = camera;
    city.setStreetLevel(true);
    city.scene.add(this.group);
    this.on = true;
    this.driving = true;
    const { road } = near;
    const from = Math.min(near.i, road.count - 2);
    const f = { road, i: from, dir: 1, d: 0 };
    const spot = this.spot(f, road.half * (road.oneway ? 0 : 0.5));
    this.car = { x: spot.x, z: spot.z, yaw: yawOf(spot.hx, spot.hz), vx: 0, vz: 0, steer: 0, pitch: 0, roll: 0, colour: '#ff4f9a' };
    this.walker = { x: spot.x, z: spot.z, yaw: this.car.yaw, speed: 0, phase: 0 };
    this.traffic = Array.from({ length: CARS }, () => ({ live: false, colour: pick(PAINTS) }));
    this.people = Array.from({ length: PEOPLE }, () => ({ live: false, phase: Math.random() * 6, skin: Math.floor(Math.random() * 9) / 10, colour: pick(SHIRTS) }));
    this.peopleMesh.setColorAt(0, new THREE.Color('#38e0d0'));
    this.recolour();
    this.law.weapon = 0;
    this.law.reset();
    this.planted = null;
    this.parked = [];
    this.shadowAt = null;
    this.shadowsOn ??= true;
    this.safe = [this.car.x, this.car.z, this.car.yaw];
    this.radarClock = 0;
    this.viewYaw = this.car.yaw;
    this.fresh = true;
    this.ship.zoomTarget = this.ship.zoom = 1;
    camera.near = NEAR;
    camera.fov = 58;
    camera.updateProjectionMatrix();
    this.setLights();
    return true;
  }

  stop() {
    if (!this.on) return;
    this.lower();
    this.trigger = false;
    this.on = false;
    this.group.removeFromParent();
    this.city.setStreetLevel(false);
    this.city.sun.castShadow = false;
    this.city = null;
    this.camera.near = 0.1;
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();
    this.sound.skid(0);
    this.sound.siren(0);
    this.sound.chopper(0);
  }

  setLights() {
    const dark = this.city.look.uDark.value;
    this.glow.color.setScalar(0.7 + dark * 0.9);
    this.bulb.color.set('#ffd9a0').multiplyScalar(0.5 + dark * 1.3);
    this.beam.material.opacity = dark * 0.3;
    this.blobMesh.material.opacity = 0.75 - dark * 0.3;
    if (this.city.reflection) {
      const first = !this.shiny.envMap;
      this.shiny.envMap = this.city.reflection.texture;
      if (first) this.shiny.needsUpdate = true;
    }
  }

  recolour() {
    const c = new THREE.Color();
    this.carMesh.setColorAt(0, c.set(this.car.colour));
    this.traffic.forEach((t, i) => this.carMesh.setColorAt(i + 1, c.set(t.colour)));
    this.people.forEach((p, i) => this.peopleMesh.setColorAt(i + 1, c.set(p.colour)));
    this.carMesh.instanceColor.needsUpdate = this.peopleMesh.instanceColor.needsUpdate = true;
  }

  get player() {
    return this.driving ? this.car : this.walker;
  }

  get kmh() {
    return Math.round((this.driving ? Math.hypot(this.car.vx, this.car.vz) : Math.abs(this.walker.speed)) * 36);
  }

  // Gets in or out of a car. Returns a message for the player.
  swap() {
    const { car, walker } = this;
    if (this.driving) {
      if (this.kmh > 25) return 'Slow down before getting out.';
      for (const side of [-1, 1]) {
        const x = car.x + Math.cos(car.yaw) * 0.17 * side;
        const z = car.z - Math.sin(car.yaw) * 0.17 * side;
        if (this.city.maskAt(x, z) === 1) continue;
        Object.assign(walker, { x, z, yaw: car.yaw, speed: 0 });
        car.vx = car.vz = 0;
        this.driving = false;
        this.sound.door();
        return 'You are on foot. Shift runs. Press 2, 3 or 4 for a weapon, hold right click to aim, left click to fire. G takes any car beside you.';
      }
      return 'There is no room to get out here.';
    }
    const reach = (c) => Math.hypot(c.x - walker.x, c.z - walker.z);
    let best = car;
    for (const t of [...this.traffic, ...this.parked]) if (t.live && !t.burnt && (reach(t) < reach(best) || (best === car && this.law.carHealth <= 1 && reach(t) < 0.6))) best = t;
    if (best === car && this.law.carHealth <= 1) return 'That car is a wreck. Find another one.';
    if (reach(best) > 0.6) return 'Walk closer to a car, then press G.';
    if (best !== car) {
      Object.assign(car, { x: best.x, z: best.z, yaw: best.yaw, colour: best.colour });
      best.live = false;
      this.law.carHealth = 100;
      if (best.follow) this.law.crime(1.1); // somebody was driving it
      this.recolour();
    }
    car.vx = car.vz = 0;
    this.driving = true;
    this.sound.door();
    return 'Driving. Space is the handbrake, H is the horn, G gets you out.';
  }

  horn() {
    if (!this.driving) return;
    this.sound.horn();
    for (const t of this.traffic) if (t.live && Math.hypot(t.x - this.car.x, t.z - this.car.z) < 2.5) t.hurry = 2;
  }

  // ----- Following streets -----
  // A follower is { road, i, dir, d }: it has gone distance d from corner i towards i + dir.
  spot(f, offset) {
    const { p, count } = f.road;
    const a = f.i * 2;
    const b = clamp(f.i + f.dir, 0, count - 1) * 2;
    const length = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]) || 1e-3;
    const hx = (p[b] - p[a]) / length;
    const hz = (p[b + 1] - p[a + 1]) / length;
    const side = this.city.style.left ? -offset : offset;
    return { x: p[a] + hx * f.d - hz * side, z: p[a + 1] + hz * f.d + hx * side, hx, hz, length };
  }

  // Moves along the street, choosing a way at each junction. False if there is nowhere to go.
  // `choose(ways)` picks the way; without it the choice is random and obeys the signs.
  advance(f, distance, accept, choose) {
    f.d += distance;
    for (let guard = 0; guard < 8; guard++) {
      const { length } = this.spot(f, 0);
      if (f.d < length) return true;
      f.d -= length;
      f.i += f.dir;
      const atEnd = f.dir > 0 ? f.i >= f.road.count - 1 : f.i <= 0;
      if (!choose && !atEnd && Math.random() > 0.3) continue;
      const ways = [];
      for (const [road, i] of this.city.meeting(f.road, f.i)) {
        if (!accept(road)) continue;
        for (const dir of [1, -1]) {
          if ((dir < 0 && road.oneway && !choose) || i + dir < 0 || i + dir >= road.count) continue;
          if (!choose && road === f.road && dir !== f.dir) continue; // no U-turns
          ways.push({ road, i, dir });
        }
      }
      if (ways.length) Object.assign(f, choose ? choose(ways) : pick(ways));
      else if (atEnd) {
        // The street carries on in the next map tile, or ends here.
        const { p } = f.road;
        const next = this.city.nearestRoad(p[f.i * 2], p[f.i * 2 + 1], 1.2, (r) => r !== f.road && accept(r));
        if (next && next.i < next.road.count - 1) Object.assign(f, { road: next.road, i: next.i, dir: 1 });
        else if (!f.road.oneway || choose) f.dir = -f.dir;
        else return false;
      }
    }
    return true;
  }

  // Finds a place on some street out of the player's immediate view.
  spawn(o, accept, closest) {
    const { x, z } = this.player;
    if (this.options?.time !== this.tick) {
      this.options = { time: this.tick, roads: [...this.city.roadsNear(x, z, SIGHT * 0.8)] };
    }
    for (let attempt = 0; attempt < 6; attempt++) {
      const road = pick(this.options.roads);
      if (!road || !accept(road)) continue;
      const i = Math.floor(Math.random() * (road.count - 1));
      const d = Math.hypot(road.p[i * 2] - x, road.p[i * 2 + 1] - z);
      if (d < closest || d > SIGHT * 0.9) continue;
      const dir = road.oneway || Math.random() < 0.5 ? 1 : -1;
      o.follow = { road, i: dir > 0 ? i : i + 1, dir, d: 0 };
      const s = this.spot(o.follow, 0);
      if (this.traffic.some((t) => t !== o && t.live && Math.hypot(t.x - s.x, t.z - s.z) < 0.9)) continue;
      o.live = true;
      o.place = true;
      return;
    }
  }

  updateTraffic(dt) {
    const { player } = this;
    const drivable = (r) => r.rank > 0;
    for (const t of this.traffic) {
      if (t.live && (Math.hypot(t.x - player.x, t.z - player.z) > SIGHT || t.follow.road.tile.freed)) t.live = false;
      if (!t.live) {
        this.spawn(t, drivable, this.settled ? 22 : 3);
        if (!t.live) continue;
        t.health = 100;
        t.speed = 0;
      }
      const { road } = t.follow;
      const limit = (0.9 + road.rank * 0.22) * (t.hurry > 0 ? 1.5 : 1);
      t.hurry = Math.max(0, (t.hurry ?? 0) - dt);
      let target = limit;
      const fx = -Math.sin(t.yaw ?? 0);
      const fz = -Math.cos(t.yaw ?? 0);
      const give = (o, sameWay) => {
        if (sameWay && -Math.sin(o.yaw) * fx - Math.cos(o.yaw) * fz < 0.3) return;
        const dx = o.x - t.x;
        const dz = o.z - t.z;
        const ahead = dx * fx + dz * fz;
        if (ahead > 0 && ahead < 1.5 && Math.abs(dx * fz - dz * fx) < 0.2) target = Math.min(target, Math.max(0, (ahead - 0.62) * 1.6));
      };
      for (const o of this.traffic) if (o !== t && o.live && o.yaw !== undefined) give(o, true);
      give(this.car, false);
      if (!this.driving && !(t.hurry > 0)) give(this.walker, false);
      if (t.stun > 0) {
        t.stun -= dt;
        target = 0;
      }
      t.speed += clamp(target - t.speed, -4 * dt, 0.9 * dt);
      if (!this.advance(t.follow, t.speed * dt, drivable)) {
        t.live = false;
        continue;
      }
      const s = this.spot(t.follow, t.follow.road.half * (t.follow.road.oneway ? 0.45 : 0.5));
      if (t.place) {
        Object.assign(t, { x: s.x, z: s.z, yaw: yawOf(s.hx, s.hz), place: false });
      } else if (!(t.stun > 0)) {
        const k = 1 - Math.exp(-dt * 5);
        t.x += (s.x - t.x) * k;
        t.z += (s.z - t.z) * k;
        t.yaw = turnTo(t.yaw, yawOf(s.hx, s.hz), 1 - Math.exp(-dt * 5));
      }
    }
  }

  updatePeople(dt) {
    const { player, car } = this;
    const walkable = (r) => r.rank > 0 && r.rank < 5;
    const rush = this.driving ? Math.hypot(car.vx, car.vz) : 0;
    for (const p of this.people) {
      if (p.live && (Math.hypot(p.x - player.x, p.z - player.z) > SIGHT * 0.6 || p.follow.road.tile.freed)) p.live = false;
      if (!p.live) {
        this.spawn(p, walkable, this.settled ? 12 : 1.5);
        if (!p.live) continue;
        p.health = 60;
        p.fear = p.down = 0;
        p.pace = 0.11 + Math.random() * 0.06;
        p.side = Math.random() < 0.5 ? 1 : -1;
        p.shy = 0;
      }
      if (p.down > 0) continue;
      if (p.fear > 0 && p.x !== undefined && !p.place) {
        // Running for their life, away from the player.
        p.fear -= dt;
        const away = Math.hypot(p.x - player.x, p.z - player.z) || 1e-3;
        const turn = Math.sin(p.skin * 40 + p.phase * 0.05) * 0.7;
        const yaw = yawOf((p.x - player.x) / away, (p.z - player.z) / away) + turn;
        p.yaw = turnTo(p.yaw, yaw, 1 - Math.exp(-dt * 7));
        const nx = p.x - Math.sin(p.yaw) * 0.5 * dt;
        const nz = p.z - Math.cos(p.yaw) * 0.5 * dt;
        if (!this.solid(nx, p.z)) p.x = nx;
        if (!this.solid(p.x, nz)) p.z = nz;
        p.phase += dt * 13;
        p.shy = 0.3;
        if (rush > 1.2 && Math.hypot(p.x - car.x, p.z - car.z) < 0.17) this.law.knockDown(p, 'person');
        continue;
      }
      if (!this.advance(p.follow, p.pace * dt, walkable)) {
        p.live = false;
        continue;
      }
      const s = this.spot(p.follow, (p.follow.road.half + 0.14) * p.side);
      if (p.place) {
        Object.assign(p, { x: s.x, z: s.z, yaw: yawOf(s.hx, s.hz), place: false });
        continue;
      }
      // Everyone jumps clear of a car coming at them.
      const dx = p.x - car.x;
      const dz = p.z - car.z;
      const gap = Math.hypot(dx, dz) || 1e-3;
      if (rush > 0.5 && gap < 0.5 + rush * 0.35) {
        const leap = (2.2 * dt) / gap;
        p.x += dx * leap;
        p.z += dz * leap;
        p.shy = 1;
      }
      if (gap < 0.17 && rush > 1.6) {
        this.law.knockDown(p, 'person');
        continue;
      }
      if (gap < 0.2) {
        p.x = car.x + (dx / gap) * 0.2;
        p.z = car.z + (dz / gap) * 0.2;
      }
      p.shy = Math.max(0, p.shy - dt);
      const pull = p.shy > 0 ? 0 : 1 - Math.exp(-dt * 1.6);
      p.x += (s.x - p.x) * pull;
      p.z += (s.z - p.z) * pull;
      p.yaw = turnTo(p.yaw, yawOf(s.hx, s.hz), 1 - Math.exp(-dt * 6));
      p.phase += dt * (p.shy > 0 ? 15 : p.pace * 52);
    }
  }

  // ----- The player -----
  solid(x, z) {
    return this.city.maskAt(x, z) === 1;
  }

  updateCar(dt) {
    const { car, ship, city } = this;
    const gas = ship.axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']);
    const turn = ship.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']);
    const brake = ship.keys.has('Space');
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    let forward = car.vx * fx + car.vz * fz;
    let slide = car.vx * -fz + car.vz * fx; // to the right
    const rough = city.maskAt(car.x, car.z) !== 2;
    const top = (ship.boosting ? 1 : 0.72) * TOP_SPEED * (rough ? 0.35 : 1);
    if (gas > 0) forward += (forward < 0 ? 4 : 1.7 * Math.max(0, 1 - forward / top)) * dt;
    else if (gas < 0) forward += (forward > 0.05 ? -4.2 : forward > -1.2 ? -1.1 : 0) * dt;
    else forward *= Math.exp(-dt * 0.45);
    if (forward > top) forward -= (forward - top) * Math.min(1, dt * 1.6);
    if (brake) forward -= Math.sign(forward) * Math.min(Math.abs(forward), 1.7 * dt);

    car.steer += (turn - car.steer) * (1 - Math.exp(-dt * 7));
    const bite = clamp(Math.abs(forward) / 0.5, 0, 1) * Math.sign(forward);
    const spin = (car.steer * bite * (brake ? 2.7 : 2)) / (1 + Math.abs(forward) * 0.24);
    car.yaw += spin * dt;
    // The car keeps moving the old way for a moment: that is what makes it drift.
    slide += spin * forward * dt;
    slide *= Math.exp(-dt * (brake ? 1.1 : 5.5));
    const nx = -Math.sin(car.yaw);
    const nz = -Math.cos(car.yaw);
    car.vx = nx * forward - nz * slide;
    car.vz = nz * forward + nx * slide;

    // Small steps, so a fast car cannot pass through a wall.
    let hit = 0;
    const steps = Math.max(1, Math.ceil((Math.hypot(car.vx, car.vz) * dt) / 0.1));
    // Turning can push the nose or tail into a wall. The car may then only move
    // where it is no deeper, and its middle never enters a building.
    const depth = (x, z) => [-0.2, -0.1, 0.1, 0.2].filter((l) => this.solid(x + nx * l, z + nz * l)).length;
    const trapped = this.solid(car.x, car.z);
    const clear = (x, z) => !this.solid(x, z) && depth(x, z) <= depth(car.x, car.z);
    for (let s = 0; s < steps; s++) {
      const x = car.x + (car.vx * dt) / steps;
      const z = car.z + (car.vz * dt) / steps;
      if (trapped || clear(x, z)) {
        car.x = x;
        car.z = z;
        continue;
      }
      hit = Math.hypot(car.vx, car.vz);
      this.law.carHealth -= Math.max(0, hit - 2) * 4;
      if (clear(x, car.z)) {
        car.x = x;
        car.vz *= -0.2;
      } else if (clear(car.x, z)) {
        car.z = z;
        car.vx *= -0.2;
      } else {
        car.vx *= -0.3;
        car.vz *= -0.3;
      }
      car.vx *= 0.75;
      car.vz *= 0.75;
      break;
    }
    for (const t of [...this.traffic, ...this.parked, ...this.law.cars]) {
      if (!t.live) continue;
      const dx = car.x - t.x;
      const dz = car.z - t.z;
      const gap = Math.hypot(dx, dz) || 1e-3;
      // Cars are longer than they are wide.
      const along = Math.abs((dx * -Math.sin(t.yaw) + dz * -Math.cos(t.yaw)) / gap);
      const room = 0.2 + along * 0.22;
      if (gap > room) continue;
      const into = -(car.vx * dx + car.vz * dz) / gap;
      const push = room - gap;
      t.x -= (dx / gap) * push * 0.7;
      t.z -= (dz / gap) * push * 0.7;
      car.x += (dx / gap) * push * 0.3;
      car.z += (dz / gap) * push * 0.3;
      if (into > 0.2) {
        car.vx += (dx / gap) * into * 1.15;
        car.vz += (dz / gap) * into * 1.15;
        t.stun = 1.6;
        t.speed = 0;
        hit = Math.max(hit, into);
        this.law.bump(t, into);
      }
    }
    if (city.isWater(car.x, car.z) && city.maskAt(car.x, car.z) !== 2) {
      [car.x, car.z, car.yaw] = this.safe;
      car.vx = car.vz = 0;
      this.note = 'Splash! Your car was pulled back onto the road.';
      this.sound.splash();
    } else if (!rough && forward > 0.3) {
      this.safe = [car.x, car.z, car.yaw];
    }
    this.sound.motor(Math.abs(forward) / TOP_SPEED, gas !== 0);
    this.sound.skid(Math.abs(slide) > 0.5 || (brake && Math.abs(forward) > 0.8) ? clamp(Math.abs(slide) * 0.5 + 0.3, 0, 1) : 0);
    return hit;
  }

  updateWalker(dt) {
    const { walker: w, ship, city } = this;
    const go = ship.axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']);
    const turn = ship.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']);
    // While aiming, the mouse turns the player and these keys step sideways.
    if (!this.aiming) w.yaw += turn * 2.6 * dt;
    const step = (this.aiming ? turn : 0) * 0.18 * dt;
    const fast = ship.keys.has('ShiftLeft') || ship.keys.has('ShiftRight');
    const target = go > 0 ? (fast ? 0.62 : 0.2) : go < 0 ? -0.13 : 0;
    w.speed += (target - w.speed) * (1 - Math.exp(-dt * 9));
    const x = w.x - Math.sin(w.yaw) * w.speed * dt - Math.cos(w.yaw) * step;
    const z = w.z - Math.cos(w.yaw) * w.speed * dt + Math.sin(w.yaw) * step;
    const closed = (a, b) => (this.solid(a, b) && !this.solid(w.x, w.z)) || (city.isWater(a, b) && city.maskAt(a, b) !== 2) || Math.hypot(a - this.car.x, b - this.car.z) < 0.12;
    if (!closed(x, w.z)) w.x = x;
    if (!closed(w.x, z)) w.z = z;
    const stride = Math.floor(w.phase / Math.PI);
    w.phase += (Math.abs(w.speed) * dt + Math.abs(step)) * (fast ? 24 : 48);
    if (Math.floor(w.phase / Math.PI) !== stride) this.sound.step();
    this.sound.motor(0, false);
    this.sound.skid(0);
  }

  // ----- Trees and lamps -----
  plant() {
    const { city } = this;
    const { x, z } = this.player;
    const loaded = [...city.tiles.values()].filter((t) => t.roads).length;
    if (this.planted && loaded === this.planted.loaded && Math.hypot(x - this.planted.x, z - this.planted.z) < 16) return;
    this.planted = { x, z, loaded };
    const spots = [];
    const posts = [];
    const bays = [];
    for (const r of city.roadsNear(x, z, PLANT_REACH)) {
      if (r.rank === 0 || r.rank > 4) continue;
      if (r.length === undefined) {
        r.length = 0;
        for (let i = 0; i + 1 < r.count; i++) r.length += Math.hypot(r.p[i * 2 + 2] - r.p[i * 2], r.p[i * 2 + 3] - r.p[i * 2 + 1]);
      }
      let along = 0;
      let nextTree = 1.6;
      let nextLamp = 0;
      let treeSide = 1;
      for (let i = 0; i + 1 < r.count; i++) {
        const [ax, az, bx, bz] = r.p.subarray(i * 2, i * 2 + 4);
        const length = Math.hypot(bx - ax, bz - az);
        const hx = (bx - ax) / length;
        const hz = (bz - az) / length;
        const at = (s, side, offset, most = 0) => {
          const px = ax + hx * (s - along) - hz * side * offset;
          const pz = az + hz * (s - along) + hx * side * offset;
          const d = Math.hypot(px - x, pz - z);
          return d < PLANT_REACH && (city.maskAt(px, pz) === 0 || city.maskAt(px, pz) === most) && !city.isWater(px, pz) ? { px, pz, d, yaw: yawOf(hx, hz) + (side < 0 ? Math.PI : 0) } : null;
        };
        for (; nextTree < along + length; nextTree += 1.35) {
          treeSide = -treeSide;
          const t = at(nextTree, treeSide, r.half + 0.3);
          if (t) spots.push(t);
        }
        // Parked cars, half on the kerb. The gaps depend only on the place, so they stay put.
        for (let s = Math.ceil(along / 0.8) * 0.8; s < along + length; s += 0.8) {
          for (const side of r.rank < 4 ? [-1, 1] : []) {
            const a = at(s, side, r.half + 0.03, 2);
            const junction = Math.min(s, r.length - s) < 1.3;
            if (!a || junction || a.d > 45) continue;
            const chance = Math.abs(Math.sin(a.px * 41.3 + a.pz * 17.7) * 9631.7) % 1;
            if (chance < 0.3) bays.push({ x: a.px, z: a.pz, d: a.d, yaw: a.yaw + (city.style.left ? Math.PI : 0), colour: PAINTS[Math.floor(chance * 33.3) % PAINTS.length], live: true, speed: 0 });
          }
        }
        // The same spacing as the pools of light painted on the road.
        for (; nextLamp < along + length; nextLamp += 3.5) {
          const t = at(nextLamp, Math.round(nextLamp / 3.5) % 2 ? -1 : 1, r.half + 0.06);
          if (t) posts.push(t);
        }
        along += length;
      }
    }
    const nearest = (a, b) => a.d - b.d;
    const set = (mesh, list, limit, size) => {
      list.sort(nearest).slice(0, limit).forEach((s, i) => {
        const vary = Math.abs(Math.sin(s.px * 12.9 + s.pz * 78.2));
        this.q.setFromAxisAngle(UP, size ? vary * 6.28 : s.yaw);
        this.m.compose(this.v.set(s.px, city.groundAt(s.px, s.pz), s.pz), this.q, this.normal.setScalar(size ? size * (0.8 + vary * 0.45) : 1));
        mesh.setMatrixAt(i, this.m);
      });
      mesh.count = Math.min(limit, list.length);
      mesh.instanceMatrix.needsUpdate = true;
    };
    const palms = Boolean(city.style.palms);
    this.palmMesh.visible = palms;
    this.treeMesh.visible = !palms;
    set(palms ? this.palmMesh : this.treeMesh, spots, TREES, 1);
    set(this.lampMesh, posts, LAMPS, 0);
    set(this.bulbMesh, posts, LAMPS, 0);
    // Keep cars clear of each other, and of the player on arrival.
    const burning = this.parked.filter((p) => p.burnt > 0);
    this.parked = burning;
    for (const b of bays.sort((p, q) => p.d - q.d)) {
      if (this.parked.length >= PARKED) break;
      if (Math.hypot(b.x - this.car.x, b.z - this.car.z) > 0.5 && this.parked.every((o) => Math.hypot(o.x - b.x, o.z - b.z) > 0.55)) this.parked.push(b);
    }
    const paintOf = new THREE.Color();
    this.parked.forEach((p, i) => this.parkedMesh.setColorAt(i, paintOf.set(p.colour)));
    if (this.parkedMesh.instanceColor) this.parkedMesh.instanceColor.needsUpdate = true;
  }

  // ----- Drawing -----
  height(x, z) {
    return this.city.groundAt(x, z) + (this.city.maskAt(x, z) === 2 ? ROAD_LIFT : 0.014);
  }

  // Where a car stands, tipped to fit the ground.
  carMatrix(c, dt, lean) {
    const fx = -Math.sin(c.yaw);
    const fz = -Math.cos(c.yaw);
    const ground = (x, z) => this.city.groundAt(x, z);
    const pitch = Math.atan2(ground(c.x + fx * 0.15, c.z + fz * 0.15) - ground(c.x - fx * 0.15, c.z - fz * 0.15), 0.3);
    const roll = Math.atan2(ground(c.x + fz * 0.09, c.z - fx * 0.09) - ground(c.x - fz * 0.09, c.z + fx * 0.09), 0.18);
    const k = 1 - Math.exp(-dt * 12);
    c.pitch = (c.pitch ?? pitch) + (pitch - (c.pitch ?? pitch)) * k;
    c.roll = (c.roll ?? -roll) + (-roll - (c.roll ?? -roll)) * k;
    this.euler ??= new THREE.Euler(0, 0, 0, 'YXZ');
    this.q.setFromEuler(this.euler.set(c.pitch, c.yaw, c.roll - lean));
    return this.m.compose(this.v.set(c.x, this.height(c.x, c.z), c.z), this.q, this.normal.setScalar(1));
  }

  // Where a person stands, or lies after a fall.
  personMatrix(p) {
    this.euler ??= new THREE.Euler(0, 0, 0, 'YXZ');
    const fall = p.down > 0 ? p.fall * p.fall : 0;
    this.q.setFromEuler(this.euler.set(fall * 1.5, p.yaw, 0));
    return this.m.compose(this.v.set(p.x, this.height(p.x, p.z) + fall * 0.014, p.z), this.q, this.normal.setScalar(1));
  }

  setCar(i, c, dt) {
    this.carMatrix(c, dt, i === 0 ? c.steer * Math.hypot(c.vx, c.vz) * 0.012 : 0);
    if (i > CARS) {
      this.parkedMesh.setMatrixAt(i - CARS - 1, this.m);
      return;
    }
    this.carMesh.setMatrixAt(i, this.m);
    this.lightMesh.setMatrixAt(i, this.m);
    if (i === 0) {
      this.beam.position.copy(this.v);
      this.beam.quaternion.copy(this.q);
    }
  }

  place(dt) {
    this.setCar(0, this.car, dt);
    const hidden = this.m.clone().makeScale(0, 0, 0);
    this.traffic.forEach((t, i) => {
      if (t.live) this.setCar(i + 1, t, dt);
      else {
        this.carMesh.setMatrixAt(i + 1, hidden);
        this.lightMesh.setMatrixAt(i + 1, hidden);
      }
    });
    this.parked.forEach((p, i) => (p.live ? this.setCar(CARS + 1 + i, p, dt) : this.parkedMesh.setMatrixAt(i, hidden)));
    this.parkedMesh.count = this.parked.length;
    const person = (i, p, swing, skin) => {
      this.peopleMesh.setMatrixAt(i, this.personMatrix(p));
      // The skin tone travels in the digits after the third decimal place.
      this.gait.setXY(i, p.phase % (Math.PI * 2), Math.floor(swing * 1000) / 1000 + skin / 1000);
    };
    if (this.driving) this.peopleMesh.setMatrixAt(0, hidden);
    else person(0, this.walker, clamp(Math.abs(this.walker.speed) * 2.4, 0, 0.95), 0.3);
    this.people.forEach((p, i) => (p.live ? person(i + 1, p, p.down > 0 ? 0 : p.shy > 0 ? 0.9 : 0.5, p.skin) : this.peopleMesh.setMatrixAt(i + 1, hidden)));
    // A soft dark patch under everything that moves.
    let n = 0;
    const blob = (o, wide, long) => {
      this.q.setFromAxisAngle(UP, o.yaw);
      this.m.compose(this.v.set(o.x, this.height(o.x, o.z) + 0.003, o.z), this.q, this.normal.set(wide, 1, long));
      this.blobMesh.setMatrixAt(n++, this.m);
    };
    for (const o of [this.car, ...this.traffic, ...this.parked]) if (o === this.car || o.live) blob(o, 0.3, 0.6);
    for (const o of this.law.cars) if (o.live) blob(o, 0.3, 0.6);
    for (const o of [...this.people, ...this.law.officers]) if (o.live && !(o.down > 0)) blob(o, 0.085, 0.085);
    if (!this.driving) blob(this.walker, 0.085, 0.085);
    this.blobMesh.count = n;
    for (const mesh of [this.carMesh, this.lightMesh, this.peopleMesh, this.parkedMesh, this.blobMesh]) mesh.instanceMatrix.needsUpdate = true;
    this.gait.needsUpdate = true;
  }

  updateCamera(dt) {
    const { camera, player, orbit, ship, city } = this;
    ship.zoom += (ship.zoomTarget - ship.zoom) * (1 - Math.exp(-dt * 6));
    orbit.idle += dt;
    this.aimed += ((this.aiming ? 1 : 0) - this.aimed) * (1 - Math.exp(-dt * 12));
    if (this.aiming && !this.driving) {
      // The player turns with the mouse.
      player.yaw = this.viewYaw = this.viewYaw + orbit.yaw;
      orbit.yaw = 0;
    }
    if (!this.aiming && orbit.idle > 1.5 && this.kmh > 3) {
      orbit.yaw *= Math.exp(-dt * 2.5);
      orbit.pitch *= Math.exp(-dt * 2.5);
    }
    this.viewYaw = this.fresh ? player.yaw : turnTo(this.viewYaw, player.yaw, 1 - Math.exp(-dt * (this.driving ? 4.5 : 8)));
    const speed = this.driving ? Math.hypot(this.car.vx, this.car.vz) : 0;
    const back = (this.driving ? 0.98 + speed * 0.05 : 0.5) * ship.zoom * (1 - this.aimed * 0.25);
    const slope = (this.driving ? 0.27 : 0.17) + orbit.pitch + (ship.zoom - 1) * 0.05;
    const tilt = clamp(slope, 0.03, 1.35);
    const yaw = this.viewYaw + orbit.yaw;
    const eye = this.height(player.x, player.z) + (this.driving ? 0.13 : 0.15);
    // Never let a building come between the camera and the player.
    let reach = back;
    for (let d = 0.15; d < back; d += 0.12) {
      const x = player.x + Math.sin(yaw) * Math.cos(tilt) * d;
      const z = player.z + Math.cos(yaw) * Math.cos(tilt) * d;
      if (this.solid(x, z) && eye + Math.sin(tilt) * d < city.roofAt(x, z)) {
        reach = Math.max(0.2, d - 0.12);
        break;
      }
    }
    this.reach = this.fresh || reach < this.reach ? reach : this.reach + (reach - this.reach) * (1 - Math.exp(-dt * 3));
    camera.position.set(player.x + Math.sin(yaw) * Math.cos(tilt) * this.reach, eye + Math.sin(tilt) * this.reach, player.z + Math.cos(yaw) * Math.cos(tilt) * this.reach);
    camera.position.y = Math.max(camera.position.y, city.groundAt(camera.position.x, camera.position.z) + 0.07);
    this.look.set(player.x, eye + 0.04, player.z);
    // Over the shoulder on foot, so the player does not hide what is ahead.
    const side = this.driving ? 0.16 * this.aimed : 0.085;
    const sx = Math.cos(yaw) * side;
    const sz = -Math.sin(yaw) * side;
    if (side && !this.solid(camera.position.x + sx * 1.6, camera.position.z + sz * 1.6)) {
      camera.position.x += sx;
      camera.position.z += sz;
      this.look.x += sx;
      this.look.z += sz;
    }
    // Aiming looks straight along the mouse direction, which can also be up at the roofs.
    const flat = Math.cos(slope);
    this.v.set(-Math.sin(yaw) * flat, -Math.sin(slope), -Math.cos(yaw) * flat).multiplyScalar(this.reach).add(camera.position);
    camera.lookAt(this.look.lerp(this.v, this.aimed));
    const fov = (58 + Math.min(16, speed * 2.6)) * (1 - this.aimed * 0.25);
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    this.fresh = false;
  }

  drawRadar() {
    const { radar, player, city } = this;
    const ctx = (this.ctx ??= radar.getContext('2d'));
    const size = radar.width;
    const reach = 32;
    const scale = size / 2 / reach;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#141a2c';
    ctx.fillRect(0, 0, size, size);
    ctx.translate(size / 2, size / 2);
    ctx.rotate(this.viewYaw);
    ctx.scale(scale, scale);
    ctx.translate(-player.x, -player.z);
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const r of city.roadsNear(player.x, player.z, reach * 1.5)) {
      ctx.beginPath();
      for (let i = 0; i < r.count; i++) ctx.lineTo(r.p[i * 2], r.p[i * 2 + 1]);
      ctx.lineWidth = Math.max(0.5, r.half * 2);
      ctx.strokeStyle = r.rank > 2 ? '#ff8fc4' : r.rank ? '#a9b6d6' : '#4d5874';
      ctx.stroke();
    }
    ctx.fillStyle = '#ffd23f';
    for (const t of this.traffic) if (t.live) ctx.fillRect(t.x - 0.45, t.z - 0.45, 0.9, 0.9);
    ctx.fillStyle = Math.floor(this.law.time * 5) % 2 ? '#ff3b4e' : '#4f8bff';
    for (const c of this.law.cars) if (c.live) ctx.fillRect(c.x - 0.8, c.z - 0.8, 1.6, 1.6);
    for (const o of this.law.officers) if (o.live && !o.down) ctx.fillRect(o.x - 0.4, o.z - 0.4, 0.8, 0.8);
    ctx.setTransform(1, 0, 0, 1, size / 2, size / 2);
    ctx.rotate(this.viewYaw - player.yaw);
    ctx.fillStyle = '#4dfff0';
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.fill();
    ctx.setTransform(1, 0, 0, 1, size / 2, size / 2);
    ctx.fillStyle = '#fff';
    ctx.font = '600 15px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', Math.sin(this.viewYaw) * (size / 2 - 13), -Math.cos(this.viewYaw) * (size / 2 - 13));
  }

  // Returns the speed of a crash, or 0.
  update(dt) {
    this.tick = (this.tick ?? 0) + 1;
    this.ship.boosting = this.ship.keys.has('ShiftLeft') || this.ship.keys.has('ShiftRight');
    this.note = '';
    const hit = this.driving ? this.updateCar(dt) : (this.updateWalker(dt), 0);
    this.plant();
    this.updateTraffic(dt);
    this.updatePeople(dt);
    this.settled = this.tick > 60 || this.settled;
    this.law.update(dt);
    this.place(dt);
    this.updateCamera(dt);
    this.city.closeUp(this.player.x, this.player.z);
    this.radarClock -= dt;
    if (this.radarClock <= 0) {
      this.radarClock = 0.12;
      this.drawRadar();
      this.name = this.city.streetName(this.player.x, this.player.z);
    }
    return hit;
  }
}
