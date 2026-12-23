// Chaque texte français du jeu a-t-il sa version anglaise, et le
// dictionnaire ne garde-t-il rien d'inutile ? (node tests/langue.mjs)
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lire = (f) => readFile(join(RACINE, f), 'utf8');
const vus = new Map();
const noter = (cle, ou) => { if (cle && /\p{L}/u.test(cle)) vus.set(cle, ou); };
const CHAINE = /'((?:[^'\\]|\\.)*)'/g;
const brut = (s) => s.replace(/\\n/g, '\n').replace(/\\(.)/g, '$1');

// premier argument d'un appel : tout ce qui précède la virgule de même niveau
function premierArg(src, i) {
  let prof = 0;
  let q = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
    if (c === '\'' || c === '"' || c === '`') { q = c; continue; }
    if ('([{'.includes(c)) prof++;
    else if (')]}'.includes(c)) { if (!prof) return src.slice(i, j); prof--; } else if (c === ',' && !prof) return src.slice(i, j);
  }
  return '';
}

for (const f of (await readdir(join(RACINE, 'src'))).filter((n) => n.endsWith('.js') && n !== 'i18n.js')) {
  const src = (await lire(`src/${f}`)).replace(/^\s*\/\/.*$/gm, '');
  for (const m of src.matchAll(/(?<![\w.$])(?:t|tr)\(/g)) {
    // dans une condition, seuls les résultats sont des textes : a === 'x' ? 'A' : 'B'
    const arg = premierArg(src, m.index + m[0].length).replace(/[=!]==\s*'[^']*'/g, '');
    for (const c of arg.matchAll(CHAINE)) noter(brut(c[1]), f);
  }
  if (['ui.js', 'meta.js', 'records.js', 'challenges.js', 'nations.js'].includes(f)) {
    for (const m of src.matchAll(/\b(?:name|desc|text):\s*(?:'((?:[^'\\]|\\.)*)'|"([^"]*)")/g)) noter(brut(m[1] ?? m[2]), f);
  }
  for (const m of src.matchAll(/(?:PUNCH|WHY|TOURNEY_STAGES|TOURNEY_SHORT) = (\{[^}]*\}|\[[^\]]*\])/g)) {
    for (const c of m[1].matchAll(CHAINE)) noter(brut(c[1]), f);
  }
  // titre du bouton d'or en fin de partie
  for (const m of src.matchAll(/\baction(?: =|:) ([^,;\n]*)/g)) for (const c of m[1].matchAll(CHAINE)) noter(brut(c[1]), f);
  // libellés des chiffres du palmarès : dernier élément de chaque ligne
  const lignes = src.match(/const rows = \[([\s\S]*?)\n {2}\];/);
  if (lignes) for (const m of lignes[1].matchAll(/'((?:[^'\\]|\\.)*)'\],/g)) noter(brut(m[1]), f);
}
noter('Trou {n}', 'i18n.js'); // tHole()
const html = await lire('index.html');
for (const m of html.matchAll(/data-i18n>([^<]+)</g)) noter(m[1].trim().replace(/\s+/g, ' '), 'index.html');

const { EN } = await import(join(RACINE, 'src/i18n.js'));
const manque = [...vus].filter(([k]) => !(k in EN));
const inutiles = Object.keys(EN).filter((k) => !vus.has(k));
const variables = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
const ecarts = [...vus.keys()].filter((k) => k in EN && variables(k) !== variables(EN[k]));
console.log(`${vus.size} textes, ${Object.keys(EN).length} traductions`);
if (manque.length) console.log(`\nSans traduction (${manque.length}) :\n${manque.map(([k, f]) => `  ${f} : ${JSON.stringify(k)}`).join('\n')}`);
if (inutiles.length) console.log(`\nInutilisées (${inutiles.length}) :\n${inutiles.map((k) => `  ${JSON.stringify(k)}`).join('\n')}`);
if (ecarts.length) console.log(`\nVariables différentes :\n${ecarts.map((k) => `  ${JSON.stringify(k)} → ${JSON.stringify(EN[k])}`).join('\n')}`);
if (!manque.length && !inutiles.length && !ecarts.length) console.log('Tout est traduit ✅');
process.exit(manque.length || ecarts.length ? 1 : 0);
