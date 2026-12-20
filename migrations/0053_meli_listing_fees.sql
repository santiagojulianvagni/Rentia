-- Publicaciones de Mercado Libre: la última tarifa que vio Rentia (tipo de publicación, categoría y
-- % de cargo por venta), para avisar cuando Mercado Libre la cambia, y el "Avisame" de cada
-- publicación (item_id '*' = todas) con el último estado calculado (pierde, al límite o gana).
CREATE TABLE IF NOT EXISTS meli_listing_fees (
  user_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  listing_type TEXT,
  category_id TEXT,
  price DOUBLE PRECISION,
  fee_rate DOUBLE PRECISION,
  fee_checked_at TEXT,
  previous_fee_rate DOUBLE PRECISION,
  fee_changed_at TEXT,
  notify INTEGER NOT NULL DEFAULT 0,
  last_state TEXT,
  state_at TEXT,
  PRIMARY KEY (user_id, item_id),
  FOREIGN KEY (user_id) REFERENCES accounts(user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS meli_listing_fees_notify ON meli_listing_fees (user_id) WHERE notify=1;
