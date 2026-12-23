// Interface par-dessus la scène : accueil, écrans, bandeau de jeu, messages,
// fin de partie. Aucune règle du jeu ici, seulement ce qu'on en montre.
import { nativeShare, shareUrl } from './native.js';
import { NATIONS } from './nations.js';
import { flagBadgeDataURL } from './assets.js';
import {
  recordDuel, recordGolf, recordTournament, recordChallenge, getChallenges,
  recordDailyRun, getDailyHist, getDailyStreak, getStats, getAll,
  checkAchievements, getAchievements, ACHIEVEMENTS, recordSurvival, bumpStats,
  loadPrefs, savePrefs,
} from './records.js';
import * as meta from './meta.js';
import { ballThumb, trailThumb } from './balls.js';
import { icon } from './icons.js';
import { CHALLENGES } from './challenges.js';
import { t, team, tHole, getLang, many } from './i18n.js';

const $ = (id) => document.getElementById(id);
const all = (sel, root = document) => [...root.querySelectorAll(sel)];
const FLAGS = new Map();
const flag = (n) => {
  if (!FLAGS.has(n.id)) FLAGS.set(n.id, flagBadgeDataURL(n.id));
  return FLAGS.get(n.id);
};
const img = (n) => `<img src="${flag(n)}" alt="">`;
export const num = (x, d = 0) => x.toLocaleString(getLang() === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (d) => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : t('par'));
const today = () => new Date().toISOString().slice(0, 10);
const MAX_STARS = CHALLENGES.length * 3;
const starTotal = () => Object.values(getChallenges()).reduce((a, s) => a + s, 0);
const starRow = (n, cls = '') => `<span class="stars ${cls}">${[0, 1, 2].map((i) => icon('star', i < n ? 'on' : '')).join('')}</span>`;
const pill = (txt, cls = '', ico = '') => `<span class="pill ${cls}">${ico ? icon(ico) : ''}${txt}</span>`;

// --------------------------------------------------------------- modes ---
export const MODES = [
  { id: 'duel', ico: 'duel', name: 'Duel', desc: 'Huit manches contre deux rivaux. Le plus précis reste debout.' },
  { id: 'tourney', ico: 'trophy', name: 'Tournoi', desc: 'Quart, demie, finale : trois duels de plus en plus relevés.' },
  { id: 'daily', ico: 'calendar', name: 'Parcours du jour', desc: 'Trois trous identiques pour tout le monde, chaque jour.' },
  { id: 'survie', ico: 'bolt', name: 'Survie', desc: 'Un tir, un but, on continue. Le premier raté arrête tout.' },
  { id: 'defis', ico: 'target', name: 'Défis', desc: 'Vingt tirs d\'exception à réussir du premier coup.' },
  { id: 'golf', ico: 'flag', name: 'Parcours 3 trous', desc: 'De toit en toit jusqu\'à la cage, contre deux rivaux.' },
  { id: 'golf9', ico: 'city', name: 'Parcours 9 trous', desc: 'La grande traversée de la ville, nouvelle à chaque partie.' },
  { id: 'duel2', ico: 'duo', name: 'Duel à 2', desc: 'Deux joueurs sur cet écran, chacun son tir.' },
];
const modeOf = (id) => MODES.find((m) => m.id === id) || MODES[0];

// ce que l'on a déjà fait de mieux dans ce mode
function modePill(id) {
  const r = getAll();
  if (id === 'duel' && r.duelWins) return pill(r.duelWins, '', 'trophy');
  if (id === 'tourney' && r.tournamentWins) return pill(r.tournamentWins, '', 'trophy');
  if (id === 'daily') {
    const d = (r.dailyHist || {})[today()];
    return d ? pill(signed(d.total - d.par), 'done') : pill(t('À jouer'), 'now');
  }
  if (id === 'survie' && r.survivalBest) return pill(r.survivalBest, '', 'flame');
  if (id === 'defis' && starTotal()) return pill(`${starTotal()}/${MAX_STARS}`, '', 'star');
  if (id === 'golf' && typeof r.golfDiff3 === 'number') return pill(signed(r.golfDiff3));
  if (id === 'golf9' && typeof r.golfDiff9 === 'number') return pill(signed(r.golfDiff9));
  return '';
}

// --------------------------------------------------------------- choix ---
const sel = { team: 0, team2: 1, mode: 'duel', diff: 'normal', who: 0 };
let H = {};

function setTeam(i, who = sel.who) {
  const n = NATIONS.length;
  const k = who ? 'team2' : 'team';
  const other = who ? sel.team : sel.team2;
  sel[k] = (i + n) % n;
  if (sel.mode === 'duel2' && sel[k] === other) sel[who ? 'team' : 'team2'] = (sel[k] + 1) % n;
  savePrefs({ team: sel.team, team2: sel.team2 });
  refreshHome();
  H.onTeam?.(sel[k], true);
}

function refreshHome() {
  const m = modeOf(sel.mode);
  const free = sel.mode === 'daily'; // même difficulté pour tout le monde
  $('mode-label').textContent = free ? t('Mode de jeu')
    : `${t('Mode de jeu')} · ${t(sel.diff === 'hard' ? 'Difficile' : 'Normal')}`;
  $('mode-name').textContent = t(m.name);
  $('mode-desc').textContent = t(m.desc);
  const a = NATIONS[sel.team];
  const b = NATIONS[sel.team2];
  $('team-btn').innerHTML = sel.mode === 'duel2'
    ? `${img(a)}<span>${t('J1')}</span><i class="duo-sep"></i>${img(b)}<span>${t('J2')}</span>${icon('down')}`
    : `${img(a)}<span>${t(a.name)}</span>${icon('down')}`;
  const s = meta.status();
  $('level-num').textContent = s.level;
  $('level-ring').style.strokeDasharray = `${Math.max(s.frac * 100, 0.01)} 100`;
  const d = getDailyHist()[today()];
  $('daily-tag').textContent = d ? signed(d.total - d.par) : t('Du jour');
  $('daily-tag').classList.toggle('now', !d);
  refreshBadge();
}
// objets jamais regardés : une pastille sur le Vestiaire
function refreshBadge() {
  const n = meta.fresh().length;
  const b = $('nav').querySelector('[data-tab="locker"]');
  b.querySelector('.badge')?.remove();
  if (n) b.insertAdjacentHTML('beforeend', `<i class="badge">${n}</i>`);
}

function openModes() {
  all('#diffs button').forEach((b) => b.classList.toggle('is-active', b.dataset.diff === sel.diff));
  $('modes').innerHTML = MODES.map((m) => `
    <button class="mode${m.id === sel.mode ? ' is-active' : ''}" data-mode="${m.id}">
      <i class="puce">${icon(m.ico)}</i>
      <span><b>${t(m.name)}</b><small>${t(m.desc)}</small></span>${modePill(m.id)}
    </button>`).join('');
  ui.show('modes-screen');
}

function pickMode(id) {
  sel.mode = id;
  savePrefs({ mode: id });
  if (id === 'duel2' && sel.team2 === sel.team) sel.team2 = (sel.team + 1) % NATIONS.length;
  refreshHome();
}

function openTeams() {
  const two = sel.mode === 'duel2';
  if (!two) sel.who = 0;
  $('who').classList.toggle('hidden', !two);
  $('teams-title').textContent = t(two ? 'Les équipes' : 'Votre équipe');
  all('#who button').forEach((b) => b.classList.toggle('is-active', +b.dataset.who === sel.who));
  const cur = sel.who ? sel.team2 : sel.team;
  $('teams').innerHTML = NATIONS.map((n, i) => `
    <button class="team${i === cur ? ' is-active' : ''}" data-team="${i}">${img(n)}<span>${t(n.name)}</span></button>`).join('');
  ui.show('teams-screen');
}

// --------------------------------------------------------------- onglets ---
const PAGES = { locker: 'locker-screen', stats: 'stats-screen', settings: 'pause-screen' };
let tab = 'play';
function openTab(name) {
  tab = name;
  all('#nav button').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === name));
  for (const [k, id] of Object.entries(PAGES)) if (k !== name) ui.hide(id, true);
  if (name === 'play') { ui.show('title-screen'); refreshHome(); } else ui.hide('title-screen');
  if (name === 'locker') openLocker();
  if (name === 'stats') fillStats();
  if (name === 'settings') $('pause-screen').classList.remove('over-game');
  if (PAGES[name]) ui.show(PAGES[name]);
  H.onTab?.(name);
}

// ------------------------------------------------------------- vestiaire ---
const locker = { kind: 'ball', look: null };
function thumb(it, px = 144) {
  const src = it.kind === 'ball' ? ballThumb(it.id, px) : trailThumb(it.id, NATIONS[sel.team].trailCss, px);
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}
function openLocker(kind = locker.kind) {
  locker.kind = kind;
  const g = meta.gear();
  const list = meta.itemsOf(kind);
  locker.look = list.find((it) => it.id === g[kind]);
  all('#locker-tabs button').forEach((b) => b.classList.toggle('is-active', b.dataset.kind === kind));
  const fresh = new Set(meta.fresh().map(meta.itemKey));
  const grid = $('locker-grid');
  grid.innerHTML = '';
  list.forEach((it, i) => {
    const b = document.createElement('button');
    b.className = 'item';
    b.setAttribute('aria-label', t(it.name));
    b.addEventListener('click', () => pickItem(it));
    grid.appendChild(b);
    it.isNew = fresh.has(meta.itemKey(it));
    // les vignettes se peignent une par une, sans bloquer l'ouverture
    setTimeout(() => { if (b.isConnected) b.prepend(thumb(it)); }, 20 + i * 24);
  });
  meta.markSeen(list.filter((it) => it.isNew));
  refreshBadge();
  refreshLocker();
}
function refreshLocker() {
  const g = meta.gear();
  const list = meta.itemsOf(locker.kind);
  all('#locker-grid .item').forEach((b, i) => {
    const it = list[i];
    const open = meta.unlocked(it);
    const on = g[it.kind] === it.id;
    b.classList.toggle('is-active', on);
    b.classList.toggle('locked', !open);
    b.classList.toggle('look', !on && it === locker.look);
    b.querySelector('.pill')?.remove();
    const p = meta.progressOf(it);
    if (on) b.insertAdjacentHTML('beforeend', pill('', 'done', 'check'));
    else if (!open) b.insertAdjacentHTML('beforeend', pill(it.level ? t('Niv. {n}', { n: it.level }) : `${p.cur}/${p.n}`));
    else if (it.isNew) b.insertAdjacentHTML('beforeend', pill(t('Nouveau'), 'now'));
  });
  const it = locker.look;
  const open = meta.unlocked(it);
  const p = meta.progressOf(it);
  const why = open ? t(it.kind === 'ball' ? 'Votre ballon du moment' : 'Votre traînée du moment')
    : it.feat ? t(it.feat.text) : t('Se débloque au niveau {n}. Vous êtes au niveau {m}.', { n: it.level, m: p.cur });
  $('locker-info').innerHTML = `<div><b>${t(it.name)}</b><small>${why}</small></div>${open
    ? pill(t('Équipé'), 'done', 'check')
    : pill(it.feat ? `${p.cur} / ${p.n}` : t('Niveau {n}', { n: it.level }), 'off', 'lock')}`;
  H.onLook?.({ ...g, [it.kind]: it.id }, locker.kind);
}
function pickItem(it) {
  locker.look = it;
  it.isNew = false;
  if (meta.unlocked(it)) meta.equip(it);
  refreshLocker();
}

// -------------------------------------------------------------- palmarès ---
const ACH_ICO = {
  but1: 'ball', but50: 'net', luc1: 'target', luc10: 'sparkle', win1: 'medal', perfect: 'shield', champ: 'trophy', dyn: 'crown',
  birdie: 'bird', eagle: 'bird', ace: 'flag', under: 'flag', streak3: 'flame', streak7: 'calendar', stars30: 'star', trampo5: 'spring',
};
function fillStats() {
  const stats = getStats();
  const r = getAll();
  const streak = getDailyStreak();
  const s = meta.status();
  const next = meta.nextReward();
  $('stats-level').innerHTML = `
    <span class="label">${t('Niveau')}</span>
    <div class="big"><b>${s.level}</b><span>${num(s.into)} / ${num(s.need)} XP</span></div>
    <div class="track"><i style="width:${s.frac * 100}%"></i></div>
    ${next ? `<div class="next"><span>${t('Au niveau {n}', { n: next.level })}<b>${t(next.kind === 'ball' ? 'Ballon' : 'Traînée')} · ${t(next.name)}</b></span></div>` : ''}`;
  if (next) $('stats-level').querySelector('.next').prepend(thumb(next, 114));
  const rows = [
    ['ball', num(stats.goals || 0), 'Buts marqués'],
    ['target', num(stats.lucarnes || 0), 'Lucarnes'],
    ['duel', `${r.duelWins || 0} <em>/ ${r.duelGames || 0}</em>`, 'Duels gagnés'],
    ['trophy', `${r.tournamentWins || 0} <em>/ ${r.tournamentRuns || 0}</em>`, 'Tournois gagnés'],
    ['bolt', r.survivalBest || 0, 'Record en Survie'],
    ['star', `${starTotal()} <em>/ ${MAX_STARS}</em>`, 'Étoiles des Défis'],
    ['bird', (stats.birdies || 0) + (stats.eagles || 0), 'Birdies et eagles'],
    ['flag', stats.holeInOne || 0, 'Trous en un'],
  ];
  $('stats-rows').innerHTML = rows.map(([i, v, k]) => `
    <div class="stat"><i class="puce">${icon(i)}</i><div><b>${v}</b><span>${t(k)}</span></div></div>`).join('');

  $('stats-streak').textContent = streak.best
    ? t('Série en cours : {c} · record : {b}', { c: streak.current, b: streak.best })
    : t('Un parcours par jour, le même pour tout le monde.');
  // cinq semaines pleines, du lundi au dimanche (dates UTC, comme le parcours)
  const hist = getDailyHist();
  const now = new Date();
  const at = (i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i));
  const first = -28 - ((now.getUTCDay() + 6) % 7);
  const head = Array.from({ length: 7 }, (_, i) => `<b>${at(first + i).toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'narrow', timeZone: 'UTC' })}</b>`);
  const cells = Array.from({ length: 35 }, (_, k) => {
    const d = at(first + k);
    return `<i class="${hist[d.toISOString().slice(0, 10)] ? 'done' : ''}${first + k === 0 ? ' today' : first + k > 0 ? ' next' : ''}">${d.getUTCDate()}</i>`;
  });
  $('stats-cal').innerHTML = head.concat(cells).join('');

  const got = getAchievements();
  $('ach-grid').innerHTML = [...ACHIEVEMENTS].sort((a, b) => got.has(b.id) - got.has(a.id)).map((a) => `
    <div class="ach${got.has(a.id) ? '' : ' locked'}"><i class="puce">${icon(got.has(a.id) ? ACH_ICO[a.id] : 'lock')}</i>
      <div><b>${t(a.name)}</b><p>${t(a.desc)}</p></div></div>`).join('');
}

// --------------------------------------------------------- fin de partie ---
const goalsTxt = (n) => t(many(n) ? '{n} buts' : '{n} but', { n });
const gain = (label, xp) => ({ label, xp });

function statFacts(s) {
  if (!s || !s.goals) return [];
  const out = [pill(`${t('Précision')} ${num(Math.round((s.goals / s.shots) * 100))} %`)];
  if (s.lucarnes) out.push(pill(t(s.lucarnes > 1 ? '{n} lucarnes' : '{n} lucarne', { n: s.lucarnes })));
  if (s.longest) out.push(pill(t('But à {n} m', { n: s.longest })));
  return out;
}
const facts = (list) => (list.some(Boolean) ? `<div class="facts">${list.join('')}</div>` : '');

// verse l'expérience, puis raconte la montée et ce qu'elle ouvre
function showGains(gains) {
  const fresh = checkAchievements();
  if (fresh.length) {
    gains.push(gain(t('Succès'), 40 * fresh.length));
    // en tête des faits du match, en doré
    let row = $('end-rows').querySelector('.facts');
    if (!row) $('end-rows').appendChild(row = Object.assign(document.createElement('div'), { className: 'facts' }));
    row.insertAdjacentHTML('afterbegin', fresh.map((a) => pill(t(a.name), 'now', 'medal')).join(''));
  }
  const res = meta.award(gains.filter((g) => g.xp > 0), ui.before || undefined);
  ui.before = null;
  const box = $('end-xp');
  const sum = new Map();
  for (const g of res.gains) sum.set(g.label, (sum.get(g.label) || 0) + g.xp);
  box.innerHTML = `
    <div class="xp-head"><span>${t('Niveau {n}', { n: res.from.level })}</span><b>+${num(res.total)} XP</b></div>
    <div class="track"><i style="width:${res.from.frac * 100}%"></i></div>
    <p class="xp-detail">${[...sum].sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span>${k} +${v}</span>`).join(' ')}</p>`;
  const bar = box.querySelector('.track i');
  const lvl = box.querySelector('.xp-head span');
  let level = res.from.level;
  const climb = () => {
    if (!bar.isConnected) return;
    if (level < res.to.level) {
      bar.style.width = '100%';
      setTimeout(() => {
        level += 1;
        lvl.textContent = t('Niveau {n}', { n: level });
        bar.style.transition = 'none';
        bar.style.width = '0%';
        void bar.offsetWidth;
        bar.style.transition = '';
        H.onLevelUp?.();
        climb();
      }, 820);
      return;
    }
    bar.style.width = `${res.to.frac * 100}%`;
    res.opened.slice(0, 2).forEach((it) => box.appendChild(rewardRow(it)));
  };
  setTimeout(climb, 520);
}
function rewardRow(it) {
  const el = document.createElement('div');
  el.className = 'reward';
  el.innerHTML = `<span><small>${t(it.kind === 'ball' ? 'Nouveau ballon' : 'Nouvelle traînée')}</small>${t(it.name)}</span><button>${t('Équiper')}</button>`;
  el.prepend(thumb(it, 132));
  const b = el.querySelector('button');
  b.addEventListener('click', () => {
    meta.equip(it);
    b.textContent = t('Équipé');
    b.disabled = true;
    H.onGear?.(meta.gear());
  });
  return el;
}

function openEnd({ kicker, title, body, gains, action = 'Rejouer', share }) {
  $('end-kicker').textContent = kicker;
  $('end-title').textContent = title;
  $('end-rows').innerHTML = body;
  $('replay-btn').innerHTML = `${icon(action === 'Rejouer' ? 'replay' : 'right')}<span>${t(action)}</span>`;
  ui.shareText = share;
  ui.hide('hud');
  ui.show('end-screen');
  showGains(gains);
}
const hardTag = () => (sel.diff === 'hard' ? ` · ${t('Difficile')}` : '');
const hardBonus = (won) => (won && sel.diff === 'hard' ? 20 : 0);
const goalGains = (s) => (s ? [gain(t('Buts'), s.goals * 10), gain(t('Lucarnes'), s.lucarnes * 15)] : []);

// ---------------------------------------------------------------- partie ---
let chips = [];
let clock = 0;
const pulses = [];       // capsules mises en avant un instant
function pulse(el, dur = 1.4) {
  el.classList.add('now');
  pulses.push({ el, at: clock + dur });
}
const setTag = (id, html, hot = false) => {
  const el = $(id);
  if (el.dataset.k === html) return;
  el.dataset.k = html;
  el.innerHTML = html;
  if (hot) pulse(el);
};

function openHud({ solo = false, golf = false, strokes = false } = {}) {
  $('hud').classList.toggle('golf', golf);
  $('chips').classList.toggle('hidden', solo);
  $('solo').classList.toggle('hidden', !solo);
  $('strokes').classList.toggle('hidden', !strokes);
  $('club').classList.toggle('hidden', !golf);
  for (const id of ['round', 'strokes', 'wind']) delete $(id).dataset.k;
  ui.before = meta.snapshot();
  ui.hush(true);
  ui.hide('title-screen');
  ui.hide('nav');
  ui.hide('end-screen');
  ui.show('hud');
}

// messages : une capsule en haut (manche, raté), une en bas (but), une petite
const says = { top: null, low: null, small: null, queue: [] };
const RANK = { gold: 5, goal: 4, bad: 3, tag: 2, round: 1 };
function say(slot, text, cls, dur, ico) {
  const box = $(`say-${slot}`);
  box.innerHTML = '';
  const el = document.createElement('div');
  el.className = `say ${cls}${ico || !/small|hot/.test(cls) ? '' : ' plain'}`;
  el.style.setProperty('--n', text.length);
  if (ico) el.innerHTML = icon(ico);
  el.append(text);
  if (cls.includes('gold')) el.insertAdjacentHTML('beforeend', '<i class="plus2" style="font-style:normal">+2</i>');
  box.appendChild(el);
  says[slot] = { el, t: 0, dur, rank: Math.max(0, ...cls.split(' ').map((c) => RANK[c] || 0)) };
  paint(says[slot]);
}
function paint(m) {
  const a = Math.min(1, m.t / 0.17);
  const z = Math.min(1, Math.max(0, m.dur - m.t) / 0.2);
  const e = 1 - (1 - a) ** 3;
  m.el.style.opacity = Math.min(a * 1.6, z).toFixed(3);
  m.el.style.transform = `translateY(${((1 - z) * -7).toFixed(1)}px) scale(${(0.9 + 0.1 * e).toFixed(3)})`;
}

const live = (id) => { const el = $(id); return !el.classList.contains('hidden') && !el.classList.contains('closing'); };

export const ui = {
  shareText: '',
  before: null,
  live,

  show(id) {
    const el = $(id.replace('#', ''));
    el.classList.remove('hidden', 'closing');
  },
  // les feuilles se referment en fondu ; le reste disparaît d'un coup
  hide(id, now = false) {
    const el = $(id.replace('#', ''));
    if (now || !el.classList.contains('sheet-screen') || el.classList.contains('hidden')) {
      el.classList.remove('closing');
      el.classList.add('hidden');
      return;
    }
    el.classList.add('closing');
    setTimeout(() => {
      if (!el.classList.contains('closing')) return;
      el.classList.remove('closing');
      el.classList.add('hidden');
    }, 170);
  },

  home() {
    ui.hide('hud');
    ui.hide('end-screen');
    ui.hide('pause-screen');
    ui.show('nav');
    openTab('play');
  },
  openTab,
  get tab() { return tab; },
  // bande d'écran que l'interface laisse à la vedette : marges basse et haute
  // (en fraction de la hauteur) et décalage vers la gauche en paysage
  band() {
    const W = window.innerWidth;
    const T = window.innerHeight;
    const spot = (el) => { // place à l'écran, animations d'entrée ignorées
      let x = 0;
      let y = 0;
      for (let e = el; e; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
      return { x, y };
    };
    const end = live('end-screen');
    const panel = end ? $('end-screen').querySelector('.end-card')
      : tab === 'locker' ? $('locker-screen').querySelector('.sheet') : null;
    const row = document.querySelector('.home-nation');
    if (W >= T) {
      const edge = spot(panel || document.querySelector('.home-fort')).x || W * 0.64;
      return { lm: panel ? 0.1 : 0.19, hm: 0.13, shift: 1 - edge / W };
    }
    const logo = $('logo');
    if (!panel && tab !== 'play') return { lm: 0.3, hm: 0.22, shift: 0 }; // derrière la page
    const top = end ? parseFloat(getComputedStyle($('end-screen')).paddingTop) + 4 // juste sous l'encoche
      : panel ? T * 0.085 : spot(logo).y + logo.offsetHeight + T * 0.012;
    const low = spot(panel || (live('teams-screen') ? $('teams-screen').querySelector('.sheet') : row)).y || T * 0.6;
    return { lm: 1 - (low - T * 0.016) / T, hm: top / T, shift: 0 };
  },
  refresh() { // changement de langue
    refreshHome();
    if (tab === 'locker') refreshLocker();
    if (tab === 'stats') fillStats();
  },
  get choice() { return { ...sel }; },
  pickMode,
  nextTeam(d) { sel.who = 0; setTeam(sel.team + d, 0); },

  openStats: () => openTab('stats'),
  openDefis(onPick) {
    const got = getChallenges();
    const total = starTotal();
    $('defis-total').innerHTML = `${icon('star')}<span>${total} / ${MAX_STARS}</span><span class="bar"><i style="width:${(total / MAX_STARS) * 100}%"></i></span>`;
    const next = CHALLENGES.findIndex((_, i) => !got[i]);
    const grid = $('defis-grid');
    grid.innerHTML = '';
    CHALLENGES.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = `defi${got[i] ? ' done' : ''}${i === next ? ' now' : ''}`;
      b.setAttribute('aria-label', `${i + 1}. ${t(c.name)}`);
      b.innerHTML = `<b>${i + 1}</b>${starRow(got[i] || 0)}`;
      b.addEventListener('click', () => { ui.hide('defis-screen'); onPick(i); });
      grid.appendChild(b);
    });
    ui.show('defis-screen');
  },

  // ------------------------------------------------------------- bandeau ---
  // `me` : index du joueur, ou { index: 'J1' } à deux sur l'écran
  buildChips(nations, me) {
    const duo = typeof me === 'object';
    chips = nations.map((n, i) => {
      const el = document.createElement('div');
      el.className = `chip${me === i ? ' me' : ''}`;
      el.innerHTML = `${img(n)}${duo && me[i] ? `<span class="tag-j">${t(me[i])}</span>` : ''}
        <b>0</b><span class="pips"><i></i><i></i><i></i></span><em class="plus"></em>`;
      el.dataset.duo = duo && me[i] ? '1' : '';
      return { el, score: 0 };
    });
    $('chips').replaceChildren(...chips.map((c) => c.el));
  },
  // duel à deux : la capsule d'or passe à celui qui tire
  setActive(idx) {
    chips.forEach((c, i) => {
      if (!c.el.dataset.duo) return;
      c.el.classList.toggle('me', i === idx);
      c.el.classList.toggle('wait', i !== idx);
    });
  },
  startMatch() { openHud(); },
  startGolf() { openHud({ golf: true, strokes: true }); },
  startSurvival() { openHud({ solo: true }); },
  startChallenge() { openHud({ solo: true }); },

  updateChips(shooters) {
    shooters.forEach((s, i) => {
      const c = chips[i];
      if (!c) return;
      if (s.score !== c.score) {
        const d = s.score - c.score;
        c.score = s.score;
        c.el.querySelector('b').textContent = s.score;
        if (d > 0 && !$('hud').classList.contains('golf')) {
          c.el.querySelector('.plus').textContent = `+${d}`;
          c.el.classList.remove('bump');
          void c.el.offsetWidth;
          c.el.classList.add('bump');
        }
      }
      all('.pips i', c.el).forEach((p, j) => p.classList.toggle('off', j >= s.lives));
      c.el.classList.toggle('dead', !s.alive);
    });
  },
  setRound(n, max, sudden, stage) {
    setTag('round', sudden ? t('Mort subite')
      : `${stage ? `${t(stage)} · ` : `${t('Manche')} `}${n}<small>/ ${max}</small>`, true);
  },
  setSurvival(streak, shot) {
    const best = getAll().survivalBest || 0;
    $('solo').innerHTML = `<i class="puce">${icon('flame')}</i><b>${t('Série en cours')}<small>${best ? t('Record à battre : {n}', { n: best }) : t('Un raté et c\'est fini')}</small></b><span class="count">${streak}</span>`;
    if (shot) setTag('round', `${t('Tir')} ${shot}`, true);
  },
  setChallengeHud(idx, spec, shot) {
    $('solo').innerHTML = `<i class="puce">${icon('target')}</i><b>${t(spec.name)}<small>${t('Défi {n}', { n: idx + 1 })} · ${t(spec.lucarne ? 'visez une lucarne' : 'marquez')}</small></b>
      <span class="shots">${Array.from({ length: spec.shots }, (_, i) => `<i class="${i < shot - 1 ? 'off' : i === shot - 1 ? 'now' : ''}"></i>`).join('')}</span>`;
    setTag('round', `${spec.dist} m`);
  },
  setGolfHud(spec, count, strokes, dist) {
    const n = String(spec.name).match(/\d+/)?.[0] || '1';
    setTag('round', `${icon('flag')}${n}<small>/ ${count}</small>${t('Par')} ${spec.par}`);
    setTag('strokes', `${t(many(strokes) ? '{n} coups' : '{n} coup', { n: strokes })}<small>${Math.round(dist)} m</small>`);
  },
  setWind(a) {
    const n = Math.min(3, Math.ceil(Math.abs(a) / 0.5));
    const chev = Array.from({ length: n }, (_, i) => `<path d="M${5 + i * 8} 5l7 7-7 7"/>`).join('');
    const gust = `<svg class="ic gust" viewBox="0 0 ${12 + (n - 1) * 8} 24"${a < 0 ? ' style="transform:scaleX(-1)"' : ''}>${chev}</svg>`;
    const v = num(Math.abs(a), 1);
    setTag('wind', !a ? `${icon('wind')}<small>${t('Calme')}</small>` : a > 0 ? `${icon('wind')}${v}${gust}` : `${icon('wind')}${gust}${v}`, !!a);
    $('wind').setAttribute('aria-label', a ? t(a > 0 ? 'Vent vers la droite' : 'Vent vers la gauche') : t('Calme'));
  },
  syncClub(club) {
    all('#club button').forEach((b) => b.classList.toggle('is-active', b.dataset.club === club));
  },
  // jauge de puissance ; la capsule d'or marque la force juste
  setGauge(on, frac, goalFrac) {
    const el = $('gauge');
    el.classList.toggle('hidden', !on);
    if (!on) return;
    $('gauge-fill').style.height = `calc(${(Math.min(1, frac) * 100).toFixed(1)}% - 6px)`;
    $('gauge-goal').style.display = goalFrac == null ? 'none' : 'block';
    if (goalFrac != null) {
      $('gauge-goal').style.bottom = `${(Math.min(1, goalFrac) * 100).toFixed(1)}%`;
      el.classList.toggle('ok', Math.abs(frac - goalFrac) < 0.03);
    }
  },
  hint(text, cls = '', ico = '') {
    const el = $('hint');
    el.classList.toggle('hidden', !text);
    if (!text) return;
    if (el.dataset.k === text + cls) return;
    el.dataset.k = text + cls;
    el.className = cls;
    el.innerHTML = `${ico ? icon(ico) : ''}<span>${text}</span>`;
    // la bulle épouse ses lignes : un texte coupé en deux la laissait trop large
    const lines = document.createRange();
    lines.selectNodeContents(el.lastChild);
    const w = Math.max(0, ...[...lines.getClientRects()].map((r) => r.width));
    if (w) el.lastChild.style.width = `${Math.ceil(w) + 1}px`;
  },
  // la main fantôme montre le geste du premier tir
  coach(on) { $('coach').classList.toggle('hidden', !on); },

  // ------------------------------------------------------------ messages ---
  flash(text, cls = '', dur = 1.3, ico = '') {
    if (/small|hot/.test(cls)) {
      if (says.queue.some((q) => q[0] === text) || says.small?.el.textContent === text) return;
      if (says.queue.length > 2) says.queue.shift();
      says.queue.push([text, cls, dur, ico]);
      return;
    }
    const slot = /goal|tag|low/.test(cls) ? 'low' : 'top';
    const rank = Math.max(0, ...cls.split(' ').map((c) => RANK[c] || 0));
    const cur = says[slot];
    if (cur && cur.rank > rank && cur.t < cur.dur - 0.25) return;
    if (slot === 'low' && says.top) says.top.t = Math.max(says.top.t, says.top.dur - 0.2);
    say(slot, text, cls, dur, ico);
  },
  // coupe de caméra : les messages en cours s'effacent
  hush(now = false) {
    for (const k of ['top', 'low', 'small']) {
      const m = says[k];
      if (!m) continue;
      if (now) { m.el.remove(); says[k] = null; } else m.t = Math.max(m.t, m.dur - 0.2);
    }
    if (now) says.queue.length = 0;
  },
  update(dt) {
    clock += dt;
    for (let i = pulses.length - 1; i >= 0; i--) {
      if (clock >= pulses[i].at) { pulses[i].el.classList.remove('now'); pulses.splice(i, 1); }
    }
    for (const k of ['top', 'low', 'small']) {
      const m = says[k];
      if (!m) continue;
      m.t += dt;
      if (m.t >= m.dur) { m.el.remove(); says[k] = null; } else paint(m);
    }
    if (!says.small && says.queue.length) say('small', ...says.queue.shift());
  },
  // éclair d'écran très bref sur les buts du joueur (doré en lucarne)
  flashScreen(strong) {
    const el = $('flash');
    el.classList.toggle('gold', !!strong);
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  },

  // transition iris : l'écran se referme en cercle, `mid` s'exécute au noir
  // (changement de scène), puis l'iris se rouvre. La machine à états du jeu
  // n'attend jamais après elle.
  iris(mid) {
    const el = $('iris');
    const hole = el.firstElementChild;
    el.style.display = 'block';
    el.style.pointerEvents = 'auto'; // gobe les touchers pendant le noir
    hole.style.transition = 'none';
    hole.style.transform = 'translate(-50%, -50%) scale(1)';
    void hole.offsetWidth;
    hole.style.transition = 'transform 0.3s cubic-bezier(0.65, 0, 0.85, 0.4)';
    hole.style.transform = 'translate(-50%, -50%) scale(0)';
    clearTimeout(ui.irisT);
    setTimeout(() => {
      try { if (mid) mid(); } catch (e) { console.error(e); }
      el.style.pointerEvents = 'none';
      hole.style.transition = 'transform 0.44s cubic-bezier(0.16, 0.6, 0.35, 1)';
      hole.style.transform = 'translate(-50%, -50%) scale(1)';
      ui.irisT = setTimeout(() => { el.style.display = 'none'; }, 500);
    }, 340);
  },

  // ------------------------------------------------------ fins de partie ---
  // meMap : { index: 'moi' } ou { index: 'J1', … }
  showEnd(title, cls, shooters, meMap = {}, result = null, stats = null) {
    const order = [...shooters.keys()].sort((a, b) => (shooters[a].alive !== shooters[b].alive
      ? (shooters[a].alive ? -1 : 1) : shooters[b].score - shooters[a].score));
    const rows = order.map((i) => {
      const s = shooters[i];
      return `<div class="rank${meMap[i] ? ' me' : ''}${s.alive ? '' : ' dead'}">${img(s.nation)}
        <span class="who">${t(s.nation.name)}${/^J/.test(meMap[i] || '') ? ` · ${t(meMap[i])}` : ''}</span>
        ${s.alive ? '' : pill(t('Tombé'), 'off')}<b>${s.score}</b></div>`;
    }).join('');
    const won = cls === 'win';
    const list = statFacts(stats);
    const gains = [gain(t('Match joué'), 15), ...goalGains(stats)];
    let kicker = `${t('Duel')}${hardTag()}`;
    let action = 'Rejouer';
    let share = t('⚽ Sky Soccer Showdown — {title} {url}', { title, url: shareUrl });
    let note = '';
    if (result && result.mode === 'duel') {
      const rec = recordDuel(result.playerScore, result.won);
      if (rec.best) list.unshift(rec.newBest ? pill(t('Nouveau record'), 'now') : pill(`${t('Record')} ${goalsTxt(rec.best)}`));
      gains.push(gain(t('Victoire'), won ? 50 : 0), gain(t('Difficile'), hardBonus(won)));
      share = t('⚽ Sky Soccer Showdown — {r} : {n} avec {nat} ! {url}', {
        r: t(result.won ? 'Victoire' : 'Duel'), n: goalsTxt(result.playerScore), nat: team(result.nation), url: shareUrl,
      });
    } else if (result && result.mode === 'tourney') {
      kicker = `${t('Tournoi')} · ${result.stage}`;
      gains.push(gain(t('Victoire'), won ? 60 : 0), gain(t('Difficile'), hardBonus(won)));
      if (result.next) {
        action = 'Continuer';
        note = `<p class="sub upnext">${icon('right')}${t('{stage} : {a} et {b}', { stage: result.next.stage, a: result.next.foes[0], b: result.next.foes[1] })}</p>`;
        share = t('⚽ Sky Soccer Showdown — En route vers la {stage} du tournoi avec {nat} ! {url}',
          { stage: result.next.stage.toLowerCase(), nat: team(result.nation), url: shareUrl });
      } else {
        const rec = recordTournament(!!result.champion);
        if (result.champion) gains.push(gain(t('Champion'), 150));
        if (rec.wins) list.unshift(pill(t(rec.wins > 1 ? '{n} trophées' : '{n} trophée', { n: rec.wins }), result.champion ? 'now' : '', 'trophy'));
        share = result.champion
          ? t('🏆 Sky Soccer Showdown — Champion du tournoi avec {nat} ! {url}', { nat: team(result.nation), url: shareUrl })
          : t('⚽ Sky Soccer Showdown — Tournoi : élimination en {stage} avec {nat}. {url}', {
            stage: (result.eliminated || '').toLowerCase(), nat: team(result.nation), url: shareUrl,
          });
      }
    } else if (result) kicker = t('Duel à 2');
    openEnd({ kicker, title, body: rows + note + facts(list), gains, action, share });
  },

  showSurvivalEnd(streak, nation, stats) {
    const { best, isNew, prev } = recordSurvival(streak);
    const proud = isNew && streak > 2;
    bumpStats({ survivalRuns: 1 });
    H.onVerdict?.(proud);
    openEnd({
      kicker: `${t('Survie')}${hardTag()}`,
      title: t(proud ? 'Nouveau record !' : 'Série terminée'),
      body: `<p class="bigscore"><b>${streak}</b><span>${t(many(streak) ? 'buts d\'affilée' : 'but d\'affilée')}</span></p>${facts([
        isNew ? pill(prev ? t('Ancien record : {n}', { n: prev }) : t('Nouveau record'), prev ? '' : 'now') : best ? pill(`${t('Record')} ${best}`) : '', ...statFacts(stats)])}`,
      gains: [gain(t('Partie jouée'), 10), gain(t('Série'), streak * 12), gain(t('Nouveau record'), isNew ? 40 : 0)],
      share: t('🔥 Sky Soccer Showdown — série de {n} buts d\'affilée en Survie avec {nat} ! {url}', { n: streak, nat: team(nation), url: shareUrl }),
    });
  },

  showChallengeEnd(idx, spec, win, stars, hasNext) {
    const old = getChallenges()[idx] || 0;
    const rec = win ? recordChallenge(idx, stars) : { improved: false, total: starTotal() };
    const name = t(spec.name);
    openEnd({
      kicker: `${t('Défi {n}', { n: idx + 1 })} · ${name}`,
      title: t(win ? 'Défi réussi !' : 'Défi manqué'),
      body: `${starRow(win ? stars : 0, 'big')}${facts([rec.improved && old ? pill(t('Mieux que la dernière fois'), 'now') : '',
        pill(`${rec.total} / ${MAX_STARS}`, '', 'star')])}`,
      gains: [gain(t('Tentative'), 5), gain(t('Étoiles'), Math.max(0, (win ? stars : 0) - old) * 25), gain(t('Réussite'), win && stars <= old ? 10 : 0)],
      action: win && hasNext ? 'Défi suivant' : 'Rejouer',
      share: win ? t('🎯 Sky Soccer Showdown — Défi « {name} » réussi {stars} ! {url}', { name, stars: '⭐'.repeat(stars), url: shareUrl })
        : t('🎯 Sky Soccer Showdown — le défi « {name} » me résiste… {url}', { name, url: shareUrl }),
    });
  },

  // carte de score : un trou par colonne, une nation par ligne
  showGolfEnd(holes, totals, parTotal, me, verdict, nations, m = {}) {
    const nine = holes.length > 5;
    const cell = (s, par) => `<td><span class="${s < par ? 'under' : s > par ? 'over' : ''}">${s}</span></td>`;
    const order = [0, 1, 2].sort((a, b) => totals[a] - totals[b] || (a === me ? -1 : b === me ? 1 : 0));
    const table = `<table class="golfcard${nine ? ' nine' : ''}"><thead>
      <tr><th></th>${holes.map((h, i) => `<th>${i + 1}</th>`).join('')}<th>${t('Total')}</th></tr>
      <tr><th>${t('Par')}</th>${holes.map((h) => `<th>${h.par}</th>`).join('')}<th>${parTotal}</th></tr></thead><tbody>${order.map((i) => `
      <tr class="${i === me ? 'me' : ''}"><td>${img(nations[i])}</td>${holes.map((h) => cell(h.strokes[i], h.par)).join('')}
        <td class="sum">${totals[i]}<em>${signed(totals[i] - parTotal)}</em></td></tr>`).join('')}</tbody></table>`;
    const kind = m.kind || 'p3';
    const firstToday = kind === 'daily' && !getDailyHist()[m.date];
    const rec = recordGolf(totals[me], kind, m.date, parTotal);
    const diff = signed(totals[me] - parTotal);
    const list = [rec.newBest ? pill(t('Nouveau record'), 'now')
      : pill(kind === 'daily' ? t('Meilleur du jour : {n}', { n: rec.best }) : rec.best ? `${t('Record')} ${signed(rec.best)}` : t('Record : le par'))];
    let share;
    if (kind === 'daily') {
      const streak = recordDailyRun(m.date, totals[me], parTotal, holes.map((h) => h.strokes[me] - h.par), holes.map((h) => h.strokes[me]));
      list.push(pill(t(streak.current > 1 ? 'Série de {n} jours' : 'Série de {n} jour', { n: streak.current }), streak.current > 1 ? 'now' : '', 'flame'));
      // grille à partager : un carré par trou
      const sq = (d, s) => (s === 1 ? '🎯' : d <= -2 ? '🟪' : d === -1 ? '🟩' : d === 0 ? '🟨' : d === 1 ? '🟧' : '🟥');
      share = t('⛳ Sky Soccer Showdown — Parcours du jour {date}\n{grid} {n} coups ({d}) · Série {s} 🔥\nBattez-moi ! {url}', {
        date: m.date, grid: holes.map((h) => sq(h.strokes[me] - h.par, h.strokes[me])).join(''), n: totals[me], d: diff, s: streak.current, url: shareUrl,
      });
    } else {
      share = t('⛳ Sky Soccer Showdown — Parcours {h} trous bouclé en {n} coups ({d}) avec {nat} ! {url}', {
        h: holes.length, n: totals[me], d: diff, nat: team(nations[me]), url: shareUrl,
      });
    }
    openEnd({
      kicker: t(kind === 'daily' ? 'Parcours du jour' : kind === 'p9' ? 'Parcours 9 trous' : 'Parcours 3 trous'),
      title: verdict.title,
      body: table + facts(list),
      gains: [gain(t('Trous joués'), holes.length * 12), gain(t('Sous le par'), Math.max(0, parTotal - totals[me]) * 15),
        gain(t(verdict.tie ? 'Égalité' : 'Victoire'), verdict.tie ? 25 : verdict.cls === 'win' ? 50 : 0), gain(t('Parcours du jour'), firstToday ? 50 : 0)],
      share,
    });
  },
};

export function initUI(handlers) {
  H = handlers;
  const p = loadPrefs();
  Object.assign(sel, { diff: p.difficulty, mode: modeOf(p.mode).id });
  // première visite : l'équipe du pays de la langue, sinon l'Allemagne
  const home = { fr: 3, it: 1, es: 2, en: 5, pt: 7, de: 0 }[(navigator.language || '').slice(0, 2).toLowerCase()] ?? 3;
  sel.team = p.team ?? home;
  sel.team2 = p.team2 ?? (sel.team + 1) % NATIONS.length;

  const on = (id, fn) => $(id).addEventListener('click', fn);
  on('prev-team', () => ui.nextTeam(-1));
  on('next-team', () => ui.nextTeam(1));
  on('team-btn', openTeams);
  on('mode-btn', openModes);
  on('level-btn', () => openTab('locker'));
  on('daily-btn', () => pickMode('daily'));
  on('play-btn', () => H.onPlay({ ...sel }));
  on('replay-btn', () => H.onReplay());
  on('menu-btn', () => H.onMenu());
  on('help-btn', () => ui.show('help-screen'));
  all('#nav button').forEach((b) => b.addEventListener('click', () => { if (b.dataset.tab !== tab) openTab(b.dataset.tab); }));
  all('#locker-tabs button').forEach((b) => b.addEventListener('click', () => openLocker(b.dataset.kind)));
  $('modes').addEventListener('click', (e) => {
    const b = e.target.closest('.mode');
    if (!b) return;
    pickMode(b.dataset.mode);
    ui.hide('modes-screen');
  });
  all('#diffs button').forEach((b) => b.addEventListener('click', () => {
    sel.diff = b.dataset.diff;
    savePrefs({ difficulty: sel.diff });
    all('#diffs button').forEach((x) => x.classList.toggle('is-active', x === b));
    refreshHome();
  }));
  all('#who button').forEach((b) => b.addEventListener('click', () => {
    sel.who = +b.dataset.who;
    openTeams();
    H.onTeam?.(sel.who ? sel.team2 : sel.team, false);
  }));
  $('teams').addEventListener('click', (e) => {
    const b = e.target.closest('.team');
    if (!b) return;
    setTeam(+b.dataset.team);
    all('.team').forEach((x) => x.classList.toggle('is-active', x === b));
  });
  // une feuille se ferme par sa croix ou en touchant à côté
  all('.sheet-screen').forEach((s) => {
    const shut = () => {
      ui.hide(s.id);
      if (s.id === 'teams-screen' && sel.who) { sel.who = 0; H.onTeam?.(sel.team, false); }
    };
    s.addEventListener('click', (e) => { if (e.target === s) shut(); });
    all('[data-close]', s).forEach((b) => b.addEventListener('click', shut));
  });
  all('#club button').forEach((b) => b.addEventListener('click', () => {
    ui.syncClub(b.dataset.club);
    H.onClub?.(b.dataset.club);
  }));
  // partage natif si possible, sinon copie
  on('share-btn', async () => {
    const text = ui.shareText || `⚽ Sky Soccer Showdown ${shareUrl}`;
    try {
      if (await nativeShare(text)) return;
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        ui.flash(t('Score copié'), 'small', 1.6, 'check');
      }
    } catch { /* partage annulé */ }
  });
  refreshHome();
  H.onTeam?.(sel.team, false);
  // dès qu'un panneau change de taille, la vedette se recadre
  const watch = new ResizeObserver(() => H.onStage?.());
  all('#logo, .home-nation, .home-fort, .sheet, .end-card, .end-fort').forEach((el) => watch.observe(el));
}
