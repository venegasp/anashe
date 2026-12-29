import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const datos = mkdtempSync(join(tmpdir(), 'tienda-'));
Object.assign(process.env, { DATOS: datos, ADMIN_CLAVE: 'clave-test', URL_BASE: 'https://tienda.test', MP_ACCESS_TOKEN: 'tok', ENVIO_ARS: '8000', MP_COMISION: '6.29' });

// Mercado Pago simulado
const avisos = []; let fallar = 0;
const pagos = {}; let preferencia;
const falso = http.createServer(async (req, res) => {
  let b = ''; for await (const x of req) b += x;
  res.setHeader('content-type', 'application/json');
  if (req.url === '/botTG/sendMessage') {
    if (fallar) { fallar--; res.statusCode = 429; return res.end(JSON.stringify({ parameters: { retry_after: 0.01 } })); }
    avisos.push(JSON.parse(b)); return res.end('{"ok":true,"result":{}}');
  }
  if (req.url === '/checkout/preferences') { preferencia = JSON.parse(b); return res.end(JSON.stringify({ init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=1' })); }
  const p = pagos[req.url.split('/').at(-1)]; res.statusCode = p ? 200 : 404; res.end(JSON.stringify(p ?? {}));
});
let base, P, db, A, servidor, panel;
const enviar = (ruta, d, cab = {}) => fetch(base + ruta, { method: 'POST', redirect: 'manual', body: new URLSearchParams(d), headers: cab });
const CLIENTE = { talle: 'M', nombre: 'Ana <b>Prueba</b>', email: 'Ana@Ejemplo.com', telefono: '0299 555-1234', direccion: 'Calle 123', ciudad: 'Neuquén', provincia: 'Neuquén', cp: '8300' };
const encargar = async (extra = {}) => {
  const r = await enviar('/producto/buzo-canguro-pesado', { ...CLIENTE, ...extra });
  assert.equal(r.status, 303); return P.porToken(r.headers.get('location').split('/').at(-1));
};

before(async () => {
  await new Promise((r) => falso.listen(0, r));
  process.env.MP_API = `http://127.0.0.1:${falso.address().port}`;
  Object.assign(process.env, { TELEGRAM_API: process.env.MP_API, TELEGRAM_TOKEN: 'TG', TELEGRAM_CHAT: '-100' });
  const bd = await import('../src/db.js'); db = bd.db; bd.sembrar();
  P = await import('../src/pedidos.js'); A = await import('../src/admin.js');
  ({ servidor } = await import('../server.js'));
  await new Promise((r) => servidor.listen(0, r)); base = `http://127.0.0.1:${servidor.address().port}`;
  const r = await enviar('/admin/entrar', { clave: 'clave-test' }); panel = { cookie: r.headers.get('set-cookie').split(';')[0] };
});
after(() => { servidor.close(); falso.close(); servidor.closeAllConnections(); falso.closeAllConnections(); db.close(); rmSync(datos, { recursive: true }); });

test('de encargo a entregado, con pago acreditado por aviso', async () => {
  const p = await encargar();
  assert.equal(p.estado, 'nuevo');
  assert.equal(P.total(p), 133000);
  assert.equal(p.comision, 10122); // 133.000 × 6,29% × 1,21
  assert.equal(P.margen(p), 19878);
  assert.equal((await enviar(`/admin/pedido/${p.id}/confirmar`, {}, panel)).status, 303);
  assert.equal(preferencia.items.reduce((s, i) => s + i.unit_price, 0), 133000);
  assert.match(await (await fetch(`${base}/pedido/${p.token}`)).text(), /Pagar \$133\.000/);

  pagos[1] = { id: 1, status: 'approved', external_reference: p.token, currency_id: 'ARS', transaction_amount: 133000, fee_details: [{ amount: 9000, fee_payer: 'collector' }] };
  for (let i = 0; i < 2; i++) await enviar('/avisos/mercadopago?type=payment&data.id=1', {});
  const pagado = P.porId(p.id);
  assert.equal(pagado.estado, 'pagado'); assert.equal(pagado.comision, 9000);
  assert.equal(db.prepare("SELECT count(*) n FROM historial WHERE pedido_id=? AND texto LIKE 'Pagado%'").get(p.id).n, 1);
  for (const estado of ['comprado', 'despachado', 'entregado']) await enviar(`/admin/pedido/${p.id}/estado`, { estado, dato: 'X1' }, panel);
  assert.equal(P.porId(p.id).estado, 'entregado');
});

test('un pago menor, pendiente o de un pedido cancelado no marca pagado', async () => {
  const p = await encargar();
  P.pasarA(p.id, 'a_pagar');
  pagos[2] = { id: 2, status: 'approved', external_reference: p.token, currency_id: 'ARS', transaction_amount: 100 };
  pagos[3] = { id: 3, status: 'pending', external_reference: p.token, currency_id: 'ARS', transaction_amount: 133000 };
  await enviar('/avisos/mercadopago?type=payment&data.id=2', {}); await enviar('/avisos/mercadopago?type=payment&data.id=3', {});
  assert.equal(P.porId(p.id).estado, 'a_pagar');
  P.pasarA(p.id, 'cancelado');
  pagos[4] = { ...pagos[2], id: 4, transaction_amount: 133000 };
  await enviar('/avisos/mercadopago?type=payment&data.id=4', {});
  assert.equal(P.porId(p.id).estado, 'cancelado');
  assert.ok(db.prepare("SELECT 1 FROM historial WHERE pedido_id=? AND texto LIKE 'ATENCIÓN: entró el pago 4%'").get(p.id));
});

test('valida el encargo y no pierde lo escrito', async () => {
  const r = await enviar('/producto/buzo-canguro-pesado', { ...CLIENTE, talle: 'XXXL' });
  assert.equal(r.status, 422);
  const t = await r.text(); assert.match(t, /Elegí un talle/); assert.match(t, /value="Calle 123"/); assert.doesNotMatch(t, /<b>Prueba/);
});

test('el panel exige sesión y rechaza formularios de otro sitio', async () => {
  const p = await encargar();
  await enviar(`/admin/pedido/${p.id}/estado`, { estado: 'cancelado' });
  await enviar(`/admin/pedido/${p.id}/estado`, { estado: 'cancelado' }, { cookie: 'panel=9999999999999.abc' });
  assert.equal((await enviar(`/admin/pedido/${p.id}/estado`, { estado: 'cancelado' }, { ...panel, origin: 'https://otro.test' })).status, 403);
  assert.equal(P.porId(p.id).estado, 'nuevo');
  assert.equal((await enviar(`/admin/pedido/${p.id}/estado`, { estado: 'entregado' }, panel)).status, 422);
  for (const u of ['/admin', '/admin/estudio', '/admin/productos', `/admin/pedido/${p.id}`]) {
    const r = await fetch(base + u, { headers: panel }); assert.equal(r.status, 200); assert.doesNotMatch(await r.text(), /<b>Prueba|undefined|NaN/);
  }
});

test('arrepentimiento: da código siempre y vincula sólo si el email coincide', async () => {
  const p = await encargar();
  for (const email of ['ana@ejemplo.com', 'otra@ejemplo.com']) assert.match(await (await enviar('/arrepentimiento', { pedido: P.codigo(p), email })).text(), /ARR-[0-9A-F]{8}/);
  assert.deepEqual(db.prepare('SELECT pedido_id FROM arrepentimientos ORDER BY id').all().map((x) => x.pedido_id), [p.id, null]);
});

test('cuenta visitas una vez por persona, con su origen', async () => {
  const ua = { 'user-agent': 'Mozilla/5.0' };
  const inicio = await fetch(`${base}/?origen=instagram`, { headers: ua });
  const origen = inicio.headers.get('set-cookie').split(';')[0];
  const r = await fetch(`${base}/producto/remera-boxy`, { headers: { ...ua, cookie: origen } });
  await fetch(`${base}/producto/remera-boxy`, { headers: { ...ua, cookie: `${origen}; ${r.headers.get('set-cookie').split(';')[0]}` } });
  assert.equal(P.embudo().find((x) => x.nombre === 'Remera boxy').visitas, 1);
  assert.equal(P.porOrigen().find((x) => x.origen === 'instagram').visitas, 1);
});

test('alta de producto con foto, y rechazo de archivos que no son imagen', async () => {
  const f = (bytes) => { const d = new FormData(); for (const [k, v] of Object.entries({ nombre: 'Ñandú', categoria: 'Remeras', talles: 'S, M', precio: 100, costo: 0, dias_min: 1, dias_max: 2, activo: 'on' })) d.set(k, v); d.set('foto', new Blob([bytes]), 'x.png'); return d; };
  const subir = (b) => fetch(`${base}/admin/producto/nuevo`, { method: 'POST', body: f(b), headers: panel, redirect: 'manual' });
  assert.equal((await subir('<svg onload=alert(1)>')).status, 422);
  assert.equal((await subir(Buffer.from('89504e470d0a1a0a00', 'hex'))).status, 303);
  const p = db.prepare("SELECT * FROM productos WHERE slug='nandu'").get();
  assert.equal(p.talles, 'S,M');
  assert.equal((await fetch(`${base}/fotos/${p.foto}`)).headers.get('content-type'), 'image/png');

  // Suma una segunda foto, la pone de portada, la destaca y después quita la primera.
  const editar = async (cambios) => { const d = f(''); d.delete('foto'); for (const [k, v] of Object.entries(cambios)) d.set(k, v); assert.equal((await fetch(`${base}/admin/producto/${p.id}`, { method: 'POST', body: d, headers: panel, redirect: 'manual' })).status, 303); return db.prepare('SELECT * FROM productos WHERE id=?').get(p.id); };
  const [una, dos] = (await editar({ foto: new Blob([Buffer.from('ffd8ff00', 'hex')]) })).foto.split(',');
  assert.equal(una, p.foto);
  const q = await editar({ portada: dos, destacado: 'on' });
  assert.equal(q.foto, `${dos},${una}`); assert.equal(q.destacado, 1);
  assert.match(await (await fetch(base)).text(), new RegExp(`<article class="destacado"><a href="/producto/nandu"><div class="foto"><img src="/fotos/${dos}`));
  assert.equal((await editar({ quitar: una })).foto, dos);
  assert.equal((await fetch(`${base}/fotos/${una}`)).status, 404);
});

test('normaliza teléfonos para WhatsApp', () => {
  for (const t of ['0299 555-1234', '+54 9 299 555 1234', '2995551234', '54 299 5551234']) assert.equal(A.whatsapp(t), '5492995551234');
});

const hasta = async (f) => { for (let i = 0; i < 100; i++) { const x = f(); if (x) return x; await new Promise((r) => setTimeout(r, 20)); } assert.fail('no llegó el aviso'); };

test('avisa por Telegram encargos y cambios, sin datos personales, y reintenta', async () => {
  fallar = 1;
  const p = await encargar();
  const a = await hasta(() => avisos.find((x) => x.text.startsWith(`${P.codigo(p)}: Encargo recibido`)));
  assert.equal(a.chat_id, '-100'); assert.match(a.text, /Total \$133\.000, margen \$19\.878/); assert.match(a.text, /Te toca: consultar el stock/);
  assert.doesNotMatch(JSON.stringify(a), /Ana|555|Calle 123|ejemplo\.com/);
  assert.equal(a.reply_markup.inline_keyboard[0][0].url, `https://tienda.test/admin/pedido/${p.id}`);
  P.pasarA(p.id, 'cancelado');
  await hasta(() => avisos.find((x) => x.text.startsWith(`${P.codigo(p)}: Cancelado`)));
});

test('junta las visitas en un aviso sin sonido', async () => {
  const { mandarVisitas } = await import('../src/telegram.js');
  mandarVisitas();
  for (let i = 0; i < 2; i++) await fetch(`${base}/producto/remera-manga-larga`, { headers: { 'user-agent': 'Mozilla/5.0' } });
  mandarVisitas();
  const a = await hasta(() => avisos.find((x) => /^2 personas miraron/.test(x.text)));
  assert.match(a.text, /Remera manga larga: 2/); assert.equal(a.disable_notification, true);
});
