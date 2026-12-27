-- Administración: cuentas de prueba, para que no cuenten como clientes. NULL: se decide solo por el email
-- (revisores de Shopify, cuentas de Rentia y alias de un dueño; ver lib/test-accounts.ts).
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS is_test BOOLEAN;
