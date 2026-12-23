// Rendu : la scène est peinte en haute dynamique, un halo lumineux s'échappe
// de ce qui brille (comète, fenêtres, projecteurs), puis l'étalonnage donne
// la couleur finale. Trois filets de sécurité pour les appareils modestes :
// rendu direct si la haute dynamique manque ou sort une image noire,
// résolution qui s'adapte à la fluidité mesurée, réglage manuel.
import * as THREE from '../vendor/three.module.min.js';

const FS_VERT = /* glsl */`
  in vec3 position;
  in vec2 uv;
  out vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const HEAD = 'precision highp float;\nin vec2 vUv;\nout vec4 o;\n';

// ne garde que ce qui brille, avec une entrée douce ; la valeur est bornée
// pour qu'un pixel isolé très lumineux ne scintille pas
const PREFILTER = `${HEAD}
  uniform sampler2D tSrc; uniform vec2 uPx; uniform float uThr;
  void main() {
    vec3 c = texture(tSrc, vUv + uPx * vec2(-1., -1.)).rgb
      + texture(tSrc, vUv + uPx * vec2(1., -1.)).rgb
      + texture(tSrc, vUv + uPx * vec2(-1., 1.)).rgb
      + texture(tSrc, vUv + uPx * vec2(1., 1.)).rgb;
    c = min(c * .25, vec3(9.));
    float b = max(c.r, max(c.g, c.b));
    float k = uThr * .6;
    float s = clamp(b - uThr + k, 0., 2. * k);
    s = s * s / (4. * k + 1e-4);
    o = vec4(c * max(s, b - uThr) / max(b, 1e-4), 1.);
  }`;

const DOWN = `${HEAD}
  uniform sampler2D tSrc; uniform vec2 uPx;
  void main() {
    vec3 c = texture(tSrc, vUv).rgb * 4.;
    c += texture(tSrc, vUv - uPx).rgb + texture(tSrc, vUv + uPx).rgb;
    c += texture(tSrc, vUv + vec2(uPx.x, -uPx.y)).rgb + texture(tSrc, vUv + vec2(-uPx.x, uPx.y)).rgb;
    o = vec4(c / 8., 1.);
  }`;

// remontée : chaque niveau s'ajoute au suivant, le halo est large et doux
const UP = `${HEAD}
  uniform sampler2D tSrc; uniform sampler2D tAdd; uniform vec2 uPx; uniform float uSpread;
  void main() {
    vec3 c = texture(tSrc, vUv + vec2(-uPx.x * 2., 0.)).rgb;
    c += texture(tSrc, vUv + vec2(-uPx.x, uPx.y)).rgb * 2.;
    c += texture(tSrc, vUv + vec2(0., uPx.y * 2.)).rgb;
    c += texture(tSrc, vUv + uPx).rgb * 2.;
    c += texture(tSrc, vUv + vec2(uPx.x * 2., 0.)).rgb;
    c += texture(tSrc, vUv + vec2(uPx.x, -uPx.y)).rgb * 2.;
    c += texture(tSrc, vUv + vec2(0., -uPx.y * 2.)).rgb;
    c += texture(tSrc, vUv - uPx).rgb * 2.;
    o = vec4(c / 12. * uSpread + texture(tAdd, vUv).rgb, 1.);
  }`;

const COMPOSITE = `${HEAD}
  uniform sampler2D tScene; uniform sampler2D tBloom;
  uniform float uBloom, uExposure, uSat, uVig, uTime, uAspect, uFlash, uRush;
  uniform vec3 uShadow, uLight, uFlashCol;
  vec3 filmic(vec3 x) { // courbe filmique : hautes lumières qui dorent sans brûler
    return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.);
  }
  void main() {
    vec3 c = texture(tScene, vUv).rgb;
    // élan de la frappe : les bords filent vers le centre
    if (uRush > .004) {
      vec2 d = (vUv - vec2(.5, .52)) * uRush;
      float m = smoothstep(.12, .75, length((vUv - .5) * vec2(uAspect, 1.)));
      vec3 r = c;
      for (int i = 1; i < 5; i++) r += texture(tScene, vUv - d * float(i) * .02).rgb;
      c = mix(c, r / 5., m);
    }
    vec3 b = texture(tBloom, vUv).rgb;
    c = c + b * uBloom;
    vec2 q = (vUv - .5) * vec2(mix(1., uAspect, .45), 1.);
    float v = smoothstep(.95, .28, length(q));
    c *= mix(1. - uVig, 1., v);
    c = filmic(c * uExposure);
    float l = dot(c, vec3(.2126, .7152, .0722));
    c = mix(vec3(l), c, uSat);
    c = mix(c * uShadow, c * uLight, smoothstep(.0, .75, l));
    c = mix(c, uFlashCol, uFlash * (.35 + .65 * smoothstep(.9, .1, length(q))));
    c = clamp(c, 0., 1.);
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
    // trame imperceptible : pas de marches visibles dans les dégradés du ciel
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(uTime) * 61., vec2(.06711056, .00583715))));
    o = vec4(c + (n - .5) / 255., 1.);
  }`;

function hdrSupported() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ok = !!(gl && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')));
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch { return false; }
}

// paliers de qualité : [résolution, anticrénelage, halo, ombres]
const STEPS = [
  { scale: 1, samples: 4, bloom: 5 },
  { scale: 0.86, samples: 4, bloom: 5 },
  { scale: 0.75, samples: 2, bloom: 4 },
  { scale: 0.62, samples: 0, bloom: 4 },
];

export function createRender(container) {
  const canHdr = hdrSupported();
  const renderer = new THREE.WebGLRenderer({
    antialias: !canHdr, powerPreference: 'high-performance', stencil: false,
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // le repli sans halo passe par la courbe filmique intégrée
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  // --- plein écran : un seul triangle, un matériau par passe
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new THREE.Mesh(tri);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCam = new THREE.Camera();
  const pass = (fragmentShader, uniforms) => new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: FS_VERT, fragmentShader, uniforms,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const v2 = () => ({ value: new THREE.Vector2() });
  const mats = {
    pre: pass(PREFILTER, { tSrc: { value: null }, uPx: v2(), uThr: { value: 1 } }),
    down: pass(DOWN, { tSrc: { value: null }, uPx: v2() }),
    up: pass(UP, { tSrc: { value: null }, tAdd: { value: null }, uPx: v2(), uSpread: { value: 1 } }),
    out: pass(COMPOSITE, {
      tScene: { value: null }, tBloom: { value: null },
      uBloom: { value: 0.5 }, uExposure: { value: 1 }, uSat: { value: 1.08 }, uVig: { value: 0.34 },
      uTime: { value: 0 }, uAspect: { value: 1 }, uFlash: { value: 0 }, uRush: { value: 0 },
      uShadow: { value: new THREE.Color(0.96, 0.98, 1.06) }, uLight: { value: new THREE.Color(1.02, 1, 0.97) },
      uFlashCol: { value: new THREE.Color(1, 1, 1) },
    }),
  };

  let hdr = canHdr;
  let sceneRT = null;
  let chain = []; // [{ down, up, w, h }]
  let step = 0;
  let forced = null; // réglage manuel : 'high' | 'light' | null (auto)
  let W = 1;
  let H = 1;

  function dispose() {
    sceneRT?.dispose();
    for (const l of chain) { l.down.dispose(); l.up.dispose(); }
    sceneRT = null;
    chain = [];
  }

  function build() {
    dispose();
    const q = STEPS[step];
    const cap = forced === 'light' ? 1.5 : 2;
    const ratio = Math.max(0.75, Math.min(window.devicePixelRatio || 1, cap) * q.scale);
    renderer.setPixelRatio(ratio);
    renderer.setSize(W, H);
    if (!hdr) return;
    const pw = Math.max(2, Math.floor(W * ratio));
    const ph = Math.max(2, Math.floor(H * ratio));
    sceneRT = new THREE.WebGLRenderTarget(pw, ph, {
      type: THREE.HalfFloatType, samples: q.samples, depthBuffer: true, stencilBuffer: false,
    });
    let w = pw;
    let h = ph;
    for (let i = 0; i < q.bloom; i++) {
      w = Math.max(2, w >> 1);
      h = Math.max(2, h >> 1);
      const opt = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false };
      chain.push({ down: new THREE.WebGLRenderTarget(w, h, opt), up: new THREE.WebGLRenderTarget(w, h, opt), w, h });
    }
  }

  function draw(mat, target) {
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCam);
  }

  function bloom() {
    const { pre, down, up } = mats;
    pre.uniforms.tSrc.value = sceneRT.texture;
    pre.uniforms.uPx.value.set(0.5 / chain[0].w, 0.5 / chain[0].h);
    draw(pre, chain[0].down);
    for (let i = 1; i < chain.length; i++) {
      down.uniforms.tSrc.value = chain[i - 1].down.texture;
      down.uniforms.uPx.value.set(0.5 / chain[i].w, 0.5 / chain[i].h);
      draw(down, chain[i].down);
    }
    let src = chain[chain.length - 1].down;
    for (let i = chain.length - 2; i >= 0; i--) {
      up.uniforms.tSrc.value = src.texture;
      up.uniforms.tAdd.value = chain[i].down.texture;
      up.uniforms.uPx.value.set(0.5 / chain[i + 1].w, 0.5 / chain[i + 1].h);
      draw(up, chain[i].up);
      src = chain[i].up;
    }
    return src.texture;
  }

  // image noire alors que la scène est éclairée : certains pilotes mobiles
  // acceptent la haute dynamique sans savoir la relire — on bascule en direct
  let probe = 3;
  function sanity() {
    if (!hdr || probe <= 0) return;
    probe -= 1;
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    let sum = 0;
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    for (let i = 1; i < 6; i++) {
      gl.readPixels((w * i) / 6 | 0, (h * i) / 6 | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      sum += px[0] + px[1] + px[2];
    }
    if (sum > 12) { probe = 0; return; }
    if (probe === 0) api.fallback('image noire');
  }

  // --- fluidité : la résolution baisse si l'appareil peine. Un plafond fixe
  // (mode économie d'énergie à 30 images/s) ne répond pas à la baisse : dans
  // ce cas on revient à la pleine qualité et on n'y touche plus.
  const pace = { acc: 0, n: 0, calm: 0, locked: false, before: 0 };
  function adapt(ms) {
    if (forced || pace.locked || ms > 250) return; // onglet caché, reprise…
    pace.acc += ms;
    pace.n += 1;
    if (pace.n < 50) return;
    const avg = pace.acc / pace.n;
    pace.acc = 0;
    pace.n = 0;
    if (avg <= 21) { pace.before = 0; return; }
    if (pace.before && avg > pace.before * 0.93) { // la baisse n'a rien changé
      pace.locked = true;
      step = Math.max(0, step - 1);
      build();
      return;
    }
    if (step < STEPS.length - 1) {
      pace.before = avg;
      step += 1;
      build();
    } else pace.locked = true;
  }

  const api = {
    renderer,
    canvas: renderer.domElement,
    look: mats.out.uniforms, // étalonnage piloté par l'heure du jour
    get hdr() { return hdr; },
    get quality() { return { step, forced, hdr, ...STEPS[step] }; },
    setThreshold(v) { mats.pre.uniforms.uThr.value = v; },
    // 'auto' | 'high' | 'light'
    setQuality(q) {
      forced = q === 'high' || q === 'light' ? q : null;
      step = q === 'light' ? 2 : 0;
      Object.assign(pace, { acc: 0, n: 0, locked: false, before: 0 });
      build();
    },
    fallback(why) {
      if (!hdr) return;
      console.warn(`Rendu direct (${why})`);
      hdr = false;
      document.body.classList.add('no-post');
      build();
    },
    resize(w, h) {
      if (w === W && h === H) return;
      W = w;
      H = h;
      mats.out.uniforms.uAspect.value = w / h;
      build();
    },
    adapt,
    render(scene, camera, time) {
      if (!hdr) {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
        return;
      }
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);
      const u = mats.out.uniforms;
      u.tScene.value = sceneRT.texture;
      u.tBloom.value = bloom();
      u.uTime.value = time % 97;
      draw(mats.out, null);
      sanity();
    },
  };
  if (!canHdr) document.body.classList.add('no-post');
  return api;
}
