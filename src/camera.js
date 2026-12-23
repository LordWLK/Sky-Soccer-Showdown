// La caméra : des plans pensés pour le téléphone tenu droit, et des raccords
// qui gardent l'élan du mouvement précédent. Le jeu décrit le plan voulu à
// chaque image ; ici on ne fait que passer de l'un à l'autre.
import * as THREE from '../vendor/three.module.min.js';

export const DEG = Math.PI / 180;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const smoother = (u) => u * u * u * (u * (u * 6 - 15) + 10);
const mix = (a, b, k) => a + (b - a) * k;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// moins d'animations demandées par l'appareil : ni secousse, ni roulis,
// ni caméra qui file derrière le ballon
const calmQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
export const calm = () => !!(calmQuery && calmQuery.matches);

// cap (0 = plein −z, positif vers +x) et site d'un point vu de `from`
export function aimAt(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  return { yaw: Math.atan2(dx, -dz), pitch: Math.atan2(to.y - from.y, Math.hypot(dx, dz)) };
}

// Cadrage vertical : l'ouverture et l'inclinaison qui posent un site `a` à
// `lm` du bas de l'écran et un site `b` à `hm` du haut. Bornée : si tout ne
// tient pas, c'est le point bas qui garde sa place.
export function frame(a, b, lm, hm, minFov, maxFov) {
  if (a > b) [a, b] = [b, a];
  const centre = (h) => a + Math.atan((1 - 2 * lm) * Math.tan(h));
  let lo = (minFov / 2) * DEG;
  let hi = (maxFov / 2) * DEG;
  for (let i = 0; i < 16; i++) {
    const h = (lo + hi) / 2;
    if (Math.tan(b - centre(h)) / Math.tan(h) > 1 - 2 * hm) lo = h; else hi = h;
  }
  const h = (lo + hi) / 2;
  return { fov: (2 * h) / DEG, pitch: centre(h) };
}

// ouverture verticale nécessaire pour voir ±half à cette distance
export function fitWidth(half, dist, aspect, lo = 30, hi = 70) {
  return clamp((2 * Math.atan(half / Math.max(0.1, dist) / aspect)) / DEG, lo, hi);
}

const state = () => ({ pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 0, roll: 0 });
const copy = (a, b) => {
  a.pos.copy(b.pos);
  a.yaw = b.yaw; a.pitch = b.pitch; a.fov = b.fov; a.roll = b.roll;
};

export function createDirector(camera) {
  const cur = state();
  cur.pos.set(0, 1.6, 12.4);
  cur.fov = 44;
  const vel = state();
  const from = state();
  const kick = state();
  const next = state();
  const TAU = 0.17; // durée de l'élan conservé au raccord
  let id = null;
  let T = 0;
  let dur = 0;
  let shake = 0;
  let punch = 0;
  let clock = 0;
  let steady = false;

  return {
    cur,
    get shot() { return id; },
    // secousse d'impact et coup de zoom, amortis tout seuls
    shake(a) { shake = Math.min(0.6, shake + a); },
    punch(a) { punch = clamp(punch + a, -9, 9); },
    // want : { id, pos, yaw, pitch, fov, roll?, dur?, cut? }
    update(dt, want) {
      steady = calm();
      clock += dt;
      if (want.id !== id) {
        id = want.id;
        T = 0;
        dur = want.cut ? 0 : want.dur ?? 0.7;
        copy(from, cur);
        copy(kick, vel);
        kick.pos.clampLength(0, 34);
      }
      T += dt;
      const e = dur ? smoother(Math.min(1, T / dur)) : 1;
      const c = TAU * (1 - Math.exp(-T / TAU));
      if (T < dur || T <= dt * 1.5) {
        next.pos.copy(from.pos).addScaledVector(kick.pos, c).lerp(want.pos, e);
        const y0 = from.yaw + kick.yaw * c;
        next.yaw = y0 + wrap(want.yaw - y0) * e;
        next.pitch = mix(from.pitch + kick.pitch * c, want.pitch, e);
        next.fov = mix(from.fov + kick.fov * c, want.fov, e);
        next.roll = mix(from.roll, want.roll || 0, e);
      } else { // plan établi : un filtre léger absorbe les à-coups
        const s = 1 - Math.exp(-dt * 13);
        next.pos.copy(cur.pos).lerp(want.pos, s);
        next.yaw = cur.yaw + wrap(want.yaw - cur.yaw) * s;
        next.pitch = mix(cur.pitch, want.pitch, s);
        next.fov = mix(cur.fov, want.fov, s);
        next.roll = mix(cur.roll, want.roll || 0, s);
      }
      if (dt > 0) {
        const cut = !dur && T <= dt * 1.5;
        const k = cut ? 0 : 1 / dt;
        vel.pos.subVectors(next.pos, cur.pos).multiplyScalar(k);
        vel.yaw = wrap(next.yaw - cur.yaw) * k;
        vel.pitch = (next.pitch - cur.pitch) * k;
        vel.fov = (next.fov - cur.fov) * k;
      }
      copy(cur, next);

      camera.position.copy(cur.pos);
      let { pitch, yaw, roll } = cur;
      if (steady) { roll = 0; shake = 0; punch = 0; }
      if (shake > 0.002) {
        pitch += Math.cos(clock * 53) * shake * 0.022;
        yaw += Math.sin(clock * 47) * shake * 0.02;
        roll += Math.sin(clock * 39) * shake * 0.02;
        shake *= Math.exp(-dt * 6.5);
      } else shake = 0;
      camera.rotation.set(pitch, -yaw, roll, 'YXZ');
      const fov = clamp(cur.fov + punch, 14, 100);
      punch *= Math.exp(-dt * 5.5);
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    },
  };
}
