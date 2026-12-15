-- El plan que se paga queda atado a la suscripción que se crea en Mercado Pago o Shopify al ir a
-- pagar (plan, ciclo, id y monto). Al aprobarse se activa ese plan, nunca el que la tienda haya
-- guardado después como preferencia (requested_plan_id).
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS checkout_plan_id TEXT;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS checkout_billing_cycle TEXT;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS checkout_subscription_id TEXT;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS checkout_amount DOUBLE PRECISION;
-- Plan activado por un cobro de prueba de Shopify (tienda de desarrollo) fuera de la lista de
-- tiendas de prueba: vale solo mientras la cuenta no tenga otra tienda conectada.
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS test_charge_sandbox BOOLEAN NOT NULL DEFAULT FALSE;

-- Pagos que estaban esperando aprobación al subir este cambio: se atan al plan que eligieron.
UPDATE subscriptions SET checkout_plan_id=requested_plan_id,checkout_billing_cycle=billing_cycle,checkout_subscription_id=provider_subscription_id,checkout_amount=provider_amount
WHERE checkout_subscription_id IS NULL AND provider IN ('mercadopago','shopify') AND provider_subscription_id IS NOT NULL AND provider_status='pending' AND requested_plan_id IS NOT NULL;
