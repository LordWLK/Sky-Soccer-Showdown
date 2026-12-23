// Vérifie le jeu tel qu'il tourne dans les apps : on imite les modules
// d'iPhone et d'Android, puis on contrôle l'heure lisible sur le ciel, les
// vibrations, le partage, le bouton Retour et le son de secours.
//   node tests/app.mjs
import { ouvrir, verificateur } from './banc.mjs';

const imiter = (plateforme, bordABord) => `(() => {
  window.__appels = [];
  const note = (m, f) => (o) => {
    window.__appels.push({ m, f, o });
    return window.__refus === m ? Promise.reject(new Error('annulé')) : Promise.resolve({});
  };
  const ecoute = {};
  window.__retour = () => ecoute.backButton();
  const Plugins = {
    SystemBars: { setStyle: note('SystemBars', 'setStyle'), hide: note('SystemBars', 'hide') },
    Haptics: { impact: note('Haptics', 'impact'), notification: note('Haptics', 'notification') },
    Share: { share: note('Share', 'share') },
    App: { addListener: (e, f) => { ecoute[e] = f; return Promise.resolve({}); }, minimizeApp: note('App', 'minimizeApp') },
  };
  window.Capacitor = {
    Plugins, isNativePlatform: () => true, getPlatform: () => '${plateforme}',
    isPluginAvailable: (n) => n in Plugins,
  };
  // les Android anciens arrêtent la page sous la barre d'état
  if (!${bordABord}) addEventListener('DOMContentLoaded', () => { document.documentElement.style.setProperty('--safe-area-inset-top', '0px'); });
  // un fil de calcul refusé : le son doit se fabriquer quand même
  window.Worker = class { constructor() { setTimeout(() => this.onerror?.(new Event('error')), 5); } terminate() {} postMessage() {} };
  window.__sons = 0;
  window.AudioBuffer = new Proxy(window.AudioBuffer, { construct(C, a) { window.__sons += 1; return new C(...a); } });
  window.__presse = 0;
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { window.__presse += 1; } } });
  Object.defineProperty(navigator, 'share', { value: undefined });
})();`;

async function essai(plateforme, { langue = 'fr-FR', bordABord = true } = {}) {
  const v = verificateur(`App ${plateforme}${bordABord ? '' : ' (ancienne)'}`);
  const b = await ouvrir({
    format: plateforme === 'ios' ? 'iphone' : 'android', langue, encoche: bordABord,
    avant: imiter(plateforme, bordABord), sauvegarde: { tutorialSeen: true, team: 3, xp: 900 },
  });
  const { page } = b;
  const appels = (m, f) => page.evaluate(([x, y]) => window.__appels.filter((a) => a.m === x && (!y || a.f === y)).map((a) => a.o || {}), [m, f]);
  const vider = () => page.evaluate(() => { window.__appels.length = 0; });
  const clic = (s) => page.evaluate((q) => document.querySelector(q).click(), s);
  const retour = async () => { await page.evaluate(() => window.__retour()); await page.waitForTimeout(260); };
  const vu = (id) => page.evaluate((x) => window.__ui.live(x), id);
  const encre = async () => { await page.waitForTimeout(700); return page.evaluate(() => window.__appels.filter((a) => a.f === 'setStyle').pop()?.o.style); };
  const clair = bordABord ? 'LIGHT' : 'DARK'; // sous une barre bleu nuit, toujours du blanc

  v.ok(await page.evaluate((p) => document.documentElement.dataset.app === p, plateforme), 'l\'app est reconnue dès l\'écran de démarrage');
  v.ok(!(await page.evaluate(() => document.querySelector('script[type=importmap]'))), 'aucune import map (absente avant iOS 16.4)');
  v.ok((await appels('SystemBars', 'hide')).length === (plateforme === 'ios' ? 1 : 0), 'barre d\'accueil effacée sur iPhone seulement');

  // l'heure se lit sur tous les ciels
  v.ok((await encre()) === clair, 'accueil : heure lisible');
  await clic('#mode-btn');
  v.ok((await encre()) === 'DARK', 'feuille des modes : heure blanche sur le voile');

  // bouton Retour : chaque écran se referme, puis l'app passe derrière
  await retour();
  v.ok(!(await vu('modes-screen')), 'Retour ferme la feuille des modes');
  await clic('#team-btn'); await retour();
  v.ok(!(await vu('teams-screen')), 'Retour ferme le choix de l\'équipe');
  for (const t of ['locker', 'stats', 'settings']) {
    await clic(`[data-tab=${t}]`); await retour();
    v.ok(await page.evaluate(() => window.__ui.tab === 'play'), `Retour ramène de « ${t} » à l'accueil`);
  }
  await clic('[data-tab=settings]'); await clic('#help-btn'); await retour();
  v.ok(!(await vu('help-screen')) && await page.evaluate(() => window.__ui.tab === 'settings'), 'Retour ferme l\'aide et reste dans les réglages');
  await retour();
  v.ok((await appels('App', 'minimizeApp')).length === 0, 'l\'app n\'est pas quittée par erreur');
  await retour();
  v.ok((await appels('App', 'minimizeApp')).length === 1, 'Retour depuis l\'accueil : l\'app passe en arrière-plan');

  // une partie : vibrations, pause, nuit
  await vider();
  await page.evaluate(() => { window.__ui.hide('title-screen'); window.__ui.hide('nav'); window.__game.startMatch(3); });
  await b.jusqua((s) => s.game.debug.state === 'aim', 30);
  await page.evaluate(() => window.__world.setDayNight(0, true));
  v.ok(['LIGHT', undefined].includes(await encre()) || !bordABord, 'plein jour : encre foncée');
  await page.evaluate(() => window.__world.setDayNight(1, true));
  if (bordABord) v.ok((await encre()) === 'DARK', 'nuit : encre blanche');
  await page.evaluate(() => {
    const g = window.__game;
    g.pointerDown(180, 240);
    for (let i = 1; i <= 20; i++) { g.pointerMove(180, 240 + i * 12); window.__sky.step(1 / 60); }
    window.__sky.step(0.4);
    g.pointerUp();
    window.__sky.step(1);
  });
  v.ok((await appels('Haptics', 'impact')).length > 0, 'la frappe vibre');
  await b.jusqua((s) => s.game.debug.state === 'aim', 40);
  await retour();
  v.ok(await vu('pause-screen'), 'Retour en pleine partie : pause');
  await retour();
  v.ok(!(await vu('pause-screen')) && await vu('hud'), 'Retour depuis la pause : la partie reprend');

  // fin de partie : partage avec l'adresse publique, annulation sans effet
  await page.evaluate(() => {
    for (let s = 0; s < 900 && !window.__ui.live('end-screen'); s++) {
      if (window.__game.debug.state === 'aim') {
        const g = window.__game;
        g.pointerDown(180, 240); g.pointerMove(180, 440); window.__sky.step(0.3); g.pointerUp();
      }
      window.__sky.step(0.5);
    }
  });
  v.ok(await vu('end-screen'), 'la partie va au bout');
  await vider(); await clic('#share-btn'); await page.waitForTimeout(60);
  const [envoi] = await appels('Share', 'share');
  v.ok(/https:\/\/noqe\.org\/apps\/sky-soccer\//.test(envoi?.text || '') && !/localhost/.test(envoi?.text || ''), 'le partage donne l\'adresse publique');
  await page.evaluate(() => { window.__refus = 'Share'; });
  await clic('#share-btn'); await page.waitForTimeout(60);
  v.ok(await page.evaluate(() => window.__presse === 0), 'partage annulé : rien n\'est copié à la place');
  await retour(); await page.waitForTimeout(900);
  v.ok(await page.evaluate(() => window.__game.state === 'title'), 'Retour en fin de partie : l\'accueil');

  // le son de secours : tout se calcule sans fil séparé
  await page.evaluate(() => import('./src/audio.js').then(({ audio }) => { audio.prepare(); audio.unlock(); }));
  v.ok(await page.waitForFunction(() => window.__sons >= 36, null, { timeout: 60000 }).then(() => true, () => false), 'tous les sons se calculent sans Worker');
  const code = v.bilan(b.erreurs);
  await b.fermer();
  return code;
}

const codes = await Promise.all([essai('ios'), essai('android', { langue: 'en-US' }), essai('android', { bordABord: false })]);
process.exit(Math.max(...codes));
