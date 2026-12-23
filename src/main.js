// Point d'entrée : police, rendu, boucle, entrées, enchaînement des écrans.
import * as THREE from '../vendor/three.module.min.js';
import { createRender } from './render.js';
import { buildWorld } from './world.js';
import { createFx } from './fx.js';
import { createGame } from './game.js';
import { initUI, ui } from './ui.js';
import { audio } from './audio.js';
import { loadPrefs, savePrefs } from './records.js';
import * as meta from './meta.js';
import { setLang, getLang, applyStatic, t } from './i18n.js';
import { decorateIcons } from './icons.js';
import { isNative, nativeSky, onNativeBack } from './native.js';

const $ = (id) => document.getElementById(id);
const prefs = loadPrefs();
// langue : préférence sauvegardée, sinon celle du navigateur
setLang(prefs.lang || ((navigator.language || 'fr').toLowerCase().startsWith('fr') ? 'fr' : 'en'));
applyStatic();
decorateIcons();

// les maillots, les murs et l'écran géant écrivent dans la police du jeu :
// on l'attend un court instant avant de les peindre
await Promise.race([
  Promise.all(['600 20px Fredoka', '700 20px Fredoka'].map((f) => document.fonts?.load(f))).catch(() => {}),
  new Promise((ok) => { setTimeout(ok, 1500); }),
]);

const render = createRender($('app'));
render.setQuality(prefs.quality);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.3, 1400);
const world = buildWorld(scene);
const fx = createFx(scene);
fx.onBoom = (big) => audio.boom(big);
const game = createGame({ scene, camera, world, fx, render });
window.__game = game; // utilisés par les tests automatisés
window.__world = world;
window.__ui = ui;

// ----------------------------------------------------------------- partie ---
let again = null; // relance la même partie, sans repasser par l'accueil

const START = {
  duel: (c) => game.startMatch(c.team),
  duel2: (c) => game.startMatch2(c.team, c.team2),
  tourney: (c) => game.startTournament(c.team),
  golf: (c) => game.startGolf(c.team),
  golf9: (c) => game.startGolf(c.team, { count: 9 }),
  daily: (c) => game.startGolf(c.team, { daily: true }),
  survie: (c) => game.startSurvival(c.team),
};
function launch(run) {
  again = run;
  ui.iris(() => { closePause(); run(); });
}
function play(choice) {
  game.setDifficulty(choice.diff);
  if (choice.mode !== 'defis') { launch(() => START[choice.mode](choice)); return; }
  // la grille s'ouvre ; le défi choisi lance la partie
  ui.openDefis((idx) => launch(() => game.startChallenge(choice.team, idx)));
}
function goHome() {
  ui.iris(() => {
    closePause();
    ui.home();
    game.toTitle();
    stage();
  });
}

initUI({
  onPlay: play,
  onReplay() {
    // en Tournoi le bouton enchaîne sur le match suivant ; en Défi, sur le
    // suivant après une réussite et sur le même sinon
    if (game.hasTournamentNext()) ui.iris(() => game.tournamentNext());
    else if (game.hasChallengePending()) {
      const { team, idx } = game.nextChallenge();
      launch(() => game.startChallenge(team, idx));
    } else if (again) launch(again);
    else goHome();
  },
  onMenu: goHome,
  onClub: (club) => game.setClub(club),
  onTeam: (idx, cheer) => { game.setHero(idx, cheer); if (cheer) audio.cheer(0.4); },
  onTab(tab) {
    if (tab === 'settings') panel(false);
    if (tab !== 'locker') { game.setGear(meta.gear()); game.showTrail(false); }
  },
  onLook(gear, kind) { game.setGear(gear); game.showTrail(kind === 'trail'); },
  onGear: (gear) => game.setGear(gear),
  onLevelUp: () => audio.levelUp(),
  onVerdict(win) {
    audio[win ? 'win' : 'lose']();
    if (win) game.applaud();
  },
  onStage: stage,
});
game.setGear(meta.gear());

// la vedette occupe la bande laissée libre par l'interface
function stage() { game.setStage(ui.band()); }

function resize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  render.resize(window.innerWidth, window.innerHeight);
  stage();
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- entrées ---
const canvas = render.canvas;
canvas.style.touchAction = 'none';
// un seul pointeur pilote la visée : un second doigt est ignoré,
// et une annulation système n'expédie jamais le tir
let pointer = null;
let swipe = null;
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  if (paused || pointer !== null) return;
  pointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  // à l'accueil, balayer la scène change d'équipe
  if (game.state === 'title') { swipe = ui.tab === 'play' ? e.clientX : null; return; }
  game.pointerDown(e.clientX, e.clientY);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== pointer) return;
  if (swipe !== null) {
    const d = e.clientX - swipe;
    if (Math.abs(d) > 46) { swipe = null; audio.click(); ui.nextTeam(d < 0 ? 1 : -1); }
    return;
  }
  game.pointerMove(e.clientX, e.clientY);
});
const release = (e, done) => {
  if (e.pointerId !== pointer) return;
  pointer = null;
  swipe = null;
  done();
};
canvas.addEventListener('pointerup', (e) => release(e, () => game.pointerUp()));
canvas.addEventListener('pointercancel', (e) => release(e, () => game.pointerCancel()));

// tout ce qui se touche clique (et réveille le son, dans le geste)
document.addEventListener('click', (e) => {
  const el = e.target.closest('button, .toggle, a');
  if (!el || el.disabled) return;
  audio.unlock();
  audio.click();
}, true);

// -------------------------------------------------------- pause et réglages ---
let paused = false;
// le même panneau sert de pause en jeu et de réglages depuis l'accueil
function panel(inPlay) {
  $('pause-screen').classList.toggle('over-game', inPlay);
  $('pause-title').textContent = t(inPlay ? 'Pause' : 'Réglages');
  $('pause-actions').classList.toggle('hidden', !inPlay);
  // en Tournoi, recommencer repart des quarts : autant le dire
  $('restart-txt').textContent = t(game.inTournament() ? 'Recommencer le tournoi' : 'Recommencer');
}
function openPause() {
  if (paused) return;
  panel(true);
  ui.show('pause-screen');
  paused = true;
  // une visée en cours est annulée proprement : pas de tir surprise
  pointer = null;
  game.pointerCancel();
  audio.setWind(0);
  audio.setFocus(0.85); // le monde s'éloigne
}
function closePause() {
  if (!paused) return;
  paused = false;
  ui.hide('pause-screen');
}
$('pause-btn').addEventListener('click', openPause);
$('resume-btn').addEventListener('click', closePause);
$('restart-btn').addEventListener('click', () => { if (again) launch(again); });
$('quit-btn').addEventListener('click', goHome);

const vol = $('vol-range');
const showVol = () => vol.style.setProperty('--v', `${vol.value}%`);
vol.value = Math.round(prefs.volume * 100);
showVol();
audio.setVolume(prefs.volume);
audio.setHaptics(prefs.haptics);
audio.setMusic(prefs.music);
$('vib-check').checked = prefs.haptics;
$('music-check').checked = prefs.music;
vol.addEventListener('input', () => {
  const v = vol.value / 100;
  showVol();
  audio.unlock();
  audio.setVolume(v);
  savePrefs({ volume: v });
  audio.click(); // aperçu immédiat du nouveau volume
});
$('vib-check').addEventListener('change', (e) => {
  audio.setHaptics(e.target.checked);
  savePrefs({ haptics: e.target.checked });
});
$('music-check').addEventListener('change', (e) => {
  audio.setMusic(e.target.checked);
  savePrefs({ music: e.target.checked });
});
const pick = (box, key, value) => document.querySelectorAll(`#${box} button`)
  .forEach((b) => b.classList.toggle('is-active', b.dataset[key] === value));
document.querySelectorAll('#gfx-pick button').forEach((b) => b.addEventListener('click', () => {
  savePrefs({ quality: b.dataset.gfx });
  render.setQuality(b.dataset.gfx);
  pick('gfx-pick', 'gfx', b.dataset.gfx);
}));
document.querySelectorAll('#lang-pick button').forEach((b) => b.addEventListener('click', () => {
  setLang(b.dataset.lang);
  savePrefs({ lang: b.dataset.lang });
  applyStatic();
  panel(paused);
  pick('lang-pick', 'lang', getLang());
  ui.refresh();
}));
pick('gfx-pick', 'gfx', prefs.quality);
pick('lang-pick', 'lang', getLang());

// partie visible à l'écran : le bandeau est affiché, sans écran par-dessus
const inGame = () => ui.live('hud') && !document.querySelector('.screen:not(.hidden)');

// mise en arrière-plan : la partie se met en pause et le son se coupe
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (inGame()) openPause();
    audio.suspend();
  } else audio.resume();
});

// Retour d'Android : ferme ce qui est ouvert, met la partie en pause, ou
// revient à l'accueil ; sur l'accueil, l'app passe en arrière-plan
onNativeBack(() => {
  const sheet = [...document.querySelectorAll('.sheet-screen')].find((s) => ui.live(s.id));
  if (sheet) sheet.querySelector('[data-close]').click();
  else if (paused) closePause();
  else if (ui.live('end-screen')) goHome();
  else if (inGame()) openPause();
  else if (ui.tab !== 'play') ui.openTab('play');
  else return false;
  return true;
});

// ----------------------------------------------------------------- boucle ---
let elapsed = 0;
function advance(dt) {
  elapsed += dt;
  // une exception isolée ne doit pas tuer la boucle de rendu (le jeu se
  // figerait définitivement) : on la signale et on continue
  try {
    game.update(dt, elapsed);
    world.update(dt, elapsed, camera, render.renderer.getPixelRatio());
    // poussières, pluie et neige suivent l'heure du jour et le vent réel ;
    // les effets ralentissent avec l'action
    fx.ambience(world.timeOfDay(), game.currentWind(), game.ground());
    fx.update(dt * game.timeScale(), elapsed, camera);
    ui.update(dt);
  } catch (err) {
    console.error(err);
  }
}
const draw = () => render.render(scene, camera, elapsed);

// banc d'essai (?banc) : le temps n'avance que sur demande, sans rendu
const bench = new URLSearchParams(location.search).has('banc');
window.__sky = {
  game, world, fx, ui, render, scene, camera, stage,
  step(seconds, dt = 1 / 60) { for (let s = 0; s < seconds - 1e-6; s += dt) advance(dt); },
  draw,
  get time() { return elapsed; },
};

// dans l'app, l'heure et la batterie restent lisibles sur le ciel du moment
let looked = 0;
function watchSky(now) {
  if (now - looked < 250 || document.querySelector('#splash:not(.out)')) return;
  looked = now;
  const veil = document.querySelector('.sheet-screen:not(.clear):not(.hidden), .over-game:not(.hidden)');
  nativeSky(!veil && world.timeOfDay() < 0.45);
}

let last = performance.now();
render.renderer.setAnimationLoop((now) => {
  const ms = now - last;
  last = now;
  if (isNative) watchSky(now);
  if (bench) return;
  if (!paused) {
    advance(Math.min(0.05, ms / 1000));
    render.adapt(ms);
  }
  draw();
});

// Écran de démarrage : le logo reste le temps d'être vu (performance.now()
// compte depuis l'ouverture de la page), puis s'efface sur la scène prête.
{
  const splash = $('splash');
  setTimeout(() => {
    splash.classList.add('out');
    audio.prepare(); // les sons se calculent dès que l'accueil est là
    setTimeout(() => splash.remove(), 600);
  }, Math.max(250, 1600 - performance.now()));
}

// PWA : installable et jouable hors-ligne
// (inutile dans l'app native, où tous les fichiers sont embarqués)
if ('serviceWorker' in navigator && !isNative) {
  const register = () => navigator.serviceWorker.register('./sw.js').catch(() => { /* hors PWA */ });
  if (document.readyState === 'complete') register(); else window.addEventListener('load', register);
}
