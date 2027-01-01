// How a real city looks: sky, sunlight through the day, and the materials of
// buildings, streets, ground and water. `look` holds the uniforms they all share.
import * as THREE from 'three';

const c = (hex) => new THREE.Color(hex);

// The light at certain hours; anything between is blended. `ground` tints the satellite
// picture, `shade` is what remains of it in shadow, `dark` switches lamps and windows on.
const DAY = [
  { at: 0, zenith: '#02040f', horizon: '#141530', light: '#9db4ff', sun: 0.35, ambient: 0.22, ground: '#1b2036', shade: '#8a90a8', dark: 1 },
  { at: 4.8, zenith: '#04081d', horizon: '#232347', light: '#9db4ff', sun: 0.3, ambient: 0.24, ground: '#20253d', shade: '#8a90a8', dark: 1 },
  { at: 6.2, zenith: '#31508f', horizon: '#f2a27c', light: '#ff9c5e', sun: 1.3, ambient: 0.55, ground: '#a58a8d', shade: '#7f86ad', dark: 0.5 },
  { at: 8, zenith: '#2f6cc2', horizon: '#cfe0ee', light: '#ffe2bb', sun: 2.9, ambient: 0.75, ground: '#fff3e2', shade: '#6f7f9c', dark: 0 },
  { at: 12.5, zenith: '#2463bd', horizon: '#bcd6ec', light: '#fff6e8', sun: 3.5, ambient: 0.85, ground: '#ffffff', shade: '#68778f', dark: 0 },
  { at: 17, zenith: '#2f66b8', horizon: '#e2d9cc', light: '#ffdda8', sun: 2.9, ambient: 0.75, ground: '#fff0da', shade: '#6f7a99', dark: 0 },
  { at: 18.8, zenith: '#3a4690', horizon: '#ff8d5c', light: '#ff8a48', sun: 1.9, ambient: 0.6, ground: '#cf9788', shade: '#7c7aa8', dark: 0.45 },
  { at: 20, zenith: '#0d1236', horizon: '#57365f', light: '#8b86d8', sun: 0.35, ambient: 0.32, ground: '#39365a', shade: '#8a90a8', dark: 0.9 },
  { at: 21.2, zenith: '#03051a', horizon: '#191838', light: '#9db4ff', sun: 0.35, ambient: 0.24, ground: '#1f243c', shade: '#8a90a8', dark: 1 },
  { at: 24, zenith: '#02040f', horizon: '#141530', light: '#9db4ff', sun: 0.35, ambient: 0.22, ground: '#1b2036', shade: '#8a90a8', dark: 1 },
];
const COLOURS = ['zenith', 'horizon', 'light', 'ground', 'shade'];
for (const k of DAY) for (const name of COLOURS) k[name] = c(k[name]);

export function lightAt(hour) {
  const i = Math.max(1, DAY.findIndex((k) => k.at >= hour));
  const [a, b] = [DAY[i - 1], DAY[i]];
  const t = (hour - a.at) / (b.at - a.at);
  const out = {};
  for (const name of COLOURS) out[name] = a[name].clone().lerp(b[name], t);
  for (const name of ['sun', 'ambient', 'dark']) out[name] = a[name] + (b[name] - a[name]) * t;
  return out;
}

export const partOfDay = (h) => (h < 5 || h >= 20 ? 'Night' : h < 7.5 ? 'Sunrise' : h < 17.5 ? 'Day' : 'Sunset');

export function makeLook() {
  return {
    uTime: { value: 0 }, uDark: { value: 0 }, uWet: { value: 0 }, uCloud: { value: 0.35 },
    uZenith: { value: c('#2463bd') }, uSkyTint: { value: c('#bcd6ec') }, uSun: { value: new THREE.Vector3(0, 1, 0) },
    uMoon: { value: new THREE.Vector3(0.35, 0.62, 0.45).normalize() }, uSunTint: { value: c('#ffffff') },
    uGroundTint: { value: c('#ffffff') }, uShade: { value: c('#68778f') },
    uClose: { value: null }, uCloseBox: { value: new THREE.Vector3() },
  };
}

const NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), f.x), f.y);
}`;

// ---------- Sky ----------
export function skyMaterial(look) {
  return new THREE.ShaderMaterial({
    uniforms: look,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith, uSkyTint, uSun, uSunTint, uMoon;
      uniform float uTime, uDark, uCloud;
      varying vec3 vDir;
      ${NOISE}
      float fbm(vec2 p) {
        float sum = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          sum += amp * vnoise(p);
          p = p * 2.07 + 11.3;
          amp *= 0.5;
        }
        return sum / 0.9375;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(uSkyTint, uZenith, pow(h, 0.48));
        float s = max(dot(d, uSun), 0.0);
        float up = smoothstep(-0.08, 0.03, uSun.y);
        col += uSunTint * up * (pow(s, 6.0) * 0.12 + pow(s, 160.0) * 0.5 + smoothstep(0.9994, 0.9998, s) * 9.0);

        float night = uDark * uDark * uDark;
        vec3 cell = d * 190.0;
        float star = step(0.9975, hash21(floor(cell.xy) + floor(cell.z) * 17.0)) * smoothstep(0.45, 0.05, length(fract(cell) - 0.5));
        col += star * night * smoothstep(0.02, 0.35, h) * 1.6;
        float m = dot(d, uMoon);
        float face = smoothstep(0.9990, 0.9992, m);
        col = mix(col, vec3(0.95, 0.96, 1.0) * (1.25 - 0.5 * vnoise(d.xy * 60.0)), face * night);
        col += vec3(0.5, 0.6, 1.0) * pow(max(m, 0.0), 220.0) * night * 0.16;

        if (d.y > 0.015) {
          vec2 p = d.xz / (d.y + 0.16) * 1.25 + uTime * 0.006;
          float n = fbm(p);
          float cover = smoothstep(0.66 - uCloud * 0.42, 0.92 - uCloud * 0.36, n) * smoothstep(0.015, 0.16, d.y);
          float lit = clamp(0.55 + (n - fbm(p + uSun.xz * 0.22)) * 2.4, 0.0, 1.0);
          vec3 shadeSide = mix(uSkyTint, uZenith, 0.35) * mix(0.8, 0.42, uCloud);
          vec3 sunSide = mix(uSkyTint, uSunTint * 1.15, 0.75 * up) * mix(1.0, 0.55, uCloud);
          col = mix(col, mix(shadeSide, sunSide, lit), cover * 0.92);
        }
        // Only reflections see below the horizon.
        col = mix(col, uSkyTint * 0.3, smoothstep(0.0, -0.12, d.y));
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

// ---------- Buildings ----------
// Each building carries a random number (the alpha of its colour) that picks its window
// size, balconies and glass. Patterns fade out before they get too small to see.
export function buildingMaterial(look) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, look);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 facade;\nvarying vec3 vFacade;\nvarying vec3 vAt;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacade = facade;\nvAt = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFacade;
        varying vec3 vAt;
        uniform float uDark;
        uniform vec3 uSkyTint;
        ${NOISE}
        float box1(float x, float lo, float hi, float soft) {
          return smoothstep(lo - soft, lo + soft, x) - smoothstep(hi - soft, hi + soft, x);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `vec3 paint = vColor.rgb;
        float seed = vColor.a;
        vec3 faceNormal = normalize(cross(dFdx(vAt), dFdy(vAt)));
        float wall = 1.0 - step(0.5, abs(faceNormal.y));
        float above = vFacade.y;
        float below = vFacade.z;
        float upright = step(0.0, above);
        float tower = step(0.9, seed);
        float ribbon = step(0.68, fract(seed * 53.7)) * (1.0 - tower);
        float balcony = step(0.55, fract(seed * 71.3)) * (1.0 - tower) * (1.0 - ribbon);
        vec2 grid = mix(vec2(0.32 + 0.2 * fract(seed * 37.1), 0.31 + 0.06 * fract(seed * 91.7)), vec2(0.17, 0.37), tower);
        vec2 cell = vec2(vFacade.x, above) / grid;
        vec2 room = floor(cell);
        vec2 f = fract(cell);
        vec2 blur = fwidth(cell);
        vec2 soft = clamp(blur * 0.6, 0.004, 0.3);
        float sharp = 1.0 - smoothstep(0.25, 0.8, max(blur.x, blur.y));
        float side = mix(mix(0.24, 0.05, ribbon), 0.035, tower);
        vec2 tall = mix(vec2(0.3, 0.86), vec2(0.05, 0.96), tower);
        float pane = box1(f.x, side, 1.0 - side, soft.x) * box1(f.y, tall.x, tall.y, soft.y);
        float frame = box1(f.x, side - 0.035, 1.035 - side, soft.x) * box1(f.y, tall.x - 0.05, tall.y + 0.035, soft.y) - pane;
        float bar = box1(f.x, 0.49, 0.51, soft.x) * (1.0 - tower);
        float top = step(0.1, below);

        float worn = vnoise(vec2(vFacade.x * 2.1, above * 0.7)) * 0.5 + vnoise(vec2(vFacade.x * 11.0, above * 3.0)) * 0.5;
        float rough2 = (hash21(floor(vec2(vFacade.x, above) * 90.0)) - 0.5) * (1.0 - smoothstep(0.004, 0.02, fwidth(above) + fwidth(vFacade.x)));
        vec3 plaster = paint * (0.9 + 0.17 * worn + rough2 * 0.07);
        float slab = box1(f.y, -0.1, 0.07, soft.y) * balcony;
        float under = box1(f.y, 0.88, 1.1, soft.y) * balcony;
        plaster = mix(plaster, vec3(0.78), slab * 0.55) * (1.0 - under * 0.35);
        float rail = box1(f.y, 0.07, 0.3, soft.y) * balcony * step(0.5, fract(vFacade.x / 0.018)) * (1.0 - smoothstep(0.3, 0.8, fwidth(vFacade.x) / 0.018));
        plaster *= 1.0 - rail * 0.5;
        float depth = mix(0.5, 1.0, smoothstep(tall.y, tall.y - 0.16, f.y)) * mix(0.75, 1.0, smoothstep(side, side + 0.08, f.x));
        float curtain = step(0.66, hash21(room + 11.0)) * step(0.5 + 0.3 * hash21(room + 5.0), f.y) * (1.0 - tower);
        vec3 glass = mix(vec3(0.035, 0.05, 0.065), vec3(0.34, 0.32, 0.29), curtain * 0.6) * depth;
        float isGlass = pane * (1.0 - bar) * upright * top;
        vec3 face = mix(plaster, plaster * 1.18 + 0.03, frame * (1.0 - tower) * upright);
        face = mix(face, mix(glass, vec3(0.05, 0.08, 0.11), tower), isGlass);

        // Some street fronts are shops, with an awning or sign above the glass.
        vec2 plot = floor(vAt.xz / 5.0);
        float shop = step(0.42, hash21(plot + 7.0)) * upright * (1.0 - step(0.42, above)) * step(0.45, above + below);
        float front = box1(fract(vFacade.x / 0.36), 0.05, 0.95, 0.02) * box1(above, 0.05, 0.28, 0.004);
        float sign = box1(above, 0.315, 0.375, 0.004);
        vec3 neon = 0.5 + 0.5 * cos(6.2832 * (hash21(plot) * 0.45 + 0.62 + vec3(0.25, 0.7, 0.05)));
        vec3 shopFace = mix(plaster * 0.72, vec3(0.04, 0.05, 0.06), front);
        shopFace = mix(shopFace, mix(neon * 0.6, vec3(0.75), 0.25), sign);
        face = mix(face, shopFace, shop);
        isGlass = mix(isGlass, front, shop);

        // A cornice along the roof line, and grime where the wall meets the ground.
        float ledge = box1(below, -0.1, 0.06, 0.004) * (1.0 - tower);
        face = mix(face, plaster * 1.2, ledge * upright);
        face *= 1.0 - 0.35 * box1(below, 0.06, 0.1, 0.01) * upright * (1.0 - tower);
        face *= mix(0.62, 1.0, smoothstep(-0.02, 0.45, above + (1.0 - upright) * 9.0));
        vec3 farFace = mix(paint * 0.74, mix(paint * 0.35, uSkyTint * 0.3, 0.5), tower);

        vec3 roof = mix(paint, vec3(0.42, 0.41, 0.4), 0.65) * (0.72 + 0.32 * vnoise(vAt.xz * 1.6) + 0.12 * vnoise(vAt.xz * 14.0));
        diffuseColor.rgb = mix(roof, mix(farFace, face, sharp), wall);
        float shine = isGlass * sharp * wall + (1.0 - sharp) * wall * mix(0.12, 0.6, tower);`
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.07, min(shine, 1.0));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = 0.0;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Flat glass mirrors the sky more strongly than plain reflection gives.
        float edge = 1.0 - abs(dot(normalize(vViewPosition), normal));
        totalEmissiveRadiance += uSkyTint * shine * (0.05 + 0.5 * pow(edge, 3.0)) * (1.0 - uDark * 0.6);
        float lit = step(0.58, hash21(room + plot + floor(seed * 40.0)));
        vec3 lamp = mix(vec3(1.0, 0.62, 0.28), vec3(0.62, 0.8, 1.0), step(0.78, hash21(room + 3.0)));
        float inside = 0.55 + 0.45 * hash21(room * 1.7);
        vec3 rooms = mix(vec3(0.13, 0.09, 0.055), lamp * lit * isGlass * inside * depth * 0.75, sharp) * (1.0 - shop) * upright;
        float glowDown = exp(-max(above, 0.0) * 5.0) * upright * (1.0 - front);
        totalEmissiveRadiance += wall * uDark * (rooms + shop * sharp * (front * vec3(1.0, 0.7, 0.42) * (0.18 + 0.2 * hash21(floor(vFacade.xx / 0.36) + plot)) + sign * neon * 1.25) + plaster * vec3(1.0, 0.62, 0.32) * glowDown * 0.16);`
      );
  };
  return material;
}

// Draws a flat surface at its own brightness, darkened only where a shadow falls.
function shadowedFlat(material, look, edit) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, look);
    shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
      .replace(/vec3 outgoingLight = [^;]+;/, 'vec3 outgoingLight = diffuseColor.rgb * mix(uShade, vec3(1.0), getShadowMask()) + extraLight;');
    edit(shader);
  };
  return material;
}

// ---------- Streets ----------
// Asphalt, lane markings, crossings and pavements, with pools of lamp light at night.
export function roadMaterial(look) {
  const base = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
  return shadowedFlat(base, look, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 street;\nattribute float type;\nvarying vec4 vStreet;\nvarying float vType;\nvarying vec2 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStreet = street;\nvType = type;\nvAt = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vStreet;
        varying float vType;
        varying vec2 vAt;
        uniform float uDark, uWet, uTime;
        uniform vec3 uGroundTint, uShade, uSkyTint, uZenith, uSun, uSunTint;
        ${NOISE}
        float band(float x, float at, float halfWidth) {
          float soft = fwidth(x);
          return (1.0 - smoothstep(halfWidth, halfWidth + soft, abs(x - at))) * min(1.0, halfWidth * 2.0 / max(soft, 1e-4));
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float across = vStreet.x;
        float along = vStreet.y;
        float halfWide = vStreet.z;
        float pixel = fwidth(along) + fwidth(across);
        float near = 1.0 - smoothstep(0.02, 0.12, pixel);
        float close = 1.0 - smoothstep(0.003, 0.016, pixel);
        float grain = (hash21(floor(vAt * 190.0)) - 0.5) * close;
        float broad = vnoise(vAt * 1.3) * 0.6 + vnoise(vAt * 6.1) * 0.4;
        float gloss = 0.05;
        vec3 col;
        if (vType < 0.5) {
          vec2 slab = vAt / 0.16;
          float joint = max(band(fract(slab.x), 0.0, 0.025), band(fract(slab.y), 0.0, 0.025)) * near;
          float tone = hash21(floor(slab)) - 0.5;
          float fromKerb = abs(abs(across) - (halfWide - 0.25));
          col = vec3(0.4, 0.385, 0.36) * (0.86 + 0.24 * broad + tone * 0.09 * near + grain * 0.1) * (1.0 - joint * 0.35);
          col = mix(col, vec3(0.55, 0.54, 0.51), 1.0 - smoothstep(0.012, 0.02, fromKerb));
          col *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.012, abs(fromKerb - 0.022)));
        } else {
          col = vec3(0.062, 0.064, 0.07) * (0.8 + 0.42 * broad + grain * 0.5);
          // Darker patches of repair, thin cracks and lanes polished by tyres.
          float patchy = step(0.86, hash21(floor(vec2(along / 1.9, across / (halfWide * 0.5)))));
          col *= 1.0 - 0.24 * patchy * near;
          float crack = 1.0 - smoothstep(0.0, 0.035, abs(vnoise(vAt * 3.4) - 0.5) + (1.0 - smoothstep(0.45, 0.6, vnoise(vAt * 0.7))) * 0.3);
          col *= 1.0 - 0.45 * crack * close;
          float lane = abs(abs(across) - halfWide * 0.5);
          col *= 1.0 + 0.14 * (1.0 - smoothstep(0.0, 0.03, abs(lane - 0.075)));
          col *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.03, lane));
          vec2 lid = vec2(mod(along, 5.3) - 2.6, across - halfWide * 0.28);
          float cover = 1.0 - smoothstep(0.03, 0.034, length(lid));
          col = mix(col, vec3(0.1, 0.095, 0.09) * (0.7 + 0.5 * step(0.5, fract(lid.x * 90.0))), cover * near * step(vType, 2.5));
          float gutter = smoothstep(halfWide - 0.07, halfWide, abs(across));
          col *= 1.0 - 0.3 * gutter;

          float clear = step(halfWide + 0.55, vStreet.w) * (1.0 - step(2.5, vType));
          float dash = step(fract(along / 0.9), 0.4);
          float faded = 0.62 + 0.38 * smoothstep(0.25, 0.6, vnoise(vAt * 9.0));
          vec3 white = vec3(0.56) * faded;
          vec3 yellow = vec3(0.6, 0.36, 0.04) * faded;
          col = mix(col, white, band(abs(across), halfWide - 0.05, 0.007) * clear);
          if (vType < 1.5) col = mix(col, yellow, band(abs(across), 0.014, 0.006) * clear);
          else col = mix(col, white, band(across, 0.0, 0.007) * dash * clear);
          if (vType < 1.5 && halfWide > 0.5) col = mix(col, white, band(abs(across), halfWide * 0.5, 0.006) * dash * clear);
          float marked = (1.0 - step(2.5, vType)) * step(0.4, halfWide);
          float crossing = step(halfWide + 0.2, vStreet.w) * step(vStreet.w, halfWide + 0.45) * marked;
          col = mix(col, white, crossing * step(0.5, fract(across / 0.1)) * 0.9 * near);
          col = mix(col, white, band(vStreet.w, halfWide + 0.52, 0.016) * marked * step(0.0, across) * near); // stop line
          gloss = 0.1;
        }
        // Lamps stand every 3.5 units, on alternate sides.
        float post = floor(along / 3.5 + 0.5);
        float lampSide = mod(post, 2.0) < 0.5 ? 1.0 : -1.0;
        vec2 toLamp = vec2(along - post * 3.5, across - lampSide * (halfWide - 0.1));
        float pool = vType > 2.5 ? 0.12 : exp(-dot(toLamp, toLamp) * 1.25);

        // Rain darkens the street and turns it into a dim mirror, most of all in puddles.
        float puddle = uWet * smoothstep(0.52, 0.66, vnoise(vAt * 1.7 + 4.0));
        vec2 ripple = vec2(vnoise(vAt * 24.0 + uTime * 3.0), vnoise(vAt * 24.0 - uTime * 3.0 + 9.0)) - 0.5;
        vec3 viewDir = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
        vec3 faceUp = normalize(vec3(ripple.x * 0.12 * uWet, 1.0, ripple.y * 0.12 * uWet));
        float glance = pow(1.0 - clamp(dot(viewDir, faceUp), 0.0, 1.0), 4.0);
        vec3 mirror = reflect(-viewDir, faceUp);
        vec3 sky = mix(uSkyTint, uZenith, clamp(mirror.y, 0.0, 1.0));
        float mirrorAmount = mix(gloss, 0.55, max(uWet * 0.6, puddle)) * (0.06 + glance);
        vec3 extraLight = sky * mirrorAmount;
        extraLight += uSunTint * pow(max(dot(mirror, uSun), 0.0), mix(18.0, 260.0, uWet)) * mix(0.05, 0.9, uWet) * (1.0 - uDark);
        extraLight += uDark * vec3(1.0, 0.62, 0.3) * pool * (uWet * 0.25 * (0.3 + glance * 2.0));
        col *= 1.0 - 0.42 * uWet;
        diffuseColor.rgb = col * (uGroundTint + uDark * vec3(1.25, 0.82, 0.46) * pool);`
      );
  });
}

// ---------- Ground and water ----------
// The satellite picture, with a sharper one laid over it around the player, and moving water
// where the map has any. `water` is that tile's own { value: texture } uniform.
export function groundMaterial(look, texture, water) {
  const base = new THREE.MeshLambertMaterial({ color: texture ? 0xe6e6e6 : 0x67755f, map: texture ?? null });
  return shadowedFlat(base, look, (shader) => {
    shader.uniforms.uWater = water;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nvarying vec2 vTile;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;\nvTile = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vGround;
        varying vec2 vTile;
        uniform sampler2D uClose, uWater;
        uniform vec3 uCloseBox, uGroundTint, uShade, uSkyTint, uZenith, uSun, uSunTint;
        uniform float uTime, uDark, uWet;
        ${NOISE}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 inBox = (vGround - uCloseBox.xy) / max(uCloseBox.z, 1e-3);
        vec2 rim = min(inBox, 1.0 - inBox);
        float inside = uCloseBox.z > 0.0 ? smoothstep(0.0, 0.06, min(rim.x, rim.y)) : 0.0;
        vec3 closeUp = texture2D(uClose, vec2(inBox.x, 1.0 - inBox.y)).rgb * 0.9;
        diffuseColor.rgb = mix(diffuseColor.rgb, closeUp, inside);
        float fine = 1.0 - smoothstep(0.01, 0.06, fwidth(vGround.x) + fwidth(vGround.y));
        float green = smoothstep(0.0, 0.05, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.96);
        float blades = vnoise(vGround * vec2(70.0, 52.0)) * 0.6 + vnoise(vGround * 17.0) * 0.4;
        diffuseColor.rgb *= 1.0 + (blades - 0.5) * (0.28 + 0.4 * green) * fine;
        diffuseColor.rgb *= 1.0 - 0.25 * uWet;
        diffuseColor.rgb *= uGroundTint;
        vec3 extraLight = vec3(0.0);
        float wave = smoothstep(0.35, 0.65, texture2D(uWater, vec2(vTile.x, 1.0 - vTile.y)).r);
        if (wave > 0.0) {
          vec3 viewDir = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
          float far = clamp(length(vViewPosition) / 260.0, 0.0, 1.0);
          vec2 p = vGround * 0.9;
          float e = 0.09;
          #define SEA(q) (vnoise((q) + uTime * 0.35) * 0.55 + vnoise((q) * 2.3 - uTime * 0.5) * 0.3 + vnoise((q) * 5.9 + uTime * 0.9) * 0.15)
          float here = SEA(p);
          vec2 slope = vec2(SEA(p + vec2(e, 0.0)) - here, SEA(p + vec2(0.0, e)) - here) / e;
          // Waves too small to see would only flicker.
          float calm = (1.0 - far * 0.8) * (1.0 - smoothstep(0.06, 0.45, fwidth(vGround.x) + fwidth(vGround.y)));
          vec3 n = normalize(vec3(-slope.x * 0.3 * calm, 1.0, -slope.y * 0.3 * calm));
          float glance = 0.03 + 0.97 * pow(1.0 - clamp(dot(viewDir, n), 0.0, 1.0), 5.0);
          vec3 mirror = reflect(-viewDir, n);
          vec3 sky = mix(uSkyTint, uZenith, pow(clamp(mirror.y, 0.0, 1.0), 0.5));
          extraLight = wave * (sky * min(glance, 0.75) + uSunTint * pow(max(dot(mirror, uSun), 0.0), 180.0) * 2.2 * (1.0 - uDark * 0.7));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.95, 1.02) * (0.85 + 0.3 * here), wave) * (1.0 - wave * min(glance, 0.75));
        }`
      );
  });
}
