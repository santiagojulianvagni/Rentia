-- Otros canales: un canal propio (WhatsApp, local, mayorista…) es uno solo, se carguen sus ventas de a una (órdenes
-- con provider 'directa_…') o por día (external_revenue). provider: con qué nombre se guardan sus ventas sueltas.
-- tax_percent NULL: usa los impuestos de toda la tienda. history: los porcentajes de antes de cada cambio, con el
-- primer día de lo nuevo. last_import: qué había en cada día antes de la última planilla, para poder deshacerla.
ALTER TABLE physical_stores ADD COLUMN IF NOT EXISTS provider TEXT;
ALTER TABLE physical_stores ADD COLUMN IF NOT EXISTS history TEXT;
ALTER TABLE physical_stores ADD COLUMN IF NOT EXISTS last_import TEXT;
ALTER TABLE physical_stores ALTER COLUMN tax_percent DROP NOT NULL;
ALTER TABLE physical_stores ALTER COLUMN tax_percent DROP DEFAULT;
UPDATE physical_stores SET provider='directa_'||kind||'_'||id WHERE provider IS NULL;
-- Los canales de las ventas que ya estaban cargadas de a una.
INSERT INTO physical_stores (user_id,name,kind,cost_percent,fee_percent,tax_percent,provider,created_at,updated_at)
  SELECT DISTINCT user_id,
    CASE substring(provider from 9) WHEN 'whatsapp' THEN 'WhatsApp' WHEN 'instagram' THEN 'Instagram' WHEN 'local' THEN 'Venta en local' WHEN 'mayorista' THEN 'Mayorista' WHEN 'feria' THEN 'Feria o evento' ELSE 'Venta directa' END,
    substring(provider from 9),0::double precision,0::double precision,NULL::double precision,provider,to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  FROM orders WHERE left(provider,8)='directa_'
  ON CONFLICT (user_id,name) DO UPDATE SET provider=EXCLUDED.provider;
CREATE UNIQUE INDEX IF NOT EXISTS uq_physical_stores_provider ON physical_stores(user_id,provider);

-- Número de la última venta cargada a mano: no se repite aunque se borre una.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS last_direct_sale BIGINT NOT NULL DEFAULT 0;
UPDATE accounts a SET last_direct_sale=s.last FROM (
  SELECT user_id,MAX(substring(order_number from '^V-([0-9]{1,9})$')::bigint) AS last FROM orders WHERE left(provider,8)='directa_' GROUP BY user_id) s
  WHERE s.user_id=a.user_id AND s.last>a.last_direct_sale;
-- Quién compró y cuánto pagó hasta ahora (solo en las ventas que todavía no se cobraron enteras).
ALTER TABLE orders ADD COLUMN IF NOT EXISTS sale_customer TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS sale_paid DOUBLE PRECISION;

-- Rentia no puede bajar el stock en la tienda. stock_pending: unidades de la venta que falta descontar allá.
-- source_stock: lo último que informó la tienda. El stock de Rentia es source_stock menos lo pendiente.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS stock_pending BIGINT;
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS source_stock BIGINT;
UPDATE product_variants SET source_stock=stock WHERE source_stock IS NULL AND stock IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_order_items_stock_pending ON order_items(user_id,source_provider,external_variant_id) WHERE stock_pending>0;
