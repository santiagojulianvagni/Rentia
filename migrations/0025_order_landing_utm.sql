-- UTM con las que llegó el cliente a la tienda (de la página de entrada de la orden en Tiendanube).
-- Solo los parámetros utm_* y si traía fbclid: nunca la dirección completa.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS landing_utm TEXT;
