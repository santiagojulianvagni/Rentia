-- Cuándo Rentia vio el pago de la orden en vivo (aviso de Tiendanube). Los reintentos de la
-- comisión cuentan desde ese momento y no desde que se creó la orden: una venta que se paga
-- días después de crearse tiene sus reintentos completos.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS source_commission_paid_seen_at TEXT;
