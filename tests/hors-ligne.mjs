// Vérifie que le jeu s'ouvre et se joue sans réseau : la liste du service
// worker est complète, puis on coupe la connexion et on recharge.
//   node tests/hors-ligne.mjs
import http from 'node:http';
import { createRequire } from 'node:module';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp',
  '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
const soucis = [];

const sw = await readFile(join(RACINE, 'sw.js'), 'utf8');
const liste = [...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
const besoin = [
  ...(await readdir(join(RACINE, 'src'))).map((f) => `src/${f}`),
  ...(await readdir(join(RACINE, 'vendor/fonts'))).filter((f) => f.endsWith('.woff2')).map((f) => `vendor/fonts/${f}`),
];
for (const f of besoin) if (!liste.includes(f)) soucis.push(`absent de sw.js : ${f}`);
for (const f of liste) await readFile(join(RACINE, f)).catch(() => soucis.push(`dans sw.js mais introuvable : ${f}`));

let demandes = 0;
const serveur = http.createServer(async (q, r) => {
  demandes += 1;
  const p = q.url.split('?')[0];
  try {
    const corps = await readFile(join(RACINE, p === '/' ? 'index.html' : p));
    r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'text/html' });
    r.end(corps);
  } catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => { serveur.listen(0, ok); });
const url = `http://localhost:${serveur.address().port}/`;
const nav = await chromium.launch();
const page = await (await nav.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true })).newPage();
page.on('pageerror', (e) => soucis.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => window.__sky, null, { timeout: 60000 });
await page.evaluate(() => navigator.serviceWorker.ready.then(() => 1));

// plus de serveur du tout : tout doit venir du cache
serveur.closeAllConnections();
await new Promise((ok) => { serveur.close(ok); });
const avant = demandes;
await page.reload();
await page.waitForFunction(() => window.__sky?.game.state === 'title', null, { timeout: 60000 });
const police = await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('600 16px Fredoka')));
if (!police) soucis.push('la police n\'est pas disponible hors ligne');
await page.evaluate(() => window.__game.startMatch(3));
await page.waitForFunction(() => window.__game.state !== 'title', null, { timeout: 20000 });
if (demandes !== avant) soucis.push('le serveur a encore été sollicité');
await nav.close();
if (soucis.length) { console.error(soucis.join('\n')); process.exit(1); }
console.log(`${liste.length} fichiers en cache, le jeu s'ouvre et se joue sans réseau ✅`);
