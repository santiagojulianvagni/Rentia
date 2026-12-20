-- Impuestos de la tienda (lib/tax-setup.ts). El % por venta sigue siendo store_settings.tax_percent,
-- el mismo que usa lib/cost-engine.ts; esto suma lo que faltaba alrededor:
-- tax_zero_confirmed_at: cuándo la tienda confirmó «No pago impuestos por venta» (o guardó la carga guiada).
--   Con eso, Calidad de datos deja de bajar el puntaje por tener impuestos en $ 0.
-- tax_history: JSON [{until,percent}]. El % que se aplicó a las ventas anteriores a «until» cuando la
--   tienda eligió «Solo desde hoy». Sin historial, tax_percent vale para todas las ventas.
-- tax_setup: JSON con las respuestas de la carga guiada (inscripción, provincia, tasas), para volver a abrirla.
-- tax_notice_snoozed_until: hasta cuándo no se muestra el aviso corto (resumen semanal, mail del lunes y Dashboard).
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS tax_zero_confirmed_at TEXT;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS tax_history TEXT;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS tax_setup TEXT;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS tax_notice_snoozed_until TEXT;

-- Gastos fijos que crea la carga guiada (cuota del monotributo, Ingresos Brutos fijo por mes): así se
-- actualizan solos al volver a guardarla, sin tocar los gastos que la tienda cargó a mano.
ALTER TABLE cost_rules ADD COLUMN IF NOT EXISTS managed_by TEXT;
