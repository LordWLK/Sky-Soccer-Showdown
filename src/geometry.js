// Fusion de géométries : plusieurs pièces fixes, un seul appel de dessin.
// Les attributs présents partout sont conservés, les autres abandonnés.
import * as THREE from '../vendor/three.module.min.js';

export function mergeGeometries(list) {
  const names = Object.keys(list[0].attributes).filter((k) => list.every((g) => g.attributes[k]));
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const total = parts.reduce((a, g) => a + g.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const k of names) {
    const size = parts[0].attributes[k].itemSize;
    const arr = new Float32Array(total * size);
    let o = 0;
    for (const g of parts) {
      arr.set(g.attributes[k].array.subarray(0, g.attributes.position.count * size), o);
      o += g.attributes.position.count * size;
    }
    out.setAttribute(k, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
