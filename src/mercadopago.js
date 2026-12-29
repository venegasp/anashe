import { config } from './config.js';
import { codigo, porToken, acreditar, Aviso } from './pedidos.js';

async function pedir(ruta, opciones = {}) {
  const r = await fetch(config.mpApi + ruta, {
    ...opciones,
    headers: { authorization: `Bearer ${config.mpToken}`, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Mercado Pago respondió ${r.status}`);
  return r.json();
}

/** Crea el link de pago de un pedido y devuelve la URL. */
export async function crearLink(p) {
  const vuelta = `${config.urlBase}/pedido/${p.token}`;
  const https = config.urlBase.startsWith('https://');
  try {
    const pref = await pedir('/checkout/preferences', {
      method: 'POST',
      body: JSON.stringify({
        items: [
          { title: `${p.producto_nombre} (talle ${p.talle})`, quantity: 1, unit_price: p.precio, currency_id: 'ARS' },
          ...(p.envio ? [{ title: 'Envío', quantity: 1, unit_price: p.envio, currency_id: 'ARS' }] : []),
        ],
        external_reference: p.token,
        statement_descriptor: config.tienda.slice(0, 13),
        metadata: { pedido: codigo(p) },
        back_urls: { success: vuelta, pending: vuelta, failure: vuelta },
        ...(https ? { auto_return: 'approved', notification_url: `${config.urlBase}/avisos/mercadopago` } : {}),
      }),
    });
    return pref.init_point;
  } catch (e) {
    console.error('Mercado Pago:', e.message);
    throw new Aviso('Mercado Pago no pudo crear el link. Probá de nuevo o pegá uno a mano.');
  }
}

/** El aviso sólo trae un número: el estado real del pago se consulta siempre a Mercado Pago. */
export async function procesarAviso(idPago) {
  if (!config.mpToken || !/^\d{1,20}$/.test(idPago)) return;
  const pago = await pedir(`/v1/payments/${idPago}`);
  if (pago.status !== 'approved') return;
  const p = porToken(pago.external_reference ?? '');
  if (p) acreditar(p, pago);
}
