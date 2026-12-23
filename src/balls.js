// Les ballons : douze robes peintes sur la même géométrie exacte, et les
// vignettes du Vestiaire (vraie sphère éclairée, vraie traînée).
import { paintBall, pentFrame } from './assets.js';

const mix = (a, b, k) => a + (b - a) * k;
const blend = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y, z) {
  const i = Math.floor(x); const j = Math.floor(y); const k = Math.floor(z);
  const s = (t) => t * t * (3 - 2 * t);
  const u = s(x - i); const v = s(y - j); const w = s(z - k);
  const c = (a, b, d) => hash(i + a, j + b, k + d);
  return mix(
    mix(mix(c(0, 0, 0), c(1, 0, 0), u), mix(c(0, 1, 0), c(1, 1, 0), u), v),
    mix(mix(c(0, 0, 1), c(1, 0, 1), u), mix(c(0, 1, 1), c(1, 1, 1), u), v), w,
  );
}
const cloud = (d, f) => noise(d[0] * f + 7, d[1] * f + 3, d[2] * f + 11) * 0.62
  + noise(d[0] * f * 2.3, d[1] * f * 2.3 + 5, d[2] * f * 2.3) * 0.38;

const NAVY = [20, 32, 74];
const GOLD = [255, 201, 61];
const WHITE = [250, 250, 252];

const SKINS = {
  classic: () => paintBall((f, pent) => (pent ? [27, 34, 74] : WHITE)),

  // cuir tanné et coutures sombres
  retro: () => paintBall((f, pent, d, k) => {
    const g = cloud(d, 9) - 0.5;
    const c = pent ? [116, 68, 36] : [196, 130, 72];
    return c.map((v) => v * (1 + g * 0.34) * (0.86 + 0.14 * k));
  }, [66, 38, 20], 0.05),

  // bitume moucheté, pentagones jaune chantier
  street: () => paintBall((f, pent, d) => {
    if (pent) return GOLD;
    const s = hash(Math.round(d[0] * 90), Math.round(d[1] * 90), Math.round(d[2] * 90));
    const v = 50 + (s > 0.9 ? 46 : s * 16);
    return [v, v + 4, v + 13];
  }, [22, 24, 33], 0.036),

  // houle et écume
  ocean: () => paintBall((f, pent, d) => {
    if (pent) return WHITE;
    const w = Math.sin(d[1] * 13 + Math.sin(d[0] * 5 + d[2] * 4) * 1.5);
    const c = blend([10, 74, 150], [48, 184, 216], w * 0.5 + 0.5);
    return blend(c, WHITE, smooth(0.93, 0.99, w) * 0.85);
  }, [6, 40, 92]),

  // drapeau à damier, pentagones rouges
  damier: () => paintBall((f, pent, d) => {
    if (pent) return [222, 44, 48];
    return Math.sin(d[0] * 9.4) * Math.sin(d[1] * 9.4 + 0.7) * Math.sin(d[2] * 9.4 + 0.4) > 0 ? [28, 30, 40] : WHITE;
  }, [120, 124, 138], 0.026),

  // ballon de plage : fuseaux et calotte
  plage: () => {
    const ax = [0.42, 0.84, 0.342];
    const e1 = [0.894, -0.447, 0];
    const e2 = [ax[1] * e1[2] - ax[2] * e1[1], ax[2] * e1[0] - ax[0] * e1[2], ax[0] * e1[1] - ax[1] * e1[0]];
    const cols = [[255, 90, 79], WHITE, GOLD, WHITE, [44, 176, 206], WHITE];
    return paintBall((f, pent, d) => {
      const h = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2];
      if (Math.abs(h) > 0.955) return [255, 255, 255];
      const a = Math.atan2(d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2], d[0] * e1[0] + d[1] * e1[1]);
      const q = ((a / (Math.PI * 2)) * 6 + 6) % 6;
      const c = cols[Math.floor(q)];
      const s = Math.min(q % 1, 1 - (q % 1)) * Math.sqrt(1 - h * h);
      return s < 0.022 ? blend([206, 208, 218], c, s / 0.022) : c;
    }, [250, 250, 252], 0.0001);
  },

  // lune claire, cratères ; elle luit la nuit
  lune: () => {
    const pits = Array.from({ length: 26 }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / 26;
      const a = i * 2.39996;
      const r = Math.sqrt(1 - y * y);
      return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, r: 0.1 + hash(i, 3, 5) * 0.2 };
    });
    return paintBall((f, pent, d) => {
      let v = 0.82 + (cloud(d, 3.2) - 0.5) * 0.42;
      for (const p of pits) {
        const q = Math.hypot(d[0] - p.x, d[1] - p.y, d[2] - p.z) / p.r;
        if (q < 1.25) v += q < 0.9 ? -0.17 * (1 - q * 0.5) : 0.15 * (1 - Math.abs(q - 1.04) / 0.21);
      }
      return [232 * v, 229 * v, 220 * v, 0.24 * v];
    }, [214, 212, 206], 0.0001);
  },

  // roche noire, fissures en fusion
  lave: () => paintBall((f, pent, d, k) => {
    const g = cloud(d, 6);
    if (pent) return [150 + g * 70, 42 + g * 40, 18, 0.34];
    const crack = smooth(0.055, 0, Math.abs(cloud(d, 4.4) - 0.5)) * smooth(0.2, 0.7, k);
    const base = [44 + g * 26, 30 + g * 16, 34 + g * 14];
    const c = blend(base, [255, 122, 30], crack);
    return [...c, crack * 0.95];
  }, [255, 116, 26, 1], 0.058),

  // panneaux nuit cernés de néon
  neon: () => paintBall((f, pent, d, k) => {
    const rim = smooth(0.62, 0.3, k) * smooth(0.04, 0.2, k);
    const c = pent ? [255, 62, 176] : [40, 220, 255];
    return [...blend(pent ? [34, 18, 52] : [15, 18, 38], c, rim), rim];
  }, [10, 12, 26], 0.05),

  // or brossé
  or: () => paintBall((f, pent, d, k) => {
    const g = cloud([d[0], d[1] * 6, d[2]], 5) - 0.5;
    const c = pent ? [206, 142, 24] : [255, 207, 88];
    return [...c.map((v) => v * (1 + g * 0.16) * (0.9 + 0.1 * k)), 0.16];
  }, [132, 86, 12], 0.04),

  // une étoile d'or au cœur de chaque pentagone
  etoile: () => {
    const fr = Array.from({ length: 12 }, (_, i) => pentFrame(i));
    return paintBall((f, pent, d) => {
      if (!pent) return WHITE;
      const { u, v } = fr[f];
      const x = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
      const y = d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
      const a = Math.abs((((Math.atan2(y, x) / (Math.PI * 0.4)) % 1) + 1.5) % 1 - 0.5) * 2; // 1 = pointe
      const tip = 0.265;
      const pit = 0.115;
      // bord de branche : droite entre la pointe et le creux
      const th = (1 - a) * Math.PI * 0.2;
      const lim = (tip * pit * Math.sin(Math.PI * 0.2)) / (pit * Math.sin(Math.PI * 0.2 - th) + tip * Math.sin(th));
      const r = Math.hypot(x, y);
      return r < lim ? [...GOLD, 0.35] : NAVY;
    });
  },

  // nébuleuse et champ d'étoiles
  galaxie: () => paintBall((f, pent, d) => {
    const n = cloud(d, 2.6);
    const m = cloud([d[1], d[2], d[0]], 3.4);
    let c = blend([14, 12, 44], [98, 40, 168], smooth(0.4, 0.78, n));
    c = blend(c, [40, 170, 220], smooth(0.56, 0.86, m) * 0.75);
    const q = [Math.round(d[0] * 62), Math.round(d[1] * 62), Math.round(d[2] * 62)];
    const s = hash(...q) > 0.985 ? 1 : 0;
    c = blend(c, [255, 255, 255], s);
    return [...c, Math.max(s, 0.42 * smooth(0.42, 0.8, n) + 0.3 * smooth(0.6, 0.9, m))];
  }, [116, 92, 206, 0.35], 0.022),
};

const CACHE = new Map();
export function ballSkin(id) {
  const key = SKINS[id] ? id : 'classic';
  if (!CACHE.has(key)) CACHE.set(key, SKINS[key]());
  return CACHE.get(key);
}

// ------------------------------------------------------------- vignettes ---
function pad(px) {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  return c;
}

const THUMBS = new Map();
export function ballThumb(id, px = 144) {
  const key = `${id}@${px}`;
  if (THUMBS.has(key)) return THUMBS.get(key);
  const skin = ballSkin(id);
  const { width: W, height: H } = skin.canvas;
  const src = skin.canvas.getContext('2d').getImageData(0, 0, W, H).data;
  const lit = skin.emissiveMap ? skin.emissiveMap.image.getContext('2d').getImageData(0, 0, W, H).data : null;
  const out = pad(px);
  const g = out.getContext('2d');
  const img = g.createImageData(px, px);
  const R = px / 2 - 1.5;
  const cy = Math.cos(0.5); const sy = Math.sin(0.5);
  const cx = Math.cos(-0.42); const sx = Math.sin(-0.42);
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const x = (i + 0.5 - px / 2) / R;
      const y = -(j + 0.5 - px / 2) / R;
      const r2 = x * x + y * y;
      const r = Math.sqrt(r2);
      const cover = Math.max(0, Math.min(1, (1 - r) * R + 0.5));
      if (!cover) continue;
      const z = Math.sqrt(Math.max(0, 1 - r2));
      // on fait pivoter la sphère pour une pose vivante
      const y1 = y * cx - z * sx;
      const z1 = y * sx + z * cx;
      const x2 = x * cy + z1 * sy;
      const z2 = -x * sy + z1 * cy;
      const fy = (Math.acos(Math.max(-1, Math.min(1, y1))) / Math.PI) * H - 0.5;
      const u = Math.atan2(z2, -x2) / (Math.PI * 2);
      const fx = (u < 0 ? u + 1 : u) * W - 0.5;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const kx = fx - ix;
      const ky = fy - iy;
      const r0 = Math.max(0, Math.min(H - 1, iy)) * W;
      const r1 = Math.max(0, Math.min(H - 1, iy + 1)) * W;
      const c0 = (ix + W) % W;
      const c1 = (ix + 1) % W;
      const pick = (d, k) => mix(
        mix(d[(r0 + c0) * 4 + k], d[(r0 + c1) * 4 + k], kx),
        mix(d[(r1 + c0) * 4 + k], d[(r1 + c1) * 4 + k], kx), ky,
      );
      const lam = Math.max(0, x * -0.42 + y * 0.66 + z * 0.62);
      const shade = 0.5 + 0.62 * lam;
      const spec = Math.max(0, x * -0.3 + y * 0.5 + z * 0.81) ** 34 * 105;
      const p = (j * px + i) * 4;
      for (let k = 0; k < 3; k++) {
        const base = pick(src, k) * shade * (1 - 0.34 * (1 - z) ** 2) + spec;
        img.data[p + k] = Math.min(255, base + (lit ? pick(lit, k) * 0.75 : 0));
      }
      img.data[p + 3] = cover * 255;
    }
  }
  g.putImageData(img, 0, 0);
  THUMBS.set(key, out);
  return out;
}

// la même lumière que dans le jeu, posée sur une disque bleu nuit
const hue = (h) => [0, 0.667, 0.333].map((o) => Math.max(0, Math.min(1, Math.abs((((h + o) % 1) + 1) % 1 * 6 - 3) - 1)));
const h1 = (x) => { const s = Math.sin(x * 91.17) * 4758.5; return s - Math.floor(s); };
const ns = (x) => { const i = Math.floor(x); const f = x - i; return mix(h1(i), h1(i + 1), f * f * (3 - 2 * f)); };
function glowAt(style, x, age, run, col) {
  const core = Math.exp(-x * x * 26);
  const halo = Math.exp(-x * x * 4.5);
  let c = col;
  let a = core * 1.5 + halo * 0.55;
  if (style === 'pixel') {
    a = (h1(Math.floor(run * 3.2) * 7 + Math.floor(x * 3 + 3)) > 0.42 ? 1.1 : 0) * (Math.abs(x) < 0.86 ? 1 : 0);
    c = blend(col, [1, 1, 1], h1(Math.floor(run * 3.2)) * 0.4);
  } else if (style === 'aurore') {
    const w = Math.sin(run * 0.55) * 0.35;
    a = Math.exp(-((x - w) ** 2) * 7) + 0.7 * Math.exp(-((x + w) ** 2) * 9);
    c = blend([0.18, 1, 0.62], [0.62, 0.3, 1], 0.5 + 0.5 * Math.sin(run * 0.35 + x * 2));
  } else if (style === 'arc') {
    a = smooth(1, 0.82, Math.abs(x)) * 0.95;
    c = hue(0.86 - (x * 0.5 + 0.5) * 0.86);
  } else if (style === 'flamme') {
    const f = ns(run * 1.9 + x * 2) * 0.7 + ns(run * 4.6) * 0.3;
    a = smooth(1, 0.1, Math.abs(x) / (0.35 + f * 0.85)) * 1.25;
    c = blend([1, 0.74, 0.22], [1, 0.16, 0.04], Math.min(1, age * 1.5 + Math.abs(x) * 0.5));
  } else if (style === 'glace') {
    const s = h1(Math.floor(run * 7) + Math.floor(x * 5) * 13) > 0.86 ? 1 : 0;
    a = core * 1.2 + halo * 0.4 + s * halo * 1.6;
    c = blend([0.45, 0.86, 1], [1, 1, 1], Math.min(1, s * 0.7 + core * 0.4));
  } else if (style === 'neon') {
    const d = Math.abs(Math.abs(x) - 0.62);
    a = Math.exp(-d * d * 120) * 1.9 + Math.exp(-d * d * 12) * 0.35;
    c = x < 0 ? [1, 0.22, 0.72] : [0.18, 0.86, 1];
  } else if (style === 'or') {
    const s = h1(Math.floor(run * 9) + Math.floor(x * 6) * 3) > 0.8 ? 1 : 0;
    a = core * 1.4 + halo * 0.5 + s * halo * 1.4;
    c = blend([1, 0.66, 0.14], [1, 0.95, 0.7], s);
  }
  const hot = core * smooth(0.34, 0, age) * 0.8;
  const k = 1 + 1.4 * smooth(0.4, 0, age);
  return { c: blend(c, [1, 0.98, 0.92], hot).map((v) => v * k), a: Math.min(1.5, a) * (1 - age) ** 1.3 };
}
export function trailThumb(id, color = '#9fb8ff', px = 144) {
  const key = `t-${id}-${color}@${px}`;
  if (THUMBS.has(key)) return THUMBS.get(key);
  const out = pad(px);
  const g = out.getContext('2d');
  const img = g.createImageData(px, px);
  const n = parseInt(color.slice(1), 16);
  const col = [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 1.6);
  // un arc de cercle : le ballon sort en haut à droite
  const ox = 1.02; const oy = 1.12; const R = 0.79; const w = 0.17;
  const a0 = Math.PI * 1.03; const a1 = Math.PI * 1.40;
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const X = (i + 0.5) / px; const Y = (j + 0.5) / px;
      const p = (j * px + i) * 4;
      const cover = Math.max(0, Math.min(1, (0.5 - Math.hypot(X - 0.5, Y - 0.5)) * px));
      if (!cover) continue;
      const base = [20, 32, 74];
      const d = Math.hypot(X - ox, Y - oy);
      let a = Math.atan2(Y - oy, X - ox);
      if (a < 0) a += Math.PI * 2;
      const u = (a - a0) / (a1 - a0);
      const age = 1 - u;
      let add = [0, 0, 0];
      if (u > -0.1 && u < 1) {
        const x = (d - R) / (w * (1 - Math.min(1, age) * 0.72));
        if (Math.abs(x) < 1) {
          const q = glowAt(id, x, Math.max(0, Math.min(1, age)), u * 13, col);
          add = q.c.map((v) => v * q.a * 235);
        }
      }
      for (let k = 0; k < 3; k++) img.data[p + k] = Math.min(255, base[k] + add[k]);
      img.data[p + 3] = cover * 255;
    }
  }
  g.putImageData(img, 0, 0);
  const s = px * 0.27;
  g.drawImage(ballThumb('classic', px), px * (ox + Math.cos(a1) * R) - s / 2, px * (oy + Math.sin(a1) * R) - s / 2, s, s);
  THUMBS.set(key, out);
  return out;
}
