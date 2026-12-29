import { html, pesos, fecha } from './html.js';
import { config } from './config.js';
import { dibujo, fondo, textoSobre } from './dibujos.js';
import { fotosDe } from './db.js';
import { ESTADOS, PROVINCIAS, total, codigo } from './pedidos.js';

export function pagina(titulo, cuerpo, { privada = false, descripcion = '', color = '' } = {}) {
  return html`<!doctype html>
<html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${titulo ? `${titulo} · ${config.tienda}` : `${config.tienda}, ropa por encargo`}</title>
<meta name="description" content="${descripcion || 'Ropa por encargo con envío a todo el país. Confirmamos el stock antes de cobrarte.'}">
${(privada || config.prueba) && html`<meta name="robots" content="noindex">`}
<link rel="preload" href="/archivo.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/estilo.css"></head>
<body>
${config.prueba && html`<p class="prueba">Tienda en prueba: los productos y precios son de ejemplo.</p>`}
<header class="cabeza" ${color && html`style="background:${color};color:${textoSobre(color)}"`}><a class="marca" href="/">${config.tienda}</a>
<nav><a href="/como-funciona">Cómo funciona</a><a href="/arrepentimiento">Botón de arrepentimiento</a></nav></header>
<main>${cuerpo}</main>
<footer class="pie"><div>${config.razon && html`<p>${config.razon}${config.cuit && ` · CUIT ${config.cuit}`}</p>`}${config.contacto && html`<p>${config.contacto}</p>`}
<p>Precios en pesos argentinos, IVA incluido.</p></div>
<nav><a href="/como-funciona">Entregas y cambios</a><a href="/arrepentimiento">Botón de arrepentimiento</a><a href="https://www.argentina.gob.ar/justicia/derechofacil/leysimple/defensa-del-consumidor" rel="noopener">Defensa del consumidor</a></nav></footer>
</body></html>`;
}

const foto = (p, archivo, prioridad, alt = p.nombre) => html`<img src="/fotos/${archivo}" alt="${alt}" ${prioridad ? '' : html`loading="lazy"`}>`;
const imagen = (p, prioridad) => (p.foto ? foto(p, fotosDe(p)[0], prioridad) : dibujo(p));

const tarjetas = (lista, prioridad = 0) => html`<ul class="grilla">${lista.map((p, i) => html`<li><a href="/producto/${p.slug}">
<div class="foto" style="background:${fondo(p)}">${imagen(p, i < prioridad)}${fotosDe(p)[1] && html`<span class="otra">${foto(p, fotosDe(p)[1], false, '')}</span>`}</div>
<div class="pie-foto"><h3>${p.nombre}</h3><p class="precio">${pesos(p.precio)}</p></div><p class="nota">${p.talles.split(',').join('  ')}</p></a></li>`)}</ul>`;

export function inicio(productos, categorias, activa, destacado) {
  const c = destacado && fondo(destacado);
  return pagina(activa, html`
${destacado ? html`<section class="portada" style="background:${c};color:${textoSobre(c)}"><div class="portada-texto"><h1>Elegís vos,<br>la conseguimos<br>nosotros.</h1>
<p>Encargás sin pagar. Cuando confirmamos que hay stock en tu talle, te mandamos el link de pago.</p></div>
<a class="portada-prenda ${destacado.foto ? 'con-foto' : ''}" href="/producto/${destacado.slug}">${imagen(destacado, true)}<span><strong>${destacado.nombre}</strong> ${pesos(destacado.precio)}</span></a></section>`
    : html`<h1 class="titulo">${activa || 'Catálogo'}</h1>`}
<nav class="filtros" aria-label="Categorías"><a href="/" ${!activa && html`aria-current="page"`}>Todo</a>
${categorias.map((c) => html`<a href="/?categoria=${encodeURIComponent(c)}" ${c === activa && html`aria-current="page"`}>${c}</a>`)}</nav>
${tarjetas(productos, destacado ? 0 : 4)}
${!productos.length && html`<p>No hay productos en esta categoría. <a href="/">Ver todo</a></p>`}
${!activa && html`<section class="como"><h2>Cómo se encarga</h2><ol>
<li><strong>Elegís prenda y talle</strong><p>Dejás tu dirección. No pagás nada todavía.</p></li>
<li><strong>Confirmamos el stock</strong><p>Le preguntamos al proveedor y te avisamos por WhatsApp.</p></li>
<li><strong>Pagás y te llega</strong><p>Con Mercado Pago, y al plazo que figura en cada prenda.</p></li></ol></section>`}`, { color: c });
}

const campo = (n, etiqueta, d, extra) => html`<label>${etiqueta}<input name="${n}" value="${d[n]}" required ${extra}></label>`;

export function producto(p, { error = '', datos = {}, otros = [] } = {}) {
  const fotos = fotosDe(p);
  const talles = p.talles.split(',');
  const elegido = datos.talle ?? (talles.length === 1 ? talles[0] : '');
  return pagina(p.nombre, html`
<div class="ficha"><div class="galeria ${fotos.length > 1 ? 'varias' : ''}" ${fotos.length > 1 && html`tabindex="0" role="region" aria-label="Fotos de ${p.nombre}"`}>${fotos.length
    ? fotos.map((f, i) => html`<div class="foto" style="background:${fondo(p)}">${foto(p, f, i === 0, `${p.nombre}, foto ${i + 1} de ${fotos.length}`)}</div>`)
    : html`<div class="foto" style="background:${fondo(p)}">${dibujo(p)}</div>`}</div>
<div class="detalle"><p class="miga"><a href="/?categoria=${encodeURIComponent(p.categoria)}">${p.categoria}</a></p>
<h1>${p.nombre}</h1><p class="precio">${pesos(p.precio)}</p><p>${p.descripcion}</p>
<form method="post" action="/producto/${p.slug}#encargo" id="encargo">
${error && html`<p class="error" role="alert">${error}</p>`}
<fieldset class="talles"><legend>Talle</legend>${talles.map((t) => html`<label><input type="radio" name="talle" value="${t}" required ${t === elegido && html`checked`}><span>${t}</span></label>`)}</fieldset>
<dl class="cuenta"><div><dt>Prenda</dt><dd>${pesos(p.precio)}</dd></div><div><dt>Envío a todo el país</dt><dd>${pesos(config.envio)}</dd></div>
<div class="total"><dt>Total</dt><dd>${pesos(p.precio + config.envio)}</dd></div><div><dt>Llega en</dt><dd>${p.dias_min} a ${p.dias_max} días hábiles desde el pago</dd></div></dl>
<fieldset class="datos"><legend>A dónde te lo mandamos</legend>
${campo('nombre', 'Nombre y apellido', datos, html`autocomplete="name" maxlength="80"`)}
${campo('email', 'Email', datos, html`type="email" autocomplete="email" maxlength="120"`)}
${campo('telefono', 'WhatsApp, con código de área', datos, html`type="tel" autocomplete="tel-national" maxlength="30"`)}
${campo('direccion', 'Calle, número y piso', datos, html`autocomplete="street-address" maxlength="160"`)}
<div class="par">${campo('ciudad', 'Ciudad', datos, html`autocomplete="address-level2" maxlength="80"`)}
${campo('cp', 'Código postal', datos, html`autocomplete="postal-code" maxlength="10"`)}</div>
<label>Provincia<select name="provincia" required autocomplete="address-level1"><option value="">Elegir</option>${PROVINCIAS.map((x) => html`<option ${x === datos.provincia && html`selected`}>${x}</option>`)}</select></label>
<label>Comentario (opcional)<textarea name="comentario" rows="2" maxlength="500">${datos.comentario}</textarea></label>
<label class="trampa" aria-hidden="true">Web<input name="web" tabindex="-1" autocomplete="off"></label></fieldset>
<button>Encargar</button><p class="nota">Ahora no se cobra nada. Usamos tus datos sólo para gestionar este pedido.</p>
</form></div></div>
${otros.length > 0 && html`<section class="otros"><h2>Más para ver</h2>${tarjetas(otros)}</section>`}`, { descripcion: `${p.nombre}. ${p.descripcion}` });
}

const PASOS = ['nuevo', 'a_pagar', 'pagado', 'comprado', 'despachado', 'entregado'];
const AHORA = {
  nuevo: 'Estamos consultando si hay stock en tu talle. Te escribimos por WhatsApp apenas lo sepamos. Todavía no pagaste nada.',
  a_pagar: 'Hay stock en tu talle. Con el pago hacemos la compra.',
  pagado: 'Recibimos tu pago. Ahora compramos la prenda.',
  comprado: 'Ya compramos tu prenda. Falta que la despachen.',
  despachado: 'Tu pedido está en camino.',
  entregado: 'Pedido entregado.',
  cancelado: 'Este pedido se canceló y no tiene ningún cobro pendiente.',
  devuelto: 'Este pedido se devolvió.',
};

export function estadoPedido(p) {
  const i = PASOS.indexOf(p.estado);
  return pagina(`Pedido ${codigo(p)}`, html`<div class="angosta">
<h1>Pedido ${codigo(p)}</h1><p class="ahora">${AHORA[p.estado]}</p>
${p.estado === 'a_pagar' && p.link_pago && html`<p><a class="boton" href="${p.link_pago}">Pagar ${pesos(total(p))}</a></p>`}
${p.seguimiento && html`<p>Código de seguimiento: <strong>${p.seguimiento}</strong></p>`}
${i >= 0 && html`<ol class="pasos">${PASOS.map((s, n) => html`<li class="${n < i ? 'hecho' : ''}" ${n === i && html`aria-current="step"`}>${ESTADOS[s]}</li>`)}</ol>`}
<dl class="cuenta"><div><dt>${p.producto_nombre}, talle ${p.talle}</dt><dd>${pesos(p.precio)}</dd></div><div><dt>Envío a ${p.ciudad}, ${p.provincia}</dt><dd>${pesos(p.envio)}</dd></div>
<div class="total"><dt>Total</dt><dd>${pesos(total(p))}</dd></div><div><dt>Plazo</dt><dd>${p.dias_min} a ${p.dias_max} días hábiles desde el pago</dd></div><div><dt>Encargado</dt><dd>${fecha(p.creado)}</dd></div></dl>
<p class="nota">Guardá esta página: es donde seguís tu pedido. Si cambiaste de idea, usá el <a href="/arrepentimiento?pedido=${codigo(p)}">botón de arrepentimiento</a>.</p></div>`, { privada: true });
}

export const comoFunciona = () => pagina('Cómo funciona', html`<div class="angosta texto"><h1>Cómo funciona</h1>
<ol><li><strong>Encargás.</strong> Elegís prenda y talle y dejás tu dirección. No pagás nada.</li>
<li><strong>Confirmamos stock.</strong> Consultamos al proveedor y te avisamos por WhatsApp.</li>
<li><strong>Pagás.</strong> Te mandamos un link de Mercado Pago por el total que viste al encargar.</li>
<li><strong>Te llega.</strong> Compramos la prenda y va a tu dirección en el plazo que figura en el producto.</li></ol>
<h2>Si no hay stock</h2><p>Te avisamos y el pedido se cancela. Como todavía no pagaste, no hay nada que devolver.</p>
<h2>Cambios y devoluciones</h2><p>Tenés 10 días corridos desde que recibís la prenda para arrepentirte de la compra, sin dar motivos. Te devolvemos lo que pagaste y el envío de vuelta corre por nuestra cuenta. La prenda tiene que estar sin uso.</p>
<p><a class="boton" href="/arrepentimiento">Botón de arrepentimiento</a></p></div>`);

export const arrepentimiento = ({ error, datos = {}, cod } = {}) => pagina('Botón de arrepentimiento', html`<div class="angosta">
${cod ? html`<h1>Recibimos tu solicitud</h1><p>Tu código de trámite es <strong>${cod}</strong>. Guardalo.</p><p>Te contactamos por los datos de tu pedido para coordinar la devolución.</p>`
  : html`<h1>Botón de arrepentimiento</h1><p>Podés cancelar tu compra hasta 10 días corridos después de recibirla. No hace falta que expliques por qué.</p>
<form method="post" action="/arrepentimiento">${error && html`<p class="error" role="alert">${error}</p>`}
<fieldset class="datos">${campo('pedido', 'Código del pedido (AN-1234)', datos, html`maxlength="20"`)}${campo('email', 'Email con el que encargaste', datos, html`type="email" autocomplete="email" maxlength="120"`)}
<label>Motivo (opcional)<textarea name="motivo" rows="3" maxlength="500">${datos.motivo}</textarea></label></fieldset><button>Cancelar mi compra</button></form>`}</div>`);

export const mensaje = (titulo, texto) => pagina(titulo, html`<div class="angosta"><h1>${titulo}</h1><p>${texto}</p><p><a href="/">Volver a la tienda</a></p></div>`, { privada: true });
