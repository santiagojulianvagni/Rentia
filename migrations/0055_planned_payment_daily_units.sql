-- Pedidos de stock anotados desde Inventario: lo que vendía por día el producto al anotarlo. Con eso el
-- calendario del Cashflow sabe cuántos días de reposición cubre el pedido y no descuenta dos veces esa
-- mercadería (una en el pedido y otra en el margen de las ventas nuevas).
ALTER TABLE planned_payments ADD COLUMN IF NOT EXISTS daily_units DOUBLE PRECISION CHECK (daily_units IS NULL OR daily_units > 0);
