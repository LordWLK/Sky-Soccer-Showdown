// La ville : plus d'un millier de volumes dessinés d'un seul coup, avec des
// façades calculées au pixel et à l'échelle réelle. Les vitres éteintes
// reflètent le ciel du moment, les allumées laissent voir une pièce en
// perspective ; tout se fond dans la brume dorée des rues, loin en dessous.
import * as THREE from '../vendor/three.module.min.js';
import { U, SKY_GLSL, cur } from './ambiance.js';
import { mulberry32 } from './course.js';

export const STREET_Y = -118;
const BLOCK = 44; // pas des pâtés de maisons, rues comprises

const pick = (...names) => names.reduce((o, k) => { o[k] = U[k]; return o; }, {});

const FOG_GLSL = /* glsl */`
  uniform float uFogK, uFogLow, uStreetGain;
  uniform vec3 uStreet;
  // brume : la couleur du ciel au loin, la lueur des rues en contrebas
  vec3 cityFog(vec3 c, vec3 W, vec3 V, float dist) {
    float far = 1. - exp(-pow(dist * uFogK, 1.55));
    float low = smoothstep(-8., ${STREET_Y.toFixed(1)}, W.y);
    float h = low * uFogLow * smoothstep(6., 70., dist);
    vec3 sky = mix(uHorizon, skyBase(normalize(vec3(V.x, max(V.y, .015), V.z))), .6);
    vec3 deep = mix(sky * .42, uStreet * (.12 + uStreetGain * .17), .3 + .4 * low);
    c = mix(c, deep, h);
    return mix(c, mix(sky, deep, low * .55), far);
  }
`;

// kind : 'box' (tours), 'prism' (tours à huit pans), 'spire' (flèches)
function facadeMaterial(kind) {
  return new THREE.ShaderMaterial({
    defines: { [kind.toUpperCase()]: 1 },
    uniforms: pick('uTime', 'uZenith', 'uUpper', 'uHorizon', 'uGlow', 'uSunDir', 'uSunCol', 'uAmbTop',
      'uAmbLow', 'uKeyCol', 'uLit', 'uLitGain', 'uStreet', 'uStreetGain', 'uFogK', 'uFogLow', 'uNight',
      'uBallPos', 'uBallCol'),
    vertexShader: /* glsl */`
      attribute vec3 aPos, aSize, aTint;
      attribute vec4 aData; // graine, style, part de fenêtres allumées, couronne
      varying vec3 vW, vN, vT, vTint;
      varying vec4 vData;
      varying vec3 vF; // largeur et hauteur en mètres sur la face, largeur totale
      varying float vDown;
      void main() {
        vec3 p = position;
        vec3 w = (modelMatrix * vec4(aPos + p * aSize, 1.)).xyz;
        vN = normal;
        #ifdef SPIRE
          vN = normalize(normal / max(aSize, vec3(.01)));
        #endif
        #ifdef PRISM
          float side = aSize.x * .41421;
          vT = normalize(vec3(-normal.z, 0., normal.x));
          vF = vec3((uv.x - .5) * side, w.y, side);
        #else
          float sx = step(.5, abs(normal.x));
          vT = mix(vec3(sign(normal.z + .001), 0., 0.), vec3(0., 0., -sign(normal.x)), sx);
          float L = mix(aSize.x, aSize.z, sx);
          vF = vec3(dot(p * aSize, vT), w.y, L);
        #endif
        vDown = (1. - p.y) * aSize.y; // distance au sommet du volume
        vW = w; vTint = aTint; vData = aData;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vW, vN, vT, vTint;
      varying vec4 vData;
      varying vec3 vF;
      varying float vDown;
      uniform float uTime, uLit, uLitGain, uNight;
      uniform vec3 uAmbTop, uAmbLow, uKeyCol, uBallPos, uBallCol;
      ${SKY_GLSL}
      ${FOG_GLSL}
      float h1(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float h1(float p) { return h1(vec2(p, p * 1.7 + 3.1)); }

      void main() {
        vec3 n = normalize(vN);
        vec3 V = vW - cameraPosition;
        float dist = length(V);
        V /= dist;
        float seed = floor(vData.x + .5) * .37; // entière : stable d'un pixel à l'autre
        vec3 amb = mix(uAmbLow, uAmbTop, n.y * .5 + .5);
        float sun = max(dot(n, uSunDir), 0.);
        vec3 light = amb * .62 + uSunCol * sun * .5;
        // la comète éclaire les murs qu'elle frôle
        vec3 L = uBallPos - vW;
        float d2 = dot(L, L);
        light += uBallCol * max(dot(n, L / sqrt(d2 + .01)), 0.) / (1. + d2 * .022);
        vec3 c;

        #ifdef SPIRE
          c = vTint * light * 1.3 + uGlow * pow(1. - max(dot(-V, n), 0.), 3.) * .25;
          c += vec3(1., .62, .3) * uNight * smoothstep(9., 0., vDown) * .5;
        #else
        if (n.y > .5) {
          // toiture : gravier, liseré d'acrotère, quelques édicules
          vec2 q = vW.xz * .55;
          float g = h1(floor(q * 3.) + seed);
          c = vTint * .55 * light * (1.0 + g * .16);
        } else {
          // trame de la façade selon le style, recalée pour tomber juste
          vec2 cell; vec2 m;
          float st = floor(vData.y + .5);
          if (st < .5) { cell = vec2(2.3, 3.3); m = vec2(.2, .22); }       // percées
          else if (st < 1.5) { cell = vec2(5.2, 3.5); m = vec2(.035, .27); } // bandeaux
          else if (st < 2.5) { cell = vec2(1.9, 3.4); m = vec2(.055, .07); } // mur-rideau
          else { cell = vec2(1.7, 3.3); m = vec2(.27, .09); }                // lames verticales
          float cols = max(1., floor(vF.z / cell.x + .5));
          cell.x = vF.z / cols;
          vec2 g = vec2((vF.x + vF.z * .5) / cell.x, vF.y / cell.y + 100.);
          vec2 id = floor(g);
          vec2 f = g - id;
          vec2 fw = max(fwidth(g), vec2(1e-4));
          vec2 lo = smoothstep(m - fw, m + fw, f);
          vec2 hi = smoothstep(m - fw, m + fw, 1. - f);
          float win = lo.x * lo.y * hi.x * hi.y;
          float far = smoothstep(.34, .95, max(fw.x, fw.y));
          win = mix(win, (1. - 2. * m.x) * (1. - 2. * m.y), far);
          float cap = smoothstep(1.2, 1.5, vDown); // bandeau plein en tête de volume
          win *= cap;

          // maçonnerie : nez de dalle clairs, trumeaux, teinte par volume
          vec3 wall = vTint * light;
          float slab = (1. - smoothstep(.0, .12, abs(f.y - .5) - .38)) ;
          wall *= mix(1., .86 + .2 * (1. - slab), 1. - far);

          // vitre éteinte : reflet du ciel, plus vif en incidence rasante
          vec3 R = reflect(V, n);
          float fr = .12 + .88 * pow(1. - max(dot(-V, n), 0.), 4.);
          R.y = abs(R.y) + .02;
          float wob = h1(id + seed) - .5;
          vec3 sky = skyBase(normalize(R + vec3(wob * .05, wob * .03, 0.)));
          vec3 glass = vTint * .14 * light + sky * mix(.10, .46, fr) * (st > 1.5 && st < 2.5 ? 1.3 : .8);
          glass += uSunCol * pow(max(dot(reflect(V, n), uSunDir), 0.), 90.) * 1.6;

          // fenêtres allumées : tirage par vitre, étages de bureaux entiers
          float r = h1(id + seed * 7.3);
          float ratio = clamp(uLit + vData.z, 0., .92);
          float office = step(.82, h1(vec2(id.y, seed * 3.1)));
          ratio = mix(ratio, min(.95, ratio * 2.1), office);
          float on = smoothstep(ratio + .015, ratio - .015, r);
          float t = h1(id * 1.7 + seed * 2.9);
          vec3 lamp = t < .58 ? vec3(1., .56, .20) : t < .86 ? vec3(1., .72, .38) : vec3(.55, .76, 1.);
          float power = .38 + .85 * pow(h1(id * 2.3 + seed), 1.6);
          vec3 inside = lamp * power * (.62 + .5 * f.y);
          if (dist < 95. && on > .01) {
            // pièce en perspective : murs en fuite, plafond clair, silhouettes
            vec2 q = (f - m) / (1. - 2. * m) * 2. - 1.;
            vec3 dir = vec3(dot(V, vT), V.y, max(dot(V, -n), .06));
            dir /= vec3(cell.x * .5, cell.y * .5, 3.6);
            vec3 k = (sign(dir) - vec3(q, 0.)) / dir;
            float km = min(min(k.x, k.y), k.z);
            vec3 hit = vec3(q, 0.) + dir * km;
            float shade = km == k.z ? .92 : km == k.x ? .62 : dir.y > 0. ? 1.25 : .34;
            float fur = step(hit.y, -.35 + .5 * h1(vec2(floor(hit.x * 3.), id.x * 5. + id.y))) * step(.45, hit.z);
            shade *= mix(1., .3, fur * step(.5, h1(id + 9.1)));
            float blind = step(1. - h1(id * 3.3 + seed) * .75, f.y) * step(.55, h1(id + 4.4));
            vec3 near = lamp * power * mix(shade * (1.15 - hit.z * .4), .78, blind);
            inside = mix(near, inside, smoothstep(55., 95., dist));
          }
          inside *= uLitGain;
          vec3 pane = mix(glass, inside + sky * fr * .18, on);
          vec3 avg = mix(glass, vec3(1., .60, .28) * .62 * uLitGain, ratio);
          pane = mix(pane, avg, far);
          c = mix(wall, pane, win);

          // couronne lumineuse des plus belles tours
          float cr = floor(vData.w + .5);
          if (cr > .5) {
            vec3 cc = cr < 1.5 ? vec3(1., .70, .22) : cr < 2.5 ? vec3(.25, .85, 1.) : vec3(1., .32, .70);
            float line = smoothstep(.28, .12, abs(vDown - .55));
            c += cc * line * (.35 + 2.6 * uNight);
            c += cc * exp(-vDown * .16) * uNight * .22;
          }
        }
        #endif
        c = cityFog(c, vW, V, dist);
        gl_FragColor = vec4(max(c, 0.), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// lot d'instances modifiable (abaisser une tour, déplacer la tour cible)
export class Volumes {
  constructor(kind, capacity) {
    let base;
    if (kind === 'prism') {
      base = new THREE.CylinderGeometry(0.5 / Math.cos(Math.PI / 8), 0.5 / Math.cos(Math.PI / 8), 1, 8, 1);
      base.rotateY(Math.PI / 8);
      base = base.toNonIndexed();
      base.computeVertexNormals(); // pans plats
    } else if (kind === 'spire') {
      base = new THREE.ConeGeometry(0.5, 1, 8, 1);
    } else base = new THREE.BoxGeometry(1, 1, 1);
    base.translate(0, 0.5, 0);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    for (const k of ['position', 'normal', 'uv']) geo.setAttribute(k, base.attributes[k]);
    this.cap = capacity;
    this.n = 0;
    const attr = (name, size) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    this.pos = attr('aPos', 3);
    this.size = attr('aSize', 3);
    this.tint = attr('aTint', 3);
    this.data = attr('aData', 4);
    geo.instanceCount = 0;
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, facadeMaterial(kind));
    this.mesh.frustumCulled = false;
  }

  // x, z : centre ; y0 → y1 : du pied au sommet
  add(x, z, w, d, y0, y1, { tint, seed = 0, style = 0, lit = 0, crown = 0 }) {
    const i = this.n;
    if (i >= this.cap) return -1;
    this.n += 1;
    this.pos.setXYZ(i, x, y0, z);
    this.size.setXYZ(i, w, y1 - y0, d);
    this.tint.setXYZ(i, tint.r, tint.g, tint.b);
    this.data.setXYZW(i, Math.floor(seed), style, lit, crown);
    this.geo.instanceCount = this.n;
    this.touch();
    return i;
  }

  touch() { for (const a of [this.pos, this.size, this.tint, this.data]) a.needsUpdate = true; }

  clear() { this.n = 0; this.geo.instanceCount = 0; }

  dispose() { this.geo.dispose(); this.mesh.material.dispose(); }
}

const TINTS = ['#3b4a78', '#2f3d6b', '#46527e', '#58507a', '#3a5a80', '#6a5a78', '#7a6474', '#34406a', '#54698f', '#8a7276']
  .map((h) => new THREE.Color(h));

export function buildCity(scene) {
  const rnd = mulberry32(20250818);
  const boxes = new Volumes('box', 1500);
  const prisms = new Volumes('prism', 60);
  const spires = new Volumes('spire', 60);
  const towers = []; // { x, z, hw, hd, top, parts: [[lot, indice]] }
  const beacons = [];

  // une tour : volume simple, ou étagée en retraits, flèche au sommet
  function tower(x, z, w, d, top, opt = {}) {
    const tint = (opt.tint || TINTS[(rnd() * TINTS.length) | 0]).clone();
    tint.offsetHSL((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.05);
    const style = opt.style ?? ((rnd() * 4) | 0);
    const base = { tint, style, seed: rnd() * 240, lit: (rnd() - 0.5) * 0.22 };
    const parts = [];
    const put = (lot, ...a) => { const i = lot.add(...a); if (i >= 0) parts.push([lot, i]); };
    const y0 = STREET_Y;
    const tall = top > 8;
    const shape = opt.shape || (tall ? (rnd() < 0.5 ? 'step' : 'slab') : 'slab');
    if (shape === 'prism') {
      put(prisms, x, z, w, w, y0, top, { ...base, crown: opt.crown || 0 });
      put(prisms, x, z, w * 0.72, w * 0.72, top, top + w * 0.18, { ...base, crown: opt.crown || 0 });
    } else if (shape === 'step') {
      const cuts = opt.cuts || [0.6, 0.84, 1];
      const k = opt.taper || 0.74;
      let prev = y0;
      let sw = w;
      let sd = d;
      const ref = Math.min(-20, top - 60);
      cuts.forEach((c, i) => {
        const y1 = ref + (top - ref) * c;
        put(boxes, x, z, sw, sd, prev, y1, { ...base, crown: i === cuts.length - 1 ? opt.crown || 0 : 0 });
        prev = y1;
        sw *= k;
        sd *= k;
      });
    } else {
      put(boxes, x, z, w, d, y0, top, { ...base, crown: opt.crown || 0 });
      if (top > -30 && rnd() < 0.7) { // édicule technique
        const pw = w * (0.24 + rnd() * 0.22);
        const pd = d * (0.24 + rnd() * 0.22);
        put(boxes, x + (rnd() - 0.5) * (w - pw) * 0.7, z + (rnd() - 0.5) * (d - pd) * 0.7, pw, pd, top, top + 1.8 + rnd() * 2.6,
          { ...base, style: 1, lit: -1 });
      }
    }
    if (opt.spire) {
      put(spires, x, z, opt.spireW || 5, opt.spireW || 5, top, top + opt.spire, { ...base, tint: new THREE.Color('#9aa6cc') });
      beacons.push(x, top + opt.spire + 0.3, z);
    } else if (tall && rnd() < 0.35) {
      const h = 6 + rnd() * 9;
      put(spires, x, z, 0.5, 0.5, top, top + h, { ...base, tint: new THREE.Color('#77809e') });
      beacons.push(x, top + h + 0.2, z);
    }
    towers.push({ x, z, hw: w / 2, hd: d / 2, top, parts });
  }

  // --- silhouettes choisies : la carte postale derrière la cage
  const gold = new THREE.Color('#8b6a72');
  const slate = new THREE.Color('#3f5287');
  const rose = new THREE.Color('#7d5a86');
  tower(27, -238, 36, 36, 58, { shape: 'step', cuts: [0.5, 0.72, 0.88, 1], taper: 0.72, tint: gold, style: 3, crown: 1, spire: 34, spireW: 6 });
  tower(-31, -262, 30, 30, 44, { shape: 'step', tint: rose, style: 0, crown: 1, spire: 16, spireW: 4 });
  tower(-58, -205, 26, 26, 34, { shape: 'slab', tint: slate, style: 2, crown: 2 });
  tower(58, -186, 30, 30, 30, { shape: 'prism', tint: new THREE.Color('#4a6a9a'), style: 2, crown: 2 });
  tower(2, -330, 40, 40, 52, { shape: 'step', tint: slate, style: 1, crown: 0, spire: 12 });
  tower(-14, -300, 24, 24, 26, { shape: 'slab', tint: rose, style: 2 });
  tower(40, -300, 30, 26, 38, { shape: 'slab', tint: slate, style: 3 });
  tower(-46, -128, 24, 28, 13, { shape: 'step', tint: gold, style: 0, crown: 3 });
  tower(50, -112, 26, 26, 17, { shape: 'prism', tint: rose, style: 2, crown: 1 });
  tower(-42, -58, 24, 30, 22, { shape: 'step', tint: slate, style: 2, crown: 2 });
  tower(46, -40, 26, 32, 28, { shape: 'step', tint: gold, style: 3, crown: 1 });
  // dans notre dos, éclairées de face par le couchant : on les voit dans les
  // contrechamps et les ralentis
  tower(-30, 92, 26, 24, 16, { shape: 'step', tint: gold, style: 3, crown: 1 });
  tower(34, 104, 28, 26, 27, { shape: 'step', tint: rose, style: 0, crown: 2, spire: 12, spireW: 3 });
  tower(2, 142, 30, 28, 38, { shape: 'step', tint: slate, style: 1, crown: 1, spire: 18, spireW: 4 });
  tower(-64, 128, 30, 28, 32, { shape: 'slab', tint: rose, style: 2, crown: 3 });
  tower(70, 146, 28, 28, 40, { shape: 'prism', tint: slate, style: 2, crown: 2 });
  tower(-24, 186, 34, 30, 52, { shape: 'step', tint: gold, style: 0, crown: 1, spire: 20, spireW: 4 });
  tower(40, 200, 32, 32, 46, { shape: 'slab', tint: rose, style: 3, crown: 1 });
  const placed = towers.map((t) => ({ ...t }));

  // --- le tissu urbain : pâtés de maisons sur une trame de rues
  for (let iz = 5; iz >= -9; iz--) {
    for (let ix = -8; ix <= 8; ix++) {
      const cx = ix * BLOCK;
      const cz = iz * BLOCK - 12;
      const corridor = Math.abs(cx) < 40 && cz > -112 && cz < 66;
      const down = Math.exp(-((cx / 170) ** 2 + ((cz + 240) / 200) ** 2));
      const split = rnd();
      const lots = split < 0.34 ? [[0, 0, 30, 30]]
        : split < 0.7 ? [[-8, 0, 14, 30], [8, 0, 14, 30]]
          : [[-8, -8, 14, 14], [8, -8, 14, 14], [-8, 8, 14, 14], [8, 8, 14, 14]];
      for (const [ox, oz, w, d] of lots) {
        const x = cx + ox + (rnd() - 0.5) * 1.4;
        const z = cz + oz + (rnd() - 0.5) * 1.4;
        if (placed.some((p) => Math.abs(p.x - x) < p.hw + w / 2 + 2 && Math.abs(p.z - z) < p.hd + d / 2 + 2)) { rnd(); continue; }
        let top = STREET_Y + 26 + rnd() * 46;
        if (corridor) top = Math.min(top, -34);
        else {
          top += down * (18 + rnd() ** 1.5 * 74);
          if (Math.abs(cx) > 40 && cz > -140 && cz < 120) top += 14 + rnd() * 34; // flancs du couloir
          top = Math.min(top, 46);
        }
        tower(x, z, w - rnd() * 3, d - rnd() * 3, top, { crown: top > 18 && rnd() < 0.3 ? 1 + ((rnd() * 3) | 0) : 0 });
      }
    }
  }
  for (const lot of [boxes, prisms, spires]) scene.add(lot.mesh);

  // --- les rues, tout en bas : artères chaudes et phares qui circulent
  const streets = new THREE.Mesh(
    new THREE.PlaneGeometry(1000, 1000),
    new THREE.ShaderMaterial({
      uniforms: pick('uTime', 'uZenith', 'uUpper', 'uHorizon', 'uGlow', 'uSunDir', 'uSunCol', 'uStreet', 'uStreetGain', 'uFogK', 'uFogLow', 'uNight'),
      vertexShader: /* glsl */`
        varying vec3 vW;
        void main() { vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
      fragmentShader: /* glsl */`
        varying vec3 vW;
        uniform float uTime, uNight;
        ${SKY_GLSL}
        ${FOG_GLSL}
        float h(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        // une file de phares le long d'une rue (a : abscisse, off : écart à l'axe)
        vec3 lane(float a, float off, float id, float dir, vec3 col) {
          float t = a / 17. + dir * uTime * (.32 + .22 * h(vec2(id, dir))) + h(vec2(id, 7.)) * 9.;
          float car = step(.42, h(vec2(floor(t), id * 3.7 + dir)));
          float along = abs(fract(t) - .5) * 17.;
          return col * car * exp(-along * along * .5) * exp(-off * off * .9);
        }
        void main() {
          vec3 V = vW - cameraPosition; float dist = length(V); V /= dist;
          vec2 q = vec2(vW.x, vW.z + 12.) / ${BLOCK.toFixed(1)};
          vec2 sid = floor(q);
          vec2 o = (fract(q) - .5) * ${BLOCK.toFixed(1)}; // écart signé à l'axe de la rue
          float road = max(smoothstep(6.5, 4.5, abs(o.x)), smoothstep(6.5, 4.5, abs(o.y)));
          vec3 c = vec3(.012, .014, .03) + uStreet * uStreetGain * road * .3;
          vec3 w = vec3(1.9, 1.6, 1.2), r = vec3(1.7, .16, .08);
          float g = .4 + uNight * 1.6;
          c += g * (lane(vW.z, o.x + 2.3, sid.x, -1., w) + lane(vW.z, o.x - 2.3, sid.x, 1., r));
          c += g * (lane(vW.x, o.y + 2.3, sid.y + 40., 1., w) + lane(vW.x, o.y - 2.3, sid.y + 40., -1., r));
          c = cityFog(c, vW, V, dist);
          gl_FragColor = vec4(max(c, 0.), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  streets.rotation.x = -Math.PI / 2;
  streets.position.set(0, STREET_Y, -120);
  streets.renderOrder = 3;
  scene.add(streets);

  // --- feux rouges au sommet des flèches
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.Float32BufferAttribute(beacons, 3));
  const beaconPts = new THREE.Points(bGeo, new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uNight: U.uNight, uPx: { value: 2 } },
    vertexShader: /* glsl */`
      uniform float uTime, uPx; varying float vA;
      void main() {
        vA = smoothstep(.2, 1., sin(uTime * 2.1 + position.x * 1.3 + position.z));
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
        gl_PointSize = uPx * clamp(900. / gl_Position.w, 2., 9.);
      }`,
    fragmentShader: /* glsl */`
      uniform float uNight; varying float vA;
      void main() {
        float a = smoothstep(.5, .05, length(gl_PointCoord - .5));
        gl_FragColor = vec4(vec3(3.2, .22, .16) * a * vA * uNight, a * uNight);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  beaconPts.frustumCulled = false;
  beaconPts.renderOrder = 7;
  scene.add(beaconPts);

  const saved = new Map(); // tours abaissées pour laisser passer un parcours

  function restore() {
    for (const [t, keep] of saved) {
      t.parts.forEach(([lot, i], k) => { lot.pos.setY(i, keep[k][0]); lot.size.setY(i, keep[k][1]); });
    }
    if (saved.size) for (const l of [boxes, prisms, spires]) l.touch();
    saved.clear();
  }

  return {
    // abaisse ce qui gênerait la vue ou le vol le long d'un parcours
    clearCorridor(pads) {
      restore();
      const near = (t, a, b) => {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const L = dx * dx + dz * dz || 1;
        const u = Math.max(0, Math.min(1, ((t.x - a.x) * dx + (t.z - a.z) * dz) / L));
        const r = Math.max(t.hw, t.hd);
        return Math.hypot(t.x - (a.x + dx * u), t.z - (a.z + dz * u)) < r * 1.2 + 15;
      };
      const last = pads[pads.length - 1];
      for (const t of towers) {
        if (t.top < -20) continue;
        const hit = pads.some((p, i) => (i && near(t, pads[i - 1], p))
          || (Math.abs(t.x - p.x) < t.hw + p.hw + 6 && Math.abs(t.z - p.z) < t.hd + p.hd + 6))
          || near(t, pads[0], last);
        if (!hit) continue;
        saved.set(t, t.parts.map(([lot, i]) => [lot.pos.getY(i), lot.size.getY(i)]));
        const drop = t.top + 26;
        for (const [lot, i] of t.parts) {
          // le pied reste en place, seul le sommet descend
          const y0 = lot.pos.getY(i);
          const y1 = y0 + lot.size.getY(i) - drop;
          const foot = y0 <= STREET_Y + 0.1 ? y0 : y0 - drop;
          lot.pos.setY(i, foot);
          lot.size.setY(i, Math.max(0.01, y1 - foot));
        }
      }
      for (const l of [boxes, prisms, spires]) l.touch();
    },
    restore,
    update(dpr) {
      beaconPts.material.uniforms.uPx.value = dpr;
      beaconPts.visible = cur.night > 0.05;
    },
  };
}
