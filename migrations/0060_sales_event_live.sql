-- Modo evento en vivo: cada evento puede tener una meta de ventas y un presupuesto de publicidad
-- (los dos opcionales, en la moneda de la tienda). Con eso el panel muestra el avance contra la meta y
-- el ritmo del gasto mientras pasa el Hot Sale, el CyberMonday o el Black Friday.
ALTER TABLE sales_events ADD COLUMN IF NOT EXISTS sales_goal DOUBLE PRECISION CHECK (sales_goal IS NULL OR sales_goal > 0);
ALTER TABLE sales_events ADD COLUMN IF NOT EXISTS ad_budget DOUBLE PRECISION CHECK (ad_budget IS NULL OR ad_budget > 0);
ALTER TABLE sales_events ADD COLUMN IF NOT EXISTS updated_at TEXT;
