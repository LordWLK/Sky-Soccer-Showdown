// Le son du jeu : mixage, tribunes, musique, vibrations. Les timbres viennent
// de synth.js, calculés en tâche de fond : aucun fichier audio.
import { nativeVibrate } from './native.js';

let ctx = null;
let bus = null;     // entrées du mixage, voir mixer()
let volume = 1;     // réglages du joueur
let haptics = true;
let musicOn = true;
const sounds = {};  // nom → AudioBuffer, au fur et à mesure du calcul

// ---------------------------------------------------------------- timbres ---

let reverb = null; // l'écho attend de connaître la cadence de la carte son
function store({ name, chans, sr }) {
  if (name === 'space') { reverb = chans; openSpace(); return; }
  const b = new AudioBuffer({ length: chans[0].length, numberOfChannels: chans.length, sampleRate: sr });
  chans.forEach((c, i) => b.copyToChannel(c, i));
  sounds[name] = b;
  startBeds();
}

// tout se calcule dans un fil séparé ; à défaut, ici, un son à la fois
let preparing = false;
function prepare() {
  if (preparing) return;
  preparing = true;
  let worker = null;
  let guard = 0;
  let here = async () => {
    here = () => {};
    clearTimeout(guard);
    worker?.terminate();
    const { RECIPES, render } = await import('./synth.js');
    for (const name of Object.keys(RECIPES)) {
      if (sounds[name] || (name === 'space' && reverb)) continue;
      await new Promise((ok) => { setTimeout(ok, 40); });
      store(render(name));
    }
  };
  try {
    worker = new Worker(new URL('./synth.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { clearTimeout(guard); store(e.data); };
    worker.onerror = () => here();
    guard = setTimeout(() => here(), 6000); // jamais de nouvelles : on s'en charge
  } catch { here(); }
}

// ----------------------------------------------------------------- mixage ---

const gain = (value, to) => {
  const g = ctx.createGain();
  g.gain.value = value;
  g.connect(to);
  return g;
};
const loudness = () => volume ** 1.5; // l'oreille n'est pas linéaire

function mixer() {
  const out = gain(loudness(), ctx.destination);
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -14;
  limit.knee.value = 10;
  limit.ratio.value = 7;
  limit.attack.value = 0.003;
  limit.release.value = 0.17;
  limit.connect(out);
  // la « couverture » étouffe la ville quand on se concentre
  const blanket = ctx.createBiquadFilter();
  blanket.type = 'lowpass';
  blanket.frequency.value = 18000;
  blanket.Q.value = 0.4;
  blanket.connect(limit);
  const space = ctx.createConvolver();
  space.connect(gain(0.9, limit));
  const duck = gain(1, blanket);
  bus = {
    out, blanket, space, duck,
    sfx: gain(1, limit),
    echo: gain(1, space),
    stands: gain(1, blanket),
    air: gain(1, limit),
    music: gain(musicOn ? 1 : 0, duck),
  };
  for (const bed of Object.values(beds)) bed.gain = gain(bed.level, bus[bed.to]);
}
function openSpace() {
  if (!ctx || !reverb || bus.space.buffer) return;
  const b = ctx.createBuffer(reverb.length, reverb[0].length, ctx.sampleRate);
  reverb.forEach((c, i) => b.copyToChannel(c, i));
  bus.space.buffer = b;
}

function ensure() {
  prepare();
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    mixer();
    openSpace();
    startBeds();
    setInterval(pump, 120);
  }
  wake();
}
// « interrupted » : état propre à iOS après un appel ou un verrouillage
function wake() {
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => { /* au prochain geste */ });
}

// joue un timbre. at : instant (0 = maintenant) ; pan : −1 à gauche, 1 à
// droite ; echo : part envoyée à la ville ; dur : note coupée après ce temps
function play(name, { vol = 1, rate = 1, pan = 0, at = 0, echo = 0, dur = 0, to = 'sfx' } = {}) {
  const buffer = sounds[name];
  if (!ctx || !buffer || ctx.state !== 'running') return;
  const t = Math.max(at, ctx.currentTime);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = vol;
  if (dur) {
    g.gain.setValueAtTime(vol, t);
    g.gain.setValueAtTime(vol, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.09);
  }
  src.connect(g);
  let end = g;
  if (pan) {
    end = ctx.createStereoPanner();
    end.pan.value = pan;
    g.connect(end);
  }
  end.connect(bus[to]);
  if (echo) {
    const send = ctx.createGain();
    send.gain.value = echo;
    end.connect(send).connect(bus.echo);
  }
  src.start(t);
  if (dur) src.stop(t + dur + 0.1);
}
const soon = (delay) => (ctx ? ctx.currentTime + delay : 0);
const vary = (amount) => 1 + (Math.random() * 2 - 1) * amount;
// une note jouée par un instrument dont l'enregistrement vaut `base` (midi)
const BASE = { pluck: 72, mallet: 72, bell: 84, brass: 60, pad: 60, bass: 36 };
const note = (name, midi, o) => play(name, { ...o, rate: 2 ** ((midi - BASE[name]) / 12) });

// ------------------------------------------------- tribunes, vent et pluie ---

const beds = {
  crowd: { to: 'stands', level: 0, speed: 0.9 },
  wind: { to: 'air', level: 0, speed: 0.5 },
  rain: { to: 'air', level: 0, speed: 0.8 },
};
function startBeds() {
  if (!ctx) return;
  for (const [name, bed] of Object.entries(beds)) {
    if (bed.src || !sounds[name]) continue;
    bed.src = ctx.createBufferSource();
    bed.src.buffer = sounds[name];
    bed.src.loop = true;
    bed.src.connect(bed.gain);
    bed.src.start(0, Math.random() * 6);
  }
}
// appelé à chaque image : on n'écrit que si la valeur change vraiment
function setBed(name, level) {
  const bed = beds[name];
  if (level === bed.level || (level && Math.abs(level - bed.level) < 0.008)) return;
  bed.level = level;
  bed.gain?.gain.setTargetAtTime(level, ctx.currentTime, bed.speed);
}

// ---------------------------------------------------------------- musique ---
// Seize mesures jouées en direct. Les couches entrent et sortent selon le
// moment du match : l'accueil a une mélodie, la visée presque rien, la
// dernière manche un ostinato et des tribunes qui chantent.

const STEP = 60 / 100 / 4; // double croche ; même tempo que le chant (synth.js)
const CHORDS = {
  Am: { root: 45, pad: [57, 60, 64, 71], arp: [57, 64, 67, 71, 72, 76] },
  F: { root: 41, pad: [57, 60, 64, 67], arp: [53, 60, 64, 67, 69, 72] },
  C: { root: 48, pad: [55, 60, 62, 64], arp: [60, 64, 67, 72, 74, 76] },
  G: { root: 43, pad: [55, 59, 62, 64], arp: [55, 62, 64, 67, 71, 74] },
  Dm: { root: 38, pad: [57, 60, 64, 65], arp: [57, 62, 65, 69, 72, 76] },
  Em: { root: 40, pad: [55, 59, 62, 64], arp: [59, 64, 67, 71, 74, 76] },
};
const SONG = ['Am', 'F', 'C', 'G', 'Am', 'F', 'Dm', 'G', 'F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C'];
const TENSE = ['Am', 'Am', 'F', 'F', 'Dm', 'Dm', 'Em', 'Em'];
// arpèges : [pas, degré de l'accord]
const ARPS = [
  [[0, 0], [2, 2], [4, 3], [6, 1], [8, 4], [10, 3], [12, 2], [14, 1]],
  [[0, 0], [3, 2], [6, 4], [8, 3], [11, 1], [13, 2]],
  [[0, 0], [2, 2], [3, 3], [5, 4], [7, 3], [9, 5], [11, 3], [13, 2], [15, 1]],
];
// mélodie : mesure → [pas, note]
const LEAD = {
  0: [[0, 76], [3, 79], [6, 81], [10, 79], [13, 76]],
  1: [[0, 76], [4, 74], [6, 72], [10, 69]],
  2: [[0, 72], [3, 74], [6, 76], [10, 79], [14, 76]],
  3: [[0, 74], [6, 71], [10, 74]],
  8: [[0, 81], [3, 79], [6, 76], [10, 72], [14, 74]],
  9: [[0, 74], [6, 76], [10, 79]],
  10: [[0, 79], [3, 76], [6, 74], [10, 71]],
  11: [[0, 72], [4, 74], [6, 76], [10, 81]],
};
const SPARKLE = { 5: [[8, 88]], 7: [[0, 86]], 13: [[0, 91], [6, 88]], 15: [[0, 84], [3, 88], [6, 91]] };
// « tam, tam, tam-tam-tam, tam-tam-tam-tam, tam-tam » des supporters
const FANS = [0, 4, 8, 10, 12, 16, 18, 20, 22, 26, 28];

// niveau de chaque couche selon le moment
const MOODS = {
  menu: { level: 0.44, pad: 0.5, arp: 0.5, bass: 0.6, lead: 0.55, drum: 0.42, rim: 0.2, shaker: 0.3 },
  golf: { level: 0.24, pad: 0.6, arp: 0.42, bass: 0.4, lead: 0.3 },
  play: { level: 0.19, pad: 0.5, arp: 0.2, bass: 0.55, drum: 0.32, rim: 0.16, shaker: 0.22 },
  tense: { level: 0.27, pad: 0.42, bass: 0.7, ost: 0.34, drum: 0.62, rim: 0.22, shaker: 0.2, hat: 0.24, fans: 0.5, sing: 0.34, song: TENSE },
  party: { level: 0.42, pad: 0.5, arp: 0.4, bass: 0.65, lead: 0.5, drum: 0.62, rim: 0.28, shaker: 0.3, hat: 0.22, fans: 0.6, sing: 0.5 },
};
const seq = { n: 0, next: 0, mood: 'menu', want: 'menu' };

function playStep(n, t) {
  const s = n % 16;
  const bar = Math.floor(n / 16);
  if (s % 8 === 0) seq.mood = seq.want; // on change de couches sur le temps
  const m = MOODS[seq.mood];
  // les tribunes tapent et chantent même musique coupée
  if (m.fans && bar % 8 >= 6 && FANS.includes(n % 32)) {
    const o = { to: 'stands', echo: 0.12 * m.fans, at: t + Math.random() * 0.012 };
    play('tom', { ...o, vol: 0.5 * m.fans, pan: -0.3 });
    play('hands', { ...o, vol: 0.55 * m.fans, rate: vary(0.05), pan: 0.2 });
  }
  if (m.sing && bar % 8 === 0 && s === 0) play('sing', { to: 'stands', vol: m.sing, echo: 0.2 * m.sing, at: t });
  if (!musicOn) return;

  const song = m.song || SONG;
  const at = bar % song.length;
  const chord = CHORDS[song[at]];
  const turn = Math.floor(bar / 16) % 2; // un tour sur deux, on varie
  const swing = t + (s % 2 ? STEP * 0.14 : 0);
  const beat = s % 4 === 0;
  const add = (name, midi, vol, o) => note(name, midi, { vol: vol * m.level * vary(0.08), at: swing, to: 'music', ...o });
  const hit = (name, vol, o) => play(name, { vol: vol * m.level * vary(0.12), at: swing, to: 'music', ...o });

  if (m.pad && s === 0) chord.pad.forEach((p, i) => add('pad', p, m.pad * 0.3, { pan: (i - 1.5) * 0.3 }));
  if (m.bass) {
    if (s === 0) add('bass', chord.root, m.bass * 0.8, { dur: STEP * 4.5 });
    else if (s === 6) add('bass', chord.root, m.bass * 0.55, { dur: STEP * 1.6 });
    else if (s === 10) add('bass', chord.root + (turn ? 7 : 12), m.bass * 0.55, { dur: STEP * 2.6 });
    else if (s === 14 && seq.mood !== 'golf') add('bass', chord.root + 7, m.bass * 0.4, { dur: STEP * 1.4 });
  }
  if (m.arp) {
    for (const [k, i] of ARPS[(at + turn) % ARPS.length]) {
      if (k === s) add('pluck', chord.arp[i], m.arp * (beat ? 0.55 : 0.4), { pan: i % 2 ? 0.35 : -0.35, echo: 0.1 * m.arp });
    }
  }
  if (m.ost && s % 2 === 0) { // ostinato de marimba, qui serre
    const deg = [0, 2, 1, 2, 3, 2, 1, 2][s / 2];
    add('mallet', chord.arp[deg], m.ost * (beat ? 0.7 : 0.46), { pan: s % 4 ? 0.25 : -0.25 });
  }
  if (m.lead) {
    for (const [k, p] of LEAD[at] || []) {
      if (k !== s) continue;
      const voice = turn ? 'bell' : 'mallet';
      const v = m.lead * (turn ? 0.34 : 0.55);
      add(voice, p, v, { echo: 0.16 * m.lead, pan: -0.12 });
      add(voice, p, v * 0.3, { at: swing + STEP * 3, pan: 0.5 }); // réponse, de l'autre côté
      add(voice, p, v * 0.13, { at: swing + STEP * 6, pan: -0.5 });
    }
    for (const [k, p] of SPARKLE[at] || []) if (k === s) add('bell', p, m.lead * 0.22, { echo: 0.2 * m.lead, pan: 0.3 });
  }
  if (m.drum) {
    if (s === 0 || s === 10) hit('drum', m.drum * 0.9);
    else if (s === 7) hit('drum', m.drum * 0.4);
  }
  if (m.rim && (s === 4 || s === 12)) hit('rim', m.rim, { pan: 0.2, echo: 0.1 * m.rim });
  if (m.shaker && s % 2 === 0) hit('shaker', m.shaker * (s % 4 === 2 ? 0.8 : 0.4), { pan: -0.3 });
  if (m.hat) hit('hat', m.hat * (s % 4 === 2 ? 0.7 : 0.3), { pan: 0.35 });
}

// planification par anticipation : la grille tient même si l'image saccade
function pump() {
  if (!ctx || ctx.state !== 'running' || !sounds.pluck) return;
  const now = ctx.currentTime;
  if (!seq.next) seq.next = now + 0.08;
  if (seq.next < now) { // retour de pause : on reprend sur la grille, sans rafale
    const late = Math.ceil((now + 0.06 - seq.next) / STEP);
    seq.n += late;
    seq.next += late * STEP;
  }
  while (seq.next < now + 0.5) {
    playStep(seq.n, seq.next);
    seq.n += 1;
    seq.next += STEP;
  }
}
// la musique s'efface derrière un moment fort, puis revient
function duck(depth, hold) {
  if (!ctx) return;
  const g = bus.duck.gain;
  const now = ctx.currentTime;
  g.cancelScheduledValues(now);
  g.setTargetAtTime(depth, now, 0.04);
  g.setTargetAtTime(1, now + hold, 0.55);
}
// jingle : [retard, note, volume, coupure]
const jingle = (name, notes, o = {}) => notes.forEach(([d, p, v = 1, dur = 0]) => note(name, p, { ...o, at: soon(d), vol: v * (o.vol || 1), dur }));

// ------------------------------------------------------------- vibrations ---

function vibrate(pattern) {
  if (!haptics) return;
  if (nativeVibrate(pattern)) return;
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch { /* non supporté */ }
}

// ------------------------------------------------------------------- jeu ----

let focus = 0;
let lastRoar = 0;

export const audio = {
  prepare,
  // au premier geste (règle des navigateurs) ; sans effet ensuite
  unlock: ensure,
  // app en arrière-plan : tout se tait, puis reprend au retour
  suspend() { ctx?.suspend(); },
  resume: wake,

  // réglages, conservés par l'appelant
  setVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    bus?.out.gain.setTargetAtTime(loudness(), ctx.currentTime, 0.02);
  },
  setHaptics(on) { haptics = !!on; },
  setMusic(on) {
    musicOn = !!on;
    bus?.music.gain.setTargetAtTime(musicOn ? 1 : 0, ctx.currentTime, 0.12);
  },

  // moment du match : menu, golf, play, tense ou party
  setMood(mood) { seq.want = mood; },
  // concentration (0 à 1) : la ville et la musique s'étouffent
  setFocus(k) {
    if (k === focus || (k && Math.abs(k - focus) < 0.04)) return;
    focus = k;
    bus?.blanket.frequency.setTargetAtTime(18000 * (620 / 18000) ** k, ctx.currentTime, k ? 0.12 : 0.05);
  },
  // un fond d'air permanent : on est sur les toits
  setWind(force) { setBed('wind', 0.025 + Math.min(0.13, Math.abs(force) * 0.07)); },
  setCrowd(level) { setBed('crowd', Math.min(1, Math.max(0, level)) * 0.55); },
  setRain(level) { setBed('rain', Math.min(0.4, Math.max(0, level))); },

  // interface
  click() { play('click', { vol: 0.34, rate: vary(0.03) }); },
  tick() { play('tick', { vol: 0.3 }); vibrate(8); },
  whistle() { play('whistle', { vol: 0.3, rate: vary(0.01), echo: 0.16 }); },

  // frappe : le corps du ballon, le claquement, puis l'air si elle est forte
  kick(p = 0.6, mine = true, pan = 0) {
    const v = mine ? 1 : 0.34;
    play('kickBody', { vol: v * (0.55 + p * 0.45), rate: 1.1 - p * 0.2 + Math.random() * 0.04, pan, echo: v * 0.08 });
    play('kickSnap', { vol: v * (0.2 + p * 0.55), rate: 0.86 + p * 0.3 + Math.random() * 0.06, pan, echo: v * 0.12 });
    if (!mine) return;
    if (p > 0.5) play('whoosh', { vol: (p - 0.4) * 0.6, rate: 0.8 + p * 0.35, at: soon(0.03) });
    vibrate(Math.round(10 + p * 16));
  },
  bounce(v = 1, pan = 0) { play('bounce', { vol: 0.2 + Math.min(1, v) * 0.5, rate: vary(0.06), pan, echo: 0.1 }); },
  net() { play('net', { vol: 0.5, rate: vary(0.06), echo: 0.1 }); },
  // but du joueur : carillon par-dessus la clameur ; `top` : en pleine lucarne
  goal(mine, top = false) {
    if (!mine) { play('cheer2', { vol: 0.16, rate: 0.94, dur: 0.9, to: 'stands' }); return; }
    duck(0.2, top ? 1.9 : 1.3);
    const run = [[0, 84], [0.07, 88], [0.14, 91], [0.21, 96]];
    if (top) run.push([0.3, 100, 0.8], [0.39, 103, 0.7]);
    jingle('bell', run, { vol: 0.2, echo: 0.12 });
    jingle('mallet', run.map(([d, m]) => [d, m - 12]), { vol: 0.34 });
    play('drum', { vol: 0.6 });
    play('swell', { vol: top ? 0.4 : 0.26, echo: 0.1 });
    if (top) jingle('brass', [[0.21, 60, 1, 0.5], [0.21, 64, 1, 0.5], [0.21, 67, 1, 0.5]], { vol: 0.13, echo: 0.12 });
    vibrate([25, 40, 70]);
  },
  // clameur des tribunes, de 0 (murmure) à 1 (stade debout)
  cheer(x = 1) {
    lastRoar ^= 1;
    play(lastRoar ? 'cheer1' : 'cheer2', { vol: 0.12 + x * 0.5, rate: vary(0.04), to: 'stands', echo: x * 0.12, dur: x < 0.6 ? 1.1 : 0 });
  },
  ohh() { play('ohh', { vol: 0.5, rate: vary(0.03), to: 'stands', echo: 0.12 }); },
  // tir manqué : deux notes sourdes qui descendent
  miss() { jingle('mallet', [[0, 60], [0.11, 55, 0.8]], { vol: 0.34, echo: 0.06 }); vibrate(18); },
  save() { play('save', { vol: 0.8, rate: vary(0.05), echo: 0.14 }); vibrate(35); },
  post() { play('post', { vol: 0.85, rate: vary(0.03), echo: 0.3 }); vibrate(30); },
  ping() { play('cable', { vol: 0.7, rate: vary(0.05), echo: 0.22 }); vibrate(20); },
  thump() { play('thump', { vol: 0.75, rate: vary(0.05), echo: 0.14 }); vibrate(25); },
  boing() { play('boing', { vol: 0.62, rate: vary(0.03), echo: 0.14 }); vibrate(15); },
  crack(pan = 0) { play('crack', { vol: 0.7, rate: vary(0.05), pan, echo: 0.12 }); vibrate(45); },
  fall(pan = 0) { play('fall', { vol: 0.4, pan, echo: 0.2, at: soon(0.12) }); vibrate(90); },
  boom(big) { play('boom', { vol: big ? 0.5 : 0.3, rate: 0.8 + Math.random() * 0.3, pan: Math.random() - 0.5, at: soon(0.1), echo: 0.26, to: 'stands' }); },

  // petites réussites, niveau gagné, issue du match
  bonus() { jingle('bell', [[0, 88], [0.08, 91], [0.16, 96]], { vol: 0.2, echo: 0.12 }); jingle('mallet', [[0, 76], [0.08, 79], [0.16, 84]], { vol: 0.32 }); },
  levelUp() {
    duck(0.25, 1.6);
    jingle('pluck', [[0, 72], [0.06, 74], [0.12, 76], [0.18, 79], [0.24, 81], [0.3, 84]], { vol: 0.4 });
    jingle('bell', [[0.38, 84], [0.38, 88], [0.38, 91], [0.52, 96, 0.8]], { vol: 0.2, echo: 0.16 });
    play('swell', { vol: 0.3, at: soon(0.36) });
    vibrate([20, 40, 20, 40, 60]);
  },
  // fanfare ; courte pour un trou réussi
  win(short = false) {
    duck(0, short ? 1.4 : 3.2);
    const k = 0.13;
    const chords = [[0, 0.09, 60, 64, 67], [k, 0.09, 60, 64, 67], [2 * k, 0.09, 60, 64, 67], [3 * k, short ? 0.9 : 0.42, 64, 67, 72]];
    if (!short) chords.push([7 * k, 0.24, 65, 69, 72], [9 * k, 0.24, 67, 71, 74], [11 * k, 1.5, 67, 72, 76]);
    for (const [d, dur, ...tones] of chords) {
      jingle('brass', tones.map((m, i) => [d, m, i === 2 ? 1 : 0.75, dur]), { vol: 0.24, echo: 0.1 });
      jingle('bass', [[d, tones[0] - 24, 1, dur]], { vol: 0.4 });
      play('drum', { vol: 0.5, at: soon(d) });
    }
    const last = chords[chords.length - 1][0];
    play('swell', { vol: 0.5, at: soon(last), echo: 0.14 });
    jingle('bell', [[last, 84], [last + 0.1, 88], [last + 0.2, 91], [last + 0.3, 96]], { vol: 0.17, echo: 0.14 });
  },
  // défaite : on redescend doucement, sans moquerie
  lose() {
    duck(0, 2.4);
    jingle('mallet', [[0, 79], [0.24, 76], [0.48, 74], [0.78, 72], [1.2, 67]], { vol: 0.36, echo: 0.12 });
    jingle('pad', [[0.02, 53, 1], [0.02, 60, 1], [0.02, 64, 0.8]], { vol: 0.13 });
    jingle('bass', [[0, 41], [0.78, 36]], { vol: 0.28 });
  },
};
