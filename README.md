# Tienda por encargo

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

## Archivos

- `server.js`: rutas, sesión del panel y seguridad
- `src/pedidos.js`: estados, margen y métricas
- `src/mercadopago.js`: links de pago y avisos
- `src/tienda.js`, `src/admin.js`: páginas
- `data/`: base de datos y fotos. No se sube a GitHub; hay que hacerle copia de seguridad

## Antes de abrir al público

- Reemplazar los productos de ejemplo por productos reales, con fotos autorizadas por el proveedor
- Completar los datos del vendedor y revisar los textos legales con un contador o abogado
- Hacer un pago real de prueba con Mercado Pago
- Poner `MODO_PRUEBA=0`, y `DETRAS_DE_PROXY=1` si el hosting usa un proxy
