import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SUN, PLANETS } from './data.js';
import { glow, softDot } from './textures.js';
import { sunMaterial, atmosphere, asteroidBelt, Comet, Impacts, Sound } from './effects.js';
import { Ship, SHIP_CRUISE, SPACE_EDGE, MAX_ZOOM } from './ship.js';
import { Lasers } from './lasers.js';
import { Surface, SURFACES, CEILING } from './surface.js';
import { Street } from './street.js';
import { WEAPONS } from './law.js';
import { Satellites, loadSatellites, locate, TIME_SPEED } from './satellites.js';
import { partOfDay } from './look.js';
import { Rain } from './rain.js';
import { loadPicture, setPicture, sharpen, earthMaterial, ringMaterial, shadeByRings, milkyWaySky } from './planets.js';
import { describe, loadDetails, KINDS } from './satellite-info.js';
import { streetDataAddress, CityWorld, PLACES, nearestPlace } from './city.js';
import { Cosmos, LEVELS } from './cosmos.js';
import { Explorer } from './explorer.js';
import './style.css';

const TAU = Math.PI * 2;
const HOME_CAMERA = new THREE.Vector3(0, 62, 118);
const ORIGIN = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const PLACEHOLDER = {
  mercury: 0x8d8680, venus: 0xe0c38a, earth: 0x2a5a9a, mars: 0xb5532c,
  jupiter: 0xc9a27a, saturn: 0xe0cc98, uranus: 0xa9e3e6, neptune: 0x3557d6,
};
const ATMOSPHERES = {
  venus: ['#ffd48a', 0.9],
  earth: ['#4d9dff', 1.5],
  mars: ['#ff9566', 0.6],
  jupiter: ['#ffcf9e', 0.5],
  saturn: ['#ffe6b0', 0.45],
  uranus: ['#9ff4ff', 0.8],
  neptune: ['#5a86ff', 1.1],
};
const infoLive = document.getElementById('info-live');
const landBtn = document.getElementById('land');
const mapBtn = document.getElementById('open-map');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Renderer, scene, camera ----------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);
renderer.toneMapping = THREE.ACESFilmicToneMapping; // bright light rolls off as it does on film
renderer.toneMappingExposure = 1.25;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // the street decides when shadows are redrawn

const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(window.innerWidth, window.innerHeight);
labelRenderer.domElement.className = 'label-layer';
document.body.appendChild(labelRenderer.domElement);
// Scrolling with the pointer over a label still zooms.
labelRenderer.domElement.addEventListener('wheel', (e) => {
  e.preventDefault();
  renderer.domElement.dispatchEvent(new WheelEvent('wheel', e));
}, { passive: false });

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 4000);
camera.position.set(-180, 230, 330); // the opening shot swoops in from here

// Bloom makes anything brighter than white glow: the Sun, comet and explosions.
const composer = new EffectComposer(
  renderer,
  new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
    type: THREE.HalfFloatType,
    samples: 2,
  })
);
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(window.innerWidth, window.innerHeight);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
composer.addPass(
  new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.55, 0.6, 0.95)
);
composer.addPass(new OutputPass());

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 1.5;
controls.maxDistance = 450;

// The Sun is the only real light; decay 0 keeps the outer planets visible.
scene.add(new THREE.PointLight(0xfff4e0, 3.2, 0, 0));
scene.add(new THREE.AmbientLight(0x8899cc, 0.12));

// ---------- Stars ----------
{
  const count = 2200; // the brightest; the photograph behind holds the rest
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    v.randomDirection().multiplyScalar(900 + Math.random() * 900);
    v.toArray(positions, i * 3);
    c.setHSL(Math.random() < 0.5 ? 0.6 : 0.1, 0.5, 0.55 + Math.random() * 0.45);
    c.toArray(colors, i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  scene.add(
    new THREE.Points(
      geo,
      new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true })
    )
  );
}

scene.add(milkyWaySky());

const BELT_INNER = 29;
const BELT_OUTER = 34.2;
const belt = asteroidBelt(BELT_INNER, BELT_OUTER);
scene.add(belt);
const comet = new Comet();
scene.add(comet.group);

// ---------- Bodies ----------
const bodies = []; // { data, holder, mesh, ... } for the Sun and every planet
const pickTargets = [];
const orbitLines = new THREE.Group();
scene.add(orbitLines);

function addLabel(body) {
  const el = document.createElement('div');
  el.className = 'label';
  el.textContent = body.data.name;
  const speed = document.createElement('small');
  speed.textContent = `${body.data.kms} km/s`;
  el.append(speed);
  el.addEventListener('click', () => visit(body));
  const label = new CSS2DObject(el);
  label.position.set(0, body.data.radius + 0.9, 0);
  body.holder.add(label);
  body.label = label;
}

// An invisible, larger sphere makes small planets easy to click.
function addPickTarget(body) {
  const r = Math.max(body.data.radius * 1.5, 1.3);
  const target = new THREE.Mesh(
    new THREE.SphereGeometry(r, 12, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  target.userData.body = body;
  body.holder.add(target);
  pickTargets.push(target);
}

const glowTexture = glow();

// Planets start as a plain colour and get their real surface map once it has loaded.
function applyMap(material, id) {
  loadPicture(`${id}.jpg`, (t) => setPicture(material, id, t));
}

// Sun
{
  const holder = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(SUN.radius, 64, 32),
    sunMaterial()
  );
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    })
  );
  halo.scale.setScalar(SUN.radius * 5);
  holder.add(mesh, halo);
  scene.add(holder);
  const body = { data: SUN, holder, mesh };
  bodies.push(body);
  addLabel(body);
  addPickTarget(body);
}

// Planets
let updateRingShade = null;
PLANETS.forEach((data, index) => {
  const holder = new THREE.Group(); // moves around the Sun
  const tilted = new THREE.Group(); // carries the axial tilt
  tilted.rotation.z = THREE.MathUtils.degToRad(data.tilt);
  holder.add(tilted);

  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(data.radius, 96, 48),
    data.id === 'earth' ? earthMaterial(PLACEHOLDER.earth) : new THREE.MeshStandardMaterial({ color: PLACEHOLDER[data.id], roughness: 0.95, metalness: 0 })
  );
  tilted.add(mesh);
  applyMap(mesh.material, data.id);

  if (ATMOSPHERES[data.id]) holder.add(atmosphere(data.radius, ...ATMOSPHERES[data.id]));

  if (data.rings) {
    const inner = data.radius * 1.25;
    const outer = data.radius * 2.3;
    const geo = new THREE.RingGeometry(inner, outer, 128);
    // Remap UVs so the texture runs from the inner edge to the outer edge.
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      geo.attributes.uv.setXY(i, (v.length() - inner) / (outer - inner), 0.5);
    }
    const rings = new THREE.Mesh(
      geo,
      ringMaterial(holder, data.radius)
    );
    rings.rotation.x = -Math.PI / 2;
    tilted.add(rings);
    updateRingShade = shadeByRings(mesh.material, tilted, inner, outer);
  }

  let cloudLayer = null;
  if (data.id === 'earth') {
    cloudLayer = new THREE.Mesh(
      new THREE.SphereGeometry(data.radius * 1.012, 96, 48),
      new THREE.MeshStandardMaterial({ transparent: true, opacity: 0, depthWrite: false, roughness: 1 })
    );
    tilted.add(cloudLayer);
    const { material } = cloudLayer;
    loadPicture('earth-clouds.jpg', (t) => {
      t.colorSpace = THREE.NoColorSpace; // brightness is used as opacity
      material.alphaMap = t;
      material.opacity = 1;
      material.needsUpdate = true;
    });
  }

  let moonPivot = null;
  if (data.moon) {
    moonPivot = new THREE.Group();
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(0.27, 48, 24),
      new THREE.MeshStandardMaterial({ color: 0x8c8c8c, roughness: 1 })
    );
    moon.position.x = 2.1;
    applyMap(moon.material, 'moon');
    moonPivot.add(moon);
    moonPivot.rotation.z = THREE.MathUtils.degToRad(5);
    holder.add(moonPivot);
  }

  const moons = (data.moons ?? []).map(([name, radius, distance, days, color], i) => {
    const pivot = new THREE.Group();
    pivot.rotation.y = i * 2.1;
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 20, 10),
      new THREE.MeshStandardMaterial({ color, roughness: 1 })
    );
    moon.position.x = distance;
    const el = document.createElement('div');
    el.className = 'label satellite';
    el.textContent = name;
    const label = new CSS2DObject(el);
    label.center.set(0.5, 1.6);
    moon.add(label);
    pivot.add(moon);
    tilted.add(pivot);
    // Real orbits would be a blur here, so they are slowed but keep their order.
    return { pivot, label, turn: (Math.sign(days) * 0.4) / Math.pow(Math.abs(days), 0.4) };
  });

  // Orbit path
  const points = [];
  for (let i = 0; i < 256; i++) {
    const a = (i / 256) * TAU;
    points.push(new THREE.Vector3(Math.cos(a) * data.distance, 0, -Math.sin(a) * data.distance));
  }
  orbitLines.add(
    new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color: 0x8fa8ff, transparent: true, opacity: 0.22 })
    )
  );

  scene.add(holder);
  const body = { data, holder, mesh, cloudLayer, moonPivot, moons, startAngle: index * 2.4 + 0.7 };
  bodies.push(body);
  addLabel(body);
  addPickTarget(body);
});

// ---------- Simulation ----------
let simDays = 0;
let paused = false;
let daysPerSecond = 20; // chosen on the slider
let rate = 20; // actual rate, eased down while visiting a planet

function placeBodies() {
  for (const body of bodies) {
    const d = body.data;
    if (!d.periodDays) continue; // the Sun stays put
    const a = body.startAngle + (simDays / d.periodDays) * TAU;
    body.angle = a;
    body.holder.position.set(Math.cos(a) * d.distance, 0, -Math.sin(a) * d.distance);
    if (body.moonPivot) body.moonPivot.rotation.y = (simDays / 27.3) * TAU;
  }
  updateRingShade?.();
}

// Real spin rates would be a blur at this time scale, so spin is slowed down
// while keeping direction and the "fast vs. slow" ordering.
function spinBodies(dt) {
  for (const body of bodies) {
    const s = body.data.spinDays;
    const turn = (Math.sign(s) * dt * 0.35) / Math.pow(Math.abs(s), 0.3);
    body.mesh.rotation.y += turn;
    if (body.cloudLayer) body.cloudLayer.rotation.y += turn * 1.25;
    body.moons?.forEach((m) => (m.pivot.rotation.y += m.turn * dt));
  }
}

// ---------- Camera focus ----------
let focused = null;
let tween = null;
const lastFocusPos = new THREE.Vector3();
let lastFocusAngle = 0;
const tmp = new THREE.Vector3();

function viewOffset(body) {
  const r = body.data.radius;
  if (body.data === SUN) return new THREE.Vector3(0, 7, 24);
  // Sit between the Sun and the planet, slightly to one side, to see the lit face.
  const toSun = body.holder.position.clone().normalize().negate();
  const side = new THREE.Vector3().crossVectors(toSun, THREE.Object3D.DEFAULT_UP).normalize();
  return toSun
    .multiplyScalar(0.75)
    .addScaledVector(side, 0.6)
    .addScaledVector(THREE.Object3D.DEFAULT_UP, 0.3)
    .normalize()
    .multiplyScalar(Math.max(r * 5, 3.2));
}

function focusOn(body, duration = 1.8) {
  sharpen(body);
  if (ship.active) leaveShip();
  if (focused) focused.label.visible = true;
  if (body) body.label.visible = false;
  pendingMeteor = false;
  focused = body;
  tween = {
    t: 0,
    duration,
    fromCamera: camera.position.clone(),
    fromTarget: controls.target.clone(),
  };
  controls.enabled = false;
  controls.minDistance = body ? body.data.radius * 1.3 : 1.5;
  showInfo(body);
}

function updateCamera(dt) {
  if (ship.active) {
    ship.updateCamera(dt, camera);
    camera.updateMatrixWorld();
    pinToScreen(crosshair, lasers.aimPoint(ship, aimAt));
    return;
  }
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / tween.duration);
    const t = tween.t;
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const destTarget = focused ? focused.holder.position : ORIGIN;
    const destCamera = focused ? tmp.copy(destTarget).add(viewOffset(focused)) : HOME_CAMERA;
    controls.target.lerpVectors(tween.fromTarget, destTarget, e);
    camera.position.lerpVectors(tween.fromCamera, destCamera, e);
    lastFocusPos.copy(destTarget);
    lastFocusAngle = focused?.angle ?? 0;
    if (t >= 1) {
      tween = null;
      controls.enabled = true;
      if (pendingMeteor) launchMeteor();
    }
  } else if (focused) {
    // Ride along with the planet while still letting the user orbit around it.
    const p = focused.holder.position;
    // Turning with the orbit keeps the sunlit side in view.
    const angle = focused.angle ?? 0;
    tmp.copy(camera.position).sub(lastFocusPos).applyAxisAngle(UP, angle - lastFocusAngle);
    camera.position.copy(p).add(tmp);
    lastFocusAngle = angle;
    controls.target.copy(p);
    lastFocusPos.copy(p);
  }
  controls.update();
}

// ---------- Meteors ----------
const sound = new Sound();
let shake = 0;
let pendingMeteor = false;
const impacts = new Impacts(glowTexture, (body) => {
  sound.boom();
  if (body === focused && !reducedMotion) shake = 1;
});

// Fires from beside the camera. Without a direction it hits near the visible centre.
function launchMeteor(dir) {
  if (ship.active || mode !== 'solar') return;
  pendingMeteor = false;
  if (!focused) {
    focusOn(bodies[1 + Math.floor(Math.random() * PLANETS.length)]);
    pendingMeteor = true;
    return;
  }
  if (tween) {
    pendingMeteor = true;
    return;
  }
  const start = camera.position.clone().sub(focused.holder.position);
  if (!dir) {
    dir = start.clone().normalize();
    dir.add(tmp.randomDirection().multiplyScalar(0.45)).normalize();
  }
  const reach = start.length();
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  start.addScaledVector(right, reach * (Math.random() < 0.5 ? -0.55 : 0.55)).addScaledVector(UP, reach * 0.4);
  impacts.launch(focused, dir, start);
}

// ---------- Spaceship ----------
const FLIGHT_DAYS_PER_SECOND = 2; // slow enough to catch the planets
const ship = new Ship(scene, softDot());
const hud = document.getElementById('hud');
const hudSpeed = document.getElementById('hud-speed');
const hudNear = document.getElementById('hud-near');
const flyBtn = document.getElementById('fly');
const meteorBtn = document.getElementById('meteor');

const obstacles = bodies.map((b) => ({
  id: b.data.id,
  name: b.data.name,
  kms: b.data.kms,
  position: b.holder.position,
  radius: b.data.radius,
  carries: Boolean(b.data.periodDays),
}));
const moonMesh = bodies.find((b) => b.moonPivot).moonPivot.children[0];
const moonObstacle = { id: 'moon', name: 'Moon', kms: 1.02, position: new THREE.Vector3(), radius: 0.27 };
obstacles.push(moonObstacle);

// ---------- Asteroid shooting ----------
const BEST_KEY = 'solar-system-best-score';
const crosshair = document.getElementById('crosshair');
const hudScore = document.getElementById('hud-score');
const hudBest = document.getElementById('hud-best');
const hudCount = document.getElementById('hud-count');
const hudBelt = document.getElementById('hud-belt');
let score = 0;
let destroyedCount = 0;
let best = 0;
try {
  best = Number(localStorage.getItem(BEST_KEY)) || 0;
} catch {
  // Storage can be blocked; the best score then lasts only for this visit.
}

const lasers = new Lasers(scene, belt, softDot(), {
  onFire: () => sound.zap(),
  onHit: (points, position) => {
    score += points;
    destroyedCount++;
    if (score > best) {
      best = score;
      try {
        localStorage.setItem(BEST_KEY, String(best));
      } catch {
        // See above.
      }
    }
    sound.boom(0.5);
    showScore();
    popPoints(points, position);
  },
});

function showScore() {
  hudScore.textContent = score;
  hudBest.textContent = best;
  hudCount.textContent = destroyedCount;
}

// Places an element over a 3D point. Returns false if the point is behind the camera.
function pinToScreen(el, position) {
  tmp.copy(position).project(camera);
  if (tmp.z > 1) return false;
  el.style.left = `${((tmp.x + 1) / 2) * window.innerWidth}px`;
  el.style.top = `${((1 - tmp.y) / 2) * window.innerHeight}px`;
  return true;
}

function popPoints(points, position) {
  const el = document.createElement('div');
  el.className = 'points';
  el.textContent = `+${points}`;
  if (!pinToScreen(el, position)) return;
  el.addEventListener('animationend', () => el.remove());
  document.body.appendChild(el);
}

function beltDistance(p) {
  const r = Math.hypot(p.x, p.z);
  return Math.hypot(Math.max(BELT_INNER - r, 0, r - BELT_OUTER), Math.max(0, Math.abs(p.y) - 0.65));
}

function boardShip() {
  score = 0;
  destroyedCount = 0;
  showScore();
  if (touring) setTour(false);
  if (mode !== 'solar') enterSolar();
  // Launch from wherever you are visiting, or from Earth when in the overview.
  const body = focused ?? bodies.find((b) => b.data.id === 'earth');
  const at = body.holder.position;
  const from = viewOffset(body).add(at);
  const facing = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, at, UP));
  if (focused) focused.label.visible = true;
  focused = null;
  tween = null;
  pendingMeteor = false;
  showInfo(null);
  controls.enabled = false;
  document.activeElement?.blur(); // so Space boosts instead of pressing the button
  rate = Math.min(rate, FLIGHT_DAYS_PER_SECOND);
  ship.start(from, facing, camera);
  setFlightUi(true);
}

function leaveShip() {
  controls.target.copy(ship.group.position);
  ship.stop(camera);
  sound.engine(0);
  setFlightUi(false);
}

function setFlightUi(on) {
  hud.hidden = !on;
  if (!on) offerEntry(null);
  crosshair.hidden = !on;
  document.querySelector('#title p').hidden = on;
  flyBtn.textContent = on ? 'Leave to space' : '🚀 Fly ship';
  flyBtn.classList.toggle('active', on);
  meteorBtn.disabled = on;
  document.body.classList.toggle('flying', on);
  canvasEl.style.cursor = on ? 'default' : 'grab';
}

function toggleShip() {
  if (ship.active) visit(null);
  else if (mode === 'solar') boardShip();
  else transition(boardShip);
}
flyBtn.addEventListener('click', toggleShip);

// Goes down to a planet: a real place on Earth, or the surface or clouds elsewhere.
function enterPlanet(o) {
  if (switching || loadingPlace) return;
  if (o.id === 'earth') flyToPlace(nearestPlace(...facingPoint(earthBody, ship.group.position)), true);
  else transition(() => enterSurface(o));
}

const enterBtn = document.getElementById('enter-planet');
let enterable = null; // the planet close enough to enter
const ahead = new THREE.Vector3();
// Of the worlds within reach, picks the one the ship is pointing at most directly.
function reachablePlanet() {
  ahead.set(0, 0, -1).applyQuaternion(ship.group.quaternion);
  let best = null;
  let aim = -2;
  for (const o of obstacles) {
    if (!SURFACES[o.id]) continue;
    tmp.copy(o.position).sub(ship.group.position);
    const d = tmp.length();
    if (d - o.radius > o.radius * 4 + 4) continue;
    const facing = tmp.dot(ahead) / d;
    if (facing > aim) {
      aim = facing;
      best = o;
    }
  }
  return best;
}
function offerEntry(o) {
  const next = loadingPlace ? null : o;
  if (next === enterable) return;
  enterable = next;
  enterBtn.hidden = !next;
  if (next) enterBtn.textContent = `Press Enter to go down to ${next.id === 'moon' ? 'the Moon' : next.name}`;
}
enterBtn.addEventListener('click', () => enterable && enterPlanet(enterable));

const aimAt = new THREE.Vector3();
function updateShip(dt) {
  if (!ship.active) {
    lasers.update(dt, obstacles); // let bolts and blasts finish
    return;
  }
  moonMesh.getWorldPosition(moonObstacle.position);
  const crash = ship.update(dt, obstacles);
  if (ship.touching && !switching) {
    const o = ship.touching;
    if (SURFACES[o.id]) {
      enterPlanet(o);
      return;
    }
    if (crash) toast('Too hot! The Sun’s surface is 5,500 °C.');
  }
  if (crash > 2) {
    sound.boom();
    if (!reducedMotion) shake = Math.min(1, crash / 12);
  }
  if (ship.firing) lasers.fire(ship);
  lasers.update(dt, obstacles);
  sound.engine(Math.min(2, Math.abs(ship.speed) / SHIP_CRUISE));
  let nearest = null;
  let gap = Infinity;
  for (const o of obstacles) {
    const d = o.position.distanceTo(ship.group.position) - o.radius;
    if (d < gap) {
      gap = d;
      nearest = o;
    }
  }
  document.getElementById('hud-orbit').textContent = `${nearest.kms} km/s`;
  offerEntry(reachablePlanet());
  const toBelt = beltDistance(ship.group.position);
  hudBelt.textContent = toBelt < 0.05 ? 'all around' : toBelt.toFixed(1);
  hudSpeed.textContent = `${Math.round((ship.speed / SHIP_CRUISE) * 100)}%`;
  hudNear.textContent = `${nearest.name} · ${Math.max(0, gap).toFixed(1)}`;
}

// ---------- Moving between solar system, surfaces and the cosmos ----------
let mode = 'solar'; // 'solar' | 'surface' | 'cosmos'
let activeScene = scene;
let switching = false;
document.body.dataset.mode = mode;
const fade = document.getElementById('fade');
const toastEl = document.getElementById('toast');
let toastTimer = 0;

function toast(message, seconds = 5) {
  toastEl.textContent = message;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), seconds * 1000);
}

// Fades to black, runs the change, then fades back in.
function transition(change) {
  if (switching) return;
  sound.whoosh();
  switching = true;
  fade.classList.add('on');
  setTimeout(() => {
    try {
      change();
    } finally {
      fade.classList.remove('on');
      switching = false;
    }
  }, 380);
}

function setMode(next, nextScene) {
  // The label renderer only updates the scene it draws, so hide the old labels.
  activeScene.traverse((o) => {
    if (o.isCSS2DObject) o.element.style.display = 'none';
  });
  mode = next;
  renderer.toneMappingExposure = next === 'surface' ? 1.05 : 1.25;
  sound.setPlace(next === 'solar' ? 'space' : next === 'surface' ? 'air' : 'cosmos');
  activeScene = nextScene;
  renderPass.scene = nextScene;
  document.body.dataset.mode = next;
  meteorBtn.disabled = next !== 'solar' || ship.active;
  controls.autoRotate = next === 'cosmos';
  controls.minDistance = next === 'cosmos' ? 25 : 1.5;
  controls.maxDistance = next === 'cosmos' ? COSMOS_MAX : 450;
}

// ----- Planet surfaces -----
const SURFACE_SPEED = 3.6; // the ship covers ground faster than it crosses space
const surfaces = new Map(); // built on first visit
let surface = null;
let surfacePlanet = null;
const leftFrom = new THREE.Vector3(); // direction from the planet to return to
const hudAltitude = document.getElementById('hud-altitude');
const hudBelow = document.getElementById('hud-below');
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const level = new THREE.Quaternion();

// `city` is a loaded CityWorld for real places; without it the planet's own surface is used.
function enterSurface(planet, city) {
  if (!ship.active) return; // left the ship during the fade
  leaveStreet();
  if (mode !== 'surface') leftFrom.copy(ship.group.position).sub(planet.position).normalize();
  if (!city && !surfaces.has(planet.id)) surfaces.set(planet.id, new Surface(planet.id));
  const previous = surface;
  surface = city ?? surfaces.get(planet.id);
  surfacePlanet = planet;
  setMode('surface', surface.scene);
  offerEntry(null);
  surface.scene.add(ship.group);
  previous?.dispose?.();
  ship.speedScale = city ? CITY_SPEED : SURFACE_SPEED;
  ship.edge = Infinity;
  crosshair.hidden = true;
  const start = city ? city.start() : findCoast(surface);
  ship.place(start.position, start.quaternion, SHIP_CRUISE * 0.7);
  hudCeiling.textContent = city ? `${(Math.round(city.ceiling / 10) * 100).toLocaleString('en')} m` : CEILING;
  cityRow.hidden = planet.id !== 'earth';
  streetRow.hidden = !city;
  document.body.classList.toggle('in-city', Boolean(city));
  if (city) showHour(true);
  credit.hidden = !city;
  document.getElementById('hud-place').textContent = city ? city.place.name : planet.name;
  if (city) {
    cityPick.value = PLACES.some((p) => p.name === city.place.name) ? city.place.name : '';
    toast(`Welcome to ${city.place.name}. The ground, the satellite picture and the building shapes are real. Buildings appear as they load.`, 8);
    return;
  }
  const around = planet.id === 'moon' ? '' : ` ${planet.name} is moving at ${planet.kms} km/s around the Sun.`;
  toast(`Welcome to ${planet.id === 'moon' ? 'the Moon' : planet.name}. ${surface.spec.facts}${around}`, 9);
}

// ----- Real places on Earth -----
const CITY_SPEED = 2.2;
const earthBody = bodies.find((b) => b.data.id === 'earth');
const earthObstacle = obstacles.find((o) => o.id === 'earth');
const hudCeiling = document.getElementById('hud-ceiling');
const cityRow = document.getElementById('city-row');
const cityPick = document.getElementById('city-pick');
const credit = document.getElementById('credit');
credit.innerHTML =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, OpenMapTiles, OpenFreeMap · Imagery: Esri, Maxar, Earthstar Geographics · Terrain: Mapzen, AWS';
cityPick.append(new Option('Choose a place', ''), ...PLACES.map((p) => new Option(p.name, p.name)));
cityPick.addEventListener('change', () => {
  const place = PLACES.find((p) => p.name === cityPick.value);
  cityPick.blur(); // give the keyboard back to the ship
  if (place) flyToPlace(place);
});

const satellites = new Satellites(earthBody.mesh.parent, softDot(), (sat) => showSatellite(sat));
function updateSatellites(dt) {
  const near = camera.position.distanceTo(earthBody.holder.position) < 45;
  satellites.update(paused ? 0 : dt, near, camera);
  for (const b of bodies) b.moons?.forEach((m) => (m.label.visible = b === focused));
}

// ----- One satellite's details -----
const satSearch = document.getElementById('sat-search');
const satKey = document.getElementById('sat-key');
const infoLink = document.getElementById('info-link');
let chosenSat = null;

for (const { name, colour } of Object.values(KINDS)) {
  const item = document.createElement('span');
  const dot = document.createElement('i');
  dot.style.background = colour;
  item.append(dot, name);
  satKey.append(item);
}

async function showSatellite(sat) {
  if (focused !== earthBody) return;
  chosenSat = sat;
  satellites.select(sat);
  const details = await loadDetails();
  if (chosenSat !== sat) return; // another one was clicked meanwhile
  const d = describe(sat, details[sat.id]);
  renderInfo(d);
  document.getElementById('close').textContent = '← Back to Earth';
  document.getElementById('info-stats').before(document.getElementById('info-fact')); // what it does comes first
  info.scrollTop = 0;
  infoLink.hidden = !d.website;
  if (d.website) infoLink.href = d.website;
  mapBtn.hidden = landBtn.hidden = true;
}

function forgetSatellite() {
  chosenSat = null;
  satellites.select(null);
  infoLink.hidden = true;
  infoLive.after(document.getElementById('info-fact'));
  document.getElementById('close').textContent = '← Overview';
}

let satNamesListed = false;
satSearch.addEventListener('focus', async () => {
  if (satNamesListed) return;
  satNamesListed = true;
  const list = await loadSatellites().catch(() => []);
  document.getElementById('sat-names').append(...list.map((s) => new Option(s.label && s.label !== s.name ? `${s.label} (${s.name})` : s.name)));
});
satSearch.addEventListener('change', async () => {
  const wanted = satSearch.value.trim().toUpperCase();
  if (!wanted) return;
  const list = await loadSatellites().catch(() => []);
  const names = (s) => [s.name, s.label ?? '', `${s.label} (${s.name})`].map((n) => n.toUpperCase());
  const match = list.find((s) => names(s).includes(wanted)) ?? list.find((s) => names(s).some((n) => n.startsWith(wanted))) ?? list.find((s) => names(s).some((n) => n.includes(wanted)));
  if (!match) {
    toast(`No satellite called “${satSearch.value.trim()}” in this list.`);
    return;
  }
  satSearch.value = '';
  satSearch.blur();
  showSatellite(match);
});

document.getElementById('sats-open').addEventListener('click', async () => {
  visit(earthBody);
  try {
    const { length } = await loadSatellites();
    toast(`The dots around Earth are ${length.toLocaleString('en')} real satellites. Click any dot to learn what it is, or search for one by name.`, 10);
  } catch {
    toast('The satellites could not be loaded. Please refresh the page.');
  }
});

// ----- Street level -----
const streetRow = document.getElementById('street-row');
const streetBtn = document.getElementById('street');
const timeBtn = document.getElementById('daytime');
const radioBtn = document.getElementById('radio');
const radar = document.getElementById('radar');
const hudStreet = document.getElementById('hud-street');
const street = new Street(ship, sound, radar, renderer.domElement);

// The city clock: a whole day passes in 24 minutes.
const HOURS = [8, 12.5, 18.6, 22]; // where the T key jumps to
const rain = new Rain();
const rainBtn = document.getElementById('rain');
let hour = 10;
let raining = false;
let wet = 0; // follows the weather slowly
let skyAge = 0;
let hourAge = 0;

// Applies the hour to the city. `now` also renews the reflections at once.
function showHour(now) {
  if (!surface?.real) return;
  surface.setHour(hour, 0.35 + wet * 0.6);
  if (now || skyAge > 20) {
    skyAge = 0;
    surface.reflectSky(renderer);
  }
  if (street.on) street.setLights();
  const minutes = Math.floor((hour % 1) * 60);
  timeBtn.textContent = `🕒 ${String(Math.floor(hour)).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${partOfDay(hour)}`;
}

function updateClock(dt) {
  hour = (hour + dt / 60) % 24;
  const target = raining ? 1 : 0;
  const before = wet;
  wet += THREE.MathUtils.clamp(target - wet, -dt / 9, dt / 4);
  surface.look.uWet.value = wet;
  skyAge += dt;
  hourAge += dt;
  if (hourAge > 0.5 || (before !== wet && hourAge > 0.1)) {
    hourAge = 0;
    showHour(wet !== before && skyAge > 1.5);
  }
  rain.update(surface.scene, time, camera, raining ? Math.min(1, wet * 2) : Math.max(0, wet - 0.5) * 2, surface.look.uSkyTint.value);
  sound.rain(raining ? wet : 0);
}

function toggleRain() {
  raining = !raining;
  rainBtn.textContent = raining ? '☀ Stop rain' : '🌧 Rain';
}

function setStreetUi(on) {
  document.body.classList.toggle('street', on);
  radar.hidden = !on;
  document.getElementById('law').hidden = !on;
  document.getElementById('hurt').classList.remove('on');
  document.getElementById('sight').hidden = true;
  renderer.domElement.style.cursor = 'default';
  streetBtn.textContent = on ? '🚀 Back to the ship' : '🚗 Drive here';
  ship.group.visible = ship.dust.visible = !on && ship.active;
}

function enterStreet(x, z) {
  if (!surface?.real || street.on) return false;
  if (!street.start(surface, x, z, camera)) {
    toast('No streets have loaded here yet. Fly closer to a town, or try again in a moment.');
    return false;
  }
  sound.engine(0);
  sound.setPlace('car');
  setStreetUi(true);
  showHour(true);
  toast(`You are driving in ${surface.place.name}. The streets, names and building shapes are real; the cars, people, police, shops and trees are added.`, 8);
  return true;
}

// Ends the drive without moving the ship.
function leaveStreet() {
  if (!street.on) return;
  street.stop();
  setStreetUi(false);
}

function toggleStreet() {
  if (mode !== 'surface' || !surface?.real || switching) return;
  const { position } = ship.group;
  transition(() => {
    if (!surface?.real) return;
    if (!street.on) {
      enterStreet(position.x, position.z);
      return;
    }
    const { x, z, yaw } = street.player;
    leaveStreet();
    sound.setPlace('air');
    position.set(x, Math.max(surface.groundAt(x, z), surface.roofAt(x, z)) + 14, z);
    ship.place(position, new THREE.Quaternion().setFromEuler(euler.set(-0.1, yaw, 0)), SHIP_CRUISE * 0.3);
  });
}

function changeTime() {
  if (!surface?.real) return;
  hour = HOURS.find((h) => h > hour + 0.2) ?? HOURS[0];
  showHour(true);
}

function toggleRadio() {
  radioBtn.textContent = sound.radio() ? 'Radio: on' : 'Radio: off';
}

for (const [btn, run] of [[streetBtn, toggleStreet], [timeBtn, changeTime], [rainBtn, toggleRain], [radioBtn, toggleRadio]]) {
  btn.addEventListener('click', () => {
    btn.blur(); // give the keyboard back to the car
    run();
  });
}
document.getElementById('drive').addEventListener('click', () => flyToPlace(PLACES[0], false, true));

const lawEls = Object.fromEntries(['stars', 'health', 'car-health', 'weapon'].map((id) => [id, document.getElementById(`law-${id}`)]));
let lawShown = '';
const hurtEl = document.getElementById('hurt');
const sightEl = document.getElementById('sight');
// Stars, health and weapon. The page is touched only when something changed.
function showLaw(law) {
  const { aiming } = street;
  sightEl.hidden = !aiming;
  sightEl.classList.toggle('on-target', Boolean(law.sighted));
  canvasEl.style.cursor = aiming ? 'none' : law.weapon ? 'crosshair' : 'default';
  hurtEl.classList.toggle('on', law.unhurt < 0.15 && law.health < 100);
  const ammo = law.ammo[law.weapon];
  const fading = law.stars && !law.seen && Math.floor(law.time * 3) % 2;
  const now = [law.stars, fading, Math.ceil(law.health), Math.ceil(law.carHealth), street.driving, law.weapon, ammo].join();
  if (now === lawShown) return;
  lawShown = now;
  lawEls.stars.textContent = '★'.repeat(law.stars) + '☆'.repeat(5 - law.stars);
  lawEls.stars.classList.toggle('wanted', law.stars > 0);
  lawEls.stars.style.opacity = fading ? 0.35 : 1;
  lawEls.stars.setAttribute('aria-label', `Wanted level ${law.stars} of 5`);
  lawEls.health.style.width = `${Math.max(0, law.health)}%`;
  lawEls['car-health'].style.width = `${Math.max(0, law.carHealth)}%`;
  lawEls['car-health'].closest('label').hidden = !street.driving;
  lawEls.weapon.textContent = `${law.weapon + 1} · ${WEAPONS[law.weapon].name}${Number.isFinite(ammo) ? ` · ${ammo}` : ''}`;
}

function updateStreet(dt) {
  const hit = street.update(dt);
  street.shadows(renderer);
  if (hit > 0.5) {
    sound.crash(hit);
    if (!reducedMotion) shake = Math.min(0.8, hit * 0.2);
  }
  if (street.note) toast(street.note);
  const { law } = street;
  if (law.message) {
    toast(law.message, 5);
    law.message = '';
    sound.setPlace(street.driving ? 'car' : 'foot');
  }
  if (law.shake) {
    if (!reducedMotion) shake = Math.max(shake, law.shake);
    law.shake = 0;
  }
  showLaw(law);
  hudSpeed.textContent = `${street.kmh} km/h`;
  hudStreet.textContent = street.name || '–';
  const { x, z } = street.player;
  ship.group.position.set(x, surface.groundAt(x, z) + 5, z);
  surface.update(time, ship.group.position, camera);
}

let loadingPlace = false;
// Loads a real place, then takes the ship there. `arriving` means the ship flew into Earth.
// `drive` starts in a car on the street instead of in the air.
async function flyToPlace(place, arriving = false, drive = false) {
  if (loadingPlace || switching) return;
  loadingPlace = true;
  toast(`Loading the real ${place.name}…`, 30);
  const wasFlying = ship.active;
  const city = new CityWorld(place);
  let loaded = true;
  try {
    await city.ready;
    // Streets follow a moment after the ground.
    for (let i = 0; drive && i < 60 && !city.tileAt(0, 0)?.roads; i++) await new Promise((r) => setTimeout(r, 100));
  } catch {
    loaded = false;
    city.dispose();
  }
  loadingPlace = false;
  if (wasFlying && !ship.active) {
    // The player left the ship while it was loading.
    if (loaded) city.dispose();
    toastEl.classList.remove('on');
    return;
  }
  if (!loaded) {
    toast(`${place.name} could not be loaded. Check your internet connection.`);
    if (arriving) transition(() => enterSurface(earthObstacle)); // the built-in Earth works offline
    return;
  }
  const go = () => {
    if (explorer.isOpen) explorer.close();
    if (!ship.active) boardShip();
    enterSurface(earthObstacle, city);
    if (drive) enterStreet(0, 0);
  };
  if (switching) city.dispose();
  else transition(go);
}

// Starts above land, on Earth with the sea ahead, so both are visible on arrival.
function findCoast(s) {
  const p = new THREE.Vector3();
  let yaw = 0.6;
  let found = false;
  for (let i = 0; i < 400 && !found; i++) {
    p.set((i * 137) % 1400, 0, (i * 311) % 1400);
    const h = s.groundAt(p.x, p.z);
    if (!s.spec.sea) break;
    if (h < 4 || h > 30) continue;
    for (let a = 0; a < 8 && !found; a++) {
      yaw = (a / 8) * TAU;
      const ahead = (d) => s.groundAt(p.x - Math.sin(yaw) * d, p.z - Math.cos(yaw) * d);
      found = ahead(160) < 0 && ahead(260) < 0 && ahead(560) > 8;
    }
  }
  p.y = s.floorAt(p.x, p.z) + 75;
  return { position: p, quaternion: new THREE.Quaternion().setFromEuler(euler.set(-0.16, yaw, 0)) };
}

function restoreShipToSpace() {
  leaveStreet();
  sound.rain(0);
  streetRow.hidden = true;
  scene.add(ship.group);
  ship.speedScale = 1;
  ship.edge = SPACE_EDGE;
  surface?.dispose?.();
  surface = null;
  credit.hidden = true;
}

function returnToSpace() {
  if (mode !== 'surface') return;
  const at = surfacePlanet.position;
  const from = at.clone().addScaledVector(leftFrom, surfacePlanet.radius + 2);
  const away = from.clone().add(leftFrom);
  restoreShipToSpace();
  setMode('solar', scene);
  crosshair.hidden = false;
  ship.place(from, level.setFromRotationMatrix(new THREE.Matrix4().lookAt(from, away, UP)), SHIP_CRUISE * 0.5);
}

const before = new THREE.Vector3();
function updateSurface(dt) {
  if (surface.real) updateClock(dt);
  if (street.on) {
    updateStreet(dt);
    return;
  }
  const { position, quaternion } = ship.group;
  before.copy(position);
  ship.update(dt, []);
  if (surface.blocked?.(before, position)) {
    // Bounce off the side of a building.
    position.copy(before);
    if (Math.abs(ship.speed) > 2) {
      sound.boom(0.6);
      if (!reducedMotion) shake = 0.8;
    }
    ship.speed *= -0.4;
    ship.group.updateMatrixWorld();
  }
  const floor = surface.floorAt(position.x, position.z, position.y);
  const clearance = 0.45;
  const grounded = position.y < floor + clearance;
  if (grounded) {
    if (Math.abs(ship.speed) > 7 && ship.turn.x <= 0.1) shake = Math.max(shake, 0.25);
    position.y = floor + clearance;
    // On the ground the nose follows the slope ahead, so the ship never digs in.
    euler.setFromQuaternion(quaternion);
    const reach = 7;
    const ahead = surface.floorAt(position.x - Math.sin(euler.y) * reach, position.z - Math.cos(euler.y) * reach, position.y);
    let slope = Math.atan2(ahead - floor, reach);
    if (slope < -0.7) slope = 0; // the edge of a roof or cliff: stay level
    if (euler.x < slope) {
      const ease = 1 - Math.exp(-dt * 8);
      euler.x += (slope - euler.x) * ease;
      euler.z -= euler.z * ease;
      quaternion.setFromEuler(euler);
    }
    if (!ship.boosting) ship.speed *= Math.exp(-dt * 0.5);
    ship.group.updateMatrixWorld();
  }
  ship.updateCamera(dt, camera);
  camera.position.y = Math.max(camera.position.y, surface.floorAt(camera.position.x, camera.position.z, camera.position.y) + 0.35);
  surface.update(time, position, camera);
  sound.engine(Math.min(2, Math.abs(ship.speed) / SHIP_CRUISE));

  const water = surface.isWater(position.x, position.z);
  const height = Math.max(0, position.y - floor - clearance);
  hudSpeed.textContent = surface.real
    ? `${Math.round(ship.speed * CITY_SPEED * 36).toLocaleString('en')} km/h` // 1 unit = 10 m
    : `${Math.round((ship.speed / SHIP_CRUISE) * 100)}%`;
  hudAltitude.textContent = surface.real ? `${Math.round(height * 10).toLocaleString('en')} m` : Math.round(height);
  const stopped = grounded && Math.abs(ship.speed) < 0.6;
  hudBelow.textContent = stopped ? (water ? 'floating on water' : 'landed') : water ? 'water' : 'land';
  if (surface.spec.gas) hudBelow.textContent = grounded ? 'skimming the clouds' : 'clouds';
  if (surface.onRoof?.(position.x, position.z, position.y)) hudBelow.textContent = stopped ? 'landed on a roof' : 'building';
  if (surface.real ? position.y - surface.groundAt(position.x, position.z) > surface.ceiling : position.y > CEILING) transition(returnToSpace);
}

landBtn.addEventListener('click', () => {
  const planet = focused && obstacles.find((o) => o.id === focused.data.id);
  if (!planet) return;
  if (planet.id === 'earth') {
    flyToPlace(nearestPlace(...facingPoint(earthBody)));
    return;
  }
  transition(() => {
    boardShip();
    enterSurface(planet);
  });
});

// ----- Real maps -----
const explorer = new Explorer(() => {
  if (!focused) return;
  // Step back a little, or the next scroll would open the map again.
  const p = focused.holder.position;
  camera.position.sub(p).setLength(focused.data.radius * 4).add(p);
}, (place, drive) => flyToPlace(place, false, drive));

// Latitude and longitude of the point on a planet that faces the camera.
function facingPoint(body, from = camera.position) {
  const p = body.mesh.worldToLocal(from.clone()).normalize();
  const lat = THREE.MathUtils.radToDeg(Math.asin(p.y));
  let lon = THREE.MathUtils.radToDeg(Math.atan2(p.z, -p.x)) - 180;
  if (lon < -180) lon += 360;
  return [THREE.MathUtils.clamp(lat, -80, 80), lon];
}

function openMap() {
  if (!focused || switching) return;
  const body = focused;
  if (touring) setTour(false);
  transition(() => explorer.open(body.data.id, facingPoint(body)));
}
mapBtn.addEventListener('click', openMap);

// ----- Comparison table -----
const compare = document.getElementById('compare');
{
  const columns = ['', 'Coldest', 'Hottest', 'Orbit speed', 'Spin speed', 'Gravity', 'Day', 'Year', 'Moons'];
  const table = compare.querySelector('table');
  const row = (parent, cells, tag) => {
    const tr = parent.insertRow();
    cells.forEach((text, i) => {
      const cell = document.createElement(i === 0 ? 'th' : tag);
      cell.textContent = text ?? '–';
      tr.append(cell);
    });
  };
  row(table.createTHead(), columns, 'th');
  const body = table.createTBody();
  for (const d of [SUN, ...PLANETS]) {
    row(body, [d.name, d.coldest[0], d.hottest[0], `${d.kms} km/s`, d.spinSpeed, d.gravity, d.stats.Day ?? d.stats.Rotation, d.stats.Year, d.stats.Moons], 'td');
  }
}
document.getElementById('compare-open').addEventListener('click', () => compare.showModal());

// ----- Larger scales -----
const COSMOS_MAX = 330;
let cosmos = null; // built on first visit
let cosmosLevel = -1;
let arrival = null; // opening camera move

const scaleNav = document.getElementById('scales');
const scaleButtons = ['Solar System', ...LEVELS.map((l) => l.name)].map((name, i) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = name;
  btn.addEventListener('click', () => goToScale(i - 1));
  scaleNav.appendChild(btn);
  return btn;
});
scaleButtons[0].classList.add('active');

// -1 is the solar system; 0 and up are the cosmos levels.
function goToScale(next) {
  if (next < 0) {
    visit(null);
    return;
  }
  if (switching || (mode === 'cosmos' && next === cosmosLevel)) return;
  transition(() => enterCosmos(next));
}

function enterCosmos(next) {
  if (touring) setTour(false);
  if (ship.active) leaveShip();
  if (focused) focused.label.visible = true;
  focused = null;
  tween = null;
  pendingMeteor = false;
  cosmos ??= new Cosmos(softDot(), (l) => goToScale(l - 1));
  const outward = next > cosmosLevel;
  cosmosLevel = next;
  cosmos.show(next);
  sound.arrive(next);
  setMode('cosmos', cosmos.scene);
  scaleButtons.forEach((b, i) => b.classList.toggle('active', i === next + 1));
  showInfo(null);
  renderInfo(LEVELS[next]);
  info.hidden = false;
  // Going outward starts beside "you are here"; coming back in starts far away.
  const to = new THREE.Vector3(...LEVELS[next].home);
  const you = cosmos.home[next];
  const from = outward ? you.clone().addScaledVector(to, 0.16) : to.clone().setLength(COSMOS_MAX);
  arrival = { t: 0, from, to, look: outward ? you : ORIGIN };
  controls.enabled = false;
}

function updateCosmos(dt) {
  if (arrival) {
    arrival.t = Math.min(1, arrival.t + dt / 2.8);
    const e = 1 - Math.pow(1 - arrival.t, 3);
    camera.position.lerpVectors(arrival.from, arrival.to, e);
    controls.target.lerpVectors(arrival.look, ORIGIN, e);
    if (arrival.t >= 1) {
      arrival = null;
      controls.enabled = true;
    }
  }
  controls.autoRotateSpeed = 0.35;
  controls.update(dt);
}

// Back to the solar system from anywhere, without moving the camera smoothly.
function enterSolar() {
  if (mode === 'surface') restoreShipToSpace();
  if (ship.active) leaveShip();
  arrival = null;
  cosmosLevel = -1;
  setMode('solar', scene);
  scaleButtons.forEach((b, i) => b.classList.toggle('active', i === 0));
  controls.target.set(0, 0, 0);
  camera.position.copy(HOME_CAMERA).multiplyScalar(0.45);
  showInfo(null);
}

// Scrolling past the limit of one scale moves to the next.
let pushed = 0;
renderer.domElement.addEventListener(
  'wheel',
  (e) => {
    if (ship.active) {
      // The wheel moves the camera; zooming out past the limit leaves the planet.
      const atLimit = ship.zoomTarget >= MAX_ZOOM && e.deltaY > 0;
      ship.zoomTarget = THREE.MathUtils.clamp(ship.zoomTarget * Math.exp(e.deltaY * 0.0012), 0.7, MAX_ZOOM);
      pushed = atLimit && mode === 'surface' ? pushed + e.deltaY : 0;
      if (pushed >= 250) {
        pushed = 0;
        transition(returnToSpace);
      }
      return;
    }
    if (focused && controls.enabled && e.deltaY > 0 && camera.position.distanceTo(controls.target) > 90) {
      focusOn(null); // zoomed far out from a planet: back to the whole system
      return;
    }
    if (focused && controls.enabled && e.deltaY < 0) {
      // Zooming right in to a planet opens its map.
      const near = camera.position.distanceTo(controls.target) < focused.data.radius * 1.55;
      pushed = near ? pushed + Math.abs(e.deltaY) : 0;
      if (pushed >= 250) {
        pushed = 0;
        // Earth goes straight into the real 3D map; its flat map has a button.
        if (focused === earthBody) flyToPlace(nearestPlace(...facingPoint(earthBody)));
        else openMap();
      }
      return;
    }
    const free = controls.enabled && !ship.active && !focused && !tween && !arrival && !switching;
    const d = camera.position.distanceTo(controls.target);
    const out = e.deltaY > 0 && d > controls.maxDistance * 0.97;
    const inward = e.deltaY < 0 && mode === 'cosmos' && d < controls.minDistance * 1.06;
    if (!free || !(out || inward)) {
      pushed = 0;
      return;
    }
    pushed += Math.abs(e.deltaY);
    if (pushed < 250) return;
    pushed = 0;
    if (out && cosmosLevel < LEVELS.length - 1) goToScale(cosmosLevel + 1);
    if (inward) goToScale(cosmosLevel - 1);
  },
  { passive: true }
);

// ---------- Guided tour ----------
const TOUR_STOP_SECONDS = 9;
const tourBtn = document.getElementById('tour');
let touring = false;
let tourClock = 0;
let tourIndex = 0;

function setTour(on) {
  touring = on;
  tourBtn.textContent = on ? 'Stop tour' : 'Start tour';
  tourBtn.classList.toggle('active', on);
  if (on) {
    tourIndex = 0;
    tourClock = 0;
    focusOn(bodies[0], 2.6);
  }
}

function updateTour(dt) {
  if (!touring) return;
  tourClock += dt;
  if (tourClock < TOUR_STOP_SECONDS) return;
  tourClock = 0;
  tourIndex++;
  if (tourIndex < bodies.length) {
    focusOn(bodies[tourIndex], 2.6);
  } else {
    setTour(false);
    focusOn(null, 3);
  }
}

// Any manual choice of destination ends the tour.
function visit(body) {
  if (touring) setTour(false);
  if (mode !== 'solar') {
    transition(() => {
      enterSolar();
      focusOn(body);
    });
    return;
  }
  focusOn(body);
}

// ---------- UI ----------
tourBtn.addEventListener('click', () => {
  if (touring) visit(null);
  else if (mode === 'solar') setTour(true);
  else {
    transition(() => {
      enterSolar();
      setTour(true);
    });
  }
});
meteorBtn.addEventListener('click', () => launchMeteor());
const soundBtn = document.getElementById('sound');
soundBtn.addEventListener('click', () => {
  showSound(sound.toggle());
});

const showSound = (on) => (soundBtn.textContent = on ? 'Sound: on' : 'Sound: off');
// Browsers allow sound only after a click or key press, so it starts with the first one.
const startSound = (e) => {
  window.removeEventListener('pointerdown', startSound);
  window.removeEventListener('keydown', startSound);
  if (sound.on || e.target === soundBtn) return;
  showSound(sound.toggle());
};
window.addEventListener('pointerdown', startSound);
window.addEventListener('keydown', startSound);
document.addEventListener('click', (e) => e.target.closest?.('button, input, select') && sound.click());
document.addEventListener('pointerover', (e) => e.target.closest?.('button') && !e.target.closest('button').contains(e.relatedTarget) && sound.tick());

const info = document.getElementById('info');
const navButtons = new Map();

let arrivedAt = 0;

// Real distance covered since the visitor arrived, at the body's real speed.
function updateLiveDistance() {
  if (!focused) return;
  if (chosenSat) {
    const at = locate(chosenSat.rec);
    if (at) infoLive.textContent = `Right now: ${Math.round(at.height).toLocaleString('en')} km above ${Math.abs(at.lat).toFixed(1)}° ${at.lat < 0 ? 'S' : 'N'}, ${Math.abs(at.lon).toFixed(1)}° ${at.lon < 0 ? 'W' : 'E'}, moving at ${at.speed.toFixed(2)} km/s.`;
    return;
  }
  const km = Math.round(((performance.now() - arrivedAt) / 1000) * focused.data.kms);
  infoLive.textContent = `${focused.data.name} has moved ${km.toLocaleString('en')} km since you arrived`;
  if (focused === earthBody && satellites.count) infoLive.textContent += `. ${satellites.count} real satellites shown, at ${TIME_SPEED}× speed.`;
}

function showInfo(body) {
  forgetSatellite();
  satSearch.hidden = satKey.hidden = body !== earthBody;
  arrivedAt = performance.now();
  infoLive.textContent = '';
  mapBtn.hidden = !body;
  landBtn.textContent = body && SURFACES[body.data.id]?.gas ? 'Fly through the clouds' : body === earthBody ? 'Explore Earth in 3D' : 'Fly over the surface';
  mapBtn.textContent = body === earthBody ? 'Search the flat map' : 'Open real map';
  landBtn.hidden = !body || !SURFACES[body.data.id];
  navButtons.forEach((btn, b) => btn.classList.toggle('active', b === body));
  if (!body) {
    info.hidden = true;
    return;
  }
  renderInfo(body.data);
}

function renderInfo(d) {
  document.getElementById('info-name').textContent = d.name;
  document.getElementById('info-type').textContent = d.type;
  document.getElementById('info-fact').textContent = d.fact;
  document.getElementById('info-temp').hidden = !d.coldest;
  if (d.coldest) {
    document.getElementById('cold').textContent = d.coldest[0];
    document.getElementById('cold-where').textContent = d.coldest[1];
    document.getElementById('hot').textContent = d.hottest[0];
    document.getElementById('hot-where').textContent = d.hottest[1];
  }
  const stats = document.getElementById('info-stats');
  stats.replaceChildren();
  for (const [key, value] of Object.entries({
    ...(d.spinSpeed && { 'Orbit speed': `${d.kms} km/s`, 'Spin speed': d.spinSpeed }),
    ...d.stats,
    ...(d.gravity && { Gravity: d.gravity, Atmosphere: d.air }),
  })) {
    const dt = document.createElement('dt');
    dt.textContent = key;
    const dd = document.createElement('dd');
    dd.textContent = value;
    stats.append(dt, dd);
  }
  info.hidden = false;
}

const nav = document.getElementById('planets');
for (const body of bodies) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = body.data.name;
  btn.addEventListener('click', () => visit(body));
  nav.appendChild(btn);
  navButtons.set(body, btn);
}

document.getElementById('close').addEventListener('click', () => (chosenSat ? showInfo(earthBody) : visit(null)));
window.addEventListener('keydown', (e) => {
  if (compare.open) return; // the dialog handles its own keys
  if (e.target.matches?.('input[type="search"]') && e.key !== 'Escape') return; // typing a name
  if (explorer.isOpen) {
    if (e.key === 'Escape') explorer.close();
    return;
  }
  if (e.key === 'Escape') visit(null);
  if (e.key === 'm') launchMeteor();
  if (e.key === 'Enter' && ship.active && enterable && !e.repeat) {
    e.preventDefault();
    enterPlanet(enterable);
  }
  if (mode === 'surface' && surface?.real && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (e.code === 'KeyV') toggleStreet();
    if (e.code === 'KeyT') changeTime();
    if (e.code === 'KeyN') toggleRain();
    if (street.on && e.code === 'KeyR') toggleRadio();
    if (street.on && e.code === 'KeyH') street.horn();
    if (street.on && /^Digit[1-4]$/.test(e.code)) toast(street.law.choose(Number(e.code.at(-1)) - 1), 1.5);
    if (street.on && e.code === 'KeyG') {
      toast(street.swap(), 6);
      sound.setPlace(street.driving ? 'car' : 'foot');
    }
  }
  if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey) toggleShip();
  if (e.key === ' ' && !ship.active && e.target === document.body) togglePause();
});

const pauseBtn = document.getElementById('pause');
function togglePause() {
  paused = !paused;
  pauseBtn.textContent = paused ? 'Play' : 'Pause';
}
pauseBtn.addEventListener('click', togglePause);

const speedInput = document.getElementById('speed');
const speedValue = document.getElementById('speed-value');
function updateSpeed() {
  // Exponential slider: 0.5 to 400 simulated days per second.
  daysPerSecond = 0.5 * Math.pow(800, speedInput.value / 100);
}
speedInput.addEventListener('input', updateSpeed);
updateSpeed();

document.getElementById('toggle-orbits').addEventListener('change', (e) => {
  orbitLines.visible = e.target.checked;
});
document.getElementById('toggle-labels').addEventListener('change', (e) => {
  labelRenderer.domElement.style.display = e.target.checked ? '' : 'none';
});

const elapsed = document.getElementById('elapsed');

// ---------- Picking ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downAt = null;

function bodyUnderPointer(e) {
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(pickTargets, false)[0];
  return hit ? hit.object.userData.body : null;
}

const canvasEl = renderer.domElement;
const pointerCursor = (body) => (!body ? 'grab' : body === focused ? 'crosshair' : 'pointer');
canvasEl.addEventListener('pointerdown', (e) => {
  if (ship.active && e.button === 0) ship.mouseFire = true;
  downAt = { x: e.clientX, y: e.clientY };
});
canvasEl.addEventListener('pointerup', (e) => {
  if (!downAt || ship.active || mode !== 'solar') return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
  downAt = null;
  if (moved > 5) return; // it was a drag, not a click
  const sat = focused === earthBody && satellites.pick(camera, e.clientX, e.clientY);
  if (sat) {
    showSatellite(sat);
    return;
  }
  const body = bodyUnderPointer(e);
  if (!body) return;
  if (body !== focused) {
    visit(body);
    return;
  }
  const hit = raycaster.intersectObject(body.mesh, false)[0];
  if (hit) launchMeteor(hit.point.sub(body.holder.position).normalize());
});
for (const type of ['pointerup', 'pointercancel']) {
  window.addEventListener(type, () => (ship.mouseFire = false));
}
canvasEl.addEventListener('pointermove', (e) => {
  if (e.buttons || ship.active || mode !== 'solar') return;
  const overSatellite = focused === earthBody && satellites.pick(camera, e.clientX, e.clientY);
  canvasEl.style.cursor = overSatellite ? 'pointer' : pointerCursor(bodyUnderPointer(e));
});

// ---------- Resize + loop ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
});

// Lowers the drawing resolution when frames are slow, so flying stays smooth.
const fullRatio = renderer.getPixelRatio();
let ratio = fullRatio;
let sampleTime = 0;
let sampleFrames = 0;
function adaptResolution(seconds) {
  if (explorer.isOpen) return;
  if (seconds > 0.5) return; // the tab was in the background, or a world was being built
  sampleTime += seconds;
  sampleFrames++;
  if (sampleTime < 2) return;
  const fps = sampleFrames / sampleTime;
  sampleTime = sampleFrames = 0;
  // Shadows are the first thing to go on a computer that cannot keep up.
  if (fps < 24 && street.on && ratio <= fullRatio * 0.65) street.shadowsOn = false;
  if (fps >= 42 || ratio <= fullRatio * 0.65) return;
  ratio = Math.max(fullRatio * 0.65, ratio * 0.85);
  renderer.setPixelRatio(ratio);
  composer.setPixelRatio(ratio);
}

// Look up the street data early, so the first city opens faster.
setTimeout(() => streetDataAddress().catch(() => {}), 2500);

let lastTime = performance.now();
let time = 0;
placeBodies();
focusOn(null, 4.5);

renderer.setAnimationLoop(() => {
  const now = performance.now();
  // A place is loading: draw rarely and leave the computer free to prepare it.
  if (loadingPlace && now - lastTime < 200) return;
  if (!loadingPlace) adaptResolution((now - lastTime) / 1000);
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;
  if (explorer.isOpen) return; // the map covers everything, so save the work
  time += dt;
  if (mode === 'cosmos') {
    updateCosmos(dt);
    draw(dt);
    return;
  }
  if (mode === 'surface') {
    updateSurface(dt);
    draw(dt);
    return;
  }
  updateLiveDistance();
  // While visiting a planet, time slows so one orbit takes at least 90 seconds.
  const limit = ship.active ? FLIGHT_DAYS_PER_SECOND : focused?.data.periodDays ? focused.data.periodDays / 90 : Infinity;
  rate += (Math.min(daysPerSecond, limit) - rate) * Math.min(1, dt * 3);
  speedValue.textContent = `${rate < 10 ? rate.toFixed(1) : Math.round(rate)} days/sec`;
  if (!paused) {
    simDays += dt * rate;
    spinBodies(dt);
  }
  placeBodies();
  belt.rotation.y = (simDays / 1700) * TAU;
  comet.update(simDays, time, renderer.domElement.height);
  bodies[0].mesh.material.uniforms.uTime.value = time;
  updateTour(dt);
  updateShip(dt);
  updateCamera(dt);
  updateSatellites(dt);
  impacts.update(dt);
  elapsed.textContent = `${(simDays / 365.25).toFixed(2)} Earth years`;
  draw(dt);
});

function draw(dt) {
  // Shake is applied only for this frame, so it never disturbs the controls.
  const steady = camera.position.clone();
  if (shake > 0.01 && (focused || ship.active)) {
    camera.position.add(tmp.randomDirection().multiplyScalar(shake * (focused ? focused.data.radius : 1) * 0.07));
    shake *= Math.exp(-dt * 4);
  }
  composer.render(dt);
  labelRenderer.render(activeScene, camera);
  camera.position.copy(steady);
}
