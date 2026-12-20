-- Publicidad que descuenta la ganancia: varias cuentas de Meta, cuentas en dólares y meses sin publicidad.
-- included: además de la cuenta elegida, Rentia suma el gasto de las cuentas que la tienda marcó.
ALTER TABLE meta_ad_accounts ADD COLUMN IF NOT EXISTS included BIGINT NOT NULL DEFAULT 0;

-- Con qué dólar se pasan a pesos las cuentas publicitarias en dólares: tarjeta (oficial + percepción),
-- oficial o MEP. Cada día se convierte con la cotización de ese mismo día.
CREATE TABLE IF NOT EXISTS ad_spend_settings (
  user_id TEXT PRIMARY KEY REFERENCES accounts(user_id) ON DELETE CASCADE,
  usd_rate TEXT NOT NULL DEFAULT 'tarjeta' CHECK (usd_rate IN ('tarjeta','oficial','mep')),
  updated_at TEXT NOT NULL
);

-- Meses en los que la tienda confirmó que no hizo publicidad: el Estado de resultados deja de avisar.
CREATE TABLE IF NOT EXISTS ad_spend_month_reviews (
  user_id TEXT NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  decided_by TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, month)
);

-- Cotización de venta del dólar de cada día (ArgentinaDatos). Es pública y la comparten todas las tiendas.
CREATE TABLE IF NOT EXISTS exchange_rate_daily (
  house TEXT NOT NULL,
  rate_date TEXT NOT NULL,
  sell DOUBLE PRECISION NOT NULL,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY (house, rate_date)
);
