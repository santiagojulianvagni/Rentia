-- Ventas viejas de Tiendanube a las que ya se les buscó por dónde llegó el comprador (Valor por origen).
-- landing_utm='' quiere decir que se buscó y la venta llegó sin UTM; NULL, que no se sabe.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS landing_checked_at TEXT;
