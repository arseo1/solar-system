import * as THREE from 'three';

const CRUISE = 9; // top speed in scene units per second
const BOOST = 28;
const REVERSE = -4;
const HULL = 0.28; // collision radius
const EDGE = 380; // how far out the ship may go
const DUST = 500;
const DUST_BOX = 26;
const CHASE = new THREE.Vector3(0, 0.34, 2.2);
const FLY_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyZ', 'KeyC', 'KeyX', 'Space', 'ShiftLeft', 'ShiftRight',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

// The model faces -Z, the same way a camera does.
function buildModel(glowTexture) {
  const model = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xd5dbe8, emissive: 0x2a3244, roughness: 0.45, metalness: 0.3, flatShading: true,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xff6a2b, emissive: 0x5a1c06, roughness: 0.5, flatShading: true,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x3a4256, emissive: 0x10141f, roughness: 0.6, flatShading: true,
  });
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    model.add(m);
    return m;
  };

  add(new THREE.ConeGeometry(0.085, 0.36, 8).rotateX(-Math.PI / 2), hullMat, 0, 0, -0.26);
  add(new THREE.CylinderGeometry(0.085, 0.07, 0.3, 8).rotateX(-Math.PI / 2), hullMat, 0, 0, 0.07);
  add(
    new THREE.SphereGeometry(0.055, 12, 8).scale(1, 0.8, 2),
    new THREE.MeshStandardMaterial({ color: 0x2fb4ff, emissive: 0x0c4f86, roughness: 0.15 }),
    0, 0.06, -0.1
  );

  const wing = new THREE.Shape();
  wing.moveTo(0, -0.14);
  wing.lineTo(0.36, 0.1);
  wing.lineTo(0.36, 0.2);
  wing.lineTo(0, 0.17);
  const wingGeo = new THREE.ExtrudeGeometry(wing, { depth: 0.018, bevelEnabled: false }).rotateX(Math.PI / 2);

  const flames = [];
  for (const side of [-1, 1]) {
    const w = add(side > 0 ? wingGeo : wingGeo.clone().rotateZ(Math.PI).translate(0, -0.018, 0), hullMat, side * 0.05, 0, 0.02);
    w.rotation.z = side * -0.1;
    add(new THREE.BoxGeometry(0.022, 0.05, 0.22), accentMat, side * 0.4, -0.045, 0.14);
    add(new THREE.CylinderGeometry(0.038, 0.05, 0.2, 10).rotateX(Math.PI / 2), darkMat, side * 0.12, 0, 0.17);

    const flame = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture, color: new THREE.Color(0.35, 0.9, 2.4), blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false,
      })
    );
    flame.position.set(side * 0.12, 0, 0.3);
    model.add(flame);
    flames.push(flame);
  }
  const fin = add(new THREE.BoxGeometry(0.016, 0.13, 0.13), accentMat, 0, 0.12, 0.13);
  fin.rotation.x = -0.35;
  return { model, flames };
}

export class Ship {
  constructor(scene, glowTexture) {
    this.active = false;
    this.speed = 0;
    this.boosting = false;
    this.mouseFire = false;
    this.speedScale = 1;
    this.edge = EDGE;
    this.zoom = 1; // camera distance, changed with the mouse wheel
    this.zoomTarget = 1;
    this.touching = null; // the obstacle being touched, if any
    this.keys = new Set();
    this.turn = new THREE.Vector3(); // smoothed pitch, yaw, roll rates

    this.group = new THREE.Group();
    const { model, flames } = buildModel(glowTexture);
    this.model = model;
    this.flames = flames;
    this.group.add(model);
    this.group.visible = false;
    scene.add(this.group);

    // Dust drifting past the ship is what makes its speed visible.
    const dust = new Float32Array(DUST * 3).map(() => (Math.random() - 0.5) * DUST_BOX);
    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
    this.dust = new THREE.Points(
      this.dustGeo,
      new THREE.PointsMaterial({ map: glowTexture, color: 0x9fc0ff, size: 0.06, transparent: true, opacity: 0.7, depthWrite: false })
    );
    this.dust.frustumCulled = false;
    this.dust.visible = false;
    scene.add(this.dust);

    this.camQ = new THREE.Quaternion();
    this.fromPos = new THREE.Vector3();
    this.fromQ = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.escort = null; // the planet currently carrying the ship along its orbit
    this.escortPos = new THREE.Vector3();

    window.addEventListener('keydown', (e) => {
      if (!this.active || e.ctrlKey || e.metaKey || e.altKey || !FLY_KEYS.has(e.code)) return;
      e.preventDefault(); // stop Space and the arrows from working the buttons or slider
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseFire = false;
    });
  }

  start(position, quaternion, camera) {
    this.active = true;
    this.speed = 0;
    this.turn.set(0, 0, 0);
    this.escort = null;
    this.keys.clear();
    this.group.position.copy(position);
    this.group.quaternion.copy(quaternion);
    this.group.visible = this.dust.visible = true;
    this.camQ.copy(quaternion);
    this.fromPos.copy(camera.position);
    this.fromQ.copy(camera.quaternion);
    this.baseFov = camera.fov;
    this.intro = 0;
    this.zoom = this.zoomTarget = 1;
  }

  // Moves the ship instantly, for example between space and a planet's surface.
  place(position, quaternion, speed) {
    this.group.position.copy(position);
    this.group.quaternion.copy(quaternion);
    this.group.updateMatrixWorld();
    this.camQ.copy(quaternion);
    this.turn.set(0, 0, 0);
    this.speed = speed;
    this.escort = null;
    this.touching = null;
    this.intro = 1;
    this.zoom = this.zoomTarget = 1;
  }

  get firing() {
    return this.active && (this.keys.has('Space') || this.mouseFire);
  }

  stop(camera) {
    this.mouseFire = false;
    this.active = false;
    this.boosting = false;
    this.keys.clear();
    this.group.visible = this.dust.visible = false;
    camera.fov = this.baseFov;
    camera.updateProjectionMatrix();
  }

  axis(positive, negative) {
    const held = (codes) => codes.some((c) => this.keys.has(c));
    return (held(positive) ? 1 : 0) - (held(negative) ? 1 : 0);
  }

  // `obstacles` is a list of { position, radius }. Returns the impact speed of a crash, or 0.
  update(dt, obstacles) {
    const { group, turn, v } = this;

    // Close to a planet, move along with it so it holds still relative to the ship.
    if (this.escort) group.position.add(v.copy(this.escort.position).sub(this.escortPos));
    this.escort = null;
    let best = Infinity;
    for (const o of obstacles) {
      if (!o.carries) continue;
      const gap = group.position.distanceTo(o.position) - o.radius;
      if (gap < o.radius * 4 + 3 && gap < best) {
        best = gap;
        this.escort = o;
        this.escortPos.copy(o.position);
      }
    }
    const pitch = this.axis(['KeyE'], ['KeyQ']);
    const yaw = this.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']);
    const roll = this.axis(['KeyZ'], ['KeyC']);
    this.boosting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    const ease = 1 - Math.exp(-dt * 5);
    turn.x += (pitch * 1.2 - turn.x) * ease;
    turn.y += (yaw * 1.3 - turn.y) * ease;
    turn.z += (roll * 2 - turn.z) * ease;
    group.rotateX(turn.x * dt);
    group.rotateY(turn.y * dt);
    group.rotateZ(turn.z * dt);
    if (!roll && !pitch) {
      // Drift gently back to level so it is hard to lose your bearings.
      const lean = v.set(1, 0, 0).applyQuaternion(group.quaternion).y;
      const upright = v.set(0, 1, 0).applyQuaternion(group.quaternion).y < 0 ? -1 : 1;
      group.rotateZ(-lean * upright * dt * 0.9);
    }
    this.model.rotation.z = turn.y * 0.45; // bank into turns
    this.model.rotation.x = turn.x * 0.15;

    const throttle = this.axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']);
    const scale = this.speedScale;
    let target = throttle > 0 ? CRUISE : throttle < 0 ? REVERSE : 0;
    if (this.boosting) target = BOOST;
    this.speed += (target - this.speed) * (1 - Math.exp(-dt * (target ? 1.8 : 1)));
    const travel = this.speed * scale * dt;

    // Move in short steps so that boosting cannot jump straight through a planet.
    let crash = 0;
    let touching = null;
    const steps = obstacles.length ? Math.max(1, Math.ceil(Math.abs(travel) / 0.3)) : 1;
    for (let s = 0; s < steps; s++) {
      group.position.add(v.set(0, 0, -1).applyQuaternion(group.quaternion).multiplyScalar(travel / steps));
      for (const o of obstacles) {
        const min = o.radius + HULL;
        v.copy(group.position).sub(o.position);
        if (v.lengthSq() >= min * min) continue;
        if (v.lengthSq() < 1e-6) v.set(0, 1, 0);
        group.position.copy(o.position).add(v.setLength(min)); // slide along the surface
        touching = o;
      }
      if (touching) break;
    }
    if (touching) {
      // Only the first moment of contact counts as a crash.
      if (touching !== this.touching) crash = Math.abs(this.speed);
      this.speed *= Math.exp(-dt * 4);
    }
    this.touching = touching;
    if (group.position.length() > this.edge) group.position.setLength(this.edge);
    group.updateMatrixWorld();

    const power = THREE.MathUtils.clamp(Math.abs(this.speed) / CRUISE, 0, 2.2);
    for (const f of this.flames) f.scale.setScalar(0.1 + power * 0.07 + Math.random() * 0.03);

    // Wrap the dust so a fixed number of specks always surrounds the ship.
    const pos = this.dustGeo.attributes.position;
    const wrap = (x, c) => x - DUST_BOX * Math.round((x - c) / DUST_BOX);
    for (let i = 0; i < DUST; i++) {
      pos.setXYZ(i, wrap(pos.getX(i), group.position.x), wrap(pos.getY(i), group.position.y), wrap(pos.getZ(i), group.position.z));
    }
    pos.needsUpdate = true;
    return crash;
  }

  updateCamera(dt, camera) {
    this.camQ.slerp(this.group.quaternion, 1 - Math.exp(-dt * 5));
    const rush = Math.max(0, this.speed) / BOOST;
    this.zoom += (this.zoomTarget - this.zoom) * (1 - Math.exp(-dt * 6));
    this.v.copy(CHASE).multiplyScalar(this.zoom);
    this.v.z += rush * 0.7;
    this.v.applyQuaternion(this.camQ).add(this.group.position);
    this.intro = Math.min(1, this.intro + dt / 1.8);
    const e = this.intro * this.intro * (3 - 2 * this.intro);
    camera.position.lerpVectors(this.fromPos, this.v, e);
    camera.quaternion.copy(this.q.copy(this.fromQ).slerp(this.camQ, e));
    const fov = this.baseFov + rush * 24;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }
}

export const MAX_ZOOM = 9;
export const SHIP_CRUISE = CRUISE;
export const SPACE_EDGE = EDGE;
