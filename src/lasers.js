import * as THREE from 'three';

const COOLDOWN = 0.15; // seconds between shots
const BOLT_SPEED = 55;
const BOLT_LIFE = 1.1;
const MAX_BOLTS = 32;
const AIM_DISTANCE = 18; // the two bolts converge this far ahead
const FORGIVENESS = 0.24; // added to each rock's size so small ones can be hit
const ASSIST_RANGE = 30;
const RESPAWN = 30; // seconds until a destroyed asteroid returns
const MAX_BLASTS = 14;
const SHARDS = 26;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

// Small rocks are harder to hit, so they are worth more.
export function pointsFor(size) {
  if (size < 0.05) return 50;
  return size < 0.1 ? 25 : 10;
}

export class Lasers {
  // onHit(points, worldPosition) runs for every asteroid destroyed.
  constructor(scene, belt, dotTexture, { onFire, onHit }) {
    this.belt = belt;
    this.onFire = onFire;
    this.onHit = onHit;
    this.cooldown = 0;
    this.clock = 0;
    this.destroyed = []; // { index, at }, oldest first
    this.original = belt.instanceMatrix.array.slice();

    // Each rock's centre and size, in the belt's own rotating frame.
    this.rocks = new Float32Array(belt.count * 4);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    for (let i = 0; i < belt.count; i++) {
      belt.getMatrixAt(i, m);
      m.decompose(p, q, s);
      this.rocks.set([p.x, p.y, p.z, s.y], i * 4);
    }

    const boltGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.8, 6).rotateX(Math.PI / 2);
    const boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 3, 0.9) });
    this.bolts = Array.from({ length: MAX_BOLTS }, () => {
      const mesh = new THREE.Mesh(boltGeo, boltMat);
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, dir: new THREE.Vector3(), speed: 0, life: 0 };
    });

    this.blasts = Array.from({ length: MAX_BLASTS }, () => {
      const group = new THREE.Group();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SHARDS * 3), 3));
      const common = { map: dotTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
      const shards = new THREE.Points(
        geo,
        new THREE.PointsMaterial({ ...common, color: new THREE.Color(2.2, 1.1, 0.45), size: 0.16 })
      );
      shards.frustumCulled = false;
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ ...common, color: new THREE.Color(1.6, 1.2, 0.8) }));
      group.add(shards, flash);
      group.visible = false;
      scene.add(group);
      const velocities = Array.from({ length: SHARDS }, () => new THREE.Vector3());
      return { group, shards, flash, velocities, t: 0, size: 1 };
    });
    this.nextBlast = 0;

    this.a = new THREE.Vector3();
    this.b = new THREE.Vector3();
    this.hit = new THREE.Vector3();
    this.aim = new THREE.Vector3();
  }

  fire(ship) {
    if (this.cooldown > 0) return;
    this.cooldown = COOLDOWN;
    this.aimPoint(ship, this.aim);
    this.assist(ship);
    for (const side of [-1, 1]) {
      const bolt = this.bolts.find((b) => b.life <= 0);
      if (!bolt) break;
      bolt.mesh.position.set(side * 0.4, -0.04, -0.15).applyMatrix4(ship.group.matrixWorld);
      bolt.dir.copy(this.aim).sub(bolt.mesh.position).normalize();
      bolt.mesh.lookAt(this.aim);
      bolt.speed = BOLT_SPEED + Math.max(0, ship.speed);
      bolt.life = BOLT_LIFE;
      bolt.mesh.visible = true;
    }
    this.onFire();
  }

  aimPoint(ship, target) {
    return target.set(0, 0, -AIM_DISTANCE).applyMatrix4(ship.group.matrixWorld);
  }

  // Steers a shot towards the asteroid closest to the crosshair, if one is near it.
  assist(ship) {
    this.belt.updateMatrixWorld();
    const from = this.belt.worldToLocal(this.a.copy(ship.group.position));
    const ahead = this.belt.worldToLocal(this.b.copy(this.aim)).sub(from).normalize();
    const { rocks } = this;
    let best = 0.992; // cosine of about 7 degrees
    let index = -1;
    for (let i = 0; i < rocks.length; i += 4) {
      if (rocks[i + 3] === 0) continue;
      const x = rocks[i] - from.x;
      const y = rocks[i + 1] - from.y;
      const z = rocks[i + 2] - from.z;
      const d = Math.sqrt(x * x + y * y + z * z);
      if (d > ASSIST_RANGE || d < 0.8) continue;
      const cos = (x * ahead.x + y * ahead.y + z * ahead.z) / d;
      if (cos > best) {
        best = cos;
        index = i;
      }
    }
    if (index >= 0) this.belt.localToWorld(this.aim.fromArray(rocks, index));
  }

  update(dt, obstacles) {
    this.clock += dt;
    this.cooldown -= dt;
    this.belt.updateMatrixWorld();

    for (const bolt of this.bolts) {
      if (bolt.life <= 0) continue;
      bolt.life -= dt;
      const step = bolt.speed * dt;
      const from = this.a.copy(bolt.mesh.position);
      bolt.mesh.position.addScaledVector(bolt.dir, step);
      if (this.strikes(from, bolt, step, obstacles)) bolt.life = 0;
      if (bolt.life <= 0) bolt.mesh.visible = false;
    }

    while (this.destroyed.length && this.clock - this.destroyed[0].at > RESPAWN) {
      this.restore(this.destroyed.shift().index);
    }

    for (const blast of this.blasts) {
      if (!blast.group.visible) continue;
      blast.t += dt;
      const fade = Math.max(0, 1 - blast.t / 0.9);
      const travel = 1 - Math.exp(-blast.t * 3);
      const pos = blast.shards.geometry.attributes.position;
      blast.velocities.forEach((v, i) => pos.setXYZ(i, v.x * travel, v.y * travel, v.z * travel));
      pos.needsUpdate = true;
      blast.shards.material.opacity = fade;
      blast.flash.material.opacity = Math.max(0, 1 - blast.t / 0.22);
      if (fade === 0) blast.group.visible = false;
    }
  }

  // Tests the whole path travelled this frame, so fast bolts cannot skip over a rock.
  strikes(from, bolt, step, obstacles) {
    let blocked = Infinity;
    for (const o of obstacles) {
      const along = THREE.MathUtils.clamp(this.b.copy(o.position).sub(from).dot(bolt.dir), 0, step);
      this.b.copy(from).addScaledVector(bolt.dir, along);
      if (this.b.distanceTo(o.position) < o.radius) blocked = Math.min(blocked, along);
    }

    const start = this.belt.worldToLocal(this.b.copy(from));
    const end = this.belt.worldToLocal(this.hit.copy(from).addScaledVector(bolt.dir, step));
    const dx = (end.x - start.x) / step;
    const dy = (end.y - start.y) / step;
    const dz = (end.z - start.z) / step;
    const { rocks } = this;
    let index = -1;
    let nearest = blocked;
    for (let i = 0; i < rocks.length; i += 4) {
      if (rocks[i + 3] === 0) continue;
      const x = rocks[i] - start.x;
      const y = rocks[i + 1] - start.y;
      const z = rocks[i + 2] - start.z;
      const along = Math.min(step, Math.max(0, x * dx + y * dy + z * dz));
      const reach = rocks[i + 3] + FORGIVENESS;
      const ex = x - dx * along;
      const ey = y - dy * along;
      const ez = z - dz * along;
      if (ex * ex + ey * ey + ez * ez < reach * reach && along < nearest) {
        nearest = along;
        index = i / 4;
      }
    }

    if (index >= 0) {
      const size = rocks[index * 4 + 3];
      this.hit.fromArray(rocks, index * 4);
      this.belt.localToWorld(this.hit);
      this.remove(index);
      this.blast(this.hit, 0.5 + size * 7);
      this.onHit(pointsFor(size), this.hit);
      return true;
    }
    if (blocked < Infinity) {
      this.blast(this.hit.copy(from).addScaledVector(bolt.dir, blocked), 0.25);
      return true;
    }
    return false;
  }

  remove(index) {
    this.rocks[index * 4 + 3] = 0;
    this.belt.setMatrixAt(index, HIDDEN);
    this.belt.instanceMatrix.needsUpdate = true;
    this.destroyed.push({ index, at: this.clock });
  }

  restore(index) {
    const m = new THREE.Matrix4().fromArray(this.original, index * 16);
    this.belt.setMatrixAt(index, m);
    this.belt.instanceMatrix.needsUpdate = true;
    this.rocks[index * 4 + 3] = new THREE.Vector3().setFromMatrixColumn(m, 1).length();
  }

  blast(position, size) {
    const blast = this.blasts[this.nextBlast];
    this.nextBlast = (this.nextBlast + 1) % MAX_BLASTS;
    blast.t = 0;
    blast.group.position.copy(position);
    blast.flash.scale.setScalar(size * 1.6);
    for (const v of blast.velocities) v.randomDirection().multiplyScalar(size * (0.4 + Math.random()));
    blast.group.visible = true;
  }
}
