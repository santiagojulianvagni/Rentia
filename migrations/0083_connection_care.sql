-- Conexiones: hasta cuándo dura el permiso, cuando la plataforma lo informa (hoy, Meta), y cuándo se le preguntó.
-- permission_until vacío con permission_checked_at cargado: el permiso no tiene vencimiento.
ALTER TABLE integrations ADD COLUMN IF NOT EXISTS permission_until TEXT;
ALTER TABLE integrations ADD COLUMN IF NOT EXISTS permission_checked_at TEXT;
-- Lo que Meta dice que lleva gastado cada cuenta publicitaria: 0 es una cuenta sin uso y vacío es que no lo informó.
-- Solo sirve para saber qué cuentas mostrar primero, no para calcular la ganancia.
ALTER TABLE meta_ad_accounts ADD COLUMN IF NOT EXISTS lifetime_spend DOUBLE PRECISION;
