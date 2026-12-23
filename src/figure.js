// Le personnage : un seul maillage continu, sculpté par balayage d'anneaux
// et lié à un squelette. Tenue, coiffure et carrure viennent de la nation ;
// la géométrie et la matière sont construites une fois puis partagées.
import * as THREE from '../vendor/three.module.min.js';
import { U } from './ambiance.js';
import { drawFlagBadge, faceTexture } from './assets.js';

const FONT = "'Fredoka', system-ui, sans-serif";

// articulations, en mètres, pose de référence debout bras le long du corps
const J = {
  root: [0, 1.16, 0], body: [0, 1.16, 0], chest: [0, 1.52, 0], neck: [0, 2.0, 0.005],
  lSh: [-0.365, 1.87, 0], rSh: [0.365, 1.87, 0], lEl: [-0.415, 1.545, 0.005], rEl: [0.415, 1.545, 0.005],
  lHip: [-0.15, 1.14, 0], rHip: [0.15, 1.14, 0], lKnee: [-0.155, 0.635, -0.01], rKnee: [0.155, 0.635, -0.01],
  lAnk: [-0.155, 0.135, 0.012], rAnk: [0.155, 0.135, 0.012],
};
const PARENT = {
  body: 'root', chest: 'body', neck: 'chest', lSh: 'chest', rSh: 'chest', lEl: 'lSh', rEl: 'rSh',
  lHip: 'root', rHip: 'root', lKnee: 'lHip', rKnee: 'rHip', lAnk: 'lKnee', rAnk: 'rKnee',
};
const NAMES = Object.keys(J);
const BONE = Object.fromEntries(NAMES.map((n, i) => [n, i]));

const HEAD_Y = 2.305; // centre de la tête
const WHITE_UV = [0.5, 0.992]; // texel blanc de l'atlas (tout sauf le maillot)

// ------------------------------------------------------------- sculpture --
// intercale des étapes sur une courbe douce ; deux étapes confondues forment
// une arête franche (changement de couleur, ourlet) et ne sont pas lissées
function refine(path, n) {
  const flat = (s) => [...s.p, s.r[0], s.r[1] ?? s.r[0], s.e || 2, s.v ?? 0];
  const V = path.map(flat);
  const same = (a, b) => Math.hypot(V[a][0] - V[b][0], V[a][1] - V[b][1], V[a][2] - V[b][2]) < 1e-4;
  const tan = (i, k) => {
    const prev = i > 0 && !same(i, i - 1);
    const next = i < V.length - 1 && !same(i, i + 1);
    if (prev && next) {
      const a = V[i][k] - V[i - 1][k];
      const b = V[i + 1][k] - V[i][k];
      return a * b < 0 ? 0 : (a + b) / 2;
    }
    return next ? V[i + 1][k] - V[i][k] : prev ? V[i][k] - V[i - 1][k] : 0;
  };
  const out = [];
  for (let i = 0; i < path.length; i++) {
    out.push({ ...path[i], i });
    if (i === path.length - 1 || same(i, i + 1)) continue;
    for (let j = 1; j < n; j++) {
      const t = j / n;
      const h = [2 * t ** 3 - 3 * t * t + 1, t ** 3 - 2 * t * t + t, -2 * t ** 3 + 3 * t * t, t ** 3 - t * t];
      const f = V[i].map((a, k) => h[0] * a + h[1] * tan(i, k) + h[2] * V[i + 1][k] + h[3] * tan(i + 1, k));
      const w = new Map();
      for (const [b, k] of path[i].w) w.set(b, (w.get(b) || 0) + k * (1 - t));
      for (const [b, k] of path[i + 1].w) w.set(b, (w.get(b) || 0) + k * t);
      out.push({
        p: f.slice(0, 3), r: [f[3], f[4]], e: f[5], v: f[6], w: [...w].sort((a, b) => b[1] - a[1]), fix: path[i].fix,
        c: path[i].c && path[i + 1].c ? path[i].c.clone().lerp(path[i + 1].c, t) : path[i].c, i: i + t, band: path[i].band && path[i + 1].band,
      });
    }
  }
  return out;
}

class Sculpt {
  constructor() {
    this.pos = []; this.uv = []; this.col = []; this.si = []; this.sw = []; this.grp = []; this.idx = [];
    this.group = 0;
  }

  vert(p, uv, c, w) {
    this.pos.push(p.x, p.y, p.z);
    this.uv.push(uv[0], uv[1]);
    this.col.push(c.r, c.g, c.b);
    const si = [0, 0, 0, 0];
    const sw = [0, 0, 0, 0];
    w.slice(0, 4).forEach(([b, k], i) => { si[i] = BONE[b]; sw[i] = k; });
    const t = sw.reduce((a, b) => a + b, 0) || 1;
    this.si.push(...si);
    this.sw.push(...sw.map((x) => x / t));
    this.grp.push(this.group);
    return this.pos.length / 3 - 1;
  }

  // balaye un anneau le long d'un chemin ; chaque étape : p centre, r rayons,
  // w poids, c couleur, e « carrure » (2 = ellipse), v ordonnée de texture
  sweep(steps, { seg = 18, ref = [1, 0, 0], uvOf = null, colorOf = null, smooth = 2 } = {}) {
    this.group += 1;
    const path = refine(steps, smooth);
    const P = path.map((s) => new THREE.Vector3(...s.p));
    const N = new THREE.Vector3(...ref);
    const T = new THREE.Vector3();
    const B = new THREE.Vector3();
    const q = new THREE.Vector3();
    const q2 = new THREE.Vector3();
    const rings = path.map((s, i) => {
      // tangente : moyenne des segments voisins non nuls. Quand le chemin
      // rebrousse (ourlet), on garde le repère précédent : l'anneau ne vrille pas
      q2.set(0, 0, 0);
      for (let a = i - 1; a >= 0; a--) if (P[a].distanceToSquared(P[i]) > 1e-9) { q2.add(q.subVectors(P[i], P[a]).normalize()); break; }
      for (let b = i + 1; b < P.length; b++) if (P[b].distanceToSquared(P[i]) > 1e-9) { q2.add(q.subVectors(P[b], P[i]).normalize()); break; }
      // le sens général du chemin fait foi : c'est lui qui oriente les faces
      if (q2.dot(i ? T : q.subVectors(P[P.length - 1], P[0])) < 0) q2.negate();
      if (!i || q2.length() > 0.6) T.copy(q2).normalize();
      N.addScaledVector(T, -N.dot(T)).normalize();
      B.crossVectors(T, N);
      const ring = [];
      const e = 2 / (s.e || 2);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const cx = Math.sign(ca) * Math.abs(ca) ** e * s.r[0];
        const cy = Math.sign(sa) * Math.abs(sa) ** e * (s.r[1] ?? s.r[0]);
        const p = P[i].clone().addScaledVector(N, cx).addScaledVector(B, cy);
        if (s.fix) s.fix(p, a);
        const col = colorOf ? colorOf(a, s) : s.c;
        ring.push(this.vert(p, uvOf ? uvOf(j / seg, s) : WHITE_UV, col, s.w));
      }
      return ring;
    });
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < seg; j++) {
        const a = rings[i][j];
        const b = rings[i][j + 1];
        const c = rings[i + 1][j + 1];
        const d = rings[i + 1][j];
        this.idx.push(a, b, d, b, c, d);
      }
    }
  }

  // ellipsoïde déformable, rigide sur un os
  blob(center, r, bone, color, { seg = 12, rows = 8, shape = null, from = 0, to = 1 } = {}) {
    this.group += 1;
    const c = new THREE.Vector3(...center);
    const w = Array.isArray(bone) ? bone : [[bone, 1]];
    const grid = [];
    const d = new THREE.Vector3();
    for (let i = 0; i <= rows; i++) {
      const th = (from + (to - from) * (i / rows)) * Math.PI;
      const row = [];
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        d.set(Math.cos(a) * Math.sin(th), Math.cos(th), Math.sin(a) * Math.sin(th));
        const k = shape ? shape(d) : 1;
        const col = typeof color === 'function' ? color(d) : color;
        row.push(this.vert(new THREE.Vector3(c.x + d.x * r[0] * k, c.y + d.y * r[1] * k, c.z + d.z * r[2] * k), WHITE_UV, col, w));
      }
      grid.push(row);
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < seg; j++) {
        const a = grid[i][j];
        const b = grid[i][j + 1];
        const e = grid[i + 1][j + 1];
        const f = grid[i + 1][j];
        this.idx.push(a, b, f, b, e, f);
      }
    }
  }

  build() {
    // normales lissées entre sommets confondus d'une même pièce
    const n = this.pos.length / 3;
    const acc = new Float32Array(n * 3);
    const P = this.pos;
    for (let i = 0; i < this.idx.length; i += 3) {
      const [a, b, c] = [this.idx[i], this.idx[i + 1], this.idx[i + 2]];
      const ux = P[b * 3] - P[a * 3]; const uy = P[b * 3 + 1] - P[a * 3 + 1]; const uz = P[b * 3 + 2] - P[a * 3 + 2];
      const vx = P[c * 3] - P[a * 3]; const vy = P[c * 3 + 1] - P[a * 3 + 1]; const vz = P[c * 3 + 2] - P[a * 3 + 2];
      const x = uy * vz - uz * vy; const y = uz * vx - ux * vz; const z = ux * vy - uy * vx;
      for (const k of [a, b, c]) { acc[k * 3] += x; acc[k * 3 + 1] += y; acc[k * 3 + 2] += z; }
    }
    const weld = new Map();
    const key = (i) => `${this.grp[i]}|${Math.round(P[i * 3] * 2e3)}|${Math.round(P[i * 3 + 1] * 2e3)}|${Math.round(P[i * 3 + 2] * 2e3)}`;
    for (let i = 0; i < n; i++) {
      const k = key(i);
      const s = weld.get(k) || [0, 0, 0];
      s[0] += acc[i * 3]; s[1] += acc[i * 3 + 1]; s[2] += acc[i * 3 + 2];
      weld.set(k, s);
    }
    const nor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const s = weld.get(key(i));
      const l = Math.hypot(...s) || 1;
      nor[i * 3] = s[0] / l; nor[i * 3 + 1] = s[1] / l; nor[i * 3 + 2] = s[2] / l;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    return g;
  }
}

const C = (h) => new THREE.Color(h);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const shade = (c, k) => c.clone().multiplyScalar(k);

function sculpt(nation, captain) {
  const S = new Sculpt();
  const shirt = C(nation.shirt);
  const shorts = C(nation.shorts);
  const socks = C(nation.socks);
  const accent = C(nation.accent);
  const skin = C(nation.skin);
  const hair = C(nation.hair);
  const boot = C(nation.boot ?? 0xffffff);
  const white = C(0xffffff);
  const gold = C(0xffc93d);

  // ------------------------------------------------------------- jambes ---
  for (const s of [-1, 1]) {
    const hip = s < 0 ? 'lHip' : 'rHip';
    const knee = s < 0 ? 'lKnee' : 'rKnee';
    const ank = s < 0 ? 'lAnk' : 'rAnk';
    const x = s * 0.153;
    // cuisse et genou
    S.sweep([
      { p: [x, 0.96, 0], r: [0.128, 0.132], c: skin, w: [[hip, 1]] },
      { p: [x, 0.80, -0.006], r: [0.112, 0.116], c: skin, w: [[hip, 1]] },
      { p: [x, 0.71, -0.012], r: [0.098, 0.102], c: skin, w: [[hip, 0.82], [knee, 0.18]] },
      { p: [x, 0.655, -0.018], r: [0.094, 0.1], c: skin, w: [[hip, 0.55], [knee, 0.45]] },
      { p: [x, 0.605, -0.014], r: [0.088, 0.092], c: skin, w: [[hip, 0.24], [knee, 0.76]] },
      { p: [x, 0.55, -0.002], r: [0.084, 0.086], c: skin, w: [[knee, 1]] },
      { p: [x, 0.50, 0.004], r: [0.086, 0.09], c: skin, w: [[knee, 1]] },
    ], { seg: 16 });
    // chaussette : revers à liserés, mollet galbé
    const sock = (y, z, rx, rz, c) => ({ p: [x, y, z], r: [rx, rz], c, w: [[knee, 1]] });
    S.sweep([
      sock(0.538, 0.002, 0.086, 0.09, accent),
      sock(0.545, 0.002, 0.1, 0.104, accent),
      sock(0.505, 0.004, 0.103, 0.108, accent),
      sock(0.505, 0.004, 0.103, 0.108, socks),
      sock(0.482, 0.006, 0.103, 0.109, socks),
      sock(0.482, 0.006, 0.103, 0.109, accent),
      sock(0.462, 0.008, 0.103, 0.11, accent),
      sock(0.462, 0.008, 0.103, 0.11, socks),
      sock(0.40, 0.016, 0.1, 0.112, socks),
      sock(0.31, 0.014, 0.083, 0.092, socks),
      sock(0.21, 0.01, 0.066, 0.071, socks),
      { p: [x, 0.145, 0.01], r: [0.064, 0.07], c: socks, w: [[knee, 0.5], [ank, 0.5]] },
      { p: [x, 0.09, 0.01], r: [0.06, 0.066], c: socks, w: [[ank, 1]] },
    ], { seg: 16 });
    // chaussure : balayée du talon à la pointe, bande sur le flanc, semelle
    const flat = (p) => { p.y = Math.max(0.012, p.y); };
    const shoe = (z, y, rx, ry, band) => ({ p: [x + s * 0.004, y, z], r: [rx, ry], w: [[ank, 1]], fix: flat, band });
    const trim = boot.getHex() === accent.getHex() ? white : accent;
    S.sweep([
      shoe(0.125, 0.075, 0.004, 0.004), shoe(0.118, 0.08, 0.044, 0.056), shoe(0.085, 0.088, 0.072, 0.08),
      shoe(0.02, 0.094, 0.08, 0.09), shoe(-0.02, 0.092, 0.082, 0.089), shoe(-0.02, 0.092, 0.083, 0.09, 1),
      shoe(-0.075, 0.08, 0.086, 0.079, 1), shoe(-0.075, 0.08, 0.085, 0.078), shoe(-0.12, 0.068, 0.086, 0.066),
      shoe(-0.17, 0.058, 0.083, 0.056), shoe(-0.225, 0.051, 0.068, 0.046), shoe(-0.262, 0.047, 0.044, 0.034),
      shoe(-0.28, 0.044, 0.004, 0.004),
    ], { seg: 20, colorOf: (a, st) => (st.band ? trim : boot) });
    const sole = C(0x18214a);
    S.sweep([[0.132, 0.02], [0.118, 0.052], [0.07, 0.076], [-0.01, 0.082], [-0.09, 0.09], [-0.17, 0.087], [-0.232, 0.066], [-0.272, 0.036], [-0.288, 0.006]]
      .map(([z, rx]) => ({ p: [x + s * 0.004, 0.017, z], r: [rx, 0.02], c: sole, w: [[ank, 1]], e: 3 })), { seg: 16 });
    // jambe de short : ample, ourlet et bande latérale
    const side = (a) => Math.cos(a) * s > 0.88;
    S.sweep([
      { p: [s * 0.112, 1.2, 0], r: [0.148, 0.166], c: shorts, w: [['root', 1]], e: 2.3 },
      { p: [s * 0.132, 1.08, 0], r: [0.168, 0.182], c: shorts, w: [['root', 0.8], [hip, 0.2]], e: 2.3 },
      { p: [s * 0.146, 1.0, 0], r: [0.171, 0.185], c: shorts, w: [['root', 0.45], [hip, 0.55]], e: 2.3 },
      { p: [s * 0.157, 0.92, -0.002], r: [0.174, 0.189], c: shorts, w: [['root', 0.08], [hip, 0.92]], e: 2.3 },
      { p: [s * 0.166, 0.85, -0.004], r: [0.178, 0.194], c: shorts, w: [[hip, 1]], e: 2.3 },
      { p: [s * 0.169, 0.795, -0.005], r: [0.181, 0.198], c: shorts, w: [[hip, 1]], e: 2.3 },
      { p: [s * 0.169, 0.795, -0.005], r: [0.181, 0.198], c: accent, w: [[hip, 1]], e: 2.3 },
      { p: [s * 0.17, 0.762, -0.005], r: [0.182, 0.2], c: accent, w: [[hip, 1]], e: 2.3 },
      { p: [s * 0.17, 0.762, -0.005], r: [0.182, 0.2], c: shade(shorts, 0.35), w: [[hip, 1]], e: 2.3 },
      { p: [s * 0.166, 0.80, -0.004], r: [0.13, 0.14], c: shade(shorts, 0.22), w: [[hip, 1]], e: 2.3 },
    ], { seg: 20, colorOf: (a, st) => (st.i < 6 && side(a) ? accent : st.c) });
  }
  // bassin
  S.sweep([
    { p: [0, 1.04, 0], r: [0.2, 0.15], c: shorts, w: [['root', 1]], e: 2.4 },
    { p: [0, 1.14, 0], r: [0.27, 0.18], c: shorts, w: [['root', 1]], e: 2.4 },
    { p: [0, 1.26, 0], r: [0.25, 0.17], c: shorts, w: [['root', 0.5], ['body', 0.5]], e: 2.3 },
  ], { seg: 22 });

  // -------------------------------------------------------------- buste ---
  const torso = [
    [1.06, 0.34, 0.252, -0.004, [['root', 0.55], ['body', 0.45]]],
    [1.14, 0.327, 0.238, -0.002, [['root', 0.3], ['body', 0.7]]],
    [1.25, 0.297, 0.211, 0, [['body', 1]]],
    [1.37, 0.276, 0.196, -0.002, [['body', 0.85], ['chest', 0.15]]],
    [1.49, 0.281, 0.196, -0.004, [['body', 0.45], ['chest', 0.55]]],
    [1.61, 0.312, 0.21, -0.008, [['chest', 1]]],
    [1.73, 0.340, 0.218, -0.009, [['chest', 1]]],
    [1.82, 0.345, 0.212, -0.005, [['chest', 1]]],
    [1.90, 0.306, 0.187, 0, [['chest', 1]]],
    [1.955, 0.226, 0.155, 0.003, [['chest', 1]]],
    [1.99, 0.142, 0.13, 0.004, [['chest', 1]]],
  ];
  const y0 = torso[0][0];
  const y1 = torso[torso.length - 1][0];
  S.sweep(torso.map(([y, rx, rz, z, w]) => ({ p: [0, y, z], r: [rx, rz], c: white, w, e: 2.35, v: (y - y0) / (y1 - y0) })), {
    seg: 36, uvOf: (u, st) => [u, 0.03 + st.v * 0.92],
  });
  // ourlet intérieur (on ne voit jamais le vide sous le maillot)
  S.sweep([
    { p: [0, 1.06, -0.004], r: [0.34, 0.252], c: shade(shirt, 0.45), w: torso[0][4], e: 2.35 },
    { p: [0, 1.11, 0], r: [0.27, 0.19], c: shade(shirt, 0.25), w: torso[0][4], e: 2.35 },
  ], { seg: 22 });
  // col côtelé et cou
  S.sweep([
    { p: [0, 1.965, 0.004], r: [0.146, 0.134], c: accent, w: [['chest', 1]] },
    { p: [0, 2.004, 0.004], r: [0.133, 0.125], c: accent, w: [['chest', 1]] },
    { p: [0, 2.012, 0.004], r: [0.112, 0.106], c: accent, w: [['chest', 1]] },
    { p: [0, 1.985, 0.004], r: [0.095, 0.092], c: shade(accent, 0.6), w: [['chest', 1]] },
  ], { seg: 20 });
  S.sweep([
    { p: [0, 1.93, 0.006], r: [0.1, 0.098], c: skin, w: [['chest', 1]] },
    { p: [0, 2.02, 0.004], r: [0.092, 0.092], c: skin, w: [['chest', 0.55], ['neck', 0.45]] },
    { p: [0, 2.13, 0.004], r: [0.095, 0.095], c: shade(skin, 0.93), w: [['neck', 1]] },
  ], { seg: 16 });

  // --------------------------------------------------------------- bras ---
  for (const s of [-1, 1]) {
    const sh = s < 0 ? 'lSh' : 'rSh';
    const el = s < 0 ? 'lEl' : 'rEl';
    const sleeve = (px, py, r, r2, w, c = shirt) => ({ p: [s * px, py, 0], r: [r, r2], c, w });
    const path = [
      sleeve(0.205, 1.845, 0.122, 0.132, [['chest', 1]]),
      sleeve(0.285, 1.868, 0.124, 0.136, [['chest', 0.75], [sh, 0.25]]),
      sleeve(0.35, 1.848, 0.12, 0.134, [['chest', 0.35], [sh, 0.65]]),
      sleeve(0.392, 1.79, 0.113, 0.127, [[sh, 1]]),
      sleeve(0.405, 1.715, 0.109, 0.122, [[sh, 1]]),
      sleeve(0.41, 1.652, 0.113, 0.125, [[sh, 1]]),
      sleeve(0.41, 1.652, 0.113, 0.125, [[sh, 1]], accent),
      sleeve(0.411, 1.618, 0.115, 0.127, [[sh, 1]], accent),
      sleeve(0.411, 1.618, 0.115, 0.127, [[sh, 1]], shade(shirt, 0.4)),
      sleeve(0.411, 1.66, 0.082, 0.09, [[sh, 1]], shade(shirt, 0.25)),
    ];
    S.sweep(path, { seg: 24, ref: [0, 0, 1], smooth: 3 });
    if (captain && s < 0) { // brassard de capitaine : c'est vous
      S.sweep([1.755, 1.755, 1.692, 1.692].map((y, i) => ({
        p: [s * (0.4 + (1.755 - y) * 0.1), y, 0], r: i === 1 || i === 2 ? [0.119, 0.133] : [0.1, 0.11], c: gold, w: [[sh, 1]],
      })), { seg: 18, ref: [0, 0, 1] });
    }
    const X = s * 0.413;
    S.sweep([
      { p: [X, 1.70, 0], r: [0.076, 0.082], c: skin, w: [[sh, 1]] },
      { p: [X, 1.61, 0.002], r: [0.072, 0.078], c: skin, w: [[sh, 0.92], [el, 0.08]] },
      { p: [X, 1.553, 0.005], r: [0.066, 0.07], c: skin, w: [[sh, 0.5], [el, 0.5]] },
      { p: [X, 1.49, 0.004], r: [0.068, 0.071], c: skin, w: [[sh, 0.1], [el, 0.9]] },
      { p: [X, 1.42, 0], r: [0.066, 0.068], c: skin, w: [[el, 1]] },
      { p: [X, 1.315, -0.006], r: [0.05, 0.052], c: skin, w: [[el, 1]] },
      { p: [X, 1.315, -0.006], r: [0.057, 0.06], c: accent, w: [[el, 1]] },
      { p: [X, 1.272, -0.008], r: [0.057, 0.06], c: accent, w: [[el, 1]] },
      { p: [X, 1.272, -0.008], r: [0.046, 0.05], c: skin, w: [[el, 1]] },
    ], { seg: 14, ref: [0, 0, 1] });
    // main : paume, doigts repliés, pouce (gants larges pour le gardien)
    const G = nation.gloves ? 1.42 : 1;
    const hand = nation.gloves ? accent : skin;
    S.sweep([
      { p: [X, 1.285, -0.008], r: [0.046, 0.05], c: hand, w: [[el, 1]] },
      { p: [X, 1.25, -0.01], r: [0.05 * G, 0.062 * G], c: hand, w: [[el, 1]] },
      { p: [X, 1.205, -0.014], r: [0.05 * G, 0.068 * G], c: hand, w: [[el, 1]] },
      { p: [X, 1.16, -0.022], r: [0.046 * G, 0.062 * G], c: hand, w: [[el, 1]] },
      { p: [X - s * 0.01, 1.128, -0.03], r: [0.034 * G, 0.044 * G], c: hand, w: [[el, 1]] },
      { p: [X - s * 0.012, 1.116, -0.032], r: [0.006, 0.006], c: hand, w: [[el, 1]] },
    ], { seg: 12, ref: [0, 0, 1] });
    S.blob([X - s * 0.02, 1.2, -0.074 * G], [0.022 * G, 0.042 * G, 0.024 * G], el, hand, { seg: 8, rows: 6 });
  }

  // --------------------------------------------------------------- tête ---
  const H = HEAD_Y;
  S.sweep([
    [-0.272, 0.012, 0.012, -0.03], [-0.262, 0.088, 0.09, -0.03], [-0.225, 0.158, 0.17, -0.022],
    [-0.16, 0.212, 0.226, -0.01], [-0.075, 0.248, 0.26, -0.002], [0.02, 0.265, 0.273, 0],
    [0.11, 0.262, 0.268, 0.004], [0.19, 0.228, 0.232, 0.008], [0.245, 0.166, 0.168, 0.01],
    [0.276, 0.088, 0.09, 0.012], [0.286, 0.006, 0.006, 0.012],
  ].map(([dy, rx, rz, z]) => ({ p: [0, H + dy, z], r: [rx, rz], c: skin, w: [['neck', 1]], e: 2.12 })), { seg: 32 });
  for (const s of [-1, 1]) {
    S.blob([s * 0.262, H - 0.012, 0.018], [0.034, 0.066, 0.048], 'neck', shade(skin, 0.95), { seg: 10, rows: 8 });
  }
  S.blob([0, H - 0.045, -0.272], [0.034, 0.038, 0.042], 'neck', shade(skin, 0.97), { seg: 10, rows: 7 });

  sculptHair(S, nation.hairStyle, hair, skin);
  return S.build();
}

// coiffures : une calotte découpée à la ligne d'implantation, bord roulé,
// plus les mèches propres à chaque style — c'est ce qu'on voit le plus, de dos
function sculptHair(S, style, hair, skin) {
  const H = HEAD_Y;
  const dark = shade(hair, 0.72);
  const light = hair.clone().lerp(C(0xffffff), 0.12);
  const smooth = THREE.MathUtils.smoothstep;
  // rayons du crâne, à peine agrandis
  const R = [0.271, 0.288, 0.28];
  // line(a) : hauteur de l'implantation (−1 menton → 1 sommet) selon l'azimut,
  // 0 = nuque, π = front. vol(d, e) : épaisseur, e = 0 au bord → 1 au sommet
  const cap = (vol, { line, tone = null, seg = 44, rows = 18 }) => {
    S.group += 1;
    const grid = [];
    const d = new THREE.Vector3();
    for (let i = 0; i <= rows + 1; i++) {
      const row = [];
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const top = Math.acos(clamp(line(a), -0.9, 0.95));
        const u = Math.min(1, i / rows);
        const th = Math.max(0.0001, top * u);
        d.set(Math.sin(a) * Math.sin(th), Math.cos(th), Math.cos(a) * Math.sin(th));
        const e = 1 - u;
        // bord roulé : la dernière rangée rentre sous la peau
        const k = i > rows ? 0.93 : 1.004 + (0.022 + vol(d, e)) * smooth(e, -0.02, 0.16) + 0.012;
        const col = tone ? tone(d, e) : hair;
        row.push(S.vert(new THREE.Vector3(d.x * R[0] * k, H + 0.004 + d.y * R[1] * k, 0.006 + d.z * R[2] * k), WHITE_UV, col, [['neck', 1]]));
      }
      grid.push(row);
    }
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j < seg; j++) S.idx.push(grid[i][j], grid[i + 1][j], grid[i][j + 1], grid[i][j + 1], grid[i + 1][j], grid[i + 1][j + 1]);
    }
  };
  // implantation courante : front dégagé, golfes, pattes devant l'oreille, nuque
  const hairline = (front, side, nape) => (a) => {
    const f = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) / Math.PI; // 0 nuque → 1 front
    const neck = nape + (side - nape) * smooth(f, 0.22, 0.46);
    const temple = side + (front + 0.05 - side) * smooth(f, 0.56, 0.76);
    return f < 0.52 ? neck : temple - 0.05 * smooth(f, 0.84, 1);
  };
  if (style === 'curly') {
    // boucles serrées : relief régulier, silhouette ronde
    const curl = (d) => Math.sin(d.x * 21 + 1) * Math.sin(d.y * 19) * Math.sin(d.z * 20 + 2);
    cap((d, e) => 0.09 + 0.055 * curl(d) + 0.06 * e, {
      line: hairline(0.46, 0.02, -0.42), seg: 60, rows: 26,
      tone: (d) => dark.clone().lerp(light, clamp(0.35 + curl(d) * 0.9, 0, 1)),
    });
  } else if (style === 'quiff') {
    // dégradé court sur les côtés, longueur ramenée vers l'arrière
    const strand = (d) => Math.sin(d.x * 30 + Math.sin(d.z * 5) * 1.5);
    cap((d, e) => 0.17 * smooth(e, 0.34, 0.62) * (0.62 + 0.55 * Math.max(0, -d.z)) + 0.012 * strand(d) * smooth(e, 0.4, 0.6), {
      line: hairline(0.5, 0.0, -0.4), seg: 76, rows: 26,
      tone: (d, e) => (e < 0.4 ? hair.clone().lerp(skin, 0.34 * (1 - e / 0.4) + 0.08) : dark.clone().lerp(light, 0.5 + 0.45 * strand(d))),
    });
    // la mèche de devant, bombée et balayée sur le côté
    S.sweep([[-0.205, 0.16, -0.15, 0.012, 0.016], [-0.17, 0.205, -0.185, 0.046, 0.05], [-0.09, 0.25, -0.208, 0.07, 0.076],
      [0.01, 0.272, -0.21, 0.08, 0.088], [0.1, 0.262, -0.192, 0.072, 0.08], [0.17, 0.222, -0.158, 0.048, 0.054], [0.2, 0.18, -0.13, 0.01, 0.014],
    ].map(([x, dy, z, a, r]) => ({ p: [x, H + dy, z], r: [a, r], c: hair, w: [['neck', 1]] })), {
      seg: 30, ref: [0, 1, 0], smooth: 3, colorOf: (a) => dark.clone().lerp(light, 0.5 + 0.5 * Math.sin(a * 7)),
    });
  } else if (style === 'dreads') {
    const row = (d) => Math.sin(Math.atan2(d.x, d.z) * 11);
    cap((d, e) => 0.02 + 0.03 * e + 0.018 * row(d) * smooth(1 - e, 0.1, 0.5), {
      line: hairline(0.5, 0.06, -0.26), seg: 66, rows: 16, tone: (d) => dark.clone().lerp(light, clamp(0.4 + row(d) * 0.5, 0, 1)),
    });
    // mèches qui tombent sur la nuque et les tempes, bagues dorées
    const gold = C(0xffc93d);
    for (let i = 0; i < 19; i++) {
      const a = -2.0 + (4.0 * i) / 18;
      const len = 0.2 + 0.05 * Math.sin(i * 2.7);
      const x = Math.sin(a) * 0.288;
      const z = Math.cos(a) * 0.292;
      const lock = (k, y, r, c, w = [['neck', 1]]) => ({ p: [x * k, y, z * k], r: [r], c, w });
      const low = [['neck', 0.85], ['chest', 0.15]];
      S.sweep([
        lock(0.84, H + 0.15, 0.026, hair), lock(1.03, H + 0.07, 0.034, light), lock(1.12, H - len * 0.4, 0.034, hair),
        lock(1.12, H - len * 0.78, 0.032, dark, low), lock(1.12, H - len * 0.78, 0.036, i % 3 ? dark : gold, low),
        lock(1.12, H - len * 0.92, 0.036, i % 3 ? dark : gold, low), lock(1.12, H - len * 0.92, 0.029, hair, low),
        lock(1.12, H - len - 0.02, 0.024, hair, low), lock(1.11, H - len - 0.04, 0.004, hair, low),
      ], { seg: 8 });
    }
  } else if (style === 'bun') {
    // cheveux tirés vers le chignon : stries qui convergent
    const pull = (d) => Math.sin(Math.atan2(d.x, d.y + 0.2) * 22);
    cap((d, e) => 0.012 + 0.02 * e + 0.007 * pull(d), {
      line: hairline(0.44, 0.0, -0.4), seg: 66, rows: 16, tone: (d) => dark.clone().lerp(light, clamp(0.45 + pull(d) * 0.45, 0, 1)),
    });
    S.blob([0, H + 0.285, 0.14], [0.112, 0.1, 0.112], 'neck', (d) => dark.clone().lerp(light, clamp(0.5 + 0.5 * Math.sin(Math.atan2(d.x, d.z) * 5 + d.y * 7), 0, 1)), {
      seg: 26, rows: 16, shape: (d) => 1 + 0.05 * Math.sin(Math.atan2(d.x, d.z) * 5 + d.y * 7),
    });
    S.blob([0, H + 0.222, 0.108], [0.074, 0.034, 0.074], 'neck', C(0xffc93d), { seg: 18, rows: 8 });
  } else { // coupe courte, dégradée sur les tempes
    cap((d, e) => 0.03 + 0.06 * smooth(e, 0.1, 0.7), {
      line: hairline(0.56, 0.04, -0.34), seg: 48, rows: 18,
      tone: (d, e) => hair.clone().lerp(skin, 0.26 * (1 - smooth(e, 0.0, 0.4))),
    });
  }
}

// ---------------------------------------------------------------- maillot --
// Atlas du buste : x = tour de taille (dos au quart, face aux trois quarts),
// y = hauteur. Motif propre à chaque nation, flocage, écusson, plis.
const css = (h, a = 1) => { const c = new THREE.Color(h).getHex(); return `rgba(${c >> 16},${(c >> 8) & 255},${c & 255},${a})`; };

function kitTexture(nation) {
  const W = 1024;
  const Hh = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = Hh;
  const g = c.getContext('2d');
  const base = css(nation.shirt);
  const acc = css(nation.accent);
  g.fillStyle = base;
  g.fillRect(0, 0, W, Hh);
  // repères : l'anneau part de +x et tourne vers -z (la face), puis -x, +z (le dos)
  const FACE = W * 0.25;
  const DOS = W * 0.75;
  const pat = nation.pattern;
  g.save();
  if (pat === 'stripes') { // Argentine : rayures verticales
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 8; i++) g.fillRect((i + 0.5) * (W / 8) - W / 32, 0, W / 16, Hh);
  } else if (pat === 'chevron') { // Allemagne : chevrons noir, rouge, or sur la poitrine
    ['#1f2329', '#e0312f', '#ffc93d'].forEach((col, i) => {
      g.strokeStyle = col;
      g.lineWidth = 17;
      g.beginPath();
      for (const m of [FACE, DOS]) {
        g.moveTo(m - 256, 150 + i * 17); g.lineTo(m, 214 + i * 17); g.lineTo(m + 256, 150 + i * 17);
      }
      g.stroke();
    });
  } else if (pat === 'sash') { // Portugal : moitié basse en biais
    for (const [col, d, h] of [[css(nation.shorts), 0, 62], [acc, -13, 13]]) {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, 400 + d); g.lineTo(W / 2, 286 + d); g.lineTo(W, 400 + d);
      g.lineTo(W, 400 + d + h); g.lineTo(W / 2, 286 + d + h); g.lineTo(0, 400 + d + h);
      g.fill();
    }
  } else if (pat === 'hoops') { // France : fines lignes ton sur ton, bande de poitrine
    g.fillStyle = 'rgba(255,255,255,0.09)';
    for (let y = 40; y < Hh; y += 26) g.fillRect(0, y, W, 9);
    g.fillStyle = '#ffffff'; g.fillRect(0, 232, W, 15);
    g.fillStyle = css(0xe0312f); g.fillRect(0, 247, W, 26);
  } else if (pat === 'sides') { // Espagne, Brésil : flancs contrastés
    g.fillStyle = acc;
    for (const x of [0, W * 0.5, W]) {
      g.beginPath();
      g.moveTo(x - 26, 0); g.quadraticCurveTo(x - 62, Hh * 0.6, x - 34, Hh);
      g.lineTo(x + 34, Hh); g.quadraticCurveTo(x + 62, Hh * 0.6, x + 26, 0);
      g.fill();
    }
  } else if (pat === 'waves') { // Italie : vagues ton sur ton
    g.strokeStyle = 'rgba(255,255,255,0.10)';
    g.lineWidth = 11;
    for (let y = 20; y < Hh + 60; y += 34) {
      g.beginPath();
      for (let x = 0; x <= W; x += 16) g.lineTo(x, y + Math.sin((x / W) * Math.PI * 12) * 13);
      g.stroke();
    }
  } else if (pat === 'cross') { // Angleterre : croix fondue dans la poitrine
    g.fillStyle = css(0xd8283a);
    g.fillRect(FACE - 256, 236, 512, 22);
    g.fillStyle = css(nation.shorts, 0.95);
    for (const x of [0, W * 0.5, W]) g.fillRect(x - 24, 0, 48, Hh);
  } else if (pat === 'keeper') {
    g.fillStyle = acc;
    for (let i = 0; i < 12; i++) {
      g.save(); g.translate((i + 0.5) * (W / 12), 330 + (i % 2) * 34); g.rotate(0.6);
      g.globalAlpha = 0.85; g.fillRect(-40, -7, 80, 14); g.restore();
    }
  }
  g.restore();

  // flocage : grand numéro dans le dos, petit devant, écusson côté cœur
  const num = (x, y, size, sw) => {
    g.font = `700 ${size}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.strokeStyle = nation.numEdge || base;
    g.lineWidth = sw;
    g.strokeText(String(nation.number), x, y);
    g.fillStyle = nation.numColor;
    g.fillText(String(nation.number), x, y);
  };
  num(DOS, 262, 236, 22);
  num(FACE + 74, 172, 78, 10);
  if (nation.id !== 'gk') {
    const b = drawFlagBadge(nation.id, 128);
    g.drawImage(b, FACE - 118, 132, 84, 84);
  }

  // plis du tissu : ombres douces, plus marquées à la taille et sous les bras
  for (let i = 0; i < 26; i++) {
    const x = (i / 26) * W + Math.sin(i * 7.3) * 16;
    const y = Hh * (0.5 + 0.5 * Math.abs(Math.sin(i * 3.1)));
    const L = 90 + 80 * Math.abs(Math.sin(i * 1.7));
    const gr = g.createLinearGradient(x - 16, 0, x + 16, 0);
    gr.addColorStop(0, 'rgba(10,14,40,0)');
    gr.addColorStop(0.5, `rgba(10,14,40,${0.035 + 0.035 * Math.abs(Math.sin(i * 5))})`);
    gr.addColorStop(1, 'rgba(10,14,40,0)');
    g.fillStyle = gr;
    g.fillRect(x - 16, y - L, 32, L * 2);
  }
  const bas = g.createLinearGradient(0, Hh * 0.72, 0, Hh);
  bas.addColorStop(0, 'rgba(10,14,40,0)');
  bas.addColorStop(1, 'rgba(10,14,40,0.22)');
  g.fillStyle = bas;
  g.fillRect(0, 0, W, Hh);
  for (const x of [0, W * 0.5, W]) { // creux des aisselles
    const gr = g.createRadialGradient(x, 120, 8, x, 120, 120);
    gr.addColorStop(0, 'rgba(10,14,40,0.28)');
    gr.addColorStop(1, 'rgba(10,14,40,0)');
    g.fillStyle = gr;
    g.fillRect(x - 120, 0, 240, 260);
  }
  g.fillStyle = '#ffffff'; // texel blanc pour tout le reste du corps
  g.fillRect(0, 0, W, 9);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// matière : diffus doux, liseré du couchant sur les contours
export function heroMaterial(params, rim = 1) {
  const mat = new THREE.MeshLambertMaterial(params);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uSunDir: U.uSunDir, uSunCol: U.uSunCol, uGlow: U.uGlow, uAmbTop: U.uAmbTop, uRim: { value: rim } });
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir, uSunCol, uGlow, uAmbTop; uniform float uRim;')
      .replace('#include <opaque_fragment>', `
        vec3 vDirH = normalize(vViewPosition);
        vec3 sunV = normalize((viewMatrix * vec4(uSunDir, 0.)).xyz);
        float edge = pow(1. - clamp(dot(normal, vDirH), 0., 1.), 3.2);
        float toward = .35 + .65 * smoothstep(-.5, .5, dot(normal, sunV));
        outgoingLight += (uSunCol * .55 + uGlow * .35 + uAmbTop * .22) * edge * toward * uRim * (.14 + diffuseColor.rgb * 1.15);
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'hero';
  return mat;
}

// visage : pièce courbe qui épouse la tête, avec les expressions en texture
let FACE_GEO = null;
function faceGeometry() {
  if (FACE_GEO) return FACE_GEO;
  const n = 14;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const v = j / n;
      const a = (u - 0.5) * 1.92;            // ouverture horizontale
      const y = -0.225 + v * 0.43;            // du menton au front
      // profil de la tête à cette hauteur (mêmes proportions que sculpt)
      const k = Math.sqrt(Math.max(0.04, 1 - ((y - 0.02) / 0.3) ** 2));
      const R = 0.272 * k ** 0.86 + 0.006;
      pos.push(-Math.sin(a) * R * 0.985, y, -Math.cos(a) * R - 0.006 + Math.min(0, y) * 0.07);
      uv.push(u, v);
      if (i < n && j < n) {
        const q = j * (n + 1) + i;
        idx.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  FACE_GEO = g;
  return g;
}

const CACHE = new Map(); // `${nation}|${capitaine}` → { geo, mat, bones }

export function buildFigure(nation, { captain = false } = {}) {
  const key = `${nation.id}|${captain}`;
  let kit = CACHE.get(key);
  if (!kit) {
    kit = { geo: sculpt(nation, captain), mat: heroMaterial({ map: kitTexture(nation), vertexColors: true }) };
    CACHE.set(key, kit);
  }
  const root = new THREE.Group();
  const bones = {};
  for (const n of NAMES) {
    const b = new THREE.Bone();
    const p = J[n];
    const q = PARENT[n] ? J[PARENT[n]] : [0, 0, 0];
    b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    bones[n] = b;
    (PARENT[n] ? bones[PARENT[n]] : root).add(b);
  }
  const mesh = new THREE.SkinnedMesh(kit.geo, kit.mat);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(NAMES.map((n) => bones[n])));

  const brow = `#${new THREE.Color(nation.hair).multiplyScalar(0.75).getHexString()}`;
  const face = new THREE.Mesh(faceGeometry(), new THREE.MeshLambertMaterial({
    map: faceTexture('neutral', brow, nation.skin), transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }));
  face.position.set(0, HEAD_Y - J.neck[1], -J.neck[2]);
  face.renderOrder = 1;
  bones.neck.add(face);
  root.userData = {
    ...bones, faceMesh: face, mesh,
    setFace(mood) { face.material.map = faceTexture(mood, brow, nation.skin); },
    dispose() { face.material.dispose(); mesh.skeleton.dispose(); }, // le reste est partagé
  };
  return root;
}
