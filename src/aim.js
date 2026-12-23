// L'aperçu de tir : un trait de lumière qui file jusqu'au point d'impact, et
// la mire posée au bout. Le vent n'y est pas compté — des chevrons sur la
// mire rappellent de quel côté il va pousser.
import * as THREE from '../vendor/three.module.min.js';
import { U } from './ambiance.js';

const N = 60;

export function createAim(scene) {
  const pos = new Float32Array(N * 6);
  const dir = new Float32Array(N * 6);
  const info = new Float32Array(N * 6); // côté, avancée 0→1, distance (m)
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aDir', new THREE.BufferAttribute(dir, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 3).setUsage(THREE.DynamicDrawUsage));
  const idx = [];
  for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  geo.setIndex(idx);
  const col = { value: new THREE.Color(1, 1, 1) };
  const show = { value: 0 };
  const line = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uCol: col, uShow: show, uTime: U.uTime },
    vertexShader: `
      attribute vec3 aDir, aInfo;
      varying vec3 vI;
      void main() {
        vec3 toCam = cameraPosition - position;
        float d = length(toCam);
        vec3 side = normalize(cross(aDir, toCam) + vec3(1e-5, 0., 0.));
        vI = aInfo;
        gl_Position = projectionMatrix * viewMatrix * vec4(position + side * aInfo.x * max(.13, d * .0062), 1.);
      }`,
    fragmentShader: `
      varying vec3 vI;
      uniform vec3 uCol;
      uniform float uShow, uTime;
      void main() {
        float x = abs(vI.x);
        // capsules de lumière qui filent vers la cage
        float run = fract(vI.z / 1.7 - uTime * 1.9);
        float cap = smoothstep(.0, .06, run) * smoothstep(.62, .5, run);
        float core = smoothstep(.62, .34, x);
        float halo = exp(-x * x * 3.4) * .30;
        float a = core * mix(.22, 1., cap) + halo * (.35 + .65 * cap);
        a *= smoothstep(0., .05, vI.y) * mix(1., .55, vI.y) * uShow;
        gl_FragColor = vec4(uCol * (1. + core * cap * .55), min(a, 1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  line.frustumCulled = false;
  line.visible = false;
  line.renderOrder = 9;
  scene.add(line);

  const mark = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.4), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    uniforms: { uCol: col, uShow: show, uTime: U.uTime, uWind: { value: 0 }, uGold: { value: 0 } },
    vertexShader: `
      varying vec2 vP;
      void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      varying vec2 vP;
      uniform vec3 uCol;
      uniform float uShow, uTime, uWind, uGold;
      float band(float d, float w) { float f = fwidth(d); return smoothstep(w + f, w - f, abs(d)); }
      void main() {
        float r = length(vP), a = atan(vP.y, vP.x);
        float pulse = fract(uTime * .9);
        float v = band(r - .56, .05);
        v = max(v, band(r - .80, .028) * step(.32, abs(fract(a / 1.5708 + uTime * .18) - .5) * 2.) * .85);
        v = max(v, smoothstep(.13, .09, r));
        v = max(v, band(r - .56 - pulse * .42, .03) * (1. - pulse) * (.35 + uGold * .65));
        float glow = exp(-r * r * 3.) * (.14 + uGold * .22);
        // chevrons du vent : un à trois, du côté où il pousse
        float n = clamp(ceil(abs(uWind) / .55), 0., 3.);
        float x = vP.x * sign(uWind) - 1.02;
        float i = floor(x / .26);
        float chev = i >= 0. && i < n && uWind != 0.
          ? band(fract(x / .26) * .26 - .13 + abs(vP.y) * .7 - .06, .035) * step(abs(vP.y), .19) : 0.;
        chev *= .55 + .45 * sin(uTime * 7. - i * 1.2);
        float al = clamp(max(v, chev) + glow, 0., 1.) * uShow;
        if (al < .004) discard;
        gl_FragColor = vec4(uCol * 1.12, al);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mark.visible = false;
  mark.renderOrder = 10;
  scene.add(mark);

  const WHITE = new THREE.Color(1, 1, 1);
  const GOLD = new THREE.Color(0xffc93d);
  const goal = new THREE.Color(1, 1, 1);
  let want = 0;
  let gold = 0;

  return {
    // pts : [{x,y,z}] de la trajectoire ; hit : { p, flat } ou null
    show(pts, hit, { framed = false, wind = 0, camera } = {}) {
      want = 1;
      gold = framed ? 1 : 0;
      goal.copy(framed ? GOLD : WHITE);
      const n = Math.min(N, pts.length);
      let run = 0;
      for (let i = 0; i < n; i++) {
        const q = pts[i];
        const a = pts[Math.max(0, i - 1)];
        const b = pts[Math.min(n - 1, i + 1)];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const l = Math.hypot(dx, dy, dz) || 1;
        if (i) run += Math.hypot(q.x - a.x, q.y - a.y, q.z - a.z);
        for (let s = 0; s < 2; s++) {
          const o = (i * 2 + s) * 3;
          pos[o] = q.x; pos[o + 1] = q.y; pos[o + 2] = q.z;
          dir[o] = dx / l; dir[o + 1] = dy / l; dir[o + 2] = dz / l;
          info[o] = s ? 1 : -1; info[o + 1] = i / (n - 1); info[o + 2] = run;
        }
      }
      geo.setDrawRange(0, Math.max(0, n - 1) * 6);
      for (const k of ['position', 'aDir', 'aInfo']) geo.attributes[k].needsUpdate = true;
      line.visible = n > 2;
      mark.visible = !!hit;
      if (hit) {
        mark.position.copy(hit.p);
        mark.rotation.set(hit.flat ? -Math.PI / 2 : 0, 0, 0);
        // taille à l'écran stable, un peu plus grande de loin
        const d = camera ? camera.position.distanceTo(hit.p) : 40;
        mark.scale.setScalar(Math.max(0.55, d * 0.0205 * Math.min(1.25, Math.tan((camera.fov * Math.PI) / 360) / 0.36)));
        mark.material.uniforms.uWind.value = wind;
      }
    },
    hide() { want = 0; },
    // efface sans fondu (changement de plan)
    clear() { want = 0; show.value = 0; line.visible = false; mark.visible = false; },
    update(dt) {
      show.value += (want - show.value) * Math.min(1, dt * (want ? 18 : 11));
      const k = Math.min(1, dt * 14);
      col.value.lerp(goal, k);
      mark.material.uniforms.uGold.value += (gold - mark.material.uniforms.uGold.value) * k;
      if (!want && show.value < 0.02) { line.visible = false; mark.visible = false; }
    },
  };
}
