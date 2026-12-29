-- Ventas por suscripción (Tiendanube). NULL: todavía no se preguntó. '': no es de una suscripción (o la tienda no lo informa).
-- 'first': la compra en la que se suscribió. 'renewal': una renovación, que no lleva publicidad porque ese cliente ya estaba ganado.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS subscription TEXT;
CREATE INDEX IF NOT EXISTS orders_subscription_pending ON orders (user_id,source_created_at) WHERE provider='tiendanube' AND subscription IS NULL;
