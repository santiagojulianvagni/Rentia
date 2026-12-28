-- Cobros de Mercado Pago de cada tienda (solo lectura): con esto la sección muestra cualquier período,
-- compara con el anterior y usa la comisión real en la ganancia de cada venta. No se guarda ningún dato
-- de quien pagó. Se borran al desconectar Mercado Pago.
CREATE TABLE IF NOT EXISTS mercadopago_payments (
  user_id TEXT NOT NULL,
  payment_id TEXT NOT NULL,
  status TEXT NOT NULL,
  approved_at TEXT,
  updated_at TEXT,
  release_at TEXT,
  release_status TEXT,
  amount DOUBLE PRECISION NOT NULL,
  refunded DOUBLE PRECISION NOT NULL DEFAULT 0,
  net DOUBLE PRECISION,
  currency TEXT NOT NULL,
  meli INTEGER NOT NULL DEFAULT 0,
  operation TEXT,
  method TEXT,
  description TEXT,
  reference TEXT,
  detail_json TEXT NOT NULL,
  order_provider TEXT,
  order_id TEXT,
  PRIMARY KEY (user_id,payment_id),
  FOREIGN KEY (user_id) REFERENCES accounts(user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS mercadopago_payments_approved ON mercadopago_payments (user_id,approved_at);
CREATE INDEX IF NOT EXISTS mercadopago_payments_updated ON mercadopago_payments (user_id,updated_at);

-- Hasta dónde se leyó: los cambios hasta synced_until, y los cobros viejos (12 meses) desde history_from.
ALTER TABLE mercadopago_accounts ADD COLUMN IF NOT EXISTS synced_until TEXT;
ALTER TABLE mercadopago_accounts ADD COLUMN IF NOT EXISTS history_from TEXT;
ALTER TABLE mercadopago_accounts ADD COLUMN IF NOT EXISTS history_done INTEGER NOT NULL DEFAULT 0;

-- Lo que Mercado Pago cobró de verdad por esa venta, y lo que retuvo aparte (no se resta de la ganancia).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS mp_commission_cost DOUBLE PRECISION;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS mp_withheld DOUBLE PRECISION;
