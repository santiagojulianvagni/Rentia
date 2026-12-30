-- Envíos, impuestos y gastos. channel_costs: cómo se calcula el envío y la comisión de cada tienda propia cuando el
-- canal no los informa, con lo que valía antes de cada cambio. En los gastos, history guarda los montos anteriores
-- («desde cuándo vale») y amount_usd es el monto en dólares: amount es ese monto en pesos y lo actualiza la tarea de
-- la noche; amount_usd_at es el día en que se calculó.
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS channel_costs TEXT;
ALTER TABLE cost_rules ADD COLUMN IF NOT EXISTS history TEXT;
ALTER TABLE cost_rules ADD COLUMN IF NOT EXISTS amount_usd DOUBLE PRECISION CHECK (amount_usd > 0);
ALTER TABLE cost_rules ADD COLUMN IF NOT EXISTS amount_usd_at TEXT;
CREATE INDEX IF NOT EXISTS cost_rules_amount_usd ON cost_rules (user_id) WHERE amount_usd IS NOT NULL;
