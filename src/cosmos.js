// The larger scales: nearby stars, our galaxy, the Local Group, our supercluster
// the observable universe and, as a theory, others beyond it. Every level is drawn about 100 units in radius.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const TAU = Math.PI * 2;

export const LEVELS = [
  {
    name: 'Nearby Stars',
    type: 'Our stellar neighbourhood',
    home: [60, 75, 150],
    stats: {
      'Width shown': '~24 light-years',
      'Nearest star': 'Proxima, 4.24 ly',
      'Brightest': 'Sirius, 8.6 ly',
      'Sun’s speed': '~230 km/s around the galaxy',
    },
    fact: 'These are the real positions of our closest neighbours. At the speed of Voyager 1, reaching Proxima Centauri would take over 70,000 years.',
  },
  {
    name: 'Milky Way',
    type: 'Our galaxy',
    home: [0, 125, 150],
    stats: {
      Width: '~100,000 light-years',
      Stars: '100–400 billion',
      'We are': '26,000 ly from the centre',
      'One Sun orbit': '~230 million years',
    },
    fact: 'The whole solar system races around the galaxy at about 230 km/s, and has completed only around 20 laps since it formed.',
  },
  {
    name: 'Local Group',
    type: 'Group of galaxies',
    home: [30, 70, 165],
    stats: {
      Width: '~10 million light-years',
      Galaxies: '80+',
      Largest: 'Andromeda',
      'Andromeda’s speed': '~110 km/s towards us',
    },
    fact: 'Andromeda is approaching the Milky Way. The two may merge several billion years from now. Galaxies are drawn larger than true scale here.',
  },
  {
    name: 'Laniakea',
    type: 'Supercluster',
    home: [20, 80, 175],
    stats: {
      Width: '~520 million light-years',
      Galaxies: '~100,000',
      'Our speed': '~600 km/s',
    },
    fact: 'Laniakea means “immense heaven” in Hawaiian. Its galaxies drift along shared streams towards a region called the Great Attractor. The streams here are an illustration.',
  },
  {
    name: 'Universe',
    type: 'Observable universe',
    home: [0, 90, 235],
    stats: {
      Width: '93 billion light-years',
      Age: '13.8 billion years',
      Galaxies: 'Hundreds of billions or more',
      Expansion: '~70 km/s per megaparsec',
    },
    fact: 'Galaxies form a cosmic web of threads around vast empty voids. We appear at the centre only because we can see equally far in every direction. This web is an illustration.',
  },
  {
    name: 'Multiverse',
    type: 'A theory, never observed',
    home: [40, 70, 215],
    stats: {
      'Universes we know of': '1',
      'Universes possible': 'Unknown',
      'Evidence found': 'None so far',
      'Idea behind it': 'Eternal inflation',
    },
    fact: 'We know of only one universe: ours. Some physicists suggest that space keeps inflating and forms separate “bubble” universes, perhaps with different laws of physics. Nobody knows if they exist or how to reach them. This picture is imagination.',
  },
];

// Name, right ascension (hours), declination (degrees), light-years, colour, size
const STARS = [
  ['Proxima Centauri', 14.495, -62.68, 4.24, '#ff7a52', 1.6],
  ['Alpha Centauri', 14.66, -60.83, 4.37, '#ffe9b0', 3.4],
  ['Barnard’s Star', 17.963, 4.69, 5.96, '#ff8a5c', 1.7],
  ['Wolf 359', 10.941, 7.01, 7.86, '#ff6a45', 1.5],
  ['Lalande 21185', 11.056, 35.97, 8.31, '#ff8f66', 1.8],
  ['Sirius', 6.752, -16.72, 8.6, '#cfe0ff', 5],
  ['Luyten 726-8', 1.65, -17.95, 8.73, '#ff7048', 1.5],
  ['Ross 154', 18.83, -23.84, 9.7, '#ff7a52', 1.5],
  ['Epsilon Eridani', 3.549, -9.46, 10.5, '#ffc27a', 2.8],
  ['61 Cygni', 21.115, 38.75, 11.4, '#ffb070', 2.5],
  ['Procyon', 7.655, 5.22, 11.46, '#fff4dd', 4.2],
  ['Tau Ceti', 1.734, -15.94, 11.9, '#ffe09a', 3],
];

// Name, right ascension, declination, million light-years, drawn radius
const GALAXIES = [
  ['Andromeda', 0.712, 41.27, 2.5, 11],
  ['Triangulum', 1.564, 30.66, 2.73, 6],
  ['Large Magellanic Cloud', 5.39, -69.76, 0.34, 2.6],
  ['NGC 6822', 19.749, -14.8, 1.6, 2],
  ['IC 1613', 1.08, 2.12, 2.4, 2],
  ['Leo A', 9.99, 30.75, 2.6, 1.6],
];

function onSky(raHours, decDegrees, distance) {
  const ra = (raHours / 24) * TAU;
  const dec = THREE.MathUtils.degToRad(decDegrees);
  return new THREE.Vector3(
    Math.cos(dec) * Math.cos(ra) * distance,
    Math.sin(dec) * distance,
    -Math.cos(dec) * Math.sin(ra) * distance
  );
}

const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 1.2;

// Glows at the rim like a soap bubble. `swirl` adds thin-film colours and wisps.
function bubbleMaterial(color, swirl) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color }, uSwirl: { value: swirl } },
    vertexShader: /* glsl */ `
      varying float vRim;
      varying vec3 vSide;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vRim = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(mv.xyz)));
        vSide = normal;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uSwirl;
      varying float vRim;
      varying vec3 vSide;
      void main() {
        vec3 q = vSide * 3.0 + uColor * 9.0;
        for (int i = 0; i < 4; i++) q += sin(q.yzx * 1.7 + float(i)) * 0.55;
        float wisp = 0.5 + 0.5 * sin(q.x + q.y * 1.3);
        vec3 film = 0.5 + 0.5 * cos(6.2832 * (vRim * 1.4 + wisp * 0.35 + vec3(0.0, 0.33, 0.67)));
        vec3 rim = mix(uColor, film, uSwirl * 0.35);
        gl_FragColor = vec4(rim * pow(vRim, 5.0 - uSwirl * 2.0) * 0.7 + uColor * uSwirl * wisp * wisp * 0.07, 1.0);
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

export class Cosmos {
  // onSelectHome(level) runs when the "you are here" label of a level is clicked.
  constructor(dotTexture, onSelectHome) {
    this.dot = dotTexture;
    this.onSelectHome = onSelectHome;
    this.scene = new THREE.Scene();
    this.home = []; // where we are, per level
    this.groups = [this.stars(), this.milkyWay(), this.localGroup(), this.laniakea(), this.universe(), this.multiverse()];
    this.groups.forEach((g) => {
      g.visible = false;
      this.scene.add(g);
    });
  }

  show(level) {
    this.groups.forEach((g, i) => (g.visible = i === level));
  }

  // fill(i, position, color) sets each point in turn.
  cloud(count, size, fill, opacity = 1) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const p = new THREE.Vector3();
    const k = new THREE.Color();
    for (let i = 0; i < count; i++) {
      fill(i, p, k);
      p.toArray(pos, i * 3);
      k.toArray(col, i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        map: this.dot, size, opacity, vertexColors: true, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
  }

  orb(position, color, size) {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.dot, color: new THREE.Color(color).multiplyScalar(1.6), transparent: true,
        depthWrite: false, blending: THREE.AdditiveBlending,
      })
    );
    s.position.copy(position);
    s.scale.setScalar(size);
    return s;
  }

  label(group, position, name, detail) {
    const el = document.createElement('div');
    el.className = 'label';
    el.textContent = name;
    if (detail) {
      const small = document.createElement('small');
      small.textContent = detail;
      el.append(small);
    }
    const o = new CSS2DObject(el);
    o.position.copy(position);
    o.center.set(0.5, 1.5);
    group.add(o);
    return el;
  }

  markHome(group, position, name) {
    const level = this.home.length;
    this.home.push(position.clone());
    group.add(this.orb(position, '#7dffb0', 3.5));
    const el = this.label(group, position, name, 'you are here');
    el.classList.add('here');
    el.addEventListener('click', () => this.onSelectHome(level));
  }

  spiral(radius, count, { arms = 2, twist = 3.2, core = '#ffdca0', rim = '#8fb4ff', size = 1 } = {}) {
    const a = new THREE.Color(core);
    const b = new THREE.Color(rim);
    return this.cloud(count, size, (i, p, k) => {
      if (i < count * 0.22) {
        // central bulge, stretched into a bar
        const r = radius * 0.16 * Math.abs(gauss());
        const t = Math.random() * TAU;
        p.set(Math.cos(t) * r * 1.9, gauss() * radius * 0.05, Math.sin(t) * r);
        k.copy(a).multiplyScalar(0.25 + Math.random() * 0.3);
        return;
      }
      const t = Math.pow(Math.random(), 0.7);
      const r = radius * (0.12 + 0.88 * t);
      const loose = Math.random() < 0.3;
      const angle = (i % arms) * (TAU / arms) + twist * Math.log(1 + t * 5) + (loose ? Math.random() * TAU : gauss() * 0.28);
      p.set(Math.cos(angle) * r, gauss() * radius * 0.014, Math.sin(angle) * r);
      k.copy(a).lerp(b, Math.min(1, t * 1.4)).multiplyScalar((loose ? 0.12 : 0.3) + Math.random() * 0.3);
      if (!loose && Math.random() < 0.03) k.set('#ff6f9c'); // star-forming clouds
    });
  }

  stars() {
    const g = new THREE.Group();
    const scale = 8; // units per light-year
    const lines = [];
    for (const [name, ra, dec, ly, color, size] of STARS) {
      const p = onSky(ra, dec, ly * scale);
      g.add(this.orb(p, color, size * 2));
      // Alpha Centauri and Proxima almost overlap, so they share one label.
      if (name !== 'Proxima Centauri') {
        this.label(g, p, name === 'Alpha Centauri' ? 'Alpha & Proxima Centauri' : name, `${name === 'Alpha Centauri' ? '4.2–4.4' : ly} ly`);
      }
      lines.push(new THREE.Vector3(), p);
    }
    g.add(
      new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(lines),
        new THREE.LineBasicMaterial({ color: 0x6f8cff, transparent: true, opacity: 0.16 })
      )
    );
    g.add(
      this.cloud(3500, 2.2, (i, p, k) => {
        p.randomDirection().multiplyScalar(500 + Math.random() * 600);
        k.setHSL(Math.random() < 0.5 ? 0.6 : 0.09, 0.5, 0.3 + Math.random() * 0.5);
      })
    );
    this.markHome(g, new THREE.Vector3(), 'Solar System');
    return g;
  }

  milkyWay() {
    const g = new THREE.Group();
    g.add(this.spiral(100, 46000, { arms: 4, size: 1.5 }));
    const origin = new THREE.Vector3();
    g.add(this.orb(origin, '#ffe2ae', 26));
    this.label(g, origin, 'Galactic centre', 'black hole Sagittarius A*');
    this.markHome(g, new THREE.Vector3(18, 0, 49), 'Solar System');
    return g;
  }

  localGroup() {
    const g = new THREE.Group();
    for (const [name, ra, dec, mly, radius] of GALAXIES) {
      const p = onSky(ra, dec, mly * 33);
      const galaxy = this.spiral(radius, radius > 5 ? 9000 : 1200, { size: radius > 5 ? 0.45 : 0.6 });
      galaxy.position.copy(p);
      galaxy.rotation.set(ra, dec, ra * 2);
      g.add(galaxy, this.orb(p, '#ffe2b8', radius * 0.7));
      this.label(g, p, name, name.startsWith('Large') ? '160,000 ly away' : `${mly} million ly`);
    }
    const ours = this.spiral(7, 8000, { arms: 4, size: 0.4 });
    ours.rotation.x = 0.5;
    g.add(ours);
    this.markHome(g, new THREE.Vector3(), 'Milky Way');
    return g;
  }

  laniakea() {
    const g = new THREE.Group();
    const attractor = new THREE.Vector3(-28, -4, 10);
    const here = new THREE.Vector3(58, 10, -14);
    const strands = Array.from({ length: 190 }, (_, i) => {
      const start = i === 0 ? here.clone() : new THREE.Vector3().randomDirection().multiply(new THREE.Vector3(92, 46, 66));
      const bend = start.clone().lerp(attractor, 0.5).add(new THREE.Vector3(gauss(), gauss() * 0.6, gauss()).multiplyScalar(20));
      return new THREE.QuadraticBezierCurve3(start, bend, attractor);
    });
    const jitter = new THREE.Vector3();
    g.add(
      this.cloud(36000, 0.95, (i, p, k) => {
        const t = Math.pow(Math.random(), 0.85);
        strands[i % strands.length].getPoint(t, p);
        p.add(jitter.set(gauss(), gauss(), gauss()).multiplyScalar(0.4 + 1.4 * (1 - t)));
        k.set('#5b7dff').lerp(new THREE.Color('#ffb066'), t * t).multiplyScalar(0.25 + Math.random() * 0.4);
      })
    );
    const clusters = [
      ['Great Attractor', 'the streams lead here', attractor, 15],
      ['Virgo Cluster', '~54 million ly from us', new THREE.Vector3(44, 20, -6), 8],
      ['Centaurus Cluster', '', new THREE.Vector3(-2, 14, 4), 7],
      ['Hydra Cluster', '', new THREE.Vector3(-8, 18, -30), 7],
      ['Fornax Cluster', '', new THREE.Vector3(56, -22, 14), 6],
    ];
    for (const [name, detail, p, size] of clusters) {
      g.add(this.orb(p, '#ffc890', size));
      g.add(this.cloud(500, 0.9, (i, q, k) => {
        q.set(gauss(), gauss(), gauss()).multiplyScalar(size * 0.45).add(p);
        k.set('#ffcf9a').multiplyScalar(0.3 + Math.random() * 0.4);
      }));
      this.label(g, p, name, detail);
    }
    this.markHome(g, here, 'Local Group');
    return g;
  }

  universe() {
    const g = new THREE.Group();
    const nodes = Array.from({ length: 420 }, () =>
      new THREE.Vector3().randomDirection().multiplyScalar(98 * Math.cbrt(Math.random()))
    );
    const links = [];
    nodes.forEach((n, i) => {
      nodes
        .map((m, j) => [n.distanceToSquared(m), j])
        .sort((a, b) => a[0] - b[0])
        .slice(1, 4)
        .forEach(([, j]) => i < j && links.push([n, nodes[j]]));
    });
    g.add(
      this.cloud(48000, 1.1, (i, p, k) => {
        const [a, b] = links[i % links.length];
        const t = Math.random();
        const near = Math.abs(t - 0.5) * 2; // 1 at the nodes, 0 mid-thread
        p.copy(a).lerp(b, t);
        p.x += gauss() * 0.9;
        p.y += gauss() * 0.9;
        p.z += gauss() * 0.9;
        k.set('#6a5cff').lerp(new THREE.Color('#ffd0a0'), near * near).multiplyScalar(0.35 + Math.random() * 0.5);
      })
    );
    g.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(101, 48, 24),
        bubbleMaterial(new THREE.Color(0.3, 0.38, 1), 0)
      )
    );
    this.label(g, new THREE.Vector3(-74, 68, 0), 'Edge of what we can see', '46.5 billion ly away');
    this.markHome(g, new THREE.Vector3(), 'Laniakea');
    return g;
  }

  // Bubble universes that do not touch, each with its own colour and web of galaxies.
  multiverse() {
    const g = new THREE.Group();
    const bubbles = [{ p: new THREE.Vector3(), r: 20, hue: 0.63 }];
    for (let tries = 0; tries < 4000 && bubbles.length < 46; tries++) {
      const r = 4 + Math.pow(Math.random(), 2) * 20;
      const p = new THREE.Vector3().randomDirection().multiplyScalar(30 + 95 * Math.cbrt(Math.random()));
      p.y *= 0.7;
      if (bubbles.every((b) => b.p.distanceTo(p) > b.r + r + 1.5)) bubbles.push({ p, r, hue: Math.random() });
    }
    const sphere = new THREE.SphereGeometry(1, 48, 32);
    const webs = bubbles.map((b) => {
      const mesh = new THREE.Mesh(sphere, bubbleMaterial(new THREE.Color().setHSL(b.hue, 0.75, 0.6), 1));
      mesh.position.copy(b.p);
      mesh.scale.setScalar(b.r);
      g.add(mesh);
      const nodes = Array.from({ length: 26 }, () => new THREE.Vector3().randomDirection().multiplyScalar(b.r * 0.86 * Math.cbrt(Math.random())));
      return nodes.map((n) => [n, nodes.filter((m) => m !== n).sort((x, y) => n.distanceToSquared(x) - n.distanceToSquared(y))[Math.floor(Math.random() * 3)]]);
    });
    const volume = bubbles.flatMap((b, i) => Array(Math.ceil(b.r * b.r * 0.06)).fill(i));
    g.add(
      this.cloud(42000, 0.6, (i, p, k) => {
        const n = volume[i % volume.length];
        const b = bubbles[n];
        const [from, to] = webs[n][Math.floor(Math.random() * webs[n].length)];
        const t = Math.random();
        p.copy(from).lerp(to, t);
        p.set(p.x + gauss() * b.r * 0.02, p.y + gauss() * b.r * 0.02, p.z + gauss() * b.r * 0.02).add(b.p);
        k.setHSL((b.hue + 0.08 * Math.random()) % 1, 0.6, 0.25 + Math.random() * 0.3 + Math.abs(t - 0.5) * 0.3);
      })
    );
    // A faint haze for the space between them.
    g.add(
      this.cloud(900, 34, (i, p, k) => {
        p.randomDirection().multiplyScalar(60 + Math.random() * 260);
        k.setHSL(0.62 + Math.random() * 0.25, 0.7, 0.012 + Math.random() * 0.012);
      })
    );
    this.label(g, new THREE.Vector3(0, 74, 0), 'Other universes?', 'an idea, not a discovery');
    this.markHome(g, new THREE.Vector3(), 'Our universe');
    return g;
  }
}
