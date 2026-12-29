# Off South Hype

Tienda de ropa sin stock propio: el cliente encarga, se confirma el stock con el proveedor y recién ahí se cobra.

## Probarla

Hace falta Node 22.13 o más nuevo. No hay que instalar nada más.

```bash
npm start
```

La tienda queda en http://localhost:3000 y el panel en http://localhost:3000/admin. La contraseña aparece en la terminal. Para fijar una, copiar `.env.example` como `.env` y completar `ADMIN_CLAVE`.

## Recorrido de un pedido

1. **Consultando stock:** entró el encargo. No se cobró nada.
2. **Esperando pago:** se confirmó el stock y el cliente ve el botón de pago.
3. **Pagado:** hay que comprar la prenda al proveedor.
4. **Comprado, despachado, entregado.**

Puede terminar en **cancelado** (antes de pagar) o **devuelto** (después).

Con `MP_ACCESS_TOKEN` el link de pago se crea solo y el pago se acredita solo. Para la acreditación, `URL_BASE` tiene que ser una dirección pública con https. Sin token, el link se pega a mano y el pago se marca a mano.

## Avisos por Telegram

Avisa cada encargo, pago, cambio de estado y arrepentimiento. Las visitas llegan agrupadas cada 15 minutos y sin sonido.

1. En Telegram, abrir **@BotFather**, mandar `/newbot` y seguir los pasos. Devuelve un token.
2. Pegarlo en `.env` como `TELEGRAM_TOKEN=...`. Es una clave: no compartirla.
3. Abrir el bot nuevo, tocar **Iniciar** y escribirle "hola". Para que lo vean varias personas, agregarlo a un grupo y escribir `/start` ahí.
4. Correr `npm run telegram`. Muestra la línea `TELEGRAM_CHAT=...` para agregar al `.env`.
5. Correrlo otra vez: manda un aviso de prueba. Después, reiniciar la tienda.

## Cargar fotos

En el panel, **Productos** > el producto > **Agregar fotos**. La portada se elige ahí mismo. La segunda foto aparece al pasar el mouse. Conviene que sean verticales (4:5), de al menos 1200 px de ancho. Usar sólo fotos propias o autorizadas por el proveedor.

## Diseño

Negro, grises gastados y trama de fotocopia, con poco texto. El color lo pone la ropa. Los estilos de la tienda están en `public/estilo.css`; el panel usa `public/panel.css`, aparte. `logo.png` tiene los 16 cuadros de la animación del logo, uno debajo del otro; `horizonte.png` es la cordillera de la entrada y `papel.png`, el fondo de las prendas. El eslogan se cambia en `LEMA`, en `src/tienda.js`.

## Archivos

- `server.js`: rutas, sesión del panel y seguridad
- `src/pedidos.js`: estados, margen y métricas
- `src/mercadopago.js`: links de pago y avisos
- `src/telegram.js`: avisos
- `src/tienda.js`, `src/admin.js`: páginas
- `data/`: base de datos y fotos. No se sube a GitHub; hay que hacerle copia de seguridad

## Antes de abrir al público

- Reemplazar los productos de ejemplo por productos reales, con fotos autorizadas por el proveedor
- Completar los datos del vendedor y revisar los textos legales con un contador o abogado
- Hacer un pago real de prueba con Mercado Pago
- Poner `MODO_PRUEBA=0`, y `DETRAS_DE_PROXY=1` si el hosting usa un proxy
