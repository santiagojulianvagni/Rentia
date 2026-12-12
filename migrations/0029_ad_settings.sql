-- Configuración de campañas para la sección Publicidad: objetivo, puja, fechas y presupuesto
-- de los conjuntos de anuncios en Meta, y presupuesto, ACOS objetivo y estrategia en Product Ads.
-- Solo lectura: se copian de cada plataforma en cada sincronización.
ALTER TABLE meta_campaigns ADD COLUMN IF NOT EXISTS objective TEXT;
ALTER TABLE meta_campaigns ADD COLUMN IF NOT EXISTS bid_strategy TEXT;
ALTER TABLE meta_campaigns ADD COLUMN IF NOT EXISTS start_time TEXT;
ALTER TABLE meta_campaigns ADD COLUMN IF NOT EXISTS stop_time TEXT;
ALTER TABLE meta_campaigns ADD COLUMN IF NOT EXISTS adset_daily_budget DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE meta_campaigns ADD COLUMN IF NOT EXISTS adset_lifetime_budget DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE meta_campaigns ADD COLUMN IF NOT EXISTS active_adsets BIGINT NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS meli_ads_campaigns (
  user_id TEXT NOT NULL,
  seller_id TEXT NOT NULL,
  advertiser_id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  budget_cents BIGINT,
  acos_target DOUBLE PRECISION,
  strategy TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id,seller_id,advertiser_id,campaign_id),
  FOREIGN KEY(user_id) REFERENCES accounts(user_id) ON DELETE CASCADE
);
