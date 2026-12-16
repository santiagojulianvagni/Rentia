-- Configuración inicial nueva: el rubro que la tienda escribe cuando elige "Otro rubro" y el CUIT
-- que carga (opcional). El CUIT se valida con su dígito verificador y después completa el facturador.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS business_category_detail TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS cuit TEXT;
