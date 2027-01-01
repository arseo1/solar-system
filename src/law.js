// Trouble in the city: weapons, health, a wanted level of up to five stars, and the
// police who come after you. Hits spray blood, and it stains the ground for a while.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// range in units (10 m), pause between shots in seconds
export const WEAPONS = [
  { name: 'No weapon', range: 0.24, damage: 40, pause: 0.45, ammo: Infinity },
  { name: 'Pistol', range: 13, damage: 42, pause: 0.34, ammo: Infinity, sound: 1 },
  { name: 'Machine gun', range: 15, damage: 20, pause: 0.09, ammo: 240, sound: 0.7 },
  { name: 'Rockets', range: 30, damage: 0, pause: 1.1, ammo: 10, sound: 1.4 },
];
const STARS_AT = [1, 4, 9, 16, 26]; // trouble needed for each star
const UNITS = [0, 1, 2, 4, 5, 6]; // police cars for each number of stars
const COPS = 6;
const OFFICERS = 8;
const TRACERS = 14;
const SPARKS = 260;
const DROPS = 160;
const STAINS = 48;
const STAIN_LIFE = 45; // seconds
const SEEN_WITHIN = 11;
const UP = new THREE.Vector3(0, 1, 0);

const clamp = THREE.MathUtils.clamp;
const turnTo = (from, to, most) => from + clamp(Math.atan2(Math.sin(to - from), Math.cos(to - from)), -most, most);
const yawOf = (x, z) => Math.atan2(-x, -z);
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// An uneven splash: one blot with smaller drops thrown out around it.
function splatTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  const dot = (x, y, r) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fill();
  };
  dot(64, 64, 27);
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4;
    const d = 20 + ((i * 37) % 38);
    dot(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, Math.max(1.2, 13 - d * 0.19));
  }
  return new THREE.CanvasTexture(canvas);
}

export class Law {
  // `kit` has the models and painting helper made by the street.
  constructor(street, kit) {
    this.street = street;
    this.v = new THREE.Vector3();
    this.w = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.m = new THREE.Matrix4();
    this.one = new THREE.Vector3(1, 1, 1);
    this.hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    this.build(kit);
    this.reset();
  }

  build({ carGeometry, paint, personGeometry, personMaterial, shiny, glow, lightGeometry }) {
    const { group } = this.street;
    const box = (w, h, l, x, y, z, colour) => paint(new THREE.BoxGeometry(w, h, l).translate(x, y, z), colour);
    const many = (geometry, material, count) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.frustumCulled = false;
      for (let i = 0; i < count; i++) mesh.setMatrixAt(i, this.hidden);
      group.add(mesh);
      return mesh;
    };
    this.copMesh = many(
      mergeGeometries([
        carGeometry(),
        box(0.003, 0.05, 0.17, 0.0905, 0.06, 0.02, '#0a0b10'), box(0.003, 0.05, 0.17, -0.0905, 0.06, 0.02, '#0a0b10'),
        box(0.12, 0.003, 0.1, 0, 0.086, -0.15, '#0a0b10'), box(0.1, 0.008, 0.024, 0, 0.138, 0.045, '#15161a'),
      ]),
      shiny, COPS
    );
    for (let i = 0; i < COPS; i++) this.copMesh.setColorAt(i, new THREE.Color('#aeb4bf'));
    this.copLights = many(lightGeometry(), glow, COPS);
    this.red = new THREE.MeshBasicMaterial();
    this.blue = new THREE.MeshBasicMaterial();
    this.redMesh = many(new THREE.BoxGeometry(0.042, 0.012, 0.02).translate(-0.026, 0.147, 0.045), this.red, COPS);
    this.blueMesh = many(new THREE.BoxGeometry(0.042, 0.012, 0.02).translate(0.026, 0.147, 0.045), this.blue, COPS);

    const officer = personGeometry();
    this.gait = new THREE.InstancedBufferAttribute(new Float32Array(OFFICERS * 2), 2);
    officer.setAttribute('gait', this.gait);
    this.officerMesh = many(officer, personMaterial(), OFFICERS);
    for (let i = 0; i < OFFICERS; i++) this.officerMesh.setColorAt(i, new THREE.Color('#1b2c5e'));

    const gunShape = (length, height) => mergeGeometries([
      paint(new THREE.CapsuleGeometry(0.0068, 0.062, 2, 6).rotateX(Math.PI / 2).translate(0, 0, -0.026), '#8a5536'),
      box(0.005, 0.012, 0.007, 0, 0, -0.062, '#17181c'), box(0.006, height, length, 0, 0.007, -0.062 - length / 2 + 0.006, '#22242a'),
    ]);
    const metal = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.guns = [null, gunShape(0.026, 0.006), gunShape(0.05, 0.009), gunShape(0.11, 0.017)].map((g) => {
      if (!g) return null;
      const mesh = new THREE.Mesh(g, metal);
      mesh.visible = false;
      group.add(mesh);
      return mesh;
    });

    // Bullet trails
    this.trail = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRACERS * 6), 3)),
      new THREE.LineBasicMaterial({ color: new THREE.Color(2.2, 1.7, 0.9), transparent: true, opacity: 0.75, depthWrite: false })
    );
    this.trail.frustumCulled = false;
    // Sparks, smoke and fire
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3).fill(-999), 3));
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    this.sparkMesh = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ map: this.street.dot, size: 0.11, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.sparkMesh.frustumCulled = false;
    this.rocketMesh = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.07, 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 1.2, 0.5) }));
    // Blood in the air and on the ground
    const dropGeo = new THREE.BufferGeometry();
    dropGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 3).fill(-999), 3));
    this.dropMesh = new THREE.Points(dropGeo, new THREE.PointsMaterial({ map: this.street.dot, size: 0.026, transparent: true, depthWrite: false }));
    this.dropMesh.frustumCulled = false;
    this.stainMesh = many(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: splatTexture(), color: 0x6e0509, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -14 }),
      STAINS
    );
    group.add(this.dropMesh);

    this.heli = new THREE.Group();
    const hull = mergeGeometries([
      paint(new THREE.SphereGeometry(0.16, 14, 10).scale(0.8, 0.85, 1.4), '#1a2340'), paint(new THREE.SphereGeometry(0.13, 12, 8).scale(0.85, 0.75, 1).translate(0, 0.01, -0.13), '#0a1016'),
      box(0.035, 0.04, 0.42, 0, 0.03, 0.38, '#1a2340'), box(0.012, 0.13, 0.07, 0, 0.09, 0.57, '#e8ebf2'), box(0.02, 0.06, 0.02, 0, 0.15, 0, '#333'),
      box(0.012, 0.012, 0.4, -0.1, -0.17, 0, '#555'), box(0.012, 0.012, 0.4, 0.1, -0.17, 0, '#555'),
    ]);
    this.rotor = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.006, 0.035), new THREE.MeshBasicMaterial({ color: 0x15171c, transparent: true, opacity: 0.6 }));
    this.rotor.position.y = 0.185;
    this.ray = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1, 24, 1, true).translate(0, -0.5, 0),
      new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    this.heli.add(new THREE.Mesh(hull, metal), this.rotor);
    group.add(this.trail, this.sparkMesh, this.rocketMesh, this.heli, this.ray);
  }

  reset() {
    this.health = 100;
    this.carHealth = 100;
    this.trouble = 0;
    this.stars = 0;
    this.hiding = 0; // seconds since the police last saw the player
    this.unhurt = 0;
    this.arrest = 0;
    this.weapon = this.weapon ?? 0;
    this.ammo = WEAPONS.map((w) => w.ammo);
    this.wait = 0;
    this.time = 0;
    this.cars = Array.from({ length: COPS }, () => ({ live: false, cop: true }));
    this.officers = Array.from({ length: OFFICERS }, () => ({ live: false }));
    this.tracers = [];
    this.sparks = Array.from({ length: SPARKS }, () => ({ life: 0 }));
    this.nextSpark = 0;
    this.drops = Array.from({ length: DROPS }, () => ({ live: false }));
    this.nextDrop = 0;
    this.stains = Array.from({ length: STAINS }, () => ({ age: STAIN_LIFE }));
    this.nextStain = 0;
    this.rocket = null;
    this.sighted = null;
    this.wrecks = [];
    this.heli.visible = this.ray.visible = this.rocketMesh.visible = false;
    this.message = '';
  }

  choose(i) {
    this.weapon = i;
    this.street.trigger = false;
    if (!i) this.street.lower();
    this.street.sound.door();
    return WEAPONS[i].name;
  }

  // ----- Wanted level -----
  crime(amount) {
    const before = this.stars;
    this.trouble = Math.min(34, this.trouble + amount);
    this.stars = STARS_AT.filter((n) => this.trouble >= n).length;
    this.hiding = 0;
    if (this.stars > before) this.message = before ? `Wanted level: ${this.stars} stars.` : 'The police are after you! Get out of their sight to escape.';
  }

  hurt(amount) {
    if (this.health <= 0) return;
    this.health -= amount;
    this.unhurt = 0;
    this.bleed(this.street.player, 0, 0, 6);
    this.street.sound.flesh(0);
    if (this.health <= 0) this.over('You were knocked out. You wake up a few streets away.');
  }

  // Ends the chase: the player starts again on foot nearby.
  over(text) {
    const { street } = this;
    const { x, z } = street.player;
    const away = Math.random() * Math.PI * 2;
    const near = street.city.nearestRoad(x + Math.cos(away) * 22, z + Math.sin(away) * 22, 40, (r) => r.rank > 0 && r.rank < 5) ?? street.city.nearestRoad(x, z, 90);
    const weapon = this.weapon;
    this.reset();
    this.weapon = weapon;
    for (const p of street.people) p.down = 0;
    street.driving = false;
    if (near) {
      const { p, count, half } = near.road;
      const i = Math.min(near.i, count - 2) * 2;
      const length = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) || 1;
      const [hx, hz] = [(p[i + 2] - p[i]) / length, (p[i + 3] - p[i + 1]) / length];
      Object.assign(street.walker, { x: p[i] - hz * (half + 0.13), z: p[i + 1] + hx * (half + 0.13), yaw: yawOf(hx, hz), speed: 0 });
      // A car waits at the kerb.
      Object.assign(street.car, { x: p[i] - hz * half * 0.6 + hx * 0.5, z: p[i + 1] + hx * half * 0.6 + hz * 0.5, yaw: yawOf(hx, hz), vx: 0, vz: 0 });
    }
    street.fresh = true;
    street.planted = null;
    this.message = text;
  }

  // ----- Shooting -----
  // True if no building stands between two points.
  clearLine(a, b) {
    const length = far(a, b);
    for (let d = 0.1; d < length; d += 0.12) {
      const k = d / length;
      if (this.street.solid(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)) return false;
    }
    return true;
  }

  // Everyone and everything that can be hit: [object, kind, size]
  *targets() {
    for (const o of this.officers) if (o.live && !o.down) yield [o, 'officer', 0.05];
    for (const p of this.street.people) if (p.live && !p.down && p.x !== undefined) yield [p, 'person', 0.05];
    for (const c of this.cars) if (c.live) yield [c, 'car', 0.15];
    for (const c of this.street.traffic) if (c.live && c.x !== undefined && !c.burnt) yield [c, 'car', 0.15];
    for (const c of this.street.parked) if (c.live && !c.burnt) yield [c, 'car', 0.15];
  }

  // Aim help for the keyboard and fists: the best target near the middle of the view.
  findTarget(range) {
    const from = this.street.player;
    const yaw = this.street.viewYaw + this.street.orbit.yaw;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    let best = null;
    let score = Infinity;
    for (const [o, kind, size] of this.targets()) {
      const d = far(o, from);
      if (d > range || d < 1e-3) continue;
      const off = Math.acos(clamp(((o.x - from.x) * fx + (o.z - from.z) * fz) / d, -1, 1));
      if (off > (this.weapon ? 0.2 + size / d : 1)) continue;
      // Police first, then people; cars only when right ahead.
      const s = off * 9 + d * 0.25 + (kind === 'car' ? (o.cop ? 1.5 : 4) : kind === 'person' ? 1 : 0);
      if (s < score && this.clearLine(from, o)) {
        score = s;
        best = { o, kind };
      }
    }
    return best;
  }

  // How far something flies from a to b before it meets a building or the ground, 0 to 1.
  flight(a, b) {
    const { street } = this;
    const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    for (let d = 0.1; d < length; d += 0.1) {
      const k = d / length;
      const x = a.x + (b.x - a.x) * k;
      const y = a.y + (b.y - a.y) * k;
      const z = a.z + (b.z - a.z) * k;
      if (y < street.height(x, z) || (street.solid(x, z) && y < street.city.roofAt(x, z))) return k;
    }
    return 1;
  }

  // What the mouse points at: { x, y, z, o, kind }. While aiming that is the middle of the screen.
  underSight(range) {
    const { street } = this;
    const { camera, player } = street;
    const eye = camera.position;
    const way = this.v.set(street.aiming ? 0 : street.cursor.x, street.aiming ? 0 : street.cursor.y, 0.5).unproject(camera).sub(eye).normalize();
    // Start level with the player, so nothing between them and the camera counts.
    const skip = Math.max(0, (player.x - eye.x) * way.x + (player.z - eye.z) * way.z);
    const start = { x: eye.x + way.x * skip, y: eye.y + way.y * skip, z: eye.z + way.z * skip };
    const end = { x: start.x + way.x * range, y: start.y + way.y * range, z: start.z + way.z * range };
    let reach = range * this.flight(start, end);
    let best = null;
    for (const [o, kind, size] of this.targets()) {
      const dx = o.x - start.x;
      const dy = street.height(o.x, o.z) + (kind === 'car' ? 0.07 : 0.09) - start.y;
      const dz = o.z - start.z;
      const t = dx * way.x + dy * way.y + dz * way.z;
      if (t < 0 || t > reach + 0.1) continue;
      const slack = 0.008 + t * 0.004; // a little forgiveness far away
      if (Math.hypot(dx - way.x * t, dz - way.z * t) > size + slack || Math.abs(dy - way.y * t) > 0.085 + slack) continue;
      reach = t;
      best = { o, kind };
    }
    return { x: start.x + way.x * reach, y: start.y + way.y * reach, z: start.z + way.z * reach, ...best };
  }

  // `help` picks a target near the middle of the view, for firing with the keyboard.
  fire(help) {
    const { street } = this;
    const w = WEAPONS[this.weapon];
    if (this.wait > 0 || this.health <= 0) return;
    if (this.ammo[this.weapon] <= 0) {
      this.message = `No ammunition left for the ${w.name.toLowerCase()}. Take some from a fallen officer.`;
      this.wait = 0.6;
      return;
    }
    if (!this.weapon && street.driving) return;
    this.wait = w.pause;
    this.ammo[this.weapon]--;
    const from = street.player;
    const yaw = street.viewYaw + street.orbit.yaw;
    const height = street.height(from.x, from.z) + (street.driving ? 0.15 : 0.115);
    if (!this.weapon) {
      street.walker.yaw = street.viewYaw = yaw;
      street.orbit.yaw = 0;
      const near = this.findTarget(w.range);
      street.sound.punch(Boolean(near));
      if (near) this.strike(near, w.damage);
      return;
    }
    let to;
    if (help) {
      const near = this.findTarget(w.range);
      to = near
        ? { ...near, x: near.o.x, y: street.height(near.o.x, near.o.z) + 0.09, z: near.o.z }
        : { x: from.x - Math.sin(yaw) * w.range, y: height, z: from.z - Math.cos(yaw) * w.range };
    } else to = this.underSight(w.range);

    const length = Math.hypot(to.x - from.x, to.y - height, to.z - from.z) || 1;
    const hx = (to.x - from.x) / length;
    const hy = (to.y - height) / length;
    const hz = (to.z - from.z) / length;
    if (!street.driving && !street.aiming) {
      // The player turns to face the shot while the camera stays where it is.
      const facing = yawOf(hx, hz);
      street.orbit.yaw = yaw - facing;
      street.orbit.idle = 0;
      street.walker.yaw = street.viewYaw = facing;
    }
    street.sound.gun(this.weapon, 0);
    this.scare(from, 7);
    this.spark(from.x + hx * 0.13, height + hy * 0.13, from.z + hz * 0.13, 3, 0.25, [2.4, 1.6, 0.7]);
    if (this.weapon === 3) {
      this.rocket = { x: from.x + hx * 0.2, y: height + hy * 0.2, z: from.z + hz * 0.2, hx, hy, hz, left: w.range };
      return;
    }
    // The gun is beside the camera, so a corner can still be in the way of the bullet.
    const muzzle = { x: from.x, y: height, z: from.z };
    const part = this.flight(muzzle, to);
    const aim = to.o && part * length > length - 0.15 ? to : null;
    const reach = part * length;
    const end = [from.x + hx * reach, height + hy * reach, from.z + hz * reach];
    this.tracers.push({ a: [from.x + hx * 0.12, height + hy * 0.12, from.z + hz * 0.12], b: end, life: 0.06 });
    this.spark(...end, 4, 0.5, [1.8, 1.3, 0.6]);
    if (aim) this.strike(aim, w.damage);
    else if (reach < w.range - 0.2) street.sound.ricochet(reach);
    if (this.trouble < 1 && !aim && street.people.some((p) => p.live && p.x !== undefined && far(p, from) < 4)) this.crime(0.12); // shooting near people
  }

  strike({ o, kind }, damage) {
    const from = this.street.player;
    const d = far(o, from);
    if (kind === 'car') {
      this.street.sound.metal(d);
      o.health = (o.health ?? 100) - damage * 0.55;
      this.crime(o.cop ? 0.35 : 0.08);
      if (o.health <= 0) this.explode(o.x, o.z, o);
      return;
    }
    o.health = (o.health ?? (kind === 'officer' ? 100 : 60)) - damage;
    this.street.sound.flesh(d);
    this.bleed(o, (o.x - from.x) / (d || 1), (o.z - from.z) / (d || 1), this.weapon ? 14 : 4);
    if (kind === 'person') o.fear = 9;
    this.crime(kind === 'officer' ? 0.5 : 0.25);
    if (o.health <= 0) this.knockDown(o, kind);
  }

  // The person falls and stays down; they fade from the city later.
  knockDown(o, kind) {
    o.down = 14;
    o.fall = 0;
    const d = far(o, this.street.player);
    this.street.sound.scream(d, true);
    this.street.sound.thud(d);
    this.bleed(o, 0, 0, 12);
    // They fall backwards, so the pool spreads under the chest.
    this.stain(o.x + Math.sin(o.yaw) * 0.09, o.z + Math.cos(o.yaw) * 0.09, 0.17 + Math.random() * 0.07, 6);
    this.crime(kind === 'officer' ? 4 : 1.6);
    if (kind === 'officer') {
      this.ammo[2] += 40;
      this.ammo[3] += 1;
      this.message = 'Picked up ammunition.';
    }
    this.scare(o, 5);
  }

  // Drops fly off in the direction of the shot, then fall and stain the ground.
  bleed(o, hx, hz, count) {
    const y = this.street.height(o.x, o.z) + 0.11;
    for (let i = 0; i < count; i++) {
      const push = 0.15 + Math.random() * 0.5;
      this.drops[(this.nextDrop = (this.nextDrop + 1) % DROPS)] = {
        live: true, mark: i % 4 === 0,
        x: o.x, y: y + (Math.random() - 0.5) * 0.04, z: o.z,
        vx: hx * push + (Math.random() - 0.5) * 0.32, vy: Math.random() * 0.45, vz: hz * push + (Math.random() - 0.5) * 0.32,
      };
    }
  }

  // `grow` is how many seconds a stain takes to reach its full size.
  stain(x, z, size, grow) {
    this.stains[(this.nextStain = (this.nextStain + 1) % STAINS)] = { x, z, size, grow, age: 0, turn: Math.random() * 6.283 };
  }

  scare(at, reach) {
    const nearby = this.street.people.filter((p) => p.live && !p.down && p.x !== undefined && p !== at && far(p, at) < reach);
    if (nearby.length) this.street.sound.scream(Math.min(...nearby.map((p) => far(p, this.street.player))), false);
    for (const p of this.street.people) if (p.live && p.x !== undefined && far(p, at) < reach) p.fear = Math.max(p.fear ?? 0, 5 + Math.random() * 4);
    for (const t of this.street.traffic) if (t.live && t.x !== undefined && far(t, at) < reach) t.hurry = 5;
  }

  explode(x, z, car, height = 0) {
    const { street } = this;
    const y = Math.max(street.height(x, z) + 0.08, height);
    const aloft = y - street.height(x, z) > 0.8; // high on a wall: nobody below is hurt
    street.sound.blast(far({ x, z }, street.player));
    this.spark(x, y, z, 70, 1.5, [2.6, 1.2, 0.35]);
    this.spark(x, y, z, 26, 0.6, [0.5, 0.45, 0.42], 2.2);
    this.shake = Math.max(this.shake ?? 0, clamp(1.4 - far({ x, z }, street.player) * 0.12, 0, 1));
    if (car) this.burn(car);
    const near = (o, r) => !aloft && o !== car && far(o, { x, z }) < r;
    for (const [o, kind] of [...this.targets()]) {
      if (!near(o, kind === 'car' ? 0.75 : 1)) continue;
      if (kind === 'car') {
        o.health = (o.health ?? 100) - 70;
        if (o.health <= 0) this.pending.push(o); // sets off the next one a moment later
      } else this.knockDown(o, kind);
    }
    this.crime(1.5);
    const d = far(street.player, { x, z });
    if (d < 1 && !aloft) {
      if (street.driving) this.carHealth -= 70 * (1 - d);
      else this.hurt(85 * (1 - d * 0.7));
    }
    this.scare({ x, z }, 9);
  }

  get pending() {
    return (this.queue ??= []);
  }

  burn(car) {
    if (car.cop) {
      car.live = false;
      this.crime(3);
      return;
    }
    car.burnt = 12;
    car.stun = 12;
    car.speed = 0;
    car.plain ??= car.colour;
    car.colour = '#0b0a0a';
    this.wrecks.push(car);
    this.repaint();
  }

  repaint() {
    this.street.recolour();
    const c = new THREE.Color();
    this.street.parked.forEach((p, i) => this.street.parkedMesh.setColorAt(i, c.set(p.colour)));
    if (this.street.parkedMesh.instanceColor) this.street.parkedMesh.instanceColor.needsUpdate = true;
  }

  // The player's car ran into another one.
  bump(other, speed) {
    this.carHealth -= Math.max(0, speed - 1) * 7;
    if (other.cop) {
      other.health = (other.health ?? 100) - speed * 9;
      this.crime(0.7);
      if (other.health <= 0) this.explode(other.x, other.z, other);
    } else if (speed > 2.2) this.crime(0.3);
  }

  spark(x, y, z, count, speed, colour, life = 0.7) {
    for (let i = 0; i < count; i++) {
      const s = this.sparks[(this.nextSpark = (this.nextSpark + 1) % SPARKS)];
      const a = Math.random() * 6.283;
      const r = Math.random() * speed;
      Object.assign(s, { x, y, z, vx: Math.cos(a) * r, vz: Math.sin(a) * r, vy: Math.random() * speed * 0.9, life: life * (0.4 + Math.random() * 0.6), full: life, colour });
    }
  }

  // ----- Police -----
  // Places a police car on a street near the player but out of view.
  callCar(c) {
    const { street } = this;
    const { player, city } = street;
    const roads = [...city.roadsNear(player.x, player.z, 26)].filter((r) => r.rank > 0);
    const back = street.viewYaw;
    for (let n = 0; n < 12 && roads.length; n++) {
      const road = roads[Math.floor(Math.random() * roads.length)];
      const i = Math.floor(Math.random() * (road.count - 1));
      const dx = road.p[i * 2] - player.x;
      const dz = road.p[i * 2 + 1] - player.z;
      const d = Math.hypot(dx, dz);
      const ahead = (dx * -Math.sin(back) + dz * -Math.cos(back)) / d;
      if (d < 7 || d > 26 || (ahead > 0.3 && d < 16)) continue;
      const follow = { road, i, dir: 1, d: 0 };
      const s = street.spot(follow, 0);
      Object.assign(c, { live: true, x: s.x, z: s.z, yaw: yawOf(s.hx, s.hz), follow, free: false, speed: 2, health: 130, stuck: 0, lost: 0, stun: 0, crew: 2, vx: 0, vz: 0, wall: 0 });
      return;
    }
  }

  driveCop(c, dt) {
    const { street } = this;
    const { player, city } = street;
    const d = far(c, player);
    const sees = d < 9 && this.clearLine(c, player);
    c.sees = sees;
    c.lost = sees ? 0 : c.lost + dt;
    c.stun = Math.max(0, c.stun - dt);
    if (!c.free && sees && d < 6.5) c.free = true;
    if (c.free && (c.lost > 1.2 || c.wall > 1)) {
      const near = city.nearestRoad(c.x, c.z, 8, (r) => r.rank > 0);
      if (near) Object.assign(c, { free: false, wall: 0, follow: { road: near.road, i: Math.min(near.i, near.road.count - 2), dir: 1, d: 0 } });
    }
    const pace = street.driving ? Math.hypot(street.car.vx, street.car.vz) : Math.abs(street.walker.speed);
    const from = { x: c.x, z: c.z };
    if (c.free) {
      // Straight at the player, aiming a little ahead of them.
      const lead = street.driving ? 0.35 : 0;
      const tx = player.x + (street.car.vx * lead || 0) - c.x;
      const tz = player.z + (street.car.vz * lead || 0) - c.z;
      const want = yawOf(tx, tz);
      const off = Math.abs(Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw)));
      c.yaw = turnTo(c.yaw, want, 2.9 * dt * clamp(c.speed + 0.3, 0.3, 1));
      const close = pace < 0.7 ? clamp((d - 0.75) * 2, 0, 3.5) : Math.min(5.6, pace + 1 + d * 0.3);
      const target = c.stun > 0 ? 0 : close * (off > 1 ? 0.45 : 1);
      c.speed += clamp(target - c.speed, -5 * dt, 2.6 * dt);
      const x = c.x - Math.sin(c.yaw) * c.speed * dt;
      const z = c.z - Math.cos(c.yaw) * c.speed * dt;
      const open = (a, b) => !street.solid(a, b) && !(city.isWater(a, b) && city.maskAt(a, b) !== 2);
      if (open(x, z)) [c.x, c.z] = [x, z];
      else if (open(x, c.z)) c.x = x;
      else if (open(c.x, z)) c.z = z;
      if (!open(x, z)) {
        c.speed *= Math.exp(-dt * 4);
        c.wall += dt;
      } else c.wall = Math.max(0, c.wall - dt);
    } else {
      // Along the streets, always taking the turn that leads closest to the player.
      const target = c.stun > 0 ? 0 : 3.1 + this.stars * 0.35;
      c.speed += clamp(target - c.speed, -5 * dt, 2.4 * dt);
      const nearest = (ways) => {
        let best = ways[0];
        let least = Infinity;
        for (const w of ways) {
          const n = clamp(w.i + w.dir, 0, w.road.count - 1) * 2;
          const turnBack = w.road === c.follow.road && w.dir !== c.follow.dir ? 2.5 : 0;
          const s = Math.hypot(w.road.p[n] - player.x, w.road.p[n + 1] - player.z) + turnBack;
          if (s < least) {
            least = s;
            best = w;
          }
        }
        return best;
      };
      if (!street.advance(c.follow, c.speed * dt, (r) => r.rank > 0, nearest)) c.live = false;
      const s = street.spot(c.follow, c.follow.road.half * 0.3);
      const k = 1 - Math.exp(-dt * 7);
      c.x += (s.x - c.x) * k;
      c.z += (s.z - c.z) * k;
      c.yaw = turnTo(c.yaw, yawOf(s.hx, s.hz), 7 * dt);
    }
    c.vx = (c.x - from.x) / Math.max(dt, 1e-3);
    c.vz = (c.z - from.z) / Math.max(dt, 1e-3);
    for (const o of this.cars) {
      if (o === c || !o.live) continue;
      const gap = far(o, c) || 1e-3;
      if (gap > 0.34) continue;
      c.x += ((c.x - o.x) / gap) * (0.34 - gap) * 0.5;
      c.z += ((c.z - o.z) / gap) * (0.34 - gap) * 0.5;
    }
    if (street.driving && !this.hitClock) {
      // Ramming
      const gap = far(c, street.car);
      if (gap < 0.36 && c.speed > pace + 0.4) {
        const push = (c.speed - pace) * 0.35;
        street.car.vx += -Math.sin(c.yaw) * push;
        street.car.vz += -Math.cos(c.yaw) * push;
        this.carHealth -= 3;
        this.hitClock = 0.5;
        street.sound.crash(1.2);
        c.speed *= 0.5;
      }
    }
    c.stuck = d > 12 && c.speed < 0.3 ? c.stuck + dt : 0;
    if (d > 42 || c.stuck > 4 || c.follow.road.tile.freed) c.live = false;
    // Officers get out when the player is slow and close.
    if (c.live && c.crew > 0 && d < 2.4 && pace < 0.75 && c.speed < 0.8) {
      const o = this.officers.find((p) => !p.live);
      if (o) {
        const side = c.crew === 2 ? 1 : -1;
        c.crew--;
        Object.assign(o, { live: true, down: 0, fall: 0, health: 100, x: c.x + Math.cos(c.yaw) * 0.15 * side, z: c.z - Math.sin(c.yaw) * 0.15 * side, yaw: c.yaw, phase: 0, wait: 0.8 + Math.random(), car: c, pace: 0 });
        street.sound.door();
      }
    }
  }

  walkOfficer(o, dt) {
    const { street } = this;
    const { player } = street;
    if (o.down > 0) {
      o.down -= dt;
      o.fall = Math.min(1, o.fall + dt * 3.2);
      if (o.down <= 0) o.live = false;
      return;
    }
    const d = far(o, player);
    if (d > 7 || !this.stars) {
      o.live = false;
      if (o.car) o.car.crew = Math.min(2, o.car.crew + 1);
      return;
    }
    const sees = this.clearLine(o, player);
    const keep = this.stars > 1 && !street.driving ? 0.9 : 0.13;
    const want = d > keep || !sees ? 0.56 : 0;
    o.pace += (want - o.pace) * (1 - Math.exp(-dt * 6));
    o.yaw = turnTo(o.yaw, yawOf(player.x - o.x, player.z - o.z), 6 * dt);
    const x = o.x - Math.sin(o.yaw) * o.pace * dt;
    const z = o.z - Math.cos(o.yaw) * o.pace * dt;
    if (!street.solid(x, o.z)) o.x = x;
    if (!street.solid(o.x, z)) o.z = z;
    o.phase += o.pace * dt * 24;
    o.sees = sees;
    o.wait -= dt;
    if (this.stars > 1 && sees && d < 5 && o.wait <= 0) {
      o.wait = 0.75 + Math.random() * 0.8 - this.stars * 0.08;
      const moving = street.driving ? 0.5 : 1 - Math.min(0.5, Math.abs(street.walker.speed));
      const hit = Math.random() < (0.62 - d * 0.07) * moving;
      const miss = hit ? 0 : 0.15;
      const y = street.height(o.x, o.z) + 0.115;
      const end = [player.x + (Math.random() - 0.5) * miss * 2, street.height(player.x, player.z) + 0.1, player.z + (Math.random() - 0.5) * miss * 2];
      this.tracers.push({ a: [o.x, y, o.z], b: end, life: 0.06 });
      this.spark(...end, 3, 0.4, [1.8, 1.3, 0.6]);
      street.sound.gun(1, d);
      if (hit && street.driving) street.sound.metal(0);
      if (hit && street.driving) this.carHealth -= 3.5;
      if (hit && !street.driving) this.hurt(7);
    }
  }

  updatePolice(dt) {
    const { street } = this;
    const { player } = street;
    const wanted = UNITS[this.stars];
    let out = this.cars.filter((c) => c.live).length;
    this.callClock = (this.callClock ?? 0) - dt;
    for (const c of this.cars) {
      if (!c.live && out < wanted && this.callClock <= 0) {
        this.callCar(c);
        if (c.live) {
          out++;
          this.callClock = 1.6;
        }
      }
      if (!c.live) continue;
      if (!this.stars && far(c, player) > 9) {
        c.live = false;
        continue;
      }
      if (this.stars) this.driveCop(c, dt);
    }
    for (const o of this.officers) if (o.live) this.walkOfficer(o, dt);

    // The helicopter joins at four stars and circles overhead.
    const fly = this.stars >= 4;
    if (fly && !this.heli.visible) this.heli.position.set(player.x + 20, 12, player.z + 20);
    this.heli.visible = fly;
    if (fly) {
      const a = this.time * 0.35;
      const roof = Math.max(street.city.groundAt(player.x, player.z) + 5, street.city.roofAt(this.heli.position.x, this.heli.position.z) + 1.5);
      const goal = this.v.set(player.x + Math.cos(a) * 3.2, roof, player.z + Math.sin(a) * 3.2);
      const step = goal.sub(this.heli.position);
      const near = Math.min(1, dt * 1.1);
      this.heli.position.addScaledVector(step, near);
      this.heli.rotation.set(0.12, yawOf(player.x - this.heli.position.x, player.z - this.heli.position.z), 0, 'YXZ');
      this.rotor.rotation.y += dt * 34;
    }
    const dark = street.city.look.uDark.value;
    this.ray.visible = fly && dark > 0.3;
    if (this.ray.visible) {
      const to = this.v.set(player.x, street.height(player.x, player.z), player.z).sub(this.heli.position);
      const length = to.length();
      this.ray.position.copy(this.heli.position);
      this.ray.quaternion.setFromUnitVectors(this.w.set(0, -1, 0), to.divideScalar(length));
      this.ray.scale.set(1, length, 1);
    }

    if (!this.stars) {
      this.arrest = 0;
      return;
    }
    const seen = this.cars.some((c) => c.live && c.sees) || this.officers.some((o) => o.live && !o.down && o.sees) || (fly && far(this.heli.position, player) < SEEN_WITHIN);
    this.seen = seen;
    this.hiding = seen ? 0 : this.hiding + dt;
    if (this.hiding > 7 + this.stars * 2) {
      // Out of sight long enough: one star fewer.
      this.stars--;
      this.trouble = this.stars ? STARS_AT[this.stars - 1] : 0;
      this.hiding = 3;
      if (!this.stars) this.message = 'You escaped the police!';
    }
    const pace = street.kmh;
    const caught = this.officers.some((o) => o.live && !o.down && far(o, player) < 0.24) || (street.driving && this.cars.some((c) => c.live && far(c, player) < 0.55));
    this.arrest = caught && pace < (street.driving ? 8 : 26) ? this.arrest + dt : Math.max(0, this.arrest - dt * 2);
    if (this.arrest > (street.driving ? 3 : 1.3)) this.over('You were arrested, then let go a few streets away.');
  }

  // ----- Each frame -----
  update(dt) {
    const { street } = this;
    const { ship } = street;
    this.time += dt;
    this.wait = Math.max(0, this.wait - dt);
    this.hitClock = Math.max(0, (this.hitClock ?? 0) - dt);
    this.unhurt += dt;
    if (this.unhurt > 6 && this.health < 100) this.health = Math.min(100, this.health + dt * 6);
    this.sighted = this.weapon ? this.underSight(WEAPONS[this.weapon].range).o : null;
    if (street.trigger || this.click) this.fire(false);
    else if (ship.keys.has('KeyX') || (!street.driving && ship.keys.has('Space'))) this.fire(!street.aiming);
    this.click = false;

    for (const p of street.people) {
      if (!(p.down > 0)) continue;
      p.fall = Math.min(1, p.fall + dt * 3.2);
      p.down -= dt;
      if (p.down <= 0) Object.assign(p, { live: false, down: 0, health: 60, fear: 0 });
    }
    for (const c of this.wrecks) {
      c.burnt -= dt;
      if (Math.random() < dt * 14) this.spark(c.x, street.height(c.x, c.z) + 0.09, c.z, 1, 0.14, [1.3, 0.5, 0.15], 1.3);
      if (c.burnt > 0) continue;
      Object.assign(c, { live: false, burnt: 0, health: 100, colour: c.plain });
      this.repaint();
    }
    this.wrecks = this.wrecks.filter((c) => c.burnt > 0);
    const next = this.pending.shift();
    if (next?.live && !next.burnt) this.explode(next.x, next.z, next);

    if (this.rocket) {
      const r = this.rocket;
      for (let s = 0; s < 4 && this.rocket; s++) {
        const go = (9 * dt) / 4;
        r.x += r.hx * go;
        r.y += r.hy * go;
        r.z += r.hz * go;
        r.left -= go;
        let hit = r.left <= 0 || r.y < street.height(r.x, r.z) || (street.solid(r.x, r.z) && r.y < street.city.roofAt(r.x, r.z));
        for (const [o, , size] of this.targets()) if (far(o, r) < size + 0.06 && Math.abs(r.y - street.height(o.x, o.z) - 0.08) < 0.16) hit = true;
        if (hit) {
          this.rocket = null;
          this.explode(r.x, r.z, null, r.y);
        }
      }
      this.spark(r.x, r.y, r.z, 1, 0.1, [1.2, 0.7, 0.35], 0.6);
    }

    if (street.driving) {
      if (this.carHealth < 45 && Math.random() < dt * (this.carHealth < 20 ? 22 : 9)) {
        const { x, z, yaw } = street.car;
        const fire = this.carHealth < 20;
        this.spark(x - Math.sin(yaw) * 0.16, street.height(x, z) + 0.1, z - Math.cos(yaw) * 0.16, 1, 0.12, fire ? [1.6, 0.6, 0.15] : [0.22, 0.22, 0.23], 1.1);
      }
      if (this.carHealth <= 0) {
        const { x, z } = street.car;
        street.driving = false;
        Object.assign(street.walker, { x: x + 0.3, z, yaw: street.car.yaw, speed: 0 });
        if (street.solid(x + 0.3, z)) street.walker.x = x - 0.3;
        this.message = 'Your car blew up! Find another one.';
        street.car.colour = '#0b0a0a';
        street.car.vx = street.car.vz = 0;
        this.carHealth = 0.001;
        this.explode(x, z, null);
        this.repaint();
        street.sound.setPlace('foot');
      }
    }
    this.updatePolice(dt);
    this.draw(dt);
  }

  draw(dt) {
    const { street } = this;
    const beat = Math.floor(this.time * 7) % 2;
    this.red.color.setRGB(beat ? 3.4 : 0.25, 0.03, 0.05);
    this.blue.color.setRGB(0.03, 0.1, beat ? 0.3 : 4);
    this.cars.forEach((c, i) => {
      const m = c.live ? street.carMatrix(c, dt, 0) : this.hidden;
      for (const mesh of [this.copMesh, this.copLights, this.redMesh, this.blueMesh]) mesh.setMatrixAt(i, m);
    });
    this.officers.forEach((o, i) => {
      if (o.live) {
        this.officerMesh.setMatrixAt(i, street.personMatrix(o));
        this.gait.setXY(i, o.phase % 6.283, (o.down ? 0 : Math.floor(clamp(o.pace * 1.6, 0, 0.9) * 1000) / 1000) + 0.0002);
      } else this.officerMesh.setMatrixAt(i, this.hidden);
    });
    for (const mesh of [this.copMesh, this.copLights, this.redMesh, this.blueMesh, this.officerMesh]) mesh.instanceMatrix.needsUpdate = true;
    this.gait.needsUpdate = true;

    const w = street.walker;
    this.guns.forEach((g, i) => {
      if (!g) return;
      g.visible = i === this.weapon && !street.driving;
      if (!g.visible) return;
      g.position.set(w.x + Math.cos(w.yaw) * 0.027, street.height(w.x, w.z) + 0.127, w.z - Math.sin(w.yaw) * 0.027);
      const lift = street.aiming ? -(0.17 + street.orbit.pitch) : 0;
      g.rotation.set(lift + (this.wait > WEAPONS[i].pause - 0.05 ? 0.12 : 0), w.yaw, 0, 'YXZ');
    });

    const line = this.trail.geometry.attributes.position;
    this.tracers = this.tracers.filter((t) => (t.life -= dt) > 0).slice(-TRACERS);
    for (let i = 0; i < TRACERS; i++) {
      const t = this.tracers[i];
      line.setXYZ(i * 2, ...(t ? t.a : [0, -999, 0]));
      line.setXYZ(i * 2 + 1, ...(t ? t.b : [0, -999, 0]));
    }
    line.needsUpdate = true;

    const { position, color } = this.sparkMesh.geometry.attributes;
    this.sparks.forEach((s, i) => {
      if (s.life <= 0) {
        position.setY(i, -999);
        return;
      }
      s.life -= dt;
      const slow = Math.exp(-dt * 2.2);
      s.vx *= slow;
      s.vz *= slow;
      s.vy = s.vy * slow + 0.12 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const k = clamp(s.life / s.full, 0, 1);
      position.setXYZ(i, s.x, s.y, s.z);
      color.setXYZ(i, s.colour[0] * k, s.colour[1] * k, s.colour[2] * k);
    });
    position.needsUpdate = color.needsUpdate = true;

    const dark = street.city.look.uDark.value;
    this.dropMesh.material.color.setRGB(0.36 - dark * 0.22, 0.008, 0.012);
    const wet = this.dropMesh.geometry.attributes.position;
    this.drops.forEach((s, i) => {
      if (!s.live) return wet.setY(i, -999);
      s.vy -= 1.6 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.y < street.height(s.x, s.z)) {
        s.live = false;
        if (s.mark && !street.solid(s.x, s.z)) this.stain(s.x, s.z, 0.025 + Math.random() * 0.035, 0.1);
      }
      wet.setXYZ(i, s.x, s.y, s.z);
    });
    wet.needsUpdate = true;
    this.stains.forEach((s, i) => {
      s.age += dt;
      if (s.age >= STAIN_LIFE) return this.stainMesh.setMatrixAt(i, this.hidden);
      const full = clamp(s.age / s.grow, 0, 1);
      const size = s.size * (0.3 + 0.7 * Math.sqrt(full)) * clamp((STAIN_LIFE - s.age) / 4, 0, 1);
      this.q.setFromAxisAngle(UP, s.turn);
      this.stainMesh.setMatrixAt(i, this.m.compose(this.v.set(s.x, street.height(s.x, s.z) + 0.004, s.z), this.q, this.w.set(size, 1, size)));
    });
    this.stainMesh.instanceMatrix.needsUpdate = true;

    this.rocketMesh.visible = Boolean(this.rocket);
    if (this.rocket) {
      this.rocketMesh.position.set(this.rocket.x, this.rocket.y, this.rocket.z);
      this.rocketMesh.rotation.y = yawOf(this.rocket.hx, this.rocket.hz);
    }
    const nearest = Math.min(99, ...this.cars.filter((c) => c.live).map((c) => far(c, street.player)));
    // Nothing is drawn for things that are not there.
    const police = this.cars.some((c) => c.live);
    for (const mesh of [this.copMesh, this.copLights, this.redMesh, this.blueMesh]) mesh.visible = police;
    this.officerMesh.visible = this.officers.some((o) => o.live);
    this.trail.visible = this.tracers.length > 0;
    this.sparkMesh.visible = this.sparks.some((p) => p.life > 0);
    this.dropMesh.visible = this.drops.some((p) => p.live);
    this.stainMesh.visible = this.stains.some((p) => p.age < STAIN_LIFE);
    street.sound.siren(this.stars ? clamp(1.1 - nearest / 22, 0, 1) : 0, nearest < 5);
    street.sound.chopper(this.heli.visible ? clamp(1.3 - far(this.heli.position, street.player) / 14, 0, 1) : 0);
  }
}
