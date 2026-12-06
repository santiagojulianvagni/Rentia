-- Despachos de Mercado Libre: el plazo máximo para despachar cada venta (recurso SLA del envío)
-- y si todavía le toca despacharla al vendedor. Se actualiza con los avisos de envíos y, como
-- Mercado Libre puede mover el plazo hasta el día anterior, se vuelve a consultar cada pocas horas.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS meli_shipment_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS meli_ship_substatus TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS meli_ship_by TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS meli_ship_sla TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS meli_ship_pending INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS meli_ship_checked_at TEXT;
CREATE INDEX IF NOT EXISTS idx_orders_meli_ship_pending ON orders(user_id, meli_ship_by) WHERE provider='mercadolibre' AND meli_ship_pending=1;

-- Reputación del vendedor tal como la informa Mercado Libre (GET /users/{id}). Se consulta como
-- mucho cada pocas horas; el panel lee siempre de acá y nunca llama a Mercado Libre.
CREATE TABLE IF NOT EXISTS meli_reputation (
  user_id TEXT PRIMARY KEY REFERENCES accounts(user_id) ON DELETE CASCADE,
  seller_id TEXT NOT NULL,
  site_id TEXT,
  reputation_json TEXT,
  error TEXT,
  checked_at TEXT NOT NULL
);
