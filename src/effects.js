import * as THREE from 'three';

const NOISE = /* glsl */ `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = p * 2.03 + 7.1;
      a *= 0.5;
    }
    return v;
  }
`;

// Boiling plasma surface. Values above 1 are picked up by the bloom pass.
export function sunMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vPos = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vPos;
      varying vec3 vNormal;
      varying vec3 vView;
      ${NOISE}
      void main() {
        vec3 p = vPos * 5.0;
        float warp = fbm(p + uTime * 0.12);
        float n = fbm(p * 1.6 + warp * 2.4 - uTime * 0.08);
        n = smoothstep(0.25, 0.75, n);
        vec3 col = mix(vec3(0.55, 0.05, 0.0), vec3(1.25, 0.36, 0.03), smoothstep(0.0, 0.5, n));
        col = mix(col, vec3(1.9, 1.15, 0.35), smoothstep(0.5, 1.0, n));
        float rim = pow(1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0), 2.5);
        col += vec3(1.3, 0.42, 0.06) * rim;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// Soft coloured shell that glows on the sunlit limb. The Sun sits at the origin.
export function atmosphere(radius, color, strength = 1) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.07, 64, 32),
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uStrength;
        varying vec3 vNormal;
        varying vec3 vWorld;
        void main() {
          vec3 n = normalize(vNormal);
          float facing = max(dot(-n, normalize(cameraPosition - vWorld)), 0.0);
          float glow = pow(smoothstep(0.0, 0.5, facing), 2.0);
          float lit = smoothstep(-0.35, 0.6, dot(n, normalize(-vWorld)));
          gl_FragColor = vec4(uColor * glow * lit * uStrength, 1.0);
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    })
  );
}

export function asteroidBelt(inner, outer, count = 2600) {
  const mesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0x9a8f84, roughness: 1, flatShading: true }),
    count
  );
  const o = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = inner + ((Math.random() + Math.random()) / 2) * (outer - inner);
    o.position.set(Math.cos(a) * d, (Math.random() - 0.5) * 1.3, Math.sin(a) * d);
    o.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    const s = 0.03 + Math.pow(Math.random(), 3) * 0.14;
    o.scale.set(s * (0.7 + Math.random() * 0.6), s, s * (0.7 + Math.random() * 0.6));
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  return mesh;
}

// A dense band of faint stars crossing the sky.
// Comet on a stretched elliptical orbit; its tail always points away from the Sun.
export class Comet {
  constructor() {
    this.a = 46;
    this.e = 0.78;
    this.period = 2600;
    this.group = new THREE.Group();
    this.plane = new THREE.Euler(0.45, 0.8, 0);
    this.group.add(
      new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.22, 1),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.2, 2.6) })
      )
    );
    const count = 2200;
    const geo = new THREE.BufferGeometry();
    const seeds = new Float32Array(count * 3).map(() => Math.random());
    geo.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    this.uniforms = { uTime: { value: 0 }, uLength: { value: 10 }, uScale: { value: 1 } };
    const tail = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          uniform float uTime;
          uniform float uLength;
          uniform float uScale;
          varying float vFade;
          void main() {
            float t = fract(position.x + uTime * 0.18);
            float ang = position.y * 6.2831;
            float rad = sqrt(position.z) * (0.12 + t * 1.3);
            vec3 p = vec3(cos(ang) * rad, sin(ang) * rad, t * uLength);
            vFade = (1.0 - t) * (1.0 - t);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp(uScale * (0.1 + t * 0.15) / -mv.z, 1.0, 40.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying float vFade;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float a = smoothstep(0.5, 0.0, d) * vFade * 0.5;
            gl_FragColor = vec4(vec3(0.45, 0.8, 1.2) * a, 1.0);
          }
        `,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      })
    );
    tail.frustumCulled = false;
    this.group.add(tail);
    this.away = new THREE.Vector3();
  }

  update(days, time, pixelHeight) {
    const M = ((days + 1900) / this.period) * Math.PI * 2;
    let E = M;
    // Solve Kepler's equation, so the comet really speeds up near the Sun.
    for (let i = 0; i < 8; i++) E -= (E - this.e * Math.sin(E) - M) / (1 - this.e * Math.cos(E));
    const x = this.a * (Math.cos(E) - this.e);
    const z = this.a * Math.sqrt(1 - this.e * this.e) * Math.sin(E);
    this.group.position.set(x, 0, z).applyEuler(this.plane);
    this.group.lookAt(this.away.copy(this.group.position).multiplyScalar(2));
    this.uniforms.uTime.value = time;
    this.uniforms.uLength.value = THREE.MathUtils.clamp(260 / this.group.position.length(), 4, 22);
    this.uniforms.uScale.value = pixelHeight;
  }
}

// Meteors, explosions, shockwaves and the molten scar left behind.
export class Impacts {
  constructor(glowTexture, onHit) {
    this.glow = glowTexture;
    this.onHit = onHit;
    this.meteors = [];
    this.effects = [];
  }

  sprite(color, size) {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glow,
        color,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      })
    );
    s.scale.setScalar(size);
    return s;
  }

  // `dir` is the unit vector from the planet's centre to the impact point and
  // `start` is the launch position relative to the planet's centre.
  launch(body, dir, start) {
    if (this.meteors.length > 12) return;
    const size = Math.max(body.data.radius * 0.07, 0.05);
    const group = new THREE.Group();
    const rock = new THREE.Mesh(
      new THREE.IcosahedronGeometry(size, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.1, 0.4) })
    );
    group.add(rock);
    const end = dir.clone().multiplyScalar(body.data.radius);
    const back = start.clone().sub(end).normalize();
    for (let i = 0; i < 14; i++) {
      const puff = this.sprite(0xff8a3a, size * 7 * (1 - i / 15));
      puff.position.copy(back).multiplyScalar(i * size * 1.6);
      puff.material.opacity = 1 - i / 14;
      group.add(puff);
    }
    group.position.copy(start);
    body.holder.add(group);
    this.meteors.push({ body, dir: dir.clone(), start: start.clone(), end, group, rock, t: 0 });
  }

  explode(body, dir, end) {
    const r = body.data.radius;
    const group = new THREE.Group();
    group.position.copy(end);

    const flash = this.sprite(0xffddaa, r * 1.7);
    group.add(flash);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.94, 1, 96),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.3, 0.62, 0.28),
        side: THREE.DoubleSide,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    ring.position.copy(dir).multiplyScalar(r * 0.06);
    group.add(ring);

    const count = 320;
    const velocities = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      v.randomDirection().addScaledVector(dir, 1.1).multiplyScalar(r * (0.25 + Math.random() * 0.9));
      velocities.push(v.clone());
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const debris = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        map: this.glow,
        color: new THREE.Color(2, 0.9, 0.35),
        size: r * 0.14,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    debris.frustumCulled = false;
    group.add(debris);
    body.holder.add(group);

    // The scar is attached to the spinning surface, so it turns with the planet.
    const scar = this.sprite(0xff5a1a, r * 0.6);
    scar.position.copy(body.mesh.worldToLocal(body.holder.localToWorld(end.clone())));
    scar.position.multiplyScalar(1.01);
    body.mesh.add(scar);

    this.effects.push({ group, flash, ring, debris, velocities, scar, r, t: 0 });
    this.onHit(body);
  }

  update(dt) {
    this.meteors = this.meteors.filter((m) => {
      m.t += dt / 1.1;
      const e = Math.min(1, m.t * m.t);
      m.group.position.lerpVectors(m.start, m.end, e);
      m.rock.rotation.x += dt * 9;
      if (m.t < 1) return true;
      m.group.removeFromParent();
      disposeTree(m.group);
      this.explode(m.body, m.dir, m.end);
      return false;
    });

    this.effects = this.effects.filter((fx) => {
      fx.t += dt;
      const t = fx.t / 2.4;
      const fade = Math.max(0, 1 - t);
      fx.flash.material.opacity = Math.max(0, 1 - fx.t / 0.5);
      fx.ring.scale.setScalar(fx.r * (0.1 + 1.7 * (1 - Math.pow(fade, 3))));
      fx.ring.material.opacity = fade * fade;
      fx.debris.material.opacity = fade;
      const pos = fx.debris.geometry.attributes.position;
      const travel = 1 - Math.exp(-fx.t * 1.6);
      fx.velocities.forEach((v, i) => pos.setXYZ(i, v.x * travel, v.y * travel, v.z * travel));
      pos.needsUpdate = true;
      fx.scar.material.opacity = Math.max(0, 1 - fx.t / 7);
      if (fx.t < 7) return true;
      fx.group.removeFromParent();
      fx.scar.removeFromParent();
      disposeTree(fx.group);
      fx.scar.material.dispose();
      return false;
    });
  }
}

function disposeTree(root) {
  root.traverse((o) => {
    if (!o.isSprite) o.geometry?.dispose(); // sprites share one geometry
    o.material?.dispose();
  });
}

// All sound is synthesised here; there are no audio files. Each place has its own
// background: a slow drone in space, wind in the air, and a city with a car radio.
const BEAT = 60 / 104 / 2; // half a beat, in seconds
const CHORDS = [[45, 52, 57, 60, 64], [41, 48, 53, 57, 60], [48, 55, 60, 64, 67], [43, 50, 55, 59, 62]]; // original tune
const TUNE = [72, 0, 71, 69, 0, 67, 69, 0, 72, 0, 74, 76, 0, 74, 72, 0, 67, 0, 69, 71, 0, 72, 71, 0, 69, 0, 67, 64, 0, 62, 64, 0];
const pitch = (note) => 440 * 2 ** ((note - 69) / 12);

export class Sound {
  constructor() {
    this.on = false;
    this.radioOn = true;
    this.place = 'space';
  }

  toggle() {
    this.on = !this.on;
    if (!this.ctx) this.build();
    this.ctx.resume();
    this.master.gain.setTargetAtTime(this.on ? 0.5 : 0, this.ctx.currentTime, 0.2);
    return this.on;
  }

  build() {
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const level = (to = this.master) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(to);
      return g;
    };
    const filtered = (type, frequency, to, q = 1) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = q;
      f.connect(to);
      return f;
    };
    const hiss = (to) => {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      n.loop = true;
      n.connect(to);
      n.start();
    };

    this.drone = level();
    const soft = filtered('lowpass', 420, this.drone);
    [55, 82.5, 110.4, 164.6, 220.7].forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = i < 2 ? 'sawtooth' : 'sine';
      osc.frequency.value = f;
      const gain = ctx.createGain();
      gain.gain.value = 0.07;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.04 + i * 0.023;
      const depth = ctx.createGain();
      depth.gain.value = 0.05;
      lfo.connect(depth).connect(gain.gain);
      osc.connect(gain).connect(soft);
      osc.start();
      lfo.start();
    });

    // Ship engine
    this.engineGain = level(filtered('lowpass', 420, this.master));
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.connect(this.engineGain);
    this.engineOsc.start();

    // Car engine: two slightly different tones sound rougher than one.
    this.motorGain = level();
    this.motorTone = filtered('lowpass', 300, this.motorGain, 2);
    this.motorOscs = [1, 0.503].map((ratio) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.connect(this.motorTone);
      osc.start();
      return [osc, ratio];
    });

    this.skidGain = level();
    hiss(filtered('bandpass', 1150, this.skidGain, 5));
    this.wind = level();
    this.windTone = filtered('lowpass', 500, this.wind);
    hiss(this.windTone);
    this.city = level(); // distant traffic
    hiss(filtered('lowpass', 190, this.city));

    // Loud sounds go through here, and echo off the buildings.
    this.loud = ctx.createGain();
    this.loud.connect(this.master);
    const room = ctx.createConvolver();
    const tail = ctx.createBuffer(2, ctx.sampleRate * 1.7, ctx.sampleRate);
    for (let side = 0; side < 2; side++) {
      const t = tail.getChannelData(side);
      for (let i = 0; i < t.length; i++) t[i] = (Math.random() * 2 - 1) * 0.5 * Math.exp((-i / ctx.sampleRate) * 4.2);
      // A few clear slaps from walls nearby
      for (const at of [0.043, 0.081, 0.137, 0.221]) t[Math.floor((at + side * 0.007) * ctx.sampleRate)] += 2.4 * (1 - at * 3);
    }
    room.buffer = tail;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    this.loud.connect(filtered('lowpass', 2600, room));
    room.connect(wet).connect(this.master);
    // Overdrive gives gunfire its hard edge.
    this.grit = ctx.createWaveShaper();
    this.grit.curve = Float32Array.from({ length: 513 }, (_, i) => Math.tanh((i / 256 - 1) * 5));
    const gritLevel = ctx.createGain();
    gritLevel.gain.value = 0.55;
    this.grit.connect(gritLevel).connect(this.loud);

    // Helicopter: noise chopped by the blades
    this.chopperGain = level(this.loud);
    const blades = ctx.createGain();
    blades.gain.value = 0.5;
    blades.connect(this.chopperGain);
    hiss(filtered('lowpass', 330, blades));
    const chop = ctx.createOscillator();
    chop.type = 'sawtooth';
    chop.frequency.value = 11;
    const chopDepth = ctx.createGain();
    chopDepth.gain.value = -0.5;
    chop.connect(chopDepth).connect(blades.gain);
    chop.start();

    this.sirenGain = level(this.loud);
    this.sirenOsc = ctx.createOscillator();
    this.sirenOsc.type = 'sawtooth';
    this.sirenOsc.frequency.value = 960;
    const wail = (this.wail = ctx.createOscillator());
    wail.type = 'triangle';
    wail.frequency.value = 0.24;
    const sweep = ctx.createGain();
    sweep.gain.value = 390;
    wail.connect(sweep).connect(this.sirenOsc.frequency);
    this.sirenOsc.connect(filtered('bandpass', 1250, this.sirenGain, 1.1)); // a horn speaker
    this.sirenOsc.start();
    wail.start();

    this.rainGain = level();
    hiss(filtered('highpass', 1500, this.rainGain, 0.4));

    this.music = level();
    this.echo = ctx.createDelay(1);
    this.echo.delayTime.value = BEAT * 3;
    const fade = ctx.createGain();
    fade.gain.value = 0.35;
    this.echo.connect(fade).connect(this.echo);
    fade.connect(this.music);
    this.step16 = 0;
    this.nextNote = 0;
    setInterval(() => this.playAhead(), 120);
    document.addEventListener('visibilitychange', () => (document.hidden ? ctx.suspend() : this.on && ctx.resume()));
    this.setPlace(this.place);
  }

  // place: 'space', 'cosmos', 'air', 'car' or 'foot'
  setPlace(place) {
    this.place = place;
    if (!this.ctx) return;
    const set = (g, v) => g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.5);
    const street = place === 'car' || place === 'foot';
    set(this.drone, place === 'space' || place === 'cosmos' ? 1 : 0);
    set(this.city, street ? 0.5 : 0);
    set(this.music, this.radioOn && street ? (place === 'car' ? 0.5 : 0.1) : 0);
    if (place !== 'air') set(this.wind, 0);
    if (!street) set(this.motorGain, 0);
    if (street) set(this.engineGain, 0);
  }

  radio() {
    this.radioOn = !this.radioOn;
    this.setPlace(this.place);
    return this.radioOn;
  }

  // ----- Radio music -----
  note(type, frequency, at, length, volume, cutoff, echo = 0) {
    const { ctx } = this;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(cutoff, at);
    tone.frequency.exponentialRampToValueAtTime(cutoff * 0.35, at + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(tone).connect(gain).connect(this.music);
    if (echo) gain.connect(this.echo);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  playAhead() {
    const { ctx } = this;
    if (!this.on || !this.radioOn || (this.place !== 'car' && this.place !== 'foot') || ctx.state !== 'running') return;
    if (this.nextNote < ctx.currentTime) this.nextNote = ctx.currentTime + 0.05;
    while (this.nextNote < ctx.currentTime + 0.35) {
      const at = this.nextNote;
      const s = this.step16++;
      const chord = CHORDS[Math.floor(s / 8) % 4];
      const beat = s % 8;
      this.note('sawtooth', pitch(chord[0] - 12 + (s % 2 ? 12 : 0)), at, BEAT * 0.9, 0.2, 700);
      this.note('square', pitch(chord[1 + (s % 4)] + 12), at, BEAT * 0.8, 0.035, 2200, 1);
      if (beat === 0) chord.slice(1).forEach((n) => this.note('sawtooth', pitch(n), at, BEAT * 7.6, 0.035, 1500));
      const lead = TUNE[s % 32];
      if (lead && Math.floor(s / 64) % 2) this.note('sawtooth', pitch(lead), at, BEAT * 1.6, 0.07, 3200, 1);
      if (beat % 2 === 0) this.kick(at);
      if (beat === 2 || beat === 6) this.burst(at, 0.16, 0.22, 'highpass', 1400, this.music);
      if (s % 2) this.burst(at, 0.04, 0.07, 'highpass', 7000, this.music);
      this.nextNote += BEAT;
    }
  }

  kick(at) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(130, at);
    osc.frequency.exponentialRampToValueAtTime(42, at + 0.13);
    gain.gain.setValueAtTime(0.5, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.22);
    osc.connect(gain).connect(this.music);
    osc.start(at);
    osc.stop(at + 0.24);
  }

  // ----- Short sounds -----
  burst(at, length, volume, type, frequency, to = this.master, endFrequency = frequency) {
    const { ctx } = this;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, at);
    filter.frequency.exponentialRampToValueAtTime(endFrequency, at + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    src.connect(filter).connect(gain).connect(to);
    src.start(at, Math.random());
    src.stop(at + length + 0.02);
  }

  beep(type, from, to, length, volume, delay = 0) {
    if (!this.on) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + length);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + length);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + length + 0.02);
  }

  tick() {
    this.beep('sine', 1500, 1700, 0.04, 0.05);
  }

  click() {
    this.beep('triangle', 520, 880, 0.11, 0.2);
  }

  // Three rising notes, higher for larger worlds.
  arrive(level = 0) {
    [0, 7, 12].forEach((n, i) => this.beep('sine', pitch(57 + level * 2 + n), pitch(57 + level * 2 + n), 1.1, 0.14, i * 0.13));
  }

  // The rush of moving between places.
  whoosh() {
    if (this.on) this.burst(this.ctx.currentTime, 1.1, 0.5, 'bandpass', 250, this.master, 2400);
  }

  zap() {
    this.beep('square', 1100, 160, 0.15, 0.07);
  }

  boom(volume = 1.2) {
    if (this.on) this.burst(this.ctx.currentTime, 1.9, volume, 'lowpass', 900, this.master, 40);
  }

  crash(force) {
    if (!this.on) return;
    const now = this.ctx.currentTime;
    this.burst(now, 0.5, Math.min(1.2, 0.3 + force * 0.25), 'lowpass', 1600, this.master, 90);
    this.burst(now + 0.03, 0.3, 0.12 + force * 0.04, 'bandpass', 3400);
    for (const f of [310, 523, 871]) this.ring('triangle', f, f * 0.94, now, 0.32, 0.03 + force * 0.02); // bent metal
    if (force > 1.5) for (let i = 0; i < 9; i++) this.ring('sine', 2600 + Math.random() * 4200, 2500, now + 0.06 + Math.random() * 0.4, 0.07, 0.03); // glass
  }

  door() {
    if (!this.on) return;
    const now = this.ctx.currentTime;
    this.burst(now, 0.035, 0.22, 'bandpass', 2300); // latch
    this.burst(now + 0.05, 0.16, 0.8, 'lowpass', 480, this.master, 80);
  }

  splash() {
    if (this.on) this.burst(this.ctx.currentTime, 1, 0.5, 'bandpass', 1500, this.master, 350);
  }

  step() {
    if (this.on) this.burst(this.ctx.currentTime, 0.06, 0.13, 'lowpass', 850, this.master, 300);
  }

  horn() {
    this.beep('sawtooth', 392, 390, 0.42, 0.16);
    this.beep('sawtooth', 494, 492, 0.42, 0.16);
  }

  // ----- Continuous sounds -----
  // level: 0 = silent, 1 = cruising, above 1 = boosting
  engine(level) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(level * 0.3, now, 0.1);
    this.engineOsc.frequency.setTargetAtTime(42 + level * 26, now, 0.1);
    if (this.place === 'air') {
      this.wind.gain.setTargetAtTime(0.06 + level * 0.14, now, 0.2);
      this.windTone.frequency.setTargetAtTime(350 + level * 700, now, 0.2);
    }
  }

  // Car engine. speed: 0 to 1. The pitch falls at each gear change.
  motor(speed, gas) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const gears = Math.min(4.99, speed * 5);
    const revs = speed < 0.02 ? 0.1 : 0.3 + (gears % 1) * 0.5 + Math.floor(gears) * 0.05;
    for (const [osc, ratio] of this.motorOscs) osc.frequency.setTargetAtTime((38 + revs * 120) * ratio, now, 0.06);
    this.motorTone.frequency.setTargetAtTime(220 + revs * (gas ? 1100 : 500), now, 0.08);
    this.motorGain.gain.setTargetAtTime(this.place === 'car' ? (gas ? 0.2 : 0.11) : 0, now, 0.08);
  }

  // Slow wail from far away, quick yelp when they are right behind you.
  siren(level, close) {
    if (!this.ctx) return;
    this.sirenGain.gain.setTargetAtTime(level * level * 0.38, this.ctx.currentTime, 0.15);
    this.wail.frequency.setTargetAtTime(close ? 3.1 : 0.24, this.ctx.currentTime, 0.1);
  }

  chopper(level) {
    if (this.ctx) this.chopperGain.gain.setTargetAtTime(level * 1.1, this.ctx.currentTime, 0.3);
  }

  // One tone that dies away.
  ring(type, from, to, at, length, volume, out = this.loud) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  // weapon: 1 pistol, 2 machine gun, 3 rocket. Far shots are quieter, duller and later.
  gun(weapon, distance) {
    if (!this.on) return;
    const now = this.ctx.currentTime + distance * 0.029; // sound covers 10 m in 29 ms
    const near = 1 / (1 + distance * 0.35);
    const vary = 0.92 + Math.random() * 0.16;
    if (weapon === 3) {
      this.burst(now, 0.12, 0.9, 'lowpass', 1800, this.grit, 200);
      this.burst(now + 0.03, 1.1, 0.5, 'bandpass', 900, this.loud, 2600);
      this.ring('sine', 110, 38, now, 0.3, 0.8);
      return;
    }
    const size = weapon === 2 ? 0.75 : 1;
    this.burst(now, 0.022, 0.9 * near * near, 'highpass', 2600 * vary, this.loud); // crack
    this.burst(now, 0.13 * size, 1.1 * near, 'lowpass', (1200 + 3200 * near) * vary, this.grit, 260); // blast
    this.ring('sine', 170 * vary, 46, now, 0.13 * size, 0.85 * near); // thump
    if (distance) return;
    this.burst(now + 0.055, 0.018, 0.12, 'bandpass', 3600); // the slide moving
    for (const wait of [0.34, 0.43]) this.ring('sine', 4700 * vary, 4500 * vary, now + wait + Math.random() * 0.05, 0.07, 0.022); // spent case
  }

  // A bullet or fist landing
  flesh(distance) {
    if (!this.on) return;
    const now = this.ctx.currentTime + 0.02;
    const near = 1 / (1 + distance * 0.35);
    this.burst(now, 0.07, 1.7 * near, 'lowpass', 750, this.master, 140);
    this.burst(now + 0.012, 0.09, 0.7 * near, 'bandpass', 1500, this.master, 500);
  }

  metal(distance) {
    if (!this.on) return;
    const now = this.ctx.currentTime + 0.015;
    const near = 1 / (1 + distance * 0.35);
    this.burst(now, 0.04, 0.5 * near, 'bandpass', 3000);
    for (const f of [640, 1370, 2210]) this.ring('triangle', f * (0.9 + Math.random() * 0.2), f * 0.9, now, 0.14, 0.09 * near);
  }

  ricochet(distance) {
    if (!this.on) return;
    const now = this.ctx.currentTime + 0.03;
    const near = 1 / (1 + distance * 0.35);
    this.burst(now, 0.06, 0.4 * near, 'bandpass', 1900);
    if (Math.random() < 0.4) this.ring('sine', 3400 + Math.random() * 900, 1100, now, 0.35, 0.06 * near);
  }

  // A voice: a buzzing tone shaped by the resonances of an open mouth.
  scream(distance, hurt) {
    if (!this.on) return;
    const { ctx } = this;
    const now = ctx.currentTime + (hurt ? 0.03 : 0.15 + Math.random() * 0.2);
    if (now < (this.nextScream ?? 0)) return;
    this.nextScream = now + (hurt ? 0.25 : 0.9);
    const high = Math.random() < 0.5;
    const base = (high ? 400 : 210) * (0.9 + Math.random() * 0.25);
    const length = hurt ? 0.42 : 0.75 + Math.random() * 0.4;
    const volume = (hurt ? 1.9 : 1.5) / (1 + distance * 0.3);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base * 1.1, now);
    osc.frequency.linearRampToValueAtTime(base * (hurt ? 1.35 : 1.9), now + length * 0.25);
    osc.frequency.linearRampToValueAtTime(base * (hurt ? 0.7 : 1.45), now + length);
    const shake = ctx.createOscillator();
    shake.frequency.value = 27 + Math.random() * 12; // roughness
    const depth = ctx.createGain();
    depth.gain.value = base * 0.07;
    shake.connect(depth).connect(osc.frequency);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.05);
    gain.gain.setValueAtTime(volume, now + length * 0.55);
    gain.gain.exponentialRampToValueAtTime(0.001, now + length);
    for (const [f, q, amount] of [[850, 6, 1], [1250, 8, 0.7], [2900, 9, 0.4]]) {
      const mouth = ctx.createBiquadFilter();
      mouth.type = 'bandpass';
      mouth.frequency.value = f * (high ? 1.15 : 1);
      mouth.Q.value = q;
      const part = ctx.createGain();
      part.gain.value = amount;
      osc.connect(mouth).connect(part).connect(gain);
    }
    gain.connect(this.loud);
    this.burst(now, length, volume * 0.05, 'bandpass', 2400, this.loud); // breath
    for (const o of [osc, shake]) {
      o.start(now);
      o.stop(now + length + 0.05);
    }
  }

  blast(distance) {
    if (!this.on) return;
    const now = this.ctx.currentTime + distance * 0.029;
    const near = 1 / (1 + distance * 0.14);
    this.burst(now, 0.05, near, 'highpass', 1500, this.loud);
    this.burst(now, 0.6, 1.3 * near, 'lowpass', 2400, this.grit, 90);
    this.burst(now + 0.05, 2.6, 0.9 * near, 'lowpass', 420, this.loud, 45); // rumble
    this.ring('sine', 95, 24, now, 0.9, 1.1 * near);
    for (let i = 0; i < 14; i++) this.burst(now + 0.3 + Math.random() * 1.3, 0.05, 0.14 * near * Math.random(), 'bandpass', 900 + Math.random() * 3000); // debris
  }

  punch(landed) {
    if (!this.on) return;
    const now = this.ctx.currentTime;
    this.burst(now, 0.12, 0.14, 'bandpass', 700, this.master, 1500);
    if (landed) this.burst(now + 0.07, 0.12, 0.7, 'lowpass', 420, this.master, 80);
  }

  thud(distance = 0) {
    if (this.on) this.burst(this.ctx.currentTime + 0.3, 0.2, 2.4 / (1 + distance * 0.35), 'lowpass', 260, this.master, 55);
  }

  rain(level) {
    if (this.ctx) this.rainGain.gain.setTargetAtTime(level * 0.16, this.ctx.currentTime, 0.4);
  }

  skid(level) {
    if (this.ctx) this.skidGain.gain.setTargetAtTime(level * 0.9, this.ctx.currentTime, 0.05);
  }
}
