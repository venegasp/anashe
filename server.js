import http from 'node:http';
import { createHmac, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { config } from './src/config.js';
import { db, sembrar, slug, fotosDe } from './src/db.js';
import * as P from './src/pedidos.js';
import { avisarVisita } from './src/telegram.js';
import * as mp from './src/mercadopago.js';
import { DIBUJOS } from './src/dibujos.js';
import * as T from './src/tienda.js';
import * as A from './src/admin.js';

const { Aviso } = P;
const publico = new URL('./public/', import.meta.url);
const TIPOS = { css: 'text/css; charset=utf-8', woff2: 'font/woff2', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const ESTATICOS = new Set(['estilo.css', 'panel.css', 'archivo.woff2', 'silkscreen.woff2', 'silkscreen-bold.woff2', 'cartel.png', 'cartel-cel.png', 'logo.png', ...DIBUJOS.map((d) => `prendas/${d}.png`)]);

class Respuesta { constructor(cuerpo, estado = 200, cab = {}) { Object.assign(this, { cuerpo, estado, cab }); } }
const ir = (a, cab = {}) => new Respuesta('', 303, { location: a, ...cab });
const noEsta = () => new Respuesta(T.mensaje('No encontramos esa página', 'Puede que el producto ya no esté disponible.'), 404);

// --- Entrada de datos ---
async function formulario(req, max = 64 * 1024) {
  const partes = []; let n = 0;
  for await (const x of req) { if ((n += x.length) > max) throw new Respuesta(T.mensaje('Es demasiado grande', 'Probá con un archivo más liviano.'), 413, { connection: 'close' }); partes.push(x); }
  try {
    return await new Request('http://x', { method: 'POST', body: Buffer.concat(partes), headers: { 'content-type': req.headers['content-type'] ?? '' } }).formData();
  } catch { throw new Respuesta(T.mensaje('No pudimos leer el formulario', 'Volvé atrás y probá de nuevo.'), 400); }
}
const cookies = (req) => Object.fromEntries((req.headers.cookie ?? '').split(/;\s*/).map((c) => c.split('=')).filter((c) => c.length === 2));
const segura = config.urlBase.startsWith('https://') ? '; Secure' : '';
const cookie = (n, v, seg, resto = '') => `${n}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seg}${segura}${resto}`;

// --- Sesión del panel: cookie firmada. Cambiar la contraseña cierra las sesiones. ---
const HORAS = 12;
const firma = (v) => createHmac('sha256', 'panel:' + config.claveAdmin).update(v).digest('hex');
const iguales = (a, b) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
const nuevaSesion = () => { const v = String(Date.now() + HORAS * 3600e3); return `${v}.${firma(v)}`; };
function esAdmin(req) {
  const [v, f] = (cookies(req).panel ?? '').split('.');
  return !!f && iguales(f, firma(v)) && Number(v) > Date.now();
}

// --- Límite de intentos por IP, en memoria ---
const intentos = new Map();
function limitar(req, clave, max, minutos) {
  const k = clave + ip(req), ahora = Date.now();
  const lista = (intentos.get(k) ?? []).filter((t) => t > ahora - minutos * 60e3);
  if (lista.length >= max) throw new Respuesta(T.mensaje('Demasiados intentos', 'Esperá unos minutos y probá de nuevo.'), 429);
  lista.push(ahora); intentos.set(k, lista);
}
setInterval(() => { const h = Date.now() - 3600e3; for (const [k, l] of intentos) if (l.at(-1) < h) intentos.delete(k); }, 600e3).unref();
// Detrás de un hosting, la IP real es la última que agrega su proxy.
const ip = (req) => (process.env.DETRAS_DE_PROXY === '1' && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress;

// --- Estudio de mercado ---
const origenDe = (req) => (/^[a-z0-9_-]{1,30}$/.test(cookies(req).origen ?? '') ? cookies(req).origen : 'directo');
const BOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|curl|headlesschrome-lighthouse/i;
function contarVisita(req, producto) {
  if (esAdmin(req) || BOT.test(req.headers['user-agent'] ?? 'bot')) return {};
  const previo = cookies(req).v;
  const v = /^[0-9a-f]{16}$/.test(previo ?? '') ? previo : randomBytes(8).toString('hex');
  const r = db.prepare('INSERT OR IGNORE INTO visitas (producto_id, visitante, origen) VALUES (?,?,?)').run(producto.id, v, origenDe(req));
  if (r.changes) avisarVisita(v, producto.nombre, origenDe(req));
  return { 'set-cookie': [cookie('v', v, 90 * 86400)] };
}

// --- Productos (panel) ---
const EXT = (b) => b.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? 'jpg'
  : b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? 'png'
  : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null;

async function guardarProducto(actual, f) {
  const d = { ...actual, activo: f.has('activo') ? 1 : 0, destacado: f.has('destacado') ? 1 : 0 };
  for (const k of ['nombre', 'categoria', 'descripcion', 'talles', 'proveedor', 'proveedor_url', 'dibujo', 'color']) d[k] = String(f.get(k) ?? '').trim();
  for (const k of ['precio', 'costo', 'dias_min', 'dias_max']) d[k] = Number(f.get(k) || NaN);
  const error = (m) => new Respuesta(A.producto(d, m), 422);
  d.talles = [...new Set(d.talles.split(',').map((t) => t.trim()).filter(Boolean))].join(',');
  if (!d.nombre || !d.categoria || !d.talles) return error('Completá nombre, categoría y talles.');
  if (f.get('costo') === '0') d.costo = 0;
  if (![d.precio, d.costo, d.dias_min, d.dias_max].every((n) => Number.isSafeInteger(n) && n >= 0) || d.precio < 1) return error('Precio, costo y días van en números enteros.');
  if (d.dias_max < d.dias_min) return error('El plazo máximo no puede ser menor al mínimo.');
  if (d.proveedor_url && !/^https?:\/\//.test(d.proveedor_url)) return error('El link del proveedor tiene que empezar con https://');
  const quitar = f.getAll('quitar'), portada = f.get('portada');
  const quedan = fotosDe(actual).filter((x) => !quitar.includes(x)).sort((a, b) => (b === portada) - (a === portada));
  const nuevas = [];
  for (const x of f.getAll('foto')) {
    if (typeof x === 'string' || !x.size) continue;
    const b = Buffer.from(await x.arrayBuffer()), ext = EXT(b);
    if (!ext) return error('Las fotos tienen que ser JPG, PNG o WebP.');
    if (b.length > 5 * 1024 * 1024) return error('Cada foto puede pesar hasta 5 MB.');
    nuevas.push([`${randomBytes(8).toString('hex')}.${ext}`, b]);
  }
  if (quedan.length + nuevas.length > 8) return error('Son hasta 8 fotos por producto.');
  for (const [nombre, b] of nuevas) await writeFile(join(config.datos, 'fotos', nombre), b);
  d.foto = [...quedan, ...nuevas.map((x) => x[0])].join(',');
  const cols = ['nombre', 'categoria', 'descripcion', 'talles', 'precio', 'costo', 'dias_min', 'dias_max', 'proveedor', 'proveedor_url', 'foto', 'dibujo', 'color', 'activo', 'destacado'];
  if (d.destacado) db.exec('UPDATE productos SET destacado=0');
  const vals = cols.map((c) => d[c] ?? '');
  if (actual.id) db.prepare(`UPDATE productos SET ${cols.map((c) => `${c}=?`)} WHERE id=?`).run(...vals, actual.id);
  else {
    let s = slug(d.nombre);
    if (db.prepare('SELECT 1 FROM productos WHERE slug=?').get(s)) s += '-' + randomBytes(2).toString('hex');
    db.prepare(`INSERT INTO productos (slug,${cols}) VALUES (?${',?'.repeat(cols.length)})`).run(s, ...vals);
  }
  for (const x of quitar) if (fotosDe(actual).includes(x)) await rm(join(config.datos, 'fotos', x), { force: true });
  return ir('/admin/productos');
}

// --- Rutas ---
async function atender(req) {
  const url = new URL(req.url, 'http://x'), ruta = url.pathname, post = req.method === 'POST';
  if (!post && req.method !== 'GET' && req.method !== 'HEAD') return new Respuesta('', 405);
  let m;

  if (!post && ESTATICOS.has(ruta.slice(1)))
    return new Respuesta(await readFile(new URL(ruta.slice(1), publico)), 200, { 'content-type': TIPOS[ruta.split('.').at(-1)], 'cache-control': ruta.endsWith('css') ? 'no-cache' : 'public, max-age=604800' });
  if (!post && (m = ruta.match(/^\/fotos\/([0-9a-f]{16}\.(jpg|png|webp))$/)))
    return readFile(join(config.datos, 'fotos', m[1])).then((b) => new Respuesta(b, 200, { 'content-type': TIPOS[m[2]], 'cache-control': 'public, max-age=31536000, immutable' }), noEsta);

  if (post && ruta === '/avisos/mercadopago') {
    const tipo = url.searchParams.get('type') ?? url.searchParams.get('topic');
    limitar(req, 'mp', 300, 1);
    if (tipo === 'payment') await mp.procesarAviso(url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? '');
    return new Respuesta('ok', 200, { 'content-type': 'text/plain' });
  }
  // Un formulario enviado desde otro sitio no se acepta.
  if (post && req.headers.origin && req.headers.origin !== 'null' && new URL(req.headers.origin).host !== req.headers.host) return new Respuesta('', 403);
  if (post && req.headers['sec-fetch-site'] === 'cross-site') return new Respuesta('', 403);

  if (ruta === '/admin' || ruta.startsWith('/admin/')) return panel(req, ruta, post);

  if (ruta === '/' && !post) {
    const categorias = db.prepare('SELECT DISTINCT categoria c FROM productos WHERE activo=1 ORDER BY c').all().map((x) => x.c);
    const pedida = url.searchParams.get('categoria'), activa = categorias.includes(pedida) ? pedida : '';
    const lista = db.prepare("SELECT * FROM productos WHERE activo=1 AND (?='' OR categoria=?) ORDER BY id").all(activa, activa);
    return new Respuesta(T.inicio(lista, activa, activa ? null : lista.find((p) => p.destacado) ?? lista[0] ?? null));
  }
  if ((m = ruta.match(/^\/producto\/([a-z0-9-]+)$/))) {
    const p = db.prepare('SELECT * FROM productos WHERE slug=? AND activo=1').get(m[1]);
    if (!p) return noEsta();
    const otros = db.prepare('SELECT * FROM productos WHERE activo=1 AND id<>? ORDER BY categoria<>?, id LIMIT 4').all(p.id, p.categoria);
    if (!post) return new Respuesta(T.producto(p, { otros }), 200, contarVisita(req, p));
    const datos = Object.fromEntries(await formulario(req));
    if (datos.web) return ir('/');
    limitar(req, 'encargo', 10, 60);
    try { return ir(`/pedido/${P.crearPedido(p, datos, origenDe(req)).token}`); }
    catch (e) { if (e instanceof Aviso) return new Respuesta(T.producto(p, { error: e.message, datos, otros }), 422); throw e; }
  }
  if (!post && (m = ruta.match(/^\/pedido\/([0-9a-f]{32})$/))) { const p = P.porToken(m[1]); return p ? new Respuesta(T.estadoPedido(p)) : noEsta(); }
  if (!post && ruta === '/como-funciona') return new Respuesta(T.comoFunciona());
  if (ruta === '/arrepentimiento') {
    if (!post) return new Respuesta(T.arrepentimiento({ datos: { pedido: url.searchParams.get('pedido') ?? '' } }));
    const datos = Object.fromEntries(await formulario(req));
    limitar(req, 'arrepentimiento', 10, 60);
    try { return new Respuesta(T.arrepentimiento({ cod: P.arrepentirse(datos.pedido, datos.email, datos.motivo) })); }
    catch (e) { if (e instanceof Aviso) return new Respuesta(T.arrepentimiento({ error: e.message, datos }), 422); throw e; }
  }
  return noEsta();
}

async function panel(req, ruta, post) {
  let m;
  if (post && ruta === '/admin/entrar') {
    limitar(req, 'entrar', 8, 15);
    const clave = String((await formulario(req)).get('clave') ?? '');
    return iguales(clave, config.claveAdmin) ? ir('/admin', { 'set-cookie': [cookie('panel', nuevaSesion(), HORAS * 3600)] }) : new Respuesta(A.entrar('La contraseña no es correcta.'), 401);
  }
  if (!esAdmin(req)) return post ? ir('/admin') : new Respuesta(A.entrar());
  if (post && ruta === '/admin/salir') return ir('/admin', { 'set-cookie': [cookie('panel', '', 0)] });

  if (!post && ruta === '/admin') return new Respuesta(A.pedidos(db.prepare('SELECT * FROM pedidos ORDER BY id DESC').all(), db.prepare('SELECT * FROM arrepentimientos WHERE resuelto=0 ORDER BY id').all()));
  if (!post && ruta === '/admin/estudio') return new Respuesta(A.estudio(P.embudo(), P.porOrigen()));
  if (!post && ruta === '/admin/productos') return new Respuesta(A.productos(db.prepare('SELECT * FROM productos ORDER BY id').all()));
  if (post && (m = ruta.match(/^\/admin\/arrepentimiento\/(\d+)$/))) { db.prepare('UPDATE arrepentimientos SET resuelto=1 WHERE id=?').run(Number(m[1])); return ir('/admin'); }

  if ((m = ruta.match(/^\/admin\/producto\/(nuevo|\d+)$/))) {
    const p = m[1] === 'nuevo' ? { dias_min: 7, dias_max: 12, dibujo: 'remera', color: '#17181c', activo: 1 } : db.prepare('SELECT * FROM productos WHERE id=?').get(Number(m[1]));
    if (!p) return noEsta();
    return post ? guardarProducto(p, await formulario(req, 42 * 1024 * 1024)) : new Respuesta(A.producto(p));
  }
  if ((m = ruta.match(/^\/admin\/pedido\/(\d+)(?:\/(confirmar|estado|costos))?$/))) {
    const p = P.porId(Number(m[1]));
    if (!p) return noEsta();
    const ver = (error, estado = 200) => new Respuesta(A.pedido(P.porId(p.id), db.prepare('SELECT * FROM productos WHERE id=?').get(p.producto_id), db.prepare('SELECT * FROM historial WHERE pedido_id=? ORDER BY id DESC').all(p.id), error), estado);
    if (!post) return m[2] ? noEsta() : ver();
    const f = await formulario(req);
    try {
      if (m[2] === 'confirmar') {
        if (p.estado !== 'nuevo') throw new Aviso('Este pedido ya tenía el pago habilitado.');
        const link = config.mpToken ? await mp.crearLink(p) : String(f.get('link') ?? '').trim();
        if (!/^https:\/\/([a-z0-9-]+\.)*(mpago\.la|mpago\.li|mercadopago\.com\.ar|mercadopago\.com)\//.test(link)) throw new Aviso('El link tiene que ser de Mercado Pago, por ejemplo https://mpago.la/abc123.');
        P.pasarA(p.id, 'a_pagar');
        db.prepare('UPDATE pedidos SET link_pago=? WHERE id=?').run(link, p.id);
      } else if (m[2] === 'estado') {
        const estado = String(f.get('estado')), dato = String(f.get('dato') ?? '').trim().slice(0, 80);
        if (estado === 'a_pagar') throw new Aviso('Para habilitar el pago hace falta el link.');
        P.pasarA(p.id, estado, dato);
        if (dato && estado === 'comprado') db.prepare('UPDATE pedidos SET orden_proveedor=? WHERE id=?').run(dato, p.id);
        if (dato && estado === 'despachado') db.prepare('UPDATE pedidos SET seguimiento=? WHERE id=?').run(dato, p.id);
      } else if (m[2] === 'costos') {
        const [c, e] = ['costo', 'costo_envio'].map((k) => Number(f.get(k) || 0));
        if (![c, e].every((n) => Number.isSafeInteger(n) && n >= 0)) throw new Aviso('Los costos van en pesos enteros.');
        db.prepare('UPDATE pedidos SET costo=?, costo_envio=? WHERE id=?').run(c, e, p.id);
      } else return noEsta();
    } catch (e) { if (e instanceof Aviso) return ver(e.message, 422); throw e; }
    return ir(`/admin/pedido/${p.id}`);
  }
  return noEsta();
}

export const servidor = http.createServer(async (req, res) => {
  let r;
  try { r = await atender(req); } catch (e) {
    if (e instanceof Respuesta) r = e;
    else { console.error(e); r = new Respuesta(T.mensaje('Algo falló de nuestro lado', 'Probá de nuevo en unos minutos.'), 500); }
  }
  const cab = {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin',
    'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'", ...r.cab,
  };
  const origen = new URL(req.url, 'http://x').searchParams.get('origen')?.toLowerCase();
  if (origen && /^[a-z0-9_-]{1,30}$/.test(origen)) cab['set-cookie'] = [...(cab['set-cookie'] ?? []), cookie('origen', origen, 30 * 86400)];
  res.writeHead(r.estado, cab);
  res.end(req.method === 'HEAD' ? undefined : r.cuerpo instanceof Uint8Array ? r.cuerpo : String(r.cuerpo));
});

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  sembrar();
  servidor.listen(config.puerto, () => {
    console.log(`Tienda: http://localhost:${config.puerto}\nPanel:  http://localhost:${config.puerto}/admin`);
    if (config.claveGenerada) console.log(`Contraseña del panel (temporal): ${config.claveAdmin}`);
  });
}
