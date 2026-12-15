-- Límites de uso compartidos entre todas las funciones: un contador por clave y por ventana de
-- tiempo (por ejemplo, pedidos de arrepentimiento por conexión o invitaciones por tienda). Las
-- claves con datos personales (IP, email) se guardan como huella, nunca en claro.
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT NOT NULL,
  window_start BIGINT NOT NULL,
  hits INTEGER NOT NULL DEFAULT 0,
  expires_at BIGINT NOT NULL,
  PRIMARY KEY (bucket, window_start)
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_expires ON rate_limits(expires_at);

-- Avisos de Mercado Libre ya resueltos: se borran después de un tiempo (limpieza diaria).
CREATE INDEX IF NOT EXISTS idx_webhook_events_cleanup ON webhook_events(provider, status, updated_at);

-- Errores del navegador y del servidor tienen cupos separados.
CREATE INDEX IF NOT EXISTS error_reports_by_source ON error_reports (source);
