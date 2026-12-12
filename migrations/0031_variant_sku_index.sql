-- Costo compartido por SKU entre tiendas: si un producto no tiene costo en una tienda, se usa el
-- del mismo SKU en otra (por ejemplo, Tiendanube y Shopify). Índice para encontrarlo rápido.
CREATE INDEX IF NOT EXISTS idx_product_variants_user_sku ON product_variants(user_id, sku) WHERE sku IS NOT NULL AND sku <> '';
