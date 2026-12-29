import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';

if (!process.env.NODE_TEST_CONTEXT && existsSync('.env')) process.loadEnvFile('.env');
const e = process.env;

const numero = (nombre, porDefecto) => {
  const n = Number(e[nombre] || porDefecto);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${nombre} tiene que ser un número positivo`);
  return n;
};

export const config = {
  puerto: numero('PORT', 3000),
  urlBase: (e.URL_BASE || 'http://localhost:3000').replace(/\/$/, ''),
  tienda: e.NOMBRE_TIENDA || 'Off South Hype',
  claveAdmin: e.ADMIN_CLAVE || randomBytes(6).toString('hex'),
  claveGenerada: !e.ADMIN_CLAVE,
  prueba: e.MODO_PRUEBA !== '0',
  envio: Math.round(numero('ENVIO_ARS', 8000)),
  comisionMP: numero('MP_COMISION', 6.29),
  mpToken: e.MP_ACCESS_TOKEN || '',
  mpApi: e.MP_API || 'https://api.mercadopago.com',
  tgToken: e.TELEGRAM_TOKEN || '',
  tgChat: e.TELEGRAM_CHAT || '',
  tgApi: e.TELEGRAM_API || 'https://api.telegram.org',
  tgVisitasMin: numero('TELEGRAM_VISITAS_MIN', 15),
  datos: e.DATOS || 'data',
  razon: e.VENDEDOR_RAZON || '',
  cuit: e.VENDEDOR_CUIT || '',
  contacto: e.VENDEDOR_CONTACTO || '',
};
