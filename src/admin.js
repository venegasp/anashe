import { html, pesos, fecha } from './html.js';
import { config } from './config.js';
import { dibujo, fondo, DIBUJOS } from './dibujos.js';
import { fotosDe } from './db.js';
import { ESTADOS, siguientes, total, margen, codigo, comisionDe } from './pedidos.js';

const marco = (titulo, cuerpo, activa) => html`<!doctype html>
<html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${titulo} · Panel</title><link rel="stylesheet" href="/estilo.css"></head><body class="panel">
<header class="cabeza"><a class="marca" href="/admin">${config.tienda}</a>${activa && html`<nav>
${[['/admin', 'Pedidos'], ['/admin/productos', 'Productos'], ['/admin/estudio', 'Estudio de mercado']].map(([u, t]) => html`<a href="${u}" ${t === activa && html`aria-current="page"`}>${t}</a>`)}
<a href="/">Ver tienda</a><form method="post" action="/admin/salir"><button class="enlace">Salir</button></form></nav>`}</header><main>${cuerpo}</main></body></html>`;

export const entrar = (error) => marco('Entrar', html`<div class="angosta"><h1>Panel</h1><form method="post" action="/admin/entrar">
${error && html`<p class="error" role="alert">${error}</p>`}<fieldset class="datos"><label>Contraseña<input type="password" name="clave" required autofocus autocomplete="current-password"></label></fieldset><button>Entrar</button></form></div>`);

const tabla = (cabezas, filas) => html`<div class="tabla"><table><thead><tr>${cabezas.map((c) => html`<th class="${c.startsWith('#') ? 'n' : ''}">${c.replace('#', '')}</th>`)}</tr></thead><tbody>${filas}</tbody></table></div>`;

export function pedidos(lista, arrepentidos) {
  const pagos = lista.filter((p) => p.pagado_en && p.estado !== 'devuelto');
  const suma = (f) => pagos.reduce((s, p) => s + f(p), 0);
  const cuenta = (e) => lista.filter((p) => p.estado === e).length;
  return marco('Pedidos', html`<h1>Pedidos</h1>
<dl class="cifras"><div><dt>Consultar stock</dt><dd>${cuenta('nuevo')}</dd></div><div><dt>Comprar al proveedor</dt><dd>${cuenta('pagado')}</dd></div>
<div><dt>Ventas cobradas</dt><dd>${pesos(suma(total))}</dd></div><div><dt>Margen antes de impuestos y publicidad</dt><dd>${pesos(suma(margen))}</dd></div></dl>
${arrepentidos.length > 0 && html`<section class="alerta"><h2>Arrepentimientos sin resolver</h2><ul>${arrepentidos.map((a) => html`<li><span>${a.codigo} · ${a.pedido_id ? html`<a href="/admin/pedido/${a.pedido_id}">${a.pedido_ref}</a>` : html`${a.pedido_ref} (código y email no coinciden)`} · ${a.email} · ${fecha(a.creado)}${a.motivo && ` · ${a.motivo}`}</span>
<form method="post" action="/admin/arrepentimiento/${a.id}"><button class="chico">Marcar resuelto</button></form></li>`)}</ul></section>`}
${lista.length ? tabla(['Pedido', 'Fecha', 'Cliente', 'Prenda', 'Estado', '#Total', '#Margen'], lista.map((p) => html`<tr><td><a href="/admin/pedido/${p.id}">${codigo(p)}</a></td><td>${fecha(p.creado)}</td><td>${p.nombre}<br><small>${p.ciudad}, ${p.provincia}</small></td><td>${p.producto_nombre}<br><small>Talle ${p.talle}</small></td><td><span class="estado ${p.estado}">${ESTADOS[p.estado]}</span></td><td class="n">${pesos(total(p))}</td><td class="n">${pesos(margen(p))}</td></tr>`))
    : html`<p>Todavía no hay encargos. Cuando entre uno, aparece acá.</p>`}`, 'Pedidos');
}

/** Número argentino en el formato que usa wa.me. */
export function whatsapp(tel) {
  let d = tel.replace(/\D/g, '').replace(/^00/, '');
  if (d.startsWith('54') && d.length > 11) d = d.slice(2).replace(/^9/, '');
  return '549' + d.replace(/^0/, '');
}

const TEXTO_WA = {
  nuevo: (p) => `Hola ${p.nombre.split(' ')[0]}, recibimos tu encargo ${codigo(p)}. Estamos consultando el stock.`,
  a_pagar: (p, u) => `Hola ${p.nombre.split(' ')[0]}, hay stock de ${p.producto_nombre} en talle ${p.talle}. El total es ${pesos(total(p))}. Podés pagar desde acá: ${u}`,
  cancelado: (p) => `Hola ${p.nombre.split(' ')[0]}, no pudimos conseguir ${p.producto_nombre} en talle ${p.talle}, así que cancelamos el pedido ${codigo(p)}. No se te cobró nada.`,
};
const BOTON = { pagado: 'Marcar como pagado', comprado: 'Ya lo compré', despachado: 'Marcar despachado', entregado: 'Marcar entregado', cancelado: 'Cancelar pedido', devuelto: 'Registrar devolución' };
const enlaceSeguro = (u) => (/^https?:\/\//.test(u) ? u : '');

export function pedido(p, producto, historial, error) {
  const url = `${config.urlBase}/pedido/${p.token}`;
  const wa = (TEXTO_WA[p.estado] ?? ((x, u) => `Hola ${x.nombre.split(' ')[0]}, tu pedido ${codigo(x)} está en estado "${ESTADOS[x.estado]}". Lo seguís acá: ${u}`))(p, url);
  const accion = `/admin/pedido/${p.id}`;
  const prov = enlaceSeguro(producto.proveedor_url);
  return marco(codigo(p), html`<p class="miga"><a href="/admin">Pedidos</a></p><h1>${codigo(p)} <span class="estado ${p.estado}">${ESTADOS[p.estado]}</span></h1>
${error && html`<p class="error" role="alert">${error}</p>`}
<div class="columnas"><div>
<section><h2>Qué sigue</h2>
${p.estado === 'nuevo' && html`<p>Consultá si hay stock de <strong>${p.producto_nombre}, talle ${p.talle}</strong>${prov && html` en <a href="${prov}" rel="noopener noreferrer" target="_blank">${producto.proveedor || 'el proveedor'}</a>`}.</p>
<form method="post" action="${accion}/confirmar">${config.mpToken ? html`<p class="nota">El link de Mercado Pago se crea solo.</p>` : html`<label>Link de pago de Mercado Pago<input type="url" name="link" placeholder="https://mpago.la/..." required></label>`}<button>Hay stock: habilitar pago</button></form>`}
${p.estado === 'pagado' && html`<p>Compralo${prov && html` en <a href="${prov}" rel="noopener noreferrer" target="_blank">${producto.proveedor || 'el proveedor'}</a>`} con esta dirección de entrega.</p>`}
${siguientes(p.estado).filter((s) => s !== 'a_pagar').map((s) => html`<form method="post" action="${accion}/estado"><input type="hidden" name="estado" value="${s}">
${s === 'comprado' && html`<label>Número de orden del proveedor<input name="dato" maxlength="80"></label>`}${s === 'despachado' && html`<label>Código de seguimiento<input name="dato" maxlength="80"></label>`}
<button class="${['cancelado', 'devuelto'].includes(s) ? 'secundario' : ''}">${BOTON[s]}</button></form>`)}
${!siguientes(p.estado).length && html`<p>Este pedido está cerrado.</p>`}
<p><a class="boton secundario" href="https://wa.me/${whatsapp(p.telefono)}?text=${encodeURIComponent(wa)}" target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a></p></section>
<section><h2>Entrega</h2><address>${p.nombre}<br>${p.direccion}<br>${p.cp} ${p.ciudad}, ${p.provincia}<br>${p.telefono}<br>${p.email}</address>${p.comentario && html`<p>Comentario: ${p.comentario}</p>`}
<p><a href="/pedido/${p.token}">Ver la página del cliente</a></p></section></div>
<div><section><h2>Números</h2><form method="post" action="${accion}/costos"><dl class="cuenta"><div><dt>Cobrado al cliente</dt><dd>${pesos(total(p))}</dd></div>
<div><dt><label for="costo">Costo de la prenda</label></dt><dd><input id="costo" name="costo" type="number" min="0" value="${p.costo}"></dd></div>
<div><dt><label for="ce">Envío que pagaste</label></dt><dd><input id="ce" name="costo_envio" type="number" min="0" value="${p.costo_envio}"></dd></div>
<div><dt>Comisión de Mercado Pago${!p.pago_id && ' (estimada)'}</dt><dd>${pesos(p.comision)}</dd></div>
<div class="total"><dt>Margen</dt><dd>${pesos(margen(p))}</dd></div></dl><button class="secundario">Guardar costos</button><p class="nota">Antes de impuestos y publicidad.</p></form></section>
<section><h2>Historial</h2><ul class="historial">${historial.map((h) => html`<li><time>${fecha(h.creado)}</time> ${h.texto}</li>`)}</ul>
<p class="nota">Origen: ${p.origen}${p.orden_proveedor && ` · Orden del proveedor: ${p.orden_proveedor}`}${p.seguimiento && ` · Seguimiento: ${p.seguimiento}`}</p></section></div></div>`, 'Pedidos');
}

export const productos = (lista) => marco('Productos', html`<h1>Productos</h1><p><a class="boton" href="/admin/producto/nuevo">Agregar producto</a></p>
${tabla(['', 'Producto', 'Categoría', '#Precio', '#Costo', '#Margen por venta', 'Visible'], lista.map((p) => html`<tr><td><div class="mini" style="background:${fondo(p)}">${p.foto ? html`<img src="/fotos/${fotosDe(p)[0]}" alt="">` : dibujo(p)}</div></td><td><a href="/admin/producto/${p.id}">${p.nombre}</a></td><td>${p.categoria}</td><td class="n">${pesos(p.precio)}</td><td class="n">${pesos(p.costo)}</td><td class="n">${pesos(p.precio + config.envio - p.costo - config.envio - comisionDe(p.precio + config.envio))}</td><td>${p.activo ? 'Sí' : 'No'}</td></tr>`))}
<p class="nota">El margen descuenta la comisión de Mercado Pago (${String(config.comisionMP).replace('.', ',')}% + IVA) y supone que el envío te cuesta lo mismo que cobrás.</p>`, 'Productos');

export function producto(p, error) {
  const c = (n, t, extra) => html`<label>${t}<input name="${n}" value="${p[n]}" ${extra}></label>`;
  return marco(p.id ? p.nombre : 'Producto nuevo', html`<div class="angosta"><p class="miga"><a href="/admin/productos">Productos</a></p><h1>${p.id ? p.nombre : 'Producto nuevo'}</h1>
<form method="post" action="/admin/producto/${p.id ?? 'nuevo'}" enctype="multipart/form-data">${error && html`<p class="error" role="alert">${error}</p>`}<fieldset class="datos">
${c('nombre', 'Nombre', html`required maxlength="100"`)}${c('categoria', 'Categoría', html`required maxlength="40"`)}
<label>Descripción<textarea name="descripcion" rows="3" maxlength="1000">${p.descripcion}</textarea></label>${c('talles', 'Talles, separados por coma', html`required`)}
<div class="par">${c('precio', 'Precio de venta', html`type="number" min="1" required`)}${c('costo', 'Lo que te cuesta', html`type="number" min="0" required`)}</div>
<div class="par">${c('dias_min', 'Días hábiles, mínimo', html`type="number" min="1" required`)}${c('dias_max', 'Días hábiles, máximo', html`type="number" min="1" required`)}</div>
${c('proveedor', 'Proveedor (no se muestra)', html`maxlength="80"`)}${c('proveedor_url', 'Link del producto en el proveedor (no se muestra)', html`type="url"`)}
${p.foto && html`<fieldset class="fotos"><legend>Fotos cargadas</legend>${fotosDe(p).map((f, i) => html`<div><img src="/fotos/${f}" alt="Foto ${i + 1}">
<label class="tilde"><input type="radio" name="portada" value="${f}" ${i === 0 && html`checked`}> Portada</label><label class="tilde"><input type="checkbox" name="quitar" value="${f}"> Quitar</label></div>`)}</fieldset>`}
<label>Agregar fotos (JPG, PNG o WebP, hasta 5 MB cada una, 8 por producto)<input type="file" name="foto" multiple accept="image/jpeg,image/png,image/webp"></label>
<div class="par"><label>Dibujo si no hay foto<select name="dibujo">${DIBUJOS.map((d) => html`<option ${d === p.dibujo && html`selected`}>${d}</option>`)}</select></label>
<div class="par">${c('color', 'Prenda', html`type="color"`)}${c('fondo', 'Fondo', html`type="color"`)}</div></div>
<label class="tilde"><input type="checkbox" name="activo" ${p.activo ? html`checked` : ''}> Visible en la tienda</label>
<label class="tilde"><input type="checkbox" name="destacado" ${p.destacado ? html`checked` : ''}> Mostrar en grande en la portada (reemplaza al actual)</label></fieldset><button>Guardar</button></form></div>`, 'Productos');
}

const pct = (a, b) => (b ? (a / b * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%' : '–');
export const estudio = (emb, origenes) => marco('Estudio de mercado', html`<h1>Estudio de mercado</h1>
<p class="ancho">Una visita es una persona que abrió el producto, contada una vez por día. Si muchos miran y pocos encargan, mirá el precio o las fotos. Si encargan y no pagan, mirá el tiempo de respuesta y el plazo.</p>
<h2>Por producto</h2>${tabla(['Producto', '#Precio', '#Visitas', '#Encargos', '#Encargan', '#Pagos', '#Pagan'], emb.map((p) => html`<tr><td><a href="/admin/producto/${p.id}">${p.nombre}</a></td><td class="n">${pesos(p.precio)}</td><td class="n">${p.visitas}</td><td class="n">${p.encargos}</td><td class="n">${pct(p.encargos, p.visitas)}</td><td class="n">${p.pagos}</td><td class="n">${pct(p.pagos, p.encargos)}</td></tr>`))}
<h2>Por origen</h2>${origenes.length ? tabla(['Origen', '#Visitas', '#Encargos', '#Pagos'], origenes.map((o) => html`<tr><td>${o.origen}</td><td class="n">${o.visitas}</td><td class="n">${o.encargos}</td><td class="n">${o.pagos}</td></tr>`)) : html`<p>Todavía no hay visitas.</p>`}
<p class="nota ancho">Para saber de dónde viene la gente, compartí los links con el origen al final, por ejemplo <code>${config.urlBase}/?origen=instagram</code>.</p>`, 'Estudio de mercado');
