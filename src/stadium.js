// Les pièces du stade : pelouse, cage au filet souple, tribune et son public,
// bandeaux LED, écran géant, pylônes. Assemblées par world.js pour le toit
// d'en face, réutilisées par le Parcours et par notre propre toit.
import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from './geometry.js';
import { U, SKY_GLSL, cur } from './ambiance.js';
import { turfTexture, softDotTexture, roundRect } from './assets.js';

export const GOAL_W = 4.4; // largeur intérieure de la cage
export const GOAL_H = 2.0; // hauteur sous la barre

const FONT = "'Fredoka', system-ui, sans-serif";
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const texOf = (c, aniso = 4) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
};

// ---------------------------------------------------------------- pelouse --
// Gazon à l'échelle réelle (coordonnées monde) : bandes de tonte, brins,
// et la lumière du couchant qui traverse l'herbe quand on lui fait face.
let TURF = null;
export function turfMaterial({ stripe = 1.7, tint = 0x4a9f45, tint2 = 0x3a8a3c, axis = 'z' } = {}) {
  TURF = TURF || turfTexture();
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      tTurf: { value: TURF }, uSunDir: U.uSunDir, uGlow: U.uGlow,
      uA: { value: new THREE.Color(tint) }, uB: { value: new THREE.Color(tint2) },
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTurf;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvTurf = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vTurf;
        uniform sampler2D tTurf; uniform vec3 uSunDir, uGlow, uA, uB;`)
      .replace('#include <map_fragment>', `
        float sAxis = ${axis === 'z' ? 'vTurf.z' : 'vTurf.x'} / ${stripe.toFixed(2)};
        float sW = max(fwidth(sAxis), .001);
        float sF = abs(fract(sAxis * .5) - .5) * 2.;
        float band = smoothstep(.5 - sW, .5 + sW, sF);
        vec3 blades = texture2D(tTurf, vTurf.xz * .62).rgb;
        vec3 broad = texture2D(tTurf, vTurf.xz * .071 + .3).rgb;
        vec3 turfCol = mix(uB, uA, band) * (.50 + blades.g * .92) * (.80 + broad.g * .38);
        diffuseColor.rgb *= turfCol;`)
      .replace('#include <emissivemap_fragment>', `
        vec3 vTo = normalize(vTurf - cameraPosition);
        float face = pow(max(dot(normalize(vec3(vTo.x, 0., vTo.z)), normalize(vec3(uSunDir.x, 0., uSunDir.z))), 0.), 3.);
        float graze = pow(1. - abs(vTo.y), 2.5);
        totalEmissiveRadiance += turfCol * uGlow * face * graze * (.10 + .34 * blades.g) * step(0., uSunDir.y + .06);`);
  };
  mat.customProgramCacheKey = () => `turf-${stripe}-${axis}`;
  return mat;
}

// lignes blanches peintes, sur calque transparent (w × h en mètres)
export function paintLines(w, h, draw, px = 64) {
  const c = canvasOf(Math.round(w * px), Math.round(h * px));
  const g = c.getContext('2d');
  g.scale(px, px);
  g.strokeStyle = 'rgba(255,255,255,0.94)';
  g.fillStyle = 'rgba(255,255,255,0.94)';
  g.lineWidth = 0.12;
  g.lineJoin = 'round';
  draw(g, w, h);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshLambertMaterial({
      map: texOf(c, 8), transparent: true, depthWrite: false, emissive: 0xffffff, emissiveIntensity: 0.06,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

// ------------------------------------------------------------------- cage --
const NET_VERT = /* glsl */`
  uniform vec3 uHit; uniform float uAmp; uniform float uTime;
  varying vec2 vUv; varying vec3 vW;
  void main() {
    vUv = uv;
    vec3 p = position;
    // le filet encaisse : creux autour de l'impact, amorti par update()
    vec3 d = p - uHit;
    float bulge = exp(-dot(d.xy, d.xy) * 1.15) * uAmp;
    float rim = smoothstep(0., .45, uv.y) ;
    p.z -= bulge * (.35 + .65 * rim);
    p.y += sin(uTime * 1.3 + p.x * 2. + p.z * 3.) * .008;
    vec4 w = modelMatrix * vec4(p, 1.);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const NET_FRAG = /* glsl */`
  varying vec2 vUv; varying vec3 vW;
  uniform vec2 uRep; uniform vec3 uKeyCol, uAmbTop;
  void main() {
    vec2 g = vUv * uRep;
    vec2 fw = max(fwidth(g), vec2(.0005));
    vec2 f = abs(fract(g) - .5);
    vec2 l = smoothstep(vec2(.5) - vec2(.055) - fw, vec2(.5) - vec2(.02), f);
    float line = max(l.x, l.y);
    float far = smoothstep(.25, .8, max(fw.x, fw.y));
    float a = mix(line * .85, .30, far);
    gl_FragColor = vec4((uAmbTop * .5 + uKeyCol * .32) * .95, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// profondeur du filet : 0,55 m sous la barre, 1,25 m au sol
const D_TOP = 0.55;
const D_BOT = 1.25;

export function buildGoal(withCorners = false) {
  const goal = new THREE.Group();
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.16 });
  const r = 0.075;
  const hw = GOAL_W / 2 + r * 0.4;
  const top = GOAL_H + r * 0.4;

  // cadre d'un seul tenant, angles arrondis
  const curve = new THREE.CurvePath();
  const c0 = 0.14;
  const P = (x, y) => new THREE.Vector3(x, y, 0);
  curve.add(new THREE.LineCurve3(P(-hw, 0), P(-hw, top - c0)));
  curve.add(new THREE.QuadraticBezierCurve3(P(-hw, top - c0), P(-hw, top), P(-hw + c0, top)));
  curve.add(new THREE.LineCurve3(P(-hw + c0, top), P(hw - c0, top)));
  curve.add(new THREE.QuadraticBezierCurve3(P(hw - c0, top), P(hw, top), P(hw, top - c0)));
  curve.add(new THREE.LineCurve3(P(hw, top - c0), P(hw, 0)));
  const frame = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, r, 12), white);
  frame.castShadow = true;
  goal.add(frame);
  // armature arrière, plus fine
  const thin = new THREE.MeshLambertMaterial({ color: 0xdfe5f2, emissive: 0xffffff, emissiveIntensity: 0.06 });
  const rod = (a, b, rad = 0.028) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const g = new THREE.CylinderGeometry(rad, rad, dir.length(), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    return g;
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const rods = [];
  for (const s of [-1, 1]) {
    rods.push(rod(V(s * hw, top, 0), V(s * hw, top, -D_TOP)));
    rods.push(rod(V(s * hw, top, -D_TOP), V(s * hw, 0.03, -D_BOT)));
    rods.push(rod(V(s * hw, 0.03, 0), V(s * hw, 0.03, -D_BOT)));
  }
  rods.push(rod(V(-hw, 0.03, -D_BOT), V(hw, 0.03, -D_BOT)));
  rods.push(rod(V(-hw, top, -D_TOP), V(hw, top, -D_TOP)));
  goal.add(new THREE.Mesh(mergeGeometries(rods), thin));

  // filets : une surface par pan, déformée au shader
  const hit = { value: new THREE.Vector3(0, 1, -1) };
  const amp = { value: 0 };
  const netMat = (rx, ry) => new THREE.ShaderMaterial({
    uniforms: { uHit: hit, uAmp: amp, uTime: U.uTime, uRep: { value: new THREE.Vector2(rx, ry) }, uKeyCol: U.uKeyCol, uAmbTop: U.uAmbTop },
    vertexShader: NET_VERT, fragmentShader: NET_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const patch = (a, b, c, d, nx, ny) => { // a→b en bas, d→c en haut
    const pos = [];
    const uv = [];
    const idx = [];
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const u = i / nx;
        const v = j / ny;
        const lo = a.clone().lerp(b, u);
        const hi = d.clone().lerp(c, u);
        const p = lo.lerp(hi, v);
        // léger ventre du filet entre ses attaches
        p.z -= Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * 0.06;
        pos.push(p.x, p.y, p.z);
        uv.push(u, v);
        if (i < nx && j < ny) {
          const k = j * (nx + 1) + i;
          idx.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  };
  const MESH = 5.2; // mailles par mètre
  const back = new THREE.Mesh(
    patch(V(-hw, 0, -D_BOT), V(hw, 0, -D_BOT), V(hw, top, -D_TOP), V(-hw, top, -D_TOP), 26, 14),
    netMat(GOAL_W * MESH, GOAL_H * 1.1 * MESH),
  );
  const roof = new THREE.Mesh(
    patch(V(-hw, top, -D_TOP), V(hw, top, -D_TOP), V(hw, top, 0), V(-hw, top, 0), 20, 4),
    netMat(GOAL_W * MESH, D_TOP * MESH),
  );
  goal.add(back, roof);
  for (const s of [-1, 1]) {
    goal.add(new THREE.Mesh(
      patch(V(s * hw, 0, 0), V(s * hw, 0, -D_BOT), V(s * hw, top, -D_TOP), V(s * hw, top, 0), 5, 10),
      netMat(D_BOT * MESH, GOAL_H * MESH),
    ));
  }

  let corners = null;
  if (withCorners) {
    // lucarnes : la zone exacte qui vaut double, cerclée d'or
    const c = canvasOf(192, 144);
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,201,61,0.20)';
    g.strokeStyle = '#ffc93d';
    g.lineWidth = 9;
    roundRect(g, 8, 8, 176, 128, 30); g.fill(); g.stroke();
    g.fillStyle = '#ffe08a';
    g.font = `700 84px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('+2', 94, 77);
    corners = new THREE.MeshBasicMaterial({ map: texOf(c), transparent: true, depthWrite: false, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.55), corners);
      p.position.set(s * (GOAL_W / 2 - 0.47), GOAL_H - 0.345, 0.03);
      goal.add(p);
    }
  }

  // ressort amorti du filet
  const spring = { x: 0, v: 0 };
  goal.userData = {
    punch(lx = 0, ly = 1, power = 1) {
      hit.value.set(lx, ly, -1);
      spring.v = 9.5 * power;
    },
    corners,
    update(dt) {
      if (Math.abs(spring.x) < 0.001 && Math.abs(spring.v) < 0.01) { amp.value = 0; return; }
      for (let i = 0; i < 2; i++) {
        spring.v += (-150 * spring.x - 7.5 * spring.v) * dt * 0.5;
        spring.x += spring.v * dt * 0.5;
      }
      amp.value = Math.max(-0.12, spring.x);
    },
  };
  return goal; // ligne de but en z local = 0, ouverte vers +z
}

// ----------------------------------------------------------------- public --
// Un seul modèle, plusieurs centaines de places : le shader les fait sauter.
export function buildCrowd(seats, palette) {
  const tag = (g, part) => {
    const n = g.attributes.position.count;
    g.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
    g.deleteAttribute('uv');
    return g.index ? g.toNonIndexed() : g;
  };
  const torso = new THREE.CapsuleGeometry(0.21, 0.34, 2, 7);
  torso.scale(1.12, 1, 0.8);
  torso.translate(0, 0.52, 0);
  const head = new THREE.IcosahedronGeometry(0.175, 1);
  head.translate(0, 1.06, 0);
  const hair = new THREE.SphereGeometry(0.185, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.5);
  hair.translate(0, 1.085, 0.012);
  const arms = [-1, 1].map((s) => {
    const a = new THREE.CapsuleGeometry(0.062, 0.36, 1, 5);
    a.translate(0, 0.2, 0); // pivot à l'épaule
    a.rotateZ(-s * 0.32);
    a.translate(s * 0.27, 0.68, 0);
    return tag(a, 2 + (s > 0 ? 0.5 : 0));
  });
  const base = mergeGeometries([tag(torso, 0), tag(head, 1), tag(hair, 3), ...arms]);
  const geo = new THREE.InstancedBufferGeometry();
  for (const k of Object.keys(base.attributes)) geo.setAttribute(k, base.attributes[k]);
  const n = seats.length;
  const pos = new Float32Array(n * 4);
  const col = new Float32Array(n * 3);
  const skin = new Float32Array(n * 3);
  const SKINS = ['#f0c8a0', '#d9a06b', '#b98457', '#8a5a3b', '#6b4326'].map((h) => new THREE.Color(h));
  seats.forEach((s, i) => {
    pos.set([s.x, s.y, s.z, Math.random()], i * 4);
    SKINS[(Math.random() * SKINS.length) | 0].toArray(skin, i * 3);
  });
  const aCol = new THREE.InstancedBufferAttribute(col, 3);
  geo.setAttribute('aSeat', new THREE.InstancedBufferAttribute(pos, 4));
  geo.setAttribute('aCol', aCol);
  geo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(skin, 3));
  geo.instanceCount = n;
  const uCheer = { value: 0 };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uCheer, uFogK: U.uFogK, uAmbTop: U.uAmbTop, uAmbLow: U.uAmbLow, uKeyCol: U.uKeyCol,
      uZenith: U.uZenith, uUpper: U.uUpper, uHorizon: U.uHorizon, uGlow: U.uGlow, uSunDir: U.uSunDir, uSunCol: U.uSunCol,
    },
    vertexShader: /* glsl */`
      attribute float part; attribute vec4 aSeat; attribute vec3 aCol, aSkin;
      uniform float uTime, uCheer;
      varying vec3 vC, vN, vW;
      void main() {
        vec3 p = position;
        float ph = aSeat.w * 6.2831;
        float mood = clamp(uCheer * (.75 + aSeat.w * .6), 0., 1.);
        // au repos on se balance ; quand ça s'enflamme, tout le monde saute
        float t = uTime * (5.2 + aSeat.w * 2.2) + ph;
        float jump = abs(sin(t)) * mood * .42;
        float sway = sin(uTime * (1.1 + aSeat.w) + ph) * .05;
        if (part > 1.9 && part < 2.9) { // bras : le long du corps, ou au ciel
          vec3 piv = vec3(part > 2.4 ? .27 : -.27, .68, 0.);
          float up = max(mood, step(.86, aSeat.w) * .8);
          float a = (1. - up) * 2.75 * (part > 2.4 ? -1. : 1.) + sin(t * .9) * .22 * up;
          vec3 q = p - piv;
          float c = cos(a), s = sin(a);
          p = piv + vec3(q.x * c - q.y * s, q.x * s + q.y * c, q.z);
        }
        p.x += sway * p.y;
        p.y += jump;
        p *= .92 + aSeat.w * .2;
        vec4 w = modelMatrix * vec4(p + aSeat.xyz, 1.);
        vW = w.xyz;
        vN = normal;
        vC = part < .5 ? aCol : part < 1.5 ? aSkin : part < 2.9 ? mix(aCol, aSkin, step(.86, p.y - jump)) : aSkin * .28;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vC, vN, vW;
      uniform vec3 uAmbTop, uAmbLow, uKeyCol;
      uniform float uFogK;
      ${SKY_GLSL}
      void main() {
        vec3 n = normalize(vN);
        vec3 V = vW - cameraPosition;
        float dist = length(V);
        V /= dist;
        vec3 l = mix(uAmbLow, uAmbTop, n.y * .5 + .5) * .55 + uKeyCol * (.10 + .30 * max(dot(n, normalize(vec3(.2, .7, .7))), 0.));
        vec3 c = vC * l;
        c += (uGlow * .5 + uSunCol * .12) * pow(1. - max(dot(-V, n), 0.), 3.); // liseré du couchant
        c = mix(c, skyBase(normalize(vec3(V.x, .02, V.z))), 1. - exp(-pow(dist * uFogK, 1.55)));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  const api = {
    mesh, cheer: uCheer,
    // couleurs des supporters : celles des nations en présence
    setColors(list) {
      const cs = list.map((h) => new THREE.Color(h));
      for (let i = 0; i < n; i++) {
        const c = cs[(Math.random() * cs.length) | 0].clone();
        c.offsetHSL(0, 0, (Math.random() - 0.5) * 0.1);
        c.toArray(col, i * 3);
      }
      aCol.needsUpdate = true;
    },
  };
  api.setColors(palette);
  return api;
}

// ------------------------------------------------------------ bandeau LED --
export function ledBand(words, length, height, speed = 0.9) {
  const H = 64;
  const font = `600 40px ${FONT}`;
  const probe = canvasOf(8, 8).getContext('2d');
  probe.font = font;
  const gap = 56;
  const widths = words.map((w) => probe.measureText(w[0]).width + gap);
  const W = Math.min(2048, Math.ceil(widths.reduce((a, b) => a + b, 0)));
  const c = canvasOf(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#0d1640';
  g.fillRect(0, 0, W, H);
  g.font = font;
  g.textBaseline = 'middle';
  let x = 0;
  words.forEach((w, i) => {
    g.fillStyle = w[1];
    g.fillText(w[0], x + gap / 2 + 14, H / 2 + 2);
    g.beginPath(); g.arc(x + 14, H / 2, 6, 0, Math.PI * 2); g.fill();
    x += widths[i];
  });
  const tex = texOf(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set((length / height) * (H / W), 1);
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(length, height), mat);
  board.userData.tick = (dt, k = 1) => {
    tex.offset.x = (tex.offset.x + (dt * speed * k * tex.repeat.x) / length) % 1;
    const b = 0.95 + cur.night * 1.1;
    mat.color.setRGB(b, b, b);
  };
  return board;
}

// ----------------------------------------------------------- écran géant ---
export function jumbotron(w = 7.6, h = 3.4) {
  const c = canvasOf(608, 272);
  const g = c.getContext('2d');
  const tex = texOf(c);
  const group = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.4, h + 0.4, 0.35),
    new THREE.MeshLambertMaterial({ color: 0x1b2654 }),
  );
  shell.position.z = -0.2;
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  group.add(shell, screen);
  let blink = 0;
  let last = null;
  const paint = (fn) => { fn(g, c.width, c.height); tex.needsUpdate = true; };
  const api = {
    group,
    // lines : [{ text, color, size }] centrées, sur fond nuit ou couleur
    show(lines, bg = '#101c4d') {
      last = [lines, bg];
      paint((x, W, H) => {
        x.fillStyle = bg;
        x.fillRect(0, 0, W, H);
        // trame de diodes
        x.fillStyle = 'rgba(0,0,0,0.16)';
        for (let i = 0; i < W; i += 6) x.fillRect(i, 0, 1.6, H);
        const total = lines.reduce((a, l) => a + (l.size || 90) * 1.05, 0);
        let y = (H - total) / 2;
        for (const l of lines) {
          const s = l.size || 90;
          x.font = `700 ${s}px ${FONT}`;
          x.textAlign = 'center';
          x.textBaseline = 'middle';
          x.fillStyle = l.color || '#ffffff';
          let fit = s;
          while (x.measureText(l.text).width > W - 40 && fit > 20) { fit -= 4; x.font = `700 ${fit}px ${FONT}`; }
          x.fillText(l.text, W / 2, y + s * 0.56);
          y += s * 1.05;
        }
      });
    },
    draw(fn) { last = null; paint(fn); },
    flash(sec = 1.6) { blink = sec; },
    repaint() { if (last) api.show(...last); },
    tick(dt, t) {
      let b = 0.92 + cur.night * 0.7;
      if (blink > 0) { blink -= dt; b *= Math.sin(t * 22) > 0 ? 1.7 : 0.7; }
      mat.color.setRGB(b, b, b);
    },
  };
  return api;
}

// ---------------------------------------------------------------- pylônes --
let DOT = null;
export function floodlight(height = 8, lamps = 6, aim = 0) {
  DOT = DOT || softDotTexture();
  const g = new THREE.Group();
  const steel = new THREE.MeshLambertMaterial({ color: 0x33406e });
  const rows = lamps > 4 ? 2 : 1;
  const cols = lamps / rows;
  const parts = [new THREE.CylinderGeometry(0.07, 0.13, height, 8).translate(0, height / 2, 0)];
  parts.push(new THREE.BoxGeometry(cols * 0.45 + 0.16, rows * 0.44 + 0.08, 0.14).translate(0, height + rows * 0.22 - 0.19, 0));
  g.add(new THREE.Mesh(mergeGeometries(parts), steel));
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const cells = [];
  for (let i = 0; i < lamps; i++) {
    cells.push(new THREE.CircleGeometry(0.17, 14)
      .translate(((i % cols) - (cols - 1) / 2) * 0.45, height + 0.03 + Math.floor(i / cols) * 0.44, 0.09));
  }
  g.add(new THREE.Mesh(mergeGeometries(cells), lampMat));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: DOT, color: 0xfff0cf, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  halo.scale.set(4.6, 3.6, 1);
  halo.position.set(0, height + 0.25, 0.3);
  g.add(halo);
  g.rotation.y = aim;
  g.userData.tick = () => {
    const k = 0.25 + cur.night * 0.75;
    lampMat.color.setRGB(1.1 + k * 3.6, 1.0 + k * 3.2, 0.86 + k * 2.6);
    halo.material.opacity = 0.08 + cur.night * 0.32;
  };
  return g;
}

// drapeau de corner, qui prend le vent
export function cornerFlag(color = 0xffc93d) {
  const g = new THREE.Group();
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6).translate(0, 0.7, 0),
    new THREE.MeshLambertMaterial({ color: 0xf2f4fa }),
  );
  const geo = new THREE.PlaneGeometry(0.62, 0.4, 8, 1);
  geo.translate(0.31, 0, 0);
  const cloth = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uWind: { value: 0 }, uCol: { value: new THREE.Color(color) },
      uAmbTop: U.uAmbTop, uKeyCol: U.uKeyCol, uGlow: U.uGlow,
    },
    vertexShader: /* glsl */`
      uniform float uTime, uWind; varying float vS;
      void main() {
        vec3 p = position;
        float k = p.x / .62;
        float s = .35 + min(abs(uWind), 1.5);
        float a = uTime * (4. + s * 5.) - k * 5.;
        p.z += sin(a) * .11 * k * s;
        p.y -= k * k * (.22 - min(.22, abs(uWind) * .22));
        vS = cos(a) * k;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */`
      varying float vS; uniform vec3 uCol, uAmbTop, uKeyCol, uGlow;
      void main() {
        gl_FragColor = vec4(uCol * (uAmbTop * .45 + uKeyCol * .3 + uGlow * .2) * (.85 + vS * .3), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide,
  }));
  cloth.position.y = 1.19;
  g.add(mast, cloth);
  g.userData.wind = (w) => {
    cloth.material.uniforms.uWind.value = w;
    g.rotation.y = w < 0 ? Math.PI : 0;
  };
  return g;
}

// dalle de toit : corniche débordante (jamais au ras de la façade, sinon ça
// scintille) et filet lumineux sur le chant
export function roofSlab(w, d, { over = 0.45, h = 0.62, led = 0xffb347, color = 0x5b678f } = {}) {
  const g = new THREE.Group();
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(w + over * 2, h, d + over * 2),
    new THREE.MeshLambertMaterial({ color }),
  );
  slab.position.y = -h / 2;
  slab.receiveShadow = true;
  g.add(slab);
  const t = 0.09;
  const y = -h * 0.42;
  const X = w / 2 + over + 0.02;
  const Z = d / 2 + over + 0.02;
  const strips = mergeGeometries([
    new THREE.BoxGeometry(X * 2, t, 0.05).translate(0, y, Z),
    new THREE.BoxGeometry(X * 2, t, 0.05).translate(0, y, -Z),
    new THREE.BoxGeometry(0.05, t, Z * 2).translate(X, y, 0),
    new THREE.BoxGeometry(0.05, t, Z * 2).translate(-X, y, 0),
  ]);
  const mat = new THREE.MeshBasicMaterial({ color: led });
  const base = new THREE.Color(led);
  g.add(new THREE.Mesh(strips, mat));
  g.userData.tick = () => { mat.color.copy(base).multiplyScalar(0.75 + cur.night * 2.4); };
  return g;
}
