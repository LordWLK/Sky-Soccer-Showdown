// Banc d'essai : sert le jeu, l'ouvre dans Chromium au format voulu et le
// fait avancer pas à pas (?banc), sans attendre le rendu logiciel.
//   const b = await ouvrir({ format: 'iphone' });
//   await b.avancer(2); await b.photo('nom');
import http from 'node:http';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
export const { chromium } = require('playwright');
const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp',
  '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
export const FORMATS = {
  iphone: { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true },
  se: { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true },
  max: { viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true },
  android: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true },
  ipad: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true },
  paysage: { viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true },
  bureau: { viewport: { width: 1280, height: 800 } },
};

function servir(racine) {
  return new Promise((ok) => {
    const s = http.createServer(async (q, r) => {
      const p = decodeURIComponent(q.url.split('?')[0]);
      const f = p === '/' ? '/index.html' : p;
      try {
        const corps = await readFile(join(racine, f));
        r.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' });
        r.end(corps);
      } catch { r.writeHead(404); r.end(); }
    }).listen(0, () => ok(s));
  });
}

export async function ouvrir({
  format = 'iphone', echelle = 1, langue = 'fr-FR', graine = 1, sauvegarde = { tutorialSeen: true },
  banc = true, sortie = '/tmp', racine = RACINE, requete = '', encoche = true,
  avant = null, // code exécuté avant la page, par exemple pour imiter une app
} = {}) {
  const serveur = await servir(racine);
  const port = serveur.address().port;
  const nav = await chromium.launch();
  const ctx = await nav.newContext({
    ...FORMATS[format], deviceScaleFactor: echelle, locale: langue, serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });
  await page.addInitScript(([g, sauve]) => {
    // hasard rejouable : une même graine donne la même partie
    let a = g >>> 0;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    if (sauve && !localStorage.getItem('sss-records-v1')) localStorage.setItem('sss-records-v1', JSON.stringify(sauve));
  }, [graine, sauvegarde]);
  if (avant) await page.addInitScript(avant);
  await page.goto(`http://localhost:${port}/?${banc ? 'banc' : ''}${requete}`);
  await page.waitForFunction(() => window.__sky, null, { timeout: 60000 });
  if (encoche && FORMATS[format].isMobile && format !== 'se') {
    await page.addStyleTag({ content: format === 'paysage'
      ? ':root{--safe-area-inset-top:0px;--safe-area-inset-left:59px;--safe-area-inset-right:59px;--safe-area-inset-bottom:21px}'
      : ':root{--safe-area-inset-top:59px;--safe-area-inset-bottom:34px}' });
  }
  await page.evaluate(() => {
    document.getElementById('splash')?.remove();
    window.dispatchEvent(new Event('resize')); // l'encoche simulée arrive après coup
    return document.fonts.ready.then(() => 1);
  });
  await mkdir(sortie, { recursive: true });
  return {
    page, erreurs, port,
    avancer: (s, dt = 1 / 60) => page.evaluate(([a, b]) => window.__sky.step(a, b), [s, dt]),
    dessiner: () => page.evaluate(() => window.__sky.draw()),
    // avance jusqu'à ce que la condition soit vraie (en secondes de jeu)
    jusqua: (cond, max = 30, arg) => page.evaluate(([src, m, a]) => {
      const f = new Function('sky', 'arg', `return (${src})(sky, arg)`);
      for (let t = 0; t < m; t += 1 / 60) { if (f(window.__sky, a)) return true; window.__sky.step(1 / 60); }
      return !!f(window.__sky, a);
    }, [String(cond), max, arg]),
    photo: async (nom, opt = {}) => {
      await page.evaluate(() => window.__sky.draw());
      const chemin = join(sortie, `${nom}.png`);
      await page.screenshot({ path: chemin, ...opt });
      return chemin;
    },
    fermer: async () => { await nav.close(); serveur.close(); },
  };
}

// petite tenue de comptes commune à tous les essais
export function verificateur(titre) {
  const rates = [];
  let n = 0;
  return {
    ok(cond, quoi) { n += 1; if (!cond) rates.push(quoi); console.log(`${cond ? '✔' : '✘'} ${quoi}`); },
    bilan(erreurs = []) {
      if (erreurs.length) { rates.push(`${erreurs.length} erreur(s) console`); console.log('ERREURS', erreurs.slice(0, 6)); }
      console.log(rates.length ? `\n${titre} : ${rates.length} échec(s) sur ${n}\n- ${rates.join('\n- ')}` : `\n${titre} : ${n}/${n} ✅`);
      return rates.length ? 1 : 0;
    },
  };
}
