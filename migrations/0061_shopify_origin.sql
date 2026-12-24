-- Cuenta que llegó por Shopify: queda marcada aunque después se borre la conexión (por ejemplo, cuando
-- Shopify pide borrar los datos de la tienda 48 h después de desinstalar). La Shopify App Store exige
-- que esas cuentas paguen siempre por Shopify.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS shopify_origin_at TEXT;
UPDATE accounts SET shopify_origin_at=COALESCE((SELECT MIN(i.connected_at) FROM integrations i WHERE i.user_id=accounts.user_id AND i.provider='shopify'),(SELECT MIN(s.created_at) FROM subscriptions s WHERE s.user_id=accounts.user_id AND s.provider='shopify')) WHERE shopify_origin_at IS NULL;
