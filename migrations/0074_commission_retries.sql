-- Comisión real de las ventas de Tiendanube: Pago Nube puede informar el cargo días después de la venta.
-- Rentia consultaba tres veces en las primeras horas y cerraba la orden, así que esas ventas quedaban
-- estimadas para siempre. Ahora las consultas se espacian (lib/commission-retries.ts): next_at es desde
-- cuándo se puede volver a preguntar.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS source_commission_next_at TEXT;
-- Se vuelven a abrir las ventas recientes que se cerraron sin el cargo.
UPDATE orders SET source_commission_final=FALSE,source_commission_attempts=0,source_commission_next_at=NULL
  WHERE provider='tiendanube' AND source_commission_final AND source_commission_cost IS NULL
    AND payment_status='paid' AND status<>'cancelled'
    AND payment_method ~* '(pago[-_ ]?nube|nuvem[-_ ]?pago|mercado[-_ ]?pago)'
    AND source_created_at>=to_char((now() AT TIME ZONE 'UTC')-INTERVAL '60 days','YYYY-MM-DD');
-- Los cobros de Mercado Pago guardan desde ahora con qué tarjeta y en cuántas cuotas pagaron: se vuelven a
-- leer los últimos 12 meses (solo lectura) para completar los que ya estaban.
UPDATE mercadopago_accounts SET history_done=0,history_from=NULL WHERE status='connected';
