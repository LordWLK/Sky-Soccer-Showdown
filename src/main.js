// Point d'entrée : rendu, boucle, entrées.
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { createFx } from './fx.js';
import { createGame } from './game.js';
import { initUI, ui } from './ui.js';
import { audio } from './audio.js';
import { loadPrefs, savePrefs } from './records.js';
import { setLang, getLang, applyStatic, t } from './i18n.js';
import { decorateIcons } from './icons.js';
import { isNative, onNativeBack } from './native.js';

// langue : préférence sauvegardée, sinon celle du navigateur
{
  const saved = loadPrefs().lang;
  setLang(saved || ((navigator.language || 'fr').toLowerCase().startsWith('fr') ? 'fr' : 'en'));
}

const app = document.getElementById('app');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// rendu filmique : contrastes plus doux, hautes lumières mieux tenues
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 400);
camera.position.set(0, 7.5, 16);

const world = buildWorld(scene);
const fx = createFx(scene);
const game = createGame({ scene, camera, world, fx });
window.__game = game; // utilisés par les tests automatisés
window.__world = world;
window.__ui = ui;

// au tout premier lancement, un écran « comment jouer » précède la partie ;
// le drapeau de session évite de le remontrer à chaque partie quand le
// stockage local est indisponible (données de site bloquées)
let pendingPlay = null;
let tutoSeenSession = false;

initUI({
  onPlay: (teamIdx, mode, difficulty, team2Idx) => {
    const launch = () => {
      game.setDifficulty(difficulty);
      if (mode === 'defis') {
        // la grille de niveaux s'ouvre, le défi choisi lance la partie
        ui.openDefis((idx) => {
          audio.click();
          ui.iris(() => game.startChallenge(teamIdx, idx));
        });
        return;
      }
      if (mode === 'golf') game.startGolf(teamIdx);
      else if (mode === 'golf9') game.startGolf(teamIdx, { count: 9 });
      else if (mode === 'daily') game.startGolf(teamIdx, { daily: true });
      else if (mode === 'tourney') game.startTournament(teamIdx);
      else if (mode === 'duel2') game.startMatch2(teamIdx, team2Idx);
      else if (mode === 'survie') game.startSurvival(teamIdx);
      else game.startMatch(teamIdx);
    };
    if (!tutoSeenSession && !loadPrefs().tutorialSeen) {
      audio.unlock();
      audio.click();
      pendingPlay = launch;
      ui.show('#tuto-screen');
      return;
    }
    // l'iris répond au doigt sans attendre : l'initialisation audio (qui
    // peut prendre du temps au tout premier geste) se fait derrière lui —
    // toujours dans le geste utilisateur, comme l'exigent les navigateurs
    ui.iris(launch);
    audio.unlock();
    audio.click();
  },
  onClub: (club) => {
    audio.click();
    game.setClub(club);
  },
  onReplay: () => {
    audio.click();
    // en plein tournoi, le bouton enchaîne sur le match suivant
    if (game.hasTournamentNext()) {
      ui.iris(() => {
        ui.hide('#end-screen');
        game.tournamentNext();
      });
      return;
    }
    // en Défi : DÉFI SUIVANT après une réussite, REJOUER le même sinon
    if (game.hasChallengePending()) {
      ui.iris(() => {
        ui.hide('#end-screen');
        game.challengeReplay();
      });
      return;
    }
    ui.iris(() => {
      game.toTitle();
      ui.hide('#end-screen');
      ui.hide('#hud');
      ui.show('#title-screen');
    });
  },
  onSelectSound: () => {
    audio.unlock();
    audio.click();
  },
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const canvas = renderer.domElement;
canvas.style.touchAction = 'none';
// un seul pointeur pilote la visée : un second doigt est ignoré,
// et une annulation système n'expédie jamais le tir
let aimPointerId = null;
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (paused || aimPointerId !== null) return;
  aimPointerId = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  game.pointerDown(e.clientX, e.clientY);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== aimPointerId) return;
  game.pointerMove(e.clientX, e.clientY);
});
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerId !== aimPointerId) return;
  aimPointerId = null;
  game.pointerUp();
});
canvas.addEventListener('pointercancel', (e) => {
  if (e.pointerId !== aimPointerId) return;
  aimPointerId = null;
  game.pointerCancel();
});

// --- pause en jeu, réglages (volume / vibrations), tutoriel ---------------
const prefs = loadPrefs();
audio.setVolume(prefs.volume);
audio.setHaptics(prefs.haptics);
audio.setMusic(prefs.music);

const $id = (s) => document.getElementById(s);
$id('vol-range').value = Math.round(prefs.volume * 100);
$id('vib-check').checked = prefs.haptics;
$id('music-check').checked = prefs.music;

// traduction des textes statiques (et re-traduction au changement de langue)
applyStatic();
// icônes SVG maison sur tous les éléments marqués data-icon
decorateIcons();
const syncLangButtons = () => {
  document.querySelectorAll('#lang-pick .langb').forEach((b) => {
    b.classList.toggle('selected', b.dataset.lang === getLang());
  });
};
syncLangButtons();

let paused = false;
let panelFromGame = false;
// le même panneau sert de pause en jeu et de réglages depuis l'écran titre
function openPanel(fromGame) {
  panelFromGame = fromGame;
  $id('pause-title').textContent = t(fromGame ? 'PAUSE' : 'RÉGLAGES');
  $id('resume-btn').textContent = t(fromGame ? '▶ REPRENDRE' : '✔ FERMER');
  $id('quit-btn').classList.toggle('hidden', !fromGame);
  ui.show('#pause-screen');
  if (fromGame) {
    paused = true;
    // une visée en cours est annulée proprement : pas de tir surprise
    aimPointerId = null;
    game.pointerCancel();
    audio.setWind(0); // le souffle s'arrête, la partie est figée
  }
}
function closePanel() {
  ui.hide('#pause-screen');
  paused = false;
}
$id('pause-btn').addEventListener('click', () => { audio.click(); openPanel(true); });
$id('stats-btn').addEventListener('click', () => {
  audio.unlock();
  audio.click();
  ui.openStats();
});
$id('stats-close').addEventListener('click', () => {
  audio.click();
  ui.hide('#stats-screen');
});
$id('settings-btn').addEventListener('click', () => {
  audio.unlock();
  audio.click();
  openPanel(false);
});
$id('resume-btn').addEventListener('click', () => { audio.click(); closePanel(); });
$id('quit-btn').addEventListener('click', () => {
  audio.click();
  // l'iris se referme sur la partie figée, s'ouvre sur l'écran titre
  ui.iris(() => {
    closePanel();
    game.toTitle();
    ui.hide('#hud');
    ui.hide('#end-screen');
    ui.show('#title-screen');
  });
});
$id('vol-range').addEventListener('input', (e) => {
  const v = e.target.value / 100;
  audio.setVolume(v);
  savePrefs({ volume: v });
  audio.click(); // aperçu immédiat du nouveau volume
});
$id('vib-check').addEventListener('change', (e) => {
  audio.setHaptics(e.target.checked);
  savePrefs({ haptics: e.target.checked });
  audio.click();
});
$id('music-check').addEventListener('change', (e) => {
  audio.setMusic(e.target.checked);
  savePrefs({ music: e.target.checked });
  audio.click();
});
// changement de langue : re-traduit l'écran, garde le panneau cohérent
document.querySelectorAll('#lang-pick .langb').forEach((b) => {
  b.addEventListener('click', () => {
    audio.click();
    setLang(b.dataset.lang);
    savePrefs({ lang: b.dataset.lang });
    applyStatic();
    ui.syncTeamsLabel(); // le label dépend du mode sélectionné
    syncLangButtons();
    $id('pause-title').textContent = t(panelFromGame ? 'PAUSE' : 'RÉGLAGES');
    $id('resume-btn').textContent = t(panelFromGame ? '▶ REPRENDRE' : '✔ FERMER');
  });
});
// retour au menu depuis l'écran de fin d'un Défi
$id('menu-btn').addEventListener('click', () => {
  audio.click();
  ui.iris(() => {
    game.toTitle();
    ui.hide('#end-screen');
    ui.hide('#hud');
    $id('menu-btn').classList.add('hidden');
    ui.show('#title-screen');
  });
});

$id('tuto-btn').addEventListener('click', () => {
  audio.click();
  tutoSeenSession = true;
  savePrefs({ tutorialSeen: true });
  ui.hide('#tuto-screen');
  const p = pendingPlay;
  pendingPlay = null;
  if (p) ui.iris(p);
});

// partie visible à l'écran : le HUD est affiché, sans écran par-dessus
const inGame = () => !$id('hud').classList.contains('hidden')
  && !document.querySelector('.screen:not(.hidden)');

// mise en arrière-plan : la partie se met en pause et le son se coupe
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (inGame()) openPanel(true);
    audio.suspend();
  } else audio.resume();
});

// Retour d'Android : ferme le panneau ouvert, met la partie en pause, ou
// revient au menu ; sur l'écran titre, l'app passe en arrière-plan
onNativeBack(() => {
  const open = (id) => !$id(id).classList.contains('hidden');
  if (open('pause-screen')) $id('resume-btn').click();
  else if (open('stats-screen')) $id('stats-close').click();
  else if (open('defis-screen')) $id('defis-close').click();
  else if (open('tuto-screen')) { pendingPlay = null; ui.hide('#tuto-screen'); }
  else if (open('end-screen')) $id('quit-btn').click();
  else if (inGame()) $id('pause-btn').click();
  else return false;
  return true;
});

// Écran de démarrage : le logo reste au moins ~2,2 s depuis l'ouverture de
// la page (performance.now() compte depuis la navigation), puis fondu.
{
  const splash = document.getElementById('splash');
  const remaining = Math.max(350, 2200 - performance.now());
  setTimeout(() => {
    splash.classList.add('out');
    setTimeout(() => splash.remove(), 750);
  }, remaining);
}

// PWA : installable et jouable hors-ligne
// (inutile dans l'app native, où tous les fichiers sont embarqués)
if ('serviceWorker' in navigator && !isNative) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* hors PWA */ });
  });
}

const clock = new THREE.Clock();
let elapsed = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta());
  if (paused) { renderer.render(scene, camera); return; } // image figée
  elapsed += dt;
  // une exception isolée ne doit pas tuer la boucle rAF de three.js
  // (sinon le jeu gèle définitivement) : on la signale et on continue
  try {
    game.update(dt);
    world.update(dt, elapsed);
    // poussières et feuilles suivent l'heure du jour et le vent réel
    fx.ambience(world.timeOfDay(), game.currentWind());
    fx.update(dt);
  } catch (err) {
    console.error(err);
  }
  renderer.render(scene, camera);
});
