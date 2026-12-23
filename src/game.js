// Cœur du jeu : machine à états, balistique, IA, score, caméra.
import * as THREE from '../vendor/three.module.min.js';
import { NATIONS } from './nations.js';
import { Shooter } from './players.js';
import { ballSkin } from './balls.js';
import { ui } from './ui.js';
import { audio } from './audio.js';
import {
  TARGET_ROOF_Y, GOAL_W, GOAL_H, TARGET_HALF_W, TARGET_DEPTH, buildCourse,
} from './world.js';
import { generateCourse, dateSeed, weatherForSeed } from './course.js';
import { CHALLENGES } from './challenges.js';
import { bumpStats, duelForm, loadPrefs, savePrefs } from './records.js';
import { U } from './ambiance.js';
import { createAim } from './aim.js';
import { createDirector, aimAt, frame, fitWidth, calm, clamp, DEG } from './camera.js';
import { t as tr, team, tHole } from './i18n.js';

const G = 18;                    // gravité arcade
const ELEV = (40 * Math.PI) / 180; // élévation des tirs : frappe tendue
const BALL_R = 0.38;
const POWER_MIN = 10;
const POWER_MAX = 36;
const PENALTY = 7.5;             // du point de penalty à la ligne, sur le toit de la cage
const DRAG_FULL = 0.62;          // fraction d'écran pour la puissance max
const ROUNDS_MAX = 8;
const ROUNDS_HARD_CAP = 14;      // au-delà : égalité
const CURL_ACC = 3.4;            // brossé max : accélération latérale (m/s²)
// Tournoi : trois duels courts (5 manches) de plus en plus relevés
const TOURNEY_STAGES = ['Quart de finale', 'Demi-finale', 'Finale'];
const TOURNEY_SHORT = ['Quart', 'Demie', 'Finale'];
const TOURNEY_AI = [1.05, 0.95, 0.85]; // dispersion des IA par tour (moins = mieux)
// formation en V : votre tireur devant la caméra, les rivaux un pas plus près
// du vide, de part et d'autre — tout le monde tient sur un téléphone
const TRIO = [{ x: -1.42, z: -1.6 }, { x: 0, z: 3.5 }, { x: 2.2, z: -1.6 }];
// duel à 2 : les deux humains à égale distance de la cage, l'IA au milieu
const TRIO_LOCAL = [{ x: 0.35, z: 0.3 }, { x: -2.3, z: 3.5 }, { x: 2.6, z: 3.5 }];
const HOT = 3;                   // série de buts à partir de laquelle on est « en feu »

// multiplicateurs de difficulté (choisis sur l'écran titre) ; golf : dispersion
// des rivaux au tir au but et sur les toits, calée par simulation pour qu'ils
// jouent autour du par en normal, et un demi-coup dessous par trou en difficile
const DIFFS = {
  normal: { assist: 1.25, aiSig: 1.4, wind: 0.85, keeperFrom: 6, keeperSpeed: 0.75, golf: [2, 1.5] },
  hard: { assist: 0.75, aiSig: 0.92, wind: 1.15, keeperFrom: 4, keeperSpeed: 1.0, golf: [1.35, 1.1] },
};

// deux « clubs » : frappe tendue (par défaut) et cloche haute (Parcours)
const makeTrig = (rad) => ({ sin: Math.sin(rad), cos: Math.cos(rad), tan: Math.tan(rad) });
const T_TENDU = makeTrig(ELEV);
const T_CLOCHE = makeTrig((55 * Math.PI) / 180);
const sinE = T_TENDU.sin;
const cosE = T_TENDU.cos;
const tanE = T_TENDU.tan;

function gauss() {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  const n = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return Math.max(-2.5, Math.min(2.5, n));
}

// Vitesse initiale pour atteindre `target` depuis `start` à l'élévation donnée.
export function solveShot(start, target, trig = T_TENDU) {
  const dx = target.x - start.x;
  const dz = target.z - start.z;
  const dh = Math.hypot(dx, dz);
  const h = target.y - start.y;
  const denom = 2 * trig.cos * trig.cos * (dh * trig.tan - h);
  const v = Math.sqrt((G * dh * dh) / denom);
  const t = dh / (v * trig.cos);
  return { v, t, dirX: dx / dh, dirZ: dz / dh };
}

function velocityFrom(power, yaw, trig = T_TENDU) {
  return new THREE.Vector3(
    Math.sin(yaw) * trig.cos * power,
    trig.sin * power,
    -Math.cos(yaw) * trig.cos * power,
  );
}

function shotVector(s, trig = T_TENDU) {
  return new THREE.Vector3(s.dirX * trig.cos * s.v, trig.sin * s.v, s.dirZ * trig.cos * s.v);
}

// Courbure signée du tracé du doigt : écart perpendiculaire maximal à la
// corde, normalisé par sa longueur. 0 = glisser rectiligne, ±1 = arc franc.
// Le geste est une fronde (tout est en miroir) : la courbe l'est aussi.
function gestureCurl(path) {
  if (!path || path.length < 5) return 0;
  const a = path[0];
  const b = path[path.length - 1];
  const cx = b.x - a.x;
  const cy = b.y - a.y;
  const len = Math.hypot(cx, cy);
  if (len < 46) return 0;
  let best = 0;
  for (const q of path) {
    const d = ((q.x - a.x) * cy - (q.y - a.y) * cx) / len;
    if (Math.abs(d) > Math.abs(best)) best = d;
  }
  const norm = best / len;
  const DEAD = 0.055; // un pouce ne glisse jamais parfaitement droit
  const mag = Math.min(1, Math.max(0, Math.abs(norm) - DEAD) / 0.22);
  return -Math.sign(norm) * mag;
}

export function createGame({ scene, camera, world, fx, render }) {
  const ballGeo = new THREE.SphereGeometry(BALL_R, 40, 28);
  const aim = createAim(scene);
  const director = createDirector(camera);

  const game = {
    state: 'title',
    mode: 'duel',
    t: 0,
    round: 1,
    roundsMax: ROUNDS_MAX,   // 5 manches par match en Tournoi
    hardCap: ROUNDS_HARD_CAP,
    distStep: 4,             // recul de la cage par manche (7 en Tournoi)
    tournament: null,
    challenge: null,         // défi en cours : { idx, teamIdx, spec, shot, done }
    wind: 0,
    playerIdx: 0,
    golf: null,
    club: 'tendu',
    difficulty: 'normal',
    locals: null, // duel à 2 : indices roster des deux humains
    activeLocal: 0,
    shooters: [],
    balls: [],
    aiming: false,
    aimStart: { x: 0, y: 0 },
    aimPower: 0,
    aimYaw: 0,
    aimPath: [],   // tracé du doigt : la courbure donne le tir brossé
    rawCurl: 0,
    aimCurl: 0,
    events: {},    // compteurs de gameplay (bâche, câble…) pour tests/succès
    hintShown: false,
    windAnnounced: false,
    gear: { ball: 'classic', trail: 'nation' }, // ballon et traînée du joueur
    streak: 0,     // buts d'affilée : à trois, le ballon s'enflamme
    hitstop: 0,    // micro-arrêt à l'impact
    react: [],     // tireurs filmés de face quand leur planche cède
    hero: null,    // vedette de l'écran d'accueil : elle jongle face à nous
    irisNext: false, // transition iris vers le trou suivant en cours
    hops: 0,       // tremplins pris pendant ce coup
    weather: 'clear', // météo d'ambiance (aucun effet physique)
    survival: null,   // mode Survie : { streak }
    matchStats: null, // stats du match courant { shots, goals, lucarnes, longest }
    pendingReplay: null, // beau but à rejouer après la manche
    replay: null,        // replay en cours { path, t, savedBallPos }
    introShow: false,    // présentation d'avant-match (manche 1)
    stage: { lm: 0.4, hm: 0.27, shift: 0 }, // bande d'écran laissée à la vedette
    band: null,
    orbit: null,         // aperçu d'une traînée au vestiaire
  };

  // petite secousse de caméra (frappe, impact, arrêt) — plafond doux
  const addShake = (a) => director.shake(a);

  // ------------------------------------------------------------ helpers ---

  const distanceForRound = (r) => Math.min(58, 26 + (r - 1) * game.distStep);
  const playerShooter = () => game.shooters[game.playerIdx];
  const playerBall = () => game.balls[game.playerIdx];
  const diff = () => DIFFS[game.difficulty] || DIFFS.normal;
  // duel à 2 : les deux locaux sont humains ; sinon, seul playerIdx l'est
  const isHuman = (s) => (game.locals
    ? game.locals.some((i) => game.shooters[i] === s)
    : s === playerShooter());
  // le tireur qui a la main pendant la phase de visée
  const aimIdx = () => (game.locals ? game.locals[game.activeLocal] : game.playerIdx);
  const aimShooter = () => game.shooters[aimIdx()];

  // ---- météo d'ambiance : tirée au sort en Duel, seedée au Parcours -------
  function applyWeather(w) {
    game.weather = w;
    world.setWeather(w);
    audio.setRain(w === 'rain' ? 0.26 : 0);
    if (w !== 'clear') {
      ui.flash(tr(w === 'rain' ? 'Pluie sur les toits' : w === 'snow'
        ? 'Neige sur la ville' : 'Brume épaisse'), 'small', 2.2, w === 'mist' ? 'fog' : w);
    }
  }
  function rollWeather() {
    const r = Math.random();
    applyWeather(r < 0.62 ? 'clear' : r < 0.78 ? 'rain' : r < 0.9 ? 'snow' : 'mist');
  }

  // punchlines de commentaire : une voix par type d'action
  const PUNCH = {
    lucarne: ['Pleine lucarne !', 'Sous la barre !', 'Lucarne !'],
    curl: ['Quelle courbe !', 'Enroulé parfait !', 'Il a fait le tour !'],
    keeper: ['Le gardien n\'a rien vu !', 'Imparable !', 'But !'],
    goal: ['But !', 'Au fond du filet !', 'Chirurgical !'],
    centre: ['But !', 'Au fond du filet !', 'Plein centre !'],
    save: ['Arrêt du gardien !', 'Quelle parade !', 'Sorti par le gardien !'],
  };
  const punch = (kind) => tr(PUNCH[kind][(Math.random() * PUNCH[kind].length) | 0]);

  function resetMatchStats() {
    game.matchStats = { shots: 0, goals: 0, lucarnes: 0, longest: 0 };
  }

  function rollWind() {
    if (game.round < 2) return 0;
    // trajectoires plus tendues = vols plus courts : vent renforcé d'autant ;
    // gradué sur la longueur du match (compressé sur les 5 manches du Tournoi ;
    // la Survie atteint sa pleine force en une dizaine de tirs)
    const prog = game.survival
      ? Math.min(1, (game.round - 1) / 10)
      : (game.round - 1) / Math.max(1, game.roundsMax - 1);
    const level = (prog < 0.4 ? 0.7 : prog < 0.7 ? 1.05 : 1.45) * diff().wind;
    const mag = level * (0.4 + Math.random() * 0.6);
    return Math.round(mag * (Math.random() < 0.5 ? -1 : 1) * 10) / 10;
  }

  function clearMatch() {
    // libère les ressources GPU propres au match (les rejouables fuiraient)
    for (const s of game.shooters) s.dispose();
    for (const b of game.balls) {
      scene.remove(b.mesh);
      b.mesh.material.dispose(); // la géométrie et la texture sont partagées
      b.comet.dispose();
    }
    game.shooters = [];
    game.balls = [];
    game.react = [];
    game.streak = 0;
    game.hitstop = 0;
    game.nextLocal = null;
    game.pads = null;
    aim.clear();
    fx.clear();
    clearHero();
    if (game.golf && game.golf.course) {
      game.golf.course.dispose();
      world.restoreCity();
    }
    game.golf = null;
    game.locals = null;
    game.keeperAnnounced = false;
    game.obsAnnounced = false;
    game.events = {};
    game.slowmo = 0;
    game.goalCamPoint = null;
    game.star = null;
    game.landing = null;
    game.cutNext = true;
    game.lastReplay = -9;
    game.irisNext = false;
    game.survival = null;
    game.pendingReplay = null;
    game.replay = null;
    game.introShow = false;
    U.uBallCol.value.setRGB(0, 0, 0);
    applyWeather('clear');
    audio.setCrowd(0);
    world.setDuelTargetVisible(true);
    world.setDuelObstacles([]);
    world.setKeeper(false);
    world.setDayNight(0);
    world.clearPodium();
    world.setWindVisual(0);
  }

  // rotation alignée sur la direction réelle du vol (axe ⟂ au déplacement)
  const SPIN_AXIS = new THREE.Vector3();
  function spinBall(b, dt) {
    const vx = b.vel.x;
    const vz = b.vel.z;
    if (vx * vx + vz * vz > 0.2) {
      SPIN_AXIS.set(vz, 0, -vx).normalize();
      b.mesh.rotateOnWorldAxis(SPIN_AXIS, (b.vel.length() / BALL_R) * dt * 0.35);
    } else {
      b.mesh.rotation.x -= (b.vel.length() / BALL_R) * dt * 0.35;
    }
  }

  function makeBall(shooter) {
    // le joueur tape dans le ballon qu'il a choisi, les rivaux dans le classique
    const mine = shooter.isPlayer;
    const skin = ballSkin(mine ? game.gear.ball : 'classic');
    const mesh = new THREE.Mesh(ballGeo, ballMaterial(skin));
    mesh.castShadow = true;
    scene.add(mesh);
    const comet = fx.comet();
    const b = {
      mesh, shooter, comet, vel: new THREE.Vector3(),
      state: 'idle', scored: false, resolved: true, t: 0,
      kickAt: -1, launchAt: -1, pendingVel: null,
    };
    dressComet(b);
    return b;
  }

  const ballMaterial = (skin) => new THREE.MeshPhongMaterial({
    map: skin.map, shininess: 48, specular: 0x4a4a55,
    emissiveMap: skin.emissiveMap || null, emissive: skin.emissiveMap ? 0xffffff : 0x000000,
  });

  // traînée du moment : celle du joueur, ou des flammes quand il est en feu
  const isHot = (b) => b.shooter.isPlayer && game.streak >= HOT;
  function dressComet(b) {
    const style = !b.shooter.isPlayer ? 'nation' : isHot(b) ? 'flamme' : game.gear.trail;
    b.comet.style(style, b.shooter.nation.trail, isHuman(b.shooter) || b.isPlayerBall ? 1 : 0.5);
  }

  // Le joueur au centre, deux nations rivales tirées au sort à ses côtés :
  // la caméra est ainsi toujours exactement derrière votre tireur.
  function buildRoster(teamIdx) {
    const others = NATIONS.filter((_, i) => i !== teamIdx);
    for (let i = others.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [others[i], others[j]] = [others[j], others[i]];
    }
    game.roster = [others[0], NATIONS[teamIdx], others[1]];
    game.playerIdx = 1;
    ui.buildChips(game.roster, 1);
  }

  // paramètres du match courant ; le Tournoi joue des matchs plus courts
  // où la cage recule plus vite (mêmes distances finales, moins de manches)
  function setMatchFormat(roundsMax, distStep) {
    game.roundsMax = roundsMax;
    game.hardCap = roundsMax + 6;
    game.distStep = distStep;
    game.spread = rivalSpread();
  }
  // Dispersion des rivaux en Duel. En Normal elle se cale sur vos résultats :
  // un débutant garde sa chance, un habitué garde un vrai match ; les tout
  // premiers duels servent d'échauffement. En Difficile, elle est fixe.
  function rivalSpread() {
    if (game.difficulty === 'hard') return DIFFS.hard.aiSig;
    const { form, games } = duelForm();
    const warm = 0.3 * Math.max(0, 1 - games / 4);
    return clamp(DIFFS.normal.aiSig + 0.5 - form + warm, 1.15, 1.75);
  }

  function startMatch(teamIdx) {
    clearMatch();
    game.tournament = null;
    game.challenge = null;
    game.mode = 'duel';
    setMatchFormat(ROUNDS_MAX, 4);
    buildRoster(teamIdx);
    game.roster.forEach((nation, i) => {
      const s = new Shooter(scene, nation, TRIO[i].x, i === game.playerIdx, { z: TRIO[i].z });
      game.shooters.push(s);
      game.balls.push(makeBall(s));
    });
    game.round = 1;
    game.hintShown = false;
    game.windAnnounced = false;
    resetMatchStats();
    rollWeather();
    game.introShow = true; // présentation d'avant-match à la manche 1
    ui.startMatch();
    ui.updateChips(game.shooters);
    startRound();
  }

  // Duel local à 2 : J1 au centre, J2 à droite, une IA tirée au sort à gauche.
  function startMatch2(team1Idx, team2Idx) {
    clearMatch();
    game.tournament = null;
    game.challenge = null;
    game.mode = 'duel';
    setMatchFormat(ROUNDS_MAX, 4);
    let t2 = team2Idx;
    if (t2 === team1Idx) t2 = (team1Idx + 1) % NATIONS.length;
    const pool = NATIONS.filter((_, i) => i !== team1Idx && i !== t2);
    const ai = pool[(Math.random() * pool.length) | 0];
    game.roster = [ai, NATIONS[team1Idx], NATIONS[t2]];
    game.playerIdx = 1;
    game.locals = [1, 2];
    game.activeLocal = 0;
    ui.buildChips(game.roster, { 1: 'J1', 2: 'J2' });
    game.roster.forEach((nation, i) => {
      const s = new Shooter(scene, nation, TRIO_LOCAL[i].x, game.locals.includes(i), { z: TRIO_LOCAL[i].z });
      game.shooters.push(s);
      game.balls.push(makeBall(s));
    });
    game.round = 1;
    game.hintShown = false;
    game.windAnnounced = false;
    resetMatchStats();
    rollWeather();
    game.introShow = true;
    ui.startMatch();
    ui.updateChips(game.shooters);
    startRound();
  }

  // Mode Survie : seul sur le toit, un tir par manche — chaque but prolonge
  // la série (lucarne : +2), le premier raté y met fin. La cage recule, le
  // vent forcit, gardien puis obstacles s'invitent, la nuit tombe.
  function startSurvival(teamIdx) {
    clearMatch();
    game.tournament = null;
    game.challenge = null;
    game.mode = 'duel';
    game.survival = { streak: 0 };
    setMatchFormat(999, 2.2);
    game.roster = [NATIONS[teamIdx]];
    game.playerIdx = 0;
    const s = new Shooter(scene, NATIONS[teamIdx], 0, true);
    game.shooters = [s];
    game.balls = [makeBall(s)];
    game.round = 1;
    game.hintShown = false;
    game.windAnnounced = false;
    resetMatchStats();
    rollWeather();
    game.introShow = true;
    ui.startSurvival();
    startRound();
  }

  // Obstacle aérien de la manche : hauteur calée sur la trajectoire nominale
  // vers le centre de la cage (à élévation fixe, une seule parabole atteint
  // chaque point : l'obstacle décale le tir, il ne bouche jamais tout).
  function duelObstacleSpecs() {
    const from = game.tournament || game.difficulty === 'hard' ? 4 : 5;
    if (game.round < from || Math.random() < 0.25) return [];
    const d = distanceForRound(game.round);
    const glz = -(d + 4); // GOAL_SETBACK
    const zc = (2.9 + glz) * 0.5 + (Math.random() - 0.5) * 6;
    const s = solveShot(new THREE.Vector3(0, BALL_R, 2.9),
      new THREE.Vector3(0, TARGET_ROOF_Y + GOAL_H * 0.45, glz - 0.2));
    const tc = (2.9 - zc) / (s.v * T_TENDU.cos);
    const yNom = BALL_R + s.v * T_TENDU.sin * tc - 0.5 * G * tc * tc;
    const roll = Math.random();
    if (roll < 0.45) {
      const below = Math.random() < 0.5;
      return [{
        type: 'cable', x: 0, z: zc,
        y: yNom + (below ? -(2 + Math.random() * 1.2) : 1.6 + Math.random() * 1.4),
        halfLen: 6 + Math.random() * 4,
      }];
    }
    if (roll < 0.75) {
      return [{
        type: 'drone', x: 0, z: zc, y: yNom - 1 + Math.random() * 2.5,
        range: 4 + Math.random() * 3, speed: 0.7 + Math.random() * 0.7, phase: Math.random() * 7,
      }];
    }
    return [{
      type: 'crane', x: (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 3),
      z: zc, y: Math.max(2.5, yNom - 2), jib: 8 + Math.random() * 3,
    }];
  }

  function startRound() {
    game.state = 'intro';
    game.t = 0;
    game.wind = rollWind();
    world.setDistance(distanceForRound(game.round), game.round === 1);
    boardRound();
    // le public s'échauffe au fil des manches
    world.setMood(0.06 + 0.16 * Math.min(1, game.round / Math.min(12, game.roundsMax)));
    const obsSpecs = duelObstacleSpecs();
    world.setDuelObstacles(obsSpecs);
    if (obsSpecs.length && !game.obsAnnounced) {
      game.obsAnnounced = true;
      ui.flash(tr('Obstacles entre les toits'), 'small', 2.2, 'cable');
    }
    world.setDayNight(Math.min(1, (game.round - 1)
      / (game.survival ? 9 : Math.max(1, game.roundsMax - 1))));
    // en finale de Tournoi, le gardien monte dès la manche 3 quoi qu'il arrive
    const keeperFrom = game.tournament && game.tournament.stage === 2
      ? Math.min(3, diff().keeperFrom) : diff().keeperFrom;
    const keeperOn = game.round >= keeperFrom;
    world.setKeeper(keeperOn, (1.5 + game.round * 0.12) * diff().keeperSpeed);
    if (keeperOn && !game.keeperAnnounced) {
      game.keeperAnnounced = true;
      ui.flash(tr('Un gardien monte sur le toit'), 'small', 2.2, 'glove');
    }
    if (game.survival) ui.setSurvival(game.survival.streak, game.round);
    else {
      ui.setRound(game.round, game.roundsMax, game.round > game.roundsMax,
        game.tournament ? TOURNEY_SHORT[game.tournament.stage] : null);
    }
    ui.setWind(game.wind);
    world.setWindVisual(game.wind);
    if (!game.survival && game.round === game.roundsMax + 1) ui.flash(tr('Mort subite'), 'round', 1.6);
    if (game.wind && !game.windAnnounced) {
      game.windAnnounced = true;
      ui.flash(tr('Le vent se lève'), 'small', 1.8, 'wind');
    }
    for (const b of game.balls) {
      b.state = 'idle';
      b.scored = false;
      b.resolved = !b.shooter.alive;
      b.t = 0;
      b.kickAt = -1;
      b.launchAt = -1;
      b.mesh.visible = b.shooter.alive;
      if (b.shooter.alive) b.mesh.position.copy(b.shooter.ballStart(BALL_R));
    }
    // présentation d'avant-match (manche 1) : le trio fait face à la caméra,
    // vos couleurs jouent leur célébration signature, les rivaux saluent
    if (game.introShow) {
      world.setCrowdColors(game.roster.map((n) => n.shirt));
      for (const s of game.shooters) {
        s.facing = Math.PI;
        s.turn = Math.PI;
        if (isHuman(s)) s.celebrate();
        else s.react('wave');
      }
    }
  }

  // écran géant : la manche, puis les commentaires d'action
  function boardRound() {
    if (game.survival) {
      world.board.show([{ text: tr('SÉRIE'), size: 58, color: '#9fc4ff' }, { text: String(game.survival.streak), size: 132, color: '#ffc93d' }]);
    } else if (!game.challenge) {
      const sudden = game.round > game.roundsMax;
      world.board.show([
        { text: sudden ? tr('MORT SUBITE') : tr('MANCHE {n}', { n: game.round }), size: 88, color: '#ffffff' },
        { text: `${Math.round(distanceForRound(game.round))} m`, size: 72, color: '#ffc93d' },
      ]);
    }
  }

  // repère de la jauge : puissance exacte pour le centre de la cage
  function computeDuelGoalFrac() {
    const s = solveShot(aimShooter().ballStart(BALL_R),
      new THREE.Vector3(0, TARGET_ROOF_Y + GOAL_H * 0.45, world.goalLineZ() - 0.2));
    game.goalFrac = Math.min(1, (s.v / POWER_MAX) ** 2);
  }

  function beginAim() {
    // duel à 2 : la main revient au premier joueur local encore debout
    if (game.locals) game.activeLocal = game.shooters[game.locals[0]].alive ? 0 : 1;
    audio.whistle();
    openAim();
  }

  // --------------------------------------------------- prise en main -------
  // Les tout premiers tirs sont guidés ; ensuite chaque nouveauté (vent,
  // gardien, toits) s'explique une ou deux fois, puis on laisse jouer.
  function tip(key, max) {
    const { tips } = loadPrefs();
    if ((tips[key] || 0) >= max) return false;
    savePrefs({ tips: { ...tips, [key]: (tips[key] || 0) + 1 } });
    return true;
  }
  // coup arrêté par la guirlande : l'autre frappe passe dessus, ou dessous
  function adviseClub() {
    const g = game.golf;
    if (g.snag && tip('cable', 3)) {
      ui.hint(tr(g.snag === 'cloche' ? 'La guirlande barre la route : essayez le tir tendu'
        : 'La guirlande barre la route : essayez la cloche'), '', g.snag === 'cloche' ? 'tendu' : 'cloche');
    }
    g.snag = null;
  }
  function advise() {
    const golf = game.mode === 'golf';
    const wind = api.currentWind();
    game.learning = !loadPrefs().tutorialSeen;
    if (game.learning) return; // coach() prend la main
    if (golf && game.golf.hole === 0 && game.golf.strokes === 0 && tip('golf', 2)) {
      ui.hint(tr('De toit en toit jusqu\'à la cage : le vide coûte un coup'), '', 'flag');
    } else if (golf && game.golf.course.platforms.some((p) => p.deco === 'trampo' && p.x === game.golf.target.x && p.z === game.golf.target.z) && tip('pad', 2)) {
      ui.hint(tr('La bâche bleue vous propulse au toit suivant'), '', 'spring');
    } else if (Math.abs(wind) >= 0.4 && tip('wind', 2)) {
      ui.hint(tr(wind > 0 ? 'Le vent pousse à droite : visez un peu à gauche' : 'Le vent pousse à gauche : visez un peu à droite'), '', 'wind');
    } else if (!golf && world.keeperActive() && tip('curl', 2)) {
      ui.hint(tr('Glissez en arc de cercle pour contourner le gardien'), '', 'curl');
    }
  }
  // premier tir : la main montre le geste, puis le conseil suit le doigt
  function coach() {
    if (!game.learning || !(game.state === 'aim' || game.state === 'g_aim')) return;
    ui.coach(!game.aiming);
    if (!game.aiming) { ui.hint(tr('Glissez vers le bas pour viser'), '', 'hand'); return; }
    const frac = (game.aimPower / POWER_MAX) ** 2;
    const gap = frac - game.goalFrac;
    if (game.framed) ui.hint(tr('Relâchez !'), 'go');
    else if (gap < -0.02) ui.hint(tr('Plus bas, jusqu\'à la capsule dorée'));
    else if (gap > 0.04) ui.hint(tr('Trop fort, remontez un peu'));
    else ui.hint(tr('Ramenez la mire dans la cage'));
  }
  // la leçon prend fin au premier but, ou au bout de trois tirs
  function lessonOver(scored) {
    if (!game.learning) return;
    game.lessons = (game.lessons || 0) + 1;
    if (!scored && game.lessons < 3) return;
    game.learning = false;
    savePrefs({ tutorialSeen: true });
  }

  function openAim() {
    game.state = 'aim';
    game.t = 0;
    game.nextLocal = null;
    if (game.locals) {
      ui.setActive(aimIdx());
      ui.flash(tr('À vous, {n}', { n: tr(game.activeLocal ? 'J2' : 'J1') }), 'round', 1.3);
    }
    advise();
    computeDuelGoalFrac();
    // ne PAS toucher à game.aiming : une visée commencée pendant la bannière
    // doit survivre à la transition (sinon le tir du joueur est avalé)
  }

  // remet la fronde à zéro (second joueur local)
  function resetAim() {
    Object.assign(game, {
      aiming: false, aimPower: 0, aimYaw: 0, rawPower: 0, rawYaw: 0, aimCurl: 0, rawCurl: 0, aimPath: [],
    });
  }

  // ----------------------------------------------------------------- tir ---

  function scheduleShot(idx, vel, kickDelay, curl = 0) {
    if (idx === aimIdx()) game.goalCamPoint = null;
    const b = game.balls[idx];
    b.pendingVel = vel;
    b.curl = curl; // brossé : accélération latérale constante pendant le vol
    b.kickAt = kickDelay;
    b.launchAt = kickDelay + 0.2;
    b.state = 'wait';
    b.resolved = false;
    b.t = 0;
    b.path = []; // trajectoire enregistrée (replay des beaux buts)
    b.touched = false;
    b.inCrowd = false;
    b.missed = false;
    dressComet(b);
  }

  // Aide à la visée : si le tir frôle la cage (à ~40 cm près), on le rentre.
  // Calcul analytique du point de passage sur la ligne de but, vent et
  // brossé compris. `goal` : { x, lineZ, roofY } — cage du Duel ou du trou.
  function applyAssist(start, vel, goal, wind, curl = 0) {
    if (vel.z >= -1) return vel;
    const t = (goal.lineZ - start.z) / vel.z;
    if (t <= 0.2 || t > 6.5) return vel;
    const x = start.x + vel.x * t + 0.5 * (wind + curl) * t * t;
    const y = start.y + vel.y * t - 0.5 * G * t * t;
    const yLo = goal.roofY + 0.2;
    const yHi = goal.roofY + GOAL_H - 0.25;
    const xLim = GOAL_W / 2 - 0.3;
    const out = vel.clone();
    const graceY = 0.3 * diff().assist;
    const graceX = 0.32 * diff().assist;
    const cy = Math.max(yLo, Math.min(yHi, y));
    if (cy !== y && Math.abs(cy - y) <= graceY) out.y += (cy - y) / t;
    const cx = Math.max(goal.x - xLim, Math.min(goal.x + xLim, x));
    if (cx !== x && Math.abs(cx - x) <= graceX) out.x += (cx - x) / t;
    return out;
  }

  const duelGoal = () => ({ x: 0, lineZ: world.goalLineZ(), roofY: TARGET_ROOF_Y });

  function playerShoot() {
    ui.hint(null);
    ui.coach(false);
    hidePreview();
    if (game.matchStats) game.matchStats.shots += 1;
    const idx = aimIdx();
    const start = game.shooters[idx].ballStart(BALL_R);
    const curl = game.aimCurl * CURL_ACC;
    const vel = applyAssist(start, velocityFrom(game.aimPower, game.aimYaw), duelGoal(), game.wind, curl);
    scheduleShot(idx, vel, 0, curl);
    game.followIdx = idx;

    game.state = 'flight';
    game.t = 0;
    game.calmT = 0;
    // duel à 2 : le second joueur local tire une fois ce ballon arrivé
    if (game.locals && game.activeLocal === 0 && game.shooters[game.locals[1]].alive) {
      game.nextLocal = 1;
      return;
    }
    // dernier humain servi : les IA frappent dans la foulée
    game.shooters.forEach((s, i) => {
      if (!isHuman(s) && s.alive) {
        const sh = aiVelocity(s);
        scheduleShot(i, sh.vel, 0.08 + Math.random() * 0.45, sh.curl);
      }
    });
  }

  // L'IA exécute parfaitement mais vise un point dispersé autour de la cage :
  // sa dispersion (en mètres) se resserre au fil des manches.
  function aiVelocity(shooter) {
    const prog = Math.min(1, (game.round - 1) / Math.max(1, game.roundsMax - 1));
    const start = shooter.ballStart(BALL_R);
    // Tournoi : les adversaires gagnent en précision à chaque tour
    const tf = game.tournament ? TOURNEY_AI[game.tournament.stage] : 1;
    const sigX = (0.95 - 0.35 * prog) * game.spread * tf;
    const sigY = (0.72 - 0.28 * prog) * game.spread * tf;
    const cy = TARGET_ROOF_Y + GOAL_H * 0.45;
    const sign = Math.random() < 0.5 ? -1 : 1;
    let tx;
    let ty;
    if (game.round >= 4 && Math.random() < 0.25) {
      // tentative de lucarne : risqué mais double
      tx = sign * (GOAL_W / 2 - 0.55) + gauss() * sigX * 0.5;
      ty = TARGET_ROOF_Y + GOAL_H - 0.42 + gauss() * sigY * 0.5;
    } else if (world.keeperActive()) {
      // gardien en place : l'IA écarte son tir du centre
      tx = sign * (0.9 + Math.random() * 0.7) + gauss() * sigX * 0.7;
      ty = cy + gauss() * sigY;
    } else {
      tx = gauss() * sigX;
      ty = cy + gauss() * sigY;
    }
    const target = new THREE.Vector3(
      tx,
      Math.max(TARGET_ROOF_Y - 0.6, ty),
      world.goalLineZ() - 0.2,
    );
    // gardien : l'IA brosse parfois sa frappe pour contourner la parade
    let curl = 0;
    if (world.keeperActive() && Math.random() < 0.45) {
      curl = (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 1.8);
    }
    // compensation (imparfaite) du vent — la courbe, elle, est maîtrisée
    const first = solveShot(start, target);
    const windRead = Math.min(0.97, 0.65 + 0.25 * prog + Math.random() * 0.15);
    target.x -= 0.5 * game.wind * first.t * first.t * windRead;
    target.x -= 0.5 * curl * first.t * first.t;
    return { vel: shotVector(solveShot(start, target)), curl };
  }

  // ------------------------------------------------------------- visée -----

  function showPreview() {
    let start, yaw, glz, glX, glRoofY, floorY, trig = T_TENDU;
    if (game.mode === 'golf' && game.golf) {
      const gi = game.golf.course.goalInfo;
      start = game.golf.rest.clone();
      yaw = game.golf.heading + game.aimYaw;
      glz = gi.lineZ;
      glX = gi.x;
      glRoofY = gi.roofY;
      floorY = -20;
      trig = clubTrig();
    } else {
      start = aimShooter().ballStart(BALL_R);
      yaw = game.aimYaw;
      glz = world.goalLineZ();
      glX = 0;
      glRoofY = TARGET_ROOF_Y;
      floorY = TARGET_ROOF_Y - 8;
    }
    // surface (toit) sous un point, selon le mode
    const surfaceAt = (p) => {
      if (game.mode === 'golf' && game.golf) {
        for (const pf of game.golf.course.platforms) {
          if (Math.abs(p.x - pf.x) < pf.hw && Math.abs(p.z - pf.z) < pf.hd) return pf.topY;
        }
        return null;
      }
      if (p.z > -5 && p.z < 21 && Math.abs(p.x) < 16) return 0; // notre toit
      return world.targetSurfaceAt(p.x, p.z);
    };

    const v = velocityFrom(game.aimPower, yaw, trig);
    const pos = start.clone();
    const prev = start.clone();
    // le brossé apparaît dans l'aperçu (c'est le joueur qui le contrôle),
    // le vent non : à vous de le compenser
    const curlAx = game.aimCurl * CURL_ACC;
    const dt = 1 / 25;
    const pts = [start.clone()];
    let hit = null;
    let framed = false;
    for (let step = 0; step < 110; step++) {
      prev.copy(pos);
      // même intégration exacte que le vol réel
      pos.x += v.x * dt + 0.5 * curlAx * dt * dt;
      pos.y += v.y * dt - 0.5 * G * dt * dt;
      pos.z += v.z * dt;
      v.x += curlAx * dt;
      v.y -= G * dt;
      // la mire : sur le plan de but (seulement au-dessus du toit — en
      // dessous, le ballon frappera la façade et tombera)
      if (prev.z >= glz && pos.z < glz) {
        const f = (prev.z - glz) / (prev.z - pos.z);
        const at = prev.clone().lerp(pos, f);
        pts.push(at);
        if (at.y > glRoofY) {
          hit = { p: new THREE.Vector3(at.x, at.y, glz + 0.06), flat: false };
          framed = Math.abs(at.x - glX) < GOAL_W / 2 - BALL_R * 0.35 && at.y < glRoofY + GOAL_H - BALL_R * 0.25;
        }
        break;
      }
      // …ou à plat sur le toit d'atterrissage
      const sy = surfaceAt(pos);
      if (sy !== null && pos.y - BALL_R < sy && v.y < 0) {
        pts.push(new THREE.Vector3(pos.x, sy + 0.1, pos.z));
        hit = { p: new THREE.Vector3(pos.x, sy + 0.05, pos.z), flat: true };
        break;
      }
      pts.push(pos.clone());
      if (pos.z < glz - 1.2 || pos.y < floorY) break;
    }
    // cadré : la mire passe à l'or — vent compris, c'est une autre histoire
    aim.show(pts.length > 60 ? pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1) : pts, hit, {
      framed, wind: api.currentWind(), camera,
    });
    game.framed = framed;
  }

  const hidePreview = () => { aim.hide(); game.framed = false; };

  // ------------------------------------------------------------ ballons ----

  const isMine = (b) => (game.mode === 'golf' ? !!b.isPlayerBall : isHuman(b.shooter));
  // d'où vient le son, vu de la caméra : −1 à gauche, 1 à droite
  const side = (b) => clamp((b.mesh.position.x - camera.position.x) / 9, -0.7, 0.7);

  // le geste du tireur, puis le départ : souffle, comète, coup de zoom
  function updateWait(b, dt) {
    b.t += dt;
    const p = clamp(b.pendingVel.length() / POWER_MAX, 0, 1);
    if (b.kickAt >= 0 && b.t >= b.kickAt) {
      b.shooter.startKick(p);
      b.kickAt = -1;
    }
    if (b.t < b.launchAt) return;
    b.vel.copy(b.pendingVel);
    b.state = 'flying';
    b.t = 0;
    b.netted = false;
    b.comet.clear();
    b.comet.add(b.mesh.position);
    const mine = isMine(b);
    audio.kick(p, mine, side(b));
    fx.kick(b.mesh.position, mine ? p : p * 0.5, b.shooter.nation.trail);
    if (mine) {
      director.punch(3 + p * 3); // la caméra « encaisse » la frappe
      addShake(0.08 + p * 0.08);
    }
  }

  // Un pas de vol. Intégration cinématique exacte (accélération constante) :
  // la trajectoire ne dépend pas du framerate et colle aux calculs analytiques
  // (IA, aide) ; vent et brossé sont deux accélérations latérales constantes.
  function fly(b, dt, wind) {
    b.t += dt;
    const pos = b.mesh.position;
    const prev = pos.clone();
    const ax = wind + (b.curl || 0);
    pos.x += b.vel.x * dt + 0.5 * ax * dt * dt;
    pos.y += b.vel.y * dt - 0.5 * G * dt * dt;
    pos.z += b.vel.z * dt;
    b.vel.x += ax * dt;
    b.vel.y -= G * dt;
    spinBall(b, dt);
    b.comet.add(pos);
    if (isHot(b)) { if (Math.random() < dt * 90) fx.ember(pos, 2); } else if (b.shooter.isPlayer && Math.random() < dt * 22) {
      fx.spark(pos, b.shooter.nation.trail);
    }
    return prev;
  }

  // la cage visée : celle du toit d'en face, ou celle du trou
  const goalNow = () => (game.mode === 'golf' && game.golf ? game.golf.course.goalInfo : duelGoalInfo);
  const duelGoalInfo = {
    x: 0, roofY: TARGET_ROOF_Y, get lineZ() { return world.goalLineZ(); },
  };

  // franchissement de la ligne : montants, gardien, but, ou à côté
  function crossLine(b, prev, gi, mine) {
    const pos = b.mesh.position;
    if (b.scored || b.state !== 'flying' || prev.z < gi.lineZ || pos.z >= gi.lineZ) return null;
    const f = (prev.z - gi.lineZ) / (prev.z - pos.z);
    const at = prev.clone().lerp(pos, f);
    const dx = at.x - gi.x;
    const y = at.y - gi.roofY;
    // poteaux et barre : la zone limite (déjà non-but) claque et renvoie
    if (hitWoodwork(b, dx, at.y, gi.roofY, gi.lineZ, mine)) {
      pos.z = gi.lineZ + BALL_R;
      fx.impact(at, 0xffe6a8, 18, 6);
      return { what: 'post' };
    }
    if (game.mode !== 'golf' && world.keeperActive()
      && Math.abs(at.x - world.keeperX()) < 0.6 && y < 1.55) return { what: 'save', at };
    if (Math.abs(dx) < GOAL_W / 2 - BALL_R * 0.35 && y > 0 && y < GOAL_H - BALL_R * 0.25) {
      // lucarne : les coins hauts valent double
      return { what: 'goal', at, lucarne: Math.abs(dx) > GOAL_W / 2 - 0.85 && y > GOAL_H - 0.62 };
    }
    // de combien, et de quel côté : le raté devient une information
    const over = y - GOAL_H;
    const side = Math.abs(dx) - GOAL_W / 2;
    return { what: 'wide', why: over > side ? 'high' : dx < 0 ? 'left' : 'right', close: Math.max(over, side) < 0.75 };
  }

  // le filet retient le ballon et se creuse au point de contact
  function catchNet(b, gi, punch) {
    if (!b.scored) return;
    const pos = b.mesh.position;
    const y = Math.max(0, pos.y - gi.roofY);
    const back = gi.lineZ - Math.max(0.42, 0.98 - 0.33 * y);
    const half = GOAL_W / 2 - BALL_R;
    pos.x = clamp(pos.x, gi.x - half, gi.x + half);
    if (pos.z >= back) return;
    pos.z = back;
    if (!b.netted) {
      b.netted = true;
      b.comet.release();
      punch(pos.x - gi.x, y, clamp(Math.abs(b.vel.z) / 20, 0.35, 1.25));
      audio.net();
    }
    b.vel.z *= -0.12;
    b.vel.x *= 0.3;
    b.vel.y *= 0.5;
  }

  // la fête au but : confettis, onde de choc, public, feux d'artifice
  function goalShow(b, at, gi, lucarne, mine) {
    const n = b.shooter.nation;
    const cols = [0xffffff, n.shirt, n.accent, 0xffd75e];
    fx.burst(at, cols, lucarne ? 80 : 50, lucarne ? 7.5 : 5.5);
    fx.shockwave(new THREE.Vector3(at.x, at.y, gi.lineZ + 0.1), lucarne ? 0xffd75e : 0xfff2c0, lucarne);
    audio.goal(mine, lucarne);
    world.cheer(mine ? 1 : 0.4);
    if (!mine) return;
    audio.cheer();
    game.hitstop = 0.075;
    game.slowmo = lucarne ? 1.15 : 0.85;
    game.goalCamPoint = at.clone();
    addShake(lucarne ? 0.22 : 0.14);
    ui.flashScreen(lucarne);
    fx.cannons(new THREE.Vector3(gi.x, gi.roofY + 0.2, gi.lineZ - 1.6), cols, 3.6, 46);
    if (lucarne || isHot(b)) {
      fx.fireworks(new THREE.Vector3(gi.x, gi.roofY + 3, gi.lineZ - 26), [0xffc93d, n.trail, 0xffffff, 0xff7a5c], lucarne ? 6 : 3);
    }
  }

  const WHY = {
    high: 'Au-dessus !', left: 'À gauche !', right: 'À droite !', short: 'Trop court !',
    nearhigh: 'Juste au-dessus !', nearleft: 'À un cheveu, à gauche !', nearright: 'À un cheveu, à droite !',
  };

  function updateBall(b, dt) {
    if (b.state === 'wait') { updateWait(b, dt); return; }
    if (b.state !== 'flying') return;

    const prev = fly(b, dt, game.wind);
    const mine = isHuman(b.shooter);
    const pos = b.mesh.position;
    // la trajectoire du joueur est mémorisée : un beau but sera rejoué
    if (b.path && mine && !b.resolved && b.path.length < 460) b.path.push({ p: pos.clone(), t: b.t });

    // guirlande, grue ou drone de la manche : le ballon peut être dévié
    if (hitObstacles(b, prev, world.duelColliders())) b.touched = true;

    const gi = duelGoalInfo;
    const tfz = world.towerFrontZ();
    const cross = crossLine(b, prev, gi, mine);
    if (cross && cross.what === 'post') {
      resolveBall(b, false, 0, 'post');
      return;
    }
    if (cross && cross.what === 'save') {
      // arrêt du gardien : le ballon est repoussé vers le vide
      const side = Math.sign(cross.at.x - world.keeperX()) || 1;
      pos.z = gi.lineZ + BALL_R;
      b.vel.z = Math.abs(b.vel.z) * 0.25;
      b.vel.x = side * (1 + Math.random() * 3);
      b.vel.y = Math.abs(b.vel.y) * 0.2;
      world.keeperDive(side);
      fx.impact(cross.at, 0xffffff, 10, 3.5);
      audio.save();
      if (mine) {
        addShake(0.14);
        audio.ohh(); // les tribunes retiennent leur souffle
        ui.flash(punch('save'), 'bad', 1.3, 'glove');
      }
      resolveBall(b, false, 0, 'save');
    } else if (cross && cross.what === 'goal') {
      b.scored = true;
      const { at, lucarne } = cross;
      if (mine) game.streak += 1;
      goalShow(b, at, gi, lucarne, mine);
      if (mine) {
        // le commentaire colle à l'action : lucarne, brossé, gardien battu…
        const kind = lucarne ? 'lucarne'
          : Math.abs(b.curl || 0) >= 1.6 ? 'curl'
            : world.keeperActive() ? 'keeper'
              : Math.abs(at.x - gi.x) < 0.7 ? 'centre' : 'goal';
        ui.flash(punch(kind), lucarne ? 'goal gold' : 'goal', lucarne ? 1.9 : 1.5);
        world.board.show(lucarne
          ? [{ text: tr('LUCARNE !'), size: 96, color: '#14204a' }, { text: '+2', size: 96, color: '#14204a' }]
          : [{ text: tr('BUT !'), size: 150, color: '#14204a' }], '#ffc93d');
        world.board.flash(1.4);
        if (game.streak >= HOT && !game.challenge) {
          ui.flash(tr('En feu : {n} d\'affilée', { n: game.streak }), 'hot', 1.6, 'flame');
        }
        if (game.matchStats) {
          game.matchStats.goals += 1;
          if (lucarne) game.matchStats.lucarnes += 1;
          game.matchStats.longest = Math.max(game.matchStats.longest,
            Math.round(distanceForRound(game.round)));
        }
        // un but d'exception mérite son replay : lucarne ou gros brossé —
        // jamais en Défi, jamais deux manches de suite
        if (!game.challenge && b.path && b.path.length > 6 && game.round - (game.lastReplay || -9) > 1
          && (lucarne || Math.abs(b.curl || 0) >= 2.2)) {
          game.lastReplay = game.round;
          game.pendingReplay = { path: b.path, ballIdx: game.balls.indexOf(b), impact: at.clone() };
        }
      }
      resolveBall(b, true, lucarne ? 2 : 1);
      b.shooter.celebrate();
    } else if (cross) {
      resolveBall(b, false, 0, (cross.close ? 'near' : '') + cross.why);
    }

    catchNet(b, gi, world.punchDuelNet);

    // façade et rebord de la tour d'en face
    if (!b.scored && prev.z >= tfz && pos.z < tfz) {
      const f = (prev.z - tfz) / (prev.z - pos.z);
      const iy = prev.y + (pos.y - prev.y) * f;
      if (iy < TARGET_ROOF_Y + BALL_R * 0.9 && Math.abs(pos.x) < TARGET_HALF_W + BALL_R * 0.4) {
        pos.z = tfz + BALL_R;
        b.vel.z *= -0.3;
        b.vel.x *= 0.5;
        b.vel.y *= 0.4;
        if (mine) { audio.thump(); addShake(0.08); }
      }
    }

    // toit d'en face : la pelouse, puis les gradins où le public l'attrape
    const surf = world.targetSurfaceAt(pos.x, pos.z);
    if (surf !== null && pos.y - BALL_R < surf) {
      if (prev.y - BALL_R >= surf - 0.02 && b.vel.y < 0) {
        pos.y = surf + BALL_R;
        if (world.inStand(pos.z)) {
          b.vel.multiplyScalar(0.55);
          if (mine && !b.inCrowd) { b.inCrowd = true; world.cheer(0.5); }
        }
        bounce(b);
      } else if (world.inStand(pos.z) && !b.scored) { // contremarche
        pos.z = prev.z;
        b.vel.z *= -0.25;
        b.vel.x *= 0.6;
      }
    }

    // tir trop court : retombe sur notre toit, il n'ira plus à la cage
    if (pos.z > -5 && pos.z < 21 && Math.abs(pos.x) < 16
      && pos.y - BALL_R < 0 && b.vel.y < 0) {
      pos.y = BALL_R;
      resolveBall(b, false, 0, 'short');
      bounce(b);
    }
    // ou plonge dans la rue avant d'arriver
    if (!b.resolved && pos.y < TARGET_ROOF_Y - 1.6) resolveBall(b, false, 0, b.touched ? 'hit' : 'short');

    // perdu dans le vide / sécurité
    if (pos.y < -62 || b.t > 7.5) {
      b.mesh.visible = false;
      b.state = 'done';
      resolveBall(b, b.scored);
    }
  }

  // Poteaux et barre transversale : ne mord QUE sur la zone qui n'était
  // déjà pas un but (aucun but existant n'est volé) — le raté devient
  // spectaculaire au lieu d'être muet. dx : écart au centre de la cage.
  function hitWoodwork(b, dx, iy, roofY, glz, mine) {
    const inPostBand = Math.abs(dx) >= GOAL_W / 2 - BALL_R * 0.35
      && Math.abs(dx) < GOAL_W / 2 + 0.24
      && iy > roofY - 0.05 && iy < roofY + GOAL_H + 0.1;
    const inBarBand = iy >= roofY + GOAL_H - BALL_R * 0.25
      && iy < roofY + GOAL_H + 0.26
      && Math.abs(dx) < GOAL_W / 2 + 0.1;
    if (!inPostBand && !inBarBand) return false;
    b.vel.z = Math.abs(b.vel.z) * 0.3;
    if (inPostBand) b.vel.x = Math.sign(dx) * Math.abs(b.vel.x || 2) * 0.7 + Math.sign(dx) * 1.5;
    if (inBarBand) b.vel.y = -Math.abs(b.vel.y) * 0.3 - 1;
    game.events.post = (game.events.post || 0) + 1;
    audio.post();
    if (mine) {
      addShake(0.24);
      game.hitstop = 0.06;
      audio.ohh(); // toute la tribune y a cru
      ui.flash(tr(inBarBand ? 'La barre !' : 'Le poteau !'), 'bad', 1.3);
      world.cheer(0.35);
    }
    return true;
  }

  // Déviation par les obstacles aériens (câbles, drone, grue). Le point
  // médian du pas est testé aussi : pas de tunnel à bas framerate.
  function hitObstacles(b, prev, colliders) {
    if (!colliders || !colliders.length || b.state !== 'flying') return false;
    const pos = b.mesh.position;
    for (const c of colliders) {
      if (c.type === 'cable') {
        const rr = BALL_R + 0.14;
        for (const f of [0.5, 1]) {
          const qx = prev.x + (pos.x - prev.x) * f;
          const qy = prev.y + (pos.y - prev.y) * f;
          const qz = prev.z + (pos.z - prev.z) * f;
          const cx = Math.max(c.x - c.halfLen, Math.min(c.x + c.halfLen, qx));
          const dx = qx - cx;
          const dy = qy - c.y;
          const dz = qz - c.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2) || 1e-4;
          const nx = dx / d;
          const ny = dy / d;
          const nz = dz / d;
          const dot = b.vel.x * nx + b.vel.y * ny + b.vel.z * nz;
          if (dot < 0) {
            b.vel.x -= 2 * dot * nx;
            b.vel.y -= 2 * dot * ny;
            b.vel.z -= 2 * dot * nz;
            b.vel.multiplyScalar(0.5);
          }
          pos.set(cx + nx * rr, c.y + ny * rr, c.z + nz * rr);
          game.events.cable = (game.events.cable || 0) + 1;
          if (isMine(b)) addShake(0.2);
          audio.ping();
          fx.impact(pos, 0xffd58a, 16, 5);
          if (isMine(b)) {
            ui.flash(tr('Dans la guirlande !'), 'bad', 1.1);
            if (game.golf) game.golf.snag = game.club;
          }
          return true;
        }
      } else if (c.type === 'box') {
        const p = c.mesh.position;
        if (Math.abs(pos.x - p.x) < c.hw + BALL_R && Math.abs(pos.y - p.y) < c.hh + BALL_R
          && Math.abs(pos.z - p.z) < c.hd + BALL_R) {
          const ox = c.hw + BALL_R - Math.abs(pos.x - p.x);
          const oy = c.hh + BALL_R - Math.abs(pos.y - p.y);
          const oz = c.hd + BALL_R - Math.abs(pos.z - p.z);
          if (ox <= oy && ox <= oz) {
            pos.x = p.x + Math.sign(pos.x - p.x) * (c.hw + BALL_R);
            b.vel.x *= -0.45; b.vel.y *= 0.7; b.vel.z *= 0.7;
          } else if (oy <= oz) {
            pos.y = p.y + Math.sign(pos.y - p.y) * (c.hh + BALL_R);
            b.vel.y *= -0.45; b.vel.x *= 0.7; b.vel.z *= 0.7;
          } else {
            pos.z = p.z + Math.sign(pos.z - p.z) * (c.hd + BALL_R);
            b.vel.z *= -0.45; b.vel.x *= 0.7; b.vel.y *= 0.7;
          }
          if (c.drone) c.drone.wobble = 1; // le drone encaisse et tangue
          game.events[c.kind || 'box'] = (game.events[c.kind || 'box'] || 0) + 1;
          if (isMine(b)) addShake(0.2);
          audio.thump();
          fx.impact(pos, c.kind === 'drone' ? 0x9fe4ff : 0xffc86a, 16, 5);
          if (isMine(b)) ui.flash(tr(c.kind === 'drone' ? 'Drone percuté !' : 'La grue !'), 'bad', 1.1);
          return true;
        }
      }
    }
    return false;
  }

  function bounce(b) {
    if (isMine(b) && b.vel.y < -2) audio.bounce(-b.vel.y / 16, side(b));
    b.vel.y *= -0.45;
    b.vel.x *= 0.72;
    b.vel.z *= 0.72;
    if (b.vel.length() < 2.2) {
      b.state = 'done'; // au repos : plus d'intégration physique
      b.vel.set(0, 0, 0);
      resolveBall(b, b.scored);
    }
  }

  function resolveBall(b, scored, pts = 1, why = '') {
    if (b.resolved) return;
    b.resolved = true;
    b.missed = !scored;
    b.why = why;
    b.pts = scored ? pts : 0; // les Défis « lucarne » exigent pts = 2
    const human = isHuman(b.shooter);
    if (human) lessonOver(scored);
    if (scored) {
      b.shooter.score += pts;
      if (!game.challenge) ui.updateChips(game.shooters); // pas de puces en Défi
      if (human) {
        bumpStats(pts === 2 ? { goals: 1, lucarnes: 1 } : { goals: 1 });
        // vos buts agacent les rivaux : bras croisés, tête secouée
        for (const s of game.shooters) {
          if (s.alive && !isHuman(s) && Math.random() < 0.75) s.react('grumble');
        }
      }
      return;
    }
    // le tireur qui rate se prend la tête dans les mains
    b.shooter.react('dismay');
    if (!human) return;
    game.streak = 0;
    if (why === 'post' || why === 'save' || why === 'hit') return; // déjà commenté
    ui.flash(tr(WHY[why] || 'Raté…'), 'bad', 1.1);
    if (why.startsWith('near')) audio.ohh();
    audio.miss();
  }

  // --------------------------------------------------------- résolution ----

  function applyMisses() {
    for (const b of game.balls) {
      if (!b.shooter.alive || !b.missed) continue;
      const left = b.shooter.breakPlank(fx);
      audio.crack(side(b));
      addShake(0.16);
      if (left <= 0) {
        b.shooter.fallOff(fx);
        audio.fall(side(b));
        const mine = isHuman(b.shooter);
        game.fallen = b.shooter;
        ui.flash(
          mine && !game.locals ? tr('Vos planches cèdent !')
            : tr('{n} tombe !', { n: team(b.shooter.nation, true) }),
          mine ? 'bad' : 'small', 1.8, mine ? '' : 'plank',
        );
      }
      b.missed = false;
    }
    ui.updateChips(game.shooters);
  }

  function evaluateEnd() {
    const humans = (game.locals || [game.playerIdx]).map((i) => game.shooters[i]);
    const bots = game.shooters.filter((s) => !humans.includes(s));
    const alive = game.shooters.filter((s) => s.alive);

    if (humans.every((s) => !s.alive)) {
      return {
        done: true, cls: 'lose', sound: 'lose',
        title: game.locals ? tr('Les deux joueurs sont tombés') : tr('Défaite'),
      };
    }
    if (alive.length === 1) {
      const last = alive[0];
      return humans.includes(last)
        ? {
          done: true, cls: 'win', sound: 'win',
          title: game.locals ? tr('{n} gagne !', { n: team(last.nation, true) }) : tr('Victoire !'),
        }
        : { done: true, title: tr('Défaite'), cls: 'lose', sound: 'lose' };
    }
    // solo : les deux IA tombées = victoire immédiate
    if (!game.locals && bots.every((s) => !s.alive)) {
      return { done: true, title: tr('Victoire !'), cls: 'win', sound: 'win' };
    }
    if (game.round >= game.roundsMax) {
      const top = Math.max(...alive.map((s) => s.score));
      const leaders = alive.filter((s) => s.score === top);
      if (leaders.length === 1) {
        const leader = leaders[0];
        const win = humans.includes(leader);
        const title = game.locals
          ? (win ? tr('{n} gagne !', { n: team(leader.nation, true) })
            : tr('L\'ordinateur l\'emporte'))
          : (win ? tr('Victoire !') : tr('Défaite'));
        return { done: true, title, cls: win ? 'win' : 'lose', sound: win ? 'win' : 'lose' };
      }
      // solo : le joueur hors du peloton de tête n'a plus rien à jouer
      if (!game.locals && !leaders.includes(playerShooter())) {
        return { done: true, title: tr('Défaite'), cls: 'lose', sound: 'lose' };
      }
      // toujours ex æquo en tête : mort subite, mais pas indéfiniment —
      // le verdict d'une manche décisive est rendu AVANT le plafond
      if (game.round >= game.hardCap) {
        return { done: true, title: tr('Égalité'), cls: '', sound: 'lose' };
      }
      return { done: false };
    }
    return { done: false };
  }

  // =============================================================== DÉFIS ===

  // Un défi : un seul tireur, une situation figée (distance, vent, gardien,
  // obstacles), 2-3 tirs pour marquer. Étoiles = 4 − tirs utilisés.
  function startChallenge(teamIdx, idx) {
    clearMatch();
    game.tournament = null;
    game.mode = 'duel'; // même physique et même caméra que le Duel
    game.challenge = { idx, teamIdx, spec: CHALLENGES[idx], shot: 1, done: null };
    const c = game.challenge.spec;
    game.roster = [NATIONS[teamIdx]];
    game.playerIdx = 0;
    const s = new Shooter(scene, NATIONS[teamIdx], 0, true, { planks: false });
    game.shooters.push(s);
    game.balls.push(makeBall(s));
    game.round = 1;
    game.wind = c.wind || 0;
    world.setDistance(c.dist, true);
    world.setDayNight(c.night || 0);
    world.setKeeper(!!c.keeper, c.keeper || 1);
    world.setDuelObstacles(c.obstacles || []);
    ui.startChallenge();
    ui.setChallengeHud(idx, c, 1);
    ui.setWind(game.wind);
    world.setWindVisual(game.wind);
    ui.flash(tr(c.name), 'round', 1.8);
    if (c.lucarne) ui.flash(tr('Visez un coin haut de la cage'), 'small', 2.4, 'target');
    startChallengeShot();
  }

  function startChallengeShot() {
    const b = game.balls[0];
    const s = game.shooters[0];
    b.state = 'idle';
    b.scored = false;
    b.resolved = false;
    b.t = 0;
    b.kickAt = -1;
    b.launchAt = -1;
    b.curl = 0;
    b.mesh.visible = true;
    b.mesh.position.copy(s.ballStart(BALL_R));
    game.state = 'intro';
    game.t = 0.9;
    ui.setChallengeHud(game.challenge.idx, game.challenge.spec, game.challenge.shot);
  }

  function evaluateChallenge() {
    const c = game.challenge;
    const b = game.balls[0];
    const win = !!b.scored && (!c.spec.lucarne || b.pts === 2);
    if (win) {
      return { done: true, win: true, stars: Math.max(1, 4 - c.shot) };
    }
    if (c.shot >= c.spec.shots) return { done: true, win: false, stars: 0 };
    return { done: false };
  }

  // ce que lance le bouton de fin : le défi suivant, ou le même s'il est manqué
  function nextChallenge() {
    const c = game.challenge;
    return { team: c.teamIdx, idx: c.done.win && c.idx + 1 < CHALLENGES.length ? c.idx + 1 : c.idx };
  }

  // ============================================================= TOURNOI ===

  function startTournament(teamIdx) {
    clearMatch();
    game.challenge = null;
    // six adversaires distincts tirés des sept nations restantes :
    // deux par tour (quart, demie, finale)
    const pool = NATIONS.map((_, i) => i).filter((i) => i !== teamIdx);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    game.tournament = { teamIdx, stage: 0, foes: pool.slice(0, 6), pendingNext: false };
    startTournamentMatch();
  }

  function startTournamentMatch() {
    clearMatch();
    game.mode = 'duel';
    setMatchFormat(5, 7); // 5 manches, la cage recule vite : mêmes distances qu'en duel
    const t = game.tournament;
    t.pendingNext = false;
    game.roster = [
      NATIONS[t.foes[t.stage * 2]],
      NATIONS[t.teamIdx],
      NATIONS[t.foes[t.stage * 2 + 1]],
    ];
    game.playerIdx = 1;
    ui.buildChips(game.roster, 1);
    game.roster.forEach((nation, i) => {
      const s = new Shooter(scene, nation, TRIO[i].x, i === game.playerIdx, { z: TRIO[i].z });
      game.shooters.push(s);
      game.balls.push(makeBall(s));
    });
    game.round = 1;
    game.hintShown = false;
    game.windAnnounced = false;
    resetMatchStats();
    rollWeather();
    game.introShow = true;
    ui.startMatch();
    ui.updateChips(game.shooters);
    ui.flash(tr(TOURNEY_STAGES[t.stage]), 'round low', 2, 'trophy');
    startRound();
  }

  // verdict du match replacé dans le contexte du tournoi ; appelé à l'écran
  // de fin, il prépare aussi l'éventuel match suivant (bouton CONTINUER)
  function tournamentVerdict(end) {
    const t = game.tournament;
    const won = end.cls === 'win'; // l'égalité au plafond élimine aussi
    if (won && t.stage < 2) {
      t.pendingNext = true;
      const nf = [NATIONS[t.foes[(t.stage + 1) * 2]], NATIONS[t.foes[(t.stage + 1) * 2 + 1]]];
      return {
        title: tr(t.stage === 0 ? 'Quart remporté !' : 'Demie remportée !'),
        cls: 'win',
        result: {
          mode: 'tourney',
          stage: tr(TOURNEY_STAGES[t.stage]),
          won: true,
          next: { stage: tr(TOURNEY_STAGES[t.stage + 1]), foes: [tr(nf[0].name), tr(nf[1].name)] },
        },
      };
    }
    if (won) {
      return {
        title: tr('Champion du tournoi !'),
        cls: 'win',
        result: { mode: 'tourney', stage: tr(TOURNEY_STAGES[2]), won: true, champion: true },
      };
    }
    return {
      title: tr('Fin du tournoi'),
      cls: 'lose',
      result: { mode: 'tourney', stage: tr(TOURNEY_STAGES[t.stage]), won: false, eliminated: tr(TOURNEY_STAGES[t.stage]) },
    };
  }

  function tournamentNext() {
    const t = game.tournament;
    if (!t || !t.pendingNext) return;
    t.stage += 1;
    startTournamentMatch();
  }

  // ============================================================ PARCOURS ===

  function startGolf(teamIdx, golfOpts = {}) {
    clearMatch();
    game.tournament = null;
    game.challenge = null;
    game.mode = 'golf';
    world.setDuelTargetVisible(false);
    // Parcours du jour : même graine (date UTC), même vent, même difficulté
    // pour tout le monde — sinon graine aléatoire et 3 ou 9 trous au choix
    const daily = !!golfOpts.daily;
    const count = daily ? 3 : (golfOpts.count === 9 ? 9 : 3);
    // golfOpts.seed : crochet de test/débogage pour rejouer un tracé précis
    const seed = daily ? dateSeed()
      : Number.isInteger(golfOpts.seed) ? (golfOpts.seed >>> 0)
        : ((Math.random() * 0x7fffffff) | 0);
    if (daily) game.difficulty = 'normal';
    buildRoster(teamIdx);
    // les trois nations jouent le parcours ; pas de planches au golf
    game.roster.forEach((nation, i) => {
      const s = new Shooter(scene, nation, 0, i === game.playerIdx, { planks: false });
      game.shooters.push(s);
      const b = makeBall(s);
      b.isPlayerBall = i === game.playerIdx;
      game.balls.push(b);
    });
    game.golf = {
      hole: 0, scores: [], course: null, strokes: 0,
      holes: generateCourse(seed, count),
      daily,
      date: new Date().toISOString().slice(0, 10),
      kind: daily ? 'daily' : (count === 9 ? 'p9' : 'p3'),
      totals: [0, 0, 0],
      rivals: [0, 2].map((i) => ({
        i, rest: new THREE.Vector3(), groundY: 0,
        strokes: 0, holed: false, capped: false, think: 0, misses: 0,
      })),
      frozen: false,
    };
    ui.startGolf(game.playerIdx);
    ui.syncClub(game.club);
    // météo seedée avec le parcours : le même ciel pour tous au jour le jour
    applyWeather(weatherForSeed(seed));
    startHole(0);
  }

  function startHole(i) {
    const g = game.golf;
    if (g.course) {
      g.course.dispose();
      world.restoreCity();
    }
    g.hole = i;
    g.strokes = 0;
    game.goalCamPoint = null;
    game.landing = null;
    g.spec = g.holes[i];
    g.course = buildCourse(scene, g.spec);
    world.clearCorridor(g.course.boxes);
    g.rest = new THREE.Vector3(0, BALL_R, 1.5);
    g.groundY = 0;
    g.frozen = false;
    // la lumière tombe d'un cran à chaque trou
    world.setDayNight(i / Math.max(1, g.holes.length - 1));
    // vent seedé avec le trou ; le Parcours du jour l'applique tel quel pour
    // que tous les joueurs affrontent exactement les mêmes conditions
    g.wind = g.daily ? g.spec.wind
      : Math.round(g.spec.wind * diff().wind * 10) / 10;
    ui.setWind(g.wind);
    world.setWindVisual(g.wind);
    // les rivales démarrent de part et d'autre du joueur
    g.rivals.forEach((r, k) => {
      r.rest.set(k === 0 ? -1.7 : 2.2, BALL_R, -2.6);
      r.groundY = 0;
      r.strokes = 0;
      r.holed = false;
      r.capped = false;
      r.misses = 0;
      r.think = 1.4 + k * 1.2 + Math.random();
      const b = game.balls[r.i];
      b.state = 'idle';
      b.resolved = true;
      b.scored = false;
      b.mesh.visible = true;
      b.mesh.position.copy(r.rest);
      game.shooters[r.i].standAt(r.rest, r.groundY, headingTo(r.rest));
    });
    golfChips();
    game.state = 'g_intro';
    game.t = 0;
    ui.flash(`${tHole(g.spec.name)} · ${tr('Par')} ${g.spec.par}`, 'round low', 2.2, 'flag');
    placeGolfShot();
    // survol du trou : on part de la cage et on recule jusqu'au joueur
    const gi = g.course.goalInfo;
    const view = golfView(0);
    const pts = [new THREE.Vector3(gi.x, gi.roofY + 3.2, gi.lineZ + 12)];
    const roofs = g.course.platforms.filter((p) => !p.isStart && p !== gi.platform).reverse();
    for (const p of roofs) pts.push(new THREE.Vector3(p.x, p.topY + 7.5, p.z + p.hd));
    pts.push(view.pos);
    g.flyby = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  }

  // prochaine étape : la cage si elle est à portée, sinon le toit suivant
  function golfTarget() {
    const g = game.golf;
    const gi = g.course.goalInfo;
    const here = g.rest;
    const goal = { x: gi.x, y: gi.roofY + GOAL_H * 0.45, z: gi.lineZ - 0.2, goal: true };
    if (Math.hypot(gi.x - here.x, gi.lineZ - here.z) < 55) return goal;
    const next = g.course.platforms.find((p) => !p.isStart && p.z + p.hd < here.z - 8);
    return next && next !== gi.platform ? { x: next.x, y: next.topY + BALL_R, z: next.z, goal: false } : goal;
  }

  function headingTo(from) {
    const gi = game.golf.course.goalInfo;
    return Math.atan2(gi.x - from.x, -(gi.lineZ - from.z));
  }

  // au golf, la puce d'équipe affiche le cumul de coups (moins = mieux)
  function golfChips() {
    const g = game.golf;
    game.shooters.forEach((s, i) => {
      const cur = i === game.playerIdx ? g.strokes
        : g.rivals.find((r) => r.i === i).strokes;
      s.score = g.totals[i] + cur;
    });
    ui.updateChips(game.shooters);
  }

  // repositionne tireur, ballon, caméra et HUD pour le coup à jouer
  function placeGolfShot() {
    const g = game.golf;
    const gi = g.course.goalInfo;
    const dx = gi.x - g.rest.x;
    const dz = gi.lineZ - g.rest.z;
    g.distToGoal = Math.hypot(dx, dz);
    faceNext(); // le toit à viser reste à l'écran
    clearSight();
    updateGolfGoalFrac();
    ui.setGolfHud(g.spec, g.holes.length, g.strokes, g.distToGoal);
    playerShooter().standAt(g.rest, g.groundY, g.heading);
    const b = playerBall();
    b.mesh.visible = true;
    b.mesh.position.copy(g.rest);
    b.state = 'idle';
    b.resolved = true;
    b.scored = false;
  }

  // un rival posé dans l'axe de visée s'écarte d'un pas, sans quitter le toit
  function clearSight(rivals = game.golf.rivals) {
    const g = game.golf;
    const sin = Math.sin(g.heading);
    const cos = Math.cos(g.heading);
    const roof = g.course.platforms.find((p) => Math.abs(g.rest.x - p.x) < p.hw + 0.5 && Math.abs(g.rest.z - p.z) < p.hd + 0.5);
    const inside = (q) => !roof || (Math.abs(q.x - roof.x) < roof.hw - 0.6 && Math.abs(q.z - roof.z) < roof.hd - 0.6);
    for (const r of rivals) {
      const dx = r.rest.x - g.rest.x;
      const dz = r.rest.z - g.rest.z;
      const run = dx * sin - dz * cos;
      const side = dx * cos + dz * sin;
      if (run < -9 || run > 8 || Math.abs(side) > 2.3) continue;
      // chacun son côté, sauf s'il est déjà franchement de l'autre
      let dir = Math.abs(side) > 1.2 ? Math.sign(side) : r.i ? 1 : -1;
      const at = (d) => ({ x: r.rest.x + cos * (d * 2.4 - side), z: r.rest.z + sin * (d * 2.4 - side) });
      if (!inside(at(dir))) dir = -dir;
      const q = at(dir);
      if (inside(q)) r.slide = q;
    }
  }
  function slideRivals(dt) {
    for (const r of game.golf.rivals) {
      const b = game.balls[r.i];
      if (!r.slide || b.state === 'wait') continue; // il frappe : il s'écartera juste après
      const k = 1 - Math.exp(-dt * 5);
      r.rest.x += (r.slide.x - r.rest.x) * k;
      r.rest.z += (r.slide.z - r.rest.z) * k;
      // son ballon le suit, sauf s'il vole ou dort déjà dans le filet
      if (b.state !== 'flying' && !r.holed) b.mesh.position.set(r.rest.x, r.groundY + BALL_R, r.rest.z);
      game.shooters[r.i].standAt(r.rest, r.groundY, headingTo(r.rest));
      if (Math.hypot(r.slide.x - r.rest.x, r.slide.z - r.rest.z) < 0.03) r.slide = null;
    }
  }

  const clubTrig = () => (game.club === 'cloche' ? T_CLOCHE : T_TENDU);

  // repère de jauge : la cage à portée, ou le centre du prochain toit
  function updateGolfGoalFrac() {
    const g = game.golf;
    const shot = solveShot(g.rest, g.target, clubTrig());
    game.goalFrac = shot.v > 0 ? Math.min(1, (shot.v / POWER_MAX) ** 2) : null;
  }

  function setClub(club) {
    game.club = club;
    if (game.state === 'g_aim') ui.hint(null); // conseil suivi
    if (game.mode === 'golf' && game.golf && game.golf.course) updateGolfGoalFrac();
  }

  function golfShoot() {
    ui.coach(false);
    ui.hint(null);
    hidePreview();
    const g = game.golf;
    const gi = g.course.goalInfo;
    const start = g.rest.clone();
    const curl = game.aimCurl * CURL_ACC;
    let vel = velocityFrom(game.aimPower, g.heading + game.aimYaw, clubTrig());
    vel = applyAssist(start, vel, gi, g.wind, curl);
    g.strokes += 1;
    ui.setGolfHud(g.spec, g.holes.length, g.strokes, g.distToGoal);
    golfChips();
    const b = playerBall();
    g.from = start.clone();
    g.fromY = g.groundY;
    game.hops = 0;
    b.touched = false;
    b.pendingVel = vel;
    b.curl = curl;
    b.kickAt = 0;
    b.launchAt = 0.2;
    b.state = 'wait';
    b.resolved = false;
    b.t = 0;
    b.onResolve = (outcome, platform) => { game.golfOutcome = { outcome, platform }; };
    game.golfOutcome = null;
    const out = simFlight(start, vel);
    game.landing = out.type === 'landed' ? out.point
      : out.type === 'goal' ? new THREE.Vector3(gi.x, gi.roofY + 0.9, gi.lineZ) : null;
    game.shotHeading = Math.atan2(vel.x, -vel.z);
    game.state = 'g_flight';
    game.t = 0;
  }

  // vise la prochaine étape depuis la position du ballon
  function faceNext() {
    const g = game.golf;
    g.target = golfTarget();
    g.heading = Math.atan2(g.target.x - g.rest.x, -(g.target.z - g.rest.z));
  }

  function resolveGolf(b, outcome, platform) {
    if (b.resolved) return;
    b.resolved = true;
    if (b.onResolve) b.onResolve(outcome, platform);
  }

  // où la bâche envoie le ballon : le centre du toit suivant, ou le devant de
  // la cage si c'est le dernier
  function padTarget(platform) {
    const { platforms: ps, goalInfo: gi } = game.golf.course;
    const next = ps[ps.indexOf(platform) + 1];
    return { next, to: new THREE.Vector3(next.x, next.topY + BALL_R, next === gi.platform ? gi.lineZ + PENALTY + 1 : next.z) };
  }
  // arrêté sur le toit de la cage sans marquer : penalty. (Un ballon mort
  // derrière la cage, ou à ses pieds, rendait le trou impossible à finir.)
  function penaltySpot(platform, side = 0) {
    const gi = game.golf.course.goalInfo;
    return platform === gi.platform
      ? new THREE.Vector3(gi.x + side * 2.6, gi.roofY + BALL_R, gi.lineZ + PENALTY) : null;
  }

  function golfBounce(b, platform) {
    // bâche élastique : elle propulse vers le toit suivant, vent compris. (Un
    // rebond libre finissait presque toujours dans le vide, et une bâche sur
    // six n'offrait aucun tir gagnant.)
    if (platform && platform.deco === 'trampo' && b.vel.y < -5 && !b.scored) {
      const at = b.mesh.position;
      const { to } = padTarget(platform);
      const mine = b.isPlayerBall;
      if (!mine) { to.x += gauss() * 1.6; to.z += gauss() * 1.6; } // ils n'arrivent pas tous au même point
      if (mine) { // la caméra repart avec le ballon
        const g = game.golf;
        g.from = at.clone();
        g.fromY = platform.topY;
        game.landing = to.clone();
        game.shotHeading = Math.atan2(to.x - at.x, -(to.z - at.z));
        game.hops += 1;
      }
      const first = solveShot(at, to, T_CLOCHE);
      to.x -= 0.5 * game.golf.wind * first.t * first.t;
      b.vel.copy(shotVector(solveShot(at, to, T_CLOCHE), T_CLOCHE));
      b.curl = 0;
      b.t = 0;
      game.events.trampo = (game.events.trampo || 0) + 1;
      audio.boing();
      fx.impact(at, 0x8fe0ff, 26, 7);
      fx.shockwave(at.clone(), 0x8fe0ff);
      if (mine) {
        addShake(0.16);
        director.punch(5);
        ui.flash(tr('Tremplin !'), 'goal', 1.3, 'spring');
        bumpStats({ trampos: 1 });
      }
      return;
    }
    // atterrissage « golf » : le toit absorbe l'élan (les frappes tendues
    // arrivent à ~20 m/s, sans fort amortissement le ballon roulerait
    // toujours hors de la plateforme) — mais un ballon trop long peut
    // encore finir dans le vide : c'est le jeu
    if (b.isPlayerBall && b.vel.y < -4) {
      audio.bounce(-b.vel.y / 14);
      fx.kick(b.mesh.position, 0.25, 0xffffff);
    }
    b.vel.y *= -0.26;
    b.vel.x *= 0.22;
    b.vel.z *= 0.22;
    if (b.vel.length() < 3) {
      b.state = 'done';
      b.vel.set(0, 0, 0);
      resolveGolf(b, b.scored ? 'goal' : 'landed', platform);
    }
  }

  function updateGolfBall(b, dt) {
    if (b.state === 'wait') { updateWait(b, dt); return; }
    if (b.state !== 'flying') return;

    const g = game.golf;
    const gi = g.course.goalInfo;
    const prev = fly(b, dt, g.wind);
    const pos = b.mesh.position;

    // obstacles seedés du trou (câbles, drones)…
    hitObstacles(b, prev, g.course.obs.colliders);
    // …et colonnes d'air : portance tant que le ballon est dans le cylindre
    for (const L of g.course.obs.lifts) {
      const lx = pos.x - L.x;
      const lz = pos.z - L.z;
      if (pos.y < L.topY && lx * lx + lz * lz < L.r * L.r) {
        b.vel.y = Math.min(b.vel.y + 34 * dt, 13);
        game.events.lift = (game.events.lift || 0) + 1;
        if (game.events.lift === 1 && b.isPlayerBall) {
          ui.flash(tr('Courant ascendant'), 'small', 1.3, 'wind');
        }
      }
    }

    // franchit-il la ligne de but ?
    const cross = crossLine(b, prev, gi, b.isPlayerBall);
    if (cross && cross.what === 'goal') {
      b.scored = true;
      goalShow(b, cross.at, gi, false, b.isPlayerBall);
      if (b.isPlayerBall) ui.flash(tr('But !'), 'goal', 1.4);
      b.shooter.celebrate();
      resolveGolf(b, 'goal', gi.platform);
    }

    catchNet(b, gi, g.course.punchNet);

    // plateformes : toits et façades
    for (const p of g.course.platforms) {
      const insideX = Math.abs(pos.x - p.x) < p.hw;
      const insideZ = Math.abs(pos.z - p.z) < p.hd;
      if (!(insideX && insideZ) || pos.y - BALL_R >= p.topY) continue;
      if (prev.y - BALL_R >= p.topY - 0.02 && b.vel.y < 0) {
        pos.y = p.topY + BALL_R;
        golfBounce(b, p);
      } else if (prev.z >= p.z + p.hd) {
        pos.z = p.z + p.hd + BALL_R;
        b.vel.z *= -0.3; b.vel.x *= 0.5; b.vel.y *= 0.4;
      } else if (prev.z <= p.z - p.hd) {
        pos.z = p.z - p.hd - BALL_R;
        b.vel.z *= -0.3; b.vel.x *= 0.5; b.vel.y *= 0.4;
      } else if (prev.x <= p.x - p.hw) {
        pos.x = p.x - p.hw - BALL_R;
        b.vel.x *= -0.3; b.vel.z *= 0.5; b.vel.y *= 0.4;
      } else if (prev.x >= p.x + p.hw) {
        pos.x = p.x + p.hw + BALL_R;
        b.vel.x *= -0.3; b.vel.z *= 0.5; b.vel.y *= 0.4;
      } else {
        pos.y = p.topY + BALL_R;
        golfBounce(b, p);
      }
    }

    // perdu dans le vide / sécurité
    if (pos.y < -60 || b.t > 9) {
      b.mesh.visible = false;
      b.state = 'done';
      resolveGolf(b, b.scored ? 'goal' : 'void', null);
    }
  }

  // ------------------------------------------------------ rivales IA -------

  // vitesse d'un coup rival : vise la prochaine plateforme (ou la cage à
  // portée) avec une dispersion gaussienne et une lecture partielle du vent.
  // `misses` : ballons déjà perdus d'ici — ils en tirent la leçon.
  function aiGolfVelocity(start, misses = 0) {
    const learn = 0.7 ** misses;
    const [shot, land] = diff().golf.map((k) => k * learn);
    const g = game.golf;
    const gi = g.course.goalInfo;
    const dist = Math.hypot(gi.x - start.x, gi.lineZ - start.z);
    let target;
    if (dist < 55) {
      const sig = shot * clamp(dist / 32, 0.32, 1); // un penalty ne se rate guère
      target = new THREE.Vector3(
        gi.x + gauss() * sig,
        Math.max(gi.roofY - 0.5, gi.roofY + GOAL_H * 0.45 + gauss() * 0.68 * sig),
        gi.lineZ - 0.2,
      );
    } else {
      const ps = g.course.platforms;
      let idx = ps.findIndex((p) => Math.abs(start.x - p.x) < p.hw + 0.6
        && Math.abs(start.z - p.z) < p.hd + 0.6);
      if (idx < 0) idx = 0;
      const next = ps[Math.min(idx + 1, ps.length - 1)];
      const sig = Math.min(next.hw, next.hd) * 0.34 * land;
      target = new THREE.Vector3(
        next.x + gauss() * sig,
        next.topY + BALL_R,
        next.z + gauss() * sig,
      );
    }
    // les rivales sortent la cloche pour grimper sur un toit bien plus haut, et
    // changent de frappe quand la précédente a échoué (obstacle sur la route)
    const lob = target.y - start.y > 2;
    const trig = lob === (misses % 2 === 0) ? T_CLOCHE : T_TENDU;
    const first = solveShot(start, target, trig);
    const read = 1 - (0.1 + Math.random() * 0.3) * learn;
    target.x -= 0.5 * g.wind * first.t * first.t * read;
    return shotVector(solveShot(start, target, trig), trig);
  }

  function rivalShoot(r) {
    const g = game.golf;
    r.strokes += 1;
    golfChips();
    const b = game.balls[r.i];
    b.mesh.visible = true;
    b.mesh.position.copy(r.rest);
    b.pendingVel = aiGolfVelocity(r.rest.clone(), r.misses);
    b.kickAt = 0;
    b.launchAt = 0.2;
    b.state = 'wait';
    b.resolved = false;
    b.scored = false;
    b.t = 0;
    b.onResolve = (outcome, platform) => {
      if (outcome === 'goal') {
        r.holed = true;
        ui.flash(tr('{n} termine en {s}', { n: team(game.roster[r.i], true), s: r.strokes }), 'small', 1.6, 'flag');
      } else if (outcome === 'landed') {
        r.misses = 0;
        r.slide = null;
        r.rest.copy(b.mesh.position);
        r.groundY = platform.topY;
        r.think = 1.8 + Math.random() * 1.6;
        game.shooters[r.i].standAt(r.rest, r.groundY, headingTo(r.rest));
        r.slide = penaltySpot(platform, r.i ? 1 : -1);
        if (!r.slide && game.state === 'g_aim') clearSight([r]); // tombé sur vous : il s'écarte
      } else { // vide
        r.misses += 1;
        r.strokes += 1;
        golfChips();
        b.mesh.visible = false;
        r.think = 1.5 + Math.random();
      }
      if (!r.holed && r.strokes >= g.spec.par + 5) {
        r.capped = true;
        r.strokes = g.spec.par + 5;
        b.mesh.visible = false;
        golfChips();
      }
    };
  }

  // fait vivre les rivales à leur rythme, dans tous les états du parcours
  // (reçoit déjà le dt ralenti de la boucle principale)
  function updateRivals(dt) {
    const g = game.golf;
    if (!g) return;
    slideRivals(dt);
    for (const r of g.rivals) {
      const b = game.balls[r.i];
      updateGolfBall(b, dt);
      if (g.frozen || r.holed || r.capped) continue;
      if (b.state === 'idle' || b.state === 'done') {
        r.think -= dt;
        if (r.think <= 0) rivalShoot(r);
      }
    }
  }

  // Résolution analytique d'un vol (sans animation) : but, toit ou vide.
  // Sert à terminer les trous des rivales quand le joueur a fini avant elles.
  function simFlight(start, vel) {
    const g = game.golf;
    const gi = g.course.goalInfo;
    let tGoal = Infinity;
    if (vel.z < -0.5) {
      const t = (gi.lineZ - start.z) / vel.z;
      if (t > 0.05) {
        const x = start.x + vel.x * t + 0.5 * g.wind * t * t;
        const y = start.y + vel.y * t - 0.5 * G * t * t;
        if (Math.abs(x - gi.x) < GOAL_W / 2 - BALL_R * 0.35
          && y > gi.roofY && y < gi.roofY + GOAL_H - BALL_R * 0.25) {
          tGoal = t;
        }
      }
    }
    let best = null;
    for (const p of g.course.platforms) {
      const yp = p.topY + BALL_R;
      const disc = vel.y * vel.y - 2 * G * (yp - start.y);
      if (disc <= 0) continue;
      const t = (vel.y + Math.sqrt(disc)) / G; // branche descendante
      if (t <= 0.05) continue;
      const x = start.x + vel.x * t + 0.5 * g.wind * t * t;
      const z = start.z + vel.z * t;
      if (Math.abs(x - p.x) < p.hw - 0.4 && Math.abs(z - p.z) < p.hd - 0.4
        && (best === null || t < best.t)) {
        best = { t, point: new THREE.Vector3(x, yp, z), platform: p };
      }
    }
    if (tGoal < (best ? best.t : Infinity)) return { type: 'goal' };
    if (best) return { type: 'landed', point: best.point, platform: best.platform };
    return { type: 'void' };
  }

  function fastForwardRivals() {
    const g = game.golf;
    for (const r of g.rivals) {
      const b = game.balls[r.i];
      let pending = null; // vol en cours au moment du gel
      if (b.state === 'flying' || b.state === 'wait') {
        pending = b.state === 'flying'
          ? { start: b.mesh.position.clone(), vel: b.vel.clone() }
          : { start: r.rest.clone(), vel: b.pendingVel.clone() };
        b.state = 'done';
      }
      let safety = 0;
      while (!r.holed && !r.capped && safety++ < 12) {
        let out;
        if (pending) {
          out = simFlight(pending.start, pending.vel); // coup déjà compté
          pending = null;
        } else {
          r.strokes += 1;
          out = simFlight(r.rest.clone(), aiGolfVelocity(r.rest.clone(), r.misses));
        }
        if (out.type === 'landed' && out.platform.deco === 'trampo') {
          const { next, to } = padTarget(out.platform);
          out = { type: 'landed', point: to, platform: next };
        }
        if (out.type === 'goal') r.holed = true;
        else if (out.type === 'landed') {
          r.misses = 0;
          r.rest.copy(penaltySpot(out.platform, r.i ? 1 : -1) || out.point);
          r.groundY = out.platform.topY;
        } else { // vide : pénalité
          r.misses += 1;
          r.strokes += 1;
        }
        if (!r.holed && r.strokes >= g.spec.par + 5) {
          r.capped = true;
          r.strokes = g.spec.par + 5;
        }
      }
      b.mesh.visible = false;
    }
    golfChips();
  }

  function finishHole() {
    const g = game.golf;
    fastForwardRivals();
    const strokes = [0, 1, 2].map((i) => (i === game.playerIdx ? g.strokes
      : g.rivals.find((r) => r.i === i).strokes));
    g.scores.push({ name: g.spec.name, par: g.spec.par, strokes });
    strokes.forEach((s, i) => { g.totals[i] += s; });
    g.rivals.forEach((r) => { r.strokes = 0; });
    g.strokes = 0;
    golfChips();
    const diff = strokes[game.playerIdx] - g.spec.par;
    // statistiques golf du joueur (succès Birdie / Eagle / Trou en un)
    const st = {};
    if (strokes[game.playerIdx] === 1) st.holeInOne = 1;
    if (diff <= -2) st.eagles = 1;
    else if (diff === -1) st.birdies = 1;
    if (Object.keys(st).length) bumpStats(st);
    ui.flash(golfLabel(strokes[game.playerIdx], diff), diff <= 0 ? 'goal' : 'round', 2);
    ui.flash(g.rivals.map((r) => `${tr(game.roster[r.i].name)} ${strokes[r.i]}`).join(' · '), 'small', 2.2);
    if (diff <= -1) audio.win(true);
  }

  function golfLabel(strokes, diff) {
    if (strokes === 1) return tr('Trou en un !');
    if (diff <= -2) return tr('Eagle !');
    if (diff === -1) return tr('Birdie !');
    if (diff === 0) return tr('Dans le par');
    if (diff === 1) return tr('Bogey');
    if (diff === 2) return tr('Double bogey');
    return `+${diff}`;
  }

  function golfEnd() {
    const g = game.golf;
    const parTotal = g.scores.reduce((a, r) => a + r.par, 0);
    const totals = g.totals;
    if (totals[game.playerIdx] < parTotal) bumpStats({ golfUnderPar: 1 });
    const best = Math.min(...totals);
    const winners = [0, 1, 2].filter((i) => totals[i] === best);
    let verdict;
    if (winners.length === 1 && winners[0] === game.playerIdx) {
      verdict = { title: tr('Victoire !'), cls: 'win', sound: 'win' };
    } else if (winners.includes(game.playerIdx)) {
      verdict = { title: tr('Égalité en tête'), cls: 'win', sound: 'win', tie: true };
    } else {
      verdict = { title: tr('Défaite'), cls: 'lose', sound: 'lose' };
    }
    audio[verdict.sound]();
    ui.showGolfEnd(g.scores, totals, parTotal, game.playerIdx, verdict, game.roster,
      { kind: g.kind, date: g.date });
    game.state = 'over';
    game.t = 0;
    game.endInfo = null;
    setStar(playerShooter(), winners.includes(game.playerIdx) ? 'joy' : 'sad');
  }

  // -------------------------------------------------------------- replay ---

  // le beau but se rejoue au ralenti, caméra dans le filet : le ballon grossit
  // en approche. Un toucher passe le replay.
  function startReplay() {
    const r = game.pendingReplay;
    game.pendingReplay = null;
    const b = game.balls[r.ballIdx];
    if (!b || !r.path.length) return;
    game.replay = {
      path: r.path, impact: r.impact, ballIdx: r.ballIdx,
      t: -0.35, i: 0, done: false, endAt: 0, live: false,
      saved: b.mesh.position.clone(), savedVisible: b.mesh.visible,
    };
    game.state = 'replay';
    game.t = 0;
    ui.iris(() => {
      if (game.state !== 'replay' || !game.replay) return;
      // bascule au noir : caméra derrière la cage, ballon au départ
      game.replay.live = true;
      game.replay.others = game.balls.filter((o) => o !== b && o.mesh.visible);
      for (const o of game.replay.others) { o.mesh.visible = false; o.comet.clear(); }
      b.mesh.visible = true;
      b.mesh.position.copy(r.path[0].p);
      b.comet.clear();
      ui.flash(tr('Ralenti'), 'tag', 9);
    });
  }

  function endReplay() {
    const R = game.replay;
    if (!R) return;
    const b = game.balls[R.ballIdx];
    game.replay = null;
    game.state = 'resolve';
    game.t = 0.9; // la résolution reprend là où elle s'était arrêtée
    game.resolvePhase = 0;
    game.cutNext = true;
    ui.iris(() => {
      ui.hush(true);
      b.comet.clear();
      b.mesh.position.copy(R.saved);
      b.mesh.visible = R.savedVisible;
      for (const o of R.others || []) o.mesh.visible = o.state !== 'done' || o.mesh.position.y > -60;
    });
  }

  // ------------------------------------------------------------- survie ----

  function endSurvival() {
    game.state = 'over';
    game.t = 0;
    game.endInfo = { survival: true, streak: game.survival.streak };
    setStar(playerShooter(), 'sad');
  }

  // -------------------------------------------------------------- podium ---

  // le champion du Tournoi monte sur la boîte : orbite caméra, confettis,
  // rivaux de la finale sur les marches 2 et 3, puis l'écran de fin
  function startPodium(payload) {
    game.podiumPayload = payload;
    game.podiumShown = false;
    const { spots } = world.buildPodium();
    const order = [game.playerIdx, 0, 2]; // champion, puis les finalistes
    order.forEach((idx, k) => {
      const s = game.shooters[idx];
      const spot = spots[k];
      // un finaliste tombé remonte sur scène : la chute est annulée, et les
      // célébrations restent sur place (la marche est étroite)
      s.revive();
      s.podiumMode = true;
      s.facing = Math.PI; // face au public et aux photographes
      s.turn = Math.PI;
      s.setMood(s === game.shooters[game.playerIdx] ? 'joy' : 'neutral', 30);
      s.planksGroup.visible = false; // pas de pile de planches sur le podium
      s.group.position.set(spot.x, spot.topY, spot.z);
      s.group.rotation.y = 0;
    });
    for (const b of game.balls) { b.mesh.visible = false; b.comet.clear(); }
    ui.hide('#hud');
    ui.hush(true); // les messages du match restent au match
    audio.cheer();
    world.setMood(0.8);
    world.board.show([{ text: tr('CHAMPION'), size: 92, color: '#14204a' }, { text: tr(game.roster[game.playerIdx].name).toUpperCase(), size: 82, color: '#14204a' }], '#ffc93d');
    game.state = 'podium';
    game.t = 0;
  }

  // ------------------------------------------------------------- caméra ----

  // Chaque plan rend { id, pos, yaw, pitch, fov } ; les raccords entre plans
  // (glissé ou coupe franche) sont l'affaire de camera.js.
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const tall = () => camera.aspect < 1; // téléphone tenu droit
  const step01 = (u) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };

  // visée : le ballon au bas de l'écran, la cible au-dessus. Plus elle est
  // loin, plus la focale s'allonge — la cage reste lisible au dernier tour.
  function shotView(start, groundY, heading, target, push = 0) {
    const far = clamp((Math.hypot(target.x - start.x, target.z - start.z) - 28) / 32, 0, 1);
    const back = (tall() ? 10.9 + far * 4.6 : 10.2 + far * 4) - push * 0.8;
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    const pos = V3(start.x - sin * back, groundY + 5.35 - push * 0.35, start.z + cos * back);
    const low = aimAt(pos, V3(start.x, groundY, start.z)).pitch;
    const want = tall() ? 43 - far * 9 : 40 - far * 9;
    // une cible haut perchée élargit le cadre pour rester sous le bandeau
    // au Parcours, le choix de la frappe et les conseils occupent le bas
    const foot = game.mode === 'golf' && tall() ? 0.205 : 0.14;
    const f = frame(low, aimAt(pos, target).pitch + 0.03, foot, 0.3, want, 62);
    return { pos, yaw: heading + game.aimYaw * 0.2 * push, pitch: f.pitch, fov: f.fov - push * 1.5 };
  }

  const aimPush = () => (game.aiming ? clamp((game.aimPower / POWER_MAX) ** 2, 0, 1) : 0);

  function duelView() {
    const start = aimShooter().ballStart(BALL_R);
    const goal = V3(0, TARGET_ROOF_Y + GOAL_H * 0.45, world.goalLineZ() - 0.2);
    // les locaux décalés visent en biais, l'axe reste celui de la partie
    return shotView(start, 0, aimAt(start, goal).yaw * 0.6, goal, aimPush());
  }

  function golfView(push = aimPush()) {
    const g = game.golf;
    return shotView(g.rest, g.groundY, g.heading, V3(g.target.x, g.target.y, g.target.z), push);
  }

  // la caméra file derrière le ballon et s'arrête devant la cible
  const rig = V3(0, 0, 0);
  function chaseView(b, start, heading, groundY, target, dt, id = 'chase') {
    const p = b.mesh.position;
    if (director.shot !== id) rig.copy(director.cur.pos);
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    const reach = Math.hypot(target.x - start.x, target.z - start.z);
    const rx = p.x - start.x;
    const rz = p.z - start.z;
    const run = rx * sin - rz * cos;     // avancée le long de l'axe
    const side = rx * cos + rz * sin;    // écart latéral
    const u = clamp(run / reach, 0, 1);
    const gone = p.y < target.y - 4 || !b.mesh.visible; // perdu : on ne plonge pas avec lui
    const along = Math.min(run - 10.1 + 1.1 * u, reach - 9.6);
    const lateral = clamp(side, -7, 7) * 0.7;
    if (!calm() && !gone) {
      const y = (groundY + 5.1) * (1 - step01(u)) + (target.y + 1.75) * step01(u);
      rig.lerp(V3(start.x + sin * along + cos * lateral, y, start.z - cos * along + sin * lateral), 1 - Math.exp(-dt * 7.5));
    }
    const g = aimAt(rig, target);
    const q = aimAt(rig, p);
    const k = gone ? 0.25 : 1;
    const dy = Math.atan2(Math.sin(q.yaw - g.yaw), Math.cos(q.yaw - g.yaw)) * k;
    const qp = g.pitch + (q.pitch - g.pitch) * k;
    const need = (2 * Math.atan(Math.tan(Math.min(0.6, Math.abs(dy) / 2 + 0.07)) / camera.aspect)) / DEG;
    const f = frame(Math.min(g.pitch, qp) - 0.02, Math.max(g.pitch, qp) + 0.02, 0.24, 0.24, Math.max(tall() ? 40 : 34, Math.min(66, need)), 70);
    return { id, pos: rig, yaw: g.yaw + dy * 0.5, pitch: f.pitch, fov: f.fov, dur: id === 'chase' ? 0.32 : 0.7 };
  }

  // ralenti de but : au ras du filet, de biais, le public derrière
  function goalView() {
    const at = game.goalCamPoint;
    const gi = goalNow();
    const side = at.x - gi.x >= 0 ? 1 : -1;
    game.goalT = (game.goalT || 0) + game.dtReal;
    const pos = V3(gi.x + (at.x - gi.x) * 0.25 - side * (1.7 + game.goalT * 0.4), gi.roofY + 1.15, gi.lineZ + (tall() ? 8.8 : 6.4) - game.goalT * 0.6);
    const a = aimAt(pos, V3(gi.x + (at.x - gi.x) * 0.55, gi.roofY + 1.9, gi.lineZ - 0.4));
    return { id: 'goal', pos, yaw: a.yaw, pitch: a.pitch, fov: tall() ? 52 : 44, roll: side * 0.05, dur: 0.5 };
  }

  // contrechamp : vu du vide, de face, sur ceux dont les planches cèdent.
  // La place de la caméra est choisie une fois : celle d'où personne n'en
  // cache un autre, au plus près.
  function pickReactCam(who) {
    const at = (s) => ({ s, x: s.homeX + s.off.x, z: s.homeZ });
    const stars = who.map(at);
    const all = game.shooters.filter((s) => s.alive || who.includes(s)).map(at);
    const zMin = Math.min(...stars.map((q) => q.z));
    const mid = stars.reduce((a, q) => a + q.x, 0) / stars.length;
    let best = null;
    for (const D of [5.4, 6.4, 7.6]) {
      for (let x = mid - 4.5; x <= mid + 4.5; x += 0.45) {
        const z = zMin - D;
        const see = (q, w) => {
          const d = Math.hypot(q.x - x, q.z - z);
          const a = Math.atan2(q.x - x, q.z - z);
          return { q, d, lo: a - w / d, hi: a + w / d, ahead: q.z - z > 0.9 };
        };
        const S = stars.map((q) => see(q, 0.85));
        const lo = Math.min(...S.map((v) => v.lo));
        const hi = Math.max(...S.map((v) => v.hi));
        const near = Math.min(...S.map((v) => v.d));
        let bad = Math.abs(x - mid) * 0.12 + D * 0.16;
        for (const o of all.map((q) => see(q, 0.72))) {
          if (!o.ahead) continue;
          for (const v of S) {
            if (v.q.s === o.q.s || o.d > v.d) continue;
            bad += Math.max(0, Math.min(v.hi, o.hi) - Math.max(v.lo, o.lo)) / (v.hi - v.lo) * 6;
          }
          // un intrus juste devant l'objectif mange l'image
          if (o.d < near - 0.5 && !stars.some((q) => q.s === o.q.s)) bad += Math.max(0, Math.min(hi, o.hi) - Math.max(lo, o.lo)) * 9;
        }
        const wide = (2 * Math.atan(Math.tan((hi - lo) / 2) / camera.aspect)) / DEG;
        const high = (2 * Math.atan(2.35 / near)) / DEG; // les planches et la tête
        const fov = Math.max(wide, high);
        bad += Math.max(0, fov - 58) * 0.12;
        if (!best || bad < best.bad) best = { bad, x, z, yaw: Math.PI - (lo + hi) / 2, fov: clamp(fov, 30, 64), near };
      }
    }
    return best;
  }

  function reactView() {
    const faller = game.react.find((s) => s.falling);
    if (faller && faller.falling.t > 0.3 && !calm()) {
      // …puis plongée : on se penche au bord du toit pour le voir tomber
      const p = faller.group.position;
      const side = p.x > 0 ? -1 : 1;
      const pos = V3(faller.homeX + side * 1.7, 6.4 - faller.falling.t * 0.8, -3.6);
      const a = aimAt(pos, p);
      return { id: 'fall', pos, yaw: a.yaw, pitch: Math.max(a.pitch, -1.32), fov: tall() ? 58 : 46, roll: side * 0.07, cut: true };
    }
    if (!game.reactCam) game.reactCam = pickReactCam(game.react);
    const c = game.reactCam;
    const t = Math.min(2.2, game.t + (game.resolvePhase > 1 ? 0.42 : 0)) * 0.3;
    const pos = V3(c.x, 2.1, c.z + t);
    // les planches en bas, la tête sous le bandeau des scores
    const z = pos.z + c.near;
    const f = frame(aimAt(pos, V3(pos.x, -0.05, z)).pitch, aimAt(pos, V3(pos.x, 3, z)).pitch, 0.13, tall() ? 0.2 : 0.17, c.fov, 72);
    return { id: 'react', pos, yaw: c.yaw, pitch: f.pitch, fov: f.fov, cut: true };
  }

  // portrait d'un joueur tourné vers nous, dans la bande d'écran [lm ; 1−hm]
  function starView(who, id, { angle = 0, lm, hm, fov = 36, shift = 0, dur = 0.9, cut = false, bust = false }) {
    const g = who.group.position;
    const heading = -who.group.rotation.y + angle;
    const room = Math.max(0.05, 1 - lm - hm);
    // bande étroite : on cadre le buste, le reste passe derrière la feuille
    const from = bust ? 1.5 * clamp((0.36 - room) / 0.16, 0, 1) : 0;
    const d = (2.75 - from) / room / (2 * Math.tan((fov / 2) * DEG));
    const pos = V3(g.x - Math.sin(heading) * d, g.y + 1.5, g.z + Math.cos(heading) * d);
    const f = frame(aimAt(pos, V3(g.x, g.y + from, g.z)).pitch, aimAt(pos, V3(g.x, g.y + 2.72, g.z)).pitch, lm, hm, 14, 60);
    const off = Math.atan(shift * Math.tan((f.fov / 2) * DEG) * camera.aspect);
    return { id, pos, yaw: heading + off, pitch: f.pitch, fov: f.fov, dur, cut }; // il glisse vers la gauche
  }

  // la bande laissée par l'interface change en douceur ; un nouvel écran la
  // prend d'emblée
  function easeStage(dt) {
    const to = game.stage;
    if (!game.band) game.band = { ...to };
    const k = 1 - Math.exp(-dt * 7);
    for (const q of ['lm', 'hm', 'shift']) game.band[q] += (to[q] - game.band[q]) * k;
    return game.band;
  }

  // cap et ouverture qui font tenir ces joueurs dans la largeur de l'écran
  function groupView(pos, who, half, lo, hi) {
    let a = Infinity;
    let z = -Infinity;
    for (const s of who) {
      const to = V3(s.group.position.x + s.off.x, 0, s.group.position.z);
      const { yaw } = aimAt(pos, to);
      const w = Math.atan(half / Math.hypot(to.x - pos.x, to.z - pos.z));
      // cap relatif au premier : pas de saut quand la caméra regarde vers +z
      const ref = a === Infinity ? yaw : a;
      const y = ref + Math.atan2(Math.sin(yaw - ref), Math.cos(yaw - ref));
      a = Math.min(a, y - w);
      z = Math.max(z, y + w);
    }
    return { yaw: (a + z) / 2, fov: clamp((2 * Math.atan(Math.tan((z - a) / 2) / camera.aspect)) / DEG, lo, hi) };
  }

  function cameraShot(dt) {
    const st = game.state;
    if (st === 'title' && game.hero) {
      game.t += dt;
      return starView(game.hero, 'title', { ...easeStage(dt), angle: Math.sin(game.t * 0.26) * 0.09, fov: tall() ? 37 : 32, cut: true });
    }
    if (st === 'podium') {
      // la feuille de match s'ouvre : le champion passe dans la bande libre
      if (ui.live('end-screen')) {
        return starView(playerShooter(), 'laureat', { ...easeStage(dt), angle: Math.sin(game.t * 0.3) * 0.16, fov: tall() ? 34 : 32, dur: 1.2, bust: true });
      }
      // face aux marches, puis on se rapproche du champion
      const a = Math.sin(game.t * 0.42 - 0.6) * 0.42;
      const k = step01((game.t - 1.5) / 2.2);
      const half = 3.9 - k * (tall() ? 1.9 : 1);
      const d = clamp(3.9 / (Math.tan(24 * DEG) * camera.aspect), 9.5, 14.5) - k * 2;
      const pos = V3(Math.sin(a) * d, 2.5 + Math.min(1, game.t * 0.3), 5.5 + Math.cos(a) * d);
      const w = aimAt(pos, V3(0, 2.35 + k * 0.9, 5.5));
      const fov = fitWidth(half, d, camera.aspect, 28, 64);
      // téléphone tenu droit : les marches en bas, le feu d'artifice au-dessus
      const pitch = tall() ? aimAt(pos, V3(0, 0, 8.4)).pitch + (0.3 + k * 0.05) * fov * DEG : w.pitch;
      return { id: 'podium', pos, yaw: w.yaw, pitch, fov, cut: true };
    }
    if (st === 'replay' && game.replay && game.replay.live) {
      const R = game.replay;
      const gi = duelGoalInfo;
      const pos = V3(clamp(R.impact.x * 0.75, -1.6, 1.6), gi.roofY + 1.5, gi.lineZ - 4.05);
      const a = aimAt(pos, game.balls[R.ballIdx].mesh.position);
      return { id: 'replay', pos, yaw: a.yaw, pitch: a.pitch, fov: tall() ? 58 : 48, roll: 0.03, cut: true };
    }
    if (st === 'over' && game.star) {
      // plein cadre d'abord, puis il se range au-dessus de la feuille de match
      if (!ui.live('end-screen')) game.stage = game.band = { lm: 0.22, hm: 0.24, shift: 0 };
      return starView(game.star, 'star', { ...easeStage(dt), angle: 0.18 + Math.sin(game.t * 0.3) * 0.16, fov: tall() ? 34 : 32, cut: true, bust: true });
    }
    const golf = game.mode === 'golf' && game.golf;
    if ((game.slowmo > 0 || (st === 'g_hole' && game.goalCamPoint)) && game.goalCamPoint && st !== 'replay') return goalView();
    game.goalT = 0;
    if (golf) {
      const g = game.golf;
      if (st === 'g_intro' && g.flyby && !calm()) {
        const u = clamp(game.t / 2.5, 0, 1);
        if (u < 1) {
          const v = golfView(0);
          const e = step01(u);
          const gi = g.course.goalInfo;
          const pos = g.flyby.getPoint(e);
          const a = aimAt(pos, V3(gi.x, gi.roofY + 1, gi.lineZ));
          const w = step01((u - 0.55) / 0.45);
          const dy = Math.atan2(Math.sin(v.yaw - a.yaw), Math.cos(v.yaw - a.yaw));
          return { id: `fly${g.hole}`, pos, yaw: a.yaw + dy * w, pitch: a.pitch * (1 - w) + v.pitch * w, fov: 48 * (1 - w) + v.fov * w, cut: true };
        }
      }
      const pb = playerBall();
      if ((st === 'g_flight' || st === 'g_hole') && pb.state === 'flying' && g.from) {
        const land = game.landing || g.target;
        return chaseView(pb, g.from, game.shotHeading ?? g.heading, g.fromY, land, dt, game.hops ? `chase${game.hops}` : 'chase');
      }
      return { id: 'aim', ...golfView(), dur: 0.95 };
    }
    if (st === 'intro' && game.introShow && game.t < 1.85) {
      // manche 1 : la caméra glisse au ras de la pelouse, face au trio
      const n = game.shooters.length;
      const u = game.t * 0.5;
      const pos = V3((n > 1 && !game.locals ? -1.7 : -0.5) + u * 0.9, 1.3 + u * 0.2, (game.locals ? 15 : n > 1 ? 12.2 : 9.4) - u * 0.7);
      const w = groupView(pos, game.shooters, n > 1 ? 0.92 : 1.5, 28, 60);
      // les pieds au tiers bas : le ciel et la ville prennent le reste
      const feet = aimAt(pos, V3(0, 0, 3.5)).pitch;
      const h = (w.fov / 2) * DEG;
      return { id: 'trio', pos, yaw: w.yaw, pitch: feet + Math.atan(0.42 * Math.tan(h)), fov: w.fov, cut: true };
    }
    if (st === 'resolve' && game.react.length && game.resolvePhase > 0) return reactView();
    if ((st === 'flight' || st === 'resolve') && !game.cutNext) {
      const i = game.followIdx ?? game.playerIdx;
      const b = game.balls[i];
      if (b && b.shooter && b.state !== 'idle' && b.state !== 'wait') {
        return chaseView(b, b.shooter.ballStart(BALL_R), 0, 0, V3(0, TARGET_ROOF_Y + 0.9, world.goalLineZ()), dt);
      }
    }
    const from = director.shot;
    const cut = game.cutNext || from === 'react' || from === 'fall' || from === 'replay' || from === 'star' || from === 'title';
    if (st !== 'resolve') game.cutNext = false;
    return { id: 'aim', ...duelView(), dur: from === 'trio' ? 1.1 : 0.95, cut };
  }

  // ------------------------------------------------------------ pointeur ---

  const AIM_STATES = ['aim', 'intro', 'g_aim', 'g_intro'];

  function pointerDown(x, y) {
    audio.unlock();
    // un toucher passe le ralenti et la présentation d'avant-match
    if (game.state === 'replay') { if (game.replay && game.replay.live) endReplay(); return; }
    if (game.state === 'intro' && game.introShow) game.t = Math.max(game.t, 1.85);
    // on tolère un début de visée pendant la bannière de manche
    if (!AIM_STATES.includes(game.state) || game.aiming) return;
    game.aiming = true;
    game.aimStart.x = x;
    game.aimStart.y = y;
    game.aimPower = 0;
    game.aimYaw = 0;
    game.rawPower = 0;
    game.rawYaw = 0;
    game.aimPath = [{ x, y }];
    game.rawCurl = 0;
    game.aimCurl = 0;
  }

  function pointerMove(x, y) {
    if (!game.aiming) return;
    const h = window.innerHeight;
    const w = window.innerWidth;
    const dx = x - game.aimStart.x;
    const dy = y - game.aimStart.y;
    // axes découplés : le vertical règle la puissance, l'horizontal la
    // direction — sinon viser de biais gonfle la puissance à son insu.
    // La portée croît en v² : v ∝ √(glisser) rend la relation
    // doigt → distance LINÉAIRE (2× plus long = 2× plus loin).
    const frac = Math.min(1, (Math.max(0, dy) / h) / DRAG_FULL);
    game.rawPower = POWER_MAX * Math.sqrt(frac);
    game.rawYaw = Math.max(-0.55, Math.min(0.55, -(dx / w) * 1.15));
    // tir brossé : on mémorise le tracé, sa courbure donne l'effet
    const path = game.aimPath;
    const last = path[path.length - 1];
    if (!last || Math.abs(x - last.x) + Math.abs(y - last.y) > 3) {
      if (path.length < 90) path.push({ x, y });
      game.rawCurl = gestureCurl(path);
    }
  }

  // annulation système (pointercancel, perte de capture) : pas de tir
  function pointerCancel() {
    game.aiming = false;
    hidePreview();
    ui.setGauge(false);
  }

  function pointerUp() {
    if (!game.aiming) return;
    game.aiming = false;
    ui.setGauge(false);
    // le tir ne peut partir qu'une fois la manche réellement lancée
    if (game.state === 'aim' && game.aimPower >= POWER_MIN) {
      playerShoot();
    } else if (game.state === 'g_aim' && game.aimPower >= POWER_MIN) {
      golfShoot();
    } else {
      hidePreview();
    }
  }

  // ------------------------------------------------------------- update ----

  // Lissage de la visée à constante de temps (~70 ms) : indépendant du
  // framerate et des événements pointeur coalescés ; la prévisualisation
  // reflète exactement la valeur qu'utilisera le tir.
  function updateAiming(dt) {
    coach();
    if (!game.aiming) return;
    const k = 1 - Math.exp(-dt * 14);
    game.aimPower += (game.rawPower - game.aimPower) * k;
    game.aimYaw += (game.rawYaw - game.aimYaw) * k;
    game.aimCurl += (game.rawCurl - game.aimCurl) * k;
    if (game.aimPower > POWER_MIN * 0.55) showPreview();
    else hidePreview();
    // la jauge affiche la fraction de PORTÉE (linéaire avec le glisser)
    const frac = (game.aimPower / POWER_MAX) ** 2;
    ui.setGauge(true, frac, game.goalFrac);
    // zone juste : un cran sous le doigt en y entrant
    const inZone = game.goalFrac !== null && Math.abs(frac - game.goalFrac) < 0.022;
    if (inZone && !game.inZone) audio.tick();
    game.inZone = inZone;
  }

  // vitesse du temps : figé à l'impact, au ralenti après un but, puis il repart
  function timeScale() {
    if (game.hitstop > 0) return 0.03;
    if (game.slowmo > 0) return 0.32 + 0.68 * (1 - step01(game.slowmo / 0.28));
    return 1;
  }

  // ---- vedette de l'accueil : la nation choisie jongle face à nous --------
  function clearHero() {
    if (!game.hero) return;
    showTrail(false);
    game.hero.dispose();
    scene.remove(game.heroBall);
    game.heroBall.material.dispose();
    game.hero = null;
    game.heroBall = null;
  }
  function setHero(teamIdx, cheer = false) {
    game.heroIdx = teamIdx;
    if (game.state !== 'title') return;
    const orbit = !!game.orbit;
    clearHero();
    const n = NATIONS[teamIdx];
    const h = new Shooter(scene, n, 0, true, { planks: false });
    h.facing = Math.PI;
    h.turn = Math.PI;
    h.setJuggle(!cheer);
    if (cheer) h.celebrate();
    game.hero = h;
    game.heroBall = new THREE.Mesh(ballGeo, ballMaterial(ballSkin(game.gear.ball)));
    game.heroBall.castShadow = true;
    game.heroBall.position.set(0.55, BALL_R, 4.3);
    scene.add(game.heroBall);
    world.setCrowdColors([n.shirt, n.accent, n.shorts, 0xffffff]);
    world.board.show([{ text: tr(n.name).toUpperCase(), size: 92, color: '#ffffff' }, { text: `N° ${n.number}`, size: 76, color: '#ffc93d' }]);
    showTrail(orbit);
  }
  // au vestiaire, le ballon tourne autour de la vedette avec sa traînée
  function showTrail(on) {
    if (!on || !game.hero) {
      if (game.orbit) { game.orbit.comet.dispose(); game.orbit = null; }
      return;
    }
    if (!game.orbit) game.orbit = { comet: fx.comet(), a: 0 };
    game.orbit.comet.style(game.gear.trail, game.hero.nation.trail, 1);
  }
  const ORBIT = new THREE.Vector3();
  function updateOrbit(dt) {
    const o = game.orbit;
    const h = game.hero;
    o.a += dt * 3.7;
    const p = h.group.position;
    // boucle inclinée : devant les jambes, derrière la tête — la traînée se
    // déploie de face
    ORBIT.set(p.x + Math.cos(o.a) * 1.3, 1.42 + Math.sin(o.a) * 1.02, p.z - Math.sin(o.a) * 1.05);
    game.heroBall.position.copy(ORBIT);
    game.heroBall.rotation.x += dt * 9;
    o.comet.add(ORBIT);
    h.lookTarget = ORBIT;
  }
  function updateHero(dt, t) {
    const h = game.hero;
    if (!h) return;
    if (game.orbit) {
      if (h.juggling) h.setJuggle(false);
      updateOrbit(dt);
      h.update(dt, t);
      return;
    }
    h.update(dt, t);
    if (!h.juggling && h.celebrateT < 0) h.setJuggle(true); // la fête passée, il reprend
    if (h.juggling) {
      const b = game.heroBall;
      b.position.lerp(h.juggling.at, Math.min(1, dt * 26));
      b.rotation.x += dt * 5.5;
      b.rotation.z += dt * 1.2;
      h.lookTarget = null;
    }
  }

  // la vedette de l'écran de fin : vainqueur en fête, ou votre tireur dépité
  function setStar(s, mood) {
    game.star = s;
    game.starMood = mood;
    game.starT = 0;
    if (!s) return;
    if (s.falling) s.revive();
    s.lookTarget = null;
    s.podiumMode = s.pileTop() > 0; // il reste sur ses planches
    s.facing = Math.PI;
    s.turn = Math.PI;
    if (mood === 'joy') s.celebrate(); else { s.setMood('sad', 60); s.react('dismay'); }
  }
  function updateStar(dt) {
    const s = game.star;
    if (!s) return;
    game.starT += dt;
    if (game.starT < 2.7) return;
    game.starT = 0;
    if (game.starMood === 'joy') s.celebrate();
    else { s.setMood('sad', 60); s.react(Math.random() < 0.5 ? 'dismay' : 'grumble'); }
  }

  function update(dt, t) {
    game.dtReal = dt;
    if (game.hitstop > 0) game.hitstop -= dt;
    else if (game.slowmo > 0) {
      // ralenti cinématique après un but du joueur
      game.slowmo -= dt;
      // pluie de confettis continue autour du point du but
      if (game.goalCamPoint && Math.random() < dt * 16) {
        const n = playerShooter()?.nation;
        fx.drizzle(game.goalCamPoint.clone().add(new THREE.Vector3(0, 3, 0)), [0xffffff, 0xffd75e, n ? n.shirt : 0x59f2ff], 3.4, 3);
      }
    }
    const sdt = dt * timeScale();
    if (game.state === 'title') updateHero(dt, t);
    // pose de visée (penché du côté visé) et regards : le tireur actif se
    // concentre sur son ballon, tout le monde suit un ballon en vol des yeux
    if (game.shooters.length) {
      const active = AIM_STATES.includes(game.state) && game.aiming ? aimShooter() : null;
      const flying = game.balls.find((b) => b.state === 'flying' && b.mesh.visible && !b.resolved)
        || game.balls.find((b) => b.state === 'flying' && b.mesh.visible);
      for (const s of game.shooters) {
        s.setAimPose(s === active ? game.aimYaw : null, aimPush());
        if (flying && game.state !== 'over') s.lookTarget = flying.mesh.position;
        else if (s === active) s.lookTarget = game.balls[game.shooters.indexOf(s)]?.mesh.position || null;
        else s.lookTarget = null;
      }
    }
    for (const s of game.shooters) s.update(sdt, t);
    aim.update(dt);
    // la comète éclaire les façades qu'elle frôle
    {
      const b = game.balls.find((x) => x.shooter.isPlayer && x.state === 'flying' && x.mesh.visible);
      const k = b ? 0.9 + U.uNight.value * 2.6 : 0;
      if (b) {
        U.uBallPos.value.copy(b.mesh.position);
        U.uBallCol.value.set(isHot(b) ? 0xff8a3a : b.shooter.nation.trail).multiplyScalar(k);
      } else U.uBallCol.value.multiplyScalar(Math.max(0, 1 - dt * 6));
    }
    // le vent s'entend pendant la visée, proportionnel à sa force
    const windNow = game.mode === 'golf' && game.golf ? game.golf.wind : game.wind;
    audio.setWind(AIM_STATES.includes(game.state) ? windNow : 0);
    // la rumeur des tribunes suit la tension : montée au fil des manches,
    // pic pendant le vol et le podium, discrète au Parcours
    {
      let crowd = 0;
      let mood = 'play';
      if (game.state === 'podium') { crowd = 0.42; mood = 'party'; }
      else if (game.state === 'title') { crowd = 0.09; mood = 'menu'; }
      else if (game.state === 'over') { crowd = 0.12; mood = 'menu'; }
      else if (game.mode === 'golf') { crowd = 0.05; mood = 'golf'; }
      else if (game.shooters.length) {
        const prog = game.survival ? Math.min(1, game.round / 12)
          : Math.min(1, game.round / Math.max(1, game.roundsMax));
        crowd = 0.15 + prog * 0.15
          + (game.state === 'flight' || game.state === 'replay' ? 0.09 : 0);
        // dernières manches ou dernière planche : la tribune s'y met
        const last = game.survival ? game.round > 7 : game.roundsMax > 3 && game.round >= game.roundsMax - 1;
        const edge = !game.challenge && !game.survival && playerShooter().planks.length === 1;
        if (last || edge) mood = 'tense';
      }
      audio.setCrowd(crowd);
      audio.setMood(mood);
      // la ville s'étouffe quand on arme son tir, et pendant la reprise
      const hush = game.state === 'replay' && game.replay && !game.replay.done ? 0.5 : 0;
      audio.setFocus(game.aiming ? 0.2 + aimPush() * 0.5 : hush);
    }
    // drones et anneaux des colonnes d'air du trou en cours
    if (game.golf && game.golf.course) game.golf.course.update(sdt, t);
    director.update(dt, cameraShot(dt));

    switch (game.state) {
      case 'intro':
        game.t += dt;
        updateAiming(dt);
        // manche 1 : présentation face caméra, puis tout le monde se retourne
        if (game.introShow && game.t > 1.7) for (const s of game.shooters) s.facing = 0;
        if (game.t > (game.introShow ? 2.95 : 1.05)) {
          game.introShow = false;
          beginAim();
        }
        break;
      case 'replay': {
        // le beau but se rejoue au ralenti (un toucher passe) ; le temps du
        // replay est reconstruit depuis les instants enregistrés du vol
        game.t += dt;
        const R = game.replay;
        if (!R) { game.state = 'resolve'; game.t = 0; game.resolvePhase = 0; break; }
        if (!R.live) break; // le noir n'est pas encore tombé
        R.t += dt * 0.62;
        const rb = game.balls[R.ballIdx];
        if (R.t >= 0 && !R.done) {
          const path = R.path;
          let i = R.i;
          while (i < path.length - 1 && path[i + 1].t < R.t + path[0].t) i += 1;
          R.i = i;
          if (i >= path.length - 1) {
            R.done = true;
            R.endAt = game.t + 0.8;
            world.punchDuelNet(R.impact.x, R.impact.y - TARGET_ROOF_Y, 1.2); // le filet, vu de derrière
            fx.burst(R.impact.clone(), [0xffffff, 0xffd75e], 34, 4);
            fx.shockwave(R.impact.clone(), 0xffd75e);
            audio.net();
            audio.cheer(0.5);
            addShake(0.2);
          } else {
            const a = path[i];
            const c = path[i + 1];
            const f = Math.min(1, Math.max(0,
              (R.t + path[0].t - a.t) / Math.max(1e-4, c.t - a.t)));
            rb.mesh.position.lerpVectors(a.p, c.p, f);
            rb.comet.add(rb.mesh.position);
            rb.mesh.rotation.x -= dt * 9;
          }
        }
        if ((R.done && game.t >= R.endAt) || game.t > 9) endReplay();
        break;
      }
      case 'aim':
        game.t += dt;
        updateAiming(dt);
        // les ballons encore en l'air finissent leur course
        for (const b of game.balls) updateBall(b, sdt);
        break;
      case 'flight': {
        game.t += dt;
        for (const b of game.balls) updateBall(b, sdt);
        // tout est joué : on laisse retomber l'action un instant
        const live = game.balls.some((b) => !b.resolved && (b.state === 'wait' || b.state === 'flying'));
        if (!live && game.slowmo <= 0) game.calmT += dt;
        if (game.calmT < 0.4 && game.t < 9) break;
        if (game.nextLocal) { // duel à 2 : au tour du second joueur
          game.activeLocal = game.nextLocal;
          resetAim();
          openAim();
          break;
        }
        game.state = 'resolve';
        game.t = 0;
        game.resolvePhase = 0;
        break;
      }
      case 'resolve': {
        game.t += dt;
        for (const b of game.balls) updateBall(b, sdt); // les ballons finissent de rouler
        const solo = !!(game.challenge || game.survival); // ni planches en Défi ni en Survie
        if (game.resolvePhase === 0) {
          // un beau but est en attente : on le rejoue avant la suite
          if (game.pendingReplay) { if (game.t > 0.25) startReplay(); break; }
          // contrechamp sur ceux qui ont raté ; sinon on enchaîne
          game.react = game.balls.filter((b) => b.missed && b.shooter.alive).map((b) => b.shooter);
          game.reactCam = null;
          game.fallen = null;
          game.t = 0;
          game.resolvePhase = game.react.length ? 1 : 3;
          if (game.react.length) ui.hush();
          if (solo && game.react.length) game.react[0].react('dismay');
        }
        if (game.resolvePhase === 1 && game.t > 0.42) {
          if (!solo) applyMisses();
          game.resolvePhase = 2;
          game.t = 0;
        }
        if (game.resolvePhase === 2 && game.t > (game.fallen ? 2.05 : solo ? 0.6 : 1.05)) game.resolvePhase = 3;
        if (game.resolvePhase !== 3) break;
        game.resolvePhase = 4;
        for (const b of game.balls) b.missed = false;
        const next = () => { game.cutNext = game.react.length > 0; game.react = []; };
        // Survie : chaque but prolonge la série, le premier raté y met fin
        if (game.survival) {
          const pb = playerBall();
          if (pb.pts > 0) {
            game.survival.streak += pb.pts; // la lucarne compte double
            ui.setSurvival(game.survival.streak, game.round + 1);
            game.round += 1;
            next();
            startRound();
          } else endSurvival();
          break;
        }
        if (game.challenge) {
          const end = evaluateChallenge();
          if (end.done) {
            game.challenge.done = end;
            game.state = 'over';
            game.t = 0;
            game.endInfo = { challenge: true };
            setStar(playerShooter(), end.win ? 'joy' : 'sad');
          } else {
            game.challenge.shot += 1;
            next();
            startChallengeShot();
          }
          break;
        }
        const end = evaluateEnd();
        if (end.done) {
          game.state = 'over';
          game.t = 0;
          game.endInfo = end;
          // l'écran de fin s'ouvre sur le vainqueur, ou sur vous si c'est serré
          const top = game.shooters.filter((s) => s.alive).sort((a, b) => b.score - a.score)[0];
          const me = playerShooter();
          if (end.cls === 'win') setStar(game.locals && top ? top : me, 'joy');
          else if (me.alive) setStar(me, 'sad');
          else setStar(top || me, top ? 'joy' : 'sad');
        } else {
          game.round += 1;
          next();
          startRound();
        }
        break;
      }
      case 'g_intro':
        game.t += dt;
        updateAiming(dt);
        updateRivals(sdt);
        // toucher l'écran coupe court au survol
        if (game.aiming) game.t = Math.max(game.t, 2.5);
        if (game.t > 2.6) {
          game.state = 'g_aim';
          audio.whistle();
          advise();
        }
        break;
      case 'g_aim':
        updateAiming(dt);
        updateRivals(sdt);
        break;
      case 'g_flight': {
        game.t += dt;
        const b = playerBall();
        updateGolfBall(b, sdt);
        updateRivals(sdt);
        if (b.resolved && game.golfOutcome) {
          const { outcome, platform } = game.golfOutcome;
          game.golfOutcome = null;
          const g = game.golf;
          if (outcome === 'landed') {
            g.rest.copy(b.mesh.position);
            g.groundY = platform.topY;
            // héliport : s'arrêter sur le disque central rembourse un coup
            // (une fois) — 3,2 m : le petit rebond amorti reste toléré
            // (posé par un tremplin, ça ne compte pas : c'est la précision qui paie)
            if (platform.deco === 'helipad' && !platform.bonusUsed && g.strokes > 0 && !game.hops
              && Math.hypot(b.mesh.position.x - platform.x, b.mesh.position.z - platform.z) < 3.2) {
              platform.bonusUsed = true;
              g.strokes -= 1;
              game.events.helipad = (game.events.helipad || 0) + 1;
              ui.flash(tr('Héliport : −1 coup'), 'goal', 1.7);
              fx.burst(b.mesh.position, [0xffc93d, 0xffffff], 30, 5);
              audio.bonus();
              golfChips();
            }
            const spot = penaltySpot(platform);
            if (spot) { // le ballon roule jusqu'au point
              g.roll = b.mesh.position.clone();
              g.rest.copy(spot);
              ui.flash(tr('Penalty !'), 'goal', 1.5, 'target');
            }
            game.state = 'g_move';
            faceNext();
          } else if (outcome === 'void') {
            g.strokes += 1;
            ui.flash(tr('Dans le vide : +1 coup'), 'bad', 1.7);
            audio.miss();
            playerShooter().react('dismay');
            game.state = 'g_move';
          } else { // but !
            game.state = 'g_hole';
            game.holeDone = false;
            g.frozen = true; // les rivales seront résolues en accéléré
          }
          // limite golf : à par+5, le trou est ramassé
          if (outcome !== 'goal' && g.strokes >= g.spec.par + 5) {
            g.strokes = g.spec.par + 5; // le vide ne fait pas dépasser
            golfChips();
            ui.flash(tr('Limite de coups atteinte'), 'bad', 1.9);
            game.state = 'g_hole';
            game.holeDone = false;
            g.frozen = true;
          }
          game.t = 0;
        }
        break;
      }
      case 'g_move':
        game.t += dt;
        updateGolfBall(playerBall(), sdt);
        updateRivals(sdt);
        if (game.golf.roll) {
          const b = playerBall();
          b.mesh.position.lerpVectors(game.golf.roll, game.golf.rest, step01(clamp(game.t / 0.8, 0, 1)));
          b.mesh.rotation.x -= dt * 9 * (1 - clamp(game.t / 0.8, 0, 1));
        }
        if (game.t > 1.0) {
          game.golf.roll = null;
          placeGolfShot();
          game.state = 'g_aim';
          adviseClub();
        }
        break;
      case 'g_hole':
        game.t += dt;
        updateGolfBall(playerBall(), sdt); // le ballon finit sa course au filet
        updateRivals(sdt); // les vols rivaux en cours se terminent à l'écran
        if (!game.holeDone && game.t > 1.3) {
          game.holeDone = true;
          finishHole();
        }
        if (game.holeDone && game.t > 3.9 && !game.irisNext) {
          if (game.golf.hole < game.golf.holes.length - 1) {
            // le trou suivant arrive derrière une transition iris ; le flag
            // évite de la redéclencher tant que le changement n'a pas eu lieu
            game.irisNext = true;
            ui.iris(() => {
              game.irisNext = false;
              // si la partie a été quittée pendant le noir, on ne relance rien
              if (game.golf && game.state === 'g_hole') startHole(game.golf.hole + 1);
            });
          } else golfEnd();
        }
        break;
      case 'podium': {
        game.t += dt;
        // le champion jubile en boucle, les confettis pleuvent
        const champ = playerShooter();
        if (champ.celebrateT < 0) champ.celebrate();
        if (Math.random() < dt * 20) {
          fx.drizzle(new THREE.Vector3(0, 8, 6), [0xffc93d, 0xffffff, champ.nation.shirt, champ.nation.accent], 7, 2);
        }
        if (Math.random() < dt * 1.5) {
          fx.fireworks(new THREE.Vector3(0, 6, -46), [0xffc93d, champ.nation.trail, 0xffffff, 0xff7a5c], 1, { spread: 20, height: 17 });
        }
        if (!game.podiumShown && game.t > 5.2) {
          game.podiumShown = true;
          const p = game.podiumPayload;
          const meMap = { [game.playerIdx]: 'moi' };
          ui.showEnd(p.title, p.cls, game.shooters, meMap, p.result, game.matchStats);
        }
        break;
      }
      case 'over':
        game.t += dt;
        updateStar(dt);
        if (game.t > 0.75 && game.endInfo) {
          const end = game.endInfo;
          game.endInfo = null;
          if (end.challenge) {
            // écran de fin de Défi : étoiles, CONTINUER ou REJOUER
            const c = game.challenge;
            audio[c.done.win ? 'win' : 'lose']();
            if (c.done.win) audio.bonus();
            ui.showChallengeEnd(c.idx, c.spec, c.done.win, c.done.stars,
              c.done.win && c.idx + 1 < CHALLENGES.length);
            break;
          }
          if (end.survival) {
            // fin de Survie : la série est le score, record local à battre
            ui.showSurvivalEnd(end.streak, game.roster[0], game.matchStats);
            break;
          }
          audio[end.sound]();
          const meMap = game.locals
            ? { [game.locals[0]]: 'J1', [game.locals[1]]: 'J2' }
            : { [game.playerIdx]: 'moi' };
          let { title, cls } = end;
          let result = {
            mode: game.locals ? 'duel2' : 'duel',
            playerScore: playerShooter().score,
            won: cls === 'win',
            nation: playerShooter().nation,
          };
          if (game.tournament) {
            const tv = tournamentVerdict(end);
            title = tv.title;
            cls = tv.cls;
            result = { ...tv.result, playerScore: playerShooter().score, nation: result.nation };
            if (tv.result.champion) {
              // tour d'honneur : podium, confettis, la coupe — puis l'écran
              startPodium({ title, cls, result });
              break;
            }
          }
          // victoire de duel sans perdre une planche : succès « Sans trembler »
          if (cls === 'win' && !game.locals && playerShooter().alive
            && playerShooter().lives === 3) {
            bumpStats({ perfectWins: 1 });
          }
          ui.showEnd(title, cls, game.shooters, meMap, result, game.matchStats);
        }
        break;
      default:
        break;
    }
  }

  function toTitle() {
    clearMatch();
    game.tournament = null;
    game.challenge = null;
    aim.clear();
    game.aiming = false;
    game.state = 'title';
    game.t = 0;
    game.star = null;
    game.band = null;
    world.setDayNight(0.34, true);
    world.setMood(0.12);
    setHero(game.heroIdx ?? 3);
  }

  const api = {
    update, pointerDown, pointerMove, pointerUp, pointerCancel, timeScale, setHero, showTrail,
    setStage(band) { game.stage = band; },
    // ballon et traînée choisis au vestiaire
    setGear(g) {
      Object.assign(game.gear, g);
      if (game.hero) {
        const old = game.heroBall.material;
        game.heroBall.material = ballMaterial(ballSkin(game.gear.ball));
        old.dispose();
      }
    },
    // un record se fête, même quand la série vient de s'arrêter
    applaud() { if (game.star) setStar(game.star, 'joy'); },
    startMatch, startMatch2, startGolf, startTournament, tournamentNext, toTitle, setClub,
    startChallenge, nextChallenge, startSurvival,
    // la pelouse sous le tireur, pour les éclaboussures de pluie
    ground() {
      if (game.mode !== 'golf') return { x: 0, z: 7.7, hx: 16, hz: 12.3, y: 0 };
      const g = game.golf;
      const p = g?.course.platforms.find((o) => Math.abs(g.rest.x - o.x) <= o.hw && Math.abs(g.rest.z - o.z) <= o.hd);
      return p ? { x: p.x, z: p.z, hx: p.hw, hz: p.hd, y: p.topY } : null;
    },
    currentWind() { return game.mode === 'golf' && game.golf ? game.golf.wind : game.wind; },
    hasTournamentNext() { return !!(game.tournament && game.tournament.pendingNext); },
    inTournament() { return !!game.tournament; },
    hasChallengePending() { return !!(game.challenge && game.challenge.done); },
    setDifficulty(d) { game.difficulty = d === 'hard' ? 'hard' : 'normal'; },
    get state() { return game.state; },
    debug: game,
  };
  toTitle();
  director.update(0, cameraShot(0));
  return api;
}
