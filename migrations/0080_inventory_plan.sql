-- Inventario: cuánto tarda en llegar el stock, para cuántos días se quiere comprar y el colchón. Antes se guardaba
-- en cada navegador; ahora es de la tienda y lo usan igual la pantalla, los avisos y el número del menú.
CREATE TABLE IF NOT EXISTS inventory_settings (
  user_id TEXT PRIMARY KEY REFERENCES accounts(user_id) ON DELETE CASCADE,
  lead_days INTEGER NOT NULL CHECK (lead_days BETWEEN 1 AND 365),
  safety_days INTEGER NOT NULL CHECK (safety_days BETWEEN 0 AND 90),
  cover_days INTEGER NOT NULL CHECK (cover_days BETWEEN 7 AND 365),
  updated_at TEXT NOT NULL
);

-- Cuánto tarda en llegar un producto en particular. Vacío: el tiempo de su importación o el general.
ALTER TABLE product_suppliers ADD COLUMN IF NOT EXISTS lead_days INTEGER CHECK (lead_days BETWEEN 1 AND 365);

-- Una foto por día del stock de la tienda, en pesos al costo.
CREATE TABLE IF NOT EXISTS stock_days (
  user_id TEXT NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE,
  day TEXT NOT NULL CHECK (day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  value DOUBLE PRECISION NOT NULL,
  units BIGINT NOT NULL,
  dead_value DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (user_id, day)
);
