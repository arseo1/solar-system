// Small textures drawn in code: Saturn's rings and soft glows.
import * as THREE from 'three';

// Small seeded random generator so the rings look the same on each load.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function saturnRings() {
  const [c, ctx] = canvas(512, 4);
  const r = rng(11);
  const img = ctx.createImageData(512, 4);
  let level = 0.6;
  for (let x = 0; x < 512; x++) {
    const t = x / 511;
    if (x % 6 === 0) level = 0.35 + r() * 0.65;
    let alpha = level;
    if (t > 0.58 && t < 0.64) alpha = 0.04; // the Cassini Division
    if (t < 0.12) alpha *= t / 0.12;
    if (t > 0.94) alpha *= (1 - t) / 0.06;
    const shade = 0.75 + r() * 0.25;
    for (let y = 0; y < 4; y++) {
      const i = (y * 512 + x) * 4;
      img.data[i] = 226 * shade;
      img.data[i + 1] = 200 * shade;
      img.data[i + 2] = 158 * shade;
      img.data[i + 3] = alpha * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(c);
}

// Neutral version of the glow, for anything that is tinted by its material.
export function softDot() {
  const [c, ctx] = canvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.3, 'rgba(255, 255, 255, 0.45)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return toTexture(c);
}

export function glow() {
  const [c, ctx] = canvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255, 236, 170, 1)');
  g.addColorStop(0.18, 'rgba(255, 200, 90, 0.7)');
  g.addColorStop(0.45, 'rgba(255, 140, 40, 0.18)');
  g.addColorStop(1, 'rgba(255, 120, 20, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return toTexture(c);
}

