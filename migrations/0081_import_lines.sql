-- Importaciones con varios productos, el dólar de cada pago y el IVA que se recupera. variant_id y units quedan con el
-- primer producto y el total: las importaciones viejas (sin lines) se siguen leyendo de ahí.
ALTER TABLE imports ADD COLUMN IF NOT EXISTS lines JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE imports ADD COLUMN IF NOT EXISTS split TEXT NOT NULL DEFAULT 'value' CHECK (split IN ('value','units'));
-- planned: la tienda todavía la está evaluando. No cuenta en el Cashflow, los avisos ni el stock en camino.
ALTER TABLE imports ADD COLUMN IF NOT EXISTS planned BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE imports ADD COLUMN IF NOT EXISTS received_on TEXT;
-- recovers_iva vacío: la tienda todavía no contestó si descuenta el IVA y las percepciones.
ALTER TABLE imports ADD COLUMN IF NOT EXISTS recovers_iva BOOLEAN;
-- applied: qué costo se usó en cada producto, desde qué día y cómo ({"12":{"cost":…,"unit":…,"mode":…,"from":…,"at":…}}).
ALTER TABLE imports ADD COLUMN IF NOT EXISTS applied JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Costo que tenía un producto hasta un día. Las ventas anteriores a until_at usan este costo; las demás, el de hoy.
CREATE TABLE IF NOT EXISTS product_cost_periods (
  user_id TEXT NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE,
  variant_id BIGINT NOT NULL,
  until_at TEXT NOT NULL,
  cost DOUBLE PRECISION NOT NULL CHECK (cost > 0),
  import_id BIGINT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, variant_id, until_at)
);
