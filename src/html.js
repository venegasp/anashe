class Seguro { constructor(s) { this.s = s; } toString() { return this.s; } }
export const crudo = (s) => new Seguro(s);

const escapar = (v) => {
  if (v === null || v === undefined || v === false) return '';
  if (Array.isArray(v)) return v.map(escapar).join('');
  if (v instanceof Seguro) return v.s;
  return String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
};
/** Plantilla HTML: todo lo que se interpola se escapa, salvo otro html``. */
export const html = (t, ...v) => crudo(t.reduce((s, x, i) => s + escapar(v[i - 1]) + x));

export const pesos = (n) => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('es-AR');
export const fecha = (utc) => new Date(utc.replace(' ', 'T') + 'Z').toLocaleString('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
});
