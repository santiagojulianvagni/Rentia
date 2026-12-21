-- Valor por origen (lib/customer-origin.ts): qué plazo mira la tienda (3, 6 o 12 meses de clientes nuevos)
-- y de dónde es cada utm_source que Rentia no reconoce (por ejemplo «perfit» → Email y WhatsApp).
-- source_map: JSON {"utm_source en minúsculas": "meta_ads" | "google_ads" | "tiktok_ads" | "social" | "email"}.
CREATE TABLE IF NOT EXISTS customer_origin_settings (
  user_id TEXT PRIMARY KEY REFERENCES accounts(user_id) ON DELETE CASCADE,
  window_months INTEGER NOT NULL DEFAULT 12 CHECK (window_months IN (3,6,12)),
  source_map JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);
