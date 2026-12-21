-- Medios de pago: lo que la tienda probó en "¿Te conviene ofrecer un descuento por transferencia?".
-- Se guarda por tienda para que todo el equipo vea el mismo escenario. Los porcentajes van de 0 a 100.
-- transfer_fee_percent: lo que le cobran por cada transferencia, solo para cuando no tuvo ventas por
-- transferencia en el período (si las tuvo, se usa la comisión real de esas ventas).
CREATE TABLE IF NOT EXISTS payment_cost_settings (
  user_id TEXT PRIMARY KEY REFERENCES accounts(user_id) ON DELETE CASCADE,
  transfer_discount_percent DOUBLE PRECISION NOT NULL DEFAULT 10 CHECK (transfer_discount_percent >= 0 AND transfer_discount_percent <= 50),
  switch_share_percent DOUBLE PRECISION NOT NULL DEFAULT 20 CHECK (switch_share_percent >= 0 AND switch_share_percent <= 100),
  transfer_fee_percent DOUBLE PRECISION CHECK (transfer_fee_percent IS NULL OR (transfer_fee_percent >= 0 AND transfer_fee_percent <= 20)),
  updated_by TEXT,
  updated_at TEXT NOT NULL
);
