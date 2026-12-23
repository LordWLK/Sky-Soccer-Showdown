// Le monde : ciel, ville, notre toit, le toit-stade d'en face, lumières.
// Les pièces vivent dans leurs modules ; ici on les assemble et on expose au
// jeu ce dont il a besoin (distances, gardien, météo, public, podium).
import * as THREE from '../vendor/three.module.min.js';
import { U, cur, applyAmbiance } from './ambiance.js';
import { buildSky } from './sky.js';
import { buildCity, Volumes, STREET_Y } from './city.js';
import {
  GOAL_W, GOAL_H, buildGoal, buildCrowd, turfMaterial, paintLines, ledBand,
  jumbotron, floodlight, cornerFlag, roofSlab,
} from './stadium.js';
import { concreteTexture, helipadTexture, trampoTexture, softDotTexture, numberTexture } from './assets.js';
import { buildFigure } from './players.js';
import { buildObstacles } from './obstacles.js';
import { mergeGeometries } from './geometry.js';

export { GOAL_W, GOAL_H };
export const ROOF_Y = 0;         // surface du toit des tireurs
export const TARGET_ROOF_Y = -3; // surface du toit adverse (léger contrebas)
export const GOAL_SETBACK = 4;   // recul de la ligne de but derrière la façade
export const TARGET_HALF_W = 8;  // demi-largeur du toit adverse
export const TARGET_DEPTH = 20;  // profondeur du toit adverse

// tribune : première marche, profondeur et hauteur d'un rang, nombre de rangs
const STAND = { z: -9.6, run: 1.45, rise: 0.62, rows: 6, halfW: 7.2 };

const NAVY = new THREE.Color('#3a4a80');

export function buildWorld(scene) {
  scene.fog = new THREE.Fog(0xffc98c, 40, 420);
  const sky = buildSky(scene);
  const city = buildCity(scene);

  // ------------------------------------------------------------- lumières --
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  scene.add(hemi);
  // le couchant, face à nous : longues ombres vers la caméra, contours dorés
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 1024);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 7.5, bottom: -5.5, near: 1, far: 110 });
  sun.shadow.normalBias = 0.05;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 3;
  sun.shadow.intensity = 0.8;
  scene.add(sun, sun.target);
  sun.target.position.set(0, 0, 3);
  // les projecteurs de notre toit, dans le dos de la caméra
  const key = new THREE.DirectionalLight(0xffffff, 1);
  key.position.set(7, 13, 17);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 50 });
  key.shadow.normalBias = 0.05;
  key.shadow.bias = -0.0006;
  key.shadow.radius = 5;
  key.shadow.intensity = 0.72; // l'ombre garde de la couleur, même la nuit
  scene.add(key, key.target);
  key.target.position.set(0, 0, 2);

  const ticks = []; // pièces animées en continu : (dt, t) => {}

  // ------------------------------------------------- toit des tireurs -----
  const ours = new THREE.Group();
  {
    const shaft = new Volumes('box', 2);
    shaft.add(0, 8, 32.6, 24.6, STREET_Y, -0.6, { tint: NAVY, seed: 11, style: 2, lit: 0.05, crown: 1 });
    ours.add(shaft.mesh);
    const slab = roofSlab(34, 26, { over: 0, h: 0.6 });
    slab.position.set(0, -0.012, 8);
    ours.add(slab);
    ticks.push(slab.userData.tick);
    const turf = new THREE.Mesh(new THREE.PlaneGeometry(32.8, 24.8), turfMaterial({ stripe: 1.9 }));
    turf.rotation.x = -Math.PI / 2;
    turf.position.set(0, 0.005, 8);
    turf.receiveShadow = true;
    ours.add(turf);
    // marquage : touches, rond et points de frappe du trio
    const lines = paintLines(32.8, 24.8, (g, w, h) => {
      const X = (x) => x + w / 2;
      const Z = (z) => z - 8 + h / 2;
      g.strokeRect(X(-15.2), Z(-4.1), 30.4, 23.6);
      g.beginPath(); g.moveTo(X(-15.2), Z(11.5)); g.lineTo(X(15.2), Z(11.5)); g.stroke();
      g.beginPath(); g.arc(X(0), Z(11.5), 3.6, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(X(0), Z(2.9), 5.6, Math.PI * 1.13, Math.PI * 1.87); g.stroke();
      g.beginPath(); g.arc(X(0), Z(2.9), 0.16, 0, Math.PI * 2); g.fill();
    }, 40);
    lines.position.set(0, 0.012, 8);
    ours.add(lines);
    // projecteurs d'angle, vus de profil au podium et sur grand écran
    for (const [x, z, a] of [[-15.8, 19.6, 2.5], [15.8, 19.6, -2.5], [-15.8, -4, 0.7], [15.8, -4, -0.7]]) {
      const f = floodlight(z > 0 ? 7.5 : 4.4, z > 0 ? 6 : 3, a);
      f.position.set(x, 0, z);
      ours.add(f);
      ticks.push(f.userData.tick);
    }
    ours.add(rooftopProps());
  }
  scene.add(ours);

  // ------------------------------------------------- le toit-stade d'en face
  // Origine : centre du bord avant, au niveau de la pelouse adverse.
  const target = new THREE.Group();
  const shaft = new Volumes('box', 3);
  shaft.add(0, -TARGET_DEPTH / 2, TARGET_HALF_W * 2 - 1.1, TARGET_DEPTH - 1.1, -52, -0.65,
    { tint: new THREE.Color('#42568f'), seed: 23, style: 0, lit: 0.12 });
  shaft.add(0, -TARGET_DEPTH / 2, TARGET_HALF_W * 2 + 7, TARGET_DEPTH + 7, STREET_Y + 3, -52,
    { tint: new THREE.Color('#5a5080'), seed: 31, style: 1, lit: 0.1, crown: 1 });
  target.add(shaft.mesh);
  const slab = roofSlab(TARGET_HALF_W * 2, TARGET_DEPTH, { over: 0, h: 0.66 });
  slab.position.set(0, -0.012, -TARGET_DEPTH / 2);
  target.add(slab);
  ticks.push(slab.userData.tick);
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(TARGET_HALF_W * 2 - 0.3, TARGET_DEPTH - 0.3),
    turfMaterial({ stripe: 1.35, tint: 0x52a94a, tint2: 0x41953f }),
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.set(0, 0.005, -TARGET_DEPTH / 2);
  target.add(pitch);
  const chalk = paintLines(TARGET_HALF_W * 2 - 0.3, 9, (g, w, h) => {
    const X = (x) => x + w / 2;
    const Z = (z) => h + z; // z local : 0 au bord avant, négatif vers la tribune
    g.lineWidth = 0.13;
    g.beginPath(); g.moveTo(X(-7.3), Z(-GOAL_SETBACK)); g.lineTo(X(7.3), Z(-GOAL_SETBACK)); g.stroke();
    g.beginPath(); g.moveTo(X(-7.3), Z(-GOAL_SETBACK)); g.lineTo(X(-7.3), Z(-0.35)); g.stroke();
    g.beginPath(); g.moveTo(X(7.3), Z(-GOAL_SETBACK)); g.lineTo(X(7.3), Z(-0.35)); g.stroke();
    g.beginPath(); g.moveTo(X(-4.3), Z(-GOAL_SETBACK)); g.lineTo(X(-4.3), Z(-1.1)); g.lineTo(X(4.3), Z(-1.1)); g.lineTo(X(4.3), Z(-GOAL_SETBACK)); g.stroke();
    g.beginPath(); g.arc(X(0), Z(-1.9), 0.13, 0, Math.PI * 2); g.fill();
  }, 60);
  chalk.position.set(0, 0.012, -4.5);
  target.add(chalk);

  const duelGoal = buildGoal(true);
  duelGoal.position.set(0, 0, -GOAL_SETBACK);
  target.add(duelGoal);

  // panneaux LED : derrière la cage et le long des touches
  const WORDS = [['SKY LEAGUE', '#ffc93d'], ['ROOFTOP CUP', '#7fe3ff'], ['SKY SOCCER', '#ffffff'], ['GOOOAL', '#ff8f6b']];
  const boards = [
    [15, 0.82, 0, -8.75, 0],
    [7.4, 0.62, -7.72, -4.6, Math.PI / 2],
    [7.4, 0.62, 7.72, -4.6, -Math.PI / 2],
  ].map(([l, h, x, z, ry]) => {
    const b = ledBand(WORDS, l, h);
    b.position.set(x, h / 2 + 0.05, z);
    b.rotation.y = ry;
    target.add(b);
    return b;
  });

  // tribune et public
  const stand = [];
  const seats = [];
  for (let r = 0; r < STAND.rows; r++) {
    const h = STAND.rise * (r + 1);
    const z = STAND.z - STAND.run * (r + 0.5);
    stand.push(new THREE.BoxGeometry(STAND.halfW * 2, h, STAND.run).translate(0, h / 2, z));
    for (let i = 0; i < 23; i++) {
      const x = -STAND.halfW + 0.34 + i * 0.625;
      if (Math.abs(x) < 0.3 || Math.random() < 0.05) continue; // l'allée, et quelques places vides
      seats.push({ x: x + (Math.random() - 0.5) * 0.12, y: h, z: z + 0.1 + (Math.random() - 0.5) * 0.2 });
    }
  }
  const bench = new THREE.Mesh(mergeGeometries(stand), new THREE.MeshLambertMaterial({ color: 0x2c3a73 }));
  target.add(bench);
  const crowd = buildCrowd(seats, ['#ffc93d', '#ffffff', '#2f57d8']);
  target.add(crowd.mesh);

  // écran géant au-dessus de la tribune
  const board = jumbotron(8, 3.55);
  board.group.position.set(0, 7.5, -19.1);
  target.add(board.group);
  target.add(new THREE.Mesh(mergeGeometries([-2.6, 2.6].map((x) => new THREE.CylinderGeometry(0.12, 0.14, 6, 8).translate(x, 3, -19.4))),
    new THREE.MeshLambertMaterial({ color: 0x33406e })));

  for (const [x, z, h, n, a] of [[-7.5, -19.2, 9.6, 6, 0.32], [7.5, -19.2, 9.6, 6, -0.32], [-7.6, -0.6, 3.4, 3, 0.5], [7.6, -0.6, 3.4, 3, -0.5]]) {
    const f = floodlight(h, n, a);
    f.position.set(x, 0, z);
    target.add(f);
    ticks.push(f.userData.tick);
  }
  const flags = [[-7.3, -GOAL_SETBACK], [7.3, -GOAL_SETBACK]].map(([x, z]) => {
    const f = cornerFlag();
    f.position.set(x, 0, z);
    target.add(f);
    return f;
  });

  board.show([{ text: 'SKY SOCCER', size: 92, color: '#ffc93d' }, { text: 'SHOWDOWN', size: 64 }]);

  // gardien des manches avancées, à l'échelle de sa cage
  const keeper = buildFigure({
    id: 'gk', shirt: 0x2f3b6e, shorts: 0x1b2450, socks: 0x2f3b6e, accent: 0xffc93d,
    skin: 0xd9a06b, hair: 0x1e1712, hairStyle: 'crew',
    number: 1, numColor: '#ffc93d', gloves: true, pattern: 'keeper', boot: 0xffc93d,
  });
  keeper.rotation.y = Math.PI;
  keeper.scale.setScalar(0.74);
  keeper.position.set(0, 0, -GOAL_SETBACK + 0.7);
  keeper.visible = false;
  target.add(keeper);
  scene.add(target);

  // ---------------------------------------------------------- interface ---
  const state = {
    distance: 26,          // distance actuelle de la façade cible
    targetZ: -26,
    tod: 0.3,              // heure : 0 = heure dorée, 1 = nuit néon
    todTarget: 0.3,
    veil: { rain: 0, snow: 0, mist: 0 },
    keeper: { active: false, speed: 1, phase: 0, dive: 0, diveDir: 1 },
    duelObs: null,         // obstacles aériens de la manche (Duel/Défis)
    windVisual: 0,         // vent courant : anime les drapeaux
    podium: null,          // podium de champion du Tournoi
    cheer: 0,              // ferveur du public, retombe toute seule
    cheerFloor: 0.05,
  };
  target.position.z = state.targetZ;
  target.position.y = TARGET_ROOF_Y; // le toit visible coïncide avec la physique

  const sunPos = new THREE.Vector3();
  function relight() {
    applyAmbiance(state.tod);
    hemi.color.copy(cur.ambTop);
    hemi.groundColor.copy(cur.ambLow);
    hemi.intensity = cur.ambI * 1.55;
    sun.color.copy(cur.sun);
    sun.intensity = cur.sunI * 1.25;
    sun.visible = cur.sunI > 0.05;
    // jamais tout à fait rasante, sinon les ombres filent à l'infini
    sunPos.copy(U.uSunDir.value);
    sunPos.y = Math.max(0.17, sunPos.y);
    sunPos.normalize().multiplyScalar(52);
    sun.position.set(sunPos.x, sunPos.y, sunPos.z + 3);
    key.color.copy(cur.key);
    key.intensity = cur.keyI * 1.35;
    scene.fog.color.copy(cur.horizon);
    const k = 1 / (cur.fogK / 0.0034);
    scene.fog.near = 34 * Math.min(1, k * k);
    scene.fog.far = 430 * k;
  }
  relight();

  const api = {
    group: target,
    scene,
    setDistance(d, snap = false) {
      state.distance = d;
      state.targetZ = -d;
      if (snap) target.position.z = state.targetZ; // rematch : pas de glissement
    },
    // ligne de but en coordonnées monde (mode Duel)
    goalLineZ() { return target.position.z - GOAL_SETBACK; },
    towerFrontZ() { return target.position.z; },
    towerBackZ() { return target.position.z - TARGET_DEPTH; },
    // surface du toit d'en face sous un point : pelouse, puis gradins
    targetSurfaceAt(x, z) {
      const lz = z - target.position.z;
      if (Math.abs(x) >= TARGET_HALF_W || lz > 0 || lz < -TARGET_DEPTH) return null;
      if (lz > STAND.z || Math.abs(x) > STAND.halfW) return TARGET_ROOF_Y;
      const row = Math.min(STAND.rows - 1, Math.floor((STAND.z - lz) / STAND.run));
      return TARGET_ROOF_Y + STAND.rise * (row + 1);
    },
    inStand(z) { return z - target.position.z < STAND.z; },
    setDuelTargetVisible(v) { target.visible = v; },
    // heure cible (0 → 1), transition douce dans update()
    setDayNight(t, snap = false) {
      state.todTarget = Math.max(0, Math.min(1, t));
      if (snap) { state.tod = state.todTarget; relight(); }
    },
    tod() { return state.tod; }, // lecture (tests, débogage)
    timeOfDay() { return state.tod; },
    setKeeper(active, speed = 1) {
      state.keeper.active = active;
      state.keeper.speed = speed;
      keeper.visible = active;
    },
    keeperActive() { return state.keeper.active; },
    keeperX() { return keeper.position.x; },
    // plongeon d'arrêt : le gardien bascule vers le ballon repoussé
    keeperDive(dir) {
      state.keeper.dive = 1;
      state.keeper.diveDir = dir >= 0 ? 1 : -1;
    },
    // obstacles aériens de la manche en cours (Duel et Défis)
    setDuelObstacles(specs) {
      if (state.duelObs) state.duelObs.dispose();
      state.duelObs = specs && specs.length ? buildObstacles(scene, specs) : null;
    },
    duelColliders() { return state.duelObs ? state.duelObs.colliders : []; },
    // le filet encaisse le but au point d'impact (coordonnées locales)
    punchDuelNet(x = 0, y = 1, power = 1) { duelGoal.userData.punch(x, y, power); },
    setWindVisual(w) {
      state.windVisual = w || 0;
      flags.forEach((f) => f.userData.wind(state.windVisual));
    },
    // météo d'ambiance, aucun effet physique ; les particules sont dans fx
    setWeather(w) { state.weather = w || 'clear'; },
    weather() { return state.weather || 'clear'; },
    // public et écran géant
    cheer(v) { state.cheer = Math.max(state.cheer, v); },
    setMood(floor) { state.cheerFloor = floor; },
    setCrowdColors(list) { crowd.setColors(list); },
    board,
    lights: { sun, key, hemi },

    // podium de champion : trois marches arrondies et la coupe
    buildPodium() {
      this.clearPodium();
      const group = new THREE.Group();
      const mats = {
        gold: new THREE.MeshPhongMaterial({ color: 0xffc233, shininess: 90, specular: 0xfff2c0, emissive: 0x3a2400 }),
        silver: new THREE.MeshPhongMaterial({ color: 0xcfd6ea, shininess: 70, specular: 0xffffff }),
        bronze: new THREE.MeshPhongMaterial({ color: 0xcf8547, shininess: 60, specular: 0xffd9a0 }),
        base: new THREE.MeshLambertMaterial({ color: 0x24316b }),
      };
      const spots = [];
      for (const s of [
        { x: 0, h: 1.5, mat: mats.gold, num: 1 },
        { x: -2.4, h: 1.0, mat: mats.silver, num: 2 },
        { x: 2.4, h: 0.65, mat: mats.bronze, num: 3 },
      ]) {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.16, s.h - 0.1, 36), mats.base);
        drum.position.set(s.x, (s.h - 0.1) / 2, 5.5);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 0.12, 36), s.mat);
        cap.position.set(s.x, s.h - 0.06, 5.5);
        for (const m of [drum, cap]) { m.castShadow = true; m.receiveShadow = true; group.add(m); }
        const num = new THREE.Mesh(
          new THREE.PlaneGeometry(0.62, 0.62),
          new THREE.MeshBasicMaterial({ map: numberTexture(s.num, '#ffffff'), transparent: true }),
        );
        num.position.set(s.x, Math.max(0.34, (s.h - 0.1) / 2), 5.5 + 1.17);
        group.add(num);
        spots.push({ x: s.x, z: 5.5, topY: s.h });
      }
      const pts = [[0.001, 0], [0.42, 0], [0.42, 0.12], [0.2, 0.2], [0.1, 0.36], [0.09, 0.56], [0.2, 0.68], [0.46, 0.92], [0.58, 1.22], [0.6, 1.46], [0.54, 1.46], [0.5, 1.22], [0.3, 0.9], [0.001, 0.78]]
        .map(([x, y]) => new THREE.Vector2(x, y));
      const cup = new THREE.Group();
      cup.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 32), mats.gold));
      for (const side of [-1, 1]) {
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.05, 10, 22, Math.PI * 1.25), mats.gold);
        handle.position.set(side * 0.62, 1.12, 0);
        handle.rotation.z = side > 0 ? -Math.PI * 0.62 : Math.PI * 0.38;
        cup.add(handle);
      }
      cup.traverse((m) => { if (m.isMesh) m.castShadow = true; });
      cup.position.set(0, 0, 7.7);
      group.add(cup);
      const sparkle = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softDotTexture(), color: 0xffdf8a, transparent: true, opacity: 0.6,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      sparkle.position.set(0.3, 1.35, 7.9);
      group.add(sparkle);
      scene.add(group);
      state.podium = { group, sparkle, cup };
      return { spots };
    },
    clearPodium() {
      if (!state.podium) return;
      scene.remove(state.podium.group);
      state.podium.group.traverse((m) => {
        if (m.isMesh || m.isSprite) {
          if (m.isMesh) m.geometry.dispose();
          m.material.map?.dispose();
          m.material.dispose();
        }
      });
      state.podium = null;
    },
    clearCorridor(pads) { city.clearCorridor(pads); },
    restoreCity() { city.restore(); },

    update(dt, t, camera, dpr = 2) {
      U.uTime.value = t;
      // la tour glisse en douceur vers sa nouvelle distance
      target.position.z += (state.targetZ - target.position.z) * Math.min(1, dt * 2.2);
      if (state.duelObs) state.duelObs.update(dt);
      duelGoal.userData.update(dt);
      if (duelGoal.userData.corners) duelGoal.userData.corners.opacity = 0.78 + Math.sin(t * 2.6) * 0.18;
      if (state.podium) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
        state.podium.sparkle.material.opacity = 0.18 + pulse * 0.3;
        state.podium.sparkle.scale.setScalar(1.4 + pulse * 0.9);
        state.podium.cup.rotation.y = t * 0.7;
      }
      // heure et météo : on ne recalcule que si quelque chose bouge
      let moved = Math.abs(state.todTarget - state.tod) > 0.0008;
      if (moved) state.tod += (state.todTarget - state.tod) * Math.min(1, dt * 0.7);
      for (const w of ['rain', 'snow', 'mist']) {
        const goal = state.weather === w ? 1 : 0;
        if (Math.abs(goal - cur[w]) > 0.004) {
          cur[w] += (goal - cur[w]) * Math.min(1, dt * 0.9);
          moved = true;
        } else cur[w] = goal;
      }
      if (moved) relight();
      sky.update(t, camera, dpr);
      city.update(dpr);
      for (const f of ticks) f(dt, t);

      // public : la ferveur retombe vers son niveau de fond
      state.cheer += (state.cheerFloor - state.cheer) * Math.min(1, dt * 0.55);
      crowd.cheer.value += (state.cheer - crowd.cheer.value) * Math.min(1, dt * 7);
      boards.forEach((b) => b.userData.tick(dt, 1 + state.cheer * 2.5));
      board.tick(dt, t);

      if (state.keeper.active) animateKeeper(dt);
    },
  };

  // va-et-vient du gardien le long de sa ligne, plus un plongeon d'arrêt
  function animateKeeper(dt) {
    const K = state.keeper;
    K.phase += dt * K.speed;
    const j = keeper.userData;
    // appuis fléchis, buste vers l'avant, mains prêtes (le pied reste à plat)
    const crouch = (hip, knee) => {
      for (const s of ['l', 'r']) {
        j[`${s}Hip`].rotation.x = hip;
        j[`${s}Knee`].rotation.x = -knee;
        j[`${s}Ank`].rotation.x = knee - hip;
      }
    };
    if (K.dive > 0) {
      K.dive = Math.max(0, K.dive - dt * 1.7);
      const u = 1 - K.dive;
      const d = Math.sin(Math.min(1, u * 1.25) * Math.PI);
      const dir = K.diveDir;
      // il pousse sur sa jambe d'appui, corps tendu vers le ballon
      keeper.rotation.z = dir * d * 1.2;
      keeper.position.y = d * 0.62;
      crouch(0.3 * (1 - d), 0.5 * (1 - d));
      j.lSh.rotation.set(0.35 * (1 - d), 0, -0.55 - 2.2 * d);
      j.rSh.rotation.set(0.35 * (1 - d), 0, 0.55 + 2.2 * d);
      j.lEl.rotation.x = j.rEl.rotation.x = 0.7 * (1 - d);
      j.body.rotation.x = -0.2 * (1 - d);
      return;
    }
    const ph = K.phase;
    keeper.position.x = Math.sin(ph) * (GOAL_W / 2 - 0.6);
    keeper.rotation.z = Math.cos(ph) * 0.07;
    const hop = Math.max(0, Math.sin(ph * 5.2));
    keeper.position.y = hop * 0.08 - 0.05;
    // de temps en temps il se grandit, bras en l'air
    const stretch = Math.max(0, Math.sin(ph * 0.7)) ** 3;
    j.lSh.rotation.set(0.45 - stretch * 0.4, 0, -0.5 - stretch * 1.9 - hop * 0.15);
    j.rSh.rotation.set(0.45 - stretch * 0.4, 0, 0.5 + stretch * 1.9 + hop * 0.15);
    j.lEl.rotation.x = j.rEl.rotation.x = 0.8 - stretch * 0.6;
    crouch(0.42 - stretch * 0.3 + hop * 0.1, 0.72 - stretch * 0.5 + hop * 0.18);
    j.body.rotation.x = -0.24 + stretch * 0.22;
    j.neck.rotation.set(0.16 - stretch * 0.1, Math.sin(ph * 0.9) * 0.3, 0);
  }

  return api;
}

// ce qui traîne sur un toit : bancs, gaines techniques, ballons de rechange
function rooftopProps() {
  const g = new THREE.Group();
  const steel = [];
  const wood = [];
  const box = (list, w, h, d, x, y, z, ry = 0) => list.push(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z));
  for (const s of [-1, 1]) {
    for (const z of [5.5, 9]) { // bancs de touche
      box(wood, 0.5, 0.09, 2.6, s * 13.6, 0.5, z);
      box(wood, 0.09, 0.5, 2.6, s * 13.88, 0.82, z);
      for (const e of [-1, 1]) box(steel, 0.42, 0.46, 0.09, s * 13.62, 0.23, z + e * 1.05);
    }
  }
  box(steel, 2.6, 1.5, 1.8, -12.6, 0.75, 17.4); // centrale d'air
  box(steel, 1.7, 1.1, 1.5, -9.6, 0.55, 18);
  box(steel, 3.2, 2.7, 2.6, 11.8, 1.35, 17.8); // sortie d'escalier
  for (const [list, color] of [[steel, 0x5a6796], [wood, 0xb98153]]) {
    const m = new THREE.Mesh(mergeGeometries(list), new THREE.MeshLambertMaterial({ color }));
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

// ============================================================== PARCOURS ==
// Les trous naissent dans course.js (module pur, testable) ; ici on ne fait
// que les construire. Retourne les plateformes pour la physique et la cage.
const DECO = {
  concrete: { tex: concreteTexture, led: 0xffb347 },
  helipad: { tex: helipadTexture, led: 0xffc93d },
  trampo: { tex: trampoTexture, led: 0x57d4ff },
};

export function buildCourse(scene, hole) {
  const group = new THREE.Group();
  const ticks = [];
  const own = []; // textures propres au trou, à libérer
  const platforms = [
    // le toit de départ fait partie du jeu (un tir trop court y retombe)
    { x: 0, z: 8, topY: 0, hw: 15.5, hd: 11.5, isStart: true },
  ];
  const lot = new Volumes('box', 16);
  group.add(lot.mesh);
  const tints = ['#42568f', '#5a5080', '#3f6a94', '#7a5f7e'];

  function addPlatform(p, deco, i) {
    const w = p.hw * 2;
    const d = p.hd * 2;
    const tint = new THREE.Color(tints[i % tints.length]);
    // la tour est en retrait sous sa dalle : la physique s'arrête au bord visible
    lot.add(p.x, p.z, w - 0.9, d - 0.9, -58 + p.topY, p.topY - 0.6, { tint, seed: 40 + i * 7.7, style: i % 4, lit: 0.12 });
    lot.add(p.x, p.z, w + 5, d + 5, STREET_Y, -58 + p.topY, { tint, seed: 60 + i * 5.1, style: (i + 1) % 4, lit: 0.08 });
    const kind = DECO[deco];
    const slab = roofSlab(w, d, { over: 0, h: 0.62, led: kind ? kind.led : 0xffb347 });
    slab.position.set(p.x, p.topY - 0.012, p.z);
    group.add(slab);
    ticks.push(slab.userData.tick);
    let mat;
    if (kind) {
      const map = kind.tex();
      own.push(map);
      mat = new THREE.MeshLambertMaterial({ map });
    } else mat = turfMaterial({ stripe: 1.35, tint: 0x52a94a, tint2: 0x41953f });
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, d - 0.3), mat);
    top.rotation.x = -Math.PI / 2;
    top.position.set(p.x, p.topY + 0.006, p.z);
    group.add(top);
    // la déco compte pour le jeu : bâche qui relance, héliport bonus
    platforms.push({ x: p.x, z: p.z, topY: p.topY, hw: p.hw, hd: p.hd, deco });
  }

  hole.platforms.forEach((p, i) => addPlatform(p, p.deco, i));

  // toit final : pelouse et cage ouverte vers les tireurs (+z)
  const gp = hole.goal;
  addPlatform(gp, 'grass', hole.platforms.length);
  const goalLineZ = gp.z - 2;
  const chalk = paintLines(gp.hw * 2 - 0.6, gp.hd + 2 - 0.4, (g, w, h) => {
    const X = (x) => x + w / 2;
    const Z = (z) => z + 0.2; // 0 : ligne de but, positif vers les tireurs
    g.lineWidth = 0.13;
    g.strokeRect(X(-gp.hw + 0.8), Z(0), gp.hw * 2 - 1.6, h - 0.8);
    for (const [bw, bd] of [[5.6, 9], [3.4, 3.2]]) {
      g.beginPath(); g.moveTo(X(-bw), Z(0)); g.lineTo(X(-bw), Z(bd)); g.lineTo(X(bw), Z(bd)); g.lineTo(X(bw), Z(0)); g.stroke();
    }
    g.beginPath(); g.arc(X(0), Z(7.5), 0.24, 0, Math.PI * 2); g.fill(); // le point de penalty
  }, 40);
  own.push(chalk.material.map);
  chalk.position.set(gp.x, gp.topY + 0.014, goalLineZ + (gp.hd + 2 - 0.4) / 2 - 0.2);
  group.add(chalk);

  const goal = buildGoal();
  goal.position.set(gp.x, gp.topY, goalLineZ);
  group.add(goal);
  for (const s of [-1, 1]) {
    const f = floodlight(5.2, 4, -s * 0.4);
    f.position.set(gp.x + s * (gp.hw - 0.6), gp.topY, gp.z - gp.hd + 0.6);
    group.add(f);
    ticks.push(f.userData.tick);
  }
  const band = ledBand([['SKY LEAGUE', '#ffc93d'], ['ROOFTOP CUP', '#7fe3ff'], ['SKY SOCCER', '#ffffff']], gp.hw * 2 - 1.6, 0.7);
  band.position.set(gp.x, gp.topY + 0.4, gp.z - gp.hd + 0.35);
  group.add(band);
  ticks.push(band.userData.tick);
  own.push(band.material.map);

  scene.add(group);
  // obstacles et colonnes d'air tirés avec le trou (équité du jour)
  const obs = buildObstacles(scene, hole.obstacles || [], hole.lifts || []);
  return {
    platforms,
    goalInfo: { x: gp.x, lineZ: goalLineZ, roofY: gp.topY, platform: platforms[platforms.length - 1] },
    boxes: platforms.map((p) => ({ x: p.x, z: p.z, hw: p.hw, hd: p.hd })),
    obs,
    punchNet(x = 0, y = 1, power = 1) { goal.userData.punch(x, y, power); },
    update(dt, t) {
      obs.update(dt);
      goal.userData.update(dt);
      for (const f of ticks) f(dt, t);
    },
    dispose() {
      obs.dispose();
      scene.remove(group);
      group.traverse((m) => {
        if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } else if (m.isSprite) m.material.dispose();
      });
      for (const tex of own) tex.dispose();
    },
  };
}
