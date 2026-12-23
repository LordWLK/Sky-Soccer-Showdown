// Le ciel : dôme peint au shader (dégradé, soleil, lune, nuages éclairés par
// le couchant), étoiles, et le dirigeable de la ligue qui croise au loin.
import * as THREE from '../vendor/three.module.min.js';
import { U, SKY_GLSL, cur } from './ambiance.js';
import { roundRect } from './assets.js';

// bruit de valeur raccordable, sommé sur cinq octaves : la matière des nuages
function noiseTexture(size = 256) {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const acc = new Float32Array(size * size);
  let amp = 0.5;
  for (let period = 4; period <= 64; period *= 2) {
    const grid = new Float32Array(period * period);
    for (let i = 0; i < grid.length; i++) grid[i] = rnd();
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * period;
      const y0 = Math.floor(gy);
      let fy = gy - y0;
      fy = fy * fy * (3 - 2 * fy);
      const r0 = (y0 % period) * period;
      const r1 = ((y0 + 1) % period) * period;
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * period;
        const x0 = Math.floor(gx);
        let fx = gx - x0;
        fx = fx * fx * (3 - 2 * fx);
        const c0 = x0 % period;
        const c1 = (x0 + 1) % period;
        const a = grid[r0 + c0] + (grid[r0 + c1] - grid[r0 + c0]) * fx;
        const b = grid[r1 + c0] + (grid[r1 + c1] - grid[r1 + c0]) * fx;
        acc[y * size + x] += (a + (b - a) * fy) * amp;
      }
    }
    amp *= 0.52;
  }
  let lo = 9;
  let hi = -9;
  for (const n of acc) { if (n < lo) lo = n; if (n > hi) hi = n; }
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < acc.length; i++) {
    const n = ((acc[i] - lo) / (hi - lo)) * 255;
    data[i * 4] = n; data[i * 4 + 1] = n; data[i * 4 + 2] = n; data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function buildSky(scene) {
  const noise = noiseTexture();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 24),
    new THREE.ShaderMaterial({
      uniforms: {
        ...['uTime', 'uZenith', 'uUpper', 'uHorizon', 'uGlow', 'uSunDir', 'uSunCol', 'uMoon',
          'uCloudLit', 'uCloudDark', 'uCover', 'uCloudAmt', 'uNight']
          .reduce((o, k) => { o[k] = U[k]; return o; }, {}),
        tNoise: { value: noise },
      },
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.);
          gl_Position = p.xyww; // au fond, derrière tout
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vDir;
        uniform float uTime, uMoon, uCover, uCloudAmt, uNight;
        uniform vec3 uCloudLit, uCloudDark;
        uniform sampler2D tNoise;
        ${SKY_GLSL}
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = skyBase(d);
          float s = max(dot(d, uSunDir), 0.);
          // soleil : disque franc et couronne, il s'éteint en passant l'horizon
          float up = smoothstep(-.09, .02, uSunDir.y);
          c += uSunCol * up * (smoothstep(.99915, .9995, s) * 5. + pow(s, 700.) * .8);
          // lune et son halo
          vec3 md = normalize(vec3(.16, .40, -1.));
          float m = max(dot(d, md), 0.);
          c += uMoon * (smoothstep(.99962, .99975, m) * vec3(1.5, 1.45, 1.3) + pow(m, 260.) * vec3(.13, .15, .26));
          // nuages : nappe en perspective, étirée vers l'horizon comme au couchant
          if (d.y > .015) {
            vec2 uv = d.xz / (d.y + .16) * vec2(.055, .105) + vec2(uTime * .0011, uTime * .0003);
            float n = texture2D(tNoise, uv).r * .68 + texture2D(tNoise, uv * 3.1 + .37).r * .32;
            float cov = smoothstep(uCover, uCover + .22, n);
            vec2 toSun = normalize(uSunDir.xz) * vec2(.055, .105) * .16;
            float n2 = texture2D(tNoise, uv + toSun).r * .68 + texture2D(tNoise, (uv + toSun) * 3.1 + .37).r * .32;
            float lit = clamp(.30 + (n - n2) * 3.4 + pow(s, 26.) * .5, 0., 1.);
            vec3 cc = mix(uCloudDark, uCloudLit, lit);
            cc += uSunCol * up * pow(s, 110.) * .22 * (1. - cov * .6); // tranche dorée près du soleil
            float k = cov * smoothstep(.02, .10, d.y) * (1. - smoothstep(.42, .85, d.y)) * uCloudAmt;
            c = mix(c, cc, k * .92);
          }
          gl_FragColor = vec4(max(c, 0.), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 5; // après les façades : le ciel masqué n'est pas calculé
  scene.add(dome);

  // étoiles : tailles variées, scintillement discret
  const N = 420;
  const pos = new Float32Array(N * 3);
  const aux = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2;
    const e = 0.08 + Math.random() ** 1.3 * 1.35;
    pos[i * 3] = Math.cos(a) * Math.cos(e) * 700;
    pos[i * 3 + 1] = Math.sin(e) * 700;
    pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 700;
    aux[i * 2] = 0.7 + Math.random() ** 3 * 2.4;
    aux[i * 2 + 1] = Math.random() * 40;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute('aux', new THREE.BufferAttribute(aux, 2));
  const stars = new THREE.Points(starGeo, new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uK: { value: 0 }, uPx: { value: 2 } },
    vertexShader: /* glsl */`
      attribute vec2 aux; uniform float uTime, uPx; varying float vA;
      void main() {
        vA = .55 + .45 * sin(uTime * (1. + fract(aux.y) * 2.) + aux.y);
        gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.);
        gl_PointSize = aux.x * uPx;
      }`,
    fragmentShader: /* glsl */`
      uniform float uK; varying float vA;
      void main() {
        float r = length(gl_PointCoord - .5) * 2.;
        float a = smoothstep(1., .1, r);
        gl_FragColor = vec4(vec3(.85, .92, 1.15) * a * vA * uK, a);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  stars.frustumCulled = false;
  stars.renderOrder = 6;
  scene.add(stars);

  // dirigeable : il traverse lentement le ciel, flanc lumineux à la nuit
  const blimp = new THREE.Group();
  {
    const hull = new THREE.MeshLambertMaterial({ color: 0xf4efe6 });
    const navy = new THREE.MeshLambertMaterial({ color: 0x1b2a63 });
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const u = i / 20;
      pts.push(new THREE.Vector2(Math.sin(Math.PI * u ** 0.86) ** 0.72 * 3.1 + 0.001, (u - 0.5) * 17));
    }
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 22), hull);
    body.rotation.z = Math.PI / 2;
    blimp.add(body);
    const cabin = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 2.6, 4, 10), navy);
    cabin.rotation.z = Math.PI / 2;
    cabin.position.set(-0.6, -3.25, 0);
    blimp.add(cabin);
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 0.16), navy);
      const holder = new THREE.Group();
      fin.position.set(7.1, 2.5, 0);
      holder.add(fin);
      holder.rotation.x = (i * Math.PI) / 2 + Math.PI / 4;
      blimp.add(holder);
    }
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#101b4a';
    roundRect(g, 4, 4, 504, 120, 60); g.fill();
    g.fillStyle = '#ffc93d';
    g.font = "700 74px 'Fredoka', system-ui, sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('SKY SOCCER', 256, 69);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const sign = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
    // plaqué sur le flanc bombé, des deux côtés
    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(9.4, 2.35, 12, 6);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const u = x / 17 + 0.5;
        const r = Math.sin(Math.PI * u ** 0.86) ** 0.72 * 3.1 + 0.06;
        p.setZ(i, Math.sqrt(Math.max(0.01, r * r - y * y)));
      }
      const m = new THREE.Mesh(geo, sign);
      m.rotation.y = side > 0 ? 0 : Math.PI;
      blimp.add(m);
    }
    blimp.userData.sign = sign;
  }
  blimp.scale.setScalar(1.25);
  scene.add(blimp);

  return {
    noise,
    update(t, camera, dpr) {
      stars.material.uniforms.uK.value = cur.stars;
      stars.material.uniforms.uPx.value = dpr;
      stars.visible = cur.stars > 0.02;
      // un aller lent d'un bord à l'autre, en vue la moitié du temps
      const u = ((t * 0.0062 + 0.36) % 1) * 2 - 1;
      blimp.position.set(u * 120, 46 + Math.sin(t * 0.17) * 1.6, -205);
      blimp.rotation.set(Math.sin(t * 0.21) * 0.03, Math.PI, Math.sin(t * 0.13) * 0.03);
      const g = 0.9 + cur.night * 1.5;
      blimp.userData.sign.color.setRGB(g, g, g);
    },
  };
}
