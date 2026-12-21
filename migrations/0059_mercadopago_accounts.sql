-- Mercado Pago de cada tienda (solo lectura), aparte del cobro de la suscripción de Rentia.
-- Guarda el permiso (tokens cifrados con TOKEN_ENCRYPTION_KEY), si se usa en el Cashflow y la
-- última foto calculada (plata a liberar, liberado, comisiones, devoluciones), que se renueva a
-- pedido (con espera mínima) y en la tarea diaria.
CREATE TABLE IF NOT EXISTS mercadopago_accounts (
  user_id TEXT PRIMARY KEY,
  mp_user_id TEXT NOT NULL,
  encrypted_access_token TEXT NOT NULL,
  access_iv TEXT NOT NULL,
  encrypted_refresh_token TEXT NOT NULL,
  refresh_iv TEXT NOT NULL,
  scopes TEXT,
  live_mode INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'connected',
  use_in_cashflow INTEGER NOT NULL DEFAULT 1,
  summary_json TEXT,
  fetched_at TEXT,
  attempted_at TEXT,
  last_error TEXT,
  token_refreshed_at TEXT,
  connected_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES accounts(user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS mercadopago_accounts_status ON mercadopago_accounts (status, fetched_at);
