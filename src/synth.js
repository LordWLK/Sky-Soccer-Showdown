// Fabrique de sons : tout est calculé, aucun fichier audio. Ce sont des
// fonctions pures (rien → tableaux d'échantillons), donc vérifiables hors du
// navigateur (tests/sons.mjs). Le mixage et le déclenchement sont dans
// audio.js, qui lance ce fichier en tâche de fond (voir tout en bas).

export const SR = 44100;    // chocs, instruments
export const SR_BED = 24000; // foule, vent, pluie : l'extrême aigu n'y manque pas
const TAU = Math.PI * 2;

// hasard reproductible : le même son partout, et le hasard du jeu reste intact
function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------- outils ------

const track = (sec, sr = SR) => new Float32Array(Math.ceil(sec * sr));

// crête voulue, et fin ramenée en douceur à zéro (`fade`, en secondes ; 0
// pour une boucle, dont la fin doit rejoindre le début)
function finish(out, peak = 0.9, sr = SR, fade = 0.004) {
  const all = Array.isArray(out) ? out : [out];
  let m = 1e-9;
  for (const c of all) for (let i = 0; i < c.length; i++) m = Math.max(m, Math.abs(c[i]));
  const k = peak / m;
  const n = Math.round(fade * sr);
  for (const c of all) {
    for (let i = 0; i < c.length; i++) c[i] *= k;
    for (let i = 0; i < n; i++) c[c.length - 1 - i] *= i / n;
  }
  return out;
}

// un mode propre : sinusoïde qui s'éteint (−60 dB au bout de `decay`)
function ring(out, sr, at, f, amp, decay, phase = 0) {
  if (f > sr * 0.46) return;
  const r = Math.exp(-6.908 / (decay * sr));
  const w = (TAU * f) / sr;
  const c = 2 * r * Math.cos(w);
  const r2 = r * r;
  let y1 = (amp * Math.sin(phase - w)) / r;
  let y2 = (amp * Math.sin(phase - 2 * w)) / r2;
  const n0 = Math.round(at * sr);
  const n1 = Math.min(out.length, n0 + Math.ceil(decay * 1.15 * sr));
  for (let n = n0; n < n1; n++) {
    const y = c * y1 - r2 * y2;
    y2 = y1;
    y1 = y;
    out[n] += y;
  }
}

// un corps grave dont la hauteur retombe : f0 → f1
function sweep(out, sr, at, f0, f1, amp, { glide = 0.04, decay = 0.2, attack = 0.001, drive = 0 } = {}) {
  const n0 = Math.round(at * sr);
  const n = Math.min(out.length - n0, Math.ceil(decay * 1.15 * sr));
  const top = drive ? 1 / Math.tanh(drive) : 1;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    ph += (TAU * (f1 + (f0 - f1) * Math.exp(-t / glide))) / sr;
    const s = drive ? Math.tanh(Math.sin(ph) * drive) * top : Math.sin(ph);
    out[n0 + i] += s * amp * Math.min(1, t / attack) * Math.exp((-6.908 * t) / decay);
  }
}

// filtre à variable d'état : passe-bande (crête à 1), passe-bas, passe-haut
class Filter {
  constructor(sr) { this.sr = sr; this.a = 0; this.b = 0; }
  set(f, q) {
    const g = Math.tan((Math.PI * Math.min(f, this.sr * 0.45)) / this.sr);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
    return this;
  }
  run(x) {
    const v3 = x - this.b;
    const v1 = this.a1 * this.a + this.a2 * v3;
    const v2 = this.b + this.a2 * this.a + this.a3 * v3;
    this.a = 2 * v1 - this.a;
    this.b = 2 * v2 - this.b;
    this.lp = v2;
    this.bp = v1 * this.k;
    this.hp = x - this.k * v1 - v2;
    return this;
  }
}

// souffle filtré, coupure mobile f0 → f1
function hiss(out, sr, rnd, at, { amp = 1, attack = 0.001, decay = 0.1, f0 = 1000, f1 = f0, glide = decay / 3, q = 0.8, mode = 'bp', gate = null } = {}) {
  const n0 = Math.round(at * sr);
  const n = Math.min(out.length - n0, Math.ceil((attack + decay * 1.15) * sr));
  const f = new Filter(sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if ((i & 15) === 0) f.set(f1 + (f0 - f1) * Math.exp(-t / glide), q);
    f.run(rnd() * 2 - 1);
    const env = Math.min(1, t / attack) * Math.exp((-6.908 * Math.max(0, t - attack)) / decay);
    out[n0 + i] += f[mode] * amp * env * (gate ? gate(t) : 1);
  }
}

// variation lente et douce entre 0 et 1, `rate` fois par seconde
function drift(rnd, rate, sec) {
  const v = Float32Array.from({ length: Math.ceil(rate * sec) + 3 }, () => rnd());
  return (t) => {
    const x = t * rate;
    const i = Math.min(v.length - 2, x | 0);
    const f = x - i;
    return v[i] + (v[i + 1] - v[i]) * f * f * (3 - 2 * f);
  };
}

// ajoute `src` filtré en bande dans `dst`
function band(src, dst, sr, f, q, amp) {
  const s = new Filter(sr).set(f, q);
  for (let i = 0; i < src.length; i++) dst[i] += s.run(src[i]).bp * amp;
}

// boucle sans couture : la fin se fond dans le début
function seamless(parts, sec, sr) {
  const n = Math.round(sec * sr);
  return parts.map((p) => {
    const over = p.length - n;
    const out = p.slice(0, n);
    for (let i = 0; i < over; i++) {
      const k = i / over;
      out[i] = p[i] * Math.sqrt(k) + p[n + i] * Math.sqrt(1 - k);
    }
    return out;
  });
}

// -------------------------------------------------------- ballon et métal --

const kickBody = () => {
  const o = track(0.26);
  sweep(o, SR, 0, 215, 70, 0.95, { glide: 0.017, decay: 0.19, attack: 0.0012, drive: 1.7 });
  // la vessie gonflée : le « ponk » d'un ballon de cuir
  ring(o, SR, 0.0008, 238, 0.36, 0.13);
  ring(o, SR, 0.0008, 402, 0.22, 0.085);
  ring(o, SR, 0.0008, 634, 0.11, 0.055);
  return finish(o, 0.92);
};
const kickSnap = () => {
  const o = track(0.12);
  const r = dice(11);
  hiss(o, SR, r, 0, { amp: 1, attack: 0.0006, decay: 0.062, f0: 2600, f1: 950, glide: 0.012, q: 0.7 });
  hiss(o, SR, r, 0, { amp: 0.4, attack: 0.0003, decay: 0.012, f0: 5200, q: 0.7, mode: 'hp' });
  ring(o, SR, 0.0005, 1240, 0.2, 0.035);
  return finish(o, 0.9);
};

// l'air fendu par une frappe puissante
const whoosh = () => {
  const o = track(0.7);
  const r = dice(24);
  const f = new Filter(SR);
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    if ((i & 15) === 0) f.set(320 + 1500 * Math.exp(-(((t - 0.13) / 0.15) ** 2)), 1.3);
    o[i] = f.run(r() * 2 - 1).bp * ease(0, 0.12, t) * Math.exp(-t * 5.2);
  }
  return finish(o, 0.7, SR, 0.2);
};

// le ballon qui retombe sur un toit : plus sec, plus petit
const bounce = () => {
  const o = track(0.2);
  const r = dice(12);
  sweep(o, SR, 0, 190, 92, 0.8, { glide: 0.012, decay: 0.12, drive: 1.2 });
  ring(o, SR, 0.0006, 322, 0.42, 0.09);
  ring(o, SR, 0.0006, 548, 0.24, 0.06);
  ring(o, SR, 0.0006, 861, 0.1, 0.04);
  hiss(o, SR, r, 0, { amp: 0.4, decay: 0.03, f0: 1500, f1: 700, q: 0.7 });
  return finish(o, 0.85);
};

// le filet : un froissement qui descend, haché par les mailles
const net = () => {
  const o = track(0.62);
  const r = dice(13);
  const mesh = drift(r, 64, 0.7);
  const slow = drift(r, 13, 0.7);
  hiss(o, SR, r, 0, {
    amp: 1, attack: 0.022, decay: 0.5, f0: 5600, f1: 1500, glide: 0.13, q: 0.75,
    gate: (t) => 0.25 + 0.55 * mesh(t) + 0.4 * slow(t),
  });
  hiss(o, SR, r, 0.01, { amp: 0.5, attack: 0.01, decay: 0.24, f0: 900, f1: 420, q: 0.8 });
  sweep(o, SR, 0.004, 132, 78, 0.4, { glide: 0.05, decay: 0.2, attack: 0.006 });
  return finish(o, 0.8);
};

// poteau ou barre : un tube creux. Partiels inharmoniques, chacun dédoublé
// d'un cheveu pour le battement du métal
const post = () => {
  const o = track(1.7);
  const r = dice(14);
  const modes = [
    [268, 0.5, 1.5], [447, 0.85, 1.15], [738, 0.8, 0.95], [1103, 0.62, 0.7],
    [1586, 0.42, 0.5], [2130, 0.3, 0.36], [2874, 0.2, 0.24], [3920, 0.12, 0.14], [5210, 0.06, 0.08],
  ];
  for (const [f, a, d] of modes) {
    ring(o, SR, 0, f, a * 0.6, d, r() * TAU);
    ring(o, SR, 0, f * (1.004 + r() * 0.005), a * 0.45, d * 0.9, r() * TAU);
  }
  sweep(o, SR, 0, 180, 84, 1.1, { glide: 0.014, decay: 0.12, drive: 1.4 });
  hiss(o, SR, r, 0, { amp: 0.7, decay: 0.018, f0: 3200, q: 0.6 });
  // le tube n'entre pas en vibration d'un coup
  for (let i = 0; i < 60; i++) o[i] *= i / 60;
  return finish(o, 0.92);
};

// guirlande : un câble tendu qu'on pince, et ses ampoules qui tintent
const cable = () => {
  const o = track(1.15);
  const r = dice(15);
  const n = Math.round(SR / 196);
  const line = Float32Array.from({ length: n }, () => r() * 2 - 1);
  let k = 0;
  let low = 0;
  for (let i = 0; i < o.length; i++) { // corde de Karplus-Strong
    const next = (k + 1) % n;
    low += 0.55 * ((line[k] + line[next]) * 0.5 - low);
    o[i] += line[k] * 0.8;
    line[k] = low * 0.985;
    k = next;
  }
  for (let i = 0; i < 9; i++) {
    ring(o, SR, 0.02 + r() * 0.34, 2600 + r() * 3800, 0.05 + r() * 0.11, 0.1 + r() * 0.22, r() * 6);
  }
  hiss(o, SR, r, 0, { amp: 0.7, decay: 0.03, f0: 2400, f1: 900, q: 0.7 });
  return finish(o, 0.85, SR, 0.4);
};

// drone ou charge de grue : tôle épaisse, et des vis qui vibrent
const thump = () => {
  const o = track(0.5);
  const r = dice(16);
  sweep(o, SR, 0, 176, 66, 1, { glide: 0.02, decay: 0.24, drive: 1.8 });
  for (const [f, a, d] of [[182, 0.4, 0.26], [317, 0.34, 0.2], [521, 0.26, 0.15], [866, 0.16, 0.1], [1420, 0.09, 0.07]]) ring(o, SR, 0, f, a, d, r() * 6);
  hiss(o, SR, r, 0, { amp: 0.6, decay: 0.05, f0: 1400, f1: 500, q: 0.6 });
  hiss(o, SR, r, 0.03, { amp: 0.3, attack: 0.01, decay: 0.26, f0: 3000, f1: 2200, q: 1.2, gate: (t) => (Math.sin(t * TAU * 47) > 0.2 ? 1 : 0.1) });
  return finish(o, 0.9);
};

// parade : les gants, bien pleins
const save = () => {
  const o = track(0.3);
  const r = dice(17);
  hiss(o, SR, r, 0, { amp: 1, attack: 0.001, decay: 0.09, f0: 1150, f1: 480, glide: 0.02, q: 0.6 });
  hiss(o, SR, r, 0.012, { amp: 0.5, attack: 0.001, decay: 0.07, f0: 1700, f1: 800, q: 0.7 });
  sweep(o, SR, 0, 172, 74, 0.95, { glide: 0.02, decay: 0.18, drive: 1.5 });
  return finish(o, 0.9);
};

// planche brisée : une rafale de craquements, puis des éclats qui retombent
const crack = () => {
  const o = track(1.05);
  const r = dice(18);
  const snap = (at, amp, pitch) => {
    for (const [f, a, d] of [[430, 1, 0.05], [905, 0.8, 0.034], [1630, 0.6, 0.024], [2780, 0.4, 0.015]]) {
      ring(o, SR, at, f * pitch * (0.96 + r() * 0.08), a * amp, d, r() * 6);
    }
    hiss(o, SR, r, at, { amp: amp * 0.9, attack: 0.0002, decay: 0.012, f0: 3400, q: 0.6 });
  };
  [[0, 1, 1], [0.017, 0.55, 1.2], [0.031, 0.8, 0.92], [0.058, 0.42, 1.34], [0.092, 0.34, 1.1], [0.14, 0.2, 1.42]].forEach((s) => snap(...s));
  hiss(o, SR, r, 0, { amp: 0.5, attack: 0.004, decay: 0.16, f0: 2700, f1: 1300, q: 0.7, gate: (t) => (r() < 0.7 - t * 2 ? 1 : 0.15) });
  sweep(o, SR, 0, 150, 72, 0.9, { glide: 0.02, decay: 0.16, drive: 1.3 });
  for (let i = 0; i < 6; i++) snap(0.27 + i * 0.09 + r() * 0.07, 0.17 * (1 - i * 0.12), 1.3 + r() * 0.8);
  return finish(o, 0.92);
};

// la chute : un sifflement de dessin animé, l'air, puis un petit « pouf » tout en bas
const fall = () => {
  const o = track(1.75);
  const r = dice(19);
  let ph = 0;
  const len = 1.18;
  const f = new Filter(SR);
  for (let i = 0; i < len * SR; i++) {
    const t = i / SR;
    const u = t / len;
    const hz = 1380 * Math.pow(0.2, u) * (1 + Math.sin(t * TAU * 6.4) * (0.012 + u * 0.028));
    ph += (TAU * hz) / SR;
    const env = Math.min(1, t / 0.03) * Math.pow(1 - u, 0.75);
    if ((i & 15) === 0) f.set(hz, 5);
    f.run(r() * 2 - 1);
    o[i] += (Math.sin(ph) * 0.5 + Math.sin(ph * 2) * 0.07 + f.bp * 0.55) * env;
  }
  hiss(o, SR, r, 0, { amp: 0.32, attack: 0.5, decay: 0.8, f0: 500, f1: 1300, glide: 0.4, q: 0.8 });
  sweep(o, SR, 1.26, 120, 58, 0.34, { glide: 0.03, decay: 0.24 });
  hiss(o, SR, r, 1.26, { amp: 0.26, attack: 0.012, decay: 0.32, f0: 700, f1: 300, q: 0.6 });
  return finish(o, 0.7);
};

// bâche : le ressort qui oscille, puis l'air de l'envol
const boing = () => {
  const o = track(0.95);
  const r = dice(20);
  let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    const hz = 205 * (1 + 0.5 * Math.exp(-4.6 * t) * Math.sin(TAU * 10.5 * t - 0.6) + 0.25 * t);
    ph += (TAU * hz) / SR;
    const env = Math.min(1, t / 0.004) * Math.exp(-5.4 * t);
    o[i] += (Math.sin(ph) + 0.42 * Math.sin(ph * 2) + 0.2 * Math.sin(ph * 3) + 0.08 * Math.sin(ph * 5)) * env * 0.7;
  }
  sweep(o, SR, 0, 150, 70, 0.8, { glide: 0.02, decay: 0.14, drive: 1.3 });
  hiss(o, SR, r, 0.02, { amp: 0.6, attack: 0.16, decay: 0.5, f0: 500, f1: 2800, glide: 0.2, q: 1 });
  return finish(o, 0.85, SR, 0.35);
};

// feu d'artifice au loin : la bombe, puis le crépitement
const boom = () => {
  const o = track(1.5);
  const r = dice(21);
  sweep(o, SR, 0, 98, 38, 1, { glide: 0.05, decay: 0.5, attack: 0.004, drive: 1.5 });
  hiss(o, SR, r, 0, { amp: 0.8, attack: 0.002, decay: 0.32, f0: 900, f1: 260, q: 0.6 });
  for (let i = 0; i < 70; i++) {
    const t = 0.16 + Math.pow(r(), 0.8) * 1.05;
    hiss(o, SR, r, t, { amp: 0.3 * (1.35 - t) * (0.4 + r()), attack: 0.0002, decay: 0.012 + r() * 0.02, f0: 2400 + r() * 3600, q: 0.8 });
  }
  return finish(o, 0.85);
};

// ------------------------------------------------------- arbitre et boutons --

// sifflet à bille : deux tons voisins que la bille fait trembler
const whistle = () => {
  const o = track(0.86);
  const r = dice(22);
  const breath = new Filter(SR).set(2600, 1.6);
  const blow = (at, dur) => {
    let p1 = 0;
    let p2 = 0;
    const n0 = Math.round(at * SR);
    for (let i = 0; i < dur * SR; i++) {
      const t = i / SR;
      const pea = Math.sin(TAU * 36 * t + Math.sin(t * 21) * 0.7);
      const up = 1 - 0.09 * Math.exp(-t / 0.014);
      p1 += (TAU * (2370 + pea * 68) * up) / SR;
      p2 += (TAU * (2536 + pea * 84) * up) / SR;
      const env = Math.min(1, t / 0.012) * Math.min(1, (dur - t) / 0.05);
      breath.run(r() * 2 - 1);
      const tone = Math.sin(p1) * 0.6 + Math.sin(p2) * 0.42 + Math.sin(p1 * 2) * 0.09 + Math.sin(p1 + p2) * 0.06;
      o[n0 + i] += (tone * (0.68 + 0.32 * pea) + breath.bp * 0.34) * env;
    }
  };
  blow(0, 0.13);
  blow(0.2, 0.5);
  return finish(o, 0.8);
};

const click = () => {
  const o = track(0.07);
  const r = dice(23);
  sweep(o, SR, 0, 980, 610, 0.8, { glide: 0.006, decay: 0.035, attack: 0.0008 });
  ring(o, SR, 0, 1830, 0.22, 0.016);
  hiss(o, SR, r, 0, { amp: 0.18, decay: 0.006, f0: 3000, q: 0.7 });
  return finish(o, 0.7);
};
// la mire passe au doré : un tic de verre
const tick = () => {
  const o = track(0.09);
  ring(o, SR, 0, 1976, 0.8, 0.045);
  ring(o, SR, 0, 2960, 0.35, 0.03);
  ring(o, SR, 0, 5270, 0.16, 0.014);
  return finish(o, 0.6);
};

// ------------------------------------------------------------ les tribunes --

const VOWELS = {
  a: [[740, 1, 5], [1180, 0.62, 7], [2620, 0.2, 9]],
  o: [[465, 1, 5], [850, 0.6, 6], [2480, 0.1, 9]],
  e: [[520, 1, 5], [1780, 0.42, 8], [2560, 0.24, 9]],
};

// des voix : dents de scie dont la hauteur suit une courbe, versées dans des
// voyelles (formants) et réparties de gauche à droite.
// Une voix : { at, dur, f: (u) => Hz, env: (u) => 0..1, amp, pan, vowel }
function people(L, R, sr, voices, amp) {
  const pools = {};
  for (const v of voices) {
    const pool = pools[v.vowel] ||= [new Float32Array(L.length), new Float32Array(L.length)];
    const n0 = Math.round(v.at * sr);
    const n = Math.min(L.length - n0, Math.round(v.dur * sr));
    const gl = Math.cos((v.pan * 0.5 + 0.5) * Math.PI * 0.5) * v.amp;
    const gr = Math.sin((v.pan * 0.5 + 0.5) * Math.PI * 0.5) * v.amp;
    let ph = 0;
    let step = 0;
    let env = 0;
    let slope = 0;
    for (let i = 0; i < n; i++) {
      if ((i & 63) === 0) { // courbes calculées 375 fois par seconde
        const u = i / n;
        step = v.f(u) / sr;
        const to = v.env(Math.min(1, (i + 64) / n));
        if (i === 0) env = v.env(0);
        slope = (to - env) / 64;
      }
      env += slope;
      ph += step;
      if (ph >= 1) ph -= 1;
      const s = (ph * 2 - 1) * env;
      pool[0][n0 + i] += s * gl;
      pool[1][n0 + i] += s * gr;
    }
  }
  for (const [name, [l, r]] of Object.entries(pools)) {
    for (const [f, a, q] of VOWELS[name]) {
      band(l, L, sr, f, q, a * amp);
      band(r, R, sr, f * 1.02, q, a * amp);
    }
  }
}
// la masse : un souffle coloré par les mêmes formants
function mass(out, sr, rnd, bands, env, amp) {
  const f = bands.map(([hz, , q]) => new Filter(sr).set(hz, q));
  for (let i = 0; i < out.length; i++) {
    const x = rnd() * 2 - 1;
    let s = 0;
    for (let k = 0; k < f.length; k++) s += f[k].run(x).bp * bands[k][1];
    out[i] += s * amp * env(i / sr);
  }
}
// des mains : quelques claquements calculés, semés au hasard
function claps(L, R, sr, rnd, count, when, amp) {
  const kinds = Array.from({ length: 7 }, () => {
    const o = track(0.03, sr);
    hiss(o, sr, rnd, 0, { amp: 1, attack: 0.0004, decay: 0.014 + rnd() * 0.014, f0: 950 + rnd() * 1300, q: 1.1 + rnd() });
    return o;
  });
  for (let i = 0; i < count; i++) {
    const k = kinds[(rnd() * kinds.length) | 0];
    const n0 = Math.round(when(rnd) * sr);
    const a = amp * (0.3 + rnd() * 0.7);
    const pan = rnd();
    for (let j = 0; j < k.length && n0 + j < L.length; j++) {
      L[n0 + j] += k[j] * a * (1 - pan * 0.8);
      R[n0 + j] += k[j] * a * (0.2 + pan * 0.8);
    }
  }
}
// un sifflement de supporter : fsiou-fsiii
function wolf(L, R, sr, at, dur, amp, pan, hi) {
  let ph = 0;
  const n0 = Math.round(at * sr);
  for (let i = 0; i < dur * sr && n0 + i < L.length; i++) {
    const u = i / (dur * sr);
    const hz = hi * (0.62 + 0.42 * Math.sin(Math.min(1, u * 1.35) * Math.PI * 0.82));
    ph += (TAU * hz) / sr;
    const s = Math.sin(ph) * amp * Math.sin(Math.PI * Math.pow(u, 0.7));
    L[n0 + i] += s * (0.5 - pan * 0.4);
    R[n0 + i] += s * (0.5 + pan * 0.4);
  }
}

const ease = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

// clameur : la masse monte d'un coup, des voix en jaillissent, puis les mains
function roar(seed) {
  const sr = SR_BED;
  const sec = 3.7;
  const r = dice(seed);
  const L = track(sec, sr);
  const R = track(sec, sr);
  const wave = drift(r, 5, sec + 1);
  const env = (t) => ease(0, 0.16, t) * (1 - 0.35 * ease(0.5, 1.5, t)) * (1 - ease(1.3, sec, t)) * (0.78 + 0.34 * wave(t));
  const col = [[430, 0.5, 1.1], [760, 1, 1.4], [1180, 0.75, 1.6], [1900, 0.3, 1.4], [2700, 0.22, 1.6]];
  mass(L, sr, r, col, env, 0.9);
  mass(R, sr, r, col, env, 0.9);
  people(L, R, sr, Array.from({ length: 30 }, (_, i) => {
    const base = 170 + r() * 230;
    const top = 1.12 + r() * 0.22;
    const wob = 4 + r() * 3;
    const ph = r() * 6;
    return {
      at: r() * r() * 0.5, dur: 0.9 + r() * 1.7, amp: 0.4 + r() * 0.6, pan: r() * 2 - 1,
      vowel: i % 5 === 0 ? 'e' : i % 3 === 0 ? 'o' : 'a',
      f: (u) => base * (1 + (top - 1) * ease(0, 0.18, u) - 0.36 * ease(0.45, 1, u)) * (1 + 0.012 * Math.sin(u * wob * 14 + ph)),
      env: (u) => ease(0, 0.08, u) * (1 - ease(0.45, 1, u)),
    };
  }), 0.62);
  for (let i = 0; i < 4; i++) wolf(L, R, sr, 0.35 + r() * 1.5, 0.35 + r() * 0.3, 0.12 + r() * 0.1, r() * 2 - 1, 2300 + r() * 700);
  claps(L, R, sr, r, 210, (q) => 0.35 + Math.pow(q(), 1.15) * 3, 0.5);
  return finish([L, R], 0.9, sr);
}

// « ohhh » : la même tribune, déçue, qui glisse vers le bas
const ohh = () => {
  const sr = SR_BED;
  const sec = 1.75;
  const r = dice(31);
  const L = track(sec, sr);
  const R = track(sec, sr);
  const env = (t) => ease(0, 0.14, t) * (1 - ease(0.4, sec, t));
  const col = [[440, 1, 1.8], [820, 0.6, 2], [1500, 0.12, 1.4]];
  mass(L, sr, r, col, env, 0.5);
  mass(R, sr, r, col, env, 0.5);
  people(L, R, sr, Array.from({ length: 34 }, () => {
    const base = 135 + r() * r() * 230;
    const down = 0.3 + r() * 0.14;
    return {
      at: r() * 0.13, dur: 1.05 + r() * 0.5, amp: 0.4 + r() * 0.6, pan: r() * 2 - 1, vowel: 'o',
      f: (u) => base * (1.05 - down * ease(0.12, 0.95, u)),
      env: (u) => ease(0, 0.1, u) * (1 - ease(0.35, 1, u)),
    };
  }), 0.95);
  return finish([L, R], 0.85, sr);
};

// rumeur : dix secondes de conversations, sans couture
const crowd = () => {
  const sr = SR_BED;
  const sec = 10;
  const len = sec + 1.2;
  const r = dice(32);
  const L = track(len, sr);
  const R = track(len, sr);
  const col = [[260, 0.8, 0.9], [480, 1, 1.1], [820, 0.55, 1.3], [1300, 0.22, 1.4], [2400, 0.07, 1.3]];
  for (const out of [L, R]) {
    const breath = drift(r, 1.3, len + 1);
    mass(out, sr, r, col, (t) => 0.7 + 0.5 * breath(t), 0.42);
  }
  const talk = [];
  for (let k = 0; k < 26; k++) {
    const base = 98 + r() * 150;
    const pan = r() * 2 - 1;
    const loud = 0.25 + r() * 0.6;
    for (let t = r() * 0.5; t < len - 0.3;) { // syllabe après syllabe, avec des silences
      const dur = 0.11 + r() * 0.17;
      const from = base * (0.94 + r() * 0.24);
      const to = from * (0.86 + r() * 0.2);
      if (r() < 0.72) {
        talk.push({
          at: t, dur, amp: loud * (0.5 + r() * 0.5), pan, vowel: 'aoe'[(r() * 3) | 0],
          f: (u) => from + (to - from) * u,
          env: (u) => Math.sin(Math.PI * Math.min(1, u * 1.02)),
        });
      } else t += r() * 0.7;
      t += dur * (0.95 + r() * 0.35);
    }
  }
  people(L, R, sr, talk, 1.1);
  for (let i = 0; i < 3; i++) wolf(L, R, sr, 1 + r() * 8, 0.4 + r() * 0.2, 0.05, r() * 2 - 1, 2100 + r() * 700);
  claps(L, R, sr, r, 46, (q) => q() * (len - 0.1), 0.22);
  return finish(seamless([L, R], sec, sr), 0.8, sr, 0);
};

// « oh-oh-oh » : deux mesures chantées par les tribunes, calées sur la
// musique (mêmes tempo et tonalité). [pas, durée en pas, note midi]
export const BPM = 100;
const SONG = [[0, 4, 57], [4, 4, 60], [8, 3, 62], [11, 3, 60], [14, 2, 62], [16, 6, 64], [22, 4, 62], [26, 6, 60]];
const sing = () => {
  const sr = SR_BED;
  const step = 60 / BPM / 4;
  const sec = 32 * step + 0.4;
  const r = dice(35);
  const L = track(sec, sr);
  const R = track(sec, sr);
  const voices = [];
  for (let k = 0; k < 28; k++) {
    const pan = r() * 2 - 1;
    const loud = 0.4 + r() * 0.6;
    const late = 0.03 + r() * 0.07; // personne ne part tout à fait ensemble
    const cents = (r() - 0.5) * 50;
    const octave = k % 5 === 0 ? 12 : 0;
    const vowel = k % 4 === 0 ? 'a' : 'o';
    for (const [s, d, m] of SONG) {
      const hz = 440 * 2 ** ((m + octave - 69 + (cents + (r() - 0.5) * 30) / 100) / 12);
      const wob = 4.6 + r() * 1.4;
      const ph = r() * 6;
      const dur = d * step * (0.94 + r() * 0.1);
      voices.push({
        at: s * step + late + r() * 0.02, dur, amp: loud, pan, vowel,
        f: (u) => hz * (1 - 0.045 * Math.exp((-u * dur) / 0.05)) * (1 + 0.008 * Math.sin(u * dur * TAU * wob + ph)),
        env: (u) => ease(0, 0.05 / dur, u) * (1 - ease(0.72, 1, u)) * (1 - 0.25 * u),
      });
    }
  }
  const breath = drift(r, 6, sec + 1);
  const col = [[440, 1, 1.6], [860, 0.6, 1.8], [1500, 0.14, 1.4]];
  for (const out of [L, R]) mass(out, sr, r, col, (t) => ease(0, 0.12, t) * (1 - ease(sec - 0.6, sec - 0.1, t)) * (0.7 + 0.5 * breath(t)), 0.3);
  people(L, R, sr, voices, 1);
  return finish([L, R], 0.85, sr, 0.1);
};

// ------------------------------------------------------------------ météo --

// vent entre les tours : deux sifflements graves qui dérivent
const wind = () => {
  const sr = SR_BED;
  const sec = 9;
  const len = sec + 1.4;
  const r = dice(41);
  return finish(seamless([0, 1].map(() => {
    const o = track(len, sr);
    const gust = drift(r, 0.7, len + 1);
    const a = drift(r, 0.5, len + 1);
    const b = drift(r, 0.8, len + 1);
    const f1 = new Filter(sr);
    const f2 = new Filter(sr);
    const f3 = new Filter(sr).set(160, 0.7);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      if ((i & 63) === 0) { f1.set(240 + a(t) * 260, 2.2); f2.set(560 + b(t) * 620, 6); }
      const x = r() * 2 - 1;
      const g = 0.35 + gust(t) * 0.9;
      o[i] = (f1.run(x).bp * 1 + f2.run(x).bp * 0.42 * g + f3.run(x).lp * 0.5) * g;
    }
    return o;
  }), sec, sr), 0.8, sr, 0);
};

// pluie : un voile, et des gouttes une à une
const rain = () => {
  const sr = SR_BED;
  const sec = 7;
  const len = sec + 1;
  const r = dice(42);
  const L = track(len, sr);
  const R = track(len, sr);
  for (const o of [L, R]) {
    const f = new Filter(sr).set(3400, 0.6);
    const g = new Filter(sr).set(900, 0.7);
    for (let i = 0; i < o.length; i++) {
      const x = r() * 2 - 1;
      o[i] = f.run(x).hp * 0.16 + g.run(x).bp * 0.05;
    }
  }
  for (let i = 0; i < 620; i++) {
    const at = r() * (len - 0.1);
    const f = r() < 0.25 ? 800 + r() * 1100 : 2000 + r() * 5200;
    const a = 0.08 + r() * r() * 0.5;
    const pan = r();
    ring(L, sr, at, f, a * (1 - pan), 0.012 + r() * 0.03, r() * 6);
    ring(R, sr, at, f, a * pan, 0.012 + r() * 0.03, r() * 6);
  }
  return finish(seamless([L, R], sec, sr), 0.7, sr, 0);
};

// --------------------------------------------------------------- espace -----

// l'écho de la ville : quelques façades, puis une traîne qui s'assombrit
const space = () => {
  const sr = SR;
  const sec = 2.1;
  const r = dice(51);
  const taps = [[0.019, 0.5], [0.031, -0.42], [0.053, 0.36], [0.083, -0.3], [0.127, 0.32], [0.181, 0.2], [0.262, -0.16]];
  return finish([0, 1].map((side) => {
    const o = track(sec, sr);
    const f = new Filter(sr);
    const hp = new Filter(sr).set(190, 0.7);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      if ((i & 63) === 0) f.set(900 + 8200 * Math.exp(-t * 3.4), 0.6);
      const x = f.run(r() * 2 - 1).lp;
      o[i] = hp.run(x).hp * Math.exp(-t * 4.3) * ease(0, 0.03, t) * 0.5;
    }
    for (const [t, a] of taps) {
      const n0 = Math.round((t + side * 0.0037 * (1 + t * 9)) * sr);
      for (let k = 0; k < 40; k++) o[n0 + k] += a * Math.exp(-k / 7) * 1.6;
    }
    return o;
  }), 0.5, sr);
};

// ------------------------------------------------------------- instruments --
// une seule note calculée par instrument, jouée plus ou moins vite

// kalimba (do 5)
const pluck = () => {
  const o = track(1.7);
  const r = dice(61);
  ring(o, SR, 0, 523.25, 1, 1.5);
  ring(o, SR, 0, 1046.9, 0.16, 0.6);
  ring(o, SR, 0, 2842, 0.2, 0.11);
  ring(o, SR, 0, 4690, 0.07, 0.05);
  hiss(o, SR, r, 0, { amp: 0.14, decay: 0.02, f0: 1100, q: 0.8 });
  for (let i = 0; i < 50; i++) o[i] *= i / 50;
  return finish(o, 0.8);
};
// marimba (do 5)
const mallet = () => {
  const o = track(1);
  const r = dice(62);
  ring(o, SR, 0, 523.25, 1, 0.85);
  ring(o, SR, 0, 525.1, 0.3, 0.7);
  ring(o, SR, 0, 2056, 0.24, 0.17);
  ring(o, SR, 0, 5010, 0.07, 0.05);
  hiss(o, SR, r, 0, { amp: 0.16, decay: 0.016, f0: 1500, q: 0.7 });
  for (let i = 0; i < 40; i++) o[i] *= i / 40;
  return finish(o, 0.8);
};
// carillon (do 6)
const bell = () => {
  const o = track(2.1);
  const f = 1046.5;
  for (const [m, a, d] of [[1, 1, 1.9], [1.0028, 0.4, 1.7], [2.756, 0.3, 0.75], [5.404, 0.14, 0.3], [8.93, 0.06, 0.12]]) ring(o, SR, 0, f * m, a, d);
  for (let i = 0; i < 30; i++) o[i] *= i / 30;
  return finish(o, 0.75);
};
// cuivres (do 4) : les harmoniques aigus s'ouvrent après l'attaque
const brass = () => {
  const o = track(1.7);
  const f0 = 261.63;
  for (const [cents, amp] of [[-5, 1], [4, 0.5]]) { // inégales, sinon elles s'annulent en battant
    let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / SR;
      const vib = 1 + 0.0045 * ease(0.25, 0.6, t) * Math.sin(TAU * 5.3 * t);
      ph += (TAU * f0 * Math.pow(2, cents / 1200) * vib * (1 - 0.018 * Math.exp(-t / 0.02))) / SR;
      const open = (0.35 + 0.65 * Math.exp(-t * 1.6)) * ease(0, 0.05, t);
      let s = 0;
      for (let k = 1; k <= 11; k++) s += (Math.sin(ph * k) / k) * Math.pow(open, (k - 1) * 0.32);
      o[i] += s * amp * ease(0, 0.022, t) * Math.exp(-t * 1.5) * (1 - ease(1.3, 1.7, t));
    }
  }
  return finish(o, 0.8);
};
// nappe (do 4), large et feutrée
const pad = () => {
  const sr = SR_BED;
  const sec = 4.6;
  const f0 = 261.63;
  const r = dice(63);
  return finish([0, 1].map(() => {
    const o = track(sec, sr);
    const saws = [-9, -4, 3, 8].map((c) => ({ step: (f0 * Math.pow(2, (c + r() * 2) / 1200)) / sr, ph: r() }));
    const f = new Filter(sr);
    const g = new Filter(sr);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr;
      if ((i & 63) === 0) { const c = 620 + 520 * Math.sin((Math.PI * t) / sec); f.set(c, 0.6); g.set(c * 1.3, 0.7); }
      let s = 0;
      for (const w of saws) { w.ph += w.step; if (w.ph >= 1) w.ph -= 1; s += w.ph * 2 - 1; }
      o[i] = g.run(f.run(s).lp).lp * ease(0, 0.7, t) * (1 - ease(2.7, sec, t));
    }
    return o;
  }), 0.7, sr);
};
// basse (do 2), riche en harmoniques : un téléphone ne rend pas le grave
const bass = () => {
  const o = track(1.3);
  let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / SR;
    ph += (TAU * 65.41) / SR;
    const bright = Math.exp(-t * 7);
    const s = Math.sin(ph) + Math.sin(ph * 2) * (0.42 + 0.3 * bright) + Math.sin(ph * 3) * (0.16 + 0.34 * bright) + Math.sin(ph * 4) * 0.24 * bright + Math.sin(ph * 6) * 0.1 * bright;
    o[i] = Math.tanh(s * 0.9) * ease(0, 0.006, t) * Math.exp(-t * 2.6) * (1 - ease(1, 1.3, t));
  }
  return finish(o, 0.8);
};
const drum = () => { // grosse caisse douce
  const o = track(0.3);
  sweep(o, SR, 0, 138, 50, 1, { glide: 0.022, decay: 0.24, attack: 0.0015, drive: 1.3 });
  hiss(o, SR, dice(64), 0, { amp: 0.12, decay: 0.008, f0: 2200, q: 0.7 });
  return finish(o, 0.85);
};
const rim = () => {
  const o = track(0.12);
  const r = dice(65);
  ring(o, SR, 0, 1690, 0.7, 0.045);
  ring(o, SR, 0, 2510, 0.4, 0.03);
  ring(o, SR, 0, 820, 0.4, 0.05);
  hiss(o, SR, r, 0, { amp: 0.5, decay: 0.05, f0: 2300, q: 0.8 });
  return finish(o, 0.6);
};
const shaker = () => {
  const o = track(0.12);
  hiss(o, SR, dice(66), 0, { amp: 1, attack: 0.022, decay: 0.07, f0: 7200, q: 1.1 });
  return finish(o, 0.5);
};
const hat = () => {
  const o = track(0.09);
  hiss(o, SR, dice(67), 0, { amp: 1, attack: 0.0008, decay: 0.045, f0: 8600, q: 0.7, mode: 'hp' });
  return finish(o, 0.5);
};
// tambour et mains des supporters
const tom = () => {
  const o = track(0.7);
  const r = dice(68);
  sweep(o, SR, 0, 128, 82, 1, { glide: 0.04, decay: 0.55, attack: 0.002, drive: 1.2 });
  ring(o, SR, 0, 171, 0.3, 0.3);
  hiss(o, SR, r, 0, { amp: 0.4, decay: 0.05, f0: 900, f1: 400, q: 0.7 });
  return finish(o, 0.85);
};
const hands = () => {
  const sr = SR_BED;
  const L = track(0.26, sr);
  const R = track(0.26, sr);
  const r = dice(69);
  claps(L, R, sr, r, 34, (q) => 0.028 + (q() + q() + q() - 1.5) * 0.019, 0.8);
  return finish([L, R], 0.8, sr);
};
// montée de cymbale, pour les victoires
const swell = () => {
  const o = track(1.6);
  const r = dice(70);
  hiss(o, SR, r, 0, { amp: 0.7, attack: 0.02, decay: 1.4, f0: 7400, f1: 5200, glide: 0.5, q: 0.5, mode: 'hp' });
  for (const f of [3170, 4390, 5630, 7110, 8820]) ring(o, SR, 0, f * (0.99 + r() * 0.02), 0.05, 0.9, r() * 6);
  return finish(o, 0.5);
};

// recettes, dans l'ordre où elles seront préparées : d'abord ce qui sert tout
// de suite. `sr` : taux du tableau rendu ; un couple de tableaux = stéréo.
export const RECIPES = {
  click: { make: click }, tick: { make: tick }, kickBody: { make: kickBody }, kickSnap: { make: kickSnap },
  whistle: { make: whistle }, net: { make: net }, whoosh: { make: whoosh }, space: { make: space },
  pluck: { make: pluck }, bass: { make: bass }, pad: { make: pad, sr: SR_BED }, mallet: { make: mallet }, bell: { make: bell },
  drum: { make: drum }, rim: { make: rim }, shaker: { make: shaker }, hat: { make: hat },
  crowd: { make: crowd, sr: SR_BED }, cheer1: { make: () => roar(33), sr: SR_BED }, ohh: { make: ohh, sr: SR_BED },
  post: { make: post }, crack: { make: crack }, fall: { make: fall }, save: { make: save }, brass: { make: brass },
  bounce: { make: bounce }, thump: { make: thump }, cable: { make: cable }, boing: { make: boing },
  wind: { make: wind, sr: SR_BED }, rain: { make: rain, sr: SR_BED }, cheer2: { make: () => roar(34), sr: SR_BED },
  boom: { make: boom }, swell: { make: swell }, tom: { make: tom }, hands: { make: hands, sr: SR_BED },
  sing: { make: sing, sr: SR_BED },
};

// { name, chans, sr } : un son prêt à devenir un AudioBuffer
export function render(name) {
  const { make, sr = SR } = RECIPES[name];
  const out = make();
  return { name, sr, chans: Array.isArray(out) ? out : [out] };
}

// lancé en tâche de fond, le fichier calcule tout et poste chaque son
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  for (const name of Object.keys(RECIPES)) {
    const sound = render(name);
    postMessage(sound, sound.chans.map((c) => c.buffer));
  }
  close();
}
