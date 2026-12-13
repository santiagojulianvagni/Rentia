-- Cambio de plan de quien ya paga uno: el plan nuevo queda pendiente hasta que Mercado Pago o
-- Shopify lo aprueban. Mientras tanto el plan actual sigue igual; si el cambio no se aprueba,
-- se borra lo pendiente y no se toca nada más.
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS pending_plan_id TEXT;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS pending_billing_cycle TEXT;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS pending_subscription_id TEXT;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS pending_amount DOUBLE PRECISION;
