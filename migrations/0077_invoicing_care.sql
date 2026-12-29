-- Facturación ARCA: desde cuándo está frenada (para avisar una sola vez cada corte) y facturas de ventas anuladas
-- que la tienda decidió dejar sin nota de crédito.
ALTER TABLE arca_settings ADD COLUMN IF NOT EXISTS problem_since TEXT;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS credit_dismissed_at TEXT;
UPDATE arca_settings SET problem_since=updated_at WHERE status NOT IN ('pending','verified') AND problem_since IS NULL;
