// Vérifie la fabrique de sons sans navigateur : chaque timbre se calcule, reste
// dans les bornes, finit en silence ; les ambiances bouclent sans claquer ; et
// tout ce que joue audio.js existe bien.   node tests/sons.mjs
import { readdir, readFile } from 'node:fs/promises';
import { RECIPES, render, BPM } from '../src/synth.js';

const BOUCLES = ['crowd', 'wind', 'rain'];
const soucis = [];
let octets = 0;
const debut = performance.now();
for (const nom of Object.keys(RECIPES)) {
  const { chans, sr } = render(nom);
  for (const c of chans) {
    octets += c.byteLength;
    let pic = 0;
    let faux = 0;
    for (const x of c) { if (!Number.isFinite(x)) faux += 1; pic = Math.max(pic, Math.abs(x)); }
    if (faux) soucis.push(`${nom} : ${faux} échantillons invalides`);
    if (pic > 1 || pic < 0.2) soucis.push(`${nom} : crête ${pic.toFixed(2)}`);
    // le raccord ne doit pas faire de saut plus grand que ceux du son lui-même
    if (BOUCLES.includes(nom)) {
      let saut = 0;
      for (let i = 1; i < c.length; i++) saut = Math.max(saut, Math.abs(c[i] - c[i - 1]));
      if (Math.abs(c[0] - c[c.length - 1]) > saut) soucis.push(`${nom} : la boucle claque`);
    } else {
      const fin = c.slice(-Math.round(sr * 0.002));
      if (fin.some((x) => Math.abs(x) > 0.05)) soucis.push(`${nom} : coupé net`);
    }
  }
}
const ms = performance.now() - debut;

const audio = await readFile(new URL('../src/audio.js', import.meta.url), 'utf8');
const joues = new Set([...audio.matchAll(/(?:play|note|jingle|add|hit)\('(\w+)'/g)].map((m) => m[1]));
for (const nom of ['cheer1', 'cheer2', ...BOUCLES, 'space']) joues.add(nom);
for (const nom of joues) if (!RECIPES[nom]) soucis.push(`audio.js joue « ${nom} », qui n'existe pas`);
for (const nom of Object.keys(RECIPES)) if (!joues.has(nom)) soucis.push(`« ${nom} » n'est jamais joué`);
// tout son demandé par le jeu a sa fonction, et aucune ne sert à rien
const api = new Set([...audio.slice(audio.indexOf('export const audio = {')).matchAll(/^ {2}(\w+)(?:\(|,|:)/gm)].map((m) => m[1]));
const demandes = new Set();
for (const f of await readdir(new URL('../src/', import.meta.url))) {
  if (f === 'audio.js') continue;
  const code = await readFile(new URL(`../src/${f}`, import.meta.url), 'utf8');
  for (const m of code.matchAll(/\baudio(?:\?)?\.(\w+)/g)) demandes.add(m[1]);
  for (const m of code.matchAll(/\baudio\[[^\]]*\? '(\w+)' : '(\w+)'/g)) { demandes.add(m[1]); demandes.add(m[2]); }
}
demandes.delete('js'); // « ./audio.js »
for (const nom of demandes) if (!api.has(nom)) soucis.push(`le jeu appelle audio.${nom}(), qui n'existe pas`);
for (const nom of api) if (!demandes.has(nom)) soucis.push(`audio.${nom}() n'est jamais appelé`);
if (!audio.includes(`60 / ${BPM} / 4`)) soucis.push('la musique et le chant n\'ont plus le même tempo');

console.log(`${Object.keys(RECIPES).length} sons en ${ms.toFixed(0)} ms, ${(octets / 1048576).toFixed(1)} Mo`);
if (soucis.length) { console.error(soucis.join('\n')); process.exit(1); }
console.log('Tout est en ordre.');
