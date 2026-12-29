import { config } from './config.js';

const activo = () => Boolean(config.tgToken && config.tgChat);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export async function llamar(metodo, datos = {}) {
  const r = await fetch(`${config.tgApi}/bot${config.tgToken}/${metodo}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos), signal: AbortSignal.timeout(10_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Telegram respondió ${r.status}: ${j.description ?? ''}`), { estado: r.status, espera: j.parameters?.retry_after });
  return j.result;
}

// Los avisos salen de a uno y en orden. Si Telegram falla, la tienda sigue: el dato queda en el panel.
let cola = Promise.resolve();
async function mandar(mensaje) {
  for (let i = 1; ; i++) {
    try { return await llamar('sendMessage', mensaje); } catch (e) {
      const reintentable = !e.estado || e.estado === 429 || e.estado >= 500;
      if (i === 3 || !reintentable) return console.error('Aviso de Telegram sin enviar:', e.message);
      await esperar((e.espera ?? i * 2) * 1000);
    }
  }
}

/** Manda un aviso sin demorar a quien lo dispara. `ruta` agrega un botón al panel. */
export function avisar(texto, { ruta = '', silencioso = false } = {}) {
  if (!activo()) return;
  const mensaje = { chat_id: config.tgChat, text: texto.slice(0, 4000), disable_notification: silencioso, link_preview_options: { is_disabled: true } };
  // Telegram rechaza botones hacia localhost.
  if (ruta && config.urlBase.startsWith('https://')) mensaje.reply_markup = { inline_keyboard: [[{ text: 'Abrir en el panel', url: config.urlBase + ruta }]] };
  cola = cola.then(() => mandar(mensaje));
}

// Las visitas se juntan en un solo aviso sin sonido, para que no tapen los pedidos.
let grupo = null;
export function avisarVisita(visitante, producto, origen) {
  if (!activo()) return;
  if (!grupo) {
    grupo = { personas: new Set(), productos: new Map(), origenes: new Set() };
    setTimeout(mandarVisitas, config.tgVisitasMin * 60e3).unref();
  }
  grupo.personas.add(visitante);
  grupo.productos.set(producto, (grupo.productos.get(producto) ?? 0) + 1);
  grupo.origenes.add(origen);
}
export function mandarVisitas() {
  if (!grupo) return;
  const { personas, productos, origenes } = grupo; grupo = null;
  const lista = [...productos].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([p, n]) => `- ${p}: ${n}`);
  avisar(`${personas.size === 1 ? '1 persona miró' : `${personas.size} personas miraron`} productos\n${lista.join('\n')}\nOrigen: ${[...origenes].slice(0, 10).join(', ')}`, { ruta: '/admin/estudio', silencioso: true });
}
