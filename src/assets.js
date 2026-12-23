// Toutes les textures sont peintes au chargement : aucune image externe.
import * as THREE from '../vendor/three.module.min.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function toTexture(canvas, { repeat, aniso = 1 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

// rectangle arrondi (canvas.roundRect manque aux Safari un peu anciens)
export function roundRect(g, x, y, w, h, r) {
  const q = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + q, y);
  g.arcTo(x + w, y, x + w, y + h, q);
  g.arcTo(x + w, y + h, x, y + h, q);
  g.arcTo(x, y + h, x, y, q);
  g.arcTo(x, y, x + w, y, q);
  g.closePath();
}

const FONT = "'Fredoka', system-ui, sans-serif";

// ---------------------------------------------------------------- drapeaux --
export function drawFlagBadge(nationId, size = 128) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const r = size / 2;
  g.save();
  g.beginPath();
  g.arc(r, r, r * 0.92, 0, Math.PI * 2);
  g.clip();
  const hBands = (cols, weights = cols.map(() => 1)) => {
    const total = weights.reduce((a, b) => a + b, 0);
    let y = 0;
    cols.forEach((col, i) => {
      const h = (size * weights[i]) / total;
      g.fillStyle = col;
      g.fillRect(0, y, size, h + 1);
      y += h;
    });
  };
  const vBands = (cols, weights = cols.map(() => 1)) => {
    const total = weights.reduce((a, b) => a + b, 0);
    let x = 0;
    cols.forEach((col, i) => {
      const w = (size * weights[i]) / total;
      g.fillStyle = col;
      g.fillRect(x, 0, w + 1, size);
      x += w;
    });
  };
  if (nationId === 'de') {
    hBands(['#2b2b2b', '#dd0000', '#ffce00']);
  } else if (nationId === 'it') {
    vBands(['#009246', '#f4f4f4', '#ce2b37']);
  } else if (nationId === 'es') {
    hBands(['#aa151b', '#f1bf00', '#aa151b'], [1, 2, 1]);
  } else if (nationId === 'fr') {
    vBands(['#0055a4', '#f4f4f4', '#ef4135']);
  } else if (nationId === 'br') {
    g.fillStyle = '#009c3b'; g.fillRect(0, 0, size, size);
    g.fillStyle = '#ffdf00';
    g.beginPath();
    g.moveTo(size / 2, size * 0.13); g.lineTo(size * 0.9, size / 2);
    g.lineTo(size / 2, size * 0.87); g.lineTo(size * 0.1, size / 2);
    g.closePath(); g.fill();
    g.fillStyle = '#002776';
    g.beginPath(); g.arc(size / 2, size / 2, size * 0.17, 0, Math.PI * 2); g.fill();
  } else if (nationId === 'en') {
    g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, size, size);
    g.fillStyle = '#ce1124';
    g.fillRect(size * 0.42, 0, size * 0.16, size);
    g.fillRect(0, size * 0.42, size, size * 0.16);
  } else if (nationId === 'ar') {
    hBands(['#74acdf', '#f4f4f4', '#74acdf']);
    g.fillStyle = '#f6b40e';
    g.beginPath(); g.arc(size / 2, size / 2, size * 0.09, 0, Math.PI * 2); g.fill();
  } else { // pt
    vBands(['#046a38', '#da291c'], [2, 3]);
    g.fillStyle = '#ffe900';
    g.beginPath(); g.arc(size * 0.4, size / 2, size * 0.12, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#da291c';
    g.beginPath(); g.arc(size * 0.4, size / 2, size * 0.06, 0, Math.PI * 2); g.fill();
  }
  // reflet doux en haut, ombre en bas : effet badge bombé
  const grad = g.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, 'rgba(255,255,255,0.35)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.28)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  g.restore();
  // anneau blanc
  g.beginPath();
  g.arc(r, r, r * 0.92, 0, Math.PI * 2);
  g.lineWidth = size * 0.06;
  g.strokeStyle = '#f6f6f6';
  g.stroke();
  return c;
}

export function flagBadgeDataURL(nationId) {
  return drawFlagBadge(nationId, 128).toDataURL();
}

export function flagBadgeTexture(nationId) {
  return toTexture(drawFlagBadge(nationId, 256));
}

// ------------------------------------------------------------------ gazon --
// brins vus de dessus, raccordables sur les quatre bords ; la couleur vient
// du matériau, cette trame ne porte que le relief
export function turfTexture() {
  const s = 256;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(96,96,96)';
  g.fillRect(0, 0, s, s);
  g.lineCap = 'round';
  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const l = 4 + Math.random() * 7;
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
    const v = (60 + (i / 5200) * 130 + Math.random() * 60) | 0;
    g.strokeStyle = `rgba(${v},${v},${v},0.55)`;
    g.lineWidth = 0.8 + Math.random() * 1.1;
    for (const ox of [-s, 0, s]) {
      for (const oy of [-s, 0, s]) {
        if (x + ox < -12 || x + ox > s + 12 || y + oy < -12 || y + oy > s + 12) continue;
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
        g.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

// ----------------------------------------------------------------- bois ---
let WOODGRAIN = null;
export function plankTexture() {
  if (WOODGRAIN) return WOODGRAIN;
  const w = 512;
  const h = 128;
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = '#f6efe6';
  g.fillRect(0, 0, w, h);
  // veines : lignes presque parallèles qui contournent deux nœuds
  const knots = [[150, 42], [372, 88]];
  for (let i = 0; i < 30; i++) {
    const y0 = (i / 30) * h + Math.random() * 3;
    g.strokeStyle = `rgba(92,52,24,${0.10 + Math.random() * 0.26})`;
    g.lineWidth = 0.8 + Math.random() * 2;
    g.beginPath();
    for (let x = 0; x <= w; x += 8) {
      let y = y0 + Math.sin(x * 0.012 + i * 0.4) * 2.2;
      for (const [kx, ky] of knots) {
        const d = (x - kx) / 34;
        y += (y0 >= ky ? 1 : -1) * 13 * Math.exp(-d * d) * Math.exp(-(((y0 - ky) / 26) ** 2));
      }
      g.lineTo(x, y);
    }
    g.stroke();
  }
  for (const [kx, ky] of knots) {
    for (let r = 9; r > 1; r -= 2.6) {
      g.fillStyle = `rgba(82,44,20,${0.2 + (9 - r) * 0.05})`;
      g.beginPath(); g.ellipse(kx, ky, r * 1.5, r, 0, 0, Math.PI * 2); g.fill();
    }
  }
  // clous
  for (const x of [22, w - 22]) {
    for (const y of [30, 98]) {
      g.fillStyle = 'rgba(40,30,40,0.7)';
      g.beginPath(); g.arc(x, y, 4.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.beginPath(); g.arc(x - 1.2, y - 1.4, 1.4, 0, Math.PI * 2); g.fill();
    }
  }
  WOODGRAIN = toTexture(c, { aniso: 4 });
  WOODGRAIN.wrapS = WOODGRAIN.wrapT = THREE.RepeatWrapping;
  WOODGRAIN.userData.shared = true;
  return WOODGRAIN;
}

// ----------------------------------------------------- toits du Parcours ---
export function concreteTexture() {
  const s = 512;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  // dalles sur plots : teintes voisines, joints francs
  const n = 6;
  const q = s / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const v = 118 + ((i * 7 + j * 13) % 5) * 7;
      g.fillStyle = `rgb(${v},${v + 6},${v + 26})`;
      g.fillRect(i * q, j * q, q, q);
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.fillRect(i * q + 3, j * q + 3, q - 6, 4);
    }
  }
  g.strokeStyle = 'rgba(28,34,66,0.75)';
  g.lineWidth = 5;
  for (let i = 0; i <= n; i++) {
    g.beginPath(); g.moveTo(i * q, 0); g.lineTo(i * q, s); g.stroke();
    g.beginPath(); g.moveTo(0, i * q); g.lineTo(s, i * q); g.stroke();
  }
  return toTexture(c, { aniso: 8 });
}

export function helipadTexture() {
  const s = 512;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  g.fillStyle = '#27345f'; g.fillRect(0, 0, s, s);
  g.fillStyle = 'rgba(255,255,255,0.025)';
  for (let i = 0; i < 700; i++) g.fillRect(Math.random() * s, Math.random() * s, 3, 3);
  const m = s / 2;
  g.strokeStyle = '#ffc93d';
  g.lineWidth = 14;
  g.beginPath(); g.arc(m, m, s * 0.40, 0, Math.PI * 2); g.stroke();
  // zone du bonus : le disque plein, bien visible de loin
  g.fillStyle = '#ffc93d';
  g.beginPath(); g.arc(m, m, s * 0.265, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#1b2650';
  g.lineWidth = 34;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(m - 46, m - 66); g.lineTo(m - 46, m + 66);
  g.moveTo(m + 46, m - 66); g.lineTo(m + 46, m + 66);
  g.moveTo(m - 46, m); g.lineTo(m + 46, m);
  g.stroke();
  return toTexture(c, { aniso: 8 });
}

// bâche élastique : toile tendue, sangles croisées
export function trampoTexture() {
  const s = 512;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  const m = s / 2;
  const grad = g.createRadialGradient(m, m, 20, m, m, s * 0.7);
  grad.addColorStop(0, '#5ad2ff');
  grad.addColorStop(1, '#1f6fd6');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  g.strokeStyle = 'rgba(255,255,255,0.22)';
  g.lineWidth = 3;
  for (let i = 0; i <= 16; i++) {
    const p = (i / 16) * s;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, s); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(s, p); g.stroke();
  }
  g.strokeStyle = '#ffffff';
  g.lineWidth = 16;
  g.lineCap = 'round';
  // chevrons : « ça rebondit »
  for (const [k, a] of [[0.34, 1], [0.2, 0.75]]) {
    g.globalAlpha = a;
    g.beginPath();
    g.arc(m, m, s * k, 0, Math.PI * 2);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.strokeStyle = '#0f2f7a';
  g.lineWidth = 22;
  g.strokeRect(11, 11, s - 22, s - 22);
  return toTexture(c, { aniso: 8 });
}

// ----------------------------------------------------------------- ballon --
// Icosaèdre tronqué exact : pour chaque direction, la face touchée en
// premier (12 pentagones, 20 hexagones) et la distance à la couture.
const BW = 512;
const BH = 256;
let FACES = null;
function ballFaces() {
  if (FACES) return FACES;
  const phi = (1 + Math.sqrt(5)) / 2;
  const nrm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const pent = [];
  for (const a of [-1, 1]) for (const b of [-phi, phi]) pent.push([0, a, b], [a, b, 0], [b, 0, a]);
  const hex = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) hex.push([a, b, c]);
  for (const a of [-1 / phi, 1 / phi]) for (const b of [-phi, phi]) hex.push([a, 0, b], [b, a, 0], [0, b, a]);
  const faces = [
    ...pent.map((v) => ({ n: nrm(v), h: 2.32744, pent: true })),
    ...hex.map((v) => ({ n: nrm(v), h: 2.26728, pent: false })),
  ];
  // léger basculement : aucune face pile sur un pôle de la texture
  const ca = Math.cos(0.42);
  const sa = Math.sin(0.42);
  const id = new Uint8Array(BW * BH);
  const edge = new Float32Array(BW * BH);
  const dir = new Float32Array(BW * BH * 3);
  for (let y = 0; y < BH; y++) {
    const th = ((y + 0.5) / BH) * Math.PI;
    for (let x = 0; x < BW; x++) {
      const ph = ((x + 0.5) / BW) * Math.PI * 2;
      const dx = -Math.cos(ph) * Math.sin(th);
      const dy0 = Math.cos(th);
      const dz0 = Math.sin(ph) * Math.sin(th);
      const dy = dy0 * ca - dz0 * sa;
      const dz = dy0 * sa + dz0 * ca;
      let t1 = 9;
      let t2 = 9;
      let best = 0;
      for (let f = 0; f < 32; f++) {
        const { n, h } = faces[f];
        const d = dx * n[0] + dy * n[1] + dz * n[2];
        if (d < 0.5) continue;
        const t = h / d;
        if (t < t1) { t2 = t1; t1 = t; best = f; } else if (t < t2) t2 = t;
      }
      const i = y * BW + x;
      id[i] = best;
      edge[i] = t2 - t1;
      dir[i * 3] = dx; dir[i * 3 + 1] = dy0; dir[i * 3 + 2] = dz0;
    }
  }
  // les normales, ramenées dans le repère (non basculé) de la texture
  const normals = faces.map(({ n }) => [n[0], n[1] * ca + n[2] * sa, -n[1] * sa + n[2] * ca]);
  FACES = { id, edge, dir, normals };
  return FACES;
}

// centre d'un pentagone, et direction de l'une de ses pointes
export function pentFrame(i) {
  const { normals } = ballFaces();
  const n = normals[i];
  let near = null;
  let best = -9;
  for (let j = 0; j < 12; j++) {
    const d = n[0] * normals[j][0] + n[1] * normals[j][1] + n[2] * normals[j][2];
    if (j !== i && d > best) { best = d; near = normals[j]; }
  }
  const u = near.map((x, a) => x - n[a] * best);
  const l = Math.hypot(...u);
  const t = u.map((x) => x / l);
  return { n, u: t, v: [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]] };
}

// paint(face, estPentagone, direction, bord 0→1) → [r, g, b] ou [r, g, b, lueur]
export function paintBall(paint, seam = [58, 64, 92], seamWidth = 0.034) {
  const { id, edge, dir } = ballFaces();
  const c = makeCanvas(BW, BH);
  const g = c.getContext('2d');
  const img = g.createImageData(BW, BH);
  const e = makeCanvas(BW, BH);
  const eg = e.getContext('2d');
  const glow = eg.createImageData(BW, BH);
  let lit = false;
  for (let i = 0; i < id.length; i++) {
    const k = Math.min(1, edge[i] / 0.16);
    const col = paint(id[i], id[i] < 12, [dir[i * 3], dir[i * 3 + 1], dir[i * 3 + 2]], k);
    const s = Math.max(0, Math.min(1, 1 - (edge[i] - seamWidth * 0.45) / (seamWidth * 0.55)));
    // panneaux bombés : à peine plus sombres vers la couture
    const v = seamWidth < 0.001 ? 1 : 0.86 + 0.14 * Math.min(1, k * 1.6);
    for (let j = 0; j < 3; j++) {
      const base = col[j] * v;
      const sj = seam.length > 4 ? seam[4 + j] : seam[j];
      img.data[i * 4 + j] = base + (sj - base) * s;
    }
    img.data[i * 4 + 3] = 255;
    const gl = Math.max(col[3] || 0, (seam[3] || 0) * s);
    if (gl > 0) lit = true;
    for (let j = 0; j < 3; j++) glow.data[i * 4 + j] = (s > 0.4 && seam[3] ? seam[j] : col[j]) * gl;
    glow.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const map = toTexture(c, { aniso: 4 });
  map.wrapS = THREE.RepeatWrapping;
  map.userData.shared = true;
  let emissiveMap = null;
  if (lit) {
    eg.putImageData(glow, 0, 0);
    emissiveMap = toTexture(e);
    emissiveMap.wrapS = THREE.RepeatWrapping;
    emissiveMap.userData.shared = true;
  }
  return { map, emissiveMap, canvas: c };
}

// --------------------------------------------------- particules / numéros --
export function softDotTexture() {
  const s = 64;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.62)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.2)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  return toTexture(c);
}

// ombre de contact douce, partagée par tous les personnages
let BLOB = null;
export function blobTexture() {
  if (BLOB) return BLOB;
  const s = 64;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  grad.addColorStop(0, 'rgba(8,12,34,0.9)');
  grad.addColorStop(0.5, 'rgba(8,12,34,0.42)');
  grad.addColorStop(1, 'rgba(8,12,34,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  BLOB = toTexture(c);
  BLOB.userData.shared = true;
  return BLOB;
}

export function numberTexture(num, color) {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  g.font = `700 104px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(String(num), 64, 70);
  return toTexture(c);
}

// ---------------------------------------------------------------- visages --
// Yeux, sourcils et bouche racontent l'état du joueur. Une texture par humeur
// et par joueur (teint, sourcils), partagée entre les parties.
const FACE_CACHE = new Map();
const MOODS = {
  neutral: { brow: 0, tilt: 0.12, open: 0.92, lid: 0.3, look: 1, mouth: 'smile' },
  focus: { brow: 10, tilt: 0.85, open: 0.7, lid: 0.46, look: 3, mouth: 'flat' },
  joy: { brow: -13, tilt: -0.1, open: 0.8, lid: 0.12, look: -2, mouth: 'open' },
  sad: { brow: 0, tilt: -0.95, open: 0.78, lid: 0.34, look: 6, mouth: 'frown' },
  panic: { brow: -24, tilt: -0.45, open: 1.22, lid: 0, look: 0, mouth: 'gasp' },
  blink: { brow: 2, tilt: 0.12, open: 0, lid: 1, look: 0, mouth: 'smile' },
};
export function faceTexture(mood = 'neutral', browColor = '#2a1c14', skin = 0xd9a06b) {
  const key = `${mood}|${browColor}|${skin}`;
  if (FACE_CACHE.has(key)) return FACE_CACHE.get(key);
  const M = MOODS[mood] || MOODS.neutral;
  const s = 256;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // traits du visage : une version profonde et chaude du teint
  const tone = (k, r = 1) => {
    const q = [(skin >> 16) & 255, (skin >> 8) & 255, skin & 255].map((v) => v * k);
    return `rgb(${Math.min(255, q[0] * r) | 0},${q[1] | 0},${q[2] | 0})`;
  };
  const dark = ((skin >> 16) & 255) < 150;
  const line = tone(dark ? 0.26 : 0.4, 1.15);
  const lash = dark ? '#120a08' : '#2a1712';
  for (const side of [-1, 1]) {
    const x = s / 2 + side * 44;
    const y = 112;
    if (M.open > 0) {
      const h = 27 * M.open;
      const eye = () => { // amande : coin intérieur bas, coin extérieur relevé
        g.beginPath();
        g.moveTo(x - side * 25, y + 6);
        g.bezierCurveTo(x - side * 21, y - h * 1.28, x + side * 17, y - h * 1.36, x + side * 27, y - 3);
        g.bezierCurveTo(x + side * 22, y + h * 0.92, x - side * 13, y + h * 1.02, x - side * 25, y + 6);
        g.closePath();
      };
      g.save();
      eye(); g.clip();
      g.fillStyle = '#fffaf3';
      g.fillRect(x - 40, y - 50, 80, 100);
      const ir = mood === 'panic' ? 10 : 18;
      const ix = x - side * 1.5;
      const iy = y + M.look;
      const iris = g.createRadialGradient(ix, iy + 6, 2, ix, iy, ir);
      iris.addColorStop(0, '#9a6236');
      iris.addColorStop(1, '#3a1f12');
      g.fillStyle = iris;
      g.beginPath(); g.arc(ix, iy, ir, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#0c0706';
      g.beginPath(); g.arc(ix, iy, ir * 0.56, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(ix - 6, iy - 7, 5, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.75;
      g.beginPath(); g.arc(ix + 6, iy + 7, 2.4, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
      // la paupière descend sur l'iris : regard posé, ou plissé
      g.fillStyle = tone(0.86);
      g.beginPath();
      g.moveTo(x - 44, y - 60); g.lineTo(x + 44, y - 60);
      const ly = y - h + h * 2 * M.lid * 0.62;
      g.lineTo(x + 44, ly - side * M.tilt * 9 * 0.5);
      g.lineTo(x - 44, ly + side * M.tilt * 9 * 0.5);
      g.fill();
      g.fillStyle = 'rgba(50,20,20,0.22)';
      g.fillRect(x - 44, ly - 1, 88, 7);
      g.restore();
      // cils : trait plein qui s'épaissit vers l'extérieur
      g.strokeStyle = lash;
      g.lineWidth = 6.5;
      const lt = Math.max(y - h * 0.98, ly);
      g.beginPath();
      g.moveTo(x - side * 25, y + 3);
      g.bezierCurveTo(x - side * 18, lt - 5, x + side * 16, lt - 7, x + side * 30, y - 7);
      g.stroke();
      if (mood === 'joy') { // la joue remonte sous l'œil
        g.strokeStyle = line; g.lineWidth = 3.5; g.globalAlpha = 0.6;
        g.beginPath(); g.moveTo(x - 17, y + h + 5); g.quadraticCurveTo(x, y + h - 2, x + 17, y + h + 5); g.stroke();
        g.globalAlpha = 1;
      }
    } else {
      g.strokeStyle = lash;
      g.lineWidth = 7;
      g.beginPath(); g.moveTo(x - side * 25, y + 6); g.quadraticCurveTo(x, y + 17, x + side * 27, y + 2); g.stroke();
    }
    // sourcil : la hauteur et l'inclinaison portent l'émotion ; plus fin au bout
    const by = 68 + M.brow;
    const inner = by + M.tilt * 13;
    const outer = by - M.tilt * 9 + 5;
    g.fillStyle = browColor;
    g.beginPath();
    g.moveTo(x - side * 25, inner - 6);
    g.quadraticCurveTo(x + side * 6, by - 15, x + side * 31, outer);
    g.quadraticCurveTo(x + side * 6, by - 1, x - side * 24, inner + 7);
    g.quadraticCurveTo(x - side * 29, inner, x - side * 25, inner - 6);
    g.fill();
  }
  const m = s / 2;
  g.strokeStyle = line;
  g.fillStyle = line;
  if (M.mouth === 'open') {
    g.fillStyle = dark ? '#3c0d10' : '#6a1f22';
    g.beginPath();
    g.moveTo(m - 34, 172);
    g.quadraticCurveTo(m, 181, m + 34, 172);
    g.quadraticCurveTo(m + 29, 217, m, 218);
    g.quadraticCurveTo(m - 29, 217, m - 34, 172);
    g.fill();
    g.save(); g.clip();
    g.fillStyle = '#ffffff';
    roundRect(g, m - 28, 167, 56, 15, 7); g.fill();
    g.fillStyle = '#e8756b';
    g.beginPath(); g.ellipse(m, 217, 18, 12, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  } else if (M.mouth === 'gasp') {
    g.fillStyle = dark ? '#3c0d10' : '#6a1f22';
    g.beginPath(); g.ellipse(m, 192, 15, 22, 0, 0, Math.PI * 2); g.fill();
  } else {
    g.lineWidth = 8;
    g.beginPath();
    if (M.mouth === 'frown') { g.moveTo(m - 23, 196); g.quadraticCurveTo(m, 177, m + 23, 196); }
    else if (M.mouth === 'flat') { g.moveTo(m - 18, 186); g.quadraticCurveTo(m + 2, 189, m + 21, 181); }
    else { g.moveTo(m - 27, 179); g.quadraticCurveTo(m + 2, 202, m + 28, 176); }
    g.stroke();
    // lèvre inférieure : un soupçon d'ombre
    g.globalAlpha = 0.28; g.lineWidth = 6;
    g.beginPath(); g.moveTo(m - 11, 204); g.quadraticCurveTo(m, 209, m + 11, 204); g.stroke();
    g.globalAlpha = 1;
  }
  // joues
  g.fillStyle = `rgba(236,84,60,${mood === 'joy' ? 0.3 : 0.15})`;
  for (const side of [-1, 1]) {
    g.beginPath(); g.ellipse(m + side * 70, 158, 20, 13, 0, 0, Math.PI * 2); g.fill();
  }
  const tex = toTexture(c, { aniso: 4 });
  tex.userData.shared = true;
  FACE_CACHE.set(key, tex);
  return tex;
}
