import { randomBytes } from 'node:crypto';
import { db } from './db.js';
import { config } from './config.js';
import { avisar } from './telegram.js';
import { pesos } from './html.js';

/** Error que se le puede mostrar a la persona tal cual. */
export class Aviso extends Error {}

export const ESTADOS = {
  nuevo: 'Consultando stock',
  a_pagar: 'Esperando pago',
  pagado: 'Pagado',
  comprado: 'Comprado al proveedor',
  despachado: 'Despachado',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
  devuelto: 'Devuelto',
};
const SIGUIENTES = {
  nuevo: ['a_pagar', 'cancelado'],
  a_pagar: ['pagado', 'cancelado'],
  pagado: ['comprado', 'devuelto'],
  comprado: ['despachado', 'devuelto'],
  despachado: ['entregado', 'devuelto'],
  entregado: ['devuelto'],
  cancelado: [],
  devuelto: [],
};
export const siguientes = (estado) => SIGUIENTES[estado];

export const PROVINCIAS = ['Buenos Aires', 'CABA', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos', 'Formosa', 'Jujuy', 'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan', 'San Luis', 'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán'];

export const total = (p) => p.precio + p.envio;
/** Lo que queda antes de impuestos y publicidad. */
export const margen = (p) => total(p) - p.costo - p.costo_envio - p.comision;
export const comisionDe = (importe) => Math.round(importe * (config.comisionMP / 100) * 1.21);
export const codigo = (p) => `OFF-${1000 + p.id}`;

const TE_TOCA = { nuevo: 'consultar el stock', pagado: 'comprar la prenda al proveedor', comprado: 'cargar el seguimiento cuando la despachen' };

/** Suma una línea al historial del pedido y la avisa por Telegram. */
export function anotar(id, texto) {
  db.prepare('INSERT INTO historial (pedido_id, texto) VALUES (?, ?)').run(id, texto);
  const p = porId(id);
  // Sin nombre, teléfono ni dirección: los datos del cliente quedan sólo en el panel.
  avisar([`${codigo(p)}: ${texto}`, `${p.producto_nombre}, talle ${p.talle}`, `Total ${pesos(total(p))}, margen ${pesos(margen(p))}`,
    `${p.ciudad}, ${p.provincia}. Origen: ${p.origen}`, TE_TOCA[p.estado] && `Te toca: ${TE_TOCA[p.estado]}`].filter(Boolean).join('\n'), { ruta: `/admin/pedido/${id}` });
}
export const porId = (id) => db.prepare('SELECT * FROM pedidos WHERE id = ?').get(id);
export const porToken = (t) => db.prepare('SELECT * FROM pedidos WHERE token = ?').get(t);

const CAMPOS = {
  nombre: ['tu nombre y apellido', 80], email: ['tu email', 120], telefono: ['tu WhatsApp', 30],
  direccion: ['calle y número', 160], ciudad: ['la ciudad', 80], provincia: ['la provincia', 40], cp: ['el código postal', 10],
};

export function crearPedido(producto, datos, origen = 'directo') {
  const d = {};
  for (const [campo, [texto, max]] of Object.entries(CAMPOS)) {
    d[campo] = String(datos[campo] ?? '').trim();
    if (!d[campo]) throw new Aviso(`Falta completar ${texto}.`);
    if (d[campo].length > max) throw new Aviso(`Es demasiado largo: ${texto}.`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw new Aviso('Revisá el email: no parece válido.');
  if (d.telefono.replace(/\D/g, '').length < 10) throw new Aviso('Escribí el WhatsApp con código de área, por ejemplo 299 555 1234.');
  if (!PROVINCIAS.includes(d.provincia)) throw new Aviso('Elegí una provincia de la lista.');
  const talle = String(datos.talle ?? '');
  if (!producto.talles.split(',').includes(talle)) throw new Aviso('Elegí un talle.');

  const token = randomBytes(16).toString('hex');
  const r = db.prepare(`INSERT INTO pedidos
    (token,producto_id,producto_nombre,talle,precio,envio,costo,costo_envio,comision,dias_min,dias_max,nombre,email,telefono,direccion,ciudad,provincia,cp,comentario,origen)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    token, producto.id, producto.nombre, talle, producto.precio, config.envio, producto.costo, config.envio,
    comisionDe(producto.precio + config.envio), producto.dias_min, producto.dias_max,
    d.nombre, d.email.toLowerCase(), d.telefono, d.direccion, d.ciudad, d.provincia, d.cp,
    String(datos.comentario ?? '').trim().slice(0, 500), origen);
  anotar(r.lastInsertRowid, 'Encargo recibido');
  return porId(r.lastInsertRowid);
}

/** Cambia el estado sólo si el paso es válido desde el estado actual. */
export function pasarA(id, estado, nota = '') {
  const p = porId(id);
  if (!p) throw new Aviso('Ese pedido no existe.');
  if (!SIGUIENTES[p.estado].includes(estado)) throw new Aviso(`No se puede pasar de "${ESTADOS[p.estado]}" a "${ESTADOS[estado] ?? estado}".`);
  db.prepare(`UPDATE pedidos SET estado = ?, pagado_en = CASE WHEN ? = 'pagado' THEN datetime('now') ELSE pagado_en END WHERE id = ?`).run(estado, estado, id);
  anotar(id, ESTADOS[estado] + (nota ? `: ${nota}` : ''));
  return porId(id);
}

/** Registra un pago aprobado. Se puede llamar varias veces con el mismo pago. */
export function acreditar(pedido, pago) {
  if (pedido.pago_id === String(pago.id)) return;
  if (pedido.pago_id) return anotarUnaVez(pedido.id, `ATENCIÓN: segundo pago recibido (${pago.id}). Revisar y devolver.`);
  if (pago.currency_id !== 'ARS' || pago.transaction_amount < total(pedido))
    return anotarUnaVez(pedido.id, `ATENCIÓN: pago ${pago.id} por ${pago.transaction_amount} ${pago.currency_id}, no coincide con el total.`);
  if (pedido.estado !== 'a_pagar')
    return anotarUnaVez(pedido.id, `ATENCIÓN: entró el pago ${pago.id} con el pedido en "${ESTADOS[pedido.estado]}". Revisar y devolver si corresponde.`);
  db.prepare('UPDATE pedidos SET pago_id = ? WHERE id = ?').run(String(pago.id), pedido.id);
  const real = (pago.fee_details ?? []).filter((f) => f.fee_payer === 'collector').reduce((s, f) => s + f.amount, 0);
  if (real > 0) db.prepare('UPDATE pedidos SET comision = ? WHERE id = ?').run(Math.round(real), pedido.id);
  pasarA(pedido.id, 'pagado', `Mercado Pago ${pago.id}`);
}
function anotarUnaVez(id, texto) {
  if (!db.prepare('SELECT 1 FROM historial WHERE pedido_id = ? AND texto = ?').get(id, texto)) anotar(id, texto);
}

export function arrepentirse(ref, email, motivo) {
  ref = String(ref ?? '').trim().toUpperCase().slice(0, 20);
  email = String(email ?? '').trim().toLowerCase().slice(0, 120);
  if (!ref || !email) throw new Aviso('Completá el código del pedido y el email.');
  const id = Number(ref.replace(/^OFF-?/, '')) - 1000;
  const p = Number.isInteger(id) ? porId(id) : null;
  const coincide = p && p.email === email ? p.id : null;
  const cod = 'ARR-' + randomBytes(4).toString('hex').toUpperCase();
  db.prepare('INSERT INTO arrepentimientos (codigo,pedido_ref,pedido_id,email,motivo) VALUES (?,?,?,?,?)')
    .run(cod, ref, coincide, email, String(motivo ?? '').slice(0, 500));
  if (coincide) anotar(coincide, `Pidió arrepentirse de la compra (${cod})`);
  else avisar(`Pedido de arrepentimiento ${cod}, pero el código ${ref} y el email no coinciden con ninguna compra. Revisalo en el panel.`, { ruta: '/admin' });
  return cod;
}

/** Visitas, encargos y pagos por producto: el estudio de mercado. */
export function embudo() {
  return db.prepare(`SELECT p.id, p.nombre, p.precio, p.activo,
    (SELECT count(*) FROM visitas v WHERE v.producto_id = p.id) visitas,
    (SELECT count(*) FROM pedidos o WHERE o.producto_id = p.id) encargos,
    (SELECT count(*) FROM pedidos o WHERE o.producto_id = p.id AND o.pagado_en IS NOT NULL) pagos
    FROM productos p ORDER BY pagos DESC, encargos DESC, visitas DESC`).all();
}
export function porOrigen() {
  return db.prepare(`SELECT origen, sum(visitas) visitas, sum(encargos) encargos, sum(pagos) pagos FROM (
    SELECT origen, count(*) visitas, 0 encargos, 0 pagos FROM visitas GROUP BY origen
    UNION ALL SELECT origen, 0, count(*), count(pagado_en) FROM pedidos GROUP BY origen
  ) GROUP BY origen ORDER BY visitas DESC`).all();
}
