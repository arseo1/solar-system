// Falling rain: short streaks in a box that follows the camera.
import * as THREE from 'three';

const DROPS = 1500;
const BOX = 7;

export class Rain {
  constructor() {
    const seed = new Float32Array(DROPS * 6);
    const end = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const p = [Math.random(), Math.random(), Math.random()];
      seed.set([...p, ...p], i * 6);
      end[i * 2 + 1] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    geo.setAttribute('end', new THREE.BufferAttribute(end, 1));
    this.uniforms = { uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uAmount: { value: 0 }, uLight: { value: new THREE.Color() } };
    this.lines = new THREE.LineSegments(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          attribute float end;
          uniform float uTime;
          uniform vec3 uEye;
          varying float vFade;
          void main() {
            vec3 p = position * ${BOX.toFixed(1)};
            p.y -= uTime * (1.6 + position.x * 0.5);
            p = mod(p - uEye, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
            vFade = smoothstep(${(BOX / 2).toFixed(1)}, 1.0, length(p)) * smoothstep(0.1, 0.4, length(p));
            p += uEye + vec3(0.008, 0.07, 0.004) * end;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uAmount;
          uniform vec3 uLight;
          varying float vFade;
          void main() {
            gl_FragColor = vec4(uLight, vFade * uAmount * 0.34);
          }`,
        transparent: true, depthWrite: false,
      })
    );
    this.lines.frustumCulled = false;
  }

  // amount: 0 to 1
  update(scene, time, camera, amount, light) {
    this.lines.visible = amount > 0.01;
    if (!this.lines.visible) return;
    if (this.lines.parent !== scene) scene.add(this.lines);
    this.uniforms.uTime.value = time;
    this.uniforms.uEye.value.copy(camera.position);
    this.uniforms.uAmount.value = amount;
    this.uniforms.uLight.value.copy(light).multiplyScalar(0.8).addScalar(0.12);
  }
}
