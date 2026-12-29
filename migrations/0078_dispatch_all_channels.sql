-- Despachos de todos los canales: cuándo se pagó y cuándo salió cada venta de Tiendanube y Shopify, las que la
-- tienda marcó como resueltas a mano ("Ya la despaché", "Ya llegó"), su propio plazo en días hábiles, si quiere el
-- mail de la mañana y los consejos de reputación que ya tildó.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipped_at TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispatch_done_at TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS dispatch_days INTEGER NOT NULL DEFAULT 2;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS dispatch_mail BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS dispatch_tips TEXT;
ALTER TABLE integrations ADD COLUMN IF NOT EXISTS admin_host TEXT;
