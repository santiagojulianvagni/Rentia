-- Mis logros: las metas de facturación que se puso la tienda, mes a mes. Antes solo quedaba la última (accounts.goal_*).
-- active: la meta vigente del mes. Una meta que ya se cumplió queda guardada aunque después se ponga otra más alta.
CREATE TABLE IF NOT EXISTS monthly_goals (
  user_id TEXT NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  set_at TEXT NOT NULL,
  PRIMARY KEY (user_id,month,amount)
);
INSERT INTO monthly_goals (user_id,month,amount,active,set_at)
  SELECT user_id,goal_month,goal_amount,TRUE,to_char(NOW() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') FROM accounts WHERE goal_month IS NOT NULL AND goal_amount>0
  ON CONFLICT DO NOTHING;
-- Qué récords ya festejó Renti con cada persona, para que el festejo salga una sola vez en todos sus aparatos.
CREATE TABLE IF NOT EXISTS record_celebrations (
  user_id TEXT NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE,
  viewer_id TEXT NOT NULL,
  record_id TEXT NOT NULL,
  seen_at TEXT NOT NULL,
  PRIMARY KEY (user_id,viewer_id,record_id)
);
