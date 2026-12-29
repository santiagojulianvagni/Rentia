-- Facturas de Mercado Libre y Mercado Pago por período: cuánto son, qué días abarcan, cuándo vencen, qué incluyen
-- y las percepciones (en centavos). Los cargos uno por uno siguen en meli_billing_entries.
CREATE TABLE IF NOT EXISTS meli_invoices (
  user_id TEXT NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE,
  seller_id TEXT NOT NULL,
  billing_group TEXT NOT NULL,
  period TEXT NOT NULL,
  date_from TEXT NOT NULL,
  date_to TEXT NOT NULL,
  expires_at TEXT,
  status TEXT NOT NULL,
  amount_cents BIGINT NOT NULL,
  unpaid_cents BIGINT NOT NULL,
  detail_json TEXT,
  detail_at TEXT,
  synced_at TEXT NOT NULL,
  PRIMARY KEY (user_id, seller_id, billing_group, period)
);
