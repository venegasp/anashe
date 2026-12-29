import { readFileSync } from 'node:fs';
import { crudo } from './html.js';

// Prendas pixeladas para los productos sin foto: la silueta lleva el color y encima va una trama de 1 bit.
const SILUETAS = JSON.parse(readFileSync(new URL('./siluetas.json', import.meta.url), 'utf8'));
export const DIBUJOS = Object.keys(SILUETAS);

export function dibujo(p) {
  const forma = SILUETAS[p.dibujo] ? p.dibujo : 'remera';
  const c = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#17181c';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const oscura = r * 0.3 + g * 0.59 + b * 0.11 < 60;
  return crudo(`<svg class="prenda" viewBox="0 0 100 100" shape-rendering="crispEdges" aria-hidden="true"><path fill="${c}" d="${SILUETAS[forma]}"/><image href="/prendas/${forma}.png" width="100" height="100"${oscura ? ' class="clara"' : ''}/></svg>`);
}
