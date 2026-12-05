-- Comisión real de las órdenes: cuántas veces se consultó y si ya no hay que volver a pedirla.
-- Tiendanube pidió (homologación, 4/12/2026) no consultar el mismo pedido una y otra vez:
-- una orden sin cargo informado se consulta pocas veces y después queda cerrada.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS source_commission_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS source_commission_final BOOLEAN NOT NULL DEFAULT FALSE;
-- Las órdenes de Tiendanube que ya se consultaron sin cargo informado quedan cerradas desde ahora.
UPDATE orders SET source_commission_final=TRUE
  WHERE provider='tiendanube' AND source_commission_cost IS NULL AND source_commission_checked_at IS NOT NULL;
