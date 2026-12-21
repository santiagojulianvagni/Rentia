-- Termómetro del monotributo: si la tienda es monotributista, su categoría y su actividad. Sin fila,
-- el panel usa lo que ya sabe (facturador de ARCA, carga de impuestos o el registro) y le pregunta.
CREATE TABLE IF NOT EXISTS monotributo_settings (
  user_id TEXT PRIMARY KEY REFERENCES accounts(user_id) ON DELETE CASCADE,
  enabled SMALLINT NOT NULL CHECK (enabled IN (0,1)),     -- 1 = monotributista (los flags van como 0/1)
  category TEXT CHECK (category IS NULL OR category IN ('A','B','C','D','E','F','G','H','I','J','K')),
  activity TEXT NOT NULL DEFAULT 'bienes' CHECK (activity IN ('bienes','servicios')),
  updated_by TEXT,
  updated_at TEXT NOT NULL
);
