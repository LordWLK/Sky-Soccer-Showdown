// Refait les images des fiches App Store et Google Play : un robot joue de
// vraies parties, on photographie les bons moments, puis on met en page.
//   node store/fiches.mjs                       toutes les images
//   node store/fiches.mjs android fr 2-but      une seule
//   node store/fiches.mjs --mise-en-page        titres et mise en page, sans rejouer
// Le hasard change à chaque version du jeu : toujours regarder le résultat, et
// changer les graines d'une scène si le moment est mal choisi.
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, FORMATS, ouvrir } from '../tests/banc.mjs';
import { EQUIPE, lancer, viser } from '../tests/jeu.mjs';

const ICI = dirname(fileURLToPath(import.meta.url));
const VUES = join(tmpdir(), 'sky-soccer-vues');
const args = process.argv.slice(2);
const choix = (liste) => { const g = liste.filter((x) => args.includes(x)); return g.length ? g : liste; };

const TITRES = {
  '1-visee': { fr: 'Visez<br>l’autre toit', en: 'Aim for<br>the next roof' },
  '2-but': { fr: 'Et la tribune<br>s’enflamme', en: 'And the crowd<br>goes wild' },
  '3-parcours': { fr: 'De toit en toit,<br>jusqu’à la cage', en: 'Roof to roof,<br>up to the goal' },
  '4-tournoi': { fr: 'Trois matchs,<br>un trophée', en: 'Three matches,<br>one trophy' },
  '5-vestiaire': { fr: '12 ballons<br>à collectionner', en: '12 balls<br>to collect' },
  '6-nuit': { fr: 'Le vent se lève,<br>la nuit tombe', en: 'The wind rises,<br>night falls' },
  '7-a-deux': { fr: 'À deux sur<br>un téléphone', en: 'Two players,<br>one phone' },
  '8-defis': { fr: '20 défis,<br>60 étoiles', en: '20 trick shots,<br>60 stars' },
};

// la toile, le titre et la carte de chaque taille, en points (rendus ×3)
const PAGES = [
  { dossier: 'ios/1206x2622', jeu: 'ios', w: 402, h: 874, x: 36, y: 50, corps: 45, carte: { y: 168, w: 330, h: 670, r: 34 } },
  { dossier: 'ios/1320x2868', jeu: 'ios', w: 440, h: 956, x: 39.4, y: 54.7, corps: 49.3, carte: { y: 184, w: 361.2, h: 733.4, r: 37 } },
  { dossier: 'android', jeu: 'android', w: 360, h: 640, x: 39, y: 27, corps: 38, carte: { y: 120, w: 282, h: 499, r: 28 } },
];
FORMATS['fiche-ios'] = { viewport: { width: 390, height: 792 }, isMobile: true, hasTouch: true };
FORMATS['fiche-android'] = { viewport: { width: 390, height: 690 }, isMobile: true, hasTouch: true };
FORMATS.banniere = { viewport: { width: 660, height: 500 }, isMobile: true, hasTouch: true };

/* ------------------------------------------------------------ les scènes */

const pause = (b, ms) => b.page.waitForTimeout(ms);
const clic = (b, s) => b.page.evaluate((q) => document.querySelector(q).click(), s);
const manche = (b) => b.page.evaluate(() => window.__game.debug.round);
const aVous = (b) => b.jusqua((s) => s.game.debug.state === 'aim' || s.ui.live('end-screen'), 60);
const marquer = async (b, ou) => { await viser(b, { tenir: 0.25, duree: 0.1, ...ou }); await b.avancer(0.45); await aVous(b); };
const duel = async (b, equipe) => { await lancer(b, 'duel', { equipe }); await aVous(b); await pause(b, 400); };
const DEJA_VUS = ['retro', 'street', 'ocean', 'damier', 'plage', 'lune', 'lave', 'galaxie'].map((x) => `ball:${x}`)
  .concat(['or', 'neon', 'glace', 'pixel', 'arc'].map((x) => `trail:${x}`));

// `jouer` amène la partie au bon moment ; false : la graine suivante est essayée
const SCENES = {
  '1-visee': { graines: [12], async jouer(b, equipe) {
    await duel(b, equipe); await marquer(b); await marquer(b);
    await viser(b, { tenir: 0.6, lacher: false });
  } },
  '2-but': { graines: [40, 37, 36], async jouer(b, equipe) {
    await duel(b, equipe); await marquer(b); await marquer(b);
    await viser(b, { ex: 0.2, ey: 0.25, tenir: 0.3 });
    const but = await b.jusqua((s) => s.game.debug.streak >= 3, 4);
    await b.avancer(0.34);
    return but;
  } },
  '3-parcours': { graines: [8], equipe: EQUIPE.bresil, async jouer(b, equipe) {
    await lancer(b, 'golf', { graine: 17, equipe });
    await b.jusqua((s) => s.game.debug.state === 'g_aim', 40); await b.avancer(0.8);
    await viser(b); await b.avancer(0.38); // juste après la frappe, le joueur encore à l'image
  } },
  // la première coupe gagnée par beau temps
  '4-tournoi': { graines: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14], async jouer(b, equipe) {
    await lancer(b, 'tourney', { equipe });
    for (let i = 0; i < 60; i++) {
      await b.jusqua((s) => ['aim', 'podium'].includes(s.game.debug.state) || s.ui.live('end-screen'), 60);
      const e = await b.page.evaluate(() => ({ etat: window.__game.debug.state, fin: window.__ui.live('end-screen'), suite: window.__game.hasTournamentNext() }));
      if (e.etat === 'podium') { await b.avancer(1.2); return b.page.evaluate(() => window.__game.debug.weather === 'clear'); }
      if (e.fin && !e.suite) return false;
      if (e.fin) await b.page.evaluate(() => { window.__ui.hide('end-screen', true); window.__game.tournamentNext(); });
      else { await viser(b, { ex: i % 2 ? 1.72 : -1.72, ey: 0.62, tenir: 0.2, duree: 0.05 }); await b.avancer(0.3); }
    }
    return false;
  } },
  '5-vestiaire': { graines: [5], sauvegarde: { xp: 6000, gearBall: 'lave', seenItems: DEJA_VUS }, async jouer(b) {
    await b.avancer(1.2); await clic(b, '[data-tab=locker]'); await pause(b, 900); await b.avancer(1);
  } },
  // dernière manche sous les projecteurs, tir cadré
  '6-nuit': { graines: [13, 3, 17, 2, 11, 5, 7, 9, 19, 23, 29, 31, 37, 41, 43], equipe: EQUIPE.argentine, sauvegarde: { duelWins: 0, duelGames: 0 }, async jouer(b, equipe) {
    await duel(b, equipe);
    for (let i = 0; i < 7; i++) await marquer(b, { ex: i > 3 ? 1.5 : 0, ey: i > 3 ? 0.4 : 0, tenir: 0.2 });
    if (await manche(b) !== 8 || await b.page.evaluate(() => window.__game.debug.state) !== 'aim') return false;
    return (await viser(b, { ey: 0.2, lacher: false })).cadre;
  } },
  '7-a-deux': { graines: [5], async jouer(b, equipe) {
    await lancer(b, 'duel2', { equipe, equipe2: EQUIPE.bresil }); await aVous(b); await pause(b, 300);
    for (let i = 0; i < 12 && await manche(b) < 3; i++) await marquer(b, { tenir: 0.2 });
    await b.avancer(0.35); await viser(b, { tenir: 0.35, lacher: false });
  } },
  '8-defis': { graines: [5], sauvegarde: { seenItems: DEJA_VUS, challenges: { 0: 3, 1: 3, 2: 2, 3: 3, 4: 1, 5: 3, 6: 2, 7: 3, 8: 2, 9: 3, 10: 1, 11: 2 } }, async jouer(b) {
    await b.avancer(1.2); await b.page.evaluate(() => window.__ui.pickMode('defis')); await clic(b, '#play-btn'); await pause(b, 600); await b.avancer(0.6);
  } },
};

async function photographier(jeu, langue, nom) {
  const scene = SCENES[nom];
  const equipe = scene.equipe ?? (langue === 'fr' ? EQUIPE.france : EQUIPE.angleterre);
  for (const graine of scene.graines) {
    const b = await ouvrir({
      format: `fiche-${jeu}`, langue: langue === 'fr' ? 'fr-FR' : 'en-US', graine, echelle: 3, encoche: false, sortie: join(VUES, jeu, langue),
      sauvegarde: { tutorialSeen: true, tips: { wind: 9, golf: 9, curl: 9, pad: 9 }, xp: 2150, duelWins: 6, duelGames: 11, team: equipe, ...scene.sauvegarde },
    });
    const bon = await scene.jouer(b, equipe) !== false;
    if (bon) { await pause(b, 400); await b.photo(nom); }
    if (b.erreurs.length) console.log(jeu, langue, nom, 'ERREURS', b.erreurs.slice(0, 3));
    await b.fermer();
    if (bon) { console.log(`${jeu} ${langue} ${nom} (graine ${graine})`); return; }
  }
  throw new Error(`${jeu} ${langue} ${nom} : aucune graine ne convient`);
}

/* ------------------------------------------------------------ la mise en page */

const uri = async (f, type) => `data:${type};base64,${(await readFile(f)).toString('base64')}`;

async function composer(nav, html, { w, h, echelle, sortie }) {
  const ctx = await nav.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: echelle });
  const page = await ctx.newPage();
  await page.setContent(`<style>
    @font-face { font-family: Fredoka; src: url(${await uri(join(ICI, '../vendor/fonts/fredoka-latin.woff2'), 'font/woff2')}) format('woff2'); font-weight: 300 700; }
    * { margin: 0; box-sizing: border-box; } body { position: relative; overflow: hidden; width: ${w}px; height: ${h}px; font-family: Fredoka; } body > * { position: absolute; }
  </style>${html}`);
  await page.evaluate(() => document.fonts.ready.then(() => Promise.all([...document.images].map((i) => i.decode()))));
  await mkdir(dirname(sortie), { recursive: true });
  await page.screenshot({ path: sortie, type: 'jpeg', quality: 93 }); // sans transparence, comme demandé par les boutiques
  await ctx.close();
}

async function fiche(nav, p, langue, nom) {
  const c = p.corps;
  const fort = nom.startsWith('1'); // la première image est le bloc sombre de la série
  await composer(nav, `<body style="background:${fort ? '#14204A' : '#F4F5FA'}">
    <div style="left:${p.x}px;top:${p.y}px;display:flex;gap:${c * 0.3}px">
      <i style="flex:none;width:${c * 0.21}px;height:${c * 0.68}px;margin:${c * 0.2}px 0 0 ${c * 0.12}px;border-radius:99px;background:#FFC93D;transform:rotate(28deg);box-shadow:${fort ? '0 0 16px #FFC93D80' : '0 0 0 1px #14204A40'}"></i>
      <h1 style="font-weight:300;font-size:${c}px;line-height:1.08;letter-spacing:-.02em;color:${fort ? '#fff' : '#14204A'}">${TITRES[nom][langue]}</h1>
    </div>
    <img src="${await uri(join(VUES, p.jeu, langue, `${nom}.png`), 'image/png')}" style="left:${p.x}px;top:${p.carte.y}px;width:${p.carte.w}px;height:${p.carte.h}px;object-fit:cover;object-position:top;border-radius:${p.carte.r}px;box-shadow:0 ${c * 0.5}px ${c}px -${c * 0.5}px rgba(20,32,74,.55)">`,
  { w: p.w, h: p.h, echelle: 3, sortie: join(ICI, p.dossier, langue, `${nom}.jpg`) });
}

// bannière Google Play : le logo sur bleu nuit, la scène en demi-capsule
async function banniere(nav) {
  const vue = join(VUES, 'banniere.png');
  if (!existsSync(vue) || !args.includes('--mise-en-page')) {
    const b = await ouvrir({ format: 'banniere', graine: 12, echelle: 2, encoche: false, sortie: VUES, sauvegarde: { tutorialSeen: true, team: EQUIPE.france } });
    await b.page.addStyleTag({ content: 'body > :not(#app) { visibility: hidden !important; }' });
    await duel(b, EQUIPE.france); await marquer(b); await marquer(b);
    await viser(b, { tenir: 0.6, lacher: false });
    await b.page.evaluate(() => { // le nom du jeu sur l'écran géant : la bannière sert à toutes les langues
      window.__world.board.show([{ text: 'SKY SOCCER', size: 92 }, { text: 'SHOWDOWN', size: 78, color: '#ffc93d' }]);
      window.__game.pointerUp();
    });
    await b.avancer(0.35); await b.photo('banniere'); await b.fermer();
  }
  await composer(nav, `<body style="background:#14204A">
    <img src="${await uri(vue, 'image/png')}" style="right:0;top:0;width:612px;height:500px;object-fit:cover;border-radius:250px 0 0 250px">
    <img src="${await uri(join(ICI, '../logo.webp'), 'image/webp')}" style="left:46px;top:72px;height:356px">`,
  { w: 1024, h: 500, echelle: 1, sortie: join(ICI, 'android/banniere-1024x500.jpg') });
}

/* ------------------------------------------------------------ au travail */

const noms = choix(Object.keys(TITRES)), langues = choix(['fr', 'en']), jeux = choix(['ios', 'android']);
if (!args.includes('--mise-en-page')) {
  const file = jeux.flatMap((j) => langues.flatMap((l) => noms.map((n) => [j, l, n])));
  await Promise.all([0, 1, 2].map(async () => { while (file.length) await photographier(...file.shift()); }));
}
const nav = await chromium.launch();
for (const p of PAGES.filter((x) => jeux.includes(x.jeu))) for (const l of langues) for (const n of noms) await fiche(nav, p, l, n);
if (jeux.includes('android') && noms.length > 1) await banniere(nav);
await nav.close();
