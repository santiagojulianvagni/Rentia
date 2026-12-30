-- Costo de productos. cost_usd: el costo está cargado en dólares y manual_cost es ese costo en pesos (lo actualiza la
-- tarea de la noche cuando el dólar se mueve). variant_name: la opción («Rojo / M»), para no mostrar un código.
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS cost_usd DOUBLE PRECISION CHECK (cost_usd > 0);
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS variant_name TEXT;
CREATE INDEX IF NOT EXISTS product_variants_cost_usd ON product_variants (user_id) WHERE cost_usd IS NOT NULL;
