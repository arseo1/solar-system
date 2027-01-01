// Realistic planet surfaces: city lights and shining seas on Earth, relief on rocky
// worlds, Saturn's rings with shadows, and sharper pictures for the planet being visited.
import * as THREE from 'three';

const loader = new THREE.TextureLoader();
export function loadPicture(file, apply) {
  loader.load(`/textures/${file}`, (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    apply(t);
  });
}

const RELIEF = { mercury: 2.2, mars: 1.4, moon: 2.6 };
const SHARPER = { earth: 'earth-4k.jpg', mars: 'mars-4k.jpg', jupiter: 'jupiter-4k.jpg' };

export function setPicture(material, id, texture) {
  material.map = texture;
  if (RELIEF[id]) {
    material.bumpMap = texture; // dark crater floors read as low ground
    material.bumpScale = RELIEF[id];
  }
  material.color.set(0xffffff);
  material.needsUpdate = true;
}

// Loads the sharper picture of the visited planet and lets go of the previous one.
let sharp = null;
export function sharpen(body) {
  const id = body?.data.id;
  if (sharp?.id === id) return;
  if (sharp?.texture) {
    setPicture(sharp.material, sharp.id, sharp.plain);
    sharp.texture.dispose();
  }
  sharp = null;
  if (!SHARPER[id]) return;
  const mine = (sharp = { id, material: body.mesh.material, plain: null, texture: null });
  loadPicture(SHARPER[id], (t) => {
    if (sharp !== mine || !mine.material.map) {
      t.dispose();
      if (sharp === mine) sharp = null;
      return;
    }
    mine.plain = mine.material.map;
    mine.texture = t;
    setPicture(mine.material, id, t);
  });
}

// Earth: seas reflect the Sun, and cities shine on the night side.
export function earthMaterial(color) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 });
  const night = { value: null };
  loadPicture('earth-night.jpg', (t) => {
    night.value = t;
    material.defines = { ...material.defines, CITY_LIGHTS: '' };
    material.needsUpdate = true;
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNight;')
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float sea = smoothstep(0.004, 0.05, diffuseColor.b - diffuseColor.r * 1.25) * (1.0 - smoothstep(0.25, 0.5, diffuseColor.r));
        roughnessFactor = mix(roughnessFactor, 0.38, sea);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        #if defined(CITY_LIGHTS) && defined(USE_MAP) && NUM_POINT_LIGHTS > 0
          float sunlight = dot(normal, normalize(pointLights[0].position + vViewPosition));
          vec3 cities = texture2D(uNight, vMapUv).rgb;
          totalEmissiveRadiance += pow(cities, vec3(1.35)) * vec3(2.6, 2.0, 1.25) * smoothstep(0.08, -0.14, sunlight);
          // A band of red light where day meets night.
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.25, 0.82, 0.62), exp(-pow(sunlight * 7.0, 2.0)) * 0.6);
        #endif`
      );
  };
  return material;
}

// Rings lit by the Sun, darkened where the planet's shadow crosses them.
export function ringMaterial(holder, radius) {
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
  loadPicture('saturn-ring.png', (t) => {
    material.map = t;
    material.needsUpdate = true;
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCentre = { value: holder.position };
    shader.uniforms.uRadius = { value: radius };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRingAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRingAt = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRingAt;\nuniform vec3 uCentre;\nuniform float uRadius;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 toSun = normalize(-vRingAt);
        vec3 from = vRingAt - uCentre;
        float along = dot(from, toSun);
        float miss = length(from - toSun * along);
        float shadow = along < 0.0 ? smoothstep(uRadius * 0.96, uRadius * 1.02, miss) : 1.0;
        diffuseColor.rgb *= mix(0.04, 1.15, shadow);`
      );
  };
  return material;
}

// The shadow of the rings falling across the planet itself.
export function shadeByRings(material, tilted, inner, outer) {
  const axis = { value: new THREE.Vector3(0, 1, 0) };
  const centre = { value: new THREE.Vector3() };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uAxis: axis, uCentre: centre, uRings: { value: new THREE.Vector2(inner, outer) } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBodyAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBodyAt = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBodyAt;\nuniform vec3 uAxis;\nuniform vec3 uCentre;\nuniform vec2 uRings;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 toSun = normalize(-vBodyAt);
        vec3 from = vBodyAt - uCentre;
        float reach = -dot(from, uAxis) / dot(toSun, uAxis);
        float across = length(from + toSun * reach);
        float band = (across - uRings.x) / (uRings.y - uRings.x);
        float cover = reach > 0.0 ? smoothstep(0.0, 0.06, band) * (1.0 - smoothstep(0.94, 1.0, band)) * (1.0 - 0.8 * smoothstep(0.03, 0.0, abs(band - 0.72))) : 0.0;
        diffuseColor.rgb *= 1.0 - 0.62 * cover;`
      );
  };
  return () => {
    axis.value.set(0, 1, 0).applyQuaternion(tilted.getWorldQuaternion(new THREE.Quaternion()));
    tilted.getWorldPosition(centre.value);
  };
}

// The real night sky, photographed all the way round.
export function milkyWaySky() {
  const material = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, depthWrite: false, fog: false });
  loadPicture('milky-way.jpg', (t) => {
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    material.map = t;
    material.color.setScalar(0.95);
    material.needsUpdate = true;
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2400, 48, 24), material);
  sky.rotation.set(1.05, 0, 0.3); // the galaxy is tilted to the planets' orbits by about 60 degrees
  sky.renderOrder = -10;
  return sky;
}
