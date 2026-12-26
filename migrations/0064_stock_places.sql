-- Inventario · Depósitos: dónde está el stock de cada variante. [{"id","units","ref"}]: id es el depósito de
-- Tiendanube, 'full' (depósito de Mercado Libre) o 'propio'; ref identifica el stock que comparten varias
-- publicaciones de Mercado Libre. Vacío: no se sabe y todo cuenta en el depósito propio.
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS stock_places JSONB;

-- Nombres de los depósitos cargados en la tienda.
CREATE TABLE IF NOT EXISTS stock_locations (
  user_id TEXT NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  location_id TEXT NOT NULL,
  name TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, provider, location_id)
);
