// Effets : comètes, étincelles, confettis, feux d'artifice, éclats, météo.
// Chaque famille tient dans un seul appel de dessin (instances), et la pluie,
// la neige et les poussières sont animées par la carte graphique.
import * as THREE from '../vendor/three.module.min.js';
import { U, cur } from './ambiance.js';
import { softDotTexture } from './assets.js';

const rand = (a, b) => a + Math.random() * (b - a);
const C = new THREE.Color();

// styles de traînée (débloqués avec les niveaux) — l'ordre est celui du shader
export const TRAIL_STYLES = ['nation', 'or', 'neon', 'glace', 'flamme', 'arc', 'aurore', 'pixel'];

// ------------------------------------------------------------- traînée ----
const RIB = 56;
const RIB_LIFE = 0.62;

function ribbonMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uCol: { value: new THREE.Color() }, uStyle: { value: 0 }, uTime: U.uTime, uGain: { value: 0.85 }, uWidth: { value: 0.42 }, uFade: { value: 1 } },
    vertexShader: `
      attribute vec3 aDir;
      attribute vec3 aInfo; // côté, âge, distance parcourue
      uniform float uWidth;
      varying vec3 vI;
      varying float vNear;
      void main() {
        vec3 toCam = cameraPosition - position;
        float d = length(toCam);
        vNear = smoothstep(2.5, 11., d); // discrète quand elle frôle l'objectif
        vec3 side = cross(aDir, toCam);
        float l = length(side);
        side = l > 1e-4 ? side / l : vec3(1., 0., 0.);
        float w = max(uWidth * (1. - aInfo.y * .78), d * .0032 * (1. - aInfo.y));
        vI = aInfo;
        gl_Position = projectionMatrix * viewMatrix * vec4(position + side * aInfo.x * w, 1.);
      }`,
    fragmentShader: `
      varying vec3 vI;
      varying float vNear;
      uniform vec3 uCol;
      uniform float uStyle, uTime, uGain, uFade;
      vec3 hue(float h) { return clamp(abs(fract(h + vec3(0., .667, .333)) * 6. - 3.) - 1., 0., 1.); }
      float n1(float x) { return fract(sin(x * 91.17) * 4758.5); }
      float ns(float x) { float i = floor(x), f = fract(x); return mix(n1(i), n1(i + 1.), f * f * (3. - 2. * f)); }
      void main() {
        float x = vI.x, age = vI.y, run = vI.z;
        float fade = pow(1. - age, 1.5);
        float core = exp(-x * x * 26.);
        float halo = exp(-x * x * 4.5);
        vec3 c = uCol;
        float a = core * 1.5 + halo * .55;
        if (uStyle > 6.5) {        // pixels
          float q = step(.42, n1(floor(run * 3.2) * 7. + floor(x * 3. + 3.)));
          a = q * step(abs(x), .86) * 1.1; c = mix(uCol, vec3(1.), n1(floor(run * 3.2)) * .4);
        } else if (uStyle > 5.5) { // aurore
          float w = sin(run * .55 - uTime * 3.) * .35;
          a = exp(-(x - w) * (x - w) * 7.) + .7 * exp(-(x + w) * (x + w) * 9.);
          c = mix(vec3(.18, 1., .62), vec3(.62, .30, 1.), .5 + .5 * sin(run * .35 + x * 2.));
        } else if (uStyle > 4.5) { // arc-en-ciel
          a = smoothstep(1., .82, abs(x)) * .95; c = hue(.86 - (x * .5 + .5) * .86);
        } else if (uStyle > 3.5) { // flammes
          float f = ns(run * 1.9 - uTime * 9. + x * 2.) * .7 + ns(run * 4.6 - uTime * 14.) * .3;
          a = smoothstep(1., .1, abs(x) / (.35 + f * .85)) * 1.25;
          c = mix(vec3(1., .74, .22), vec3(1., .16, .04), clamp(age * 1.5 + abs(x) * .5, 0., 1.));
        } else if (uStyle > 2.5) { // glace
          float s = step(.86, n1(floor(run * 7.) + floor(x * 5.) * 13.));
          a = core * 1.2 + halo * .4 + s * halo * 1.6; c = mix(vec3(.45, .86, 1.), vec3(1.), s * .7 + core * .4);
        } else if (uStyle > 1.5) { // néon : deux filets jumeaux
          float d = abs(abs(x) - .62);
          a = exp(-d * d * 120.) * 1.9 + exp(-d * d * 12.) * .35; c = mix(vec3(1., .22, .72), vec3(.18, .86, 1.), step(0., x));
        } else if (uStyle > .5) {  // or, paillettes
          float s = step(.8, n1(floor(run * 9.) + floor(x * 6. + uTime * 14.) * 3.));
          a = core * 1.4 + halo * .5 + s * halo * 1.4; c = mix(vec3(1., .66, .14), vec3(1., .95, .7), s);
        }
        vec3 col = mix(c, vec3(1., .98, .92), core * smoothstep(.34, 0., age) * .8) * (1. + 1.6 * smoothstep(.4, 0., age));
        gl_FragColor = vec4(col * uGain, clamp(a, 0., 1.6) * fade * mix(.22, 1., vNear) * uFade);
      }`,
  });
}

class Comet {
  constructor(scene) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(RIB * 6);
    this.dir = new Float32Array(RIB * 6);
    this.info = new Float32Array(RIB * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aDir', new THREE.BufferAttribute(this.dir, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aInfo', new THREE.BufferAttribute(this.info, 3).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < RIB - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, ribbonMaterial());
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
    this.scene = scene;
    scene.add(this.mesh);
    this.pts = [];
    this.run = 0;
    this.clock = 0;
  }

  // `force` : les rivaux ont une traînée plus sage que la vôtre
  style(name, color, force = 1) {
    const u = this.mesh.material.uniforms;
    u.uGain.value = 0.85 * force;
    u.uWidth.value = 0.3 + 0.12 * force;
    u.uStyle.value = Math.max(0, TRAIL_STYLES.indexOf(name));
    u.uCol.value.set(color).convertSRGBToLinear();
  }

  // un point de passage du ballon
  add(p) {
    const last = this.pts[0];
    if (last) this.run += Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z);
    this.pts.unshift({ x: p.x, y: p.y, z: p.z, t: this.clock, r: this.run });
    if (this.pts.length > RIB) this.pts.length = RIB;
  }

  // le ballon s'arrête (filet, poteau) : la traînée se dissipe
  release() { this.fading = true; }

  clear() {
    this.pts.length = 0;
    this.mesh.visible = false;
    this.fading = false;
    this.mesh.material.uniforms.uFade.value = 1;
  }

  update(dt) {
    this.clock += dt;
    if (this.fading) this.mesh.material.uniforms.uFade.value *= Math.exp(-dt * 9);
    while (this.pts.length && this.clock - this.pts[this.pts.length - 1].t > RIB_LIFE) this.pts.pop();
    const n = this.pts.length;
    this.mesh.visible = n > 2;
    if (n <= 2) return;
    for (let i = 0; i < n; i++) {
      const q = this.pts[i];
      const a = this.pts[Math.max(0, i - 1)];
      const b = this.pts[Math.min(n - 1, i + 1)];
      let dx = a.x - b.x; let dy = a.y - b.y; let dz = a.z - b.z;
      const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l; dy /= l; dz /= l;
      const age = Math.min(1, (this.clock - q.t) / RIB_LIFE);
      for (let s = 0; s < 2; s++) {
        const o = (i * 2 + s) * 3;
        this.pos[o] = q.x; this.pos[o + 1] = q.y; this.pos[o + 2] = q.z;
        this.dir[o] = dx; this.dir[o + 1] = dy; this.dir[o + 2] = dz;
        this.info[o] = s ? 1 : -1; this.info[o + 1] = age; this.info[o + 2] = q.r;
      }
    }
    const g = this.mesh.geometry;
    g.setDrawRange(0, (n - 1) * 6);
    for (const k of ['position', 'aDir', 'aInfo']) g.attributes[k].needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

// --------------------------------------------------------- nuées (CPU) ----
// Réservoir de particules simulées ici, dessinées en une fois.
class Swarm {
  constructor(scene, max, material) {
    this.max = max;
    this.n = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.c = new Float32Array(max * 3);
    this.d = new Float32Array(max * 4); // taille, vie restante 0→1, graine, scintillement
    this.life = new Float32Array(max);
    this.span = new Float32Array(max);
    this.g = new Float32Array(max);
    this.k = new Float32Array(max);
    this.size = new Float32Array(max);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.attrs = { iP: [this.p, 3], iC: [this.c, 3], iD: [this.d, 4] };
    for (const [name, [arr, w]] of Object.entries(this.attrs)) geo.setAttribute(name, new THREE.InstancedBufferAttribute(arr, w).setUsage(THREE.DynamicDrawUsage));
    geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  add(x, y, z, vx, vy, vz, color, { size = 0.2, life = 1, grav = 9, drag = 0.8, gain = 1, twinkle = 0 } = {}) {
    let i = this.n;
    if (i >= this.max) i = (Math.random() * this.max) | 0; else this.n += 1;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    C.set(color);
    this.c.set([C.r * gain, C.g * gain, C.b * gain], i * 3);
    this.size[i] = size;
    this.life[i] = 0;
    this.span[i] = life;
    this.g[i] = grav;
    this.k[i] = drag;
    this.d.set([size, 1, Math.random(), twinkle], i * 4);
  }

  update(dt, floor) {
    for (let i = this.n - 1; i >= 0; i--) {
      this.life[i] += dt;
      const u = this.life[i] / this.span[i];
      if (u >= 1) { // la dernière prend sa place
        const l = --this.n;
        if (i !== l) {
          for (let a = 0; a < 3; a++) {
            this.p[i * 3 + a] = this.p[l * 3 + a];
            this.v[i * 3 + a] = this.v[l * 3 + a];
            this.c[i * 3 + a] = this.c[l * 3 + a];
          }
          for (let a = 0; a < 4; a++) this.d[i * 4 + a] = this.d[l * 4 + a];
          for (const arr of [this.life, this.span, this.g, this.k, this.size]) arr[i] = arr[l];
        }
        continue;
      }
      const f = Math.exp(-this.k[i] * dt);
      const o = i * 3;
      this.v[o] *= f; this.v[o + 1] = this.v[o + 1] * f - this.g[i] * dt; this.v[o + 2] *= f;
      this.p[o] += this.v[o] * dt; this.p[o + 1] += this.v[o + 1] * dt; this.p[o + 2] += this.v[o + 2] * dt;
      if (floor) floor(this, i);
      this.d[i * 4 + 1] = 1 - u;
    }
    const g = this.mesh.geometry;
    g.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const name of Object.keys(this.attrs)) g.attributes[name].needsUpdate = true;
  }
}

const glowMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: U.uTime },
  vertexShader: `
    attribute vec3 iP, iC;
    attribute vec4 iD;
    varying vec3 vC;
    varying vec2 vQ;
    uniform float uTime;
    void main() {
      vQ = position.xy * 2.;
      float tw = 1. - iD.w * (.5 + .5 * sin(uTime * 34. + iD.z * 60.));
      vC = iC * smoothstep(0., .35, iD.y) * tw;
      vec4 mv = viewMatrix * vec4(iP, 1.);
      mv.xy += position.xy * iD.x * (.35 + .65 * iD.y);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    varying vec3 vC;
    varying vec2 vQ;
    void main() {
      float r = dot(vQ, vQ);
      if (r > 1.) discard;
      float a = exp(-r * 4.5) - .011;
      gl_FragColor = vec4(vC * (a + smoothstep(.12, 0., r) * .9), 1.);
    }`,
});

const paperMaterial = () => new THREE.ShaderMaterial({
  side: THREE.DoubleSide, transparent: true,
  uniforms: { uTime: U.uTime, uAmbTop: U.uAmbTop, uKeyCol: U.uKeyCol },
  vertexShader: `
    attribute vec3 iP, iC;
    attribute vec4 iD;
    varying vec3 vC;
    varying float vA;
    uniform float uTime;
    void main() {
      float a = uTime * (5. + iD.z * 9.) + iD.z * 40.;
      float b = uTime * (3. + fract(iD.z * 7.) * 6.) + iD.z * 90.;
      vec3 q = vec3(position.x * .62, position.y, 0.) * iD.x * min(1., iD.y * 6.);
      vec3 n = vec3(0., 0., 1.);
      mat2 A = mat2(cos(a), sin(a), -sin(a), cos(a));
      mat2 B = mat2(cos(b), sin(b), -sin(b), cos(b));
      q.yz = A * q.yz; n.yz = A * n.yz;
      q.xy = B * q.xy; n.xy = B * n.xy;
      vec3 V = normalize(cameraPosition - iP);
      float l = abs(dot(n, normalize(vec3(.3, .8, .5))));
      vC = iC * (.42 + .75 * l) + pow(abs(dot(n, V)), 18.) * .28;
      vA = smoothstep(0., .16, iD.y);
      gl_Position = projectionMatrix * viewMatrix * vec4(iP + q, 1.);
    }`,
  fragmentShader: `
    varying vec3 vC;
    varying float vA;
    void main() { gl_FragColor = vec4(vC, vA); }`,
});

// ------------------------------------------------- météo (carte graphique) --
const AHEAD = new THREE.Vector3();
// Des grains dans une boîte placée devant l'objectif et qui se replie sur
// elle-même : fixes dans le monde, ils ne sortent jamais du cadre.
const AIR = { x: 30, y: 22, z: 30 };
function buildAir(scene, count, kind) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  geo.setAttribute('iS', new THREE.InstancedBufferAttribute(seed, 4));
  geo.instanceCount = count;
  const uniforms = {
    uTime: U.uTime, uWind: { value: 0 }, uK: { value: 0 }, uAt: { value: new THREE.Vector3() },
    uCol: { value: new THREE.Color(1, 1, 1) }, uDrift: { value: new THREE.Vector3() },
  };
  const rain = kind === 'rain';
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    blending: kind === 'mote' ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      attribute vec4 iS;
      uniform float uTime, uWind, uK;
      uniform vec3 uAt, uDrift;
      varying vec2 vQ;
      varying float vA;
      void main() {
        vec3 box = vec3(${AIR.x}., ${AIR.y}., ${AIR.z}.);
        vec3 p = iS.xyz * box + uDrift * (.75 + .5 * iS.w);
        ${rain ? '' : 'p.x += sin(uTime * (.6 + iS.w) + iS.x * 40.) * .9; p.z += cos(uTime * (.5 + iS.y) + iS.w * 40.) * .7; p.y += sin(uTime * .7 + iS.z * 30.) * .4;'}
        p = mod(p - uAt + box * .5, box) - box * .5 + uAt;
        vQ = position.xy * 2.;
        vec4 mv = viewMatrix * vec4(p, 1.);
        float near = smoothstep(1.2, 5., -mv.z);
        vA = near * uK * step(iS.w, .35 + uK);
        ${rain ? `
        vec3 fall = normalize((viewMatrix * vec4(uWind * .10, -1., 0., 0.)).xyz);
        vec3 side = normalize(cross(fall, vec3(0., 0., 1.)));
        mv.xyz += side * position.x * .03 + fall * position.y * (.6 + iS.w * .7);
        vA *= .3 + .16 * iS.x;` : kind === 'snow' ? `
        mv.xy += position.xy * (.08 + iS.w * iS.w * .15);
        vA *= .95;` : `
        mv.xy += position.xy * (.07 + iS.w * iS.w * .20);
        vA *= .25 + .75 * pow(.5 + .5 * sin(uTime * (.8 + iS.x) + iS.y * 50.), 2.);`}
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec2 vQ;
      varying float vA;
      uniform vec3 uCol;
      void main() {
        float a = ${rain ? '(1. - abs(vQ.x)) * smoothstep(1., .2, abs(vQ.y))' : 'exp(-dot(vQ, vQ) * 3.2) - .04'};
        if (a <= 0.) discard;
        gl_FragColor = vec4(uCol, a * vA);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 7;
  scene.add(mesh);
  return { mesh, u: uniforms };
}

// Éclaboussures : des ronds qui s'ouvrent sur la pelouse, là où elle existe.
function buildSplash(scene, count) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  geo.setAttribute('iS', new THREE.InstancedBufferAttribute(seed, 4));
  geo.instanceCount = count;
  const uniforms = {
    uTime: U.uTime, uK: { value: 0 }, uAt: { value: new THREE.Vector2() },
    uRoof: { value: new THREE.Vector4() }, uY: { value: 0 }, uCol: { value: new THREE.Color(1, 1, 1) },
  };
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: `
      attribute vec4 iS;
      uniform float uTime, uK, uY;
      uniform vec2 uAt;
      uniform vec4 uRoof;
      varying vec2 vQ;
      varying float vA;
      void main() {
        float n = uTime * (1.7 + iS.w) + iS.z * 17.;
        float turn = floor(n), k = fract(n);
        vec2 h = fract(sin(vec2(dot(iS.xy + turn * .37, vec2(127.1, 311.7)), dot(iS.yx + turn * .61, vec2(269.5, 183.3)))) * 43758.5453);
        const float box = 17.;
        vec2 p = mod(h * box - uAt + box * .5, box) - box * .5 + uAt;
        vec2 edge = step(abs(p - uRoof.xy), uRoof.zw - .3);
        float size = mix(.03, .12 + .1 * iS.w, sqrt(k));
        vQ = position.xy * 2.;
        vA = uK * edge.x * edge.y * (1. - k) * .55;
        gl_Position = projectionMatrix * viewMatrix * vec4(p.x + vQ.x * size, uY + .03, p.y - vQ.y * size, 1.);
      }`,
    fragmentShader: `
      varying vec2 vQ;
      varying float vA;
      uniform vec3 uCol;
      void main() {
        float d = length(vQ);
        float a = smoothstep(.5, .78, d) * smoothstep(1., .84, d) * vA;
        if (a <= .01) discard;
        gl_FragColor = vec4(uCol, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 6;
  scene.add(mesh);
  return { mesh, u: uniforms };
}

export function createFx(scene) {
  const glow = new Swarm(scene, 760, glowMaterial());
  glow.mesh.renderOrder = 8;
  const paper = new Swarm(scene, 620, paperMaterial());
  const debris = []; // { mesh, vel, spin, life }
  const rockets = []; // { p, v, color, t, big }
  const jobs = [];   // effets différés { at, fn }
  const comets = new Set();
  let clock = 0;

  // ondes de choc : un petit réservoir réutilisé
  const ringGeo = new THREE.RingGeometry(0.665, 0.72, 64);
  const rings = Array.from({ length: 5 }, () => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
      transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    m.visible = false;
    m.renderOrder = 7;
    scene.add(m);
    return { m, t: 9, span: 0.6, grow: 7, op: 1 };
  });
  function ring(pos, color, { span = 0.6, grow = 7, op = 1, flat = false, gain = 1.6 } = {}) {
    const r = rings.reduce((a, b) => (a.t / a.span > b.t / b.span ? a : b));
    Object.assign(r, { t: 0, span, grow, op });
    r.m.material.color.set(color).multiplyScalar(gain);
    r.m.position.copy(pos);
    r.m.rotation.set(flat ? -Math.PI / 2 : 0, 0, 0);
    r.m.visible = true;
  }

  const rain = buildAir(scene, 1500, 'rain');
  const snow = buildAir(scene, 1200, 'snow');
  const mote = buildAir(scene, 300, 'mote');
  const splash = buildSplash(scene, 260);
  let roof = null; // pelouse où tombe la pluie : { x, z, hx, hz, y }
  const drift = { rain: new THREE.Vector3(), snow: new THREE.Vector3(), mote: new THREE.Vector3() };
  let wind = 0;
  let tod = 0;

  // sol des tireurs : confettis et éclats s'y posent
  const settle = (s, i) => {
    const o = i * 3;
    if (s.p[o + 1] < 0.03 && Math.abs(s.p[o]) < 16 && s.p[o + 2] > -4.6 && s.p[o + 2] < 20 && s.p[o + 1] > -0.8) {
      s.p[o + 1] = 0.03;
      s.v[o] *= 0.8; s.v[o + 1] *= -0.25; s.v[o + 2] *= 0.8;
    }
  };

  function boom(p, color, big) {
    const n = big ? 86 : 52;
    const sp = big ? 13 : 9.5;
    const alt = Math.random() < 0.5 ? 0xffffff : color;
    for (let i = 0; i < n; i++) {
      // répartition régulière sur la sphère
      const y = 1 - ((i + 0.5) / n) * 2;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.39996;
      const v = sp * rand(0.86, 1.08);
      glow.add(p.x, p.y, p.z, Math.cos(a) * r * v, y * v, Math.sin(a) * r * v, i % 4 ? color : alt, {
        size: big ? 0.95 : 0.75, life: rand(1.1, 1.75), grav: 2.6, drag: 1.7, gain: 2.4, twinkle: i % 3 ? 0.2 : 0.8,
      });
    }
    glow.add(p.x, p.y, p.z, 0, 0, 0, 0xffffff, { size: big ? 9 : 6, life: 0.22, grav: 0, gain: 1.6 });
  }

  const fx = {
    onBoom: null, // son associé, branché par le jeu

    comet() {
      const c = new Comet(scene);
      comets.add(c);
      const kill = c.dispose.bind(c);
      c.dispose = () => { comets.delete(c); kill(); };
      return c;
    },

    // paillettes semées par la comète
    spark(p, color, n = 1, spread = 0.7) {
      for (let i = 0; i < n; i++) {
        glow.add(p.x + rand(-0.15, 0.15), p.y + rand(-0.15, 0.15), p.z + rand(-0.15, 0.15),
          rand(-spread, spread), rand(-spread, spread * 1.3), rand(-spread, spread), color,
          { size: rand(0.12, 0.3), life: rand(0.35, 0.85), grav: 1.4, drag: 1.2, gain: 2.2, twinkle: 0.6 });
      }
    },

    // fait dégringoler un objet existant (planche…)
    tumble(mesh, at, vel) {
      mesh.position.copy(at);
      scene.add(mesh);
      debris.push({ mesh, vel: vel.clone(), spin: new THREE.Vector3(rand(-5, 5), rand(-4, 4), rand(-5, 5)), life: 0 });
    },

    // éclats de bois
    splinters(p, n = 14) {
      for (let i = 0; i < n; i++) {
        paper.add(p.x + rand(-0.4, 0.4), p.y + 0.1, p.z + rand(-0.2, 0.2), rand(-3, 3), rand(2, 6), rand(-2, 3.5),
          [0xe2b27c, 0xb67f4e, 0x8a5a32][i % 3], { size: rand(0.1, 0.24), life: rand(0.9, 1.6), grav: 17, drag: 0.4 });
      }
      for (let i = 0; i < 8; i++) glow.add(p.x, p.y, p.z, rand(-1.6, 1.6), rand(0.2, 1.4), rand(-1, 1.6), 0xd9b48a, { size: rand(0.6, 1.2), life: 0.55, grav: 0, drag: 2.5, gain: 0.12 });
    },

    // frappe : brins d'herbe, souffle au ras du sol, éclair au contact
    kick(p, power, color) {
      for (let i = 0; i < 9 + power * 12; i++) {
        paper.add(p.x + rand(-0.2, 0.2), 0.08, p.z + rand(-0.1, 0.3), rand(-2, 2), rand(1.4, 4.2) * (0.6 + power * 0.6), rand(-3, 1.6),
          [0x4fa648, 0x2f7f38, 0x7ccb62][i % 3], { size: rand(0.06, 0.15), life: rand(0.5, 0.95), grav: 13, drag: 0.6 });
      }
      ring(new THREE.Vector3(p.x, 0.06, p.z), 0xffffff, { span: 0.4, grow: 2.6 + power * 2.4, op: 0.35, flat: true, gain: 0.8 });
      glow.add(p.x, p.y, p.z + 0.2, 0, 0, 0, color, { size: 2.2 + power * 2, life: 0.16, grav: 0, gain: 1.4 });
    },

    // onde de choc lumineuse dans le plan du but
    shockwave(pos, color = 0xfff2c0, big = false) {
      ring(pos, color, { span: big ? 0.7 : 0.55, grow: big ? 4.6 : 3.2, op: 0.85, gain: 1.2 });
      if (big) jobs.push({ at: clock + 0.1, fn: () => ring(pos, 0xffffff, { span: 0.6, grow: 3, op: 0.5, gain: 1.1 }) });
    },

    // étincelles sur le métal, choc sur un obstacle
    impact(p, color = 0xffe6a8, n = 14, speed = 5) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        glow.add(p.x, p.y, p.z, Math.cos(a) * rand(0.4, 1) * speed, rand(-0.2, 1) * speed, rand(0.2, 1) * speed * 0.7, color,
          { size: rand(0.16, 0.34), life: rand(0.25, 0.6), grav: 12, drag: 0.8, gain: 2.6 });
      }
      glow.add(p.x, p.y, p.z, 0, 0, 0, color, { size: 2.4, life: 0.14, grav: 0, gain: 1.6 });
    },

    // gerbe de confettis (but !)
    burst(pos, colors, n = 36, speed = 6) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * speed;
        paper.add(pos.x, pos.y, pos.z, Math.cos(a) * r, rand(0.3, 1.1) * speed + 1, Math.sin(a) * r * 0.7, colors[i % colors.length],
          { size: rand(0.16, 0.3), life: rand(1.6, 2.6), grav: 5.2, drag: 1.5 });
      }
    },

    // canons à confettis de part et d'autre d'un point
    cannons(at, colors, half = 6, n = 70) {
      for (const s of [-1, 1]) {
        for (let i = 0; i < n; i++) {
          const v = rand(7, 14);
          const a = rand(0.95, 1.45);
          paper.add(at.x + s * half, at.y, at.z + rand(-0.4, 0.4), -s * Math.cos(a) * v, Math.sin(a) * v, rand(-1.4, 2.6), colors[i % colors.length],
            { size: rand(0.18, 0.34), life: rand(2.2, 3.6), grav: 6, drag: 1.15 });
        }
      }
    },

    // pluie de confettis continue (podium, titre de champion)
    drizzle(at, colors, w = 8, n = 3) {
      for (let i = 0; i < n; i++) {
        paper.add(at.x + rand(-w, w), at.y + rand(-0.5, 1.5), at.z + rand(-w, w) * 0.6, rand(-0.5, 0.5), rand(-0.6, 0), rand(-0.5, 0.5),
          colors[(Math.random() * colors.length) | 0], { size: rand(0.18, 0.32), life: rand(2.6, 4.2), grav: 1.7, drag: 0.9 });
      }
    },

    // feux d'artifice tirés derrière un point donné
    fireworks(at, colors, count = 5, { spread = 14, height = 15, gap = 0.24 } = {}) {
      for (let i = 0; i < count; i++) {
        jobs.push({
          at: clock + i * gap + rand(0, 0.1),
          fn: () => rockets.push({
            p: new THREE.Vector3(at.x + rand(-spread, spread), at.y, at.z + rand(-7, 3)), t: 0, span: rand(0.5, 0.75),
            v: rand(0.8, 1.15) * height * 1.9, sway: rand(-2, 2), color: colors[i % colors.length], big: i === count - 1 || Math.random() < 0.3,
          }),
        });
      }
    },

    // braises autour d'un ballon « en feu »
    ember(p, n = 1) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        glow.add(p.x + Math.cos(a) * 0.32, p.y + rand(-0.3, 0.1), p.z + Math.sin(a) * 0.32, rand(-0.2, 0.2), rand(0.7, 1.9), rand(-0.2, 0.2),
          Math.random() < 0.5 ? 0xff7a1e : 0xffc044, { size: rand(0.14, 0.34), life: rand(0.35, 0.8), grav: -1, drag: 0.8, gain: 2.4 });
      }
    },

    after(delay, fn) { jobs.push({ at: clock + delay, fn }); },

    // heure du jour, vent et toit courants : pilotent poussières et gouttes
    ambience(t, w, ground) { tod = t; wind = w || 0; roof = ground; },

    clear() {
      jobs.length = 0;
      rockets.length = 0;
      glow.n = 0;
      paper.n = 0;
      for (const d of debris) { scene.remove(d.mesh); d.mesh.material.dispose(); }
      debris.length = 0;
      for (const r of rings) { r.t = 9; r.m.visible = false; }
    },

    update(dt, t, camera) {
      clock += dt;
      for (let i = jobs.length - 1; i >= 0; i--) {
        if (jobs[i].at <= clock) { const [j] = jobs.splice(i, 1); j.fn(); }
      }
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.t += dt;
        r.p.y += r.v * (1 - (r.t / r.span) * 0.55) * dt;
        r.p.x += r.sway * dt;
        glow.add(r.p.x, r.p.y, r.p.z, rand(-0.3, 0.3), -1.5, rand(-0.3, 0.3), 0xffd9a0, { size: 0.42, life: 0.34, grav: 2, gain: 1.6 });
        if (r.t > r.span) {
          boom(r.p, r.color, r.big);
          fx.onBoom?.(r.big);
          rockets.splice(i, 1);
        }
      }
      glow.update(dt);
      paper.update(dt, settle);
      for (const c of comets) c.update(dt);

      for (const r of rings) {
        if (!r.m.visible) continue;
        r.t += dt;
        const u = r.t / r.span;
        if (u >= 1) { r.m.visible = false; continue; }
        const s = 0.6 + (1 - (1 - u) ** 2.4) * r.grow;
        r.m.scale.set(s, s, 1);
        r.m.material.opacity = r.op * (1 - u) ** 1.6;
      }

      for (let i = debris.length - 1; i >= 0; i--) {
        const d = debris[i];
        d.life += dt;
        d.vel.y -= 20 * dt;
        const m = d.mesh;
        m.position.addScaledVector(d.vel, dt);
        m.rotation.x += d.spin.x * dt;
        m.rotation.y += d.spin.y * dt;
        m.rotation.z += d.spin.z * dt;
        // les débris se posent sur le toit des tireurs au lieu de le traverser
        const p = m.position;
        if (p.y < 0.09 && p.y > -1 && d.vel.y < 0 && Math.abs(p.x) < 16 && p.z > -4.4 && p.z < 20) {
          p.y = 0.09;
          d.vel.set(d.vel.x * 0.55, d.vel.y * -0.32, d.vel.z * 0.55);
          d.spin.multiplyScalar(0.35);
          if (Math.abs(d.vel.y) < 1.1) { // au repos : il se couche à plat
            d.vel.set(0, 0, 0);
            d.spin.set(0, 0, 0);
            const k = Math.min(1, dt * 14);
            m.rotation.x += (Math.round(m.rotation.x / Math.PI) * Math.PI - m.rotation.x) * k;
            m.rotation.z += (Math.round(m.rotation.z / Math.PI) * Math.PI - m.rotation.z) * k;
          }
        }
        if (d.life > 2.6) m.scale.setScalar(Math.max(0.001, 1 - (d.life - 2.6) / 0.5)); // s'efface en rétrécissant
        if (p.y < -70 || d.life > 3.1) {
          scene.remove(m);
          m.material.dispose();
          debris.splice(i, 1);
        }
      }

      // air : pluie, neige, poussières dorées du couchant
      if (camera) camera.getWorldDirection(AHEAD).multiplyScalar(AIR.z * 0.44).add(camera.position);
      drift.rain.x += wind * 2.2 * dt; drift.rain.y -= 25 * dt;
      drift.snow.x += wind * 1.8 * dt; drift.snow.y -= 1.9 * dt;
      drift.mote.x += (wind * 0.9 + 0.12) * dt; drift.mote.y += 0.1 * dt;
      const dusk = Math.max(0, 1 - Math.abs(tod - 0.36) / 0.5);
      for (const [a, k, d] of [[rain, cur.rain, drift.rain], [snow, cur.snow, drift.snow], [mote, dusk * 0.85 * (1 - cur.rain) * (1 - cur.snow), drift.mote]]) {
        a.mesh.visible = k > 0.02;
        if (!a.mesh.visible) continue;
        a.u.uK.value = k;
        a.u.uWind.value = wind;
        a.u.uDrift.value.copy(d);
        if (camera) a.u.uAt.value.copy(AHEAD);
      }
      splash.mesh.visible = cur.rain > 0.02 && !!roof && !!camera;
      if (splash.mesh.visible) {
        const s = splash.u;
        s.uK.value = cur.rain;
        s.uY.value = roof.y;
        s.uRoof.value.set(roof.x, roof.z, roof.hx, roof.hz);
        camera.getWorldDirection(AHEAD).setY(0).normalize().multiplyScalar(7.5).add(camera.position);
        s.uAt.value.set(AHEAD.x, AHEAD.z);
        s.uCol.value.copy(rain.u.uCol.value);
      }
      rain.u.uCol.value.copy(U.uAmbTop.value).multiplyScalar(0.8).addScalar(0.32);
      snow.u.uCol.value.copy(U.uAmbTop.value).multiplyScalar(0.35).addScalar(0.72);
      mote.u.uCol.value.copy(U.uSunCol.value).multiplyScalar(0.8);
    },
  };
  return fx;
}

export { softDotTexture };
