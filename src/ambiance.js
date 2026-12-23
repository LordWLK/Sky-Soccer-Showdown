// L'heure du jour. Quatre ambiances clés, de l'heure dorée à la nuit néon,
// fondues en continu : ciel, soleil, brume, fenêtres, projecteurs et
// étalonnage évoluent ensemble. Les uniformes `U` sont partagés par tous les
// matériaux du décor : une seule écriture par image suffit à tout teinter.
import * as THREE from '../vendor/three.module.min.js';

const C = (hex) => new THREE.Color(hex);
const v = (value) => ({ value });

export const U = {
  uTime: v(0),
  uZenith: v(new THREE.Color()), uUpper: v(new THREE.Color()),
  uHorizon: v(new THREE.Color()), uGlow: v(new THREE.Color()),
  uSunDir: v(new THREE.Vector3(0, 0.1, -1)), uSunCol: v(new THREE.Color()),
  uMoon: v(0),
  uCloudLit: v(new THREE.Color()), uCloudDark: v(new THREE.Color()),
  uCover: v(0.5), uCloudAmt: v(1),
  uAmbTop: v(new THREE.Color()), uAmbLow: v(new THREE.Color()),
  uKeyCol: v(new THREE.Color()),
  uLit: v(0.2), uLitGain: v(1),
  uStreet: v(new THREE.Color()), uStreetGain: v(1),
  uFogK: v(0.0035), uFogLow: v(0.6),
  uNight: v(0),
  uBallPos: v(new THREE.Vector3(0, -999, 0)), uBallCol: v(new THREE.Color(0, 0, 0)),
};

// couleur du ciel dans une direction — sert au dôme, aux reflets des vitres
// et à la brume : les tours lointaines se fondent exactement dans l'horizon
export const SKY_GLSL = /* glsl */`
  uniform vec3 uZenith, uUpper, uHorizon, uGlow, uSunDir, uSunCol;
  vec3 skyBase(vec3 d) {
    float e = d.y;
    vec3 c = mix(uHorizon, uUpper, smoothstep(-.02, .20, e));
    c = mix(c, uZenith, smoothstep(.12, .52, e));
    float s = max(dot(normalize(vec3(d.x, d.y * .7, d.z)), normalize(vec3(uSunDir.x, uSunDir.y * .7, uSunDir.z))), 0.);
    float band = exp(-abs(e - .02) * 5.);
    c += uGlow * (pow(s, 26.) * band * .26 + pow(s, 160.) * .30);
    return c;
  }
`;

const AZ = -0.125; // soleil un peu à gauche de la cage : contre-jour sur les tireurs

const KEYS = [
  { // heure dorée
    t: 0,
    zenith: '#2a5fc4', upper: '#6d95e0', horizon: '#f7bd84', glow: '#ffa850',
    sunEl: 9.5, sun: '#ffd9a0', sunI: 2.4, rim: '#ffd08a', rimI: 1.0,
    key: '#fff1dc', keyI: 1.55, ambTop: '#93aef0', ambLow: '#6a5a66', ambI: 1.0,
    cloudLit: '#ffe2c0', cloudDark: '#9d8fc4', cover: 0.52, cloudAmt: 0.95,
    lit: 0.12, litGain: 0.8, street: '#ffb066', streetGain: 0.35, fogK: 0.0027, fogLow: 0.62,
    night: 0, stars: 0, moon: 0, exposure: 0.92, bloom: 0.36, sat: 1.12, vig: 0.26,
    shadow: [0.97, 0.98, 1.05], light: [1.03, 1.0, 0.95],
  },
  { // coucher de soleil — l'image du logo
    t: 0.34,
    zenith: '#1c2f8c', upper: '#7a4aa6', horizon: '#f2703a', glow: '#ff9a34',
    sunEl: 4.2, sun: '#ffa95c', sunI: 2.4, rim: '#ffab5e', rimI: 1.35,
    key: '#ffe9d2', keyI: 1.55, ambTop: '#7a78cc', ambLow: '#5a4058', ambI: 0.95,
    cloudLit: '#ff8a52', cloudDark: '#5a3a8c', cover: 0.52, cloudAmt: 1,
    lit: 0.32, litGain: 1.0, street: '#ff9a4d', streetGain: 0.9, fogK: 0.0028, fogLow: 0.6,
    night: 0.18, stars: 0.12, moon: 0, exposure: 0.95, bloom: 0.42, sat: 1.14, vig: 0.32,
    shadow: [0.95, 0.94, 1.08], light: [1.05, 0.99, 0.93],
  },
  { // heure bleue
    t: 0.68,
    zenith: '#0f1a50', upper: '#2c3288', horizon: '#c0567e', glow: '#ff7a4a',
    sunEl: -5, sun: '#ff8a6a', sunI: 0.5, rim: '#ff8fae', rimI: 1.1,
    key: '#f2f1ff', keyI: 1.75, ambTop: '#525fb8', ambLow: '#43365c', ambI: 0.85,
    cloudLit: '#8a4c98', cloudDark: '#262866', cover: 0.54, cloudAmt: 0.75,
    lit: 0.46, litGain: 1.25, street: '#ff9550', streetGain: 1.6, fogK: 0.003, fogLow: 0.58,
    night: 0.62, stars: 0.6, moon: 0.7, exposure: 1.02, bloom: 0.55, sat: 1.12, vig: 0.36,
    shadow: [0.92, 0.95, 1.12], light: [1.02, 1.0, 1.0],
  },
  { // nuit néon
    t: 1,
    zenith: '#0a123a', upper: '#18246a', horizon: '#43389a', glow: '#5a3a9a',
    sunEl: -14, sun: '#7f8cff', sunI: 0, rim: '#7fa0ff', rimI: 1.0,
    key: '#eef2ff', keyI: 1.95, ambTop: '#3d4a94', ambLow: '#2f2848', ambI: 0.8,
    cloudLit: '#4a4390', cloudDark: '#141840', cover: 0.54, cloudAmt: 0.55,
    lit: 0.52, litGain: 1.4, street: '#ff8f4a', streetGain: 2.1, fogK: 0.0031, fogLow: 0.56,
    night: 1, stars: 1, moon: 1, exposure: 1.06, bloom: 0.62, sat: 1.1, vig: 0.4,
    shadow: [0.9, 0.95, 1.15], light: [1.0, 1.0, 1.02],
  },
];
const COLS = ['zenith', 'upper', 'horizon', 'glow', 'sun', 'rim', 'key', 'ambTop', 'ambLow', 'cloudLit', 'cloudDark', 'street'];
const NUMS = ['sunEl', 'sunI', 'rimI', 'keyI', 'ambI', 'cover', 'cloudAmt', 'lit', 'litGain', 'streetGain', 'fogK', 'fogLow', 'night', 'stars', 'moon', 'exposure', 'bloom', 'sat', 'vig'];
for (const k of KEYS) for (const c of COLS) k[c] = C(k[c]);

// `cur` : ambiance courante, relue par le décor (lumières, étoiles, néons)
export const cur = { shadow: [1, 1, 1], light: [1, 1, 1], rain: 0, snow: 0, mist: 0 };
for (const c of COLS) cur[c] = new THREE.Color();

const grey = new THREE.Color();
function dull(col, k, tint) { // ciel couvert : la couleur s'éteint vers un gris teinté
  const l = col.r * 0.3 + col.g * 0.55 + col.b * 0.15;
  grey.copy(tint).multiplyScalar(l / Math.max(0.05, tint.r * 0.3 + tint.g * 0.55 + tint.b * 0.15));
  col.lerp(grey, k);
}
const COLD = C('#8fa3c8');
const SNOWY = C('#c3cfe6');

export function applyAmbiance(t) {
  let i = 0;
  while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i += 1;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  let f = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
  f = f * f * (3 - 2 * f);
  for (const c of COLS) cur[c].lerpColors(a[c], b[c], f);
  for (const n of NUMS) cur[n] = a[n] + (b[n] - a[n]) * f;
  for (let k = 0; k < 3; k++) {
    cur.shadow[k] = a.shadow[k] + (b.shadow[k] - a.shadow[k]) * f;
    cur.light[k] = a.light[k] + (b.light[k] - a.light[k]) * f;
  }

  // la météo voile l'ambiance sans changer l'heure
  const { rain, snow, mist } = cur;
  const veil = Math.max(rain * 0.62, snow * 0.5, mist * 0.55);
  if (veil > 0.001) {
    const tint = snow > rain ? SNOWY : COLD;
    for (const c of ['zenith', 'upper', 'horizon', 'glow', 'cloudLit', 'cloudDark']) dull(cur[c], veil, tint);
    cur.glow.multiplyScalar(1 - veil * 0.75);
    cur.sunI *= 1 - veil * 0.85;
    cur.rimI *= 1 - veil * 0.45;
    cur.ambI *= 1 + veil * 0.12;
    cur.cover -= veil * 0.24;
    cur.lit += veil * 0.12;
    cur.stars *= 1 - veil;
    cur.moon *= 1 - veil;
    cur.fogK *= 1 + rain * 0.5 + snow * 0.45 + mist * 1.5;
    cur.sat -= veil * 0.1;
    if (rain) { cur.zenith.multiplyScalar(1 - rain * 0.28); cur.upper.multiplyScalar(1 - rain * 0.2); }
  }

  const el = (cur.sunEl * Math.PI) / 180;
  U.uSunDir.value.set(Math.sin(AZ) * Math.cos(el), Math.sin(el), -Math.cos(AZ) * Math.cos(el));
  U.uZenith.value.copy(cur.zenith);
  U.uUpper.value.copy(cur.upper);
  U.uHorizon.value.copy(cur.horizon);
  U.uGlow.value.copy(cur.glow);
  U.uSunCol.value.copy(cur.sun).multiplyScalar(cur.sunI);
  U.uMoon.value = cur.moon;
  U.uCloudLit.value.copy(cur.cloudLit);
  U.uCloudDark.value.copy(cur.cloudDark);
  U.uCover.value = cur.cover;
  U.uCloudAmt.value = cur.cloudAmt;
  U.uAmbTop.value.copy(cur.ambTop).multiplyScalar(cur.ambI);
  U.uAmbLow.value.copy(cur.ambLow).multiplyScalar(cur.ambI);
  U.uKeyCol.value.copy(cur.key).multiplyScalar(cur.keyI);
  U.uLit.value = cur.lit;
  U.uLitGain.value = cur.litGain;
  U.uStreet.value.copy(cur.street);
  U.uStreetGain.value = cur.streetGain;
  U.uFogK.value = cur.fogK;
  U.uFogLow.value = cur.fogLow;
  U.uNight.value = cur.night;
  return cur;
}
