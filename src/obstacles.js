// Obstacles aériens et colonnes d'air : guirlande tenue par deux drones,
// drone de télévision, grue de chantier, courant ascendant. Les zones de
// collision (positions, tailles) sont celles que course.js et le Duel
// décrivent ; l'habillage n'y change rien.
import * as THREE from '../vendor/three.module.min.js';
import { U, cur } from './ambiance.js';
import { mergeGeometries } from './geometry.js';

const tinted = (g, hex) => {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
};
const box = (w, h, d, x, y, z, hex) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const Y = new THREE.Vector3(0, 1, 0);
// tige entre deux points
function rod(a, b, r, hex) {
  const d = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.BoxGeometry(r, d.length(), r);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return tinted(g, hex);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const solid = () => new THREE.MeshLambertMaterial({ vertexColors: true });

// quadricoptère arrondi, bras fins et hélices carénées
function buildDrone(scale = 1, tv = true) {
  const g = new THREE.Group();
  const parts = [
    tinted(new THREE.SphereGeometry(0.42, 18, 12).scale(1.15, 0.5, 1.15), 0xf4f6fb),
    tinted(new THREE.SphereGeometry(0.43, 18, 6, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.2).scale(1.16, 0.52, 1.16), 0xffc93d),
  ];
  const rotors = [];
  const blades = [];
  for (const [x, z] of [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62]]) {
    parts.push(rod(V(x * 0.4, 0.02, z * 0.4), V(x, 0.12, z), 0.09, 0x2b3768));
    parts.push(tinted(new THREE.TorusGeometry(0.36, 0.035, 6, 26).rotateX(Math.PI / 2).translate(x, 0.15, z), 0x2b3768));
    parts.push(tinted(new THREE.CylinderGeometry(0.06, 0.07, 0.13, 8).translate(x, 0.12, z), 0x2b3768));
    const r = new THREE.Group();
    r.position.set(x, 0.2, z);
    rotors.push(r);
    blades.push(r);
  }
  if (tv) { // caméra de retransmission sous le ventre
    parts.push(tinted(new THREE.SphereGeometry(0.17, 14, 10).translate(0, -0.25, 0.22), 0x1b2450));
    parts.push(box(0.5, 0.04, 0.05, 0, -0.34, -0.12, 0x2b3768), box(0.05, 0.16, 0.05, 0.22, -0.27, -0.12, 0x2b3768), box(0.05, 0.16, 0.05, -0.22, -0.27, -0.12, 0x2b3768));
  }
  const body = new THREE.Mesh(mergeGeometries(parts), solid());
  g.add(body);
  const disc = new THREE.MeshBasicMaterial({ color: 0xdfe8ff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const bladeMat = new THREE.MeshBasicMaterial({ color: 0x2b3768, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  for (const r of blades) {
    r.add(new THREE.Mesh(new THREE.CircleGeometry(0.33, 20).rotateX(-Math.PI / 2), disc));
    r.add(new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.07).rotateX(-Math.PI / 2).translate(0, 0.01, 0), bladeMat));
    g.add(r);
  }
  // feux de position : rouge à gauche, vert à droite, objectif qui brille
  const led = (hex, x, y, z, s) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), new THREE.MeshBasicMaterial({ color: hex }));
    m.position.set(x, y, z);
    m.userData.base = new THREE.Color(hex);
    g.add(m);
    return m;
  };
  const leds = [led(0xff4a3d, -0.5, 0, 0.12, 0.055), led(0x46e08a, 0.5, 0, 0.12, 0.055)];
  if (tv) leds.push(led(0x8fe6ff, 0, -0.26, 0.375, 0.06));
  g.scale.setScalar(scale);
  return { group: g, rotors, leds };
}

// treillis carré le long d'un axe : quatre membrures et leurs diagonales
function lattice(from, to, w, cell, hex) {
  const L = from.distanceTo(to);
  const n = Math.max(1, Math.round(L / cell));
  const parts = [];
  const h = w / 2;
  const P = (cx, cz, y) => V(cx * h, y, cz * h);
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [a, b] of C) parts.push(rod(P(a, b, 0), P(a, b, L), 0.085, hex));
  for (let i = 0; i < n; i++) {
    const y0 = (L * i) / n;
    const y1 = (L * (i + 1)) / n;
    C.forEach(([a, b], k) => {
      const [c, d] = C[(k + 1) % 4];
      parts.push(i % 2 ? rod(P(a, b, y0), P(c, d, y1), 0.05, hex) : rod(P(c, d, y0), P(a, b, y1), 0.05, hex));
      parts.push(rod(P(a, b, y1), P(c, d, y1), 0.05, hex));
    });
  }
  const g = mergeGeometries(parts);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, new THREE.Vector3().subVectors(to, from).normalize()));
  g.translate(from.x, from.y, from.z);
  return g;
}

// colonne d'air : filets de lumière qui montent en s'enroulant
function liftMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: U.uTime },
    vertexShader: `
      varying vec2 vQ; varying float vF;
      void main() {
        vQ = uv;
        vec4 w = modelMatrix * vec4(position, 1.);
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vF = abs(dot(n, normalize(cameraPosition - w.xyz)));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      varying vec2 vQ; varying float vF;
      uniform float uTime;
      float h(float p) { return fract(sin(p * 127.1) * 43758.5); }
      void main() {
        float a = 0.;
        for (int k = 0; k < 2; k++) {
          float f = float(k);
          float x = vQ.x * (26. + f * 14.) + vQ.y * (5. + f * 3.);
          float id = floor(x) + f * 57.;
          float y = fract(vQ.y * (1.6 + h(id) * .8) - uTime * (.34 + h(id + 3.) * .3) + h(id + 9.));
          float streak = smoothstep(0., .5, y) * smoothstep(1., .82, y);
          a += streak * smoothstep(.5, .1, abs(fract(x) - .5)) * step(.42, h(id + 5.));
        }
        float ends = smoothstep(0., .35, vQ.y) * smoothstep(1., .72, vQ.y);
        float rim = pow(1. - vF, 2.);
        // un voile, pas une lampe : la cible doit se lire au travers
        gl_FragColor = vec4(1.15, 1.5, 1.7, min(.34, a * .17 + rim * .16 + .012) * ends);
      }`,
  });
}

// specs : [{type:'cable', x,y,z, halfLen} | {type:'drone', x,y,z, range,speed,phase}
//          | {type:'crane', x,y,z, jib}], lifts : [{x,z,r,topY}]
export function buildObstacles(scene, specs = [], lifts = []) {
  const group = new THREE.Group();
  const colliders = [];
  const drones = []; // ceux qui patrouillent (zone de collision mobile)
  const flyers = []; // tout ce qui a des hélices et des feux
  const bulbs = [];

  for (const s of specs) {
    if (s.type === 'cable') {
      const L = s.halfLen;
      const parts = [tinted(new THREE.CylinderGeometry(0.075, 0.075, L * 2, 8).rotateZ(Math.PI / 2), 0x1b2450)];
      // boules de balisage : le danger se lit de loin
      for (const k of [-0.9, 0, 0.9]) {
        parts.push(tinted(new THREE.SphereGeometry(0.3, 18, 12).translate(k * L, 0, 0), 0xff6a3d));
        parts.push(tinted(new THREE.SphereGeometry(0.306, 18, 4, 0, Math.PI * 2, Math.PI * 0.4, Math.PI * 0.2).translate(k * L, 0, 0), 0xffffff));
      }
      // guirlande d'ampoules suspendue au câble
      const lamps = [];
      const n = Math.round(L * 1.5);
      for (let i = 0; i <= n; i++) {
        const x = -L + (2 * L * i) / n;
        if ([-0.9, 0, 0.9].some((k) => Math.abs(x - k * L) < 0.42)) continue;
        parts.push(tinted(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 5).translate(x, -0.15, 0), 0x1b2450));
        lamps.push(new THREE.SphereGeometry(0.085, 10, 8).translate(x, -0.3, 0));
      }
      const m = new THREE.Mesh(mergeGeometries(parts), solid());
      m.position.set(s.x, s.y, s.z);
      group.add(m);
      const lm = new THREE.Mesh(mergeGeometries(lamps), new THREE.MeshBasicMaterial({ color: 0xffd58a }));
      lm.position.copy(m.position);
      group.add(lm);
      bulbs.push(lm.material);
      for (const e of [-1, 1]) {
        const d = buildDrone(0.8, false);
        d.group.position.set(s.x + e * (L + 0.35), s.y + 0.3, s.z);
        group.add(d.group);
        flyers.push({ ...d, hold: d.group.position.clone(), seed: e * 2.1 + s.x });
      }
      colliders.push({ type: 'cable', x: s.x, y: s.y, z: s.z, halfLen: L });
    } else if (s.type === 'drone') {
      const d = buildDrone(1.18);
      d.group.position.set(s.x, s.y, s.z);
      group.add(d.group);
      const rec = { ...d, mesh: d.group, baseX: s.x, range: s.range, speed: s.speed, phase: s.phase, wobble: 0 };
      drones.push(rec);
      flyers.push(rec);
      colliders.push({ type: 'box', kind: 'drone', mesh: d.group, hw: 0.85, hh: 0.35, hd: 0.85, drone: rec });
    } else if (s.type === 'crane') {
      // mât hors du couloir, flèche qui déborde au-dessus du vide
      const side = Math.sign(s.x) || 1;
      const mastX = s.x + side * s.jib * 0.5;
      const top = s.y + 3;
      const amber = 0xffb52e;
      const steel = new THREE.Group();
      const parts = [
        lattice(V(mastX, top - 34, s.z), V(mastX, top + 2.4, s.z), 1.1, 1.5, amber),
        lattice(V(s.x - s.jib, top, s.z), V(s.x + s.jib, top, s.z), 0.62, 1.15, amber),
        // cabine et contrepoids
        box(1.15, 1.25, 1.25, mastX - side * 0.95, top - 1.05, s.z, 0xf4f6fb),
        box(1.2, 0.6, 1.3, mastX - side * 0.97, top - 0.98, s.z, 0x243067),
        box(1.6, 1.3, 1.1, s.x + side * (s.jib - 0.8), top - 0.75, s.z, 0x5a6796),
        // haubans
        rod(V(mastX, top + 2.4, s.z), V(s.x - side * s.jib * 0.6, top + 0.3, s.z), 0.05, 0x33406e),
        rod(V(mastX, top + 2.4, s.z), V(s.x + side * s.jib * 0.92, top + 0.3, s.z), 0.05, 0x33406e),
      ];
      steel.add(new THREE.Mesh(mergeGeometries(parts), solid()));
      group.add(steel);
      const jib = new THREE.Object3D(); // centre de la zone de collision
      jib.position.set(s.x, top, s.z);
      group.add(jib);
      const wire = 2.6;
      const hookX = s.x - side * s.jib * 0.55;
      const load = new THREE.Group();
      load.position.set(hookX, top - wire - 0.7, s.z);
      const L = [
        box(1.5, 1.5, 1.5, 0, 0, 0, 0x2c4aa8),
        ...[-0.77, 0.77].flatMap((x) => [-0.77, 0.77].map((z) => box(0.14, 1.62, 0.14, x, 0, z, 0xffc93d))),
        ...[-0.77, 0.77].flatMap((y) => [box(1.62, 0.12, 0.12, 0, y, 0.77, 0xffc93d), box(1.62, 0.12, 0.12, 0, y, -0.77, 0xffc93d),
          box(0.12, 0.12, 1.62, 0.77, y, 0, 0xffc93d), box(0.12, 0.12, 1.62, -0.77, y, 0, 0xffc93d)]),
        rod(V(0, 0.8, 0), V(0, wire + 0.7, 0), 0.06, 0x1b2450),
      ];
      load.add(new THREE.Mesh(mergeGeometries(L), solid()));
      group.add(load);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff4a3d }));
      tip.position.set(s.x - side * s.jib, top + 0.45, s.z);
      tip.userData.base = new THREE.Color(0xff4a3d);
      group.add(tip);
      flyers.push({ rotors: [], leds: [tip] });
      colliders.push({ type: 'box', kind: 'crane', mesh: jib, hw: s.jib, hh: 0.5, hd: 0.55 });
      colliders.push({ type: 'box', kind: 'crane', mesh: load, hw: 0.95, hh: 0.95, hd: 0.95 });
    }
  }

  // colonnes d'air
  const liftZones = [];
  for (const L of lifts) {
    const h = 46;
    const mat = liftMaterial();
    for (const k of [1, 0.55]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(L.r * k, L.r * k * 0.8, h, 40, 1, true), mat);
      col.position.set(L.x, L.topY - h / 2 + 5, L.z);
      col.renderOrder = 6;
      group.add(col);
    }
    liftZones.push({ x: L.x, z: L.z, r: L.r, topY: L.topY });
  }

  scene.add(group);
  let elapsed = 0;
  return {
    colliders,
    lifts: liftZones,
    update(dt) {
      elapsed += dt;
      for (const d of drones) {
        d.mesh.position.x = d.baseX + Math.sin(elapsed * d.speed + d.phase) * d.range;
        d.mesh.rotation.z = -Math.cos(elapsed * d.speed + d.phase) * 0.16 + d.wobble * Math.sin(elapsed * 22) * 0.5;
        if (d.wobble > 0) d.wobble = Math.max(0, d.wobble - dt * 1.4);
      }
      const glow = 1.1 + cur.night * 1.9;
      const wink = Math.sin(elapsed * 5) > 0.1 ? 1 : 0.35;
      for (const f of flyers) {
        for (const r of f.rotors) r.rotation.y += dt * 34;
        for (const l of f.leds) l.material.color.copy(l.userData.base).multiplyScalar(glow * wink);
        if (f.hold) f.group.position.y = f.hold.y + Math.sin(elapsed * 2.4 + f.seed) * 0.05;
      }
      for (const m of bulbs) m.color.setRGB(1.1 * glow, 0.72 * glow, 0.3 * glow);
    },
    dispose() {
      scene.remove(group);
      group.traverse((m) => {
        if (m.isMesh) {
          m.geometry.dispose();
          m.material.dispose();
        }
      });
    },
  };
}
