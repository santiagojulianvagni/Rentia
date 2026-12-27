-- Notas internas de los dueños de Rentia sobre una tienda. Van en su propia tabla (no en accounts, que se
-- le devuelve entera al panel de la tienda) para que el cliente nunca las reciba.
CREATE TABLE IF NOT EXISTS account_admin_notes (
  user_id TEXT PRIMARY KEY REFERENCES accounts(user_id) ON DELETE CASCADE,
  note TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
