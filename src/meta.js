// La progression : l'expérience gagnée à chaque partie fait monter de niveau,
// et les niveaux (ou quelques exploits) ouvrent ballons et traînées. Tout est
// sur l'appareil, rien ne s'achète, et rien ne change la physique.
import { getAll, savePrefs, getDailyStreak } from './records.js';

// `level` : niveau qui ouvre l'objet ; `feat` : exploit qui l'ouvre
export const ITEMS = [
  { kind: 'ball', id: 'classic', name: 'Classique' },
  { kind: 'trail', id: 'nation', name: 'Couleurs du pays' },
  { kind: 'ball', id: 'retro', name: 'Rétro', level: 2 },
  { kind: 'trail', id: 'or', name: 'Poussière d\'or', level: 3 },
  { kind: 'ball', id: 'street', name: 'Bitume', level: 4 },
  { kind: 'trail', id: 'neon', name: 'Néon', level: 5 },
  { kind: 'ball', id: 'ocean', name: 'Grand large', level: 6 },
  { kind: 'trail', id: 'glace', name: 'Givre', level: 7 },
  { kind: 'ball', id: 'damier', name: 'Damier', level: 8 },
  { kind: 'trail', id: 'pixel', name: 'Pixels', level: 9 },
  { kind: 'ball', id: 'plage', name: 'Plage', level: 10 },
  { kind: 'trail', id: 'arc', name: 'Arc-en-ciel', level: 11 },
  { kind: 'ball', id: 'lune', name: 'Pleine lune', level: 12 },
  { kind: 'ball', id: 'lave', name: 'Volcan', level: 14 },
  { kind: 'ball', id: 'galaxie', name: 'Galaxie', level: 16 },
  { kind: 'ball', id: 'neon', name: 'Néon', feat: { stat: 'lucarnes', n: 25, text: 'Marquez 25 lucarnes' } },
  { kind: 'ball', id: 'etoile', name: 'Constellation', feat: { stat: 'stars', n: 30, text: 'Gagnez 30 étoiles aux Défis' } },
  { kind: 'ball', id: 'or', name: 'Ballon d\'or', feat: { stat: 'cups', n: 1, text: 'Remportez un Tournoi' } },
  { kind: 'trail', id: 'flamme', name: 'Flammes', feat: { stat: 'survival', n: 8, text: 'Enchaînez 8 buts en Survie' } },
  { kind: 'trail', id: 'aurore', name: 'Aurore', feat: { stat: 'daily', n: 3, text: 'Jouez 3 Parcours du jour de suite' } },
];
export const itemKey = (it) => `${it.kind}:${it.id}`;
export const itemsOf = (kind) => ITEMS.filter((it) => it.kind === kind);

// combien d'expérience pour passer du niveau n au suivant
const need = (n) => 100 + 35 * (n - 1);

export function levelOf(xp) {
  let level = 1;
  let rest = Math.max(0, Math.round(xp));
  while (rest >= need(level)) { rest -= need(level); level += 1; }
  return { level, into: rest, need: need(level), frac: rest / need(level) };
}

function feats(r) {
  const s = r.stats || {};
  return {
    lucarnes: s.lucarnes || 0,
    stars: Object.values(r.challenges || {}).reduce((a, x) => a + x, 0),
    cups: r.tournamentWins || 0,
    survival: r.survivalBest || 0,
    daily: getDailyStreak().best,
  };
}

// première ouverture après la mise à jour : le chemin déjà parcouru compte
function seed(r) {
  const s = r.stats || {};
  const f = feats(r);
  const xp = (s.goals || 0) * 8 + f.lucarnes * 10 + (r.duelWins || 0) * 40 + f.cups * 120
    + f.stars * 18 + Object.keys(r.dailyHist || {}).length * 45 + f.survival * 10;
  return Math.min(3200, xp); // il reste toujours quelque chose à ouvrir
}

function xpNow() {
  const r = getAll();
  if (typeof r.xp === 'number') return r.xp;
  const xp = seed(r);
  savePrefs({ xp });
  return xp;
}

export function unlocked(it, r = getAll()) {
  if (it.level) return levelOf(typeof r.xp === 'number' ? r.xp : seed(r)).level >= it.level;
  if (it.feat) return feats(r)[it.feat.stat] >= it.feat.n;
  return true;
}

// où en est l'objet verrouillé : { cur, n }
export function progressOf(it) {
  const r = getAll();
  if (it.feat) return { cur: Math.min(it.feat.n, feats(r)[it.feat.stat]), n: it.feat.n };
  return { cur: levelOf(xpNow()).level, n: it.level || 1 };
}

export function gear() {
  const r = getAll();
  const pick = (kind, id, base) => {
    const it = ITEMS.find((x) => x.kind === kind && x.id === id);
    return it && unlocked(it, r) ? id : base;
  };
  return { ball: pick('ball', r.gearBall, 'classic'), trail: pick('trail', r.gearTrail, 'nation') };
}

export function equip(it) {
  savePrefs(it.kind === 'ball' ? { gearBall: it.id } : { gearTrail: it.id });
  markSeen([it]);
}

// objets ouverts mais jamais regardés : une pastille les signale
export function fresh() {
  const seen = new Set(getAll().seenItems || []);
  return ITEMS.filter((it) => (it.level || it.feat) && unlocked(it) && !seen.has(itemKey(it)));
}
export function markSeen(list) {
  const seen = new Set(getAll().seenItems || []);
  const n = seen.size;
  list.forEach((it) => seen.add(itemKey(it)));
  if (seen.size > n) savePrefs({ seenItems: [...seen] });
}

export const status = () => ({ xp: xpNow(), ...levelOf(xpNow()) });

export function nextReward() {
  const { level } = status();
  return ITEMS.filter((it) => it.level > level).sort((a, b) => a.level - b.level)[0] || null;
}

// verse les gains d'une partie ; `before` : objets ouverts avant la partie
// (certains exploits s'accomplissent en cours de route)
export function award(gains, before = snapshot()) {
  const from = status();
  const total = gains.reduce((a, g) => a + g.xp, 0);
  savePrefs({ xp: from.xp + total });
  const to = status();
  const opened = ITEMS.filter((it) => unlocked(it) && !before.has(itemKey(it)));
  return { from, to, total, gains, opened };
}
export const snapshot = () => new Set(ITEMS.filter((it) => unlocked(it)).map(itemKey));
