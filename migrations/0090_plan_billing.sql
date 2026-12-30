-- Plan y facturación: con qué datos se le hace la factura de Rentia a cada tienda.
CREATE TABLE IF NOT EXISTS billing_profiles (
  user_id TEXT PRIMARY KEY REFERENCES accounts(user_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cuit TEXT NOT NULL,
  condition TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
-- El PDF de la factura (o de la nota de crédito) de cada cobro, que sube Rentia desde la administración. content: en base64.
CREATE TABLE IF NOT EXISTS billing_invoices (
  user_id TEXT NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE,
  payment_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  file_name TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  PRIMARY KEY (user_id,payment_id,kind)
);
-- Tiendas que pidieron una propuesta de Enterprise. resolved_at: Rentia ya las contactó.
CREATE TABLE IF NOT EXISTS plan_requests (
  user_id TEXT PRIMARY KEY REFERENCES accounts(user_id) ON DELETE CASCADE,
  phone TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  resolved_at TEXT
);
