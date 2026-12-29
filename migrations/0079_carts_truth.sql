-- Carritos abandonados: hasta dónde llegó cada uno (datos, envío o pago) y el envío que eligió, cuántas veces se le
-- escribió y cuándo fue la primera, los mensajes de la tienda (antes quedaban en cada navegador) y si quiere el mail
-- de la mañana. contacts_filled_at: cuándo se completó el código del comprador en las órdenes que no lo tenían.
ALTER TABLE abandoned_checkouts ADD COLUMN IF NOT EXISTS reached TEXT;
ALTER TABLE abandoned_checkouts ADD COLUMN IF NOT EXISTS shipping_option TEXT;
ALTER TABLE abandoned_checkouts ADD COLUMN IF NOT EXISTS shipping_cost DOUBLE PRECISION;
ALTER TABLE abandoned_checkouts ADD COLUMN IF NOT EXISTS first_contacted_at TEXT;
ALTER TABLE abandoned_checkouts ADD COLUMN IF NOT EXISTS contact_count INTEGER NOT NULL DEFAULT 0;
UPDATE abandoned_checkouts SET first_contacted_at=contacted_at,contact_count=1 WHERE contacted_at IS NOT NULL AND contact_count=0;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS cart_messages TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS cart_mail BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE integrations ADD COLUMN IF NOT EXISTS contacts_filled_at TEXT;
