-- "Renti te avisa": los avisos del día que arma la IA, uno por tienda, día (hora de Argentina) e
-- idioma. Se guardan para no volver a pagarlos cada vez que alguien abre el panel.
CREATE TABLE IF NOT EXISTS ai_daily_alerts (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  lang TEXT NOT NULL,
  status TEXT NOT NULL,
  alerts JSONB,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, day, lang)
);
