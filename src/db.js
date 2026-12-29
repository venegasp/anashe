import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.js';

mkdirSync(join(config.datos, 'fotos'), { recursive: true });
export const db = new DatabaseSync(config.datos === ':memory:' ? ':memory:' : join(config.datos, 'tienda.db'));

// Todos los importes están en pesos enteros. Las fechas, en UTC.
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS productos (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  categoria TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  talles TEXT NOT NULL,
  precio INTEGER NOT NULL,
  costo INTEGER NOT NULL,
  dias_min INTEGER NOT NULL,
  dias_max INTEGER NOT NULL,
  proveedor TEXT NOT NULL DEFAULT '',
  proveedor_url TEXT NOT NULL DEFAULT '',
  foto TEXT NOT NULL DEFAULT '',
  dibujo TEXT NOT NULL DEFAULT 'remera',
  color TEXT NOT NULL DEFAULT '#17181c',
  fondo TEXT NOT NULL DEFAULT '#c9d3dc',
  activo INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS pedidos (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  producto_id INTEGER NOT NULL REFERENCES productos(id),
  producto_nombre TEXT NOT NULL,
  talle TEXT NOT NULL,
  precio INTEGER NOT NULL,
  envio INTEGER NOT NULL,
  costo INTEGER NOT NULL,
  costo_envio INTEGER NOT NULL DEFAULT 0,
  comision INTEGER NOT NULL,
  dias_min INTEGER NOT NULL,
  dias_max INTEGER NOT NULL,
  estado TEXT NOT NULL DEFAULT 'nuevo',
  nombre TEXT NOT NULL, email TEXT NOT NULL, telefono TEXT NOT NULL,
  direccion TEXT NOT NULL, ciudad TEXT NOT NULL, provincia TEXT NOT NULL, cp TEXT NOT NULL,
  comentario TEXT NOT NULL DEFAULT '',
  link_pago TEXT NOT NULL DEFAULT '',
  pago_id TEXT NOT NULL DEFAULT '',
  pagado_en TEXT,
  orden_proveedor TEXT NOT NULL DEFAULT '',
  seguimiento TEXT NOT NULL DEFAULT '',
  origen TEXT NOT NULL DEFAULT 'directo',
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS historial (
  id INTEGER PRIMARY KEY,
  pedido_id INTEGER NOT NULL REFERENCES pedidos(id),
  texto TEXT NOT NULL,
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS visitas (
  producto_id INTEGER NOT NULL REFERENCES productos(id),
  visitante TEXT NOT NULL,
  dia TEXT NOT NULL DEFAULT (date('now', '-3 hours')),
  origen TEXT NOT NULL,
  PRIMARY KEY (producto_id, visitante, dia)
);
CREATE TABLE IF NOT EXISTS arrepentimientos (
  id INTEGER PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  pedido_ref TEXT NOT NULL,
  pedido_id INTEGER REFERENCES pedidos(id),
  email TEXT NOT NULL,
  motivo TEXT NOT NULL DEFAULT '',
  resuelto INTEGER NOT NULL DEFAULT 0,
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// Columnas agregadas después de la primera versión.
if (!db.prepare('PRAGMA table_info(productos)').all().some((c) => c.name === 'destacado'))
  db.exec('ALTER TABLE productos ADD COLUMN destacado INTEGER NOT NULL DEFAULT 0');

/** Fotos del producto, la portada primero. Se guardan separadas por coma en la columna foto. */
export const fotosDe = (p) => (p.foto ? p.foto.split(',') : []);

const DEMO = [
  ['Buzo canguro pesado', 'Buzos', 'buzo', '#17181c', '#e8b44a', 'Algodón frisado de 400 g. Calce amplio, capucha doble.', 'S,M,L,XL', 125000, 95000],
  ['Remera boxy', 'Remeras', 'remera', '#f3f4f6', '#2f5d50', 'Algodón de 240 g. Corte recto y corto, cuello alto.', 'S,M,L,XL', 58000, 41000],
  ['Pantalón cargo ancho', 'Pantalones', 'pantalon', '#6b6a4a', '#c3cfdd', 'Gabardina con seis bolsillos y ajuste en el tobillo.', '28,30,32,34,36', 112000, 84000],
  ['Zapatilla de caña baja', 'Zapatillas', 'zapatilla', '#f3f4f6', '#b8442c', 'Cuero y gamuza, suela de goma vulcanizada.', '38,39,40,41,42,43,44', 189000, 148000],
  ['Campera puffer corta', 'Camperas', 'campera', '#2747c7', '#d5d8dc', 'Relleno sintético, cierre doble, bolsillos con cierre.', 'S,M,L', 214000, 165000],
  ['Gorra de seis paneles', 'Accesorios', 'gorra', '#b8442c', '#a9bfae', 'Visera curva y ajuste metálico.', 'Único', 46000, 31000],
  ['Buzo cuello redondo', 'Buzos', 'cuello', '#a7a9ad', '#27324a', 'Frisa peinada de 360 g, puños anchos.', 'S,M,L,XL', 98000, 73000],
  ['Remera manga larga', 'Remeras', 'larga', '#5b2f3b', '#dfc3b4', 'Algodón de 220 g, puño acanalado.', 'M,L,XL', 67000, 48000],
];

/** Carga el catálogo de ejemplo sólo si la base está vacía. */
export function sembrar() {
  if (db.prepare('SELECT count(*) n FROM productos').get().n) return;
  const q = db.prepare(`INSERT INTO productos
    (slug,nombre,categoria,dibujo,color,fondo,descripcion,talles,precio,costo,dias_min,dias_max,proveedor)
    VALUES (?,?,?,?,?,?,?,?,?,?,7,12,'Proveedor de ejemplo')`);
  for (const p of DEMO) q.run(slug(p[0]), ...p);
}

export function slug(t) {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'producto';
}
