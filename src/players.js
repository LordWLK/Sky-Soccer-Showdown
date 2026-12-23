// Les tireurs : planches (les vies), animation, humeurs. Le corps vient de
// figure.js ; ici on ne fait que le mettre en scène. Chaque attitude est une
// « pose » (quelques angles), et l'on glisse toujours de l'une à l'autre.
import * as THREE from '../vendor/three.module.min.js';
import { buildFigure } from './figure.js';
import { blobTexture, plankTexture } from './assets.js';

export { buildFigure };

const PLANK_T = 0.14;   // épaisseur d'une planche
const PLANK_W = 2.15;
const PLANK_D = 0.66;
const CELEB_T = 1.9;    // durée d'une célébration signature
const REACT_T = 1.7;    // durée d'une réaction (dépit, ronchon)
const THIGH = 0.505;
const SHIN = 0.5;
const ROOT_Y = 1.16;
export const STRIKE_T = 0.2; // le ballon part tant après le début du geste

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (u) => u * u * (3 - 2 * u);
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

const CHANNELS = [
  'drop', 'sway', 'tilt', 'lean', 'twist', 'side', 'chestX',
  'lSh', 'lShY', 'lShZ', 'rSh', 'rShY', 'rShZ', 'lEl', 'lElZ', 'rEl', 'rElZ',
  'lHip', 'lHipZ', 'rHip', 'rHipZ', 'lKnee', 'rKnee', 'lAnk', 'rAnk',
];
const REST = Object.fromEntries(CHANNELS.map((c) => [c, 0]));
REST.lAnk = -0.35;
REST.rAnk = -0.35;

// flexion des deux jambes, pieds à plat
const crouch = (a) => ({ lHip: a, rHip: a, lKnee: -2 * a, rKnee: -2 * a });

// place du tireur par rapport au ballon : un pas à gauche et en retrait,
// tourné vers lui (droitier) — le ballon reste visible depuis la caméra
const STANCE = { x: -0.56, z: 0.12, yaw: -0.3 };
const STRIKE = { x: -0.16, z: -0.03, yaw: -0.06 };

// ----------------------------------------------------------------- planches
let PLANK_GEO = null;
let HALF_GEO = null;
const WOOD = [0xc99462, 0xb67f4e, 0xd8a672];
function plankGeometry(w) {
  // chanfrein discret : la tranche accroche la lumière
  const b = 0.018;
  const h = (PLANK_T - 0.016) / 2;
  const s = new THREE.Shape();
  const x = w / 2 - b;
  const y = PLANK_D / 2 - b;
  s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: h * 2 - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 1,
  });
  g.translate(0, 0, -(h - b));
  g.rotateX(-Math.PI / 2);
  // le fil du bois suit la longueur
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / PLANK_W + 0.5, (p.getZ(i) + p.getY(i) * 0.9) / PLANK_D + 0.5);
  return g;
}

export class Shooter {
  constructor(scene, nation, x, isPlayer, opts = {}) {
    this.scene = scene;
    this.nation = nation;
    this.isPlayer = isPlayer;
    this.homeX = x;
    this.homeZ = opts.z ?? 3.5;
    this.alive = true;
    this.lives = 3;
    this.score = 0;
    this.kickT = -1;
    this.kickPow = 0.6;
    this.wobbleT = -1;
    this.celebrateT = -1;
    this.reactT = -1;
    this.falling = null;
    this.podiumMode = false;
    this.facing = 0;            // 0 : vers la cage, π : vers la caméra
    this.turn = 0;
    this.aimYaw = 0;
    this.aimPow = 0;
    this.aimBlend = 0;
    this.aimActive = false;
    this.lookTarget = null;
    this.gazeT = 1 + Math.random() * 2;
    this.gazeYaw = 0;
    this.gazePitch = 0;
    this.mood = 'neutral';
    this.moodHold = 0;
    this.blinkT = 1 + Math.random() * 3;
    this.phase = Math.random() * 9;
    this.manner = Math.floor(Math.random() * 3); // attitude de repos du moment
    this.off = { x: STANCE.x, y: 0, z: STANCE.z, yaw: STANCE.yaw };
    this.pose = { ...REST };
    this.neck = { yaw: 0, pitch: 0, roll: 0 };

    this.group = new THREE.Group();
    this.group.position.set(x, 0, this.homeZ);
    scene.add(this.group);

    this.planks = [];
    this.planksGroup = new THREE.Group();
    this.group.add(this.planksGroup);
    if (opts.planks !== false) {
      PLANK_GEO ||= plankGeometry(PLANK_W);
      // 3 planches = 3 vies : la pile raconte exactement la règle
      for (let i = 0; i < 3; i++) {
        const plank = new THREE.Mesh(PLANK_GEO, new THREE.MeshLambertMaterial({ color: WOOD[i], map: plankTexture() }));
        plank.position.set((Math.random() - 0.5) * 0.16 - 0.14, PLANK_T / 2 + i * PLANK_T, 0.08 + (Math.random() - 0.5) * 0.1);
        plank.rotation.y = (i - 1) * 0.16 + (Math.random() - 0.5) * 0.24;
        plank.castShadow = true;
        plank.receiveShadow = true;
        this.planks.push(plank);
        this.planksGroup.add(plank);
      }
    }
    this.figureY = this.pileTop();

    this.figure = buildFigure(nation, { captain: isPlayer });
    // gabarit propre à la nation : taille et carrure (origine aux pieds)
    const b = nation.build || { h: 1, w: 1 };
    this.figure.scale.set(b.w, b.h, b.w);
    this.group.add(this.figure);

    // ombre de contact : assoit le personnage sur son toit, même de nuit
    this.blob = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.group.add(this.blob);
    this.update(0, 0);
  }

  dispose() {
    this.scene.remove(this.group);
    this.figure.userData.dispose();
    this.blob.geometry.dispose();
    this.blob.material.dispose();
    for (const p of this.planks) p.material.dispose();
  }

  pileTop() { return this.planksGroup.visible ? this.planks.length * PLANK_T : 0; }

  // position de départ du ballon, posé sur la pelouse devant le tireur (Duel)
  ballStart(r) { return new THREE.Vector3(this.homeX, r, this.homeZ - 0.6); }

  // Parcours : se placer derrière le ballon, tourné vers `heading`
  // (0 = plein -z, positif vers +x, même convention que la visée).
  standAt(ballPos, groundY, heading) {
    this.group.position.set(ballPos.x - Math.sin(heading) * 0.6, groundY, ballPos.z + Math.cos(heading) * 0.6);
    this.group.rotation.y = -heading;
  }

  // position du visage dans le monde, pour la caméra et les effets
  headWorld(out = new THREE.Vector3()) { return this.figure.userData.faceMesh.getWorldPosition(out); }

  startKick(power = 0.6) {
    this.kickT = 0;
    this.kickPow = clamp(power, 0, 1);
    this.reactT = -1;
  }

  // pose de visée : penché du côté visé, genoux fléchis, bras en balancier
  // (yaw = null quand ce tireur n'est pas en train de viser)
  setAimPose(yaw, power = 0.5) {
    this.aimActive = yaw !== null && yaw !== undefined;
    if (this.aimActive) { this.aimYaw = yaw; this.aimPow = power; }
  }

  // le visage raconte l'état : focus (visée), joie, dépit, panique
  setMood(mood, hold = 0) {
    this.moodHold = hold;
    if (mood === this.mood) return;
    this.mood = mood;
    this.blinking = false;
    this.figure.userData.setFace(mood);
  }

  celebrate() {
    this.celebrateT = 0;
    this.reactT = -1;
    this.celebrateKind = this.nation.celebration || 'arms';
    // face à la caméra ou sur la marche étroite du podium : pas de glissade
    // ni de grand saut, un geste sur place de la même énergie
    if (this.podiumMode || this.facing > 1) {
      if (this.celebrateKind === 'slide') this.celebrateKind = 'arms';
      if (this.celebrateKind === 'leap') this.celebrateKind = 'punch';
    }
    this.setMood('joy', CELEB_T + 0.8);
  }

  // réaction hors célébration : 'dismay' (mains sur la tête après un raté),
  // 'grumble' (bras croisés quand un rival marque), 'wave' (salut au public)
  react(kind) {
    if (this.celebrateT >= 0 || this.falling) return;
    this.reactT = this.kickT >= 0 ? -0.5 : 0; // laisse finir le geste de frappe
    this.reactKind = kind;
    if (kind === 'wave') this.setMood('joy', REACT_T);
  }

  breakPlank(fx) {
    this.lives -= 1;
    const plank = this.planks.pop();
    if (plank) {
      // elle casse en deux : les moitiés s'écartent, les éclats volent
      HALF_GEO ||= plankGeometry(PLANK_W / 2);
      const at = plank.getWorldPosition(new THREE.Vector3());
      const ry = this.group.rotation.y + plank.rotation.y;
      this.planksGroup.remove(plank);
      for (const s of [-1, 1]) {
        const half = new THREE.Mesh(HALF_GEO, plank.material.clone());
        half.castShadow = true;
        half.rotation.y = ry;
        const o = new THREE.Vector3(s * PLANK_W * 0.26, 0, 0).applyAxisAngle(UP, ry);
        fx.tumble(half, at.clone().add(o), new THREE.Vector3(o.x * 5 + (Math.random() - 0.5), 4.4 + Math.random() * 1.6, 2.2 + Math.random() * 2));
      }
      fx.splinters?.(at, 16);
      plank.material.dispose();
    }
    this.wobbleT = 0;
    this.setMood('sad', 2.2);
    return this.lives;
  }

  fallOff(fx) {
    this.alive = false;
    while (this.planks.length) {
      const plank = this.planks.pop();
      const at = plank.getWorldPosition(new THREE.Vector3());
      this.planksGroup.remove(plank);
      fx.tumble(plank, at, new THREE.Vector3((Math.random() - 0.5) * 7, 3 + Math.random() * 4, (Math.random() - 0.5) * 6));
    }
    this.setMood('panic', 9);
    this.blob.visible = false;
    // bascule cartoon : assez d'élan pour passer le bord du toit avant de chuter
    this.falling = {
      vel: new THREE.Vector3((Math.random() - 0.5) * 2, 7.4, -(8.6 + this.homeZ * 1.7)),
      spin: 2.4 + Math.random() * 1.4, t: 0,
    };
  }

  // remet sur pied (podium : un finaliste tombé revient saluer)
  revive() {
    this.falling = null;
    this.group.visible = true;
    this.blob.visible = true;
    this.figure.rotation.x = 0;
    this.kickT = -1;
    this.celebrateT = -1;
    this.reactT = -1;
    this.wobbleT = -1;
    this.lookTarget = null;
  }

  update(dt, t) {
    const f = this.figure;
    const j = f.userData;
    if (this.falling) {
      const F = this.falling;
      F.t += dt;
      F.vel.y -= 22 * dt;
      // le bord franchi, l'élan s'éteint : il tombe droit vers la rue
      if (this.group.position.z < -6) F.vel.z *= Math.exp(-dt * 3);
      this.group.position.addScaledVector(F.vel, dt);
      f.rotation.x -= F.spin * dt;
      // moulinets affolés
      const w = Math.sin(F.t * 19);
      const w2 = Math.sin(F.t * 17 + 1);
      this.blend({
        lShZ: -2.1 + w * 0.7, rShZ: 2.1 + w2 * 0.7, lSh: w2 * 0.6, rSh: w * 0.6, lElZ: w * 0.5, rElZ: w2 * 0.5,
        lHip: 0.5 + w * 0.7, rHip: 0.5 - w * 0.7, lKnee: -0.9 - w2 * 0.4, rKnee: -0.9 + w2 * 0.4, lean: 0.15, side: w2 * 0.12,
      }, dt, 16);
      this.neck.pitch += (0.2 - this.neck.pitch) * Math.min(1, dt * 8);
      this.apply(j, 0);
      if (this.group.position.y < -70) this.group.visible = false;
      return;
    }

    this.moods(dt);
    this.aimBlend += ((this.aimActive ? 1 : 0) - this.aimBlend) * (1 - Math.exp(-dt * 8));
    // repose en douceur sur la pile restante (après un bris de planche)
    this.figureY += (this.pileTop() - this.figureY) * (1 - Math.exp(-dt * 9));

    // où se tenir : prise d'appel, à l'élan, ou centré (podium, face caméra)
    const centered = this.podiumMode || this.facing > 1 || this.juggling;
    const home = centered ? { x: 0, y: 0, z: 0, yaw: 0 } : { ...STANCE, y: 0 };
    if (!centered) {
      // on tourne autour du ballon avec la visée, sans quitter les planches
      home.yaw -= this.aimYaw * 0.8 * this.aimBlend;
      home.x -= Math.sin(this.aimYaw) * 0.3 * this.aimBlend;
    }
    let kOff = 7;
    let pose;
    let rate = 9;
    let lift = 0;
    let look = null; // regard imposé par l'action [lacet, tangage]

    if (this.kickT >= 0) {
      this.kickT += dt;
      const k = this.kickT;
      ({ pose, rate, lift } = this.kickPose(k));
      if (k < 0.62) {
        const u = ease(seg(k, 0, STRIKE_T * 0.8));
        home.x += (STRIKE.x - STANCE.x) * u;
        home.z += (STRIKE.z - STANCE.z) * u;
        home.yaw += (STRIKE.yaw - STANCE.yaw) * u;
        kOff = 26;
      }
      if (k < STRIKE_T) look = [-0.3, -0.55]; // les yeux sur le ballon
      if (k > 1.15) this.kickT = -1;
    } else if (this.celebrateT >= 0) {
      this.celebrateT += dt;
      const c = this.celebrateT;
      const r = this.celebratePose(c);
      ({ pose } = r);
      rate = r.rate ?? 13;
      lift = r.lift || 0;
      look = r.look || null;
      home.x += r.x || 0;
      home.z += r.z || 0;
      home.y += r.y || 0;
      home.yaw += r.yaw || 0;
      kOff = r.kOff ?? 12;
      if (c > CELEB_T) {
        this.celebrateT = -1;
        this.off.yaw = Math.atan2(Math.sin(this.off.yaw), Math.cos(this.off.yaw));
        if (Math.abs(this.off.z - STANCE.z) > 0.6) this.backT = 0; // retour d'un bond sur les planches
      }
    } else if (this.reactT > -1) {
      this.reactT += dt;
      if (this.reactT < 0) pose = this.idlePose(t);
      else {
        ({ pose, look } = this.reactPose(this.reactT));
        rate = 11;
        if (this.reactT > REACT_T) this.reactT = -1;
      }
    } else if (this.juggling) {
      ({ pose, look } = this.jugglePose(dt));
      rate = 16;
    } else {
      pose = this.idlePose(t);
    }
    if (this.wobbleT >= 0) { // la planche cède : moulinets pour garder l'équilibre
      this.wobbleT += dt;
      const w = 1 - seg(this.wobbleT, 0.35, 0.8);
      const a = this.wobbleT * 15;
      pose = {
        ...pose, ...crouch(0.34 * w), lean: Math.sin(a * 0.7) * 0.25 * w, side: Math.sin(a * 0.9) * 0.16 * w,
        lShZ: -1.5 * w, rShZ: 1.5 * w, lSh: Math.sin(a) * 1.3 * w, rSh: Math.cos(a) * 1.3 * w,
      };
      rate = 18;
      if (this.wobbleT > 0.8) this.wobbleT = -1;
    }
    this.blend(pose, dt, rate);

    // retour au point de départ après une glissade : un petit bond
    if (this.backT !== undefined) {
      this.backT += dt;
      lift += Math.sin(seg(this.backT, 0, 0.5) * Math.PI) * 0.5;
      if (this.backT > 0.5) this.backT = undefined;
    }
    const kk = dt ? 1 - Math.exp(-dt * kOff) : 1;
    for (const c of ['x', 'y', 'z', 'yaw']) this.off[c] += (home[c] - this.off[c]) * kk;
    this.turn += (this.facing - this.turn) * (dt ? 1 - Math.exp(-dt * 6.5) : 1);
    f.position.set(this.off.x, Math.max(0, this.figureY + this.off.y) + lift, this.off.z);
    f.rotation.set(0, this.off.yaw + this.turn, 0);

    this.gaze(dt, t, look);
    this.apply(j, Math.abs(this.facing - this.turn) > 0.5 ? Math.abs(Math.sin(t * 14)) * 0.05 : 0);

    // l'ombre suit les pieds et s'allège quand il saute
    const piled = this.pileTop() > 0 && Math.abs(this.off.z) < 0.6;
    this.blob.position.set(piled ? -0.1 : f.position.x, 0.02, piled ? 0.08 : f.position.z);
    const s = 1 - Math.min(0.4, lift * 0.35);
    this.blob.scale.set((piled ? 2.9 : 1.5) * s, (piled ? 1.5 : 1.35) * s, 1);
    this.blob.material.opacity = 0.6 * (1 - Math.min(0.6, lift * 0.6));
  }

  // -------------------------------------------------------------- moteur ---
  blend(target, dt, rate) {
    const k = dt ? 1 - Math.exp(-dt * rate) : 1;
    for (const c of CHANNELS) this.pose[c] += ((target[c] ?? REST[c]) - this.pose[c]) * k;
  }

  apply(j, step) {
    const p = this.pose;
    j.root.rotation.x = p.tilt;
    j.body.rotation.set(p.lean * 0.55, p.twist * 0.5, p.side * 0.55);
    j.chest.rotation.set(p.lean * 0.45 + p.chestX, p.twist * 0.5, p.side * 0.45);
    j.neck.rotation.set(this.neck.pitch - p.lean * 0.5 - p.tilt * 0.6, this.neck.yaw - p.twist * 0.6, this.neck.roll - p.side * 0.6);
    // bras légèrement écartés au repos
    j.lSh.rotation.set(p.lSh, p.lShY, p.lShZ - 0.13);
    j.rSh.rotation.set(p.rSh, p.rShY, p.rShZ + 0.13);
    j.lEl.rotation.set(p.lEl, 0, p.lElZ);
    j.rEl.rotation.set(p.rEl, 0, p.rElZ);
    // les jambes compensent le transfert d'appui ; écart naturel des pieds
    const lz = p.lHipZ - 0.05 - p.sway;
    const rz = p.rHipZ + 0.05 - p.sway;
    j.lHip.rotation.set(p.lHip, 0, lz);
    j.rHip.rotation.set(p.rHip, 0, rz);
    j.lKnee.rotation.x = p.lKnee;
    j.rKnee.rotation.x = p.rKnee;
    // la jambe d'appui porte le corps : le bassin descend quand elle plie
    const len = (h, k, z) => (THIGH * Math.cos(h + p.tilt) + SHIN * Math.cos(h + p.tilt + k)) * Math.cos(z);
    const L = len(p.lHip, p.lKnee, lz);
    const R = len(p.rHip, p.rKnee, rz);
    const best = Math.max(L, R);
    j.root.position.set(p.sway, ROOT_Y - (THIGH + SHIN - best) + p.drop + step, 0);
    // semelle à plat pour le pied posé, pointe tendue pour le pied en l'air
    const ank = (own, h, k, extra) => {
      const down = 1 - clamp((best - own) / 0.14, 0, 1);
      return down * -(h + k + p.tilt) + (1 - down) * extra;
    };
    j.lAnk.rotation.set(ank(L, p.lHip, p.lKnee, p.lAnk), 0, -lz);
    j.rAnk.rotation.set(ank(R, p.rHip, p.rKnee, p.rAnk), 0, -rz);
  }

  moods(dt) {
    if (this.moodHold > 0) {
      this.moodHold -= dt;
      if (this.moodHold <= 0 && this.mood !== 'neutral') this.setMood('neutral');
    }
    // la concentration s'affiche pendant la visée (sans écraser joie/dépit)
    if (this.aimActive && this.moodHold <= 0 && this.mood !== 'focus') this.setMood('focus');
    if (!this.aimActive && this.kickT < 0 && this.mood === 'focus') this.setMood('neutral');
    // clignements
    this.blinkT -= dt;
    if (this.blinkT > 0) return;
    if (this.blinking) {
      this.blinking = false;
      this.blinkT = Math.random() < 0.18 ? 0.16 : 1.6 + Math.random() * 3.4;
      this.figure.userData.setFace(this.mood);
    } else if (this.mood === 'joy' || this.mood === 'panic') this.blinkT = 1;
    else {
      this.blinking = true;
      this.blinkT = 0.1;
      this.figure.userData.setFace('blink');
    }
  }

  // regard : suit lookTarget (ballon en vol, ballon visé), sinon la tête se
  // promène — un coup d'œil au vide, aux rivaux, droit devant
  gaze(dt, t, forced) {
    let yaw;
    let pitch;
    let k = 7;
    if (forced) { [yaw, pitch] = forced; k = 11; } else if (this.lookTarget) {
      const headY = this.group.position.y + this.figure.position.y + 2.3 * this.figure.scale.y;
      const cos = Math.cos(this.group.rotation.y);
      const sin = Math.sin(this.group.rotation.y);
      const gx = this.lookTarget.x - this.group.position.x;
      const gz = this.lookTarget.z - this.group.position.z;
      // repère du groupe, puis angle par rapport à l'orientation du corps
      const lx = gx * cos - gz * sin - this.off.x;
      const lz = gx * sin + gz * cos - this.off.z;
      const turn = Math.atan2(lx, -lz) + this.off.yaw + this.turn;
      yaw = clamp(-Math.atan2(Math.sin(turn), Math.cos(turn)), -0.95, 0.95);
      pitch = clamp(Math.atan2(this.lookTarget.y - headY, Math.hypot(lx, lz)), -0.7, 0.55);
      k = 9;
    } else {
      this.gazeT -= dt;
      if (this.gazeT <= 0) {
        this.gazeT = 1.2 + Math.random() * 2.8;
        this.gazeYaw = (Math.random() - 0.5) * (this.facing > 1 ? 0.5 : 1.1);
        this.gazePitch = (Math.random() - 0.4) * 0.2;
        if (Math.random() < 0.3) this.manner = Math.floor(Math.random() * 3);
      }
      yaw = this.gazeYaw;
      pitch = this.gazePitch + Math.sin(t * 0.8 + this.phase) * 0.03;
      k = 4;
    }
    const q = dt ? 1 - Math.exp(-dt * k) : 1;
    this.neck.yaw += (yaw - this.neck.yaw) * q;
    this.neck.pitch += (pitch - this.neck.pitch) * q;
    this.neck.roll += ((this.reactKind === 'grumble' && this.reactT >= 0 ? 0.08 : 0) - this.neck.roll) * q;
  }

  // --------------------------------------------------------------- poses ---
  idlePose(t) {
    const p = t + this.phase;
    const s = Math.sin(p * 1.1);
    const br = Math.sin(p * 2.1); // respiration
    const base = {
      sway: s * 0.034, side: s * 0.05, twist: Math.sin(p * 0.6) * 0.06, chestX: br * 0.022, drop: br * 0.004,
      lHip: 0.05 + Math.max(0, s) * 0.08, lKnee: -0.1 - Math.max(0, s) * 0.16,
      rHip: 0.05 + Math.max(0, -s) * 0.08, rKnee: -0.1 - Math.max(0, -s) * 0.16,
      lSh: 0.06 + s * 0.05, rSh: 0.06 - s * 0.05, lEl: 0.42 + br * 0.03, rEl: 0.42 + br * 0.03,
      lShZ: -0.03 - br * 0.012, rShZ: 0.03 + br * 0.012,
    };
    if (this.manner === 1) { // mains sur les hanches
      Object.assign(base, { lSh: -0.28, rSh: -0.28, lShZ: -0.62, rShZ: 0.62, lEl: 0.5, rEl: 0.5, lElZ: 1.5, rElZ: -1.5, lean: 0.05 });
    } else if (this.manner === 2) { // sautille sur ses appuis
      const b = Math.abs(Math.sin(p * 5.2));
      Object.assign(base, crouch(0.16 - b * 0.1), { drop: b * 0.05, lEl: 1.1, rEl: 1.1, lSh: 0.1 + b * 0.12, rSh: 0.1 + b * 0.12, lShZ: -0.16, rShZ: 0.16 });
    }
    const b = this.aimBlend;
    if (b > 0.01) {
      const w = this.aimPow;
      const aim = {
        ...REST, ...crouch(0.16 + 0.16 * w), twist: -this.aimYaw * 0.4 - 0.25 * w, side: -clamp(this.aimYaw * 0.4, -0.2, 0.2),
        lean: -0.2 - 0.12 * w, lSh: 0.45 + 0.35 * w, rSh: -0.35 - 0.4 * w, lShZ: -0.42, rShZ: 0.42, lEl: 0.7, rEl: 0.7,
        chestX: br * 0.03 + Math.sin(t * 31) * 0.006 * w,
      };
      for (const c of CHANNELS) base[c] = (base[c] ?? REST[c]) * (1 - b) + aim[c] * b;
    }
    return base;
  }

  // élan, armé, frappe, geste accompagné, retour — contact à STRIKE_T
  kickPose(k) {
    const A = 0.78 + this.kickPow * 0.42; // l'amplitude suit la puissance
    if (k < 0.1) { // pas d'appel : jambe gauche lancée, droite armée
      return {
        rate: 30, lift: 0,
        pose: {
          lHip: 0.62, lKnee: -0.42, rHip: -0.75 * A, rKnee: -1.25 * A, lean: -0.05, twist: -0.42 * A, side: 0.1,
          lSh: 0.95 * A, rSh: -0.8 * A, lShZ: -0.7, rShZ: 0.35, lEl: 0.5, rEl: 0.7,
        },
      };
    }
    if (k < 0.165) { // armé plein, buste vissé
      return {
        rate: 38, lift: 0,
        pose: {
          lHip: 0.3, lKnee: -0.42, rHip: -0.62 * A, rKnee: -1.75 * A, lean: -0.12, twist: -0.35 * A, side: 0.16,
          lSh: 0.9 * A, rSh: -0.7 * A, lShZ: -0.95, rShZ: 0.4, lEl: 0.3, rEl: 0.6,
        },
      };
    }
    if (k < 0.25) { // la jambe fouette à travers le ballon
      return {
        rate: 46, lift: 0,
        pose: {
          lHip: 0.12, lKnee: -0.3, rHip: 0.95 * A, rKnee: -0.12, rAnk: -0.6, lean: -0.16, twist: 0.3 * A, side: 0.14,
          lSh: -0.5 * A, rSh: 0.55 * A, lShZ: -0.8, rShZ: 0.5, lEl: 0.3, rEl: 0.4,
        },
      };
    }
    if (k < 0.62) { // geste accompagné : jambe haute, un petit saut d'appui
      const u = seg(k, 0.25, 0.62);
      return {
        rate: 18, lift: Math.sin(u * Math.PI) * 0.16 * A,
        pose: {
          lHip: -0.05, lKnee: -0.16, rHip: 1.5 * A - u * 0.5, rKnee: -0.22 - u * 0.3, rAnk: -0.55, lean: 0.12, twist: 0.42 * A, side: 0.05,
          lSh: 0.5, rSh: -0.55, lShZ: -1.0, rShZ: 0.85, lEl: 0.35, rEl: 0.35,
        },
      };
    }
    return { rate: 9, lift: 0, pose: { ...crouch(0.12), lean: -0.06, lSh: 0.2, rSh: 0.1, lShZ: -0.3, rShZ: 0.3, lEl: 0.6, rEl: 0.6 } };
  }

  reactPose(r) {
    if (this.reactKind === 'dismay') { // les deux mains sur la tête
      const rock = Math.sin(r * 5) * 0.05;
      return {
        look: [Math.sin(r * 4) * 0.12, -0.32],
        pose: {
          ...crouch(0.2), lShZ: -1.95, rShZ: 1.95, lSh: 0.35, rSh: 0.35, lElZ: -1.95, rElZ: 1.95, lean: -0.22 + rock, side: rock,
        },
      };
    }
    if (this.reactKind === 'wave') { // salut au public, bras levé qui balaie
      const w = Math.sin(r * 9) * 0.42;
      return {
        look: [0.08, 0.06],
        pose: { rShZ: 2.25, rSh: 0.15, rElZ: 0.35 + w, lSh: 0.05, lEl: 0.4, side: -0.08, twist: 0.08, lKnee: -0.18, lHip: 0.1 },
      };
    }
    // bras croisés, tête secouée : non, non, non
    return {
      look: [Math.sin(r * 9.5) * 0.3, -0.06],
      pose: {
        lSh: 0.62, rSh: 0.5, lShZ: 0.02, rShZ: -0.02, lEl: 1.15, rEl: 1.35, lElZ: 1.25, rElZ: -1.25, lean: 0.07,
        rHip: 0.12, rKnee: -0.24, sway: -0.03,
      },
    };
  }

  // les gestes signature — un par nation
  celebratePose(c) {
    const kind = this.celebrateKind;
    // bonds enchaînés : appel jambes fléchies, vol, réception
    const hop = (period, h) => {
      const p = (c % period) / period;
      const fly = seg(p, 0.24, 0.88);
      const lift = p > 0.24 && p < 0.88 ? 4 * h * fly * (1 - fly) : 0;
      return { lift, low: p < 0.24 ? Math.sin((p / 0.24) * Math.PI) : p > 0.88 ? 0.6 : 0, air: lift / h };
    };
    if (kind === 'punch') { // poing rageur (Angleterre)
      const h = hop(0.62, 0.16);
      const pump = Math.sin(c * 10) * 0.42;
      return {
        lift: h.lift, look: [-0.1, 0.12],
        pose: {
          ...crouch(0.16 + h.low * 0.2), rShZ: 1.2 + pump, rSh: 0.45, rElZ: 1.55, lSh: 0.5, lEl: 1.5, lShZ: -0.2, lean: 0.1, twist: 0.25,
        },
      };
    }
    if (kind === 'spin') { // toupie bras ouverts (Brésil)
      const u = ease(seg(c, 0.1, 1.15));
      return {
        yaw: u * Math.PI * 4, kOff: 40, lift: Math.sin(seg(c, 0.1, 1.15) * Math.PI) * 0.22, look: [0, 0.25],
        pose: c < 1.2
          ? { lShZ: -1.5, rShZ: 1.5, rHip: 0.5, rKnee: -1.1, lean: 0.08 }
          : { ...crouch(0.2), lShZ: -2.5, rShZ: 2.5, lElZ: 0.3, rElZ: -0.3, lean: 0.16 },
      };
    }
    if (kind === 'point') { // l'index au ciel, l'autre main sur la hanche (Italie)
      const s = Math.sin(c * 6.5);
      return {
        look: [-0.15, 0.42],
        pose: {
          rShZ: 2.62, rSh: 0.2 + s * 0.1, rElZ: 0.1, lShZ: -0.62, lSh: -0.2, lEl: 0.4, lElZ: 1.5,
          sway: s * 0.05, side: -s * 0.1, lean: 0.12, lKnee: -0.2 - Math.max(0, s) * 0.2, lHip: 0.1 + Math.max(0, s) * 0.1,
          rKnee: -0.2 - Math.max(0, -s) * 0.2, rHip: 0.1 + Math.max(0, -s) * 0.1,
        },
      };
    }
    if (kind === 'dance') { // déhanché, bras alternés (Espagne)
      const s = Math.sin(c * 9);
      return {
        lift: Math.abs(Math.cos(c * 9)) * 0.05, look: [s * 0.2, 0.05],
        pose: {
          sway: s * 0.09, side: s * 0.24, twist: -s * 0.35, lSh: 0.9 + s * 0.65, rSh: 0.9 - s * 0.65,
          lEl: 1.5, rEl: 1.5, lShZ: -0.35, rShZ: 0.35, lHip: 0.2 + Math.max(0, s) * 0.35, rHip: 0.2 + Math.max(0, -s) * 0.35,
          lKnee: -0.4 - Math.max(0, s) * 0.5, rKnee: -0.4 - Math.max(0, -s) * 0.5,
        },
      };
    }
    if (kind === 'slide') { // glissade à genoux, buste renversé (France)
      const go = seg(c, 0.05, 0.3);
      const gl = 1 - (1 - seg(c, 0.22, 1.05)) ** 3;
      const out = c > CELEB_T - 0.2;
      return {
        z: -0.95 * go - 1.5 * gl, x: 0.5 * go, y: -this.pileTop() * go, yaw: 0.3 * go, kOff: 24,
        lift: Math.sin(go * Math.PI) * 0.35, look: [0, 0.4], rate: 15,
        pose: c > 0.2 && !out
          ? { lHip: -0.28, rHip: -0.28, lKnee: -1.42, rKnee: -1.42, lHipZ: -0.16, rHipZ: 0.16, tilt: 0.3, lean: 0.14, lShZ: -1.75, rShZ: 1.75, lSh: 0.15, rSh: 0.15, lElZ: -0.25, rElZ: 0.25, lAnk: -0.7, rAnk: -0.7 }
          : { lHip: 0.6, lKnee: -0.8, rHip: -0.5, rKnee: -0.7, lean: -0.1, lSh: -0.7, rSh: 0.7, lEl: 0.8, rEl: 0.8 },
      };
    }
    if (kind === 'jump') { // bonds, deux poings serrés (Argentine)
      const h = hop(0.62, 0.5);
      return {
        lift: h.lift, look: [0, 0.3], rate: 17,
        pose: {
          ...crouch(0.1 + h.low * 0.4 + h.air * 0.35), lShZ: -1.0 - h.air * 1.5, rShZ: 1.0 + h.air * 1.5,
          lElZ: -1.5 + h.air * 1.1, rElZ: 1.5 - h.air * 1.1, lean: 0.06 + h.air * 0.1,
        },
      };
    }
    if (kind === 'leap') { // grand saut vrillé, réception campée (Portugal)
      const fly = seg(c, 0.16, 0.78);
      if (c < 0.78) {
        return {
          yaw: ease(fly) * Math.PI * 2, kOff: 40, lift: 4 * 0.95 * fly * (1 - fly), look: [0, 0.2], rate: 18,
          pose: c < 0.16
            ? { ...crouch(0.5), lSh: -0.9, rSh: -0.9, lean: -0.2 }
            : { rShZ: 2.4, lShZ: -0.8, lHip: 0.5, lKnee: -1.0, rHip: 0.1, rKnee: -0.5, lean: 0.08 },
        };
      }
      const land = 1 - seg(c, 0.78, 1.0);
      return {
        yaw: Math.PI * 2, kOff: 40, look: [0, 0.28], rate: 22,
        pose: {
          ...crouch(0.1 + land * 0.32), lHipZ: -0.3, rHipZ: 0.3, lShZ: -0.75, rShZ: 0.75, lSh: -0.4, rSh: -0.4, lEl: 0.1, rEl: 0.1,
          lean: 0.22 - land * 0.3,
        },
      };
    }
    // bras au ciel ! (Allemagne)
    const h = hop(0.66, 0.34);
    return {
      lift: h.lift, look: [0, 0.36], rate: 16,
      pose: {
        ...crouch(0.08 + h.low * 0.36), lShZ: -2.5 + h.low * 0.7, rShZ: 2.5 - h.low * 0.7, lElZ: 0.18, rElZ: -0.18, lean: 0.1,
      },
    };
  }

  // jongle : un ballon au bout du pied, sur l'écran d'accueil. La position
  // du ballon (repère du monde) est rendue dans this.juggling.at
  setJuggle(on) {
    this.juggling = on ? { t: 0, foot: 1, from: 1, x: 0.16, at: new THREE.Vector3() } : null;
  }

  jugglePose(dt) {
    const J = this.juggling;
    const period = 0.76;
    J.t += dt;
    if (J.t > period) { // contact : le ballon repart, souvent vers l'autre pied
      J.t -= period;
      J.from = J.foot;
      if (Math.random() < 0.72) J.foot = -J.foot;
      J.hit = true;
    }
    const p = J.t / period;
    // la jambe monte juste avant le contact et retombe juste après
    const foot = p > 0.5 ? J.foot : J.from;
    const up = ease(Math.max(0, 1 - Math.min(p, 1 - p) / 0.24));
    const y = 0.62 + 4 * 0.98 * p * (1 - p); // sous le visage
    J.at.set((J.from + (J.foot - J.from) * p) * 0.17, y, -0.6).applyAxisAngle(UP, this.turn).add(this.group.position);
    const leg = foot > 0
      ? { rHip: 0.78 * up, rKnee: -0.72 * up, rAnk: 0.12, lHip: 0.04, lKnee: -0.1 }
      : { lHip: 0.78 * up, lKnee: -0.72 * up, lAnk: 0.12, rHip: 0.04, rKnee: -0.1 };
    return {
      look: [0, clamp((y - 1.75) * 0.34, -0.36, 0)],
      pose: { ...leg, lShZ: -0.52 - up * 0.2, rShZ: 0.52 + up * 0.2, lEl: 0.5, rEl: 0.5, side: foot * up * 0.07, lean: up * 0.06 },
    };
  }
}
