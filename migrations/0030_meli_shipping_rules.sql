-- Regla de envío gratis obligatorio de Mercado Libre por sitio (MLA): desde qué precio es obligatorio.
-- Es la misma para todas las tiendas. La revisa la tarea diaria con las tarifas oficiales de Mercado Libre
-- y las publicaciones de las tiendas; si cambia, se guarda el monto anterior y cuándo cambió.
CREATE TABLE IF NOT EXISTS meli_shipping_rules (
  site_id TEXT PRIMARY KEY,
  free_shipping_threshold DOUBLE PRECISION NOT NULL,
  previous_threshold DOUBLE PRECISION,
  status TEXT NOT NULL DEFAULT 'confirmado',
  checked_at TEXT NOT NULL,
  changed_at TEXT,
  note TEXT
);
