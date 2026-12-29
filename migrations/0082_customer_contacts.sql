-- Clientes: a quién ya se le escribió para que vuelva a comprar (por el código seudónimo del comprador, sin nombre ni
-- teléfono) y el mensaje de la tienda.
CREATE TABLE IF NOT EXISTS customer_contacts (
  user_id TEXT NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  customer_key TEXT NOT NULL,
  contacted_at TEXT NOT NULL,
  contacted_by TEXT,
  contacted_via TEXT,
  PRIMARY KEY (user_id, provider, customer_key)
);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS customer_message TEXT;
